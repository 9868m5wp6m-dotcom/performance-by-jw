// Diagnostics & tests: protocols (what is entered, what is computed), lactate threshold
// interpolation and better/worse trends per parameter. Results are stored in the setting
// `diagnostics` as [{ id, date, protocol, inputs:{}, values:{param:value}, computed:[param], context, note }].
import { isNum, parseNumber, parseSwimTime } from '../util.js';
import { toDate } from '../dates.js';
import { PARAMETERS } from '../catalog.js';
import { LIFTS, MANUAL_LIFTS, bodyWeightAt as strengthBodyWeightAt } from './strength.js';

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

const POOL = { key: 'pool', label: 'Becken', kind: 'choice', options: [['25', '25 m'], ['50', '50 m']] };
const STROKE = { key: 'stroke', label: 'Lage', kind: 'choice', options: [['Freistil', 'Freistil'], ['Schmetterling', 'Schmetterling'], ['Rücken', 'Rücken'], ['Brust', 'Brust'], ['Lagen', 'Lagen']] };
const WARMUP = 'Standard-Aufwärmen (immer gleich!): 400 m locker gemischt, 4 × 50 m Technik, 4 × 25 m steigernd, 2 × 15 m Sprint, 3–5 min locker.';
const best = (a) => (a.length ? Math.min(...a) : null);

