// Weekly periodization targets: aerobic minutes, anaerobic minutes and sprint meters per plan week.
//
// - Aerobic = heart-rate zones Z1–3 (< 80 % HFmax), anaerobic = Z4–5 (≥ 80 % HFmax) from WHOOP.
//   This %HFmax split approximates – it does not measure – the second (anaerobic) threshold.
// - Land endurance (bike, ergometer, running …) counts less (fixed factors below): central adaptations
//   carry over, the swim-specific muscles and technique do not; anaerobic work is the most muscle-specific.
// - Short sprints barely raise the heart rate, so sprint work is tracked as meters (entered per swim
//   session, e.g. only the sprint meters of a coached session) instead of being inferred from HR.
import { isNum, sum } from '../util.js';
import { startOfWeek, addDays, toDate, inRange, dayKey } from '../dates.js';
import { weeklyZones } from './zones.js';
import { TARGET_KEYS, COUNT_TARGETS } from '../model.js';
export { TARGET_KEYS, COUNT_TARGETS, validateWeekTargets } from '../model.js';

/**
 * Fixed land factors (deliberately conservative): aerobic land minutes (Z2–3) count × 0.8, anaerobic
 * land minutes (Z4–5) × 0.4. Land Z1 does not count (barely above everyday activity on land); in the
 * water Z1 counts, because heart rate in the pool runs ~7–12 bpm lower and rests between sets are training time.
 */
export const LAND_FACTORS = { aerobic: 0.8, anaerobic: 0.4 };
export const TARGET_LABELS = { aerobicMin: 'Aerob', anaerobicMin: 'Anaerob (Z4–5)', sprintMeters: 'Sprintmeter', strengthSets: 'Kraftsätze' };

const hasAny = (t) => t && TARGET_KEYS.some((k) => isNum(t[k]));

/**
 * Targets of a plan week: own aerobic/anaerobic/sprint targets, otherwise derived from AI zone
 * targets (locker + mittel = aerob, hart = anaerob). Returns null when the week has no targets.
 */
export function weekTargets(week) {
  if (!week) return null;
  const t = week.targets || {};
  const z = week.zoneTargets;
  const hasZones = z && [z.low, z.moderate, z.high].some(isNum);
  const ownEndurance = isNum(t.aerobicMin) || isNum(t.anaerobicMin);
  if (!hasAny(t) && !hasZones) return null;
  // Own values win per key; endurance minutes fall back to the AI zone targets (locker + mittel = aerob, hart = anaerob).
  if (ownEndurance || !hasZones) return { aerobicMin: t.aerobicMin ?? null, anaerobicMin: t.anaerobicMin ?? null, sprintMeters: t.sprintMeters ?? null, strengthSets: t.strengthSets ?? null, source: 'own' };
  return { aerobicMin: (z.low || 0) + (z.moderate || 0), anaerobicMin: z.high ?? null, sprintMeters: t.sprintMeters ?? null, strengthSets: t.strengthSets ?? null, source: 'zones' };
}

/** Sprint meters of a logged (not planned) swim session: the entered total, else completed sprint repetitions. */
export function sessionSprintMeters(s) {
  if (!s || s.planned) return 0;
  if (isNum(s.sprintMeters)) return s.sprintMeters;
  return sum((s.reps || []).filter((r) => r.completed && r.intensity === 'sprint').map((r) => r.distanceMeters));
}

const round = (v) => Math.round(v);
const round5 = (v) => Math.max(0, Math.round(v / 5) * 5);

/**
 * Endurance minutes per week: water Z1–3 aerobic and Z4–5 anaerobic at full value; land (bike/ergo/run)
 * Z2–3 × 0.8 aerobic and Z4–5 × 0.4 anaerobic, land Z1 not counted. Bands: low = Z1–2, moderate = Z3, high = Z4–5.
 */
export function weightedEnduranceWeeks(activities, { weeks = 12, endingAt = new Date() } = {}) {
  const { aerobic: fa, anaerobic: fn } = LAND_FACTORS;
  const sw = weeklyZones(activities, { weeks, endingAt, kind: 'swim' });
  const ld = weeklyZones(activities, { weeks, endingAt, kind: 'cardio' });
  const weight = [0, 0, fa, fa, fn, fn];
  return sw.map((w, i) => {
    const l = ld[i]; const z = l.zones;
    const zones = w.zones.map((v, k) => v + z[k] * weight[k]);
    const bands = { low: w.bands.low + z[2] * fa, moderate: w.bands.moderate + z[3] * fa, high: w.bands.high + (z[4] + z[5]) * fn };
    const landAer = z[2] + z[3]; const landAn = z[4] + z[5];
    return {
      weekStart: w.weekStart, partial: w.partial, sessions: w.sessions + l.sessions,
      minutes: w.minutes + landAer * fa + landAn * fn, strain: w.strain + l.strain, zones, bands,
      aerobic: bands.low + bands.moderate, anaerobic: bands.high,
      swim: { aerobic: w.bands.low + w.bands.moderate, anaerobic: w.bands.high },
      land: { aerobic: landAer, anaerobic: landAn, z1: z[1], counted: landAer * fa + landAn * fn }
    };
  });
}

