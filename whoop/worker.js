// Performance by JW – WHOOP-Zwischendienst für Cloudflare Workers (kostenloser Tarif).
//
// Aufgabe: Der WHOOP-Zugangsschlüssel (Client Secret) darf nicht in der Web-App liegen.
// Dieser Dienst hält ihn als Cloudflare-Secret und leitet nur weiter. Er speichert NICHTS:
// keine Gesundheitsdaten, keine Tokens, keine Protokolle.
//
// Einrichtung: Diesen Code in einen neuen Worker einfügen, dann unter
// Settings → Variables and Secrets ein Secret namens WHOOP_CLIENT_SECRET anlegen.
//
// Optional Hevy (nur mit Hevy Pro): zusätzlich zwei Secrets anlegen:
//   HEVY_API_KEY – dein API-Schlüssel von hevy.com → Settings → Developer
//   HEVY_APP_KEY – der App-Schlüssel, den die App unter Profil → Hevy anzeigt
// Der Hevy-Schlüssel bleibt nur hier im Worker. Ohne passenden App-Schlüssel liefert der Worker nichts.
//
// Optional Apple Health: damit der iOS-Kurzbefehl die Werte nur als Text abschicken muss und sich
// NICHT um Dateinamen, Base64 und GitHub-„sha“ kümmern muss, legt dieser Worker die Datei selbst ab.
// Dafür drei Secrets anlegen:
//   HEALTH_KEY       – der Schlüssel, den die App unter Erholung → Apple Health anzeigt
//   DATA_REPO        – dein privates Daten-Repository, z. B. name/performance-daten
//   DATA_REPO_TOKEN  – ein GitHub-Token NUR für dieses Repository (Contents: Read and write)
// Der Worker schreibt ausschließlich nach eingang/health/ und liest dort nichts.
//
// Optional Mitteilungen (Erinnerungen aufs Sperrbildschirm): zusätzlich ein Secret
//   VAPID_PRIVATE_JWK – der private Schlüssel, den die App unter Profil → Erinnerungen anzeigt
// und einen Cron Trigger „* * * * *“ (Settings → Trigger Events → Cron Triggers).
// Der Worker liest dann push/config.json aus demselben Repository. Darin stehen nur Geräte-Adresse
// und Uhrzeiten – KEINE Texte. Er klopft zur Minute an; welcher Text erscheint, entscheidet das
// Gerät selbst. DATA_REPO und DATA_REPO_TOKEN von oben werden mitbenutzt.

const CLIENT_ID = '718aee4b-a377-435a-a1d4-768f00377211';
const APP_ORIGIN = 'https://9868m5wp6m-dotcom.github.io';
const REDIRECT_URI = 'https://9868m5wp6m-dotcom.github.io/performance-by-jw/';
const WHOOP = 'https://api.prod.whoop.com';
const HEVY = 'https://api.hevyapp.com';
// Nur lesende Hevy-Endpunkte (Trainings, Änderungen, Anzahl).
const HEVY_PATHS = /^\/v1\/workouts(\/events|\/count)?$/;

// Nur lesende Endpunkte, die die App braucht.
const ALLOWED_PATHS = /^\/v2\/(recovery|cycle|activity\/sleep|activity\/workout|user\/profile\/basic|user\/measurement\/body)$/;

const CORS = {
  'Access-Control-Allow-Origin': APP_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-App-Key, X-Health-Key',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
};

function reply(body, status = 200) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}

