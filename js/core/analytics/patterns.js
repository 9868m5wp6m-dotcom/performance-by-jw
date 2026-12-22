// Personal patterns: what goes together with better/worse performance and recovery (rank correlations
// with a plain-language top-vs-bottom-third comparison), the athlete's typical profile and a trend-based
// race-time forecast. Everything is descriptive – correlations are never presented as causes.
import { mean, median, isNum, groupBy } from '../util.js';
import { toDate, addDays, dayKey, fromDayKey, startOfDay } from '../dates.js';
import { PARAMETERS } from '../catalog.js';
import { allDataPoints } from '../dataPoints.js';
import { annotateResults, halves, seasonOf } from './raceDb.js';
import { normalizeEvent } from '../util.js';

const SUMS = new Set(['swimMeters', 'trimp', 'tonnage', 'workingSets', 'activityMinutes', 'zoneMinutesHigh', 'zoneMinutesLow', 'zoneMinutesModerate', 'alcoholDrinks', 'sessionRpeLoad']);

/** day → parameter → value (sums for volumes, means otherwise), plus mean deviation % per day for outcomes. */
export function dailyTable(points) {
  const days = new Map();
  for (const r of points) {
    // Lokaler Tag, nicht UTC: Sonst landet alles, was nach Mitternacht deutscher Zeit erfasst wird,
    // im Vortag – anders als überall sonst in der App, die mit `dayKey` rechnet.
    const k = dayKey(r.timestamp);
    const d = days.get(k) || {}; days.set(k, d);
    const cell = d[r.parameter] || (d[r.parameter] = { n: 0, sum: 0, dev: [] });
    cell.n++; cell.sum += r.value; if (isNum(r.deviationPct)) cell.dev.push(r.deviationPct);
  }
  const value = (k, p) => { const c = days.get(k)?.[p]; if (!c) return null; return SUMS.has(p) ? c.sum : c.sum / c.n; };
  const deviation = (k, p) => { const c = days.get(k)?.[p]; return c && c.dev.length ? mean(c.dev) : null; };
  return { days, value, deviation };
}

const shift = (key, n) => dayKey(addDays(fromDayKey(key), n));

// Outcomes: performance relative to your own normal level of the same parameter + context (so a 50 m and a
// 200 m rep are comparable), and next-morning recovery.
export const OUTCOMES = [
  { id: 'swim', label: 'Schwimmleistung im Training', unit: '% vs. normal', better: 'lower', get: (t, k) => t.deviation(k, 'swimRepTime'), explain: 'Getimte Wiederholungen im Vergleich zu deinem Normalwert für dieselbe Strecke/Lage (negativ = schneller).' },
  { id: 'race', label: 'Wettkampfzeiten', unit: '% vs. normal', better: 'lower', get: (t, k) => t.deviation(k, 'raceTime'), explain: 'Wettkampfzeit im Vergleich zu deinen vorherigen Zeiten derselben Strecke.' },
  { id: 'strength', label: 'Kraftleistung', unit: '% vs. normal', better: 'higher', get: (t, k) => t.deviation(k, 'e1rm'), explain: 'Geschätztes 1RM im Vergleich zu deinem Normalwert derselben Übung.' },
  { id: 'jump', label: 'Sprungkraft (CMJ)', unit: '% vs. normal', better: 'higher', get: (t, k) => t.deviation(k, 'cmjHeight'), explain: 'CMJ-Höhe im Vergleich zu deinen vorherigen Tests.' },
  { id: 'hrvNext', label: 'HRV am nächsten Morgen', unit: 'ms', better: 'higher', recovery: true, level: true, get: (t, k) => t.value(shift(k, 1), 'hrv'), explain: 'HRV in der Nacht nach dem Tag.' },
  { id: 'recNext', label: 'Recovery am nächsten Morgen', unit: '%', better: 'higher', recovery: true, level: true, get: (t, k) => t.value(shift(k, 1), 'recoveryScore'), explain: 'WHOOP-Recovery am Morgen danach.' }
];

const sumPrev = (t, k, p, n) => { let s = 0; let any = false; for (let i = 1; i <= n; i++) { const v = t.value(shift(k, -i), p); if (isNum(v)) { s += v; any = true; } } return any ? s : null; };
const lastKnown = (t, k, p, n = 14) => { for (let i = 0; i <= n; i++) { const v = t.value(shift(k, -i), p); if (isNum(v)) return v; } return null; };

