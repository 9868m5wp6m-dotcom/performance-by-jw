// Apple Health values (via an iOS Shortcut) → daily nutrition totals and body weight.
// The Shortcut writes one line per Health sample: "Typ;Datum;Wert;Einheit" (tab or ";" separated;
// value and unit may also be one field like "35,5 g"). Type names may be German or English, as the
// Shortcut prints them (e.g. "Protein", "Nahrungsenergie", "Gewicht") or short keys ("kcal", "protein").
// Pure functions so the parser can be unit-tested in Node.
import { fold, uuid, isNum } from '../util.js';
import { iso, dayKey } from '../dates.js';
import { findDate } from './text.js';

export const HEALTH_ORIGIN = 'appleHealth';

/**
 * Micronutrients and further nutrition values Apple Health can hold (e.g. written by Yazio).
 * [key, label, canonical unit, label pattern on the folded (lower-case, no accents) Health type name].
 * Order matters: more specific names first (fatty acids before fat, B12 before B1).
 */
export const MICROS = [
  ['sugar', 'Zucker', 'g', /zucker|sugar/],
  ['monoFat', 'Einfach ungesättigte Fettsäuren', 'g', /einfach ungesattigt|monounsaturated/],
  ['polyFat', 'Mehrfach ungesättigte Fettsäuren', 'g', /mehrfach ungesattigt|polyunsaturated/],
  ['satFat', 'Gesättigte Fettsäuren', 'g', /gesattigt|saturated/],
  ['cholesterol', 'Cholesterin', 'mg', /cholester/],
  ['sodium', 'Natrium', 'mg', /natrium|sodium/],
  ['potassium', 'Kalium', 'mg', /kalium|potassium/],
  ['calcium', 'Calcium', 'mg', /calcium|kalzium/],
  ['magnesium', 'Magnesium', 'mg', /magnesium/],
  ['iron', 'Eisen', 'mg', /eisen|\biron\b/],
  ['zinc', 'Zink', 'mg', /zink|zinc/],
  ['phosphorus', 'Phosphor', 'mg', /phosphor/],
  ['iodine', 'Jod', 'µg', /\bjod\b|iod/],
  ['selenium', 'Selen', 'µg', /selen/],
  ['copper', 'Kupfer', 'mg', /kupfer|copper/],
  ['manganese', 'Mangan', 'mg', /mangan/],
  ['chromium', 'Chrom', 'µg', /\bchrom/],
  ['molybdenum', 'Molybdän', 'µg', /molybd/],
  ['chloride', 'Chlorid', 'mg', /chlorid/],
  ['vitaminA', 'Vitamin A', 'µg', /vitamin ?a\b/],
  ['vitaminB12', 'Vitamin B12', 'µg', /vitamin ?b ?12|cobalamin/],
  ['vitaminB6', 'Vitamin B6', 'mg', /vitamin ?b ?6\b|pyridox/],
  ['thiamin', 'Vitamin B1 (Thiamin)', 'mg', /thiamin|vitamin ?b ?1\b/],
  ['riboflavin', 'Vitamin B2 (Riboflavin)', 'mg', /riboflavin|vitamin ?b ?2\b/],
  ['niacin', 'Niacin', 'mg', /niacin|vitamin ?b ?3\b/],
  ['pantothenicAcid', 'Pantothensäure', 'mg', /pantothen/],
  ['biotin', 'Biotin', 'µg', /biotin/],
  ['folate', 'Folat', 'µg', /folat|folsaure|folic|folate/],
  ['vitaminC', 'Vitamin C', 'mg', /vitamin ?c\b/],
  ['vitaminD', 'Vitamin D', 'µg', /vitamin ?d\b/],
  ['vitaminE', 'Vitamin E', 'mg', /vitamin ?e\b/],
  ['vitaminK', 'Vitamin K', 'µg', /vitamin ?k\b/],
  ['water', 'Wasser', 'ml', /^wasser$|^water$|dietary water/]
];
export const MICRO_KEYS = MICROS.map((m) => m[0]);
const MICRO_UNIT = Object.fromEntries(MICROS.map((m) => [m[0], m[2]]));
const MASS = { g: 1, mg: 1e-3, ug: 1e-6, mcg: 1e-6 };
const LB = 0.45359237;
const num = (s) => Number(String(s).replace(/\s/g, '').replace(',', '.'));

