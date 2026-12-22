// Training analytics ported from the Swift reference (TrainingIntelligence, TrainingPlanning,
// TrainingLoadReview, PlannedTrainingPreview, TrainingPerformanceAnalytics,
// SwimTrainingQualityAnalytics, TrainingPeriodComparison, Repository summaries).
// All functions are pure and operate on a data snapshot { swims, strength, vbt, wellness, ... }.
import { sum, mean, groupBy, pctChange, isNum, localeCompare, maxBy } from '../util.js';
import { sportKind } from '../import/whoop.js';
import { startOfDay, startOfWeek, addDays, addSeconds, toDate, inRange, dayKey, rangeIsValid, daysBetween } from '../dates.js';
import {
  completedMeters, plannedMeters, completedSetCount, completedTonnageKg, epley,
  HIGH_INTENSITIES, INTENSITY_ORDER, plannedSessionMeters, isValidVBT
} from '../model.js';

const byDate = (a, b) => toDate(a.date) - toDate(b.date);

export function actualSwims(data, r = null) {
  return (data.swims || []).filter((s) => !s.planned && (!r || inRange(s.date, r))).sort(byDate);
}
export function plannedSwims(data, r = null) {
  return (data.swims || []).filter((s) => s.planned && (!r || inRange(s.date, r))).sort(byDate);
}
export function strengthIn(data, r = null) {
  return (data.strength || []).filter((w) => !r || inRange(w.date, r)).sort(byDate);
}
export function wellnessIn(data, r = null) {
  return (data.wellness || []).filter((c) => !r || inRange(c.date, r)).sort(byDate);
}
export function vbtIn(data, r = null) {
  return (data.vbt || []).filter((v) => !r || inRange(v.measuredAt, r)).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
}

const completedReps = (sessions) => sessions.flatMap((s) => s.reps.filter((r) => r.completed));
const sprintMetersOf = (sessions) => sum(completedReps(sessions).filter((r) => r.intensity === 'sprint').map((r) => r.distanceMeters));

// ---------------- Summaries (Repository.swift) ----------------
export function trainingSummary(data, r) {
  const swims = actualSwims(data, r);
  const strength = strengthIn(data, r);
  return {
    sessionCount: swims.length,
    plannedMeters: sum(swims.map(plannedMeters)),
    completedMeters: sum(swims.map(completedMeters)),
    strengthWorkoutCount: strength.length,
    completedStrengthSets: sum(strength.map(completedSetCount)),
    completedTonnageKg: sum(strength.map(completedTonnageKg))
  };
}

export function swimPerformanceSummary(data, r = null) {
  const sessions = actualSwims(data, r);
  const completed = completedReps(sessions);
  const timed = completed.filter((rep) => isNum(rep.actualSeconds) && rep.actualSeconds > 0);
  const timedMeters = sum(timed.map((t) => t.distanceMeters));
  const timedSeconds = sum(timed.map((t) => t.actualSeconds));
  return {
    sessionCount: sessions.length,
    completedMeters: sum(completed.map((c) => c.distanceMeters)),
    timedRepetitions: timed.length,
    averageSecondsPer100m: timedMeters > 0 ? (timedSeconds / timedMeters) * 100 : null,
    sprintMeters: sum(completed.filter((c) => c.intensity === 'sprint').map((c) => c.distanceMeters))
  };
}

export function strengthExerciseSummaries(data, r = null) {
  const entries = strengthIn(data, r).flatMap((w) => w.sets.filter((s) => s.completed).map((s) => ({ w, s })));
  const groups = groupBy(entries, (e) => e.s.exercise.trim().toLowerCase());
  return [...groups.values()].map((items) => {
    const sets = items.map((i) => i.s);
    return {
      exercise: sets[0].exercise,
      workoutCount: new Set(items.map((i) => i.w.id)).size,
      completedSets: sets.length,
      totalVolumeKg: sum(sets.map((s) => s.reps * s.weightKg)),
      bestWeightKg: Math.max(...sets.map((s) => s.weightKg)),
      // Nur bis 12 Wiederholungen hochrechnen – darüber ist die Epley-Formel reine Spekulation.
      // Die Kraftseite macht es genauso (setE1RM); sonst zeigen zwei Seiten verschiedene Werte.
      bestEstimatedOneRepMaxKg: Math.max(0, ...sets.filter((s) => s.reps <= 12).map((s) => epley(s.weightKg, s.reps))) || null,
      latestDate: items.map((i) => toDate(i.w.date)).sort((a, b) => b - a)[0]
    };
  }).sort((a, b) => localeCompare(a.exercise, b.exercise));
}

