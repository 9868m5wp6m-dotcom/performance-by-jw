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
