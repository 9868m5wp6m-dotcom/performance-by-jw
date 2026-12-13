import test from 'node:test';
import assert from 'node:assert/strict';
import { basalMetabolicRate, bmrMissing, energyDays, energySummary, energyHome } from '../js/core/analytics/energy.js';
import { generateSampleData } from '../js/core/sample.js';

const now = new Date('2026-12-10T18:00:00');
const at = (d, h = 12) => new Date(`2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00`).toISOString();

test('BMR: Mifflin needs height/age/sex, Katch-McArdle uses fat-free mass', () => {
  assert.equal(basalMetabolicRate({ weightKg: 80 }), null);
  const m = basalMetabolicRate({ weightKg: 80, heightCm: 185, age: 20, sex: 'male' });
  assert.equal(m.value, 10 * 80 + 6.25 * 185 - 100 + 5);
  const k = basalMetabolicRate({ weightKg: 80, fatFreeMassKg: 70 });
  assert.equal(Math.round(k.value), 370 + 1512);
  assert.match(k.method, /Katch/);
  assert.deepEqual(bmrMissing({ heightCm: 180 }, true, false), ['Geburtsjahr', 'Geschlecht']);
  assert.equal(bmrMissing({}, false, true), null);
});

test('energy days: intake, expenditure, training, balance, weight carried forward', () => {
  const data = {
    settings: { profile: { heightCm: 185, birthYear: 2005, sex: 'male' } },
    meals: [
      { date: at(8, 8), calories: 1000, proteinGrams: 60, carbohydrateGrams: 120, fatGrams: 30 },
      { date: at(8, 19), calories: 1500, proteinGrams: 90, carbohydrateGrams: 180, fatGrams: 50 },
      { date: at(10, 9), calories: 500, proteinGrams: 30, carbohydrateGrams: 60, fatGrams: 10 }
    ],
    measurements: [
      { kind: 'caloriesExpended', value: 2800, measuredAt: at(8, 23), isEstimate: true },
      { kind: 'caloriesExpended', value: 3000, measuredAt: at(9, 23), isEstimate: true },
      { kind: 'caloriesExpended', value: 1200, measuredAt: at(10, 17), isEstimate: true },
      { kind: 'bodyWeight', value: 80, measuredAt: at(7, 7) }
    ],
    activities: [{ start: at(8, 16), kilocalories: 600 }, { start: at(8, 18), kilocalories: 150 }]
  };
  const rows = energyDays(data, { days: 4, now });
  assert.equal(rows.length, 4);
  const [d7, d8, d9, d10] = rows;
  assert.equal(d7.intake, null);
  assert.equal(d8.intake, 2500);
  assert.equal(d8.protein, 150);
  assert.equal(d8.expenditure, 2800);
  assert.equal(d8.balance, -300);
  assert.equal(d8.training, 750);
  assert.equal(d8.weightCarried, 80);
  assert.equal(d8.weight, null);
  assert.ok(d8.bmr > 1800 && d8.bmr < 1900);
  assert.equal(Math.round(d8.rest), Math.round(2800 - d8.bmr - 750));
  assert.equal(d9.intake, null, 'no meals ≠ 0 kcal');
  assert.equal(d9.balance, null);
  assert.ok(d10.isToday);
  assert.equal(d10.balance, null, 'today is incomplete');
  const s = energySummary(rows);
  assert.equal(s.loggedDays, 2);
  assert.equal(s.expenditureDays, 2);
  assert.equal(s.balanceDays, 1);
  assert.equal(s.avgBalance, -300);
  assert.equal(Math.round(s.proteinPerKg * 100), Math.round(((150 + 30) / 2 / 80) * 100));
  assert.ok(Math.abs(s.macroPct.protein + s.macroPct.carbs + s.macroPct.fat - 100) < 1e-9);
});

test('energy works on sample data without throwing', () => {
  const data = generateSampleData(now);
  const rows = energyDays(data, { days: 90, now });
  assert.equal(rows.length, 90);
  const s = energySummary(rows);
  assert.ok(s.loggedDays > 0);
  const h = energyHome(data, now);
  assert.equal(typeof h.anything, 'boolean');
});
