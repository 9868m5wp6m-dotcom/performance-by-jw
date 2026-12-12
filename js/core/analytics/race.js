// Race, sprint and competition-goal analytics ported from RacePerformanceAnalytics,
// SprintPerformanceAnalytics and CompetitionPreparation (Swift reference).
import { groupBy, minBy, maxBy, median, isNum, normalizeEvent, localeCompare, mean } from '../util.js';
import { toDate, daysBetween } from '../dates.js';
import { actualSwims } from './training.js';

const byDate = (a, b) => toDate(a.date) - toDate(b.date);
const bestOf = (items) => minBy(items, (r) => r.timeSeconds);

export function racePerformance(results, generatedAt = new Date()) {
  const sorted = results.slice().sort(byDate);
  const progression = [...groupBy(sorted, (r) => `${normalizeEvent(r.event)}|${r.course}|${r.resultType}`).values()].map((group) => {
    const ordered = group.slice().sort(byDate);
    const first = ordered[0];
    const latest = ordered[ordered.length - 1];
    const best = bestOf(ordered);
    const previous = ordered.length > 1 ? ordered[ordered.length - 2] : null;
    return {
      id: `${normalizeEvent(first.event)}|${first.course}|${first.resultType}`,
      event: first.event, course: first.course, resultType: first.resultType, results: ordered,
      personalBest: best, firstResult: first, latestResult: latest,
      improvementFromFirstSeconds: first.timeSeconds - best.timeSeconds,
      latestChangeSeconds: previous ? latest.timeSeconds - previous.timeSeconds : null
    };
  }).sort((a, b) => localeCompare(a.event, b.event) || a.course.localeCompare(b.course) || a.resultType.localeCompare(b.resultType));

  const eventSummaries = [...groupBy(sorted, (r) => `${normalizeEvent(r.event)}|${r.course}`).values()].map((group) => {
    const best = (type) => bestOf(group.filter((r) => r.resultType === type));
    const official = best('official');
    const training = best('trainingTest');
    return {
      id: `${normalizeEvent(group[0].event)}|${group[0].course}`,
      event: group[0].event, course: group[0].course, resultCount: group.length,
      officialBest: official, trainingBest: training, relayBest: best('relaySplit'),
      latestOfficial: maxBy(group.filter((r) => r.resultType === 'official'), (r) => toDate(r.date).getTime()),
      trainingMinusOfficialBestSeconds: training && official ? training.timeSeconds - official.timeSeconds : null
    };
  }).sort((a, b) => localeCompare(a.event, b.event) || a.course.localeCompare(b.course));

  const recentResults = sorted.slice().reverse().slice(0, 30).map((result) => analyseSplits(result));
  return {
    generatedAt, resultCount: sorted.length,
    officialResultCount: sorted.filter((r) => r.resultType === 'official').length,
    progression, eventSummaries, recentResults,
    latestResultIsBestCount: progression.filter((p) => p.personalBest.id === p.latestResult.id).length
  };
}

/** Segment analysis without inferring split distances or pace. */
export function analyseSplits(result) {
  let prior = null;
  const splits = (result.splitsSeconds || []).map((seconds, index) => {
    const diff = prior === null ? null : seconds - prior;
    prior = seconds;
    return { index: index + 1, seconds, differenceFromPrevious: diff };
  });
  const values = (result.splitsSeconds || []).filter((v) => isNum(v) && v > 0);
  return {
    result, splits,
    averageSplitSeconds: mean(values),
    fastestSplitSeconds: values.length ? Math.min(...values) : null,
    slowestSplitSeconds: values.length ? Math.max(...values) : null,
    lastMinusFirstSplitSeconds: values.length >= 2 ? values[values.length - 1] - values[0] : null
  };
}

// ---------------- Sprint focus ----------------
export const SPRINT_EVENTS = [
  { id: 'freestyle50', distanceMeters: 50, stroke: 'freestyle', title: '50 m Freistil' },
  { id: 'freestyle100', distanceMeters: 100, stroke: 'freestyle', title: '100 m Freistil' },
  { id: 'butterfly50', distanceMeters: 50, stroke: 'butterfly', title: '50 m Schmetterling' },
  { id: 'butterfly100', distanceMeters: 100, stroke: 'butterfly', title: '100 m Schmetterling' }
];

export function eventMatchesSprint(value, event) {
  const normalized = String(value || '').toLowerCase();
  if (!new RegExp(`(^|\\D)${event.distanceMeters}(\\D|$)`).test(normalized)) return false;
  if (event.stroke === 'freestyle') return /freistil|freestyle|free|kraul/.test(normalized);
  if (event.stroke === 'butterfly') return /schmetterling|butterfly|fly|delfin|delphin/.test(normalized);
  return false;
}

