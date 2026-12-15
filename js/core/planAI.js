// "Plan mit KI": prompt for any AI to create or adapt a periodised plan (phases, weekly zone minutes,
// sessions) and a strict parser that turns the JSON answer back into a training plan of this app.
import { uuid, isNum, fmt, mean, sum } from './util.js';
import { iso, startOfWeek, addDays, toDate, formatDate, dayKey, startOfDay } from './dates.js';
import { validatePlan, PLANNED_KIND, COURSES, makeStrengthSet } from './model.js';
import { PHASE_TITLES } from './analytics/training.js';
import { weeklyZones } from './analytics/zones.js';
import { strengthDashboard } from './analytics/strength.js';
import { fmtSwimTime } from './util.js';

const DAYS = { mo: 0, montag: 0, mon: 0, monday: 0, di: 1, dienstag: 1, tue: 1, tuesday: 1, mi: 2, mittwoch: 2, wed: 2, wednesday: 2, do: 3, donnerstag: 3, thu: 3, thursday: 3, fr: 4, freitag: 4, fri: 4, friday: 4, sa: 5, samstag: 5, sat: 5, saturday: 5, so: 6, sonntag: 6, sun: 6, sunday: 6 };
const KIND_ALIASES = { swimming: 'swimming', swim: 'swimming', schwimmen: 'swimming', strength: 'strength', kraft: 'strength', gym: 'strength', recovery: 'recovery', regeneration: 'recovery', erholung: 'recovery', rest: 'recovery', mobility: 'recovery', cardio: 'cardio', ausdauer: 'cardio', bike: 'cardio', cycling: 'cardio', rad: 'cardio', radfahren: 'cardio', ergometer: 'cardio', ergo: 'cardio', rowing: 'cardio', rudern: 'cardio', run: 'cardio', running: 'cardio', laufen: 'cardio', lauf: 'cardio', endurance: 'cardio' };
const PHASES = Object.keys(PHASE_TITLES);
const fmtMin = (m) => `${Math.round(m)} min`;

/** Compact summary of the last 8 weeks for the prompt. */
export function loadSummary(data, now = new Date()) {
  const zw = weeklyZones(data.activities, { weeks: 9, endingAt: now, kind: 'endurance' }).slice(0, 8);
  const sw = weeklyZones(data.activities, { weeks: 9, endingAt: now, kind: 'swim' }).slice(0, 8);
  const cw = weeklyZones(data.activities, { weeks: 9, endingAt: now, kind: 'cardio' }).slice(0, 8);
  const kw = weeklyZones(data.activities, { weeks: 9, endingAt: now, kind: 'strength' }).slice(0, 8);
  const lines = zw.map((w, i) => {
    const end = addDays(w.weekStart, 7);
    const str = (data.strength || []).filter((x) => toDate(x.date) >= w.weekStart && toDate(x.date) < end);
    const swims = (data.swims || []).filter((x) => !x.planned && toDate(x.date) >= w.weekStart && toDate(x.date) < end);
    const sets = sum(str.map((x) => x.sets.filter((s) => s.completed && s.setType !== 'warmup').length));
    const rec = (data.measurements || []).filter((m) => m.kind === 'recoveryScore' && toDate(m.measuredAt) >= w.weekStart && toDate(m.measuredAt) < end).map((m) => m.value);
    return `- Woche ab ${formatDate(w.weekStart)}: Ausdauer ${w.sessions}× ${fmtMin(w.minutes)} (locker ${fmtMin(w.bands.low)}, mittel ${fmtMin(w.bands.moderate)}, hart ${fmtMin(w.bands.high)}) – davon Schwimmen ${sw[i].sessions}× ${fmtMin(sw[i].minutes)}${swims.length ? ` (${swims.length} dokumentiert)` : ''}, Rad/Ergo/Lauf ${cw[i].sessions}× ${fmtMin(cw[i].minutes)} (hart ${fmtMin(cw[i].bands.high)}); Krafttraining laut WHOOP ${fmtMin(kw[i].minutes)}; Kraft ${str.length}× mit ${sets} Arbeitssätzen; Ø Recovery ${rec.length ? `${fmt(mean(rec))} %` : '–'}`;
  });
  return lines.join('\n');
}

