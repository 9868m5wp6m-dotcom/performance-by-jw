// Strength key figures for athletes (focus: swimmers). Pure functions on a data snapshot.
//
// Evidence base (summarised, correlations – not cut-offs):
// - Relative lower-body strength (squat 1RM / body mass) relates to start and power in swimmers
//   (e.g. Keiner et al. 2021); dry-land strength + swimming beats swimming alone in meta-analyses.
// - Relative pull-up strength was associated with sprint time in swimmers (ASU thesis, Kao);
//   bench press power correlated with short-distance and repeated-sprint performance (2023).
// - Pull/push balance is a common shoulder-health target in overhead/swimming athletes.
// - Weekly hard sets per muscle group: dose–response for hypertrophy (≈10+ sets/week, Schoenfeld 2017).
// - Acute:chronic workload ratio (7 d vs. 28 d) as a load-change flag (0.8–1.3 often used; debated).
// Benchmarks shown in the app are rough orientation ranges for trained adults, not study cut-offs.
import { sum, mean, isNum, groupBy } from '../util.js';
import { toDate, addDays, startOfDay, inRange, startOfWeek, endOfDay } from '../dates.js';
import { epley } from '../model.js';

// ---------- Exercise catalogue ----------
// key → { label, groups (primary muscle groups), bodyweight (load includes body mass), patterns }
export const LIFTS = {
  squat: { label: 'Kniebeuge', groups: ['Quadrizeps', 'Gesäß'], re: /^(back\s*)?squat|kniebeuge(?!.*front)|^squat \(barbell\)|high.?bar|low.?bar/i },
  frontSquat: { label: 'Frontkniebeuge', groups: ['Quadrizeps', 'Rumpf'], re: /front\s*squat|frontkniebeuge/i },
  deadlift: { label: 'Kreuzheben', groups: ['Hamstrings', 'Gesäß', 'Rücken'], re: /^(conventional\s*|sumo\s*)?deadlift(?!.*(romanian|rdl|stiff|trap|hex))|^kreuzheben(?!.*(rumän|gestreckt|trap|hex))/i },
  trapBar: { label: 'Trap-Bar-Kreuzheben', groups: ['Quadrizeps', 'Gesäß', 'Hamstrings'], re: /trap.?bar|hex.?bar/i },
  rdl: { label: 'Rumänisches Kreuzheben', groups: ['Hamstrings', 'Gesäß'], re: /romanian|rdl|rumän|stiff.?leg|gestreckt/i },
  hipThrust: { label: 'Hip Thrust', groups: ['Gesäß'], re: /hip\s*thrust|glute\s*bridge|beckenheben/i },
  lunge: { label: 'Ausfallschritt / Split Squat', groups: ['Quadrizeps', 'Gesäß'], re: /lunge|split\s*squat|bulgar|ausfallschritt|step.?up/i },
  legPress: { label: 'Beinpresse', groups: ['Quadrizeps', 'Gesäß'], re: /leg\s*press|beinpresse/i },
  bench: { label: 'Bankdrücken', groups: ['Brust', 'Trizeps', 'Schultern'], re: /^bench\s*press(?!.*(incline|decline|close|dumbbell))|^bankdrücken(?!.*(schräg|negativ|eng|kurzhantel))|^bench press \(barbell\)/i },
  inclineBench: { label: 'Schrägbankdrücken', groups: ['Brust', 'Schultern'], re: /incline|schrägbank/i },
  ohp: { label: 'Schulterdrücken', groups: ['Schultern', 'Trizeps'], re: /overhead\s*press|military|shoulder\s*press|schulterdrücken|^ohp|push\s*press/i },
  pullup: { label: 'Klimmzug', groups: ['Rücken', 'Bizeps'], bodyweight: true, re: /pull.?up|chin.?up|klimmz[uü]g/i },
  latPull: { label: 'Latzug', groups: ['Rücken', 'Bizeps'], re: /lat\s*pull|pulldown|latzug/i },
  row: { label: 'Rudern', groups: ['Rücken', 'Bizeps'], re: /row|rudern/i },
  dip: { label: 'Dips', groups: ['Trizeps', 'Brust'], bodyweight: true, re: /\bdips?\b|barrenstütz/i },
  pushup: { label: 'Liegestütz', groups: ['Brust', 'Trizeps'], bodyweight: true, re: /push.?up|liegestütz/i },
  curl: { label: 'Bizepscurl', groups: ['Bizeps'], re: /curl(?!.*(leg|bein))/i },
  triceps: { label: 'Trizepsübung', groups: ['Trizeps'], re: /tricep|trizeps|skull|french|pushdown/i },
  lateralRaise: { label: 'Seitheben', groups: ['Schultern'], re: /lateral\s*raise|seitheben/i },
  facePull: { label: 'Face Pull / Außenrotation', groups: ['Schultern'], re: /face\s*pull|external\s*rot|außenrot|aussenrot|band\s*pull/i },
  legCurl: { label: 'Beinbeuger', groups: ['Hamstrings'], re: /leg\s*curl|beinbeuger|nordic/i },
  legExt: { label: 'Beinstrecker', groups: ['Quadrizeps'], re: /leg\s*ext|beinstrecker/i },
  calf: { label: 'Wadenheben', groups: ['Waden'], re: /calf|waden/i },
  core: { label: 'Rumpf', groups: ['Rumpf'], re: /plank|crunch|ab\s|abs\b|core|rumpf|hollow|pallof|leg\s*raise|beinheben/i },
  jump: { label: 'Sprung / Plyometrie', groups: ['Quadrizeps', 'Gesäß'], re: /jump|sprung|plyo|box/i },
  clean: { label: 'Umsetzen / Reißen', groups: ['Gesäß', 'Hamstrings', 'Rücken'], re: /clean|snatch|umsetzen|reißen|reissen/i }
};
const ORDER = Object.keys(LIFTS);
// More specific entries must win over generic ones.
const MATCH_ORDER = ['trapBar', 'rdl', 'frontSquat', 'inclineBench', 'hipThrust', 'legPress', 'legCurl', 'legExt', 'latPull', 'facePull', 'lateralRaise', 'clean', 'jump', 'pushup', 'pullup', 'dip', 'lunge', 'squat', 'deadlift', 'bench', 'ohp', 'row', 'curl', 'triceps', 'calf', 'core'];

