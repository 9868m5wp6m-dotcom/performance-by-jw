// Echte iOS-Mitteilungen für die App auf dem Home-Bildschirm.
//
// Wie es zusammenspielt:
//   1. Dieses Gerät erzeugt einmalig ein VAPID-Schlüsselpaar. Der öffentliche Teil darf überall
//      stehen, der private gehört AUSSCHLIESSLICH unter VAPID_PRIVATE_JWK in den Worker.
//   2. Die App fragt nach der Erlaubnis und meldet sich bei Apples Push-Dienst an.
//   3. In push/config.json im privaten Daten-Repository landen nur die Adresse dieses Geräts und
//      die Uhrzeiten – KEINE Texte. Der Worker klopft zur Minute an, mehr erfährt er nicht.
//   4. Der Service Worker liest den Text aus der lokalen Datenbank und zeigt die Mitteilung.
//
// Der Text einer Erinnerung verlässt das Gerät damit nie.
import { pushSchedule } from '../core/reminders.js';
import { readRepoJson, writeRepoJson, PUSH_CONFIG, isConfigured as githubReady, healthKey } from './githubSync.js';
import { whoopState } from './whoop.js';

const KEY = 'pbjw-push';

export function pushState() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save(patch) { const next = { ...pushState(), ...patch }; localStorage.setItem(KEY, JSON.stringify(next)); return next; }

export const pushSupported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator
  && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
/** Auf dem iPhone gehen Mitteilungen nur, wenn die App auf dem Home-Bildschirm liegt. */
export const isStandalone = () => typeof window !== 'undefined'
  && (window.matchMedia?.('(display-mode: standalone)')?.matches === true || window.navigator?.standalone === true);
export const permissionState = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
export const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'; } catch { return 'Europe/Berlin'; } };

const b64url = (bytes) => {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s) => {
  const pad = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/**
 * Erzeugt das Schlüsselpaar, falls noch keines da ist, und gibt den öffentlichen Teil zurück.
 * Der private Teil bleibt in localStorage auf diesem Gerät – nie in Sicherungen oder Exporten.
 * Auf einem zweiten Gerät muss derselbe öffentliche Schlüssel eingetragen werden, sonst nimmt
 * der Worker dessen Anmeldung nicht an.
 */
export async function ensureKeys() {
  const s = pushState();
  // Nur am öffentlichen Schlüssel festmachen: Auf einem zweiten Gerät wird allein der eingetragen
  // (der private gehört dorthin gar nicht). Würde hier auch der private verlangt, erzeugte dieses
  // Gerät stillschweigend ein neues Paar – der Worker hätte dann den falschen Schlüssel und es
  // käme nie eine Mitteilung an, ohne jede Fehlermeldung.
  if (s.publicKey) return s.publicKey;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  save({ publicKey, privateJwk });
  return publicKey;
}

export const publicKey = () => pushState().publicKey || '';
/** Der private Schlüssel als Text zum Eintragen bei Cloudflare. Wird nur zum Anzeigen gebraucht. */
export const privateKeyText = () => { const j = pushState().privateJwk; return j ? JSON.stringify(j) : ''; };

/** Öffentlichen Schlüssel vom anderen Gerät übernehmen. Eine bestehende Anmeldung wird ungültig. */
export function setPublicKey(value) {
  const v = String(value || '').trim();
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(v)) throw new Error('Das sieht nicht wie ein öffentlicher Schlüssel aus (etwa 87 Zeichen, nur Buchstaben, Ziffern, - und _).');
  return save({ publicKey: v, privateJwk: null, deviceId: null });
}

const deviceId = () => {
  const s = pushState();
  if (s.deviceId) return s.deviceId;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  save({ deviceId: id });
  return id;
};

async function subscription() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/**
 * Trägt dieses Gerät in push/config.json ein oder aus. Es wird immer die ganze Datei gelesen und
 * zurückgeschrieben, damit iPhone und iPad nebeneinander bestehen können.
 */
