// Body weight overview: current weight, 7-day mean, change and pace over a period.
// Several weigh-ins on one day count as that day's mean. Pure functions only.
import { isNum, mean } from '../util.js';
import { toDate, dayKey, addDays, startOfDay, endOfDay } from '../dates.js';

/** Daily mean weights, oldest first: [{ day, date, kg, n }]. */
export function dailyWeights(measurements) {
  const byDay = new Map();
  for (const m of measurements || []) {
    if (m.kind !== 'bodyWeight' || !isNum(m.value)) continue;
    const k = dayKey(m.measuredAt);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(m.value);
  }
  return [...byDay.entries()].map(([day, v]) => ({ day, date: startOfDay(toDate(`${day}T12:00:00`)), kg: mean(v), n: v.length }))
    .sort((a, b) => a.date - b.date);
}

/** Mean of all daily weights in the 7 days ending on `date` (inclusive). */
function rolling7(days, date) {
  const end = endOfDay(date).getTime(); const start = startOfDay(addDays(date, -6)).getTime();
  const v = days.filter((d) => d.date.getTime() >= start && d.date.getTime() <= end).map((d) => d.kg);
  return v.length ? mean(v) : null;
}

/** Least-squares slope in kg per week (needs ≥ 4 days spread over ≥ 10 days). */
function slopePerWeek(days) {
  if (days.length < 4) return null;
  const t0 = days[0].date.getTime();
  const xs = days.map((d) => (d.date.getTime() - t0) / 86_400_000); const ys = days.map((d) => d.kg);
  if (xs[xs.length - 1] < 10) return null;
  const mx = mean(xs); const my = mean(ys);
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (!sxx) return null;
  return xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx * 7;
}

/**
 * Weight overview for the last `days` days.
 * latest: newest weigh-in ever (also outside the period), with age in days.
 * change: 7-day mean at the end minus 7-day mean at the start of the period (less noisy than single values).
 */
export function weightOverview(measurements, { days = 90, now = new Date() } = {}) {
  const all = dailyWeights(measurements);
  const start = startOfDay(addDays(now, -(days - 1)));
  const inR = all.filter((d) => d.date >= start && d.date <= endOfDay(now));
  const last = all[all.length - 1] || null;
  const latestM = (measurements || []).filter((m) => m.kind === 'bodyWeight' && isNum(m.value)).sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt))[0] || null;
  const series = inR.map((d) => ({ ...d, avg7: rolling7(all, d.date) }));
  const first = series[0]; const end = series[series.length - 1];
  const change = first && end && first !== end ? end.avg7 - first.avg7 : null;
  const inRValues = inR.map((d) => d.kg);
  return {
    days,
    latest: latestM ? { kg: latestM.value, at: latestM.measuredAt, ageDays: Math.round((startOfDay(now) - startOfDay(toDate(latestM.measuredAt))) / 86_400_000), origin: latestM.origin } : null,
    avg7: last ? rolling7(all, now) : null,
    change,
    perWeek: slopePerWeek(inR),
    min: inRValues.length ? Math.min(...inRValues) : null,
    max: inRValues.length ? Math.max(...inRValues) : null,
    count: inR.reduce((a, d) => a + d.n, 0),
    series
  };
}
