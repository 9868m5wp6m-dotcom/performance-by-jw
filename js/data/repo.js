// Repository / service layer: validation, cascades, in-memory snapshot for analytics,
// change notifications, demo-mode isolation and backup/restore.
import { IDBStore } from './db.js';
import { COLLECTIONS, buildBackup, inspectBackup, emptyData } from '../core/backup.js';
import { generateSampleData } from '../core/sample.js';
import {
  validateMeasurement, validateSwimSession, validateStrengthWorkout, validateMeal, validateWellness,
  validateRace, validateGoal, validateVBT, validatePlan, validateTargets, validateProfile, defaultProfile, defaultReminders, ValidationError, validateRoutine, validateActivity, validateSupplementIntake } from '../core/model.js';
import { defaultAIConsent } from '../core/analytics/coach.js';
import { uuid } from '../core/util.js';
import { iso } from '../core/dates.js';

const REAL_DB = 'performance-by-jw';
const DEMO_DB = 'performance-by-jw-demo';
const MODE_KEY = 'pbjw-mode';

const VALIDATORS = {
  measurements: validateMeasurement, swims: validateSwimSession, strength: validateStrengthWorkout, meals: validateMeal,
  wellness: validateWellness, races: validateRace, goals: validateGoal, vbt: validateVBT, plans: validatePlan, routines: validateRoutine, activities: validateActivity, supplementIntakes: validateSupplementIntake
};

class Repository extends EventTarget {
  constructor() { super(); this.store = null; this.data = emptyData(); this.mode = 'real'; }

  async init() {
    this.mode = localStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real';
    await this.#open();
  }

