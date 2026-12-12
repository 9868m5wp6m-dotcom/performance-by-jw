// Strength workouts from pasted text: Hevy "share workout" text, Strong-style exports and free notes.
// Recognised set notations (one set per line, or several per line):
//   "Set 1: 80 kg x 8"  ·  "Set 1 (warm-up): 60kg × 10"  ·  "80 x 8"  ·  "3x8 80kg"  ·  "3 × 8 @ 80 kg"
//   "80kg 3x8"  ·  "100x5, 100x5, 105x3"  ·  "12 reps" / "12 Wdh." (body weight)  ·  "+10 kg x 6" (added load)
// Flags: W / warm-up / Aufwärm → warm-up, F / failure / Versagen → failure, "RIR 2" / "@8" (RPE → RIR = 10 − RPE).
import { uuid } from '../util.js';
import { iso } from '../dates.js';
import { makeStrengthSet, validateStrengthWorkout } from '../model.js';

const MONTHS = { jan: 0, january: 0, januar: 0, feb: 1, february: 1, februar: 1, mar: 2, march: 2, mär: 2, märz: 2, maerz: 2, apr: 3, april: 3, may: 4, mai: 4, jun: 5, june: 5, juni: 5, jul: 6, july: 6, juli: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, okt: 9, oktober: 9, nov: 10, november: 10, dec: 11, december: 11, dez: 11, dezember: 11 };
const LB = 0.45359237;
const num = (s) => Number(String(s).replace(',', '.'));
const roundKg = (v) => Math.round(v * 4) / 4;

/** Finds a date (and time) in the text: "Thursday, Dec 10, 2026 at 6:05pm", "10.12.2026 18:05", "2026-12-10". */
export function findDate(text) {
  let m = text.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
  m = text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:,?\s*(?:um\s*)?(\d{1,2})[:.](\d{2}))?/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(y, +m[2] - 1, +m[1], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0); }
  m = text.match(/\b([A-Za-zÄäÖöÜü]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(?:\s*(?:at|um|,)?\s*(\d{1,2}):(\d{2})\s*(am|pm)?)?/i);
  if (m && MONTHS[m[1].toLowerCase()] !== undefined) {
    let h = m[4] ? +m[4] : 12; if (m[6]?.toLowerCase() === 'pm' && h < 12) h += 12; if (m[6]?.toLowerCase() === 'am' && h === 12) h = 0;
    return new Date(+m[3], MONTHS[m[1].toLowerCase()], +m[2], h, m[5] ? +m[5] : 0);
  }
  m = text.match(/\b(\d{1,2})\.?\s+([A-Za-zÄäÖöÜü]{3,9})\.?\s+(\d{4})(?:,?\s*(?:um\s*)?(\d{1,2}):(\d{2}))?/);
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) return new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
  return null;
}

function flagsOf(line) {
  const l = line.toLowerCase();
  const warmup = /warm|aufwärm|aufwaerm|\[w\]|\(w\)|^\s*w\s*[:\-–]|\bw\d|\bw\s+\d/.test(l);
  const failure = /fail|versagen|\[f\]|\(f\)|^\s*f\s*[:\-–]|\bto failure\b/.test(l);
  let rir = null;
  const r = l.match(/rir\s*[:=]?\s*(\d+(?:[.,]\d)?)/); if (r) rir = num(r[1]);
  const rpe = l.match(/(?:rpe\s*[:=]?\s*|@\s*)(\d+(?:[.,]\d)?)(?!\s*(?:kg|lb))/); if (rir === null && rpe && num(rpe[1]) >= 5 && num(rpe[1]) <= 10) rir = Math.max(0, 10 - num(rpe[1]));
  return { type: warmup ? 'warmup' : failure ? 'failure' : 'working', rir };
}

const W = String.raw`([+]?\d+(?:[.,]\d+)?)\s*(kg|kilo|lbs?|pounds?)?`;
const X = String.raw`\s*[x×*]\s*`;

