// Competition database analytics: any distance, personal/season bests, averages, improvement in %, first vs second
// half from splits, qualification times and the race-day context (recovery, sleep, load, taper phase).
import { isNum, mean, normalizeEvent, groupBy, localeCompare } from '../util.js';
import { toDate, dayKey, iso } from '../dates.js';
import { planWeekFor } from './zones.js';
import { loadSummary } from './load.js';

export const RACE_DISTANCES = [15, 25, 50, 75, 100, 150, 200, 400, 800, 1500];
export const RACE_STROKES = { freestyle: 'Freistil', butterfly: 'Schmetterling', backstroke: 'Rücken', breaststroke: 'Brust', medley: 'Lagen' };
export const RACE_ROUNDS = ['Vorlauf', 'Zwischenlauf', 'Finale', 'Zeitlauf', 'Einzelstart'];
export const TAPER_STATES = { none: 'ohne Taper', partial: 'Teil-Taper', full: 'voller Taper' };

const STROKE_RX = [['butterfly', /schmetterling|butterfly|fly|delfin|delphin/i], ['backstroke', /rücken|ruecken|back/i], ['breaststroke', /brust|breast/i], ['medley', /lagen|medley|\bim\b/i], ['freestyle', /freistil|freestyle|kraul|free/i]];

/** "100 m Freistil" → { distance: 100, stroke: 'freestyle' }; relays ("4×50") keep distance null. */
export function parseEvent(event) {
  const s = String(event || '');
  const relay = /\d\s*[x×]\s*\d/.test(s);
  const m = s.match(/(\d{2,4})\s*m/i) || s.match(/^(\d{2,4})\b/);
  const stroke = (STROKE_RX.find(([, rx]) => rx.test(s)) || [null])[0];
  return { distance: !relay && m ? Number(m[1]) : null, stroke, relay };
}

export const eventName = (distance, stroke) => `${distance} m ${RACE_STROKES[stroke] || stroke}`;

/** Season = 1 September to 31 August (German swimming season). */
export function seasonOf(date) {
  const d = toDate(date); const y = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  return { key: `${y}/${String((y + 1) % 100).padStart(2, '0')}`, start: new Date(y, 8, 1), end: new Date(y + 1, 7, 31, 23, 59, 59) };
}

/**
 * First vs second half. Splits are lap times (sum ≈ end time). A single split is read as the time at half distance.
 * Cumulative times can be converted beforehand with lapsFromCumulative().
 */
export function halves(result) {
  const t = result.timeSeconds; const sp = (result.splitsSeconds || []).filter((x) => isNum(x) && x > 0);
  if (!isNum(t) || !sp.length) return null;
  let first; let second;
  if (sp.length === 1 && sp[0] < t) { first = sp[0]; second = t - sp[0]; }
  else if (sp.length % 2 === 0 && Math.abs(sp.reduce((a, b) => a + b, 0) - t) <= Math.max(0.3, t * 0.01)) {
    first = sp.slice(0, sp.length / 2).reduce((a, b) => a + b, 0); second = t - first;
  } else return null;
  const diff = second - first;
  return { first: Math.round(first * 100) / 100, second: Math.round(second * 100) / 100, diff: Math.round(diff * 100) / 100, diffPct: Math.round((diff / first) * 1000) / 10 };
}

/** Converts cumulative split times (e.g. 12.1; 25.4; 39.0) to lap times. Returns null if not increasing. */
export function lapsFromCumulative(cum) {
  const out = [];
  for (let i = 0; i < cum.length; i++) { const d = i ? cum[i] - cum[i - 1] : cum[i]; if (!(d > 0)) return null; out.push(Math.round(d * 100) / 100); }
  return out;
}

const keyOf = (r) => `${normalizeEvent(r.event)}|${r.course}`;
const byDate = (a, b) => toDate(a.date) - toDate(b.date);

/** Per result: PB/SB flags, gap to the PB before it and improvement in %. Only same event, course and result type. */
export function annotateResults(results) {
  const out = new Map();
  for (const list of groupBy(results, (r) => `${keyOf(r)}|${r.resultType}`).values()) {
    let pb = null; const sbs = new Map();
    for (const r of list.slice().sort(byDate)) {
      const season = seasonOf(r.date).key; const sb = sbs.get(season) ?? null;
      const isPB = pb === null || r.timeSeconds < pb; const isSB = sb === null || r.timeSeconds < sb;
      out.set(r.id, { isPB: isPB && pb !== null, firstResult: pb === null, isSB: isSB && sb !== null, previousPB: pb, vsPreviousPB: pb !== null ? r.timeSeconds - pb : null, improvementPct: pb !== null && isPB ? Math.round(((pb - r.timeSeconds) / pb) * 1000) / 10 : null, season });
      if (isPB) pb = r.timeSeconds; if (isSB) sbs.set(season, r.timeSeconds);
    }
  }
  return out;
}

