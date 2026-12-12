// App shell: hash router, bottom navigation, re-render on data changes, service worker registration.
import { repo } from './data/repo.js';
import { html, icon, toast } from './ui/dom.js';
import { hydrateCharts } from './ui/charts.js';
import { routes } from './ui/routes.js';

const NAV = [
  ['home', 'Home', '#/home'],
  ['training', 'Training', '#/training'],
  ['analysis', 'Analyse', '#/analysis'],
  ['coach', 'KI-Coach', '#/coach'],
  ['profile', 'Profil', '#/profile']
];

const view = document.getElementById('view');
const nav = document.getElementById('nav');
let current = null; // { route, params, keep }
let renderQueued = false;

function renderNav(section) {
  nav.innerHTML = String(html`
    <div class="brand-side"><div class="brand-mark"><div class="brand-logo">JW</div><div><div class="brand-name">Performance <span>by JW</span></div><div class="brand-sub tiny">Your Personal Athlete OS</div></div></div></div>
    ${NAV.map(([key, label, href]) => html`<a href="${href}" ${key === section ? html`aria-current="page"` : ''}>${icon(key)}<span>${label}</span></a>`)}`);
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
  renderNav(route.section);
  const ctx = { repo, params, rerender: () => render({ scroll: false }) };
  try {
    const result = await route.render(view, ctx);
    current = { route, params, keep: Boolean(result?.keep) };
    hydrateCharts(view);
    const seg = view.querySelector('.segmented [aria-current="page"]');
    if (seg) seg.parentElement.scrollLeft = seg.offsetLeft - (seg.parentElement.clientWidth - seg.offsetWidth) / 2;
    document.title = `${route.title || 'Performance by JW'} · Performance by JW`;
  } catch (e) {
    console.error(e);
    view.innerHTML = String(html`<div class="card"><h2>${icon('alert')} Ansicht konnte nicht geladen werden</h2><p class="muted small">${e.message}</p><a class="btn" href="#/home">Zur Startseite</a></div>`);
  }
  if (scroll) window.scrollTo(0, 0);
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
  repo.addEventListener('change', queueRender);
  window.addEventListener('hashchange', () => render());
  if (!location.hash) history.replaceState(null, '', '#/home');
  await render();
  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname)) return;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Eine neue Version ist verfügbar. Seite neu laden, um sie zu verwenden.', { ms: 6000 });
      });
    });
  }).catch((e) => console.warn('Service Worker nicht registriert', e));
}

boot();
