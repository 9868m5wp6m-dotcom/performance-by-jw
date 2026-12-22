// WHOOP connection: OAuth sign-in via WHOOP, token exchange through the user's own Cloudflare
// Worker (it holds the client secret), read-only sync into the import review queue.
// Tokens stay in this browser's localStorage and are never part of backups.
import { mapWhoopRecords, mapWhoopWorkouts, mergeWorkoutUpdate } from '../core/import/whoop.js';
import { iso, addDays } from '../core/dates.js';

export const WHOOP_CLIENT_ID = '718aee4b-a377-435a-a1d4-768f00377211';
const AUTH_URL = 'https://api.prod.whoop.com/oauth/oauth2/auth';
const SCOPES = 'offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement';
const KEY = 'pbjw-whoop';
const STATE_KEY = 'pbjw-whoop-state';
const AUTO_INTERVAL_MS = 2 * 3600_000;
// Bump to re-fetch 90 days once after the app learns to read new WHOOP fields.
const BACKFILL_VERSION = 2;

// Always the app's folder URL (…/performance-by-jw/), also when started as …/index.html from the home screen.
export const redirectURI = () => new URL('./', location.href).href.replace(/[?#].*$/, '');

export function whoopState() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function save(patch) {
  const next = { ...whoopState(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
export const isConnected = () => Boolean(whoopState().refreshToken || whoopState().accessToken);

export function normalizeProxyURL(value) {
  let v = String(value || '').trim();
  if (!v) return '';
  if (!/^https:\/\//i.test(v)) v = `https://${v.replace(/^http:\/\//i, '')}`;
  const u = new URL(v);
  if (!/\.workers\.dev$/i.test(u.hostname)) throw new Error('Die Adresse muss auf „.workers.dev“ enden.');
  return `https://${u.hostname}`;
}
export function setProxy(url) { return save({ proxyUrl: normalizeProxyURL(url) }); }
export function setAutoApprove(on) { return save({ autoApprove: Boolean(on) }); }

export async function pingProxy() {
  const { proxyUrl } = whoopState();
  if (!proxyUrl) throw new Error('Keine Zwischendienst-Adresse eingetragen.');
  let res;
  try { res = await fetch(`${proxyUrl}/ping`); } catch { throw new Error('Zwischendienst nicht erreichbar. Adresse prüfen.'); }
  if (!res.ok) throw new Error(`Zwischendienst antwortet mit Fehler ${res.status}.`);
  const body = await res.json();
  if (!body.secret) throw new Error('Zwischendienst läuft, aber das Secret WHOOP_CLIENT_SECRET fehlt.');
  return body;
}

export function startLogin() {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(STATE_KEY, JSON.stringify({ state, at: Date.now() }));
  const q = new URLSearchParams({ response_type: 'code', client_id: WHOOP_CLIENT_ID, redirect_uri: redirectURI(), scope: SCOPES, state });
  location.assign(`${AUTH_URL}?${q}`);
}

async function tokenRequest(body) {
  const { proxyUrl } = whoopState();
  if (!proxyUrl) throw new Error('Keine Zwischendienst-Adresse eingetragen.');
  const res = await fetch(`${proxyUrl}/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const detail = [data.error_hint, data.error_description].filter(Boolean).join(' – ');
    const base = data.error === 'secret_missing' ? 'Im Zwischendienst fehlt das Secret WHOOP_CLIENT_SECRET.' : data.error === 'invalid_client' ? 'WHOOP erkennt die Zugangsdaten nicht an (invalid_client). Meist passt das Client Secret bei Cloudflare nicht.' : `WHOOP hat die Anmeldung abgelehnt (${data.error || res.status}).`;
    const err = new Error(detail ? `${base} WHOOP sagt: ${detail}` : base);
    save({ lastError: { at: iso(new Date()), status: res.status, body: JSON.stringify(data).slice(0, 600) } });
    err.auth = res.status === 400 || res.status === 401;
    throw err;
  }
  return save({ accessToken: data.access_token, refreshToken: data.refresh_token || whoopState().refreshToken, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60_000 });
}

/** Handles the redirect back from WHOOP (?code=…&state=…). Returns null if the URL is not a WHOOP callback. */
export async function handleRedirect() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  history.replaceState(null, '', `${location.pathname}#/profile/whoop`);
  let expected = null;
  try { expected = JSON.parse(localStorage.getItem(STATE_KEY)); } catch { /* ignore */ }
  localStorage.removeItem(STATE_KEY);
  if (q.has('error')) return { ok: false, message: q.get('error') === 'access_denied' ? 'Zugriff bei WHOOP abgelehnt.' : `WHOOP meldet: ${q.get('error_description') || q.get('error')}` };
  if (!expected || expected.state !== q.get('state') || Date.now() - expected.at > 30 * 60_000) {
    return { ok: false, message: 'Die Anmeldung konnte nicht zugeordnet werden. Bitte in der App erneut auf „Mit WHOOP verbinden“ tippen.' };
  }
  try {
    await tokenRequest({ code: q.get('code') });
    save({ connectedAt: iso(new Date()) });
    return { ok: true };
  } catch (e) { return { ok: false, message: e.message }; }
}

async function accessToken() {
  const s = whoopState();
  if (s.accessToken && s.expiresAt > Date.now()) return s.accessToken;
  if (!s.refreshToken) throw Object.assign(new Error('Nicht mit WHOOP verbunden.'), { auth: true });
  return (await tokenRequest({ refresh_token: s.refreshToken })).accessToken;
}

async function getAll(path, start, end) {
  const out = [];
  let nextToken = null;
  for (let page = 0; page < 60; page++) {
    const q = new URLSearchParams({ start: iso(start), end: iso(end), limit: '25' });
    if (nextToken) q.set('nextToken', nextToken);
    const res = await fetch(`${whoopState().proxyUrl}${path}?${q}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
    if (res.status === 401) { save({ accessToken: null, expiresAt: 0 }); throw Object.assign(new Error('WHOOP-Anmeldung abgelaufen. Bitte neu verbinden.'), { auth: true }); }
    if (res.status === 429) throw new Error('WHOOP begrenzt gerade die Abrufe. Bitte später erneut versuchen.');
    if (!res.ok) throw new Error(`WHOOP-Abruf fehlgeschlagen (${res.status}).`);
    const body = await res.json();
    out.push(...(body.records || []));
    nextToken = body.next_token || body.nextToken;
    if (!nextToken) break;
  }
  return out;
}

let running = null;

/**
 * Fetches recent WHOOP data and stages it for review (or approves it directly if enabled).
 * Zwei Abrufe gleichzeitig würden jeden Wert doppelt eintragen: Der Vergleich gegen die schon
 * bekannten Einträge passiert, bevor der erste Lauf seine neuen Kandidaten geschrieben hat.
 * Deshalb: Ein gleichartiger Aufruf hängt sich an den laufenden an, ein Aufruf mit anderem
 * Zeitraum stellt sich dahinter an – niemals laufen zwei gleichzeitig.
 */
export function syncWhoop(repo, opts = {}) {
  const key = String(opts.days || 'auto');
  if (running && running.key === key) return running.promise;
  const after = running ? running.promise.catch(() => {}) : Promise.resolve();
  const entry = { key };
  entry.promise = after.then(() => doSyncWhoop(repo, opts)).finally(() => { if (running === entry) running = null; });
  running = entry;
  return entry.promise;
}

async function doSyncWhoop(repo, { days } = {}) {
  if (repo.mode === 'demo') throw new Error('Im Demo-Modus wird WHOOP nicht synchronisiert.');
  const s = whoopState();
  const end = new Date();
  const backfill = !days && (s.backfillVersion || 0) < BACKFILL_VERSION;
  const span = days || (backfill ? 90 : null);
  const start = span ? addDays(end, -span) : s.lastSyncAt ? addDays(new Date(s.lastSyncAt), -3) : addDays(end, -90);
  const auto = s.autoApprove !== false; // WHOOP values are taken over automatically unless switched off
  const [cycles, recoveries, sleeps, workouts] = [
    await getAll('/v2/cycle', start, end),
    await getAll('/v2/recovery', start, end),
    await getAll('/v2/activity/sleep', start, end),
    await getAll('/v2/activity/workout', start, end).catch((e) => { if (e.auth) throw e; return null; })
  ];
  const { samples, errors } = mapWhoopRecords({ cycles, recoveries, sleeps });
  // Workouts (heart rate, strain, zones) are stored directly: they only describe training already done.
  let activities = 0;
  if (workouts) {
    const mapped = mapWhoopWorkouts(workouts);
    errors.push(...mapped.errors);
    const known = new Map(repo.data.activities.map((a) => [a.id, a]));
    // Workouts corrected by hand keep the correction (sport, note) – WHOOP only updates the measured values.
    const changed = mapped.activities.map((a) => mergeWorkoutUpdate(known.get(a.id), a)).filter((a) => JSON.stringify(known.get(a.id)) !== JSON.stringify(a));
    if (changed.length) await repo.saveMany('activities', changed);
    activities = mapped.activities.length;
  }
  // Body data (max heart rate for zone labels); optional.
  try {
    const res = await fetch(`${whoopState().proxyUrl}/v2/user/measurement/body`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
    if (res.ok) {
      const b = await res.json();
      if (Number.isFinite(b.max_heart_rate)) await repo.saveSetting('whoopBody', { maxHeartRate: b.max_heart_rate, heightMeter: b.height_meter ?? null, weightKilogram: b.weight_kilogram ?? null, updatedAt: iso(end) });
    }
  } catch { /* optional */ }
  const staged = await repo.stageImports(samples, 'whoop');
  let approved = 0; let updated = 0;
  if (auto) {
    // Also take over values that are still waiting in the review queue from earlier syncs.
    const pending = repo.data.importQueue.filter((c) => c.origin === 'whoop' && c.status === 'pending').map((c) => c.id);
    if (pending.length) approved = (await repo.approveImports(pending)).approved;
    // Values of days that were still running at the last sync (e.g. today's strain) are refreshed.
    const byExt = new Map(repo.data.measurements.filter((m) => m.origin === 'whoop' && m.externalID).map((m) => [m.externalID, m]));
    const changed = samples.map((x) => { const old = byExt.get(x.externalID); return old && !old.editedByUser && old.value !== x.value ? { ...old, value: x.value, measuredAt: x.measuredAt } : null; }).filter(Boolean);
    if (changed.length) { await repo.saveMany('measurements', changed); updated = changed.length; }
  }
  save({ lastSyncAt: iso(end), ...(backfill || days >= 90 ? { backfillVersion: BACKFILL_VERSION } : {}), lastResult: { at: iso(end), workouts: activities, workoutsMissing: !workouts, fetched: samples.length, queued: auto ? 0 : staged.queuedForReview, approved, updated, duplicates: staged.duplicates, errors: errors.length, days: span || null } });
  return { ...staged, queuedForReview: auto ? 0 : staged.queuedForReview, approved, updated, errors, activities, workoutsMissing: !workouts };
}

/** Called on app start: syncs quietly if connected and the last sync is older than 6 hours. */
export async function autoSync(repo) {
  const s = whoopState();
  if (repo.mode === 'demo' || !isConnected() || !s.proxyUrl) return null;
  if (s.lastSyncAt && Date.now() - new Date(s.lastSyncAt).getTime() < AUTO_INTERVAL_MS) return null;
  return syncWhoop(repo);
}

export function disconnect() {
  const { proxyUrl, autoApprove } = whoopState();
  localStorage.setItem(KEY, JSON.stringify({ proxyUrl, autoApprove }));
}
