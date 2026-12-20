// App shell: hash router, bottom navigation, re-render on data changes, service worker registration.
import { repo } from './data/repo.js';
import { html, icon, toast } from './ui/dom.js';
import { hydrateCharts } from './ui/charts.js';
import { routes } from './ui/routes.js';
import { captureView, isTabSwitch, navDirection, markEnter, glideSegment, enableSwipeBack, reducedMotion } from './ui/motion.js';
import { handleRedirect, autoSync } from './data/whoop.js';
import { autoSyncHevy } from './data/hevy.js';
import { startAutoGithub } from './data/githubSync.js';
import { autoHealthInbox } from './data/healthInbox.js';
import { APP_VERSION } from './ui/pages/profile.js';
import { loadSession } from './ui/pages/live.js';

const NAV = [
  ['home', 'Home', '#/home'],
  ['training', 'Training', '#/training'],
  ['analysis', 'Analyse', '#/analysis'],
  ['nutrition', 'Ernährung', '#/nutrition'],
  ['coach', 'KI-Coach', '#/coach/ai'],
  ['profile', 'Profil', '#/profile']
];

const view = document.getElementById('view');
const nav = document.getElementById('nav');
let current = null; // { route, params, keep }
let renderQueued = false;
// Navigation memory: visited hashes (for "back" + scroll restore) and scroll position per page.
const navStack = [];
const scrollMemory = new Map();
let lastHash = null;
let navVia = null; // 'swipe' when the edge gesture triggered the navigation
let activeTransition = null;

function renderNav(section) {
  const live = section !== undefined && loadSession(repo);
  nav.innerHTML = String(html`
    <div class="brand-side"><div class="brand-mark"><div class="brand-logo">JW</div><div><div class="brand-name">Performance <span>by JW</span></div><div class="brand-sub tiny">Your Personal Athlete OS</div></div></div></div>
    ${NAV.map(([key, label, href]) => html`<a href="${href}" ${key === section ? html`aria-current="page"` : ''}>${key === 'training' && live ? html`<span class="nav-ic">${icon(key)}<i class="live-dot" aria-hidden="true"></i></span><span>${label}<span class="sr-only"> – Training läuft</span></span>` : html`${icon(key)}<span>${label}</span>`}</a>`)}`);
}

function match(hash) {
  const path = (hash.replace(/^#/, '') || '/home').split('?')[0];
  const query = Object.fromEntries(new URLSearchParams(hash.split('?')[1] || ''));
  for (const r of routes) {
    const m = path.match(r.pattern);
    if (m) return { route: r, params: { ...(m.groups || {}), query } };
  }
  return { route: routes[0], params: { query } };
}

async function render({ scroll = true } = {}) {
  const { route, params } = match(location.hash);
  document.body.classList.remove('live-mode');
  renderNav(route.section);
  const ctx = { repo, params, rerender: () => render({ scroll: false }) };
  try {
    const result = await route.render(view, ctx);
    current = { route, params, keep: Boolean(result?.keep) };
    hydrateCharts(view);
    collapseNotes(view);
    const seg = view.querySelector('.segmented [aria-current="page"]');
    if (seg) seg.parentElement.scrollLeft = seg.offsetLeft - (seg.parentElement.clientWidth - seg.offsetWidth) / 2;
    document.title = `${route.title || 'Performance by JW'} · Performance by JW`;
  } catch (e) {
    console.error(e);
    view.innerHTML = String(html`<div class="card"><h2>${icon('alert')} Ansicht konnte nicht geladen werden</h2><p class="muted small">${e.message}</p><a class="btn" href="#/home">Zur Startseite</a></div>`);
  }
  if (scroll) window.scrollTo(0, 0);
}

/** Explanatory notes under cards hide behind a small ⓘ (Profil → „Erklärungen immer zeigen“ turns this off). */
function collapseNotes(root) {
  if (localStorage.getItem('pbjw.showNotes') === '1') return;
  for (const card of root.querySelectorAll('.card:not(.form)')) {
    if (card.classList.contains('has-notes')) continue;
    const notes = [...card.children].filter((c) => c.matches('p.note, div.note'));
    if (!notes.length) continue;
    card.classList.add('has-notes');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'info-btn'; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-label', 'Erklärung anzeigen'); btn.textContent = 'i';
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const open = card.classList.toggle('notes-open'); btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-label', open ? 'Erklärung ausblenden' : 'Erklärung anzeigen'); });
    const h = card.querySelector(':scope > h2, :scope > .card-head > h2, :scope > .card-head > h3');
    if (h) h.append(btn); else { btn.classList.add('corner'); card.prepend(btn); }
  }
}

let swipe = null;

/** Hash navigation with direction-aware transition, scroll memory and gliding tab marker. */
async function navigate({ uaTransition = false } = {}) {
  const next = location.hash || '#/home';
  const prev = lastHash;
  if (prev === next) return render({ scroll: false });
  if (prev) scrollMemory.set(prev, window.scrollY);
  const returning = navStack.at(-2) === next;
  if (returning) navStack.pop(); else { navStack.push(next); if (navStack.length > 60) navStack.shift(); }
  lastHash = next;
  const scrollTo = returning ? (scrollMemory.get(next) ?? 0) : 0;
  const before = captureView(view);
  const via = navVia; navVia = null;
  const tab = isTabSwitch(before, next);
  activeTransition?.skipTransition?.();
  const finish = () => { window.scrollTo(0, scrollTo); };
  // No animation: first paint, reduced motion, or the browser already animated (Safari swipe).
  if (!prev || reducedMotion() || uaTransition) { await render({ scroll: false }); finish(); markEnter(view, prev ? 'none' : 'fade'); return; }
  if (via === 'swipe') {
    await render({ scroll: false }); swipe?.reset(); finish(); markEnter(view, 'swipe'); return;
  }
  if (tab || !document.startViewTransition) {
    await render({ scroll: false }); finish();
    markEnter(view, tab ? 'tab' : navDirection({ prev, next, before, newBack: view.querySelector('.topbar .back')?.getAttribute('href') }));
    if (tab) glideSegment(view, before);
    return;
  }
  const root = document.documentElement;
  activeTransition = document.startViewTransition(async () => {
    await render({ scroll: false }); finish();
    root.dataset.nav = navDirection({ prev, next, before, newBack: view.querySelector('.topbar .back')?.getAttribute('href') });
    markEnter(view, 'vt');
  });
  activeTransition.finished.finally(() => { delete root.dataset.nav; activeTransition = null; });
}

function queueRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    // Forms keep their state; read-only views refresh with new data.
    if (!current?.keep) render({ scroll: false });
  });
}

