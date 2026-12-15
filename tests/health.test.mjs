import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHealthExport, planHealthImport, classify, dayTotalMeal, mergeWithBuffer } from '../js/core/import/health.js';
import { validateMeal, validateMeasurement } from '../js/core/model.js';
import { dueReminders } from '../js/ui/pages/home.js';

const TEXT = [
  'Nahrungsenergie;2026-12-11T19:00:00+01:00;500;kcal', // oldest (cut-off) day
  'Protein;2026-12-11T19:00:00+01:00;30;g',
  'Nahrungsenergie;2026-12-12T08:00:00+01:00;600;kcal',
  'Nahrungsenergie;2026-12-12T13:00:00+01:00;900,5;kcal',
  'Protein;12.12.2026, 13:00;55,5;g',
  'Kohlenhydrate\t2026-12-12T13:00:00+01:00\t180\tg',
  'Fett gesamt;12. Dez. 2026 um 13:00;60 g',
  'Gesättigte Fettsäuren;2026-12-12T13:00:00+01:00;20;g',
  'Aktive Energie;2026-12-12T13:00:00+01:00;700;kcal',
  'Dietary Energy;2026-12-13T08:00:00+01:00;2092;kJ',
  'Protein;2026-12-13T08:00:00+01:00;40;g',
  'Gewicht;2026-12-12T07:10:00+01:00;78,4;kg',
  'Body Mass;2026-12-13T07:00:00+01:00;173;lb',
  'Quatsch ohne Format'
].join('\n');

test('classify: German/English names, units, exclusions', () => {
  assert.equal(classify('Nahrungsenergie', 'kcal'), 'energy');
  assert.equal(classify('Dietary Energy', 'kJ'), 'energy');
  assert.equal(classify('Aktive Energie', 'kcal'), null);
  assert.equal(classify('Ruheenergie', 'kcal'), null);
  assert.equal(classify('Protein', 'g'), 'protein');
  assert.equal(classify('Eiweiß', 'g'), 'protein');
  assert.equal(classify('Fett gesamt', 'g'), 'fat');
  assert.equal(classify('Total Fat', 'g'), 'fat');
  assert.equal(classify('Gesättigte Fettsäuren', 'g'), 'satFat'); // since v2.24 a micronutrient, no longer ignored
  assert.equal(classify('Körperfettanteil', '%'), null);
  assert.equal(classify('Magermasse', 'kg'), null);
  assert.equal(classify('Gewicht', 'kg'), 'weight');
  assert.equal(classify('kcal', 'kcal'), 'energy');
  assert.equal(classify('x', 'kg'), 'weight');
});

test('parseHealthExport sums per day, converts units, collects weights', () => {
  const p = parseHealthExport(TEXT);
  assert.deepEqual(p.nutrition.map((d) => d.day), ['2026-12-11', '2026-12-12', '2026-12-13']);
  const d12 = p.nutrition[1];
  assert.equal(Math.round(d12.energy * 10) / 10, 1500.5);
  assert.equal(d12.protein, 55.5);
  assert.equal(d12.carbs, 180);
  assert.equal(d12.fat, 60);
  assert.equal(Math.round(p.nutrition[2].energy), 500);
  assert.deepEqual(p.weights.map((w) => w.kg), [78.4, 78.5]);
  assert.equal(p.report.ignored, 2); // active energy, garbage line (saturated fat is a micronutrient since v2.24)
});

test('planHealthImport: valid records, oldest day kept, re-import updates instead of duplicating', () => {
  const parsed = parseHealthExport(TEXT);
  const first = planHealthImport(parsed, { meals: [], measurements: [] });
  assert.equal(first.meals.length, 3);
  for (const m of first.meals) validateMeal(m);
  for (const m of first.measurements) validateMeasurement(m);
  const d12 = first.meals.find((m) => m.externalID === 'ah-nutrition-2026-12-12');
  assert.equal(d12.calories, 1501);
  assert.equal(d12.name, 'Tagessumme Apple Health');
  const d13 = first.meals.find((m) => m.externalID === 'ah-nutrition-2026-12-13');
  assert.match(d13.name, /ohne KH, Fett/);
  // Same export again: nothing new.
  const existing = { meals: first.meals, measurements: first.measurements };
  const again = planHealthImport(parsed, existing);
  assert.equal(again.meals.length, 0);
  assert.equal(again.measurements.length, 0);
  // Later export: day 12 grew, oldest day (11) is cut off and must not overwrite.
  const later = parseHealthExport('Nahrungsenergie;2026-12-11T22:00:00+01:00;100;kcal\nProtein;2026-12-11T22:00:00+01:00;5;g\nNahrungsenergie;2026-12-12T20:00:00+01:00;2000;kcal\nProtein;2026-12-12T20:00:00+01:00;120;g');
  const upd = planHealthImport(later, existing);
  assert.deepEqual(upd.meals.map((m) => m.externalID), ['ah-nutrition-2026-12-12']);
  assert.equal(upd.meals[0].id, d12.id);
  assert.equal(upd.meals[0].calories, 2000);
});