// ---------------- Weekly trend (TrainingIntelligence.swift) ----------------
export function weeklyTrainingTrend(data, { weeks = 12, endingAt = new Date() } = {}) {
  const count = Math.min(Math.max(weeks, 1), 52);
  const currentStart = startOfWeek(endingAt);
  const rangeStart = addDays(currentStart, -7 * (count - 1));
  const rangeEnd = addSeconds(addDays(currentStart, 7), -1);
  const r = { start: rangeStart, end: rangeEnd };
  const swims = actualSwims(data, r);
  const strength = strengthIn(data, r);
  const checkIns = wellnessIn(data, r);
  const metrics = [];
  for (let i = 0; i < count; i++) {
    const start = addDays(rangeStart, 7 * i);
    const end = addDays(start, 7);
    const inWeek = (d) => toDate(d) >= start && toDate(d) < end;
    const weekSwims = swims.filter((s) => inWeek(s.date));
    const weekStrength = strength.filter((w) => inWeek(w.date));
    const reps = completedReps(weekSwims);
    metrics.push({
      weekStart: start,
      weekEnd: addSeconds(end, -1),
      swimSessions: weekSwims.length,
      swimMeters: sum(reps.map((x) => x.distanceMeters)),
      sprintMeters: sum(reps.filter((x) => x.intensity === 'sprint').map((x) => x.distanceMeters)),
      highIntensityMeters: sum(reps.filter((x) => HIGH_INTENSITIES.includes(x.intensity)).map((x) => x.distanceMeters)),
      strengthWorkouts: weekStrength.length,
      completedStrengthSets: sum(weekStrength.map(completedSetCount)),
      strengthVolumeKg: sum(weekStrength.map(completedTonnageKg)),
      recoveryCheckIns: checkIns.filter((c) => inWeek(c.date)).length
    });
  }
  const current = metrics[metrics.length - 1] || null;
  const previous = metrics.length > 1 ? metrics[metrics.length - 2] : null;
  let interpretation;
  if (!current) interpretation = 'Noch keine Trainingsdaten vorhanden.';
  else if (current.swimSessions === 0 && current.strengthWorkouts === 0) interpretation = 'In der aktuellen Woche sind noch keine absolvierten Einheiten gespeichert.';
  else interpretation = 'Die Wochenwerte zeigen Umfang und Intensitätsmeter getrennt. Sie sind eine Verlaufsbeschreibung und keine automatische Belastungs- oder Verletzungsprognose.';
  return {
    weeks: metrics, currentWeek: current, previousWeek: previous,
    swimMeterChangePercent: pctChange(current?.swimMeters, previous?.swimMeters),
    strengthSetChangePercent: pctChange(current?.completedStrengthSets, previous?.completedStrengthSets),
    interpretation
  };
}

// ---------------- Training load review (TrainingLoadReview.swift) ----------------
export const LOAD_DIMENSIONS = {
  swimMeters: { title: 'Schwimmumfang', unit: 'm/Woche', value: (w) => (w.swimSessions > 0 ? w.swimMeters : null) },
  sprintMeters: { title: 'Sprintmeter', unit: 'm/Woche', value: (w) => (w.swimSessions > 0 ? w.sprintMeters : null) },
  highIntensityMeters: { title: 'Intensive Meter', unit: 'm/Woche', value: (w) => (w.swimSessions > 0 ? w.highIntensityMeters : null) },
  strengthSets: { title: 'Kraftsätze', unit: 'Sätze/Woche', value: (w) => (w.strengthWorkouts > 0 ? w.completedStrengthSets : null) },
  swimSessions: { title: 'Schwimmeinheiten', unit: 'Einheiten/Woche', value: (w) => (w.swimSessions > 0 ? w.swimSessions : null) },
  strengthWorkouts: { title: 'Krafteinheiten', unit: 'Einheiten/Woche', value: (w) => (w.strengthWorkouts > 0 ? w.strengthWorkouts : null) }
};

