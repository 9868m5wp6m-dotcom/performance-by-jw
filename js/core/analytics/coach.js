// Local, rule-based coach: recommendations, weekly/monthly/longitudinal reports,
// athlete review, data quality, adaptive plan review, control center and chat.
// Ported from CoachRecommendations, CoachContext, PerformanceControlCenter,
// MonthlyPerformanceReport, AthletePerformanceReview, AdaptiveTrainingReview,
// DataQuality and CoachChatEngine. Nothing here calls a remote model.
import { sum, mean, pctChange, isNum, fmt, fmtSigned, fmtPct, fmtSwimTime, fold, groupBy, localeCompare, normalizeEvent, minBy } from '../util.js';
import { startOfDay, startOfWeek, addDays, addSeconds, dayKey, inRange, toDate, formatDate, formatLongDate, lastDays } from '../dates.js';
import { completedMeters, plannedMeters, completedSetCount, completedTonnageKg, BODY_KINDS, MEASUREMENT_KINDS, PLANNED_KIND, COURSES, RESULT_TYPES } from '../model.js';
import {
  actualSwims, strengthIn, wellnessIn, vbtIn, trainingSummary, swimPerformanceSummary, strengthExerciseSummaries,
  weeklyTrainingTrend, trainingLoadReview, trainingPeriodComparison, trainingAdherence, plannedTrainingPreview
} from './training.js';
import { racePerformance, competitionPreparation, bestRaceTimes } from './race.js';
import { vbtPerformance } from './vbt.js';
import { nutritionInsights } from './nutrition.js';
import { performanceInsights } from './insights.js';
import { relationships, findingText } from './patterns.js';

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
export const CATEGORY_LABELS = { training: 'Training', recovery: 'Recovery', nutrition: 'Ernährung', dataQuality: 'Datenqualität', performance: 'Leistung' };
export const PRIORITY_LABELS = { high: 'Hoch', medium: 'Mittel', low: 'Niedrig' };

function rec(fields) {
  return { requiresUserApproval: true, status: 'proposed', ...fields, confidence: Math.min(1, Math.max(0, fields.confidence)) };
}
const f1 = (v) => fmt(v, 1);

export function wellnessAverages(checkIns) {
  if (!checkIns.length) return null;
  const avg = (k) => mean(checkIns.map((c) => c[k]));
  return { checkInCount: checkIns.length, fatigue: avg('fatigue'), soreness: avg('soreness'), motivation: avg('motivation'), legFatigue: avg('legFatigue'), upperBodyFatigue: avg('upperBodyFatigue'), sleepQuality: avg('sleepQuality') };
}

// ---------------- Recommendations (CoachRecommendationEngine) ----------------
export function coachRecommendations(data, r) {
  const checkIns = wellnessIn(data, r);
  const swims = actualSwims(data, r);
  const strength = strengthIn(data, r);
  const meals = (data.meals || []).filter((m) => inRange(m.date, r));
  const loggedDays = new Set(meals.map((m) => dayKey(m.date)));
  const out = [];
  if (checkIns.length >= 3) {
    const avgSleep = mean(checkIns.map((c) => c.sleepQuality));
    const avgFatigue = mean(checkIns.map((c) => c.fatigue));
    const avgLegs = mean(checkIns.map((c) => c.legFatigue));
    if (avgSleep <= 5.5) {
      out.push(rec({ id: 'recovery-sleep', category: 'recovery', priority: avgSleep <= 4.5 ? 'high' : 'medium', title: 'Schlafqualität genauer beobachten',
        observation: `Die durchschnittliche subjektive Schlafqualität liegt bei ${f1(avgSleep)}/10.`,
        rationale: 'Mehrere Check-ins zeigen eine niedrige Schlafqualität. Das ist ein relevantes Erholungssignal, aber allein keine Diagnose und keine automatische Trainingsfreigabe.',
        suggestedNextStep: 'Prüfe für die nächsten Tage Schlafdauer, Regelmäßigkeit und dein tatsächliches Erholungsgefühl. Beurteile harte Einheiten gemeinsam mit deinem Coach.',
        evidence: [`${checkIns.length} Check-ins im ausgewählten Zeitraum`, `Mittelwert Schlafqualität: ${f1(avgSleep)}/10`], confidence: 0.78 }));
    }
    if (avgFatigue >= 7 || avgLegs >= 7) {
      out.push(rec({ id: 'recovery-fatigue', category: 'recovery', priority: avgFatigue >= 8 || avgLegs >= 8 ? 'high' : 'medium', title: 'Ermüdung im Trainingskontext prüfen',
        observation: `Müdigkeit ${f1(avgFatigue)}/10 · Beinermüdung ${f1(avgLegs)}/10.`,
        rationale: 'Die subjektive Ermüdung ist im betrachteten Zeitraum erhöht. Eine einzelne Skala reicht nicht aus, um Trainingsbelastung sicher anzupassen.',
        suggestedNextStep: 'Vergleiche die Werte mit den letzten Einheiten und bespreche eine mögliche Anpassung, bevor du Sprint- oder Kraftvolumen erhöhst.',
        evidence: [`${checkIns.length} Wellness-Check-ins`, `Mittelwert Müdigkeit: ${f1(avgFatigue)}/10`, `Mittelwert Beinermüdung: ${f1(avgLegs)}/10`], confidence: 0.72 }));
    }
  }
  const target = data.targets;
  if (target && target.approvedByUser) {
    const days = [...groupBy(meals, (m) => dayKey(m.date)).values()];
    if (days.length >= 4 && target.proteinGrams > 0) {
      const avgProtein = mean(days.map((d) => sum(d.map((m) => m.proteinGrams))));
      if (avgProtein < target.proteinGrams * 0.9) {
        out.push(rec({ id: 'nutrition-protein', category: 'nutrition', priority: 'medium', title: 'Protein-Zielerreichung überprüfen',
          observation: `Ø ${fmt(avgProtein)} g Protein an ${days.length} dokumentierten Tagen; freigegebenes Ziel ${fmt(target.proteinGrams)} g.`,
          rationale: 'Der dokumentierte Durchschnitt liegt unter 90 % deines ausdrücklich freigegebenen Ziels. Nicht dokumentierte Tage werden nicht als Null gewertet.',
          suggestedNextStep: 'Prüfe zunächst, ob alle Mahlzeiten vollständig erfasst wurden. Wenn die Einträge stimmen, kannst du deine Mahlzeitenverteilung überprüfen.',
          evidence: [`${days.length} Tage mit mindestens einer Mahlzeit`, `Freigegebenes Proteinziel: ${fmt(target.proteinGrams)} g/Tag`], confidence: 0.82 }));
      }
    }
  }
  if (loggedDays.size < 4) {
    out.push(rec({ id: 'data-nutrition-coverage', category: 'dataQuality', priority: 'low', title: 'Ernährungsdaten vervollständigen',
      observation: `Nur ${loggedDays.size} Tage mit Mahlzeiteneinträgen im Zeitraum.`,
      rationale: 'Die Datenbasis reicht noch nicht für eine verlässliche Bewertung der durchschnittlichen Energie- und Makrozufuhr.',
      suggestedNextStep: 'Erfasse Mahlzeiten möglichst regelmäßig, bevor du aus dem Kalorien- oder Makrotrend Anpassungen ableitest.',
      evidence: [`${loggedDays.size} dokumentierte Ernährungstage`], confidence: 0.95, requiresUserApproval: false }));
  }
  const trainingDays = new Set([...swims.map((s) => dayKey(s.date)), ...strength.map((w) => dayKey(w.date))]);
  if (!trainingDays.size && !checkIns.length) {
    out.push(rec({ id: 'data-baseline', category: 'dataQuality', priority: 'low', title: 'Erste Trainings- und Recovery-Daten erfassen',
      observation: 'Im ausgewählten Zeitraum liegen noch keine Trainings- oder Wellnessdaten vor.',
      rationale: 'Ohne Verlauf kann der Coach keine individuellen Muster oder sinnvollen Veränderungen erkennen.',
      suggestedNextStep: 'Beginne mit absolvierten Einheiten und einem täglichen kurzen Wellness-Check-in.',
      evidence: ['Keine absolvierten Trainingstage', 'Keine Wellness-Check-ins'], confidence: 1, requiresUserApproval: false }));
  }
  const sprintMeters = sum(swims.flatMap((s) => s.reps).filter((x) => x.completed && x.intensity === 'sprint').map((x) => x.distanceMeters));
  const legs = checkIns.map((c) => c.legFatigue);
  if (sprintMeters > 0 && legs.length >= 3 && mean(legs) >= 7) {
    out.push(rec({ id: 'training-sprint-load', category: 'training', priority: 'medium', title: 'Sprintqualität und Beinermüdung gemeinsam bewerten',
      observation: `Es wurden ${fmt(sprintMeters)} Sprintmeter absolviert, während die mittlere Beinermüdung erhöht war.`,
      rationale: 'Die Kombination kann für die Trainingssteuerung relevant sein. Aus den vorhandenen Daten lässt sich jedoch keine Ursache ableiten.',
      suggestedNextStep: 'Prüfe, ob die Sprintmeter mit guter Geschwindigkeit und Technik absolviert wurden. Qualität sollte wichtiger sein als zusätzliche Wiederholungen.',
      evidence: [`Sprintmeter: ${fmt(sprintMeters)} m`, `${legs.length} Check-ins zur Beinermüdung`], confidence: 0.68 }));
  }
  // Freestyle pace change between first and second half of the range (≥ 3 reps each, ≥ 3 % slower).
  const midpoint = new Date((toDate(r.start).getTime() + toDate(r.end).getTime()) / 2);
  const timed = swims.flatMap((s) => s.reps.filter((x) => x.completed && x.stroke === 'freestyle' && isNum(x.actualSeconds) && x.actualSeconds > 0 && x.distanceMeters > 0)
    .map((x) => [toDate(s.date), (x.actualSeconds / x.distanceMeters) * 100]));
  const earlier = timed.filter(([d]) => d < midpoint).map(([, v]) => v);
  const later = timed.filter(([d]) => d >= midpoint).map(([, v]) => v);
  if (earlier.length >= 3 && later.length >= 3) {
    const ea = mean(earlier); const la = mean(later);
    const change = ((la - ea) / ea) * 100;
    if (change >= 3) {
      const avgLegs = checkIns.length ? mean(checkIns.map((c) => c.legFatigue)) : null;
      const elevated = checkIns.length >= 3 && (avgLegs ?? 0) >= 7;
      out.push(rec({ id: 'performance-freestyle-pace-decline', category: 'performance', priority: elevated ? 'high' : 'medium',
        title: elevated ? 'Schwimmtempo und Beinermüdung gemeinsam prüfen' : 'Veränderung im getimten Freistiltempo prüfen',
        observation: `Das mittlere normierte Freistiltempo war im zweiten Zeitraum ${f1(change)} % langsamer (${fmt(la, 2)} statt ${fmt(ea, 2)} s/100 m).`,
        rationale: elevated
          ? 'Im selben Auswertungszeitraum ist auch die dokumentierte Beinermüdung erhöht. Das ist ein gemeinsames Auffälligkeitssignal, aber kein Beleg für einen ursächlichen Zusammenhang.'
          : 'Die getimten Wiederholungen zeigen eine Veränderung. Unterschiedliche Trainingsinhalte, Distanzen, Pausen und Bedingungen können das Tempo beeinflussen.',
        suggestedNextStep: 'Vergleiche nur möglichst ähnliche Wiederholungen hinsichtlich Distanz, Intensität, Pause und Beckenbedingungen. Prüfe die Technik und bespreche anhaltende Auffälligkeiten mit deinem Coach.',
        evidence: [`${earlier.length} getimte Freistil-Reps im ersten Zeitraum`, `${later.length} getimte Freistil-Reps im zweiten Zeitraum`, `Früher Ø ${fmt(ea, 2)} s/100 m · später Ø ${fmt(la, 2)} s/100 m`,
          ...(elevated ? [`${checkIns.length} Wellness-Check-ins · Beinermüdung Ø ${f1(avgLegs)}/10`] : [])],
        confidence: elevated ? 0.72 : 0.62 }));
    }
  }
  return out.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
}

