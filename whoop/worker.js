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
    if (request.headers.get('Origin') !== APP_ORIGIN) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/token') return token(request, env);
    if (request.method === 'GET' && url.pathname === '/ping') {
      const secret = (env.WHOOP_CLIENT_SECRET || '').trim();
      // Only the length and a plausibility flag are reported, never the secret itself.
      return reply({ ok: true, version: 3, hevy: Boolean((env.HEVY_API_KEY || '').trim() && (env.HEVY_APP_KEY || '').trim()), secret: Boolean(secret), secretLength: secret.length, secretLooksMasked: /[•*●·]/.test(secret) });
    }
    if (request.method === 'GET' && url.pathname.startsWith('/hevy/')) return hevy(request, url, env);
    if (request.method === 'GET') return api(request, url);
    return reply({ error: 'not_allowed' }, 405);
  }
};