export function classifyExercise(name) {
  const n = String(name || '').trim();
  for (const key of MATCH_ORDER) if (LIFTS[key].re.test(n)) return key;
  return null;
}

// ---------- Helpers ----------
const working = (s) => s.completed && s.setType !== 'warmup';

/**
 * Body weight valid on a given day: the last weight entered up to the end of that day.
 * A later weigh-in never changes earlier days. Before the very first weigh-in the first known
 * weight is used (otherwise old workouts would have no relative values at all).
 */
export function bodyWeightAt(measurements, date) {
  const end = endOfDay(toDate(date)).getTime();
  const bw = (measurements || []).filter((m) => m.kind === 'bodyWeight' && isNum(m.value))
    .map((m) => ({ t: toDate(m.measuredAt).getTime(), v: m.value })).sort((a, b) => a.t - b.t);
  if (!bw.length) return null;
  let idx = -1;
  for (let i = 0; i < bw.length; i++) { if (bw[i].t <= end) idx = i; else break; }
  if (idx < 0) return bw[0].v;
  // mean of up to 4 weigh-ins of the 7 days up to that one: a single weigh-in varies by ±0,5–1 kg (water, food)
  const win = bw.slice(0, idx + 1).filter((w) => bw[idx].t - w.t <= 7 * 86_400_000).slice(-4);
  return Math.round((win.reduce((a, w) => a + w.v, 0) / win.length) * 10) / 10;
}

/**
 * Weigh-in closest in time to `date` (before or after), for own max values entered without a
 * body weight. Returns { kg, at } or null.
 */
