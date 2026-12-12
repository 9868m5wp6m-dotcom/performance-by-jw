// File-based provider imports. No live API connection, no credentials in the browser.
// Every imported measurement goes through the review queue first (approve / reject).
import { parseCSV, findHeader, parseFlexibleDate, num } from './csv.js';
import { uuid } from '../util.js';
import { iso, dayKey } from '../dates.js';
import { MEASUREMENT_KINDS, validateMeasurement, makeStrengthSet, validateStrengthWorkout } from '../model.js';

/**
 * WHOOP "Export my data" → physiological_cycles.csv (and optionally sleeps.csv).
 * Column names are matched tolerantly because WHOOP may rename them.
 */
const WHOOP_COLUMNS = [
  { kind: 'recoveryScore', unit: '%', patterns: [/^recovery score/] },
  { kind: 'restingHeartRate', unit: 'bpm', patterns: [/^resting heart rate/] },
  { kind: 'hrv', unit: 'ms', patterns: [/^heart rate variability/, /^hrv/] },
  { kind: 'strain', unit: '', patterns: [/^day strain/, /^strain/] },
  { kind: 'caloriesExpended', unit: 'kcal', estimate: true, patterns: [/^energy burned/, /^calories/] },
  { kind: 'respiratoryRate', unit: 'rpm', patterns: [/^respiratory rate/] },
  { kind: 'sleepQuality', unit: '%', patterns: [/^sleep performance/] },
  { kind: 'sleepDuration', unit: 'h', minutes: true, patterns: [/^asleep duration/] }
];

export function parseWhoopCSV(text) {
  const { headers, records } = parseCSV(text);
  const dateHeader = findHeader(headers, [/^cycle start time/, /^wake onset/, /^sleep onset/, /^date/]);
  const mapped = WHOOP_COLUMNS.map((c) => ({ ...c, header: findHeader(headers, c.patterns) })).filter((c) => c.header);
  const errors = [];
  if (!dateHeader) errors.push('Keine Datumsspalte gefunden (erwartet z. B. „Cycle start time“).');
  if (!mapped.length) errors.push('Keine bekannten WHOOP-Messwertspalten gefunden.');
  const samples = [];
  if (!errors.length) {
    records.forEach((row, idx) => {
      const date = parseFlexibleDate(row[dateHeader]);
      if (!date) { errors.push(`Zeile ${idx + 2}: Datum nicht lesbar.`); return; }
      for (const col of mapped) {
        let value = num(row[col.header]);
        if (value === null) continue;
        if (col.minutes) value = Math.round((value / 60) * 100) / 100;
        const externalID = `whoop:${col.kind}:${dayKey(date)}`;
        const m = { id: uuid(), kind: col.kind, value, unit: col.unit, measuredAt: iso(date), origin: 'whoop', externalID, isEstimate: Boolean(col.estimate) };
        try { validateMeasurement(m); samples.push(m); } catch (e) { errors.push(`Zeile ${idx + 2} (${MEASUREMENT_KINDS[col.kind].label}): ${e.message}`); }
      }
    });
  }
  return { samples, errors, mappedColumns: mapped.map((c) => `${c.header} → ${MEASUREMENT_KINDS[c.kind].label}`), rowCount: records.length };
}

/**
 * Generic measurement CSV (e.g. exported from Apple Health via a third-party app or a scale):
 * columns date, kind, value[, unit, origin, is_estimate]. kind uses the app's internal keys.
 */
export function parseMeasurementCSV(text, defaultOrigin = 'other') {
  const { headers, records } = parseCSV(text);
  const h = (names) => findHeader(headers, names);
  const dateH = h(['date', 'datum', 'measured_at', /^date/]);
  const kindH = h(['kind', 'typ', 'type', 'metric']);
  const valueH = h(['value', 'wert']);
  const unitH = h(['unit', 'einheit']);
  const originH = h(['origin', 'quelle', 'source']);
  const estH = h(['is_estimate', 'schaetzung', 'estimate']);
  const errors = []; const samples = [];
  if (!dateH || !kindH || !valueH) {
    errors.push('Erforderliche Spalten: date, kind, value (optional unit, origin, is_estimate).');
    return { samples, errors, rowCount: records.length };
  }
  records.forEach((row, idx) => {
    const date = parseFlexibleDate(row[dateH]);
    const kind = row[kindH];
    const value = num(row[valueH]);
    if (!date || !MEASUREMENT_KINDS[kind] || value === null) { errors.push(`Zeile ${idx + 2}: ungültig (Datum, Typ oder Wert).`); return; }
    const origin = (originH && row[originH]) || defaultOrigin;
    const m = {
      id: uuid(), kind, value, unit: (unitH && row[unitH]) || MEASUREMENT_KINDS[kind].unit, measuredAt: iso(date),
      origin, externalID: `${origin}:${kind}:${iso(date)}`, isEstimate: estH ? /^(true|1|ja|yes)$/i.test(row[estH]) : false
    };
    try { validateMeasurement(m); samples.push(m); } catch (e) { errors.push(`Zeile ${idx + 2}: ${e.message}`); }
  });
  return { samples, errors, rowCount: records.length };
}