/** Bests table: one row per event + course with PB, SB, season average, improvement and qualification status. */
export function bestTimesTable(results, qualifications = [], now = new Date()) {
  const season = seasonOf(now);
  const rows = [...groupBy(results.filter((r) => r.resultType !== 'relaySplit'), keyOf).values()].map((list) => {
    const off = list.filter((r) => r.resultType === 'official');
    const pool = off.length ? off : list;
    const best = (arr) => arr.reduce((a, r) => (!a || r.timeSeconds < a.timeSeconds ? r : a), null);
    const pb = best(pool); const inSeason = pool.filter((r) => toDate(r.date) >= season.start && toDate(r.date) <= season.end);
    const sb = best(inSeason); const sorted = pool.slice().sort(byDate);
    const lastSeason = pool.filter((r) => toDate(r.date) >= new Date(season.start.getFullYear() - 1, 8, 1) && toDate(r.date) < season.start);
    const lsb = best(lastSeason);
    const quals = qualifications.filter((q) => normalizeEvent(q.event) === normalizeEvent(list[0].event) && q.course === list[0].course)
      .map((q) => ({ ...q, achieved: pb ? pb.timeSeconds <= q.seconds : false, gap: pb ? Math.round((pb.timeSeconds - q.seconds) * 100) / 100 : null }));
    return {
      key: keyOf(list[0]), event: list[0].event, course: list[0].course, officialOnly: Boolean(off.length), count: pool.length,
      pb, sb, seasonAverage: inSeason.length ? Math.round(mean(inSeason.map((r) => r.timeSeconds)) * 100) / 100 : null,
      seasonCount: inSeason.length, first: sorted[0], latest: sorted[sorted.length - 1],
      improvementPct: sorted.length > 1 && pb ? Math.round(((sorted[0].timeSeconds - pb.timeSeconds) / sorted[0].timeSeconds) * 1000) / 10 : null,
      vsLastSeasonPct: sb && lsb ? Math.round(((lsb.timeSeconds - sb.timeSeconds) / lsb.timeSeconds) * 1000) / 10 : null,
      qualifications: quals
    };
  });
  return rows.sort((a, b) => (parseEvent(a.event).distance || 9999) - (parseEvent(b.event).distance || 9999) || localeCompare(a.event, b.event) || a.course.localeCompare(b.course));
}

/** Competitions (same date + name) with their results – the "database" view. */
export function competitions(results) {
  const groups = groupBy(results, (r) => `${dayKey(r.date)}|${r.competition || (r.resultType === 'official' ? 'Wettkampf' : RESULT_LABEL[r.resultType] || 'Test')}`);
  return [...groups.values()].map((list) => ({
    date: list[0].date, name: list[0].competition || (list[0].resultType === 'official' ? 'Wettkampf' : RESULT_LABEL[list[0].resultType] || 'Test'),
    location: list.find((r) => r.location)?.location || '', course: list[0].course, results: list.slice().sort((a, b) => localeCompare(a.event, b.event))
  })).sort((a, b) => toDate(b.date) - toDate(a.date));
}
const RESULT_LABEL = { trainingTest: 'Trainingszeittest', relaySplit: 'Staffel' };

/** What the app knows about the athlete on race day: recovery, HRV, resting HR, sleep, load 7:28, phase/taper. */
export function raceDayContext(data, date) {
  const day = dayKey(date);
  const onDay = (kind) => {
    const list = (data.measurements || []).filter((m) => m.kind === kind && dayKey(m.measuredAt) === day);
    return list.length ? list[list.length - 1].value : null;
  };
  const baseline = (kind) => {
    const t = toDate(date).getTime();
    const vals = (data.measurements || []).filter((m) => m.kind === kind && toDate(m.measuredAt).getTime() < t - 43_200_000 && toDate(m.measuredAt).getTime() >= t - 29 * 86_400_000).map((m) => m.value);
    return vals.length >= 5 ? mean(vals) : null;
  };
  const pw = planWeekFor(data.plans || [], date);
  const ld = loadSummary(data.activities || [], toDate(date));
  const ctx = {
    recovery: onDay('recoveryScore'), hrv: onDay('hrv'), hrvBaseline: baseline('hrv'), restingHeartRate: onDay('restingHeartRate'), rhrBaseline: baseline('restingHeartRate'),
    sleep: onDay('sleepDuration'), sleepNeed: onDay('sleepNeed'), loadRatio: ld.enough ? ld.ratio : null,
    phase: pw ? (pw.week.phaseTitle || pw.week.phase) : '', planPhaseKey: pw ? pw.week.phase : '',
    checkIn: (data.wellness || []).find((c) => dayKey(c.date) === day) || null
  };
  ctx.suggestedTaper = ctx.planPhaseKey === 'taper' ? 'full' : '';
  ctx.hasAny = [ctx.recovery, ctx.hrv, ctx.restingHeartRate, ctx.sleep, ctx.loadRatio].some(isNum) || Boolean(ctx.phase || ctx.checkIn);
  return ctx;
}

/** Qualification times are kept in settings.qualifications: [{ id, name, event, course, seconds, deadline }] */
export function validQualifications(list) {
  return (Array.isArray(list) ? list : []).filter((q) => q && q.name && q.event && (q.course === '25m' || q.course === '50m') && isNum(q.seconds) && q.seconds > 0);
}

export function newQualification({ name, event, course, seconds, deadline = null }) {
  return { id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name: String(name).trim(), event, course, seconds, deadline: deadline ? iso(deadline) : null };
}
