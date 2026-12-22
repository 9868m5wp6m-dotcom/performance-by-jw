// Domain model, labels and validation. Field names intentionally match the Codable
// models of the Swift reference implementation so Swift JSON exports stay importable.
import { isNum, uuid } from './util.js';
import { isValidDate, iso } from './dates.js';
import { substanceById, canLog, UNITS } from './supplements/catalog.js';

export const DATA_SCHEMA_VERSION = 1;

export const ORIGINS = ['manual', 'whoop', 'appleHealth', 'hevy', 'openFoodFacts', 'bls', 'enode', 'other'];
export const ORIGIN_LABELS = {
  manual: 'Manuell', whoop: 'WHOOP', appleHealth: 'Apple Health', hevy: 'Hevy',
  openFoodFacts: 'Open Food Facts', bls: 'BLS', enode: 'Enode', other: 'Andere Quelle', demo: 'Beispieldaten',
  'text-import': 'Text-Import' // vom Hevy-Text-Import gesetzt; stand vorher als englischer Rohwert in der Spalte „Quelle“
};

export const MEASUREMENT_KINDS = {
  bodyWeight: { label: 'Körpergewicht', unit: 'kg', group: 'body' },
  bodyFatPercent: { label: 'Körperfett', unit: '%', group: 'body' },
  fatFreeMass: { label: 'Fettfreie Masse', unit: 'kg', group: 'body' },
  muscleMass: { label: 'Muskelmasse', unit: 'kg', group: 'body' },
  recoveryScore: { label: 'Recovery Score', unit: '%', group: 'recovery' },
  hrv: { label: 'HRV', unit: 'ms', group: 'recovery' },
  restingHeartRate: { label: 'Ruhepuls', unit: 'bpm', group: 'recovery' },
  sleepDuration: { label: 'Schlafdauer', unit: 'h', group: 'recovery' },
  sleepQuality: { label: 'Schlafleistung (Gerät)', unit: '%', group: 'recovery' },
  strain: { label: 'Strain', unit: '', group: 'recovery' },
  respiratoryRate: { label: 'Atemfrequenz', unit: 'rpm', group: 'recovery' },
  spo2: { label: 'Blutsauerstoff (SpO₂)', unit: '%', group: 'recovery' },
  skinTemperature: { label: 'Hauttemperatur', unit: '°C', group: 'recovery' },
  sleepEfficiency: { label: 'Schlafeffizienz', unit: '%', group: 'recovery' },
  sleepConsistency: { label: 'Schlafkonstanz', unit: '%', group: 'recovery' },
  dayAverageHeartRate: { label: 'Ø Herzfrequenz (Tag)', unit: 'bpm', group: 'recovery' },
  deepSleep: { label: 'Tiefschlaf', unit: 'h', group: 'recovery' },
  remSleep: { label: 'REM-Schlaf', unit: 'h', group: 'recovery' },
  lightSleep: { label: 'Leichtschlaf', unit: 'h', group: 'recovery' },
  awakeTime: { label: 'Wachzeit im Bett', unit: 'h', group: 'recovery' },
  sleepNeed: { label: 'Schlafbedarf', unit: 'h', group: 'recovery' },
  sleepDebt: { label: 'Schlafschuld', unit: 'h', group: 'recovery' },
  sleepDisturbances: { label: 'Schlafstörungen', unit: 'x', group: 'recovery' },
  caloriesConsumed: { label: 'Kalorienaufnahme (Messwert)', unit: 'kcal', group: 'nutrition' },
  caloriesExpended: { label: 'Energieverbrauch (gesamt)', unit: 'kcal', group: 'nutrition' },
  steps: { label: 'Schritte', unit: 'Schritte', group: 'lifestyle' },
  caffeineMg: { label: 'Koffein', unit: 'mg', group: 'lifestyle' }
};
export const BODY_KINDS = ['bodyWeight', 'bodyFatPercent', 'fatFreeMass', 'muscleMass'];
export const RECOVERY_KINDS = ['recoveryScore', 'hrv', 'restingHeartRate', 'sleepDuration', 'sleepQuality', 'strain', 'respiratoryRate', 'spo2', 'skinTemperature', 'sleepEfficiency', 'sleepConsistency', 'dayAverageHeartRate', 'deepSleep', 'remSleep', 'lightSleep', 'awakeTime', 'sleepNeed', 'sleepDebt', 'sleepDisturbances'];

export const STROKES = {
  freestyle: 'Freistil', butterfly: 'Schmetterling', backstroke: 'Rücken',
  breaststroke: 'Brust', individualMedley: 'Lagen', kick: 'Beine'
};
export const INTENSITIES = {
  recovery: 'Regeneration', aerobic1: 'GA1', aerobic2: 'GA2', threshold: 'Schwelle',
  vo2max: 'VO₂max', lactate: 'Laktat', sprint: 'Sprint', technique: 'Technik', strength: 'Kraft (Wasser)'
};
export const INTENSITY_ORDER = ['recovery', 'aerobic1', 'aerobic2', 'threshold', 'vo2max', 'lactate', 'sprint', 'technique', 'strength'];
export const HIGH_INTENSITIES = ['threshold', 'vo2max', 'lactate', 'sprint'];

export const COURSES = { '25m': '25-m-Becken', '50m': '50-m-Becken' };
export const RESULT_TYPES = { official: 'Offizieller Wettkampf', trainingTest: 'Trainingszeittest', relaySplit: 'Staffel-Split' };
export const MEAL_TYPES = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snack'];
export const PLAN_STATUS = { draft: 'Entwurf', active: 'Aktiv', completed: 'Abgeschlossen', archived: 'Archiviert' };
export const PLANNED_KIND = { swimming: 'Schwimmen', strength: 'Kraft', cardio: 'Rad, Ergo & Lauf', recovery: 'Regeneration' };
export const PLANNED_STATUS = { scheduled: 'Geplant', completed: 'Erledigt', skipped: 'Ausgefallen' };

