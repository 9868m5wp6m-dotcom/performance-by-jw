// Zone recommendation, training load (TRIMP/monotony), HRV normal range, critical swim speed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zoneRecommendation, currentPhase, PHASE_DISTRIBUTION } from '../js/core/analytics/zonePlan.js';
import { trimpOf, loadSummary, hrvStatus } from '../js/core/analytics/load.js';
import { cssFrom, paceZones, cssFromRaces } from '../js/core/analytics/swimPace.js';

const now = new Date('2026-12-16T12:00:00'); // Wednesday
const swim = (day, low, mod, high) => ({ sport: 'swimming', start: `${day}T07:00:00`, end: `${day}T08:00:00`, zoneMinutes: [0, low / 2, low / 2, mod, high / 2, high / 2] });

test('phase from next competition and default distribution sums to 1', () => {
  for (const d of Object.values(PHASE_DISTRIBUTION)) assert.ok(Math.abs(d.low + d.moderate + d.high - 1) < 1e-9);
  assert.equal(currentPhase({ goals: [{ competitionDate: '2026-12-25T10:00:00' }] }, now).phase, 'taper');
  assert.equal(currentPhase({ goals: [{ competitionDate: '2027-01-20T10:00:00' }] }, now).phase, 'specific');
  assert.equal(currentPhase({ goals: [{ competitionDate: '2027-06-20T10:00:00' }] }, now).phase, 'foundation');
  assert.equal(currentPhase({}, now).source, 'default');
});

test('app recommendation: based on last 4 weeks, max +10 %, remaining minutes', () => {
  const acts = [];
  for (const wk of ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']) acts.push(swim(wk, 240, 30, 30)); // 300 min/week
  acts.push(swim('2026-12-14', 100, 10, 20));
  const rec = zoneRecommendation({ activities: acts, measurements: [], plans: [], goals: [{ competitionDate: '2027-06-01T10:00:00' }] }, now);
  assert.equal(rec.source, 'app'); assert.equal(rec.phase, 'foundation');
  const tot = rec.targets.low + rec.targets.moderate + rec.targets.high;
  assert.ok(tot <= 330 + 5 && tot >= 300, `total ${tot}`);
  assert.equal(rec.remaining.high, Math.max(0, rec.targets.high - 20));
  assert.ok(rec.today.title);
});

test('plan targets win over the app recommendation', () => {
  const plan = { name: 'P', status: 'active', startDate: '2026-12-14T00:00:00', endDate: '2026-12-20T23:00:00', sessions: [],
    periodization: [{ weekNumber: 1, startDate: '2026-12-14T00:00:00', endDate: '2026-12-20T00:00:00', phase: 'specific', zoneTargets: { low: 200, moderate: 20, high: 40 } }] };
  const rec = zoneRecommendation({ activities: [], measurements: [], plans: [plan], goals: [] }, now);
  assert.equal(rec.source, 'plan'); assert.deepEqual(rec.targets, { low: 200, moderate: 20, high: 40 });
});

test('Edwards TRIMP, load ratio and monotony', () => {
  assert.equal(trimpOf({ zoneMinutes: [10, 10, 20, 10, 5, 1] }), 10 + 40 + 30 + 20 + 5);
  const acts = [];
  for (let i = 0; i < 28; i++) { const d = new Date(now); d.setDate(d.getDate() - i); if (i % 2 === 0) acts.push({ start: d.toISOString(), zoneMinutes: [0, 0, 60, 0, 0, 0] }); }
  const l = loadSummary(acts, now);
  assert.ok(l.enough); assert.ok(l.ratio > 0.8 && l.ratio < 1.3, String(l.ratio));
  assert.ok(l.monotony > 0);
});

test('HRV normal range (7-day mean vs. 60 days)', () => {
  const m = [];
  for (let i = 1; i <= 40; i++) { const d = new Date(now); d.setDate(d.getDate() - i); m.push({ kind: 'hrv', value: 80 + (i % 5) - 2, measuredAt: d.toISOString() }); }
  assert.equal(hrvStatus(m, now).status, 'normal');
  const low = m.map((x, i) => (i < 7 ? { ...x, value: 60 } : x));
  assert.equal(hrvStatus(low, now).status, 'below');
  assert.equal(hrvStatus(m.slice(0, 10), now).enough, false);
});

test('critical swim speed and pace zones', () => {
  const c = cssFrom(138, 292); // 2:18 & 4:52
  assert.ok(Math.abs(c.pace100 - 77) < 0.01);
  assert.equal(paceZones(c.pace100).length, 5);
  assert.equal(cssFrom(138, 150), null);
  const r = cssFromRaces([{ event: '200 m Freistil', timeSeconds: 130, date: '2026-10-01' }, { event: '400 m Freistil', timeSeconds: 280, date: '2026-10-02' }], now);
  assert.equal(r.t400, 280);
});
