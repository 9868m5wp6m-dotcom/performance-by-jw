// Nutrition, energy balance and body composition (NutritionIntelligence,
// BodyCompositionAnalytics, NutritionPerformanceReview from the Swift reference).
import { sum, mean, groupBy, isNum } from '../util.js';
import { dayKey, eachDay, startOfWeek, rangeIsValid, inRange, toDate, startOfDay, addDays, daysBetween } from '../dates.js';
import { BODY_KINDS, completedMeters } from '../model.js';
import { MICROS } from '../import/health.js';
import { intakeNutrition } from '../supplements/analysis.js';

/** A day counts as logged only when at least one meal was entered. Expenditure is never inferred. */
export function nutritionInsights(meals, measurements, targets, r, intakes = []) {
  if (!rangeIsValid(r)) {
    return { days: [], loggedDays: 0, averageCalories: null, averageProteinGrams: null, averageCarbohydrateGrams: null, averageFatGrams: null, averageFiberGrams: null, approvedTarget: null, expenditureDays: 0, measuredExpenditureDays: 0, estimatedExpenditureDays: 0, balanceDays: 0, notes: ['Ungültiger Zeitraum.'] };
  }
  const mealGroups = groupBy(meals.filter((m) => inRange(m.date, r)), (m) => dayKey(m.date));
  const expGroups = groupBy(measurements.filter((m) => m.kind === 'caloriesExpended' && inRange(m.measuredAt, r)), (m) => dayKey(m.measuredAt));
  const approved = targets && targets.approvedByUser ? targets : null;
  const days = eachDay(r).map((day) => {
    const key = dayKey(day);
    const entries = mealGroups.get(key) || [];
    // Nährwerte aus Supplementen (Whey, Maltodextrin …) zählen zur Tagessumme, getrennt ausgewiesen
    const supp = intakeNutrition(intakes, key);
    const has = entries.length > 0 || Boolean(supp);
    const intake = has ? sum(entries.map((e) => e.calories)) + (supp?.calories || 0) : null;
    const fiberEntries = entries.filter((e) => isNum(e.fiberGrams));
    const exp = (expGroups.get(key) || []).slice().sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt)).pop() || null;
    return {
      day, key, intakeCalories: intake,
      proteinGrams: has ? sum(entries.map((e) => e.proteinGrams)) + (supp?.proteinGrams || 0) : null,
      carbohydrateGrams: has ? sum(entries.map((e) => e.carbohydrateGrams)) + (supp?.carbohydrateGrams || 0) : null,
      fatGrams: has ? sum(entries.map((e) => e.fatGrams)) + (supp?.fatGrams || 0) : null,
      supplementCalories: supp?.calories ?? null, supplementEntries: supp?.entries ?? 0,
      fiberGrams: fiberEntries.length ? sum(fiberEntries.map((e) => e.fiberGrams)) : null,
      mealCount: entries.length,
      targetCalories: approved?.calories ?? null,
      calorieTargetDifference: intake !== null && approved ? intake - approved.calories : null,
      expenditureCalories: exp?.value ?? null, expenditureOrigin: exp?.origin ?? null, expenditureIsEstimate: exp ? Boolean(exp.isEstimate) : null,
      energyBalanceCalories: intake !== null && exp ? intake - exp.value : null
    };
  });
  const logged = days.filter((d) => d.intakeCalories !== null);
  const expDays = days.filter((d) => d.expenditureCalories !== null);
  const estimated = expDays.filter((d) => d.expenditureIsEstimate === true);
  const notes = [
    'Tage ohne dokumentierte Mahlzeit gelten als fehlende Daten, nicht als 0 kcal.',
    'Nährwerte aus Supplementen (z. B. Eiweißpulver) zählen mit, wenn sie beim Eintragen erfasst wurden.',
    'Ein Energievergleich wird nur angezeigt, wenn sowohl Nahrungsaufnahme als auch ein gespeicherter Verbrauchswert vorliegen.',
    'Der jeweils letzte Verbrauchswert eines Tages wird verwendet; mehrere Messungen werden nicht addiert.'
  ];
  if (!approved) notes.push('Es gibt kein ausdrücklich freigegebenes Ernährungsziel; Zielabweichungen bleiben deshalb ausgeblendet.');
  if (estimated.length) notes.push('Geschätzter Energieverbrauch bleibt als Schätzung gekennzeichnet und wird nicht mit Messwerten vermischt.');
  return {
    days, loggedDays: logged.length,
    averageCalories: mean(logged.map((d) => d.intakeCalories)),
    averageProteinGrams: mean(logged.map((d) => d.proteinGrams)),
    averageCarbohydrateGrams: mean(logged.map((d) => d.carbohydrateGrams)),
    averageFatGrams: mean(logged.map((d) => d.fatGrams)),
    averageFiberGrams: mean(logged.map((d) => d.fiberGrams)),
    approvedTarget: approved,
    expenditureDays: expDays.length,
    measuredExpenditureDays: expDays.filter((d) => d.expenditureIsEstimate === false).length,
    estimatedExpenditureDays: estimated.length,
    balanceDays: days.filter((d) => d.energyBalanceCalories !== null).length,
    averageBalance: mean(days.map((d) => d.energyBalanceCalories)),
    notes
  };
}