export const WELLNESS_FIELDS = [
  { key: 'fatigue', label: 'Allgemeine Müdigkeit', hint: '1 = frisch · 10 = sehr müde' },
  { key: 'soreness', label: 'Muskelkater', hint: '1 = keiner · 10 = stark' },
  { key: 'motivation', label: 'Motivation', hint: '1 = keine · 10 = sehr hoch' },
  { key: 'legFatigue', label: 'Beinermüdung', hint: '1 = frisch · 10 = sehr schwer' },
  { key: 'upperBodyFatigue', label: 'Oberkörperermüdung', hint: '1 = frisch · 10 = sehr schwer' },
  { key: 'sleepQuality', label: 'Schlafqualität (subjektiv)', hint: '1 = sehr schlecht · 10 = sehr gut' }
];

/** Optional lifestyle fields of a check-in (all may be missing). */
export const LIFESTYLE_FIELDS = [
  { key: 'caffeineMg', label: 'Koffein gestern (mg)', hint: 'Tasse Kaffee ≈ 80–100 mg · Espresso ≈ 60 · Energy Drink 0,25 l ≈ 80', min: 0, max: 3000, integer: true },
  { key: 'alcoholDrinks', label: 'Alkohol gestern (Getränke)', hint: '1 = 0,33 l Bier · 0,1 l Wein · 2 cl Schnaps', min: 0, max: 30, integer: true },
  { key: 'studyStress', label: 'Lern-/Prüfungsstress (1–10)', hint: '1 = keiner · 10 = extrem', min: 1, max: 10, integer: true },
  { key: 'steps', label: 'Schritte gestern', hint: 'Kommt automatisch, wenn du Schritte per Apple Health importierst', min: 0, max: 150000, integer: true }
];

export class ValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

const fail = (msg, field) => { throw new ValidationError(msg, field); };
const nonEmpty = (s) => typeof s === 'string' && s.trim().length > 0;
const optNum = (v) => v === null || v === undefined;

// ---------- Measurements ----------
export function validateMeasurement(m) {
  if (!MEASUREMENT_KINDS[m.kind]) fail('Unbekannter Messwerttyp.', 'kind');
  if (!isNum(m.value)) fail('Der Messwert muss eine gültige Zahl sein.', 'value');
  if (typeof m.unit !== 'string') fail('Einheit fehlt.', 'unit');
  if (!isValidDate(m.measuredAt)) fail('Ungültiger Messzeitpunkt.', 'measuredAt');
  if (m.externalID !== null && m.externalID !== undefined && !nonEmpty(m.externalID)) fail('Ungültige externe ID.', 'externalID');
  const v = m.value;
  switch (m.kind) {
    case 'bodyWeight': if (!(v > 0 && v < 400)) fail('Körpergewicht muss zwischen 0 und 400 kg liegen.', 'value'); break;
    case 'fatFreeMass': case 'muscleMass': if (!(v > 0 && v < 300)) fail('Masse muss zwischen 0 und 300 kg liegen.', 'value'); break;
    case 'bodyFatPercent': if (!(v > 0 && v < 75)) fail('Körperfett muss zwischen 0 und 75 % liegen.', 'value'); break;
    case 'steps': if (!(v >= 0 && v <= 150000)) fail('Schritte müssen zwischen 0 und 150.000 liegen.', 'value'); break;
    case 'caffeineMg': if (!(v >= 0 && v <= 3000)) fail('Koffein muss zwischen 0 und 3000 mg liegen.', 'value'); break;
    case 'spo2': if (!(v >= 50 && v <= 100)) fail('SpO₂ muss zwischen 50 und 100 % liegen.', 'value'); break;
    case 'skinTemperature': if (!(v >= 25 && v <= 45)) fail('Hauttemperatur ist unplausibel.', 'value'); break;
    case 'dayAverageHeartRate': if (!(v > 20 && v < 250)) fail('Herzfrequenz ist unplausibel.', 'value'); break;
    case 'recoveryScore': case 'sleepQuality': case 'sleepEfficiency': case 'sleepConsistency': if (!(v >= 0 && v <= 100)) fail('Wert muss zwischen 0 und 100 liegen.', 'value'); break;
    case 'strain': if (!(v >= 0 && v <= 100)) fail('Strain muss zwischen 0 und 100 liegen.', 'value'); break;
    case 'deepSleep': case 'remSleep': case 'lightSleep': case 'awakeTime': case 'sleepNeed': case 'sleepDebt':
    case 'sleepDuration': if (!(v >= 0 && v <= 24)) fail('Schlafdauer muss zwischen 0 und 24 h liegen.', 'value'); break;
    case 'sleepDisturbances': if (!(Number.isInteger(v) && v >= 0 && v < 200)) fail('Anzahl Störungen ist unplausibel.', 'value'); break;
    case 'respiratoryRate': if (!(v > 0 && v < 100)) fail('Atemfrequenz ist unplausibel.', 'value'); break;
    case 'hrv': if (!(v > 0 && v < 500)) fail('HRV ist unplausibel.', 'value'); break;
    case 'restingHeartRate': if (!(v > 20 && v < 250)) fail('Ruhepuls ist unplausibel.', 'value'); break;
    case 'caloriesExpended': case 'caloriesConsumed': if (!(v >= 0 && v < 20000)) fail('Kalorienwert ist unplausibel.', 'value'); break;
    default: break;
  }
}

export function makeMeasurement({ kind, value, measuredAt, origin = 'manual', externalID = null, isEstimate = false, unit }) {
  const m = {
    id: uuid(), kind, value, unit: unit ?? MEASUREMENT_KINDS[kind]?.unit ?? '',
    measuredAt: iso(measuredAt), origin, externalID, isEstimate: Boolean(isEstimate)
  };
  validateMeasurement(m);
  return m;
}

