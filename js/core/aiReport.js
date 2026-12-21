// "Wochenbericht für deine KI": turns the local data of a period into one readable Markdown text
// that the user copies or shares into an AI chat/project of their choice (Claude, ChatGPT, …).
// Pure functions only – nothing is sent anywhere by this module.
import { ILLNESS, COMPLAINT_REGIONS, SUPPLEMENTS, SUPPLEMENT_DOSES, MEASUREMENT_KINDS, WELLNESS_FIELDS, START_TYPES, STROKES, INTENSITIES, INTENSITY_ORDER, COURSES, RESULT_TYPES, SET_TYPES, completedMeters, plannedMeters, epley } from './model.js';
import { fmt, fmtSwimTime, mean, sum, isNum, groupBy } from './util.js';
import { addDays, startOfDay, endOfDay, dayKey, toDate, inRange, eachDay, formatDate, formatShortDate, formatTime, daysBetween } from './dates.js';
import { GOALS_UPDATE_INSTRUCTIONS } from './goalsUpdate.js';
import { activityFor, sportKind, sportLabel } from './import/whoop.js';
import { bandMinutes, planWeekFor } from './analytics/zones.js';
import { strengthDashboard } from './analytics/strength.js';
import { allDataPoints } from './dataPoints.js';
import { periodizationStatus, sessionSprintMeters } from './analytics/periodTargets.js';
import { PARAMETERS, CATEGORIES } from './catalog.js';
import { microSummary, microDigits } from './analytics/nutrition.js';
import { intakeSummary } from './supplements/analysis.js';
import { substanceById, bestEvidence, EVIDENCE_LABELS } from './supplements/catalog.js';

export const AI_COACH_DEFAULTS = {
  goal: '', reminder: true, weekday: 0, time: '19:00', weeks: 1, lastReportAt: null,
  sections: { training: true, recovery: true, nutrition: true, body: true, races: true }
};
export const WEEKDAYS = [[1, 'Montag'], [2, 'Dienstag'], [3, 'Mittwoch'], [4, 'Donnerstag'], [5, 'Freitag'], [6, 'Samstag'], [0, 'Sonntag']];
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function aiCoachSettings(stored) {
  const s = { ...AI_COACH_DEFAULTS, ...(stored || {}) };
  s.sections = { ...AI_COACH_DEFAULTS.sections, ...(stored?.sections || {}) };
  return s;
}

/** The last `weeks`×7 days ending today, plus the 28 days before as comparison baseline. */
export function reportRange(now = new Date(), weeks = 1) {
  const days = Math.max(1, Math.min(8, Number(weeks) || 1)) * 7;
  const start = startOfDay(addDays(now, -(days - 1)));
  const end = endOfDay(now);
  return { start, end, days, baseline: { start: addDays(start, -28), end: new Date(start.getTime() - 1) } };
}

/** Most recent scheduled report moment (weekday + time) at or before `now`. */
export function lastDueAt(settings, now = new Date()) {
  const [h, m] = String(settings.time || '19:00').split(':').map(Number);
  const d = new Date(now); d.setHours(h || 0, m || 0, 0, 0);
  let back = (d.getDay() - settings.weekday + 7) % 7;
  if (back === 0 && d > now) back = 7;
  return addDays(d, -back);
}

export function reportDue(stored, now = new Date()) {
  if (!stored) return false; // only after the user set the feature up once
  const s = aiCoachSettings(stored);
  if (!s.reminder) return false;
  const due = lastDueAt(s, now);
  return !s.lastReportAt || toDate(s.lastReportAt) < due;
}

// ---------- helpers ----------
const n = (v, d = 0) => fmt(v, d, '–');
const cell = (v) => String(v ?? '–').replace(/\|/g, '/').replace(/\n/g, ' ');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');
const dayLabel = (d) => `${WD[toDate(d).getDay()]} ${formatShortDate(d)}`;
const short = (t, max = 240) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > max ? `${s.slice(0, max - 1)}…` : s; };

const DAILY_KINDS = ['recoveryScore', 'hrv', 'restingHeartRate', 'sleepDuration', 'sleepQuality', 'strain', 'caloriesExpended', 'bodyWeight'];
const DIGITS = { hrv: 0, sleepDuration: 1, strain: 1, bodyWeight: 1, bodyFatPercent: 1, fatFreeMass: 1, muscleMass: 1, respiratoryRate: 1, skinTemperature: 1, spo2: 1 };
const BODY = ['bodyWeight', 'bodyFatPercent', 'fatFreeMass', 'muscleMass'];
const NUTRITION_KINDS = ['caloriesConsumed', 'caloriesExpended'];

function kindAllowed(kind, sections) {
  if (BODY.includes(kind)) return sections.body;
  if (NUTRITION_KINDS.includes(kind)) return sections.nutrition || (kind === 'caloriesExpended' && sections.recovery);
  return sections.recovery;
}

/** Daily mean per measurement kind: Map(kind → Map(dayKey → value)). */
function dailyMeasurements(measurements, r) {
  const out = new Map();
  for (const m of measurements) {
    if (!inRange(m.measuredAt, r) || !isNum(m.value)) continue;
    if (!out.has(m.kind)) out.set(m.kind, new Map());
    const k = dayKey(m.measuredAt); const day = out.get(m.kind);
    day.set(k, [...(day.get(k) || []), m.value]);
  }
  for (const day of out.values()) for (const [k, vals] of day) day.set(k, mean(vals));
  return out;
}

const workingSets = (w) => w.sets.filter((s) => s.completed && s.setType !== 'warmup');

