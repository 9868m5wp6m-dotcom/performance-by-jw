// Backup/restore, migrations, Swift-export conversion, CSV escaping, provider imports and the repository layer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, inspectBackup, migrateBackup, csvTables, emptyData, BACKUP_FORMAT } from '../js/core/backup.js';
import { csvEscape, parseCSV, parseFlexibleDate } from '../js/core/import/csv.js';
import { parseWhoopCSV, parseMeasurementCSV, parseHevyCSV } from '../js/core/import/providers.js';
import { generateSampleData } from '../js/core/sample.js';
import { DATA_SCHEMA_VERSION } from '../js/core/model.js';
import { swim, workout, meas, wellness, race, vbt, installLocalStorage } from './helpers.mjs';

test('backup round-trip keeps every collection and validates records', () => {
  const sample = generateSampleData(new Date('2026-06-15T12:00:00'));
  const settings = sample.settings; delete sample.settings;
  const backup = buildBackup({ ...sample, settings });
  const report = inspectBackup(JSON.stringify(backup));
  assert.equal(report.ok, true);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.invalid, {});
  for (const c of ['measurements', 'swims', 'strength', 'meals', 'wellness', 'races', 'plans', 'goals', 'vbt']) {
    assert.equal(report.backup.data[c].length, sample[c].length, c);
  }
  assert.equal(report.backup.settings.targets.calories, settings.targets.calories);
});

test('invalid backups are rejected without data; invalid records and orphan VBT are dropped with a warning', () => {
  assert.equal(inspectBackup('{not json').ok, false);
  assert.equal(inspectBackup(JSON.stringify({ hello: 1 })).ok, false);
  const data = emptyData();
  const w = workout('2026-01-01T07:00:00', [{ exercise: 'Bank', reps: 5, weightKg: 80 }]);
  data.strength.push(w);
  data.vbt.push(vbt(w.id, w.sets[0].id, 'Bank', 80, 0.6, '2026-01-01T07:01:00'), vbt('missing', null, 'Bank', 80, 0.6, '2026-01-01T07:01:00'));
  data.wellness.push(wellness('2026-01-01T07:00:00', { fatigue: 12 }));
  data.measurements.push(meas('hrv', 60, '2026-01-01T07:00:00', { unit: 'ms' }), meas('hrv', 60, '2026-01-01T07:00:00', { unit: 'ms', id: 'dup' }), meas('hrv', 61, '2026-01-02T07:00:00', { unit: 'ms', id: 'dup' }));
  const r = inspectBackup(buildBackup(data));
  assert.equal(r.ok, true);
  assert.equal(r.backup.data.vbt.length, 1);
  assert.equal(r.invalid.wellness, 1);
  assert.equal(r.backup.data.measurements.length, 2, 'duplicate id skipped');
  assert.ok(r.warnings.some((x) => /ohne zugehöriges Kraftworkout/.test(x)));
});

test('migrations: schema 0 backups are upgraded, newer schemas are refused', () => {
  const old = { format: BACKUP_FORMAT, schemaVersion: 0, data: { races: [{ id: 'r', splits: [11, 12] }] } };
  const { backup, applied } = migrateBackup(old);
  assert.equal(backup.schemaVersion, DATA_SCHEMA_VERSION);
  assert.deepEqual(backup.data.races[0].splitsSeconds, [11, 12]);
  assert.equal(backup.data.races[0].splits, undefined);
  assert.deepEqual(applied, ['0 → 1']);
  assert.throws(() => migrateBackup({ ...old, schemaVersion: 99 }), /neueren App-Version/);
  assert.equal(old.data.races[0].splits.length, 2, 'input not mutated');
});

test('Swift export bundle is converted to the web format', () => {
  const swift = {
    exportedAt: '2026-01-10T10:00:00Z',
    measurements: [{ id: 'M1', kind: 'bodyWeight', value: 80, unit: 'kg', measuredAt: '2026-01-01T07:00:00Z', origin: 'manual', isEstimate: false }],
    swims: [{ id: 'S1', date: '2026-01-02T17:00:00Z', courseMeters: 50, title: 'Swift', planned: false, reps: [{ id: 'R1', distanceMeters: 100, stroke: 'freestyle', intensity: 'aerobic1', restSeconds: 20, completed: true }] }],
    strength: [], meals: [], wellness: [], races: [{ id: 'X', event: '50 m Freistil', course: '50m', resultType: 'official', timeSeconds: 25, date: '2026-01-03T12:00:00Z' }],
    trainingPlans: [], nutritionTargets: { calories: 3000, proteinGrams: 160, carbohydrateGrams: 350, fatGrams: 80, updatedAt: '2026-01-01T00:00:00Z', approvedByUser: true }
  };
  const r = inspectBackup(JSON.stringify(swift));
  assert.equal(r.ok, true);
  assert.equal(r.source, 'swift');
  assert.equal(r.backup.data.swims[0].reps[0].splitsSeconds.length, 0);
  assert.deepEqual(r.backup.data.races[0].splitsSeconds, []);
  assert.equal(r.backup.settings.targets.calories, 3000);
});

