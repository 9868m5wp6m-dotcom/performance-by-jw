// Analytics ported from the Swift test suite edge cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/core/analytics/training.js';
import * as R from '../js/core/analytics/race.js';
import { vbtPerformance } from '../js/core/analytics/vbt.js';
import { performanceInsights, pearson, weeklySummaries, dailySnapshots, performanceExplorer, pairSeries } from '../js/core/analytics/insights.js';
import { nutritionInsights, bodyComposition, weeklyBodyWeight, proposeNutritionTargets } from '../js/core/analytics/nutrition.js';
import { coachRecommendations, dataQuality, coachAnswer, buildModelRequest, defaultAIConsent, coachContext } from '../js/core/analytics/coach.js';
import { generateSampleData } from '../js/core/sample.js';
import { addDays } from '../js/core/dates.js';
import { empty, swim, workout, meas, meal, wellness, race, vbt, d } from './helpers.mjs';

const range = (a, b) => ({ start: d(a), end: d(b) });

// ---------- Correlations ----------
test('correlation is computed from matched days (exactly 6 pairs, perfectly linear)', () => {
  const data = empty();
  for (let i = 0; i < 6; i++) {
    const day = `2026-01-0${i + 1}`;
    data.wellness.push(wellness(`${day}T07:00:00`, { sleepQuality: 4 + i }));
    data.swims.push(swim(`${day}T17:00:00`, [{ distanceMeters: 100, stroke: 'freestyle', actualSeconds: 70 - i }]));
  }
  const ins = performanceInsights(data, range('2026-01-01T00:00:00', '2026-01-06T23:59:59'));
  const c = ins.correlations.find((x) => x.id === 'sleep-pace');
  assert.ok(c, 'sleep-pace correlation exists');
  assert.equal(c.sampleCount, 6);
  assert.ok(Math.abs(c.coefficient + 1) < 1e-9, 'better sleep ↔ lower seconds');
  assert.equal(c.direction, 'negative');
  assert.ok(ins.limitations.some((l) => /keine Ursache/.test(l)));
});

test('correlation is suppressed below the minimum of 5 pairs and missing days are not zero', () => {
  const data = empty();
  for (let i = 0; i < 4; i++) {
    data.wellness.push(wellness(`2026-01-0${i + 1}T07:00:00`, { sleepQuality: 4 + i }));
    data.swims.push(swim(`2026-01-0${i + 1}T17:00:00`, [{ distanceMeters: 100, actualSeconds: 70 - i }]));
  }
  data.wellness.push(wellness('2026-01-06T07:00:00', { sleepQuality: 9 })); // no swim that day
  const ins = performanceInsights(data, range('2026-01-01T00:00:00', '2026-01-08T23:59:59'));
  assert.equal(ins.correlations.find((c) => c.id === 'sleep-pace'), undefined);
  assert.equal(ins.suppressed.find((c) => c.id === 'sleep-pace').sampleCount, 4);
  assert.equal(pearson([1, 1, 1], [1, 2, 3]), null, 'zero variance → no coefficient');
});

test('weekly summaries keep missing averages null', () => {
  const data = empty();
  data.swims.push(swim('2026-01-05T17:00:00', [{ distanceMeters: 200 }]));
  const weeks = weeklySummaries(dailySnapshots(data, range('2026-01-05T00:00:00', '2026-01-18T23:59:59')));
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].swimMeters, 200);
  assert.equal(weeks[1].averageSleepQuality, null);
  assert.equal(weeks[0].averageSwimSecondsPer100m, null);
});

test('explorer leaves days without data empty and pairs series by bucket', () => {
  const data = empty();
  data.measurements.push(meas('hrv', 60, '2026-01-01T07:00:00'), meas('hrv', 70, '2026-01-01T08:00:00'), meas('hrv', 65, '2026-01-03T07:00:00'));
  const ex = performanceExplorer(data, range('2026-01-01T00:00:00', '2026-01-04T23:59:59'), { metrics: ['hrv', 'swimMeters'] });
  const hrv = ex.series[0];
  assert.equal(hrv.points.length, 2, 'only observed days');
  assert.equal(hrv.points[0].value, 70, 'latest value of the day');
  assert.equal(hrv.coveragePercent, 50);
  assert.equal(ex.series[1].points.length, 0);
  assert.equal(pairSeries(ex.series[0], ex.series[1]).coefficient, null);
});

