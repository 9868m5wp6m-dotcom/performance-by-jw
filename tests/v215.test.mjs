import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSwimSession, validatePlan } from '../js/core/model.js';
import { LAND_FACTORS, weekTargets, sessionSprintMeters, weightedEnduranceWeeks, periodizationStatus, currentPeriodWeek, scaleTargets } from '../js/core/analytics/periodTargets.js';
import { zoneRecommendation } from '../js/core/analytics/zonePlan.js';
import { parseMinutes } from '../js/ui/pages/plans.js';

const empty = () => ({ measurements: [], wellness: [], swims: [], strength: [], races: [], meals: [], activities: [], plans: [], goals: [], vbt: [], settings: {} });
const act = (id, sport, start, zones) => ({ id, sport, start, end: new Date(new Date(start).getTime() + 3600_000).toISOString(), strain: 10, zoneMinutes: zones });
const swim = (extra) => ({ date: '2026-12-08T18:00:00', courseMeters: 25, title: 'Trainer', reps: [], ...extra });

test('land factors are fixed and conservative', () => {
  assert.deepEqual(LAND_FACTORS, { aerobic: 0.8, anaerobic: 0.4 });
});

test('sprint meters: own field wins, else completed sprint reps; planned counts 0; validation', () => {
  assert.equal(sessionSprintMeters(swim({ sprintMeters: 400 })), 400);
  assert.equal(sessionSprintMeters(swim({ reps: [{ distanceMeters: 50, intensity: 'sprint', completed: true }, { distanceMeters: 50, intensity: 'sprint', completed: false }, { distanceMeters: 200, intensity: 'aerobic1', completed: true }] })), 50);
  assert.equal(sessionSprintMeters(swim({ sprintMeters: 400, planned: true })), 0);
  validateSwimSession(swim({ sprintMeters: 400 }));
  assert.throws(() => validateSwimSession(swim({ sprintMeters: -5 })), /Sprintmeter/);
  assert.throws(() => validateSwimSession(swim({ sprintMeters: 12.5 })), /Sprintmeter/);
});

test('weighted weeks: water Z1–3 full, land Z2–3 × 0.8 (Z1 not counted), land Z4–5 × 0.4', () => {
  const now = new Date('2026-12-10T12:00:00'); // Thursday
  const acts = [act('a', 'Swimming', '2026-12-08T18:00:00', [5, 10, 20, 10, 5, 2]), act('b', 'Cycling', '2026-12-09T18:00:00', [0, 10, 30, 10, 10, 0])];
  const [w] = weightedEnduranceWeeks(acts, { weeks: 1, endingAt: now });
  assert.ok(Math.abs(w.aerobic - (40 + 40 * 0.8)) < 1e-9);
  assert.ok(Math.abs(w.anaerobic - (7 + 10 * 0.4)) < 1e-9);
  assert.equal(w.land.aerobic, 40); assert.equal(w.land.z1, 10);
  assert.ok(Math.abs(w.land.counted - (32 + 4)) < 1e-9);
});

test('week targets: own targets, else derived from AI zone targets', () => {
  assert.deepEqual(weekTargets({ targets: { aerobicMin: 300, anaerobicMin: 40, sprintMeters: null } }), { aerobicMin: 300, anaerobicMin: 40, sprintMeters: null, strengthSets: null, source: 'own' }); // strengthSets since v2.25
  assert.deepEqual(weekTargets({ zoneTargets: { low: 200, moderate: 30, high: 25 } }), { aerobicMin: 230, anaerobicMin: 25, sprintMeters: null, strengthSets: null, source: 'zones' });
  assert.equal(weekTargets({}), null);
});

