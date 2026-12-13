// Lifestyle factors (alcohol, caffeine, study/exam stress) and their link to the following night,
// plus the respiratory-rate early warning. Descriptive comparisons only – never presented as cause.
import { mean, median, isNum } from '../util.js';
import { dayKey, toDate, addDays, startOfDay } from '../dates.js';
import { SUPPLEMENTS, LIFESTYLE_FLAGS, SUPPLEMENT_DOSES, doseInRefUnit } from '../model.js';

/** Respiratory rate vs. personal baseline (median of days 3–30 before today). */
export function respiratoryStatus(measurements, now = new Date()) {
  const rr = (measurements || []).filter((m) => m.kind === 'respiratoryRate' && isNum(m.value));
  const byDay = new Map();
  for (const m of rr) byDay.set(dayKey(m.measuredAt), m.value);
  const today = startOfDay(now);
  const recent = [0, 1].map((i) => byDay.get(dayKey(addDays(today, -i)))).filter(isNum);
  const base = [];
  for (let i = 2; i < 30; i++) { const v = byDay.get(dayKey(addDays(today, -i))); if (isNum(v)) base.push(v); }
  const points = [...byDay.entries()].filter(([k]) => k >= dayKey(addDays(today, -59))).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ key: k, value: v }));
  if (!recent.length || base.length < 7) return { enough: false, points, latest: recent[0] ?? null };
  const baseline = median(base);
  const current = mean(recent);
  const delta = current - baseline;
  const level = delta >= 1 ? 'high' : delta >= 0.6 ? 'watch' : 'normal';
  return {
    enough: true, points, latest: recent[0], current, baseline, delta, level,
    text: level === 'high' ? 'Deutlich über deinem Normalwert – das kündigt oft einen Infekt an. Heute eher locker trainieren und auf Symptome achten.'
      : level === 'watch' ? 'Leicht erhöht. Beobachten – zusammen mit Ruhepuls und HRV.' : 'Im Normalbereich.'
  };
}

const FACTORS = [
  { key: 'alcohol', label: 'Alkohol am Vorabend', test: (c) => (isNum(c.alcoholDrinks) ? c.alcoholDrinks > 0 : null), yes: 'mit', no: 'ohne' },
  { key: 'caffeine', label: 'Viel Koffein am Vortag (≥ 300 mg)', test: (c) => (isNum(c.caffeineMg) ? c.caffeineMg >= 300 : null), yes: '≥ 300', no: '< 300' },
  { key: 'exam', label: 'Lern-/Prüfungsphase', test: (c) => (typeof c.examPhase === 'boolean' ? c.examPhase : null), yes: 'Phase', no: 'sonst' },
  { key: 'stress', label: 'Hoher Lernstress (≥ 7)', test: (c) => (isNum(c.studyStress) ? c.studyStress >= 7 : null), yes: '≥ 7', no: '< 7' },
  ...Object.entries(LIFESTYLE_FLAGS).map(([k, f]) => ({ key: k, label: `${f.label} (Vortag)`, test: (c) => (typeof c[k] === 'boolean' ? c[k] : null), yes: 'ja', no: 'nein' })),
  // Supplements with a possible next-night effect; creatine and vitamin D act over weeks and are not compared day by day.
  ...Object.entries(SUPPLEMENTS).filter(([, x]) => !x.chronic).map(([k, x]) => ({ key: `supp_${k}`, label: `${x.label} am Vortag/Vorabend`, test: (c) => (Array.isArray(c.supplements) ? c.supplements.includes(k) : null), yes: 'mit', no: 'ohne' }))
];

/**
 * Supplement adherence: per supplement the days taken among the last `days` days that have a check-in
 * with supplement answers, plus the last day taken.
 */
