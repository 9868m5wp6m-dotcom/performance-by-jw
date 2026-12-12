// AI routine prompt and answer parsing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoutinePrompt, parseRoutineAnswer, strengthSummary } from '../js/core/routineAI.js';

const strength = [{ id: 'a', date: '2026-12-08T17:00:00Z', trainingDay: 'Beine', sets: [
  { exercise: 'Kniebeuge', reps: 5, weightKg: 100, completed: true }, { exercise: 'Kniebeuge', reps: 3, weightKg: 110, completed: true }, { exercise: 'Kniebeuge', reps: 5, weightKg: 60, completed: false, setType: 'warmup' }] }];

test('prompt contains goal, history and the strict JSON format', () => {
  const p = buildRoutinePrompt({ goal: 'Schnellkraft', days: '3', includeHistory: true }, { strength, routines: [] }, new Date('2026-12-12T12:00:00Z'));
  assert.match(p, /Ziel: Schnellkraft/);
  assert.match(p, /Kniebeuge: 2 Arbeitssätze, bester Satz 110 kg × 3/);
  assert.match(p, /AUSSCHLIESSLICH mit einem JSON-Objekt/);
  const c = buildRoutinePrompt({ mode: 'convert', program: 'Tag A: Bank 3x8 80kg', includeHistory: false }, { strength, routines: [] });
  assert.match(c, /Tag A: Bank 3x8 80kg/);
  assert.doesNotMatch(c, /letzten 8 Wochen/);
  assert.equal(strengthSummary(strength, 8, new Date('2027-03-01')).workouts, 0);
});

test('parses an AI answer with prose and code fence into valid routines', () => {
  const answer = 'Gern! Hier dein Programm:\n```json\n{"program":"Schwimmer-Kraft","notes":"Steigere um 2,5 kg.","routines":[{"name":"Tag A","restSeconds":120,"exercises":[{"name":"Kniebeuge","restSeconds":180,"sets":[{"type":"W","reps":5,"weightKg":"60"},{"type":"A","reps":5,"weightKg":102.3},{"type":"F","reps":8,"weightKg":null}]},{"name":"","sets":[{"reps":5}]}]},{"name":"Tag B","exercises":[{"name":"Klimmzug","sets":[{"reps":8}]}]}]}\n```\nViel Erfolg!';
  const r = parseRoutineAnswer(answer, [{ id: 'x' }], new Date('2026-12-12T12:00:00Z'));
  assert.equal(r.program, 'Schwimmer-Kraft');
  assert.equal(r.routines.length, 2);
  const a = r.routines[0];
  assert.equal(a.program, 'Schwimmer-Kraft'); assert.equal(a.order, 1);
  assert.deepEqual(a.exercises[0].sets, [{ type: 'warmup', reps: 5, weightKg: 60 }, { type: 'working', reps: 5, weightKg: 102.25 }, { type: 'failure', reps: 8, weightKg: null }]);
  assert.equal(a.exercises[0].restSeconds, 180);
  assert.equal(r.routines[1].restSeconds, 120, 'default rest');
  assert.equal(r.warnings.length, 1, 'nameless exercise reported');
});

test('rejects answers without usable JSON', () => {
  assert.throws(() => parseRoutineAnswer('Ich kann dir leider nicht helfen.'), /kein JSON/);
  assert.throws(() => parseRoutineAnswer('{"routines": [ {"name": "A"'), /kein JSON|fehlerhaft/);
  assert.throws(() => parseRoutineAnswer('{"program":"X","routines":[]}'), /keine Routinen/);
  assert.throws(() => parseRoutineAnswer('{"routines":[{"name":"A","exercises":[]}]}'), /mindestens eine Übung/);
});