function setText(s) {
  const t = s.setType === 'warmup' ? 'W ' : s.setType === 'failure' ? 'F ' : '';
  const rir = isNum(s.rir) && s.setType !== 'failure' ? ` @RIR ${n(s.rir)}` : '';
  return `${t}${fmt(s.weightKg, s.weightKg % 1 ? 2 : 0)}×${s.reps}${rir}`;
}

function strengthBlock(w, activities) {
  const act = activityFor(w, 'strength', activities);
  const head = [`${dayLabel(w.date)}, ${formatTime(w.date)}`, w.trainingDay, w.programName ? `Programm ${w.programName}` : '', isNum(w.durationMinutes) ? `${w.durationMinutes} min` : '', isNum(w.rpe) ? `Anstrengung ${w.rpe}/10` : '',
    act ? `WHOOP: Ø ${n(act.averageHeartRate)} / max ${n(act.maxHeartRate)} bpm, Strain ${n(act.strain, 1)}${isNum(act.kilocalories) ? `, ${n(act.kilocalories)} kcal` : ''}` : ''].filter(Boolean).join(' · ');
  const byEx = groupBy(w.sets.filter((s) => s.completed || s.setType === 'warmup'), (s) => s.exercise);
  const lines = [...byEx].map(([ex, sets]) => `- ${ex}: ${sets.map(setText).join(' · ')}`);
  const ws = workingSets(w);
  lines.push(`- Summe: ${ws.length} Arbeitssätze, ${n(sum(ws.map((s) => s.reps * s.weightKg)))} kg Volumen`);
  if (w.notes && !/^Live-Training · \d+ min$/.test(w.notes.trim())) lines.push(`- Notiz: ${short(w.notes)}`);
  return { text: [`**${head}**`, ...lines].join('\n'), activity: act };
}

function swimBlock(s, activities) {
  const act = activityFor(s, 'swim', activities);
  const done = s.reps.filter((r) => r.completed);
  const head = [`${dayLabel(s.date)}, ${formatTime(s.date)}`, s.title, COURSES[s.courseMeters === 50 ? '50m' : '25m'], `${n(completedMeters(s))} m geschwommen (geplant ${n(plannedMeters(s))} m)`,
    isNum(s.sprintMeters) ? `${n(s.sprintMeters)} m Sprint` : '', isNum(s.durationMinutes) ? `${s.durationMinutes} min` : '',
    isNum(s.rpe) ? `Anstrengung ${s.rpe}/10` : '', isNum(s.perceivedFatigue) ? `Ermüdung ${s.perceivedFatigue}/10` : '',
    act ? `WHOOP: Ø ${n(act.averageHeartRate)} / max ${n(act.maxHeartRate)} bpm, Strain ${n(act.strain, 1)}` : ''].filter(Boolean).join(' · ');
  const byInt = groupBy(done, (r) => r.intensity);
  const lines = [];
  const dist = INTENSITY_ORDER.filter((k) => byInt.has(k)).map((k) => `${INTENSITIES[k]} ${n(sum(byInt.get(k).map((r) => r.distanceMeters)))} m`);
  if (dist.length) lines.push(`- Intensitäten: ${dist.join(', ')}`);
  const timed = done.filter((r) => isNum(r.actualSeconds));
  const groups = groupBy(timed, (r) => `${r.distanceMeters} m ${STROKES[r.stroke] || r.stroke} (${INTENSITIES[r.intensity] || r.intensity})`);
  for (const [label, reps] of groups) {
    const target = reps.find((r) => isNum(r.targetSeconds))?.targetSeconds;
    lines.push(`- Zeiten ${label}: ${reps.slice(0, 16).map((r) => fmtSwimTime(r.actualSeconds)).join(' / ')}${isNum(target) ? ` (Ziel ${fmtSwimTime(target)})` : ''}`);
  }
  for (const st of s.starts || []) {
    const parts = [isNum(st.time15Seconds) ? `15 m in ${fmtSwimTime(st.time15Seconds)} s` : '', isNum(st.reactionSeconds) ? `Reaktion ${n(st.reactionSeconds, 2)} s` : '', isNum(st.breakoutMeters) ? `aufgetaucht bei ${n(st.breakoutMeters, 1)} m` : '', isNum(st.dolphinKicks) ? `${st.dolphinKicks} Delfinkicks` : '', st.notes ? `„${st.notes}“` : ''].filter(Boolean);
    lines.push(`- Startsprung ${START_TYPES[st.type] || st.type}, ${STROKES[st.stroke] || st.stroke}: ${parts.join(', ')}`);
  }
  if (s.technique) lines.push(`- Technik: ${short(s.technique)}`);
  if (s.notes) lines.push(`- Notiz: ${short(s.notes)}`);
  return { text: [`**${head}**`, ...lines].join('\n'), activity: act };
}

/** Best estimated 1RM per exercise (working sets only) within a range. */
function bestE1RM(strength, r) {
  const out = new Map();
  for (const w of strength) {
    if (!inRange(w.date, r)) continue;
    for (const s of workingSets(w)) {
      if (!(s.weightKg > 0) || s.reps > 12) continue;
      const v = epley(s.weightKg, s.reps);
      const cur = out.get(s.exercise);
      if (!cur || v > cur.e1rm) out.set(s.exercise, { e1rm: v, set: s });
    }
  }
  return out;
}

