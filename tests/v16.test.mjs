// Strength key figures, zones, plan AI parsing, text import, readiness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyExercise, strengthDashboard, setE1RM, workloadRatio } from '../js/core/analytics/strength.js';
import { weeklyZones, intensityDistribution, zoneTargetCheck, planWeekFor } from '../js/core/analytics/zones.js';
import { parsePlanAnswer, buildPlanPrompt } from '../js/core/planAI.js';
import { parseWorkoutText, findDate } from '../js/core/import/text.js';
import { readiness } from '../js/core/analytics/readiness.js';

const now = new Date('2026-12-12T20:00:00');

test('exercise names are classified (German, English, Hevy)', () => {
  const cases = { 'Bench Press (Barbell)': 'bench', 'Bankdrücken': 'bench', 'Schrägbankdrücken': 'inclineBench', 'Squat (Barbell)': 'squat', 'Kniebeuge': 'squat', 'Front Squat': 'frontSquat',
    'Trap Bar Deadlift': 'trapBar', 'Kreuzheben': 'deadlift', 'Romanian Deadlift (Barbell)': 'rdl', 'Pull Up': 'pullup', 'Klimmzug (gewichtet)': 'pullup', 'Chin Up': 'pullup',
    'Lat Pulldown (Cable)': 'latPull', 'Bent Over Row (Barbell)': 'row', 'Overhead Press': 'ohp', 'Hip Thrust': 'hipThrust', 'Bulgarian Split Squat': 'lunge', 'Box Jump': 'jump', 'Face Pull': 'facePull', 'Foo': null };
  for (const [n, k] of Object.entries(cases)) assert.equal(classifyExercise(n), k, n);
});

test('relative strength, pull/push ratio and body-weight pull-ups', () => {
  const data = {
    measurements: [{ kind: 'bodyWeight', value: 80, measuredAt: '2026-12-01T07:00:00' }],
    strength: [{ id: 'a', date: '2026-12-05T17:00:00', trainingDay: 'A', sets: [
      { exercise: 'Kniebeuge', reps: 5, weightKg: 120, completed: true, setType: 'working' },
      { exercise: 'Kniebeuge', reps: 10, weightKg: 60, completed: false, setType: 'warmup' },
      { exercise: 'Bankdrücken', reps: 5, weightKg: 90, completed: true },
      { exercise: 'Klimmzug', reps: 5, weightKg: 20, completed: true }] }]
  };
  assert.equal(setE1RM({ reps: 1, weightKg: 100 }, 'bench', 80), 100);
  assert.equal(setE1RM({ reps: 15, weightKg: 100 }, 'bench', 80), null);
  const d = strengthDashboard(data, now);
  assert.equal(Math.round(d.figures.relSquat.value * 100) / 100, 1.75); // 120*(1+5/30)=140 / 80
  assert.equal(d.figures.relSquat.tier, 'stark');
  assert.equal(Math.round(d.figures.relPull.value * 100) / 100, 1.46); // (80+20)*1.1667=116.7 / 80
  assert.ok(Math.abs(d.figures.pullPush.value - 116.67 / 105) < 0.01);
  assert.equal(d.muscleGroups.find((g) => g.group === 'Quadrizeps').sets, 1, 'warm-up not counted');
  assert.equal(workloadRatio(data, now).acute, 0, 'workout is older than 7 days');
  assert.ok(workloadRatio(data, new Date('2026-12-06T20:00:00')).ratio > 3);
});

test('weekly zones, distribution and target check', () => {
  const acts = [
    { sport: 'swimming', start: '2026-12-08T07:00:00', end: '2026-12-08T08:30:00', strain: 12, zoneMinutes: [5, 20, 40, 10, 10, 5] },
    { sport: 'weightlifting', start: '2026-12-10T17:00:00', end: '2026-12-10T18:00:00', strain: 8, zoneMinutes: [10, 30, 15, 5, 0, 0] },
    { sport: 'swimming', start: '2026-12-01T07:00:00', end: '2026-12-01T08:00:00', strain: 10, zoneMinutes: [0, 10, 30, 5, 5, 0] }
  ];
  const w = weeklyZones(acts, { weeks: 2, endingAt: now });
  assert.equal(w.length, 2); assert.equal(w[1].partial, true);
  assert.deepEqual(w[1].bands, { low: 105, moderate: 15, high: 15 });
  assert.equal(weeklyZones(acts, { weeks: 1, endingAt: now, kind: 'swim' })[0].sessions, 1);
  const dist = intensityDistribution(w[1].zones);
  assert.ok(Math.abs(dist.pct.low - (105 / 135) * 100) < 0.01);
  const check = zoneTargetCheck(w[1], { low: 210, moderate: 30, high: 30 });
  assert.equal(check[0].percent, 50);
  const plans = [{ status: 'active', periodization: [{ startDate: '2026-12-07T00:00:00', endDate: '2026-12-13T00:00:00', zoneTargets: { low: 1, moderate: 2, high: 3 } }] }];
  assert.equal(planWeekFor(plans, now).week.zoneTargets.high, 3);
});

