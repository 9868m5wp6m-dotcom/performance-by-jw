// Test fixtures. All data here is synthetic and only exists in memory during tests.
import { makeSwimRep, makeStrengthSet } from '../js/core/model.js';

export const d = (s) => new Date(s);
export const iso = (s) => new Date(s).toISOString();

export function empty() {
  return { measurements: [], swims: [], strength: [], meals: [], wellness: [], races: [], plans: [], goals: [], vbt: [], importQueue: [], externalRecords: [], targets: null };
}

let n = 0;
const id = (p) => `${p}-${++n}`;

export function swim(date, reps, extra = {}) {
  return { id: id('swim'), date: iso(date), courseMeters: 25, title: 'Test', planned: false, notes: '', rpe: null, perceivedFatigue: null, technique: '', reps: reps.map((r) => makeSwimRep({ completed: true, ...r })), ...extra };
}
export function workout(date, sets, extra = {}) {
  return { id: id('str'), date: iso(date), programName: '', trainingDay: 'Test', notes: '', sets: sets.map((s, i) => makeStrengthSet({ setNumber: i + 1, completed: true, ...s })), ...extra };
}
export function meas(kind, value, date, extra = {}) {
  return { id: id('m'), kind, value, unit: '', measuredAt: iso(date), origin: 'manual', externalID: null, isEstimate: false, ...extra };
}
export function meal(date, calories, extra = {}) {
  return { id: id('meal'), date: iso(date), mealType: 'Mittagessen', name: 'Essen', calories, proteinGrams: 30, carbohydrateGrams: 50, fatGrams: 10, fiberGrams: null, origin: 'manual', ...extra };
}
export function wellness(date, v = {}) {
  return { id: id('w'), date: iso(date), fatigue: 5, soreness: 5, motivation: 5, legFatigue: 5, upperBodyFatigue: 5, sleepQuality: 5, notes: '', ...v };
}
export function race(event, course, resultType, timeSeconds, date, extra = {}) {
  return { id: id('race'), event, course, resultType, timeSeconds, date: iso(date), competition: null, splitsSeconds: [], reactionSeconds: null, conditions: '', taperState: '', ...extra };
}
export function vbt(workoutID, setID, exercise, loadKg, mean, at) {
  return { id: id('vbt'), workoutID, strengthSetID: setID, exercise, loadKg, measuredAt: iso(at), meanVelocityMetersPerSecond: mean, peakVelocityMetersPerSecond: null, meanPowerWatts: null, peakPowerWatts: null, origin: 'manual', externalID: null };
}

/** Minimal localStorage for repository tests in Node. */
export function installLocalStorage() {
  if (globalThis.localStorage) return;
  const m = new Map();
  globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}