export function nearestBodyWeight(measurements, date) {
  const t = toDate(date).getTime();
  let best = null;
  for (const m of measurements || []) {
    if (m.kind !== 'bodyWeight' || !isNum(m.value)) continue;
    const d = Math.abs(toDate(m.measuredAt).getTime() - t);
    if (!best || d < best.d || (d === best.d && toDate(m.measuredAt) < toDate(best.at))) best = { d, kg: m.value, at: m.measuredAt };
  }
  if (!best) return null;
  // average the weigh-ins within 3 days around the nearest one (max. 4) – steadier than a single value
  const bt = toDate(best.at).getTime();
  const near = (measurements || []).filter((m) => m.kind === 'bodyWeight' && isNum(m.value) && Math.abs(toDate(m.measuredAt).getTime() - bt) <= 3 * 86_400_000)
    .sort((a, b) => Math.abs(toDate(a.measuredAt).getTime() - t) - Math.abs(toDate(b.measuredAt).getTime() - t)).slice(0, 4);
  const kg = Math.round((near.reduce((a, m) => a + m.value, 0) / near.length) * 10) / 10;
  return { kg, at: best.at, n: near.length };
}

/** Estimated 1RM of a set. Body-weight lifts: (body mass + added load). Sets > 12 reps are ignored. */
export function setE1RM(set, key, bodyWeight) {
  if (!(set.reps > 0) || set.reps > 12) return null;
  const load = LIFTS[key]?.bodyweight ? (isNum(bodyWeight) ? bodyWeight + (set.weightKg || 0) : null) : set.weightKg;
  if (!(load > 0)) return null;
  return set.reps === 1 ? load : epley(load, set.reps);
}

/** Best e1RM per lift key in a range, with the set it came from. */
export function bestLifts(data, r) {
  const out = {};
  for (const w of (data.strength || []).filter((x) => !r || inRange(x.date, r))) {
    const bw = bodyWeightAt(data.measurements, w.date);
    for (const s of w.sets.filter(working)) {
      const key = classifyExercise(s.exercise); if (!key) continue;
      const v = setE1RM(s, key, bw); if (!isNum(v)) continue;
      if (!out[key] || v > out[key].e1rm) out[key] = { key, e1rm: v, set: s, date: w.date, bodyWeight: bw, exercise: s.exercise };
    }
  }
  return out;
}

// Orientation tiers (relative to body mass) for trained adults; women typically ≈ 15–30 % lower.
export const RATIO_TIERS = {
  squat: [[1.0, 'Einstieg'], [1.5, 'trainiert'], [2.0, 'stark'], [Infinity, 'sehr stark']],
  deadlift: [[1.25, 'Einstieg'], [1.75, 'trainiert'], [2.25, 'stark'], [Infinity, 'sehr stark']],
  trapBar: [[1.25, 'Einstieg'], [1.75, 'trainiert'], [2.25, 'stark'], [Infinity, 'sehr stark']],
  bench: [[0.8, 'Einstieg'], [1.1, 'trainiert'], [1.4, 'stark'], [Infinity, 'sehr stark']],
  pullup: [[1.1, 'Einstieg'], [1.35, 'trainiert'], [1.6, 'stark'], [Infinity, 'sehr stark']],
  ohp: [[0.5, 'Einstieg'], [0.7, 'trainiert'], [0.9, 'stark'], [Infinity, 'sehr stark']]
};
const tierOf = (key, ratio) => (RATIO_TIERS[key] || []).find(([max]) => ratio < max)?.[1] || null;

// Exercise slots behind the key figures. Each slot can be swapped for a similar exercise
// (setting "strengthSlots"); "a+b" means: the better of both lifts.
export const FIGURE_SLOTS = {
  lower: { label: 'Unterkörper', def: 'squat', options: ['squat', 'frontSquat', 'legPress', 'lunge', 'hipThrust'], why: 'Unterkörperkraft – hängt mit Start- und Abstoßleistung zusammen.' },
  hinge: { label: 'Hüfte / hintere Kette', def: 'deadlift+trapBar', options: ['deadlift+trapBar', 'deadlift', 'trapBar', 'rdl', 'hipThrust', 'clean'], why: 'Hüftstreckung und Gesamtkraft der hinteren Kette.' },
  pull: { label: 'Oberkörper Zug', def: 'pullup', options: ['pullup', 'latPull', 'row'], why: 'Zugkraft – mit Sprintzeiten von Schwimmern verknüpft.' },
  push: { label: 'Oberkörper Druck', def: 'bench', options: ['bench', 'inclineBench', 'dip'], why: 'Druckkraft Oberkörper; Kraft und Leistung hängen mit Kurzstrecken zusammen.' },
  overhead: { label: 'Überkopf', def: 'ohp', options: ['ohp', 'inclineBench'], why: 'Überkopfkraft der Schulter.' }
};
export const slotLifts = (v) => String(v).split('+');
export const slotLabel = (v) => (v === 'deadlift+trapBar' ? 'Kreuzheben inkl. Trap-Bar' : slotLifts(v).map((k) => LIFTS[k].label).join(' / '));