async function writeConfig({ endpoint, times }) {
  const current = await readRepoJson(PUSH_CONFIG);
  const old = current?.value && typeof current.value === 'object' ? current.value : {};
  const others = (Array.isArray(old.devices) ? old.devices : []).filter((d) => d?.id !== deviceId());
  const devices = endpoint ? [...others, { id: deviceId(), endpoint, zone: deviceZone(), times }] : others;
  // Nach Kennung sortiert, damit bei gleichem Inhalt dieselbe Datei herauskommt.
  devices.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const next = { version: 1, updatedAt: new Date().toISOString(), devices };
  await writeRepoJson(PUSH_CONFIG, next, { sha: current?.sha || null, message: endpoint ? 'Mitteilungen: Zeiten aktualisiert' : 'Mitteilungen: Gerät abgemeldet' });
  return next;
}

/** Fragt nach der Erlaubnis, meldet das Gerät an und lädt die Zeiten hoch. */
export async function enablePush(reminders) {
  if (!pushSupported()) throw new Error('Dieser Browser kann keine Mitteilungen. Auf dem iPhone: die App über Safari zum Home-Bildschirm hinzufügen.');
  if (!isStandalone()) throw new Error('Mitteilungen gehen auf dem iPhone nur, wenn die App auf dem Home-Bildschirm liegt. In Safari: Teilen → „Zum Home-Bildschirm“, dann die App von dort öffnen.');
  if (!githubReady()) throw new Error('Zuerst unter Profil → GitHub das private Daten-Repository verbinden – darüber erfährt der Worker die Uhrzeiten.');
  const key = await ensureKeys();
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied'
    ? 'Mitteilungen sind für diese App abgelehnt. In den iPhone-Einstellungen → Mitteilungen → Performance JW wieder erlauben.'
    : 'Ohne Erlaubnis können keine Mitteilungen kommen.');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(key) }));
  const times = pushSchedule(reminders);
  await writeConfig({ endpoint: sub.endpoint, times });
  save({ enabledAt: new Date().toISOString(), lastError: null, timeCount: times.length });
  return { times };
}

/** Meldet dieses Gerät ab. Die Erinnerungen bleiben, sie erscheinen dann nur noch in der App. */
export async function disablePush() {
  const sub = await subscription().catch(() => null);
  if (sub) await sub.unsubscribe().catch(() => {});
  if (githubReady()) await writeConfig({ endpoint: null, times: [] });
  save({ enabledAt: null, timeCount: 0 });
}

/** Nach jeder Änderung an den Erinnerungen: neue Zeiten hochladen, aber nur wenn schon aktiv. */
export async function syncSchedule(reminders) {
  if (!pushState().enabledAt) return null;
  const sub = await subscription().catch(() => null);
  if (!sub) { save({ enabledAt: null, lastError: 'Die Anmeldung für Mitteilungen ist verloren gegangen. Bitte neu einschalten.' }); return null; }
  const times = pushSchedule(reminders);
  await writeConfig({ endpoint: sub.endpoint, times });
  save({ timeCount: times.length, lastError: null });
  return { times };
}

/** Zeigt sofort eine Mitteilung – zum Ausprobieren, ohne auf den Worker zu warten. */
export async function showTestNotification() {
  if (permissionState() !== 'granted') throw new Error('Mitteilungen sind noch nicht erlaubt.');
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('Performance by JW', {
    body: 'So sieht eine Erinnerung aus.',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: 'pbjw-test',
    data: { link: '#/profile/reminders' }
  });
}

/**
 * Lässt den Worker sofort anklopfen – der einzige Weg, die ganze Kette wirklich zu prüfen:
 * Cloudflare → Apple → dieses Gerät. Gibt den Klartext des Workers zurück.
 */
export async function testPushFromWorker() {
  const { proxyUrl } = whoopState();
  if (!proxyUrl) throw new Error('Keine Worker-Adresse eingetragen. Die steht unter Profil → WHOOP.');
  if (!healthKey()) throw new Error('Es fehlt der Schlüssel aus Profil → Apple Health.');
  if (!pushState().enabledAt) throw new Error('Zuerst oben „Mitteilungen einschalten“ antippen.');
  let res;
  try { res = await fetch(`${proxyUrl}/push/test`, { method: 'POST', headers: { 'X-Health-Key': healthKey() } }); }
  catch { throw new Error('Worker nicht erreichbar. Internet und Adresse prüfen.'); }
  const text = (await res.text()).trim();
  if (!res.ok) throw new Error(text || `Worker antwortet mit Fehler ${res.status}.`);
  return text || 'Angeklopft.';
}
