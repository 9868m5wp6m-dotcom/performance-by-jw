// Adaptation monitor: is the athlete getting fitter, stagnating or overreaching? Pure functions.
// - Form curve (impulse-response / "fitness–fatigue" model after Banister 1975, in the common
//   CTL/ATL/TSB form): daily load = Edwards TRIMP from WHOOP zones; fitness = 42-day exponentially
//   weighted average, fatigue = 7-day average, form = fitness − fatigue (of the previous day).
//   Future days use the planned sessions, so the form on competition day can be projected.
// - Areas: endurance & heart, strength, power, speed & speed endurance, recovery – each compares
//   recent values with the athlete's own earlier values (no population norms).
import { isNum, mean, sum } from '../util.js';
import { addDays, startOfDay, dayKey, toDate, eachDay } from '../dates.js';
import { trimpOf, hrvStatus, loadSummary } from './load.js';
import { sportKind } from '../import/whoop.js';
import { diagnosticTrends } from './diagnostics.js';
import { strengthDashboard } from './strength.js';
import { COMPLAINT_REGIONS } from '../model.js';

const CTL_DAYS = 42; const ATL_DAYS = 7;
const KIND_OF_PLANNED = { swimming: 'swim', strength: 'strength', cardio: 'cardio', recovery: 'other' };
const FALLBACK_RATE = { swim: 2.0, cardio: 2.0, strength: 1.2, other: 0.8 }; // TRIMP per minute
const ZONE_WEIGHT = { low: 1.5, moderate: 3, high: 4.5 };

/** Personal TRIMP per minute by kind (last 60 days), used to estimate planned sessions. */
export function loadRates(activities, now = new Date()) {
  const from = addDays(now, -60); const acc = {};
  for (const a of activities || []) {
    if (toDate(a.start) < from || toDate(a.start) > now) continue;
    const min = (toDate(a.end) - toDate(a.start)) / 60000; if (!(min > 5)) continue;
    const k = sportKind(a.sport); (acc[k] ||= { t: 0, m: 0, n: 0 }); acc[k].t += trimpOf(a); acc[k].m += min; acc[k].n++;
  }
  const out = { ...FALLBACK_RATE }; const personal = {};
  for (const [k, v] of Object.entries(acc)) if (v.n >= 3 && v.m > 0) { out[k] = v.t / v.m; personal[k] = true; }
  return { rates: out, personal };
}

/** Estimated TRIMP of a planned session (zone minutes if given, else duration × personal rate). */
export function plannedLoad(s, rates) {
  if (s.status === 'skipped') return 0;
  const z = s.zoneTargets;
  if (z && (z.low || z.moderate || z.high)) return (z.low || 0) * ZONE_WEIGHT.low + (z.moderate || 0) * ZONE_WEIGHT.moderate + (z.high || 0) * ZONE_WEIGHT.high;
  const min = s.plannedDurationMinutes || (s.kind === 'strength' ? 60 : s.kind === 'recovery' ? 30 : 60);
  return min * (rates[KIND_OF_PLANNED[s.kind]] ?? 1.5);
}

export function formState(pct) {
  if (!isNum(pct)) return { key: null, label: '–', cls: '' };
  if (pct > 25) return { key: 'veryFresh', label: 'Sehr frisch', cls: 'accent', text: 'Kaum Ermüdung – ideal für Wettkämpfe. Bleibt es lange so, geht Fitness langsam verloren.' };
  if (pct > 5) return { key: 'fresh', label: 'Frisch', cls: 'good', text: 'Ermüdung deutlich unter deiner Fitness – gute Voraussetzung für Bestleistungen.' };
  if (pct >= -10) return { key: 'neutral', label: 'Ausgeglichen', cls: 'accent', text: 'Belastung und Erholung halten sich die Waage.' };
  if (pct >= -30) return { key: 'building', label: 'Im Aufbau', cls: 'warn', text: 'Normale Trainingsermüdung – so entsteht Anpassung. Vor Wettkämpfen abbauen.' };
  return { key: 'overload', label: 'Hohe Ermüdung', cls: 'crit', text: 'Ermüdung weit über deiner Fitness. Mehrere Tage so: Erholung einplanen, auf HRV, Schlaf und Beschwerden achten.' };
}

/**
 * Form curve from `history` days ago until `until` (default +14 days).
 * plans: all plans; their scheduled sessions after today are the projection.
 */