test('scaling a normal week: load for aerobic; taper keeps anaerobic and sprint', () => {
  const base = { aerobicMin: 360, anaerobicMin: 40, sprintMeters: 600 };
  assert.deepEqual(scaleTargets(base, { phase: 'recovery', targetLoadPercent: 65 }), { aerobicMin: 235, anaerobicMin: 25, sprintMeters: 400, strengthSets: null });
  assert.deepEqual(scaleTargets(base, { phase: 'taper', targetLoadPercent: 60 }), { aerobicMin: 215, anaerobicMin: 40, sprintMeters: 600, strengthSets: null });
  assert.equal(scaleTargets({}, { phase: 'taper', targetLoadPercent: 60 }), null);
});

test('plan status and recommendation use own targets and the land factor', () => {
  const now = new Date('2026-12-10T12:00:00');
  const d = empty();
  d.activities = [act('a', 'Swimming', '2026-12-08T18:00:00', [0, 0, 60, 0, 0, 0]), act('b', 'Cycling', '2026-12-09T18:00:00', [0, 0, 40, 0, 20, 0])];
  d.swims = [swim({ sprintMeters: 300 })];
  const weeks = [
    { weekNumber: 1, startDate: '2026-12-07T00:00:00', endDate: '2026-12-13T00:00:00', phase: 'development', phaseTitle: 'Aufbau', targetLoadPercent: 100, targets: { aerobicMin: 300, anaerobicMin: 40, sprintMeters: 600 } },
    { weekNumber: 2, startDate: '2026-12-14T00:00:00', endDate: '2026-12-20T00:00:00', phase: 'development', phaseTitle: 'Aufbau', targetLoadPercent: 100, targets: null }
  ];
  d.plans = [{ id: 'p', name: 'Winter', status: 'active', startDate: '2026-12-07T00:00:00', endDate: '2026-12-20T23:00:00', sessions: [], periodization: weeks }];
  validatePlan(structuredClone(d.plans[0]));
  const st = periodizationStatus(d.plans[0], d, now);
  assert.deepEqual([st.rows[0].actual.aerobicMin, st.rows[0].actual.anaerobicMin, st.rows[0].actual.sprintMeters], [92, 8, 300]);
  assert.equal(st.rows[1].actual, null);
  const cur = currentPeriodWeek(d, now);
  assert.equal(cur.week.weekNumber, 1); assert.equal(cur.targets.aerobicMin, 300);
  const rec = zoneRecommendation(d, now);
  assert.equal(rec.source, 'plan');
  assert.equal(rec.targets.low + rec.targets.moderate, 300); assert.equal(rec.targets.high, 40);
  assert.ok(Math.abs(rec.done.low + rec.done.moderate - 92) < 1e-9);
  const bad = structuredClone(d.plans[0]); bad.periodization[0].targets.aerobicMin = -1;
  assert.throws(() => validatePlan(bad), /Wochenziele/);
});

test('minutes input: 360, 6 h, 6,5h, 6:30', () => {
  const o = { field: 'x', label: 'Aerob' };
  assert.equal(parseMinutes('360', o), 360);
  assert.equal(parseMinutes('6 h', o), 360);
  assert.equal(parseMinutes('6,5h', o), 390);
  assert.equal(parseMinutes('6:30', o), 390);
  assert.equal(parseMinutes('', o), null);
  assert.throws(() => parseMinutes('viel', o), /Minuten/);
});

// ---- supplements & extra lifestyle flags ----
import { validateWellness, SUPPLEMENTS } from '../js/core/model.js';
import { supplementLog, lifestyleEffects } from '../js/core/analytics/lifestyle.js';
import { allDataPoints } from '../js/core/dataPoints.js';
import { PARAMETERS } from '../js/core/catalog.js';

const ci = (date, extra = {}) => ({ date, fatigue: 3, soreness: 3, motivation: 7, legFatigue: 3, upperBodyFatigue: 3, sleepQuality: 7, ...extra });

