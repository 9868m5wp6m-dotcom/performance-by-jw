// Apple Health values (via an iOS Shortcut) → daily nutrition totals and body weight.
// The Shortcut writes one line per Health sample: "Typ;Datum;Wert;Einheit" (tab or ";" separated;
// value and unit may also be one field like "35,5 g"). Type names may be German or English, as the
// Shortcut prints them (e.g. "Protein", "Nahrungsenergie", "Gewicht") or short keys ("kcal", "protein").
// Pure functions so the parser can be unit-tested in Node.
import { fold, uuid } from '../util.js';
import { iso, dayKey } from '../dates.js';
import { findDate } from './text.js';

export const HEALTH_ORIGIN = 'appleHealth';
const LB = 0.45359237;
const num = (s) => Number(String(s).replace(/\s/g, '').replace(',', '.'));

/** Which quantity a line describes: energy | protein | carbs | fat | fiber | weight | null. */
export function classify(label, unit) {
  const l = fold(label);
  const u = fold(unit).replace(/\./g, '');
  if (/aktiv|active|ruhe|resting|basal|verbrann|burn|schritt|step|herz|heart/.test(l)) return null;
  if (/mager|lean|fettfrei|fat ?free|korperfett|body ?fat|bmi/.test(l)) return null;
  if (/protein|eiwei(ss|ß)/.test(l)) return 'protein';
  if (/kohlenhydrat|carb/.test(l)) return 'carbs';
  if (/ballast|fiber|fibre/.test(l)) return 'fiber';
  if (/zucker|sugar|gesattigt|saturated|einfach|mehrfach|mono|poly|cholester|natrium|sodium|koffein|caffeine|wasser|water/.test(l)) return null;
  if (/fett|\bfat\b|fat total|total fat/.test(l)) return 'fat';
  if (/gewicht|weight|body ?mass|korpermasse/.test(l)) return 'weight';
  if (/energie|energy|kalorie|calorie|kcal|kj/.test(l)) return 'energy';
  // Bare key or unknown label: decide by unit.
  if (/^(kcal|kj|cal|kalorien)$/.test(u)) return 'energy';
  if (/^(kg|lb|lbs|pfund)$/.test(u)) return 'weight';
  return null;
}

/** Converts a value to kcal / g / kg; returns NaN when the unit does not fit the quantity. */
function convert(kind, value, unit) {
  const u = fold(unit).replace(/\./g, '').trim();
  if (kind === 'energy') {
    if (!u || /^(kcal|cal|kalorien|kilokalorien)$/.test(u)) return value;
    if (/^kj$/.test(u)) return value / 4.184;
    return NaN;
  }
  if (kind === 'weight') {
    if (!u || u === 'kg') return value;
    if (/^(lb|lbs|pfund)$/.test(u)) return value * LB;
    if (u === 'g') return value / 1000;
    return NaN;
  }
  if (!u || u === 'g') return value;
  if (u === 'mg') return value / 1000;
  return NaN;
}

/** Splits "35,5 g" / "35.5" / "1.234,5 kcal" into number and unit. */
function valueAndUnit(field, unitField = '') {
  const m = String(field).trim().match(/^([-+]?[\d.,\s]*\d)\s*([A-Za-zÄÖÜäöü.]*)$/);
  if (!m) return null;
  let raw = m[1].replace(/\s/g, '');
  // German thousands separators: "2.140" / "1.234,5" → 2140 / 1234.5
  if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) raw = raw.replace(/\./g, '');
  return { value: num(raw), unit: (unitField || m[2] || '').trim() };
}

