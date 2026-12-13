import test from 'node:test';
import assert from 'node:assert/strict';
import { syncFiles, gitBlobSha, parseRepo, isoWeek, weekFolder, firstRecordDate } from '../js/core/dataSync.js';
import { emptyData, buildBackup } from '../js/core/backup.js';
import { buildRawExport } from '../js/core/aiReport.js';

const sample = () => {
  const d = emptyData();
  d.wellness.push({ id: 'w1', date: '2026-12-08T07:00:00.000Z', sleepHours: 7, supplements: ['magnesium'] });
  d.wellness.push({ id: 'w0', date: '2026-10-01T07:00:00.000Z', sleepHours: 8 });
  d.settings.profile = { name: 'Test' };
  return d;
};

test('git blob sha matches git hash-object', async () => {
  assert.equal(await gitBlobSha('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a');

});

test('repository names are parsed from name or URL', () => {
  assert.deepEqual(parseRepo('max/performance-daten'), { owner: 'max', repo: 'performance-daten' });
  assert.deepEqual(parseRepo('https://github.com/max-m/perf.daten.git/'), { owner: 'max-m', repo: 'perf.daten' });
  assert.equal(parseRepo('nur-ein-name'), null);
});

test('ISO weeks and folders', () => {
  assert.deepEqual(isoWeek(new Date(2026, 11, 13)), { year: 2026, week: 50 });
  assert.deepEqual(isoWeek(new Date(2027, 0, 1)), { year: 2026, week: 53 });
  assert.deepEqual(isoWeek(new Date(2026, 0, 1)), { year: 2026, week: 1 });
  assert.equal(weekFolder(new Date(2026, 11, 6)), 'wochen/2026-KW49');
});

test('upload contains latest report, all-time raw data, backup and last finished week', () => {
  const d = sample(); const now = new Date(2026, 11, 13, 10);
  const files = syncFiles(d, { now, appVersion: '2.18.0' });
  assert.deepEqual(files.map((f) => f.path), ['README.md', 'latest/bericht.md', 'latest/rohdaten.json', 'latest/backup.json', 'wochen/2026-KW49/bericht.md', 'wochen/2026-KW49/rohdaten.json']);
  const raw = JSON.parse(files[2].content);
  assert.equal(raw.checkIns.length, 2, 'all-time raw export includes old check-ins');
  assert.ok(raw.dataPoints.length >= 2);
  assert.equal(new Date(raw.from).getTime(), firstRecordDate(d, now).setHours(0, 0, 0, 0));
  const backup = JSON.parse(files[3].content);
  assert.equal(backup.data.wellness.length, 2);
  const week = JSON.parse(files[5].content);
  assert.equal(week.checkIns.length, 0, 'KW49 has no check-ins');
  for (const f of files) assert.equal(typeof f.content, 'string');
});

test('nothing GitHub-related ends up in backups or exports', () => {
  const d = sample();
  const text = JSON.stringify(buildBackup(d)) + buildRawExport(d, { now: new Date(2026, 11, 13) }).json + syncFiles(d, { now: new Date(2026, 11, 13) }).map((f) => f.content).join('');
  assert.ok(!/github_pat_|pbjw-github|token/i.test(text));
});

test('weekly files are stable between uploads (no needless commits)', async () => {
  const d = sample();
  const a = syncFiles(d, { now: new Date(2026, 11, 13, 9) }); const b = syncFiles(d, { now: new Date(2026, 11, 13, 18) });
  assert.equal(await gitBlobSha(a[5].content), await gitBlobSha(b[5].content));
  assert.equal(a[0].content, b[0].content);
});