/** Instructions to paste once into an AI project ("Projekt-Anweisungen" / "Custom instructions"). */
export function buildProjectInstructions({ goal = '', profile = {}, goals = [], now = new Date() } = {}) {
  const upcoming = goals.filter((g) => toDate(g.competitionDate) >= startOfDay(now)).sort((a, b) => toDate(a.competitionDate) - toDate(b.competitionDate));
  return [
    'Du bist mein persönlicher Performance-Coach (Training, Regeneration, Ernährung). Ich schicke dir jede Woche einen Bericht aus meiner Trainings-App „Performance by JW“. Darin stehen meine Messwerte (u. a. WHOOP), Krafttrainings mit Sätzen, Schwimmeinheiten (inkl. Sprintmeter und Anstrengung 1–10), Ernährung, Körperwerte, mein subjektives Befinden, Gesundheitsstatus, Alltagsfaktoren und Nahrungsergänzung mit Menge. Zusätzlich kann ich dir die vollständigen Rohdaten als JSON schicken – darin steht jede erfasste Zahl.',
    '',
    '## Mein Ziel',
    goal.trim() || '(noch nicht eingetragen – bitte frag mich danach)',
    profile.primarySport ? `Sportart: ${profile.primarySport}${profile.primaryEvent ? `, Hauptdisziplin ${profile.primaryEvent}` : ''}${profile.trainingFocus ? `, Trainingsfokus: ${profile.trainingFocus}` : ''}` : '',
    ...upcoming.slice(0, 3).map((g) => `Wettkampfziel: ${g.competitionName} am ${formatDate(g.competitionDate)} – ${g.event} (${COURSES[g.course] || g.course}) in ${fmtSwimTime(g.targetSeconds)}`),
    '',
    '## Was du mit jedem Wochenbericht machst',
    '1. Kurzfazit der Woche in 3–4 Sätzen, gemessen an meinem Ziel.',
    '2. Trends: Vergleiche mit den Vorwochen (der Bericht enthält den Schnitt der 4 Wochen davor; berücksichtige außerdem frühere Berichte in diesem Chat/Projekt). Nenne, was steigt, fällt oder stagniert – mit Zahlen.',
    '3. Zusammenhänge: z. B. Schlaf/HRV/Recovery ↔ Trainingsleistung, Belastung (Strain, Volumen) ↔ Erholung, Ernährung ↔ Gewicht/Leistung. Kennzeichne sie als Beobachtung, nicht als Beweis.',
    '4. Kraft: Fortschritt pro Übung (bestes geschätztes 1RM, Volumen), Stagnation, Ermüdungszeichen. Aufwärmsätze (W) zählen nicht als Arbeitssätze, F = bis Muskelversagen.',
    '5. Konkreter Plan für die nächste Woche: Training (Umfang/Intensität, ggf. Gewichte/Wiederholungen), Erholung, Ernährung – priorisiert, maximal 5 Punkte.',
    '   - Ausdauer: Empfiehl Minuten pro Woche in den Intensitätsbereichen locker (Z1–2), mittel (Z3) und hart (Z4–5) für aktives Ausdauertraining (Schwimmen + Rad/Ergometer/Laufen, ohne Kraft und Alltagsbewegung) – gesamt und je Sportart, plus pro Einheit (z. B. „Ergo 45 min: 40 min Z2, 5×1 min Z4“).',
    '   - Kraft: konkrete Empfehlungen (Übungen, Sätze × Wdh., % 1RM bzw. kg, RIR) auf Basis meiner Maximalkraftwerte.',
    '6. Nahrungsergänzung & Schlafmittel: Bewerte Einnahme und Menge (Kreatin, Magnesium, Vitamin D3/K2, Ashwagandha, Melatonin) im Zusammenhang mit Schlaf, HRV und Recovery der folgenden Nacht – als Beobachtung, nicht als Beweis. Weise auf Mengen über üblichen Obergrenzen hin.',
    '7. Datenlücken: Was fehlt, damit du mich besser beraten kannst?',
    '',
    '## Regeln',
    '- Nutze nur die Daten aus den Berichten. Erfinde keine Werte; „–“ heißt „nicht erfasst“, nicht null.',
    '- WHOOP-Kalorien sind Schätzungen. Messwerte, Schätzungen und subjektive Angaben getrennt behandeln.',
    '- Keine medizinischen Diagnosen. Bei Warnzeichen (z. B. stark fallende HRV, Schmerzen, Krankheit) rate zu Pause bzw. ärztlicher Abklärung.',
    '- Antworte auf Deutsch, kurz und konkret, mit Überschriften und Stichpunkten.',
    '- Wenn ich dich bitte, meine Gym-Routinen anzupassen, liefere sie zusätzlich als JSON im Format {"program":"…","routines":[{"name":"…","restSeconds":120,"exercises":[{"name":"…","restSeconds":120,"sets":[{"type":"W|A|F","reps":8,"weightKg":60}]}]}]} – das kann ich in der App unter Kraft → Routinen → „Mit KI“ einfügen.',
    '',
    GOALS_UPDATE_INSTRUCTIONS
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

/**
 * Builds the Markdown report. `options.sections` limits which data categories are included.
 * Returns { text, filename, stats } – stats only for the UI preview.
 */
export function buildAIReport(data, { now = new Date(), weeks = 1, goal = '', question = '', sections = AI_COACH_DEFAULTS.sections, profile = {}, targets = null, demo = false } = {}) {
  const sec = { ...AI_COACH_DEFAULTS.sections, ...sections };
  const r = reportRange(now, weeks);
  const days = eachDay({ start: r.start, end: startOfDay(now) });
  const measurements = data.measurements || [];
  const daily = dailyMeasurements(measurements, r);
  const base = dailyMeasurements(measurements, r.baseline);
  const activities = data.activities || [];
  const strength = (data.strength || []).filter((w) => inRange(w.date, r)).sort((a, b) => toDate(a.date) - toDate(b.date));
  const swims = (data.swims || []).filter((s) => !s.planned && inRange(s.date, r)).sort((a, b) => toDate(a.date) - toDate(b.date));
  const meals = (data.meals || []).filter((m) => inRange(m.date, r));
  const wellness = (data.wellness || []).filter((c) => inRange(c.date, r)).sort((a, b) => toDate(a.date) - toDate(b.date));
  const races = (data.races || []).filter((x) => inRange(x.date, r)).sort((a, b) => toDate(a.date) - toDate(b.date));
  const periodActs = activities.filter((a) => inRange(a.start, r)).sort((a, b) => toDate(a.start) - toDate(b.start));
  const mealsByDay = groupBy(meals, (m) => dayKey(m.date));
  const out = [];
  const title = `# Performance-Bericht ${formatDate(r.start)} – ${formatDate(now)} (${r.days} Tage)`;
  out.push(title, '');
  out.push(`Export aus der App „Performance by JW“ am ${formatDate(now)}, ${formatTime(now)} Uhr. „–“ = nicht erfasst (nicht null). Vergleichsbasis = Durchschnitt der 28 Tage davor.`);
  if (demo) out.push('', '> ACHTUNG: Das sind erfundene Demo-Beispieldaten, keine echten Werte.');

  // Goal & context
  out.push('', '## Ziel & Kontext');
  out.push(`- Mein Ziel: ${goal.trim() || '(nicht angegeben)'}`);
  if (profile.primarySport) out.push(`- Sportart: ${profile.primarySport}${profile.primaryEvent ? ` · Hauptdisziplin ${profile.primaryEvent}` : ''}${profile.trainingFocus ? ` · Fokus: ${profile.trainingFocus}` : ''}`);
  const upcoming = (data.goals || []).filter((g) => toDate(g.competitionDate) >= startOfDay(now)).sort((a, b) => toDate(a.competitionDate) - toDate(b.competitionDate));
  if (sec.races) for (const g of upcoming.slice(0, 3)) out.push(`- Wettkampfziel: ${g.competitionName}, ${formatDate(g.competitionDate)} (in ${daysBetween(startOfDay(now), startOfDay(g.competitionDate))} Tagen) – ${g.event}, ${COURSES[g.course] || g.course}, Zielzeit ${fmtSwimTime(g.targetSeconds)}`);
  if (sec.nutrition && targets) out.push(`- Ernährungsziel pro Tag: ${n(targets.calories)} kcal · Protein ${n(targets.proteinGrams)} g · KH ${n(targets.carbohydrateGrams)} g · Fett ${n(targets.fatGrams)} g`);
  if (question.trim()) out.push('', `**Diesmal besonders wichtig:** ${question.trim()}`);

  // Daily overview
  const dailyKinds = DAILY_KINDS.filter((k) => kindAllowed(k, sec) && daily.has(k));
  const head = ['Tag', ...dailyKinds.map((k) => `${MEASUREMENT_KINDS[k].label.replace(" (gesamt)", "")}${MEASUREMENT_KINDS[k].unit ? ` (${MEASUREMENT_KINDS[k].unit})` : ''}`)];
  if (sec.nutrition) head.push('Gegessen (kcal)', 'Protein (g)');
  if (sec.training) head.push('Training');
  const rows = days.map((d) => {
    const k = dayKey(d);
    const row = [dayLabel(d), ...dailyKinds.map((kind) => n(daily.get(kind).get(k), DIGITS[kind] ?? 0))];
    if (sec.nutrition) {
      const dm = mealsByDay.get(k) || [];
      row.push(dm.length ? n(sum(dm.map((m) => m.calories))) : '–', dm.length ? n(sum(dm.map((m) => m.proteinGrams))) : '–');
    }
    if (sec.training) {
      const t = [...strength.filter((w) => dayKey(w.date) === k).map((w) => `Kraft: ${w.trainingDay}`),
        ...swims.filter((s) => dayKey(s.date) === k).map((s) => `Schwimmen ${n(completedMeters(s))} m`),
        ...periodActs.filter((a) => dayKey(a.start) === k && !strength.some((w) => activityFor(w, 'strength', activities)?.id === a.id) && !swims.some((s) => activityFor(s, 'swim', activities)?.id === a.id)).map((a) => `${sportLabel(a.sport)} (WHOOP)`)];
      row.push(t.join(', ') || (k === dayKey(now) ? '– (heute)' : 'Ruhetag'));
    }
    return row;
  });
  if (head.length > 1) out.push('', '## Tagesübersicht', table(head, rows));

  // Averages vs baseline
  const avgRows = [];
  for (const kind of Object.keys(MEASUREMENT_KINDS)) {
    if (!kindAllowed(kind, sec)) continue;
    const cur = [...(daily.get(kind)?.values() || [])]; const prev = [...(base.get(kind)?.values() || [])];
    if (!cur.length && !prev.length) continue;
    const d = DIGITS[kind] ?? 0; const cm = cur.length ? mean(cur) : null; const pm = prev.length ? mean(prev) : null;
    const change = isNum(cm) && isNum(pm) ? cm - pm : null;
    const meta = MEASUREMENT_KINDS[kind];
    avgRows.push([`${meta.label}${meta.unit ? ` (${meta.unit})` : ''}`, n(cm, d), n(pm, d), isNum(change) ? `${change > 0 ? '+' : change < 0 ? '−' : '±'}${fmt(Math.abs(change), d)}` : '–', `${cur.length}/${r.days}`]);
  }
  if (sec.nutrition && meals.length) {
    const perDay = [...mealsByDay.values()].map((dm) => ({ kcal: sum(dm.map((m) => m.calories)), p: sum(dm.map((m) => m.proteinGrams)), c: sum(dm.map((m) => m.carbohydrateGrams)), f: sum(dm.map((m) => m.fatGrams)) }));
    const baseMeals = groupBy((data.meals || []).filter((m) => inRange(m.date, r.baseline)), (m) => dayKey(m.date));
    const bp = [...baseMeals.values()].map((dm) => ({ kcal: sum(dm.map((m) => m.calories)), p: sum(dm.map((m) => m.proteinGrams)), c: sum(dm.map((m) => m.carbohydrateGrams)), f: sum(dm.map((m) => m.fatGrams)) }));
    for (const [key, label] of [['kcal', 'Gegessen (kcal/Tag)'], ['p', 'Protein (g/Tag)'], ['c', 'Kohlenhydrate (g/Tag)'], ['f', 'Fett (g/Tag)']]) {
      const cm = mean(perDay.map((x) => x[key])); const pm = bp.length ? mean(bp.map((x) => x[key])) : null;
      avgRows.push([label, n(cm), n(pm), isNum(pm) ? `${cm - pm > 0 ? '+' : cm - pm < 0 ? '−' : '±'}${fmt(Math.abs(cm - pm))}` : '–', `${perDay.length}/${r.days}`]);
    }
  }
  if (avgRows.length) out.push('', '## Durchschnitt im Zeitraum vs. 4 Wochen davor', table(['Wert', 'Zeitraum Ø', 'Davor Ø', 'Änderung', 'Tage mit Daten'], avgRows));
  if (sec.nutrition) {
    const cur = microSummary(meals, r); const prev = new Map(microSummary(data.meals || [], r.baseline).map((x) => [x.key, x]));
    if (cur.length) {
      const rows = cur.map((x) => { const p = prev.get(x.key); return [`${x.label} (${x.unit}/Tag)`, fmt(x.avg, microDigits(x.avg)), p ? fmt(p.avg, microDigits(p.avg)) : '–', `${fmt(x.min, microDigits(x.min))} – ${fmt(x.max, microDigits(x.max))}`, `${x.days}/${r.days}`]; });
      out.push('', '## Mikronährstoffe und weitere Nährwerte (Apple Health, z. B. aus Yazio)', table(['Nährstoff', 'Zeitraum Ø', 'Davor Ø', 'Spanne', 'Tage mit Daten'], rows),
        '', 'Ø nur über Tage mit Wert. Bitte mit den Referenzwerten für mich vergleichen und sagen, ob etwas dauerhaft zu niedrig oder zu hoch ist.');
    }
  }

  // Training
  const usedActs = new Set();
  if (sec.training) {
    out.push('', '## Training');
    const prevStrength = (data.strength || []).filter((w) => inRange(w.date, r.baseline));
    const ws = strength.flatMap(workingSets); const pws = prevStrength.flatMap(workingSets);
    const prevSwims = (data.swims || []).filter((s) => !s.planned && inRange(s.date, r.baseline));
    const perWeek = (v, d) => v / (d / 7);
    out.push(table(['Kennzahl', 'Zeitraum', 'Ø pro Woche davor'], [
      ['Krafteinheiten', n(strength.length), n(perWeek(prevStrength.length, 28), 1)],
      ['Arbeitssätze', n(ws.length), n(perWeek(pws.length, 28), 1)],
      ['Kraftvolumen (kg)', n(sum(ws.map((s) => s.reps * s.weightKg))), n(perWeek(sum(pws.map((s) => s.reps * s.weightKg)), 28))],
      ['Schwimmeinheiten', n(swims.length), n(perWeek(prevSwims.length, 28), 1)],
      ['Schwimm-Meter', n(sum(swims.map(completedMeters))), n(perWeek(sum(prevSwims.map(completedMeters)), 28))],
      ['davon Sprintmeter', n(sum(swims.map(sessionSprintMeters))), n(perWeek(sum(prevSwims.map(sessionSprintMeters)), 28))],
      ['WHOOP-Workouts', n(periodActs.length), n(perWeek(activities.filter((a) => inRange(a.start, r.baseline)).length, 28), 1)],
      ['WHOOP-Strain Workouts (Summe)', n(sum(periodActs.map((a) => a.strain || 0)), 1), n(perWeek(sum(activities.filter((a) => inRange(a.start, r.baseline)).map((a) => a.strain || 0)), 28), 1)]
    ]));
    if (strength.length) {
      out.push('', '### Krafttraining', 'Format: Gewicht×Wiederholungen; W = Aufwärmsatz, F = bis Muskelversagen, sonst Arbeitssatz.');
      for (const w of strength) { const b = strengthBlock(w, activities); if (b.activity) usedActs.add(b.activity.id); out.push('', b.text); }
      const cur = bestE1RM(data.strength || [], r); const prev = bestE1RM(data.strength || [], r.baseline);
      const exRows = [...cur].sort((a, b) => b[1].e1rm - a[1].e1rm).map(([ex, v]) => {
        const p = prev.get(ex); const exSets = ws.filter((s) => s.exercise === ex);
        return [ex, `${setText(v.set)}`, n(v.e1rm, 1), p ? n(p.e1rm, 1) : '–', p ? `${v.e1rm - p.e1rm >= 0 ? '+' : '−'}${fmt(Math.abs(v.e1rm - p.e1rm), 1)}` : 'neu', n(exSets.length)];
      });
      if (exRows.length) out.push('', '### Fortschritt pro Übung (geschätztes 1RM nach Epley, nur Arbeitssätze ≤ 12 Wdh.)', table(['Übung', 'Bester Satz', '1RM jetzt (kg)', '1RM 4 Wochen davor', 'Änderung', 'Arbeitssätze'], exRows));
    }
    if (swims.length) {
      out.push('', '### Schwimmen');
      for (const s of swims) { const b = swimBlock(s, activities); if (b.activity) usedActs.add(b.activity.id); out.push('', b.text); }
    }
    const other = periodActs.filter((a) => !usedActs.has(a.id));
    if (other.length) {
      out.push('', '### Weitere WHOOP-Workouts (ohne Details in der App)', table(['Tag', 'Sport', 'Dauer', 'Strain', 'Ø HF', 'Max HF', 'kcal'],
        other.map((a) => [`${dayLabel(a.start)}, ${formatTime(a.start)}`, sportLabel(a.sport) + (sportKind(a.sport) === 'strength' ? ' (keine Sätze erfasst)' : ''), `${Math.round((toDate(a.end) - toDate(a.start)) / 60000)} min`, n(a.strain, 1), n(a.averageHeartRate), n(a.maxHeartRate), n(a.kilocalories)])));
    }
    if (!strength.length && !swims.length && !periodActs.length) out.push('', 'Keine Trainingseinheiten erfasst.');
    // Endurance heart-rate zones (swim + bike/ergo/run), compared with the plan's weekly targets.
    const zr = (kind, range) => { const acts = activities.filter((a) => inRange(a.start, range) && (kind === 'endurance' ? ['swim', 'cardio'].includes(sportKind(a.sport)) : sportKind(a.sport) === kind)); const z = acts.reduce((acc, a) => acc.map((v, i) => v + ((a.zoneMinutes || [])[i] || 0)), [0, 0, 0, 0, 0, 0]); const b = bandMinutes(z); return { ...b, z, sessions: acts.length }; };
    const wk = (x) => perWeek(x, 28);
    const zCur = { endurance: zr('endurance', r), swim: zr('swim', r), cardio: zr('cardio', r) }; const zBase = { endurance: zr('endurance', r.baseline), swim: zr('swim', r.baseline), cardio: zr('cardio', r.baseline) };
    if (zCur.endurance.sessions || zBase.endurance.sessions) {
      const pw = planWeekFor(data.plans || [], r.start); const t = pw?.week?.zoneTargets;
      const span = Math.max(1, Math.round((startOfDay(now) - r.start) / 86_400_000 / 7)) || 1;
      out.push('', '### Ausdauer-Zonen (WHOOP, Minuten; Schwimmen + Rad/Ergo/Lauf, ohne Kraft)', table(['', 'Z0', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Locker Z1–2', 'Mittel Z3', 'Hart Z4–5', 'Einheiten'], [
        ['Ausdauer gesamt', ...zCur.endurance.z.map((v) => n(v)), n(zCur.endurance.low), n(zCur.endurance.moderate), n(zCur.endurance.high), n(zCur.endurance.sessions)],
        ['davon Schwimmen', ...zCur.swim.z.map((v) => n(v)), n(zCur.swim.low), n(zCur.swim.moderate), n(zCur.swim.high), n(zCur.swim.sessions)],
        ['davon Rad/Ergo/Lauf', ...zCur.cardio.z.map((v) => n(v)), n(zCur.cardio.low), n(zCur.cardio.moderate), n(zCur.cardio.high), n(zCur.cardio.sessions)],
        ['Ø pro Woche in den 4 Wochen davor', ...zBase.endurance.z.map((v) => n(wk(v))), n(wk(zBase.endurance.low)), n(wk(zBase.endurance.moderate)), n(wk(zBase.endurance.high)), n(wk(zBase.endurance.sessions), 1)],
        ...(t ? [[`Wochenziel aus Plan „${pw.plan.name}“${span > 1 ? ' (1. Woche)' : ''}`, '–', '–', '–', '–', '–', '–', n(t.low), n(t.moderate), n(t.high), '–']] : [])
      ]), '', 'Z0 = unter 50 % der max. HF, zählt nicht zu den Zielen.');
    }
    const pst = (data.plans || []).filter((p) => p.status === 'active').map((p) => periodizationStatus(p, data, now).rows.filter((x) => x.actual && toDate(x.week.endDate) >= r.start && toDate(x.week.startDate) <= r.end)).flat();
    if (pst.some((x) => x.targets)) {
      out.push('', '### Wochenziele der Periodisierung (Ziel / Ist; Wasser voll, Land aerob ab Z2 × 0,8, Land anaerob × 0,4)', table(['Woche', 'Phase', 'Aerob min', 'Anaerob min (Z4–5)', 'Sprintmeter', 'Kraftsätze'],
        pst.map((x) => [`${x.week.weekNumber} ab ${dayLabel(x.week.startDate)}`, x.week.phaseTitle || '', `${n(x.targets?.aerobicMin)} / ${n(x.actual.aerobicMin)}`, `${n(x.targets?.anaerobicMin)} / ${n(x.actual.anaerobicMin)}`, `${n(x.targets?.sprintMeters)} / ${n(x.actual.sprintMeters)}`, `${n(x.targets?.strengthSets)} / ${n(x.actual.strengthSets)}`])));
    }
    const sd = strengthDashboard(data, now, { days: 90 });
    const maxRows = sd.lifts.filter((l) => l.period || l.own || l.all).slice(0, 12).map((l) => [l.label, l.period ? n(l.period.e1rm, 1) : '–', l.all ? n(l.all.e1rm, 1) : '–', l.own ? `${n(l.own.e1rm, 1)} (${dayLabel(l.own.date)})` : '–', isNum(l.rel) ? n(l.rel, 2) : '–']);
    if (maxRows.length) out.push('', '### Maximalkraft (1RM in kg; Training = geschätzt aus Arbeitssätzen, eigener Wert = selbst eingetragen)', table(['Übung', 'Beste 90 Tage', 'Allzeit', 'Eigener Wert', '÷ Körpergewicht'], maxRows));
  }

  // Wellbeing
  if (sec.recovery && wellness.length) {
    out.push('', '## Befinden (tägliche Check-ins, 1–10)', `Skalen: ${WELLNESS_FIELDS.map((f) => `${f.label} (${f.hint})`).join('; ')}.`,
      table(['Tag', ...WELLNESS_FIELDS.map((f) => f.label), 'Gesundheit', 'Notiz'], wellness.map((c) => [dayLabel(c.date), ...WELLNESS_FIELDS.map((f) => n(c[f.key])), [c.illness ? ILLNESS[c.illness]?.label || c.illness : 'gesund', ...(c.complaints || []).map((x) => `${COMPLAINT_REGIONS[x.region] || x.region} ${x.pain}/10`)].join(', '), short(c.notes, 120) || '–'])));
    const yn = (v) => (v === true ? 'ja' : v === false ? 'nein' : '–');
    const suppText = (c) => (!Array.isArray(c.supplements) ? '–' : c.supplements.length ? c.supplements.map((k) => { const d = c.supplementDoses?.[k]; const parts = (SUPPLEMENT_DOSES[k] || []).filter((x) => isNum(d?.[x.c]?.value)).map((x) => `${fmt(d[x.c].value, d[x.c].value % 1 ? 1 : 0)} ${d[x.c].unit}${(SUPPLEMENT_DOSES[k] || []).length > 1 ? ` ${x.label.replace('Vitamin ', '')}` : ''}`); return `${SUPPLEMENTS[k].label}${parts.length ? ` ${parts.join(' + ')}` : ''}${k === 'magnesium' && d?.basis === 'compound' ? ' (ganze Verbindung)' : ''}`; }).join(', ') : 'nichts');
    out.push('', '## Alltag & Nahrungsergänzung (Angaben im Check-in beziehen sich auf den Vortag bzw. Vorabend)',
      table(['Tag', 'Koffein mg', 'Koffein nach 14 Uhr', 'Alkohol', 'Spätes Essen', 'Lernstress', 'Prüfungsphase', 'Schritte', 'Genommen (Menge)'],
        wellness.map((c) => [dayLabel(c.date), n(c.caffeineMg), yn(c.lateCaffeine), n(c.alcoholDrinks), yn(c.lateMeal), n(c.studyStress), yn(c.examPhase), n(c.steps), suppText(c)])));
  }

  // Supplemente-Tagebuch: 30-Tage-Zusammenfassung, unabhängig vom Berichtszeitraum
  if (sec.recovery) {
    const suppRows = intakeSummary(data.supplementIntakes || [], { days: 30, now }).map((x) => {
      const s2 = substanceById(x.id);
      const ev = s2 ? bestEvidence(s2) : null;
      return [x.name, `${x.daysTaken} von 30`, `${fmt(x.total, x.total % 1 ? 1 : 0)} ${x.unit}`, `${fmt(x.perTakenDay, x.perTakenDay % 1 ? 1 : 0)} ${x.unit}`, ev ? `${ev} – ${EVIDENCE_LABELS[ev]}` : '–'];
    });
    if (suppRows.length) out.push('', '## Supplemente-Tagebuch (letzte 30 Tage, eigene Einträge)',
      'Mengen sind die Tagessummen aus dem Tagebuch. Die Spalte Evidenz sagt, wie gut die Wirkung belegt ist – nicht, ob sie bei mir wirkt.',
      table(['Substanz', 'Tage genommen', 'Summe', 'Ø je Einnahmetag', 'Evidenz'], suppRows));
  }

  // Body (non-daily values: all single readings)
  if (sec.body) {
    const bodyRows = measurements.filter((m) => BODY.includes(m.kind) && m.kind !== 'bodyWeight' && inRange(m.measuredAt, r)).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt))
      .map((m) => [dayLabel(m.measuredAt), MEASUREMENT_KINDS[m.kind].label, `${n(m.value, 1)} ${m.unit || MEASUREMENT_KINDS[m.kind].unit}`]);
    if (bodyRows.length) out.push('', '## Körperzusammensetzung', table(['Tag', 'Wert', 'Messung'], bodyRows));
  }

  // Races
  if (sec.races && races.length) {
    out.push('', '## Wettkampf- und Testzeiten', table(['Tag', 'Disziplin', 'Becken', 'Zeit', 'Art', 'Zwischenzeiten'],
      races.map((x) => [dayLabel(x.date), x.event, COURSES[x.course] || x.course, fmtSwimTime(x.timeSeconds), RESULT_TYPES[x.resultType] || x.resultType, (x.splitsSeconds || []).map((s) => fmtSwimTime(s)).join(' / ') || '–'])));
  }

  // Data coverage
  const gaps = [];
  if (sec.recovery && !daily.has('recoveryScore')) gaps.push('keine Recovery-Werte');
  else if (sec.recovery) { const c = daily.get('recoveryScore').size; if (c < r.days) gaps.push(`Recovery an ${r.days - c} Tagen fehlend`); }
  if (sec.nutrition) gaps.push(`Ernährung an ${mealsByDay.size} von ${r.days} Tagen erfasst`);
  if (sec.recovery) gaps.push(`${wellness.length} Check-ins`);
  if (sec.training) { const orphan = periodActs.filter((a) => sportKind(a.sport) === 'strength' && !usedActs.has(a.id)).length; if (orphan) gaps.push(`${orphan} WHOOP-Krafteinheit(en) ohne erfasste Sätze`); }
  out.push('', '## Datenlage', `- ${gaps.join('\n- ')}`);
  out.push('', '---', 'Bitte werte diesen Bericht nach deinen Projekt-Anweisungen aus (Fazit, Trends, Zusammenhänge, Plan für nächste Woche, Datenlücken).');

  const text = out.join('\n');
  return {
    text, range: r,
    filename: `performance-bericht_${dayKey(r.start)}_${dayKey(now)}.txt`,
    stats: { strength: strength.length, swims: swims.length, activities: periodActs.length, measurementDays: new Set([...daily.values()].flatMap((m) => [...m.keys()])).size, mealDays: mealsByDay.size, wellness: wellness.length, chars: text.length }
  };
}