/** Parses the Shortcut text. Returns per-day nutrition sums, weight readings and a short report. */
export function parseHealthExport(text) {
  const days = new Map();
  const weights = [];
  const report = { lines: 0, used: 0, ignored: 0, problems: [] };
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    report.lines++;
    const parts = line.split(/\t|;/).map((p) => p.trim());
    if (parts.length < 3) { report.ignored++; if (report.problems.length < 5) report.problems.push(`Unbekanntes Format: „${line.slice(0, 60)}“`); continue; }
    const [label, dateText, valueText, unitText = ''] = parts;
    const date = findDate(dateText);
    const vu = valueAndUnit(valueText, unitText);
    const kind = vu ? classify(label, vu.unit) : null;
    if (!date || !vu || !Number.isFinite(vu.value) || !kind) {
      report.ignored++;
      if (report.problems.length < 5) report.problems.push(!date ? `Datum nicht erkannt: „${dateText}“` : !kind ? `Typ nicht erkannt: „${label}“` : `Wert nicht erkannt: „${valueText}“`);
      continue;
    }
    const value = convert(kind, vu.value, vu.unit);
    if (!Number.isFinite(value) || value < 0) { report.ignored++; continue; }
    report.used++;
    if (kind === 'weight') { if (value > 20 && value < 400) weights.push({ at: date, kg: Math.round(value * 10) / 10 }); continue; }
    const key = dayKey(date);
    const d = days.get(key) || { day: key, energy: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, has: new Set() };
    d[kind] += value; d.has.add(kind);
    days.set(key, d);
  }
  const nutrition = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
  return { nutrition, weights: weights.sort((a, b) => a.at - b.at), report };
}

const round1 = (v) => Math.round(v * 10) / 10;

/** One meal record per day ("Tagessumme Apple Health"), so the nutrition page and analytics work unchanged. */
export function dayTotalMeal(d) {
  const [y, m, dd] = d.day.split('-').map(Number);
  const missing = ['protein', 'carbs', 'fat'].filter((k) => !d.has.has(k));
  return {
    id: `ah-meal-${d.day}`, date: iso(new Date(y, m - 1, dd, 20, 0)), mealType: 'Abendessen',
    name: `Tagessumme Apple Health${missing.length ? ` (ohne ${missing.map((k) => ({ protein: 'Protein', carbs: 'KH', fat: 'Fett' })[k]).join(', ')})` : ''}`,
    calories: Math.round(d.energy), proteinGrams: round1(d.protein), carbohydrateGrams: round1(d.carbs), fatGrams: round1(d.fat),
    fiberGrams: d.has.has('fiber') ? round1(d.fiber) : null, origin: HEALTH_ORIGIN, externalID: `ah-nutrition-${d.day}`, dayTotal: true
  };
}

/**
 * Decides what to write. Rules:
 * - A day needs energy and protein; otherwise it is skipped (incomplete).
 * - A day total replaces the previous Apple-Health total of that day (values grow during the day).
 * - The oldest day of a multi-day export is usually cut off ("last 7 days" starts mid-day): it is only
 *   written if that day has no total yet.
 * - Weight readings are de-duplicated by timestamp; readings within 2 min of an existing one are skipped.
 */
export function planHealthImport(parsed, existing) {
  const meals = []; const measurements = []; const skipped = [];
  const prevMeals = new Map((existing.meals || []).filter((m) => m.origin === HEALTH_ORIGIN && m.externalID).map((m) => [m.externalID, m]));
  const manualDays = new Set((existing.meals || []).filter((m) => m.origin !== HEALTH_ORIGIN).map((m) => dayKey(m.date)));
  const days = parsed.nutrition;
  days.forEach((d, i) => {
    if (!d.has.has('energy') || !d.has.has('protein')) { skipped.push(`${d.day}: Kalorien oder Protein fehlen`); return; }
    if (d.energy <= 0) return; // "Fehlende ausfüllen" in Kurzbefehle liefert 0 für Tage ohne Einträge – leerer Tag ≠ 0 kcal
    const meal = dayTotalMeal(d);
    const prev = prevMeals.get(meal.externalID);
    if (i === 0 && days.length > 1 && prev) return;
    if (prev && prev.calories === meal.calories && prev.proteinGrams === meal.proteinGrams && prev.carbohydrateGrams === meal.carbohydrateGrams && prev.fatGrams === meal.fatGrams) return;
    meals.push({ ...meal, id: prev?.id || meal.id, manualSameDay: manualDays.has(d.day) });
  });
  const times = (existing.measurements || []).filter((m) => m.kind === 'bodyWeight').map((m) => new Date(m.measuredAt).getTime());
  for (const w of parsed.weights) {
    const t = w.at.getTime();
    if (times.some((x) => Math.abs(x - t) < 120_000)) continue;
    times.push(t);
    measurements.push({ id: uuid(), kind: 'bodyWeight', value: w.kg, unit: 'kg', measuredAt: iso(w.at), origin: HEALTH_ORIGIN, externalID: `ah-weight-${t}`, isEstimate: false });
  }
  return { meals, measurements, skipped };
}