async function boot() {
  try {
    await repo.init();
  } catch (e) {
    view.innerHTML = String(html`<div class="card"><h2>Lokaler Speicher nicht verfügbar</h2><p class="muted">${e.message}</p></div>`);
    return;
  }
  const whoopLogin = await handleRedirect();
  repo.addEventListener('change', queueRender);
  window.addEventListener('hashchange', (e) => navigate({ uaTransition: Boolean(e.hasUAVisualTransition) }));
  if (!location.hash) history.replaceState(null, '', '#/home');
  await navigate();
  // Ask the browser once per start to protect the local data from automatic clean-up (silent; no prompt on iOS).
  if (repo.mode === 'real') repo.storageInfo().then((i) => { if (i.persisted === false) repo.requestPersistence(); }).catch(() => {});
  // iOS only shows :active styles when a touch listener exists.
  document.addEventListener('touchstart', () => {}, { passive: true });
  swipe = enableSwipeBack(view, {
    canGoBack: () => view.querySelector('.topbar .back')?.getAttribute('href') || null,
    goBack: (href) => {
      navVia = 'swipe';
      if (navStack.at(-2) === href) history.back(); else location.hash = href;
    }
  });
  registerServiceWorker();
  if (whoopLogin) {
    toast(whoopLogin.ok ? 'Mit WHOOP verbunden. Die letzten 30 Tage werden abgerufen …' : whoopLogin.message, { error: !whoopLogin.ok, ms: 6000 });
  }
  hevySync();
  healthSync();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { hevySync(); healthSync(); } });
  let ghWarned = false;
  startAutoGithub(repo, { appVersion: APP_VERSION, onError: (e) => { if (e.status && !ghWarned) { ghWarned = true; toast(`GitHub-Sicherung: ${e.message}`, { error: true, ms: 6000 }); } } });
  autoSync(repo).then((r) => {
    if (r && location.hash.startsWith('#/profile')) render({ scroll: false });
    if (r?.approved) toast(`WHOOP: ${r.approved} neue Werte übernommen.`);
    else if (r?.queuedForReview) toast(`WHOOP: ${r.queuedForReview} neue Werte warten unter Profil → Import auf Freigabe.`, { ms: 5000 });
  }).catch((e) => { console.warn('WHOOP-Abruf', e); if (e.auth || whoopLogin?.ok) toast(e.auth ? 'WHOOP-Anmeldung abgelaufen. Bitte unter Profil → WHOOP neu verbinden.' : `WHOOP: ${e.message}`, { error: true, ms: 6000 }); });
}

function healthSync() {
  autoHealthInbox(repo).then((r) => {
    if (r && (r.days || r.weights || r.extras)) toast(`Apple Health: ${r.days} ${r.days === 1 ? 'Tag' : 'Tage'} Ernährung${r.weights ? `, ${r.weights} Gewichtswerte` : ''} übernommen.`);
  }).catch((e) => console.warn('Apple-Health-Eingang', e));
}

function hevySync() {
  autoSyncHevy(repo).then((r) => {
    if (r && (r.added || r.updated || r.replaced || r.deleted)) toast(`Hevy: ${r.added} neue${r.updated + r.replaced ? `, ${r.updated + r.replaced} aktualisierte` : ''} Trainings übernommen.`);
  }).catch((e) => { console.warn('Hevy-Abruf', e); toast(`Hevy: ${e.message}`, { error: true, ms: 6000 }); });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname)) return;
  // A new version took over: reload once so the user is never stuck on old cached files.
  let reloading = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading || current?.keep && document.querySelector('form')) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Eine neue Version ist verfügbar. Seite neu laden, um sie zu verwenden.', { ms: 6000 });
      });
    });
  }).catch((e) => console.warn('Service Worker nicht registriert', e));
}

boot();
