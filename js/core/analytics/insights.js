// Cross-domain daily snapshots, exploratory correlations, weekly roll-ups and the
// Performance Explorer (PerformanceInsights, PerformanceTrendAnalyzer, PerformanceExplorer).
import { sum, mean, groupBy, isNum } from '../util.js';
import { dayKey, eachDay, startOfWeek, rangeIsValid, inRange, toDate, startOfDay } from '../dates.js';
import { completedMeters, completedSetCount, completedTonnageKg } from '../model.js';

export function pearson(x, y) {
  if (x.length !== y.length || x.length < 2) return null;
  if (!x.every(Number.isFinite) || !y.every(Number.isFinite)) return null;
  const mx = sum(x) / x.length;
  const my = sum(y) / y.length;
  let num = 0; let sx = 0; let sy = 0;
  for (let i = 0; i < x.length; i++) {
    num += (x[i] - mx) * (y[i] - my);
    sx += (x[i] - mx) ** 2;
    sy += (y[i] - my) ** 2;
  }
  const den = Math.sqrt(sx * sy);
  if (!(den > 0)) return null;
  return Math.max(-1, Math.min(1, num / den));
}

/** Builds one snapshot per local day. Missing values stay null; volume metrics are 0 only when nothing was trained. */
export function dailySnapshots(data, r) {
  const k = (d) => dayKey(d);
  const swims = groupBy((data.swims || []).filter((s) => !s.planned && inRange(s.date, r)), (s) => k(s.date));
  const strength = groupBy((data.strength || []).filter((w) => inRange(w.date, r)), (w) => k(w.date));
  const wellness = groupBy((data.wellness || []).filter((c) => inRange(c.date, r)), (c) => k(c.date));
  const measurements = groupBy((data.measurements || []).filter((m) => inRange(m.measuredAt, r)), (m) => k(m.measuredAt));
  return eachDay(r).map((day) => {
    const key = k(day);
    const sessions = swims.get(key) || [];
    const workouts = strength.get(key) || [];
    const checks = wellness.get(key) || [];
    const ms = (measurements.get(key) || []).slice().sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
    const reps = sessions.flatMap((s) => s.reps).filter((x) => x.completed);
    const timed = reps.filter((x) => x.stroke === 'freestyle' && isNum(x.actualSeconds) && x.actualSeconds > 0 && x.distanceMeters > 0)
      .map((x) => (x.actualSeconds / x.distanceMeters) * 100);
    const latest = (kind) => { const v = ms.filter((m) => m.kind === kind); return v.length ? v[v.length - 1].value : null; };
    return {
      day, key,
      swimMeters: sum(sessions.map(completedMeters)),
      sprintMeters: sum(reps.filter((x) => x.intensity === 'sprint').map((x) => x.distanceMeters)),
      timedRepetitions: timed.length,
      averageSecondsPer100m: mean(timed),
      strengthSets: sum(workouts.map(completedSetCount)),
      strengthVolumeKg: sum(workouts.map(completedTonnageKg)),
      sleepQuality: mean(checks.map((c) => c.sleepQuality)),
      fatigue: mean(checks.map((c) => c.fatigue)),
      legFatigue: mean(checks.map((c) => c.legFatigue)),
      motivation: mean(checks.map((c) => c.motivation)),
      hrv: latest('hrv'),
      recoveryScore: latest('recoveryScore')
    };
  });
}

