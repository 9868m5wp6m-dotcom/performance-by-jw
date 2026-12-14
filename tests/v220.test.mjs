import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTest, testSchedule } from '../js/core/analytics/diagnostics.js';
import { validateWellness, WELLNESS_FIELDS } from '../js/core/model.js';
import { formCurve, formState, adaptationAreas, plannedLoad } from '../js/core/analytics/adaptation.js';
import { PARAMETERS } from '../js/core/catalog.js';
import { addDays } from '../js/core/dates.js';

const now = new Date(2026, 11, 14, 9);

test('control set: all fields optional, derived values only from what was entered', () => {
  const full = evaluateTest('controlSet', { ctrl200Times: [150, 151, 149, 150], ctrlHrEnd: 172, ctrlHr60: 136, ctrlSpl: 16, ctrl50Times: [28.0, 28.4, 28.6, 29.0] });
  assert.equal(full.values.hrRecovery60, 36);
  assert.ok(Math.abs(full.values.ctrlPace100 - 75) < 0.01);
  assert.ok(full.values.ctrlSprintMean > 28 && full.values.ctrlSprintMean < 29);
  assert.ok(full.values.ctrlDropOff > 0);
  const timesOnly = evaluateTest('controlSet', { ctrl200Times: [150, 151, 149, 150] });
  assert.equal(timesOnly.values.hrRecovery60, undefined, 'no heart rate → no recovery value');
  for (const k of ['ctrlHrEnd', 'hrRecovery60', 'ctrlSpl', 'ctrlRpe', 'ctrlPace100', 'ctrlSprintMean', 'ctrlDropOff', 'complaintMax', 'complaintPain']) assert.ok(PARAMETERS[k], `catalog ${k}`);
});

test('control set is due every 28 days', () => {
  const t = (d) => [{ id: 't', protocol: 'controlSet', date: addDays(now, -d).toISOString(), inputs: {}, values: { ctrlPace100: 75 } }];
  assert.equal(testSchedule([], now).controlSet.never, true);
  assert.equal(testSchedule(t(29), now).controlSet.every, 28);
  assert.equal(testSchedule(t(29), now).controlSet.due, true);
  assert.equal(testSchedule(t(20), now).controlSet.due, false);
});

test('complaints: region + pain 1–10, each region once', () => {
  const ok = { date: now.toISOString() }; for (const f of WELLNESS_FIELDS) ok[f.key] = 5;
  assert.doesNotThrow(() => validateWellness({ ...ok, complaints: [] }));
  assert.doesNotThrow(() => validateWellness({ ...ok, complaints: [{ region: 'shoulderR', pain: 4 }] }));
  assert.throws(() => validateWellness({ ...ok, complaints: [{ region: 'shoulderR', pain: 11 }] }), /Schulter rechts/);
  assert.throws(() => validateWellness({ ...ok, complaints: [{ region: 'mars', pain: 3 }] }), /Körperstelle/);
  assert.throws(() => validateWellness({ ...ok, complaints: [{ region: 'kneeL', pain: 3 }, { region: 'kneeL', pain: 5 }] }), /nur einmal/);
});

const act = (d, z) => ({ id: `a${d}`, sport: 'Swimming', start: addDays(now, -d).toISOString(), end: new Date(addDays(now, -d).getTime() + 90 * 60000).toISOString(), zoneMinutes: z });

test('form curve: steady training builds fitness, a taper makes the athlete fresh on race day', () => {
  const activities = []; for (let d = 1; d <= 100; d++) if (d % 7 !== 0) activities.push(act(d, [0, 20, 40, 20, 8, 2]));
  const race = addDays(now, 14);
  const taper = { id: 'p', sessions: [] };
  for (let d = 1; d < 14; d++) taper.sessions.push({ id: `s${d}`, date: addDays(now, d).toISOString(), kind: 'swimming', status: 'scheduled', plannedDurationMinutes: d < 7 ? 60 : 30 });
  const c = formCurve({ activities, plans: [taper] }, { now, until: race, history: 60 });
  assert.ok(c.settled);
  assert.ok(c.today.ctl > 100, `fitness ${c.today.ctl}`);
  assert.ok(Math.abs(c.today.formPct) < 25, 'steady load → roughly balanced');
  assert.ok(c.end.projected && c.end.formPct > c.today.formPct, 'taper raises form');
  assert.ok(['fresh', 'veryFresh'].includes(formState(c.end.formPct).key), `race day ${c.end.formPct}`);
  assert.equal(c.plannedDays, 13);
  const noPlan = formCurve({ activities, plans: [] }, { now, until: race, history: 60 });
  assert.ok(noPlan.end.formPct > c.end.formPct, 'no plan = rest = fresher (optimistic)');
});

test('planned load uses zone targets, skipped sessions count zero', () => {
  assert.equal(plannedLoad({ zoneTargets: { low: 10, moderate: 10, high: 0 } }, {}), 45);
  assert.equal(plannedLoad({ status: 'skipped', plannedDurationMinutes: 60 }, { swim: 2 }), 0);
  assert.equal(plannedLoad({ kind: 'swimming', plannedDurationMinutes: 60 }, { swim: 2 }), 120);
});

test('adaptation areas: empty data gives empty texts, complaints show up in recovery', () => {
  const empty = adaptationAreas({}, now);
  assert.equal(empty.areas.length, 5);
  assert.ok(empty.areas.every((a) => a.status === null && a.empty));
  const w = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `w${d}`, date: addDays(now, -d).toISOString(), complaints: [{ region: 'shoulderR', pain: d === 3 ? 6 : 3 }] }));
  const r = adaptationAreas({ wellness: w }, now);
  const rec = r.areas.find((a) => a.id === 'recovery');
  assert.equal(rec.status, 'warn');
  assert.match(rec.metrics.at(-1).note, /Schulter rechts: 7 Tage, max\. 6\/10/);
});
