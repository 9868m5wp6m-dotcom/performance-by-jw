// Coach chat and the "Zusammenhänge" tab must use the same, strict analysis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coachAnswer } from '../js/core/analytics/coach.js';
import { relationships, MIN_PAIRS } from '../js/core/analytics/patterns.js';
import { generateSampleData } from '../js/core/sample.js';
import { empty, wellness, swim } from './helpers.mjs';
import { makeSwimRep } from '../js/core/model.js';

const now = new Date('2026-12-01T12:00:00Z');

test('chat reports no relationship from only a handful of days', () => {
  const data = empty();
  // 6 days with a perfect link – the old chat (≥ 5 pairs, Pearson) would have reported r ≈ 1
  for (let i = 0; i < 6; i++) {
    const day = new Date(now.getTime() - (i + 1) * 86_400_000);
    data.wellness.push(wellness(day, { legFatigue: 3 + i }));
    data.swims.push(swim(day, [makeSwimRep({ distanceMeters: 100 + 50 * i, repetitions: 1, stroke: 'freestyle', intensity: 'sprint', completed: true })]));
  }
  const a = coachAnswer('Gibt es Zusammenhänge?', data, now);
  assert.match(a.text, new RegExp(`mindestens ${MIN_PAIRS} Tage`));
  assert.doesNotMatch(a.text, /r =/);
  assert.match(a.confidenceNote, /keine Ursache/);
});

test('chat lists exactly what the tab finds', () => {
  const data = generateSampleData(now, 30);
  const rel = relationships(data, { days: 180, now });
  const a = coachAnswer('Welche Korrelation gibt es?', data, now);
  if (rel.relevant.length) {
    assert.match(a.text, new RegExp(`\\(${rel.relevant.length} von ${rel.tested} geprüften\\)`));
    assert.equal((a.text.match(/^• /gm) || []).length, Math.min(5, rel.relevant.length));
  } else if (rel.tested) {
    assert.match(a.text, new RegExp(`${rel.tested} mögliche Zusammenhänge geprüft`));
  } else {
    assert.match(a.text, /fehlen noch Daten/);
  }
});
