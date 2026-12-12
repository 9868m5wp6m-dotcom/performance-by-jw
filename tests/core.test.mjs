// Model validation, dates, number/time parsing. Run: TZ=Europe/Berlin node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/core/model.js';
import { parseSwimTime, fmtSwimTime, parseNumber, mean, median, pctChange, escapeHtml, fmt } from '../js/core/util.js';
import { startOfWeek, addDays, dayKey, daysBetween, inRange, lastDays, eachDay, fromDayKey } from '../js/core/dates.js';
import { swim, workout, meas, wellness } from './helpers.mjs';

test('measurements: non-finite values and empty units are rejected', () => {
  assert.throws(() => M.validateMeasurement(meas('hrv', NaN, '2026-01-01T07:00:00')), M.ValidationError);
  assert.throws(() => M.validateMeasurement(meas('hrv', Infinity, '2026-01-01T07:00:00')), M.ValidationError);
  assert.throws(() => M.validateMeasurement({ ...meas('hrv', 60, '2026-01-01T07:00:00'), unit: undefined }), M.ValidationError);
  assert.throws(() => M.validateMeasurement(meas('unknownKind', 1, '2026-01-01')), /Unbekannter/);
  assert.doesNotThrow(() => M.validateMeasurement(meas('hrv', 60, '2026-01-01T07:00:00')));
});

test('body composition plausibility ranges', () => {
  assert.throws(() => M.validateMeasurement(meas('bodyFatPercent', 80, '2026-01-01')));
  assert.throws(() => M.validateMeasurement(meas('bodyWeight', 0, '2026-01-01')));
  assert.doesNotThrow(() => M.validateMeasurement(meas('fatFreeMass', 70, '2026-01-01')));
  assert.throws(() => M.validateMeasurement(meas('fatFreeMass', 350, '2026-01-01')));
});

test('swim: only 25 m / 50 m courses, positive integer distances, planned sessions cannot contain completed reps', () => {
  assert.throws(() => M.validateSwimSession(swim('2026-01-01', [{ distanceMeters: 50 }], { courseMeters: 33 })), /25 m oder 50 m/);
  assert.throws(() => M.validateSwimSession(swim('2026-01-01', [{ distanceMeters: 50.5 }])), /ganze Zahl/);
  assert.throws(() => M.validateSwimSession(swim('2026-01-01', [{ distanceMeters: 50, completed: true }], { planned: true })), /geplante Einheit/i);
  assert.throws(() => M.validateSwimSession(swim('2026-01-01', [{ distanceMeters: 50, restSeconds: -1 }])), /Pause/);
  assert.throws(() => M.validateSwimSession(swim('2026-01-01', [{ distanceMeters: 50, actualSeconds: -3 }])));
  assert.throws(() => M.validateSwimSession(swim('2026-01-01', [{ distanceMeters: 50 }], { rpe: 11 })));
  assert.doesNotThrow(() => M.validateSwimSession(swim('2026-01-01', [{ distanceMeters: 50, completed: false }], { planned: true, courseMeters: 50 })));
});

test('swim volume counts completed reps separately from planned reps', () => {
  const s = swim('2026-01-01', [{ distanceMeters: 100 }, { distanceMeters: 50, completed: false }]);
  assert.equal(M.completedMeters(s), 100);
  assert.equal(M.plannedMeters(s), 150);
});

test('strength: only completed sets count as volume; RIR range', () => {
  const w = workout('2026-01-01', [{ exercise: 'Kniebeuge', reps: 5, weightKg: 100 }, { exercise: 'Kniebeuge', reps: 5, weightKg: 100, completed: false }]);
  assert.equal(M.completedSetCount(w), 1);
  assert.equal(M.completedTonnageKg(w), 500);
  assert.throws(() => M.validateStrengthWorkout(workout('2026-01-01', [{ exercise: 'X', reps: 5, weightKg: 10, rir: 11 }])), /RIR/);
  assert.throws(() => M.validateStrengthWorkout(workout('2026-01-01', [{ exercise: 'X', reps: 0, weightKg: 10 }])));
  assert.ok(Math.abs(M.epley(100, 5) - 116.6667) < 1e-3);
});

test('wellness scores must be integers 1–10', () => {
  assert.throws(() => M.validateWellness(wellness('2026-01-01', { fatigue: 0 })));
  assert.throws(() => M.validateWellness(wellness('2026-01-01', { sleepQuality: 5.5 })));
  assert.doesNotThrow(() => M.validateWellness(wellness('2026-01-01')));
});