export function formCurve(data, { now = new Date(), until = null, history = 120 } = {}) {
  const today = startOfDay(now);
  const end = startOfDay(until || addDays(today, 14));
  const warm = 180; // warm-up so the 42-day average has settled
  const start = addDays(today, -(history + warm));
  const loads = new Map(eachDay({ start, end: today }).map((d) => [dayKey(d), 0]));
  let firstData = null;
  for (const a of data.activities || []) {
    const k = dayKey(a.start); if (!loads.has(k)) continue;
    loads.set(k, loads.get(k) + trimpOf(a));
    if (!firstData || toDate(a.start) < firstData) firstData = toDate(a.start);
  }
  const { rates, personal } = loadRates(data.activities, now);
  const planned = new Map();
  for (const p of data.plans || []) for (const s of p.sessions || []) {
    const d = startOfDay(s.date); if (d <= today || d > end || s.status !== 'scheduled') continue;
    planned.set(dayKey(d), (planned.get(dayKey(d)) || 0) + plannedLoad(s, rates));
  }
  // Seed fitness and fatigue with the average daily load of the first 4 weeks of data, so the curve
  // does not start at zero (which would show weeks of artificial "fatigue" after the first workout).
  const firstKey = firstData ? dayKey(firstData) : null;
  const seedDays = firstData ? eachDay({ start: startOfDay(firstData), end: addDays(startOfDay(firstData), 27) }).filter((d) => d <= today) : [];
  const seed = seedDays.length ? sum(seedDays.map((d) => loads.get(dayKey(d)) || 0)) / seedDays.length : 0;
  let ctl = 0; let atl = 0; const series = [];
  for (const d of eachDay({ start, end })) {
    const k = dayKey(d); const future = d > today;
    if (k === firstKey) { ctl = seed; atl = seed; }
    const load = future ? planned.get(k) || 0 : loads.get(k) || 0;
    const form = ctl - atl; // form of the day = yesterday's fitness − fatigue
    ctl += (load - ctl) / CTL_DAYS; atl += (load - atl) / ATL_DAYS;
    if (d >= addDays(today, -history)) series.push({ day: k, load: Math.round(load), ctl, atl, form, formPct: ctl > 1 ? (form / ctl) * 100 : null, projected: future });
  }
  const at = (day) => series.find((x) => x.day === dayKey(day)) || null;
  const t = at(today);
  const daysOfData = firstData ? Math.round((today - startOfDay(firstData)) / 86_400_000) : 0;
  return { series, today: t, end: at(end), rates, personal, plannedDays: planned.size, daysOfData, settled: daysOfData >= 28, at };
}

const rel = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null);
function avgMeasure(measurements, kind, from, to) {
  const v = (measurements || []).filter((m) => m.kind === kind && isNum(m.value) && toDate(m.measuredAt) >= from && toDate(m.measuredAt) < to).map((m) => m.value);
  return v.length >= 4 ? mean(v) : null;
}

/** Status of one area from its metric verdicts. */
function areaStatus(metrics) {
  const v = metrics.map((m) => m.verdict).filter(Boolean);
  if (!v.length) return null;
  const up = v.filter((x) => x === 'better').length; const down = v.filter((x) => x === 'worse').length;
  if (v.includes('warn')) return 'warn';
  return up > down ? 'up' : down > up ? 'down' : 'flat';
}

export const AREA_STATUS = { up: { label: 'verbessert', cls: 'good', icon: '↗' }, flat: { label: 'stabil', cls: 'accent', icon: '→' }, down: { label: 'schlechter', cls: 'warn', icon: '↘' }, warn: { label: 'Achtung', cls: 'crit', icon: '!' } };

