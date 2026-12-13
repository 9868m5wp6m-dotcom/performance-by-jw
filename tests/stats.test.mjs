import test from 'node:test';
import assert from 'node:assert/strict';
import { corrPValue, effectiveN, bhQValues, lag1, relationships, MIN_PAIRS } from '../js/core/analytics/patterns.js';
import { latestRecovery } from '../js/ui/recoveryView.js';

test('p-values match the t distribution (reference: scipy)', () => {
  assert.ok(Math.abs(corrPValue(0.3, 30) - 0.1072) < 0.001);
  assert.ok(Math.abs(corrPValue(0.71, 8) - 0.0485) < 0.001);
  assert.ok(Math.abs(corrPValue(0.37, 30) - 0.0442) < 0.001);
  assert.equal(corrPValue(0.5, 2), 1);
});

test('effective n shrinks with day-to-day carry-over; BH q-values are monotone', () => {
  assert.equal(effectiveN(60, 0, 0.9), 60);
  assert.ok(effectiveN(60, 0.8, 0.8) < 15);
  const q = bhQValues([0.01, 0.04, 0.03, 0.5]);
  assert.deepEqual(q.map((v) => Math.round(v * 1000) / 1000), [0.04, 0.053, 0.053, 0.5]);
  assert.ok(lag1([1, 2, 3, 4, 5, 6, 7, 8]) > 0.5);
});

// Pure noise: the old rule (|r| ≥ 0,3 from 8 days) flagged many pairs; the new one should almost never confirm.
function noiseData(days, seed) {
  let x = seed; const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const now = new Date('2026-12-10T18:00:00');
  const measurements = []; const wellness = [];
  for (let d = days; d >= 1; d--) {
    const at = new Date(now); at.setDate(at.getDate() - d); at.setHours(7, 0, 0, 0);
    measurements.push({ kind: 'hrv', value: 60 + rnd() * 30, unit: 'ms', measuredAt: at.toISOString(), origin: 'whoop' });
    measurements.push({ kind: 'recoveryScore', value: 20 + rnd() * 70, unit: '%', measuredAt: at.toISOString(), origin: 'whoop' });
    measurements.push({ kind: 'sleepDuration', value: 6 + rnd() * 3, unit: 'h', measuredAt: at.toISOString(), origin: 'whoop' });
    wellness.push({ id: `w${d}`, date: at.toISOString(), fatigue: 1 + Math.floor(rnd() * 9), soreness: 3, motivation: 5, legFatigue: 4, upperBodyFatigue: 3, sleepQuality: 6, caffeineMg: Math.floor(rnd() * 300), studyStress: 1 + Math.floor(rnd() * 9) });
  }
  return { now, data: { measurements, wellness, swims: [], strength: [], races: [], meals: [], activities: [], plans: [], goals: [], vbt: [], settings: {} } };
}

test('noise: too few days → nothing shown; many days → (almost) nothing confirmed', () => {
  const short = noiseData(15, 7);
  const r1 = relationships(short.data, { now: short.now });
  assert.equal(r1.relevant.length, 0);
  assert.ok(r1.tooFew.every((x) => x.needed === MIN_PAIRS));
  let confirmed = 0; let tested = 0; let runsWithAny = 0;
  for (let s = 1; s <= 20; s++) { const n = noiseData(120, s * 101); const r = relationships(n.data, { now: n.now }); tested += r.tested; const c = r.findings.filter((f) => f.confirmed).length; confirmed += c; if (c) runsWithAny++; }
  assert.ok(tested > 0);
  // false-discovery control: on pure noise at most ~10 % of runs may show anything at all
  assert.ok(runsWithAny <= 4, `runs with a false confirmation: ${runsWithAny}/20 (${confirmed}/${tested} pairs)`);
});

test('latest recovery value with WHOOP bands', () => {
  const now = new Date('2026-12-10T09:00:00');
  assert.equal(latestRecovery([], now), null);
  const r = latestRecovery([{ kind: 'recoveryScore', value: 71, measuredAt: '2026-12-10T06:30:00' }, { kind: 'recoveryScore', value: 30, measuredAt: '2026-12-09T06:30:00' }], now);
  assert.equal(r.value, 71); assert.equal(r.band, 'good'); assert.equal(r.today, true);
  assert.equal(latestRecovery([{ kind: 'recoveryScore', value: 50, measuredAt: '2026-12-01T06:30:00' }], now), null);
  assert.equal(latestRecovery([{ kind: 'recoveryScore', value: 50, measuredAt: '2026-12-08T06:30:00' }], now).band, 'mid');
});
