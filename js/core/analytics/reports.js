// Period reports (week, month, quarter, season) built on the unified data points, plus the anomaly list.
// Every number is an aggregate of stored data points; missing data stays missing.
import { mean, sum, isNum } from '../util.js';
import { toDate, startOfWeek, addDays, dayKey, startOfDay } from '../dates.js';
import { PARAMETERS } from '../catalog.js';
import { allDataPoints } from '../dataPoints.js';
import { annotateResults, eventName, parseEvent } from './raceDb.js';
import { validDiagnostics, diagnosticTrends } from './diagnostics.js';

export const PERIODS = { week: 'Woche', month: 'Monat', quarter: 'Quartal', season: 'Saison' };

/** Calendar range of a period; offset 0 = current, -1 = previous … Seasons start on 1 September. */
export function periodRange(kind, offset = 0, now = new Date()) {
  const n = toDate(now);
  let start; let end;
  if (kind === 'week') { start = addDays(startOfWeek(n), 7 * offset); end = addDays(start, 7); }
  else if (kind === 'month') { start = new Date(n.getFullYear(), n.getMonth() + offset, 1); end = new Date(start.getFullYear(), start.getMonth() + 1, 1); }
  else if (kind === 'quarter') { const q = Math.floor(n.getMonth() / 3) * 3; start = new Date(n.getFullYear(), q + 3 * offset, 1); end = new Date(start.getFullYear(), start.getMonth() + 3, 1); }
  else { const y = n.getMonth() >= 8 ? n.getFullYear() : n.getFullYear() - 1; start = new Date(y + offset, 8, 1); end = new Date(y + offset + 1, 8, 1); }
  const fmtD = (d) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }).format(d);
  const label = kind === 'week' ? `KW ${isoWeek(start)} · ${fmtD(start)}–${fmtD(addDays(end, -1))}`
    : kind === 'month' ? new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(start)
      : kind === 'quarter' ? `Q${Math.floor(start.getMonth() / 3) + 1} ${start.getFullYear()}`
        : `Saison ${start.getFullYear()}/${String(start.getFullYear() + 1).slice(2)}`;
  return { start, end, label, partial: end > n, kind, offset };
}

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 86_400_000 + 1) / 7);
}

/** Which aggregate each report line uses. sum = total in the period, mean = average per value, last = latest value. */
export const REPORT_SECTIONS = [
  { title: 'Training', params: [['swimMeters', 'sum'], ['trimp', 'sum'], ['activityMinutes', 'sum'], ['zoneMinutesHigh', 'sum'], ['workingSets', 'sum'], ['tonnage', 'sum'], ['swimRpe', 'mean']] },
  { title: 'Erholung', params: [['hrv', 'mean'], ['recoveryScore', 'mean'], ['restingHeartRate', 'mean'], ['sleepDuration', 'mean'], ['respiratoryRate', 'mean'], ['fatigue', 'mean'], ['sleepQualitySubjective', 'mean']] },
  { title: 'Ernährung & Körper', params: [['caloriesConsumed', 'mean'], ['caloriesExpended', 'mean'], ['proteinGrams', 'mean'], ['carbohydrateGrams', 'mean'], ['bodyWeight', 'last'], ['bodyFatPercent', 'last']] },
  { title: 'Alltag', params: [['steps', 'mean'], ['caffeineMg', 'mean'], ['alcoholDrinks', 'sum'], ['studyStress', 'mean']] }
];

function aggregate(rows, param, agg) {
  const vals = rows.filter((r) => r.parameter === param).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  if (!vals.length) return null;
  if (agg === 'sum') return sum(vals.map((r) => r.value));
  if (agg === 'last') return vals[vals.length - 1].value;
  if (param === 'caloriesExpended') {
    // WHOOP may store several values per day (the day's value grows): use the last per day
    const byDay = new Map(); for (const r of vals) byDay.set(r.timestamp.slice(0, 10), r.value);
    return mean([...byDay.values()]);
  }
  return mean(vals.map((r) => r.value));
}

function judgeChange(param, agg, cur, prev) {
  if (!isNum(cur) || !isNum(prev) || prev === 0) return { pct: null, verdict: null };
  const pct = ((cur - prev) / Math.abs(prev)) * 100;
  const better = agg === 'sum' ? null : PARAMETERS[param]?.better;
  if (Math.abs(pct) < 2) return { pct, verdict: 'same' };
  return { pct, verdict: better ? ((pct > 0) === (better === 'higher') ? 'better' : 'worse') : null };
}

