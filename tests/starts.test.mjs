import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSwimSession, makeSwimStart } from '../js/core/model.js';
import { startSummary, allStarts } from '../js/core/analytics/starts.js';
import { csvTables } from '../js/core/backup.js';

const session = (id, date, starts, extra = {}) => ({ id, date, courseMeters: 25, title: 'Sprint', planned: false, reps: [], starts: starts.map((x) => makeSwimStart(x)), ...extra });

test('swim session with starts validates; invalid start values are rejected', () => {
  assert.doesNotThrow(() => validateSwimSession(session('a', '2026-12-01T17:00:00', [{ type: 'track', time15Seconds: 6.9, breakoutMeters: 11, dolphinKicks: 5 }])));
  assert.throws(() => validateSwimSession(session('a', '2026-12-01T17:00:00', [{ type: 'track', time15Seconds: 1.2 }])), /15 m/);
  assert.throws(() => validateSwimSession(session('a', '2026-12-01T17:00:00', [{ type: 'track', breakoutMeters: 18 }])), /Auftauchweite/);
  assert.throws(() => validateSwimSession(session('a', '2026-12-01T17:00:00', [{ type: 'track' }])), /mindestens einen Wert/);
  assert.throws(() => validateSwimSession(session('a', '2026-12-01T17:00:00', [{ type: 'track', time15Seconds: 7 }], { planned: true })), /Geplante/);
  assert.doesNotThrow(() => validateSwimSession({ id: 'old', date: '2026-12-01T17:00:00', courseMeters: 25, title: 'Alt', planned: false, reps: [] }), 'old sessions without starts stay valid');
});

test('startSummary: best, recent mean vs. previous, per type and per session', () => {
  const now = new Date('2026-12-13T12:00:00');
  const swims = [];
  for (let i = 0; i < 10; i++) {
    const d = new Date('2026-11-01T17:00:00'); d.setDate(d.getDate() + i * 3);
    swims.push(session(`s${i}`, d.toISOString(), [{ type: 'track', time15Seconds: 7.5 - i * 0.05, breakoutMeters: 10 + i * 0.1, dolphinKicks: 5 }, { type: 'track', time15Seconds: 7.6 - i * 0.05 }]));
  }
  swims.push(session('bk', '2026-12-10T17:00:00', [{ type: 'backstroke', stroke: 'backstroke', time15Seconds: 7.9 }]));
  swims.push(session('plan', '2026-12-11T17:00:00', [], { planned: true }));
  const sum = startSummary(swims, { now });
  assert.equal(sum.count, 21);
  assert.equal(sum.sessions, 11);
  const track = sum.byType.find((t) => t.type === 'track');
  assert.equal(track.count, 20);
  assert.ok(Math.abs(track.best.time15Seconds - 7.05) < 1e-9);
  assert.equal(track.series.length, 10, 'one point per session (best start)');
  assert.ok(track.recentMean < track.previousMean, 'getting faster');
  assert.equal(sum.byType.find((t) => t.type === 'backstroke').count, 1);
  assert.equal(allStarts(swims)[0].sessionId, 'bk');
});

test('CSV export has a table for starts', () => {
  const t = csvTables({ swims: [session('a', '2026-12-01T17:00:00', [{ type: 'grab', time15Seconds: 7.1 }])] });
  assert.match(t.startspruenge, /grab/);
  assert.match(t.startspruenge, /7\.1/);
});
