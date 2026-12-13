// Weekly periodization targets: aerobic minutes, anaerobic minutes and sprint meters per plan week.
//
// - Aerobic = heart-rate zones Z1–3 (< 80 % HFmax), anaerobic = Z4–5 (≥ 80 % HFmax) from WHOOP.
//   This %HFmax split approximates – it does not measure – the second (anaerobic) threshold.
// - Land endurance (bike, ergometer, running …) counts with the user's land factor (default 0.8:
//   10 min on land count like 8 min in the water), because time in the water is worth more for a swimmer.
// - Short sprints barely raise the heart rate, so sprint work is tracked as meters (entered per swim
//   session, e.g. only the sprint meters of a coached session) instead of being inferred from HR.
import { isNum, sum } from '../util.js';
import { startOfWeek, addDays, toDate, inRange, dayKey } from '../dates.js';
import { weeklyZones } from './zones.js';
import { TARGET_KEYS } from '../model.js';
export { TARGET_KEYS, validateWeekTargets } from '../model.js';

export const DEFAULT_LAND_FACTOR = 0.8;
export const LAND_FACTOR_MIN = 0.3;
export const LAND_FACTOR_MAX = 1;
export const TARGET_LABELS = { aerobicMin: 'Aerob (Z1–3)', anaerobicMin: 'Anaerob (Z4–5)', sprintMeters: 'Sprintmeter' };

export function landFactor(data) {
  const f = Number(data?.settings?.landFactor);
  return Number.isFinite(f) && f >= LAND_FACTOR_MIN && f <= LAND_FACTOR_MAX ? f : DEFAULT_LAND_FACTOR;
}

export function validLandFactor(f) { return isNum(f) && f >= LAND_FACTOR_MIN && f <= LAND_FACTOR_MAX; }

const hasAny = (t) => t && TARGET_KEYS.some((k) => isNum(t[k]));

/**
 * Targets of a plan week: own aerobic/anaerobic/sprint targets, otherwise derived from AI zone
 * targets (locker + mittel = aerob, hart = anaerob). Returns null when the week has no targets.
 */
export function weekTargets(week) {
  if (!week) return null;
  if (hasAny(week.targets)) return { aerobicMin: week.targets.aerobicMin ?? null, anaerobicMin: week.targets.anaerobicMin ?? null, sprintMeters: week.targets.sprintMeters ?? null, source: 'own' };
  const z = week.zoneTargets;
  if (z && [z.low, z.moderate, z.high].some(isNum)) return { aerobicMin: (z.low || 0) + (z.moderate || 0), anaerobicMin: z.high ?? null, sprintMeters: null, source: 'zones' };
  return null;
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
 * Endurance minutes per week with the land factor applied: swim zones count fully, land zones
 * (bike/ergo/run) times the factor. Same shape as weeklyZones(), plus aerobic/anaerobic and the raw parts.
 */
export function weightedEnduranceWeeks(activities, { weeks = 12, endingAt = new Date(), factor = DEFAULT_LAND_FACTOR } = {}) {
  const sw = weeklyZones(activities, { weeks, endingAt, kind: 'swim' });
  const ld = weeklyZones(activities, { weeks, endingAt, kind: 'cardio' });
  return sw.map((w, i) => {
    const l = ld[i];
    const zones = w.zones.map((v, z) => v + l.zones[z] * factor);
    const bands = { low: w.bands.low + l.bands.low * factor, moderate: w.bands.moderate + l.bands.moderate * factor, high: w.bands.high + l.bands.high * factor };
    return {
      weekStart: w.weekStart, partial: w.partial, sessions: w.sessions + l.sessions,
      minutes: w.minutes + l.minutes * factor, strain: w.strain + l.strain, zones, bands,
      aerobic: bands.low + bands.moderate, anaerobic: bands.high,
      swim: { aerobic: w.bands.low + w.bands.moderate, anaerobic: w.bands.high },
      land: { aerobic: l.bands.low + l.bands.moderate, anaerobic: l.bands.high }, factor
    };
  });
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
 * Returns { factor, rows: [{ week, targets, actual: { aerobicMin, anaerobicMin, sprintMeters, swim, land } | null, current }] }.
 */
export function periodizationStatus(plan, data, now = new Date()) {
  const phases = plan?.periodization || [];
  const factor = landFactor(data);
  if (!phases.length) return { factor, rows: [] };
  const first = startOfWeek(phases[0].startDate);
  const nWeeks = Math.max(1, Math.round((startOfWeek(now) - first) / (7 * 86_400_000)) + 1);
  const weeks = new Map(weightedEnduranceWeeks(data.activities, { weeks: Math.min(104, nWeeks), endingAt: now, factor }).map((w) => [dayKey(w.weekStart), w]));
  const sprint = sprintMetersByWeek(data.swims);
  const thisWeek = dayKey(startOfWeek(now));
  const rows = phases.map((week) => {
    const k = dayKey(startOfWeek(week.startDate));
    const started = toDate(week.startDate) <= now;
    const w = weeks.get(k);
    const actual = started ? {
      aerobicMin: w ? round(w.aerobic) : 0, anaerobicMin: w ? round(w.anaerobic) : 0, sprintMeters: sprint.get(k) || 0,
      swim: w ? w.swim : { aerobic: 0, anaerobic: 0 }, land: w ? w.land : { aerobic: 0, anaerobic: 0 }
    } : null;
    return { week, targets: weekTargets(week), actual, current: k === thisWeek };
  });
  return { factor, rows };
}

/** Status of the current week of the active plan, or null. */
export function currentPeriodWeek(data, now = new Date()) {
  const plan = (data.plans || []).find((p) => p.status === 'active' && (p.periodization || []).some((w) => inRange(now, { start: toDate(w.startDate), end: addDays(toDate(w.endDate), 1) })));
  if (!plan) return null;
  const st = periodizationStatus(plan, data, now);
  const row = st.rows.find((r) => r.current);
  return row ? { plan, factor: st.factor, ...row } : null;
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
    return k === 'sprintMeters' ? Math.max(0, Math.round(x / 25) * 25) : round5(x);
  };
  return Object.fromEntries(TARGET_KEYS.map((k) => [k, f(base[k], k)]));
}