/** Builds the report for one period and compares it with the period before. */
export function periodReport(data, { kind = 'week', offset = 0, now = new Date(), points = null } = {}) {
  const range = periodRange(kind, offset, now);
  const prevRange = periodRange(kind, offset - 1, now);
  const all = points || allDataPoints(data, { now });
  const inR = (r, rg) => { const t = toDate(r.timestamp); return t >= rg.start && t < rg.end; };
  const cur = all.filter((r) => inR(r, range)); const prev = all.filter((r) => inR(r, prevRange));
  // compare a running period only with the same number of days of the previous one
  const elapsed = range.partial ? Math.max(1, Math.ceil((toDate(now) - range.start) / 86_400_000)) : null;
  const prevCut = elapsed && kind === 'week' ? prev.filter((r) => toDate(r.timestamp) < addDays(prevRange.start, elapsed)) : prev;

  const sections = REPORT_SECTIONS.map((s) => ({
    title: s.title,
    rows: s.params.map(([param, agg]) => {
      const c = aggregate(cur, param, agg); const p = aggregate(agg === 'sum' ? prevCut : prev, param, agg);
      if (!isNum(c) && !isNum(p)) return null;
      return { param, agg, label: PARAMETERS[param]?.label || param, unit: PARAMETERS[param]?.unit || '', decimals: PARAMETERS[param]?.decimals ?? 1, current: c, previous: p, ...judgeChange(param, agg, c, p) };
    }).filter(Boolean)
  })).filter((s) => s.rows.length);

  const inRange = (d, rg) => { const t = toDate(d); return t >= rg.start && t < rg.end; };
  const trainingDays = new Set(cur.filter((r) => ['swimMeters', 'workingSets', 'activityMinutes'].includes(r.parameter)).map((r) => r.timestamp.slice(0, 10))).size;
  const swims = (data.swims || []).filter((s) => !s.planned && inRange(s.date, range)).length;
  const strength = (data.strength || []).filter((w) => inRange(w.date, range)).length;

  // races in the period with PB/SB flags
  const ann = annotateResults(data.races || []);
  const races = (data.races || []).filter((r) => inRange(r.date, range)).map((r) => ({ ...r, ...(ann.get(r.id) || {}) }));
  // tests in the period with verdicts
  const tests = validDiagnostics(data.settings?.diagnostics);
  const trendRows = diagnosticTrends(tests).filter((t) => inRange(t.latest.date, range) && t.verdict);

  const highlights = [];
  const pbs = races.filter((r) => r.isPB);
  if (pbs.length) highlights.push({ tone: 'good', text: `${pbs.length} neue Bestzeit${pbs.length > 1 ? 'en' : ''}: ${pbs.map((r) => `${r.event} ${r.timeSeconds.toFixed(2).replace('.', ',')} s${isNum(r.improvementPct) ? ` (−${String(r.improvementPct).replace('.', ',')} %)` : ''}`).join(', ')}` });
  const tb = trendRows.filter((t) => t.verdict === 'better'); const tw = trendRows.filter((t) => t.verdict === 'worse');
  if (tb.length) highlights.push({ tone: 'good', text: `Tests verbessert: ${tb.map((t) => t.label).join(', ')}` });
  if (tw.length) highlights.push({ tone: 'warn', text: `Tests verschlechtert: ${tw.map((t) => t.label).join(', ')}` });
  for (const s of sections) for (const r of s.rows) {
    if (r.verdict === 'better' && Math.abs(r.pct) >= 5) highlights.push({ tone: 'good', text: `${r.label} besser als im Zeitraum davor (${r.pct > 0 ? '+' : '−'}${Math.abs(r.pct).toFixed(0)} %)` });
    if (r.verdict === 'worse' && Math.abs(r.pct) >= 5) highlights.push({ tone: 'warn', text: `${r.label} schlechter als im Zeitraum davor (${r.pct > 0 ? '+' : '−'}${Math.abs(r.pct).toFixed(0)} %)` });
  }
  const load = sections.find((s) => s.title === 'Training')?.rows.find((r) => r.param === 'trimp');
  if (load && isNum(load.pct) && !range.partial && Math.abs(load.pct) >= 25) highlights.push({ tone: load.pct > 0 ? 'warn' : '', text: `Trainingsbelastung (TRIMP) ${load.pct > 0 ? 'deutlich höher' : 'deutlich niedriger'} als im Zeitraum davor (${load.pct > 0 ? '+' : '−'}${Math.abs(load.pct).toFixed(0)} %)` });
  const exam = cur.filter((r) => r.parameter === 'examPhase' && r.value === 1).length;
  if (exam) highlights.push({ tone: '', text: `${exam} Tage in einer Lern-/Prüfungsphase` });
  const odd = anomalies(data, { days: Math.ceil((range.end - range.start) / 86_400_000) + 1, now: range.partial ? now : addDays(range.end, -1), points: all }).filter((r) => inR(r, range));
  if (odd.length) highlights.push({ tone: 'warn', text: `${odd.length} auffällige Werte (weit außerhalb deines Normalbereichs)` });

  return {
    range, prevRange, sections, highlights, races, tests: trendRows,
    counts: { trainingDays, swims, strength, races: races.length, tests: tests.filter((t) => inRange(t.date, range)).length, dataPoints: cur.length },
    notes: [
      range.partial ? `Der Zeitraum läuft noch.${kind === 'week' ? ' Summen werden mit den gleichen Tagen der Vorwoche verglichen.' : ' Summen sind deshalb noch nicht vollständig.'}` : null,
      'Durchschnitte beziehen sich auf Tage mit Daten. Fehlende Tage zählen nicht als 0.',
      'Besser/schlechter nur bei Werten mit klarer Richtung (z. B. HRV höher = besser); bei Umfängen wird nur die Veränderung gezeigt.'
    ].filter(Boolean)
  };
}

// Day totals that are still growing today – never flagged before the day is over.
const DAY_SUMS = new Set(['caloriesConsumed', 'proteinGrams', 'carbohydrateGrams', 'fatGrams', 'fiberGrams', 'caloriesExpended', 'steps', 'caffeineMg', 'trimp', 'activityMinutes', 'activityCalories']);

/** Recent outliers (robust z > 4 vs. your previous values of the same parameter and context). */
export function anomalies(data, { days = 14, now = new Date(), points = null } = {}) {
  const all = points || allDataPoints(data, { now });
  const from = addDays(startOfDay(now), -days);
  const today = dayKey(now);
  return all.filter((r) => r.status.startsWith('auffällig') && toDate(r.timestamp) >= from && !(DAY_SUMS.has(r.parameter) && dayKey(r.timestamp) === today))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((r) => ({ ...r, direction: isNum(r.deviationPct) ? (r.deviationPct > 0 ? 'höher' : 'niedriger') : '', judgement: r.better && isNum(r.deviationPct) ? ((r.deviationPct > 0) === (r.better === 'higher') ? 'good' : 'warn') : '' }));
}

export { eventName, parseEvent, dayKey };
