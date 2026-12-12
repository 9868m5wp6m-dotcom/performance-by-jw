// WHOOP API mapping and the Cloudflare Worker proxy (with a mocked fetch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapWhoopRecords } from '../js/core/import/whoop.js';
import { parseWhoopCSV } from '../js/core/import/providers.js';
import worker from '../whoop/worker.js';

const cycles = [{ id: 93845, start: '2026-12-09T22:15:00.000Z', end: '2026-12-10T22:30:00.000Z', score_state: 'SCORED', score: { strain: 12.345, kilojoule: 12552, average_heart_rate: 70, max_heart_rate: 160 } },
  { id: 93846, start: '2026-12-10T22:30:00.000Z', score_state: 'PENDING_SCORE' }];
const recoveries = [{ cycle_id: 93845, sleep_id: 'sleep-a', created_at: '2026-12-10T06:40:00.000Z', score_state: 'SCORED', score: { recovery_score: 66, resting_heart_rate: 51, hrv_rmssd_milli: 72.456 } }];
const sleeps = [
  { id: 'sleep-a', start: '2026-12-09T22:15:00.000Z', nap: false, score_state: 'SCORED', score: { stage_summary: { total_light_sleep_time_milli: 14_400_000, total_slow_wave_sleep_time_milli: 5_400_000, total_rem_sleep_time_milli: 7_200_000, total_awake_time_milli: 1_800_000, disturbance_count: 7 }, sleep_needed: { baseline_milli: 28_800_000, need_from_sleep_debt_milli: 1_800_000, need_from_recent_strain_milli: 900_000, need_from_recent_nap_milli: 0 }, sleep_performance_percentage: 91, respiratory_rate: 15.43 } },
  { id: 'nap-1', start: '2026-12-10T13:00:00.000Z', nap: true, score_state: 'SCORED', score: { stage_summary: {}, sleep_performance_percentage: 50 } }
];

test('maps scored WHOOP records to measurements on the cycle day', () => {
  const { samples, errors } = mapWhoopRecords({ cycles, recoveries, sleeps });
  assert.deepEqual(errors, []);
  const by = Object.fromEntries(samples.map((s) => [s.kind, s]));
  assert.equal(samples.length, 16, 'pending cycle and nap are skipped');
  const v = (k) => samples.find((x) => x.kind === k)?.value;
  assert.equal(v('deepSleep'), 1.5); assert.equal(v('remSleep'), 2); assert.equal(v('awakeTime'), 0.5);
  assert.equal(v('sleepDisturbances'), 7); assert.equal(v('sleepNeed'), 8.75); assert.equal(v('sleepDebt'), 0.5);
  assert.equal(by.dayAverageHeartRate.value, 70);
  assert.equal(by.strain.value, 12.3);
  assert.equal(by.caloriesExpended.value, 3000);
  assert.equal(by.caloriesExpended.isEstimate, true);
  assert.equal(by.recoveryScore.value, 66);
  assert.equal(by.hrv.value, 72.5);
  assert.equal(by.sleepDuration.value, 7.5);
  assert.equal(by.respiratoryRate.value, 15.4);
  for (const s of samples) {
    assert.equal(s.origin, 'whoop');
    assert.equal(s.externalID, `whoop:${s.kind}:2026-12-09`, 'keyed to the local day the cycle started');
  }
});

test('API and CSV import produce the same external IDs (no duplicates)', () => {
  const csv = 'Cycle start time,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms)\n2026-12-09 23:15:00,66,51,72\n';
  const fromCSV = parseWhoopCSV(csv).samples.map((s) => s.externalID).sort();
  const fromAPI = mapWhoopRecords({ cycles, recoveries }).samples.filter((s) => ['recoveryScore', 'restingHeartRate', 'hrv'].includes(s.kind)).map((s) => s.externalID).sort();
  assert.deepEqual(fromAPI, fromCSV);
});

test('worker contains no hard-coded secret', () => {
  const src = readFileSync(new URL('../whoop/worker.js', import.meta.url), 'utf8');
  assert.ok(!/client_secret:\s*['"]/i.test(src));
  assert.match(src, /env\.WHOOP_CLIENT_SECRET/);
});

const ORIGIN = 'https://9868m5wp6m-dotcom.github.io';
const req = (path, init = {}) => new Request(`https://whoop-proxy.test.workers.dev${path}`, { ...init, headers: { Origin: ORIGIN, ...(init.headers || {}) } });

async function withFetch(mock, fn) {
  const orig = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return mock(url, init); };
  try { return await fn(calls); } finally { globalThis.fetch = orig; }
}

test('worker rejects foreign origins and unknown paths', async () => {
  const foreign = await worker.fetch(new Request('https://x.workers.dev/v2/cycle', { headers: { Origin: 'https://evil.example' } }), {});
  assert.equal(foreign.status, 403);
  const unknown = await worker.fetch(req('/v2/user/delete', { headers: { Authorization: 'Bearer abc' } }), {});
  assert.equal(unknown.status, 404);
  const pre = await worker.fetch(req('/token', { method: 'OPTIONS' }), {});
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), ORIGIN);
});

