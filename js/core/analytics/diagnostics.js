// Diagnostics & tests: protocols (what is entered, what is computed), lactate threshold
// interpolation and better/worse trends per parameter. Results are stored in the setting
// `diagnostics` as [{ id, date, protocol, inputs:{}, values:{param:value}, computed:[param], context, note }].
import { isNum, parseNumber, parseSwimTime } from '../util.js';
import { toDate } from '../dates.js';
import { PARAMETERS } from '../catalog.js';
import { LIFTS, MANUAL_LIFTS } from './strength.js';

const f = (key, label, extra = {}) => ({ key, label, kind: 'number', ...extra });

export const PROTOCOLS = {
  jump: {
    label: 'Sprungtest', icon: 'vbt', category: 'power',
    about: 'CMJ (Hände an der Hüfte), Squat Jump (aus 90° ohne Ausholen) und Drop Jump. Beste von 3 Versuchen eintragen. Messen z. B. mit der App „My Jump“ oder einer Sprungmatte.',
    fields: [f('cmjHeight', 'CMJ-Höhe (cm)'), f('sjHeight', 'Squat-Jump-Höhe (cm)'), f('dropJumpHeight', 'Drop-Jump-Höhe (cm)'), f('groundContactTime', 'Bodenkontaktzeit Drop Jump (ms)', { integer: true })],
    context: [{ key: 'boxCm', label: 'Boxhöhe Drop Jump (cm)', kind: 'number' }],
    compute(v) {
      const out = {};
      if (isNum(v.dropJumpHeight) && isNum(v.groundContactTime) && v.groundContactTime > 0) out.rsi = (v.dropJumpHeight / 100) / (v.groundContactTime / 1000);
      if (isNum(v.cmjHeight) && isNum(v.sjHeight) && v.sjHeight > 0) out.eur = v.cmjHeight / v.sjHeight;
      return out;
    }
  },
  strength: {
    label: 'Krafttest (xRM)', icon: 'strength', category: 'strength',
    about: 'Gewicht, das du genau 1, 3, 5 oder 10 Mal sauber schaffst. Es reicht ein Wert. Max. Wiederholungen z. B. für Klimmzüge mit Körpergewicht.',
    fields: [f('rm1', '1RM (kg)'), f('rm3', '3RM (kg)'), f('rm5', '5RM (kg)'), f('rm10', '10RM (kg)'), f('maxReps', 'Max. Wiederholungen', { integer: true })],
    context: [{ key: 'lift', label: 'Übung', kind: 'lift' }],
    compute(v, { bodyWeight }) {
      const est = [[v.rm1, 1], [v.rm3, 3], [v.rm5, 5], [v.rm10, 10]].filter(([w]) => isNum(w)).map(([w, n]) => (n === 1 ? w : w * (1 + n / 30)));
      const out = {};
      if (est.length) out.e1rm = Math.max(...est);
      if (isNum(out.e1rm) && isNum(bodyWeight) && bodyWeight > 0) out.relativeStrength = out.e1rm / bodyWeight;
      return out;
    }
  },
  isometric: {
    label: 'Isometrische Kraft', icon: 'strength', category: 'power',
    about: 'Maximalkraft gegen festen Widerstand, z. B. Isometric Mid-Thigh Pull (IMTP) auf einer Kraftmessplatte oder mit Zugsensor.',
    fields: [f('isometricForce', 'Maximale Kraft (N)', { integer: true }), f('rfd', 'Kraftanstiegsrate 0–200 ms (N/s)', { integer: true })],
    context: [{ key: 'exercise', label: 'Test', kind: 'choice', options: [['IMTP', 'Mid-Thigh Pull (IMTP)'], ['Isometrische Kniebeuge', 'Isometrische Kniebeuge'], ['Zug Schulter', 'Zug Schulter (Schwimmzug)'], ['Sonstiges', 'Sonstiges']] }],
    compute(v, { bodyWeight }) {
      return isNum(v.isometricForce) && isNum(bodyWeight) && bodyWeight > 0 ? { isometricForceRel: v.isometricForce / bodyWeight } : {};
    }
  },
  lactate: {
    label: 'Laktat-Stufentest', icon: 'flask', category: 'endurance',
    about: 'Pro Stufe eine Zeile: Tempo je 100 m (Schwimmen) oder Watt (Rad/Ergo), Laktat in mmol/l, Puls. Beispiel: „1:20,0; 1,4; 148“. Die App rechnet die Schwellen bei 2 und 4 mmol aus.',
    fields: [],
    steps: true,
    context: [{ key: 'mode', label: 'Art', kind: 'choice', options: [['swim', 'Schwimmen (Tempo je 100 m)'], ['power', 'Rad/Ergo (Watt)']] }],
    compute(v, ctx, inputs) { return lactateResults(parseSteps(inputs.steps || '', inputs.mode || 'swim'), inputs.mode || 'swim'); }
  },
  vo2: {
    label: 'Spiroergometrie / VO₂max', icon: 'heart', category: 'endurance',
    about: 'Werte aus dem Testbericht (Sportmedizin, Leistungsdiagnostik). Fehlt der relative oder absolute VO₂max-Wert, rechnet die App ihn mit deinem Gewicht aus.',
    fields: [f('vo2max', 'VO₂max (ml/kg/min)'), f('vo2maxAbs', 'VO₂max absolut (l/min)'), f('maxHeartRate', 'Max. Puls', { integer: true }), f('veMax', 'Max. Atemminutenvolumen (l/min)'), f('rerMax', 'RER max.'), f('lactateMax', 'Max. Laktat (mmol/l)')],
    context: [{ key: 'device', label: 'Gerät', kind: 'choice', options: [['Laufband', 'Laufband'], ['Rad', 'Rad'], ['Schwimmen', 'Schwimmen / Strömungskanal'], ['Ruderergometer', 'Ruderergometer']] }],
    compute(v, { bodyWeight }) {
      const out = {};
      if (isNum(v.vo2maxAbs) && !isNum(v.vo2max) && isNum(bodyWeight)) out.vo2max = (v.vo2maxAbs * 1000) / bodyWeight;
      if (isNum(v.vo2max) && !isNum(v.vo2maxAbs) && isNum(bodyWeight)) out.vo2maxAbs = (v.vo2max * bodyWeight) / 1000;
      return out;
    }
  },
  ftp: {
    label: 'FTP-Test (Rad/Ergo)', icon: 'vbt', category: 'endurance',
    about: '20 Minuten so gleichmäßig und hart wie möglich. FTP ≈ 95 % der 20-min-Leistung.',
    fields: [f('power20', '20-min-Leistung (W)', { integer: true })],
    context: [],
    compute(v, { bodyWeight }) { return isNum(v.power20) ? { ftp: v.power20 * 0.95 } : {}; }
  },
  sprint: {
    label: 'Sprinttest', icon: 'swim', category: 'endurance',
    about: 'Beste Zeit über eine kurze Strecke (z. B. 15 m, 25 m), immer gleich: gleiche Startart, gleiche Lage, gleiche Zeitnahme.',
    fields: [f('sprintTime', 'Zeit (s)', { time: true })],
    context: [{ key: 'distance', label: 'Strecke (m)', kind: 'choice', options: [['15', '15 m'], ['25', '25 m'], ['50', '50 m'], ['10', '10 m (an Land)'], ['30', '30 m (an Land)']] },
      { key: 'start', label: 'Start', kind: 'choice', options: [['Block', 'Startblock'], ['Wasser', 'Wasserstart'], ['Abstoß', 'Abstoß'], ['fliegend', 'fliegend']] },
      { key: 'stroke', label: 'Lage', kind: 'choice', options: [['Freistil', 'Freistil'], ['Schmetterling', 'Schmetterling'], ['Rücken', 'Rücken'], ['Brust', 'Brust'], ['Lauf', 'Lauf']] }],
    compute() { return {}; }
  },
  economy: {
    label: 'Schwimmökonomie', icon: 'swim', category: 'swim',
    about: 'Eine Strecke in festem, ruhigem Tempo, Armzüge zählen. Für Vergleiche immer gleiche Strecke, Lage und ähnliches Tempo.',
    fields: [f('swimRepTime', 'Zeit (s)', { time: true }), f('strokes', 'Armzüge gesamt', { integer: true, raw: true }), f('heartRate', 'Puls danach', { integer: true, raw: true })],
    context: [{ key: 'distance', label: 'Strecke (m)', kind: 'choice', options: [['50', '50 m'], ['100', '100 m'], ['200', '200 m'], ['25', '25 m']] },
      { key: 'pool', label: 'Becken', kind: 'choice', options: [['25', '25 m'], ['50', '50 m']] },
      { key: 'stroke', label: 'Lage', kind: 'choice', options: [['Freistil', 'Freistil'], ['Schmetterling', 'Schmetterling'], ['Rücken', 'Rücken'], ['Brust', 'Brust']] }],
    compute(v, ctx, inputs) {
      const d = Number(inputs.distance) || 50; const pool = Number(inputs.pool) || 25; const lengths = d / pool;
      const out = {};
      if (isNum(v.swimRepTime) && isNum(inputs.strokes) && inputs.strokes > 0) {
        out.distancePerStroke = d / inputs.strokes;
        out.strokeRate = (inputs.strokes / v.swimRepTime) * 60;
        out.swolf = v.swimRepTime / lengths + inputs.strokes / lengths;
      }
      return out;
    }
  },
  mobility: {
    label: 'Beweglichkeit', icon: 'body', category: 'mobility',
    about: 'Immer aufgewärmt oder immer kalt messen, nicht mischen. Bei Seiten-Tests die schlechtere Seite eintragen.',
    fields: [f('sitAndReach', 'Sit-and-Reach (cm)'), f('shoulderFlexion', 'Schulterflexion (°)', { integer: true }), f('ankleDorsiflexion', 'Knie-zur-Wand (cm)')],
    context: [],
    compute() { return {}; }
  },
  lungs: {
    label: 'Atmung & Lunge', icon: 'heart', category: 'endurance',
    about: 'Spirometrie beim Arzt oder mit Heimgerät. Atemanhalten nur an Land üben, nie allein im Wasser.',
    fields: [f('vitalCapacity', 'Vitalkapazität (l)'), f('fev1', 'FEV1 (l)'), f('peakFlow', 'Peak Flow (l/min)', { integer: true }), f('breathHold', 'Atem anhalten (s)', { integer: true })],
    context: [],
    compute(v) { return isNum(v.fev1) && isNum(v.vitalCapacity) && v.vitalCapacity > 0 ? { tiffeneau: (v.fev1 / v.vitalCapacity) * 100 } : {}; }
  }
};

