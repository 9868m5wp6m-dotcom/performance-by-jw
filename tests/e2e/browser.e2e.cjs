// End-to-end check in a real browser (Playwright/Chromium). Optional: needs Playwright installed.
// Start the server first:  cd web && python3 -m http.server 8080
// Then:                    node tests/e2e/browser.e2e.cjs [http://127.0.0.1:8080/]
const { chromium, devices } = require('playwright');
const BASE = (process.argv[2] || 'http://127.0.0.1:8080/').replace(/\/?$/, '/');
let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failures++; };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const go = async (h) => { await page.goto(`${BASE}index.html#${h}`); await page.waitForTimeout(300); };

  await go('/home');
  check(await page.locator('text=Willkommen').isVisible(), 'empty real database shows onboarding');
  check((await page.locator('nav.nav a').count()) === 5, 'bottom navigation has 5 entries');

  // Profile
  await go('/profile/edit');
  await page.fill('input[name=displayName]', 'Testathlet');
  await page.click('button[type=submit]');
  await page.waitForTimeout(300);
  check((await page.textContent('#view')).includes('Testathlet'), 'profile saved');

  // Swim session with validation error first
  await go('/training/swim/new');
  await page.fill('input[name=title]', 'E2E Sprint');
  await page.fill('input[name=bCount]', '4');
  await page.fill('input[name=bDist]', '50');
  await page.fill('input[name=bTarget]', '0:30,00');
  await page.click('#add-block');
  check((await page.locator('[data-rep]').count()) === 4, 'series adds 4 repetitions');
  await page.locator('[data-rep]').first().locator('input[name=actualSeconds]').fill('abc');
  await page.click('button[type=submit]');
  await page.waitForTimeout(200);
  check(await page.locator('.form-error').isVisible(), 'invalid time shows an error message');
  check((await page.locator('[aria-invalid=true]').count()) === 1, 'invalid field is marked');
  await page.locator('[data-rep]').first().locator('input[name=actualSeconds]').fill('29,80');
  await page.click('button[type=submit]');
  await page.waitForTimeout(400);
  check(page.url().endsWith('#/training/swim'), 'valid session saved and navigated to list');
  check((await page.textContent('#view')).includes('200 m'), 'list shows 200 completed meters');

  // Check-in with keyboard on the 1–10 scale
  await go('/recovery/checkin');
  for (const group of await page.locator('[data-scale]').all()) await group.locator('button[data-v="6"]').click();
  await page.locator('[data-scale="fatigue"] button[data-v="6"]').focus();
  await page.keyboard.press('ArrowRight');
  await page.click('button[type=submit]');
  await page.waitForTimeout(300);
  check((await page.textContent('.form-error').catch(() => '')).includes('Ashwagandha'), 'daily sleep-aid question must be answered');
  for (const row of await page.locator('.ask-row').all()) await row.locator('.ask-opt:has(input[value=no])').click();
  await page.click('button[type=submit]');
  await page.waitForTimeout(400);
  const checkin = await page.evaluate(async () => (await import('./js/data/repo.js')).repo.data.wellness[0]);
  check(checkin && checkin.fatigue === 7 && checkin.sleepQuality === 6, 'check-in saved incl. keyboard change');

  // Meal without target: no fake target comparison
  await go('/nutrition/meal/new');
  await page.fill('input[name=name]', 'Pasta');
  await page.fill('input[name=calories]', '800');
  await page.fill('input[name=proteinGrams]', '35');
  await page.fill('input[name=carbohydrateGrams]', '120');
  await page.fill('input[name=fatGrams]', '18');
  await page.click('button[type=submit]');
  await page.waitForTimeout(400);
  check((await page.textContent('#view')).includes('Pasta'), 'meal saved and listed');
  check((await page.textContent('#view')).includes('Noch kein freigegebenes Ziel'), 'no target without approval');

  // Race result keeps type and course
  await go('/training/races/new');
  await page.selectOption('select[name=distance]', '50');
  await page.selectOption('select[name=stroke]', 'freestyle');
  await page.selectOption('select[name=resultType]', 'trainingTest');
  await page.fill('input[name=time]', '24,10');
  await page.click('button[type=submit]');
  await page.waitForTimeout(400);
  check((await page.textContent('#view')).includes('Trainingszeittest'), 'race saved with result type');

  // Strength workout + VBT per repetition
  await go('/training/strength/new');
  await page.fill('input[name=trainingDay]', 'E2E Kraft');
  await page.fill('input[name=bEx]', 'Bankdrücken');
  await page.fill('input[name=bSets]', '2');
  await page.fill('input[name=bReps]', '4');
  await page.fill('input[name=bKg]', '82,5');
  await page.click('#add-ex');
  check((await page.locator('[data-set]').count()) === 2, 'exercise adds 2 sets');
  await page.click('button[type=submit]');
  await page.waitForTimeout(400);
  const wid = page.url().split('/').pop();
  await go(`/training/strength/${wid}/vbt`);
  await page.fill('input[name=mean]', '0,62 0,60 0,55 0,50 0,45');
  await page.click('#vbt-form button[type=submit]');
  await page.waitForTimeout(300);
  check(await page.locator('.form-error').isVisible(), 'more velocities than reps is rejected');
  await page.fill('input[name=mean]', '0,62 0,60 0,55 0,50');
  await page.click('#vbt-form button[type=submit]');
  await page.waitForTimeout(400);
  check((await page.textContent('#vbt-sets')).includes('Verlust'), 'VBT saved with velocity loss per set');
  const vbtState = await page.evaluate(async () => { const { repo } = await import('./js/data/repo.js'); return repo.data.vbt.map((v) => [v.loadKg, v.exercise]); });
  check(vbtState.length === 4 && vbtState.every(([kg, ex]) => kg === 82.5 && ex === 'Bankdrücken'), 'VBT reps bound to exercise and load');

  // Backup export creates a download
  await go('/profile/data');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#export-json')]);
  const content = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  check(content.format === 'performance-by-jw-backup' && content.data.swims.length === 1, 'JSON backup contains the saved data');

  // Offline: service worker serves the app shell
  await page.waitForTimeout(800);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForTimeout(500);
  await ctx.setOffline(true);
  await page.reload(); await page.waitForTimeout(800);
  check((await page.textContent('#view')).includes('Daten & Sicherung'), 'app loads offline from cache');
  await go('/analysis');
  check((await page.textContent('#view')).includes('Analyse'), 'navigation works offline');
  await ctx.setOffline(false);

  // Desktop layout: side navigation
  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await desk.goto(`${BASE}index.html#/home`); await desk.waitForTimeout(400);
  const navBox = await desk.locator('nav.nav').boundingBox();
  check(navBox && navBox.height > 600 && navBox.width < 300, 'desktop shows side navigation');

  check(errors.length === 0, `no console errors (${errors.join(' | ')})`);
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : '\nALL E2E CHECKS PASSED');
  process.exit(failures ? 1 : 0);
})();