// ---------------- Weekly report ----------------
function periodTraining(data, r) {
  const swims = actualSwims(data, r);
  const strength = strengthIn(data, r);
  return {
    sessionCount: swims.length, plannedMeters: sum(swims.map(plannedMeters)), completedMeters: sum(swims.map(completedMeters)),
    strengthWorkoutCount: strength.length, completedStrengthSets: sum(strength.map(completedSetCount)), completedTonnageKg: sum(strength.map(completedTonnageKg))
  };
}

export function weeklyReport(data, now = new Date()) {
  const thisWeek = startOfWeek(now);
  const prevStart = addDays(thisWeek, -7);
  const cur = { start: thisWeek, end: now };
  const prev = { start: prevStart, end: addSeconds(thisWeek, -1) };
  const ct = periodTraining(data, cur); const pt = periodTraining(data, prev);
  const nutritionDays = (r) => new Set((data.meals || []).filter((m) => inRange(m.date, r)).map((m) => dayKey(m.date))).size;
  const cw = wellnessIn(data, cur).length; const pw = wellnessIn(data, prev).length;
  const swimChange = pctChange(ct.completedMeters, pt.completedMeters);
  const strengthChange = pctChange(ct.strengthWorkoutCount, pt.strengthWorkoutCount);
  const observations = [
    swimChange !== null ? `Schwimmumfang gegenüber der Vorwoche: ${fmtPct(swimChange)}.` : 'Schwimmumfang ist nicht vergleichbar, weil in der Vorwoche kein abgeschlossener Meterumfang vorliegt.',
    strengthChange !== null ? `Kraftworkouts gegenüber der Vorwoche: ${fmtPct(strengthChange)}.` : 'Kraftworkouts sind nicht vergleichbar, weil in der Vorwoche kein Workout erfasst wurde.',
    `Ernährung dokumentiert: ${nutritionDays(cur)} Tage aktuell · ${nutritionDays(prev)} Tage vorher.`,
    `Wellness-Check-ins: ${cw} aktuell · ${pw} vorher.`
  ];
  return {
    currentWeek: ct, previousWeek: pt, currentRange: cur, previousRange: prev,
    currentWeekLoggedNutritionDays: nutritionDays(cur), previousWeekLoggedNutritionDays: nutritionDays(prev),
    currentWeekWellnessCheckIns: cw, previousWeekWellnessCheckIns: pw,
    swimMeterChangePercent: swimChange, strengthWorkoutChangePercent: strengthChange,
    headline: ct.sessionCount === 0 && ct.strengthWorkoutCount === 0 ? 'Diese Woche sind noch keine absolvierten Trainingseinheiten dokumentiert.' : 'Dein Wochenbericht ist erstellt – Umfang und Datenabdeckung sind getrennt ausgewiesen.',
    observations,
    limitations: ['Die aktuelle Woche ist gegebenenfalls noch nicht abgeschlossen.', 'Prozentänderungen werden nur berechnet, wenn der Vorwochenwert größer als null ist.', 'Der Bericht beschreibt dokumentierte Daten und gibt keine automatische Trainingsfreigabe.']
  };
}