const CORRELATIONS = [
  ['legs-sprint', 'Beinermüdung und Sprintmeter', 'Vergleicht deine tägliche Beinermüdung mit den am selben Tag absolvierten Sprintmetern.', (s) => (s.legFatigue !== null && s.sprintMeters > 0 ? [s.legFatigue, s.sprintMeters] : null), ['Beinermüdung', 'Sprintmeter']],
  ['sleep-pace', 'Schlafqualität und Schwimmtempo', 'Vergleicht deine subjektive Schlafqualität mit dem mittleren Tempo tatsächlich getimter Freistil-Wiederholungen am selben Tag. Höhere Sekundenwerte bedeuten langsameres Tempo.', (s) => (s.sleepQuality !== null && s.averageSecondsPer100m !== null ? [s.sleepQuality, s.averageSecondsPer100m] : null), ['Schlafqualität', 's/100 m']],
  ['hrv-volume', 'HRV und Trainingsumfang', 'Vergleicht den HRV-Messwert des Tages mit dem absolvierten Schwimmumfang desselben Tages.', (s) => (s.hrv !== null && s.swimMeters > 0 ? [s.hrv, s.swimMeters] : null), ['HRV', 'Schwimmmeter']],
  ['recovery-sprint', 'Recovery Score und Sprintmeter', 'Vergleicht den Recovery Score des Tages mit den am selben Tag absolvierten Sprintmetern.', (s) => (s.recoveryScore !== null && s.sprintMeters > 0 ? [s.recoveryScore, s.sprintMeters] : null), ['Recovery', 'Sprintmeter']],
  ['hrv-pace', 'HRV und Schwimmtempo', 'Vergleicht den HRV-Messwert des Tages mit dem mittleren Tempo getimter Freistil-Wiederholungen. Niedrigere Sekundenwerte bedeuten ein schnelleres Tempo.', (s) => (s.hrv !== null && s.averageSecondsPer100m !== null ? [s.hrv, s.averageSecondsPer100m] : null), ['HRV', 's/100 m']],
  ['motivation-volume', 'Motivation und Trainingsumfang', 'Vergleicht deine tägliche Motivation mit dem absolvierten Schwimmumfang desselben Tages.', (s) => (s.motivation !== null && s.swimMeters > 0 ? [s.motivation, s.swimMeters] : null), ['Motivation', 'Schwimmmeter']],
  ['legs-pace', 'Beinermüdung und Schwimmtempo', 'Vergleicht die subjektive Beinermüdung mit dem Tempo getimter Freistil-Wiederholungen am selben Tag. Höhere Sekundenwerte bedeuten langsameres Tempo.', (s) => (s.legFatigue !== null && s.averageSecondsPer100m !== null ? [s.legFatigue, s.averageSecondsPer100m] : null), ['Beinermüdung', 's/100 m']],
  ['strength-pace', 'Krafttraining und Schwimmtempo', 'Vergleicht die Anzahl absolvierter Kraftsätze mit dem mittleren Tempo getimter Freistil-Wiederholungen am selben Kalendertag. Rein explorativ, keine Aussage über Ursache oder Reihenfolge.', (s) => (s.strengthSets > 0 && s.averageSecondsPer100m !== null ? [s.strengthSets, s.averageSecondsPer100m] : null), ['Kraftsätze', 's/100 m']],
  ['recovery-pace', 'Recovery Score und Schwimmtempo', 'Vergleicht den Recovery Score mit dem mittleren Tempo getimter Freistil-Wiederholungen am selben Tag. Höhere Sekundenwerte bedeuten langsameres Tempo.', (s) => (s.recoveryScore !== null && s.averageSecondsPer100m !== null ? [s.recoveryScore, s.averageSecondsPer100m] : null), ['Recovery', 's/100 m']]
];

