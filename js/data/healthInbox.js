// Automatic Apple Health import: the iOS Shortcut uploads its text into the private data repository
// (eingang/health/<Zeitstempel>.txt); the app takes new files over on start and when it becomes visible.
import { fetchHealthInbox, markHealthTaken, githubState, isConfigured, healthKey } from './githubSync.js';
import { whoopState } from './whoop.js';
import { importHealthText } from '../ui/pages/health.js';

const INTERVAL_MS = 15 * 60_000;
let running = null;

/** Imports new inbox files. Returns { files, days, weights, extras } or null when nothing was checked. */
export function autoHealthInbox(repo, { force = false } = {}) {
  if (running) return running;
  if (!isConfigured() || repo.mode !== 'real') return Promise.resolve(null);
  const last = githubState().healthCheckAt ? new Date(githubState().healthCheckAt).getTime() : 0;
  if (!force && Date.now() - last < INTERVAL_MS) return Promise.resolve(null);
  running = (async () => {
    const files = await fetchHealthInbox();
    const total = { files: files.length, days: 0, weights: 0, extras: 0, problems: [] };
    // Nur erfolgreich eingelesene Dateien gelten als erledigt. Eine Datei, bei der etwas
    // schiefging, wurde vorher trotzdem abgehakt und nie wieder angefasst – die Werte darin
    // waren damit verloren, obwohl die Datei noch im Eingang liegt.
    const done = [];
    for (const f of files) {
      try {
        const r = await importHealthText(repo, f.text);
        total.days += r.days; total.weights += r.weights; total.extras += r.extras;
        done.push(f.name);
      } catch (e) { total.problems.push(`${f.name}: ${e.message}`); }
    }
    markHealthTaken(done, files.length ? { days: total.days, weights: total.weights, extras: total.extras, problems: total.problems.slice(0, 3) } : null);
    return total;
  })().finally(() => { running = null; });
  return running;
}

/** Adresse, die im Kurzbefehl steht. Leer, solange keine Worker-Adresse eingetragen ist. */
export const healthUploadUrl = () => { const { proxyUrl } = whoopState(); return proxyUrl ? `${proxyUrl}/health` : ''; };

/**
 * Prüft, ob der Worker den Apple-Health-Weg beherrscht und die drei Werte bei Cloudflare gesetzt sind.
 * Es werden keine Daten geschickt – nur /ping gelesen.
 */
export async function testHealthUpload() {
  const { proxyUrl } = whoopState();
  if (!proxyUrl) throw new Error('Keine Worker-Adresse eingetragen. Die steht unter Profil → WHOOP.');
  if (!healthKey()) throw new Error('Auf diesem Gerät ist noch kein Schlüssel erzeugt. Seite neu laden.');
  let res;
  try { res = await fetch(`${proxyUrl}/ping`); } catch { throw new Error('Worker nicht erreichbar. Internet und Adresse prüfen.'); }
  if (!res.ok) throw new Error(`Worker antwortet mit Fehler ${res.status}.`);
  const body = await res.json();
  // Zuerst die Version: der alte Code kennt das Feld „health“ gar nicht und sähe sonst wie ein
  // fehlenden Wert bei Cloudflare aus.
  if (!(body.version >= 5)) throw new Error('Bei Cloudflare läuft noch der alte Worker-Code. Hier „Code kopieren“, bei Cloudflare unter „Edit code“ alles ersetzen und „Deploy“ drücken.');
  if (!body.health) throw new Error('Der Worker läuft, aber es fehlt HEALTH_KEY, DATA_REPO oder DATA_REPO_TOKEN. Nach dem Anlegen muss einmal „Deploy“ gedrückt werden.');
  return body;
}