// ---------- Swimming ----------
/** Start types for start/dive tracking inside a swim session. */
export const START_TYPES = { track: 'Track-Start', grab: 'Grab-Start', backstroke: 'Rückenstart', relay: 'Staffelwechsel', water: 'Wasserstart' };

/**
 * One start: time to 15 m (head passes the 15 m mark) is the main value; reaction time (only with a
 * timing system), breakout distance and dolphin kicks are optional.
 */
export function makeSwimStart(partial = {}) {
  return {
    id: partial.id || uuid(),
    type: START_TYPES[partial.type] ? partial.type : 'track',
    stroke: STROKES[partial.stroke] ? partial.stroke : 'freestyle',
    time15Seconds: partial.time15Seconds ?? null,
    reactionSeconds: partial.reactionSeconds ?? null,
    breakoutMeters: partial.breakoutMeters ?? null,
    dolphinKicks: partial.dolphinKicks ?? null,
    notes: partial.notes || ''
  };
}

export function validateSwimStart(st, n = 1) {
  if (!START_TYPES[st.type]) fail(`Start ${n}: unbekannte Startart.`, 'type');
  if (!STROKES[st.stroke]) fail(`Start ${n}: unbekannte Lage.`, 'stroke');
  if (!optNum(st.time15Seconds) && !(isNum(st.time15Seconds) && st.time15Seconds >= 3 && st.time15Seconds <= 30)) fail(`Start ${n}: Zeit bis 15 m bitte zwischen 3 und 30 Sekunden.`, 'time15Seconds');
  if (!optNum(st.reactionSeconds) && !(isNum(st.reactionSeconds) && st.reactionSeconds > 0 && st.reactionSeconds <= 2)) fail(`Start ${n}: Reaktionszeit bitte zwischen 0 und 2 Sekunden.`, 'reactionSeconds');
  if (!optNum(st.breakoutMeters) && !(isNum(st.breakoutMeters) && st.breakoutMeters >= 0 && st.breakoutMeters <= 15)) fail(`Start ${n}: Auftauchweite bitte zwischen 0 und 15 m.`, 'breakoutMeters');
  if (!optNum(st.dolphinKicks) && !(Number.isInteger(st.dolphinKicks) && st.dolphinKicks >= 0 && st.dolphinKicks <= 30)) fail(`Start ${n}: Delfinkicks bitte als ganze Zahl (0–30).`, 'dolphinKicks');
  if ([st.time15Seconds, st.reactionSeconds, st.breakoutMeters, st.dolphinKicks].every(optNum)) fail(`Start ${n}: Bitte mindestens einen Wert eintragen (z. B. Zeit bis 15 m).`, 'time15Seconds');
}

export function validateSwimSession(s) {
  if (!isValidDate(s.date)) fail('Ungültiges Datum.', 'date');
  if (![25, 50].includes(Number(s.courseMeters))) fail('Beckenlänge muss 25 m oder 50 m sein.', 'courseMeters');
  if (!nonEmpty(s.title)) fail('Bitte einen Titel angeben.', 'title');
  if (!Array.isArray(s.reps)) fail('Wiederholungen fehlen.', 'reps');
  if (s.starts !== undefined && s.starts !== null) {
    if (!Array.isArray(s.starts)) fail('Startsprünge sind ungültig.', 'starts');
    if (s.planned && s.starts.length) fail('Geplante Einheiten können keine absolvierten Startsprünge enthalten.', 'starts');
    s.starts.forEach((st, i) => validateSwimStart(st, i + 1));
  }
  s.reps.forEach((r, i) => {
    const n = i + 1;
    if (!Number.isInteger(r.distanceMeters) || r.distanceMeters <= 0 || r.distanceMeters > 10000) fail(`Wiederholung ${n}: Distanz muss eine positive ganze Zahl sein.`, 'distanceMeters');
    if (!STROKES[r.stroke]) fail(`Wiederholung ${n}: unbekannte Schwimmart.`, 'stroke');
    if (!INTENSITIES[r.intensity]) fail(`Wiederholung ${n}: unbekannte Intensität.`, 'intensity');
    if (!Number.isInteger(r.restSeconds) || r.restSeconds < 0) fail(`Wiederholung ${n}: Pause darf nicht negativ sein.`, 'restSeconds');
    for (const key of ['targetSeconds', 'actualSeconds']) {
      if (!optNum(r[key]) && !(isNum(r[key]) && r[key] > 0)) fail(`Wiederholung ${n}: Zeiten müssen positiv sein.`, key);
    }
    if (r.splitsSeconds && !r.splitsSeconds.every((x) => isNum(x) && x > 0)) fail(`Wiederholung ${n}: Zwischenzeiten müssen positiv sein.`, 'splitsSeconds');
    if (s.planned && r.completed) fail(`Wiederholung ${n}: Eine geplante Einheit kann keine absolvierten Wiederholungen enthalten.`, 'completed');
  });
  for (const key of ['rpe', 'perceivedFatigue']) {
    if (!optNum(s[key]) && !(Number.isInteger(s[key]) && s[key] >= 1 && s[key] <= 10)) fail('Skalen müssen zwischen 1 und 10 liegen.', key);
  }
  if (!optDuration(s.durationMinutes)) fail('Dauer: ganze Minuten zwischen 1 und 600.', 'durationMinutes');
  if (!optNum(s.sprintMeters) && !(Number.isInteger(s.sprintMeters) && s.sprintMeters >= 0 && s.sprintMeters <= 10000)) fail('Sprintmeter: ganze Zahl zwischen 0 und 10000.', 'sprintMeters');
}