/** Fixed swim and breathing test battery, grouped by energy system. Times lists are entered as "12,1; 12,3; 12,0". */
Object.assign(PROTOCOLS, {
  sprint15: {
    label: '15-m-Sprint', icon: 'swim', category: 'swim', fixedContext: '3 × 15 m · Startsprung',
    about: 'Misst deine maximale Schnelligkeit (alaktisches System: Kreatinphosphat, 0–10 s).',
    howto: [WARMUP, '3 × 15 m maximal mit Startsprung, je 3 min Pause (vollständig erholen).', 'Zeit vom Signal bis der Kopf die 15-m-Marke passiert (Video oder Trainer).', 'Alle drei Zeiten eintragen – die beste zählt.'],
    fields: [f('attempts', 'Zeiten der Versuche (s)', { times: true, raw: true, hint: 'mit ; trennen, z. B. 6,92; 6,85; 6,97' })],
    context: [STROKE],
    compute(v, ctx, inputs) {
      const b = best(inputs.attempts || []);
      return isNum(b) ? { sprintTime: b, maxSpeed: 15 / b } : {};
    }
  },
  lactateProd: {
    label: 'Laktatbildung (100 m max)', icon: 'flask', category: 'swim', fixedContext: '100 m maximal',
    about: 'Misst, wie viel Energie du anaerob-laktazid bereitstellen kannst (10 s – 2 min). Wichtig für 100–200 m.',
    howto: [WARMUP, '100 m maximal mit Startsprung in deiner Hauptlage.', 'Laktat nach 1, 3, 5 und 7 min messen (Ohr oder Finger), dazwischen ruhig sitzen.', 'Der höchste Wert ist dein Laktat-Spitzenwert. Ohne Messgerät: nur die Zeit eintragen.'],
    fields: [f('time100Max', 'Zeit 100 m (s)', { time: true }), f('lactates', 'Laktatwerte nach 1/3/5/7 min (mmol/l)', { numbers: true, raw: true })],
    context: [STROKE],
    compute(v, ctx, inputs) { const l = inputs.lactates || []; return l.length ? { lactatePeak: Math.max(...l) } : {}; }
  },
  lactateTol: {
    label: 'Laktattoleranz (6 × 50 m)', icon: 'flask', category: 'swim', fixedContext: '6 × 50 m max · alle 2:00',
    about: 'Misst, wie gut du Leistung unter hoher Übersäuerung halten kannst – wichtig für die zweite Rennhälfte.',
    howto: [WARMUP, '6 × 50 m maximal, Abgang alle 2:00 (also ca. 1:30 Pause), Startsprung oder Abstoß – immer gleich.', 'Alle sechs Zeiten eintragen.', 'Optional: Laktat 3 min nach der letzten Wiederholung.', 'Sehr hart – höchstens alle 4–6 Wochen und nicht vor wichtigen Wettkämpfen.'],
    fields: [f('reps', '6 Zeiten (s)', { times: true, raw: true, hint: 'mit ; trennen, z. B. 27,4; 27,9; 28,3; 28,6; 29,0; 29,2' }), f('lactatePeak', 'Laktat danach (mmol/l)')],
    context: [STROKE, { key: 'start', label: 'Start', kind: 'choice', options: [['Abstoß', 'Abstoß'], ['Startsprung', 'Startsprung']] }],
    compute(v, ctx, inputs) {
      const r = inputs.reps || []; if (r.length < 2) return {};
      const b = Math.min(...r); const w = Math.max(...r);
      return { repeatSprintMean: r.reduce((a, x) => a + x, 0) / r.length, fatigueIndex: ((w - b) / b) * 100 };
    }
  },
  cssSwim: {
    label: 'CSS-Test (400 + 200 m)', icon: 'swim', category: 'swim', fixedContext: '400 m + 200 m maximal',
    about: 'Bestimmt deine kritische Schwimmgeschwindigkeit ≈ aerobe-anaerobe Schwelle. Daraus rechnet die App deine Tempo-Zonen.',
    howto: [WARMUP, '400 m maximal (gleichmäßig, Abstoß).', '10 min locker schwimmen.', '200 m maximal (Abstoß).', 'Optional: Züge pro Bahn zählen (1 Zug = 1 Arm), am besten immer auf derselben Bahn, z. B. der 3. Bahn ohne Start. Bei gleichem Tempo weniger Züge = bessere Ökonomie; steigen die Züge über Wochen bei gleichem Tempo, kann das Ermüdung oder nachlassende Technik zeigen.', 'CSS = 200 ÷ (Zeit 400 − Zeit 200) → wird in Sekunden je 100 m angezeigt und für die Tempo-Zonen übernommen.'],
    fields: [f('time400', 'Zeit 400 m', { time: true }), f('time200', 'Zeit 200 m', { time: true }),
      f('spl400', 'Züge pro Bahn 400 m', { raw: true, hint: 'Ø oder auf der 3. Bahn gezählt' }), f('spl200', 'Züge pro Bahn 200 m', { raw: true })],
    context: [STROKE, POOL],
    compute(v, ctx, inputs) {
      const out = isNum(v.time400) && isNum(v.time200) && v.time400 > v.time200 ? { css: (v.time400 - v.time200) / 2 } : {};
      // strokes per length at the steady 400-m pace = economy marker; the rise to the 200 shows how you buy speed
      if (isNum(inputs.spl400) && inputs.spl400 > 0) out.strokesPerLength = inputs.spl400;
      return out;
    }
  },
  t30: {
    label: 'T30 (30 min Dauerschwimmen)', icon: 'swim', category: 'swim', fixedContext: '30 min so weit wie möglich',
    about: 'Aerobe Ausdauer: 30 Minuten gleichmäßig so weit wie möglich. Das Tempo liegt nah an der aeroben Schwelle.',
    howto: ['Aufwärmen: 400 m locker + 4 × 50 m steigernd.', '30 min durchschwimmen, gleichmäßig einteilen, Wenden normal.', 'Bahnen zählen lassen (Trainer, Uhr) und die Strecke auf 25 m genau eintragen.', 'Optional: Puls direkt danach.'],
    fields: [f('t30Distance', 'Strecke in 30 min (m)', { integer: true }), f('heartRate', 'Puls danach', { integer: true, raw: true })],
    context: [STROKE],
    compute(v) { return isNum(v.t30Distance) && v.t30Distance > 0 ? { t30Pace: (1800 / v.t30Distance) * 100 } : {}; }
  },
  aerobicHr: {
    label: 'Aerober Effizienztest (Puls)', icon: 'heart', category: 'swim',
    about: 'Schneller Kontrolltest ohne Ausbelastung: Puls bei immer gleichem Tempo. Sinkt der Puls über Wochen, wird deine Grundlagenausdauer besser.',
    howto: ['Aufwärmen: 400 m locker.', '4 × 200 m im festen Zieltempo (z. B. CSS + 5 s je 100 m), 20 s Pause.', 'Tempo genau treffen (Pace-Clock, Uhr). Puls direkt nach der 4. Wiederholung (Brustgurt oder 10 s zählen × 6).', 'Optional: auf der letzten Wiederholung die Züge pro Bahn zählen. Gleiches Tempo mit weniger Zügen (und niedrigerem Puls) = du wirst ökonomischer.', 'Immer dasselbe Zieltempo verwenden, damit die Werte vergleichbar sind.'],
    fields: [f('hrAtPace', 'Puls nach der 4. Wiederholung', { integer: true }), f('swimRpe', 'Anstrengung 1–10', { integer: true }), f('strokesPerLength', 'Züge pro Bahn', { hint: 'auf der letzten Wiederholung gezählt' })],
    context: [{ key: 'pace', label: 'Zieltempo je 100 m (z. B. 1:20)', kind: 'text' }, STROKE, POOL],
    compute() { return {}; }
  },
  kick: {
    label: 'Beinschlag 25 m', icon: 'swim', category: 'swim', fixedContext: '2 × 25 m Beine max · Abstoß',
    about: 'Beinschlag-Schnelligkeit – wichtig für Sprint, Start und Wende.',
    howto: [WARMUP, '2 × 25 m nur Beine maximal, Stromlinie (ohne Brett), Abstoß, 2 min Pause.', 'Bessere Zeit eintragen (oder beide).'],
    fields: [f('attempts', 'Zeiten (s)', { times: true, raw: true, hint: 'z. B. 14,2; 13,9' })],
    context: [{ key: 'stroke', label: 'Beinschlag', kind: 'choice', options: [['Kraul', 'Kraul'], ['Delfin', 'Delfin'], ['Rücken', 'Rücken'], ['Brust', 'Brust']] }],
    compute(v, ctx, inputs) { const b = best(inputs.attempts || []); return isNum(b) ? { kick25: b } : {}; }
  },
  start: {
    label: 'Start & Unterwasser', icon: 'swim', category: 'swim', fixedContext: 'Startsprung · 15 m',
    about: 'Start, Unterwasserphase und Atemmuster – im Sprint oft die einfachste Zeitreserve.',
    howto: [WARMUP, '3 Starts auf Signal, je 3 min Pause, bis 15 m maximal, danach locker ausschwimmen.', 'Per Video: Zeit bis Kopf bei 15 m und Auftauchpunkt (Bahnleine hat Markierungen bei 5/15 m).', 'Optional: einmal 50 m im Wettkampftempo und Atemzüge zählen.'],
    fields: [f('startTime15', 'Beste Zeit bis 15 m (s)', { time: true }), f('underwaterDistance', 'Unterwasserstrecke (m)'), f('breathsPer50', 'Atemzüge auf 50 m', { integer: true })],
    context: [STROKE],
    compute() { return {}; }
  },
  bolt: {
    label: 'BOLT – CO₂-Toleranz', icon: 'heart', category: 'endurance', fixedContext: 'an Land, in Ruhe',
    about: 'Einfacher Atemtest an Land: Wie lange hältst du nach normalem Ausatmen bis zum ersten Atemreiz? Hängt mit Atemökonomie und Stressregulation zusammen.',
    howto: ['Morgens oder vor dem Training, 5 min ruhig sitzen.', 'Normal einatmen, normal ausatmen (nicht leer pressen), Nase zuhalten, Stoppuhr starten.', 'Stopp beim ERSTEN deutlichen Atemreiz (Zwerchfell zuckt, Schlucken) – nicht so lange wie möglich!', 'Danach muss die Atmung sofort wieder ruhig sein. 2 Versuche, den besseren eintragen.'],
    fields: [f('bolt', 'Zeit bis zum ersten Atemreiz (s)', { integer: true })],
    context: [],
    compute() { return {}; }
  },
  apnea: {
    label: 'Atem anhalten (statisch, an Land)', icon: 'heart', category: 'endurance', fixedContext: 'statisch · an Land',
    about: 'Maximales Atemanhalten an Land. ⚠️ Niemals allein und niemals als Maximaltest im Wasser üben – Gefahr von Bewusstlosigkeit (Schwimmbad-Blackout).',
    howto: ['Nur an Land, sitzend oder liegend, mit einer Person dabei.', '2 min ruhig atmen – KEIN Hyperventilieren (schnelles Atmen vorher ist gefährlich).', 'Tief einatmen, Zeit stoppen bis du atmen musst.', 'Optional: CO₂-Tabelle (8 Runden: 1:00 halten, Pause von 2:00 jede Runde 15 s kürzer) – geschaffte Runden eintragen.'],
    fields: [f('breathHold', 'Maximale Haltezeit (s)', { integer: true }), f('co2Table', 'CO₂-Tabelle: geschaffte Runden (0–8)', { integer: true })],
    context: [],
    compute() { return {}; }
  }
});

