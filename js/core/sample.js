// Deterministic demo data for the separate demo database. Never written to real user data.
import { uuid } from './util.js';
import { startOfDay, addDays, iso, startOfWeek } from './dates.js';
import { makeSwimRep, makeStrengthSet, makeSwimStart } from './model.js';
import { emptyData } from './backup.js';
import { evaluateTest } from './analytics/diagnostics.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const at = (day, h, m = 0) => { const d = new Date(day); d.setHours(h, m, 0, 0); return d; };

export function generateSampleData(now = new Date(), weeks = 16, seed = 42) {
  const rand = rng(seed);
  const jitter = (base, spread) => base + (rand() * 2 - 1) * spread;
  const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
  const clampInt = (v) => Math.max(1, Math.min(10, Math.round(v)));
  const data = emptyData();
  const today = startOfDay(now);
  const start = addDays(startOfWeek(today), -7 * (weeks - 1));
  let weight = 84.2; let fat = 13.8; let fitness = 0;

  for (let day = start; day <= today; day = addDays(day, 1)) {
    const dow = day.getDay(); // 0 So … 6 Sa
    const progress = (day - start) / (today - start || 1);
    fitness = progress;
    const deloadWeek = Math.floor((day - start) / (7 * 86400000)) % 4 === 3;
    const isToday = day.getTime() === today.getTime();

    // WHOOP-like recovery metrics (origin whoop, as if imported from CSV)
    const hrv = round(jitter(72 + fitness * 8 - (dow === 1 || dow === 5 ? 4 : 0), 9), 0);
    data.measurements.push({ id: uuid(), kind: 'hrv', value: hrv, unit: 'ms', measuredAt: iso(at(day, 7, 5)), origin: 'whoop', externalID: `demo-hrv-${day.toISOString()}`, isEstimate: false });
    data.measurements.push({ id: uuid(), kind: 'restingHeartRate', value: round(jitter(52 - fitness * 2, 3), 0), unit: 'bpm', measuredAt: iso(at(day, 7, 5)), origin: 'whoop', externalID: `demo-rhr-${day.toISOString()}`, isEstimate: false });
    data.measurements.push({ id: uuid(), kind: 'recoveryScore', value: Math.max(5, Math.min(99, round(jitter(hrv - 8, 12), 0))), unit: '%', measuredAt: iso(at(day, 7, 5)), origin: 'whoop', externalID: `demo-rec-${day.toISOString()}`, isEstimate: false });
    data.measurements.push({ id: uuid(), kind: 'sleepDuration', value: round(jitter(7.4, 0.8), 2), unit: 'h', measuredAt: iso(at(day, 7, 0)), origin: 'whoop', externalID: `demo-sleep-${day.toISOString()}`, isEstimate: false });
    if (!isToday) {
      data.measurements.push({ id: uuid(), kind: 'strain', value: round(jitter([1, 3, 5, 4, 6].includes(dow) ? 14 : 8, 2.5), 1), unit: '', measuredAt: iso(at(day, 22)), origin: 'whoop', externalID: `demo-strain-${day.toISOString()}`, isEstimate: false });
      data.measurements.push({ id: uuid(), kind: 'caloriesExpended', value: round(jitter([0, 4].includes(dow) ? 3350 : 2950, 180), 0), unit: 'kcal', measuredAt: iso(at(day, 23, 30)), origin: 'whoop', externalID: `demo-kcal-${day.toISOString()}`, isEstimate: true });
    }

    // Body composition twice a week (Tue/Fri) with occasional gaps
    if ((dow === 2 || dow === 5) && rand() > 0.12) {
      weight = weight - 0.025 + (rand() - 0.5) * 0.3 + (84 - weight) * 0.05;
      fat = fat - 0.03 + (rand() - 0.5) * 0.25;
      data.measurements.push({ id: uuid(), kind: 'bodyWeight', value: round(weight, 1), unit: 'kg', measuredAt: iso(at(day, 6, 45)), origin: 'manual', externalID: null, isEstimate: false });
      data.measurements.push({ id: uuid(), kind: 'bodyFatPercent', value: round(fat, 1), unit: '%', measuredAt: iso(at(day, 6, 45)), origin: 'manual', externalID: null, isEstimate: false });
      if (dow === 5) data.measurements.push({ id: uuid(), kind: 'muscleMass', value: round(41.2 + fitness * 0.8 + (rand() - 0.5) * 0.4, 1), unit: 'kg', measuredAt: iso(at(day, 6, 45)), origin: 'manual', externalID: null, isEstimate: false });
    }

    // Daily check-in (skip ~10 % of days)
    if (rand() > 0.1) {
      const hard = [0, 1, 4].includes(dow);
      const legs = clampInt(jitter(hard ? 6 : 4, 1.5) + (deloadWeek ? -1.5 : 0));
      data.wellness.push({ id: uuid(), date: iso(at(day, 8, 10)), fatigue: clampInt(jitter(hard ? 5.5 : 4, 1.5)), soreness: clampInt(jitter(hard ? 5 : 3.5, 1.5)), motivation: clampInt(jitter(7.5, 1.5)),
        legFatigue: legs, upperBodyFatigue: clampInt(jitter(dow === 2 || dow === 5 ? 6 : 4, 1.5)), sleepQuality: clampInt(jitter(7, 1.5)), notes: rand() > 0.93 ? 'Leichte Verspannung Schulter links' : '', ...sampleLifestyle(day, now) });
    }

    // Swims: Thursday + Sunday (+ Tuesday technique)
    if ((dow === 4 || dow === 0 || dow === 2) && !isToday) {
      const course = dow === 0 ? 50 : 25;
      const reps = [];
      const push = (n, dist, stroke, intensity, target, rest) => {
        for (let i = 0; i < n; i++) {
          const base = target ?? null;
          const fatigue = i * 0.15;
          const actual = base ? round(base * (1 + (rand() - 0.45) * 0.05) - fitness * base * 0.02 + fatigue, 2) : null;
          reps.push(makeSwimRep({ distanceMeters: dist, stroke, intensity, targetSeconds: base, actualSeconds: actual, restSeconds: rest, completed: rand() > 0.03 }));
        }
      };
      if (dow === 2) {
        push(1, 400, 'freestyle', 'recovery', null, 30);
        push(8, 50, 'butterfly', 'technique', null, 20);
        push(6, 100, 'freestyle', 'aerobic1', 78, 15);
        push(1, 200, 'freestyle', 'recovery', null, 0);
      } else if (dow === 4) {
        push(1, 600, 'freestyle', 'aerobic1', null, 30);
        push(4, 50, 'freestyle', 'aerobic1', 34, 20);
        push(6, 25, 'freestyle', 'sprint', 11.6, 90);
        push(4, 15, 'freestyle', 'sprint', 6.9, 60);
        push(4, 50, 'butterfly', 'threshold', 31.5, 40);
        push(1, 300, 'freestyle', 'recovery', null, 0);
      } else {
        push(1, 800, 'freestyle', 'aerobic1', null, 30);
        push(deloadWeek ? 6 : 10, 100, 'freestyle', 'aerobic2', 72, 20);
        push(4, 50, 'freestyle', 'sprint', 25.4, 180);
        push(2, 100, 'butterfly', 'lactate', 62, 240);
        push(1, 400, 'freestyle', 'recovery', null, 0);
      }
      data.swims.push({ id: uuid(), date: iso(at(day, dow === 0 ? 10 : 18, 30)), courseMeters: course, title: dow === 2 ? 'Technik & Delfin' : dow === 4 ? 'Sprint Donnerstag' : 'Sonntag Langbahn',
        planned: false, reps, notes: '', rpe: clampInt(jitter(dow === 2 ? 5 : 7, 1)), perceivedFatigue: clampInt(jitter(5, 1.5)), technique: rand() > 0.8 ? 'Wenden sauberer, Unterwasserphase 12 m' : '',
        // Thursday sprint: 4 track starts, slowly getting faster over the weeks.
        starts: dow === 4 ? Array.from({ length: 4 }, () => { const prog = (day - start) / (today - start || 1); return makeSwimStart({ type: 'track', stroke: 'freestyle', time15Seconds: Math.round(jitter(7.45 - 0.25 * prog, 0.08) * 100) / 100, breakoutMeters: Math.round(jitter(10.5 + prog, 0.6) * 10) / 10, dolphinKicks: Math.round(jitter(5, 1)) }); }) : [] });
    }

    // Strength: Monday / Wednesday / Friday
    if ((dow === 1 || dow === 3 || dow === 5) && !isToday) {
      const wid = uuid();
      const prog = 1 + fitness * 0.08 - (deloadWeek ? 0.1 : 0);
      const plan = dow === 1
        ? [['Kniebeuge', 4, 5, 120], ['Rumänisches Kreuzheben', 3, 8, 90], ['Box Jumps', 4, 3, 0]]
        : dow === 3
          ? [['Bankdrücken', 4, 5, 92.5], ['Klimmzüge', 4, 6, 10], ['Schulterdrücken', 3, 8, 45]]
          : [['Trap-Bar-Kreuzheben', 4, 4, 150], ['Bulgarian Split Squat', 3, 8, 24], ['Latzug', 3, 10, 70]];
      const sets = [];
      for (const [exercise, n, reps, load] of plan) {
        for (let i = 1; i <= n; i++) {
          sets.push(makeStrengthSet({ exercise, setNumber: i, reps, weightKg: Math.round(load * prog / 2.5) * 2.5, rir: Math.max(0, Math.round(jitter(2, 1))), completed: rand() > 0.04 }));
        }
      }
      const date = at(day, 7, 0);
      data.strength.push({ id: wid, date: iso(date), programName: 'Kraft Block', trainingDay: dow === 1 ? 'Unterkörper A' : dow === 3 ? 'Oberkörper' : 'Unterkörper B', sets, notes: '' });
      // VBT on the first main lift
      const main = sets.filter((s) => s.exercise === plan[0][0] && s.completed);
      main.forEach((s, si) => {
        const v0 = jitter(dow === 1 ? 0.62 : dow === 3 ? 0.55 : 0.7, 0.03) + fitness * 0.04;
        for (let r = 0; r < s.reps; r++) {
          const v = round(v0 * (1 - r * 0.035 - si * 0.01), 2);
          data.vbt.push({ id: uuid(), workoutID: wid, strengthSetID: s.id, exercise: s.exercise, measuredAt: iso(new Date(date.getTime() + (si * 180 + r * 4) * 1000)), loadKg: s.weightKg,
            meanVelocityMetersPerSecond: v, peakVelocityMetersPerSecond: round(v * 1.45, 2), meanPowerWatts: round(s.weightKg * 9.81 * v, 0), peakPowerWatts: round(s.weightKg * 9.81 * v * 1.6, 0), origin: 'manual', externalID: null });
        }
      });
    }

    // Meals: most days
    if (rand() > 0.15) {
      const meals = [['Frühstück', 'Haferflocken, Skyr, Beeren', 820, 45, 118, 16], ['Mittagessen', 'Reis, Hähnchen, Gemüse', 1050, 62, 140, 22], ['Snack', 'Banane, Proteinshake', 430, 32, 62, 5], ['Abendessen', 'Nudeln, Lachs, Salat', 1080, 55, 125, 34]];
      for (const [type, name, kcal, p, c, f] of meals) {
        if (isToday && type !== 'Frühstück') continue;
        if (rand() < 0.08) continue;
        const k = jitter(1, 0.12);
        data.meals.push({ id: uuid(), date: iso(at(day, type === 'Frühstück' ? 7 : type === 'Mittagessen' ? 12 : type === 'Snack' ? 16 : 19, 30)), mealType: type, name,
          calories: Math.round(kcal * k), proteinGrams: round(p * k, 1), carbohydrateGrams: round(c * k, 1), fatGrams: round(f * k, 1), fiberGrams: round(8 * k, 1), origin: 'manual' });
      }
    }
  }

  // Races & tests
  const race = (daysAgo, event, course, type, t, splits = [], competition = null, extra = {}) => data.races.push({ id: uuid(), event, course, resultType: type, timeSeconds: t, date: iso(at(addDays(today, -daysAgo), 15)), competition, splitsSeconds: splits, reactionSeconds: extra.reaction ?? null, conditions: extra.conditions || '', taperState: extra.taper || '' });
  race(400, '50 m Freistil', '25m', 'official', 23.71, [11.42, 12.29], 'Bezirksmeisterschaften', { reaction: 0.66, taper: 'voller Taper' });
  race(110, '50 m Freistil', '25m', 'official', 23.48, [11.31, 12.17], 'Kurzbahn-Landesmeisterschaften', { reaction: 0.64, taper: 'Mini-Taper' });
  race(110, '100 m Freistil', '25m', 'official', 51.92, [24.9, 27.02], 'Kurzbahn-Landesmeisterschaften', { reaction: 0.67 });
  race(60, '50 m Freistil', '50m', 'official', 24.12, [], 'Sommer-Meeting', { reaction: 0.65, conditions: 'Freibad, Wind' });
  race(60, '50 m Schmetterling', '50m', 'official', 25.88, [], 'Sommer-Meeting');
  race(30, '100 m Schmetterling', '25m', 'official', 57.35, [26.4, 30.95], 'Vereinsmeisterschaften');
  race(25, '200 m Freistil', '25m', 'official', 1 * 60 + 55.8, [26.9, 29.1, 29.8, 30.0], 'Vereinsmeisterschaften');
  race(20, '50 m Freistil', '25m', 'trainingTest', 23.95, [11.5, 12.45], null, { conditions: 'Test aus dem Training, Startsprung' });
  race(6, '50 m Freistil', '25m', 'trainingTest', 23.78, [11.44, 12.34]);
  race(30, '4×50 m Freistil Staffel', '25m', 'relaySplit', 22.95, [], 'Vereinsmeisterschaften');

  data.goals.push({ id: uuid(), competitionName: 'Deutsche Kurzbahnmeisterschaften', competitionDate: iso(at(addDays(today, 38), 9)), event: '50 m Freistil', course: '25m', targetSeconds: 23.2, priority: true, notes: 'Hauptwettkampf der Saison' });
  data.goals.push({ id: uuid(), competitionName: 'Landesmeisterschaften Langbahn', competitionDate: iso(at(addDays(today, 150), 9)), event: '100 m Schmetterling', course: '50m', targetSeconds: 57.9, priority: false, notes: '' });

  // Active plan covering last 2 weeks + next 3 weeks
  const planStart = addDays(startOfWeek(today), -14);
  const planEnd = addDays(planStart, 34);
  const sessions = [];
  for (let d = planStart; d <= planEnd; d = addDays(d, 1)) {
    const dow = d.getDay();
    const past = d < today;
    const status = past ? (rand() > 0.1 ? 'completed' : 'skipped') : 'scheduled';
    if (dow === 4 || dow === 0) sessions.push({ id: uuid(), date: iso(at(d, 18)), kind: 'swimming', title: dow === 4 ? 'Sprint Donnerstag' : 'Sonntag Langbahn', focus: dow === 4 ? 'Start, 15 m, Sprint' : 'GA2 + Laktat', plannedMeters: dow === 4 ? 1900 : 2600, plannedDurationMinutes: 90, swimReps: [], strengthSets: [], notes: '', status });
    if (dow === 1 || dow === 5) sessions.push({ id: uuid(), date: iso(at(d, 7)), kind: 'strength', title: dow === 1 ? 'Unterkörper A' : 'Unterkörper B', focus: 'Maximalkraft', plannedMeters: 0, plannedDurationMinutes: 60, swimReps: [], strengthSets: Array.from({ length: 11 }, (_, i) => makeStrengthSet({ exercise: 'geplant', setNumber: i + 1, reps: 5, weightKg: 0 })), notes: '', status });
    if (dow === 2) sessions.push({ id: uuid(), date: iso(at(d, 17)), kind: 'cardio', title: 'Rad-Ergometer GA1', focus: 'Z2 locker', plannedMeters: 0, plannedDurationMinutes: 45, swimReps: [], strengthSets: [], notes: '40 min Z2, 5 min locker', status, targetZone: 'Z2', zoneTargets: { low: 40, moderate: 0, high: 0 } });
    if (dow === 6) sessions.push({ id: uuid(), date: iso(at(d, 10)), kind: 'recovery', title: 'Mobility & Spaziergang', focus: '', plannedMeters: 0, plannedDurationMinutes: 40, swimReps: [], strengthSets: [], notes: '', status });
  }
  const periodization = Array.from({ length: 5 }, (_, i) => {
    const ws = addDays(planStart, 7 * i); const taper = i === 4;
    return { weekNumber: i + 1, startDate: iso(ws), endDate: iso(addDays(ws, 6)), phase: taper ? 'taper' : i === 3 ? 'recovery' : 'specific', phaseTitle: taper ? 'Taper' : i === 3 ? 'Entlastung' : 'Wettkampfspezifisch',
      focus: taper ? 'Frische, Starts' : i === 3 ? 'Umfang runter' : 'Sprintqualität', targetLoadPercent: taper ? 60 : i === 3 ? 70 : 100, isRecoveryWeek: i === 3,
      zoneTargets: taper ? { low: 220, moderate: 20, high: 30 } : i === 3 ? { low: 260, moderate: 20, high: 20 } : { low: 380, moderate: 40, high: 45 },
      strengthFocus: taper ? 'Erhalt: 2 × 3 @ 85 %, wenig Volumen' : i === 3 ? 'Entlastung: halbe Sätze, RIR 3–4' : 'Maximalkraft: 3–5 Wdh. @ 85–90 %, RIR 2, ca. 8 Sätze Beine / 6 Zug / 6 Druck' };
  });
  data.plans.push({ id: uuid(), name: 'Block 3 – Wettkampfvorbereitung DKM', primaryGoal: '50 m Freistil unter 23,2 s', startDate: iso(planStart), endDate: iso(planEnd), status: 'active', weeklyFocus: ['Sprintqualität', 'Starts & Wenden', 'Maximalkraft halten'], sessions, notes: 'Beispielplan', periodization });

  // Demo WHOOP workouts (heart rate & zones) for the logged sessions plus undocumented morning swims.
  const act = (startAt, minutes, sport, zones, strain, avg, max) => data.activities.push({ id: `whoop-demo-${data.activities.length + 1}`, origin: 'whoop', externalID: `demo:workout:${data.activities.length + 1}`, sport, start: iso(startAt), end: iso(new Date(startAt.getTime() + minutes * 60000)),
    strain: round(strain, 1), averageHeartRate: Math.round(avg), maxHeartRate: Math.round(max), kilocalories: Math.round(minutes * 9), distanceMeters: null, percentRecorded: 100, zoneMinutes: zones.map((z) => round(z, 1)), updatedAt: null });
  for (const sw of data.swims.filter((x) => !x.planned)) { const m = jitter(85, 10); const hard = /Sprint/.test(sw.title); act(new Date(new Date(sw.date).getTime() - 5 * 60000), m, 'swimming', [m * 0.08, m * 0.3, m * (hard ? 0.32 : 0.42), m * 0.12, m * (hard ? 0.12 : 0.06), m * (hard ? 0.06 : 0.02)], jitter(hard ? 13 : 11, 1.5), jitter(hard ? 138 : 132, 5), jitter(hard ? 186 : 176, 4)); }
  for (const w of data.strength) { const m = jitter(62, 8); act(new Date(new Date(w.date).getTime() - 3 * 60000), m, 'weightlifting', [m * 0.25, m * 0.45, m * 0.22, m * 0.06, m * 0.02, 0], jitter(8, 1.2), jitter(112, 6), jitter(158, 6)); }
  for (let d = start; d <= today; d = addDays(d, 1)) if ([1, 3, 5].includes(d.getDay())) { const m = jitter(75, 8); act(at(d, 6, 30), m, 'swimming', [m * 0.1, m * 0.35, m * 0.4, m * 0.1, m * 0.04, m * 0.01], jitter(10, 1.2), jitter(128, 5), jitter(170, 5)); }
  for (let d = start; d <= today; d = addDays(d, 1)) if (d.getDay() === 2) { const m = jitter(45, 5); act(at(d, 17), m, 'cycling', [m * 0.05, m * 0.35, m * 0.5, m * 0.07, m * 0.03, 0], jitter(7, 1), jitter(125, 5), jitter(160, 5)); }
  for (const x of data.measurements.filter((y) => y.kind === 'sleepDuration')) {
    const h = x.value;
    for (const [kind, f] of [['deepSleep', 0.2], ['remSleep', 0.24], ['lightSleep', 0.56]]) data.measurements.push({ ...x, id: uuid(), kind, value: round(h * jitter(f, 0.03), 2), externalID: `${x.externalID}-${kind}` });
    data.measurements.push({ ...x, id: uuid(), kind: 'sleepNeed', value: round(jitter(8.3, 0.3), 2), externalID: `${x.externalID}-need` });
  }

  data.measurements.push(...sampleRespiratory(start, today));
  for (const c of data.wellness) {
    if (!(c.alcoholDrinks > 0) && !c.examPhase) continue;
    const f = (c.alcoholDrinks > 0 ? 0.86 : 1) * (c.examPhase ? 0.94 : 1);
    for (const m of data.measurements) if (m.measuredAt.slice(0, 10) === c.date.slice(0, 10) && (m.kind === 'hrv' || m.kind === 'recoveryScore')) m.value = Math.round(m.value * f);
  }
  data.settings = {
    profile: { displayName: 'JW', primarySport: 'Schwimmen', primaryEvent: '50 m Freistil', preferredPoolMeters: 25, measurementSystem: 'Metrisch', trainingFocus: 'Sprint 50/100 m Freistil & Schmetterling', onboardingCompleted: true, heightCm: 186, birthYear: now.getFullYear() - 21, sex: 'male', updatedAt: iso(now) },
    diagnostics: sampleDiagnostics(now),
    manualMaxes: [{ id: uuid(), lift: 'squat', weightKg: 150, reps: 1, date: iso(addDays(now, -40)), createdAt: iso(now) }, { id: uuid(), lift: 'pullup', weightKg: 32.5, reps: 1, date: iso(addDays(now, -25)), createdAt: iso(now) }],
    targets: { calories: 3100, proteinGrams: 175, carbohydrateGrams: 380, fatGrams: 85, updatedAt: iso(addDays(now, -20)), approvedByUser: true }
  };
  return data;
}