// ---------- Training ----------
test('weekly trend uses Monday weeks and keeps swim intensity and strength separate', () => {
  const data = empty();
  data.swims.push(swim('2026-01-05T17:00:00', [{ distanceMeters: 100, intensity: 'sprint' }, { distanceMeters: 400, intensity: 'aerobic1' }, { distanceMeters: 200, intensity: 'threshold' }]));
  data.swims.push(swim('2026-01-11T17:00:00', [{ distanceMeters: 300 }])); // Sunday, same week
  data.swims.push(swim('2026-01-12T07:00:00', [{ distanceMeters: 1000 }])); // Monday, next week
  data.strength.push(workout('2026-01-06T07:00:00', [{ exercise: 'K', reps: 5, weightKg: 100 }]));
  const t = T.weeklyTrainingTrend(data, { weeks: 2, endingAt: d('2026-01-14T12:00:00') });
  const [w1, w2] = t.weeks;
  assert.equal(w1.swimMeters, 1000);
  assert.equal(w1.sprintMeters, 100);
  assert.equal(w1.highIntensityMeters, 300);
  assert.equal(w1.strengthVolumeKg, 500);
  assert.equal(w2.swimMeters, 1000);
});

test('planned swims are ignored in performance; strength progression uses completed sets ≤ 12 reps only', () => {
  const data = empty();
  data.swims.push(swim('2026-01-05T17:00:00', [{ distanceMeters: 50, actualSeconds: 30 }]));
  data.swims.push(swim('2026-01-06T17:00:00', [{ distanceMeters: 50, actualSeconds: 20, completed: false }], { planned: true }));
  data.swims.push(swim('2026-01-07T17:00:00', [{ distanceMeters: 50, actualSeconds: 29 }], { courseMeters: 50 }));
  data.strength.push(workout('2026-01-05T07:00:00', [{ exercise: 'Bank', reps: 5, weightKg: 100 }, { exercise: 'Bank', reps: 20, weightKg: 60 }, { exercise: 'Bank', reps: 1, weightKg: 200, completed: false }]));
  const p = T.trainingPerformance(data);
  assert.equal(p.swimProgressions.length, 2, '25 m and 50 m course separated');
  assert.equal(p.timedSwimRepetitions, 2);
  const bank = p.strengthProgressions[0];
  assert.equal(bank.personalBestWeightKg, 100);
  assert.ok(Math.abs(bank.estimatedOneRepMaxKg - 116.667) < 0.01);
});

test('training load review does not treat unlogged weeks as zero', () => {
  const data = empty();
  // Only two of the four recent weeks have swims.
  data.swims.push(swim('2026-02-02T17:00:00', [{ distanceMeters: 2000 }]));
  data.swims.push(swim('2026-02-16T17:00:00', [{ distanceMeters: 4000 }]));
  const weeks = T.weeklyTrainingTrend(data, { weeks: 9, endingAt: d('2026-03-04T12:00:00') }).weeks;
  const r = T.trainingLoadReview(weeks, d('2026-03-04T12:00:00'));
  const swimDim = r.comparisons.find((c) => c.dimension === 'swimMeters');
  assert.equal(swimDim.recentObservedWeeks, 2);
  assert.equal(swimDim.recentAverage, 3000);
  assert.equal(swimDim.previousAverage, null);
  assert.equal(swimDim.changePercent, null);
});

