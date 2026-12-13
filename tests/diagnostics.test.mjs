import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOLS, parseSteps, interpolateAt, lactateResults, evaluateTest, diagnosticTrends, judge, contextLabel, bodyWeightAt } from '../js/core/analytics/diagnostics.js';
import { PARAMETERS } from '../js/core/catalog.js';
import { allDataPoints } from '../js/core/dataPoints.js';

test('every protocol field and computed output is in the catalog', () => {
  for (const [id, p] of Object.entries(PROTOCOLS)) {
    for (const f of p.fields) if (!f.raw) assert.ok(PARAMETERS[f.key], `${id}.${f.key}`);
  }
  for (const k of ['rsi', 'eur', 'e1rm', 'relativeStrength', 'isometricForceRel', 'lt1Pace', 'lt2Pace', 'lt1Speed', 'lt2Speed', 'lt1HeartRate', 'lt2HeartRate', 'vo2max', 'vo2maxAbs', 'ftp', 'distancePerStroke', 'strokeRate', 'swolf', 'tiffeneau']) assert.ok(PARAMETERS[k], k);
});

test('lactate steps: parsing and 2/4 mmol interpolation', () => {
  const steps = parseSteps('1:24,0; 1,2; 138\n1:19,0 1,6 151\n1:15,0; 2,6; 163\n1:11,5; 4,4; 174\nquatsch', 'swim');
  assert.equal(steps.length, 4);
  assert.equal(steps[0].x, 84);
  const l4 = interpolateAt(steps, 4);
  assert.ok(Math.abs(l4.x - (75 + (4 - 2.6) / (4.4 - 2.6) * (71.5 - 75))) < 1e-9);
  const r = lactateResults(steps, 'swim');
  assert.ok(r.lt1Pace < 79 && r.lt1Pace > 75);
  assert.equal(r.lactateMax, 4.4);
  const watts = lactateResults(parseSteps('150; 1,0\n200; 1,8\n250; 3,0\n300; 5,0', 'power'), 'power');
  assert.equal(Math.round(watts.lt2Speed), 275);
  assert.equal(interpolateAt([{ x: 1, lactate: 1 }, { x: 2, lactate: 1.5 }], 4), null);
});

test('evaluateTest computes derived values', () => {
  const j = evaluateTest('jump', { cmjHeight: 44, sjHeight: 40, dropJumpHeight: 40, groundContactTime: 200 });
  assert.equal(j.values.rsi, 2);
  assert.equal(j.values.eur, 1.1);
  assert.deepEqual(j.computed.sort(), ['eur', 'rsi']);
  const s = evaluateTest('strength', { lift: 'squat', rm5: 120 }, { bodyWeight: 80 });
  assert.equal(s.values.e1rm, 140);
  assert.equal(s.values.relativeStrength, 1.75);
  const v = evaluateTest('vo2', { vo2maxAbs: 4.8 }, { bodyWeight: 80 });
  assert.equal(v.values.vo2max, 60);
  const e = evaluateTest('economy', { distance: '50', pool: '25', swimRepTime: 30, strokes: 30 });
  assert.equal(e.values.distancePerStroke, 50 / 30);
  assert.equal(e.values.swolf, 30);
  assert.equal(e.values.strokes, undefined, 'raw inputs are not parameters');
  assert.equal(evaluateTest('ftp', { power20: 300 }).values.ftp, 285);
  assert.equal(Math.round(evaluateTest('lungs', { fev1: 4, vitalCapacity: 5 }).values.tiffeneau), 80);
});

test('trends: better/worse respects direction and context', () => {
  assert.equal(judge('sprintTime', 11, 10.8), 'better');
  assert.equal(judge('cmjHeight', 45, 43), 'worse');
  assert.equal(judge('cmjHeight', 45, 45.2), 'same');
  assert.equal(judge('eur', 1, 1.2), null);
  const mk = (id, date, protocol, inputs) => ({ id, date, protocol, inputs, ...evaluateTest(protocol, inputs) });
  const list = [
    mk('a', '2026-10-01T12:00:00Z', 'sprint', { distance: '25', start: 'Block', stroke: 'Freistil', sprintTime: 11 }),
    mk('b', '2026-11-01T12:00:00Z', 'sprint', { distance: '15', start: 'Block', stroke: 'Freistil', sprintTime: 6.5 }),
    mk('c', '2026-12-01T12:00:00Z', 'sprint', { distance: '25', start: 'Block', stroke: 'Freistil', sprintTime: 10.8 }),
    { id: 'bad', protocol: 'nope', date: '2026-12-01' }
  ];
  const t = diagnosticTrends(list);
  assert.equal(t.length, 2, '15 m and 25 m are compared separately');
  const t25 = t.find((x) => x.context.startsWith('25'));
  assert.equal(t25.points.length, 2);
  assert.equal(t25.verdict, 'better');
  assert.ok(t25.isBest);
  assert.equal(contextLabel(list[0]), '25 m · Startblock · Freistil');
});

test('diagnostics show up in the data-point export', () => {
  const data = { settings: { diagnostics: [{ id: 'x', date: '2026-12-01T12:00:00Z', protocol: 'jump', inputs: {}, values: { cmjHeight: 45, rsi: 2 }, computed: ['rsi'], context: '' }] } };
  const rows = allDataPoints(data, { now: new Date('2026-12-10') });
  const rsi = rows.find((r) => r.parameter === 'rsi');
  assert.ok(rsi);
  assert.match(rsi.session, /Sprungtest/);
  assert.equal(bodyWeightAt({ measurements: [{ kind: 'bodyWeight', value: 80, measuredAt: '2026-11-01' }] }, '2026-12-01'), 80);
});