/** Completed working sets (warm-ups not counted) per week (Monday start) keyed by dayKey(weekStart). */
export function strengthSetsByWeek(workouts) {
  const map = new Map();
  for (const w of workouts || []) {
    const n = (w.sets || []).filter((s) => s.completed && s.setType !== 'warmup').length;
    if (!n) continue;
    const k = dayKey(startOfWeek(w.date));
    map.set(k, (map.get(k) || 0) + n);
  }
  return map;
}

/** Sprint meters per week (Monday start) keyed by dayKey(weekStart). */
export function sprintMetersByWeek(swims) {
  const map = new Map();
  for (const s of swims || []) {
    const m = sessionSprintMeters(s);
    if (!(m > 0)) continue;
    const k = dayKey(startOfWeek(s.date));
    map.set(k, (map.get(k) || 0) + m);
  }
  return map;
}

/**
 * Target vs. actual for every week of a plan's periodization. Future weeks have actual = null.
 * Returns { rows: [{ week, targets, actual: { aerobicMin, anaerobicMin, sprintMeters, swim, land } | null, current }] }.
 */
export function periodizationStatus(plan, data, now = new Date()) {
  const phases = plan?.periodization || [];
  if (!phases.length) return { rows: [] };
  const first = startOfWeek(phases[0].startDate);
  const nWeeks = Math.max(1, Math.round((startOfWeek(now) - first) / (7 * 86_400_000)) + 1);
  const weeks = new Map(weightedEnduranceWeeks(data.activities, { weeks: Math.min(104, nWeeks), endingAt: now }).map((w) => [dayKey(w.weekStart), w]));
  const sprint = sprintMetersByWeek(data.swims);
  const sets = strengthSetsByWeek(data.strength);
  const thisWeek = dayKey(startOfWeek(now));
  const rows = phases.map((week) => {
    const k = dayKey(startOfWeek(week.startDate));
    const started = toDate(week.startDate) <= now;
    const w = weeks.get(k);
    const actual = started ? {
      aerobicMin: w ? round(w.aerobic) : 0, anaerobicMin: w ? round(w.anaerobic) : 0, sprintMeters: sprint.get(k) || 0, strengthSets: sets.get(k) || 0,
      swim: w ? w.swim : { aerobic: 0, anaerobic: 0 }, land: w ? w.land : { aerobic: 0, anaerobic: 0 }
    } : null;
    return { week, targets: weekTargets(week), actual, current: k === thisWeek };
  });
  return { rows };
}

/**
 * Ziele und Ist einer bestimmten Woche des aktiven Plans, oder null.
 * `date` darf in einer vergangenen Woche liegen – dafür ist der Umschalter „Letzte Woche“ da.
 */
export function periodWeekAt(data, date, now = new Date()) {
  const key = dayKey(startOfWeek(date));
  for (const plan of (data.plans || []).filter((p) => p.status === 'active')) {
    const row = periodizationStatus(plan, data, now).rows.find((r) => dayKey(startOfWeek(r.week.startDate)) === key);
    if (row) return { plan, ...row };
  }
  return null;
}

/** Status of the current week of the active plan, or null. */
export function currentPeriodWeek(data, now = new Date()) {
  const plan = (data.plans || []).find((p) => p.status === 'active' && (p.periodization || []).some((w) => inRange(now, { start: toDate(w.startDate), end: addDays(toDate(w.endDate), 1) })));
  if (!plan) return null;
  const st = periodizationStatus(plan, data, now);
  const row = st.rows.find((r) => r.current);
  return row ? { plan, ...row } : null;
}

/** Percent of target reached, or null without a target. */
export function targetPercent(actual, target) {
  return isNum(target) && target > 0 && isNum(actual) ? (actual / target) * 100 : null;
}

/**
 * Per-week targets from a "normal week" (100 % load): aerobic follows the week's load; anaerobic and
 * sprint meters too, except in taper weeks where they stay at 100 % (taper: cut volume, keep intensity –
 * Bosquet et al. 2007). A starting point the user edits, not a prescription.
 */
export function scaleTargets(base, week) {
  if (!hasAny(base)) return null;
  const load = (isNum(week.targetLoadPercent) ? week.targetLoadPercent : 100) / 100;
  const keepIntensity = week.phase === 'taper';
  const f = (v, k) => {
    if (!isNum(v)) return null;
    const x = k === 'aerobicMin' || !keepIntensity ? v * load : v;
    return k === 'sprintMeters' ? Math.max(0, Math.round(x / 25) * 25) : k === 'strengthSets' ? Math.max(0, Math.round(x)) : round5(x);
  };
  return Object.fromEntries(TARGET_KEYS.map((k) => [k, f(base[k], k)]));
}