test('plan audit matches same-day sessions 1:1 and reports extras', () => {
  const data = empty();
  data.swims.push(swim('2026-01-05T17:00:00', [{ distanceMeters: 3000 }]), swim('2026-01-05T19:00:00', [{ distanceMeters: 1000 }]));
  data.strength.push(workout('2026-01-07T07:00:00', [{ exercise: 'K', reps: 5, weightKg: 100 }]));
  const plan = { id: 'p', name: 'P', startDate: '2026-01-05T00:00:00', endDate: '2026-01-11T23:59:00', status: 'active', sessions: [
    { id: 's1', date: '2026-01-05T17:00:00', kind: 'swimming', title: 'A', plannedMeters: 3000, status: 'completed', swimReps: [], strengthSets: [] },
    { id: 's2', date: '2026-01-06T17:00:00', kind: 'swimming', title: 'B', plannedMeters: 3000, status: 'skipped', swimReps: [], strengthSets: [] },
    { id: 's3', date: '2026-01-07T07:00:00', kind: 'strength', title: 'C', plannedMeters: 0, status: 'completed', swimReps: [], strengthSets: [] }
  ] };
  const a = T.auditTrainingPlan(plan, data);
  assert.equal(a.matchedSessions, 2);
  assert.equal(a.unmatchedPlannedSessions, 1);
  assert.equal(a.extraActualSessions, 1, 'second swim on the same day is an extra');
  const matched = new Set(a.rows.map((r) => r.matchedActualID).filter(Boolean));
  assert.equal(matched.size, 2, 'no actual session matched twice');
});

test('periodization builder creates recovery and taper weeks and rejects invalid templates', () => {
  const w = T.buildPeriodization({ primaryGoal: '50 F', startDate: d('2026-01-05T00:00:00'), numberOfWeeks: 8, recoveryEvery: 4, taperWeeks: 2 });
  assert.equal(w.length, 8);
  assert.equal(w[3].phase, 'recovery');
  assert.deepEqual(w.slice(-2).map((x) => x.phase), ['taper', 'taper']);
  assert.ok(w[7].targetLoadPercent < w[6].targetLoadPercent);
  assert.deepEqual(T.buildPeriodization({ primaryGoal: '', startDate: d('2026-01-05'), numberOfWeeks: 8 }), []);
  assert.deepEqual(T.buildPeriodization({ primaryGoal: 'x', startDate: d('2026-01-05'), numberOfWeeks: 4, taperWeeks: 4 }), []);
});

test('period comparison keeps null and zero baselines apart', () => {
  const data = empty();
  data.swims.push(swim('2026-03-01T17:00:00', [{ distanceMeters: 1000, intensity: 'sprint' }]));
  data.swims.push(swim('2026-02-01T17:00:00', [{ distanceMeters: 800, intensity: 'aerobic1' }])); // previous period, no sprint
  const c = T.trainingPeriodComparison(data, { endingAt: d('2026-03-02T12:00:00'), daysPerPeriod: 28 });
  const m = c.comparison('swimMeters');
  assert.equal(m.currentValue, 1000);
  assert.equal(m.previousValue, 800);
  assert.equal(m.percentageChange, 25);
  const sprint = c.comparison('sprintMeters');
  assert.equal(sprint.previousValue, 0, 'documented period without sprint = 0');
  assert.equal(sprint.percentageChange, null, 'no percentage against a zero baseline');
  const vbtM = c.comparison('vbtMeasurements');
  assert.equal(vbtM.previousValue, null, 'undocumented domain stays null, not zero');
  assert.equal(vbtM.absoluteChange, null);
});

test('swim training quality uses ±3 % tolerance on completed reps with target and actual', () => {
  const data = empty();
  data.swims.push(swim('2026-01-05T17:00:00', [
    { distanceMeters: 50, targetSeconds: 30, actualSeconds: 30.8 }, // +2.7 % → on target
    { distanceMeters: 50, targetSeconds: 30, actualSeconds: 31.5 }, // +5 %
    { distanceMeters: 50, targetSeconds: 30, actualSeconds: null },
    { distanceMeters: 50, targetSeconds: 30, actualSeconds: 25, completed: false }
  ]));
  const q = T.swimTrainingQuality(data, range('2026-01-05T00:00:00', '2026-01-05T23:59:59'));
  assert.equal(q.targetedRepetitionCount, 2);
  assert.equal(q.onTargetRepetitionCount, 1);
  assert.equal(q.onTargetPercent, 50);
});