/** Which quantity a line describes: energy | protein | carbs | fat | fiber | weight | steps | caffeine | a MICROS key | null. */
export function classify(label, unit) {
  const l = fold(label);
  const u = fold(unit).replace(/\./g, '');
  if (/^(schritte?|steps?|schrittzahl|step ?count)$/.test(l.trim())) return 'steps';
  if (/koffein|caffeine/.test(l)) return 'caffeine';
  if (!/aktiv|active|ruhe|resting|basal|verbrann|burn/.test(l)) for (const [key, , , re] of MICROS) if (re.test(l)) return key;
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
  const u = fold(String(unit).replace(/[µμ]/g, 'u')).replace(/\./g, '').trim();
  if (MICRO_UNIT[kind]) {
    const target = MICRO_UNIT[kind];
    if (target === 'ml') return !u || u === 'ml' ? value : u === 'l' ? value * 1000 : /^(cl)$/.test(u) ? value * 10 : NaN;
    const from = MASS[u || target.replace('µ', 'u')];
    return from ? (value * from) / MASS[target.replace('µ', 'u')] : NaN;
  }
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
  if (kind === 'steps') return !u || /^(schritte?|steps?|count|anzahl|zahl)$/.test(u) ? value : NaN;
  if (kind === 'caffeine') {
    if (!u || u === 'mg') return value;
    if (u === 'g') return value * 1000;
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
  const daily = new Map();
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
    if (kind === 'steps' || kind === 'caffeine') {
      const d = daily.get(key) || { day: key, steps: null, caffeine: null };
      d[kind] = (d[kind] || 0) + value; daily.set(key, d);
      continue;
    }
    const d = days.get(key) || { day: key, energy: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, micros: {}, has: new Set() };
    if (MICRO_UNIT[kind]) d.micros[kind] = (d.micros[kind] || 0) + value; else d[kind] += value;
    d.has.add(kind);
    days.set(key, d);
  }
  const nutrition = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
  return { nutrition, weights: weights.sort((a, b) => a.at - b.at), daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)), report };
}

const KINDS = ['energy', 'protein', 'carbs', 'fat', 'fiber'];
const ALL_KINDS = [...KINDS, ...MICRO_KEYS];

/**
 * Merges a paste with values from earlier pastes (per day and quantity), so several separate Shortcuts
 * (e.g. one for calories, one for protein) add up to one complete day. Each paste carries the full day sum
 * of its quantities, so a newer value replaces an older one. The oldest day of a multi-day paste is usually
 * cut off mid-day: it only fills quantities that are still missing.
 * Returns the merged days of this paste and the new buffer (last 21 days).
 */
export function mergeWithBuffer(parsed, buffer = {}, now = new Date()) {
  const buf = JSON.parse(JSON.stringify(buffer || {}));
  const multi = parsed.nutrition.length > 1;
  parsed.nutrition.forEach((d, i) => {
    const b = buf[d.day] || {};
    for (const k of ALL_KINDS) if (d.has.has(k) && !(i === 0 && multi && Number.isFinite(b[k]))) b[k] = MICRO_UNIT[k] ? d.micros[k] : d[k];
    buf[d.day] = b;
  });
  const keep = dayKey(new Date(now.getTime() - 21 * 86_400_000));
  for (const k of Object.keys(buf)) if (k < keep) delete buf[k];
  const nutrition = parsed.nutrition.map((d) => {
    const b = buf[d.day]; const has = new Set(ALL_KINDS.filter((k) => Number.isFinite(b[k])));
    const micros = Object.fromEntries(MICRO_KEYS.filter((k) => Number.isFinite(b[k])).map((k) => [k, b[k]]));
    return { day: d.day, energy: b.energy || 0, protein: b.protein || 0, carbs: b.carbs || 0, fat: b.fat || 0, fiber: b.fiber || 0, micros, has };
  });
  return { parsed: { ...parsed, nutrition }, buffer: buf };
}

const round1 = (v) => Math.round(v * 10) / 10;

const round3 = (v) => (v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100);
/** Micronutrient day sums (canonical units, see MICROS), or null when Apple Health had none. */
function microsOf(d) {
  const e = Object.entries(d.micros || {}).filter(([k, v]) => d.has.has(k) && Number.isFinite(v) && v >= 0);
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, round3(v)])) : null;
}