export function makeSwimRep(partial = {}) {
  return {
    id: partial.id || uuid(),
    distanceMeters: partial.distanceMeters ?? 50,
    stroke: partial.stroke || 'freestyle',
    intensity: partial.intensity || 'aerobic1',
    targetSeconds: partial.targetSeconds ?? null,
    actualSeconds: partial.actualSeconds ?? null,
    restSeconds: partial.restSeconds ?? 0,
    completed: Boolean(partial.completed),
    splitsSeconds: partial.splitsSeconds || [],
    strokeRate: partial.strokeRate ?? null,
    notes: partial.notes || ''
  };
}

export const completedMeters = (s) => s.reps.filter((r) => r.completed).reduce((a, r) => a + r.distanceMeters, 0);
export const plannedMeters = (s) => s.reps.reduce((a, r) => a + r.distanceMeters, 0);

// ---------- Strength ----------
export function validateStrengthWorkout(w) {
  if (!isValidDate(w.date)) fail('Ungültiges Datum.', 'date');
  if (!nonEmpty(w.trainingDay)) fail('Bitte einen Trainingsnamen angeben.', 'trainingDay');
  w.sets.forEach((s, i) => {
    const n = i + 1;
    if (!nonEmpty(s.exercise)) fail(`Satz ${n}: Übung fehlt.`, 'exercise');
    if (!Number.isInteger(s.setNumber) || s.setNumber <= 0) fail(`Satz ${n}: ungültige Satznummer.`, 'setNumber');
    if (!Number.isInteger(s.reps) || s.reps <= 0 || s.reps > 200) fail(`Satz ${n}: Wiederholungen müssen eine positive ganze Zahl sein.`, 'reps');
    if (!isNum(s.weightKg) || s.weightKg < 0 || s.weightKg > 1000) fail(`Satz ${n}: Gewicht muss zwischen 0 und 1000 kg liegen.`, 'weightKg');
    if (!optNum(s.rir) && !(isNum(s.rir) && s.rir >= 0 && s.rir <= 10)) fail(`Satz ${n}: RIR muss zwischen 0 und 10 liegen.`, 'rir');
  });
  if (!optNum(w.rpe) && !(Number.isInteger(w.rpe) && w.rpe >= 1 && w.rpe <= 10)) fail('Anstrengung muss zwischen 1 und 10 liegen.', 'rpe');
  if (!optDuration(w.durationMinutes)) fail('Dauer: ganze Minuten zwischen 1 und 600.', 'durationMinutes');
}

export const SET_TYPES = { warmup: { short: 'W', label: 'Aufwärmsatz' }, working: { short: 'A', label: 'Arbeitssatz' }, failure: { short: 'F', label: 'Bis Muskelversagen' } };

export function makeStrengthSet(partial = {}) {
  return {
    id: partial.id || uuid(), exercise: partial.exercise || '', setNumber: partial.setNumber ?? 1,
    reps: partial.reps ?? 5, weightKg: partial.weightKg ?? 0, rir: partial.rir ?? null, completed: Boolean(partial.completed),
    // 'warmup' | 'working' | 'failure'; warm-up sets are never completed working sets.
    setType: SET_TYPES[partial.setType] ? partial.setType : null
  };
}

export const completedSetCount = (w) => w.sets.filter((s) => s.completed).length;
export const completedTonnageKg = (w) => w.sets.filter((s) => s.completed).reduce((a, s) => a + s.reps * s.weightKg, 0);
export const epley = (weightKg, reps) => weightKg * (1 + reps / 30);

// ---------- Nutrition ----------
export function validateMeal(m) {
  if (!isValidDate(m.date)) fail('Ungültiges Datum.', 'date');
  if (!nonEmpty(m.name)) fail('Bitte einen Namen angeben.', 'name');
  if (!Number.isInteger(m.calories) || m.calories < 0 || m.calories > 10000) fail('Kalorien müssen eine ganze Zahl zwischen 0 und 10000 sein.', 'calories');
  for (const key of ['proteinGrams', 'carbohydrateGrams', 'fatGrams']) {
    if (!isNum(m[key]) || m[key] < 0 || m[key] > 1500) fail('Makronährstoffe müssen zwischen 0 und 1500 g liegen.', key);
  }
  if (!optNum(m.fiberGrams) && !(isNum(m.fiberGrams) && m.fiberGrams >= 0 && m.fiberGrams < 300)) fail('Ballaststoffe sind unplausibel.', 'fiberGrams');
  if (m.micros != null && (typeof m.micros !== 'object' || Object.values(m.micros).some((v) => !isNum(v) || v < 0 || v > 1e6))) fail('Mikronährstoffe sind unplausibel.', 'micros');
}

export function validateTargets(t) {
  if (!Number.isInteger(t.calories) || t.calories <= 0 || t.calories > 10000) fail('Kalorienziel muss positiv sein.', 'calories');
  for (const key of ['proteinGrams', 'carbohydrateGrams', 'fatGrams']) {
    if (!isNum(t[key]) || t[key] < 0 || t[key] > 1500) fail('Makroziele müssen zwischen 0 und 1500 g liegen.', key);
  }
}