test('race and VBT validation', () => {
  const base = { event: '50 m Freistil', course: '25m', resultType: 'official', timeSeconds: 24, date: '2026-01-01T12:00:00Z', splitsSeconds: [], reactionSeconds: null };
  assert.doesNotThrow(() => M.validateRace(base));
  assert.throws(() => M.validateRace({ ...base, course: '33m' }));
  assert.throws(() => M.validateRace({ ...base, resultType: 'guess' }));
  assert.throws(() => M.validateRace({ ...base, reactionSeconds: 4 }));
  const v = { exercise: 'Bank', workoutID: 'w', loadKg: 80, measuredAt: '2026-01-01T10:00:00Z' };
  assert.throws(() => M.validateVBT(v), /Mindestens ein/);
  assert.throws(() => M.validateVBT({ ...v, meanVelocityMetersPerSecond: 0.6, peakVelocityMetersPerSecond: 0.5 }), /Spitzengeschwindigkeit/);
  assert.doesNotThrow(() => M.validateVBT({ ...v, meanPowerWatts: 300 }));
});

test('nutrition targets and plans', () => {
  assert.throws(() => M.validateTargets({ calories: 0, proteinGrams: 1, carbohydrateGrams: 1, fatGrams: 1 }));
  const plan = { name: 'P', startDate: '2026-01-05T00:00:00', endDate: '2026-01-11T23:00:00', status: 'active', sessions: [] };
  assert.doesNotThrow(() => M.validatePlan(plan));
  assert.throws(() => M.validatePlan({ ...plan, name: ' ' }));
  assert.throws(() => M.validatePlan({ ...plan, endDate: '2026-01-01T00:00:00' }));
  const session = { title: 'S', kind: 'swimming', status: 'scheduled', date: '2026-01-20T10:00:00', plannedMeters: 1000 };
  assert.throws(() => M.validatePlan({ ...plan, sessions: [session] }), /Planzeitraum/);
  assert.throws(() => M.validatePlan({ ...plan, sessions: [{ ...session, date: '2026-01-06T10:00:00', plannedMeters: -5 }] }));
});

test('swim time parsing and formatting round-trip', () => {
  assert.equal(parseSwimTime('23,48'), 23.48);
  assert.equal(parseSwimTime('1:05,20'), 65.2);
  assert.equal(parseSwimTime('0:28.4'), 28.4);
  assert.equal(parseSwimTime('abc'), null);
  assert.equal(parseSwimTime(''), null);
  assert.equal(parseSwimTime('1,5:20'), null);
  assert.equal(fmtSwimTime(65.2), '1:05,20');
  assert.equal(fmtSwimTime(23.48), '23,48');
  assert.equal(parseSwimTime(fmtSwimTime(125.07)), 125.07);
});

test('numbers: missing is null, invalid is NaN, never zero', () => {
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('  '), null);
  assert.ok(Number.isNaN(parseNumber('12a')));
  assert.equal(parseNumber('82,5'), 82.5);
  assert.equal(mean([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(pctChange(10, 0), null);
  assert.equal(pctChange(15, 10), 50);
  assert.equal(fmt(null), '—');
});

test('HTML escaping', () => {
  assert.equal(escapeHtml('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
});

test('dates: Monday weeks, DST-safe day arithmetic, inclusive ranges', () => {
  assert.equal(dayKey(startOfWeek(new Date('2026-03-29T12:00:00'))), '2026-03-23'); // Sunday → Monday before
  assert.equal(dayKey(startOfWeek(new Date('2026-03-30T00:30:00'))), '2026-03-30');
  // DST change in Europe/Berlin on 2026-03-29 and 2026-10-25
  assert.equal(dayKey(addDays(new Date('2026-03-28T00:00:00'), 1)), '2026-03-29');
  assert.equal(dayKey(addDays(new Date('2026-03-28T00:00:00'), 2)), '2026-03-30');
  assert.equal(daysBetween('2026-10-24T00:00:00', '2026-10-26T00:00:00'), 2);
  assert.equal(eachDay({ start: new Date('2026-10-24T00:00:00'), end: new Date('2026-10-27T00:00:00') }).length, 4);
  const r = { start: new Date('2026-01-01T00:00:00'), end: new Date('2026-01-01T23:59:59') };
  assert.ok(inRange('2026-01-01T00:00:00', r));
  assert.ok(inRange('2026-01-01T23:59:59', r));
  assert.ok(!inRange('2026-01-02T00:00:00', r));
  assert.ok(!inRange('2026-01-01T12:00:00', { start: new Date('2026-01-02'), end: new Date('2026-01-01') }), 'invalid range is empty');
  assert.equal(eachDay(lastDays(7, new Date('2026-06-10T15:00:00'))).length, 7);
  assert.equal(dayKey(fromDayKey('2026-02-28')), '2026-02-28');
});
