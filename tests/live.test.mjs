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
