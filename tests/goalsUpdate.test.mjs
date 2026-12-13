// "KI-Antwort einfügen": parsing the AI's goals block into a reviewable change list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractGoalsBlock, parseGoalsUpdate, courseCode, goalsUpdateLogEntry, GOALS_UPDATE_INSTRUCTIONS } from '../js/core/goalsUpdate.js';
import { buildProjectInstructions } from '../js/core/aiReport.js';

const now = new Date('2026-12-13T10:00:00');
const targets = { calories: 2800, proteinGrams: 160, carbohydrateGrams: 350, fatGrams: 80, approvedByUser: true };
const goals = [{ id: 'g1', competitionName: 'DM Kurzbahn', event: '50 Freistil', course: '25m', competitionDate: '2027-03-20T08:00:00.000Z', targetSeconds: 23.5, priority: true, notes: '' }];
const block = (obj) => `## Fazit\nGute Woche.\n\n\`\`\`json\n{"program":"PPL","routines":[]}\n\`\`\`\n\nZum Schluss:\n\`\`\`json\n${JSON.stringify({ pbjw: 'ziele-update', version: 1, ...obj })}\n\`\`\``;

test('instructions contain the block format and are part of the project instructions', () => {
  assert.match(GOALS_UPDATE_INSTRUCTIONS, /"pbjw": "ziele-update"/);
  assert.match(GOALS_UPDATE_INSTRUCTIONS, /EVIDENZ/);
  const t = buildProjectInstructions({ goal: 'Schneller', goals, now });
  assert.ok(t.includes('ziele-update'));
});

test('finds the tagged block among several code blocks, also unfenced', () => {
  assert.equal(extractGoalsBlock(block({ berichtBis: '2026-12-12' })).berichtBis, '2026-12-12');
  const bare = `Text davor {"pbjw":"ziele-update","version":1,"hinweise":["a {b}"]} Text danach`;
  assert.deepEqual(extractGoalsBlock(bare).hinweise, ['a {b}']);
  assert.throws(() => extractGoalsBlock('Nur Text ohne Block'), /kein Ziele-Block/);
  assert.throws(() => extractGoalsBlock('```json\n{"pbjw":"ziele-update", kaputt}\n```'), /kein gültiges JSON/);
});

test('course codes accept labels', () => {
  assert.equal(courseCode('50m'), '50m');
  assert.equal(courseCode('50-m-Becken'), '50m');
  assert.equal(courseCode('25 m'), '25m');
  assert.equal(courseCode('SCM'), '25m');
  assert.equal(courseCode('Freiwasser'), null);
});

test('nutrition target: partial values merge with the current target', () => {
  const r = parseGoalsUpdate(block({ ernaehrungsziel: { calories: 3000, carbohydrateGrams: 400, begruendung: 'Gewicht fällt 0,4 kg/Woche' } }), { targets, goals, now });
  assert.equal(r.changes.length, 1);
  const c = r.changes[0];
  assert.equal(c.type, 'nutrition');
  assert.deepEqual(c.before, [2800, 160, 350, 80]);
  assert.deepEqual(c.after, [3000, 160, 400, 80]);
  assert.equal(c.record.source, 'ai');
  assert.equal(c.record.approvedByUser, true);
  assert.equal(c.reason, 'Gewicht fällt 0,4 kg/Woche');
});

test('nutrition target: incomplete without existing target, invalid and identical values are skipped', () => {
  let r = parseGoalsUpdate(block({ ernaehrungsziel: { calories: 3000 } }), { targets: null, goals, now });
  assert.equal(r.changes.length, 0);
  assert.match(r.warnings[0], /Es fehlen Werte/);
  r = parseGoalsUpdate(block({ ernaehrungsziel: { calories: -5 } }), { targets, goals, now });
  assert.equal(r.changes.length, 0);
  r = parseGoalsUpdate(block({ ernaehrungsziel: { calories: 2800 } }), { targets, goals, now });
  assert.equal(r.changes.length, 0);
  assert.match(r.warnings[0], /identisch/);
});