/** Settings that hold athlete data (exported); technical ones (chat, reminders, sync buffers, UI state) are left out. */
export const EXPORT_SETTINGS = ['profile', 'targets', 'supplementDoses', 'supplementAsk', 'manualMaxes', 'qualifications', 'strengthSlots', 'cssTest', 'diagnostics', 'whoopBody', 'exerciseRest', 'aiGoalUpdates'];

/**
 * Complete raw export of the period for an AI: every record of every data collection with all its fields,
 * the athlete settings, all data points (incl. derived ones) with explanations, and plans/goals.
 * Not limited by the report sections – every collected number is included.
 */
export function buildRawExport(data, { now = new Date(), weeks = 1, from = null } = {}) {
  const r = from ? { start: startOfDay(from), end: endOfDay(now) } : reportRange(now, weeks);
  const within = (list, key) => (list || []).filter((x) => inRange(x[key], r));
  const strip = (x) => { const { id, ...rest } = x; return rest; };
  const overlaps = (p) => toDate(p.startDate) <= r.end && toDate(p.endDate) >= r.start;
  const rows = allDataPoints(data, { now }).filter((p) => inRange(p.timestamp, r));
  const used = [...new Set(rows.map((p) => p.parameter))];
  const payload = {
    app: 'Performance by JW', exportedAt: now.toISOString(), from: r.start.toISOString(), to: r.end.toISOString(),
    note: 'Vollständiger Export des Zeitraums: alle Einträge mit allen Feldern. Fehlende Werte = nicht erfasst (nicht 0). Check-in-Angaben zu Koffein, Alkohol, Essen und Nahrungsergänzung beziehen sich auf den Vortag/Vorabend. dataPoints enthält jede Zahl als eigene Zeile (auch berechnete wie TRIMP oder Anstrengung × Dauer) mit Erklärung in catalog.',
    settings: Object.fromEntries(EXPORT_SETTINGS.filter((k) => data.settings?.[k] !== undefined && data.settings?.[k] !== null).map((k) => [k, data.settings[k]])),
    measurements: within(data.measurements, 'measuredAt').map((m) => ({ ...strip(m), label: MEASUREMENT_KINDS[m.kind]?.label || m.kind })),
    checkIns: within(data.wellness, 'date').map(strip),
    swims: within(data.swims, 'date').map((x) => ({ ...strip(x), reps: (x.reps || []).map(strip), starts: (x.starts || []).map(strip) })),
    strength: within(data.strength, 'date').map((w) => ({ ...strip(w), sets: (w.sets || []).map((st) => ({ ...strip(st), setTypeLabel: SET_TYPES[st.setType || 'working']?.label })) })),
    wearableWorkouts: within(data.activities, 'start').map((a) => ({ ...strip(a), sportLabel: sportLabel(a.sport) })),
    meals: within(data.meals, 'date').map(strip),
    raceResults: within(data.races, 'date').map(strip),
    vbt: within(data.vbt, 'measuredAt').map(strip),
    plans: (data.plans || []).filter(overlaps).map(strip),
    goals: (data.goals || []).map(strip),
    routines: (data.routines || []).map(strip),
    catalog: Object.fromEntries(used.map((k) => [k, PARAMETERS[k] ? { ...PARAMETERS[k], category: CATEGORIES[PARAMETERS[k].category] } : { label: k }])),
    dataPoints: rows
  };
  return { json: JSON.stringify(payload, null, 2), filename: `performance-rohdaten_${dayKey(r.start)}_${dayKey(now)}.json` };
}

export function buildReminderICS({ weekday = 0, time = '19:00', url = '', now = new Date() } = {}) {
  const [h, m] = String(time).split(':').map(Number);
  const first = new Date(now); first.setHours(h || 0, m || 0, 0, 0);
  first.setDate(first.getDate() + ((weekday - first.getDay() + 7) % 7));
  if (first < now) first.setDate(first.getDate() + 7);
  const p = (v) => String(v).padStart(2, '0');
  const local = (d) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
  const utc = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const end = new Date(first.getTime() + 15 * 60000);
  const byday = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][weekday];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Performance by JW//Wochenbericht//DE', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:pbjw-wochenbericht-${utc}@performance-by-jw`, `DTSTAMP:${utc}`, `DTSTART:${local(first)}`, `DTEND:${local(end)}`, `RRULE:FREQ=WEEKLY;BYDAY=${byday}`,
    'SUMMARY:Wochenbericht an KI-Coach schicken', `DESCRIPTION:Performance by JW öffnen → KI-Coach → KI-Bericht: Bericht teilen und in deinen KI-Chat einfügen.${url ? `\\n${url}` : ''}`,
    ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Wochenbericht an KI-Coach schicken', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