/** Fixed check every 4 weeks: aerobic efficiency (HR at a fixed pace), heart-rate recovery, stroke count, speed endurance. All optional. */
Object.assign(PROTOCOLS, {
  controlSet: {
    label: 'Kontrollserie (alle 4 Wochen)', icon: 'heart', category: 'swim', fixedContext: '4 × 200 m festes Tempo + 4 × 50 m max',
    about: 'Dein fester Anpassungs-Check: immer dieselbe Serie im selben Tempo – nur so trennt man echte Anpassung von Tagesform. Alle Felder sind freiwillig: trag ein, was du messen konntest.',
    howto: ['Aufwärmen: 400 m locker + 4 × 50 m steigernd (immer gleich).', 'Teil 1: 4 × 200 m im festen Zieltempo (immer dasselbe, z. B. CSS + 5 s je 100 m), 20 s Pause.', 'Direkt nach der 4. Wiederholung Puls messen (Uhr/Brustgurt oder 10 s zählen × 6) – und genau 60 s später noch einmal.', 'Optional: auf der letzten 200 die Züge pro Bahn zählen (immer dieselbe Bahn, z. B. die 3.).', '5 min locker.', 'Teil 2 (optional): 4 × 50 m maximal, Abgang alle 1:30, Abstoß.'],
    fields: [
      f('ctrl200Times', 'Zeiten 4 × 200 m', { times: true, raw: true, hint: 'mit ; trennen, z. B. 2:40,5; 2:41,0; 2:40,2; 2:39,8' }),
      f('ctrlHrEnd', 'Puls direkt danach', { integer: true }), f('ctrlHr60', 'Puls 60 s später', { integer: true, raw: true }),
      f('ctrlSpl', 'Züge pro Bahn (letzte 200)'), f('ctrlRpe', 'Anstrengung 1–10', { integer: true }),
      f('ctrl50Times', 'Zeiten 4 × 50 m max', { times: true, raw: true, hint: 'z. B. 28,4; 28,9; 29,3; 29,6' })
    ],
    context: [{ key: 'pace', label: 'Zieltempo je 100 m (z. B. 1:20)', kind: 'text' }, STROKE, POOL],
    compute(v, ctx, inputs) {
      const out = {};
      const t2 = inputs.ctrl200Times || [];
      if (t2.length) out.ctrlPace100 = t2.reduce((a, x) => a + x, 0) / t2.length / 2;
      // Auch 0 oder ein negativer Wert ist ein Ergebnis („der Puls ist in 60 s nicht gefallen“).
      // Würde man den weglassen, fehlten genau die schlechten Tage und der Verlauf sähe zu gut aus.
      if (isNum(v.ctrlHrEnd) && isNum(inputs.ctrlHr60)) out.hrRecovery60 = v.ctrlHrEnd - inputs.ctrlHr60;
      const t5 = inputs.ctrl50Times || [];
      if (t5.length) out.ctrlSprintMean = t5.reduce((a, x) => a + x, 0) / t5.length;
      if (t5.length >= 2) { const b = Math.min(...t5); out.ctrlDropOff = ((Math.max(...t5) - b) / b) * 100; }
      return out;
    }
  }
});