export const LIFT_OPTIONS = MANUAL_LIFTS.map((k) => [k, LIFTS[k]?.label || k]);

/** Parses "pace-or-watts; lactate; hr" lines. Swim pace accepts 1:20,5 or 80,5. */
export function parseSteps(text, mode = 'swim') {
  const steps = [];
  for (const line of String(text).split(/\n+/)) {
    const parts = line.split(/[;\t|]+|\s{2,}|\s+(?=\d)/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const x = mode === 'swim' ? parseSwimTime(parts[0]) : parseNumber(parts[0]);
    const la = parseNumber(parts[1]);
    const hr = parts[2] ? parseNumber(parts[2]) : null;
    if (!isNum(x) || !isNum(la)) continue;
    steps.push({ x, lactate: la, hr: isNum(hr) ? hr : null });
  }
  return steps;
}

/** Linear interpolation of x and HR where lactate first crosses `level` (steps in test order). */
export function interpolateAt(steps, level) {
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1]; const b = steps[i];
    if (a.lactate <= level && b.lactate >= level && b.lactate > a.lactate) {
      const t = (level - a.lactate) / (b.lactate - a.lactate);
      return { x: a.x + t * (b.x - a.x), hr: isNum(a.hr) && isNum(b.hr) ? a.hr + t * (b.hr - a.hr) : null };
    }
  }
  return null;
}

