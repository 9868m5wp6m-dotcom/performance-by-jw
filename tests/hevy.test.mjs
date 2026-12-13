// Hevy API mapping and the Worker's Hevy route (auth, allow-list) with a mocked fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapHevyWorkout, hevyId, sameSession } from '../js/core/import/hevy.js';

const sample = {
  id: 'b459cba5-cd6d-463c-abd6-54f8eafcadcb', title: 'Training 3', description: 'gut', start_time: '2026-12-12T17:41:00Z', end_time: '2026-12-12T19:01:00Z', updated_at: '2026-12-12T19:05:00Z',
  exercises: [
    { index: 0, title: 'Rudermaschine', sets: [{ index: 0, type: 'normal', distance_meters: 400, duration_seconds: 90, reps: null, weight_kg: null }] },
    { index: 1, title: 'Klimmzug (Gewichtet)', sets: [{ index: 0, type: 'warmup', weight_kg: 0, reps: 8 }, { index: 1, type: 'normal', weight_kg: 20, reps: 5, rpe: 7.5 }] },
    { index: 2, title: 'Wadenheben', sets: [{ index: 0, type: 'failure', weight_kg: 162, reps: 25 }, { index: 1, type: 'dropset', weight_kg: 100, reps: 12 }] }
  ]
};

test('maps a Hevy workout (set types, RPE → RIR, cardio as note)', () => {
  const w = mapHevyWorkout(sample);
  assert.equal(w.id, hevyId(sample.id)); assert.equal(w.origin, 'hevy'); assert.equal(w.trainingDay, 'Training 3');
  assert.equal(w.sets.length, 4);
  assert.deepEqual(w.sets.map((s) => [s.exercise, s.setType, s.weightKg, s.reps, s.rir, s.completed]), [
    ['Klimmzug (Gewichtet)', 'warmup', 0, 8, null, false], ['Klimmzug (Gewichtet)', 'working', 20, 5, 3, true],
    ['Wadenheben', 'failure', 162, 25, 0, true], ['Wadenheben', 'working', 100, 12, null, true]]);
  assert.match(w.notes, /Rudermaschine: 400 m · 1:30 min/);
  assert.equal(w.durationMinutes, 80);
  assert.equal(mapHevyWorkout({ id: 'x', start_time: 'kaputt' }), null);
  assert.ok(sameSession([{ id: 'a', origin: 'text-import', date: '2026-12-12T17:45:00Z' }], w));
  assert.equal(sameSession([{ id: 'a', origin: 'text-import', date: '2026-12-12T19:45:00Z' }], w), null);
});

test('worker: Hevy route needs the app key, only read paths, adds api-key header', async () => {
  const { default: worker } = await import('../whoop/worker.js');
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => { calls.push({ url: String(url), headers: opt?.headers }); return new Response(JSON.stringify({ workout_count: 7 }), { status: 200 }); };
  try {
    const env = { HEVY_API_KEY: 'hevy-secret', HEVY_APP_KEY: 'appkey-1234567890abcdef', WHOOP_CLIENT_SECRET: 'x' };
    const req = (path, key, origin = 'https://9868m5wp6m-dotcom.github.io') => new Request(`https://w.example${path}`, { headers: { Origin: origin, ...(key ? { 'X-App-Key': key } : {}) } });
    assert.equal((await worker.fetch(req('/hevy/v1/workouts/count', 'falsch-falsch-falsch-1'), env)).status, 401);
    assert.equal((await worker.fetch(req('/hevy/v1/workouts/count'), env)).status, 401);
    assert.equal((await worker.fetch(req('/hevy/v1/routines', env.HEVY_APP_KEY), env)).status, 404);
    assert.equal((await worker.fetch(req('/hevy/v1/workouts/count', env.HEVY_APP_KEY, 'https://evil.example'), env)).status, 403);
    assert.equal((await worker.fetch(req('/hevy/v1/workouts/count', env.HEVY_APP_KEY), { WHOOP_CLIENT_SECRET: 'x' })).status, 501);
    assert.equal(calls.length, 0, 'nothing forwarded so far');
    const ok = await worker.fetch(req('/hevy/v1/workouts/events?page=1&pageSize=10&since=2026-12-01T00:00:00Z&evil=1', env.HEVY_APP_KEY), env);
    assert.equal(ok.status, 200);
    assert.equal(calls[0].url, 'https://api.hevyapp.com/v1/workouts/events?page=1&pageSize=10&since=2026-12-01T00%3A00%3A00Z');
    assert.equal(calls[0].headers['api-key'], 'hevy-secret');
    const ping = await (await worker.fetch(req('/ping'), env)).json();
    assert.equal(ping.hevy, true); assert.equal(JSON.stringify(ping).includes('hevy-secret'), false);
  } finally { globalThis.fetch = realFetch; }
});