/** Parses the set part of a line → [{ reps, weightKg, type, rir }] (empty if none). */
export function parseSets(line, unitHint = 'kg') {
  const f = flagsOf(line);
  const clean = line.replace(/rir\s*[:=]?\s*\d+(?:[.,]\d)?/ig, ' ').replace(/rpe\s*[:=]?\s*\d+(?:[.,]\d)?/ig, ' ').replace(/^\s*(set|satz)\s*\d+\s*(\([^)]*\)|\[[^\]]*\])?\s*[:.\-–]?/i, ' ');
  const toKg = (w, u) => { const v = num(w); if (!Number.isFinite(v)) return 0; return roundKg(/lb|pound/i.test(u || unitHint) ? v * LB : v); };
  const out = [];
  let m;
  // "3x8 80kg" / "3 × 8 @ 80 kg" / "4x6 mit 100 kg"
  m = clean.match(new RegExp(String.raw`\b(\d{1,2})${X}(\d{1,3})\b\s*(?:@|mit|with|à|a|bei)?\s*` + W + String.raw`(?!\s*[x×*])`, 'i'));
  if (m && m[4] && Number(m[1]) <= 12) { for (let i = 0; i < +m[1]; i++) out.push({ reps: +m[2], weightKg: toKg(m[3], m[4]), ...f }); return out; }
  // "80kg 3x8" / "80 kg: 3 × 8" (unit required)
  m = clean.match(new RegExp(String.raw`([+]?\d+(?:[.,]\d+)?)\s*(kg|kilo|lbs?|pounds?)\s*[:,]?\s*(\d{1,2})${X}(\d{1,3})\b`, 'i'));
  if (m && m[2] && Number(m[3]) <= 12) { for (let i = 0; i < +m[3]; i++) out.push({ reps: +m[4], weightKg: toKg(m[1], m[2]), ...f }); return out; }
  // "3x8" alone (no load) → sets × reps with body weight
  m = clean.match(new RegExp(String.raw`^\s*(\d{1,2})${X}(\d{1,3})\s*(bw|körpergewicht|bodyweight)?\s*$`, 'i'));
  if (m && +m[1] <= 12) { for (let i = 0; i < +m[1]; i++) out.push({ reps: +m[2], weightKg: 0, ...f }); return out; }
  // "80 kg x 8", "100x5, 100x5, 105x3", "+10 kg x 6"
  const re = new RegExp(W + X + String.raw`(\d{1,3})\b(?!\s*[x×*])`, 'gi');
  while ((m = re.exec(clean))) out.push({ reps: +m[3], weightKg: toKg(m[1], m[2]), ...f });
  if (out.length) return out;
  // "12 reps" / "12 Wdh." (body weight)
  m = clean.match(/\b(\d{1,3})\s*(reps?|wdh\.?|wiederholungen)\b/i);
  if (m) return [{ reps: +m[1], weightKg: 0, ...f }];
  // "3x10" without load (body weight)
  m = clean.match(new RegExp(String.raw`^\s*(\d{1,2})${X}(\d{1,3})\s*(bw|kg|körpergewicht|bodyweight)?\s*$`, 'i'));
  if (m && +m[1] <= 12 && (!m[3] || !/kg/i.test(m[3]))) { for (let i = 0; i < +m[1]; i++) out.push({ reps: +m[2], weightKg: 0, ...f }); return out; }
  return out;
}