/** The chosen exercise per slot (invalid or missing choices fall back to the default). */
export function figureSlots(settings) {
  const chosen = settings?.strengthSlots || {};
  return Object.fromEntries(Object.entries(FIGURE_SLOTS).map(([k, sl]) => [k, sl.options.includes(chosen[k]) ? chosen[k] : sl.def]));
}

/** Key figure definitions for the chosen slots (ids stay stable). */
export function keyFigures(slots = figureSlots()) {
  const lifts = (k) => { const l = slotLifts(slots[k]); return l.length > 1 ? l : l[0]; };
  const bwNote = (k) => (slotLifts(slots[k]).some((x) => LIFTS[x].bodyweight) ? ' (Körpergewicht + Zusatzlast) ÷ Körpergewicht.' : '');
  const rel = (id, k) => ({ id, slot: k, label: `${slotLabel(slots[k])} ÷ Körpergewicht`, unit: '×KG', lift: lifts(k), why: FIGURE_SLOTS[k].why + bwNote(k) });
  const isDefault = (k) => slots[k] === FIGURE_SLOTS[k].def;
  return [
    rel('relSquat', 'lower'), rel('relTrap', 'hinge'), rel('relPull', 'pull'), rel('relBench', 'push'), rel('relOhp', 'overhead'),
    { id: 'pullPush', label: `Zug : Druck (${slotLabel(slots.pull)} ÷ ${slotLabel(slots.push)})`, unit: '', pair: ['pull', 'push'],
      why: `Balance für die Schulter.${isDefault('pull') && isDefault('push') ? ' Ab etwa 1,0 ist der Zug mindestens so stark wie der Druck.' : ' Der Richtwert ≈ 1,0 gilt nur für Klimmzug ÷ Bankdrücken – hier zählt dein eigener Verlauf.'}` },
    { id: 'lowerUpper', label: `Unter- : Oberkörper (${slotLabel(slots.lower)} ÷ ${slotLabel(slots.push)})`, unit: '', pair: ['lower', 'push'],
      why: isDefault('lower') && isDefault('push') ? 'Typisch etwa 1,2–1,5. Deutlich darunter: Unterkörper hinkt hinterher.' : 'Der Richtwert 1,2–1,5 gilt nur für Kniebeuge ÷ Bankdrücken – hier zählt dein eigener Verlauf.' }
  ];
}
/** Default key figures (kept for callers that do not know the user's slot choice). */
export const KEY_FIGURES = keyFigures(figureSlots());

function ratioFigures(best, bwNow, figs = KEY_FIGURES) {
  const pick = (k) => (Array.isArray(k) ? k.map((x) => best[x]).filter(Boolean).sort((a, b) => b.e1rm - a.e1rm)[0] : best[k]);
  const out = {};
  const bySlot = {};
  for (const f of figs) {
    if (!f.lift) continue;
    const b = pick(f.lift);
    if (f.slot) bySlot[f.slot] = b;
    const bw = b?.bodyWeight ?? bwNow;
    if (b && isNum(bw)) out[f.id] = { value: b.e1rm / bw, tier: tierOf(b.key, b.e1rm / bw), source: b };
  }
  for (const f of figs) {
    if (!f.pair) continue;
    const [x, y] = f.pair.map((k) => bySlot[k]);
    if (x && y) out[f.id] = { value: x.e1rm / y.e1rm };
  }
  return out;
}