test('supplements: validation, data points, catalog', () => {
  validateWellness(ci('2026-12-10T08:00:00', { supplements: ['creatine', 'magnesium'], lateCaffeine: true, lateMeal: false }));
  assert.throws(() => validateWellness(ci('2026-12-10T08:00:00', { supplements: ['coffee'] })), /Nahrungsergänzung/);
  assert.throws(() => validateWellness(ci('2026-12-10T08:00:00', { lateMeal: 'ja' })), /ungültig/);
  const d = empty(); d.wellness = [ci('2026-12-10T08:00:00', { supplements: ['melatonin'], lateCaffeine: true })];
  const pts = allDataPoints(d, { now: new Date('2026-12-11T12:00:00') });
  const val = (k) => pts.find((p) => p.parameter === k)?.value;
  assert.equal(val('supp_melatonin'), 1); assert.equal(val('supp_creatine'), 0); assert.equal(val('lateCaffeine'), 1);
  for (const k of Object.keys(SUPPLEMENTS)) assert.ok(PARAMETERS[`supp_${k}`], k);
});

test('supplement log counts days with answers; lifestyle compares melatonin nights, not creatine', () => {
  const now = new Date('2026-12-20T12:00:00');
  const d = empty();
  for (let i = 0; i < 10; i++) {
    const day = `2026-12-${String(10 + i).padStart(2, '0')}`;
    d.wellness.push(ci(`${day}T08:00:00`, { supplements: i % 2 ? ['creatine', 'melatonin'] : ['creatine'] }));
    d.measurements.push({ kind: 'hrv', value: i % 2 ? 80 : 70, measuredAt: `${day}T07:00:00` });
  }
  d.wellness.push(ci('2026-12-09T08:00:00'));
  const log = supplementLog(d, { now });
  const cr = log.list.find((x) => x.key === 'creatine'); const me = log.list.find((x) => x.key === 'melatonin');
  assert.equal(log.answered, 10); assert.equal(cr.taken, 10); assert.equal(me.taken, 5);
  const eff = lifestyleEffects(d, { now });
  const mel = eff.find((e) => e.key === 'supp_melatonin');
  assert.ok(mel.enough); assert.equal(mel.rows.find((r) => r.key === 'hrv').withValue, 80);
  assert.equal(eff.find((e) => e.key === 'supp_creatine'), undefined);
});

// ---- supplement doses ----
import { validateDoses, doseInRefUnit } from '../js/core/model.js';

test('doses: validation, D3 µg → I.E., only for taken supplements', () => {
  assert.equal(validateDoses({ vitaminD: { d3: { value: 2000, unit: 'I.E.' }, k2: { value: 100, unit: 'µg' } }, magnesium: { amount: { value: 300, unit: 'mg' }, basis: 'elemental' } }), null);
  assert.match(validateDoses({ creatine: { amount: { value: 0, unit: 'g' } } }), /Kreatin/);
  assert.match(validateDoses({ creatine: { amount: { value: 5, unit: 'mg' } } }), /Einheit/);
  assert.match(validateDoses({ coffee: { amount: { value: 1, unit: 'g' } } }), /unbekannt/);
  assert.equal(doseInRefUnit('vitaminD', 'd3', { value: 50, unit: 'µg' }), 2000);
  validateWellness(ci('2026-12-10T08:00:00', { supplements: ['creatine'], supplementDoses: { creatine: { amount: { value: 5, unit: 'g' } } } }));
  assert.throws(() => validateWellness(ci('2026-12-10T08:00:00', { supplements: [], supplementDoses: { creatine: { amount: { value: 5, unit: 'g' } } } })), /genommene/);
});

