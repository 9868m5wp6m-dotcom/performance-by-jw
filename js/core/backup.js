// Versioned backup format, migrations, validation, Swift-export conversion and CSV tables.
// Pure functions (no browser APIs) so they can be unit-tested in Node.
import { DATA_SCHEMA_VERSION, validateMeasurement, validateSwimSession, validateStrengthWorkout, validateMeal, validateWellness, validateRace, validateGoal, validateVBT, validatePlan, validateTargets, makeSwimRep, validateRoutine, validateActivity, validateSupplementIntake } from './model.js';
import { toCSV } from './import/csv.js';
import { isValidDate, iso } from './dates.js';

export const BACKUP_FORMAT = 'performance-by-jw-backup';
export const COLLECTIONS = ['measurements', 'swims', 'strength', 'meals', 'wellness', 'races', 'plans', 'goals', 'vbt', 'importQueue', 'externalRecords', 'routines', 'activities', 'supplementIntakes'];
// Alle Einstellungen, die die App speichert. Diese Liste entscheidet beim Wiederherstellen,
// was aus der Datei übernommen wird – fehlt ein Schlüssel hier, wird er beim Wiederherstellen
// GELÖSCHT (replaceAll leert den Speicher zuerst). `tests/settingsKeys.test.mjs` vergleicht die
// Liste mit allen `saveSetting('…')`-Aufrufen im Quelltext, damit sie nicht wieder auseinanderläuft.
export const SETTINGS_KEYS = ['profile', 'targets', 'reminders', 'aiConsent', 'recStates', 'chat', 'aiCoach',
  'aiGoalUpdates', 'cssTest', 'diagnostics', 'exerciseRest', 'healthBuffer', 'healthImport', 'lastExportAt',
  'manualMaxes', 'qualifications', 'strengthSlots', 'supplementAsk', 'supplementDoses', 'whoopBody'];

const VALIDATORS = {
  measurements: validateMeasurement, swims: validateSwimSession, strength: validateStrengthWorkout, meals: validateMeal,
  wellness: validateWellness, races: validateRace, goals: validateGoal, vbt: validateVBT, plans: validatePlan, routines: validateRoutine, activities: validateActivity, supplementIntakes: validateSupplementIntake
};

export function emptyData() {
  const d = {};
  for (const c of COLLECTIONS) d[c] = [];
  d.settings = {};
  return d;
}

export function buildBackup(data, exportedAt = new Date()) {
  const payload = {};
  for (const c of COLLECTIONS) payload[c] = data[c] || [];
  return { format: BACKUP_FORMAT, schemaVersion: DATA_SCHEMA_VERSION, exportedAt: iso(exportedAt), app: 'Performance by JW (Web)', data: payload, settings: data.settings || {} };
}

/** Data migrations for backups written by older web versions. Add steps as `from → from+1`. */
const MIGRATIONS = {
  // 0 → 1: pre-release drafts stored race splits as `splits`; normalise to `splitsSeconds`.
  0: (b) => {
    for (const r of b.data.races || []) if (!r.splitsSeconds) { r.splitsSeconds = r.splits || []; delete r.splits; }
    return b;
  }
};

export function migrateBackup(backup) {
  let b = JSON.parse(JSON.stringify(backup));
  let v = Number.isInteger(b.schemaVersion) ? b.schemaVersion : 0;
  if (v > DATA_SCHEMA_VERSION) throw new Error(`Die Sicherung stammt aus einer neueren App-Version (Schema ${v}). Bitte die App aktualisieren.`);
  const applied = [];
  while (v < DATA_SCHEMA_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`Keine Migration von Schema ${v} vorhanden.`);
    b = step(b);
    applied.push(`${v} → ${v + 1}`);
    v += 1;
    b.schemaVersion = v;
  }
  return { backup: b, applied };
}

/** Detects and converts the JSON export of the Swift/SQLite app (PerformanceExportBundle). */
export function isSwiftExport(obj) {
  return obj && !obj.format && Array.isArray(obj.measurements) && Array.isArray(obj.swims) && Array.isArray(obj.strength) && 'exportedAt' in obj;
}