export function loadInterpretation(changePercent) {
  if (changePercent === null) return 'Zu wenige dokumentierte Wochen für einen Vergleich.';
  if (changePercent >= 20) return 'Deutlicher Anstieg gegenüber dem vorherigen Vier-Wochen-Zeitraum.';
  if (changePercent <= -20) return 'Deutlicher Rückgang gegenüber dem vorherigen Vier-Wochen-Zeitraum.';
  return 'Im Vergleich zum vorherigen Vier-Wochen-Zeitraum relativ stabil.';
}

export function trainingLoadReview(weeks, endingAt = new Date()) {
  const currentWeekStart = startOfWeek(endingAt);
  const recentStart = addDays(currentWeekStart, -28);
  const previousStart = addDays(currentWeekStart, -56);
  const completed = weeks.filter((w) => w.weekStart >= previousStart && w.weekStart < currentWeekStart);
  const observed = (dim, lo, hi) => completed
    .filter((w) => w.weekStart >= lo && w.weekStart < hi)
    .map((w) => LOAD_DIMENSIONS[dim].value(w))
    .filter((v) => v !== null);
  const comparisons = Object.keys(LOAD_DIMENSIONS).map((dim) => {
    const prev = observed(dim, previousStart, recentStart);
    const rec = observed(dim, recentStart, currentWeekStart);
    const previousAverage = mean(prev);
    const recentAverage = mean(rec);
    const changePercent = pctChange(recentAverage, previousAverage);
    return {
      dimension: dim, title: LOAD_DIMENSIONS[dim].title, unit: LOAD_DIMENSIONS[dim].unit,
      previousAverage, recentAverage, changePercent,
      previousObservedWeeks: prev.length, recentObservedWeeks: rec.length,
      interpretation: loadInterpretation(changePercent)
    };
  });
  return {
    previousPeriodStart: previousStart, previousPeriodEnd: addSeconds(recentStart, -1),
    recentPeriodStart: recentStart, recentPeriodEnd: addSeconds(currentWeekStart, -1),
    comparisons, excludedPartialWeek: true,
    note: 'Es werden nur vollständig abgeschlossene Kalenderwochen verglichen. Schwimm- und Kraftkennzahlen bleiben getrennt. Wochen ohne dokumentierte Einheiten werden für die jeweilige Kennzahl nicht als Null gewertet. Veränderungen beschreiben Trainingsprotokolle, nicht automatisch physiologische Belastung oder Verletzungsrisiko.'
  };
}

// ---------------- Plans: adherence & audit (TrainingPlanning / TrainingIntelligence) ----------------
function planRange(plan) {
  return { start: startOfDay(plan.startDate), end: addSeconds(addDays(startOfDay(plan.endDate), 1), -1) };
}

export function trainingAdherence(plan, data, now = new Date()) {
  const r = planRange(plan);
  const todayEnd = addSeconds(addDays(startOfDay(now), 1), -1);
  const swims = actualSwims(data, r);
  const strength = strengthIn(data, r);
  const planned = plan.sessions.filter((s) => s.kind !== 'recovery');
  const completed = planned.filter((s) => s.status === 'completed');
  const skipped = planned.filter((s) => s.status === 'skipped');
  const plannedSwimMeters = sum(planned.filter((s) => s.kind === 'swimming').map(plannedSessionMeters));
  const plannedStrengthSets = sum(planned.filter((s) => s.kind === 'strength').map((s) => (s.strengthSets || []).length));
  const actualSwimMeters = sum(swims.map(completedMeters));
  // "Due" = planned up to the end of today; future sessions are not missing yet.
  const due = planned.filter((s) => toDate(s.date) <= todayEnd);
  const dueSwimMeters = sum(due.filter((s) => s.kind === 'swimming').map(plannedSessionMeters));
  const dueStrengthSets = sum(due.filter((s) => s.kind === 'strength').map((s) => (s.strengthSets || []).length));
  const actualStrengthSets = sum(strength.map(completedSetCount));
  return {
    plannedSessions: planned.length, completedSessions: completed.length, skippedSessions: skipped.length,
    completionPercent: planned.length ? (completed.length / planned.length) * 100 : 0,
    plannedSwimMeters, actualSwimMeters, plannedStrengthSets, actualStrengthSets,
    dueSessions: due.length, dueCompletionPercent: due.length ? (completed.length / due.length) * 100 : 0, dueSwimMeters, dueStrengthSets,
    swimMeterCompletionPercent: plannedSwimMeters > 0 ? (actualSwimMeters / plannedSwimMeters) * 100 : null,
    strengthSetCompletionPercent: plannedStrengthSets > 0 ? (actualStrengthSets / plannedStrengthSets) * 100 : null
  };
}

