import test from 'node:test';
import assert from 'node:assert/strict';
import { respiratoryStatus, lifestyleEffects } from '../js/core/analytics/lifestyle.js';
import { parseHealthExport, planHealthImport, classify } from '../js/core/import/health.js';
import { validateWellness, validateMeasurement } from '../js/core/model.js';

const now = new Date('2026-12-10T09:00:00');
const day = (n, h = 7) => { const d = new Date(now); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d.toISOString(); };

test('respiratory rate: baseline and warning', () => {
  const m = [];
  for (let i = 2; i < 25; i++) m.push({ kind: 'respiratoryRate', value: 14.5 + (i % 2) * 0.2, measuredAt: day(i) });
  assert.equal(respiratoryStatus(m, now).enough, false, 'no recent value');
  m.push({ kind: 'respiratoryRate', value: 15.8, measuredAt: day(0) }, { kind: 'respiratoryRate', value: 15.7, measuredAt: day(1) });
  const s = respiratoryStatus(m, now);
  assert.equal(s.enough, true);
  assert.equal(s.level, 'high');
  assert.ok(s.delta > 1);
  m.pop(); m.pop();
  m.push({ kind: 'respiratoryRate', value: 14.7, measuredAt: day(0) });
  assert.equal(respiratoryStatus(m, now).level, 'normal');
});

test('lifestyle effects compare mornings with and without a factor', () => {
  const data = { measurements: [], wellness: [] };
  for (let i = 1; i <= 10; i++) {
    const alc = i <= 4 ? 2 : 0;
    data.wellness.push({ date: day(i, 8), alcoholDrinks: alc, examPhase: false });
    data.measurements.push({ kind: 'hrv', value: alc ? 60 : 75, measuredAt: day(i) });
  }
  const e = lifestyleEffects(data, { now });
  const alc = e.find((x) => x.key === 'alcohol');
  assert.equal(alc.enough, true);
  assert.equal(alc.nYes, 4);
  const hrv = alc.rows.find((r) => r.key === 'hrv');
  assert.equal(hrv.withValue, 60);
  assert.equal(hrv.worse, true);
  assert.equal(e.find((x) => x.key === 'exam').enough, false);
});

test('check-in lifestyle validation', () => {
  const base = { date: day(0), fatigue: 3, soreness: 3, motivation: 7, legFatigue: 3, upperBodyFatigue: 3, sleepQuality: 7 };
  validateWellness({ ...base });
  validateWellness({ ...base, caffeineMg: 200, alcoholDrinks: 0, studyStress: 5, steps: 12000, examPhase: true });
  assert.throws(() => validateWellness({ ...base, studyStress: 0 }));
  assert.throws(() => validateWellness({ ...base, caffeineMg: 5000 }));
  validateMeasurement({ kind: 'steps', value: 9000, unit: 'Schritte', measuredAt: day(0) });
  assert.throws(() => validateMeasurement({ kind: 'steps', value: -1, unit: 'Schritte', measuredAt: day(0) }));
});

test('Apple Health: steps and caffeine become daily measurements', () => {
  assert.equal(classify('Schritte', ''), 'steps');
  assert.equal(classify('Schrittlänge beim Gehen', 'cm'), null);
  assert.equal(classify('Koffein', 'mg'), 'caffeine');
  const text = 'Schritte;2026-12-08T10:00:00+01:00;4.200;Schritte\nSchritte;2026-12-08T18:00:00+01:00;6000;\nKoffein;2026-12-08T08:00:00+01:00;95;mg\nSchritte;2026-12-09T12:00:00+01:00;0;';
  const parsed = parseHealthExport(text);
  assert.equal(parsed.daily.length, 2);
  assert.equal(parsed.daily[0].steps, 10200);
  const plan = planHealthImport(parsed, { meals: [], measurements: [] });
  const steps = plan.measurements.filter((m) => m.kind === 'steps');
  assert.equal(steps.length, 1, '0 steps day skipped');
  assert.equal(steps[0].value, 10200);
  assert.equal(plan.measurements.find((m) => m.kind === 'caffeineMg').value, 95);
  // re-import with a smaller (cut-off) value keeps the larger one
  const again = planHealthImport(parseHealthExport('Schritte;2026-12-08T18:00:00+01:00;3000;'), { meals: [], measurements: plan.measurements });
  assert.equal(again.measurements.length, 0);
  const more = planHealthImport(parseHealthExport('Schritte;2026-12-08T22:00:00+01:00;12000;'), { meals: [], measurements: plan.measurements });
  assert.equal(more.measurements[0].id, steps[0].id, 'same record updated');
});