export function fromSwiftExport(obj) {
  const fixDate = (v) => (isValidDate(v) ? iso(v) : v);
  const data = {
    measurements: (obj.measurements || []).map((m) => ({ ...m, measuredAt: fixDate(m.measuredAt), externalID: m.externalID ?? null, isEstimate: Boolean(m.isEstimate) })),
    swims: (obj.swims || []).map((s) => ({ ...s, date: fixDate(s.date), notes: s.notes || '', reps: (s.reps || []).map((r) => makeSwimRep(r)) })),
    strength: (obj.strength || []).map((w) => ({ ...w, date: fixDate(w.date), programName: w.programName ?? null, notes: w.notes || '', sets: (w.sets || []).map((s) => ({ ...s, rir: s.rir ?? null })) })),
    meals: (obj.meals || []).map((m) => ({ ...m, date: fixDate(m.date) })),
    wellness: (obj.wellness || []).map((c) => ({ ...c, date: fixDate(c.date), notes: c.notes || '' })),
    races: (obj.races || []).map((r) => ({ ...r, date: fixDate(r.date), competition: r.competition ?? null, splitsSeconds: r.splitsSeconds || [] })),
    plans: (obj.trainingPlans || []).map((p) => ({ ...p, startDate: fixDate(p.startDate), endDate: fixDate(p.endDate), weeklyFocus: p.weeklyFocus || [], notes: p.notes || '',
      sessions: (p.sessions || []).map((s) => ({ ...s, date: fixDate(s.date), swimReps: s.swimReps || [], strengthSets: s.strengthSets || [], notes: s.notes || '', focus: s.focus || '' })) })),
    goals: [], vbt: [], importQueue: [], externalRecords: []
  };
  const settings = {};
  if (obj.nutritionTargets) settings.targets = { ...obj.nutritionTargets, updatedAt: fixDate(obj.nutritionTargets.updatedAt) };
  return { format: BACKUP_FORMAT, schemaVersion: DATA_SCHEMA_VERSION, exportedAt: fixDate(obj.exportedAt), app: 'Swift-Export (konvertiert)', data, settings };
}

/** Validates every record; returns a report instead of throwing so the UI can show a preview. */
export function inspectBackup(raw) {
  const report = { ok: false, errors: [], warnings: [], counts: {}, invalid: {}, migrations: [], source: 'web' };
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { report.errors.push('Die Datei ist kein gültiges JSON.'); return report; }
  }
  if (isSwiftExport(obj)) { obj = fromSwiftExport(obj); report.source = 'swift'; report.warnings.push('Swift-Export erkannt: Daten werden in das Web-Format konvertiert. VBT, Wettkampfziele und Profil sind im Swift-Export nicht enthalten.'); }
  if (!obj || obj.format !== BACKUP_FORMAT || typeof obj.data !== 'object') { report.errors.push('Unbekanntes Dateiformat. Erwartet wird eine Sicherung aus Performance by JW.'); return report; }
  let backup;
  try { const m = migrateBackup(obj); backup = m.backup; report.migrations = m.applied; } catch (e) { report.errors.push(e.message); return report; }
  const ids = new Set();
  for (const c of COLLECTIONS) {
    const items = Array.isArray(backup.data[c]) ? backup.data[c] : [];
    report.counts[c] = items.length;
    const valid = [];
    for (const item of items) {
      const key = item.id || item.key;
      if (!key) { report.invalid[c] = (report.invalid[c] || 0) + 1; continue; }
      if (ids.has(`${c}:${key}`)) { report.warnings.push(`Doppelte ID in ${c}: ${key}`); continue; }
      try { VALIDATORS[c]?.(item); ids.add(`${c}:${key}`); valid.push(item); } catch (e) {
        report.invalid[c] = (report.invalid[c] || 0) + 1;
        if (report.warnings.length < 25) report.warnings.push(`${c}: ${e.message}`);
      }
    }
    backup.data[c] = valid;
  }
  const strengthIDs = new Set(backup.data.strength.map((w) => w.id));
  const orphanVBT = backup.data.vbt.filter((v) => !strengthIDs.has(v.workoutID));
  if (orphanVBT.length) { report.warnings.push(`${orphanVBT.length} VBT-Messungen ohne zugehöriges Kraftworkout werden nicht importiert.`); backup.data.vbt = backup.data.vbt.filter((v) => strengthIDs.has(v.workoutID)); }
  if (backup.settings?.targets) { try { validateTargets(backup.settings.targets); } catch (e) { report.warnings.push(`Ernährungsziel ignoriert: ${e.message}`); delete backup.settings.targets; } }
  // Nur bekannte Einstellungen übernehmen. Eine fremde oder manipulierte Datei soll keine
  // Schlüssel anlegen können, die die App gar nicht kennt (und die dann in jeder weiteren
  // Sicherung mitwandern würden).
  if (backup.settings && typeof backup.settings === 'object') {
    const kept = {};
    for (const k of SETTINGS_KEYS) if (Object.hasOwn(backup.settings, k)) kept[k] = backup.settings[k];
    const dropped = Object.keys(backup.settings).filter((k) => !SETTINGS_KEYS.includes(k));
    if (dropped.length) report.warnings.push(`Unbekannte Einstellungen übersprungen: ${dropped.slice(0, 5).join(', ')}`);
    backup.settings = kept;
  }
  report.ok = true;
  report.backup = backup;
  return report;
}