/** Matches each planned session at most once to an actual session of the same type on the same local day. */
export function auditTrainingPlan(plan, data) {
  const r = planRange(plan);
  const swims = actualSwims(data, r);
  const strength = strengthIn(data, r);
  const usedSwims = new Set();
  const usedStrength = new Set();
  const usedCardio = new Set();
  const rows = plan.sessions.slice().sort(byDate).map((session) => {
    const day = dayKey(session.date);
    const base = { plannedSessionID: session.id, date: session.date, title: session.title, kind: session.kind, status: session.status };
    if (session.kind === 'swimming') {
      const match = swims.find((s) => dayKey(s.date) === day && !usedSwims.has(s.id)) || null;
      if (match) usedSwims.add(match.id);
      return { ...base, matchedActualID: match?.id ?? null, actualAmount: match ? completedMeters(match) : 0, plannedAmount: plannedSessionMeters(session) };
    }
    if (session.kind === 'strength') {
      const match = strength.find((w) => dayKey(w.date) === day && !usedStrength.has(w.id)) || null;
      if (match) usedStrength.add(match.id);
      return { ...base, matchedActualID: match?.id ?? null, actualAmount: match ? completedSetCount(match) : 0, plannedAmount: (session.strengthSets || []).length };
    }
    if (session.kind === 'cardio') {
      const match = (data.activities || []).find((a) => sportKind(a.sport) === 'cardio' && dayKey(a.start) === day && !usedCardio.has(a.id)) || null;
      if (match) usedCardio.add(match.id);
      return { ...base, matchedActualID: match?.id ?? null, actualAmount: match ? Math.round((toDate(match.end) - toDate(match.start)) / 60000) : 0, plannedAmount: session.plannedDurationMinutes || 0 };
    }
    return { ...base, matchedActualID: null, actualAmount: 0, plannedAmount: 0 };
  });
  const trainable = rows.filter((x) => x.kind !== 'recovery');
  const matched = trainable.filter((x) => x.matchedActualID).length;
  return {
    rows, matchedSessions: matched, unmatchedPlannedSessions: trainable.length - matched,
    extraActualSessions: Math.max(0, swims.length + strength.length - matched),
    matchPercent: trainable.length ? (matched / trainable.length) * 100 : 0
  };
}

// ---------------- Periodization scaffold ----------------
export const PHASE_TITLES = { foundation: 'Grundlagen', development: 'Aufbau', specific: 'Wettkampfspezifisch', taper: 'Taper', recovery: 'Entlastung' };

export function periodizationIsValid(t) {
  return t.numberOfWeeks >= 2 && t.numberOfWeeks <= 52 && t.recoveryEvery >= 2 && t.recoveryEvery <= 8 &&
    t.taperWeeks >= 0 && t.taperWeeks < t.numberOfWeeks && String(t.primaryGoal || '').trim().length > 0;
}