// ---------- Wellness ----------
export function validateWellness(c) {
  if (!isValidDate(c.date)) fail('Ungültiges Datum.', 'date');
  for (const f of WELLNESS_FIELDS) {
    if (!Number.isInteger(c[f.key]) || c[f.key] < 1 || c[f.key] > 10) fail(`${f.label} muss zwischen 1 und 10 liegen.`, f.key);
  }
  for (const f of LIFESTYLE_FIELDS) {
    const v = c[f.key];
    if (v === null || v === undefined) continue;
    if (!isNum(v) || v < f.min || v > f.max) fail(`${f.label}: Wert zwischen ${f.min} und ${f.max} eingeben.`, f.key);
  }
  if (c.examPhase !== undefined && c.examPhase !== null && typeof c.examPhase !== 'boolean') fail('Prüfungsphase ungültig.', 'examPhase');
  if (c.illness !== undefined && c.illness !== null && c.illness !== '' && !ILLNESS[c.illness]) fail('Krankheitsstatus ungültig.', 'illness');
  if (c.supplements !== undefined && c.supplements !== null && !(Array.isArray(c.supplements) && c.supplements.every((k) => SUPPLEMENTS[k]))) fail('Nahrungsergänzung ungültig.', 'supplements');
  { const msg = validateDoses(c.supplementDoses); if (msg) fail(msg, 'supplementDoses'); }
  if (c.supplementDoses && Object.keys(c.supplementDoses).some((k) => !(c.supplements || []).includes(k))) fail('Dosierung nur für genommene Mittel.', 'supplementDoses');
  for (const k of Object.keys(LIFESTYLE_FLAGS)) if (c[k] !== undefined && c[k] !== null && typeof c[k] !== 'boolean') fail(`${LIFESTYLE_FLAGS[k].label}: ungültig.`, k);
  if (c.complaints !== undefined && c.complaints !== null) {
    if (!Array.isArray(c.complaints)) fail('Beschwerden ungültig.', 'complaints');
    for (const x of c.complaints) {
      if (!COMPLAINT_REGIONS[x?.region]) fail('Unbekannte Körperstelle.', 'complaints');
      if (!Number.isInteger(x.pain) || x.pain < 1 || x.pain > 10) fail(`${COMPLAINT_REGIONS[x.region]}: Stärke zwischen 1 und 10 wählen.`, 'complaints');
    }
    if (new Set(c.complaints.map((x) => x.region)).size !== c.complaints.length) fail('Jede Körperstelle nur einmal.', 'complaints');
  }
}

/** Body regions for the complaints log in the check-in (pain 1–10). */
export const COMPLAINT_REGIONS = {
  neck: 'Nacken', shoulderL: 'Schulter links', shoulderR: 'Schulter rechts', elbowWrist: 'Ellbogen / Handgelenk', upperBack: 'Oberer Rücken',
  lowerBack: 'Unterer Rücken', hip: 'Hüfte / Leiste', kneeL: 'Knie links', kneeR: 'Knie rechts', ankle: 'Sprunggelenk / Fuß', other: 'Sonstiges'
};

/**
 * Supplements in the check-in ("taken yesterday"). `chronic`: effect builds over weeks (no day-to-day
 * comparison, adherence only). `carry`: pre-filled from the last check-in (taken regularly).
 * `ask`: asked every morning as its own yes/no question with the amount (default; changeable in settings `supplementAsk`).
 */
export const SUPPLEMENTS = {
  creatine: { label: 'Kreatin', chronic: true, carry: true, info: 'Gut belegt für wiederholte Sprints und Kraft (Monohydrat, 3–5 g täglich, Zeitpunkt egal). Wirkt über Wochen, weil sich die Speicher im Muskel langsam füllen – daher kein Vergleich von Tag zu Tag. Anfangs oft +1–2 kg Wasser im Muskel, das zeigt auch die Waage.' },
  magnesium: { label: 'Magnesium', detail: 'Bisglycinat', carry: true, info: 'Bisglycinat ist gut verträglich. Belege für besseren Schlaf oder weniger Krämpfe gibt es vor allem bei Mangel; bei gut versorgten Sportlern sind sie schwach. Der Vergleich deiner Nächte zeigt, ob es dir etwas bringt.' },
  vitaminD: { label: 'Vitamin D3 + K2', chronic: true, carry: true, info: 'Sinnvoll bei niedrigem Spiegel, gerade im Winter und bei Hallentraining. Wirkt langfristig; ob du genug hast, zeigt nur ein Bluttest (25-OH-Vitamin-D).' },
  ashwagandha: { label: 'Ashwagandha', carry: false, ask: true, info: 'Kleine Studien zeigen etwas weniger Stress und etwas besseren Schlaf; die Datenlage ist dünn. Selten sind Leberprobleme beschrieben – bei Beschwerden absetzen und ärztlich abklären.' },
  melatonin: { label: 'Melatonin', carry: false, ask: true, info: 'Verkürzt die Einschlafzeit etwas, hilft vor allem bei verschobenem Rhythmus (Reisen, spätes Training). Bei gelegentlicher Einnahme zeigt der Vergleich, wie deine Nächte danach aussehen.' }
};
/**
 * Dose components per supplement. Several units: the first is the reference for averages
 * (D3: 1 µg = 40 I.E.). `hint`: what the usual / upper amounts are (EFSA upper levels where they exist).
 */