/** Deterministic, descriptive analysis. Correlations are exploratory and do not imply causation. */
export function performanceInsights(data, r, minimumPairs = 5) {
  if (!rangeIsValid(r)) {
    return { snapshots: [], correlations: [], suppressed: [], dataCoverageDays: 0, trainingDays: 0, headline: 'Der ausgewählte Zeitraum ist ungültig.', limitations: ['Bitte einen gültigen Zeitraum auswählen.'] };
  }
  const snapshots = dailySnapshots(data, r);
  const withData = snapshots.filter((s) => s.swimMeters > 0 || s.strengthSets > 0 || s.sleepQuality !== null || s.hrv !== null || s.recoveryScore !== null);
  const trainingDays = snapshots.filter((s) => s.swimMeters > 0 || s.strengthSets > 0).length;
  const correlations = [];
  const suppressed = [];
  for (const [id, title, explanation, pick, axes] of CORRELATIONS) {
    const pairs = snapshots.map(pick).filter(Boolean);
    const coefficient = pairs.length >= minimumPairs ? pearson(pairs.map((p) => p[0]), pairs.map((p) => p[1])) : null;
    if (coefficient === null) { suppressed.push({ id, title, sampleCount: pairs.length }); continue; }
    const direction = coefficient >= 0.25 ? 'positive' : coefficient <= -0.25 ? 'negative' : 'neutral';
    correlations.push({ id, title, explanation, coefficient, sampleCount: pairs.length, direction, isExploratory: true, pairs, axes });
  }
  correlations.sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));
  return {
    startDate: startOfDay(r.start), endDate: startOfDay(r.end), snapshots, correlations, suppressed,
    dataCoverageDays: withData.length, trainingDays,
    headline: correlations.length ? `${correlations.length} explorative Zusammenhänge aus deinen vorhandenen Daten.` : 'Noch nicht genügend gemeinsame Daten für belastbare Muster.',
    limitations: [
      'Korrelationen zeigen gemeinsame Veränderungen, keine Ursache-Wirkungs-Beziehung.',
      'Nur Tage mit beiden benötigten Messwerten gehen in die jeweilige Berechnung ein.',
      `Bei weniger als ${minimumPairs} Wertepaaren wird kein Zusammenhang angezeigt.`,
      'Trainingsmeter und subjektive Skalen sind unterschiedliche Größen und werden nicht zu einem künstlichen Belastungsscore verrechnet.'
    ]
  };
}

export function strengthLabel(coefficient) {
  const a = Math.abs(coefficient);
  if (a >= 0.7) return 'stark';
  if (a >= 0.4) return 'mittel';
  if (a >= 0.25) return 'schwach';
  return 'kaum erkennbar';
}

/** Monday-based weekly roll-up of daily snapshots (PerformanceTrendAnalyzer). Missing averages stay null. */
export function weeklySummaries(snapshots) {
  const groups = groupBy(snapshots, (s) => startOfWeek(s.day).getTime());
  return [...groups.keys()].sort((a, b) => a - b).map((week) => {
    const days = groups.get(week);
    return {
      weekStart: new Date(week),
      recordedDays: days.filter((s) => s.swimMeters > 0 || s.strengthSets > 0 || s.sleepQuality !== null || s.legFatigue !== null || s.hrv !== null || s.recoveryScore !== null).length,
      trainingDays: days.filter((s) => s.swimMeters > 0 || s.strengthSets > 0).length,
      swimMeters: sum(days.map((s) => s.swimMeters)),
      sprintMeters: sum(days.map((s) => s.sprintMeters)),
      strengthSets: sum(days.map((s) => s.strengthSets)),
      averageSwimSecondsPer100m: mean(days.map((s) => s.averageSecondsPer100m)),
      averageSleepQuality: mean(days.map((s) => s.sleepQuality)),
      averageLegFatigue: mean(days.map((s) => s.legFatigue))
    };
  });
}

