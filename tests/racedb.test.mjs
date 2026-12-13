import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEvent, eventName, halves, lapsFromCumulative, annotateResults, bestTimesTable, competitions, seasonOf, raceDayContext, validQualifications } from '../js/core/analytics/raceDb.js';

const R = (id, event, time, date, extra = {}) => ({ id, event, course: '25m', resultType: 'official', timeSeconds: time, date, splitsSeconds: [], competition: 'BM', ...extra });

test('parseEvent and eventName for any distance', () => {
  assert.deepEqual(parseEvent('100 m Freistil'), { distance: 100, stroke: 'freestyle', relay: false });
  assert.deepEqual(parseEvent('15m Schmetterling'), { distance: 15, stroke: 'butterfly', relay: false });
  assert.equal(parseEvent('150 m Lagen').stroke, 'medley');
  assert.equal(parseEvent('4×50 m Freistil Staffel').relay, true);
  assert.equal(parseEvent('4×50 m Freistil Staffel').distance, null);
  assert.equal(eventName(75, 'backstroke'), '75 m Rücken');
});

test('halves from lap splits, single half split, cumulative conversion', () => {
  assert.deepEqual(halves({ timeSeconds: 53.0, splitsSeconds: [12.0, 13.5, 13.5, 14.0] }), { first: 25.5, second: 27.5, diff: 2, diffPct: 7.8 });
  assert.deepEqual(halves({ timeSeconds: 53.0, splitsSeconds: [25.2] }), { first: 25.2, second: 27.8, diff: 2.6, diffPct: 10.3 });
  assert.equal(halves({ timeSeconds: 53.0, splitsSeconds: [12, 13, 14] }), null);
  assert.deepEqual(lapsFromCumulative([12.1, 25.4, 39, 53]), [12.1, 13.3, 13.6, 14]);
  assert.equal(lapsFromCumulative([12, 11]), null);
});

test('PB / SB flags, improvement %, season split on 1 September', () => {
  assert.equal(seasonOf('2026-08-31T12:00:00').key, '2025/26');
  assert.equal(seasonOf('2026-09-01T12:00:00').key, '2026/27');
  const rs = [R('a', '100 m Freistil', 56.0, '2026-03-01T12:00:00Z'), R('b', '100 m Freistil', 55.0, '2026-06-01T12:00:00Z'), R('c', '100 m Freistil', 55.6, '2026-10-01T12:00:00Z'), R('d', '100 m Freistil', 55.3, '2026-11-01T12:00:00Z'), R('t', '100 m Freistil', 54.0, '2026-11-02T12:00:00Z', { resultType: 'trainingTest' })];
  const a = annotateResults(rs);
  assert.equal(a.get('a').firstResult, true);
  assert.equal(a.get('b').isPB, true);
  assert.equal(a.get('b').improvementPct, 1.8);
  assert.equal(a.get('c').isPB, false);
  assert.equal(a.get('d').isSB, true);
  assert.equal(a.get('t').firstResult, true); // test times are rated separately
  const q = validQualifications([{ id: 'q1', name: 'DM', event: '100 m Freistil', course: '25m', seconds: 55.2 }, { name: 'x' }]);
  const rows = bestTimesTable(rs, q, new Date('2026-12-01T12:00:00'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].pb.id, 'b');
  assert.equal(rows[0].sb.id, 'd');
  assert.equal(rows[0].seasonAverage, 55.45);
  assert.equal(rows[0].officialOnly, true);
  assert.equal(rows[0].qualifications[0].achieved, true);
  assert.equal(rows[0].improvementPct, 1.8);
  const comps = competitions(rs);
  assert.equal(comps.length, 5);
});

test('race-day context picks up recovery, HRV vs baseline and plan phase', () => {
  const day = '2026-12-12T09:00:00';
  const m = [];
  for (let i = 1; i <= 20; i++) m.push({ kind: 'hrv', value: 80, measuredAt: new Date(new Date(day) - i * 864e5).toISOString() });
  m.push({ kind: 'hrv', value: 92, measuredAt: '2026-12-12T06:00:00' }, { kind: 'recoveryScore', value: 88, measuredAt: '2026-12-12T06:00:00' });
  const plans = [{ status: 'active', name: 'P', periodization: [{ weekNumber: 4, startDate: '2026-12-07T00:00:00', endDate: '2026-12-13T00:00:00', phase: 'taper', phaseTitle: 'Taper' }] }];
  const ctx = raceDayContext({ measurements: m, plans, activities: [], wellness: [] }, day);
  assert.equal(ctx.recovery, 88);
  assert.equal(ctx.hrv, 92);
  assert.equal(ctx.hrvBaseline, 80);
  assert.equal(ctx.phase, 'Taper');
  assert.equal(ctx.suggestedTaper, 'full');
});
