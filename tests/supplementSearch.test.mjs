// Suche und Wirkspiegel-Kurve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, editDistance, searchSubstances, filterSubstances } from '../js/core/supplements/search.js';
import { SUBSTANCES, substanceById } from '../js/core/supplements/catalog.js';
import { dayCurve, peakOfCurve, remainingPercent, kaFromTmax, keFromHalfLife, level, hasCurve } from '../js/core/supplements/kinetics.js';

const ids = (q) => searchSubstances(q).map((r) => r.s.id);

test('search: finds a substance by its second name', () => {
  assert.equal(ids('Bisglycinat')[0], 'magnesium');
  assert.equal(ids('magnesiumcitrat')[0], 'magnesium');
  assert.equal(ids('Coffein')[0], 'caffeine');
  assert.equal(ids('Guarana')[0], 'caffeine');
  assert.equal(ids('Backpulver')[0], 'sodiumBicarbonate');
  assert.equal(ids('Rote Beete')[0], 'nitrate');
  assert.equal(ids('MK-7')[0], 'vitaminK2');
  assert.equal(ids('Ma Huang')[0], 'ephedrine');
  assert.equal(ids('Ostarine')[0], 'sarms');
});

test('search: umlauts, case and spacing do not matter', () => {
  assert.equal(normalize('Müsli-Riegel'), 'muesliriegel');
  assert.equal(normalize('ß'), 'ss');
  assert.equal(ids('NATRON')[0], 'sodiumBicarbonate');
  assert.equal(ids('beta alanin')[0], 'betaAlanine');
  assert.equal(ids('beta-alanin')[0], 'betaAlanine');
});

test('search: small typos are forgiven', () => {
  assert.equal(ids('magnesum')[0], 'magnesium');
  assert.equal(ids('kreatn')[0], 'creatine');
  assert.equal(ids('melatonn')[0], 'melatonin');
  assert.equal(editDistance('magnesum', 'magnesium'), 1);
  assert.ok(editDistance('abc', 'xyzxyz', 2) > 2, 'weit entfernte Wörter werden abgebrochen');
});

test('search: very short queries stay strict', () => {
  for (const r of searchSubstances('ko')) assert.ok(normalize(r.s.name).startsWith('ko') || (r.s.aliases || []).some((a) => normalize(a).startsWith('ko')), r.s.id);
  assert.equal(searchSubstances('xq').length, 0);
});

test('search: ranking puts the exact name first and names the alias used', () => {
  const rows = searchSubstances('Kreatin');
  assert.equal(rows[0].s.id, 'creatine');
  assert.equal(rows[0].via, null);
  const viaAlias = searchSubstances('Creapure')[0];
  assert.equal(viaAlias.s.id, 'creatine');
  assert.equal(viaAlias.via, 'Creapure');
  assert.equal(searchSubstances('').length, SUBSTANCES.length, 'leere Suche zeigt alles');
});

test('filter: category, evidence, doping and own intakes', () => {
  const all = searchSubstances('');
  assert.ok(filterSubstances(all, { category: 'banned' }).every((r) => r.s.category === 'banned'));
  assert.ok(filterSubstances(all, { doping: 'erlaubt' }).every((r) => r.s.doping.status === 'erlaubt'));
  assert.ok(filterSubstances(all, { doping: 'verboten' }).every((r) => r.s.doping.status !== 'erlaubt'));
  assert.ok(filterSubstances(all, { evidence: 'A' }).some((r) => r.s.id === 'caffeine'));
  const taken = filterSubstances(all, { onlyTaken: true, takenIds: ['caffeine', 'creatine'] });
  assert.deepEqual(taken.map((r) => r.s.id).sort(), ['caffeine', 'creatine']);
});

// ---------- Wirkspiegel ----------
const day = new Date(2026, 11, 20);
const at = (hh, mm = 0, date = day) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm).toISOString();
const shot = (over = {}) => ({ id: 'x', substanceId: 'caffeine', takenAt: at(7), amount: 200, unit: 'mg', ...over });

test('kinetics: only substances with measured values get a curve', () => {
  assert.equal(hasCurve(substanceById('caffeine')), true);
  assert.equal(hasCurve(substanceById('creatine')), false, 'ohne Halbwertszeit keine Kurve');
  assert.equal(dayCurve([shot({ substanceId: 'creatine', unit: 'g', amount: 5 })], substanceById('creatine'), day), null);
  assert.equal(dayCurve([], substanceById('caffeine'), day), null, 'ohne Einnahme keine Kurve');
});

