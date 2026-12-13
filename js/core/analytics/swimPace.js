// Critical Swim Speed (CSS) from a 400 m and a 200 m time trial (Wakayoshi et al. 1992/1993;
// widely used in coaching): CSS = 200 m / (t400 − t200). CSS approximates the swimming speed
// at the lactate threshold, so pace zones per 100 m can be derived from it. Orientation values.
import { isNum } from '../util.js';
import { toDate } from '../dates.js';

export function cssFrom(t200, t400) {
  if (!isNum(t200) || !isNum(t400) || t200 <= 0 || t400 <= t200 * 1.6 || t400 >= t200 * 2.6) return null;
  const speed = 200 / (t400 - t200);
  return { speed, pace100: 100 / speed };
}

/** Pace bands in seconds per 100 m (min = faster end, max = slower end). */
export function paceZones(pace100) {
  if (!isNum(pace100)) return [];
  return [
    { name: 'Locker / Technik', band: 'low', min: pace100 + 10, max: pace100 + 15, use: 'Einschwimmen, Technik, Erholung' },
    { name: 'Grundlage', band: 'low', min: pace100 + 5, max: pace100 + 10, use: 'Lange Serien, aerobe Basis' },
    { name: 'Schwelle (CSS)', band: 'moderate', min: pace100 - 2, max: pace100 + 2, use: 'z. B. 10×100 m, 15–20 s Pause' },
    { name: 'VO2max', band: 'high', min: pace100 - 6, max: pace100 - 3, use: 'z. B. 8×50 m / 6×100 m, lange Pausen' },
    { name: 'Sprint / Wettkampf', band: 'high', min: null, max: pace100 - 6, use: 'Maximal: 12,5–50 m, volle Erholung' }
  ];
}

/** Finds a 200 m and 400 m freestyle time (race or test) from the last 12 months as a suggestion. */
export function cssFromRaces(races, now = new Date()) {
  const recent = (races || []).filter((r) => toDate(r.date) >= new Date(now.getTime() - 365 * 86_400_000) && /freistil|kraul|free/i.test(r.event));
  const best = (d) => recent.filter((r) => new RegExp(`^\\s*${d}\\s*m?\\b`, 'i').test(r.event)).sort((a, b) => a.timeSeconds - b.timeSeconds)[0] || null;
  const r200 = best(200); const r400 = best(400);
  return r200 && r400 ? { t200: r200.timeSeconds, t400: r400.timeSeconds, r200, r400 } : null;
}
