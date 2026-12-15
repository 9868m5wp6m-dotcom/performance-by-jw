import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { fetchInboxPlan, markInboxPlanTaken, INBOX_PLAN } = await import('../js/data/githubSync.js');

test('inbox plan: read-only GET of eingang/plan.json, UTF-8 decoded, remembered once taken', async () => {
  store.set('pbjw-github', JSON.stringify({ owner: 'o', repo: 'r', token: 'github_pat_xxxxxxxxxxxxxxxxxxxxxxxx' }));
  const text = '{"name":"Übergang – Größe","weeks":[]}';
  const calls = [];
  globalThis.fetch = async (url, opt) => { calls.push([opt.method, url]); return { ok: true, status: 200, json: async () => ({ type: 'file', sha: 's1', content: Buffer.from(text).toString('base64').replace(/(.{20})/g, '$1\n') }) }; };
  const f = await fetchInboxPlan();
  assert.equal(f.text, text);
  assert.equal(f.alreadyTaken, false);
  assert.deepEqual(calls, [['GET', `https://api.github.com/repos/o/r/contents/${INBOX_PLAN}`]]);
  markInboxPlanTaken('s1');
  assert.equal((await fetchInboxPlan()).alreadyTaken, true);
  globalThis.fetch = async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });
  assert.equal(await fetchInboxPlan(), null, 'no file → null, no error');
});

test('plan answer: strength targets become planned working sets, also when merged into a fixed slot', async () => {
  const { parsePlanAnswer } = await import('../js/core/planAI.js');
  const text = JSON.stringify({ startDate: '2026-12-14', weeks: [{ phase: 'foundation', sessions: [
    { day: 'Mi', kind: 'strength', title: 'Kraft UK', durationMinutes: 60, sets: [{ exercise: 'Kreuzheben', sets: 4, reps: 6, weightKg: 135, percent1RM: 70 }, { exercise: 'Klimmzug', sets: 3, reps: 8, weightKg: 7, note: 'Zusatzgewicht' }, { exercise: '', sets: 2, reps: 2 }] },
    { day: 'Do', kind: 'swimming', title: 'S', meters: 3000, sets: [{ exercise: 'x', sets: 2, reps: 2 }] }] }] });
  const r = parsePlanAnswer(text, { now: new Date('2026-12-14T08:00:00') });
  const st = r.plan.sessions.find((s) => s.kind === 'strength').strengthSets;
  assert.equal(st.length, 7);
  assert.deepEqual([st[0].exercise, st[0].reps, st[0].weightKg, st[0].percent1RM, st[0].setType, st[0].completed], ['Kreuzheben', 6, 135, 70, 'working', false]);
  assert.equal(st[6].loadNote, 'Zusatzgewicht');
  assert.equal(r.plan.sessions.find((s) => s.kind === 'swimming').strengthSets.length, 0);
  const base = { ...r.plan, sessions: [{ id: 'f', date: '2026-12-16T17:00:00', kind: 'strength', title: 'Gym fest', fixed: true, status: 'scheduled', plannedMeters: 0, swimReps: [], strengthSets: [], notes: '' }] };
  const m = parsePlanAnswer(text, { base, now: new Date('2026-12-14T08:00:00') });
  const fixed = m.plan.sessions.find((s) => s.id === 'f');
  assert.equal(fixed.strengthSets.length, 7);
});
