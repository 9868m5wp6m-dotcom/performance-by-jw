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
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-App-Key',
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
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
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
    body: JSON.stringify({ message: 'Apple Health', content: toBase64(body) })
  });
  // Inhalt der Antwort absichtlich nicht weitergeben: er kann den Repository-Namen enthalten.
  if (res.status === 401 || res.status === 403) return plain('GitHub lehnt den Token ab. Läuft er noch? Hat er „Contents: Read and write“?', 502);
  if (res.status === 404) return plain('Repository oder Ordner eingang/health nicht gefunden.', 502);
  if (!res.ok) return plain(`GitHub meldet Fehler ${res.status}.`, 502);
  return plain(`Gespeichert: ${lines} Zeilen.`);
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
    if (request.headers.get('Origin') !== APP_ORIGIN) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/token') return token(request, env);
    if (request.method === 'GET' && url.pathname === '/ping') {
      const secret = (env.WHOOP_CLIENT_SECRET || '').trim();
      // Nur ob ein Secret da ist und ob es nach Platzhalter-Punkten aussieht - weder Inhalt noch Laenge.
      return reply({ ok: true, version: 5, health: Boolean((env.HEALTH_KEY || '').trim() && (env.DATA_REPO || '').trim() && (env.DATA_REPO_TOKEN || '').trim()), hevy: Boolean((env.HEVY_API_KEY || '').trim() && (env.HEVY_APP_KEY || '').trim()), secret: Boolean(secret), secretLooksMasked: /[•*●·]/.test(secret) });
    }
    if (request.method === 'GET' && url.pathname.startsWith('/hevy/')) return hevy(request, url, env);
    if (request.method === 'GET') return api(request, url);
    return reply({ error: 'not_allowed' }, 405);
  }
};