// ---------------- Longitudinal 8-week analysis ----------------
export function longitudinalReport(data, now = new Date()) {
  const trend = weeklyTrainingTrend(data, { weeks: 8, endingAt: now });
  const values = trend.weeks;
  const current = values[values.length - 1] || null;
  const previous = values.length > 1 ? values[values.length - 2] : null;
  const recentFour = values.slice(-4);
  const priorFour = values.slice(0, -4).slice(-4);
  const block = (weeks) => (weeks.length === 4 && weeks.every((w) => w.swimSessions > 0) ? mean(weeks.map((w) => w.swimMeters)) : null);
  const recentMean = block(recentFour); const priorMean = block(priorFour);
  const observations = []; const recommendations = [];
  const swimChange = pctChange(current?.swimMeters, previous?.swimMeters);
  observations.push(swimChange !== null ? `Schwimmumfang der letzten Kalenderwoche: ${fmtPct(swimChange)} gegenüber der Vorwoche.` : 'Schwimmumfang ist zwischen den letzten beiden Wochen noch nicht prozentual vergleichbar.');
  const sprintChange = pctChange(current?.sprintMeters, previous?.sprintMeters);
  if (sprintChange !== null) observations.push(`Dokumentierte Sprintmeter: ${fmtPct(sprintChange)} gegenüber der Vorwoche.`);
  const setChange = pctChange(current?.completedStrengthSets, previous?.completedStrengthSets);
  if (setChange !== null) observations.push(`Abgeschlossene Kraftsätze: ${fmtPct(setChange)} gegenüber der Vorwoche.`);
  if (recentMean !== null && priorMean !== null && priorMean > 0) {
    const delta = ((recentMean - priorMean) / priorMean) * 100;
    observations.push(`Vier-Wochen-Mittel Schwimmumfang: ${fmt(recentMean)} m/Woche gegenüber ${fmt(priorMean)} m/Woche im vorherigen Vier-Wochen-Block (${fmtPct(delta)}).`);
    if (delta >= 30) {
      recommendations.push(rec({ id: 'longitudinal-swim-rise', category: 'training', priority: delta >= 50 ? 'high' : 'medium', title: 'Mehrwöchigen Umfangsanstieg prüfen',
        observation: `Das mittlere Wochenvolumen ist im jüngsten Vier-Wochen-Block um ${f1(delta)} % gestiegen.`,
        rationale: 'Ein steigender Umfang ist nicht automatisch problematisch oder leistungsfördernd. Der Verlauf ist aber ein sinnvoller Anlass, Intensitätsverteilung, subjektive Erholung und die tatsächliche Trainingsqualität gemeinsam zu prüfen.',
        suggestedNextStep: 'Vergleiche die vier Wochen mit deinem Trainingsziel und stimme notwendige Anpassungen mit deinem Trainer ab. Es wird keine automatische Reduktion vorgeschlagen.',
        evidence: [`Jüngster Vier-Wochen-Mittelwert: ${fmt(recentMean)} m/Woche`, `Vorheriger Vier-Wochen-Mittelwert: ${fmt(priorMean)} m/Woche`], confidence: 0.70 }));
    }
  }
  if (recentFour.length && recentFour.every((w) => w.recoveryCheckIns === 0)) {
    observations.push('In den letzten vier dargestellten Wochen sind keine Wellness-Check-ins dokumentiert.');
    if (recentFour.some((w) => w.swimSessions > 0 || w.strengthWorkouts > 0)) {
      recommendations.push(rec({ id: 'longitudinal-recovery-coverage', category: 'dataQuality', priority: 'medium', title: 'Recovery-Daten regelmäßiger erfassen',
        observation: 'Training ist dokumentiert, aber in den letzten vier Kalenderwochen fehlen Wellness-Check-ins.',
        rationale: 'Ohne regelmäßige subjektive Rückmeldungen kann der Coach Belastungsentwicklung und Erholung nur eingeschränkt gemeinsam beurteilen.',
        suggestedNextStep: 'Erfasse den Daily Status möglichst regelmäßig, damit Trends über mehrere Wochen vergleichbar werden.',
        evidence: ['0 Wellness-Check-ins in den letzten vier dargestellten Wochen', 'Trainingsdaten sind im selben Zeitraum vorhanden'], confidence: 0.92 }));
    }
  }
  const recent = wellnessIn(data, { start: startOfDay(addDays(now, -27)), end: now });
  if (recent.length >= 3) {
    const af = mean(recent.map((c) => c.fatigue)); const al = mean(recent.map((c) => c.legFatigue));
    if (af >= 7 || al >= 7) {
      recommendations.push(rec({ id: 'longitudinal-fatigue', category: 'recovery', priority: af >= 8 || al >= 8 ? 'high' : 'medium', title: 'Ermüdung über mehrere Wochen beobachten',
        observation: `Die letzten 28 Tage zeigen ${f1(af)}/10 Müdigkeit und ${f1(al)}/10 Beinermüdung im Mittel.`,
        rationale: 'Mehrere Check-ins zeigen erhöhte subjektive Ermüdung. Das ist ein Kontextsignal, aber keine Diagnose und keine automatische Trainingsfreigabe.',
        suggestedNextStep: 'Prüfe den Verlauf gemeinsam mit Trainingsqualität, Schlaf und deinem Coach, bevor du Belastung erhöhst.',
        evidence: [`${recent.length} Check-ins in den letzten 28 Tagen`, `Müdigkeit ${f1(af)}/10 · Beinermüdung ${f1(al)}/10`], confidence: 0.76 }));
    }
  }
  return {
    generatedAt: now, weeks: values,
    currentVsPreviousSwimPercent: swimChange, currentVsPreviousStrengthSetsPercent: setChange, currentVsPreviousSprintMetersPercent: sprintChange,
    recentFourWeekAverageSwimMeters: recentMean, previousFourWeekAverageSwimMeters: priorMean,
    recoveryCoverageTrend: values.map((w) => w.recoveryCheckIns), observations, recommendations,
    limitations: ['Wochenwerte sind Kalenderwochen und können bei der aktuellen Woche unvollständig sein.',
      'Vier-Wochen-Vergleiche benötigen vollständige Datenblöcke; fehlende Trainingseinträge werden nicht als sichere Nullbelastung interpretiert.',
      'Mehr Umfang bedeutet nicht automatisch bessere Leistungsfähigkeit.',
      'Belastungskennzahlen werden getrennt dargestellt; es wird kein künstlicher Gesamtbelastungswert gebildet.',
      'Diese Analyse ersetzt keine individuelle Trainingsentscheidung oder Abstimmung mit dem Coach.']
  };
}

// ---------------- Monthly 30 + 30 report ----------------
export function monthlyReport(data, now = new Date()) {
  const today = startOfDay(now);
  const end = addSeconds(addDays(today, 1), -1);
  const currentStart = addDays(today, -29);
  const previousStart = addDays(today, -59);
  const period = (r) => {
    const swims = actualSwims(data, r);
    const strength = strengthIn(data, r);
    const weights = (data.measurements || []).filter((m) => m.kind === 'bodyWeight' && inRange(m.measuredAt, r)).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
    return {
      start: r.start, end: r.end, swimSessions: swims.length, swimMeters: sum(swims.map(completedMeters)),
      sprintMeters: sum(swims.flatMap((s) => s.reps).filter((x) => x.completed && x.intensity === 'sprint').map((x) => x.distanceMeters)),
      strengthWorkouts: strength.length, strengthSets: sum(strength.map(completedSetCount)),
      nutritionDays: new Set((data.meals || []).filter((m) => inRange(m.date, r)).map((m) => dayKey(m.date))).size,
      wellnessCheckIns: wellnessIn(data, r).length,
      raceResults: (data.races || []).filter((x) => inRange(x.date, r)).length,
      bodyWeightChangeKg: weights.length > 1 ? weights[weights.length - 1].value - weights[0].value : null
    };
  };
  const current = period({ start: currentStart, end });
  const previous = period({ start: previousStart, end: addSeconds(currentStart, -1) });
  const observations = [];
  const change = (c, p, label) => {
    if (!(p > 0)) observations.push(`${label}: kein belastbarer Vorperiodenvergleich, da zuvor kein Wert dokumentiert wurde.`);
    else observations.push(`${label}: ${fmtPct(((c - p) / p) * 100)} gegenüber den vorherigen 30 Tagen.`);
  };
  change(current.swimMeters, previous.swimMeters, 'Abgeschlossene Schwimmmeter');
  change(current.strengthWorkouts, previous.strengthWorkouts, 'Kraftworkouts');
  observations.push(`Dokumentation aktuell: ${current.nutritionDays} Ernährungstage und ${current.wellnessCheckIns} Check-ins.`);
  observations.push(current.bodyWeightChangeKg !== null ? `Gewichtsveränderung innerhalb des aktuellen Zeitraums: ${fmtSigned(current.bodyWeightChangeKg, 2)} kg.` : 'Für eine Gewichtstrend-Aussage sind mindestens zwei Körpergewichtsmessungen im aktuellen Zeitraum erforderlich.');
  return {
    generatedAt: now, current, previous, observations,
    limitations: ['Verglichen werden zwei feste Zeitfenster von jeweils 30 Tagen, keine Kalendermonate.',
      'Gewichtsveränderung beschreibt den Unterschied zwischen erster und letzter dokumentierter Messung; sie ist kein geglätteter Trend.',
      'Sprintmeter sind Teil des gesamten Schwimmumfangs und werden nicht zusätzlich addiert.',
      'Der Bericht beschreibt dokumentierte Daten und stellt keine Kausalität oder Trainingsfreigabe fest.']
  };
}