/** Working sets per muscle group per week (primary groups count fully). */
export function setsPerMuscleGroup(data, r) {
  const counts = new Map();
  for (const w of (data.strength || []).filter((x) => inRange(x.date, r))) {
    for (const s of w.sets.filter(working)) {
      const key = classifyExercise(s.exercise);
      for (const g of key ? LIFTS[key].groups : ['Sonstige']) counts.set(g, (counts.get(g) || 0) + 1);
    }
  }
  const weeks = Math.max(1, (toDate(r.end) - toDate(r.start)) / (7 * 86_400_000));
  return [...counts].map(([group, sets]) => ({ group, sets, perWeek: sets / weeks })).sort((a, b) => b.perWeek - a.perWeek);
}

/** Acute (7 d) vs. chronic (28 d, weekly average) strength volume. */
export function workloadRatio(data, now = new Date()) {
  const vol = (r) => sum((data.strength || []).filter((w) => inRange(w.date, r)).flatMap((w) => w.sets.filter(working)).map((s) => s.reps * (s.weightKg || 0)));
  const end = now; const acute = vol({ start: startOfDay(addDays(now, -6)), end });
  const chronic = vol({ start: startOfDay(addDays(now, -27)), end }) / 4;
  return { acute, chronic, ratio: chronic > 0 ? acute / chronic : null };
}

/** Distribution of working sets by %e1RM of the best lift of the last 12 weeks. */
export function intensityZones(data, r, now = new Date()) {
  const ref = bestLifts(data, { start: addDays(now, -84), end: now });
  const buckets = { '< 60 %': 0, '60–75 %': 0, '75–85 %': 0, '≥ 85 %': 0 };
  let failure = 0; let total = 0; const rirs = [];
  for (const w of (data.strength || []).filter((x) => inRange(x.date, r))) {
    const bw = bodyWeightAt(data.measurements, w.date);
    for (const s of w.sets.filter(working)) {
      total++; if (s.setType === 'failure') failure++; if (isNum(s.rir)) rirs.push(s.rir);
      const key = classifyExercise(s.exercise); const best = key && ref[key]; if (!best) continue;
      const load = LIFTS[key].bodyweight ? (isNum(bw) ? bw + (s.weightKg || 0) : null) : s.weightKg;
      if (!(load > 0)) continue;
      const p = (load / best.e1rm) * 100;
      buckets[p < 60 ? '< 60 %' : p < 75 ? '60–75 %' : p < 85 ? '75–85 %' : '≥ 85 %']++;
    }
  }
  return { buckets, failureShare: total ? (failure / total) * 100 : null, averageRIR: rirs.length ? mean(rirs) : null, totalSets: total };
}

/** e1RM per lift key and week (best of the week), for trend charts. */
export function liftTrend(data, key, { weeks = 26, now = new Date() } = {}) {
  const from = addDays(startOfWeek(now), -7 * (weeks - 1));
  const points = [];
  const byWeek = groupBy((data.strength || []).filter((w) => toDate(w.date) >= from), (w) => startOfWeek(w.date).getTime());
  for (const [wk, list] of [...byWeek].sort((a, b) => a[0] - b[0])) {
    let best = null;
    for (const w of list) {
      const bw = bodyWeightAt(data.measurements, w.date);
      for (const s of w.sets.filter(working)) {
        if (classifyExercise(s.exercise) !== key) continue;
        const v = setE1RM(s, key, bw);
        if (isNum(v) && (!best || v > best.v)) best = { v, bw, s };
      }
    }
    if (best) points.push({ x: new Date(wk), y: best.v, rel: isNum(best.bw) ? best.v / best.bw : null, note: `${best.s.weightKg} kg × ${best.s.reps}` });
  }
  return points;
}

/** Lifts that can be entered as own max values (tested or from elsewhere). */
export const MANUAL_LIFTS = ['squat', 'frontSquat', 'deadlift', 'trapBar', 'rdl', 'bench', 'inclineBench', 'ohp', 'pullup', 'latPull', 'dip', 'row', 'hipThrust', 'legPress', 'lunge', 'clean'];
export const STRENGTH_PERIODS = [[30, '30 Tage'], [90, '90 Tage'], [365, '12 Monate']];