/** Same-day snapshots; fat-free mass is derived only from same-day weight + body fat, no interpolation. */
export function bodyComposition(measurements) {
  const relevant = measurements.filter((m) => BODY_KINDS.includes(m.kind));
  const groups = groupBy(relevant, (m) => dayKey(m.measuredAt));
  const snapshots = [...groups.keys()].sort().map((key) => {
    const values = groups.get(key);
    const latest = (kind) => {
      const v = values.filter((m) => m.kind === kind).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
      return v.length ? v[v.length - 1] : null;
    };
    const w = latest('bodyWeight'); const f = latest('bodyFatPercent'); const lean = latest('fatFreeMass'); const muscle = latest('muscleMass');
    const derived = w && f ? w.value * (1 - f.value / 100) : null;
    return {
      date: startOfDay(values[0].measuredAt), key,
      weightKg: w?.value ?? null, bodyFatPercent: f?.value ?? null,
      fatFreeMassKg: lean?.value ?? derived, muscleMassKg: muscle?.value ?? null,
      derivedFatFreeMass: !lean && derived !== null,
      hasEstimate: values.some((m) => m.isEstimate)
    };
  });
  const delta = (field) => {
    const pts = snapshots.map((s) => s[field]).filter((v) => v !== null);
    return pts.length >= 2 ? pts[pts.length - 1] - pts[0] : null;
  };
  return {
    snapshots, latest: snapshots[snapshots.length - 1] || null,
    weightChangeKg: delta('weightKg'), bodyFatChangePercentagePoints: delta('bodyFatPercent'),
    fatFreeMassChangeKg: delta('fatFreeMassKg'), muscleMassChangeKg: delta('muscleMassKg'),
    measurementCount: relevant.length, startDate: snapshots[0]?.date ?? null, endDate: snapshots[snapshots.length - 1]?.date ?? null
  };
}

/** Weekly mean only for weeks with ≥ 2 weight readings. */
export function weeklyBodyWeight(measurements, until = new Date()) {
  const recs = measurements.filter((m) => m.kind === 'bodyWeight' && toDate(m.measuredAt) <= toDate(until));
  const groups = groupBy(recs, (m) => startOfWeek(m.measuredAt).getTime());
  return [...groups.keys()].sort((a, b) => a - b).map((week) => {
    const v = groups.get(week);
    if (v.length < 2) return null;
    return { weekStart: new Date(week), averageKg: mean(v.map((m) => m.value)), readingCount: v.length };
  }).filter(Boolean);
}

