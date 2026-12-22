// Every stored or derived value as one self-describing data point:
// parameter, value, unit, timestamp, source, method, linked session, training block/phase, quality, status and the
// individual reference (median of the previous 28 days of the same parameter and context).
// Used by the full export for external AI tools, the glossary page and anomaly detection.
import { PARAMETERS, CATEGORIES, ORIGIN_METHOD } from './catalog.js';
import { WELLNESS_FIELDS, completedMeters, STROKES, INTENSITIES, COURSES, RESULT_TYPES, epley, START_TYPES, SUPPLEMENTS, LIFESTYLE_FLAGS, SUPPLEMENT_DOSES, MAGNESIUM_BASIS, doseInRefUnit, COMPLAINT_REGIONS } from './model.js';
import { sessionSprintMeters } from './analytics/periodTargets.js';
import { planWeekFor } from './analytics/zones.js';
import { trimpOf } from './analytics/load.js';
import { manualMaxEntries, LIFTS } from './analytics/strength.js';
import { isNum, median } from './util.js';
import { toDate, iso, dayKey, fromDayKey } from './dates.js';
import { toCSV } from './import/csv.js';
import { halves } from './analytics/raceDb.js';
import { PROTOCOLS, validDiagnostics } from './analytics/diagnostics.js';
import { activityFor } from './import/whoop.js';
import { dailyIntakeTotals, caffeineForDay } from './supplements/analysis.js';
import { substanceById } from './supplements/catalog.js';

/** Session length in minutes: entered value, else the matching WHOOP workout, else null. */
export function sessionMinutes(record, kind, activities = []) {
  if (isNum(record.durationMinutes) && record.durationMinutes > 0) return record.durationMinutes;
  const a = activityFor(record, kind, activities || []);
  if (!a) return null;
  const m = Math.round((new Date(a.end) - new Date(a.start)) / 60000);
  return m > 0 && m <= 600 ? m : null;
}

const DAY = 86_400_000;
const WELLNESS_PARAM = { sleepQuality: 'sleepQualitySubjective' };
const SUBJECTIVE = new Set(['wellness', 'lifestyle']);

function qualityOf({ origin, isEstimate, subjective, computed }) {
  if (computed) return 'berechnet';
  if (isEstimate) return 'geschätzt';
  if (subjective) return 'Eigenangabe';
  if (origin === 'manual') return 'manuell eingetragen';
  if (origin === 'demo') return 'Beispieldaten';
  return 'gemessen';
}

