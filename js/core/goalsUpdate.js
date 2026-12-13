// "KI-Antwort einfügen": reads the fixed "ziele-update" block an external AI returns (see
// GOALS_UPDATE_INSTRUCTIONS) and turns it into a reviewable change list for the app's goals.
// Pure functions only: nothing is saved here; the page applies changes after the user confirms.
import { validateTargets, validateGoal, COURSES } from './model.js';
import { isNum, fmtSwimTime } from './util.js';
import { iso } from './dates.js';

export const GOALS_UPDATE_TAG = 'ziele-update';

/** Instructions appended to the AI project instructions: analysis structure + the fixed block. */
export const GOALS_UPDATE_INSTRUCTIONS = [
  '## Analyse-Struktur',
  'Trenne in deiner Analyse strikt:',
  '- DATEN: was gemessen wurde (mit Zahlen aus dem Bericht)',
  '- EVIDENZ: was die Forschung sagt – nur mit Quellen-ID aus meiner Quellen-Datenbank im Projekt (z. B. SWIM-045) und deren Evidenzbewertung. Keine Quelle → keine Evidenz-Aussage.',
  '- INTERPRETATION: was das für mich bedeutet',
  '- HYPOTHESE: Vermutungen, klar als unbelegt markiert',
  '- DATENLÜCKEN: was fehlt',
  '',
  '## App-Ziele prüfen',
  'Prüfe mein Ernährungsziel und meine Wettkampfziele (stehen im Bericht). Schlage nur dann Änderungen vor, wenn die Daten es klar begründen – höchstens 3. Wenn nichts geändert werden muss, sag das und lass den Block trotzdem mit leerem Inhalt stehen.',
  '',
  'Gib IMMER ganz am Ende genau diesen Block aus (gültiges JSON, nur Felder, die sich ändern sollen):',
  '```json',
  '{',
  `  "pbjw": "${GOALS_UPDATE_TAG}",`,
  '  "version": 1,',
  '  "berichtBis": "JJJJ-MM-TT",',
  '  "ernaehrungsziel": { "calories": 2800, "proteinGrams": 160, "carbohydrateGrams": 350, "fatGrams": 80, "begruendung": "…" },',
  '  "wettkampfziele": [ { "competitionName": "…", "event": "50 Freistil", "course": "50m", "competitionDate": "JJJJ-MM-TT", "targetSeconds": 24.85, "begruendung": "…" } ],',
  '  "hinweise": ["…"]',
  '}',
  '```',
  'Regeln für den Block: calories ganze Zahl, Makros in Gramm. course nur "25m" oder "50m". targetSeconds in Sekunden (z. B. 24.85). Für ein bestehendes Wettkampfziel competitionName, event und course exakt wie im Bericht schreiben. "begruendung" muss sich auf Zahlen aus dem Bericht beziehen. Lass "ernaehrungsziel" bzw. "wettkampfziele" weg, wenn sich dort nichts ändern soll.'
].join('\n');

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const num = (v) => { if (isNum(v)) return v; const n = Number(String(v ?? '').replace(',', '.').trim()); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };
const text = (v, max = 400) => String(v ?? '').trim().slice(0, max);
const pct = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? (a - b) / b * 100 : null);
const validDay = (s) => /^\d{4}-\d{2}-\d{2}/.test(String(s || '')) && !Number.isNaN(new Date(`${String(s).slice(0, 10)}T09:00:00`).getTime());

