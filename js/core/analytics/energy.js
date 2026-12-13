// Energy overview: intake, expenditure (WHOOP), basal metabolic rate, training
// expenditure, balance, macros and weight trend per day. Missing data stays
// missing – a day without logged meals is never treated as 0 kcal.
import { sum, mean, isNum } from '../util.js';
import { dayKey, startOfDay, addDays, toDate } from '../dates.js';

export const KCAL_PER_KG = 7700;

/** BMR in kcal/day. Katch-McArdle with fat-free mass, otherwise Mifflin-St Jeor. */
export function basalMetabolicRate({ weightKg, fatFreeMassKg = null, heightCm = null, age = null, sex = null }) {
  if (isNum(fatFreeMassKg) && fatFreeMassKg > 20) return { value: 370 + 21.6 * fatFreeMassKg, method: 'Katch-McArdle (fettfreie Masse)' };
  if (!isNum(weightKg) || !isNum(heightCm) || !isNum(age) || (sex !== 'male' && sex !== 'female')) return null;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return { value: base + (sex === 'male' ? 5 : -161), method: 'Mifflin-St Jeor (Größe, Alter, Gewicht)' };
}

/** What the BMR still needs, as a short German hint – or null if it can be computed. */
export function bmrMissing(profile, hasWeight, hasFfm) {
  if (hasFfm) return null;
  const miss = [];
  if (!hasWeight) miss.push('Gewicht');
  if (!isNum(profile?.heightCm)) miss.push('Größe');
  if (!isNum(profile?.birthYear)) miss.push('Geburtsjahr');
  if (profile?.sex !== 'male' && profile?.sex !== 'female') miss.push('Geschlecht');
  return miss.length ? miss : null;
}

function latestBy(list, key) {
  return list.slice().sort((a, b) => toDate(a[key]) - toDate(b[key])).pop() || null;
}

/**
 * Per-day energy rows for the last `days` days (oldest first, today last).
 * Weight and fat-free mass are carried forward from the latest measurement on or before the day.
 */
export function energyDays(data, { days = 30, now = new Date() } = {}) {
  const profile = data.settings?.profile || {};
  const today = startOfDay(now);
  const first = addDays(today, -(days - 1));
  const meals = new Map(); const exp = new Map(); const acts = new Map();
  for (const m of data.meals || []) { const k = dayKey(m.date); if (!meals.has(k)) meals.set(k, []); meals.get(k).push(m); }
  for (const m of (data.measurements || []).filter((x) => x.kind === 'caloriesExpended')) { const k = dayKey(m.measuredAt); if (!exp.has(k)) exp.set(k, []); exp.get(k).push(m); }
  for (const a of data.activities || []) { if (!isNum(a.kilocalories)) continue; const k = dayKey(a.start); if (!acts.has(k)) acts.set(k, []); acts.get(k).push(a); }
  const body = (data.measurements || []).filter((m) => ['bodyWeight', 'bodyFatPercent', 'fatFreeMass'].includes(m.kind) && isNum(m.value))
    .sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
  const weights = body.filter((m) => m.kind === 'bodyWeight');

  const rows = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(first, i); const key = dayKey(day); const end = addDays(day, 1);
    const entries = meals.get(key) || [];
    const has = entries.length > 0;
    const e = latestBy(exp.get(key) || [], 'measuredAt');
    const a = acts.get(key) || [];
    const upto = body.filter((m) => toDate(m.measuredAt) < end);
    const w = upto.filter((m) => m.kind === 'bodyWeight').pop() || null;
    const ffmDirect = upto.filter((m) => m.kind === 'fatFreeMass').pop() || null;
    const bf = upto.filter((m) => m.kind === 'bodyFatPercent').pop() || null;
    const ffm = ffmDirect?.value ?? (w && bf ? w.value * (1 - bf.value / 100) : null);
    const weighedToday = weights.find((m) => dayKey(m.measuredAt) === key) || null;
    const age = isNum(profile.birthYear) ? day.getFullYear() - profile.birthYear : null;
    const bmr = basalMetabolicRate({ weightKg: w?.value ?? null, fatFreeMassKg: ffm, heightCm: profile.heightCm ?? null, age, sex: profile.sex ?? null });
    const intake = has ? sum(entries.map((m) => m.calories || 0)) : null;
    const expenditure = e ? e.value : null;
    const training = a.length ? sum(a.map((x) => x.kilocalories)) : null;
    const isToday = key === dayKey(today);
    rows.push({
      day, key, isToday,
      intake,
      protein: has ? sum(entries.map((m) => m.proteinGrams || 0)) : null,
      carbs: has ? sum(entries.map((m) => m.carbohydrateGrams || 0)) : null,
      fat: has ? sum(entries.map((m) => m.fatGrams || 0)) : null,
      expenditure, expenditureEstimate: e ? Boolean(e.isEstimate) : null,
      training, trainingSessions: a.length,
      bmr: bmr ? bmr.value : null, bmrMethod: bmr?.method ?? null,
      rest: isNum(expenditure) && bmr ? Math.max(0, expenditure - bmr.value - (training || 0)) : null,
      // today's expenditure is still growing, so no balance for today
      balance: !isToday && isNum(intake) && isNum(expenditure) ? intake - expenditure : null,
      weight: weighedToday ? weighedToday.value : null,
      weightCarried: w ? w.value : null,
      ffm
    });
  }
  // 7-day centred-free trailing weight trend (mean of weigh-ins in the last 7 days)
  for (const r of rows) {
    const from = addDays(r.day, -6); const to = addDays(r.day, 1);
    const win = weights.filter((m) => toDate(m.measuredAt) >= from && toDate(m.measuredAt) < to).map((m) => m.value);
    r.weightTrend = win.length ? mean(win) : null;
  }
  return rows;
}

