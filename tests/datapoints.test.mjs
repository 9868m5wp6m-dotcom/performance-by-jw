import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allDataPoints, dataPointsCSV, dataPointsPackage, parameterSummary } from '../js/core/dataPoints.js';
import { PARAMETERS, CATEGORIES } from '../js/core/catalog.js';
import { MEASUREMENT_KINDS, WELLNESS_FIELDS } from '../js/core/model.js';
import { generateSampleData } from '../js/core/sample.js';

test('catalog covers every stored measurement kind and has valid categories', () => {
  for (const k of Object.keys(MEASUREMENT_KINDS)) assert.ok(PARAMETERS[k], `missing ${k}`);
  for (const [k, p] of Object.entries(PARAMETERS)) {
    assert.ok(CATEGORIES[p.category], `${k} category`);
    assert.ok(p.label && p.description, `${k} text`);
    assert.ok([null, 'higher', 'lower'].includes(p.better), `${k} better`);
  }
});

test('data points carry unit, time, source, method, session, block, quality, status and reference', () => {
  const now = new Date('2026-12-13T12:00:00');
  const g = generateSampleData(now); const data = g.data ? { ...g.data, settings: g.settings || g.data.settings || {} } : g;
  const rows = allDataPoints(data, { now });
  assert.ok(rows.length > 200);
  for (const r of rows) {
    assert.ok(PARAMETERS[r.parameter], `unknown parameter ${r.parameter}`);
    assert.equal(typeof r.value, 'number');
    assert.ok(r.timestamp && r.source && r.quality && r.status);
  }
  const hrv = rows.filter((r) => r.parameter === 'hrv');
  assert.ok(hrv.some((r) => r.reference !== null), 'HRV has personal reference');
  assert.ok(rows.some((r) => r.block), 'some points linked to a training block');
  assert.ok(rows.some((r) => r.parameter === 'e1rm' && r.context && r.session.startsWith('Kraft')));
  assert.ok(rows.some((r) => r.parameter === 'trimp' && r.quality === 'berechnet'));
  assert.ok(rows.some((r) => r.parameter === 'sleepQualitySubjective' && r.quality === 'Eigenangabe'));
  const csv = dataPointsCSV(rows);
  assert.match(csv.split("\n")[0].replace(/"/g, ""), /^zeitpunkt,parameter,bezeichnung,kategorie,wert,einheit,kontext,quelle,messmethode,trainingseinheit,trainingsblock,phase,messqualitaet,datenstatus,referenz_28_tage/);
  const pkg = dataPointsPackage(data, rows, { now });
  assert.equal(pkg.count, rows.length);
  assert.ok(pkg.catalog.hrv.description);
  const sum = parameterSummary(rows);
  assert.ok(sum.hrv.count > 10);
  assert.ok(WELLNESS_FIELDS.length);
});

test('outlier far outside the personal range is flagged', () => {
  const now = new Date('2026-12-13T12:00:00');
  const m = [];
  for (let i = 20; i >= 1; i--) m.push({ kind: 'restingHeartRate', value: 48 + (i % 3), unit: 'bpm', measuredAt: new Date(now - i * 864e5).toISOString(), origin: 'whoop' });
  m.push({ kind: 'restingHeartRate', value: 75, unit: 'bpm', measuredAt: now.toISOString(), origin: 'whoop' });
  const rows = allDataPoints({ measurements: m, settings: {} }, { now });
  const last = rows[rows.length - 1];
  assert.match(last.status, /auffällig/);
  assert.ok(last.deviationPct > 40);
});