// ---------------- CSV tables ----------------
export function csvTables(data) {
  const t = {};
  t.messwerte = toCSV(['id', 'measured_at', 'kind', 'value', 'unit', 'origin', 'is_estimate', 'external_id'],
    (data.measurements || []).map((m) => ({ id: m.id, measured_at: m.measuredAt, kind: m.kind, value: m.value, unit: m.unit, origin: m.origin, is_estimate: m.isEstimate, external_id: m.externalID })));
  t.schwimmen = toCSV(['session_id', 'date', 'title', 'planned', 'course_m', 'rep_id', 'distance_m', 'stroke', 'intensity', 'target_s', 'actual_s', 'rest_s', 'completed', 'splits_s', 'stroke_rate', 'rep_notes', 'rpe', 'session_notes'],
    (data.swims || []).flatMap((s) => s.reps.map((r) => ({ session_id: s.id, date: s.date, title: s.title, planned: s.planned, course_m: s.courseMeters, rep_id: r.id, distance_m: r.distanceMeters, stroke: r.stroke, intensity: r.intensity, target_s: r.targetSeconds, actual_s: r.actualSeconds, rest_s: r.restSeconds, completed: r.completed, splits_s: (r.splitsSeconds || []).join('|'), stroke_rate: r.strokeRate, rep_notes: r.notes, rpe: s.rpe, session_notes: s.notes }))));
  t.startspruenge = toCSV(['session_id', 'date', 'start_id', 'start_type', 'stroke', 'time_15m_s', 'reaction_s', 'breakout_m', 'dolphin_kicks', 'notes'],
    (data.swims || []).flatMap((s) => (s.starts || []).map((st) => ({ session_id: s.id, date: s.date, start_id: st.id, start_type: st.type, stroke: st.stroke, time_15m_s: st.time15Seconds, reaction_s: st.reactionSeconds, breakout_m: st.breakoutMeters, dolphin_kicks: st.dolphinKicks, notes: st.notes }))));
  t.kraft = toCSV(['workout_id', 'date', 'training_day', 'program', 'set_id', 'exercise', 'set_number', 'reps', 'weight_kg', 'rir', 'completed', 'origin'],
    (data.strength || []).flatMap((w) => w.sets.map((s) => ({ workout_id: w.id, date: w.date, training_day: w.trainingDay, program: w.programName, set_id: s.id, exercise: s.exercise, set_number: s.setNumber, reps: s.reps, weight_kg: s.weightKg, rir: s.rir, completed: s.completed, origin: w.origin || 'manual' }))));
  t.vbt = toCSV(['id', 'measured_at', 'workout_id', 'set_id', 'exercise', 'load_kg', 'mean_velocity_ms', 'peak_velocity_ms', 'mean_power_w', 'peak_power_w', 'origin'],
    (data.vbt || []).map((v) => ({ id: v.id, measured_at: v.measuredAt, workout_id: v.workoutID, set_id: v.strengthSetID, exercise: v.exercise, load_kg: v.loadKg, mean_velocity_ms: v.meanVelocityMetersPerSecond, peak_velocity_ms: v.peakVelocityMetersPerSecond, mean_power_w: v.meanPowerWatts, peak_power_w: v.peakPowerWatts, origin: v.origin })));
  t.mahlzeiten = toCSV(['id', 'date', 'meal_type', 'name', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'origin'],
    (data.meals || []).map((m) => ({ id: m.id, date: m.date, meal_type: m.mealType, name: m.name, kcal: m.calories, protein_g: m.proteinGrams, carbs_g: m.carbohydrateGrams, fat_g: m.fatGrams, fiber_g: m.fiberGrams, origin: m.origin })));
  t.checkins = toCSV(['id', 'date', 'fatigue', 'soreness', 'motivation', 'leg_fatigue', 'upper_body_fatigue', 'sleep_quality', 'notes'],
    (data.wellness || []).map((c) => ({ id: c.id, date: c.date, fatigue: c.fatigue, soreness: c.soreness, motivation: c.motivation, leg_fatigue: c.legFatigue, upper_body_fatigue: c.upperBodyFatigue, sleep_quality: c.sleepQuality, notes: c.notes })));
  t.wettkampf = toCSV(['id', 'date', 'event', 'course', 'result_type', 'time_s', 'reaction_s', 'splits_s', 'competition', 'conditions', 'taper'],
    (data.races || []).map((r) => ({ id: r.id, date: r.date, event: r.event, course: r.course, result_type: r.resultType, time_s: r.timeSeconds, reaction_s: r.reactionSeconds, splits_s: (r.splitsSeconds || []).join('|'), competition: r.competition, conditions: r.conditions, taper: r.taperState })));
  t.wettkampfziele = toCSV(['id', 'competition', 'date', 'event', 'course', 'target_s', 'priority', 'notes'],
    (data.goals || []).map((g) => ({ id: g.id, competition: g.competitionName, date: g.competitionDate, event: g.event, course: g.course, target_s: g.targetSeconds, priority: g.priority, notes: g.notes })));
  t.trainingsplaene = toCSV(['plan_id', 'plan', 'status', 'plan_start', 'plan_end', 'session_id', 'date', 'kind', 'title', 'focus', 'planned_m', 'duration_min', 'session_status'],
    (data.plans || []).flatMap((p) => (p.sessions.length ? p.sessions : [{}]).map((s) => ({ plan_id: p.id, plan: p.name, status: p.status, plan_start: p.startDate, plan_end: p.endDate, session_id: s.id, date: s.date, kind: s.kind, title: s.title, focus: s.focus, planned_m: s.plannedMeters, duration_min: s.plannedDurationMinutes, session_status: s.status }))));
  return t;
}