test('supplement log: average, range and last dose', () => {
  const now = new Date('2026-12-20T12:00:00');
  const d = empty();
  [3, 5, 5].forEach((g, i) => d.wellness.push(ci(`2026-12-1${5 + i}T08:00:00`, { supplements: ['creatine', 'vitaminD'], supplementDoses: { creatine: { amount: { value: g, unit: 'g' } }, vitaminD: { d3: { value: i ? 2000 : 50, unit: i ? 'I.E.' : 'µg' } } } })));
  const log = supplementLog(d, { now });
  const cr = log.list.find((x) => x.key === 'creatine').doses[0];
  assert.deepEqual([cr.n, Math.round(cr.avg * 100) / 100, cr.min, cr.max, cr.first, cr.last], [3, 4.33, 3, 5, 3, 5]);
  const d3 = log.list.find((x) => x.key === 'vitaminD').doses;
  assert.equal(d3.length, 1); assert.equal(d3[0].avg, 2000); assert.equal(d3[0].unit, 'I.E.');
});

// ---- complete raw export: every field of every record of the period ----
import { buildRawExport } from '../js/core/aiReport.js';
import { generateSampleData } from '../js/core/sample.js';

const keyPaths = (obj, prefix = '', out = new Set()) => {
  if (Array.isArray(obj)) { obj.forEach((x) => keyPaths(x, `${prefix}[]`, out)); return out; }
  if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) { if (k === 'id') continue; out.add(`${prefix}.${k}`); keyPaths(v, `${prefix}.${k}`, out); }
  return out;
};

test('raw export contains every field of every record in the period, plus settings and data points', () => {
  const now = new Date('2026-12-13T12:00:00');
  const d = generateSampleData(now, 4);
  d.settings = { ...(d.settings || {}), supplementDoses: { creatine: { amount: { value: 5, unit: 'g' } } }, supplementAsk: ['melatonin'] };
  d.wellness.push(ci('2026-12-12T08:00:00', { illness: 'coming', supplements: ['creatine', 'melatonin'], supplementDoses: { creatine: { amount: { value: 5, unit: 'g' } }, melatonin: { amount: { value: 0.5, unit: 'mg' } } }, lateCaffeine: true, lateMeal: false, caffeineMg: 200, alcoholDrinks: 0, studyStress: 4, examPhase: false, notes: 'x' }));
  d.swims.push({ id: 's1', date: '2026-12-12T18:00:00', courseMeters: 25, title: 'Trainer', reps: [], sprintMeters: 400, rpe: 8, durationMinutes: 90, perceivedFatigue: 6, starts: [{ type: 'track', stroke: 'freestyle', time15Seconds: 6.9, reactionSeconds: 0.7, breakoutMeters: 12, dolphinKicks: 6 }] });
  const raw = JSON.parse(buildRawExport(d, { now, weeks: 1 }).json);
  const r = { start: new Date(raw.from), end: new Date(raw.to) };
  const inR = (t) => new Date(t) >= r.start && new Date(t) <= r.end;
  const map = [['measurements', 'measurements', 'measuredAt'], ['wellness', 'checkIns', 'date'], ['swims', 'swims', 'date'], ['strength', 'strength', 'date'], ['activities', 'wearableWorkouts', 'start'], ['meals', 'meals', 'date'], ['races', 'raceResults', 'date'], ['vbt', 'vbt', 'measuredAt']];
  for (const [col, key, dk] of map) {
    const recs = (d[col] || []).filter((x) => inR(x[dk]));
    const want = keyPaths(recs); const have = keyPaths(raw[key] || []);
    const missing = [...want].filter((k) => !have.has(k));
    assert.deepEqual(missing, [], `${col}: ${missing.join(', ')}`);
  }
  assert.equal(raw.settings.supplementDoses.creatine.amount.value, 5);
  const params = new Set(raw.dataPoints.map((p) => p.parameter));
  for (const k of ['supp_melatonin', 'dose_melatonin_amount', 'dose_creatine_amount', 'lateCaffeine', 'sprintMeters', 'startTime15', 'startDolphinKicks', 'swimFatigue', 'sessionDuration', 'illness']) assert.ok(params.has(k), k);
  for (const k of params) assert.ok(raw.catalog[k]?.label, `catalog ${k}`);
});
