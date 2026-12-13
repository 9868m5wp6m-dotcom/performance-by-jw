// Weekly report for an external AI coach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAIReport, buildRawExport, buildProjectInstructions, buildReminderICS, reportDue, lastDueAt, aiCoachSettings } from '../js/core/aiReport.js';

const now = new Date('2026-12-12T20:00:00'); // Saturday
const m = (kind, value, at) => ({ id: `${kind}${at}`, kind, value, unit: '', measuredAt: new Date(at).toISOString(), origin: 'whoop', isEstimate: false });
const data = {
  measurements: [m('recoveryScore', 80, '2026-12-11T07:00'), m('recoveryScore', 60, '2026-12-12T07:00'), m('recoveryScore', 50, '2026-11-20T07:00'),
    m('hrv', 90, '2026-12-12T07:00'), m('bodyWeight', 80.4, '2026-12-10T07:00'), m('bodyWeight', 80.0, '2026-12-10T19:00'), m('bodyFatPercent', 12.3, '2026-12-10T07:00')],
  strength: [{ id: 's1', date: '2026-12-10T17:00:00', trainingDay: 'Push', programName: 'PPL', durationMinutes: 60, notes: 'Live-Training · 60 min', sets: [
    { exercise: 'Bankdrücken', setNumber: 1, reps: 10, weightKg: 40, completed: false, setType: 'warmup' },
    { exercise: 'Bankdrücken', setNumber: 2, reps: 6, weightKg: 80, completed: true, rir: 2, setType: 'working' },
    { exercise: 'Bankdrücken', setNumber: 3, reps: 8, weightKg: 70, completed: true, rir: 0, setType: 'failure' }] },
  { id: 's0', date: '2026-11-25T17:00:00', trainingDay: 'Push', sets: [{ exercise: 'Bankdrücken', setNumber: 1, reps: 6, weightKg: 75, completed: true }] }],
  swims: [{ id: 'w1', date: '2026-12-11T07:00:00', title: 'Sprint', courseMeters: 25, planned: false, rpe: 7, reps: [
    { distanceMeters: 400, stroke: 'freestyle', intensity: 'aerobic1', completed: true, restSeconds: 0 },
    { distanceMeters: 50, stroke: 'freestyle', intensity: 'sprint', completed: true, actualSeconds: 25.4, targetSeconds: 25, restSeconds: 60 },
    { distanceMeters: 50, stroke: 'freestyle', intensity: 'sprint', completed: true, actualSeconds: 25.1, restSeconds: 60 }] }],
  meals: [{ date: '2026-12-10T12:00:00', name: 'Reis', calories: 900, proteinGrams: 50, carbohydrateGrams: 120, fatGrams: 20 }],
  wellness: [{ date: '2026-12-12T08:00:00', fatigue: 4, soreness: 6, motivation: 8, legFatigue: 3, upperBodyFatigue: 6, sleepQuality: 7 }],
  races: [], goals: [{ competitionName: 'DM', event: '50 m Freistil', course: '50m', targetSeconds: 23.9, competitionDate: '2027-06-01T10:00:00' }],
  activities: [{ id: 'whoop-1', origin: 'whoop', sport: 'weightlifting', start: '2026-12-10T16:55:00', end: '2026-12-10T18:00:00', strain: 9.5, averageHeartRate: 118, maxHeartRate: 165 },
    { id: 'whoop-2', origin: 'whoop', sport: 'running', start: '2026-12-09T08:00:00', end: '2026-12-09T08:40:00', strain: 7, averageHeartRate: 140, maxHeartRate: 170 }]
};