/** Transparent planning scaffold, not an individualised physiological prescription. */
export function buildPeriodization(t) {
  const template = { recoveryEvery: 4, taperWeeks: 1, ...t };
  if (!periodizationIsValid(template)) return [];
  // Auf Montag zurücksetzen: Die ganze App rechnet in Montags-Wochen (Soll/Ist-Vergleich,
  // Wochenmeter, Kraftsätze). Startet ein Plan mitten in der Woche, würden die Ist-Werte einer
  // Planwoche zugeordnet, die gar nicht dazu passt – die erste Woche stünde dann auf 0 %.
  const first = startOfWeek(startOfDay(template.startDate));
  const out = [];
  for (let offset = 0; offset < template.numberOfWeeks; offset++) {
    const start = addDays(first, offset * 7);
    const number = offset + 1;
    const taperStart = template.numberOfWeeks - template.taperWeeks + 1;
    const isTaper = template.taperWeeks > 0 && number >= taperStart;
    const isRecovery = !isTaper && template.recoveryEvery > 0 && number % template.recoveryEvery === 0;
    let phase; let load; let focus;
    const ratio = number / template.numberOfWeeks;
    if (isTaper) { phase = 'taper'; load = Math.max(40, 100 - (number - taperStart + 1) * 20); focus = 'Umfang reduzieren, Qualität und Frische erhalten'; }
    else if (isRecovery) { phase = 'recovery'; load = 65; focus = 'Umfang reduzieren, Technik und Erholung priorisieren'; }
    else if (ratio <= 0.30) { phase = 'foundation'; load = 80 + Math.min(15, number * 3); focus = 'Technik, Trainingsroutine und aerobe Grundlage'; }
    else if (ratio <= 0.70) { phase = 'development'; load = Math.min(115, 95 + (number % 3) * 5); focus = 'Gezielter Aufbau der leistungsrelevanten Qualitäten'; }
    else { phase = 'specific'; load = 95; focus = `Wettkampfspezifische Qualität: ${template.primaryGoal}`; }
    out.push({ weekNumber: number, startDate: start, endDate: addDays(start, 6), phase, phaseTitle: PHASE_TITLES[phase], focus, targetLoadPercent: load, isRecoveryWeek: isRecovery });
  }
  return out;
}

// ---------------- Planned week preview (PlannedTrainingPreview.swift) ----------------
export function plannedTrainingPreview(plan, history, startingAt = new Date()) {
  const start = startOfDay(startingAt);
  const end = addDays(start, 7);
  const sessions = plan.sessions.filter((s) => toDate(s.date) >= start && toDate(s.date) < end && s.status === 'scheduled');
  const swim = sessions.filter((s) => s.kind === 'swimming');
  const strength = sessions.filter((s) => s.kind === 'strength');
  const recovery = sessions.filter((s) => s.kind === 'recovery');
  const weekStart = startOfWeek(start);
  const baselineStart = addDays(weekStart, -28);
  const baseline = history.filter((w) => w.weekStart >= baselineStart && w.weekStart < weekStart);
  const delta = (planned, base) => (base !== null && base > 0 ? ((planned - base) / base) * 100 : null);
  const plannedM = sum(swim.map(plannedSessionMeters));
  const swimBase = mean(baseline.filter((w) => w.swimSessions > 0).map((w) => w.swimSessions));
  const meterBase = mean(baseline.filter((w) => w.swimSessions > 0).map((w) => w.swimMeters));
  const strengthBase = mean(baseline.filter((w) => w.strengthWorkouts > 0).map((w) => w.strengthWorkouts));
  const metrics = [
    { key: 'swimSessions', title: 'Schwimmeinheiten', plannedValue: swim.length, recentWeeklyAverage: swimBase, differencePercent: delta(swim.length, swimBase), unit: 'Einheiten' },
    { key: 'swimMeters', title: 'Geplante Schwimmmeter', plannedValue: plannedM, recentWeeklyAverage: meterBase, differencePercent: delta(plannedM, meterBase), unit: 'm' },
    { key: 'strengthSessions', title: 'Krafteinheiten', plannedValue: strength.length, recentWeeklyAverage: strengthBase, differencePercent: delta(strength.length, strengthBase), unit: 'Einheiten' }
  ];
  const observations = [];
  for (const m of metrics) {
    if (m.differencePercent !== null && m.differencePercent >= 25) observations.push(`${m.title}: Der Plan liegt ${Math.round(m.differencePercent)} % über dem dokumentierten Wochenmittel.`);
    else if (m.differencePercent !== null && m.differencePercent <= -25) observations.push(`${m.title}: Der Plan liegt ${Math.round(Math.abs(m.differencePercent))} % unter dem dokumentierten Wochenmittel.`);
  }
  if (!observations.length) observations.push('Für die geplante Woche ist anhand der vorhandenen Vergleichsdaten keine Abweichung von mindestens 25 % erkennbar.');
  if (!baseline.length) observations.push('Für den Vergleich fehlen vollständig abgeschlossene Vorwochen im Datenverlauf.');
  return {
    planID: plan.id, planName: plan.name, windowStart: start, windowEnd: addSeconds(end, -1),
    scheduledSessions: sessions.length, swimSessions: swim.length, strengthSessions: strength.length, recoverySessions: recovery.length,
    metrics, observations,
    limitations: [
      'Es werden nur als offen geplante Einheiten der nächsten sieben Tage berücksichtigt.',
      'Verglichen wird mit dokumentierten abgeschlossenen Wochen; nicht dokumentierte Wochen gelten nicht als Null.',
      'Die Planung enthält keine standardisierte Intensitäts- oder Dauerlast. Einheitenzahlen und Meter sind daher kein physiologischer Belastungsscore.',
      'Die Auswertung verändert den Trainingsplan nicht.'
    ]
  };
}