// ---------------- Performance Explorer ----------------
export const EXPLORER_METRICS = {
  swimMeters: { title: 'Schwimmumfang', unit: 'm', agg: 'sum', group: 'Training' },
  sprintMeters: { title: 'Sprintmeter', unit: 'm', agg: 'sum', group: 'Training' },
  timedFreestylePace: { title: 'Getimtes Kraultempo', unit: 's/100 m', agg: 'avg', group: 'Training', lowerIsBetter: true },
  strengthSets: { title: 'Kraft-Arbeitssätze', unit: 'Sätze', agg: 'sum', group: 'Training' },
  strengthTonnage: { title: 'Kraftvolumen', unit: 'kg', agg: 'sum', group: 'Training' },
  hrv: { title: 'HRV', unit: 'ms', agg: 'avg', group: 'Recovery', kind: 'hrv' },
  recoveryScore: { title: 'Recovery Score', unit: '%', agg: 'avg', group: 'Recovery', kind: 'recoveryScore' },
  restingHeartRate: { title: 'Ruhepuls', unit: 'bpm', agg: 'avg', group: 'Recovery', kind: 'restingHeartRate' },
  sleepDuration: { title: 'Schlafdauer', unit: 'h', agg: 'avg', group: 'Recovery', kind: 'sleepDuration' },
  strain: { title: 'Strain', unit: '', agg: 'avg', group: 'Recovery', kind: 'strain' },
  subjectiveFatigue: { title: 'Subjektive Müdigkeit', unit: '/10', agg: 'avg', group: 'Wohlbefinden' },
  legFatigue: { title: 'Beinermüdung', unit: '/10', agg: 'avg', group: 'Wohlbefinden' },
  upperBodyFatigue: { title: 'Oberkörperermüdung', unit: '/10', agg: 'avg', group: 'Wohlbefinden' },
  sleepQuality: { title: 'Schlafqualität (subjektiv)', unit: '/10', agg: 'avg', group: 'Wohlbefinden' },
  caloriesConsumed: { title: 'Kalorienaufnahme', unit: 'kcal', agg: 'avg', group: 'Ernährung' },
  proteinGrams: { title: 'Proteinaufnahme', unit: 'g', agg: 'avg', group: 'Ernährung' },
  caloriesExpended: { title: 'Energieverbrauch (Quelle)', unit: 'kcal', agg: 'avg', group: 'Ernährung', kind: 'caloriesExpended' },
  bodyWeight: { title: 'Körpergewicht', unit: 'kg', agg: 'avg', group: 'Körper', kind: 'bodyWeight' },
  bodyFatPercent: { title: 'Körperfett', unit: '%', agg: 'avg', group: 'Körper', kind: 'bodyFatPercent' },
  fatFreeMass: { title: 'Fettfreie Masse', unit: 'kg', agg: 'avg', group: 'Körper', kind: 'fatFreeMass' },
  muscleMass: { title: 'Muskelmasse', unit: 'kg', agg: 'avg', group: 'Körper', kind: 'muscleMass' }
};