test('kinetics: the peak sits at the measured tmax', () => {
  const caff = substanceById('caffeine');
  const curve = dayCurve([shot()], caff, day, { stepMin: 5 });
  const peak = peakOfCurve(curve);
  const minutesAfter = (peak.t - new Date(at(7))) / 60000;
  assert.ok(Math.abs(minutesAfter - caff.pk.tmax.value) <= 5, `Gipfel nach ${minutesAfter} min statt ${caff.pk.tmax.value}`);
  assert.ok(Math.abs(peak.v - 100) < 1e-6);
});

test('kinetics: the level halves with every half-life', () => {
  const caff = substanceById('caffeine');
  const hl = caff.pk.halfLife.value;
  const tmaxH = caff.pk.tmax.value / 60;
  const after = remainingPercent(caff, tmaxH + hl);
  const after2 = remainingPercent(caff, tmaxH + 2 * hl);
  assert.ok(Math.abs(after - 50) < 4, `nach einer Halbwertszeit ${after} %`);
  assert.ok(Math.abs(after2 - 25) < 4, `nach zwei Halbwertszeiten ${after2} %`);
});

test('kinetics: two intakes add up', () => {
  const caff = substanceById('caffeine');
  const one = dayCurve([shot()], caff, day, { stepMin: 15 });
  const two = dayCurve([shot(), shot({ id: 'y', takenAt: at(15) })], caff, day, { stepMin: 15 });
  const atHour = (c, h) => c.find((p) => p.t.getHours() === h && p.t.getMinutes() === 0).v;
  assert.ok(atHour(two, 16) > atHour(one, 16), 'zweite Einnahme hebt den Nachmittag');
  assert.equal(peakOfCurve(two).t.getHours() >= 7, true);
});

test('kinetics: an intake late at night still shows on the next day', () => {
  const caff = substanceById('caffeine');
  const yesterday = new Date(2026, 11, 19);
  const curve = dayCurve([shot({ takenAt: at(23, 30, yesterday) })], caff, day, { stepMin: 15 });
  assert.ok(curve, 'Kurve fehlt');
  assert.ok(curve[0].v > 0, 'um Mitternacht ist noch etwas da');
  assert.ok(curve[0].v > curve[curve.length - 1].v, 'und es wird über den Tag weniger');
});

test('kinetics: ka is derived so the model matches the measured peak', () => {
  const ke = keFromHalfLife(5);
  const ka = kaFromTmax(1, 5);
  assert.ok(ka > ke);
  const peak = Math.log(ka / ke) / (ka - ke);
  assert.ok(Math.abs(peak - 1) < 0.01, `Gipfel bei ${peak} h`);
  assert.equal(level(-1, 1, ka, ke), 0, 'vor der Einnahme ist nichts da');
});

// ---------- Einberechnung ----------
import { dailyIntakeTotals, intakeNutrition, caffeineForDay, inReferenceUnit, intakeSummary, takenSubstanceIds, intakesOfDay } from '../js/core/supplements/analysis.js';
import { allDataPoints } from '../js/core/dataPoints.js';
import { nutritionInsights } from '../js/core/analytics/nutrition.js';
import { PARAMETERS } from '../js/core/catalog.js';
import { buildAIReport } from '../js/core/aiReport.js';

const base = { measurements: [], swims: [], strength: [], meals: [], wellness: [], races: [], plans: [], goals: [], vbt: [], importQueue: [], externalRecords: [], routines: [], activities: [], supplementIntakes: [], settings: {} };
const log = (over) => ({ id: Math.random().toString(36).slice(2), substanceId: 'caffeine', takenAt: at(7), amount: 200, unit: 'mg', origin: 'manual', ...over });

test('totals: amounts are summed in the substance unit', () => {
  const totals = dailyIntakeTotals([log(), log({ takenAt: at(15), amount: 1, unit: 'g' }), log({ substanceId: 'creatine', unit: 'g', amount: 5 })]);
  const day = totals.get('2026-12-20');
  assert.equal(day.get('caffeine').amount, 1200, '200 mg + 1 g');
  assert.equal(day.get('caffeine').count, 2);
  assert.equal(day.get('creatine').amount, 5);
  assert.equal(inReferenceUnit('vitaminD', 50, 'µg'), 2000, '50 µg sind 2000 I.E.');
  assert.equal(inReferenceUnit('creatine', 5, 'ml'), null, 'unpassende Einheiten ergeben nichts');
});