/** Finds the tagged JSON block in a (possibly long) AI answer with several code blocks. */
export function extractGoalsBlock(answer) {
  const s = String(answer || '');
  const candidates = [];
  for (const m of s.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) candidates.push(m[1]);
  // Unfenced fallback: the outermost braces around the tag.
  const at = s.indexOf(GOALS_UPDATE_TAG);
  if (at >= 0) {
    const start = s.lastIndexOf('{', at);
    if (start >= 0) {
      let depth = 0;
      for (let i = start; i < s.length; i++) {
        if (s[i] === '{') depth++;
        else if (s[i] === '}' && --depth === 0) { candidates.push(s.slice(start, i + 1)); break; }
      }
    }
  }
  let broken = false;
  for (const c of candidates.reverse()) {
    if (!c.includes(GOALS_UPDATE_TAG)) continue;
    try {
      const j = JSON.parse(c.trim());
      if (j && j.pbjw === GOALS_UPDATE_TAG) return j;
    } catch { broken = true; }
  }
  if (broken) throw new Error('Der Ziele-Block der KI ist kein gültiges JSON. Bitte die KI bitten, den Block erneut korrekt auszugeben.');
  throw new Error('In der Antwort wurde kein Ziele-Block gefunden („"pbjw": "ziele-update"“). Bitte die komplette Antwort einfügen – der Block steht ganz am Ende.');
}

/** "50m", "50-m-Becken", "50 m", "LCM" → '50m'; "25m", "SCM" → '25m'. */
export function courseCode(v) {
  const t = norm(v);
  if (/\b50\b|^50|lcm|lang/.test(t)) return '50m';
  if (/\b25\b|^25|scm|kurz/.test(t)) return '25m';
  return null;
}

const goalKey = (g) => `${norm(g.competitionName)}|${norm(g.event)}|${courseCode(g.course)}`;

/**
 * Parses an AI answer into a change list against the current state.
 * Returns { reportUntil, changes: [{id, type, label, before, after, reason, warnings, record}], notes, warnings }.
 * Invalid parts are skipped with a warning; if nothing usable remains, `changes` is empty.
 */