test('nutrition target: big jumps and macro mismatch are flagged', () => {
  const r = parseGoalsUpdate(block({ ernaehrungsziel: { calories: 4000 } }), { targets, goals, now });
  const w = r.changes[0].warnings.join(' ');
  assert.match(w, /43 %/);
  assert.match(w, /Makros ergeben/);
});

test('competition goal: matches an existing goal (course label tolerant) and updates it', () => {
  const r = parseGoalsUpdate(block({ wettkampfziele: [{ competitionName: 'dm kurzbahn', event: '50 Freistil', course: '25-m-Becken', targetSeconds: '23,3', begruendung: 'Testserie 15 m' }] }), { targets, goals, now });
  assert.equal(r.changes.length, 1);
  const c = r.changes[0];
  assert.equal(c.type, 'goalUpdate');
  assert.equal(c.record.id, 'g1');
  assert.equal(c.record.targetSeconds, 23.3);
  assert.equal(c.record.competitionDate, goals[0].competitionDate);
  assert.equal(c.record.priority, true);
  assert.equal(c.before[0], '23,50');
});

test('competition goal: new goal needs date, valid course and time', () => {
  let r = parseGoalsUpdate(block({ wettkampfziele: [{ competitionName: 'Landesmeisterschaft', event: '100 Freistil', course: '50m', competitionDate: '2027-06-12', targetSeconds: 52.9 }] }), { targets, goals, now });
  assert.equal(r.changes[0].type, 'goalNew');
  assert.equal(r.changes[0].record.id, undefined);
  assert.equal(r.changes[0].record.course, '50m');
  r = parseGoalsUpdate(block({ wettkampfziele: [{ competitionName: 'X', event: '50 Freistil', course: 'Freiwasser', competitionDate: '2027-06-12', targetSeconds: 24 }, { competitionName: 'Y', event: '50 Freistil', course: '50m', targetSeconds: 24 }, { competitionName: 'Z', event: '50 Freistil', course: '50m', competitionDate: '12.06.2027', targetSeconds: 24 }] }), { targets, goals, now });
  assert.equal(r.changes.length, 0);
  assert.equal(r.warnings.length, 3);
});

test('competition goal: large change and past date are flagged; unchanged goal is not listed', () => {
  let r = parseGoalsUpdate(block({ wettkampfziele: [{ competitionName: 'DM Kurzbahn', event: '50 Freistil', course: '25m', targetSeconds: 22.0 }] }), { targets, goals, now });
  assert.match(r.changes[0].warnings[0], /6,4 %/);
  r = parseGoalsUpdate(block({ wettkampfziele: [{ competitionName: 'DM Kurzbahn', event: '50 Freistil', course: '25m', targetSeconds: 23.5 }] }), { targets, goals, now });
  assert.equal(r.changes.length, 0);
  r = parseGoalsUpdate(block({ wettkampfziele: [{ competitionName: 'Alt', event: '50 Freistil', course: '25m', competitionDate: '2026-01-01', targetSeconds: 24 }] }), { targets, goals, now });
  assert.match(r.changes[0].warnings.join(' '), /Vergangenheit/);
});

test('empty block = no changes; notes and report date are passed through; log entry', () => {
  const r = parseGoalsUpdate(block({ berichtBis: '2026-12-12', hinweise: ['Schlaf unter 7 h an 4 Tagen'] }), { targets, goals, now });
  assert.deepEqual(r.changes, []);
  assert.deepEqual(r.notes, ['Schlaf unter 7 h an 4 Tagen']);
  assert.equal(r.reportUntil, '2026-12-12');
  const r2 = parseGoalsUpdate(block({ ernaehrungsziel: { calories: 3000, carbohydrateGrams: 400 } }), { targets, goals, now });
  const log = goalsUpdateLogEntry(r2.changes, { reportUntil: '2026-12-12', now });
  assert.equal(log.changes.length, 1);
  assert.equal(log.reportUntil, '2026-12-12');
});