test('worker exchanges a code with the secret from env and fixed redirect URI', async () => {
  await withFetch(async () => new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }), { status: 200 }), async (calls) => {
    const res = await worker.fetch(req('/token', { method: 'POST', body: JSON.stringify({ code: 'c1' }), headers: { 'Content-Type': 'application/json' } }), { WHOOP_CLIENT_SECRET: 's3cr3t' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).access_token, 'a');
    assert.equal(calls[0].url, 'https://api.prod.whoop.com/oauth/oauth2/token');
    const body = new URLSearchParams(calls[0].init.body);
    assert.equal(body.get('grant_type'), 'authorization_code');
    assert.equal(body.get('client_secret'), 's3cr3t');
    assert.equal(body.get('redirect_uri'), 'https://9868m5wp6m-dotcom.github.io/performance-by-jw/');
  });
  await withFetch(async (url, init) => (init.headers.Authorization ? new Response('{"access_token":"b"}', { status: 200 }) : new Response('{"error":"invalid_client"}', { status: 401 })), async (calls) => {
    const res = await worker.fetch(req('/token', { method: 'POST', body: JSON.stringify({ code: 'c1' }) }), { WHOOP_CLIENT_SECRET: ' s3cr3t \n' });
    assert.equal(res.status, 200, 'falls back to HTTP Basic auth');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].init.headers.Authorization, `Basic ${btoa('718aee4b-a377-435a-a1d4-768f00377211:s3cr3t')}`);
    assert.ok(!new URLSearchParams(calls[1].init.body).has('client_secret'));
  });
  const missing = await worker.fetch(req('/token', { method: 'POST', body: '{"code":"c"}' }), {});
  assert.equal(missing.status, 500);
});

test('worker forwards read-only API calls with the bearer token', async () => {
  await withFetch(async () => new Response('{"records":[]}', { status: 200 }), async (calls) => {
    const res = await worker.fetch(req('/v2/recovery?start=2026-12-01T00:00:00.000Z&limit=25', { headers: { Authorization: 'Bearer tok.en' } }), {});
    assert.equal(res.status, 200);
    assert.equal(calls[0].url, 'https://api.prod.whoop.com/developer/v2/recovery?start=2026-12-01T00:00:00.000Z&limit=25');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok.en');
  });
});

import { mapWhoopWorkouts, activityFor, sportKind } from '../js/core/import/whoop.js';

test('maps WHOOP workouts with heart rate and zones, matches them to logged training', () => {
  const { activities, errors } = mapWhoopWorkouts([
    { id: 'w1', start: '2026-12-10T16:05:00.000Z', end: '2026-12-10T17:10:00.000Z', sport_name: 'weightlifting', score_state: 'SCORED', score: { strain: 9.84, average_heart_rate: 118.4, max_heart_rate: 168, kilojoule: 1673.6, percent_recorded: 100, zone_durations: { zone_zero_milli: 600000, zone_one_milli: 1200000, zone_two_milli: 1500000, zone_three_milli: 450000, zone_four_milli: 150000, zone_five_milli: 0 } } },
    { id: 'w2', start: '2026-12-11T06:00:00.000Z', end: '2026-12-11T07:00:00.000Z', sport_name: 'swimming', score_state: 'SCORED', score: { strain: 12, average_heart_rate: 140, max_heart_rate: 182, kilojoule: 2000 } },
    { id: 'w3', start: '2026-12-11T09:00:00.000Z', end: '2026-12-11T09:30:00.000Z', sport_name: 'running', score_state: 'PENDING_SCORE' }
  ]);
  assert.deepEqual(errors, []);
  assert.equal(activities.length, 2);
  const lift = activities[0];
  assert.equal(lift.id, 'whoop-w1'); assert.equal(lift.averageHeartRate, 118); assert.equal(lift.kilocalories, 400); assert.equal(lift.strain, 9.8);
  assert.deepEqual(lift.zoneMinutes, [10, 20, 25, 7.5, 2.5, 0]);
  assert.equal(sportKind('weightlifting'), 'strength'); assert.equal(sportKind('swimming'), 'swim'); assert.equal(sportKind('running'), 'cardio'); assert.equal(sportKind('cycling'), 'cardio'); assert.equal(sportKind('rowing'), 'cardio'); assert.equal(sportKind('walking'), 'other'); assert.equal(sportKind('yoga'), 'other');
  assert.equal(activityFor({ date: '2026-12-10T16:00:00.000Z' }, 'strength', activities)?.id, 'whoop-w1', 'logged 5 min before WHOOP start');
  assert.equal(activityFor({ date: '2026-12-11T06:20:00.000Z' }, 'swim', activities)?.id, 'whoop-w2');
  assert.equal(activityFor({ date: '2026-12-11T06:20:00.000Z' }, 'strength', activities), null, 'a swim is never matched to a gym session');
  assert.equal(activityFor({ date: '2026-12-12T16:00:00.000Z' }, 'strength', activities), null);
});
