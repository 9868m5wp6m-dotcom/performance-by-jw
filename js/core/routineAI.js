// Routine creation with an AI of the user's choice, without an API key or costs:
// the app builds a prompt, the user pastes it into their AI app, and pastes the answer back.
// The answer is parsed strictly and validated before anything is stored.
import { uuid, fold } from './util.js';
import { toDate, iso } from './dates.js';
import { validateRoutine } from './model.js';

const TYPE_MAP = { w: 'warmup', warmup: 'warmup', a: 'working', working: 'working', f: 'failure', failure: 'failure' };

/** Short summary of recent strength training (exercise, best set, sets) for the prompt. No personal identifiers. */
export function strengthSummary(strength, weeks = 8, now = new Date()) {
  const since = now.getTime() - weeks * 7 * 86400000;
  const recent = strength.filter((w) => toDate(w.date).getTime() >= since);
  const byEx = new Map();
  for (const w of recent) for (const s of w.sets) {
    if (!s.completed) continue;
    const e = byEx.get(s.exercise) || { sets: 0, best: null };
    e.sets++;
    if (!e.best || s.weightKg * (1 + s.reps / 30) > e.best.weightKg * (1 + e.best.reps / 30)) e.best = s;
    byEx.set(s.exercise, e);
  }
  const lines = [...byEx.entries()].sort((a, b) => b[1].sets - a[1].sets).slice(0, 25)
    .map(([name, e]) => `- ${name}: ${e.sets} Arbeitssätze, bester Satz ${e.best.weightKg} kg × ${e.best.reps}`);
  return { workouts: recent.length, text: lines.join('\n') };
}

export function buildRoutinePrompt({ mode = 'create', goal = '', days = '', duration = '', equipment = '', notes = '', program = '', includeHistory = true, includeRoutines = false }, data, now = new Date()) {
  const parts = [];
  parts.push(mode === 'convert'
    ? 'Wandle mein folgendes Trainingsprogramm in das unten beschriebene JSON-Format um. Übernimm Übungen, Sätze, Wiederholungen und Gewichte genau so, wie sie dastehen; erfinde nichts dazu. Wo etwas fehlt, lass das Feld weg.'
    : 'Erstelle mir ein Krafttrainingsprogramm als Gym-Routinen. Ich trainiere zusätzlich Schwimmen; das Krafttraining soll das Schwimmen unterstützen und die Regeneration nicht überlasten.');
  if (mode === 'convert') parts.push(`\nMein Programm:\n"""\n${program.trim()}\n"""`);
  if (mode !== 'convert') {
    const facts = [
      goal && `Ziel: ${goal}`, days && `Krafttage pro Woche: ${days}`, duration && `Dauer pro Einheit: ${duration} Minuten`,
      equipment && `Ausrüstung: ${equipment}`, notes && `Hinweise/Einschränkungen: ${notes}`
    ].filter(Boolean);
    if (facts.length) parts.push(`\n${facts.join('\n')}`);
  }
  if (includeHistory) {
    const h = strengthSummary(data.strength || [], 8, now);
    if (h.workouts) parts.push(`\nMein Krafttraining der letzten 8 Wochen (${h.workouts} Einheiten):\n${h.text}\nNutze das für realistische Startgewichte.`);
  }
  if (includeRoutines && (data.routines || []).length) {
    parts.push(`\nMeine aktuellen Routinen (zum Überarbeiten):\n${JSON.stringify(data.routines.map((r) => ({ program: r.program, name: r.name, exercises: r.exercises.map((e) => ({ name: e.name, restSeconds: e.restSeconds ?? r.restSeconds, sets: e.sets })) })))}`);
  }
  parts.push(`
Antworte AUSSCHLIESSLICH mit einem JSON-Objekt in genau diesem Format (keine Erklärung davor oder danach):
{
  "program": "Name des Programms",
  "notes": "kurze Begründung und Progressionsregel (optional)",
  "routines": [
    {
      "name": "Name der Einheit, z. B. Push",
      "restSeconds": 120,
      "exercises": [
        {
          "name": "Übungsname auf Deutsch",
          "restSeconds": 150,
          "sets": [
            { "type": "W", "reps": 8, "weightKg": 40 },
            { "type": "A", "reps": 6, "weightKg": 80 },
            { "type": "F", "reps": 8, "weightKg": 70 }
          ]
        }
      ]
    }
  ]
}
Regeln: "type" ist "W" (Aufwärmsatz), "A" (Arbeitssatz) oder "F" (bis Muskelversagen). "reps" ist eine ganze Zahl. "weightKg" ist eine Zahl in kg oder null, wenn unbekannt. "restSeconds" sind Sekunden (0–900). Die Reihenfolge der Routinen ist die Reihenfolge im Wochenablauf.`);
  return parts.join('\n').trim();
}

function extractJSON(text) {
  const t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : t;
  const start = body.indexOf('{'); const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('In der Antwort wurde kein JSON gefunden. Bitte die komplette Antwort der KI einfügen.');
  try { return JSON.parse(body.slice(start, end + 1)); } catch { throw new Error('Das JSON in der Antwort ist unvollständig oder fehlerhaft. Bitte die KI bitten, nur gültiges JSON zu senden.'); }
}

const int = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n) : null; };
const kgNum = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 4) / 4 : null; };
const restNum = (v) => { const n = int(v); return n === null ? null : Math.max(0, Math.min(900, n)); };

/** Parses and validates an AI answer. Returns { program, notes, routines, warnings } or throws with a German message. */
export function parseRoutineAnswer(text, existing = [], now = new Date()) {
  const obj = extractJSON(text);
  const list = Array.isArray(obj) ? obj : obj.routines;
  if (!Array.isArray(list) || !list.length) throw new Error('Die Antwort enthält keine Routinen.');
  const program = String(obj.program || 'KI-Programm').trim().slice(0, 80);
  const warnings = [];
  const routines = list.map((r, i) => {
    const routine = {
      id: uuid(), name: String(r.name || `Tag ${i + 1}`).trim().slice(0, 80), program, restSeconds: restNum(r.restSeconds) ?? 120, notes: '',
      order: existing.length + i, updatedAt: iso(now), source: 'ai',
      exercises: (r.exercises || []).map((e) => ({
        name: String(e.name || '').trim().slice(0, 80),
        restSeconds: restNum(e.restSeconds),
        sets: (Array.isArray(e.sets) ? e.sets : []).map((s) => {
          const reps = int(s.reps);
          return { type: TYPE_MAP[fold(String(s.type || 'A'))] || 'working', reps: reps && reps > 0 && reps <= 200 ? reps : null, weightKg: kgNum(s.weightKg ?? s.weight ?? s.kg) };
        })
      })).filter((e) => e.name && e.sets.length)
    };
    const dropped = (r.exercises || []).length - routine.exercises.length;
    if (dropped > 0) warnings.push(`${routine.name}: ${dropped} Übung(en) ohne Namen oder Sätze übersprungen.`);
    validateRoutine(routine);
    return routine;
  });
  return { program, notes: typeof obj.notes === 'string' ? obj.notes.trim().slice(0, 1500) : '', routines, warnings };
}
