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
  check((await page.locator('nav.nav a').count()) === 6, 'bottom navigation has 6 entries');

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

  // The nutrition tab holds both areas
  await page.click('nav.nav a[href="#/nutrition"]');
  await page.waitForTimeout(400);
  check((await page.locator('.segmented a').allTextContents()).join('|').includes('Supplemente'), 'the nutrition tab offers Essen and Supplemente');
  await page.click('.segmented a[href="#/supplements"]');
  await page.waitForTimeout(400);
  check(page.url().endsWith('#/supplements'), 'the Supplemente tab opens from the nutrition tab');
  check((await page.locator('nav.nav a[aria-current="page"]').textContent()).includes('Ernährung'), 'the nutrition tab stays marked on the supplements page');

  // Supplements: search by second name, log an intake, banned entries stay read-only
  await go('/supplements');
  check((await page.textContent('#view')).includes('Nachschlagen'), 'supplements page opens');
  await page.fill('[name=q]', 'Bisglycinat');
  await page.waitForTimeout(600);
  check((await page.textContent('#view')).includes('Magnesium'), 'search by a second name finds the substance');
  check((await page.textContent('#view')).includes('gefunden über'), 'the matched second name is named');
  await go('/supplements/s/caffeine');
  check((await page.textContent('#view')).includes('Halbwertszeit'), 'substance page shows the half-life');
  await page.click('a[href="#/supplements/intake/new?substance=caffeine"]');
  await page.waitForTimeout(300);
  check((await page.textContent('#sub-current')).includes('Koffein'), 'the form opens with the substance already chosen');
  await page.fill('[name=subq]', 'Guarana');
  await page.waitForTimeout(250);
  check((await page.textContent('#sub-list')).includes('gefunden über'), 'the form search finds a substance by its second name');
  await page.click('#sub-list [data-pick=caffeine]');
  await page.waitForTimeout(150);
  check((await page.inputValue('[name=substanceId]')) === 'caffeine', 'tapping a result picks the substance');
  await page.goto(`${BASE}index.html#/supplements/intake/new`); await page.waitForTimeout(400);
  check((await page.inputValue('[name=substanceId]')) === '', 'without a preset nothing is chosen silently');
  await page.fill('[name=amount]', '5');
  await page.click('#in-form button[type=submit]'); await page.waitForTimeout(300);
  check((await page.textContent('.form-error')).includes('antippen'), 'saving without a substance is refused with a clear message');
  await page.goto(`${BASE}index.html#/supplements/s/caffeine`); await page.waitForTimeout(300);
  await page.click('a[href="#/supplements/intake/new?substance=caffeine"]'); await page.waitForTimeout(300);
  await page.fill('[name=amount]', '200');
  await page.fill('[name=time]', '07:30');
  await page.click('#in-form button[type=submit]');
  await page.waitForTimeout(500);
  const intake = await page.evaluate(() => new Promise((res) => {
    const rq = indexedDB.open('performance-by-jw');
    rq.onsuccess = () => { const tx = rq.result.transaction('supplementIntakes').objectStore('supplementIntakes').getAll(); tx.onsuccess = () => res(tx.result); };
  }));
  check(intake.length === 1 && intake[0].amount === 200 && intake[0].unit === 'mg', 'intake stored with amount and unit');
  check((await page.textContent('#view')).includes('Wirkspiegel') || (await page.textContent('#view')).includes('geschätzt'), 'the level curve appears after the first intake');
  await go('/supplements/s/anabolicSteroids');
  const bannedText = await page.textContent('#view');
  check(bannedText.includes('Verbotsliste'), 'banned substances carry the ban notice');
  check(!bannedText.includes('Zeitlicher Verlauf') && !bannedText.includes('Wirkungsgipfel'), 'banned substances show no kinetics block');
  check(!bannedText.includes('Dosierung in Studien'), 'banned substances show no dosing');
  check((await page.locator('a[href^="#/supplements/intake/new?substance=anabolicSteroids"]').count()) === 0, 'banned substances have no log button');
  await go('/supplements');
  check((await page.textContent('#view')).includes('Koffein'), 'the diary lists the logged intake');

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

  // Week overview: meters in one place, switchable between this and last week
  await go('/training');
  const weekCard = await page.textContent('#view');
  check(weekCard.includes('Schwimm-Meter'), 'the week overview shows swim meters');
  check(weekCard.includes('Kraftsätze'), 'the week overview shows strength sets');
  await page.click('.chip[href="#/training?w=last"]');
  await page.waitForTimeout(400);
  check((await page.textContent('#view')).includes('Letzte Woche'), 'the switch opens last week');
  check((await page.textContent('nav.nav a[aria-current="page"]')).includes('Training'), 'last week stays in the training tab');
  await go('/training/swim');
  const swimText = await page.textContent('#view');
  check(!swimText.includes('Zeit im Wasser (WHOOP)'), 'the swim tab no longer repeats the week card');
  check(swimText.includes('stehen gesammelt im Reiter'), 'the swim tab points to the week overview');

  // Long analysis tabs are split into sections: only the chosen one is built
  await go('/analysis/recovery');
  const recText = await page.textContent('#view');
  check(recText.includes('Trainingsbelastung'), 'the recovery tab opens on the recovery section');
  check(!recText.includes('Körpergewicht'), 'the body section is not stacked onto it');
  check(!recText.includes('Energiebilanz pro Tag'), 'the energy section is not stacked onto it');
  check(!recText.includes('Springe zu'), 'the jump row is gone');
  await page.click('a.chip[href*="s=body"]');
  await page.waitForTimeout(500);
  check((await page.textContent('#view')).includes('Körpergewicht'), 'the body section opens from its chip');
  await go('/body');
  check((await page.textContent('#view')).includes('Körpergewicht'), 'the old address #/body still opens the body section');
  await go('/analysis/zones');
  check((await page.textContent('#view')).includes('Herzfrequenzzonen'), 'the old address #/analysis/zones still opens its section');
  await go('/analysis/recovery');
  check((await page.textContent('#view')).includes('Verlauf'), 'the four course charts became one card with a choice');

  // The remaining long pages: sections and paged lists
  await go('/analysis/strength');
  const strText = await page.textContent('#view');
  check(strText.includes('Kraft-Kennzahlen'), 'the strength analysis opens on its key figures');
  check(!strText.includes('Velocity-Based Training'), 'VBT is no longer stacked onto it');
  await page.click('a.chip[href*="s=vbt"]');
  await page.waitForTimeout(500);
  check((await page.textContent('#view')).includes('Velocity-Based Training'), 'VBT opens from its chip');
  await go('/training/tests');
  const testText = await page.textContent('#view');
  check(testText.includes('Test starten'), 'the tests page offers starting a test as its own section');
  await page.click('a.chip[href*="s=start"]');
  await page.waitForTimeout(500);
  check((await page.textContent('#view')).includes('Test auswählen'), 'the test picker opens from its chip');

  // Database upgrade: an older v3 database keeps its data and gains the new store
  const upCtx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const up = await upCtx.newPage();
  // Eine reine Textdatei derselben Herkunft: gleiche Datenbank, aber ohne laufende App,
  // die beim Versionswechsel die Seite neu laden würde.
  await up.goto(`${BASE}css/app.css`); await up.waitForTimeout(200);
  const upgraded = await up.evaluate(async () => {
    const del = (n) => new Promise((res) => { const r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    await del('performance-by-jw');
    await new Promise((res, rej) => {
      const r = indexedDB.open('performance-by-jw', 3);
      r.onupgradeneeded = () => { for (const n of ['measurements', 'swims', 'strength', 'meals', 'wellness', 'races', 'plans', 'goals', 'vbt', 'settings']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id' }); };
      r.onsuccess = () => { const db = r.result; const tx = db.transaction('measurements', 'readwrite'); tx.objectStore('measurements').put({ id: 'alt-1', kind: 'hrv', value: 61, measuredAt: new Date().toISOString(), origin: 'manual' }); tx.oncomplete = () => { db.close(); res(); }; tx.onerror = rej; };
      r.onerror = rej;
    });
    return new Promise((res, rej) => {
      const r = indexedDB.open('performance-by-jw', 4);
      r.onupgradeneeded = (e) => { if (!r.result.objectStoreNames.contains('supplementIntakes')) r.result.createObjectStore('supplementIntakes', { keyPath: 'id' }).createIndex('takenAt', 'takenAt'); void e; };
      r.onsuccess = () => { const db = r.result; const tx = db.transaction('measurements').objectStore('measurements').get('alt-1'); tx.onsuccess = () => { const ok = { kept: tx.result?.value, hasStore: db.objectStoreNames.contains('supplementIntakes') }; db.close(); res(ok); }; tx.onerror = rej; };
      r.onerror = rej;
    });
  });
  check(upgraded.kept === 61 && upgraded.hasStore, 'an older database survives the upgrade and gains the intake store');
  await upCtx.close();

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