// ---------------- Coach context (data package for a possible future model) ----------------
export function coachContext(data, r, generatedAt = new Date()) {
  const swims = actualSwims(data, r);
  const strength = strengthIn(data, r);
  const meals = (data.meals || []).filter((m) => inRange(m.date, r));
  const checkIns = wellnessIn(data, r);
  const measurements = (data.measurements || []).filter((m) => inRange(m.measuredAt, r));
  const races = (data.races || []).filter((x) => inRange(x.date, r));
  const best = [...groupBy(races, (x) => `${normalizeEvent(x.event)}|${x.course}|${x.resultType}`).values()].map((g) => minBy(g, (x) => x.timeSeconds));
  return {
    generatedAt, rangeStart: r.start, rangeEnd: r.end,
    coverage: { swimSessions: swims.length, strengthWorkouts: strength.length, meals: meals.length, wellnessCheckIns: checkIns.length, measurements: measurements.length, raceResults: races.length },
    training: trainingSummary(data, r), wellness: wellnessAverages(checkIns),
    nutrition: nutritionInsights(data.meals || [], data.measurements || [], data.targets || null, r, data.supplementIntakes || []),
    bodyMeasurements: measurements.filter((m) => BODY_KINDS.includes(m.kind)),
    bestRaceTimes: best.sort((a, b) => localeCompare(a.event, b.event)),
    performanceInsights: performanceInsights(data, r),
    dataQualityRules: [
      'Keine Datenpunkte erfinden oder fehlende Einträge als Null interpretieren.',
      'Quelle, Einheit, Messzeitpunkt und Schätzstatus bei Messwerten erhalten.',
      'Korrelationen nicht als Ursache-Wirkungs-Beziehungen darstellen.',
      'Keine Trainings-, Ernährungs- oder Zieländerung ohne ausdrückliche Nutzerfreigabe.',
      'Bei widersprüchlichen oder unvollständigen Daten Unsicherheit offen benennen.'
    ]
  };
}

// ---------------- Athlete performance review ----------------
export function athleteReview(data, now = new Date()) {
  const r30 = { start: startOfDay(addDays(now, -29)), end: now };
  const ctx = coachContext(data, r30, now);
  const period = trainingPeriodComparison(data, { endingAt: now, daysPerPeriod: 28 });
  const load = trainingLoadReview(weeklyTrainingTrend(data, { weeks: 9, endingAt: now }).weeks, now);
  const longitudinal = longitudinalReport(data, now);
  const monthly = monthlyReport(data, now);
  const observations = [];
  const swim = period.comparison('swimMeters');
  if (swim.previousValue !== null && swim.currentValue !== null && swim.percentageChange !== null) observations.push(`Schwimmen: ${fmt(swim.currentValue)} m in den letzten 28 Tagen gegenüber ${fmt(swim.previousValue)} m zuvor (${fmtPct(swim.percentageChange)}).`);
  else if (swim.currentValue !== null) observations.push(`Schwimmen: ${fmt(swim.currentValue)} m dokumentiert; die Vorperiode ist nicht prozentual vergleichbar.`);
  else observations.push('Für die letzten 28 Tage sind keine abgeschlossenen Schwimmreps dokumentiert.');
  const sprint = period.comparison('sprintMeters');
  if (sprint.currentValue !== null) observations.push(`Davon entfallen ${fmt(sprint.currentValue)} m auf dokumentierte Sprintreps.`);
  const sets = period.comparison('strengthSets');
  if (sets.currentValue !== null && sets.previousValue !== null) observations.push(`Kraft: ${fmt(sets.currentValue)} abgeschlossene Sätze gegenüber ${fmt(sets.previousValue)} in der Vorperiode.`);
  else if (sets.currentValue !== null) observations.push(`Kraft: ${fmt(sets.currentValue)} abgeschlossene Sätze; kein belastbarer Vorperiodenvergleich.`);
  else observations.push('Für die letzten 28 Tage sind keine abgeschlossenen Kraftsätze dokumentiert.');
  const notable = load.comparisons.filter((c) => c.changePercent !== null && Math.abs(c.changePercent) >= 20);
  for (const item of notable) observations.push(`${item.title}: durchschnittlich ${fmtPct(item.changePercent)} im jüngsten gegenüber dem vorherigen Vier-Wochen-Block.`);
  if (!notable.length) observations.push('Die Acht-Wochen-Trainingslastanalyse zeigt bei ausreichend dokumentierten Kennzahlen keine Veränderung von mindestens 20 %.');
  const c = ctx.coverage;
  observations.push(`Datenabdeckung: ${c.swimSessions} Schwimmeinheiten, ${c.strengthWorkouts} Kraftworkouts, ${c.wellnessCheckIns} Wellness-Check-ins und ${c.meals} Mahlzeiteneinträge im 30-Tage-Fenster.`);
  if (c.wellnessCheckIns < 3) observations.push('Recovery-Einordnung eingeschränkt: weniger als drei Wellness-Check-ins im betrachteten Zeitraum.');
  if (c.meals < 5) observations.push('Ernährungseinordnung eingeschränkt: nur wenige Mahlzeiteneinträge vorhanden.');
  return {
    generatedAt: now, training28Day: period, trainingLoad8Week: load, longitudinal8Week: longitudinal, monthly30Day: monthly, dataCoverage: c, observations,
    limitations: [
      'Der Bericht wertet dokumentierte Daten aus. Nicht erfasste Einheiten oder Messungen werden nicht als Null interpretiert.',
      'Sprintmeter sind Teil des Schwimmumfangs; Krafttonnage ist Gewicht × Wiederholungen und kein physiologischer Load-Score.',
      'Die Acht-Wochen-Analyse nutzt vollständig abgeschlossene Montag-bis-Sonntag-Wochen und trennt Schwimmen und Kraft.',
      'Recovery- und Ernährungsaussagen hängen von der jeweiligen Dokumentationsabdeckung ab.',
      'Zusammenhänge und zeitliche Veränderungen belegen keine Ursache-Wirkung-Beziehung.',
      'Es gibt keinen Gesamt-Readiness- oder Performance-Score und keine automatische Änderung von Trainings- oder Ernährungszielen.'
    ]
  };
}