export const PREDICTORS = [
  { id: 'load1', domain: 'Training', label: 'Belastung am Vortag (TRIMP)', unit: '', perf: true, get: (t, k) => t.value(shift(k, -1), 'trimp') ?? (t.days.has(shift(k, -1)) ? 0 : null) },
  { id: 'load7', domain: 'Training', label: 'Belastung der letzten 7 Tage (TRIMP)', unit: '', perf: true, get: (t, k) => sumPrev(t, k, 'trimp', 7) },
  { id: 'loadDay', domain: 'Training', label: 'Belastung am Tag selbst (TRIMP)', unit: '', recovery: true, get: (t, k) => t.value(k, 'trimp') },
  { id: 'srpe1', domain: 'Training', label: 'Anstrengung × Dauer am Vortag (Session-RPE)', unit: 'AU', perf: true, get: (t, k) => t.value(shift(k, -1), 'sessionRpeLoad') },
  { id: 'srpe7', domain: 'Training', label: 'Anstrengung × Dauer der letzten 7 Tage', unit: 'AU', perf: true, get: (t, k) => sumPrev(t, k, 'sessionRpeLoad', 7) },
  { id: 'srpeDay', domain: 'Training', label: 'Anstrengung × Dauer am Tag selbst', unit: 'AU', recovery: true, get: (t, k) => t.value(k, 'sessionRpeLoad') },
  { id: 'swim1', domain: 'Training', label: 'Schwimmmeter am Vortag', unit: 'm', perf: true, get: (t, k) => t.value(shift(k, -1), 'swimMeters') },
  { id: 'tonnage1', domain: 'Training', label: 'Kraftvolumen am Vortag', unit: 'kg', perf: true, get: (t, k) => t.value(shift(k, -1), 'tonnage') },
  { id: 'sleep', domain: 'Schlaf', label: 'Schlafdauer der Nacht davor', unit: 'h', perf: true, get: (t, k) => t.value(k, 'sleepDuration') },
  { id: 'sleep3', domain: 'Schlaf', label: 'Ø Schlaf der letzten 3 Nächte', unit: 'h', perf: true, get: (t, k) => { const v = [0, -1, -2].map((i) => t.value(shift(k, i), 'sleepDuration')).filter(isNum); return v.length >= 2 ? mean(v) : null; } },
  { id: 'sleepNext', domain: 'Schlaf', label: 'Schlafdauer der Nacht danach', unit: 'h', recovery: true, get: (t, k) => t.value(shift(k, 1), 'sleepDuration') },
  { id: 'hrv', domain: 'Erholung', label: 'HRV am Morgen', unit: 'ms', perf: true, level: true, get: (t, k) => t.value(k, 'hrv') },
  { id: 'recovery', domain: 'Erholung', label: 'Recovery am Morgen', unit: '%', perf: true, level: true, get: (t, k) => t.value(k, 'recoveryScore') },
  { id: 'rhr', domain: 'Erholung', label: 'Ruhepuls am Morgen', unit: 'bpm', perf: true, level: true, get: (t, k) => t.value(k, 'restingHeartRate') },
  { id: 'fatigue', domain: 'Erholung', label: 'Müdigkeit (Check-in)', unit: '/10', perf: true, get: (t, k) => t.value(k, 'fatigue') },
  { id: 'kcal1', domain: 'Ernährung', label: 'Kalorien am Vortag', unit: 'kcal', perf: true, recovery: false, get: (t, k) => t.value(shift(k, -1), 'caloriesConsumed') },
  { id: 'kcalDay', domain: 'Ernährung', label: 'Kalorien am Tag', unit: 'kcal', recovery: true, get: (t, k) => t.value(k, 'caloriesConsumed') },
  { id: 'carbs1', domain: 'Ernährung', label: 'Kohlenhydrate am Vortag', unit: 'g', perf: true, get: (t, k) => t.value(shift(k, -1), 'carbohydrateGrams') },
  { id: 'protein1', domain: 'Ernährung', label: 'Protein am Vortag', unit: 'g', perf: true, get: (t, k) => t.value(shift(k, -1), 'proteinGrams') },
  { id: 'weight', domain: 'Körper', label: 'Körpergewicht', unit: 'kg', perf: true, get: (t, k) => lastKnown(t, k, 'bodyWeight') },
  { id: 'bodyFat', domain: 'Körper', label: 'Körperfett', unit: '%', perf: true, get: (t, k) => lastKnown(t, k, 'bodyFatPercent', 21) },
  // Im Check-in steht „Koffein gestern“, der Wert gehört also zum Vortag. Für Leistung am Tag k ist
  // das richtig. Für Erholung wird aber die Nacht NACH Tag k ausgewertet – dafür zählt das Koffein
  // von Tag k selbst, das im Check-in von k+1 steht. Deshalb zwei Einträge, wie bei Alkohol auch.
  { id: 'caffeine', domain: 'Alltag', label: 'Koffein am Vortag', unit: 'mg', perf: true, get: (t, k) => t.value(k, 'caffeineMg') },
  { id: 'caffeineNext', domain: 'Alltag', label: 'Koffein am Tag', unit: 'mg', recovery: true, get: (t, k) => t.value(shift(k, 1), 'caffeineMg') },
  { id: 'alcohol', domain: 'Alltag', label: 'Alkohol am Vorabend', unit: 'Getränke', perf: true, get: (t, k) => t.value(k, 'alcoholDrinks') },
  { id: 'alcoholNext', domain: 'Alltag', label: 'Alkohol am Abend', unit: 'Getränke', recovery: true, get: (t, k) => t.value(shift(k, 1), 'alcoholDrinks') },
  { id: 'magnesium', domain: 'Alltag', label: 'Magnesium am Abend', unit: 'ja/nein', recovery: true, get: (t, k) => t.value(shift(k, 1), 'supp_magnesium') },
  { id: 'melatonin', domain: 'Alltag', label: 'Melatonin am Abend', unit: 'ja/nein', recovery: true, get: (t, k) => t.value(shift(k, 1), 'supp_melatonin') },
  { id: 'ashwagandha', domain: 'Alltag', label: 'Ashwagandha am Tag', unit: 'ja/nein', recovery: true, get: (t, k) => t.value(shift(k, 1), 'supp_ashwagandha') },
  { id: 'lateCaffeine', domain: 'Alltag', label: 'Koffein nach 14 Uhr', unit: 'ja/nein', recovery: true, get: (t, k) => t.value(shift(k, 1), 'lateCaffeine') },
  { id: 'lateMeal', domain: 'Alltag', label: 'Spätes großes Essen', unit: 'ja/nein', recovery: true, get: (t, k) => t.value(shift(k, 1), 'lateMeal') },
  { id: 'stress', domain: 'Alltag', label: 'Lernstress', unit: '/10', perf: true, recovery: true, get: (t, k) => t.value(k, 'studyStress') }
];