export function parseGoalsUpdate(answer, { targets = null, goals = [], now = new Date() } = {}) {
  const j = extractGoalsBlock(answer);
  const warnings = [];
  const changes = [];
  if (j.version !== undefined && Number(j.version) !== 1) warnings.push(`Unbekannte Block-Version ${j.version} – Werte werden trotzdem geprüft.`);

  // ---- Nutrition target (partial values are merged with the current target) ----
  const n = j.ernaehrungsziel;
  if (n && typeof n === 'object' && !Array.isArray(n)) {
    const keys = ['calories', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'];
    const given = Object.fromEntries(keys.map((k) => [k, num(n[k])]).filter(([, v]) => v !== null));
    if (Object.keys(given).length) {
      const after = { ...Object.fromEntries(keys.map((k) => [k, targets?.[k] ?? null])), ...given };
      if (isNum(after.calories)) after.calories = Math.round(after.calories);
      const missing = keys.filter((k) => !isNum(after[k]));
      try {
        if (missing.length) throw new Error(`Es fehlen Werte (${missing.join(', ')}) und es gibt noch kein Ernährungsziel, mit dem sie ergänzt werden könnten.`);
        validateTargets(after);
        const w = [];
        const dc = pct(after.calories, targets?.calories);
        if (dc !== null && Math.abs(dc) > 20) w.push(`Kalorien ändern sich um ${Math.round(dc)} % – bitte genau prüfen.`);
        const kcalFromMacros = after.proteinGrams * 4 + after.carbohydrateGrams * 4 + after.fatGrams * 9;
        if (Math.abs(kcalFromMacros - after.calories) / after.calories > 0.15) w.push(`Makros ergeben ${Math.round(kcalFromMacros)} kcal statt ${after.calories} kcal.`);
        const same = targets && keys.every((k) => targets[k] === after[k]);
        if (same) warnings.push('Ernährungsziel: Vorschlag ist identisch mit dem aktuellen Ziel – nichts zu ändern.');
        else {
          changes.push({ id: 'nutrition', type: 'nutrition', label: 'Ernährungsziel pro Tag', before: targets ? keys.map((k) => targets[k]) : null, after: keys.map((k) => after[k]), reason: text(n.begruendung), warnings: w,
            record: { ...after, updatedAt: iso(now), approvedByUser: true, source: 'ai', reason: text(n.begruendung) } });
        }
      } catch (e) { warnings.push(`Ernährungsziel übersprungen: ${e.message}`); }
    }
  }

  // ---- Competition goals: update a matching goal or create a new one ----
  const list = Array.isArray(j.wettkampfziele) ? j.wettkampfziele : j.wettkampfziele ? [j.wettkampfziele] : [];
  const byKey = new Map(goals.map((g) => [goalKey(g), g]));
  list.slice(0, 10).forEach((x, i) => {
    const label = text(x?.competitionName, 120) || `Wettkampfziel ${i + 1}`;
    try {
      if (!x || typeof x !== 'object') throw new Error('kein gültiger Eintrag.');
      const course = courseCode(x.course);
      const target = num(x.targetSeconds);
      const existing = byKey.get(`${norm(x.competitionName)}|${norm(x.event)}|${course}`);
      if (x.competitionDate && !validDay(x.competitionDate)) throw new Error('Datum ist ungültig (Format JJJJ-MM-TT).');
      const date = x.competitionDate ? iso(new Date(`${String(x.competitionDate).slice(0, 10)}T09:00:00`)) : existing?.competitionDate;
      const rec = existing
        ? { ...existing, targetSeconds: target ?? existing.targetSeconds, competitionDate: date }
        : { competitionName: text(x.competitionName, 120), competitionDate: date, event: text(x.event, 60), course, targetSeconds: target, priority: false, notes: '' };
      if (!course) throw new Error('Becken muss „25m“ oder „50m“ sein.');
      if (!isNum(rec.targetSeconds)) throw new Error('Zielzeit fehlt.');
      validateGoal(rec);
      const w = [];
      const d = pct(rec.targetSeconds, existing?.targetSeconds);
      if (d !== null && Math.abs(d) > 5) w.push(`Zielzeit ändert sich um ${Math.abs(d).toFixed(1).replace('.', ',')} % – bitte genau prüfen.`);
      if (new Date(rec.competitionDate) < now) w.push('Das Datum liegt in der Vergangenheit.');
      if (existing && existing.targetSeconds === rec.targetSeconds && existing.competitionDate === rec.competitionDate) { warnings.push(`${label}: keine Änderung.`); return; }
      const note = text(x.begruendung);
      changes.push({ id: `goal-${i}`, type: existing ? 'goalUpdate' : 'goalNew', label: `${existing ? 'Wettkampfziel' : 'Neues Wettkampfziel'}: ${rec.competitionName} – ${rec.event} (${COURSES[rec.course]})`,
        before: existing ? [fmtSwimTime(existing.targetSeconds), existing.competitionDate] : null, after: [fmtSwimTime(rec.targetSeconds), rec.competitionDate], reason: note, warnings: w,
        record: existing ? rec : { ...rec, notes: note ? `KI-Vorschlag: ${note}`.slice(0, 1000) : '' } });
    } catch (e) { warnings.push(`${label} übersprungen: ${e.message}`); }
  });
  if (list.length > 10) warnings.push('Mehr als 10 Wettkampfziele – nur die ersten 10 wurden geprüft.');

  const notes = (Array.isArray(j.hinweise) ? j.hinweise : j.hinweise ? [j.hinweise] : []).map((h) => text(h)).filter(Boolean).slice(0, 10);
  return { reportUntil: validDay(j.berichtBis) ? String(j.berichtBis).slice(0, 10) : null, changes, notes, warnings };
}

/** Short log entry for the setting `aiGoalUpdates` (kept for traceability, newest first). */
export function goalsUpdateLogEntry(applied, { reportUntil = null, now = new Date() } = {}) {
  return { appliedAt: iso(now), reportUntil, changes: applied.map((c) => ({ label: c.label, before: c.before, after: c.after, reason: c.reason })) };
}