// ---------------- Adaptive plan review ----------------
export function adaptiveTrainingReview(plan, data, now = new Date()) {
  const goalReport = competitionPreparation(data.goals || [], data.races || [], { generatedAt: now });
  const next = goalReport.upcoming[0] || null;
  const history = weeklyTrainingTrend(data, { weeks: 9, endingAt: now }).weeks;
  const preview = plannedTrainingPreview(plan, history, now);
  const recent = wellnessIn(data, { start: new Date(toDate(now).getTime() - 7 * 86_400_000), end: now });
  const fatigue = mean(recent.map((c) => c.fatigue)); const legs = mean(recent.map((c) => c.legFatigue)); const sleep = mean(recent.map((c) => c.sleepQuality));
  const concern = recent.length >= 3 && ((fatigue ?? 0) >= 7 || (legs ?? 0) >= 7 || (sleep ?? 10) <= 4);
  const suggestions = [];
  if (next) {
    const d = next.daysUntilCompetition;
    suggestions.push({ id: 'competition-phase', severity: d <= 14 ? 'caution' : 'information',
      title: d <= 14 ? 'Wettkampfnahe Phase: Plan überprüfen' : d <= 42 ? 'Wettkampfspezifischen Fokus prüfen' : 'Aufbauphase bis zum Zielwettkampf',
      observation: `${next.goal.competitionName} · ${next.goal.event} · noch ${d} Tage · Phase: ${next.phaseTitle}.`,
      suggestedAction: d <= 14 ? 'Prüfe mit deinem Coach, ob die geplanten Einheiten bereits zu deinem vereinbarten Taper passen. Der Report reduziert den Plan nicht automatisch.'
        : d <= 42 ? 'Prüfe mit deinem Coach, ob die geplanten Inhalte und Intensitäten zu deiner Zielstrecke passen. Es wird keine Einheit automatisch geändert.'
          : 'Nutze die Zielzeit als langfristige Orientierung und überprüfe den Wochenfokus regelmäßig anhand deiner dokumentierten Entwicklung.',
      evidence: [`Zielzeit: ${fmtSwimTime(next.goal.targetSeconds)} s`, `Becken: ${COURSES[next.goal.course]}`] });
  }
  const pm = preview.metrics.find((m) => m.key === 'swimMeters');
  const ps = preview.metrics.find((m) => m.key === 'strengthSessions');
  const jump = [pm?.differencePercent, ps?.differencePercent].some((v) => v !== null && v !== undefined && v >= 25);
  const recoveryEvidence = [`${recent.length} Check-ins in den letzten sieben Tagen`, `Müdigkeit Ø ${f1(fatigue ?? 0)}/10 · Beinermüdung Ø ${f1(legs ?? 0)}/10 · Schlafqualität Ø ${f1(sleep ?? 0)}/10`];
  if (jump && concern) {
    suggestions.push({ id: 'planned-load-recovery-conflict', severity: 'high', title: 'Geplante Steigerung bei erhöhten Erholungssignalen',
      observation: 'Mindestens ein geplanter Wochenumfang liegt 25 % oder mehr über dem dokumentierten Mittel; gleichzeitig sind subjektive Erholungssignale auffällig.',
      suggestedAction: 'Besprich Umfang, Intensität und Prioritäten der kommenden Woche mit deinem Coach. Die Daten rechtfertigen keine automatische Anpassung und bilden keine physiologische Belastungsmessung ab.',
      evidence: [pm?.differencePercent != null ? `Geplante Schwimmmeter: ${fmtPct(pm.differencePercent, 0)} gegenüber Wochenmittel.` : null, ps?.differencePercent != null ? `Geplante Krafteinheiten: ${fmtPct(ps.differencePercent, 0)} gegenüber Wochenmittel.` : null].filter(Boolean).concat(recoveryEvidence) });
  } else if (jump) {
    suggestions.push({ id: 'planned-load-rise', severity: 'caution', title: 'Geplante Wochensteigerung kontrollieren', observation: 'Mindestens ein geplanter Umfang liegt 25 % oder mehr über dem dokumentierten Wochenmittel.',
      suggestedAction: 'Prüfe, ob die Steigerung beabsichtigt ist und zur aktuellen Trainingsphase passt. Einheitenzahlen und Meter sind keine physiologische Last.', evidence: preview.observations });
  } else if (concern) {
    suggestions.push({ id: 'recovery-check', severity: 'caution', title: 'Erholung vor der nächsten Belastungswoche prüfen', observation: 'Die subjektiven Check-ins zeigen im letzten Sieben-Tage-Zeitraum auffällige Werte.',
      suggestedAction: 'Beurteile die nächste intensive Einheit anhand deines tatsächlichen Befindens und bespreche anhaltende Auffälligkeiten mit deinem Coach.', evidence: recoveryEvidence });
  }
  if (recent.length < 3) {
    suggestions.push({ id: 'recovery-data-gap', severity: 'information', title: 'Recovery-Datenbasis erweitern', observation: `Nur ${recent.length} Wellness-Check-ins in den letzten sieben Tagen.`,
      suggestedAction: 'Erfasse möglichst regelmäßig dein subjektives Befinden. Bei wenigen Einträgen werden keine Recovery-Warnsignale abgeleitet.', evidence: ['Mindestens drei Check-ins sind für diese Regel erforderlich.'] });
  }
  if (!suggestions.length) {
    suggestions.push({ id: 'stable-review', severity: 'information', title: 'Keine auffällige Regelabweichung erkannt', observation: 'Die vorhandenen Daten lösen aktuell keine der definierten Prüfregeln aus.',
      suggestedAction: 'Führe den vereinbarten Plan fort und überprüfe die Entwicklung regelmäßig. Das ist keine automatische Trainingsfreigabe.', evidence: ['Geplante Woche mit den dokumentierten Wochenwerten verglichen.'] });
  }
  return {
    generatedAt: now, planName: plan.name, nextCompetition: next, plannedWeek: preview, recoveryCheckIns: recent.length,
    averageFatigue: fatigue, averageLegFatigue: legs, averageSleepQuality: sleep, suggestions,
    limitations: ['Regelbasierte Entscheidungshilfe, keine generative KI und keine medizinische oder physiologische Diagnose.',
      'Geplante Meter und Einheiten werden mit dokumentierten Wochenmitteln verglichen; fehlende Wochen sind keine Nullwerte.',
      'Wellness-Signale sind subjektiv und benötigen mindestens drei Check-ins für Warnregeln.',
      'Der Bericht ändert weder Trainingsplan noch Trainingsziele. Jede Anpassung benötigt deine und gegebenenfalls die Freigabe deines Coaches.']
  };
}

// ---------------- Data quality ----------------
export const QUALITY_LABELS = { complete: 'Gut dokumentiert', partial: 'Teilweise', missing: 'Fehlt', attention: 'Prüfen' };

export function dataQuality(data, now = new Date()) {
  const r = { start: startOfDay(addDays(now, -29)), end: now };
  const swims = actualSwims(data, r); const strength = strengthIn(data, r);
  const meals = (data.meals || []).filter((m) => inRange(m.date, r));
  const wellness = wellnessIn(data, r);
  const measurements = (data.measurements || []).filter((m) => inRange(m.measuredAt, r));
  const races = data.races || [];
  const days = (items, f) => new Set(items.map((i) => dayKey(f(i)))).size;
  const latest = (items, f) => (items.length ? new Date(Math.max(...items.map((i) => toDate(f(i)).getTime()))) : null);
  const fresh = (d, within) => d !== null && d >= addDays(now, -within);
  const latestTraining = latest([...swims, ...strength], (x) => x.date);
  const trainingCount = swims.length + strength.length;
  const mealDays = days(meals, (m) => m.date); const wellDays = days(wellness, (c) => c.date);
  const latestMeasurement = latest(measurements, (m) => m.measuredAt);
  const domains = [
    { id: 'training', title: 'Training', recordCount: trainingCount, activeDays: new Set([...swims, ...strength].map((x) => dayKey(x.date))).size, lastRecordedAt: latestTraining,
      level: trainingCount === 0 ? 'missing' : fresh(latestTraining, 14) ? 'complete' : 'attention',
      explanation: `${swims.length} Schwimmeinheiten und ${strength.length} Kraftworkouts in den letzten 30 Tagen.`,
      recommendation: trainingCount === 0 ? 'Erfasse deine erste absolvierte Trainingseinheit.' : !fresh(latestTraining, 14) ? 'Prüfe, ob deine letzten Trainingseinheiten vollständig dokumentiert sind.' : null },
    { id: 'nutrition', title: 'Ernährung', recordCount: meals.length, activeDays: mealDays, lastRecordedAt: latest(meals, (m) => m.date),
      level: mealDays >= 12 ? 'complete' : mealDays > 0 ? 'partial' : 'missing',
      explanation: `Ernährung ist an ${mealDays} von 30 Tagen dokumentiert. Nicht dokumentierte Tage gelten nicht als null Kalorien.`,
      recommendation: mealDays === 0 ? 'Beginne mit der Erfassung deiner Mahlzeiten.' : mealDays < 12 ? 'Mehr dokumentierte Ernährungstage verbessern Wochen- und Makroauswertungen.' : null },
    { id: 'recovery', title: 'Recovery & Wellness', recordCount: wellness.length, activeDays: wellDays, lastRecordedAt: latest(wellness, (c) => c.date),
      level: wellDays >= 10 ? 'complete' : wellDays > 0 ? 'partial' : 'missing',
      explanation: `${wellDays} subjektive Check-in-Tage in den letzten 30 Tagen.`,
      recommendation: wellDays === 0 ? 'Erfasse regelmäßige Daily-Status-Check-ins.' : wellDays < 10 ? 'Regelmäßigere Check-ins helfen, Training und Wohlbefinden gemeinsam auszuwerten.' : null },
    { id: 'body', title: 'Messwerte & Körper', recordCount: measurements.length, activeDays: days(measurements, (m) => m.measuredAt), lastRecordedAt: latestMeasurement,
      level: measurements.length === 0 ? 'missing' : fresh(latestMeasurement, 45) ? 'complete' : 'attention',
      explanation: `${measurements.length} Messwerte aus verschiedenen Quellen im Zeitraum.`,
      recommendation: measurements.length === 0 ? 'Erfasse Körpergewicht und – sofern verfügbar – Körperzusammensetzung.' : null },
    { id: 'racing', title: 'Wettkampf', recordCount: races.length, activeDays: days(races, (x) => x.date), lastRecordedAt: latest(races, (x) => x.date),
      level: races.length ? 'complete' : 'missing',
      explanation: races.length ? `${races.length} gespeicherte Wettkampf- und Testergebnisse.` : 'Noch keine Wettkampfergebnisse gespeichert.',
      recommendation: races.length ? null : 'Trage vorhandene offizielle Bestzeiten ein, damit Leistungsentwicklungen vergleichbar werden.' }
  ];
  return {
    generatedAt: now, periodStart: r.start, periodEnd: r.end, domains,
    pendingImports: (data.importQueue || []).filter((c) => c.status === 'pending').length,
    activePlans: (data.plans || []).filter((p) => p.status === 'active').length,
    totalRecords: sum(domains.map((d) => d.recordCount)),
    attentionCount: domains.filter((d) => d.level === 'attention' || d.level === 'missing').length
  };
}

