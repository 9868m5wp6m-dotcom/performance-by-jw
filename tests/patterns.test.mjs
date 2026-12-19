import test from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, periodReport, anomalies } from '../js/core/analytics/reports.js';
import { spearman, relationships, findingText, athleteProfile, forecastEvent, forecasts, tQuantile, tCdf, MIN_PAIRS } from '../js/core/analytics/patterns.js';
import { generateSampleData } from '../js/core/sample.js';

const now = new Date('2026-12-10T18:00:00');

test('period ranges: week, month, quarter, season', () => {
  const w = periodRange('week', 0, now);
  assert.equal(w.start.getDay(), 1);
  assert.equal(w.partial, true);
  assert.equal(periodRange('week', -1, now).end.getTime(), w.start.getTime());
  const m = periodRange('month', -1, now);
  assert.equal(m.start.getMonth(), 10); assert.equal(m.end.getMonth(), 11);
  assert.match(m.label, /November 2026/);
  const q = periodRange('quarter', 0, now);
  assert.equal(q.start.getMonth(), 9); assert.equal(q.label, 'Q4 2026');
  const s = periodRange('season', 0, now);
  assert.equal(s.start.getMonth(), 8); assert.equal(s.start.getFullYear(), 2026);
  assert.equal(periodRange('season', 0, new Date('2027-03-01')).start.getFullYear(), 2026);
});

test('period report aggregates and compares', () => {
  const data = { measurements: [], swims: [], strength: [], races: [], meals: [], wellness: [], activities: [], settings: {} };
  for (let d = 1; d <= 30; d++) data.measurements.push({ kind: 'hrv', value: d <= 15 ? 60 : 70, unit: 'ms', measuredAt: new Date(2026, 10, d, 7).toISOString(), origin: 'whoop' });
  const rep = periodReport(data, { kind: 'month', offset: -1, now });
  const hrv = rep.sections.flatMap((s) => s.rows).find((r) => r.param === 'hrv');
  assert.equal(hrv.current, 65);
  assert.equal(hrv.previous, null);
  const half = periodReport(data, { kind: 'week', offset: -3, now });
  assert.ok(half.sections.length);
});

test('spearman and relationships', () => {
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  const data = generateSampleData(now);
  const rel = relationships(data, { now });
  assert.ok(rel.findings.length > 0);
  const keys = rel.relevant.map((f) => `${f.outcome}|${f.domain}`);
  assert.equal(new Set(keys).size, keys.length, 'one finding per outcome + domain');
  for (const f of rel.relevant) { assert.ok(f.n >= 8); assert.ok(f.consistent); assert.match(findingText(f), /besser|schlechter/); }
  const alc = rel.findings.find((f) => f.predictor === 'alcoholNext' && f.outcome === 'hrvNext');
  assert.ok(alc && alc.binary && !alc.goodWhenHigh, 'alcohol nights → lower HRV in demo data');
});

test('profile and anomalies run on sample data', () => {
  const data = generateSampleData(now);
  const p = athleteProfile(data, { now });
  assert.ok(p.sections.some((s) => s.title.startsWith('Erholung')));
  assert.ok(Array.isArray(anomalies(data, { now })));
});

test('forecast: trend, cap and goal probability', () => {
  const races = [
    { event: '50 m Freistil', course: '25m', resultType: 'official', date: '2026-01-10T10:00:00Z', timeSeconds: 24.6 },
    { event: '50 m Freistil', course: '25m', resultType: 'official', date: '2026-04-10T10:00:00Z', timeSeconds: 24.3 },
    { event: '50 m Freistil', course: '25m', resultType: 'official', date: '2026-07-10T10:00:00Z', timeSeconds: 24.0 },
    { event: '50 m Freistil', course: '25m', resultType: 'official', date: '2026-10-10T10:00:00Z', timeSeconds: 23.8 }
  ];
  const f = forecastEvent(races, { event: '50 m Freistil', course: '25m', date: '2027-01-10T10:00:00Z', target: 23.5, now });
  assert.equal(f.enough, true);
  assert.ok(f.predicted < 23.8 && f.predicted > 23.8 - 23.8 * 0.005 * 3.2, 'improves, but at most ~0.5 %/month');
  assert.ok(f.low < f.predicted && f.high > f.predicted);
  assert.equal(f.probability, null, 'no goal probability from only 4 results');
  assert.equal(f.probabilityNeeds, 6);
  const more = [
    { event: '50 m Freistil', course: '25m', resultType: 'official', date: '2025-06-10T10:00:00Z', timeSeconds: 24.9 },
    { event: '50 m Freistil', course: '25m', resultType: 'official', date: '2025-10-10T10:00:00Z', timeSeconds: 24.7 },
    { event: '50 m Freistil', course: '25m', resultType: 'official', date: '2026-03-10T10:00:00Z', timeSeconds: 24.5 },
    ...races
  ];
  const g = forecastEvent(more, { event: '50 m Freistil', course: '25m', date: '2027-01-10T10:00:00Z', target: 23.5, now });
  assert.ok(g.probability > 0 && g.probability < 1);
  assert.equal(g.probabilityNeeds, null);
  assert.ok(g.high - g.low < f.high - f.low, 'more results → narrower band');
  const three = forecastEvent(races.slice(1), { event: '50 m Freistil', course: '25m', date: '2027-01-10T10:00:00Z', now });
  assert.ok(three.high - three.low > f.high - f.low, 'fewer results → wider band');
  assert.equal(forecastEvent(races.slice(0, 2), { event: '50 m Freistil', course: '25m', date: '2027-01-10', now }).enough, false);
  const list = forecasts({ races, goals: [] }, { now });
  assert.equal(list.length, 1);
});

test('student t helpers match table values', () => {
  assert.ok(Math.abs(tQuantile(0.975, 10) - 2.228) < 0.002);
  assert.ok(Math.abs(tQuantile(0.8413, 1) - 1.837) < 0.002);
  assert.ok(Math.abs(tCdf(0, 4) - 0.5) < 1e-9);
  assert.ok(Math.abs(tCdf(-2.228, 10) - 0.025) < 0.001);
});

test('profile note names the real minimum for relationships', () => {
  const p = athleteProfile({ measurements: [], swims: [], strength: [], wellness: [], races: [], goals: [] }, { now: new Date('2026-12-01T10:00:00Z') });
  assert.ok(p.minDataNote.includes(String(MIN_PAIRS)));
});
