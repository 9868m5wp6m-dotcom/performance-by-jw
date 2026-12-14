// How far the preparation for the next competition has come (for the goal card on Home). Pure function.
import { toDate, startOfDay, daysBetween, addDays } from '../dates.js';

const DEFAULT_PREP_DAYS = 84;

/**
 * Start = the plan that ends on/after the competition and starts before it (season/annual plan),
 * otherwise when the goal was created, otherwise 12 weeks before. Returns percent 0–100 and the day counts.
 */
export function preparationProgress(goal, plans = [], now = new Date()) {
  const comp = startOfDay(goal.competitionDate);
  const plan = (plans || [])
    .filter((p) => p.status !== 'archived' && toDate(p.startDate) <= comp && toDate(p.endDate) >= addDays(comp, -7) && toDate(p.startDate) <= now)
    .sort((a, b) => toDate(b.startDate) - toDate(a.startDate))[0] || null;
  let start = plan ? startOfDay(plan.startDate) : goal.createdAt ? startOfDay(goal.createdAt) : addDays(comp, -DEFAULT_PREP_DAYS);
  if (start >= comp) start = addDays(comp, -DEFAULT_PREP_DAYS);
  const total = Math.max(1, daysBetween(start, comp));
  const done = Math.min(total, Math.max(0, daysBetween(start, now)));
  return { start, total, done, percent: Math.round((done / total) * 100), source: plan ? 'plan' : goal.createdAt ? 'goal' : 'default', planName: plan?.name || null };
}
