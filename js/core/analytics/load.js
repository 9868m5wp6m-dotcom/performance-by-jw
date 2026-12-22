// Training load & recovery markers from WHOOP data, with established, transparent formulas:
// - Edwards TRIMP (1993): minutes in HR zone × zone weight (50–60 % = 1 … 90–100 % = 5). WHOOP's
//   zones 1–5 use exactly these %HRmax bands, so TRIMP is computed directly from them.
// - Acute (7 d) vs chronic (28 d) load ratio; 0.8–1.3 often cited as "sweet spot" (debated).
// - Foster (1998): monotony = mean / SD of daily load over 7 days (> 2 = little variation),
//   strain = weekly load × monotony.
// - HRV (Plews et al., AIS best-practice): 7-day rolling mean of ln(RMSSD) compared with a
//   normal range from the last 60 days (± 0.5 SD = smallest worthwhile change); CV of the last
//   7 days shows how unstable HRV is.
import { mean, isNum, sum } from '../util.js';
import { addDays, toDate, dayKey, startOfDay, eachDay } from '../dates.js';

const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1)); };

export const trimpOf = (a) => (a.zoneMinutes || []).reduce((acc, v, i) => acc + (i >= 1 && i <= 5 && isNum(v) ? v * i : 0), 0);

/** Daily TRIMP for the last `days` days (oldest first). */
export function dailyLoad(activities, { days = 28, now = new Date() } = {}) {
  const end = startOfDay(now); const start = addDays(end, -(days - 1));
  const map = new Map(eachDay({ start, end }).map((d) => [dayKey(d), 0]));
  for (const a of activities || []) { const k = dayKey(a.start); if (map.has(k)) map.set(k, map.get(k) + trimpOf(a)); }
  return [...map].map(([day, load]) => ({ day, load }));
}

/**
 * Acute/chronic load, ratio, monotony & strain.
 * Die Schwellen 0,8 / 1,3 / 1,5 sind Faustregeln. Belegt ist nur, dass die Verletzungshäufigkeit im
 * Bereich 0,8–1,3 am niedrigsten liegt (Qin u. a. 2025, BMC Sports Sci Med Rehabil,
 * PMID 41029871, doi:10.1186/s13102-025-01332-x). Dieselbe Arbeit und eine Meta-Analyse von 2026
 * warnen davor, daraus eine Vorhersage abzuleiten – der Zusammenhang ist klein bis mäßig. Die App
 * nutzt die Werte darum als Hinweis auf einen Sprung in der Belastung, nicht als Risikoaussage.
 */
export function loadSummary(activities, now = new Date()) {
  const d28 = dailyLoad(activities, { days: 28, now });
  const last7 = d28.slice(-7).map((x) => x.load);
  const acute = sum(last7); const chronic = sum(d28.map((x) => x.load)) / 4;
  const ratio = chronic > 0 ? acute / chronic : null;
  const s = sd(last7); const monotony = s && s > 0 ? mean(last7) / s : null;
  const strain = isNum(monotony) ? acute * monotony : null;
  const enough = d28.filter((x) => x.load > 0).length >= 6;
  let verdict = 'Zu wenig Daten (mind. 6 Trainingstage in 4 Wochen).';
  if (enough && isNum(ratio)) verdict = ratio > 1.5 ? 'Deutlich mehr als gewohnt – Sprung reduzieren, auf Erholung achten.' : ratio > 1.3 ? 'Mehr als gewohnt – ok für kurze Zeit, nicht mehrere Wochen in Folge.' : ratio < 0.8 ? 'Weniger als gewohnt (Entlastung/Taper – oder Trainingsausfall).' : 'Im gewohnten Bereich.';
  return { daily: d28, acute, chronic, ratio, monotony, strain, enough, verdict };
}

/** HRV relative to the athlete's own normal range (needs ≥ 14 days in the last 60). */
export function hrvStatus(measurements, now = new Date()) {
  const end = startOfDay(addDays(now, 1)); const start = addDays(end, -60);
  const byDay = new Map();
  for (const m of measurements || []) if (m.kind === 'hrv' && isNum(m.value) && m.value > 0 && toDate(m.measuredAt) >= start && toDate(m.measuredAt) < end) byDay.set(dayKey(m.measuredAt), Math.log(m.value));
  const days = [...byDay].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (days.length < 14) return { enough: false, days: days.length };
  const vals = days.map((x) => x[1]);
  const base = mean(vals); const s = sd(vals);
  const last7days = days.filter(([k]) => k > dayKey(addDays(now, -7)));
  const last7 = last7days.map((x) => x[1]);
  if (last7.length < 3) return { enough: false, days: days.length };
  const roll = mean(last7);
  const swc = 0.5 * s;
  // Der Normalbereich wird bewusst logarithmisch gerechnet (HRV streut nach oben stärker als nach
  // unten). Die angezeigte Schwankung in Prozent muss dagegen aus den echten Millisekunden kommen:
  // Aus den logarithmierten Werten käme eine Zahl heraus, die rund viermal zu klein ist, und die
  // Schwelle von 10 % wäre nie erreichbar.
  const raw7 = last7days.map((x) => Math.exp(x[1]));
  const cv = (sd(raw7) / mean(raw7)) * 100;
  const status = roll < base - swc ? 'below' : roll > base + swc ? 'above' : 'normal';
  return { enough: true, days: days.length, rolling: Math.exp(roll), baseline: Math.exp(base), low: Math.exp(base - swc), high: Math.exp(base + swc), cv, status,
    label: { below: 'unter deinem Normalbereich', normal: 'im Normalbereich', above: 'über deinem Normalbereich' }[status] };
}
