// Hevy live import (needs Hevy Pro): reads workouts through the user's own Cloudflare Worker.
// The Hevy API key is stored ONLY as a Worker secret (HEVY_API_KEY). The app sends an app key
// (a random passphrase the user also stores in the Worker as HEVY_APP_KEY) so nobody else can
// read the workouts through the Worker. Nothing from Hevy is written back.
import { mapHevyWorkout, hevyId, sameSession } from '../core/import/hevy.js';
import { whoopState } from './whoop.js';

const KEY = 'pbjw-hevy';
const AUTO_INTERVAL_MS = 30 * 60_000;
const FIRST_SYNC_DAYS = 365;
const MAX_PAGES = 60;

export function hevyState() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save(patch) { const next = { ...hevyState(), ...patch }; localStorage.setItem(KEY, JSON.stringify(next)); return next; }
export const proxyURL = () => hevyState().proxyUrl || whoopState().proxyUrl || '';
export const isConfigured = () => Boolean(proxyURL() && hevyState().appKey);
export function setAppKey(v) { return save({ appKey: String(v || '').trim() }); }
export function setHevyProxy(v) { return save({ proxyUrl: String(v || '').trim().replace(/\/+$/, '') }); }
export function resetHevy() { const { proxyUrl, appKey } = hevyState(); localStorage.setItem(KEY, JSON.stringify({ proxyUrl, appKey })); }
export function newAppKey() { return Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 28); }

async function get(path, params = {}) {
  const base = proxyURL(); const { appKey } = hevyState();
  if (!base) throw new Error('Keine Worker-Adresse eingetragen (die gleiche wie bei WHOOP).');
  if (!appKey) throw new Error('Kein App-Schlüssel eingetragen.');
  let res;
  try { res = await fetch(`${base}/hevy${path}?${new URLSearchParams(params)}`, { headers: { 'X-App-Key': appKey } }); } catch { throw new Error('Worker nicht erreichbar. Internet und Adresse prüfen.'); }
  if (res.status === 401) throw new Error('App-Schlüssel stimmt nicht mit HEVY_APP_KEY im Worker überein.');
  if (res.status === 501) throw new Error('Im Worker fehlt das Secret HEVY_API_KEY oder HEVY_APP_KEY.');
  if (res.status === 404 && path === '/v1/workouts/count') throw new Error('Der Worker kennt Hevy noch nicht – bitte den neuen Worker-Code einfügen und „Deploy“ drücken.');
  if (res.status === 403) throw new Error('Hevy lehnt den API-Schlüssel ab (Hevy Pro aktiv? Schlüssel richtig kopiert?).');
  if (res.status === 429) throw new Error('Hevy: zu viele Anfragen – bitte später erneut versuchen.');
  if (!res.ok) throw new Error(`Hevy/Worker antwortet mit Fehler ${res.status}.`);
  return res.json();
}

export async function testHevy() { const r = await get('/v1/workouts/count'); return { count: r.workout_count ?? null }; }

async function upsert(repo, raw, result) {
  let w;
  try { w = mapHevyWorkout(raw); } catch (e) { result.invalid++; return; }
  if (!w) return;
  const existing = repo.data.strength.find((x) => x.id === w.id);
  if (existing) {
    if (existing.updatedAt && existing.updatedAt === w.updatedAt) { result.unchanged++; return; }
    // Eine Korrektur von Hand bleibt stehen. Sonst macht der nächste Abruf aus Hevy sie wieder
    // zunichte, ohne dass man es merkt.
    if (existing.editedByUser) { result.skipped++; return; }
    await repo.save('strength', w); result.updated++; return;
  }
  const twin = sameSession(repo.data.strength, w);
  if (twin) {
    const hasVBT = repo.data.vbt.some((v) => v.workoutID === twin.id);
    // Erst das neue Training speichern, dann das von Hand eingetippte entfernen. Vorher war es
    // umgekehrt: Brach dazwischen etwas ab (App geschlossen, Verbindung weg), war das eigene
    // Training weg. So bleibt im schlimmsten Fall ein Eintrag doppelt stehen – sichtbar und
    // von Hand zu löschen, statt still verschwunden.
    if (twin.origin === 'text-import' && !hasVBT) { await repo.save('strength', w); await repo.remove('strength', twin.id); result.replaced++; return; }
    result.skipped++; return;
  }
  await repo.save('strength', w); result.added++;
}

/** Full import (first time: last 365 days) or incremental via events since the last sync. */
export async function syncHevy(repo, { full = false } = {}) {
  if (repo.mode !== 'real') throw new Error('Im Demo-Modus wird nichts aus Hevy übernommen.');
  const st = hevyState(); const startedAt = new Date().toISOString();
  const result = { added: 0, updated: 0, replaced: 0, deleted: 0, skipped: 0, unchanged: 0, invalid: 0, mode: full || !st.since ? 'full' : 'events' };
  if (result.mode === 'full') {
    const cutoff = Date.now() - FIRST_SYNC_DAYS * 86_400_000;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await get('/v1/workouts', { page, pageSize: 10 });
      const list = r.workouts || [];
      for (const w of list) if (new Date(w.start_time).getTime() >= cutoff) await upsert(repo, w, result);
      // `|| 0` hätte nach Seite 1 abgebrochen, wenn Hevy keine Seitenzahl mitschickt – der Rest
      // des Jahres wäre stillschweigend übersprungen worden. Fehlt die Angabe, entscheidet die
      // Liste selbst: eine leere oder angebrochene Seite ist das Ende.
      if (!list.length || (r.page_count && page >= r.page_count) || list.length < 10 || list.some((w) => new Date(w.start_time).getTime() < cutoff)) break;
    }
  } else {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await get('/v1/workouts/events', { page, pageSize: 10, since: st.since });
      for (const ev of r.events || []) {
        if (ev.type === 'deleted' && ev.id) { const id = hevyId(ev.id); if (repo.data.strength.some((x) => x.id === id)) { await repo.remove('strength', id); result.deleted++; } }
        else if (ev.workout) await upsert(repo, ev.workout, result);
      }
      const evs = r.events || [];
      if (!evs.length || (r.page_count && page >= r.page_count) || evs.length < 10) break;
    }
  }
  save({ since: startedAt, lastSyncAt: startedAt, lastResult: { ...result, at: startedAt }, lastError: null });
  return result;
}

export async function autoSyncHevy(repo) {
  if (!isConfigured() || repo.mode !== 'real') return null;
  const last = hevyState().lastSyncAt ? new Date(hevyState().lastSyncAt).getTime() : 0;
  if (Date.now() - last < AUTO_INTERVAL_MS) return null;
  try { return await syncHevy(repo); } catch (e) { save({ lastError: e.message, lastSyncAt: new Date().toISOString() }); throw e; }
}