export function buildPlanPrompt(opts, data, now = new Date()) {
  const { mode = 'create', goal = '', startDate = null, weeks = 8, swimDays = '', strengthDays = '', cardioDays = '', sessionMinutes = '', notes = '', plan = null, includeHistory = true } = opts;
  const profile = data.profile || {};
  const goals = (data.goals || []).filter((g) => toDate(g.competitionDate) >= startOfDay(now)).sort((a, b) => toDate(a.competitionDate) - toDate(b.competitionDate));
  const start = startDate ? startOfWeek(startDate) : startOfWeek(addDays(now, 7));
  const out = [];
  out.push(mode === 'adapt' && plan
    ? 'Du bist mein Trainer für Schwimmen, Ausdauer und Kraft. Passe meinen bestehenden Trainingsplan an meine Periodisierung, meinen aktuellen Zustand und meine Ziele an.'
    : 'Du bist mein Trainer für Schwimmen, Ausdauer und Kraft. Erstelle mir einen periodisierten Trainingsplan für Schwimmen, Ausdauertraining an Land (z. B. Rad, Ergometer, Laufen) und Krafttraining.');
  out.push('', '## Ziel & Rahmen');
  out.push(`- Ziel: ${goal.trim() || plan?.primaryGoal || profile.primaryEvent || '(bitte sinnvoll annehmen)'}`);
  if (profile.primarySport) out.push(`- Sportart: ${profile.primarySport}${profile.primaryEvent ? `, Hauptdisziplin ${profile.primaryEvent}` : ''}${profile.trainingFocus ? `, Fokus ${profile.trainingFocus}` : ''}`);
  for (const g of goals.slice(0, 3)) out.push(`- Wettkampf: ${g.competitionName} am ${formatDate(g.competitionDate)} – ${g.event} (${COURSES[g.course] || g.course}), Zielzeit ${fmtSwimTime(g.targetSeconds)}`);
  out.push(`- Planbeginn: Montag ${formatDate(start)}, Dauer ${weeks} Wochen`);
  if (swimDays) out.push(`- Schwimmeinheiten pro Woche: ${swimDays}`);
  if (strengthDays) out.push(`- Krafteinheiten pro Woche: ${strengthDays}`);
  if (cardioDays) out.push(`- Ausdauer an Land (Rad, Ergometer, Laufen …) pro Woche: ${cardioDays}`);
  if (sessionMinutes) out.push(`- Typische Dauer pro Einheit: ${sessionMinutes} min`);
  if (notes.trim()) out.push(`- Hinweise: ${notes.trim()}`);
  if (plan?.weekRhythm?.length) {
    const DN = { 1: 'Mo', 2: 'Di', 3: 'Mi', 4: 'Do', 5: 'Fr', 6: 'Sa', 0: 'So' };
    const sorted = [...plan.weekRhythm].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.time.localeCompare(b.time));
    out.push('', '## Mein Wochenrhythmus', 'Halte dich an diese Tage. Einheiten mit „FEST“ (z. B. Vereinstraining vom Trainer) stehen fest: nicht in sessions aufnehmen und keinen Inhalt planen, aber ihre Belastung bei den Wochenminuten einrechnen.');
    for (const e of sorted) out.push(`- ${DN[e.weekday]} ${e.time}: ${PLANNED_KIND[e.kind]} – ${e.title}${e.focus ? ` (${e.focus})` : ''}${e.plannedDurationMinutes ? `, ca. ${e.plannedDurationMinutes} min` : ''}${e.fixed ? ' · FEST' : ''}`);
  }
  if (mode === 'adapt' && plan) {
    out.push('', '## Bestehender Plan', `Name: ${plan.name} · ${formatDate(plan.startDate)} – ${formatDate(plan.endDate)}${plan.primaryGoal ? ` · Ziel: ${plan.primaryGoal}` : ''}`);
    for (const w of plan.periodization || []) out.push(`- Woche ${w.weekNumber} ab ${formatDate(w.startDate)}: ${w.phaseTitle || PHASE_TITLES[w.phase] || w.phase}, Last ${w.targetLoadPercent} %, ${w.focus || ''}${w.zoneTargets ? ` · Ziel locker ${w.zoneTargets.low} / mittel ${w.zoneTargets.moderate} / hart ${w.zoneTargets.high} min` : ''}`);
    const upcoming = (plan.sessions || []).filter((s) => toDate(s.date) >= startOfDay(now)).sort((a, b) => toDate(a.date) - toDate(b.date)).slice(0, 40);
    if (upcoming.length) { out.push('Geplante Einheiten:'); for (const s of upcoming) out.push(`- ${formatDate(s.date)} ${PLANNED_KIND[s.kind]}: ${s.title}${s.plannedDurationMinutes ? `, ${s.plannedDurationMinutes} min` : ''}${s.plannedMeters ? `, ${s.plannedMeters} m` : ''}${s.targetZone ? `, ${s.targetZone}` : ''}`); }
  }
  if (includeHistory) {
    out.push('', '## Meine letzten 8 Wochen (WHOOP + App)', loadSummary(data, now));
    const sd = strengthDashboard(data, now);
    const figs = sd.keyFigures.filter((f) => sd.figures[f.id]).map((f) => `${f.label} ${fmt(sd.figures[f.id].value, 2)}`);
    if (figs.length) out.push(`Kraftwerte der letzten 90 Tage (geschätztes 1RM ÷ Körpergewicht): ${figs.join(', ')}`);
    const lifts = sd.lifts.filter((l) => l.period || l.own).slice(0, 10).map((l) => `${l.label}: ${l.period ? `${fmt(l.period.e1rm, 1)} kg (90 T)` : ''}${l.all && (!l.period || l.all.e1rm > l.period.e1rm) ? `, Allzeit ${fmt(l.all.e1rm, 1)} kg` : ''}${l.own ? `, eigener Maximalwert ${fmt(l.own.e1rm, 1)} kg` : ''}`.replace(': , ', ': '));
    if (lifts.length) out.push(`Maximalkraft (1RM): ${lifts.join('; ')}${isNum(sd.bodyWeight) ? ` · Körpergewicht ${fmt(sd.bodyWeight, 1)} kg` : ''}`);
    const routines = (data.routines || []).map((r) => r.name);
    if (routines.length) out.push(`Meine Gym-Routinen in der App: ${routines.join(', ')}`);
  }
  out.push('', '## Herzfrequenz-Zonen (WHOOP, % der max. HF)', 'Z1 50–60 % · Z2 60–70 % · Z3 70–80 % · Z4 80–90 % · Z5 90–100 %. „locker“ = Z1–2, „mittel“ = Z3, „hart“ = Z4–5.');
  out.push('', '## Was du lieferst',
    '- Phasen (Grundlagen, Aufbau, wettkampfspezifisch, Taper, Entlastung) passend zu Wettkampfterminen, Entlastungswochen einplanen.',
    '- Pro Woche die Zielminuten in den Intensitätsbereichen (locker/mittel/hart) für AKTIVES AUSDAUERTRAINING (Schwimmen + Rad/Ergometer/Laufen usw.; ohne Krafttraining und ohne Alltagsbewegung) – begründet nach meinem Ziel und der Phase. Zusätzlich die Aufteilung nach Sportart (zoneMinutesBySport).',
    '- Pro Woche einen Kraftschwerpunkt (strengthFocus): z. B. Maximalkraft/Schnellkraft, Intensität in % 1RM, Wiederholungen, RIR, harte Sätze pro Woche je Muskelgruppe – passend zu meinen Maximalkraftwerten.',
    '- Pro Woche die konkreten Einheiten mit Tag, Art, Dauer, ggf. Metern, Zielbereich und Inhalt. Bei jeder Ausdauereinheit (Schwimmen, Rad, Ergometer, Laufen) die Minuten pro Intensitätsbereich (zoneMinutes). Krafteinheiten gern mit dem Namen meiner Routine und Sätzen × Wdh. @ % 1RM in „notes“.',
    '- Steigere die Belastung nicht sprunghaft gegenüber meinen letzten Wochen (Faustregel: höchstens ca. 10–20 % mehr pro Woche).',
    '', 'Antworte AUSSCHLIESSLICH mit einem JSON-Objekt in diesem Format (keine Erklärungen außerhalb, Begründungen in „notes“):',
    '```json',
    JSON.stringify({ name: 'Planname', primaryGoal: 'Ziel', startDate: dayKey(start), notes: 'kurze Begründung der Periodisierung',
      weeks: [{ week: 1, phase: 'foundation|development|specific|taper|recovery', focus: 'Schwerpunkt', loadPercent: 90, zoneMinutes: { low: 360, moderate: 30, high: 30 },
        zoneMinutesBySport: { swimming: { low: 270, moderate: 25, high: 25 }, cardio: { low: 90, moderate: 5, high: 5 } },
        strengthFocus: 'z. B. Maximalkraft: 3–5 Wdh. @ 85–90 % 1RM, RIR 2, ca. 8 harte Sätze Beine / 8 Zug / 6 Druck',
        sessions: [{ day: 'Mo', time: '07:00', kind: 'swimming|cardio|strength|recovery', title: 'Titel, z. B. Rad-Ergometer GA1', durationMinutes: 90, meters: 4000, zone: 'z. B. Z2 + 8×25 Z5', zoneMinutes: { low: 60, moderate: 10, high: 8 }, notes: 'Inhalt', routine: 'Name der Routine (optional)', sets: [{ exercise: 'nur bei strength, z. B. Kreuzheben', sets: 4, reps: 6, weightKg: 135, percent1RM: 70, note: 'optional, z. B. Zusatzgewicht' }] }] }] }, null, 2),
    '```');
  return out.join('\n');
}