test('caffeine is never counted twice', () => {
  const key = '2026-12-20';
  assert.deepEqual(caffeineForDay([log()], key, 300), { mg: 200, source: 'Tagebuch' }, 'Tagebuch hat Vorrang');
  assert.deepEqual(caffeineForDay([], key, 300), { mg: 300, source: 'Check-in' });
  assert.equal(caffeineForDay([], key, null), null);

  const data = { ...base, wellness: [{ id: 'w', date: at(6), fatigue: 5, soreness: 5, motivation: 5, legFatigue: 5, upperBodyFatigue: 5, sleepQuality: 5, caffeineMg: 300 }], supplementIntakes: [log(), log({ takenAt: at(15), amount: 100 })] };
  const caffPoints = allDataPoints(data).filter((p) => p.parameter === 'caffeineMg');
  assert.equal(caffPoints.length, 1, 'nur ein Koffein-Punkt pro Tag');
  assert.equal(caffPoints[0].value, 300, 'der Check-in-Wert, weil es an dem Tag einen Check-in gibt');

  const ohneCheckin = allDataPoints({ ...base, supplementIntakes: [log()] }).filter((p) => p.parameter === 'caffeineMg');
  assert.equal(ohneCheckin.length, 1, 'ohne Check-in kommt das Koffein aus dem Tagebuch');
  assert.equal(ohneCheckin[0].value, 200);
});

test('data points: one point per substance and day', () => {
  const data = { ...base, supplementIntakes: [log({ substanceId: 'creatine', unit: 'g', amount: 5 }), log({ substanceId: 'creatine', unit: 'g', amount: 3, takenAt: at(20) })] };
  const pts = allDataPoints(data).filter((p) => p.parameter === 'intake_creatine');
  assert.equal(pts.length, 1);
  assert.equal(pts[0].value, 8);
  assert.match(pts[0].context, /2 Einnahmen/);
  assert.ok(PARAMETERS.intake_creatine, 'Parameter im Kennzahlen-Lexikon');
  assert.equal(PARAMETERS.intake_creatine.unit, 'g');
  assert.ok(!PARAMETERS.intake_sarms, 'verbotene Substanzen bekommen keinen Parameter');
});

test('nutrition: calories from powders count into the daily total', () => {
  const r = { start: new Date(2026, 11, 20), end: new Date(2026, 11, 20) };
  const intakes = [log({ substanceId: 'wheyProtein', unit: 'g', amount: 30, kcal: 120, proteinGrams: 24 })];
  const withSupp = nutritionInsights([], [], null, r, intakes).days[0];
  assert.equal(withSupp.intakeCalories, 120);
  assert.equal(withSupp.proteinGrams, 24);
  assert.equal(withSupp.supplementCalories, 120);
  const without = nutritionInsights([], [], null, r, []).days[0];
  assert.equal(without.intakeCalories, null, 'ohne Daten bleibt der Tag leer, nicht 0');
  assert.equal(intakeNutrition(intakes, '2026-12-20').calories, 120);
  assert.equal(intakeNutrition([log()], '2026-12-20'), null, 'ohne Nährwerte kein Eintrag');
});

test('summary: 30-day view per substance', () => {
  const now = new Date(2026, 11, 20, 20);
  const sum = intakeSummary([log({ substanceId: 'creatine', unit: 'g', amount: 5 }), log({ substanceId: 'creatine', unit: 'g', amount: 5, takenAt: at(7, 0, new Date(2026, 11, 19)) }), log()], { days: 30, now });
  const cr = sum.find((x) => x.id === 'creatine');
  assert.equal(cr.daysTaken, 2);
  assert.equal(cr.total, 10);
  assert.equal(cr.unit, 'g');
  assert.deepEqual(takenSubstanceIds([log(), log({ substanceId: 'creatine' })]).sort(), ['caffeine', 'creatine']);
  assert.equal(intakesOfDay([log({ takenAt: at(15) }), log({ takenAt: at(7) })], '2026-12-20')[0].takenAt, at(7));
});

test('report: the diary appears as its own section', () => {
  const now = new Date(2026, 11, 20, 20);
  const data = { ...base, supplementIntakes: [log({ substanceId: 'creatine', unit: 'g', amount: 5 }), log({ substanceId: 'creatine', unit: 'g', amount: 5, takenAt: at(7, 0, new Date(2026, 11, 18)) })] };
  const text = buildAIReport(data, { now, weeks: 1 }).text;
  assert.match(text, /## Supplemente-Tagebuch \(letzte 30 Tage/);
  assert.match(text, /Kreatin.*2 von 30.*10 g.*5 g/);
  assert.ok(!buildAIReport(base, { now }).text.includes('Supplemente-Tagebuch'), 'ohne Einträge keine leere Tabelle');
});