export const SUPPLEMENT_DOSES = {
  creatine: [{ c: 'amount', label: 'Kreatin', units: ['g'], max: 50, hint: 'Üblich 3–5 g täglich (Erhaltungsdosis).' }],
  magnesium: [{ c: 'amount', label: 'Magnesium', units: ['mg'], max: 3000, hint: 'Zählt der reine Magnesium-Anteil („davon Magnesium“ auf der Packung). EFSA-Obergrenze für Magnesium aus Nahrungsergänzung: 250 mg pro Tag.' }],
  vitaminD: [
    { c: 'd3', label: 'Vitamin D3', units: ['I.E.', 'µg'], max: 100000, hint: '1 µg = 40 I.E. EFSA-Obergrenze für Erwachsene: 100 µg = 4000 I.E. pro Tag.' },
    { c: 'k2', label: 'Vitamin K2', units: ['µg'], max: 5000, hint: 'Üblich 50–200 µg.' }
  ],
  ashwagandha: [{ c: 'amount', label: 'Ashwagandha', units: ['mg'], max: 10000, hint: 'In Studien meist 300–600 mg Extrakt pro Tag.' }],
  melatonin: [{ c: 'amount', label: 'Melatonin', units: ['mg'], max: 20, hint: 'Schon 0,5–1 mg wirken; mehr hilft meist nicht mehr.' }]
};
/** Supplements asked as their own question in the check-in (setting `supplementAsk`, else the defaults). */
export const askedSupplements = (setting) => (Array.isArray(setting) ? setting.filter((k) => SUPPLEMENTS[k]) : Object.keys(SUPPLEMENTS).filter((k) => SUPPLEMENTS[k].ask));
export const MAGNESIUM_BASIS = { elemental: 'reines Magnesium (davon Magnesium)', compound: 'ganze Verbindung (Bisglycinat-Pulver)' };
/** Dose value in the reference unit (first unit), e.g. D3 µg → I.E. */
export function doseInRefUnit(supp, comp, d) {
  if (!d || !isNum(d.value)) return null;
  const def = SUPPLEMENT_DOSES[supp]?.find((x) => x.c === comp);
  if (!def) return null;
  return supp === 'vitaminD' && comp === 'd3' && d.unit === 'µg' ? d.value * 40 : d.value;
}
/** Null when valid, else the reason. doses = { supp: { comp: { value, unit }, basis? } }. */
export function validateDoses(doses) {
  if (doses === null || doses === undefined) return null;
  if (typeof doses !== 'object' || Array.isArray(doses)) return 'Dosierung ungültig.';
  for (const [k, comps] of Object.entries(doses)) {
    const defs = SUPPLEMENT_DOSES[k];
    if (!defs || typeof comps !== 'object' || !comps) return 'Dosierung: unbekanntes Mittel.';
    for (const [c, d] of Object.entries(comps)) {
      if (c === 'basis') { if (d !== null && d !== undefined && !MAGNESIUM_BASIS[d]) return 'Dosierung: Bezug ungültig.'; continue; }
      const def = defs.find((x) => x.c === c);
      if (!def) return 'Dosierung: unbekannter Bestandteil.';
      if (d === null || d === undefined) continue;
      if (!isNum(d.value) || d.value <= 0 || d.value > def.max) return `${def.label}: Menge zwischen 0 und ${def.max} ${def.units[0]} eingeben.`;
      if (!def.units.includes(d.unit)) return `${def.label}: Einheit ungültig.`;
    }
  }
  return null;
}

/** Extra yes/no lifestyle factors of a check-in (about yesterday). */
export const LIFESTYLE_FLAGS = {
  lateCaffeine: { label: 'Koffein nach 14 Uhr', info: 'Koffein wirkt 5–6 h nach; selbst 6 h vor dem Schlafen verkürzt es den Schlaf messbar (Drake et al. 2013).' },
  lateMeal: { label: 'Große Mahlzeit < 2 h vor dem Schlafen', info: 'Spätes, großes Essen hält Puls und Körpertemperatur in der Nacht höher – oft sichtbar an HRV und Ruhepuls.' }
};

/** Illness status in the check-in: something coming on, ill, or recovering. Empty = healthy. */
export const ILLNESS = {
  coming: { label: 'Kündigt sich an', short: 'kündigt sich an', hint: 'Halskratzen, Schlappheit, erste Anzeichen' },
  sick: { label: 'Krank', short: 'krank', hint: 'Symptome, Fieber, kein normales Training' },
  recovering: { label: 'Genesung', short: 'in Genesung', hint: 'Symptome abgeklungen, langsamer Wiedereinstieg' }
};
const optDuration = (v) => v === null || v === undefined || (Number.isInteger(v) && v > 0 && v <= 600);

// ---------- Races & goals ----------
export function validateRace(r) {
  if (!nonEmpty(r.event)) fail('Bitte die Disziplin angeben.', 'event');
  if (!COURSES[r.course]) fail('Ungültige Beckenlänge.', 'course');
  if (!RESULT_TYPES[r.resultType]) fail('Ungültiger Ergebnistyp.', 'resultType');
  if (!isNum(r.timeSeconds) || r.timeSeconds <= 0 || r.timeSeconds > 7200) fail('Zeit muss positiv sein.', 'timeSeconds');
  if (!isValidDate(r.date)) fail('Ungültiges Datum.', 'date');
  if (!Array.isArray(r.splitsSeconds) || !r.splitsSeconds.every((x) => isNum(x) && x > 0)) fail('Zwischenzeiten müssen positiv sein.', 'splitsSeconds');
  if (!optNum(r.reactionSeconds) && !(isNum(r.reactionSeconds) && r.reactionSeconds > 0 && r.reactionSeconds < 3)) fail('Reaktionszeit ist unplausibel.', 'reactionSeconds');
  if (!optNum(r.place) && !(Number.isInteger(r.place) && r.place >= 1 && r.place < 1000)) fail('Platz muss eine positive ganze Zahl sein.', 'place');
}

export function validateGoal(g) {
  if (!nonEmpty(g.competitionName)) fail('Bitte den Wettkampf benennen.', 'competitionName');
  if (!nonEmpty(g.event)) fail('Bitte die Disziplin angeben.', 'event');
  if (!COURSES[g.course]) fail('Ungültige Beckenlänge.', 'course');
  if (!isNum(g.targetSeconds) || g.targetSeconds <= 0) fail('Zielzeit muss positiv sein.', 'targetSeconds');
  if (!isValidDate(g.competitionDate)) fail('Ungültiges Datum.', 'competitionDate');
}

