// Live strength session helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSession, newExercise, newSet, previousSets, knownExercises, recentTemplates, sessionFromWorkout, sessionStats, sessionToWorkout, formatClock } from '../js/core/live.js';
import { validateStrengthWorkout } from '../js/core/model.js';

const set = (exercise, weightKg, reps, completed = true) => ({ id: `${exercise}${weightKg}${reps}`, exercise, setNumber: 1, reps, weightKg, rir: null, completed });
const history = [
  { id: 'a', date: '2026-12-01T17:00:00.000Z', trainingDay: 'Unterkörper', sets: [set('Kniebeuge', 100, 5), set('Kniebeuge', 100, 5), set('Kniebeuge', 105, 3, false), set('Ausfallschritt', 20, 10)] },
  { id: 'b', date: '2026-12-08T17:00:00.000Z', trainingDay: 'Unterkörper', sets: [set('Kniebeuge', 102.5, 5), set('Kniebeuge', 102.5, 4)] },
  { id: 'c', date: '2026-12-05T17:00:00.000Z', trainingDay: 'Oberkörper', sets: [set('Bankdrücken', 80, 6)] }
];

test('previous sets come from the latest earlier workout with that exercise, completed only', () => {
  assert.deepEqual(previousSets(history, 'kniebeuge', '2026-12-10T00:00:00Z').map((s) => [s.weightKg, s.reps]), [[102.5, 5], [102.5, 4]]);
  assert.deepEqual(previousSets(history, 'Kniebeuge', '2026-12-05T00:00:00Z').map((s) => [s.weightKg, s.reps]), [[100, 5], [100, 5]]);
  assert.deepEqual(previousSets(history, 'Kreuzheben'), []);
});

test('known exercises sorted by frequency, templates are distinct training days', () => {
  assert.equal(knownExercises(history)[0], 'Kniebeuge');
  assert.deepEqual(recentTemplates(history).map((w) => w.id), ['b', 'c']);
});

test('repeating a workout keeps exercises and set count as open targets', () => {
  const s = sessionFromWorkout(history[0]);
  assert.equal(s.name, 'Unterkörper');
  assert.deepEqual(s.exercises.map((e) => [e.name, e.sets.length]), [['Kniebeuge', 3], ['Ausfallschritt', 1]]);
  assert.ok(s.exercises.every((e) => e.sets.every((x) => !x.done)));
});

test('finishing stores only ticked sets with reps, numbered per exercise, as a valid workout', () => {
  const s = newSession({ name: ' Push ' }, new Date('2026-12-12T17:00:00Z'));
  s.exercises.push(newExercise('Bankdrücken', [{ ...newSet({ weightKg: 80, reps: 6 }), done: true }, { ...newSet({ weightKg: 80, reps: 5 }), done: true }, newSet({ weightKg: 80, reps: 5 })]));
  s.exercises.push(newExercise('Dips', [{ ...newSet({ weightKg: null, reps: 10 }), done: true }, { ...newSet({ weightKg: 10, reps: null }), done: true }]));
  assert.deepEqual(sessionStats(s), { done: 4, open: 1, volume: 80 * 6 + 80 * 5 });
  const w = sessionToWorkout(s, new Date('2026-12-12T17:52:20Z'));
  assert.equal(w.trainingDay, 'Push');
  assert.equal(w.durationMinutes, 52);
  assert.deepEqual(w.sets.map((x) => [x.exercise, x.setNumber, x.weightKg, x.reps]), [['Bankdrücken', 1, 80, 6], ['Bankdrücken', 2, 80, 5], ['Dips', 1, 0, 10]]);
  assert.ok(w.sets.every((x) => x.completed));
  validateStrengthWorkout(w);
});

test('clock formatting', () => {
  assert.equal(formatClock(65), '1:05');
  assert.equal(formatClock(3725), '1:02:05');
  assert.equal(formatClock(-3), '0:00');
});

import { sessionFromRoutine, routineExercisesFromWorkout, routinePrograms } from '../js/core/live.js';
import { validateRoutine, validateActivity } from '../js/core/model.js';