/** Adaptation per area: recent own values vs. earlier own values. */
export function adaptationAreas(data, now = new Date()) {
  const ms = data.measurements || [];
  const d14 = addDays(now, -14); const d60 = addDays(now, -60); const d42 = addDays(now, -42); const end = addDays(now, 1);
  const trends = diagnosticTrends(data.settings?.diagnostics).filter((r) => r.previous && toDate(r.latest.date) >= addDays(now, -120));
  const fromTests = (params) => trends.filter((r) => params.includes(r.param)).map((r) => ({
    label: r.label + (r.context ? ` (${r.context})` : ''), value: r.latest.value, unit: r.unit, change: r.changePct, verdict: r.verdict === 'same' ? 'same' : r.verdict, source: 'Test', date: r.latest.date
  }));

  // Endurance & heart
  const rhrNow = avgMeasure(ms, 'restingHeartRate', d14, end); const rhrBase = avgMeasure(ms, 'restingHeartRate', d60, d14);
  const hv = hrvStatus(ms, now);
  const endurance = [
    ...(isNum(rhrNow) && isNum(rhrBase) ? [{ label: 'Ruhepuls (14 Tage vs. davor)', value: rhrNow, unit: 'bpm', change: rel(rhrNow, rhrBase), verdict: rhrNow <= rhrBase - 1.5 ? 'better' : rhrNow >= rhrBase + 2 ? 'worse' : 'same', source: 'WHOOP' }] : []),
    ...(hv.enough ? [{ label: 'HRV (7 Tage vs. Normalbereich)', value: hv.rolling, unit: 'ms', change: rel(hv.rolling, hv.baseline), verdict: hv.status === 'above' ? 'better' : hv.status === 'below' ? 'worse' : 'same', source: 'WHOOP' }] : []),
    ...fromTests(['ctrlHrEnd', 'hrRecovery60', 'hrAtPace', 'css', 't30Pace', 'vo2max', 'lt2Pace', 'lt2Speed', 'ftp'])
  ];

  // Strength: best estimated 1RM of the last 6 weeks vs. the 6 weeks before
  const sd = strengthDashboard(data, now, { days: 42 });
  const strength = [
    ...sd.lifts.filter((l) => l.period && isNum(l.previous)).map((l) => { const c = rel(l.period.e1rm, l.previous); return { label: `${l.label} (1RM geschätzt)`, value: l.period.e1rm, unit: 'kg', change: c, verdict: c >= 2 ? 'better' : c <= -3 ? 'worse' : 'same', source: 'Training' }; }),
    ...fromTests(['e1rm', 'relativeStrength', 'isometricForce'])
  ];
  const power = fromTests(['cmjHeight', 'sjHeight', 'rsi', 'eur', 'rfd', 'isometricForceRel', 'meanVelocity']);
  const speed = fromTests(['sprintTime', 'maxSpeed', 'startTime15', 'kick25', 'time100Max', 'repeatSprintMean', 'fatigueIndex', 'ctrlSprintMean', 'ctrlDropOff', 'lactatePeak', 'strokesPerLength', 'ctrlSpl']);

  // Recovery
  const sleepNow = avgMeasure(ms, 'sleepDuration', d14, end); const sleepBase = avgMeasure(ms, 'sleepDuration', d60, d14);
  const ls = loadSummary(data.activities, now);
  const comp = (data.wellness || []).filter((c) => toDate(c.date) >= addDays(now, -28) && Array.isArray(c.complaints) && c.complaints.length);
  const byRegion = {};
  for (const c of comp) for (const x of c.complaints) { const r = (byRegion[x.region] ||= { days: 0, max: 0 }); r.days++; r.max = Math.max(r.max, x.pain); }
  const regions = Object.entries(byRegion).sort((a, b) => b[1].days - a[1].days).map(([k, v]) => ({ region: COMPLAINT_REGIONS[k] || k, ...v }));
  const recovery = [
    ...(hv.enough ? [{ label: 'HRV-Schwankung (7 Tage)', value: hv.cv, unit: '%', verdict: hv.cv > 10 ? 'worse' : 'same', source: 'WHOOP', note: hv.cv > 10 ? 'Unruhig – oft bei hoher Belastung, Stress oder beginnendem Infekt.' : 'Stabil.' }] : []),
    ...(isNum(sleepNow) && isNum(sleepBase) ? [{ label: 'Schlaf (14 Tage vs. davor)', value: sleepNow, unit: 'h', change: rel(sleepNow, sleepBase), verdict: sleepNow >= sleepBase + 0.25 ? 'better' : sleepNow <= sleepBase - 0.33 ? 'worse' : 'same', source: 'WHOOP' }] : []),
    ...(ls.enough && isNum(ls.ratio) ? [{ label: 'Belastung 7 vs. 28 Tage', value: ls.ratio, unit: '×', verdict: ls.ratio > 1.5 ? 'warn' : ls.ratio > 1.3 ? 'worse' : 'same', source: 'WHOOP', note: ls.verdict }] : []),
    ...(regions.length ? [{ label: 'Beschwerden (28 Tage)', value: null, unit: '', verdict: regions.some((r) => r.max >= 6 || r.days >= 7) ? 'warn' : 'same', source: 'Check-in', note: regions.map((r) => `${r.region}: ${r.days} Tag${r.days === 1 ? '' : 'e'}, max. ${r.max}/10`).join(' · ') }] : [])
  ];
  const areas = [
    { id: 'endurance', title: 'Ausdauer & Herz', metrics: endurance, empty: 'Braucht ca. 3 Wochen WHOOP-Daten oder zwei Kontrollserien.' },
    { id: 'strength', title: 'Kraft', metrics: strength, empty: 'Braucht Krafttrainings aus 12 Wochen (Hevy) oder zwei Krafttests.' },
    { id: 'power', title: 'Schnellkraft', metrics: power, empty: 'Braucht zwei Sprungtests (z. B. CMJ montags vor der Kraft).' },
    { id: 'speed', title: 'Schnelligkeit & Geschwindigkeitsausdauer', metrics: speed, empty: 'Braucht zwei Tests, z. B. 15-m-Sprint oder die 4 × 50 m der Kontrollserie.' },
    { id: 'recovery', title: 'Erholung & Belastbarkeit', metrics: recovery, empty: 'Braucht ca. 3 Wochen WHOOP-Daten.' }
  ].map((a) => ({ ...a, status: areaStatus(a.metrics) }));
  return { areas, complaints: regions };
}