async function token(request, env) {
  if (!env.WHOOP_CLIENT_SECRET) return reply({ error: 'secret_missing' }, 500);
  let input;
  try { input = await request.json(); } catch { return reply({ error: 'bad_request' }, 400); }
  const form = new URLSearchParams({ client_id: CLIENT_ID });
  if (typeof input.code === 'string' && input.code) {
    form.set('grant_type', 'authorization_code');
    form.set('code', input.code);
    form.set('redirect_uri', REDIRECT_URI);
  } else if (typeof input.refresh_token === 'string' && input.refresh_token) {
    form.set('grant_type', 'refresh_token');
    form.set('refresh_token', input.refresh_token);
    form.set('scope', 'offline');
  } else {
    return reply({ error: 'bad_request' }, 400);
  }
  const secret = env.WHOOP_CLIENT_SECRET.trim();
  form.set('client_secret', secret);
  let res = await fetch(`${WHOOP}/oauth/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form
  });
  let text = await res.text();
  // Some OAuth servers only accept the secret as HTTP Basic auth: retry once that way.
  if (res.status === 401 || /invalid_client/.test(text)) {
    const basic = new URLSearchParams(form);
    basic.delete('client_secret');
    const retry = await fetch(`${WHOOP}/oauth/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${btoa(`${encodeURIComponent(CLIENT_ID)}:${encodeURIComponent(secret)}`)}` },
      body: basic
    });
    const retryText = await retry.text();
    if (retry.ok) return reply(retryText, retry.status);
    text = retryText; res = retry;
  }
  return reply(text, res.status);
}

async function api(request, url) {
  if (!ALLOWED_PATHS.test(url.pathname)) return reply({ error: 'not_allowed' }, 404);
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer [\w.~+/=-]+$/.test(auth)) return reply({ error: 'unauthorized' }, 401);
  const res = await fetch(`${WHOOP}/developer${url.pathname}${url.search}`, { headers: { Authorization: auth } });
  return reply(await res.text(), res.status);
}

// Constant-time comparison so the app key cannot be guessed character by character.
function sameKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- Apple Health ----------
// Der Kurzbefehl schickt die Zeilen als reinen Text; Name, Kodierung und GitHub macht der Worker.
const HEALTH_MAX_BYTES = 64 * 1024;
const HEALTH_PATH = 'eingang/health';

/** Dateiname nach UTC-Zeit, damit die App die älteste Datei zuerst übernimmt (sie sortiert nach Namen). */
export function healthFileName(date, suffix) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${p(date.getUTCMonth() + 1)}-${p(date.getUTCDate())}`
    + `_${p(date.getUTCHours())}-${p(date.getUTCMinutes())}-${p(date.getUTCSeconds())}`
    + `_${suffix}.txt`;
}

/** Base64 über UTF-8: btoa allein verschluckt Umlaute wie in „Molybdän“. */
export function toBase64(value) {
  let bin = '';
  for (const b of new TextEncoder().encode(value)) bin += String.fromCharCode(b);
  return btoa(bin);
}

function plain(body, status = 200) {
  // Der CORS-Kopf ist nur dafür da, dass die App selbst die Antwort lesen darf (Test-Knopf).
  // Dem Kurzbefehl ist er egal. Wer anklopfen darf, entscheidet weiterhin allein der Schlüssel.
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': APP_ORIGIN, Vary: 'Origin' }
  });
}

const HEALTH_JSON_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Apple-Kennung → Bezeichnung, die der Parser der App schon kennt (er liest deutsche und englische
 * Namen). Bewusst eng gefasst: „BodyMassIndex“ darf nicht durchrutschen, weil der Parser „body mass“
 * als Gewicht liest und der BMI dann als Kilogramm ankäme.
 */
export function healthLabel(identifier) {
  const id = String(identifier || '');
  const q = id.replace(/^HKQuantityTypeIdentifier/, '');
  if (q === id || !q) return null;
  if (q === 'BodyMass') return 'Body Mass';
  if (q === 'StepCount') return 'Step Count';
  if (!q.startsWith('Dietary')) return null;
  const rest = q.slice(7);
  // „EnergyConsumed“ → „Energy Consumed“, „VitaminB12“ → „Vitamin B12“
  return rest ? rest.replace(/([a-z])([A-Z])/g, '$1 $2').trim() : null;
}

/** Tag in der Zeitzone des Nutzers, als JJJJ-MM-TT. Ein Abendessen um 23:30 Uhr gehört sonst auf den Vortag. */
export function localDay(date, zone) {
  try {
    const out = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : null;
  } catch { return null; }
}

/** JSON einer Health-Export-App → „Bezeichnung;Tag;Wert;Einheit“, also genau das Format, das die App schon einliest. */
export function healthLines(payload, zone = 'Europe/Berlin') {
  const data = payload && typeof payload === 'object' ? payload.data : null;
  if (!data || typeof data !== 'object') return [];
  const lines = [];
  for (const [identifier, samples] of Object.entries(data)) {
    const label = healthLabel(identifier);
    if (!label || !Array.isArray(samples)) continue;
    for (const sample of samples) {
      if (!sample || typeof sample !== 'object') continue;
      const value = Number(sample.value);
      if (!Number.isFinite(value)) continue;
      const when = new Date(sample.startDate || sample.endDate || '');
      if (Number.isNaN(when.getTime())) continue;
      const day = localDay(when, zone);
      if (!day) continue;
      lines.push(`${label};${day};${value};${String(sample.unit || '').trim()}`);
    }
  }
  return lines;
}