// ---------- Races ----------
test('race analytics separate events, courses and result types and analyse splits', () => {
  const rs = [
    race('50 m Freistil', '25m', 'official', 24.0, '2026-01-10T12:00:00', { splitsSeconds: [11.5, 12.5] }),
    race('50 m  freistil', '25m', 'official', 23.8, '2026-02-10T12:00:00'),
    race('50 m Freistil', '50m', 'official', 24.5, '2026-03-10T12:00:00'),
    race('50 m Freistil', '25m', 'trainingTest', 23.5, '2026-03-11T12:00:00'),
    race('4×50 m Freistil Staffel', '25m', 'relaySplit', 22.9, '2026-03-12T12:00:00')
  ];
  const p = R.racePerformance(rs);
  const s25 = p.eventSummaries.find((s) => s.id === '50 m freistil|25m');
  assert.equal(s25.officialBest.timeSeconds, 23.8, 'event names normalised');
  assert.equal(s25.trainingBest.timeSeconds, 23.5);
  assert.ok(Math.abs(s25.trainingMinusOfficialBestSeconds - -0.3) < 1e-9);
  assert.equal(p.eventSummaries.find((s) => s.id === '50 m freistil|50m').officialBest.timeSeconds, 24.5);
  const sp = R.analyseSplits(rs[0]);
  assert.equal(sp.lastMinusFirstSplitSeconds, 1);
  assert.equal(sp.splits[1].differenceFromPrevious, 1);
  const best = R.bestRaceTimes(rs);
  assert.ok(best.every((b) => b.resultType === 'official'), 'training tests and relay splits never become official bests');
});

test('race dashboard does not invent a training comparison when one type is missing', () => {
  const p = R.racePerformance([race('100 m Brust', '25m', 'official', 70, '2026-01-01T12:00:00')]);
  assert.equal(p.eventSummaries[0].trainingBest, null);
  assert.equal(p.eventSummaries[0].trainingMinusOfficialBestSeconds, null);
});

test('sprint analysis matches exact distance, stroke, course and sprint intensity; median of last 10', () => {
  const data = empty();
  const times = [12.4, 12.2, 12.0, 12.6, 12.1];
  times.forEach((t, i) => data.swims.push(swim(`2026-01-0${i + 1}T17:00:00`, [{ distanceMeters: 50, stroke: 'freestyle', intensity: 'sprint', actualSeconds: t * 2 }])));
  data.swims.push(swim('2026-01-07T17:00:00', [{ distanceMeters: 50, stroke: 'freestyle', intensity: 'aerobic1', actualSeconds: 20 }]));
  data.swims.push(swim('2026-01-08T17:00:00', [{ distanceMeters: 50, stroke: 'freestyle', intensity: 'sprint', actualSeconds: 21 }], { courseMeters: 50 }));
  const sp = R.sprintPerformance([race('50 m Freistil', '25m', 'official', 23.9, '2026-01-02T12:00:00')], data);
  const e = sp.events.find((x) => x.id === 'freestyle50|25m');
  assert.equal(e.trainingRepCount, 5);
  assert.equal(e.fastestTrainingRep.seconds, 24);
  assert.equal(e.recentTrainingRepMedian, 24.4);
  assert.ok(Math.abs(e.trainingRepMinusOfficialSeconds - 0.1) < 1e-9);
  assert.equal(sp.events.find((x) => x.id === 'freestyle50|50m').trainingRepCount, 1);
});