export function weighInStatus(measurements, now = new Date(), targetPerWeek = 2) {
  const weekStart = startOfWeek(now);
  const thisWeek = measurements.filter((m) => m.kind === 'bodyWeight' && toDate(m.measuredAt) >= weekStart && toDate(m.measuredAt) <= toDate(now));
  return { count: thisWeek.length, target: targetPerWeek, done: thisWeek.length >= targetPerWeek };
}

export function nutritionPerformanceReview(data, generatedAt = new Date()) {
  const start14 = startOfDay(addDays(generatedAt, -13));
  const r14 = { start: start14, end: generatedAt };
  const nutrition = nutritionInsights(data.meals || [], data.measurements || [], data.targets || null, r14, data.supplementIntakes || []);
  const body = bodyComposition(data.measurements || []);
  const weekly = weeklyBodyWeight(data.measurements || [], generatedAt);
  let weeklyRate = null;
  if (weekly.length >= 2) {
    const first = weekly[0]; const last = weekly[weekly.length - 1];
    const days = daysBetween(first.weekStart, last.weekStart);
    if (days >= 7) weeklyRate = (last.averageKg - first.averageKg) / (days / 7);
  }
  const swims14 = (data.swims || []).filter((s) => !s.planned && inRange(s.date, r14));
  const strength14 = (data.strength || []).filter((w) => inRange(w.date, r14));
  const sprintMeters = sum(swims14.flatMap((s) => s.reps.filter((x) => x.completed && x.intensity === 'sprint').map((x) => x.distanceMeters)));
  const trainingDays = new Set([...swims14.map((s) => dayKey(s.date)), ...strength14.map((w) => dayKey(w.date))]).size;
  const signals = [];
  if (nutrition.loggedDays < 10) {
    signals.push({ id: 'nutrition-coverage', severity: 'information', title: 'Ernährungsdaten noch unvollständig', observation: `${nutrition.loggedDays} von 14 Tagen enthalten Mahlzeiteneinträge.`, suggestedAction: 'Erfasse möglichst regelmäßig Mahlzeiten, bevor Kalorien- oder Makroziele angepasst werden. Nicht dokumentierte Tage werden nicht als null gewertet.' });
  }
  if (!nutrition.approvedTarget) {
    signals.push({ id: 'target-not-approved', severity: 'information', title: 'Kein freigegebenes Ernährungsziel', observation: 'Die App hat kein von dir ausdrücklich freigegebenes Kalorien- und Makroziel.', suggestedAction: 'Hinterlege oder bestätige ein Ziel erst, wenn es zu deinem aktuellen Trainings- und Körperkompositionsziel passt.' });
  } else if (nutrition.loggedDays >= 10 && nutrition.averageCalories !== null) {
    const t = nutrition.approvedTarget;
    const rel = (nutrition.averageCalories - t.calories) / t.calories;
    if (Math.abs(rel) >= 0.05) {
      signals.push({ id: 'calorie-target-review', severity: 'caution', title: 'Kalorienziel und tatsächliche Zufuhr weichen ab', observation: `14-Tage-Mittel: ${Math.round(nutrition.averageCalories)} kcal gegenüber ${t.calories} kcal Ziel (${rel >= 0 ? '+' : '−'}${Math.abs(rel * 100).toFixed(1).replace('.', ',')} %).`, suggestedAction: 'Prüfe zuerst Vollständigkeit und Genauigkeit der Einträge sowie dein aktuelles Leistungs- und Körperkompositionsziel. Eine Zieländerung wird nicht automatisch vorgeschlagen oder gespeichert.' });
    }
    for (const [key, name, actual, target] of [['protein', 'Protein', nutrition.averageProteinGrams, t.proteinGrams], ['carbs', 'Kohlenhydrate', nutrition.averageCarbohydrateGrams, t.carbohydrateGrams], ['fat', 'Fett', nutrition.averageFatGrams, t.fatGrams]]) {
      if (actual === null || !(target > 0)) continue;
      const d = (actual - target) / target;
      if (Math.abs(d) >= 0.10) {
        signals.push({ id: `macro-${key}-target-review`, severity: 'caution', title: `${name} weicht vom freigegebenen Ziel ab`, observation: `Ø ${Math.round(actual)} g gegenüber ${Math.round(target)} g pro Tag (${d >= 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(1).replace('.', ',')} %).`, suggestedAction: 'Prüfe Vollständigkeit des Mahlzeitenprotokolls und die Verteilung über den Tag. Das Ziel bleibt unverändert.' });
      }
    }
  }
  if (weekly.length < 2) {
    signals.push({ id: 'weight-trend-data-gap', severity: 'information', title: 'Gewichtstrend noch nicht belastbar', observation: 'Für einen Wochenvergleich werden mindestens zwei Gewichtsmessungen je beobachteter Woche benötigt.', suggestedAction: 'Wiege dich möglichst zweimal pro Woche unter ähnlichen Bedingungen. Einzelmessungen werden nicht als Trend interpretiert.' });
  } else if (weeklyRate !== null) {
    signals.push({ id: 'weight-trend-context', severity: 'information', title: 'Gewichtstrend erkannt', observation: `Veränderung zwischen den ersten und letzten ausreichend dokumentierten Wochen: ${weeklyRate >= 0 ? '+' : '−'}${Math.abs(weeklyRate).toFixed(2).replace('.', ',')} kg/Woche.`, suggestedAction: 'Interpretiere den Verlauf zusammen mit Körperfett, fettfreier Masse, Muskelmasse, Trainingsleistung und Messbedingungen. Der Trend löst keine automatische Kalorienanpassung aus.' });
  }
  if (!signals.length) {
    signals.push({ id: 'nutrition-stable', severity: 'information', title: 'Keine auffällige Abweichung erkannt', observation: 'Die vorhandenen Ernährungsdaten lösen keine der definierten Prüfregeln aus.', suggestedAction: 'Beobachte weiterhin den Verlauf und bewerte Ernährung gemeinsam mit Trainingsleistung und Körperkomposition.' });
  }
  return {
    generatedAt, nutrition, bodyComposition: body, weeklyBodyWeight: weekly, weeklyWeightChangeKgPerWeek: weeklyRate,
    trainingDays, swimMeters: sum(swims14.map(completedMeters)), sprintMeters, strengthWorkouts: strength14.length, signals,
    limitations: [
      '14-Tage-Ernährungsdurchschnitte benötigen mindestens zehn dokumentierte Tage für eine Zielabweichungsprüfung.',
      'Gewichtstrend nutzt Wochenmittel mit mindestens zwei Messungen pro Woche; fehlende Wochen werden ausgelassen.',
      'Fettfreie Masse wird nur aus Gewicht und Körperfett abgeleitet, wenn kein gemessener Wert am selben Tag vorliegt.',
      'WHOOP-/Geräteverbrauch bleibt entsprechend seiner Herkunft als Schätzung oder Messwert gekennzeichnet. Trainingstage und Meter werden nicht in zusätzliche Kalorien umgerechnet.',
      'Keine automatische Änderung von Kalorien- oder Makrozielen.'
    ]
  };
}