test('routine: from workout, validation, session targets', () => {
  const ex = routineExercisesFromWorkout(history[0]);
  assert.deepEqual(ex.map((e) => [e.name, e.sets.length]), [['Kniebeuge', 2], ['Ausfallschritt', 1]], 'only completed sets');
  const r = { id: 'r1', name: 'Beine', program: 'PPL', restSeconds: 150, exercises: ex };
  validateRoutine(r);
  assert.throws(() => validateRoutine({ ...r, exercises: [] }));
  const s = sessionFromRoutine(r);
  assert.equal(s.routineID, 'r1'); assert.equal(s.restSeconds, 150);
  assert.deepEqual(s.exercises[0].sets[0].target, { reps: 5, weightKg: 100 });
  assert.equal(s.exercises[0].sets[0].reps, null, 'targets are suggestions, not values');
  s.exercises[0].sets[0] = { ...s.exercises[0].sets[0], reps: 5, weightKg: 100, done: true };
  const w = sessionToWorkout(s);
  assert.equal(w.routineID, 'r1'); assert.equal(w.programName, 'PPL');
});

test('routine programs mark the next routine in rotation', () => {
  const routines = [{ id: 'p', name: 'Push', program: 'PPL', order: 0, exercises: [] }, { id: 'q', name: 'Pull', program: 'PPL', order: 1, exercises: [] }, { id: 'l', name: 'Beine', program: 'PPL', order: 2, exercises: [] }, { id: 'x', name: 'Mobility', order: 3, exercises: [] }];
  const none = routinePrograms(routines, []);
  assert.equal(none[0].nextID, 'p');
  assert.equal(none[1].name, 'Ohne Programm'); assert.equal(none[1].nextID, null);
  const done = routinePrograms(routines, [{ date: '2026-12-01T10:00:00Z', routineID: 'p', sets: [] }, { date: '2026-12-03T10:00:00Z', routineID: 'l', sets: [] }]);
  assert.equal(done[0].nextID, 'p', 'after the last routine the program starts again');
  assert.ok(done[0].routines.find((r) => r.id === 'l').lastDoneAt);
});

test('activity validation', () => {
  validateActivity({ origin: 'whoop', externalID: 'whoop:workout:1', start: '2026-12-01T10:00:00Z', end: '2026-12-01T11:00:00Z', averageHeartRate: 120, maxHeartRate: 170, strain: 9 });
  assert.throws(() => validateActivity({ origin: 'whoop', externalID: 'x', start: '2026-12-01T11:00:00Z', end: '2026-12-01T10:00:00Z' }));
});

import { typeIndex, restFor } from '../js/core/live.js';

test('set types: warm-ups are stored but never count as working sets; failure means RIR 0', () => {
  const s = newSession({ name: 'Beine', restSeconds: 120 });
  s.exercises.push(newExercise('Kniebeuge', [
    { ...newSet({ weightKg: 60, reps: 5 }, null, 'warmup'), done: true },
    { ...newSet({ weightKg: 100, reps: 5 }), done: true },
    { ...newSet({ weightKg: 100, reps: 7 }, null, 'failure'), done: true }
  ], 180));
  assert.equal(restFor(s, s.exercises[0]), 180);
  assert.equal(restFor(s, newExercise('X')), 120);
  assert.deepEqual(s.exercises[0].sets.map((_, i) => typeIndex(s.exercises[0].sets, i)), [0, 0, 1]);
  assert.deepEqual(sessionStats(s), { done: 2, open: 0, volume: 1200 });
  const w = sessionToWorkout(s);
  assert.deepEqual(w.sets.map((x) => [x.setType, x.completed, x.rir]), [['warmup', false, null], ['working', true, null], ['failure', true, 0]]);
  validateStrengthWorkout(w);
  // previous: working and warm-up sets are looked up separately
  const hist = [{ ...w, id: 'w', date: '2026-12-01T10:00:00Z' }];
  assert.deepEqual(previousSets(hist, 'Kniebeuge', '2026-12-02T00:00:00Z').map((x) => x.reps), [5, 7]);
  assert.deepEqual(previousSets(hist, 'Kniebeuge', '2026-12-02T00:00:00Z', 'warmup').map((x) => x.weightKg), [60]);
  const again = sessionFromWorkout(hist[0]);
  assert.deepEqual(again.exercises[0].sets.map((x) => x.type), ['warmup', 'working', 'failure']);
});