// ---------------- Control center (90 days) ----------------
export function controlCenter(data, now = new Date()) {
  const r = { start: startOfDay(addDays(now, -89)), end: now };
  const measurements = (data.measurements || []).filter((m) => inRange(m.measuredAt, r));
  const races = (data.races || []).filter((x) => inRange(x.date, r));
  const bests = [...groupBy(races.filter((x) => x.resultType === 'official'), (x) => `${normalizeEvent(x.event)}|${x.course}`).values()].map((g) => minBy(g, (x) => x.timeSeconds)).sort((a, b) => localeCompare(a.event, b.event));
  return {
    generatedAt: now, range: r, training: trainingSummary(data, r),
    weeklyTrend: weeklyTrainingTrend(data, { weeks: 13, endingAt: now }).weeks,
    wellness: wellnessAverages(wellnessIn(data, r)),
    nutrition: nutritionInsights(data.meals || [], data.measurements || [], data.targets || null, r, data.supplementIntakes || []),
    bestRaceTimes: bests,
    recentBodyMeasurements: measurements.filter((m) => BODY_KINDS.includes(m.kind)),
    coverage: {
      swimSessions: actualSwims(data, r).length, strengthWorkouts: strengthIn(data, r).length,
      nutritionDays: new Set((data.meals || []).filter((m) => inRange(m.date, r)).map((m) => dayKey(m.date))).size,
      wellnessCheckIns: wellnessIn(data, r).length, raceResults: races.length,
      bodyMeasurements: measurements.filter((m) => BODY_KINDS.includes(m.kind)).length
    },
    activePlans: (data.plans || []).filter((p) => p.status === 'active').map((p) => ({ ...p, adherence: trainingAdherence(p, data) }))
  };
}

// ---------------- AI consent & data minimisation boundary ----------------
export function defaultAIConsent() {
  return { enabled: false, confirmedAt: null, includesTraining: true, includesRecovery: true, includesNutrition: true, includesBodyComposition: false, includesRacePerformance: true };
}

/** Builds the exact payload a future remote model would receive. Throws without consent. */
export function buildModelRequest(context, consent, generatedAt = new Date()) {
  if (!consent?.enabled) throw new Error('consentRequired');
  const any = consent.includesTraining || consent.includesRecovery || consent.includesNutrition || consent.includesBodyComposition || consent.includesRacePerformance;
  if (!any) throw new Error('noDataCategoriesApproved');
  const c = JSON.parse(JSON.stringify(context));
  if (!consent.includesTraining) { c.training = null; c.coverage.swimSessions = 0; c.coverage.strengthWorkouts = 0; }
  if (!consent.includesRecovery) { c.wellness = null; c.coverage.wellnessCheckIns = 0; }
  if (!consent.includesNutrition) { c.nutrition = null; c.coverage.meals = 0; }
  if (!consent.includesBodyComposition) c.bodyMeasurements = [];
  if (!consent.includesRacePerformance) { c.bestRaceTimes = []; c.coverage.raceResults = 0; }
  // Mixed cross-domain snapshots are always omitted to avoid leaking excluded categories.
  c.performanceInsights = null;
  return {
    schemaVersion: 1, generatedAt, context: c,
    instructions: ['Nutze ausschließlich die bereitgestellten Daten und erfinde keine Messwerte.', 'Unterscheide Messungen, Schätzungen und subjektive Angaben.',
      'Interpretiere Korrelationen nicht als Kausalität.', 'Benenne Datenlücken und Unsicherheit ausdrücklich.',
      'Gib Vorschläge, aber ändere weder Trainingsplan noch Ernährungsziele.', 'Jede Empfehlung muss Datengrundlage, Begründung und einen überprüfbaren nächsten Schritt enthalten.']
  };
}

/** Validates a future model response; every recommendation stays approval-bound. */
export function validateModelResponse(response) {
  if (!response || !Array.isArray(response.recommendations)) throw new Error('invalidResponse: recommendations fehlen');
  if (response.recommendations.length > 20) throw new Error('invalidResponse: zu viele Empfehlungen');
  const ids = new Set();
  return {
    ...response,
    recommendations: response.recommendations.map((r) => {
      if (!r.id || ids.has(r.id) || String(r.id).length > 160) throw new Error('invalidResponse: ungültige ID');
      ids.add(r.id);
      for (const k of ['title', 'observation', 'rationale', 'suggestedNextStep']) {
        if (typeof r[k] !== 'string' || !r[k].trim() || r[k].length > 1200) throw new Error(`invalidResponse: ${k}`);
      }
      if (!Array.isArray(r.evidence) || !r.evidence.length) throw new Error('invalidResponse: Evidenz fehlt');
      if (!isNum(r.confidence) || r.confidence < 0 || r.confidence > 1) throw new Error('invalidResponse: confidence');
      return { ...r, requiresUserApproval: true, status: 'proposed' };
    })
  };
}

// ---------------- Local chat (CoachChatEngine) ----------------
function requestedDays(q) {
  for (const d of [365, 180, 90, 60, 30, 28, 14, 7]) if (new RegExp(`(^|\\D)${d}(\\D|$)`).test(q)) return d;
  if (q.includes('jahr')) return 365;
  if (q.includes('monat')) return 30;
  if (q.includes('woche')) return 7;
  if (q.includes('heute')) return 1;
  return 28;
}
const containsAny = (text, terms) => terms.some((t) => text.includes(t));
const msg = (text, evidence = [], confidenceNote = null) => ({ role: 'assistant', text, evidence, confidenceNote, createdAt: new Date().toISOString() });

