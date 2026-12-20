// Static checks: offline asset list complete, manifest valid, no external network calls, no secrets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
function walk(dir) {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}
const appFiles = walk(root).map((p) => relative(root, p)).filter((p) => !p.startsWith('tests') && !p.startsWith('docs') && p !== 'sw.js' && !p.endsWith('.md'));

test('service worker precaches every app file', () => {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const listed = [...sw.matchAll(/^\s+'([^']+)',?$/gm)].map((m) => m[1]).filter((x) => x !== './');
  for (const f of appFiles) assert.ok(listed.includes(f), `missing in sw.js: ${f}`);
  for (const f of listed) assert.ok(existsSync(join(root, f)), `listed but missing: ${f}`);
});

test('manifest is valid and its icons exist', () => {
  const m = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, 'Performance by JW');
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(existsSync(join(root, i.src)), i.src);
});

test('no external URLs, CDNs, trackers or API keys in app code', () => {
  // Only the WHOOP connection may name external hosts: WHOOP's sign-in page and API, and the app's own Pages origin.
  // The Worker may also name the Hevy API; the app's Hevy files only talk to the user's Worker.
  const WHOOP_FILES = ['js/data/whoop.js', 'whoop/worker.js'];
  const HEVY_FILES = ['js/data/hevy.js', 'js/core/import/hevy.js', 'js/ui/pages/hevy.js'];
  for (const f of appFiles.filter((x) => /\.(js|html|css)$/.test(x))) {
    let s = readFileSync(join(root, f), 'utf8');
    if (WHOOP_FILES.includes(f)) s = s.replace(/https:\/\/api\.prod\.whoop\.com|https:\/\/9868m5wp6m-dotcom\.github\.io/g, '');
    if (f === 'whoop/worker.js') s = s.replace(/https:\/\/api\.hevyapp\.com/g, '');
    // The supplement catalogue cites literature and official lists. These are references the user
    // can open, never resources the app loads – the CSP blocks loading from them, and the
    // remote-fetch check below still applies to this file.
    if (f === 'js/core/supplements/sources.js') s = s.replace(/https:\/\/(doi\.org|www\.wada-ama\.org|www\.nada\.de|www\.koelnerliste\.com|www\.efsa\.europa\.eu)/g, '');
    // The GitHub data backup talks only to the GitHub API (the user's own private repository).
    if (f === 'js/data/githubSync.js' || f === 'js/ui/pages/health.js' || f === 'index.html') s = s.replace(/https:\/\/api\.github\.com/g, '');
    assert.ok(!/https?:\/\/(?!localhost|127\.0\.0\.1)[a-z0-9.-]+\.[a-z]{2,}/i.test(s.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), `external URL in ${f}`);
    if (!WHOOP_FILES.includes(f)) assert.ok(!/fetch\(\s*['"`]http/i.test(s), `remote fetch in ${f}`);
    assert.ok(!/(api[_-]?key|secret|bearer\s+[a-z0-9])/i.test(s.replace(/apiKey-free/g, '')) || f.endsWith('profile.js') || f.endsWith('coach.js') || WHOOP_FILES.includes(f) || HEVY_FILES.includes(f) || f.endsWith('pages/whoop.js'), `possible secret in ${f}`);
  }
});

test('index.html loads only local resources under a strict CSP', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /connect-src 'self' https:\/\/\*\.workers\.dev https:\/\/api\.github\.com;/);
  assert.ok(!/<script(?![^>]*src="js\/app\.js")[^>]*>/.test(html), 'only the module entry script');
});

test('no user data files are part of the app', () => {
  assert.ok(!appFiles.some((f) => /\.(json|csv|sqlite|db)$/i.test(f)), 'no data files shipped');
});
