// Weekly heart-rate zone recommendation (minutes low/moderate/high for endurance training) with
// transparent rules: phase (plan or next competition) → intensity distribution, recent volume →
// total minutes (max. +10 %/week), readiness → today's advice. Orientation, not a prescription.
//
// Basis (summarised in the UI):
// - Seiler & Kjerland 2006, Stöggl & Sperlich 2014: successful endurance athletes do ~75–80 % of
//   their sessions/time at low intensity; polarized (low + some high, little threshold) or
//   pyramidal (low > moderate > high) distributions both work.
// - Pla et al. 2019/2020 (junior swimmers): polarized slightly better on 100 m than threshold-based.
// - Bosquet et al. 2007 (taper meta-analysis): 2 weeks, volume −41–60 %, keep intensity & frequency.
// - Lower max HR in water (≈ 7–12 bpm vs running) → HR zones in the pool are an approximation.
import { mean, isNum, sum } from '../util.js';
import { addDays, toDate, startOfWeek, startOfDay } from '../dates.js';
import { weeklyZones, planWeekFor } from './zones.js';
import { PHASE_TITLES } from './training.js';
import { readiness } from './readiness.js';
import { LAND_FACTORS, weightedEnduranceWeeks, weekTargets } from './periodTargets.js';

/** Share of endurance minutes per band and phase (low / moderate / high). */
export const PHASE_DISTRIBUTION = {
  foundation: { low: 0.82, moderate: 0.12, high: 0.06, model: 'pyramidal', why: 'Grundlagenphase: viel lockerer Umfang baut die aerobe Basis (Kapillaren, Mitochondrien) auf; etwas Tempo, wenig Hartes.' },
  development: { low: 0.78, moderate: 0.08, high: 0.14, model: 'polarisiert', why: 'Aufbauphase: lockere Basis halten, harte Reize (Z4–5) gezielt steigern, wenig „graue Zone“ (Z3).' },
  specific: { low: 0.75, moderate: 0.05, high: 0.20, model: 'polarisiert', why: 'Wettkampfspezifisch: mehr Qualität in Wettkampftempo und darüber, Rest bewusst locker zur Erholung.' },
  taper: { low: 0.76, moderate: 0.04, high: 0.20, model: 'polarisiert', why: 'Taper: Umfang deutlich runter (−40–60 %), Intensität und Häufigkeit beibehalten – so bleibt die Form, die Müdigkeit verschwindet.' },
  recovery: { low: 0.9, moderate: 0.05, high: 0.05, model: 'locker', why: 'Entlastungswoche: Umfang runter, fast alles locker – damit sich der Körper an die vorherigen Wochen anpasst.' }
};
const VOLUME_FACTOR = { foundation: 1.08, development: 1.05, specific: 1.0, taper: 0.55, recovery: 0.65 };
const DEFAULT_WEEKLY_MIN = 300; // only when there is no history at all

/** Phase from the active plan, otherwise from the next competition goal. */
export function currentPhase(data, now = new Date()) {
  const pw = planWeekFor(data.plans || [], now);
  if (pw?.week?.phase && PHASE_DISTRIBUTION[pw.week.phase]) return { phase: pw.week.phase, source: 'plan', plan: pw.plan, week: pw.week };
  const goal = (data.goals || []).filter((g) => toDate(g.competitionDate) >= startOfDay(now)).sort((a, b) => toDate(a.competitionDate) - toDate(b.competitionDate))[0];
  if (goal) {
    const days = Math.round((startOfDay(toDate(goal.competitionDate)) - startOfDay(now)) / 86_400_000);
    const phase = days <= 13 ? 'taper' : days <= 42 ? 'specific' : days <= 84 ? 'development' : 'foundation';
    return { phase, source: 'goal', goal, daysToGoal: days };
  }
  return { phase: 'development', source: 'default' };
}

const total = (b) => (b ? (b.low || 0) + (b.moderate || 0) + (b.high || 0) : 0);
const round5 = (v) => Math.max(0, Math.round(v / 5) * 5);

/**
 * Recommendation for the current week. Plan targets win; otherwise the app computes targets.
 * Returns { targets, source, phase, phaseTitle, distribution, baseWeekly, done, remaining, perSport, reasons, today }.
 */
