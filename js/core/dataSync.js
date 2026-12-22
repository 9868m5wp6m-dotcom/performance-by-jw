// Files for the private GitHub data backup: pure functions (no browser APIs) so they can be unit-tested.
// Nothing here sends anything; js/data/githubSync.js uploads the result.
import { buildBackup } from './backup.js';
import { buildAIReport, buildRawExport, aiCoachSettings } from './aiReport.js';
import { startOfWeek, addDays, endOfDay, toDate } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');

/** ISO-8601 week: { year, week } (week 1 contains the first Thursday). */
export function isoWeek(value) {
  const d = new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { year: d.getUTCFullYear(), week: Math.ceil(((d - yearStart) / 86_400_000 + 1) / 7) };
}
export const weekFolder = (value) => { const w = isoWeek(value); return `wochen/${w.year}-KW${pad(w.week)}`; };

/** Earliest date of any record (for the all-time raw export). */
export function firstRecordDate(data, now = new Date()) {
  const keys = { measurements: 'measuredAt', wellness: 'date', swims: 'date', strength: 'date', activities: 'start', meals: 'date', races: 'date', vbt: 'measuredAt' };
  let min = now.getTime();
  for (const [c, k] of Object.entries(keys)) for (const x of data[c] || []) { const t = toDate(x[k])?.getTime(); if (Number.isFinite(t) && t < min) min = t; }
  return new Date(min);
}

const README = (appVersion) => `# Performance by JW – Datensicherung

Automatisch von der App hochgeladen (Version ${appVersion}). Nicht von Hand bearbeiten – die App überschreibt die Dateien.

| Datei | Inhalt |
|---|---|
| \`latest/bericht.md\` | Lesbarer Bericht der letzten 7 Tage (wie „KI-Bericht“ in der App) |
| \`latest/rohdaten.json\` | **Alle** Einträge seit Beginn mit allen Feldern, Einstellungen, jeder einzelne Datenpunkt (\`dataPoints\`) mit Erklärung (\`catalog\`) |
| \`latest/backup.json\` | Vollständige Sicherung – in der App unter Profil → Daten → Sicherung wiederherstellen einlesbar |
| \`wochen/JJJJ-KWnn/\` | Bericht und Rohdaten jeder abgeschlossenen Woche (Montag–Sonntag) |

Fehlende Werte bedeuten „nicht erfasst“, nicht 0. Check-in-Angaben zu Koffein, Alkohol, Essen und Nahrungsergänzung beziehen sich auf den Vortag.
`;

/**
 * All files of one upload: [{ path, content }].
 * The finished week (Mon–Sun before `now`) gets its own folder; `latest/` always holds the current state.
 */
export function syncFiles(data, { now = new Date(), appVersion = '' } = {}) {
  const coach = aiCoachSettings(data.settings?.aiCoach);
  const profile = data.settings?.profile || {};
  const targets = data.settings?.targets || null;
  const report = (at) => buildAIReport(data, { now: at, weeks: 1, goal: coach.goal, sections: Object.fromEntries(Object.keys(coach.sections).map((k) => [k, true])), profile, targets }).text;
  const lastSunday = endOfDay(addDays(startOfWeek(now), -1));
  const folder = weekFolder(lastSunday);
  return [
    { path: 'README.md', content: README(appVersion) },
    { path: 'latest/bericht.md', content: report(now) },
    { path: 'latest/rohdaten.json', content: buildRawExport(data, { now, from: firstRecordDate(data, now) }).json },
    { path: 'latest/backup.json', content: JSON.stringify(buildBackup(data, now), null, 2) },
    { path: `${folder}/bericht.md`, content: report(lastSunday) },
    { path: `${folder}/rohdaten.json`, content: buildRawExport(data, { now: lastSunday, weeks: 1 }).json }
  ];
}

/** Git blob id (SHA-1 of "blob <bytes>\0<content>") – lets the app skip files GitHub already has. */
export async function gitBlobSha(content) {
  const body = new TextEncoder().encode(content);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length); all.set(head); all.set(body, head.length);
  const hash = await crypto.subtle.digest('SHA-1', all);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Accepts "owner/repo", "github.com/owner/repo" or a full URL. */
export function parseRepo(value) {
  const m = String(value || '').trim().replace(/\/+$/, '').replace(/\.git$/, '').match(/(?:github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  if (!m) return null;
  // „.“ und „..“ sind gültige Dateinamen, aber keine Repositorys: sie würden in der API-Adresse
  // einen anderen Pfad ansprechen als gemeint. Lieber hier ablehnen als dort aufräumen.
  if (m[2] === '.' || m[2] === '..') return null;
  return { owner: m[1], repo: m[2] };
}