function sampleDiagnostics(now) {
  const mk = (daysAgo, protocol, inputs) => {
    const ev = evaluateTest(protocol, inputs, { bodyWeight: 82 });
    return { id: uuid(), date: iso(addDays(now, -daysAgo)), protocol, inputs, values: ev.values, computed: ev.computed, context: '', note: '', createdAt: iso(now) };
  };
  return [
    mk(84, 'jump', { cmjHeight: 44.5, sjHeight: 40.1, dropJumpHeight: 38.0, groundContactTime: 210, boxCm: 30 }),
    mk(42, 'jump', { cmjHeight: 46.2, sjHeight: 41.0, dropJumpHeight: 39.5, groundContactTime: 198, boxCm: 30 }),
    mk(7, 'jump', { cmjHeight: 45.6, sjHeight: 41.8, dropJumpHeight: 41.0, groundContactTime: 190, boxCm: 30 }),
    mk(60, 'strength', { lift: 'squat', rm3: 135 }),
    mk(14, 'strength', { lift: 'squat', rm3: 142.5 }),
    mk(70, 'lactate', { mode: 'swim', steps: '1:24,0; 1,2; 138\n1:19,0; 1,6; 151\n1:15,0; 2,6; 163\n1:11,5; 4,4; 174\n1:08,0; 8,1; 184' }),
    mk(21, 'lactate', { mode: 'swim', steps: '1:24,0; 1,1; 136\n1:19,0; 1,4; 148\n1:15,0; 2,2; 160\n1:11,5; 3,7; 171\n1:08,0; 7,2; 182' }),
    mk(50, 'sprint', { distance: '25', start: 'Block', stroke: 'Freistil', sprintTime: 10.92 }),
    mk(10, 'sprint', { distance: '25', start: 'Block', stroke: 'Freistil', sprintTime: 10.78 }),
    mk(30, 'economy', { distance: '50', pool: '25', stroke: 'Freistil', swimRepTime: 33.5, strokes: 36, heartRate: 150 }),
    mk(5, 'economy', { distance: '50', pool: '25', stroke: 'Freistil', swimRepTime: 33.2, strokes: 34, heartRate: 148 }),
    mk(35, 'mobility', { sitAndReach: 8, shoulderFlexion: 172, ankleDorsiflexion: 9.5 }),
    mk(45, 'sprint15', { stroke: 'Freistil', attempts: [6.92, 6.85, 6.97] }),
    mk(12, 'sprint15', { stroke: 'Freistil', attempts: [6.81, 6.78, 6.88] }),
    mk(40, 'lactateTol', { stroke: 'Freistil', start: 'Abstoß', reps: [26.4, 27.0, 27.6, 28.1, 28.6, 29.0], lactatePeak: 13.2 }),
    mk(9, 'lactateTol', { stroke: 'Freistil', start: 'Abstoß', reps: [26.2, 26.7, 27.1, 27.5, 27.9, 28.3] }),
    mk(20, 'aerobicHr', { pace: '1:22', stroke: 'Freistil', hrAtPace: 156, swimRpe: 6 }),
    mk(6, 'aerobicHr', { pace: '1:22', stroke: 'Freistil', hrAtPace: 151, swimRpe: 5 }),
    mk(3, 'bolt', { bolt: 31 })
  ];
}

// Deterministic lifestyle values (no rand() so the other sample values stay unchanged).
function sampleLifestyle(day, now) {
  const n = Math.round((startOfDay(now) - startOfDay(day)) / 86_400_000);
  const dow = day.getDay();
  return {
    caffeineMg: [80, 160, 240, 80, 320, 160, 80][(n * 3) % 7],
    alcoholDrinks: dow === 0 && n % 14 < 7 ? 3 : 0,
    studyStress: n >= 26 && n <= 40 ? 7 + (n % 3) : 2 + (n % 3),
    examPhase: n >= 26 && n <= 40
  };
}

function sampleRespiratory(start, today) {
  const out = [];
  for (let d = start, i = 0; d <= today; d = addDays(d, 1), i++) out.push({ id: uuid(), kind: 'respiratoryRate', value: Math.round((14.8 + Math.sin(i / 3) * 0.25 + (i % 5) * 0.04) * 10) / 10, unit: 'rpm', measuredAt: iso(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 7, 5)), origin: 'whoop', externalID: `demo-rr-${i}`, isEstimate: false });
  return out;
}