/** Valid manual max entries ({ id, lift, weightKg, reps, date, bodyWeightKg?, note }) from settings. */
export function manualMaxEntries(data) {
  const list = Array.isArray(data?.settings?.manualMaxes) ? data.settings.manualMaxes : [];
  return list.filter((e) => e && LIFTS[e.lift] && isNum(e.weightKg) && e.weightKg >= 0 && e.weightKg <= 1000 && Number.isInteger(e.reps) && e.reps >= 1 && e.reps <= 12 && !Number.isNaN(toDate(e.date).getTime())
    && (e.bodyWeightKg == null || (isNum(e.bodyWeightKg) && e.bodyWeightKg >= 20 && e.bodyWeightKg <= 400)));
}

/** Body weight used for an own max value: the entered one, else the weigh-in closest to its date. */
export function manualBodyWeight(data, e) {
  if (isNum(e.bodyWeightKg)) return { kg: e.bodyWeightKg, at: null, entered: true };
  const n = nearestBodyWeight(data.measurements, e.date);
  return n ? { ...n, entered: false } : null;
}

/** Best own (manually entered) value per lift, same shape as bestLifts(). */
export function manualBest(data) {
  const out = {};
  for (const e of manualMaxEntries(data)) {
    const bw = manualBodyWeight(data, e)?.kg ?? null;
    const v = setE1RM({ reps: e.reps, weightKg: e.weightKg }, e.lift, bw); if (!isNum(v)) continue;
    if (!out[e.lift] || v > out[e.lift].e1rm) out[e.lift] = { key: e.lift, e1rm: v, set: { weightKg: e.weightKg, reps: e.reps }, date: e.date, bodyWeight: bw, exercise: `eigener Wert (${formatDateShort(e.date)})`, manual: true, entry: e };
  }
  return out;
}
const formatDateShort = (d) => { const x = toDate(d); return `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${x.getFullYear()}`; };

/** Everything the "Kraft" analysis needs. `days` = period for "best in period" (default 90). */
export function strengthDashboard(data, now = new Date(), { days = 90 } = {}) {
  const r = { start: addDays(now, -days), end: now };
  // Das Ende des Vorzeitraums war einen ganzen TAG vor dem Start des aktuellen – die 24 Stunden
  // dazwischen gehörten zu keinem von beiden und konnten ein Training verschlucken.
  const prev = { start: addDays(now, -2 * days), end: r.start };
  const best = bestLifts(data, r); const bestPrev = bestLifts(data, prev); const bestAll = bestLifts(data, null); const own = manualBest(data);
  const bwNow = bodyWeightAt(data.measurements, now);
  const slots = figureSlots(data.settings); const figs = keyFigures(slots);
  const relOf = (b) => (b && isNum(b.bodyWeight ?? bwNow) ? b.e1rm / (b.bodyWeight ?? bwNow) : null);
  const keys = ORDER.filter((k) => best[k] || bestAll[k] || own[k]);
  const lifts = keys.map((k) => ({ key: k, label: LIFTS[k].label, period: best[k] || null, previous: bestPrev[k]?.e1rm ?? null, all: bestAll[k] || null, own: own[k] || null,
    rel: relOf(best[k]), relAll: relOf(bestAll[k]), relOwn: relOf(own[k]),
    // legacy fields (best in period)
    ...(best[k] ? { e1rm: best[k].e1rm, set: best[k].set, date: best[k].date, exercise: best[k].exercise } : {}) }));
  const unknown = [...new Set((data.strength || []).filter((w) => inRange(w.date, r)).flatMap((w) => w.sets.filter(working).map((s) => s.exercise)).filter((e) => !classifyExercise(e)))];
  return {
    days, bodyWeight: bwNow, lifts, unknownExercises: unknown, slots, keyFigures: figs,
    figures: ratioFigures(best, bwNow, figs), figuresPrev: ratioFigures(bestPrev, bwNow, figs), figuresAll: ratioFigures(bestAll, bwNow, figs), figuresOwn: ratioFigures(own, bwNow, figs),
    manualEntries: manualMaxEntries(data),
    muscleGroups: setsPerMuscleGroup(data, { start: addDays(now, -27), end: now }),
    workload: workloadRatio(data, now),
    intensity: intensityZones(data, { start: addDays(now, -27), end: now }, now)
  };
}