export function lactateResults(steps, mode = 'swim') {
  const out = {};
  if (steps.length < 2) return out;
  const l2 = interpolateAt(steps, 2); const l4 = interpolateAt(steps, 4);
  if (l2) { out[mode === 'swim' ? 'lt1Pace' : 'lt1Speed'] = l2.x; if (isNum(l2.hr)) out.lt1HeartRate = l2.hr; }
  if (l4) { out[mode === 'swim' ? 'lt2Pace' : 'lt2Speed'] = l4.x; if (isNum(l4.hr)) out.lt2HeartRate = l4.hr; }
  out.lactateMax = Math.max(...steps.map((s) => s.lactate));
  return out;
}

/** Latest body weight on or before a date. */
export function bodyWeightAt(data, date) {
  const t = toDate(date);
  const w = (data.measurements || []).filter((m) => m.kind === 'bodyWeight' && isNum(m.value) && toDate(m.measuredAt) <= t)
    .sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt)).pop();
  return w ? w.value : null;
}

/** Builds the stored values of a test: entered values (mapped to parameters) + computed ones. */
export function evaluateTest(protocolId, inputs, { bodyWeight = null } = {}) {
  const p = PROTOCOLS[protocolId];
  if (!p) throw new Error('Unbekanntes Testprotokoll');
  const values = {};
  for (const fd of p.fields) if (!fd.raw && isNum(inputs[fd.key])) values[fd.key] = inputs[fd.key];
  const computed = p.compute(values, { bodyWeight }, inputs) || {};
  for (const [k, v] of Object.entries(computed)) if (isNum(v) && !isNum(values[k])) values[k] = v;
  return { values, computed: Object.keys(computed).filter((k) => isNum(computed[k]) && values[k] === computed[k]) };
}

