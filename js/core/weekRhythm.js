// Weekly rhythm of a season plan: per weekday which sessions happen (incl. fixed club sessions the athlete does
// not plan). Applying it fills every week of the plan with planned sessions. Pure functions.
import { validateRhythmEntry } from './model.js';
export { validateRhythmEntry };
import { startOfDay, endOfDay, addDays, toDate, iso, dayKey } from './dates.js';
import { uuid } from './util.js';

/** Monday first, as shown in the app. Values are JS getDay() numbers. */
export const WEEKDAYS_MO = [[1, 'Montag'], [2, 'Dienstag'], [3, 'Mittwoch'], [4, 'Donnerstag'], [5, 'Freitag'], [6, 'Samstag'], [0, 'Sonntag']];
export const WEEKDAY_SHORT = { 1: 'Mo', 2: 'Di', 3: 'Mi', 4: 'Do', 5: 'Fr', 6: 'Sa', 0: 'So' };

export const sortRhythm = (list) => [...(list || [])].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.time.localeCompare(b.time));

function sessionFrom(entry, day) {
  const [h, m] = entry.time.split(':').map(Number);
  const d = new Date(day); d.setHours(h, m, 0, 0);
  return {
    id: uuid(), date: iso(d), kind: entry.kind, title: entry.title, focus: entry.focus || '', plannedMeters: entry.kind === 'swimming' ? entry.plannedMeters || 0 : 0,
    plannedDurationMinutes: entry.plannedDurationMinutes ?? null, swimReps: [], strengthSets: [], notes: entry.notes || '', status: 'scheduled',
    targetZone: entry.targetZone || '', routineName: entry.kind === 'strength' ? entry.routineName || null : null, fixed: Boolean(entry.fixed), origin: 'rhythm', rhythmId: entry.id
  };
}

/**
 * Fills the plan from `from` (default today) to its end with the rhythm.
 * mode 'rhythm': only earlier rhythm sessions that were not edited by hand are replaced.
 * mode 'all': every still-planned session from `from` on is replaced (e.g. the AI plan's sessions).
 * Completed/skipped sessions and everything before `from` always stay.
 */
export function applyRhythm(plan, { from = new Date(), mode = 'rhythm' } = {}) {
  const start = startOfDay(new Date(Math.max(toDate(from).getTime(), toDate(plan.startDate).getTime())));
  const end = endOfDay(plan.endDate);
  const rhythm = plan.weekRhythm || [];
  const replaceable = (s) => s.status === 'scheduled' && toDate(s.date) >= start && (mode === 'all' || (s.origin === 'rhythm' && !s.edited));
  const kept = plan.sessions.filter((s) => !replaceable(s));
  const taken = new Set(kept.filter((s) => s.rhythmId).map((s) => `${s.rhythmId}|${dayKey(s.date)}`));
  const added = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    for (const e of rhythm) if (e.weekday === day.getDay() && !taken.has(`${e.id}|${dayKey(day)}`)) added.push(sessionFrom(e, day));
  }
  const removed = plan.sessions.length - kept.length;
  return { plan: { ...plan, sessions: [...kept, ...added].sort((a, b) => toDate(a.date) - toDate(b.date)) }, added: added.length, removed };
}