export function zoneRecommendation(data, now = new Date()) {
  const weeks = weightedEnduranceWeeks(data.activities, { weeks: 5, endingAt: now });
  const cur = weeks[weeks.length - 1];
  const past = weeks.slice(0, 4).filter((w) => w.minutes > 0);
  const baseWeekly = past.length ? mean(past.map((w) => total(w.bands))) : null;
  const ph = currentPhase(data, now);
  const dist = PHASE_DISTRIBUTION[ph.phase];
  const reasons = [];
  let targets; let source;
  const own = ph.source === 'plan' && ph.week.targets ? weekTargets(ph.week) : null;
  if (own?.source === 'own' && (isNum(own.aerobicMin) || isNum(own.anaerobicMin))) {
    // Own aerobic/anaerobic targets: aerobic split into locker/mittel by the phase distribution.
    const aer = own.aerobicMin || 0; const share = dist.low / (dist.low + dist.moderate);
    const low = round5(aer * share);
    targets = { low, moderate: Math.max(0, aer - low), high: own.anaerobicMin || 0 }; source = 'plan';
    reasons.push(`Ziel aus deinem aktiven Plan „${ph.plan.name}“ (Woche ${ph.week.weekNumber}): ${aer} min aerob, ${own.anaerobicMin || 0} min anaerob. Aerob wird nach Phase in locker/mittel aufgeteilt.`);
  } else if (ph.source === 'plan' && ph.week.zoneTargets && total(ph.week.zoneTargets) > 0) {
    targets = { ...ph.week.zoneTargets }; source = 'plan';
    reasons.push(`Ziel aus deinem aktiven Plan „${ph.plan.name}“ (Woche ${ph.week.weekNumber}).`);
  } else {
    const base = isNum(baseWeekly) ? baseWeekly : DEFAULT_WEEKLY_MIN;
    let tot = base * VOLUME_FACTOR[ph.phase];
    if (isNum(baseWeekly) && tot > baseWeekly * 1.1) tot = baseWeekly * 1.1;
    targets = { low: round5(tot * dist.low), moderate: round5(tot * dist.moderate), high: round5(tot * dist.high) };
    source = 'app';
    reasons.push(isNum(baseWeekly) ? `Basis: Ø ${Math.round(baseWeekly)} min Ausdauer pro Woche in den letzten ${past.length} Wochen (WHOOP, Land gewichtet).` : `Noch keine WHOOP-Ausdauerdaten – Startwert ${DEFAULT_WEEKLY_MIN} min pro Woche.`);
    reasons.push(ph.source === 'goal' ? `Phase aus deinem nächsten Wettkampf (in ${ph.daysToGoal} Tagen): ${PHASE_TITLES[ph.phase]}.` : ph.source === 'plan' ? `Phase aus deinem Plan: ${PHASE_TITLES[ph.phase]} (ohne Zonenziel im Plan).` : 'Kein Plan und kein Wettkampfziel – Annahme: Aufbauphase.');
    if (VOLUME_FACTOR[ph.phase] > 1) reasons.push('Umfang höchstens ca. 10 % über deinem bisherigen Schnitt – größere Sprünge erhöhen das Überlastungsrisiko.');
  }
  // Split by sport using the recent share of swimming vs. bike/ergo/run (default 75 % swim).
  const sw = sum(weeklyZones(data.activities, { weeks: 5, endingAt: now, kind: 'swim' }).slice(0, 4).map((w) => w.minutes));
  const cd = sum(weeklyZones(data.activities, { weeks: 5, endingAt: now, kind: 'cardio' }).slice(0, 4).map((w) => w.minutes));
  const swimShare = sw + cd > 0 ? Math.min(0.95, Math.max(0.5, sw / (sw + cd))) : 0.75;
  const planSport = ph.source === 'plan' ? ph.week.zoneTargetsBySport : null;
  const perSport = planSport?.swimming || planSport?.cardio ? { swim: planSport.swimming, cardio: planSport.cardio, fromPlan: true }
    : { swim: mapBands(targets, (v) => round5(v * swimShare)), cardio: mapBands(targets, (v) => round5(v * (1 - swimShare))), fromPlan: false, swimShare };
  const done = cur.bands;
  // raw minutes per zone this week (swim + bike/ergo/run), shown zone by zone next to the weighted group sums
  const doneZones = weeklyZones(data.activities, { weeks: 1, endingAt: now, kind: 'endurance' })[0].zones;
  const remaining = mapBands(targets, (v, k) => Math.max(0, Math.round(v - (done[k] || 0))));
  const daysLeft = Math.max(1, 7 - Math.floor((startOfDay(now) - startOfWeek(now)) / 86_400_000));
  const rd = readiness(data, now);
  reasons.push(`Rad, Ergo & Lauf zählen weniger als Wasser: aerob (Z2–3) × ${fmtF(LAND_FACTORS.aerobic)}, hart (Z4–5) × ${fmtF(LAND_FACTORS.anaerobic)}, Z1 an Land gar nicht. Im Wasser zählt Z1 mit, weil der Puls dort niedriger liegt.`);
  return { targets, source, doneZones, phase: ph.phase, phaseTitle: PHASE_TITLES[ph.phase], phaseSource: ph.source, distribution: dist, baseWeekly, done, remaining, daysLeft, perSport, reasons, today: todayAdvice(rd, remaining, daysLeft), readiness: rd, plan: ph.plan || null };
}
const fmtF = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
const mapBands = (b, fn) => ({ low: fn(b.low || 0, 'low'), moderate: fn(b.moderate || 0, 'moderate'), high: fn(b.high || 0, 'high') });