export function performanceExplorer(data, r, { granularity = 'daily', metrics = Object.keys(EXPLORER_METRICS) } = {}) {
  if (!rangeIsValid(r)) throw new RangeError('Ungültiger Zeitraum.');
  const k = (d) => dayKey(d);
  const swims = groupBy((data.swims || []).filter((s) => !s.planned && inRange(s.date, r)), (s) => k(s.date));
  const strength = groupBy((data.strength || []).filter((w) => inRange(w.date, r)), (w) => k(w.date));
  const wellness = groupBy((data.wellness || []).filter((c) => inRange(c.date, r)), (c) => k(c.date));
  const meas = groupBy((data.measurements || []).filter((m) => inRange(m.measuredAt, r)), (m) => k(m.measuredAt));
  const meals = groupBy((data.meals || []).filter((m) => inRange(m.date, r)), (m) => k(m.date));
  const days = eachDay(r);
  const daily = new Map();
  for (const day of days) {
    const key = k(day);
    const values = {};
    const put = (metric, value, count = 1, estimates = 0, sources = []) => { if (isNum(value)) values[metric] = { value, count, estimates, sources }; };
    const ds = swims.get(key) || [];
    const reps = ds.flatMap((s) => s.reps).filter((x) => x.completed);
    if (ds.length) {
      put('swimMeters', sum(ds.map(completedMeters)), ds.length);
      put('sprintMeters', sum(reps.filter((x) => x.intensity === 'sprint').map((x) => x.distanceMeters)), reps.filter((x) => x.intensity === 'sprint').length);
      const timed = reps.filter((x) => x.stroke === 'freestyle' && isNum(x.actualSeconds) && x.actualSeconds > 0 && x.distanceMeters > 0).map((x) => (x.actualSeconds / x.distanceMeters) * 100);
      if (timed.length) put('timedFreestylePace', mean(timed), timed.length);
    }
    const dw = strength.get(key) || [];
    if (dw.length) {
      put('strengthSets', sum(dw.map(completedSetCount)), sum(dw.map(completedSetCount)));
      put('strengthTonnage', sum(dw.map(completedTonnageKg)), sum(dw.map(completedSetCount)));
    }
    const checks = wellness.get(key) || [];
    if (checks.length) {
      put('subjectiveFatigue', mean(checks.map((c) => c.fatigue)), checks.length);
      put('legFatigue', mean(checks.map((c) => c.legFatigue)), checks.length);
      put('upperBodyFatigue', mean(checks.map((c) => c.upperBodyFatigue)), checks.length);
      put('sleepQuality', mean(checks.map((c) => c.sleepQuality)), checks.length);
    }
    const dm = meals.get(key) || [];
    if (dm.length) {
      const origins = [...new Set(dm.map((m) => m.origin))];
      put('caloriesConsumed', sum(dm.map((m) => m.calories)), dm.length, 0, origins);
      put('proteinGrams', sum(dm.map((m) => m.proteinGrams)), dm.length, 0, origins);
    }
    const recs = (meas.get(key) || []).slice().sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
    for (const metric of metrics) {
      const kind = EXPLORER_METRICS[metric]?.kind;
      if (!kind) continue;
      const matching = recs.filter((m) => m.kind === kind);
      if (!matching.length) continue;
      put(metric, matching[matching.length - 1].value, matching.length, matching.filter((m) => m.isEstimate).length, [...new Set(matching.map((m) => m.origin))]);
    }
    daily.set(key, values);
  }
  const buckets = granularity === 'daily'
    ? days.map((d) => [d, [k(d)]])
    : [...groupBy(days, (d) => startOfWeek(d).getTime()).entries()].sort((a, b) => a[0] - b[0]).map(([w, ds]) => [new Date(w), ds.map(k)]);
  const series = metrics.map((metric) => {
    const meta = EXPLORER_METRICS[metric];
    const points = buckets.map(([date, keys]) => {
      const samples = keys.map((key) => daily.get(key)?.[metric]).filter(Boolean);
      if (!samples.length) return null;
      const total = sum(samples.map((s) => s.value));
      // Weekly buckets sum volume metrics and average daily values.
      const value = meta.agg === 'sum' ? total : total / samples.length;
      return {
        date, value, sampleCount: sum(samples.map((s) => s.count)), estimatedSamples: sum(samples.map((s) => s.estimates)),
        sourceSummary: [...new Set(samples.flatMap((s) => s.sources))].sort().join(', ')
      };
    }).filter(Boolean);
    const vals = points.map((p) => p.value);
    const periodDays = granularity === 'daily' ? days.length : buckets.length;
    return {
      metric, ...meta, points, observedDays: points.length, periodDays,
      coveragePercent: periodDays ? (points.length / periodDays) * 100 : 0,
      latestValue: vals.length ? vals[vals.length - 1] : null, averageValue: mean(vals),
      minimumValue: vals.length ? Math.min(...vals) : null, maximumValue: vals.length ? Math.max(...vals) : null
    };
  });
  return {
    range: r, granularity, series,
    notes: [
      'Fehlende Tage werden nicht als Null dargestellt; sie bleiben ohne Datenpunkt.',
      'Wochenwerte summieren Volumenmetriken und mitteln Tageswerte bei Tempo-, Recovery-, Ernährungs- und Körpermesswerten.',
      'HRV, Recovery, Ruhepuls und Körpermesswerte verwenden je Tag den letzten dokumentierten Messwert.',
      'Sprintmeter sind Teil des gesamten Schwimmumfangs und werden nicht zusätzlich addiert.',
      'Kalorien und Protein stammen aus protokollierten Mahlzeiten; fehlende Ernährungstage sind keine Nullaufnahme.'
    ]
  };
}

/** Pairs two explorer series on matching buckets for a custom scatter / correlation. */
export function pairSeries(a, b, minimumPairs = 5) {
  const mapB = new Map(b.points.map((p) => [toDate(p.date).getTime(), p.value]));
  const pairs = a.points.filter((p) => mapB.has(toDate(p.date).getTime())).map((p) => [p.value, mapB.get(toDate(p.date).getTime())]);
  const coefficient = pairs.length >= minimumPairs ? pearson(pairs.map((p) => p[0]), pairs.map((p) => p[1])) : null;
  return { pairs, coefficient, sampleCount: pairs.length, minimumPairs };
}