test('competition preparation uses official results of the same event and course only', () => {
  const goal = { id: 'g', competitionName: 'DM', competitionDate: '2026-02-20T09:00:00', event: '50 m Freistil', course: '25m', targetSeconds: 23.5, priority: true, notes: '' };
  const prep = R.competitionPreparation([goal], [race('50 m Freistil', '25m', 'trainingTest', 23.0, '2026-01-01T12:00:00'), race('50 m Freistil', '50m', 'official', 23.1, '2026-01-01T12:00:00'), race('50 m Freistil', '25m', 'official', 23.9, '2026-01-02T12:00:00')], { generatedAt: d('2026-02-10T09:00:00') });
  const u = prep.upcoming[0];
  assert.equal(u.officialPersonalBest.timeSeconds, 23.9);
  assert.ok(Math.abs(u.secondsToTarget - 0.4) < 1e-9);
  assert.equal(u.phase, 'taper');
  assert.equal(u.daysUntilCompetition, 10);
});

// ---------- VBT ----------
test('VBT never merges exercises or loads and computes velocity loss per set', () => {
  const t0 = d('2026-01-05T07:00:00');
  const at = (s) => addDays(t0, 0).getTime() + s * 1000;
  const ms = [
    vbt('w1', 's1', 'Bank', 80, 0.80, at(0)), vbt('w1', 's1', 'Bank', 80, 0.72, at(4)), vbt('w1', 's1', 'Bank', 80, 0.60, at(8)),
    vbt('w1', 's2', 'Bank', 80, 0.78, at(300)), vbt('w1', 's2', 'Bank', 80, 0.70, at(304)),
    vbt('w1', 's3', 'Bank', 90, 0.55, at(600)),
    vbt('w1', 's4', 'Kniebeuge', 80, 0.70, at(900))
  ];
  const p = vbtPerformance(ms);
  assert.equal(p.progressions.length, 3, 'Bank 80, Bank 90, Kniebeuge 80');
  const loss = p.velocityLossBySet.find((l) => l.strengthSetID === 's1');
  assert.equal(loss.repCount, 3);
  assert.ok(Math.abs(loss.percentage - 25) < 1e-9);
  assert.equal(p.velocityLossBySet.length, 2, 'single-rep sets have no loss value');
});

// ---------- Nutrition & body ----------
test('nutrition: missing days are not zero, approved target only, estimated expenditure is flagged', () => {
  const data = empty();
  data.meals.push(meal('2026-01-01T12:00:00', 2000), meal('2026-01-01T19:00:00', 800), meal('2026-01-03T12:00:00', 2500));
  data.measurements.push(meas('caloriesExpended', 3000, '2026-01-01T23:00:00', { origin: 'whoop', isEstimate: true }));
  const r = range('2026-01-01T00:00:00', '2026-01-04T23:59:59');
  const n = nutritionInsights(data.meals, data.measurements, { calories: 3000, proteinGrams: 1, carbohydrateGrams: 1, fatGrams: 1, approvedByUser: false }, r);
  assert.equal(n.loggedDays, 2);
  assert.equal(n.averageCalories, 2650);
  assert.equal(n.approvedTarget, null, 'unapproved target is ignored');
  const day1 = n.days.find((x) => x.key === '2026-01-01');
  assert.equal(day1.energyBalanceCalories, -200);
  assert.equal(day1.expenditureIsEstimate, true);
  assert.equal(n.days.find((x) => x.key === '2026-01-02').intakeCalories, null);
  assert.equal(n.balanceDays, 1);
});

test('body composition derives fat-free mass only from same-day values and weekly mean needs ≥ 2 readings', () => {
  const ms = [meas('bodyWeight', 80, '2026-01-05T07:00:00'), meas('bodyFatPercent', 15, '2026-01-05T07:05:00'), meas('bodyFatPercent', 14, '2026-01-07T07:00:00'), meas('bodyWeight', 81, '2026-01-12T07:00:00')];
  const bc = bodyComposition(ms);
  const s1 = bc.snapshots.find((s) => s.key === '2026-01-05');
  assert.equal(s1.fatFreeMassKg, 68);
  assert.equal(s1.derivedFatFreeMass, true);
  assert.equal(bc.snapshots.find((s) => s.key === '2026-01-07').fatFreeMassKg, null, 'no weight that day → nothing invented');
  assert.equal(bc.weightChangeKg, 1);
  const weekly = weeklyBodyWeight([...ms, meas('bodyWeight', 80.4, '2026-01-08T07:00:00')], d('2026-01-20T12:00:00'));
  assert.equal(weekly.length, 1);
  assert.equal(weekly[0].readingCount, 2);
  assert.ok(Math.abs(weekly[0].averageKg - 80.2) < 1e-9);
});