// ---------- VBT ----------
export function validateVBT(v) {
  if (!nonEmpty(v.exercise)) fail('Übung fehlt.', 'exercise');
  if (!nonEmpty(v.workoutID)) fail('VBT-Messung muss einem Kraftworkout zugeordnet sein.', 'workoutID');
  if (!isNum(v.loadKg) || v.loadKg < 0) fail('Last muss ≥ 0 kg sein.', 'loadKg');
  if (!isValidDate(v.measuredAt)) fail('Ungültiger Messzeitpunkt.', 'measuredAt');
  for (const key of ['meanVelocityMetersPerSecond', 'peakVelocityMetersPerSecond']) {
    if (!optNum(v[key]) && !(isNum(v[key]) && v[key] > 0 && v[key] <= 10)) fail('Geschwindigkeit muss zwischen 0 und 10 m/s liegen.', key);
  }
  for (const key of ['meanPowerWatts', 'peakPowerWatts']) {
    if (!optNum(v[key]) && !(isNum(v[key]) && v[key] >= 0 && v[key] <= 10000)) fail('Leistung muss zwischen 0 und 10000 W liegen.', key);
  }
  if (v.externalID !== null && v.externalID !== undefined && !nonEmpty(v.externalID)) fail('Ungültige externe ID.', 'externalID');
  if (isNum(v.meanVelocityMetersPerSecond) && isNum(v.peakVelocityMetersPerSecond) && v.peakVelocityMetersPerSecond < v.meanVelocityMetersPerSecond) fail('Spitzengeschwindigkeit darf nicht kleiner als die mittlere Geschwindigkeit sein.', 'peakVelocityMetersPerSecond');
  if (isNum(v.meanPowerWatts) && isNum(v.peakPowerWatts) && v.peakPowerWatts < v.meanPowerWatts) fail('Spitzenleistung darf nicht kleiner als die mittlere Leistung sein.', 'peakPowerWatts');
  const hasMetric = ['meanVelocityMetersPerSecond', 'peakVelocityMetersPerSecond', 'meanPowerWatts', 'peakPowerWatts'].some((k) => isNum(v[k]));
  if (!hasMetric) fail('Mindestens ein gemessener Geschwindigkeits- oder Leistungswert ist erforderlich.', 'meanVelocityMetersPerSecond');
}

export function isValidVBT(v) {
  try { validateVBT(v); return true; } catch { return false; }
}

// ---------- Plans ----------
/** Weekly periodization targets: aerobic minutes (Z1–3), anaerobic minutes (Z4–5), sprint meters. */
export const TARGET_KEYS = ['aerobicMin', 'anaerobicMin', 'sprintMeters', 'strengthSets'];
/** Targets counted in pieces/meters (whole numbers), not minutes. */
export const COUNT_TARGETS = { sprintMeters: { max: 20000, unit: 'm' }, strengthSets: { max: 500, unit: 'Sätze' } };
/** Null when valid (or absent), otherwise the reason. */
export function validateWeekTargets(t) {
  if (t === null || t === undefined) return null;
  if (typeof t !== 'object') return 'Wochenziele sind ungültig.';
  if (TARGET_KEYS.some((k) => t[k] !== null && t[k] !== undefined && !(Number.isInteger(t[k]) && t[k] >= 0 && t[k] <= (COUNT_TARGETS[k]?.max ?? 3000)))) return 'Wochenziele: ganze, nicht negative Zahlen (Minuten bis 3000, Sprintmeter bis 20000, Kraftsätze bis 500).';
  return null;
}

/** One entry of a plan's weekly rhythm (see weekRhythm.js). */
export function validateRhythmEntry(e) {
  if (!Number.isInteger(e.weekday) || e.weekday < 0 || e.weekday > 6) fail('Bitte einen Wochentag wählen.', 'weekday');
  if (!PLANNED_KIND[e.kind]) fail('Bitte die Art wählen.', 'kind');
  if (!nonEmpty(e.title)) fail('Bitte einen Titel angeben.', 'title');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time || '')) fail('Bitte eine Uhrzeit angeben.', 'time');
  if (e.plannedDurationMinutes !== null && e.plannedDurationMinutes !== undefined && !(Number.isInteger(e.plannedDurationMinutes) && e.plannedDurationMinutes > 0 && e.plannedDurationMinutes <= 600)) fail('Dauer: 1–600 Minuten.', 'plannedDurationMinutes');
  if (!(Number.isInteger(e.plannedMeters ?? 0) && (e.plannedMeters ?? 0) >= 0 && (e.plannedMeters ?? 0) <= 20000)) fail('Meter: 0–20000.', 'plannedMeters');
}

export function validatePlan(p) {
  if (!nonEmpty(p.name)) fail('Bitte einen Plannamen angeben.', 'name');
  if (!isValidDate(p.startDate) || !isValidDate(p.endDate)) fail('Ungültiger Zeitraum.', 'startDate');
  if (new Date(p.startDate) > new Date(p.endDate)) fail('Das Enddatum muss nach dem Startdatum liegen.', 'endDate');
  if (!PLAN_STATUS[p.status]) fail('Ungültiger Planstatus.', 'status');
  (p.periodization || []).forEach((w) => { const msg = validateWeekTargets(w.targets); if (msg) fail(`Woche ${w.weekNumber}: ${msg}`, 'targets'); });
  if (p.weekRhythm !== undefined && p.weekRhythm !== null) { if (!Array.isArray(p.weekRhythm)) fail('Wochenrhythmus ist ungültig.', 'weekRhythm'); p.weekRhythm.forEach(validateRhythmEntry); }
  const start = new Date(p.startDate); start.setHours(0, 0, 0, 0);
  const end = new Date(p.endDate); end.setHours(23, 59, 59, 999);
  p.sessions.forEach((s, i) => {
    const n = i + 1;
    if (!nonEmpty(s.title)) fail(`Einheit ${n}: Titel fehlt.`, 'title');
    if (!PLANNED_KIND[s.kind]) fail(`Einheit ${n}: unbekannte Art.`, 'kind');
    if (!PLANNED_STATUS[s.status]) fail(`Einheit ${n}: unbekannter Status.`, 'status');
    const d = new Date(s.date);
    if (Number.isNaN(d.getTime()) || d < start || d > end) fail(`Einheit ${n}: Datum muss im Planzeitraum liegen.`, 'date');
    if (!Number.isInteger(s.plannedMeters) || s.plannedMeters < 0) fail(`Einheit ${n}: geplante Meter dürfen nicht negativ sein.`, 'plannedMeters');
    if (!optNum(s.plannedDurationMinutes) && !(Number.isInteger(s.plannedDurationMinutes) && s.plannedDurationMinutes > 0)) fail(`Einheit ${n}: Dauer muss positiv sein.`, 'plannedDurationMinutes');
    (s.swimReps || []).forEach((r) => {
      if (!(r.distanceMeters > 0) || r.restSeconds < 0) fail(`Einheit ${n}: ungültige Schwimmwiederholung.`, 'swimReps');
    });
    (s.strengthSets || []).forEach((st) => {
      if (!(st.reps > 0) || !(st.weightKg >= 0)) fail(`Einheit ${n}: ungültiger Kraftsatz.`, 'strengthSets');
    });
  });
}