/**
 * Transparent target *proposal* (never auto-applied). Uses a documented heuristic:
 * maintenance ≈ mean logged intake corrected by the observed weekly weight change
 * (≈ 7700 kcal per kg). Requires ≥ 14 logged days and ≥ 2 sufficiently documented weeks.
 */
export function proposeNutritionTargets(data, { now = new Date(), goal = 'maintain', proteinPerKg = 2.0, fatPerKg = 1.0 } = {}) {
  const r = { start: startOfDay(addDays(now, -27)), end: now };
  const n = nutritionInsights(data.meals || [], data.measurements || [], null, r, data.supplementIntakes || []);
  const weekly = weeklyBodyWeight((data.measurements || []).filter((m) => inRange(m.measuredAt, r)), now);
  const latestWeight = [...(data.measurements || [])].filter((m) => m.kind === 'bodyWeight').sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt))[0];
  const reasons = [];
  if (n.loggedDays < 14) reasons.push(`Nur ${n.loggedDays} dokumentierte Ernährungstage in 28 Tagen (mindestens 14 erforderlich).`);
  if (weekly.length < 2) reasons.push('Weniger als zwei Wochen mit je mindestens zwei Gewichtsmessungen.');
  if (!latestWeight) reasons.push('Kein Körpergewicht dokumentiert.');
  if (reasons.length) return { available: false, reasons };
  const first = weekly[0]; const last = weekly[weekly.length - 1];
  const weeks = Math.max(1, daysBetween(first.weekStart, last.weekStart) / 7);
  const kgPerWeek = (last.averageKg - first.averageKg) / weeks;
  const maintenance = n.averageCalories - (kgPerWeek * 7700) / 7;
  const adjust = goal === 'gain' ? 250 : goal === 'lose' ? -350 : 0;
  const calories = Math.round((maintenance + adjust) / 10) * 10;
  const weight = latestWeight.value;
  const protein = Math.round(weight * proteinPerKg);
  const fat = Math.round(weight * fatPerKg);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  return {
    available: true, calories, proteinGrams: protein, carbohydrateGrams: carbs, fatGrams: fat,
    basis: {
      loggedDays: n.loggedDays, averageIntake: n.averageCalories, kgPerWeek, estimatedMaintenance: maintenance, latestWeightKg: weight, goal
    },
    explanation: [
      `Ø dokumentierte Aufnahme an ${n.loggedDays} Tagen: ${Math.round(n.averageCalories)} kcal.`,
      `Beobachtete Gewichtsveränderung: ${kgPerWeek >= 0 ? '+' : '−'}${Math.abs(kgPerWeek).toFixed(2).replace('.', ',')} kg/Woche (Wochenmittel).`,
      `Geschätzter Erhaltungsbedarf ≈ Aufnahme − Gewichtsveränderung × 7700 kcal/kg ÷ 7 = ${Math.round(maintenance)} kcal.`,
      goal === 'maintain' ? 'Ziel: Gewicht halten (keine Anpassung).' : `Zielanpassung: ${adjust > 0 ? '+' : ''}${adjust} kcal/Tag (${goal === 'gain' ? 'Aufbau' : 'Reduktion'}).`,
      `Protein ${proteinPerKg} g/kg, Fett ${fatPerKg} g/kg, Rest Kohlenhydrate.`,
      'Heuristik mit Unsicherheit: unvollständige Protokolle, Wassergewicht und Messbedingungen verfälschen die Schätzung. Der Vorschlag wird erst nach deiner Bestätigung aktiv.'
    ]
  };
}