test('plan AI answer becomes a valid plan with zone targets; adapt keeps past sessions', () => {
  const answer = 'Hier:\n```json\n' + JSON.stringify({ name: 'DM-Plan', primaryGoal: '50 F', startDate: '2026-12-14', notes: 'Begründung',
    weeks: [{ week: 1, phase: 'development', focus: 'Aufbau', loadPercent: 100, zoneMinutes: { low: 360, moderate: 40, high: 35 }, sessions: [
      { day: 'Mo', time: '06:30', kind: 'swimming', title: 'GA + Sprints', durationMinutes: 90, meters: 4200, zone: 'Z2 + 8×25 Z5', zoneMinutes: { low: 70, moderate: 5, high: 8 } },
      { day: 'Di', kind: 'kraft', title: 'Kraft A', durationMinutes: 60, routine: 'Push' }, { day: 'Mi', kind: 'yoga', title: 'x' }] },
    { week: 2, phase: 'taper', focus: 'Taper', loadPercent: 70, zoneMinutes: { low: 200, moderate: 20, high: 30 }, sessions: [] }] }) + '\n```';
  const r = parsePlanAnswer(answer, { now });
  assert.equal(r.plan.periodization.length, 2);
  assert.deepEqual(r.plan.periodization[0].zoneTargets, { low: 360, moderate: 40, high: 35 });
  assert.equal(r.plan.sessions.length, 2);
  assert.equal(new Date(r.plan.sessions[0].date).getHours(), 6);
  assert.equal(r.plan.sessions[1].kind, 'strength'); assert.equal(r.plan.sessions[1].routineName, 'Push');
  assert.equal(r.warnings.length, 1);
  const base = { id: 'p1', name: 'Alt', status: 'active', startDate: '2026-11-30T00:00:00', endDate: '2026-12-20T00:00:00', sessions: [{ id: 'old', date: '2026-12-01T07:00:00', kind: 'swimming', title: 'Alt', plannedMeters: 0, plannedDurationMinutes: null, swimReps: [], strengthSets: [], status: 'completed' }], periodization: [{ weekNumber: 1, startDate: '2026-11-30T00:00:00', endDate: '2026-12-06T00:00:00', phase: 'foundation' }], weeklyFocus: [] };
  const a = parsePlanAnswer(answer, { base, now });
  assert.equal(a.plan.id, 'p1'); assert.equal(a.plan.status, 'active');
  assert.ok(a.plan.sessions.some((s) => s.id === 'old'));
  assert.equal(a.plan.periodization.length, 3);
  assert.throws(() => parsePlanAnswer('kein json'), /kein JSON/);
  const p = buildPlanPrompt({ mode: 'adapt', goal: 'DM', plan: base, includeHistory: true }, { activities: [], strength: [], swims: [], measurements: [], goals: [], routines: [{ name: 'Push' }], profile: { primarySport: 'Schwimmen' } }, now);
  assert.match(p, /Bestehender Plan/); assert.match(p, /zoneMinutes/); assert.match(p, /Routinen in der App: Push/);
});