/** Builds all data points. Pure; `data` is repo.snapshot(). */
export function allDataPoints(data, { now = new Date() } = {}) {
  const rows = [];
  const blockCache = new Map();
  const blockOf = (t) => {
    const k = dayKey(t);
    if (!blockCache.has(k)) {
      const pw = planWeekFor(data.plans || [], t);
      blockCache.set(k, pw ? { block: `${pw.plan.name} · Woche ${pw.week.weekNumber}`, phase: pw.week.phaseTitle || pw.week.phase || '' } : { block: '', phase: '' });
    }
    return blockCache.get(k);
  };
  const add = (parameter, value, timestamp, extra = {}) => {
    if (!isNum(value)) return;
    const p = PARAMETERS[parameter];
    const t = toDate(timestamp);
    if (Number.isNaN(t.getTime()) || t > new Date(now.getTime() + DAY)) return;
    const { block, phase } = blockOf(t);
    rows.push({
      parameter, label: p?.label || parameter, category: CATEGORIES[p?.category] || '', value, unit: extra.unit ?? p?.unit ?? '',
      timestamp: iso(t), source: ORIGIN_METHOD[extra.origin] || extra.origin || 'manuelle Eingabe',
      method: extra.method || p?.method || '', session: extra.session || '', block, phase,
      quality: qualityOf({ ...extra, subjective: extra.subjective ?? SUBJECTIVE.has(p?.category) }),
      status: 'gültig', context: extra.context || '', reference: null, deviationPct: null, better: p?.better || ''
    });
  };

  // Koffein kann aus drei Quellen kommen: Supplemente-Tagebuch, Check-in und Apple Health.
  // Für einen Tag darf nur EIN Wert entstehen, sonst mitteln die Auswertungen zwei Quellen zu
  // einer Zahl, die es nie gab. Rangfolge: Tagebuch, dann Check-in, dann Apple Health.
  // Deshalb werden Apple-Health-Koffeinwerte zurückgestellt und erst am Ende ergänzt.
  const caffeineDays = new Set();
  const deferredCaffeine = [];
  for (const m of data.measurements || []) {
    if (m.kind === 'caffeineMg') { deferredCaffeine.push(m); continue; }
    add(m.kind, m.value, m.measuredAt, { origin: m.origin, isEstimate: m.isEstimate, unit: m.unit || undefined });
  }

  for (const c of data.wellness || []) {
    for (const f of WELLNESS_FIELDS) add(WELLNESS_PARAM[f.key] || f.key, c[f.key], c.date, { origin: 'manual', subjective: true, session: 'Check-in' });
    // Koffein: Das Tagebuch hat Vorrang vor dem Check-in, damit nichts doppelt gezählt wird.
    const caff = caffeineForDay(data.supplementIntakes || [], dayKey(c.date), c.caffeineMg);
    if (caff) { add('caffeineMg', caff.mg, c.date, { origin: 'manual', subjective: true, session: caff.source, context: caff.source === 'Tagebuch' ? 'Summe aus dem Supplemente-Tagebuch' : '' }); caffeineDays.add(dayKey(c.date)); }
    for (const k of ['alcoholDrinks', 'studyStress', 'steps']) add(k, c[k], c.date, { origin: 'manual', subjective: true, session: 'Check-in' });
    if (typeof c.examPhase === 'boolean') add('examPhase', c.examPhase ? 1 : 0, c.date, { origin: 'manual', subjective: true });
    if (Array.isArray(c.supplements)) for (const k of Object.keys(SUPPLEMENTS)) add(`supp_${k}`, c.supplements.includes(k) ? 1 : 0, c.date, { origin: 'manual', subjective: true, session: 'Check-in' });
    for (const [k, comps] of Object.entries(c.supplementDoses || {})) {
      for (const d of SUPPLEMENT_DOSES[k] || []) add(`dose_${k}_${d.c}`, doseInRefUnit(k, d.c, comps[d.c]), c.date, { origin: 'manual', subjective: true, session: 'Check-in', context: k === 'magnesium' && comps.basis ? MAGNESIUM_BASIS[comps.basis] : '' });
    }
    for (const k of Object.keys(LIFESTYLE_FLAGS)) if (typeof c[k] === 'boolean') add(k, c[k] ? 1 : 0, c.date, { origin: 'manual', subjective: true, session: 'Check-in' });
    if (Array.isArray(c.complaints)) {
      add('complaintMax', c.complaints.reduce((a, x) => Math.max(a, x.pain), 0), c.date, { origin: 'manual', subjective: true, session: 'Check-in' });
      for (const x of c.complaints) add('complaintPain', x.pain, c.date, { origin: 'manual', subjective: true, session: 'Check-in', context: COMPLAINT_REGIONS[x.region] || x.region });
    }
    if (c.illness !== undefined) add('illness', c.illness === 'coming' || c.illness === 'sick' ? 1 : 0, c.date, { origin: 'manual', subjective: true, context: c.illness || '' });
  }

  // Supplemente-Tagebuch: Tagesmenge je Substanz. Koffein steht nur hier, wenn es an diesem Tag
  // keinen Check-in gibt – sonst hat es die Schleife oben schon aus dem Tagebuch eingetragen.
  const checkInDays = new Set((data.wellness || []).map((c) => dayKey(c.date)));
  for (const [key, day] of dailyIntakeTotals(data.supplementIntakes || [])) {
    const noon = new Date(fromDayKey(key).getFullYear(), fromDayKey(key).getMonth(), fromDayKey(key).getDate(), 12);
    for (const [id, v] of day) {
      if (id === 'caffeine') {
        if (!checkInDays.has(key)) { add('caffeineMg', v.amount, noon, { origin: 'manual', subjective: true, session: 'Tagebuch', context: 'Summe aus dem Supplemente-Tagebuch' }); caffeineDays.add(key); }
        continue;
      }
      const s = substanceById(id);
      if (s) add(`intake_${id}`, v.amount, noon, { origin: 'manual', subjective: true, session: 'Supplemente-Tagebuch', context: v.count > 1 ? `${v.count} Einnahmen` : '' });
    }
  }

  const mealDays = new Map();
  for (const m of data.meals || []) {
    const k = dayKey(m.date); const d = mealDays.get(k) || { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, fiberN: 0, origins: new Set() };
    d.kcal += m.calories || 0; d.p += m.proteinGrams || 0; d.c += m.carbohydrateGrams || 0; d.f += m.fatGrams || 0;
    if (isNum(m.fiberGrams)) { d.fiber += m.fiberGrams; d.fiberN++; }
    d.origins.add(m.origin || 'manual'); mealDays.set(k, d);
  }
  for (const [k, d] of mealDays) {
    const t = fromDayKey(k); t.setHours(23, 0, 0, 0);
    const origin = d.origins.size === 1 ? [...d.origins][0] : 'manual';
    const x = { origin, session: 'Tagessumme Mahlzeiten', method: `Summe der Mahlzeiten (${[...d.origins].map((o) => ORIGIN_METHOD[o] || o).join(', ')})` };
    add('caloriesConsumed', d.kcal, t, x); add('proteinGrams', d.p, t, x); add('carbohydrateGrams', d.c, t, x); add('fatGrams', d.f, t, x);
    if (d.fiberN) add('fiberGrams', d.fiber, t, x);
  }

  for (const s of (data.swims || []).filter((x) => !x.planned)) {
    const session = `Schwimmen: ${s.title || ''} (${dayKey(s.date)})`;
    add('swimMeters', completedMeters(s), s.date, { origin: s.origin || 'manual', session });
    add('swimRpe', s.rpe, s.date, { origin: 'manual', subjective: true, session });
    add('swimFatigue', s.perceivedFatigue, s.date, { origin: 'manual', subjective: true, session });
    add('sprintMeters', sessionSprintMeters(s) || (isNum(s.sprintMeters) ? s.sprintMeters : null), s.date, { origin: 'manual', session, method: isNum(s.sprintMeters) ? 'eingetragen' : 'Summe der Sprint-Wiederholungen' });
    add('sessionDuration', s.durationMinutes, s.date, { origin: 'manual', session, context: 'Schwimmen' });
    for (const st of s.starts || []) {
      const context = `${START_TYPES[st.type] || st.type} · ${STROKES[st.stroke] || st.stroke}`;
      add('startTime15', st.time15Seconds, s.date, { origin: 'manual', session, context });
      add('startReaction', st.reactionSeconds, s.date, { origin: 'manual', session, context });
      add('startBreakout', st.breakoutMeters, s.date, { origin: 'manual', session, context });
      add('startDolphinKicks', st.dolphinKicks, s.date, { origin: 'manual', session, context });
    }
    const swimMin = sessionMinutes(s, 'swim', data.activities);
    if (isNum(s.rpe) && isNum(swimMin)) add('sessionRpeLoad', s.rpe * swimMin, s.date, { origin: 'manual', computed: true, session, method: `Anstrengung ${s.rpe} × ${swimMin} min (Foster)` });
    for (const r of (s.reps || []).filter((x) => x.completed)) {
      const context = `${r.distanceMeters} m ${STROKES[r.stroke] || r.stroke} · ${INTENSITIES[r.intensity] || r.intensity} · ${s.courseMeters} m-Becken`;
      add('swimRepTime', r.actualSeconds, s.date, { origin: 'manual', session, context });
      if (isNum(r.actualSeconds) && r.distanceMeters > 0) add('swimRepPace', (r.actualSeconds / r.distanceMeters) * 100, s.date, { origin: 'manual', computed: true, session, context });
      add('strokeRate', r.strokeRate, s.date, { origin: 'manual', session, context });
    }
  }

  for (const w of data.strength || []) {
    const session = `Kraft: ${w.trainingDay || ''} (${dayKey(w.date)})`;
    const work = (w.sets || []).filter((s) => s.completed && s.setType !== 'warmup');
    add('tonnage', work.reduce((a, s) => a + s.reps * s.weightKg, 0), w.date, { origin: w.origin || 'manual', computed: true, session });
    add('workingSets', work.length, w.date, { origin: w.origin || 'manual', session });
    add('strengthRpe', w.rpe, w.date, { origin: 'manual', subjective: true, session });
    add('sessionDuration', w.durationMinutes, w.date, { origin: 'manual', session, context: 'Kraft' });
    const strMin = sessionMinutes(w, 'strength', data.activities);
    if (isNum(w.rpe) && isNum(strMin)) add('sessionRpeLoad', w.rpe * strMin, w.date, { origin: 'manual', computed: true, session, method: `Anstrengung ${w.rpe} × ${strMin} min (Foster)` });
    const best = new Map();
    for (const s of work) if (s.reps <= 12 && s.weightKg > 0) { const v = epley(s.weightKg, s.reps); if (!best.has(s.exercise) || v > best.get(s.exercise)) best.set(s.exercise, v); }
    for (const [ex, v] of best) add('e1rm', Math.round(v * 10) / 10, w.date, { origin: w.origin || 'manual', computed: true, session, context: ex, method: 'Epley: Gewicht × (1 + Wdh./30)' });
  }

  const wById = new Map((data.strength || []).map((w) => [w.id, w]));
  for (const v of data.vbt || []) {
    const w = wById.get(v.workoutID);
    const x = { origin: v.origin || 'manual', session: w ? `Kraft: ${w.trainingDay} (${dayKey(w.date)})` : '', context: `${v.exercise} · ${v.loadKg} kg` };
    add('meanVelocity', v.meanVelocityMetersPerSecond, v.measuredAt, x); add('peakVelocity', v.peakVelocityMetersPerSecond, v.measuredAt, x);
    add('meanPower', v.meanPowerWatts, v.measuredAt, x); add('peakPower', v.peakPowerWatts, v.measuredAt, x);
  }

  for (const r of data.races || []) {
    const context = `${r.event} · ${COURSES[r.course] || r.course} · ${RESULT_TYPES[r.resultType] || r.resultType}`;
    const x = { origin: 'manual', session: [r.competition ? `Wettkampf: ${r.competition}` : 'Wettkampf/Test', r.location, r.round, r.taperState ? `Taper: ${r.taperState}` : ''].filter(Boolean).join(' · '), context };
    add('raceTime', r.timeSeconds, r.date, x);
    (r.splitsSeconds || []).forEach((sp, i) => add('raceSplit', sp, r.date, { ...x, context: `${context} · Split ${i + 1}` }));
    add('raceReaction', r.reactionSeconds, r.date, x);
    const h = halves(r); if (h) add('raceHalfDiff', h.diff, r.date, { ...x, computed: true });
  }

  for (const a of data.activities || []) {
    const minutes = (toDate(a.end) - toDate(a.start)) / 60000;
    const x = { origin: a.origin, session: `${a.sport} (${dayKey(a.start)})`, context: a.sport };
    add('activityMinutes', Math.round(minutes), a.start, x); add('activityStrain', a.strain, a.start, x);
    add('activityAvgHR', a.averageHeartRate, a.start, x); add('activityMaxHR', a.maxHeartRate, a.start, x); add('activityCalories', a.kilocalories, a.start, x);
    const z = a.zoneMinutes || [];
    if (z.length) {
      add('zoneMinutesLow', (z[1] || 0) + (z[2] || 0), a.start, x); add('zoneMinutesModerate', z[3] || 0, a.start, x); add('zoneMinutesHigh', (z[4] || 0) + (z[5] || 0), a.start, x);
      add('trimp', Math.round(trimpOf(a)), a.start, { ...x, computed: true, method: 'Edwards: Σ Minuten × Zone' });
    }
  }

  for (const e of manualMaxEntries(data)) add('manualMax', e.weightKg, e.date, { origin: 'manual', context: `${LIFTS[e.lift]?.label || e.lift} · ${e.reps} Wdh.` });

  const css = data.settings?.cssTest;
  if (css && !css.fromTest && isNum(css.t200) && isNum(css.t400) && css.t400 > css.t200) add('css', (css.t400 - css.t200) / 2, css.date || now, { origin: 'manual', computed: true, method: '(t400 − t200) ÷ 2 = Sekunden je 100 m' });

  for (const t of validDiagnostics(data.settings?.diagnostics)) {
    for (const [k, v] of Object.entries(t.values || {})) add(k, v, t.date, { origin: 'manual', session: `Test: ${PROTOCOLS[t.protocol].label}`, context: t.context || '', computed: (t.computed || []).includes(k) });
  }

  // Apple-Health-Koffein nur für Tage, an denen weder Tagebuch noch Check-in etwas geliefert hat.
  for (const m of deferredCaffeine) {
    if (caffeineDays.has(dayKey(m.measuredAt))) continue;
    add(m.kind, m.value, m.measuredAt, { origin: m.origin, isEstimate: m.isEstimate, unit: m.unit || undefined });
  }

  addReferences(rows);
  return rows.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

/** Individual reference: median of the same parameter+context in the 28 days before the point (≥ 3 values). */
export function addReferences(rows) {
  const groups = new Map();
  for (const r of rows) { const k = `${r.parameter}|${r.context}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  for (const list of groups.values()) {
    list.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    let lo = 0;
    for (let i = 0; i < list.length; i++) {
      const t = Date.parse(list[i].timestamp);
      while (lo < i && Date.parse(list[lo].timestamp) < t - 28 * DAY) lo++;
      const prev = list.slice(lo, i).filter((r) => Date.parse(r.timestamp) < t).map((r) => r.value);
      if (prev.length < 3) continue;
      const ref = median(prev);
      list[i].reference = Math.round(ref * 100) / 100;
      if (ref !== 0) list[i].deviationPct = Math.round(((list[i].value - ref) / Math.abs(ref)) * 1000) / 10;
      const mad = median(prev.map((v) => Math.abs(v - ref)));
      if (prev.length >= 7 && mad > 0 && Math.abs(list[i].value - ref) / (1.4826 * mad) > 4) list[i].status = 'auffällig (weit außerhalb deines Normalbereichs)';
    }
  }
  return rows;
}

export const EXPORT_COLUMNS = [
  ['timestamp', 'zeitpunkt'], ['parameter', 'parameter'], ['label', 'bezeichnung'], ['category', 'kategorie'], ['value', 'wert'], ['unit', 'einheit'],
  ['context', 'kontext'], ['source', 'quelle'], ['method', 'messmethode'], ['session', 'trainingseinheit'], ['block', 'trainingsblock'], ['phase', 'phase'],
  ['quality', 'messqualitaet'], ['status', 'datenstatus'], ['reference', 'referenz_28_tage'], ['deviationPct', 'abweichung_prozent'], ['better', 'besser_ist']
];

export function dataPointsCSV(rows) {
  const headers = EXPORT_COLUMNS.map(([, h]) => h);
  return toCSV(headers, rows.map((r) => Object.fromEntries(EXPORT_COLUMNS.map(([k, h]) => [h, r[k] === null || r[k] === undefined ? '' : k === 'better' ? ({ higher: 'höher', lower: 'niedriger' }[r[k]] || '') : r[k]]))));
}

/** JSON package for external AI: explanation, profile, catalog of used parameters and all data points. */
export function dataPointsPackage(data, rows, { now = new Date(), appVersion = '' } = {}) {
  const used = [...new Set(rows.map((r) => r.parameter))];
  return {
    format: 'performance-by-jw-datapoints', version: 1, exportedAt: iso(now), appVersion,
    explanation: 'Jede Zeile in dataPoints ist ein Messwert mit Einheit, Zeitpunkt, Quelle, Messmethode, zugehöriger Trainingseinheit, Trainingsblock/Phase, Messqualität, Datenstatus und individueller Referenz (Median der 28 Tage davor, gleicher Parameter und Kontext). Bedeutung jedes Parameters steht in catalog. Fehlende Tage bedeuten „nicht erfasst“, nicht 0.',
    athlete: { profile: data.settings?.profile || {}, targets: data.settings?.targets || null },
    catalog: Object.fromEntries(used.map((k) => [k, PARAMETERS[k] ? { ...PARAMETERS[k], category: CATEGORIES[PARAMETERS[k].category] } : { label: k }])),
    count: rows.length,
    dataPoints: rows
  };
}

/** Latest value, count and current reference per parameter (for the glossary). */
export function parameterSummary(rows) {
  const out = {};
  for (const r of rows) {
    const s = out[r.parameter] || (out[r.parameter] = { count: 0, last: null, contexts: new Set() });
    s.count++; if (!s.last || r.timestamp >= s.last.timestamp) s.last = r;
    if (r.context) s.contexts.add(r.context);
  }
  return out;
}