  async #open() {
    this.store?.close();
    this.store = await new IDBStore(this.mode === 'demo' ? DEMO_DB : REAL_DB).open();
    if (this.mode === 'demo') {
      const counts = await this.store.counts();
      if (!counts.swims && !counts.measurements) await this.#seedDemo();
    }
    await this.reload();
  }

  async #seedDemo() {
    const sample = generateSampleData(new Date());
    const settings = sample.settings; delete sample.settings;
    await this.store.replaceAll(sample, settings);
  }

  async reload() {
    const data = emptyData();
    for (const c of COLLECTIONS) data[c] = await this.store.getAll(c);
    const settings = await this.store.getAll('settings');
    data.settings = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    this.data = data;
    this.#emit();
  }

  #emit() { this.dispatchEvent(new Event('change')); }

  /** Analytics snapshot: collections plus the commonly used settings. */
  snapshot() {
    return { ...this.data, targets: this.data.settings.targets || null };
  }

  get isPersistent() { return this.store?.persistent !== false; }

  // ---------- Settings ----------
  setting(key, fallback = null) {
    const v = this.data.settings[key];
    return v === undefined ? fallback : v;
  }
  profile() { return { ...defaultProfile(), ...(this.setting('profile') || {}) }; }
  reminders() { return { ...defaultReminders(), ...(this.setting('reminders') || {}) }; }
  aiConsent() { return { ...defaultAIConsent(), ...(this.setting('aiConsent') || {}) }; }

  async saveSetting(key, value) {
    if (key === 'targets' && value) validateTargets(value);
    if (key === 'profile') validateProfile(value);
    await this.store.put('settings', { key, value });
    this.data.settings[key] = value;
    this.#emit();
  }

  // ---------- Generic CRUD ----------
  get(collection, id) { return this.data[collection].find((x) => x.id === id) || null; }

  async save(collection, record) {
    const value = structuredClone(record);
    if (!value.id) value.id = uuid();
    VALIDATORS[collection]?.(value);
    if (collection === 'vbt' && !this.get('strength', value.workoutID)) throw new ValidationError('Das zugeordnete Kraftworkout existiert nicht.', 'workoutID');
    if (collection === 'wellness') {
      // One check-in per local day: update instead of duplicating.
      const day = new Date(value.date).toDateString();
      const existing = this.data.wellness.find((c) => c.id !== value.id && new Date(c.date).toDateString() === day);
      if (existing) value.id = existing.id;
    }
    await this.store.put(collection, value);
    const list = this.data[collection];
    const idx = list.findIndex((x) => x.id === value.id);
    if (idx >= 0) list[idx] = value; else list.push(value);
    this.#emit();
    return value;
  }

  async remove(collection, id) {
    const ops = [{ store: collection, delete: id }];
    // Cascade: a strength workout owns its VBT measurements.
    const cascaded = collection === 'strength' ? this.data.vbt.filter((v) => v.workoutID === id) : [];
    for (const v of cascaded) ops.push({ store: 'vbt', delete: v.id });
    await this.store.batch(ops);
    this.data[collection] = this.data[collection].filter((x) => x.id !== id);
    if (cascaded.length) this.data.vbt = this.data.vbt.filter((v) => v.workoutID !== id);
    this.#emit();
    return { cascaded: cascaded.length };
  }

  async saveMany(collection, records) {
    for (const r of records) VALIDATORS[collection]?.(r);
    await this.store.putMany(collection, records);
    const ids = new Set(records.map((r) => r.id));
    this.data[collection] = [...this.data[collection].filter((x) => !ids.has(x.id)), ...records];
    this.#emit();
  }

  // ---------- Import review queue (WHOOP / Apple Health / CSV) ----------
  /** Stages measurements for review. Known external IDs (approved or rejected before) are marked duplicate. */
  async stageImports(samples, origin) {
    const known = new Set([...this.data.externalRecords.map((r) => r.key), ...this.data.importQueue.map((c) => `${c.origin}|${c.externalID}`)]);
    const candidates = []; let duplicates = 0;
    for (const s of samples) {
      const key = `${origin}|${s.externalID}`;
      if (known.has(key)) { duplicates++; continue; }
      known.add(key);
      candidates.push({ id: uuid(), origin, externalID: s.externalID, recordType: s.kind, payload: s, status: 'pending', receivedAt: iso(new Date()) });
    }
    await this.store.putMany('importQueue', candidates);
    this.data.importQueue.push(...candidates);
    this.#emit();
    return { received: samples.length, queuedForReview: candidates.length, duplicates, ids: candidates.map((c) => c.id) };
  }

  /** Approves candidates atomically: measurement + ledger entry + status update. Provenance is re-checked. */
  async approveImports(ids) {
    const ops = []; const approved = []; const rejected = [];
    for (const id of ids) {
      const c = this.data.importQueue.find((x) => x.id === id && x.status === 'pending');
      if (!c) continue;
      const m = c.payload;
      if (m.origin !== c.origin || m.externalID !== c.externalID || m.kind !== c.recordType) { rejected.push(id); continue; }
      try { validateMeasurement(m); } catch { rejected.push(id); continue; }
      const measurement = { ...m, id: uuid() };
      ops.push({ store: 'measurements', put: measurement });
      ops.push({ store: 'externalRecords', put: { key: `${c.origin}|${c.externalID}`, origin: c.origin, externalID: c.externalID, firstSeenAt: iso(new Date()) } });
      ops.push({ store: 'importQueue', put: { ...c, status: 'approved' } });
      approved.push({ c, measurement });
    }
    if (ops.length) await this.store.batch(ops);
    await this.reload();
    return { approved: approved.length, invalid: rejected.length };
  }

  async rejectImports(ids) {
    const ops = [];
    for (const id of ids) {
      const c = this.data.importQueue.find((x) => x.id === id && x.status === 'pending');
      if (!c) continue;
      ops.push({ store: 'importQueue', put: { ...c, status: 'rejected' } });
      ops.push({ store: 'externalRecords', put: { key: `${c.origin}|${c.externalID}`, origin: c.origin, externalID: c.externalID, firstSeenAt: iso(new Date()), rejected: true } });
    }
    if (ops.length) await this.store.batch(ops);
    await this.reload();
    return { rejected: ops.length / 2 };
  }

  async clearProcessedImports() {
    const done = this.data.importQueue.filter((c) => c.status !== 'pending');
    await this.store.batch(done.map((c) => ({ store: 'importQueue', delete: c.id })));
    await this.reload();
  }

  // ---------- Backup / restore ----------
  backup() { return buildBackup(this.data); }

  inspect(raw) { return inspectBackup(raw); }

  /** Replaces all data after the caller showed the preview and got explicit confirmation. */
  async restore(report, reason = 'Automatisch vor Wiederherstellung') {
    if (!report?.ok) throw new Error('Die Sicherung wurde nicht erfolgreich geprüft.');
    const safety = this.backup();
    await this.createSnapshot(reason);
    try {
      await this.store.replaceAll(report.backup.data, report.backup.settings || {});
    } catch (e) {
      await this.store.replaceAll(safety.data, safety.settings);
      throw e;
    }
    await this.reload();
    return safety;
  }

  async wipe() { await this.createSnapshot('Automatisch vor dem Löschen aller Daten'); await this.store.clearAll(); await this.reload(); }

  // ---------- Local snapshots (stored in this browser only) ----------
  async createSnapshot(reason = 'Manuell') {
    const backup = this.backup();
    const total = COLLECTIONS.reduce((a, c) => a + (backup.data[c]?.length || 0), 0);
    if (!total && reason !== 'Manuell') return null;
    const snap = { id: uuid(), createdAt: iso(new Date()), reason, recordCount: total, backup };
    await this.store.addSnapshot(snap);
    return snap;
  }
  listSnapshots() { return this.store.listSnapshots(); }
  async restoreSnapshot(id) {
    const snap = await this.store.getSnapshot(id);
    if (!snap) throw new Error('Sicherung nicht gefunden.');
    const report = inspectBackup(snap.backup);
    await this.restore(report, 'Automatisch vor Wiederherstellung einer lokalen Sicherung');
    return report;
  }
  async deleteSnapshot(id) { await this.store.delete('snapshots', id); }

  // ---------- Workout import (Hevy CSV) ----------
  /** Saves imported workouts; workouts with an already known externalID are skipped. */
  async importWorkouts(workouts) {
    const known = new Set(this.data.strength.map((w) => w.externalID).filter(Boolean));
    const fresh = workouts.filter((w) => !known.has(w.externalID));
    if (fresh.length) await this.saveMany('strength', fresh);
    return { imported: fresh.length, duplicates: workouts.length - fresh.length };
  }

  // ---------- Browser storage ----------
  async storageInfo() {
    const info = { persisted: null, usage: null, quota: null, persistent: this.isPersistent };
    try { info.persisted = await navigator.storage?.persisted?.(); } catch { /* not supported */ }
    try { const e = await navigator.storage?.estimate?.(); if (e) { info.usage = e.usage; info.quota = e.quota; } } catch { /* not supported */ }
    return info;
  }
  async requestPersistence() {
    try { return Boolean(await navigator.storage?.persist?.()); } catch { return false; }
  }

  // ---------- Demo mode ----------
  async setMode(mode) {
    this.mode = mode === 'demo' ? 'demo' : 'real';
    localStorage.setItem(MODE_KEY, this.mode);
    await this.#open();
  }

  async resetDemo() {
    if (this.mode !== 'demo') return;
    await this.store.clearAll();
    await this.#seedDemo();
    await this.reload();
  }

  async counts() { return this.store.counts(); }
}

export const repo = new Repository();
export { ValidationError };
