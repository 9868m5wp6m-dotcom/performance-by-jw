import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRhythm, sortRhythm } from '../js/core/weekRhythm.js';
import { validatePlan, validateRhythmEntry } from '../js/core/model.js';
import { preparationProgress } from '../js/core/analytics/goalProgress.js';
import { mergeWorkoutUpdate, sportKind } from '../js/core/import/whoop.js';
import { parsePlanAnswer } from '../js/core/planAI.js';
import { dayKey } from '../js/core/dates.js';

const plan = () => ({
  id: 'p1', name: 'Saison', status: 'active', startDate: new Date(2026, 11, 7).toISOString(), endDate: new Date(2027, 0, 3, 23).toISOString(),
  sessions: [
    { id: 'old', date: new Date(2026, 11, 8, 18).toISOString(), kind: 'swimming', title: 'Vergangen', plannedMeters: 0, status: 'completed', swimReps: [], strengthSets: [] },
    { id: 'ai1', date: new Date(2026, 11, 21, 18).toISOString(), kind: 'swimming', title: 'Technik + aerobe Basis', plannedMeters: 3000, status: 'scheduled', swimReps: [], strengthSets: [] }
  ],
  weekRhythm: [
    { id: 'r-mo', weekday: 1, time: '07:00', kind: 'strength', title: 'Explosivkraft', focus: 'Explosivkraft', routineName: 'Unterkörper A', plannedMeters: 0, plannedDurationMinutes: 60, fixed: false },
    { id: 'r-di', weekday: 2, time: '18:00', kind: 'swimming', title: 'Vereinstraining', focus: '', plannedMeters: 0, plannedDurationMinutes: 90, fixed: true },
    { id: 'r-fr', weekday: 5, time: '18:00', kind: 'swimming', title: 'Vereinstraining', focus: '', plannedMeters: 0, plannedDurationMinutes: 90, fixed: true }
  ]
});
const from = new Date(2026, 11, 14, 9); // Monday

test('rhythm fills every week from today, keeps the past and AI sessions in mode "rhythm"', () => {
  const r = applyRhythm(plan(), { from, mode: 'rhythm' });
  validatePlan(r.plan);
  const rh = r.plan.sessions.filter((s) => s.origin === 'rhythm');
  assert.equal(rh.length, 9, '3 weeks × 3 entries (14.12.–3.1.)');
  assert.ok(r.plan.sessions.some((s) => s.id === 'ai1') && r.plan.sessions.some((s) => s.id === 'old'));
  const mon = rh.find((s) => dayKey(s.date) === '2026-12-14');
  assert.equal(mon.kind, 'strength'); assert.equal(mon.routineName, 'Unterkörper A'); assert.equal(mon.plannedMeters, 0);
  assert.ok(rh.filter((s) => s.fixed).every((s) => [2, 5].includes(new Date(s.date).getDay())));
});

test('mode "all" replaces future planned sessions; re-applying keeps hand-edited days', () => {
  let r = applyRhythm(plan(), { from, mode: 'all' });
  assert.ok(!r.plan.sessions.some((s) => s.id === 'ai1')); assert.equal(r.removed, 1);
  const edited = r.plan.sessions.map((s) => (dayKey(s.date) === '2026-12-21' && s.kind === 'strength' ? { ...s, title: 'Anders', edited: true } : s));
  r = applyRhythm({ ...r.plan, sessions: edited }, { from, mode: 'rhythm' });
  const mon = r.plan.sessions.filter((s) => dayKey(s.date) === '2026-12-21' && s.kind === 'strength');
  assert.equal(mon.length, 1); assert.equal(mon[0].title, 'Anders');
  assert.equal(r.plan.sessions.filter((s) => s.origin === 'rhythm').length, 9, 'no duplicates');
});

test('rhythm entries are validated and sorted Monday first', () => {
  assert.throws(() => validateRhythmEntry({ weekday: 7, time: '07:00', kind: 'strength', title: 'x' }));
  assert.throws(() => validateRhythmEntry({ weekday: 1, time: '7 Uhr', kind: 'strength', title: 'x' }));
  assert.throws(() => validatePlan({ ...plan(), weekRhythm: [{ weekday: 1, time: '07:00', kind: 'tanzen', title: 'x' }] }));
  assert.deepEqual(sortRhythm([{ weekday: 0, time: '09:00' }, { weekday: 1, time: '18:00' }, { weekday: 1, time: '07:00' }]).map((e) => `${e.weekday}${e.time}`), ['107:00', '118:00', '009:00']);
});

test('AI plan update keeps fixed club sessions and does not plan over them', () => {
  const base = applyRhythm(plan(), { from, mode: 'all' }).plan;
  const answer = JSON.stringify({ name: 'Neu', startDate: '2026-12-14', weeks: [{ week: 1, phase: 'development', sessions: [{ day: 'Di', time: '18:00', kind: 'swimming', title: 'KI-Schwimmen', durationMinutes: 60 }, { day: 'Mi', time: '18:00', kind: 'swimming', title: 'KI-Mittwoch', durationMinutes: 60 }] }] });
  const r = parsePlanAnswer(answer, { base, now: from });
  const p = r.plan || r;
  const club = p.sessions.filter((s) => dayKey(s.date) === '2026-12-15' && s.kind === 'swimming');
  assert.equal(club.length, 1, 'no second session on the club day');
  assert.ok(club[0].fixed && club[0].edited, 'club session stays fixed');
  assert.equal(club[0].plannedDurationMinutes, 60, 'targets of the suggestion are written into the club session');
  assert.match(club[0].title, /^Vereinstraining – KI-Schwimmen/);
  assert.ok(p.sessions.some((s) => s.title === 'KI-Mittwoch'));
});

test('preparation progress uses the season plan, else the goal date, else 12 weeks', () => {
  const goal = { competitionDate: new Date(2027, 0, 3).toISOString() };
  const p = preparationProgress(goal, [plan()], new Date(2026, 11, 21));
  assert.equal(p.source, 'plan'); assert.equal(p.total, 27); assert.equal(p.done, 14); assert.equal(p.percent, 52);
  const d = preparationProgress(goal, [], new Date(2026, 11, 21));
  assert.equal(d.source, 'default'); assert.equal(d.total, 84);
  assert.equal(preparationProgress(goal, [], new Date(2027, 1, 1)).percent, 100);
});

test('corrected WHOOP workouts keep sport and note on re-sync', () => {
  const fresh = { id: 'whoop-1', sport: 'activity', strain: 12.3, averageHeartRate: 140 };
  assert.equal(mergeWorkoutUpdate(undefined, fresh), fresh);
  assert.equal(mergeWorkoutUpdate({ ...fresh, strain: 10 }, fresh), fresh);
  const m = mergeWorkoutUpdate({ ...fresh, sport: 'spin', note: 'Ergo', editedByUser: true, strain: 10 }, fresh);
  assert.equal(m.sport, 'spin'); assert.equal(m.note, 'Ergo'); assert.equal(m.strain, 12.3); assert.equal(m.whoopSport, 'activity');
  assert.equal(sportKind('spin'), 'cardio'); assert.equal(sportKind('activity'), 'other');
});