function ranks(arr) {
  const idx = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(arr.length);
  for (let i = 0; i < idx.length;) {
    let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let m = i; m <= j; m++) r[idx[m][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

export function spearman(x, y) {
  if (x.length < 3) return null;
  const rx = ranks(x); const ry = ranks(y);
  const mx = mean(rx); const my = mean(ry);
  let num = 0; let dx = 0; let dy = 0;
  for (let i = 0; i < rx.length; i++) { num += (rx[i] - mx) * (ry[i] - my); dx += (rx[i] - mx) ** 2; dy += (ry[i] - my) ** 2; }
  if (!dx || !dy) return null;
  return num / Math.sqrt(dx * dy);
}

// ---------- statistics for small personal data sets ----------
/** Lag-1 autocorrelation of a series in time order. */
export function lag1(x) {
  if (x.length < 4) return 0;
  const m = mean(x); let num = 0; let den = 0;
  for (let i = 0; i < x.length; i++) { den += (x[i] - m) ** 2; if (i) num += (x[i] - m) * (x[i - 1] - m); }
  return den ? num / den : 0;
}

// Regularised incomplete beta (Numerical Recipes, continued fraction) → Student-t p-values without libraries.
function lgamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x; const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5); let ser = 1.000000000190015;
  for (const v of c) ser += v / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}
function betacf(a, b, x) {
  let qab = a + b; let qap = a + 1; let qam = a - 1; let c = 1; let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m; let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}
function ibeta(a, b, x) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
/** Two-sided p-value of a correlation r with (effective) sample size n. */
export function corrPValue(r, n) {
  const df = n - 2;
  if (!isNum(r) || df < 1) return 1;
  if (Math.abs(r) >= 1) return 0;
  const t2 = (r * r * df) / (1 - r * r);
  return ibeta(df / 2, 0.5, df / (df + t2));
}
/** Effective sample size when both series carry over from day to day (Bartlett/Pyper–Peterman approximation). */
export function effectiveN(n, ax, ay) {
  const p = Math.max(0, ax) * Math.max(0, ay);
  return Math.max(3, Math.min(n, (n * (1 - p)) / (1 + p)));
}
/** Benjamini–Hochberg q-values (false discovery rate over all tested pairs). */
export function bhQValues(ps) {
  const idx = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
  const q = new Array(ps.length); let min = 1;
  for (let k = idx.length - 1; k >= 0; k--) { min = Math.min(min, (idx[k][0] * idx.length) / (k + 1)); q[idx[k][1]] = min; }
  return q;
}
/** Value minus the mean of the same series within ±14 days (own normal level); null without ≥3 neighbours. */
function detrend(rows, col) {
  return rows.map((row) => {
    const t = fromDayKey(row.k).getTime();
    const near = rows.filter((o) => o !== row && Math.abs(fromDayKey(o.k).getTime() - t) <= 14 * 86_400_000).map((o) => o[col]);
    return near.length >= 3 ? row[col] - mean(near) : null;
  });
}
const partial = (rxy, rxz, ryz) => { const d = Math.sqrt((1 - rxz ** 2) * (1 - ryz ** 2)); return d > 1e-9 ? (rxy - rxz * ryz) / d : null; };

export const MIN_PAIRS = 20;
const LOAD_FOR = { perf: PREDICTORS.find((p) => p.id === 'load7'), recovery: PREDICTORS.find((p) => p.id === 'loadDay') };

/**
 * Relationship findings. For each outcome × predictor pair with at least `minPairs` days:
 * – levels (HRV, Recovery, Ruhepuls) compared with your own normal of the surrounding 4 weeks, so slow trends
 *   do not create look-alike relationships;
 * – Spearman r, adjusted for training load (partial correlation) when load data exist;
 * – p-value with an effective sample size (values carry over from day to day) and a false-discovery-rate
 *   correction across all tested pairs;
 * – outcome mean in the top vs. bottom third of the predictor (plain-language check).
 * `confirmed` = survives the correction; `hint` = only nominally significant ("Hinweis, noch nicht bestätigt").
 */
export function relationships(data, { days = 180, now = new Date(), minPairs = MIN_PAIRS, points = null, fdr = 0.1 } = {}) {
  const pts = points || allDataPoints(data, { now });
  const from = dayKey(addDays(startOfDay(now), -days));
  const t = dailyTable(pts.filter((r) => r.timestamp.slice(0, 10) >= dayKey(addDays(fromDayKey(from), -10))));
  // days with illness (coming on or ill) would distort everything – they are left out
  const keys = [...t.days.keys()].filter((k) => k >= from && t.value(k, 'illness') !== 1).sort();
  const illDays = [...t.days.keys()].filter((k) => k >= from && t.value(k, 'illness') === 1).length;
  const findings = []; const tooFew = [];
  const hasLoad = keys.some((k) => isNum(t.value(k, 'trimp')));
  for (const o of OUTCOMES) {
    const oDays = keys.map((k) => [k, o.get(t, k)]).filter(([, v]) => isNum(v));
    if (!oDays.length) continue;
    const loadP = o.recovery ? LOAD_FOR.recovery : LOAD_FOR.perf;
    // a day without a recorded workout counts as load 0 – but only when load is tracked at all
    const loadOf = (k) => (hasLoad ? (loadP.get(t, k) ?? 0) : null);
    for (const p of PREDICTORS) {
      if (o.recovery ? !p.recovery : !p.perf) continue;
      let rows = oDays.map(([k, y]) => ({ k, x: p.get(t, k), y, z: p.domain === 'Training' ? null : loadOf(k) })).filter((q) => isNum(q.x));
      const rawN = rows.length;
      if (p.level || o.level) {
        const dx = p.level ? detrend(rows, 'x') : rows.map((q) => q.x);
        const dy = o.level ? detrend(rows, 'y') : rows.map((q) => q.y);
        rows = rows.map((q, i) => ({ ...q, dx: dx[i], dy: dy[i] })).filter((q) => isNum(q.dx) && isNum(q.dy));
      } else rows = rows.map((q) => ({ ...q, dx: q.x, dy: q.y }));
      if (rows.length < minPairs) { if (rawN >= 3) tooFew.push({ outcome: o.label, predictor: p.label, n: rows.length, needed: minPairs }); continue; }
      const xs = rows.map((q) => q.dx); const ys = rows.map((q) => q.dy);
      const rRaw = spearman(xs, ys);
      if (!isNum(rRaw)) continue;
      // training load as a confounder: partial rank correlation on the days where load is known
      let r = rRaw; let adjusted = false; let explainedByLoad = false;
      const zr = rows.filter((q) => isNum(q.z));
      if (zr.length >= minPairs && zr.length >= rows.length * 0.7) {
        const rx = ranks(zr.map((q) => q.dx)); const ry = ranks(zr.map((q) => q.dy)); const rz = ranks(zr.map((q) => q.z));
        const rxy = spearman(rx, ry); const rxz = spearman(rx, rz); const ryz = spearman(ry, rz);
        const pr = [rxy, rxz, ryz].every(isNum) ? partial(rxy, rxz, ryz) : null;
        if (isNum(pr)) { r = pr; adjusted = true; explainedByLoad = Math.abs(rRaw) >= 0.2 && (Math.sign(pr) !== Math.sign(rRaw) || Math.abs(pr) < Math.abs(rRaw) / 2); }
      }
      const nEff = effectiveN(rows.length, lag1(xs), lag1(ys)) - (adjusted ? 1 : 0);
      const pValue = corrPValue(r, nEff);
      const pairs = rows.map((q) => [q.x, q.y]);
      const sorted = pairs.slice().sort((a, b) => a[0] - b[0]);
      // mostly-zero factors (alcohol, …): compare "none" with "some" instead of thirds
      const minX = sorted[0][0];
      const atMin = sorted.filter((q) => q[0] === minX).length;
      let low; let high; let binary = false;
      if (atMin >= sorted.length / 2) {
        low = sorted.filter((q) => q[0] === minX); high = sorted.filter((q) => q[0] > minX); binary = true;
        if (high.length < 3) continue;
      } else {
        const third = Math.max(2, Math.floor(sorted.length / 3));
        low = sorted.slice(0, third); high = sorted.slice(-third);
      }
      const lowY = mean(low.map((q) => q[1])); const highY = mean(high.map((q) => q[1]));
      const goodWhenHigh = (highY - lowY) * (o.better === 'higher' ? 1 : -1) > 0;
      const pctOutcome = o.unit.startsWith('%');
      const scale = Math.max(Math.abs(lowY), Math.abs(highY)) || 1;
      const meaningful = pctOutcome ? Math.abs(highY - lowY) >= 0.5 : Math.abs(highY - lowY) / scale >= 0.03;
      const consistent = Math.sign(highY - lowY) === Math.sign(r) && meaningful;
      findings.push({
        outcome: o.id, outcomeLabel: o.label, outcomeUnit: o.unit, outcomeExplain: o.explain, outcomeBetter: o.better,
        predictor: p.id, predictorLabel: p.label, predictorUnit: p.unit, domain: p.domain,
        r, rRaw, adjusted, explainedByLoad, detrended: Boolean(p.level || o.level), nEff, pValue, qValue: 1,
        n: pairs.length, strength: Math.abs(r) >= 0.5 ? 'deutlich' : Math.abs(r) >= 0.3 ? 'mäßig' : 'schwach',
        lowX: [low[0][0], low[low.length - 1][0]], highX: [high[0][0], high[high.length - 1][0]], lowY, highY,
        goodWhenHigh, pairs, binary, consistent, nLow: low.length, nHigh: high.length, confirmed: false, hint: false
      });
    }
  }
  const q = bhQValues(findings.map((f) => f.pValue));
  findings.forEach((f, i) => {
    f.qValue = q[i];
    const usable = f.consistent && !f.explainedByLoad && Math.abs(f.r) >= 0.2;
    f.confirmed = usable && f.qValue <= fdr;
    f.hint = usable && !f.confirmed && f.pValue < 0.05;
  });
  findings.sort((a, b) => (b.confirmed - a.confirmed) || (a.pValue - b.pValue) || (Math.abs(b.r) - Math.abs(a.r)));
  // related predictors (kcal, carbs, protein …) tell the same story: keep the strongest per outcome + domain
  const seen = new Set();
  const relevant = findings.filter((f) => f.confirmed || f.hint).filter((f) => { const k = `${f.outcome}|${f.domain}`; if (seen.has(k)) return false; seen.add(k); return true; });
  tooFew.sort((a, b) => b.n - a.n);
  return { findings, relevant, tooFew, days, minPairs, tested: findings.length, illDays };
}

/** One-sentence explanation of a finding. */
export function findingText(f) {
  const fmtX = (v) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString('de-DE') : (Math.round(v * 10) / 10).toLocaleString('de-DE'));
  const pct = f.outcomeUnit.startsWith('%');
  const diff = Math.abs(f.highY - f.lowY);
  const diffText = pct ? `${(Math.round(diff * 10) / 10).toLocaleString('de-DE')} %-Punkte` : `${fmtX(diff)} ${f.outcomeUnit}`;
  const hi = `${fmtX(f.highX[0])}–${fmtX(f.highX[1])}`; const lo = `${fmtX(f.lowX[0])}–${fmtX(f.lowX[1])}`;
  const verb = f.goodWhenHigh ? 'besser' : 'schlechter';
  const u = f.predictorUnit ? ` ${f.predictorUnit}` : '';
  if (f.binary) return `An Tagen mit „${f.predictorLabel}“ (${f.nHigh} Tage) war ${f.outcomeLabel} im Schnitt ${diffText} ${verb} als ohne (${f.nLow} Tage).`;
  return `Wenn „${f.predictorLabel}“ hoch war (${hi}${u}), war ${f.outcomeLabel} im Schnitt ${diffText} ${verb} als bei niedrigen Werten (${lo}${u}).`;
}