export function sprintPerformance(raceResults, data, generatedAt = new Date()) {
  const sessions = actualSwims(data);
  const events = [];
  for (const event of SPRINT_EVENTS) {
    for (const course of ['25m', '50m']) {
      const courseMeters = course === '25m' ? 25 : 50;
      const eventResults = raceResults.filter((r) => eventMatchesSprint(r.event, event) && r.course === course);
      const best = (type) => bestOf(eventResults.filter((r) => r.resultType === type));
      const reps = sessions.flatMap((s) => s.reps
        .filter((rep) => rep.completed && rep.stroke === event.stroke && rep.distanceMeters === event.distanceMeters &&
          s.courseMeters === courseMeters && rep.intensity === 'sprint' && isNum(rep.actualSeconds) && rep.actualSeconds > 0)
        .map((rep) => ({ sessionDate: s.date, sessionTitle: s.title, courseMeters: s.courseMeters, seconds: rep.actualSeconds, intensity: rep.intensity })))
        .sort((a, b) => toDate(a.sessionDate) - toDate(b.sessionDate));
      const fastest = minBy(reps, (r) => r.seconds);
      const official = best('official');
      events.push({
        id: `${event.id}|${course}`, event, course,
        officialBest: official, trainingTestBest: best('trainingTest'), relayBest: best('relaySplit'),
        fastestTrainingRep: fastest, recentTrainingRepMedian: median(reps.slice(-10).map((r) => r.seconds)),
        trainingRepCount: reps.length,
        latestOfficial: maxBy(eventResults.filter((r) => r.resultType === 'official'), (r) => toDate(r.date).getTime()),
        trainingRepMinusOfficialSeconds: fastest && official ? fastest.seconds - official.timeSeconds : null
      });
    }
  }
  return {
    generatedAt, events,
    note: 'Trainingseinzelwiederholungen werden nur bei exakt passender Distanz, Lage, Beckenlänge und Sprint-Intensität ausgewertet. Sie sind wegen Startart, Abstoß, Pausen, Ermüdung und Trainingskontext nicht direkt mit einem Wettkampf vergleichbar. Die letzten maximal zehn Wiederholungen bilden den Median. Keine fehlenden Werte werden geschätzt.'
  };
}

// ---------------- Competition preparation ----------------
export const PREP_PHASE_TITLES = { base: 'Aufbau', specific: 'Wettkampfspezifisch', taper: 'Taper-Fenster', competitionDay: 'Wettkampftag', completed: 'Vergangen' };

export function normalizeGoalEvent(value) {
  return String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/freestyle/g, 'freistil').replace(/butterfly/g, 'schmetterling');
}

export function competitionPreparation(goals, results, { generatedAt = new Date(), taperWindowDays = 14 } = {}) {
  const days = Math.max(1, taperWindowDays);
  const progress = goals.map((goal) => {
    const raw = daysBetween(generatedAt, goal.competitionDate);
    let phase;
    if (raw < 0) phase = 'completed';
    else if (raw === 0) phase = 'competitionDay';
    else if (raw <= days) phase = 'taper';
    else if (raw <= 42) phase = 'specific';
    else phase = 'base';
    const best = bestOf(results.filter((r) => r.resultType === 'official' && r.course === goal.course && normalizeGoalEvent(r.event) === normalizeGoalEvent(goal.event)));
    const gap = best ? best.timeSeconds - goal.targetSeconds : null;
    return { goal, daysUntilCompetition: raw, phase, phaseTitle: PREP_PHASE_TITLES[phase], officialPersonalBest: best, secondsToTarget: gap, targetAchieved: gap !== null && gap <= 0 };
  }).sort((a, b) => a.daysUntilCompetition - b.daysUntilCompetition || Number(b.goal.priority) - Number(a.goal.priority) || localeCompare(a.goal.event, b.goal.event));
  return {
    generatedAt, upcoming: progress.filter((p) => p.daysUntilCompetition >= 0), past: progress.filter((p) => p.daysUntilCompetition < 0).reverse(),
    taperWindowDays: days,
    note: 'Die Phasen sind ein transparenter Kalenderrahmen, keine automatische Trainingssteuerung. Das Taper-Fenster ist standardmäßig auf 14 Tage gesetzt und muss mit Trainer und individueller Belastungsverträglichkeit abgestimmt werden. Zielzeiten werden ausschließlich mit offiziellen Ergebnissen derselben Disziplin und Beckenlänge verglichen.'
  };
}

/** Official (and optionally training-test) bests per normalised event + course + type. */
export function bestRaceTimes(results, includeTrainingTests = false) {
  const types = includeTrainingTests ? ['official', 'trainingTest'] : ['official'];
  const eligible = results.filter((r) => types.includes(r.resultType));
  return [...groupBy(eligible, (r) => `${normalizeEvent(r.event)}|${r.course}|${r.resultType}`).values()]
    .map(bestOf).sort((a, b) => localeCompare(a.event, b.event) || a.course.localeCompare(b.course));
}
