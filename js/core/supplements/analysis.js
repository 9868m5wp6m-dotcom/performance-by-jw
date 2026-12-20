// Auswertung der Einnahmen: Tagessummen je Substanz, Nährwerte aus Pulvern und
// Koffein-Tagesmenge ohne Doppelzählung mit dem Check-in.
import { dayKey } from '../dates.js';
import { isNum } from '../util.js';
import { substanceById, unitOf } from './catalog.js';

/** Faktoren in die Referenzeinheit der Substanz (nur innerhalb derselben Größenart). */
const FACTORS = {
  mg: { mg: 1, g: 1000, 'µg': 0.001 },
  g: { g: 1, mg: 0.001, 'µg': 1e-6 },
  'µg': { 'µg': 1, mg: 1000, g: 1e6 },
  'I.E.': { 'I.E.': 1, 'µg': 40 }, // gilt für Vitamin D: 1 µg = 40 I.E.
  ml: { ml: 1 },
  mmol: { mmol: 1 },
  'Stück': { 'Stück': 1 }
};

/** Menge in der Referenzeinheit der Substanz, oder null wenn die Einheiten nicht passen. */
export function inReferenceUnit(substanceId, amount, unit) {
  if (!isNum(amount)) return null;
  const ref = unitOf(substanceId);
  const f = FACTORS[ref]?.[unit];
  return isNum(f) ? amount * f : null;
}

/**
 * Tagessummen: dayKey → Map(substanceId → { amount, unit, count }).
 * `amount` ist in der Referenzeinheit der Substanz.
 */
export function dailyIntakeTotals(intakes) {
  const out = new Map();
  for (const x of intakes || []) {
    const s = substanceById(x.substanceId);
    if (!s) continue;
    const amount = inReferenceUnit(x.substanceId, Number(x.amount), x.unit);
    if (!isNum(amount)) continue;
    const key = dayKey(x.takenAt);
    const day = out.get(key) || new Map();
    const prev = day.get(x.substanceId) || { amount: 0, unit: unitOf(x.substanceId), count: 0 };
    day.set(x.substanceId, { ...prev, amount: prev.amount + amount, count: prev.count + 1 });
    out.set(key, day);
  }
  return out;
}

/** Summe der Nährwerte aller Einnahmen eines Tages (für die Ernährungs-Tagessumme). */
export function intakeNutrition(intakes, key) {
  const sum = { calories: 0, proteinGrams: 0, carbohydrateGrams: 0, fatGrams: 0, entries: 0 };
  for (const x of intakes || []) {
    if (dayKey(x.takenAt) !== key) continue;
    const vals = [x.kcal, x.proteinGrams, x.carbohydrateGrams, x.fatGrams];
    if (!vals.some(isNum)) continue;
    sum.calories += isNum(x.kcal) ? x.kcal : 0;
    sum.proteinGrams += isNum(x.proteinGrams) ? x.proteinGrams : 0;
    sum.carbohydrateGrams += isNum(x.carbohydrateGrams) ? x.carbohydrateGrams : 0;
    sum.fatGrams += isNum(x.fatGrams) ? x.fatGrams : 0;
    sum.entries++;
  }
  return sum.entries ? sum : null;
}

/**
 * Koffein eines Tages in mg. Das Tagebuch hat Vorrang: Wer Koffein einträgt, bekommt die
 * Summe daraus. Nur ohne Eintrag zählt der Wert aus dem Check-in – so wird nichts doppelt gezählt.
 */
export function caffeineForDay(intakes, key, checkInMg = null) {
  const fromLog = dailyIntakeTotals(intakes).get(key)?.get('caffeine');
  if (fromLog && fromLog.amount > 0) return { mg: fromLog.amount, source: 'Tagebuch' };
  return isNum(checkInMg) ? { mg: checkInMg, source: 'Check-in' } : null;
}

/** Substanzen, die überhaupt schon einmal eingetragen wurden (für den Filter „von mir genommen“). */
export const takenSubstanceIds = (intakes) => [...new Set((intakes || []).map((x) => x.substanceId))];

/** Einnahmen eines Tages, nach Uhrzeit sortiert. */
export function intakesOfDay(intakes, key) {
  return (intakes || []).filter((x) => dayKey(x.takenAt) === key)
    .sort((a, b) => new Date(a.takenAt) - new Date(b.takenAt));
}

/**
 * Zusammenfassung der letzten `days` Tage je Substanz – für den KI-Bericht und das Profil.
 * `daysTaken` zählt Tage mit mindestens einer Einnahme.
 */
export function intakeSummary(intakes, { days = 30, now = new Date() } = {}) {
  const from = new Date(now.getTime() - (days - 1) * 86_400_000);
  const perDay = dailyIntakeTotals((intakes || []).filter((x) => new Date(x.takenAt) >= from && new Date(x.takenAt) <= now));
  const acc = new Map();
  for (const day of perDay.values()) {
    for (const [id, v] of day) {
      const prev = acc.get(id) || { id, name: substanceById(id)?.name || id, unit: v.unit, total: 0, daysTaken: 0 };
      acc.set(id, { ...prev, total: prev.total + v.amount, daysTaken: prev.daysTaken + 1 });
    }
  }
  return [...acc.values()]
    .map((x) => ({ ...x, perDay: x.total / days, perTakenDay: x.total / x.daysTaken, days }))
    .sort((a, b) => b.daysTaken - a.daysTaken || a.name.localeCompare(b.name, 'de'));
}