const pctl = (arr, p) => { const s = arr.slice().sort((a, b) => a - b); if (!s.length) return null; const i = (s.length - 1) * p; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

/** Typical traits from your own data (last 90 days unless stated). */
export function athleteProfile(data, { now = new Date(), points = null } = {}) {
  const pts = points || allDataPoints(data, { now });
  const since = (d) => { const from = addDays(startOfDay(now), -d).toISOString(); return pts.filter((r) => r.timestamp >= from); };
  const p90 = since(90);
  const vals = (param, rows = p90) => rows.filter((r) => r.parameter === param).map((r) => r.value);
  const sections = [];
  const add = (title, items) => { const it = items.filter(Boolean); if (it.length) sections.push({ title, items: it }); };
  const f1 = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE');

  const hrv = vals('hrv'); const rhr = vals('restingHeartRate'); const sleep = vals('sleepDuration'); const need = vals('sleepNeed'); const rr = vals('respiratoryRate');
  add('Erholung & Schlaf', [
    hrv.length >= 10 && { label: 'Normalbereich HRV', value: `${f1(pctl(hrv, 0.25), 0)}–${f1(pctl(hrv, 0.75), 0)} ms`, note: 'die mittleren 50 % deiner Werte' },
    rhr.length >= 10 && { label: 'Typischer Ruhepuls', value: `${f1(median(rhr), 0)} bpm` },
    sleep.length >= 10 && { label: 'Ø Schlaf', value: `${f1(mean(sleep))} h`, note: need.length >= 10 ? `Bedarf laut WHOOP ${f1(mean(need))} h · ${Math.round((sleep.filter((s) => s >= mean(need)).length / sleep.length) * 100)} % der Nächte erreicht` : '' },
    rr.length >= 10 && { label: 'Atemfrequenz normal', value: `${f1(median(rr))} /min` }
  ]);

  const weeks = 8; const p56 = since(7 * weeks);
  const swimM = vals('swimMeters', p56); const trimp = vals('trimp', p56);
  const sessions = new Set(p56.filter((r) => ['swimMeters', 'workingSets'].includes(r.parameter)).map((r) => `${r.timestamp.slice(0, 10)}|${r.parameter}|${r.session}`)).size;
  const zl = vals('zoneMinutesLow', p56).reduce((a, b) => a + b, 0); const zm = vals('zoneMinutesModerate', p56).reduce((a, b) => a + b, 0); const zh = vals('zoneMinutesHigh', p56).reduce((a, b) => a + b, 0);
  const zt = zl + zm + zh;
  add('Training (letzte 8 Wochen)', [
    sessions && { label: 'Einheiten pro Woche', value: f1(sessions / weeks) },
    swimM.length && { label: 'Schwimmumfang pro Woche', value: `${f1(swimM.reduce((a, b) => a + b, 0) / weeks / 1000)} km` },
    trimp.length && { label: 'Belastung pro Woche', value: `${f1(trimp.reduce((a, b) => a + b, 0) / weeks, 0)} TRIMP` },
    zt > 0 && { label: 'Intensitätsverteilung', value: `${Math.round((zl / zt) * 100)} / ${Math.round((zm / zt) * 100)} / ${Math.round((zh / zt) * 100)} %`, note: `locker / mittel / hart · ${zl / zt >= 0.75 && zh / zt >= 0.1 ? 'eher polarisiert' : zm / zt >= 0.3 ? 'viel mittlere Intensität (Schwellenbereich)' : 'eher locker-lastig'}` }
  ]);

  // race traits
  const races = (data.races || []).filter((r) => r.resultType === 'official');
  const ann = annotateResults(data.races || []);
  const halfDiffs = races.map((r) => ({ r, h: halves(r) })).filter((x) => x.h && parseInt(x.r.event, 10) >= 100).map((x) => ((x.h.second - x.h.first) / x.h.first) * 100);
  const tapered = races.filter((r) => r.taperState === 'full'); const untapered = races.filter((r) => r.taperState === 'none' || !r.taperState);
  // time vs. the PB before that race (negative = faster)
  const devOf = (list) => list.map((r) => { const a = ann.get(r.id); return a && isNum(a.previousPB) ? ((r.timeSeconds - a.previousPB) / a.previousPB) * 100 : null; }).filter(isNum);
  const tapDev = devOf(tapered); const noDev = devOf(untapered);
  const lastPB = races.filter((r) => ann.get(r.id)?.isPB).sort((a, b) => toDate(b.date) - toDate(a.date))[0];
  add('Wettkampf', [
    halfDiffs.length >= 2 && { label: 'Renneinteilung (100 m+)', value: `2. Hälfte ${mean(halfDiffs) >= 0 ? '+' : '−'}${f1(Math.abs(mean(halfDiffs)))} %`, note: mean(halfDiffs) > 8 ? 'schneller Start, deutlicher Einbruch hinten' : mean(halfDiffs) > 3 ? 'typisch: schneller Start, normaler Abfall' : 'sehr gleichmäßig eingeteilt' },
    // Mindestens zwei Rennen je Gruppe: Aus einem Rennen gegen ein Rennen lässt sich kein
    // Taper-Effekt ablesen. Und das Vorzeichen muss mitgesagt werden – ein Taper kann auch
    // schlechter ausfallen, „schneller“ wäre dann schlicht falsch.
    tapDev.length >= 2 && noDev.length >= 2 && (() => { const d = mean(noDev) - mean(tapDev); return { label: 'Taper-Effekt', value: `${d >= 0 ? '' : '−'}${f1(Math.abs(d))} % ${d >= 0 ? 'schneller' : 'langsamer'}`, note: `mit vollem Taper (${tapDev.length}) vs. ohne (${noDev.length}), jeweils im Vergleich zur Bestzeit davor` }; })(),
    lastPB && { label: 'Letzte Bestzeit', value: `${lastPB.event} · ${lastPB.timeSeconds.toFixed(2).replace('.', ',')} s`, note: new Date(lastPB.date).toLocaleDateString('de-DE') },
    races.length && { label: 'Wettkampfstarts (12 Monate)', value: String(races.filter((r) => toDate(r.date) >= addDays(now, -365)).length) }
  ]);

  // strength & power
  const bw = vals('bodyWeight', since(60));
  const e1 = pts.filter((r) => r.parameter === 'e1rm' && /kniebeuge|squat/i.test(r.context)).map((r) => r.value);
  const cmj = vals('cmjHeight', pts);
  add('Kraft & Schnellkraft', [
    e1.length && bw.length && { label: 'Relative Kraft Kniebeuge', value: `${f1(Math.max(...e1) / mean(bw), 2)} × KG`, note: `bestes e1RM ${f1(Math.max(...e1), 0)} kg` },
    cmj.length && { label: 'Sprunghöhe CMJ', value: `${f1(cmj[cmj.length - 1])} cm`, note: cmj.length > 1 ? `Bestwert ${f1(Math.max(...cmj))} cm` : '' }
  ]);

  const kcal = vals('caloriesConsumed', since(30)); const prot = vals('proteinGrams', since(30)); const exp = vals('caloriesExpended', since(30));
  add('Ernährung (30 Tage)', [
    kcal.length >= 5 && { label: 'Ø gegessen', value: `${f1(mean(kcal), 0)} kcal`, note: exp.length >= 5 ? `Ø verbrannt ${f1(mean(exp), 0)} kcal` : '' },
    prot.length >= 5 && bw.length && { label: 'Protein', value: `${f1(mean(prot) / mean(bw))} g/kg`, note: mean(prot) / mean(bw) < 1.6 ? 'unter der Empfehlung für Kraft-/Sprintsport (1,6–2,2 g/kg)' : 'im empfohlenen Bereich' }
  ]);

  const rel = relationships(data, { now, points: pts });
  const top = rel.relevant.slice(0, 4);
  return { sections, patterns: top, minDataNote: `Merkmale erscheinen erst, wenn genügend Daten vorhanden sind (Zusammenhänge ab ${MIN_PAIRS} gemeinsamen Tagen, Profilwerte meist ab 10 Werten).` };
}

/** Two-sided tail probability P(|T| ≥ t) of Student's t with `df` degrees of freedom. */
function tTail(t, df) { return ibeta(df / 2, 0.5, df / (df + t * t)); }
/** P(T ≤ t) for Student's t. */
export function tCdf(t, df) { const tail = tTail(Math.abs(t), df) / 2; return t >= 0 ? 1 - tail : tail; }
/** Quantile of Student's t (bisection; p in (0.5, 1)). */
export function tQuantile(p, df) {
  let lo = 0; let hi = 1000;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (tCdf(mid, df) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export const MIN_FOR_PROBABILITY = 6;

/**
 * Trend forecast for one event + course: weighted linear trend of official times over the last
 * 2 seasons (recent results weigh more), prediction at `date` and goal probability.
 * The band is a ~68 % prediction interval (like ±1 SD) that honestly widens when there are few
 * results: residual spread corrected for the 2 fitted parameters (effective n of the weights,
 * Kish), Student-t instead of the normal distribution, plus the uncertainty of the trend line
 * itself. The goal probability is only given from MIN_FOR_PROBABILITY results on.
 */
export function forecastEvent(races, { event, course, date, target = null, now = new Date() }) {
  const list = (races || []).filter((r) => normalizeEvent(r.event) === normalizeEvent(event) && r.course === course && (r.resultType === 'official' || r.resultType === 'trainingTest') && toDate(r.date) >= addDays(now, -730) && toDate(r.date) <= toDate(now))
    .sort((a, b) => toDate(a.date) - toDate(b.date));
  if (list.length < 3) return { enough: false, n: list.length };
  const t0 = toDate(list[0].date).getTime();
  const xs = list.map((r) => (toDate(r.date).getTime() - t0) / 86_400_000);
  const ys = list.map((r) => r.timeSeconds);
  const w = xs.map((x) => Math.exp(-(xs[xs.length - 1] - x) / 180));
  const sw = w.reduce((a, b) => a + b, 0);
  const mx = xs.reduce((a, x, i) => a + w[i] * x, 0) / sw; const my = ys.reduce((a, y, i) => a + w[i] * y, 0) / sw;
  let num = 0; let den = 0;
  for (let i = 0; i < xs.length; i++) { num += w[i] * (xs[i] - mx) * (ys[i] - my); den += w[i] * (xs[i] - mx) ** 2; }
  let slope = den ? num / den : 0;
  const best = Math.min(...ys);
  // never extrapolate more than 0,5 % improvement per month, and no worsening trend beyond the same rate
  const cap = (best * 0.005) / 30;
  slope = Math.max(-cap, Math.min(cap, slope));
  const resid = ys.map((y, i) => y - (my + slope * (xs[i] - mx)));
  // effective sample size of the weights (Kish) and degrees of freedom after fitting level + slope
  const nEff = (sw * sw) / w.reduce((a, v) => a + v * v, 0);
  const df = Math.max(1, nEff - 2);
  const sdRaw = Math.sqrt((resid.reduce((a, r, i) => a + w[i] * r * r, 0) / sw) * (nEff / df));
  const sd = Math.max(best * 0.005, sdRaw);
  const atX = (toDate(date).getTime() - t0) / 86_400_000;
  const horizon = Math.max(0, atX - xs[xs.length - 1]);
  const predicted = my + slope * (atX - mx);
  const lineUnc = Math.sqrt(1 + 1 / nEff + (den > 0 ? ((atX - mx) ** 2 * sw) / den / nEff : 0));
  const scale = sd * lineUnc * (1 + Math.min(1, horizon / 180));
  const band = scale * tQuantile(0.8413, df);
  const prob = isNum(target) && list.length >= MIN_FOR_PROBABILITY ? tCdf((target - predicted) / scale, df) : null;
  const confidence = list.length >= 6 && horizon <= 120 ? 'mittel' : 'gering';
  return { enough: true, n: list.length, nTests: list.filter((r) => r.resultType === 'trainingTest').length, predicted, low: predicted - band, high: predicted + band, slopePerMonth: slope * 30, best, latest: list[list.length - 1], probability: prob, probabilityNeeds: isNum(target) && list.length < MIN_FOR_PROBABILITY ? MIN_FOR_PROBABILITY : null, confidence, horizonDays: Math.round(horizon), points: list.map((r) => ({ date: r.date, time: r.timeSeconds })) };
}

/** Forecasts for every event with a goal or ≥ 3 official results; goals use their competition date. */
export function forecasts(data, { now = new Date() } = {}) {
  const out = [];
  const seen = new Set();
  const goals = (data.goals || []).filter((g) => toDate(g.competitionDate) >= startOfDay(now));
  for (const g of goals) {
    const f = forecastEvent(data.races, { event: g.event, course: g.course, date: g.competitionDate, target: g.targetSeconds, now });
    seen.add(`${normalizeEvent(g.event)}|${g.course}`);
    out.push({ event: g.event, course: g.course, date: g.competitionDate, goal: g, ...f });
  }
  const groups = groupBy((data.races || []).filter((r) => r.resultType === 'official' || r.resultType === 'trainingTest'), (r) => `${normalizeEvent(r.event)}|${r.course}`);
  for (const [k, list] of groups) {
    if (seen.has(k) || list.length < 3) continue;
    const season = seasonOf(now);
    const date = addDays(now, 60);
    const f = forecastEvent(data.races, { event: list[0].event, course: list[0].course, date, now });
    if (f.enough) out.push({ event: list[0].event, course: list[0].course, date, goal: null, seasonEnd: season.end, ...f });
  }
  return out;
}