/**
 * Micronutrients per day in a range (from Apple Health day totals; see MICROS for units).
 * Returns [{ key, label, unit, avg, days, min, max }] for every value with data, in catalogue order.
 * The average counts only days that have this value – a missing day is "not recorded", not zero.
 */
export function microSummary(meals, range) {
  const byDay = new Map();
  // Whole calendar days: an Apple-Health day total is stored at 20:00 and still belongs to "today".
  const from = dayKey(range.start); const to = dayKey(range.end);
  for (const m of meals || []) {
    if (!m.micros) continue;
    const k0 = dayKey(m.date);
    if (k0 < from || k0 > to) continue;
    const k = dayKey(m.date); const d = byDay.get(k) || {};
    for (const [key, v] of Object.entries(m.micros)) if (isNum(v)) d[key] = (d[key] || 0) + v;
    byDay.set(k, d);
  }
  const days = [...byDay.values()];
  return MICROS.map(([key, label, unit]) => {
    const vals = days.map((d) => d[key]).filter(isNum);
    return vals.length ? { key, label, unit, avg: mean(vals), days: vals.length, min: Math.min(...vals), max: Math.max(...vals) } : null;
  }).filter(Boolean);
}

/** Digits for showing a micronutrient value in its unit. */
export const microDigits = (v) => (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2);