// ---------------- Swim & strength progression (TrainingPerformanceAnalytics.swift) ----------------
export function trainingPerformance(data) {
  const points = actualSwims(data).flatMap((session) => session.reps
    .filter((rep) => rep.completed && isNum(rep.actualSeconds) && rep.actualSeconds > 0 && rep.distanceMeters > 0)
    .map((rep) => ({
      date: session.date, sessionTitle: session.title, courseMeters: session.courseMeters,
      distanceMeters: rep.distanceMeters, stroke: rep.stroke, intensity: rep.intensity,
      timeSeconds: rep.actualSeconds, secondsPer100m: (rep.actualSeconds / rep.distanceMeters) * 100
    })));
  const swimProgressions = [...groupBy(points, (p) => `${p.distanceMeters}|${p.courseMeters}|${p.stroke}`).values()].map((values) => {
    const ordered = values.slice().sort(byDate);
    const latest = ordered[ordered.length - 1];
    return {
      id: `${latest.distanceMeters}-${latest.courseMeters}-${latest.stroke}`,
      distanceMeters: latest.distanceMeters, courseMeters: latest.courseMeters, stroke: latest.stroke, points: ordered,
      bestSecondsPer100m: Math.min(...ordered.map((p) => p.secondsPer100m)),
      bestTimeSeconds: Math.min(...ordered.map((p) => p.timeSeconds)),
      latestSecondsPer100m: latest.secondsPer100m, latestTimeSeconds: latest.timeSeconds
    };
  }).sort((a, b) => a.distanceMeters - b.distanceMeters || a.courseMeters - b.courseMeters || a.stroke.localeCompare(b.stroke));

  const completed = strengthIn(data).flatMap((w) => w.sets.filter((s) => s.completed).map((s) => ({ w, s })));
  const strengthProgressions = [...groupBy(completed, (e) => e.s.exercise.trim().toLowerCase()).values()].map((entries) => {
    const pts = [...groupBy(entries, (e) => e.w.id).values()].map((wEntries) => {
      const eligible = wEntries.map((e) => e.s).filter((s) => s.reps > 0 && s.reps <= 12 && isNum(s.weightKg) && s.weightKg >= 0);
      const best = maxBy(eligible, (s) => epley(s.weightKg, s.reps));
      if (!best) return null;
      return { date: wEntries[0].w.date, workoutID: wEntries[0].w.id, bestSetWeightKg: best.weightKg, bestEstimatedOneRepMaxKg: epley(best.weightKg, best.reps), repsAtBestSet: best.reps };
    }).filter(Boolean).sort(byDate);
    if (!pts.length) return null;
    return {
      exercise: entries[0].s.exercise, points: pts,
      personalBestWeightKg: Math.max(...entries.map((e) => e.s.weightKg)),
      estimatedOneRepMaxKg: Math.max(...pts.map((p) => p.bestEstimatedOneRepMaxKg)),
      latestEstimatedOneRepMaxKg: pts[pts.length - 1].bestEstimatedOneRepMaxKg,
      totalCompletedSets: entries.length
    };
  }).filter(Boolean).sort((a, b) => localeCompare(a.exercise, b.exercise));

  return {
    swimProgressions, strengthProgressions, timedSwimRepetitions: points.length,
    sprintRepetitions: points.filter((p) => p.intensity === 'sprint').length, completedStrengthSets: completed.length
  };
}