export function coachAnswer(question, data, now = new Date()) {
  const q = String(question || '').trim();
  if (!q) return msg('Schreib mir eine Frage zu Training, Schwimmen, Kraft, Recovery, Ernährung, Körperwerten oder Wettkampfzeiten.');
  const n = fold(q);
  const days = requestedDays(n);
  const r = lastDays(days, now);
  const label = days === 1 ? 'heute' : `in den letzten ${days} Tagen`;

  if (containsAny(n, ['hilfe', 'was kannst', 'welche fragen', 'beispiel'])) {
    return msg('Ich werte deine lokal gespeicherten Daten aus. Beispiele:\n• „Wie viele Sprintmeter in den letzten 14 Tagen?“\n• „Wie hat sich mein Kraftvolumen entwickelt?“\n• „Wie waren HRV und Beinermüdung diese Woche?“\n• „Was sind meine Bestzeiten über 50 m?“\n• „Wie vollständig ist mein Ernährungstagebuch?“\n• „Vergleich mit der Vorperiode“\n• „Gibt es Zusammenhänge?“\nZeiträume wie 7, 14, 28, 30, 90 Tage oder „Woche“, „Monat“ erkenne ich automatisch.',
      [], 'Lokale, regelbasierte Auswertung – kein generatives Sprachmodell.');
  }
  if (containsAny(n, ['zusammenhang', 'korrelation', 'muster'])) {
    // same, stricter analysis as the "Zusammenhänge" tab: ≥ MIN_PAIRS days, carry-over and training
    // load accounted for, false-discovery-rate correction – so chat and tab never disagree
    const rel = relationships(data, { days: 180, now });
    const note = 'Zusammenhang bedeutet keine Ursache. Gleiche Berechnung wie im Reiter „Zusammenhänge“.';
    const basis = [`Zeitraum: letzte ${rel.days} Tage${rel.illDays ? ` (ohne ${rel.illDays} Krankheitstage)` : ''}.`,
      `Ein Paar wird erst ab ${rel.minPairs} Tagen mit beiden Werten geprüft.`,
      'Trainingsbelastung und Tag-zu-Tag-Ähnlichkeit werden herausgerechnet; Zufallstreffer bei vielen Prüfungen werden korrigiert.'];
    if (!rel.tested) {
      return msg(`Für Zusammenhänge fehlen noch Daten: Es braucht mindestens ${rel.minPairs} Tage, an denen beide Werte vorliegen.`,
        [...rel.tooFew.slice(0, 4).map((x) => `${x.predictor} ↔ ${x.outcome}: ${x.n} von ${x.needed} Tagen`), ...basis], note);
    }
    if (!rel.relevant.length) {
      return msg(`Ich habe ${rel.tested} mögliche Zusammenhänge geprüft. Keiner ist bisher deutlich genug, um ihn von Zufall zu unterscheiden.`, basis, note);
    }
    return msg(`Zusammenhänge in deinen Daten (${rel.relevant.length} von ${rel.tested} geprüften):\n` +
      rel.relevant.slice(0, 5).map((f) => `• ${f.confirmed ? 'Bestätigt' : 'Hinweis, noch nicht bestätigt'} (${f.n} Tage): ${findingText(f)}`).join('\n'), basis, note);
  }
  if (containsAny(n, ['vergleich', 'vorperiode', 'vorherigen'])) {
    const rep = trainingPeriodComparison(data, { endingAt: now, daysPerPeriod: 28 });
    const lines = rep.comparisons.map((c) => `• ${c.title}: ${c.currentValue !== null ? `${fmt(c.currentValue)} ${c.unit}` : 'keine Daten'} vs. ${c.previousValue !== null ? `${fmt(c.previousValue)} ${c.unit}` : 'keine Daten'} · ${c.percentageChange !== null ? fmtPct(c.percentageChange) : 'nicht vergleichbar'}`);
    return msg('Vergleich der letzten 28 Tage mit den vorherigen 28 Tagen:\n' + lines.join('\n'),
      ['Es werden nur abgeschlossene Einheiten und Sätze gezählt.', 'Sprintmeter sind Teil des Schwimmumfangs; Kraftvolumen ist Gewicht × Wiederholungen.'],
      'Prozentänderungen werden nicht berechnet, wenn die Vorperiode keinen positiven Ausgangswert hat.');
  }
  const goalTerms = ['wettkampfziel', 'zielzeit', 'kommender wettkampf', 'nachster wettkampf', 'wettkampfkalender', 'naechster wettkampf'];
  if (containsAny(n, ['bestzeit', 'personal best', ' pb', 'wettkampf', 'rennen', 'race']) && !containsAny(n, goalTerms)) {
    const results = bestRaceTimes(data.races || [], true);
    const requested = /(^|\D)50(\D|$)/.test(n) ? '50' : /(^|\D)100(\D|$)/.test(n) ? '100' : /(^|\D)200(\D|$)/.test(n) ? '200' : null;
    const selected = results.filter((x) => !requested || new RegExp(`(^|\\D)${requested}(\\D|$)`).test(x.event));
    if (!selected.length) return msg('Ich finde keine passenden offiziellen Bestzeiten oder Trainingstests in deiner Datenbank.', [], 'Staffel-Splits werden bewusst nicht als Einzelbestzeiten ausgegeben.');
    return msg('Deine gespeicherten Bestzeiten (getrennt nach Becken und Ergebnistyp):\n' + selected.map((x) => `• ${x.event} · ${x.course} · ${fmtSwimTime(x.timeSeconds)} s · ${x.resultType === 'official' ? 'offiziell' : 'Trainingstest'} · ${formatDate(x.date)}`).join('\n'),
      ['Quelle: gespeicherte Wettkampf- und Trainingstestergebnisse.', '25-m- und 50-m-Becken sowie Ergebnistypen bleiben getrennt.'], 'Nur dokumentierte Ergebnisse; keine Hochrechnung.');
  }
  if (containsAny(n, goalTerms)) {
    const prep = competitionPreparation((data.goals || []), data.races || [], { generatedAt: now });
    const next = prep.upcoming[0];
    if (!next) return msg('Es ist aktuell kein zukünftiges Wettkampfziel gespeichert.');
    const details = [`Zielzeit: ${fmtSwimTime(next.goal.targetSeconds)} s`, `Datum: ${formatLongDate(next.goal.competitionDate)} · noch ${next.daysUntilCompetition} Tage`, `Vorbereitungsphase: ${next.phaseTitle}`];
    if (next.officialPersonalBest) {
      details.push(`Offizielle Bestzeit: ${fmtSwimTime(next.officialPersonalBest.timeSeconds)} s`);
      details.push(`Abstand zum Ziel: ${fmtSigned(next.secondsToTarget, 2)} s`);
    } else details.push('Noch keine passende offizielle Bestzeit für genau diese Strecke und Bahn gespeichert.');
    return msg(`Dein nächstes Wettkampfziel:\n${next.goal.competitionName} · ${next.goal.event} · ${next.goal.course}\n` + details.join('\n'),
      ['Wettkampfziel aus deinem lokalen Zielkalender.', next.goal.priority ? 'Als Prioritätswettkampf markiert.' : 'Nicht als Prioritätswettkampf markiert.'],
      'Die Differenz vergleicht nur eine passende offizielle Bestzeit. Sie ist keine Prognose.');
  }
  if (containsAny(n, ['gewicht', 'korperfett', 'fettfreie', 'muskelmasse', 'korperzusammensetzung', 'body'])) {
    const ms = (data.measurements || []).filter((m) => BODY_KINDS.includes(m.kind) && inRange(m.measuredAt, r)).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
    const lines = BODY_KINDS.map((kind) => {
      const v = ms.filter((m) => m.kind === kind);
      if (!v.length) return null;
      const last = v[v.length - 1];
      const delta = v.length >= 2 ? ` · Veränderung ${fmtSigned(last.value - v[0].value, 1)} ${last.unit}` : '';
      return `• ${MEASUREMENT_KINDS[kind].label}: ${fmt(last.value, 1)} ${last.unit} (${formatDate(last.measuredAt)})${delta}${last.isEstimate ? ' · Schätzwert' : ''}`;
    }).filter(Boolean);
    return msg(lines.length ? `Körperwerte ${label}:\n` + lines.join('\n') : `${label[0].toUpperCase()}${label.slice(1)} liegen keine Körpermessungen vor.`,
      [`Zeitraum: ${label}.`, 'Fehlende Messarten werden nicht geschätzt oder als null ausgegeben.'], 'Einzelne Messwerte sind keine Trendbewertung.');
  }
  if (containsAny(n, ['ernahr', 'kalorien', 'protein', 'makro', 'kohlenhydrat', 'essen', 'energiebilanz'])) {
    const rep = nutritionInsights(data.meals || [], data.measurements || [], data.targets || null, r, data.supplementIntakes || []);
    if (!rep.loggedDays) return msg(`${label[0].toUpperCase()}${label.slice(1)} sind keine Mahlzeiten dokumentiert. Nicht protokollierte Tage werte ich nicht als null Kalorien.`);
    let text = `An ${rep.loggedDays} von ${days} Tagen wurden Mahlzeiten erfasst. Durchschnitt an dokumentierten Tagen:\n${fmt(rep.averageCalories)} kcal · ${fmt(rep.averageProteinGrams, 1)} g Protein · ${fmt(rep.averageCarbohydrateGrams, 1)} g Kohlenhydrate · ${fmt(rep.averageFatGrams, 1)} g Fett.`;
    if (rep.balanceDays) text += `\nEnergiebilanz an ${rep.balanceDays} Tagen mit Verbrauchswert: Ø ${fmtSigned(rep.averageBalance, 0)} kcal (Verbrauch laut Quelle, ${rep.estimatedExpenditureDays ? 'geschätzt' : 'gemessen'}).`;
    if (rep.approvedTarget) text += `\nFreigegebenes Ziel: ${rep.approvedTarget.calories} kcal · ${fmt(rep.approvedTarget.proteinGrams)} g Protein.`;
    return msg(text, ['Durchschnitt nur über Tage mit mindestens einem Eintrag.', ...rep.notes.slice(0, 2)], 'Die Vollständigkeit einzelner Ernährungstage ist aus den Einträgen allein nicht feststellbar.');
  }
  if (containsAny(n, ['recovery', 'hrv', 'ruhepuls', 'schlaf', 'beinermud', 'mudigkeit', 'wellness', 'regeneration', 'erholung', 'strain', 'check-in', 'checkin'])) {
    const ms = (data.measurements || []).filter((m) => inRange(m.measuredAt, r)).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
    const lines = ['hrv', 'recoveryScore', 'restingHeartRate', 'sleepDuration', 'strain'].map((kind) => {
      const v = ms.filter((m) => m.kind === kind);
      if (!v.length) return null;
      return `• ${MEASUREMENT_KINDS[kind].label}: zuletzt ${fmt(v[v.length - 1].value, 1)} ${v[v.length - 1].unit} · Ø ${fmt(mean(v.map((x) => x.value)), 1)} (n = ${v.length})`;
    }).filter(Boolean);
    const w = wellnessAverages(wellnessIn(data, r));
    if (w) lines.push(`• Subjektiv (${w.checkInCount} Check-ins): Müdigkeit ${f1(w.fatigue)}/10 · Beine ${f1(w.legFatigue)}/10 · Oberkörper ${f1(w.upperBodyFatigue)}/10 · Schlaf ${f1(w.sleepQuality)}/10`);
    return msg(lines.length ? `Recovery und Wohlbefinden ${label}:\n` + lines.join('\n') : `Für Recovery und Wohlbefinden liegen ${label} keine Daten vor.`,
      ['Messwerte und subjektive Check-ins werden getrennt dargestellt.'], 'Keine medizinische Bewertung und kein kombinierter Readiness-Score.');
  }
  if (containsAny(n, ['vbt', 'velocity', 'geschwindigkeit', 'watt'])) {
    const rep = vbtPerformance(vbtIn(data, r));
    if (!rep.measurementCount) return msg(`Für VBT liegen ${label} keine Messungen vor.`);
    return msg(`VBT ${label}: ${rep.measurementCount} gültige Einzelmessungen in ${rep.progressions.length} Übung-/Last-Kombinationen.\n` +
      rep.progressions.map((p) => `• ${p.exercise} · ${fmt(p.loadKg, 1)} kg · zuletzt ${p.latestMeanVelocity !== null ? `${fmt(p.latestMeanVelocity, 2)} m/s` : '—'} · Bestwert ${p.bestMeanVelocity !== null ? `${fmt(p.bestMeanVelocity, 2)} m/s` : '—'}`).join('\n') +
      `\nGeschwindigkeitsverlust für ${rep.velocityLossBySet.length} Sätze berechnet.`,
    ['Progressionen werden nach Übung und exakt gleicher Last getrennt.', 'Geschwindigkeitsverlust nur bei mindestens zwei Messungen je Satz.'], 'Unterschiedliche Übungen und Lasten werden nicht vermischt.');
  }
  if (containsAny(n, ['trainingsplan', 'geplant', 'plan ', 'kommende einheit', 'nachste einheit', 'naechste einheit'])) {
    const plan = (data.plans || []).find((p) => p.status === 'active');
    if (!plan) return msg('Aktuell ist kein aktiver Trainingsplan gespeichert.');
    const ws = startOfDay(now); const we = addDays(ws, 7);
    const sessions = plan.sessions.filter((s) => toDate(s.date) >= ws && toDate(s.date) < we && s.status === 'scheduled').sort((a, b) => toDate(a.date) - toDate(b.date));
    if (!sessions.length) return msg(`Im aktiven Plan „${plan.name}“ sind für die nächsten sieben Tage keine offenen Einheiten geplant.`);
    return msg(`Offene Einheiten der nächsten sieben Tage aus „${plan.name}“:\n` + sessions.map((s) => `• ${formatDate(s.date)} · ${PLANNED_KIND[s.kind]}: ${s.title}${s.plannedMeters ? ` · ${fmt(s.plannedMeters)} m` : ''}${s.plannedDurationMinutes ? ` · ${s.plannedDurationMinutes} min` : ''}${s.focus ? ` · ${s.focus}` : ''}`).join('\n'),
      ['Nur offene Plantermine im nächsten Sieben-Tage-Fenster.', 'Der Plan wird durch diese Abfrage nicht verändert.'], 'Geplante Einheiten sagen nichts darüber aus, was tatsächlich absolviert wurde.');
  }
  if (containsAny(n, ['datenqualitat', 'datenabdeckung', 'vollstandig', 'lucken', 'luecken'])) {
    const rep = dataQuality(data, now);
    return msg('Datenqualität der letzten 30 Tage:\n' + rep.domains.map((d) => `• ${d.title}: ${d.recordCount} Einträge · ${d.activeDays} aktive Tage · ${QUALITY_LABELS[d.level]}`).join('\n') + `\nOffene Importe: ${rep.pendingImports} · Aktive Trainingspläne: ${rep.activePlans}`,
      rep.domains.map((d) => d.explanation), 'Datenabdeckung beschreibt die Dokumentation, nicht die Leistung.');
  }
  if (containsAny(n, ['kraft', 'strength', 'tonnage', 'satz', 'satze', 'volumen', '1rm', 'bankdrucken', 'kniebeuge', 'kreuzheben'])) {
    const workouts = strengthIn(data, r);
    if (!workouts.length) return msg(`${label[0].toUpperCase()}${label.slice(1)} sind keine Kraftworkouts dokumentiert.`);
    const top = strengthExerciseSummaries(data, r).sort((a, b) => b.totalVolumeKg - a.totalVolumeKg).slice(0, 4);
    return msg(`Krafttraining ${label}:\n${workouts.length} Workouts · ${sum(workouts.map(completedSetCount))} abgeschlossene Sätze · ${fmt(sum(workouts.map(completedTonnageKg)))} kg dokumentiertes Volumen.` +
      (top.length ? '\n\nGrößte Volumenanteile:\n' + top.map((t) => `• ${t.exercise}: ${t.completedSets} Sätze · ${fmt(t.totalVolumeKg)} kg · max. ${fmt(t.bestWeightKg, 1)} kg · e1RM ≈ ${fmt(t.bestEstimatedOneRepMaxKg, 1)} kg`).join('\n') : ''),
    ['Nur abgeschlossene Sätze werden gezählt.', 'Volumen = Gewicht × Wiederholungen; kein physiologischer Belastungsscore.', 'e1RM nach Epley ist eine Schätzung, kein gemessener Maximalversuch.'], 'Übungen werden nicht zu einer Gesamtkraftkennzahl zusammengefasst.');
  }
  if (containsAny(n, ['schwimm', 'sprint', 'meter', 'kraul', 'freistil', 'pace', 'tempo', 'wasser', 'schmetterling'])) {
    const s = swimPerformanceSummary(data, r);
    if (!s.sessionCount) return msg(`${label[0].toUpperCase()}${label.slice(1)} sind keine absolvierten Schwimmeinheiten dokumentiert.`);
    return msg(`Schwimmen ${label}:\n${s.sessionCount} Einheiten · ${fmt(s.completedMeters)} m Gesamtumfang · davon ${fmt(s.sprintMeters)} m Sprint · ${s.timedRepetitions} getimte Wiederholungen.` + (s.averageSecondsPer100m !== null ? `\nØ Tempo getimter Wiederholungen: ${fmt(s.averageSecondsPer100m, 2)} s/100 m.` : ''),
      ['Geplante oder nicht absolvierte Wiederholungen werden ausgeschlossen.'], 'Das mittlere Tempo fasst unterschiedliche Distanzen und Lagen zusammen und ersetzt keinen streckenspezifischen Vergleich.');
  }
  const t = trainingSummary(data, r); const s = swimPerformanceSummary(data, r);
  return msg(`Ich habe die Frage keinem Thema sicher zuordnen können. Trainingsüberblick ${label}:\nSchwimmen: ${t.sessionCount} Einheiten · ${fmt(t.completedMeters)} m · ${fmt(s.sprintMeters)} Sprintmeter.\nKraft: ${t.strengthWorkoutCount} Workouts · ${t.completedStrengthSets} Sätze · ${fmt(t.completedTonnageKg)} kg Volumen.\n\nFrag gezielter nach Schwimmen, Sprint, Kraft, VBT, Recovery, Ernährung, Körperwerten, Bestzeiten, Wettkampfzielen, Plan oder Datenqualität – oder schreib „Hilfe“.`,
    [`Zeitraum: ${label}.`], 'Lokale Datenabfrage. Keine externe KI und keine automatische Trainingsänderung.');
}

export { racePerformance };
