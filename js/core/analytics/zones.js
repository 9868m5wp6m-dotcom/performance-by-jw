// Heart-rate zone analytics from wearable workouts (WHOOP zone durations, % of max HR).
// WHOOP zones: 0 < 50 %, 1 = 50–60 %, 2 = 60–70 %, 3 = 70–80 %, 4 = 80–90 %, 5 = 90–100 % of max HR.
// For training-intensity distribution they are grouped into a 3-zone model (low Z1–2, moderate Z3,
// high Z4–5). That grouping by %HRmax approximates – but is not identical to – lactate/ventilatory zones.
import { sum, isNum } from '../util.js';
import { startOfWeek, addDays, toDate, inRange, dayKey } from '../dates.js';
import { sportKind, sportLabel } from '../import/whoop.js';

export const ZONES = [
  { n: 0, label: 'Zone 0', range: '< 50 %', name: 'sehr leicht' },
  { n: 1, label: 'Zone 1', range: '50–60 %', name: 'Regeneration' },
  { n: 2, label: 'Zone 2', range: '60–70 %', name: 'Grundlage' },
  { n: 3, label: 'Zone 3', range: '70–80 %', name: 'Tempo' },
  { n: 4, label: 'Zone 4', range: '80–90 %', name: 'Schwelle' },
  { n: 5, label: 'Zone 5', range: '90–100 %', name: 'Maximal' }
];
export const BANDS = { low: { label: 'Locker (Z1–2)', zones: [1, 2] }, moderate: { label: 'Mittel (Z3)', zones: [3] }, high: { label: 'Hart (Z4–5)', zones: [4, 5] } };
// "endurance" = active endurance training (swimming + bike/ergometer/running …), the basis of plan zone targets.
export const KIND_LABELS = { endurance: 'Ausdauer', swim: 'Schwimmen', cardio: 'Rad, Ergo & Lauf', strength: 'Kraft', all: 'Alles' };
export const ENDURANCE_KINDS = ['swim', 'cardio'];

const zeros = () => [0, 0, 0, 0, 0, 0];
const addZones = (acc, z) => { (z || []).forEach((v, i) => { if (isNum(v) && i < 6) acc[i] += v; }); return acc; };

export function bandMinutes(zoneMinutes) {
  const z = zoneMinutes || zeros();
  return Object.fromEntries(Object.entries(BANDS).map(([k, b]) => [k, sum(b.zones.map((i) => z[i] || 0))]));
}

/** Share of low/moderate/high in percent of Z1–Z5 minutes (Z0 excluded). */
export function intensityDistribution(zoneMinutes) {
  const b = bandMinutes(zoneMinutes);
  const total = b.low + b.moderate + b.high;
  if (!(total > 0)) return null;
  const pct = { low: (b.low / total) * 100, moderate: (b.moderate / total) * 100, high: (b.high / total) * 100 };
  let model = 'gemischt';
  if (pct.low >= 75 && pct.high >= pct.moderate) model = 'polarisiert';
  else if (pct.low >= 70 && pct.moderate > pct.high) model = 'pyramidal';
  else if (pct.moderate + pct.high > 45) model = 'schwellenbetont';
  return { minutes: b, total, pct, model };
}

const filterKind = (activities, kind) => (activities || []).filter((a) => kind === 'all' || (kind === 'endurance' ? ENDURANCE_KINDS.includes(sportKind(a.sport)) : sportKind(a.sport) === kind));

/** Minutes per zone and per week (Monday start), oldest first; the current week is marked partial. */
export function weeklyZones(activities, { weeks = 12, endingAt = new Date(), kind = 'all' } = {}) {
  const list = filterKind(activities, kind);
  const thisWeek = startOfWeek(endingAt);
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(thisWeek, -7 * i);
    const r = { start, end: new Date(addDays(start, 7).getTime() - 1) };
    const acts = list.filter((a) => inRange(a.start, r));
    const zones = acts.reduce((acc, a) => addZones(acc, a.zoneMinutes), zeros());
    out.push({
      weekStart: start, partial: i === 0, sessions: acts.length,
      minutes: sum(acts.map((a) => (toDate(a.end) - toDate(a.start)) / 60000)),
      strain: sum(acts.map((a) => a.strain || 0)), zones, bands: bandMinutes(zones)
    });
  }
  return out;
}

/** Totals per sport in a range. */
export function zonesBySport(activities, r) {
  const map = new Map();
  for (const a of (activities || []).filter((x) => inRange(x.start, r))) {
    const key = sportLabel(a.sport);
    const e = map.get(key) || { sport: key, kind: sportKind(a.sport), sessions: 0, minutes: 0, strain: 0, zones: zeros() };
    e.sessions++; e.minutes += (toDate(a.end) - toDate(a.start)) / 60000; e.strain += a.strain || 0; addZones(e.zones, a.zoneMinutes);
    map.set(key, e);
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes);
}

/** Plan week covering a date (periodization entries carry startDate/endDate and optional zone targets). */
export function planWeekFor(plans, date) {
  const t = toDate(date).getTime();
  for (const p of (plans || []).filter((x) => x.status === 'active')) {
    for (const w of p.periodization || []) {
      if (toDate(w.startDate).getTime() <= t && t <= toDate(w.endDate).getTime() + 86_399_999) return { plan: p, week: w };
    }
  }
  return null;
}

/** Target vs. actual minutes per band for one week. Targets: week.zoneTargets = { low, moderate, high } minutes. */
export function zoneTargetCheck(week, target) {
  if (!target) return null;
  return Object.keys(BANDS).map((k) => {
    const goal = target[k]; const actual = week.bands[k];
    return { band: k, label: BANDS[k].label, target: isNum(goal) ? goal : null, actual, percent: isNum(goal) && goal > 0 ? (actual / goal) * 100 : null };
  });
}

export const dayZoneKey = (a) => dayKey(a.start);