function extractJSON(text) {
  const s = String(text || '');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  if (!body || !body.trim().startsWith('{')) throw new Error('In der Antwort wurde kein JSON gefunden. Bitte die komplette Antwort der KI einfügen.');
  try { return JSON.parse(body); } catch { throw new Error('Das JSON in der Antwort ist fehlerhaft. Bitte die KI bitten, nur gültiges JSON zu liefern.'); }
}
const int = (v, lo, hi) => { const n = Math.round(Number(String(v ?? '').replace(',', '.'))); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const zones = (z) => (z && typeof z === 'object' ? { low: int(z.low, 0, 3000) ?? 0, moderate: int(z.moderate, 0, 3000) ?? 0, high: int(z.high, 0, 3000) ?? 0 } : null);

/** "Wasser 1" + "Technik" → "Wasser 1 – Technik"; a part already in the title is not added again (re-imports). */
export function mergeTitle(kept, fresh) {
  const parts = [...new Set(`${kept || ''} – ${fresh || ''}`.split(' – ').map((x) => x.trim()).filter(Boolean))];
  return parts.join(' – ').slice(0, 120);
}

/** Planned strength targets: [{ exercise, sets, reps, weightKg, percent1RM?, note? }] → one planned working set per set. */
function planSets(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list.slice(0, 20)) {
    const exercise = String(x?.exercise || '').trim().slice(0, 80);
    const n = int(x?.sets, 1, 10); const reps = int(x?.reps, 1, 50);
    if (!exercise || !n || !reps) continue;
    const w = Number(x.weightKg); const pct = int(x.percent1RM, 30, 110);
    const note = x.note ? String(x.note).slice(0, 40) : null;
    for (let i = 1; i <= n && out.length < 60; i++) {
      out.push({ ...makeStrengthSet({ exercise, setNumber: i, reps, weightKg: Number.isFinite(w) && w >= 0 && w <= 500 ? Math.round(w * 2) / 2 : 0, setType: 'working' }), ...(pct ? { percent1RM: pct } : {}), ...(note ? { loadNote: note } : {}) });
    }
  }
  return out;
}

