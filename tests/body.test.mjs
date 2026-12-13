import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyWeightAt, strengthDashboard, nearestBodyWeight, manualBest, figureSlots, keyFigures } from '../js/core/analytics/strength.js';
import { weightOverview, dailyWeights } from '../js/core/analytics/body.js';

const bw = (value, measuredAt) => ({ kind: 'bodyWeight', value, measuredAt, origin: 'manual' });

test('bodyWeightAt uses the last weigh-in up to the end of that day', () => {
  const m = [bw(80, '2026-11-01T07:00:00'), bw(82, '2026-11-10T07:00:00'), bw(78, '2026-11-20T07:00:00')];
  assert.equal(bodyWeightAt(m, '2026-11-05T18:00:00'), 80);
  assert.equal(bodyWeightAt(m, '2026-11-10T06:00:00'), 82, 'a weigh-in later the same day still counts for that day');
  assert.equal(bodyWeightAt(m, '2026-11-19T20:00:00'), 82);
  assert.equal(bodyWeightAt(m, '2026-12-01T12:00:00'), 78);
});

test('a later weigh-in never changes the weight of earlier days', () => {
  const before = [bw(80, '2026-11-01T07:00:00')];
  const after = [...before, bw(90, '2026-11-03T07:00:00')];
  assert.equal(bodyWeightAt(before, '2026-11-02'), 80);
  assert.equal(bodyWeightAt(after, '2026-11-02'), 80);
});

test('before the first weigh-in the first known weight is used; no weight → null', () => {
  assert.equal(bodyWeightAt([bw(81, '2026-11-10T07:00:00'), bw(83, '2026-11-20T07:00:00')], '2026-10-01'), 81);
  assert.equal(bodyWeightAt([], '2026-10-01'), null);
  assert.equal(bodyWeightAt([{ kind: 'bodyFatPercent', value: 15, measuredAt: '2026-10-01' }], '2026-10-01'), null);
});

test('relative strength of an old workout stays the same after a new weigh-in', () => {
  const workout = { id: 'w1', date: '2026-11-02T18:00:00', sets: [{ exercise: 'Kniebeuge', setNumber: 1, reps: 1, weightKg: 120, completed: true }] };
  const base = { strength: [workout], activities: [], measurements: [bw(80, '2026-11-01T07:00:00')] };
  const now = new Date('2026-11-05T12:00:00');
  const rel = (d) => d.lifts.find((l) => l.key === 'squat')?.rel;
  const a = strengthDashboard(base, now);
  const b = strengthDashboard({ ...base, measurements: [...base.measurements, bw(100, '2026-11-04T07:00:00')] }, now);
  assert.equal(rel(a), 1.5);
  assert.equal(rel(b), 1.5, 'new weight 100 kg on 4 Nov must not change the 2 Nov workout');
});

test('dailyWeights averages several weigh-ins of one day', () => {
  const d = dailyWeights([bw(80, '2026-11-01T07:00:00'), bw(81, '2026-11-01T20:00:00'), bw(79, '2026-11-02T07:00:00')]);
  assert.equal(d.length, 2);
  assert.equal(d[0].kg, 80.5);
  assert.equal(d[0].n, 2);
});

test('weightOverview: latest, 7-day mean, change and pace', () => {
  const now = new Date('2026-12-01T12:00:00');
  const m = [];
  for (let i = 0; i < 30; i++) {
    const day = new Date(now); day.setDate(day.getDate() - 29 + i); day.setHours(7, 0, 0, 0);
    m.push(bw(85 - i * 0.1, day.toISOString()));
  }
  const w = weightOverview(m, { days: 30, now });
  assert.equal(w.latest.kg, m.at(-1).value);
  assert.equal(w.latest.ageDays, 0);
  assert.equal(w.series.length, 30);
  assert.ok(Math.abs(w.perWeek - -0.7) < 0.01, `pace ${w.perWeek}`);
  assert.ok(w.change < -2 && w.change > -3, `change ${w.change}`);
  assert.ok(Math.abs(w.avg7 - (m.at(-1).value + 0.3)) < 0.01);
  assert.equal(w.count, 30);
});

test('weightOverview without data', () => {
  const w = weightOverview([], { days: 90, now: new Date('2026-12-01') });
  assert.equal(w.latest, null);
  assert.equal(w.avg7, null);
  assert.equal(w.perWeek, null);
  assert.deepEqual(w.series, []);
});

test('nearestBodyWeight picks the weigh-in closest in time (before or after)', () => {
  const m = [bw(80, '2026-11-01T07:00:00'), bw(83, '2026-11-10T07:00:00')];
  assert.equal(nearestBodyWeight(m, '2026-11-08T12:00:00').kg, 83);
  assert.equal(nearestBodyWeight(m, '2026-11-03T12:00:00').kg, 80);
  assert.equal(nearestBodyWeight([], '2026-11-03'), null);
});

test('own max values: entered body weight wins, else the nearest weigh-in', () => {
  const measurements = [bw(80, '2026-11-01T07:00:00'), bw(90, '2026-11-20T07:00:00')];
  const settings = { manualMaxes: [
    { id: 'a', lift: 'pullup', weightKg: 20, reps: 1, date: '2026-11-18T12:00:00', bodyWeightKg: 85 },
    { id: 'b', lift: 'dip', weightKg: 10, reps: 1, date: '2026-11-18T12:00:00' }
  ] };
  const own = manualBest({ measurements, settings });
  assert.equal(own.pullup.e1rm, 105);
  assert.equal(own.pullup.bodyWeight, 85);
  assert.equal(own.dip.e1rm, 100, 'nearest weigh-in (20 Nov, 90 kg) is used');
});

test('key figure exercises can be swapped; invalid choices fall back to the default', () => {
  assert.deepEqual(figureSlots({}), { lower: 'squat', hinge: 'deadlift+trapBar', pull: 'pullup', push: 'bench', overhead: 'ohp' });
  const slots = figureSlots({ strengthSlots: { push: 'dip', pull: 'nonsense' } });
  assert.equal(slots.push, 'dip'); assert.equal(slots.pull, 'pullup');
  const figs = keyFigures(slots);
  assert.equal(figs.find((f) => f.id === 'relBench').label, 'Dips ÷ Körpergewicht');
  assert.match(figs.find((f) => f.id === 'pullPush').label, /Klimmzug ÷ Dips/);
  const data = { measurements: [bw(80, '2026-11-01T07:00:00')], activities: [], settings: { strengthSlots: { push: 'inclineBench' } },
    strength: [{ id: 'w', date: '2026-11-02T18:00:00', sets: [
      { exercise: 'Bankdrücken', setNumber: 1, reps: 1, weightKg: 100, completed: true },
      { exercise: 'Schrägbankdrücken', setNumber: 2, reps: 1, weightKg: 80, completed: true },
      { exercise: 'Klimmzug', setNumber: 3, reps: 1, weightKg: 0, completed: true }] }] };
  const sd = strengthDashboard(data, new Date('2026-11-05T12:00:00'));
  assert.equal(sd.figures.relBench.value, 1);
  assert.equal(sd.figures.pullPush.value, 1, 'pull 80 ÷ incline 80');
  assert.equal(strengthDashboard({ ...data, settings: {} }, new Date('2026-11-05T12:00:00')).figures.relBench.value, 1.25);
});