test('nutrition target proposal needs enough data and is never applied automatically', () => {
  const none = proposeNutritionTargets(empty(), { now: d('2026-01-30T12:00:00') });
  assert.equal(none.available, false);
  assert.ok(none.reasons.length >= 2);
  const sample = generateSampleData(d('2026-06-15T12:00:00'));
  const p = proposeNutritionTargets({ ...sample }, { now: d('2026-06-15T12:00:00') });
  assert.equal(p.available, true);
  assert.ok(p.calories > 1500 && p.calories < 5000, `plausible calories ${p.calories}`);
  assert.equal(sample.settings.targets.calories, 3100, 'proposal did not change approved target');
});

// ---------- Coach ----------
test('coach does not judge protein against an unapproved target and explains evidence', () => {
  const data = empty();
  for (let i = 1; i <= 7; i++) data.meals.push(meal(`2026-01-0${i}T12:00:00`, 2500, { proteinGrams: 60 }));
  const r = range('2026-01-01T00:00:00', '2026-01-07T23:59:59');
  const unapproved = coachRecommendations({ ...data, targets: { calories: 2500, proteinGrams: 180, carbohydrateGrams: 300, fatGrams: 80, approvedByUser: false } }, r);
  assert.ok(!unapproved.some((x) => x.category === 'nutrition' && /Protein/.test(x.title)));
  const approved = coachRecommendations({ ...data, targets: { calories: 2500, proteinGrams: 180, carbohydrateGrams: 300, fatGrams: 80, approvedByUser: true } }, r);
  const protein = approved.find((x) => /Protein/i.test(x.title));
  assert.ok(protein, 'protein recommendation with approved target');
  assert.ok(protein.evidence.length > 0);
  assert.equal(protein.requiresUserApproval, true);
});

test('data quality distinguishes missing and documented domains without treating missing nutrition as zero', () => {
  const data = empty();
  data.swims.push(swim('2026-01-28T17:00:00', [{ distanceMeters: 1000 }]));
  const q = dataQuality(data, d('2026-01-30T12:00:00'));
  assert.equal(q.domains.find((x) => x.id === 'training').level, 'complete');
  assert.equal(q.domains.find((x) => x.id === 'nutrition').level, 'missing');
  assert.match(q.domains.find((x) => x.id === 'nutrition').explanation, /nicht als null Kalorien/);
});

test('coach chat answers from local data and says when data is missing', () => {
  const a = coachAnswer('Wie viele Sprintmeter in den letzten 14 Tagen?', empty(), d('2026-01-30T12:00:00'));
  assert.equal(a.role, 'assistant');
  assert.ok(a.text.length > 10);
  const sample = generateSampleData(d('2026-06-15T12:00:00'));
  const b = coachAnswer('Bestzeiten', { ...sample, targets: sample.settings.targets }, d('2026-06-15T12:00:00'));
  assert.match(b.text, /\d/);
});

test('AI boundary: no request without consent; body data excluded by default', () => {
  const sample = generateSampleData(d('2026-06-15T12:00:00'));
  const ctx = coachContext({ ...sample, targets: sample.settings.targets }, range('2026-05-15T00:00:00', '2026-06-15T12:00:00'));
  assert.throws(() => buildModelRequest(ctx, defaultAIConsent()), /consentRequired/);
  const req = buildModelRequest(ctx, { ...defaultAIConsent(), enabled: true });
  assert.ok(JSON.stringify(req).length > 0);
  assert.equal(JSON.stringify(req).includes('"bodyMeasurements":[{'), false);
});