/** Legt den Text als neue Datei in eingang/health/ ab. Gemeinsam genutzt von /health und /health/json. */
async function putHealthFile(repo, token, text) {
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(2)), (b) => b.toString(16).padStart(2, '0')).join('');
  const name = healthFileName(new Date(), suffix);
  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${HEALTH_PATH}/${name}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'performance-by-jw',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ message: 'Apple Health', content: toBase64(text) })
  });
  // Inhalt der Antwort absichtlich nicht weitergeben: er kann den Repository-Namen enthalten.
  if (res.status === 401 || res.status === 403) return plain('GitHub lehnt den Token ab. Läuft er noch? Hat er „Contents: Read and write“?', 502);
  if (res.status === 404) return plain('Repository oder Ordner eingang/health nicht gefunden.', 502);
  if (!res.ok) return plain(`GitHub meldet Fehler ${res.status}.`, 502);
  return null;
}

/**
 * Nimmt das JSON einer Health-Export-App entgegen (POST, Kopfzeile X-Health-Key oder Authorization:
 * Bearer). Diese Apps schicken die Daten von selbst im Hintergrund, es ist also kein Kurzbefehl nötig.
 */
async function healthJson(request, env) {
  const key = (env.HEALTH_KEY || '').trim();
  const repo = (env.DATA_REPO || '').trim();
  const token = (env.DATA_REPO_TOKEN || '').trim();
  if (!key || !repo || !token) return plain('Im Worker fehlt HEALTH_KEY, DATA_REPO oder DATA_REPO_TOKEN.', 501);
  const sent = (request.headers.get('X-Health-Key') || (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')).trim();
  if (key.length < 16 || !sameKey(sent, key)) return plain('Schlüssel stimmt nicht.', 401);
  if (!/^[\w.-]{1,39}\/[\w.-]{1,100}$/.test(repo)) return plain('DATA_REPO muss „name/repository“ sein.', 500);
  const raw = await request.text();
  if (raw.length > HEALTH_JSON_MAX_BYTES) return plain('Zu viele Daten auf einmal. In der App einen kürzeren Zeitraum wählen.', 413);
  let payload;
  try { payload = JSON.parse(raw); } catch { return plain('Das ist kein gültiges JSON.', 400); }
  const lines = healthLines(payload, (env.HEALTH_ZONE || '').trim() || 'Europe/Berlin');
  // Kein Fehler, wenn nichts Verwertbares dabei war: Die App schickt alle 15 Minuten, und die meisten
  // Sendungen enthalten keine neuen Ernährungswerte. Ein Fehler ließe sie unnötig wiederholen.
  if (!lines.length) return reply({ ok: true, count: 0 });
  const failed = await putHealthFile(repo, token, `${lines.join('\n')}\n`);
  if (failed) return failed;
  return reply({ ok: true, count: lines.length });
}

async function health(request, env) {
  const key = (env.HEALTH_KEY || '').trim();
  const repo = (env.DATA_REPO || '').trim();
  const token = (env.DATA_REPO_TOKEN || '').trim();
  if (!key || !repo || !token) return plain('Im Worker fehlt HEALTH_KEY, DATA_REPO oder DATA_REPO_TOKEN.', 501);
  if (key.length < 16 || !sameKey(request.headers.get('X-Health-Key') || '', key)) return plain('Schlüssel stimmt nicht.', 401);
  if (!/^[\w.-]{1,39}\/[\w.-]{1,100}$/.test(repo)) return plain('DATA_REPO muss „name/repository“ sein.', 500);
  const body = await request.text();
  if (body.length > HEALTH_MAX_BYTES) return plain('Zu viele Daten auf einmal. Im Kurzbefehl weniger Tage wählen.', 413);
  const lines = body.split('\n').filter((l) => l.trim()).length;
  if (!lines) return plain('Kein Text angekommen. Im Kurzbefehl prüfen, ob „Text kombinieren“ den Haupttext füllt.', 400);
  const failed = await putHealthFile(repo, token, body);
  if (failed) return failed;
  return plain(`Gespeichert: ${lines} Zeilen.`);
}

// ---------- Mitteilungen (Web Push mit VAPID) ----------
// Geschickt wird ein Anklopfen OHNE Inhalt. Das spart die Verschlüsselung des Inhalts komplett
// und sorgt nebenbei dafür, dass hier gar kein Erinnerungstext vorbeikommt.
const PUSH_CONFIG = 'push/config.json';

const b64url = (bytes) => {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Ortszeit eines Geräts: Uhrzeit als „HH:MM“ und Wochentag als 0 (So) bis 6 (Sa). */
export function localParts(date, zone) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(date);
  } catch { return null; } // unbekannte Zeitzone: dieses Gerät wird übersprungen
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  // Intl liefert in dieser Einstellung „24“ für Mitternacht.
  const hour = get('hour') === '24' ? '00' : get('hour');
  const days = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = days[get('weekday')];
  if (hour.length !== 2 || day === undefined) return null;
  return { hm: `${hour}:${get('minute')}`, day };
}

/**
 * Steht für dieses Gerät gerade etwas an? Genaue Minute, weil der Cron jede Minute läuft –
 * so geht pro Erinnerung und Tag genau ein Anklopfen raus und nie zwei.
 */
export function deviceIsDue(device, now) {
  const p = localParts(now, device?.zone || 'Europe/Berlin');
  if (!p) return false;
  return (Array.isArray(device?.times) ? device.times : []).some((t) => {
    if (t?.t !== p.hm) return false;
    const d = Array.isArray(t.d) ? t.d : [];
    return !d.length || d.includes(p.day);
  });
}

/** Baut den Authorization-Header für einen Push-Dienst (Apple, Google, …). */
async function vapidAuth(endpoint, jwkText) {
  const jwk = JSON.parse(jwkText);
  if (!jwk.x || !jwk.y || !jwk.d) throw new Error('vapid_jwk_incomplete');
  const key = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'], ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const raw = new Uint8Array(65);
  raw[0] = 4;
  const un = (v) => { const p = v.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(p + '='.repeat((4 - (p.length % 4)) % 4)), (c) => c.charCodeAt(0)); };
  raw.set(un(jwk.x), 1); raw.set(un(jwk.y), 33);
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ typ: 'JWT', alg: 'ES256' });
  const body = enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP_ORIGIN });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64url(sig)}, k=${b64url(raw)}`;
}

// Der Cron läuft jede Minute und liest dabei jedes Mal die Gerätedatei: rund 1440 Anfragen am
// Tag an GitHub (Grenze: 5000 pro Stunde) und ebenso viele Worker-Aufrufe (Grenze: 100.000 am
// Tag). Bewusst ohne Zwischenspeicher, damit eine gerade geänderte Uhrzeit sofort gilt.
async function readPushConfig(env) {
  const repo = (env.DATA_REPO || '').trim();
  const token = (env.DATA_REPO_TOKEN || '').trim();
  if (!repo || !token) return null;
  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${PUSH_CONFIG}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'performance-by-jw' }
  });
  if (!res.ok) return null; // 404: noch kein Gerät angemeldet
  const file = await res.json();
  if (!file?.content) return null;
  try {
    const bin = atob(String(file.content).replace(/\s/g, ''));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch { return null; }
}

/** Klopft bei allen Geräten an, für die gerade etwas ansteht. Gibt zurück, wie viele es waren. */
async function poke(env, now, { all = false } = {}) {
  const jwkText = (env.VAPID_PRIVATE_JWK || '').trim();
  if (!jwkText) return { sent: 0, reason: 'vapid_missing' };
  const config = await readPushConfig(env);
  const devices = (Array.isArray(config?.devices) ? config.devices : []).filter((d) => typeof d?.endpoint === 'string' && /^https:\/\//.test(d.endpoint));
  let sent = 0; let gone = 0;
  for (const d of devices) {
    if (!all && !deviceIsDue(d, now)) continue;
    let auth;
    try { auth = await vapidAuth(d.endpoint, jwkText); } catch { return { sent, reason: 'vapid_bad' }; }
    const res = await fetch(d.endpoint, { method: 'POST', headers: { Authorization: auth, TTL: '120' } });
    if (res.ok) sent++;
    // 404/410: Das Gerät hat die App gelöscht oder die Erlaubnis entzogen. Aufräumen macht die
    // App beim nächsten Einschalten; hier wird nur gezählt, damit der Test es melden kann.
    else if (res.status === 404 || res.status === 410) gone++;
  }
  return { sent, gone, devices: devices.length };
}

async function hevy(request, url, env) {
  const path = url.pathname.slice('/hevy'.length);
  if (!HEVY_PATHS.test(path)) return reply({ error: 'not_allowed' }, 404);
  const apiKey = (env.HEVY_API_KEY || '').trim(); const appKey = (env.HEVY_APP_KEY || '').trim();
  if (!apiKey || !appKey) return reply({ error: 'hevy_not_configured' }, 501);
  if (appKey.length < 16 || !sameKey(request.headers.get('X-App-Key') || '', appKey)) return reply({ error: 'unauthorized' }, 401);
  const q = new URLSearchParams();
  for (const k of ['page', 'pageSize', 'since']) { const v = url.searchParams.get(k); if (v && /^[\w:.+-]{1,40}$/.test(v)) q.set(k, v); }
  const res = await fetch(`${HEVY}${path}${q.toString() ? `?${q}` : ''}`, { headers: { 'api-key': apiKey, Accept: 'application/json' } });
  return reply(await res.text(), res.status === 401 ? 403 : res.status);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    // Ein iOS-Kurzbefehl schickt keinen Origin-Header. Dieser eine Weg ist deshalb nur durch
    // HEALTH_KEY geschützt und kann ausschließlich nach eingang/health/ schreiben.
    if (request.method === 'POST' && path === '/health') return health(request, env);
    // Health-Export-Apps schicken JSON von selbst im Hintergrund. /api/health-data ist deren
    // Standardpfad – so muss in der App kein Pfad geändert werden.
    if (request.method === 'POST' && (path === '/health/json' || path === '/api/health-data')) return healthJson(request, env);
    // Zum Ausprobieren: klopft sofort bei allen angemeldeten Geräten an, unabhängig von der Uhrzeit.
    // Derselbe Schlüssel wie bei Apple Health, damit kein zweiter nötig ist.
    if (request.method === 'POST' && path === '/push/test') {
      const key = (env.HEALTH_KEY || '').trim();
      if (!key || key.length < 16 || !sameKey(request.headers.get('X-Health-Key') || '', key)) return plain('Schlüssel stimmt nicht.', 401);
      if (!(env.VAPID_PRIVATE_JWK || '').trim()) return plain('Im Worker fehlt VAPID_PRIVATE_JWK.', 501);
      const r = await poke(env, new Date(), { all: true });
      if (r.reason === 'vapid_bad') return plain('VAPID_PRIVATE_JWK lässt sich nicht lesen. Den Schlüssel aus der App noch einmal kopieren.', 500);
      if (!r.devices) return plain('Noch kein Gerät angemeldet. In der App „Mitteilungen einschalten“ antippen.', 404);
      return plain(`Angeklopft bei ${r.sent} von ${r.devices} Gerät(en).${r.gone ? ` ${r.gone} abgemeldet.` : ''}`);
    }
    if (request.headers.get('Origin') !== APP_ORIGIN) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/token') return token(request, env);
    if (request.method === 'GET' && url.pathname === '/ping') {
      const secret = (env.WHOOP_CLIENT_SECRET || '').trim();
      // Nur ob ein Secret da ist und ob es nach Platzhalter-Punkten aussieht - weder Inhalt noch Laenge.
      return reply({ ok: true, version: 7, health: Boolean((env.HEALTH_KEY || '').trim() && (env.DATA_REPO || '').trim() && (env.DATA_REPO_TOKEN || '').trim()), push: Boolean((env.VAPID_PRIVATE_JWK || '').trim() && (env.DATA_REPO || '').trim() && (env.DATA_REPO_TOKEN || '').trim()), hevy: Boolean((env.HEVY_API_KEY || '').trim() && (env.HEVY_APP_KEY || '').trim()), secret: Boolean(secret), secretLooksMasked: /[•*●·]/.test(secret) });
    }
    if (request.method === 'GET' && url.pathname.startsWith('/hevy/')) return hevy(request, url, env);
    if (request.method === 'GET') return api(request, url);
    return reply({ error: 'not_allowed' }, 405);
  },

  // Cron Trigger „* * * * *“: jede Minute nachsehen, ob irgendwo etwas ansteht.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(poke(env, new Date(controller.scheduledTime || Date.now())));
  }
};