/** Parses the AI answer into a plan. `base` (existing plan) keeps id/status and past sessions. */
export function parsePlanAnswer(text, { base = null, fallbackStart = null, now = new Date() } = {}) {
  const j = extractJSON(text);
  const weeks = Array.isArray(j.weeks) ? j.weeks : [];
  if (!weeks.length) throw new Error('Die Antwort enthält keine Wochen („weeks“).');
  const warnings = [];
  const startRaw = j.startDate && !Number.isNaN(new Date(j.startDate).getTime()) ? new Date(`${String(j.startDate).slice(0, 10)}T00:00:00`) : fallbackStart || addDays(startOfWeek(now), 7);
  const start = startOfWeek(startRaw);
  const periodization = []; const sessions = [];
  weeks.forEach((w, i) => {
    const ws = addDays(start, 7 * i);
    const phase = PHASES.includes(w.phase) ? w.phase : 'development';
    if (!PHASES.includes(w.phase)) warnings.push(`Woche ${i + 1}: unbekannte Phase „${w.phase}“ → Aufbau.`);
    periodization.push({ weekNumber: i + 1, startDate: iso(ws), endDate: iso(addDays(ws, 6)), phase, phaseTitle: PHASE_TITLES[phase], focus: String(w.focus || '').slice(0, 200),
      targetLoadPercent: int(w.loadPercent, 20, 200) ?? 100, isRecoveryWeek: phase === 'recovery', zoneTargets: zones(w.zoneMinutes),
      zoneTargetsBySport: w.zoneMinutesBySport && typeof w.zoneMinutesBySport === 'object' ? { swimming: zones(w.zoneMinutesBySport.swimming || w.zoneMinutesBySport.swim), cardio: zones(w.zoneMinutesBySport.cardio) } : null,
      strengthFocus: w.strengthFocus ? String(w.strengthFocus).slice(0, 300) : '',
      ...(w.strengthSets != null && w.strengthSets !== '' && int(w.strengthSets, 0, 500) !== null ? { targets: { aerobicMin: null, anaerobicMin: null, sprintMeters: null, strengthSets: int(w.strengthSets, 0, 500) } } : {}) });
    for (const s of Array.isArray(w.sessions) ? w.sessions : []) {
      const kind = KIND_ALIASES[String(s.kind || '').toLowerCase()];
      if (!kind) { warnings.push(`Woche ${i + 1}: Einheit „${s.title || '?'}“ ohne gültige Art übersprungen.`); continue; }
      const d = DAYS[String(s.day || '').toLowerCase().replace(/\.$/, '')];
      const [hh, mm] = String(s.time || (kind === 'swimming' ? '07:00' : '17:00')).split(':').map(Number);
      const date = addDays(ws, isNum(d) ? d : 0); date.setHours(Number.isFinite(hh) ? hh : 17, Number.isFinite(mm) ? mm : 0, 0, 0);
      const notes = [s.notes, s.routine ? `Routine: ${s.routine}` : ''].filter(Boolean).join(' · ');
      sessions.push({ id: uuid(), date: iso(date), kind, title: String(s.title || PLANNED_KIND[kind]).slice(0, 120), focus: String(s.zone || '').slice(0, 120),
        plannedMeters: kind === 'swimming' ? int(s.meters, 0, 30000) ?? 0 : 0, plannedDurationMinutes: int(s.durationMinutes, 1, 600),
        swimReps: [], strengthSets: kind === 'strength' ? planSets(s.sets) : [], notes: notes.slice(0, 1000), status: 'scheduled', targetZone: String(s.zone || '').slice(0, 120), zoneTargets: zones(s.zoneMinutes), routineName: s.routine ? String(s.routine).slice(0, 80) : null });
    }
  });
  const end = addDays(start, 7 * weeks.length - 1);
  const today = startOfDay(now);
  let plan;
  if (base) {
    // Past sessions and fixed ones (club training, not planned by the athlete) stay; the AI must not plan over them.
    // Today's finished sessions stay too. A suggestion for a day+kind that already holds a fixed or
    // finished session does not add a second one: its targets (duration, metres, zones, content) are
    // written into the existing session, which keeps its own title prefix, status and fixed flag.
    const done = (s) => s.status !== 'scheduled' && dayKey(s.date) === dayKey(today);
    const keep = (base.sessions || []).filter((s) => toDate(s.date) < today || (s.fixed && s.status === 'scheduled') || done(s)).map((s) => ({ ...s }));
    const slot = new Map(keep.filter((s) => toDate(s.date) >= today && (s.fixed || done(s))).map((s) => [`${dayKey(s.date)}|${s.kind}`, s]));
    let merged = 0;
    const fresh = sessions.filter((s) => {
      if (toDate(s.date) < today) return false;
      const k = slot.get(`${dayKey(s.date)}|${s.kind}`);
      if (!k) return true;
      if (k.status === 'scheduled') {
        // A rhythm slot keeps only its own name ("Kraft 1"); an earlier plan's part is replaced, not stacked.
        Object.assign(k, { title: mergeTitle(k.origin === 'rhythm' ? String(k.title || '').split(' – ')[0] : k.title, s.title), plannedMeters: s.plannedMeters || k.plannedMeters || 0,
          plannedDurationMinutes: s.plannedDurationMinutes ?? k.plannedDurationMinutes ?? null, targetZone: s.targetZone || k.targetZone || '', focus: s.focus || k.focus || '',
          zoneTargets: s.zoneTargets || k.zoneTargets || null, notes: s.notes || k.notes || '', strengthSets: s.strengthSets?.length ? s.strengthSets : k.strengthSets || [], routineName: s.routineName || k.routineName || null, edited: true });
        merged++;
      }
      slot.delete(`${dayKey(s.date)}|${s.kind}`);
      return false;
    });
    const pStart = new Date(Math.min(toDate(base.startDate).getTime(), start.getTime()));
    const pEnd = new Date(Math.max(toDate(base.endDate).getTime(), end.getTime()));
    const keepWeeks = (base.periodization || []).filter((w) => toDate(w.endDate) < start);
    plan = { ...base, name: String(j.name || base.name).slice(0, 120), primaryGoal: String(j.primaryGoal || base.primaryGoal || '').slice(0, 200), startDate: iso(startOfDay(pStart)), endDate: iso(pEnd),
      sessions: [...keep, ...fresh], periodization: [...keepWeeks, ...periodization].map((w, i) => ({ ...w, weekNumber: i + 1 })), notes: j.notes ? String(j.notes).slice(0, 2000) : base.notes, source: 'ai', updatedAt: iso(now) };
    const past = sessions.filter((s) => toDate(s.date) < today).length;
    if (past) warnings.push(`${past} Einheiten lagen in der Vergangenheit und wurden nicht übernommen.`);
    if (merged) warnings.push(`${merged} feste Einheiten (z. B. Verein) bekommen die Zielwerte des Vorschlags, ohne doppelt eingetragen zu werden.`);
  } else {
    plan = { id: uuid(), name: String(j.name || 'Plan von KI').slice(0, 120), primaryGoal: String(j.primaryGoal || '').slice(0, 200), startDate: iso(start), endDate: iso(end), status: 'draft',
      weeklyFocus: [], sessions, notes: String(j.notes || '').slice(0, 2000), periodization, source: 'ai', createdAt: iso(now) };
  }
  validatePlan(plan);
  return { plan, warnings, weeks: periodization.length, sessions: sessions.length };
}