/** Energy system / area of every protocol, its recommended interval in days and the display order. */
export const SYSTEMS = [
  ['alactic', 'Schnelligkeit (alaktisch, 0–10 s)', ['sprint15', 'start', 'kick', 'sprint']],
  ['lactic', 'Anaerob-laktazid (10 s – 2 min)', ['lactateProd', 'lactateTol']],
  ['control', 'Kontrollserie (alle 4 Wochen)', ['controlSet']],
  ['aerobic', 'Aerob & Schwelle', ['cssSwim', 't30', 'aerobicHr', 'lactate']],
  ['breath', 'Atmung', ['bolt', 'apnea', 'lungs']],
  ['technique', 'Technik & Ökonomie', ['economy']],
  ['strength', 'Kraft & Sprung', ['jump', 'strength', 'isometric']],
  ['lab', 'Labor & Rad', ['vo2', 'ftp']],
  ['mobility', 'Beweglichkeit', ['mobility']]
];
export const EVERY_DAYS = { controlSet: 28, sprint15: 28, start: 28, kick: 28, sprint: 28, lactateProd: 42, lactateTol: 42, cssSwim: 42, t30: 56, aerobicHr: 14, lactate: 56, bolt: 7, apnea: 28, lungs: 90, economy: 28, jump: 7, strength: 56, isometric: 42, vo2: 120, ftp: 56, mobility: 28 };