/**
 * Hevy CSV export (Settings → Export data). Expected columns include title, start_time,
 * exercise_title, set_index, set_type, weight_kg, reps, rpe. Warm-up sets stay "not completed"
 * so they never count as working sets.
 */
export function parseHevyCSV(text) {
  const { headers, records } = parseCSV(text);
  const h = (names) => findHeader(headers, names);
  const titleH = h(['title', 'workout_title']);
  const startH = h(['start_time', 'start time', 'date']);
  const exH = h(['exercise_title', 'exercise', 'exercise_name']);
  const idxH = h(['set_index', 'set_order', 'set']);
  const typeH = h(['set_type']);
  const kgH = h(['weight_kg', 'weight (kg)', 'weight']);
  const lbsH = h(['weight_lbs']);
  const repsH = h(['reps']);
  const rpeH = h(['rpe']);
  const notesH = h(['description', 'notes']);
  const errors = [];
  if (!startH || !exH || !repsH) {
    errors.push('Erforderliche Hevy-Spalten nicht gefunden (start_time, exercise_title, reps).');
    return { workouts: [], errors, rowCount: records.length, skippedRows: 0 };
  }
  const groups = new Map();
  let skipped = 0;
  records.forEach((row, i) => {
    const date = parseFlexibleDate(row[startH]);
    const reps = num(row[repsH]);
    let weight = kgH ? num(row[kgH]) : null;
    if (weight === null && lbsH) { const lbs = num(row[lbsH]); weight = lbs === null ? null : Math.round(lbs * 0.45359237 * 10) / 10; }
    if (!date || !row[exH]) { errors.push(`Zeile ${i + 2}: Datum oder Übung fehlt.`); return; }
    if (!(reps > 0)) { skipped++; return; } // time/distance-only sets are not strength sets
    const key = `${row[startH]}|${titleH ? row[titleH] : ''}`;
    if (!groups.has(key)) groups.set(key, { date, title: (titleH && row[titleH]) || 'Hevy-Workout', notes: (notesH && row[notesH]) || '', sets: [] });
    const g = groups.get(key);
    const type = typeH ? String(row[typeH]).toLowerCase() : 'normal';
    const rpe = rpeH ? num(row[rpeH]) : null;
    g.sets.push({ exercise: row[exH].trim(), index: idxH ? num(row[idxH]) : g.sets.length, reps: Math.round(reps), weightKg: weight ?? 0, warmup: type === 'warmup', failure: type === 'failure', rir: rpe !== null && rpe >= 1 && rpe <= 10 ? Math.max(0, 10 - rpe) : null });
  });
  const workouts = [...groups.values()].map((g) => {
    const counters = new Map();
    const sets = g.sets.map((s) => {
      const n = (counters.get(s.exercise) || 0) + 1;
      counters.set(s.exercise, n);
      return makeStrengthSet({ exercise: s.exercise, setNumber: n, reps: s.reps, weightKg: s.weightKg, rir: s.failure ? 0 : s.rir, completed: !s.warmup, setType: s.warmup ? 'warmup' : s.failure ? 'failure' : 'working' });
    });
    const w = { id: uuid(), date: iso(g.date), programName: 'Hevy', trainingDay: g.title, sets, notes: g.notes, origin: 'hevy', externalID: `hevy:${iso(g.date)}:${g.title}` };
    try { validateStrengthWorkout(w); return w; } catch (e) { errors.push(`${g.title}: ${e.message}`); return null; }
  }).filter(Boolean).sort((a, b) => new Date(a.date) - new Date(b.date));
  return { workouts, errors, rowCount: records.length, skippedRows: skipped };
}