test('CSV export escapes quotes and neutralises formula injection', () => {
  assert.equal(csvEscape('a "b"'), '"a ""b"""');
  assert.equal(csvEscape('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvEscape('-5'), '"-5"', 'negative numbers stay numbers');
  assert.equal(csvEscape(null), '""');
  const t = csvTables({ ...emptyData(), races: [race('50 m "Freistil"', '25m', 'official', 24, '2026-01-01T12:00:00')] });
  assert.match(t.wettkampf, /"50 m ""Freistil"""/);
  const parsed = parseCSV(t.wettkampf);
  assert.equal(parsed.records[0].event, '50 m "Freistil"');
});

test('CSV parsing detects delimiter and quoted fields; flexible dates', () => {
  const p = parseCSV('a;b\n"x;y";2\n');
  assert.equal(p.records[0].a, 'x;y');
  assert.equal(parseFlexibleDate('2026-01-05 07:30:00').getHours(), 7);
  assert.equal(parseFlexibleDate('05.01.2026').getDate(), 5);
  assert.equal(parseFlexibleDate(''), null);
});

test('WHOOP CSV: tolerant columns, estimate flag, minutes → hours, stable external IDs', () => {
  const csv = 'Cycle start time,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms),Energy burned (cal),Asleep duration (min),Sleep performance %\n2026-01-05 22:00:00,65,52,78,2900,450,88\n2026-01-06 22:00:00,,51,80,3100,420,90\n';
  const r = parseWhoopCSV(csv);
  assert.deepEqual(r.errors, []);
  const rec = r.samples.filter((s) => s.kind === 'recoveryScore');
  assert.equal(rec.length, 1, 'empty cell is missing, not zero');
  assert.equal(r.samples.find((s) => s.kind === 'sleepDuration').value, 7.5);
  assert.equal(r.samples.find((s) => s.kind === 'caloriesExpended').isEstimate, true);
  assert.equal(r.samples.find((s) => s.kind === 'hrv').externalID, 'whoop:hrv:2026-01-05');
  assert.ok(r.samples.every((s) => s.origin === 'whoop'));
});

test('measurement CSV rejects unknown kinds and implausible values', () => {
  const r = parseMeasurementCSV('date;kind;value\n2026-01-05;bodyWeight;81,2\n2026-01-06;bodyWeight;900\n2026-01-07;mood;5\n', 'other');
  assert.equal(r.samples.length, 1);
  assert.equal(r.samples[0].value, 81.2);
  assert.equal(r.errors.length, 2);
});

test('Hevy CSV: warm-ups are not working sets, RPE → RIR, grouped per workout', () => {
  const csv = 'title,start_time,exercise_title,set_index,set_type,weight_kg,reps,rpe\nPush,2026-01-05 07:00:00,Bench Press,0,warmup,40,10,\nPush,2026-01-05 07:00:00,Bench Press,1,normal,80,5,8\nPush,2026-01-05 07:00:00,Plank,0,normal,,,\nLegs,2026-01-07 07:00:00,Squat,0,normal,100,5,9\n';
  const r = parseHevyCSV(csv);
  assert.equal(r.workouts.length, 2);
  const push = r.workouts[0];
  assert.equal(push.sets.length, 2);
  assert.equal(push.sets[0].completed, false);
  assert.equal(push.sets[1].rir, 2);
  assert.equal(r.skippedRows, 1);
  assert.ok(push.externalID.startsWith('hevy:'));
});

// ---------- Repository (in-memory IndexedDB fallback) ----------
async function freshRepo() {
  installLocalStorage();
  localStorage.setItem('pbjw-mode', 'real');
  const { repo } = await import(`../js/data/repo.js?${Math.random()}`);
  await repo.init();
  await repo.wipe();
  return repo;
}

test('repository: one check-in per day, VBT needs a workout, deleting a workout cascades VBT', async () => {
  const repo = await freshRepo();
  assert.equal(repo.isPersistent, false, 'Node uses the memory fallback');
  await repo.save('wellness', wellness('2026-01-05T07:00:00', { fatigue: 3 }));
  await repo.save('wellness', wellness('2026-01-05T20:00:00', { fatigue: 8 }));
  assert.equal(repo.data.wellness.length, 1);
  assert.equal(repo.data.wellness[0].fatigue, 8);
  await assert.rejects(repo.save('vbt', vbt('nope', null, 'Bank', 80, 0.5, '2026-01-05T07:00:00')), /existiert nicht/);
  const w = await repo.save('strength', workout('2026-01-05T07:00:00', [{ exercise: 'Bank', reps: 5, weightKg: 80 }]));
  await repo.saveMany('vbt', [vbt(w.id, w.sets[0].id, 'Bank', 80, 0.6, '2026-01-05T07:01:00'), vbt(w.id, w.sets[0].id, 'Bank', 80, 0.55, '2026-01-05T07:01:05')]);
  const r = await repo.remove('strength', w.id);
  assert.equal(r.cascaded, 2);
  assert.equal(repo.data.vbt.length, 0);
  await assert.rejects(repo.save('swims', swim('2026-01-05', [{ distanceMeters: 50 }], { courseMeters: 33 })));
  assert.equal(repo.data.swims.length, 0, 'invalid record not stored');
});

test('repository: import review queue dedupes, checks provenance and never stores before approval', async () => {
  const repo = await freshRepo();
  const { samples } = parseWhoopCSV('Cycle start time,Heart rate variability (ms)\n2026-01-05 22:00:00,78\n2026-01-06 22:00:00,80\n');
  const s1 = await repo.stageImports(samples, 'whoop');
  assert.equal(s1.queuedForReview, 2);
  assert.equal(repo.data.measurements.length, 0, 'nothing stored before approval');
  const s2 = await repo.stageImports(samples, 'whoop');
  assert.equal(s2.duplicates, 2);
  // Tamper with one payload: provenance mismatch must be rejected.
  const [a, b] = repo.data.importQueue;
  b.payload = { ...b.payload, externalID: 'whoop:hrv:other' };
  const out = await repo.approveImports([a.id, b.id]);
  assert.equal(out.approved, 1);
  assert.equal(out.invalid, 1);
  assert.equal(repo.data.measurements.length, 1);
  await repo.rejectImports(repo.data.importQueue.filter((c) => c.status === 'pending').map((c) => c.id));
  const again = await repo.stageImports(samples, 'whoop');
  assert.equal(again.queuedForReview, 0, 'approved and rejected IDs are remembered');
});

test('repository: restore replaces data, keeps a snapshot and imports Hevy workouts only once', async () => {
  const repo = await freshRepo();
  await repo.save('races', race('50 m Freistil', '25m', 'official', 24, '2026-01-01T12:00:00'));
  const data = emptyData();
  data.swims.push(swim('2026-01-02T17:00:00', [{ distanceMeters: 1000 }]));
  await repo.restore(inspectBackup(buildBackup(data)));
  assert.equal(repo.data.races.length, 0);
  assert.equal(repo.data.swims.length, 1);
  const snaps = await repo.listSnapshots();
  assert.ok(snaps.some((s) => /vor Wiederherstellung/.test(s.reason) && s.recordCount === 1));
  await repo.restoreSnapshot(snaps.find((s) => s.recordCount === 1).id);
  assert.equal(repo.data.races.length, 1, 'snapshot restored');
  await assert.rejects(repo.restore({ ok: false }));
  const { workouts } = parseHevyCSV('title,start_time,exercise_title,weight_kg,reps\nA,2026-01-05 07:00:00,Squat,100,5\n');
  assert.equal((await repo.importWorkouts(workouts)).imported, 1);
  assert.equal((await repo.importWorkouts(workouts)).duplicates, 1);
});

test('demo data lives in a separate database from real data', async () => {
  const repo = await freshRepo();
  await repo.save('races', race('50 m Freistil', '25m', 'official', 24, '2026-01-01T12:00:00'));
  await repo.setMode('demo');
  assert.ok(repo.data.swims.length > 10, 'demo seeded');
  assert.ok(!repo.data.races.some((r) => r.timeSeconds === 24 && r.date.startsWith('2026-01-01')));
  await repo.setMode('real');
  assert.equal(repo.data.swims.length, 0, 'real data unaffected by demo');
  assert.equal(repo.data.races.length, 1);
});
