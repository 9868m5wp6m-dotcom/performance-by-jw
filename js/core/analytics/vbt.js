// Velocity-based training analytics (VBTAnalytics.swift). Velocity depends on load:
// different exercises or loads are never merged into one progression.
import { groupBy, localeCompare, isNum } from '../util.js';
import { toDate } from '../dates.js';
import { isValidVBT } from '../model.js';

const byTime = (a, b) => toDate(a.measuredAt) - toDate(b.measuredAt);
const exKey = (e) => String(e || '').trim().toLowerCase();

export function vbtPerformance(measurements) {
  const valid = measurements.filter(isValidVBT).sort(byTime);
  const progressions = [...groupBy(valid, (m) => `${exKey(m.exercise)}|${m.loadKg}`).values()].map((points) => {
    const ordered = points.slice().sort(byTime);
    const velocities = ordered.map((p) => p.meanVelocityMetersPerSecond).filter(isNum);
    const powers = ordered.map((p) => p.meanPowerWatts).filter(isNum);
    const last = ordered[ordered.length - 1];
    return {
      id: `${exKey(ordered[0].exercise)}-${ordered[0].loadKg}`,
      exercise: ordered[0].exercise, loadKg: ordered[0].loadKg, points: ordered,
      latestMeanVelocity: last.meanVelocityMetersPerSecond ?? null,
      bestMeanVelocity: velocities.length ? Math.max(...velocities) : null,
      latestMeanPower: last.meanPowerWatts ?? null,
      bestMeanPower: powers.length ? Math.max(...powers) : null
    };
  }).sort((a, b) => localeCompare(a.exercise, b.exercise) || a.loadKg - b.loadKg);

  const setGroups = groupBy(valid.filter((m) => isNum(m.meanVelocityMetersPerSecond)), (m) =>
    (m.strengthSetID ? `set:${m.strengthSetID}` : `legacy:${m.workoutID}|${exKey(m.exercise)}|${m.loadKg}`));
  const velocityLossBySet = [...setGroups.values()].map((reps) => {
    const ordered = reps.slice().sort(byTime);
    if (ordered.length < 2) return null;
    const first = ordered[0].meanVelocityMetersPerSecond;
    const last = ordered[ordered.length - 1].meanVelocityMetersPerSecond;
    if (!(first > 0)) return null;
    return {
      id: `${ordered[0].strengthSetID || ordered[0].workoutID}-${exKey(ordered[0].exercise)}-${ordered[0].loadKg}`,
      workoutID: ordered[0].workoutID, strengthSetID: ordered[0].strengthSetID || null,
      exercise: ordered[0].exercise, loadKg: ordered[0].loadKg, measuredAt: ordered[0].measuredAt,
      repCount: ordered.length, firstMeanVelocity: first, lastMeanVelocity: last,
      percentage: Math.max(0, ((first - last) / first) * 100)
    };
  }).filter(Boolean).sort((a, b) => localeCompare(a.exercise, b.exercise) || toDate(b.measuredAt) - toDate(a.measuredAt));

  return { progressions, velocityLossBySet, measurementCount: valid.length };
}