function todayAdvice(rd, remaining, daysLeft) {
  const lowPerDay = round5(remaining.low / daysLeft);
  if (rd.level === 'low') return { kind: 'easy', title: 'Heute: locker oder Pause', text: `Nur Z1–2${lowPerDay ? ` (bis ca. ${Math.max(30, Math.min(60, lowPerDay))} min)` : ''} oder Technik/Mobility. Harte Minuten auf einen besseren Tag schieben.` };
  if (remaining.high > 0 && rd.level === 'high') return { kind: 'hard', title: 'Heute: guter Tag für Intensität', text: `Noch ${remaining.high} min hart (Z4–5) offen diese Woche – z. B. eine Intervall- oder Sprinteinheit, dazu locker ein- und ausschwimmen.` };
  if (remaining.high > 0) return { kind: 'normal', title: 'Heute: normal trainieren', text: `Diese Woche noch ${remaining.low} min locker, ${remaining.moderate} min mittel und ${remaining.high} min hart offen. Harte Einheiten mit mind. 48 h Abstand.` };
  if (remaining.low > 0) return { kind: 'easy', title: 'Heute: lockerer Umfang', text: `Hart ist für diese Woche erledigt. Noch ${remaining.low} min locker (Z1–2) offen.` };
  return { kind: 'done', title: 'Wochenziel erreicht', text: 'Alle Zielminuten sind erledigt – zusätzliche Einheiten nur locker.' };
}

/** What each zone is for – shown in the app (talk test & RPE help when HR lags, e.g. in water). */
export const ZONE_GUIDE = [
  { band: 'low', zones: 'Z1–2', name: 'Locker', pct: '50–70 % HFmax', rpe: 'RPE 2–4 / 10', talk: 'Ganze Sätze sprechen möglich', what: 'Grundlage: mehr Mitochondrien und Kapillaren, bessere Fettverbrennung, schnellere Erholung zwischen harten Einheiten. Belastet kaum – daher der größte Anteil.', examples: 'Schwimmen: Einschwimmen, Technik, lange lockere Serien. Ergo/Rad: 30–90 min ruhig.' },
  { band: 'moderate', zones: 'Z3', name: 'Mittel', pct: '70–80 % HFmax', rpe: 'RPE 5–6 / 10', talk: 'Nur kurze Sätze', what: 'Tempo / „graue Zone“: ermüdet deutlich mehr als Z2, setzt aber schwächere Reize als Z4–5. Gezielt und sparsam einsetzen (z. B. Tempodauer, Schwellennähe).', examples: 'Schwimmen: mittlere Serien z. B. 4×200 m zügig. Ergo: 2×10 min zügig.' },
  { band: 'high', zones: 'Z4–5', name: 'Hart', pct: '80–100 % HFmax', rpe: 'RPE 7–10 / 10', talk: 'Nur einzelne Wörter', what: 'Schwelle und VO2max, Wettkampftempo: hebt Leistungsfähigkeit und Laktattoleranz. Braucht Erholung – 2–3 harte Einheiten pro Woche mit ≥ 48 h Abstand.', examples: 'Schwimmen: 8×50 m Wettkampftempo, Sprints. Ergo: 5×3 min hart, 30/30-Intervalle.' }
];
export const ZONE_NOTES = [
  'Im Wasser liegt die Herzfrequenz meist ca. 7–12 Schläge unter der an Land (liegende Position, Wasserdruck, Kühlung). Deshalb zeigen Schwimmeinheiten oft „zu wenig“ Hart-Minuten – Gefühl (RPE) und Tempo zählen mit.',
  'Sehr kurze Sprints (≤ 25–50 m) treiben den Puls kaum hoch, obwohl sie maximal sind. Sie zählen in WHOOP daher oft als Z2–3 – das ist kein Fehler deines Trainings.',
  'Die Zonen beziehen sich auf deine maximale Herzfrequenz in WHOOP. Ist sie zu niedrig/hoch eingestellt, verschieben sich alle Zonen.'
];