/** Human context line for a test, e.g. "Kniebeuge" or "25 m · Startblock · Freistil". */
export function contextLabel(test) {
  const p = PROTOCOLS[test.protocol]; if (!p) return '';
  const parts = [];
  for (const c of p.context) {
    const v = test.inputs?.[c.key]; if (v === undefined || v === null || v === '') continue;
    if (c.kind === 'lift') parts.push(LIFTS[v]?.label || v);
    else if (c.kind === 'choice') parts.push((c.options.find(([k]) => String(k) === String(v)) || [null, v])[1]);
    else parts.push(`${c.label.replace(/\s*\(.*\)/, '')} ${v}`);
  }
  return parts.join(' · ');
}

/** Key for grouping comparable results: parameter + the context that changes the meaning. */
function compareKey(test) {
  const i = test.inputs || {};
  if (test.protocol === 'strength') return i.lift || '';
  if (test.protocol === 'sprint') return `${i.distance}|${i.start}|${i.stroke}`;
  if (test.protocol === 'economy') return `${i.distance}|${i.pool}|${i.stroke}`;
  if (test.protocol === 'isometric') return i.exercise || '';
  if (test.protocol === 'vo2') return i.device || '';
  return '';
}

export function validDiagnostics(list) {
  return (Array.isArray(list) ? list : []).filter((t) => t && PROTOCOLS[t.protocol] && t.date && !Number.isNaN(toDate(t.date).getTime()));
}

/** Direction of a change for a parameter: 'better' | 'worse' | 'same' | null (no direction). */
export function judge(param, previous, latest, { tolerancePct = 1 } = {}) {
  const better = PARAMETERS[param]?.better;
  if (!isNum(previous) || !isNum(latest) || previous === 0) return null;
  const pct = ((latest - previous) / Math.abs(previous)) * 100;
  if (Math.abs(pct) < tolerancePct) return 'same';
  if (!better) return null;
  return (pct > 0) === (better === 'higher') ? 'better' : 'worse';
}

/**
 * Trend rows: one per parameter + comparable context, with all points (oldest first),
 * latest, previous, best, change in % and a better/worse verdict.
 */
export function diagnosticTrends(list) {
  const tests = validDiagnostics(list).slice().sort((a, b) => toDate(a.date) - toDate(b.date));
  const map = new Map();
  for (const t of tests) {
    for (const [param, value] of Object.entries(t.values || {})) {
      if (!isNum(value) || !PARAMETERS[param]) continue;
      const key = `${param}#${compareKey(t)}`;
      if (!map.has(key)) map.set(key, { param, context: compareKey(t) ? contextLabel(t) : '', protocol: t.protocol, points: [] });
      map.get(key).points.push({ date: t.date, value, testId: t.id, computed: (t.computed || []).includes(param) });
    }
  }
  const rows = [];
  for (const r of map.values()) {
    const meta = PARAMETERS[r.param];
    const latest = r.points[r.points.length - 1]; const previous = r.points.length > 1 ? r.points[r.points.length - 2] : null;
    const values = r.points.map((p) => p.value);
    const best = meta.better === 'lower' ? Math.min(...values) : meta.better === 'higher' ? Math.max(...values) : null;
    rows.push({
      ...r, label: meta.label, unit: meta.unit, category: meta.category, better: meta.better,
      latest, previous,
      changePct: previous && previous.value !== 0 ? ((latest.value - previous.value) / Math.abs(previous.value)) * 100 : null,
      verdict: previous ? judge(r.param, previous.value, latest.value) : null,
      firstVerdict: r.points.length > 2 ? judge(r.param, r.points[0].value, latest.value) : null,
      best, isBest: isNum(best) && latest.value === best && r.points.length > 1
    });
  }
  return rows;
}