// ---------------- Swim training quality (SwimTrainingQualityAnalytics.swift) ----------------
export function swimTrainingQuality(data, r, tolerancePercent = 3) {
  const tolerance = isNum(tolerancePercent) ? Math.min(Math.max(tolerancePercent, 0), 25) : 3;
  const eligible = actualSwims(data, r);
  const completed = eligible.flatMap((session) => session.reps.filter((rep) => rep.completed).map((rep) => ({ session, rep })));
  const targeted = completed.filter(({ rep }) => isNum(rep.actualSeconds) && rep.actualSeconds > 0 && isNum(rep.targetSeconds) && rep.targetSeconds > 0)
    .map(({ session, rep }) => ({
      date: session.date, sessionTitle: session.title, distanceMeters: rep.distanceMeters, courseMeters: session.courseMeters,
      stroke: rep.stroke, intensity: rep.intensity, targetSeconds: rep.targetSeconds, actualSeconds: rep.actualSeconds,
      deltaSeconds: rep.actualSeconds - rep.targetSeconds,
      deltaPercent: ((rep.actualSeconds - rep.targetSeconds) / rep.targetSeconds) * 100
    }));
  const groups = [...groupBy(targeted, (p) => `${p.distanceMeters}|${p.courseMeters}|${p.stroke}|${p.intensity}`).values()].map((pts) => {
    const ordered = pts.slice().sort(byDate);
    return {
      distanceMeters: ordered[0].distanceMeters, courseMeters: ordered[0].courseMeters, stroke: ordered[0].stroke, intensity: ordered[0].intensity,
      points: ordered, meanDeltaSeconds: mean(ordered.map((p) => p.deltaSeconds)),
      meanAbsoluteDeltaPercent: mean(ordered.map((p) => Math.abs(p.deltaPercent))),
      onTargetCount: ordered.filter((p) => Math.abs(p.deltaPercent) <= tolerance).length, repetitionCount: ordered.length
    };
  }).sort((a, b) => a.distanceMeters - b.distanceMeters || a.courseMeters - b.courseMeters || a.stroke.localeCompare(b.stroke) || a.intensity.localeCompare(b.intensity));
  const intensityVolumes = INTENSITY_ORDER.map((intensity) => {
    const reps = completed.filter((c) => c.rep.intensity === intensity);
    return { intensity, meters: sum(reps.map((c) => Math.max(0, c.rep.distanceMeters))), repetitionCount: reps.length };
  }).filter((v) => v.repetitionCount > 0);
  const timedCount = completed.filter((c) => isNum(c.rep.actualSeconds) && c.rep.actualSeconds > 0).length;
  const onTarget = targeted.filter((p) => Math.abs(p.deltaPercent) <= tolerance).length;
  return {
    startDate: r.start, endDate: r.end,
    completedSessionCount: eligible.filter((s) => s.reps.some((x) => x.completed)).length,
    completedMeters: sum(completed.map((c) => Math.max(0, c.rep.distanceMeters))),
    completedRepetitionCount: completed.length, timedRepetitionCount: timedCount,
    targetedRepetitionCount: targeted.length, onTargetRepetitionCount: onTarget,
    meanAbsoluteTargetDeviationPercent: mean(targeted.map((p) => Math.abs(p.deltaPercent))),
    targetCoveragePercent: completed.length ? (targeted.length / completed.length) * 100 : null,
    onTargetPercent: targeted.length ? (onTarget / targeted.length) * 100 : null,
    intensityVolumes, targetExecutionGroups: groups, tolerancePercent: tolerance
  };
}

// ---------------- 28 + 28 day period comparison (TrainingPeriodComparison.swift) ----------------
export const COMPARISON_METRICS = {
  swimSessions: { title: 'Schwimmeinheiten', unit: 'Anzahl' },
  swimMeters: { title: 'Schwimmumfang', unit: 'm' },
  sprintMeters: { title: 'Sprintmeter', unit: 'm' },
  timedSwimRepetitions: { title: 'Getimte Schwimmreps', unit: 'Anzahl' },
  strengthWorkouts: { title: 'Kraftworkouts', unit: 'Anzahl' },
  strengthSets: { title: 'Kraftsätze', unit: 'Anzahl' },
  strengthTonnageKg: { title: 'Krafttrainingsvolumen', unit: 'kg·Wdh.' },
  vbtMeasurements: { title: 'VBT-Messungen', unit: 'Anzahl' }
};