test('planHealthImport: day without protein is skipped, manual meals flagged', () => {
  const p = parseHealthExport('Nahrungsenergie;2026-12-12T08:00:00+01:00;600;kcal');
  assert.equal(planHealthImport(p, { meals: [], measurements: [] }).meals.length, 0);
  const p2 = parseHealthExport('Nahrungsenergie;2026-12-12T08:00:00+01:00;600;kcal\nProtein;2026-12-12T08:00:00+01:00;30;g');
  const manual = { id: 'm1', date: '2026-12-12T12:00:00.000Z', name: 'Nudeln', mealType: 'Mittagessen', calories: 700, proteinGrams: 20, carbohydrateGrams: 100, fatGrams: 10, origin: 'manual' };
  assert.equal(planHealthImport(p2, { meals: [manual], measurements: [] }).meals[0].manualSameDay, true);
  assert.ok(dayTotalMeal(p.nutrition[0]).name.includes('ohne Protein'));
});

test('zero-filled days from the Shortcut are ignored', () => {
  const p = parseHealthExport('Nahrungsenergie;2026-12-10T00:00:00+01:00;0;kcal\nProtein;2026-12-10T00:00:00+01:00;0;g\nNahrungsenergie;2026-12-11T00:00:00+01:00;1900;kcal\nProtein;2026-12-11T00:00:00+01:00;110;g');
  assert.deepEqual(planHealthImport(p, { meals: [], measurements: [] }).meals.map((m) => m.externalID), ['ah-nutrition-2026-12-11']);
});

test('values as Shortcuts prints them: thousands dots, value with unit, comma decimals', () => {
  const p = parseHealthExport('Nahrungsenergie;12.12.2026;2.140 kcal;kcal\nProtein;12.12.2026;142,5 g;g\nNahrungsenergie;13.12.2026;1.234,5;kcal\nProtein;13.12.2026;98;g');
  assert.equal(p.nutrition[0].energy, 2140);
  assert.equal(p.nutrition[0].protein, 142.5);
  assert.equal(p.nutrition[1].energy, 1234.5);
});

test('separate pastes (calories, then protein) are merged into one day', () => {
  const now = new Date('2026-12-13T12:00:00');
  const a = mergeWithBuffer(parseHealthExport('Nahrungsenergie;12.12.2026;2140;kcal\nNahrungsenergie;13.12.2026;800;kcal'), {}, now);
  assert.equal(planHealthImport(a.parsed, { meals: [] }, { cutOldest: false }).meals.length, 0);
  const b = mergeWithBuffer(parseHealthExport('Protein;12.12.2026;140;g\nProtein;13.12.2026;50;g'), a.buffer, now);
  const plan = planHealthImport(b.parsed, { meals: [] }, { cutOldest: false });
  assert.deepEqual(plan.meals.map((m) => [m.externalID.slice(-10), m.calories, m.proteinGrams]), [['2026-12-12', 2140, 140], ['2026-12-13', 800, 50]]);
  // Later calories paste: today grew, oldest (cut-off) day keeps its full value
  const c = mergeWithBuffer(parseHealthExport('Nahrungsenergie;12.12.2026;300;kcal\nNahrungsenergie;13.12.2026;1900;kcal'), b.buffer, now);
  assert.equal(c.buffer['2026-12-12'].energy, 2140);
  assert.equal(c.buffer['2026-12-13'].energy, 1900);
});

test('reminders: backup weekly, stale weight, Health import', () => {
  const now = new Date('2026-12-16T18:00:00');
  const base = { swims: [{}, {}, {}], strength: [], meals: [], wellness: [{ date: now.toISOString() }], races: [], plans: [], goals: [], measurements: [], settings: {} };
  const ids = (d, mode) => dueReminders(d, {}, now, { mode }).map((r) => r.id);
  assert.ok(ids(base, 'real').includes('backup'));
  assert.ok(!ids(base, 'demo').includes('backup'));
  assert.ok(!ids({ ...base, settings: { lastExportAt: '2026-12-14T10:00:00Z' } }, 'real').includes('backup'));
  assert.ok(ids({ ...base, settings: { lastExportAt: '2026-12-01T10:00:00Z' } }, 'real').includes('backup'));
  const noWeight = dueReminders(base, {}, now).find((r) => r.id === 'weigh');
  assert.match(noWeight.title, /Noch kein Körpergewicht/);
  const old = dueReminders({ ...base, measurements: [{ kind: 'bodyWeight', value: 78, measuredAt: '2026-11-20T07:00:00Z' }] }, {}, now).find((r) => r.id === 'weigh');
  assert.match(old.title, /vor 26 Tagen/);
  assert.ok(ids({ ...base, settings: { healthImport: { at: '2026-12-12T10:00:00Z' } } }, 'real').includes('health'));
  assert.ok(!ids({ ...base, settings: { healthImport: { at: '2026-12-16T10:00:00Z' } } }, 'real').includes('health'));
});
