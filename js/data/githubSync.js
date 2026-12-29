// Private GitHub data backup: uploads report, raw data and a full backup into the user's OWN private repository.
// The access token (fine-grained, only this repository, Contents read/write) is stored ONLY in localStorage on this
// device – never in settings, backups or exports. Demo data is never uploaded. One commit per upload, unchanged files skipped.
import { syncFiles, gitBlobSha, parseRepo } from '../core/dataSync.js';
import { buildBackup, COLLECTIONS } from '../core/backup.js';
import { dayKey } from '../core/dates.js';

const KEY = 'pbjw-github';
const API = 'https://api.github.com';
const AUTO_INTERVAL_MS = 15 * 60_000;
const CHANGE_DELAY_MS = 60_000;

export function githubState() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save(patch) { const next = { ...githubState(), ...patch }; localStorage.setItem(KEY, JSON.stringify(next)); return next; }
export const isConfigured = () => { const s = githubState(); return Boolean(s.owner && s.repo && s.token); };
export const repoName = () => { const s = githubState(); return s.owner && s.repo ? `${s.owner}/${s.repo}` : ''; };

export function setRepo(value) {
  const r = parseRepo(value);
  if (!r) throw new Error('Bitte im Format „name/repository“ eingeben, z. B. „maxmuster/performance-daten“.');
  return save({ ...r, fingerprint: null });
}
export function setToken(value) {
  const t = String(value || '').trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t)) throw new Error('Das sieht nicht wie ein GitHub-Zugangsschlüssel aus (beginnt mit „github_pat_“).');
  return save({ token: t, fingerprint: null, lastError: null });
}
export function disconnect() { const { owner, repo, healthKey } = githubState(); localStorage.setItem(KEY, JSON.stringify({ owner, repo, healthKey })); }

// Schlüssel für den Apple-Health-Weg über den Worker. Er liegt – wie der GitHub-Token – NUR in
// localStorage auf diesem Gerät, nie in Einstellungen, Sicherungen oder Exporten. Derselbe Wert
// ist bei Cloudflare unter HEALTH_KEY hinterlegt; nur damit nimmt der Worker eine Datei an.
export const healthKey = () => githubState().healthKey || '';
export function newHealthKey() { return Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 28); }
export function setHealthKey(value) {
  const k = String(value || '').trim();
  if (k.length < 16) throw new Error('Mindestens 16 Zeichen.');
  return save({ healthKey: k });
}

