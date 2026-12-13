// Shared page fragments.
import { html, icon, confirmDialog, toast, metric, download } from '../dom.js';
import { iso as isoDate, dayKey as dayKeyOf } from '../../core/dates.js';
import { fmt } from '../../core/util.js';
import { formatTime } from '../../core/dates.js';
import { daysBetween } from '../../core/dates.js';
import { sportLabel } from '../../core/import/whoop.js';
import { inspectBackup } from '../../core/backup.js';

/** Back/after-save target: pages opened from the home screen's quick actions return home. */
/** Where "back" leads: an explicit ?back=#/… wins, ?from=home → Home, else the fallback. */
export const backTo = (params, fallback) => (String(params?.query?.back || '').startsWith('#/') ? params.query.back : params?.query?.from === 'home' ? '#/home' : fallback);

export function demoBanner(repo) {
  if (repo.mode !== 'demo') return '';
  return html`<div class="banner-strip demo" role="note">${icon('flask')}<div class="grow"><strong>Demo-Modus mit Beispieldaten</strong>
    <p class="small muted">Du siehst erfundene Beispieldaten in einer getrennten Datenbank. Deine echten Daten bleiben unberührt.</p>
    <a class="btn small" href="#/profile/demo">Demo-Modus verwalten</a></div></div>`;
}

export function storageBanner(repo) {
  // The backup reminder itself lives in the Home reminders (weekly); this only warns about missing storage.
  if (!repo.isPersistent) {
    return html`<div class="banner-strip warn" role="alert">${icon('alert')}<div class="grow"><strong>Daten werden nicht gespeichert</strong>
      <p class="small">Dieser Browser erlaubt keinen lokalen Speicher (z. B. privater Modus). Eingaben gehen beim Schließen verloren.</p></div></div>`;
  }
  return '';
}

/** Backup age in whole days (null = never) and whether a new backup is due (≥ 7 days). */
export function backupState(repo, now = new Date()) {
  const last = repo.setting('lastExportAt');
  const days = last ? Math.max(0, daysBetween(last, now)) : null;
  return { last, days, due: days === null || days >= 7, text: days === null ? 'noch keine Sicherung' : days === 0 ? 'heute gesichert' : days === 1 ? 'gestern gesichert' : `zuletzt vor ${days} Tagen gesichert` };
}

/** Binds a delete button; asks for confirmation and navigates afterwards. */
export function bindDelete(root, selector, { repo, collection, id, what, back, extra = '' }) {
  const btn = root.querySelector(selector);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `${what} löschen?`, body: `Dieser Eintrag wird dauerhaft aus dem lokalen Speicher entfernt. ${extra}`, confirmLabel: 'Löschen', danger: true });
    if (!ok) return;
    const r = await repo.remove(collection, id);
    toast(r.cascaded ? `${what} gelöscht (inkl. ${r.cascaded} VBT-Messungen).` : `${what} gelöscht.`);
    location.hash = back;
  });
}

export const courseLabel = (c) => (String(c) === '50m' || Number(c) === 50 ? '50-m-Becken' : '25-m-Becken');

const ZONE_LABELS = ['Zone 0 · < 50 %', 'Zone 1 · 50–60 %', 'Zone 2 · 60–70 %', 'Zone 3 · 70–80 %', 'Zone 4 · 80–90 %', 'Zone 5 · 90–100 %'];

/** Heart rate card for a WHOOP workout (aggregates only: WHOOP does not provide the HR curve). */
export function activityCard(a, { title = 'Herzfrequenz (WHOOP)' } = {}) {
  if (!a) return '';
  const minutes = Math.round((new Date(a.end) - new Date(a.start)) / 60000);
  const zones = a.zoneMinutes || [];
  const maxZone = Math.max(1, ...zones);
  return html`<div class="card"><div class="card-head"><h2>${icon('heart')} ${title}</h2><span class="badge accent">WHOOP</span></div>
    <div class="metrics">${metric('Ø Herzfrequenz', fmt(a.averageHeartRate), { unit: 'bpm' })}${metric('Max. Herzfrequenz', fmt(a.maxHeartRate), { unit: 'bpm' })}${metric('Strain', fmt(a.strain, 1))}${metric('Energie', fmt(a.kilocalories), { unit: 'kcal', est: true })}</div>
    <p class="muted small" style="margin:8px 0 0">${sportLabel(a.sport)} · ${formatTime(a.start)}–${formatTime(a.end)} · ${minutes} min${a.percentRecorded !== null && a.percentRecorded < 90 ? ` · nur ${fmt(a.percentRecorded)} % aufgezeichnet` : ''}</p>
    ${zones.some((z) => z > 0) ? html`<h3>Zeit in Herzfrequenz-Zonen <span class="muted tiny">(% der max. HF)</span></h3>
      <div class="zone-bars" role="table" aria-label="Minuten pro Herzfrequenz-Zone">${zones.map((z, i) => html`<div class="zone-row" role="row"><span role="cell" class="small">${ZONE_LABELS[i]}</span><span class="zone-track" role="cell"><span class="zone-fill" style="width:${Math.round((z / maxZone) * 100)}%"></span></span><span role="cell" class="small num">${fmt(z, z < 10 ? 1 : 0)} min</span></div>`)}</div>` : ''}
  </div>`;
}

export const hrBadge = (a) => (a?.averageHeartRate ? html` <span class="badge" title="Ø Herzfrequenz laut WHOOP">${icon('heart', { size: 11 })} ${a.averageHeartRate}</span>` : '');


/** Shares/saves a file. On iPhone/iPad the share sheet opens ("In Dateien sichern"); elsewhere it downloads. Returns false if cancelled. */
export async function shareFile(name, content, type = 'application/json') {
  let file = null;
  try { file = new File([content], name, { type }); } catch { file = null; }
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (e) { if (e?.name === 'AbortError') return false; }
  }
  download(name, content, type);
  return true;
}

export const fileStamp = (d = new Date()) => `${dayKeyOf(d)}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;

/** Saves a JSON backup. On iPhone/iPad the share sheet opens ("In Dateien sichern" → iCloud Drive). */
export async function exportBackup(repo) {
  const d = new Date();
  const json = JSON.stringify(repo.backup(), null, 2);
  // Check the file before handing it out: it must be readable by the restore function.
  const check = inspectBackup(json);
  const invalid = Object.values(check.invalid || {}).reduce((a, b) => a + b, 0);
  if (!check.ok) { toast(`Sicherung fehlerhaft: ${check.errors[0] || 'unbekannter Fehler'}`, { error: true, ms: 6000 }); return false; }
  repo.requestPersistence?.(); // ask the browser to protect the local data as well (silent)
  const ok = await shareFile(`performance-by-jw_${repo.mode === 'demo' ? 'DEMO_' : ''}${fileStamp(d)}.json`, json);
  if (!ok) return false;
  const total = Object.values(check.counts).reduce((a, b) => a + b, 0) - invalid;
  if (repo.mode === 'real') await repo.saveSetting('lastExportAt', isoDate(d));
  toast(`Sicherung geprüft und erstellt: ${fmt(total)} Einträge${invalid ? `, ${invalid} fehlerhafte übersprungen` : ''}. Tipp: in „Dateien“ → iCloud Drive ablegen.`, { ms: 6000 });
  return true;
}
