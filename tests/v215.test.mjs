import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSwimSession, validatePlan } from '../js/core/model.js';
import { landFactor, weekTargets, sessionSprintMeters, weightedEnduranceWeeks, periodizationStatus, currentPeriodWeek, scaleTargets } from '../js/core/analytics/periodTargets.js';
import { zoneRecommendation } from '../js/core/analytics/zonePlan.js';
import { parseMinutes } from '../js/ui/pages/plans.js';

const empty = () => ({ measurements: [], wellness: [], swims: [], strength: [], races: [], meals: [], activities: [], plans: [], goals: [], vbt: [], settings: {} });
const act = (id, sport, start, zones) => ({ id, sport, start, end: new Date(new Date(start).getTime() + 3600_000).toISOString(), strain: 10, zoneMinutes: zones });
const swim = (extra) => ({ date: '2026-12-08T18:00:00', courseMeters: 25, title: 'Trainer', reps: [], ...extra });

test('land factor: default 0.8, own value within 0.3–1', () => {
  assert.equal(landFactor(empty()), 0.8);
  assert.equal(landFactor({ settings: { landFactor: 0.6 } }), 0.6);
  assert.equal(landFactor({ settings: { landFactor: 2 } }), 0.8);
});

test('sprint meters: own field wins, else completed sprint reps; planned counts 0; validation', () => {
  assert.equal(sessionSprintMeters(swim({ sprintMeters: 400 })), 400);
  assert.equal(sessionSprintMeters(swim({ reps: [{ distanceMeters: 50, intensity: 'sprint', completed: true }, { distanceMeters: 50, intensity: 'sprint', completed: false }, { distanceMeters: 200, intensity: 'aerobic1', completed: true }] })), 50);
  assert.equal(sessionSprintMeters(swim({ sprintMeters: 400, planned: true })), 0);
  validateSwimSession(swim({ sprintMeters: 400 }));
  assert.throws(() => validateSwimSession(swim({ sprintMeters: -5 })), /Sprintmeter/);
  assert.throws(() => validateSwimSession(swim({ sprintMeters: 12.5 })), /Sprintmeter/);
});

test('weighted weeks: water counts fully, land × factor; Z1–3 aerobic, Z4–5 anaerobic', () => {
  const now = new Date('2026-12-10T12:00:00'); // Thursday
  const acts = [act('a', 'Swimming', '2026-12-08T18:00:00', [5, 10, 20, 10, 5, 2]), act('b', 'Cycling', '2026-12-09T18:00:00', [0, 10, 30, 10, 10, 0])];
  const [w] = weightedEnduranceWeeks(acts, { weeks: 1, endingAt: now, factor: 0.8 });
  assert.equal(w.aerobic, 40 + 50 * 0.8);
  assert.ok(Math.abs(w.anaerobic - (7 + 10 * 0.8)) < 1e-9);
  assert.equal(w.land.aerobic, 50);
});

test('week targets: own targets, else derived from AI zone targets', () => {
  assert.deepEqual(weekTargets({ targets: { aerobicMin: 300, anaerobicMin: 40, sprintMeters: null } }), { aerobicMin: 300, anaerobicMin: 40, sprintMeters: null, source: 'own' });
  assert.deepEqual(weekTargets({ zoneTargets: { low: 200, moderate: 30, high: 25 } }), { aerobicMin: 230, anaerobicMin: 25, sprintMeters: null, source: 'zones' });
  assert.equal(weekTargets({}), null);
});

test('scaling a normal week: load for aerobic; taper keeps anaerobic and sprint', () => {
  const base = { aerobicMin: 360, anaerobicMin: 40, sprintMeters: 600 };
  assert.deepEqual(scaleTargets(base, { phase: 'recovery', targetLoadPercent: 65 }), { aerobicMin: 235, anaerobicMin: 25, sprintMeters: 400 });
  assert.deepEqual(scaleTargets(base, { phase: 'taper', targetLoadPercent: 60 }), { aerobicMin: 215, anaerobicMin: 40, sprintMeters: 600 });
  assert.equal(scaleTargets({}, { phase: 'taper', targetLoadPercent: 60 }), null);
});

test('plan status and recommendation use own targets and the land factor', () => {
  const now = new Date('2026-12-10T12:00:00');
  const d = empty();
  d.settings.landFactor = 0.5;
  d.activities = [act('a', 'Swimming', '2026-12-08T18:00:00', [0, 0, 60, 0, 0, 0]), act('b', 'Cycling', '2026-12-09T18:00:00', [0, 0, 40, 0, 20, 0])];
  d.swims = [swim({ sprintMeters: 300 })];
  const weeks = [
    { weekNumber: 1, startDate: '2026-12-07T00:00:00', endDate: '2026-12-13T00:00:00', phase: 'development', phaseTitle: 'Aufbau', targetLoadPercent: 100, targets: { aerobicMin: 300, anaerobicMin: 40, sprintMeters: 600 } },
    { weekNumber: 2, startDate: '2026-12-14T00:00:00', endDate: '2026-12-20T00:00:00', phase: 'development', phaseTitle: 'Aufbau', targetLoadPercent: 100, targets: null }
  ];
  d.plans = [{ id: 'p', name: 'Winter', status: 'active', startDate: '2026-12-07T00:00:00', endDate: '2026-12-20T23:00:00', sessions: [], periodization: weeks }];
  validatePlan(structuredClone(d.plans[0]));
  const st = periodizationStatus(d.plans[0], d, now);
  assert.deepEqual([st.rows[0].actual.aerobicMin, st.rows[0].actual.anaerobicMin, st.rows[0].actual.sprintMeters], [80, 10, 300]);
  assert.equal(st.rows[1].actual, null);
  const cur = currentPeriodWeek(d, now);
  assert.equal(cur.week.weekNumber, 1); assert.equal(cur.targets.aerobicMin, 300);
  const rec = zoneRecommendation(d, now);
  assert.equal(rec.source, 'plan');
  assert.equal(rec.targets.low + rec.targets.moderate, 300); assert.equal(rec.targets.high, 40);
  assert.equal(rec.done.low + rec.done.moderate, 80);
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