export function supplementLog(data, { days = 28, now = new Date() } = {}) {
  const from = addDays(startOfDay(now), -days + 1);
  const all = (data.wellness || []).filter((c) => Array.isArray(c.supplements));
  const recent = all.filter((c) => toDate(c.date) >= from);
  const list = Object.entries(SUPPLEMENTS).map(([k, x]) => {
    const taken = recent.filter((c) => c.supplements.includes(k)).length;
    const last = all.filter((c) => c.supplements.includes(k)).sort((a, b) => toDate(b.date) - toDate(a.date))[0];
    // doses of the recorded days (reference unit, e.g. D3 in I.E.), oldest first
    const withDose = recent.filter((c) => c.supplements.includes(k) && c.supplementDoses?.[k]).sort((a, b) => toDate(a.date) - toDate(b.date));
    const doses = (SUPPLEMENT_DOSES[k] || []).map((d) => {
      const vals = withDose.map((c) => doseInRefUnit(k, d.c, c.supplementDoses[k][d.c])).filter(isNum);
      if (!vals.length) return null;
      return { comp: d.c, label: d.label, unit: d.units[0], n: vals.length, avg: mean(vals), min: Math.min(...vals), max: Math.max(...vals), first: vals[0], last: vals[vals.length - 1] };
    }).filter(Boolean);
    return { key: k, ...x, taken, of: recent.length, lastDate: last ? last.date : null, doses };
  });
  return { days, answered: recent.length, list, any: all.length > 0 };
}
const METRICS = [['hrv', 'HRV', 'ms', 0, 'higher'], ['recoveryScore', 'Recovery', '%', 0, 'higher'], ['sleepDuration', 'Schlaf', 'h', 1, 'higher'], ['restingHeartRate', 'Ruhepuls', 'bpm', 0, 'lower']];

/**
 * Compares the morning values (HRV, recovery, sleep, RHR of the same day as the check-in) on days with and
 * without a lifestyle factor. A factor is shown once both groups have at least `minDays` days.
 */
export function lifestyleEffects(data, { days = 180, now = new Date(), minDays = 3 } = {}) {
  const from = addDays(startOfDay(now), -days);
  const byDay = new Map();
  for (const m of data.measurements || []) {
    if (!METRICS.some(([k]) => k === m.kind) || !isNum(m.value) || toDate(m.measuredAt) < from) continue;
    const k = dayKey(m.measuredAt); const d = byDay.get(k) || {}; d[m.kind] = m.value; byDay.set(k, d);
  }
  const checks = (data.wellness || []).filter((c) => toDate(c.date) >= from);
  const result = [];
  for (const f of FACTORS) {
    const yes = []; const no = [];
    for (const c of checks) { const t = f.test(c); if (t === null) continue; const m = byDay.get(dayKey(c.date)); if (!m) continue; (t ? yes : no).push(m); }
    if (yes.length < minDays || no.length < minDays) { result.push({ ...f, enough: false, nYes: yes.length, nNo: no.length }); continue; }
    const rows = METRICS.map(([k, label, unit, digits, better]) => {
      const a = mean(yes.map((m) => m[k]).filter(isNum)); const b = mean(no.map((m) => m[k]).filter(isNum));
      const diff = isNum(a) && isNum(b) ? a - b : null;
      const pct = isNum(diff) && b ? (diff / b) * 100 : null;
      const worse = isNum(pct) && Math.abs(pct) >= 3 ? (better === 'higher' ? pct < 0 : pct > 0) : null;
      return { key: k, label, unit, digits, withValue: a, withoutValue: b, diff, pct, worse };
    }).filter((r) => isNum(r.diff));
    result.push({ ...f, enough: true, nYes: yes.length, nNo: no.length, rows });
  }
  return result;
}

/** Days of the last `days` days flagged as exam phase (from check-ins), for reports and charts. */
export function examDays(data, { days = 365, now = new Date() } = {}) {
  const from = addDays(startOfDay(now), -days);
  return new Set((data.wellness || []).filter((c) => c.examPhase === true && toDate(c.date) >= from).map((c) => dayKey(c.date)));
}
