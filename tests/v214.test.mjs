import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWellness, validateStrengthWorkout, validateSwimSession, ILLNESS } from '../js/core/model.js';
import { readiness } from '../js/core/analytics/readiness.js';
import { allDataPoints, sessionMinutes } from '../js/core/dataPoints.js';
import { bodyWeightAt, nearestBodyWeight } from '../js/core/analytics/strength.js';
import { PROTOCOLS } from '../js/core/analytics/diagnostics.js';

const base = { date: '2026-12-10T08:00:00', fatigue: 3, soreness: 3, motivation: 7, legFatigue: 3, upperBodyFatigue: 3, sleepQuality: 7 };
const empty = () => ({ measurements: [], wellness: [], swims: [], strength: [], races: [], meals: [], activities: [], plans: [], goals: [], vbt: [], settings: {} });

test('illness status is validated', () => {
  for (const k of ['', ...Object.keys(ILLNESS)]) validateWellness({ ...base, illness: k });
  validateWellness(base);
  assert.throws(() => validateWellness({ ...base, illness: 'flu' }), /Krankheitsstatus/);
});

test('readiness: sick → pause, coming → low, recovering caps at normal; carried over 2 days', () => {
  const now = new Date('2026-12-10T12:00:00');
  const d = empty();
  d.wellness = [{ ...base, illness: 'sick' }];
  let r = readiness(d, now);
  assert.equal(r.level, 'low'); assert.match(r.label, /Krank/);
  d.wellness = [{ ...base, illness: 'coming' }];
  r = readiness(d, now);
  assert.equal(r.level, 'low'); assert.match(r.advice, /locker/);
  d.wellness = [{ ...base, illness: 'recovering', date: '2026-12-09T08:00:00' }];
  d.measurements = [{ kind: 'recoveryScore', value: 90, measuredAt: '2026-12-10T07:00:00' }];
  r = readiness(d, now);
  assert.equal(r.level, 'medium'); assert.equal(r.illness, 'recovering');
  d.wellness = [{ ...base, illness: 'sick', date: '2026-12-05T08:00:00' }];
  assert.notEqual(readiness(d, now).label, 'Krank – Pause', 'old status does not count');
});

test('session RPE: validation and load = RPE × minutes (entered or from WHOOP)', () => {
  const w = { date: '2026-12-09T17:00:00', trainingDay: 'Unterkörper', sets: [], rpe: 7, durationMinutes: 60 };
  validateStrengthWorkout(w);
  assert.throws(() => validateStrengthWorkout({ ...w, rpe: 11 }), /Anstrengung/);
  assert.throws(() => validateStrengthWorkout({ ...w, durationMinutes: 0 }), /Dauer/);
  assert.throws(() => validateSwimSession({ date: w.date, courseMeters: 25, title: 'x', reps: [], durationMinutes: 2.5 }), /Dauer/);
  const act = { id: 'a', sport: 'swimming', start: '2026-12-08T06:00:00', end: '2026-12-08T07:30:00' };
  assert.equal(sessionMinutes({ date: '2026-12-08T06:10:00' }, 'swim', [act]), 90);
  assert.equal(sessionMinutes({ date: '2026-12-08T06:10:00', durationMinutes: 75 }, 'swim', [act]), 75);
  const d = empty();
  d.strength = [w];
  d.swims = [{ id: 's', date: '2026-12-08T06:10:00', courseMeters: 25, title: 'Früh', reps: [], rpe: 6, planned: false }];
  d.activities = [act];
  const loads = allDataPoints(d, { now: new Date('2026-12-10T12:00:00') }).filter((p) => p.parameter === 'sessionRpeLoad').map((p) => p.value).sort((a, b) => a - b);
  assert.deepEqual(loads, [420, 540]);
});

test('body weight for relative strength: mean of recent weigh-ins', () => {
  const bw = (v, at) => ({ kind: 'bodyWeight', value: v, measuredAt: at });
  const m = [bw(82, '2026-12-01T07:00:00'), bw(83, '2026-12-03T07:00:00'), bw(81, '2026-12-05T07:00:00'), bw(84, '2026-12-06T07:00:00'), bw(70, '2026-11-01T07:00:00')];
  assert.equal(bodyWeightAt(m, '2026-12-06T18:00:00'), 82.5); // 82, 83, 81, 84
  assert.equal(bodyWeightAt(m, '2026-11-02'), 70);
  const n = nearestBodyWeight(m, '2026-12-04T12:00:00');
  assert.equal(n.n, 3); assert.equal(n.kg, 82.7); // nearest 5.12. → 3.–6.12.
});

test('stroke count in CSS and aerobic test', () => {
  const css = PROTOCOLS.cssSwim.compute({ time400: 300, time200: 140 }, {}, { spl400: 16, spl200: 18 });
  assert.equal(css.css, 80); assert.equal(css.strokesPerLength, 16);
  assert.ok(PROTOCOLS.aerobicHr.fields.some((f) => f.key === 'strokesPerLength' && !f.raw));
});