test('text import: Hevy share text and free notes', () => {
  const hevy = parseWorkoutText('Push Day\nThursday, Dec 10, 2026 at 6:05pm\n\nBench Press (Barbell)\nSet 1: 60 kg x 10\nSet 2: 80 kg x 8\nSet 3: 80 kg x 7 [Failure]\n\nPull Up\nSet 1: 10 reps\nSet 2: +10 kg x 6\n\n@hevyapp\nhttps://hevy.com/workout/x');
  assert.equal(hevy.workout.trainingDay, 'Push Day');
  assert.equal(new Date(hevy.workout.date).getHours(), 18);
  assert.equal(hevy.workout.sets.length, 5);
  assert.equal(hevy.workout.sets[2].setType, 'failure'); assert.equal(hevy.workout.sets[2].rir, 0);
  assert.equal(hevy.workout.sets[4].weightKg, 10);
  const notes = parseWorkoutText('Beine 10.12.2026 17:30\nKniebeuge 3x5 100kg\nKniebeuge W 60x8\nRumänisches Kreuzheben: 80kg 3x8 RIR 2\nKlimmzug 3x8\nHip Thrust 100x10, 110x10');
  assert.equal(notes.workout.trainingDay, 'Beine');
  const sq = notes.workout.sets.filter((s) => s.exercise === 'Kniebeuge');
  assert.equal(sq.length, 4); assert.equal(sq[0].setType, 'warmup'); assert.equal(sq[0].completed, false);
  const rdl = notes.workout.sets.filter((s) => s.exercise.startsWith('Rumän'));
  assert.deepEqual(rdl.map((s) => [s.weightKg, s.reps, s.rir]), [[80, 8, 2], [80, 8, 2], [80, 8, 2]]);
  assert.deepEqual(notes.workout.sets.filter((s) => s.exercise === 'Klimmzug').map((s) => s.weightKg), [0, 0, 0]);
  assert.equal(parseWorkoutText('Bench\n135 lbs x 5').workout.sets[0].weightKg, 61.25);
  assert.equal(parseWorkoutText('nichts hier').recognised, false);
  assert.equal(findDate('am 3. Dezember 2026').getMonth(), 11);
});

test('readiness rules', () => {
  const m = [];
  for (let i = 1; i <= 10; i++) { m.push({ kind: 'hrv', value: 100, measuredAt: new Date(2026, 11, 12 - i, 7).toISOString() }); m.push({ kind: 'restingHeartRate', value: 50, measuredAt: new Date(2026, 11, 12 - i, 7).toISOString() }); }
  const good = readiness({ measurements: [...m, { kind: 'recoveryScore', value: 80, measuredAt: '2026-12-12T07:00:00' }, { kind: 'hrv', value: 110, measuredAt: '2026-12-12T07:00:00' }] }, now);
  assert.equal(good.level, 'high');
  const bad = readiness({ measurements: [...m, { kind: 'recoveryScore', value: 30, measuredAt: '2026-12-12T07:00:00' }, { kind: 'hrv', value: 75, measuredAt: '2026-12-12T07:00:00' }, { kind: 'restingHeartRate', value: 57, measuredAt: '2026-12-12T07:00:00' }] }, now);
  assert.equal(bad.level, 'low'); assert.equal(bad.reasons.length, 3);
  assert.equal(readiness({ measurements: [] }, now).level, null);
});

test('Hevy share text (German, RPE, warm-up, failure, cardio)', () => {
  const txt = `Training 3\nSamstag, 12. Dez. 2026 um 18:41\n\nRudermaschine\nSet 1: 0.4 km - 1min 30s\n\nKlimmzug (Gewichtet)\nSet 1: 0 kg x 8 [Aufwärmen]\nSet 2: 20 kg x 5 @ 7 rpe\nSet 3: 20 kg x 5 @ 7.5 rpe\n\nKlimmzug im weiten Griff\nSet 1: 10 wiederholungen\n\nWadenheben stehend (Maschine)\nSet 1: 162 kg x 25 [Muskelversagen]\n\n@hevyapp\nhttps://hevy.com/workout/abc`;
  const r = parseWorkoutText(txt);
  assert.equal(r.workout.trainingDay, 'Training 3');
  assert.equal(r.workout.date.slice(0, 10), '2026-12-12');
  const pull = r.workout.sets.filter((s) => s.exercise === 'Klimmzug (Gewichtet)');
  assert.deepEqual(pull.map((s) => [s.weightKg, s.reps, s.setType, s.rir]), [[0, 8, 'warmup', null], [20, 5, 'working', 3], [20, 5, 'working', 3]]);
  assert.equal(r.workout.sets.find((s) => s.exercise === 'Klimmzug im weiten Griff').reps, 10);
  assert.equal(r.workout.sets.find((s) => s.exercise.startsWith('Wadenheben')).setType, 'failure');
  assert.match(r.workout.notes, /Rudermaschine: 0\.4 km - 1min 30s/);
  assert.equal(r.workout.sets.length, 5);
});

