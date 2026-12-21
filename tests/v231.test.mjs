// v2.31: Eine Wochenübersicht im Training. Die Fälle, die am Montag für Verwirrung gesorgt haben:
// Sonntagstraining gehört in die abgelaufene Woche, und Sprintmeter müssen im Bericht auftauchen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { periodWeekAt, currentPeriodWeek, sprintMetersByWeek } from '../js/core/analytics/periodTargets.js';
import { buildAIReport } from '../js/core/aiReport.js';
import { startOfWeek, dayKey, addDays } from '../js/core/dates.js';

const base = () => ({ measurements: [], wellness: [], swims: [], strength: [], races: [], meals: [], activities: [], plans: [], goals: [], vbt: [], importQueue: [], externalRecords: [], routines: [], supplementIntakes: [], settings: {} });
const sunday = new Date(2026, 11, 20, 18, 0); // Sonntag
const monday = new Date(2026, 11, 21, 9, 0); // Montag darauf
const swim = (over = {}) => ({ id: 's1', date: sunday.toISOString(), title: 'Sprintserie', courseMeters: 25, planned: false, sprintMeters: 60,
  reps: [{ id: 'r1', distanceMeters: 3400, completed: true, intensity: 'aerobic1', restSeconds: 20, stroke: 'freestyle' }], ...over });

test('Sonntagstraining liegt in der Woche davor, nicht in der neuen', () => {
  const weeks = sprintMetersByWeek([swim()]);
  assert.equal(dayKey(startOfWeek(sunday)), '2026-12-14');
  assert.equal(weeks.get('2026-12-14'), 60, 'die 60 Sprintmeter gehören in die Woche ab 14.12.');
  assert.equal(weeks.get(dayKey(startOfWeek(monday))), undefined, 'die neue Woche startet leer – genau das war der Stolperstein');
});

test('periodWeekAt liefert die Ziele einer vergangenen Woche', () => {
  const plan = { id: 'p1', name: 'Saison', status: 'active', startDate: '2026-12-07', endDate: '2027-02-28', sessions: [],
    periodization: [
      { startDate: '2026-12-14', endDate: '2026-12-20', phaseTitle: 'Aufbau', targets: { aerobicMin: 200, anaerobicMin: 40, sprintMeters: 400, strengthSets: 45 } },
      { startDate: '2026-12-21', endDate: '2026-12-27', phaseTitle: 'Aufbau', targets: { aerobicMin: 200, anaerobicMin: 40, sprintMeters: 400, strengthSets: 45 } }
    ] };
  const data = { ...base(), plans: [plan], swims: [swim()] };
  const lastWeek = periodWeekAt(data, addDays(startOfWeek(monday), -7), monday);
  assert.ok(lastWeek, 'die vergangene Woche wird gefunden');
  assert.equal(lastWeek.actual.sprintMeters, 60, 'mit dem Ist der vergangenen Woche');
  assert.equal(lastWeek.targets.sprintMeters, 400);
  const thisWeek = periodWeekAt(data, startOfWeek(monday), monday);
  assert.equal(thisWeek.actual.sprintMeters, 0, 'die laufende Woche fängt bei null an');
  assert.equal(currentPeriodWeek(data, monday).actual.sprintMeters, 0, 'currentPeriodWeek bleibt die laufende Woche');
});

test('der Bericht nennt die Sprintmeter als eigene Zeile', () => {
  const data = { ...base(), swims: [swim()] };
  const text = buildAIReport(data, { now: monday, weeks: 1 }).text;
  assert.match(text, /davon Sprintmeter \| 60/, 'Sprintmeter stehen in der Wochentabelle');
  assert.match(text, /Schwimm-Meter \| 3\.?400/);
  assert.equal(buildAIReport({ ...base() }, { now: monday }).text.includes('davon Sprintmeter'), true, 'die Zeile steht auch ohne Einheiten da, dann mit –');
});