/** One meal record per day ("Tagessumme Apple Health"), so the nutrition page and analytics work unchanged. */
export function dayTotalMeal(d) {
  const [y, m, dd] = d.day.split('-').map(Number);
  const missing = ['protein', 'carbs', 'fat'].filter((k) => !d.has.has(k));
  return {
    id: `ah-meal-${d.day}`, date: iso(new Date(y, m - 1, dd, 20, 0)), mealType: 'Abendessen',
    name: `Tagessumme Apple Health${missing.length ? ` (ohne ${missing.map((k) => ({ protein: 'Protein', carbs: 'KH', fat: 'Fett' })[k]).join(', ')})` : ''}`,
    calories: Math.round(d.energy), proteinGrams: round1(d.protein), carbohydrateGrams: round1(d.carbs), fatGrams: round1(d.fat),
    fiberGrams: d.has.has('fiber') ? round1(d.fiber) : null, ...(microsOf(d) ? { micros: microsOf(d) } : {}), origin: HEALTH_ORIGIN, externalID: `ah-nutrition-${d.day}`, dayTotal: true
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
export function planHealthImport(parsed, existing, { cutOldest = true } = {}) {
  const meals = []; const measurements = []; const skipped = [];
  const prevMeals = new Map((existing.meals || []).filter((m) => m.origin === HEALTH_ORIGIN && m.externalID).map((m) => [m.externalID, m]));
  const manualDays = new Set((existing.meals || []).filter((m) => m.origin !== HEALTH_ORIGIN).map((m) => dayKey(m.date)));
  const days = parsed.nutrition;
  days.forEach((d, i) => {
    if (!d.has.has('energy') || !d.has.has('protein')) { skipped.push(`${d.day}: wartet noch auf ${[!d.has.has('energy') && 'Kalorien', !d.has.has('protein') && 'Protein'].filter(Boolean).join(' und ')}`); return; }
    if (d.energy <= 0) return; // "Fehlende ausfüllen" in Kurzbefehle liefert 0 für Tage ohne Einträge – leerer Tag ≠ 0 kcal
    const meal = dayTotalMeal(d);
    const prev = prevMeals.get(meal.externalID);
    if (cutOldest && i === 0 && days.length > 1 && prev) return;
    if (prev && prev.calories === meal.calories && prev.proteinGrams === meal.proteinGrams && prev.carbohydrateGrams === meal.carbohydrateGrams && prev.fatGrams === meal.fatGrams && prev.fiberGrams === meal.fiberGrams && JSON.stringify(prev.micros || null) === JSON.stringify(meal.micros || null)) return;
    // Fehlende Nährwerte dürfen vorhandene nicht auf 0 setzen. Das passiert, wenn ein Kurzbefehl
    // nur Kalorien und Protein schickt, der Tag aber schon mit Kohlenhydraten und Fett gespeichert
    // war (und der Zwischenspeicher den Tag nicht mehr kennt – etwa nach einer Wiederherstellung
    // oder auf einem zweiten Gerät). Ein nicht gesendeter Wert heißt „unbekannt“, nicht „null“.
    const kept = {};
    if (prev) {
      for (const [field, flag] of [['proteinGrams', 'protein'], ['carbohydrateGrams', 'carbs'], ['fatGrams', 'fat'], ['fiberGrams', 'fiber']]) {
        if (!d.has.has(flag) && isNum(prev[field])) kept[field] = prev[field];
      }
      if (!microsOf(d) && prev.micros) kept.micros = prev.micros;
    }
    meals.push({ ...meal, ...kept, id: prev?.id || meal.id, manualSameDay: manualDays.has(d.day) });
  });
  const times = (existing.measurements || []).filter((m) => m.kind === 'bodyWeight').map((m) => new Date(m.measuredAt).getTime());
  for (const w of parsed.weights) {
    const t = w.at.getTime();
    if (times.some((x) => Math.abs(x - t) < 120_000)) continue;
    times.push(t);
    measurements.push({ id: uuid(), kind: 'bodyWeight', value: w.kg, unit: 'kg', measuredAt: iso(w.at), origin: HEALTH_ORIGIN, externalID: `ah-weight-${t}`, isEstimate: false });
  }
  // Steps and caffeine: one measurement per day. Day sums only grow, so a smaller value (e.g. the cut-off
  // oldest day of a "last 7 days" export) never overwrites a larger one. 0 = "Fehlende ausfüllen" → skipped.
  const prevDaily = new Map((existing.measurements || []).filter((m) => m.origin === HEALTH_ORIGIN && /^ah-(steps|caffeine)-/.test(m.externalID || '')).map((m) => [m.externalID, m]));
  for (const d of parsed.daily || []) {
    const [y, mo, dd] = d.day.split('-').map(Number);
    for (const [kind, key, unit] of [['steps', 'steps', 'Schritte'], ['caffeine', 'caffeineMg', 'mg']]) {
      const v = d[kind];
      if (!Number.isFinite(v) || v <= 0) continue;
      const value = Math.round(v);
      const ext = `ah-${kind}-${d.day}`;
      const prev = prevDaily.get(ext);
      if (prev && prev.value >= value) continue;
      measurements.push({ id: prev?.id || uuid(), kind: key, value, unit, measuredAt: iso(new Date(y, mo - 1, dd, 21, 0)), origin: HEALTH_ORIGIN, externalID: ext, isEstimate: false });
    }
  }
  return { meals, measurements, skipped };
}