/** Last date per protocol and whether a re-test is due. */
export function testSchedule(list, now = new Date()) {
  const last = new Map();
  for (const t of validDiagnostics(list)) { const d = toDate(t.date); if (!last.has(t.protocol) || d > last.get(t.protocol)) last.set(t.protocol, d); }
  const out = {};
  for (const id of Object.keys(PROTOCOLS)) {
    const l = last.get(id) || null; const every = EVERY_DAYS[id] || 42;
    const since = l ? Math.floor((toDate(now) - l) / 86_400_000) : null;
    out[id] = { last: l, every, since, due: l ? since >= every : false, never: !l };
  }
  return out;
}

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

/** Body weight valid on that day (same rule as relative strength: last weight up to that day). */
export function bodyWeightAt(data, date) {
  return strengthBodyWeightAt(data.measurements, date);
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
  const parts = p.fixedContext ? [p.fixedContext] : [];
  for (const c of p.context) {
    const v = test.inputs?.[c.key]; if (v === undefined || v === null || v === '') continue;
    if (c.kind === 'lift') parts.push(LIFTS[v]?.label || v);
    else if (c.kind === 'choice') parts.push((c.options.find(([k]) => String(k) === String(v)) || [null, v])[1]);
    else if (c.kind === 'text') parts.push(`${c.label.replace(/\s*\(.*\)/, '')} ${v}`);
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
  if (test.protocol === 'aerobicHr') return `aerobicHr|${String(i.pace || '').replace(/\s/g, '')}|${i.stroke || ''}`;
  // Das Becken gehört dazu: Züge je Bahn verdoppeln sich im 50-m-Becken fast, ein Wechsel von
  // 25 m auf 50 m sähe sonst wie ein massiver Leistungseinbruch aus.
  if (PROTOCOLS[test.protocol]?.fixedContext) return `${test.protocol}|${i.stroke || ''}|${i.start || ''}|${i.pool || ''}`;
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