async function gh(path, { method = 'GET', body } = {}) {
  const { owner, repo, token } = githubState();
  if (!owner || !repo) throw new Error('Kein Repository eingetragen.');
  if (!token) throw new Error('Kein Zugangsschlüssel eingetragen.');
  let res;
  try {
    res = await fetch(`${API}/repos/${owner}/${repo}${path}`, {
      method, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch { throw new Error('GitHub nicht erreichbar. Internetverbindung prüfen.'); }
  if (res.ok) return res.status === 204 ? null : res.json();
  const err = (msg) => Object.assign(new Error(msg), { status: res.status });
  if (res.status === 401) throw err('GitHub lehnt den Zugangsschlüssel ab (abgelaufen oder falsch kopiert). Bitte neu erstellen und eintragen.');
  if (res.status === 403 || res.status === 429) {
    if (res.headers.get('x-ratelimit-remaining') === '0') throw err('GitHub: zu viele Anfragen – es geht später automatisch weiter.');
    throw err('Der Schlüssel darf nicht schreiben. Bei GitHub für dieses Repository „Contents: Read and write“ erlauben.');
  }
  if (res.status === 404) throw err(`Repository „${owner}/${repo}“ nicht gefunden – Name prüfen und ob der Schlüssel für genau dieses Repository gilt.`);
  if (res.status === 409) throw err('empty');
  throw err(`GitHub antwortet mit Fehler ${res.status}.`);
}

/** Path in the private data repository where Claude leaves a plan for the athlete to take over. */
export const INBOX_PLAN = 'eingang/plan.json';

/** Reads the plan file from the inbox. Returns null when there is none. Nothing is changed in the repository. */
export async function fetchInboxPlan() {
  if (!isConfigured()) throw new Error('GitHub-Sicherung ist noch nicht eingerichtet (Profil → GitHub).');
  let f;
  try { f = await gh(`/contents/${INBOX_PLAN}`); } catch (e) { if (e.status === 404) return null; throw e; }
  if (!f || f.type !== 'file' || !f.content) return null;
  return { text: decodeContent(f.content), sha: f.sha, alreadyTaken: githubState().inboxPlanSha === f.sha };
}
export function markInboxPlanTaken(sha) { save({ inboxPlanSha: sha, inboxPlanAt: new Date().toISOString() }); }

// ---------- Eine einzelne JSON-Datei im Daten-Repository ----------
// Gebraucht für push/config.json: darin steht, zu welchen Minuten der Worker anklopfen soll.
// Bewusst über die Contents-API statt über den großen Sicherungslauf, damit das Speichern einer
// Erinnerung nicht die ganze Datensicherung anstößt.
export const PUSH_CONFIG = 'push/config.json';

/** Liest eine JSON-Datei. Gibt { value, sha } zurück, oder null, wenn es sie nicht gibt. */
export async function readRepoJson(path) {
  if (!isConfigured()) throw new Error('GitHub-Sicherung ist noch nicht eingerichtet (Profil → GitHub).');
  let f;
  try { f = await gh(`/contents/${path}`); } catch (e) { if (e.status === 404) return null; throw e; }
  if (!f || f.type !== 'file' || !f.content) return null;
  // Eine kaputte Datei darf das Speichern nicht blockieren: dann gilt sie als leer und wird
  // beim nächsten Schreiben überschrieben – die sha behalten wir, sonst lehnt GitHub ab.
  try { return { value: JSON.parse(decodeContent(f.content)), sha: f.sha }; }
  catch { return { value: null, sha: f.sha }; }
}

/** Schreibt eine JSON-Datei. `sha` muss die der vorhandenen Datei sein, sonst lehnt GitHub ab. */
export async function writeRepoJson(path, value, { sha = null, message = 'Einstellung' } = {}) {
  if (!isConfigured()) throw new Error('GitHub-Sicherung ist noch nicht eingerichtet (Profil → GitHub).');
  const text = `${JSON.stringify(value, null, 2)}\n`;
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const r = await gh(`/contents/${path}`, { method: 'PUT', body: { message, content: btoa(bin), ...(sha ? { sha } : {}) } });
  return r?.content?.sha || null;
}

function decodeContent(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder('utf-8').decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Folder where the iOS Shortcut uploads Apple Health values (one new text file per run). */
export const INBOX_HEALTH = 'eingang/health';

/**
 * Lists Apple-Health files in the inbox that this device has not taken over yet (oldest first, at most `max`).
 * Only reads; files stay in the repository (they are the raw record).
 */
export async function fetchHealthInbox({ max = 20 } = {}) {
  if (!isConfigured()) return [];
  let list;
  try { list = await gh(`/contents/${INBOX_HEALTH}`); } catch (e) { if (e.status === 404) return []; throw e; }
  const takenList = githubState().healthTaken || [];
  const taken = new Set(takenList);
  // Once the remembered list is full, anything older than its oldest name was handled long ago.
  const floor = takenList.length >= 200 ? takenList[0] : '';
  const files = (Array.isArray(list) ? list : []).filter((f) => f.type === 'file' && /\.(txt|csv)$/i.test(f.name) && !taken.has(f.name) && f.name > floor)
    .sort((a, b) => a.name.localeCompare(b.name)).slice(0, max); // oldest first: a newer file then overwrites the same day
  const out = [];
  for (const f of files) {
    const c = await gh(`/contents/${INBOX_HEALTH}/${encodeURIComponent(f.name)}`);
    out.push({ name: f.name, text: c?.content ? decodeContent(c.content) : '' });
  }
  return out;
}
/** Remembers taken files (the newest 200 names; see the floor in fetchHealthInbox). */
export function markHealthTaken(names, summary = null) {
  const s = githubState();
  const all = [...new Set([...(s.healthTaken || []), ...names])].sort().slice(-200);
  save({ healthTaken: all, healthCheckAt: new Date().toISOString(), ...(names.length ? { healthLastName: names.at(-1), healthLastAt: new Date().toISOString(), ...(summary ? { healthLastSummary: summary } : {}) } : {}) });
}

/** Checks access and that the repository is private. */
export async function testGithub() {
  const info = await gh('');
  if (!info.private) throw new Error('Das Repository ist öffentlich! Bitte bei GitHub unter Settings → „Change visibility“ auf privat stellen – vorher wird nichts hochgeladen.');
  if (info.permissions && !info.permissions.push) throw new Error('Der Schlüssel darf nicht schreiben. Bei GitHub „Contents: Read and write“ erlauben.');
  return { name: info.full_name, branch: info.default_branch || 'main' };
}

async function fingerprint(data) {
  const { exportedAt, ...rest } = buildBackup(data, new Date(0));
  return gitBlobSha(`${dayKey(new Date())}\n${JSON.stringify(rest)}`);
}

/** Anzahl aller Datensätze über alle Sammlungen hinweg. */
export const recordCount = (data) => COLLECTIONS.reduce((a, c) => a + (data[c]?.length || 0), 0);

/**
 * Schutz gegen das Überschreiben einer guten Sicherung mit einem leeren oder stark geschrumpften
 * Datenbestand. Der Fall, um den es geht: neues Gerät, Schlüssel eingetragen, aber noch nicht
 * wiederhergestellt – die automatische Sicherung würde die einzige Kopie der Trainingsdaten durch
 * einen leeren Stand ersetzen. Dasselbe passiert, wenn die lokale Datenbank nicht geöffnet werden
 * konnte und die App im flüchtigen Speicher läuft.
 * Gibt einen Text zurück, wenn nicht hochgeladen werden darf, sonst null.
 * `force` (der Knopf „Jetzt sichern“) hebt die Sperre bewusst auf – aber nie bei null Datensätzen.
 */
export function blockReason(data, { force = false, persistent = true } = {}) {
  const now = recordCount(data);
  if (now === 0) return 'Lokal sind keine Daten vorhanden. Es wird nichts hochgeladen, damit die Sicherung im Repository erhalten bleibt. Falls dies ein neues Gerät ist: zuerst unter „Daten & Sicherung“ wiederherstellen.';
  if (!persistent) return 'Die App läuft gerade ohne dauerhaften Speicher (die lokale Datenbank ließ sich nicht öffnen). Es wird nichts hochgeladen, damit die Sicherung im Repository erhalten bleibt.';
  if (force) return null;
  const before = githubState().lastCount;
  if (Number.isFinite(before) && before >= 20 && now < before / 2) {
    return `Lokal sind nur noch ${now} statt zuletzt ${before} Datensätze vorhanden. Es wird nichts automatisch hochgeladen. Wenn das richtig ist, einmal „Jetzt sichern“ antippen.`;
  }
  return null;
}

let running = null;

/**
 * Uploads all files as one commit. Skips the upload when nothing changed since the last one (unless `force`).
 * Ein gleichartiger Aufruf hängt sich an den laufenden an. Ein „Jetzt sichern“ (force) während eines
 * automatischen Laufs stellt sich dahinter an, statt dessen Ergebnis zurückzumelden: sonst meldet der
 * Knopf Erfolg für einen Lauf, der die gerade gemachte Änderung noch gar nicht enthielt.
 */
export function syncGithub(store, opts = {}) {
  const key = opts.force ? 'force' : 'auto';
  if (running && running.key === key) return running.promise;
  const after = running ? running.promise.catch(() => {}) : Promise.resolve();
  const entry = { key };
  entry.promise = after.then(() => doSync(store, opts)).finally(() => { if (running === entry) running = null; });
  running = entry;
  return entry.promise;
}

async function doSync(store, { force = false, appVersion = '' } = {}) {
  if (store.mode !== 'real') throw new Error('Im Demo-Modus wird nichts hochgeladen.');
  if (!isConfigured()) throw new Error('GitHub-Sicherung ist noch nicht eingerichtet.');
  const data = store.snapshot();
  const at = new Date().toISOString();
  const blocked = blockReason(data, { force, persistent: store.isPersistent !== false });
  if (blocked) { save({ lastCheckAt: at, lastError: blocked }); throw new Error(blocked); }
  const fp = await fingerprint(data);
  if (!force && fp === githubState().fingerprint) { save({ lastCheckAt: at }); return { changed: 0, skipped: true }; }
  try {
    const { branch } = await testGithub();
    let head;
    try { head = await gh(`/git/ref/heads/${branch}`); } catch (e) {
      if (e.status !== 409 && e.status !== 404) throw e;
      // Empty repository: the Git Data API needs a first commit – create the README through the Contents API.
      await gh('/contents/README.md', { method: 'PUT', body: { message: 'Datensicherung eingerichtet', content: btoa('# Performance by JW - Datensicherung\n'), branch } });
      head = await gh(`/git/ref/heads/${branch}`);
    }
    const parent = head.object.sha;
    const commit = await gh(`/git/commits/${parent}`);
    const tree = await gh(`/git/trees/${commit.tree.sha}?recursive=1`);
    const existing = new Map((tree.tree || []).filter((t) => t.type === 'blob').map((t) => [t.path, t.sha]));
    const files = syncFiles(data, { appVersion });
    const changed = [];
    for (const f of files) if (existing.get(f.path) !== await gitBlobSha(f.content)) changed.push(f);
    let commitSha = null;
    if (changed.length) {
      const entries = [];
      for (const f of changed) {
        const blob = await gh('/git/blobs', { method: 'POST', body: { content: f.content, encoding: 'utf-8' } });
        entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const newTree = await gh('/git/trees', { method: 'POST', body: { base_tree: commit.tree.sha, tree: entries } });
      const c = await gh('/git/commits', { method: 'POST', body: { message: `Daten vom ${new Date().toLocaleString('de-DE')}`, tree: newTree.sha, parents: [parent] } });
      await gh(`/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: c.sha } });
      commitSha = c.sha;
    }
    const result = { changed: changed.length, files: files.length, commit: commitSha, at };
    save({ fingerprint: fp, lastSyncAt: at, lastCheckAt: at, lastResult: result, lastError: null, lastCount: recordCount(data) });
    return result;
  } catch (e) {
    save({ lastError: e.message === 'empty' ? 'Repository konnte nicht vorbereitet werden.' : e.message, lastCheckAt: at });
    throw e;
  }
}

/** On app start / when visible: at most every 15 minutes. After data changes: 1 minute after the last change. */
export function startAutoGithub(store, { appVersion = '', onError = () => {} } = {}) {
  const run = () => {
    if (!isConfigured() || store.mode !== 'real') return;
    syncGithub(store, { appVersion }).catch((e) => { console.warn('GitHub-Sicherung', e); onError(e); });
  };
  const maybe = () => {
    const last = githubState().lastCheckAt ? new Date(githubState().lastCheckAt).getTime() : 0;
    if (Date.now() - last >= AUTO_INTERVAL_MS) run();
  };
  let timer = null;
  store.addEventListener('change', () => { clearTimeout(timer); timer = setTimeout(run, CHANGE_DELAY_MS); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') maybe();
    else if (timer) { clearTimeout(timer); timer = null; run(); } // leaving the app: upload pending changes now
  });
  maybe();
}