export function trainingPeriodComparison(data, { endingAt = new Date(), daysPerPeriod = 28 } = {}) {
  if (!(daysPerPeriod >= 7 && daysPerPeriod <= 180)) throw new RangeError('daysPerPeriod muss zwischen 7 und 180 liegen.');
  const endDay = startOfDay(endingAt);
  const currentStart = addDays(endDay, -(daysPerPeriod - 1));
  const previousStart = addDays(currentStart, -daysPerPeriod);
  const currentEnd = addSeconds(addDays(endDay, 1), -1);
  const previousEnd = addSeconds(currentStart, -1);
  const values = (r) => {
    const swims = actualSwims(data, r).filter((s) => s.reps.some((x) => x.completed));
    const strength = strengthIn(data, r).filter((w) => completedSetCount(w) > 0);
    const vbt = vbtIn(data, r);
    const reps = completedReps(swims);
    const sets = strength.flatMap((w) => w.sets.filter((s) => s.completed));
    const out = { swimCount: swims.length, strengthCount: strength.length, vbtCount: vbt.length };
    for (const k of Object.keys(COMPARISON_METRICS)) out[k] = null;
    if (swims.length) {
      out.swimSessions = swims.length;
      out.swimMeters = sum(swims.map(completedMeters));
      out.sprintMeters = sum(reps.filter((x) => x.intensity === 'sprint').map((x) => Math.max(0, x.distanceMeters)));
      out.timedSwimRepetitions = reps.filter((x) => isNum(x.actualSeconds) && x.actualSeconds > 0).length;
    }
    if (strength.length) {
      out.strengthWorkouts = strength.length;
      out.strengthSets = sets.length;
      out.strengthTonnageKg = sum(sets.map((s) => Math.max(0, s.reps) * Math.max(0, s.weightKg)));
    }
    if (vbt.length) out.vbtMeasurements = vbt.length;
    return out;
  };
  const prev = values({ start: previousStart, end: previousEnd });
  const cur = values({ start: currentStart, end: currentEnd });
  const comparisons = Object.entries(COMPARISON_METRICS).map(([metric, meta]) => {
    const old = prev[metric];
    const now = cur[metric];
    return {
      metric, title: meta.title, unit: meta.unit, previousValue: old, currentValue: now,
      absoluteChange: old !== null && now !== null ? now - old : null,
      percentageChange: old !== null && now !== null && old !== 0 ? ((now - old) / Math.abs(old)) * 100 : null
    };
  });
  const notes = [
    'Verglichen werden zwei gleich lange Zeiträume; nur abgeschlossene Schwimmreps und Kraftsätze zählen.',
    'Sprintmeter sind Teil des Schwimmumfangs und werden nicht zusätzlich zum Gesamtumfang addiert.',
    'Krafttrainingsvolumen ist die Summe aus Gewicht × Wiederholungen und kein physiologischer Belastungswert.',
    'VBT-Messungen werden gezählt, aber Geschwindigkeiten unterschiedlicher Übungen und Lasten nicht zu einem Gesamtwert vermischt.'
  ];
  if (cur.swimSessions === null) notes.push('Im aktuellen Zeitraum liegen keine abgeschlossenen Schwimmeinheiten vor.');
  if (cur.strengthWorkouts === null) notes.push('Im aktuellen Zeitraum liegen keine abgeschlossenen Kraftworkouts vor.');
  if (cur.vbtMeasurements === null) notes.push('Im aktuellen Zeitraum liegen keine VBT-Messungen vor.');
  notes.push('Ein prozentualer Vergleich wird nur bei dokumentiertem Vorperiodenwert größer null berechnet.');
  return {
    currentStart, currentEnd, previousStart, previousEnd,
    currentObservedSwimSessions: cur.swimCount, currentObservedStrengthWorkouts: cur.strengthCount, currentObservedVBTMeasurements: cur.vbtCount,
    comparisons, notes,
    comparison: (metric) => comparisons.find((c) => c.metric === metric) || null
  };
}

export function rangeDays(r) {
  return rangeIsValid(r) ? daysBetween(r.start, r.end) + 1 : 0;
}

export { isValidVBT };