export const plannedSessionMeters = (s) => (s.plannedMeters > 0 ? s.plannedMeters : (s.swimReps || []).reduce((a, r) => a + r.distanceMeters, 0));

// ---------- Profile ----------
export function defaultProfile() {
  return {
    displayName: '', primarySport: 'Schwimmen', primaryEvent: '50 m Freistil', preferredPoolMeters: 25,
    measurementSystem: 'Metrisch', trainingFocus: '', onboardingCompleted: false, updatedAt: new Date().toISOString()
  };
}

export function validateProfile(p) {
  if (![25, 50].includes(p.preferredPoolMeters)) fail('Bevorzugte Beckenlänge muss 25 oder 50 m sein.', 'preferredPoolMeters');
  if (!nonEmpty(p.primarySport)) fail('Sportart fehlt.', 'primarySport');
  if ((p.displayName || '').length > 80) fail('Name ist zu lang.', 'displayName');
}

export function defaultReminders() {
  return {
    dailyCheckIn: { enabled: true, time: '08:00' },
    swimDocumentation: { enabled: true, weekdays: [4, 0], time: '20:00' } // 4 = Donnerstag, 0 = Sonntag
  };
}

// ---------- Gym routines (templates for live training) ----------
export function validateRoutine(r) {
  if (!nonEmpty(r.name)) fail('Bitte einen Namen für die Routine angeben.', 'name');
  if (!Array.isArray(r.exercises) || !r.exercises.length) fail('Eine Routine braucht mindestens eine Übung.', 'exercises');
  const restOk = (v) => optNum(v) || (Number.isInteger(v) && v >= 0 && v <= 900);
  if (!restOk(r.restSeconds)) fail('Pausenzeit muss zwischen 0 und 900 Sekunden liegen.', 'restSeconds');
  r.exercises.forEach((ex, i) => {
    if (!nonEmpty(ex.name)) fail(`Übung ${i + 1}: Name fehlt.`, 'exercises');
    if (!restOk(ex.restSeconds)) fail(`${ex.name}: Pausenzeit muss zwischen 0 und 900 Sekunden liegen.`, 'exercises');
    if (!Array.isArray(ex.sets) || !ex.sets.length) fail(`${ex.name}: mindestens ein Satz.`, 'exercises');
    for (const s of ex.sets) {
      if (!optNum(s.reps) && !(Number.isInteger(s.reps) && s.reps > 0 && s.reps <= 200)) fail(`${ex.name}: Wiederholungen müssen eine positive ganze Zahl sein.`, 'exercises');
      if (!optNum(s.weightKg) && !(isNum(s.weightKg) && s.weightKg >= 0 && s.weightKg <= 1000)) fail(`${ex.name}: Gewicht muss zwischen 0 und 1000 kg liegen.`, 'exercises');
    }
  });
}

// ---------- Wearable activities (e.g. WHOOP workouts with heart rate) ----------
/**
 * Eine Einnahme aus dem Supplemente-Tagebuch. Verbotene Substanzen lassen sich nicht eintragen –
 * die App soll kein Dopingtagebuch werden.
 */
export function validateSupplementIntake(x) {
  const s = substanceById(x.substanceId);
  if (!s) fail('Unbekannte Substanz.', 'substanceId');
  if (!canLog(s)) fail(`${s.name} steht auf der Verbotsliste und kann nicht eingetragen werden.`, 'substanceId');
  if (!isValidDate(x.takenAt)) fail('Ungültiger Zeitpunkt.', 'takenAt');
  if (!isNum(x.amount) || x.amount <= 0 || x.amount > 100000) fail('Die Menge muss größer als 0 sein.', 'amount');
  if (!UNITS.includes(x.unit)) fail('Unbekannte Einheit.', 'unit');
  for (const key of ['kcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams']) {
    if (!optNum(x[key]) && !(isNum(x[key]) && x[key] >= 0 && x[key] <= 5000)) fail('Nährwerte sind unplausibel.', key);
  }
}

export function validateActivity(a) {
  if (!nonEmpty(a.origin) || !nonEmpty(a.externalID)) fail('Herkunft fehlt.', 'origin');
  if (!isValidDate(a.start) || !isValidDate(a.end) || new Date(a.end) < new Date(a.start)) fail('Ungültiger Zeitraum.', 'start');
  for (const key of ['averageHeartRate', 'maxHeartRate']) if (!optNum(a[key]) && !(isNum(a[key]) && a[key] > 20 && a[key] < 260)) fail('Herzfrequenz unplausibel.', key);
  if (!optNum(a.strain) && !(isNum(a.strain) && a.strain >= 0 && a.strain <= 21)) fail('Strain muss zwischen 0 und 21 liegen.', 'strain');
}

