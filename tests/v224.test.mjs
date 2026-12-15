import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { parseHealthExport, mergeWithBuffer, planHealthImport, classify } = await import('../js/core/import/health.js');
const { microSummary } = await import('../js/core/analytics/nutrition.js');
const { validateMeal } = await import('../js/core/model.js');
const { fetchHealthInbox, markHealthTaken } = await import('../js/data/githubSync.js');

const TEXT = ['Nahrungsenergie;2026-12-14;2.140;kcal', 'Protein;2026-12-14;150;g', 'Kohlenhydrate;2026-12-14;220;g', 'Fett gesamt;2026-12-14;70;g',
  'Gesättigte Fettsäuren;2026-12-14;20;g', 'Einfach ungesättigte Fettsäuren;2026-12-14;25;g', 'Eisen;2026-12-14;12,4;mg', 'Magnesium;2026-12-14;0,38;g',
  'Vitamin D;2026-12-14;4,2;µg', 'Vitamin B12;2026-12-14;3,1;mcg', 'Zucker;2026-12-14;55;g', 'Natrium;2026-12-14;2,1;g', 'Vitamin A;2026-12-14;3000;IE'].join('\n');

test('Apple Health micronutrients: recognised, converted to canonical units, unknown units ignored', () => {
  assert.equal(classify('Fett gesamt', 'g'), 'fat');
  assert.equal(classify('Einfach ungesättigte Fettsäuren', 'g'), 'monoFat');
  assert.equal(classify('Gesättigte Fettsäuren', 'g'), 'satFat');
  assert.equal(classify('Dietary Iron', 'mg'), 'iron');
  assert.equal(classify('Aktive Energie', 'kcal'), null);
  const p = parseHealthExport(TEXT);
  const meal = planHealthImport(mergeWithBuffer(p, {}).parsed, { meals: [], measurements: [] }).meals[0];
  assert.equal(meal.calories, 2140); assert.equal(meal.fatGrams, 70);
  assert.deepEqual(meal.micros, { sugar: 55, monoFat: 25, satFat: 20, sodium: 2100, magnesium: 380, iron: 12.4, vitaminB12: 3.1, vitaminD: 4.2 });
  assert.equal(p.report.ignored, 1, 'Vitamin A in IE is not converted');
  validateMeal(meal);
  // Same values again → nothing to write; a changed micro → rewrite.
  const again = planHealthImport(mergeWithBuffer(parseHealthExport(TEXT), {}).parsed, { meals: [meal], measurements: [] });
  assert.equal(again.meals.length, 0);
  const changed = planHealthImport(mergeWithBuffer(parseHealthExport(TEXT.replace('12,4;mg', '14;mg')), {}).parsed, { meals: [meal], measurements: [] });
  assert.equal(changed.meals[0].micros.iron, 14);
});

test('micro summary: average only over days with a value', () => {
  const meals = [{ date: '2026-12-14T19:00:00', micros: { iron: 10, vitaminD: 4 } }, { date: '2026-12-15T19:00:00', micros: { iron: 14 } }, { date: '2026-12-15T12:00:00', calories: 500 }];
  const s = microSummary(meals, { start: new Date('2026-12-09T00:00:00'), end: new Date('2026-12-15T23:59:59') });
  assert.deepEqual(s.map((x) => [x.key, x.avg, x.days]), [['iron', 12, 2], ['vitaminD', 4, 1]]);
});

test('health inbox: lists only new files, oldest first, reads them, remembers taken ones', async () => {
  store.set('pbjw-github', JSON.stringify({ owner: 'o', repo: 'r', token: 'github_pat_xxxxxxxxxxxxxxxxxxxxxxxx' }));
  const calls = [];
  const b64 = (t) => Buffer.from(t).toString('base64');
  globalThis.fetch = async (url, opt) => {
    calls.push(`${opt.method} ${url.replace('https://api.github.com/repos/o/r', '')}`);
    if (url.endsWith('/contents/eingang/health')) return { ok: true, status: 200, json: async () => [{ type: 'file', name: '2026-12-15_22-00-00.txt' }, { type: 'file', name: '2026-12-14_22-00-00.txt' }, { type: 'dir', name: 'x' }, { type: 'file', name: 'liesmich.md' }] };
    const name = decodeURIComponent(url.split('/').pop());
    return { ok: true, status: 200, json: async () => ({ type: 'file', content: b64(`Protein;${name.slice(0, 10)};100;g`) }) };
  };
  const files = await fetchHealthInbox();
  assert.deepEqual(files.map((f) => f.name), ['2026-12-14_22-00-00.txt', '2026-12-15_22-00-00.txt']);
  assert.equal(files[0].text, 'Protein;2026-12-14;100;g');
  assert.ok(calls.every((c) => c.startsWith('GET ')), 'only reads');
  markHealthTaken(files.map((f) => f.name));
  assert.deepEqual(await fetchHealthInbox(), []);
  globalThis.fetch = async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });
  assert.deepEqual(await fetchHealthInbox(), [], 'no folder yet → nothing');
});