test('report contains goal, daily table, averages, sets with types and WHOOP data', () => {
  const r = buildAIReport(data, { now, goal: '50 Freistil unter 24', question: 'Schulter zwickt', profile: { primarySport: 'Schwimmen' }, targets: { calories: 3000, proteinGrams: 160, carbohydrateGrams: 380, fatGrams: 80 } });
  const t = r.text;
  assert.match(t, /Mein Ziel: 50 Freistil unter 24/);
  assert.match(t, /Diesmal besonders wichtig:\*\* Schulter zwickt/);
  assert.match(t, /Wettkampfziel: DM, .*Zielzeit 23,90/);
  assert.match(t, /\| Sa 12\.12\. \| 60 \| 90 \|/, 'daily row with recovery and HRV');
  assert.match(t, /\| Mi 09\.12\. \|.*Laufen \(WHOOP\)/);
  assert.match(t, /\| Recovery Score \(%\) \| 70 \| 50 \| \+20 \| 2\/7 \|/);
  assert.match(t, /\| Körpergewicht \(kg\) \| 80,2 \|/, 'daily mean of two weigh-ins');
  assert.match(t, /Bankdrücken: W 40×10 · 80×6 @RIR 2 · F 70×8/);
  assert.match(t, /WHOOP: Ø 118 \/ max 165 bpm, Strain 9,5/);
  assert.match(t, /2 Arbeitssätze, 1\.040 kg Volumen/);
  assert.doesNotMatch(t, /Notiz: Live-Training/);
  assert.match(t, /\| Bankdrücken \| 80×6 @RIR 2 \| 96,0 \| 90,0 \| \+6,0 \| 2 \|/, 'e1RM progress vs baseline');
  assert.match(t, /Zeiten 50 m Freistil \(Sprint\): 25,40 \/ 25,10 \(Ziel 25,00\)/);
  assert.match(t, /Intensitäten: GA1 400 m, Sprint 100 m/);
  assert.match(t, /Weitere WHOOP-Workouts[\s\S]*Laufen/);
  assert.match(t, /Körperfett \| 12,3/);
  assert.match(t, /Muskelkater/);
  assert.equal(r.stats.strength, 1); assert.equal(r.stats.activities, 2);
  assert.match(r.filename, /^performance-bericht_2026-12-06_2026-12-12\.txt$/);
});

test('sections can be excluded', () => {
  const t = buildAIReport(data, { now, sections: { training: false, recovery: true, nutrition: false, body: false, races: false } }).text;
  assert.doesNotMatch(t, /Bankdrücken|Körpergewicht|Gegessen|Wettkampfziel|Körperfett/);
  assert.match(t, /Recovery Score/);
  // the raw export is always complete (every collected number), regardless of the report sections
  const raw = JSON.parse(buildRawExport(data, { now, sections: { training: false, recovery: true, nutrition: false, body: false, races: false } }).json);
  assert.ok(raw.strength.length); assert.ok(Array.isArray(raw.meals));
  const full = JSON.parse(buildRawExport(data, { now }).json);
  assert.equal(full.strength[0].sets[0].setTypeLabel, 'Aufwärmsatz');
  assert.ok(full.wearableWorkouts.some((w) => w.sportLabel === 'Laufen'));
});

test('demo data is labelled', () => {
  assert.match(buildAIReport(data, { now, demo: true }).text, /Demo-Beispieldaten/);
});

test('project instructions include goal and competition', () => {
  const t = buildProjectInstructions({ goal: 'Schneller werden', profile: { primarySport: 'Schwimmen', primaryEvent: '50 m Freistil' }, goals: data.goals, now });
  assert.match(t, /## Mein Ziel\nSchneller werden/);
  assert.match(t, /Wettkampfziel: DM am 01\.06\.2027/);
  assert.match(t, /Erfinde keine Werte/);
});

test('reminder due logic and calendar file', () => {
  assert.equal(reportDue(null, now), false, 'not before setup');
  const s = { weekday: 0, time: '19:00', reminder: true, lastReportAt: null };
  assert.equal(lastDueAt(aiCoachSettings(s), now).toISOString(), new Date('2026-12-06T19:00:00').toISOString());
  assert.equal(reportDue(s, now), true);
  assert.equal(reportDue({ ...s, lastReportAt: '2026-12-07T10:00:00' }, now), false);
  assert.equal(reportDue({ ...s, lastReportAt: '2026-12-07T10:00:00' }, new Date('2026-12-13T19:30:00')), true);
  assert.equal(reportDue({ ...s, reminder: false }, now), false);
  assert.equal(reportDue({ ...s, weekday: 6, time: '21:00', lastReportAt: '2026-12-06T20:00:00' }, now), false, 'today but before time → last week counts');
  const ics = buildReminderICS({ weekday: 0, time: '19:00', url: 'https://x/#/coach/ai', now });
  assert.match(ics, /DTSTART:20261213T190000/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=SU/);
  assert.match(ics, /BEGIN:VALARM/);
});
