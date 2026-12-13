// Start (dive) tracking: time to 15 m, reaction, breakout distance and dolphin kicks per start type.
// Only starts with the same type are compared – a track start and a backstroke start are different skills.
import { isNum, mean } from '../util.js';
import { toDate, addDays } from '../dates.js';
import { START_TYPES } from '../model.js';

/** All starts from completed sessions, newest first: [{ ...start, date, sessionId, title }]. */
export function allStarts(swims) {
  return (swims || []).filter((s) => !s.planned && Array.isArray(s.starts))
    .flatMap((s) => s.starts.map((st) => ({ ...st, date: s.date, sessionId: s.id, title: s.title })))
    .sort((a, b) => toDate(b.date) - toDate(a.date));
}

/**
 * Summary per start type: count, best and recent 15-m time (mean of the last 5 timed starts),
 * the 5 before that for comparison, means of reaction/breakout/kicks, and a per-session best for charts.
 */
export function startSummary(swims, { now = new Date(), days = 365 } = {}) {
  const since = addDays(now, -days);
  const list = allStarts(swims).filter((s) => toDate(s.date) >= since && toDate(s.date) <= now);
  const types = Object.keys(START_TYPES).filter((t) => list.some((s) => s.type === t));
  const byType = types.map((type) => {
    const all = list.filter((s) => s.type === type);
    const timed = all.filter((s) => isNum(s.time15Seconds));
    const recent = timed.slice(0, 5); const before = timed.slice(5, 10);
    const best = timed.reduce((b, s) => (!b || s.time15Seconds < b.time15Seconds ? s : b), null);
    const perSession = new Map();
    for (const s of timed) {
      const cur = perSession.get(s.sessionId);
      if (!cur || s.time15Seconds < cur.y) perSession.set(s.sessionId, { x: s.date, y: s.time15Seconds });
    }
    const avg = (k) => { const v = all.map((s) => s[k]).filter(isNum); return v.length ? mean(v) : null; };
    return {
      type, label: START_TYPES[type], count: all.length, timedCount: timed.length,
      best, recentMean: recent.length ? mean(recent.map((s) => s.time15Seconds)) : null,
      previousMean: before.length ? mean(before.map((s) => s.time15Seconds)) : null,
      reaction: avg('reactionSeconds'), breakout: avg('breakoutMeters'), kicks: avg('dolphinKicks'),
      series: [...perSession.values()].sort((a, b) => toDate(a.x) - toDate(b.x))
    };
  });
  return { count: list.length, sessions: new Set(list.map((s) => s.sessionId)).size, byType, latest: list.slice(0, 10) };
}