const NOISE = /^(@?hevy|https?:\/\/|#|duration|dauer|volume|volumen|sets?:?\s*\d+$|records?|prs?\b|notes?:|notiz|logged with|strong app|created with)/i;
const NAME_LINE = /^[^\d+@].{1,60}$/;
const SET_LINE = /^(set|satz)\s*\d+\s*[:.]\s*/i;

/**
 * Parses pasted text into one strength workout.
 * Returns { workout, exercises:[{name, sets}], warnings, recognised }.
 */
export function parseWorkoutText(text, { date = null, name = '' } = {}) {
  const raw = String(text || '').replace(/\r/g, '');
  const lines = raw.split('\n').map((l) => l.trim());
  const unitHint = /\blbs?\b/i.test(raw) && !/\bkg\b/i.test(raw) ? 'lb' : 'kg';
  const exercises = []; const warnings = []; const extras = [];
  let current = null; let title = name.trim();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || NOISE.test(line)) continue;
    // "Bankdrücken: 3x8 80kg" or "Bankdrücken 80x8, 80x8" (name + sets on one line)
    const inline = line.match(/^([A-Za-zÄÖÜäöüß][^:\d]{1,50}?)\s*[:\-–]\s*(.+)$/) || line.match(/^([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß()\s.\-/]{1,50}?)\s+([+]?\d.*)$/);
    if (inline && !/^(set|satz)\b/i.test(inline[1].trim())) {
      const sets = parseSets(inline[2], unitHint);
      let exName = inline[1].trim().replace(/[:\-–]$/, '').trim();
      const flag = exName.match(/\s+([WFA])$/);
      if (flag) { exName = exName.slice(0, -2).trim(); const t = { W: 'warmup', F: 'failure', A: 'working' }[flag[1]]; sets.forEach((x) => { x.type = t; if (t === 'failure') x.rir = 0; }); }
      if (sets.length) {
        const prev = exercises.find((e) => e.name.toLowerCase() === exName.toLowerCase());
        if (prev) { (flag?.[1] === 'W' ? prev.sets.unshift(...sets) : prev.sets.push(...sets)); current = prev; } else { current = { name: exName, sets }; exercises.push(current); }
        continue;
      }
    }
    const sets = parseSets(line, unitHint);
    if (sets.length && current) { current.sets.push(...sets); continue; }
    if (sets.length && !current) { warnings.push(`Zeile ohne Übung ignoriert: „${line}“`); continue; }
    if (!exercises.length && !title && findDate(line)) { const rest = line.replace(/(\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{2,4})([ T,]*(um\s*)?\d{1,2}[:.]\d{2})?/, '').replace(/\s{2,}/g, ' ').trim(); if (rest && !/^[A-Za-z]+day,/i.test(line) && /[A-Za-zÄÖÜäöü]{3}/.test(rest)) title = rest.replace(/[,·\-–]+$/, '').trim(); continue; }
    if (NAME_LINE.test(line) && !findDate(line)) {
      // First name-like line before any exercise with a following set line → exercise; otherwise title.
      const next = lines.slice(i + 1).find((l) => l && !NOISE.test(l));
      if (next && parseSets(next, unitHint).length) { current = { name: line.replace(/[:\-–]$/, '').trim(), sets: [] }; exercises.push(current); }
      else if (next && SET_LINE.test(next)) {
        // Exercise whose sets are distance/time (e.g. rowing "0.4 km - 1min 30s"): keep it as a note.
        const parts = [];
        while (i + 1 < lines.length && SET_LINE.test(lines[i + 1])) { i++; parts.push(lines[i].replace(SET_LINE, '').trim()); }
        extras.push(`${line}: ${parts.join(', ')}`); current = null;
      } else if (!exercises.length && !title) title = line;
    }
  }
  const used = exercises.filter((e) => e.sets.length);
  const when = date || findDate(raw) || new Date();
  const sets = [];
  for (const ex of used) {
    ex.sets.forEach((s, i) => sets.push(makeStrengthSet({ exercise: ex.name, setNumber: i + 1, reps: Math.max(1, Math.min(200, s.reps)), weightKg: Math.max(0, Math.min(1000, s.weightKg)), rir: s.type === 'failure' ? 0 : (s.rir == null ? null : Math.round(s.rir)), completed: s.type !== 'warmup', setType: s.type })));
  }
  const workout = { id: uuid(), date: iso(when), trainingDay: title || 'Importiertes Training', sets, notes: ['Per Text importiert', ...extras].join('\n'), origin: 'text-import' };
  if (sets.length) validateStrengthWorkout(workout);
  if (extras.length) warnings.push(`Ohne Kraftsätze, als Notiz übernommen: ${extras.map((e) => e.split(':')[0]).join(', ')}`);
  return { workout, exercises: used, warnings, recognised: sets.length > 0, dateFound: Boolean(date || findDate(raw)) };
}

/** Prompt that asks any AI to convert an unknown format into the plain format this parser reads. */
export function conversionPrompt(text) {
  return ['Wandle dieses Krafttraining in genau dieses Textformat um, ohne Erklärungen:',
    '', 'Titel des Trainings', 'TT.MM.JJJJ HH:MM', '', 'Übungsname', 'Satz 1: 80 kg x 8', 'Satz 2 (W): 40 kg x 10   ← W = Aufwärmsatz', 'Satz 3 (F): 70 kg x 9   ← F = bis Muskelversagen', '',
    'Regeln: Gewichte in kg (lbs umrechnen), Körpergewichtsübungen mit 0 kg bzw. Zusatzgewicht (+10 kg), jede Übung durch eine Leerzeile getrennt.', '', 'Training:', '"""', String(text || '').trim(), '"""'].join('\n');
}