test('plan merge title: no doubled parts on re-import', async () => {
  const { mergeTitle } = await import('../js/core/planAI.js');
  assert.equal(mergeTitle('Wasser 1', 'Technik + aerobe Basis'), 'Wasser 1 – Technik + aerobe Basis');
  assert.equal(mergeTitle('Wasser 1 – Technik + aerobe Basis', 'Technik + aerobe Basis'), 'Wasser 1 – Technik + aerobe Basis');
  assert.equal(mergeTitle('Wasser 1 – Technik + aerobe Basis – Technik + aerobe Basis', 'Technik + aerobe Basis'), 'Wasser 1 – Technik + aerobe Basis');
});

test('adherence: due counts only sessions up to today', async () => {
  const { trainingAdherence } = await import('../js/core/analytics/training.js');
  const plan = { startDate: '2026-12-14T00:00:00', endDate: '2026-12-27T00:00:00', sessions: [
    { id: 'a', date: '2026-12-14T17:00:00', kind: 'strength', status: 'completed', strengthSets: [], plannedMeters: 0 },
    { id: 'b', date: '2026-12-15T19:30:00', kind: 'swimming', status: 'scheduled', plannedMeters: 3200, strengthSets: [] },
    { id: 'c', date: '2026-12-17T19:30:00', kind: 'swimming', status: 'scheduled', plannedMeters: 3100, strengthSets: [] }] };
  const a = trainingAdherence(plan, { swims: [], strength: [] }, new Date('2026-12-15T21:00:00'));
  assert.equal(a.plannedSessions, 3); assert.equal(a.dueSessions, 2); assert.equal(a.dueSwimMeters, 3200); assert.equal(a.dueCompletionPercent, 50);
});

test('weekly strength-set target: parsed from the plan, actual = completed working sets, endurance falls back to zones', async () => {
  const { parsePlanAnswer } = await import('../js/core/planAI.js');
  const { periodizationStatus, weekTargets } = await import('../js/core/analytics/periodTargets.js');
  const text = JSON.stringify({ startDate: '2026-12-14', weeks: [{ phase: 'foundation', strengthSets: 58, zoneMinutes: { low: 200, moderate: 60, high: 20 }, sessions: [] }, { phase: 'foundation', sessions: [] }] });
  const plan = parsePlanAnswer(text, { now: new Date('2026-12-14T08:00:00') }).plan;
  assert.equal(plan.periodization[0].targets.strengthSets, 58);
  assert.equal(plan.periodization[1].targets, undefined, 'no field → no target (not 0)');
  assert.deepEqual(weekTargets(plan.periodization[0]), { aerobicMin: 260, anaerobicMin: 20, sprintMeters: null, strengthSets: 58, source: 'zones' });
  const data = { activities: [], swims: [], strength: [{ date: '2026-12-14T17:00:00', sets: [{ completed: true, setType: 'warmup' }, { completed: true, setType: null }, { completed: true, setType: 'failure' }, { completed: false }] }] };
  const row = periodizationStatus(plan, data, new Date('2026-12-15T20:00:00')).rows[0];
  assert.equal(row.actual.strengthSets, 2);
});

test('re-import: a fixed rhythm slot gets the new plan part instead of stacking titles', async () => {
  const { parsePlanAnswer } = await import('../js/core/planAI.js');
  const text = JSON.stringify({ startDate: '2026-12-14', weeks: [{ phase: 'foundation', sessions: [{ day: 'Mi', kind: 'strength', title: 'Kraft 1 – Training 2 26/27', routine: 'Training 2 26/27', sets: [{ exercise: 'Beinpresse', sets: 2, reps: 10, weightKg: 80 }] }] }] });
  const first = parsePlanAnswer(text, { now: new Date('2026-12-14T08:00:00') }).plan;
  const base = { ...first, sessions: [{ id: 'k', date: '2026-12-16T17:00:00', kind: 'strength', title: 'Kraft 1 – Kraft Unterkörper + Zug', origin: 'rhythm', fixed: true, status: 'scheduled', plannedMeters: 0, swimReps: [], strengthSets: [], notes: 'alt' }] };
  const k = parsePlanAnswer(text, { base, now: new Date('2026-12-15T08:00:00') }).plan.sessions.find((x) => x.id === 'k');
  assert.equal(k.title, 'Kraft 1 – Training 2 26/27');
  assert.equal(k.strengthSets.length, 2); assert.equal(k.routineName, 'Training 2 26/27');
});
