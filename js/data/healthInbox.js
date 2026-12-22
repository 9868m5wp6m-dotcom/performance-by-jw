// Automatic Apple Health import: the iOS Shortcut uploads its text into the private data repository
// (eingang/health/<Zeitstempel>.txt); the app takes new files over on start and when it becomes visible.
import { fetchHealthInbox, markHealthTaken, githubState, isConfigured } from './githubSync.js';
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