test('v1.7: own max values stay separate, periods, cardio & endurance zones, plan AI cardio', () => {
  const now = new Date('2026-12-12T12:00:00');
  const data = {
    measurements: [{ kind: 'bodyWeight', value: 80, measuredAt: '2026-12-01T07:00:00' }],
    strength: [
      { id: 'a', date: '2026-12-05T17:00:00', sets: [{ exercise: 'Kniebeuge', reps: 5, weightKg: 120, completed: true }, { exercise: 'Klimmzüge', reps: 5, weightKg: 10, completed: true }] },
      { id: 'b', date: '2026-07-01T17:00:00', sets: [{ exercise: 'Kniebeuge', reps: 1, weightKg: 150, completed: true }] }],
    settings: { manualMaxes: [{ id: 'm', lift: 'squat', weightKg: 155, reps: 1, date: '2026-11-01T12:00:00' }, { id: 'bad', lift: 'nope', weightKg: 1, reps: 1, date: '2026-11-01' }] }
  };
  const d = strengthDashboard(data, now, { days: 30 });
  const sq = d.lifts.find((l) => l.key === 'squat');
  assert.equal(Math.round(sq.period.e1rm), 140, 'period = training only');
  assert.equal(sq.all.e1rm, 150, 'all-time from older training');
  assert.equal(sq.own.e1rm, 155, 'own value separate');
  assert.equal(d.manualEntries.length, 1, 'invalid entry ignored');
  assert.ok(d.figures.relPull, 'Klimmzüge (plural) recognised');
  assert.equal(Math.round(d.figuresOwn.relSquat.value * 100) / 100, 1.94);
  const acts = [
    { sport: 'swimming', start: '2026-12-08T07:00:00', end: '2026-12-08T08:00:00', zoneMinutes: [0, 20, 30, 5, 5, 0] },
    { sport: 'cycling', start: '2026-12-09T17:00:00', end: '2026-12-09T17:45:00', zoneMinutes: [0, 10, 30, 0, 5, 0] },
    { sport: 'weightlifting', start: '2026-12-10T17:00:00', end: '2026-12-10T18:00:00', zoneMinutes: [10, 30, 15, 5, 0, 0] },
    { sport: 'walking', start: '2026-12-10T12:00:00', end: '2026-12-10T13:00:00', zoneMinutes: [30, 30, 0, 0, 0, 0] }];
  const e = weeklyZones(acts, { weeks: 1, endingAt: now, kind: 'endurance' })[0];
  assert.equal(e.sessions, 2); assert.equal(e.bands.low, 90); assert.equal(e.bands.high, 10);
  assert.equal(weeklyZones(acts, { weeks: 1, endingAt: now, kind: 'cardio' })[0].sessions, 1);
  const ans = JSON.stringify({ name: 'P', startDate: '2026-12-14', weeks: [{ week: 1, phase: 'development', zoneMinutes: { low: 300, moderate: 30, high: 30 }, zoneMinutesBySport: { swimming: { low: 200, moderate: 20, high: 25 }, cardio: { low: 100, moderate: 10, high: 5 } }, strengthFocus: 'Maximalkraft 3×5 @ 85 %',
    sessions: [{ day: 'Di', kind: 'Rad', title: 'Ergo GA1', durationMinutes: 45, zoneMinutes: { low: 40, moderate: 0, high: 5 } }] }] });
  const r = parsePlanAnswer(ans, { now });
  assert.equal(r.plan.sessions[0].kind, 'cardio');
  assert.equal(r.plan.periodization[0].strengthFocus, 'Maximalkraft 3×5 @ 85 %');
  assert.equal(r.plan.periodization[0].zoneTargetsBySport.cardio.low, 100);
  const prompt = buildPlanPrompt({ cardioDays: '2' }, { ...data, activities: acts, plans: [], goals: [], routines: [], swims: [] }, now);
  assert.match(prompt, /Rad\/Ergo\/Lauf/); assert.match(prompt, /eigener Maximalwert 155/); assert.match(prompt, /AKTIVES AUSDAUERTRAINING/);
});