/** Summary for a period of energy rows. */
export function energySummary(rows) {
  const logged = rows.filter((r) => isNum(r.intake));
  const withExp = rows.filter((r) => isNum(r.expenditure) && !r.isToday);
  const bal = rows.filter((r) => isNum(r.balance));
  const trend = rows.filter((r) => isNum(r.weightTrend));
  const weightNow = [...rows].reverse().find((r) => isNum(r.weightCarried))?.weightCarried ?? null;
  const avgP = mean(logged.map((r) => r.protein)); const avgC = mean(logged.map((r) => r.carbs)); const avgF = mean(logged.map((r) => r.fat));
  const macroKcal = isNum(avgP) ? avgP * 4 + avgC * 4 + avgF * 9 : null;
  const sumBalance = bal.length ? sum(bal.map((r) => r.balance)) : null;
  const weightChange = trend.length >= 2 ? trend[trend.length - 1].weightTrend - trend[0].weightTrend : null;
  return {
    days: rows.length,
    loggedDays: logged.length, expenditureDays: withExp.length, balanceDays: bal.length,
    avgIntake: mean(logged.map((r) => r.intake)),
    avgExpenditure: mean(withExp.map((r) => r.expenditure)),
    avgTraining: mean(rows.filter((r) => isNum(r.training)).map((r) => r.training)),
    trainingDays: rows.filter((r) => isNum(r.training)).length,
    avgBmr: mean(rows.filter((r) => isNum(r.bmr)).map((r) => r.bmr)),
    bmrMethod: [...rows].reverse().find((r) => r.bmrMethod)?.bmrMethod ?? null,
    avgBalance: mean(bal.map((r) => r.balance)),
    sumBalance,
    // only comparable when the balance covers most of the period
    expectedWeightChange: isNum(sumBalance) && bal.length >= rows.length * 0.6 ? sumBalance / KCAL_PER_KG : null,
    weightChange,
    weightNow,
    avgProtein: avgP, avgCarbs: avgC, avgFat: avgF,
    proteinPerKg: isNum(avgP) && isNum(weightNow) ? avgP / weightNow : null,
    carbsPerKg: isNum(avgC) && isNum(weightNow) ? avgC / weightNow : null,
    fatPerKg: isNum(avgF) && isNum(weightNow) ? avgF / weightNow : null,
    macroPct: macroKcal ? { protein: (avgP * 4) / macroKcal * 100, carbs: (avgC * 4) / macroKcal * 100, fat: (avgF * 9) / macroKcal * 100 } : null
  };
}

/** Compact numbers for the home card: yesterday and the last 7 complete days. */
export function energyHome(data, now = new Date()) {
  const rows = energyDays(data, { days: 8, now });
  const yesterday = rows[rows.length - 2];
  const week = energySummary(rows.slice(0, 7));
  const today = rows[rows.length - 1];
  const anything = rows.some((r) => isNum(r.intake) || isNum(r.expenditure));
  return { anything, yesterday, today, week };
}
