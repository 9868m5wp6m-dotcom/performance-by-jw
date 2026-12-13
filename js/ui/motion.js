// Motion & navigation feel: direction-aware page transitions, scroll memory, sliding tab marker,
// entrance animations (only on navigation, never on data re-renders) and edge-swipe back.
// Everything is skipped when the user prefers reduced motion.

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
export const isStandalone = () => Boolean(globalThis.navigator?.standalone) || (globalThis.matchMedia?.('(display-mode: standalone)').matches ?? false);

const pathOf = (hash) => (String(hash || '').replace(/^#/, '').split('?')[0] || '/home');
const depth = (p) => p.split('/').filter(Boolean).length;
const section = (p) => p.split('/').filter(Boolean)[0] || 'home';

/** What we need from the outgoing page before it is replaced. */
export function captureView(view) {
  const back = view.querySelector('.topbar .back')?.getAttribute('href') || null;
  const seg = view.querySelector('.segmented [aria-current="page"]');
  const nav = seg?.parentElement;
  return {
    back,
    segHrefs: [...view.querySelectorAll('.segmented a')].map((a) => a.getAttribute('href')),
    seg: seg ? { key: [...nav.querySelectorAll('a')].map((a) => a.getAttribute('href')).join('|'), left: seg.offsetLeft, width: seg.offsetWidth } : null
  };
}

/** Same set of segment tabs, just another one selected → "tab" (no slide, marker glides). */
export function isTabSwitch(before, next) {
  const p = pathOf(next);
  return Boolean(before?.segHrefs?.some((h) => pathOf(h) === p));
}

/**
 * Direction of a navigation, decided after the new page is rendered:
 * back link relations first (most reliable), then depth within the same section.
 */
export function navDirection({ prev, next, before, newBack }) {
  if (!prev) return 'none';
  const a = pathOf(prev); const b = pathOf(next);
  if (a === b) return 'none'; // only the query changed (chips, periods): instant
  if (before?.back && pathOf(before.back) === b) return 'back';
  if (newBack && pathOf(newBack) === a) return 'forward';
  if (newBack && !before?.back) return 'forward';
  if (before?.back && !newBack) return 'back';
  if (section(a) === section(b)) {
    if (depth(b) > depth(a)) return 'forward';
    if (depth(b) < depth(a)) return 'back';
  }
  return 'fade';
}

let enterTimer = null;
/** Entrance animation marker (CSS keys off #view[data-enter]); removed once animations are done. */
export function markEnter(view, kind) {
  clearTimeout(enterTimer);
  if (reducedMotion() || kind === 'none') { delete view.dataset.enter; return; }
  delete view.dataset.enter;
  void view.offsetWidth; // restart CSS animations
  view.dataset.enter = kind;
  enterTimer = setTimeout(() => { delete view.dataset.enter; }, 1700);
}

/** Lets the selection marker of a segmented control glide from the old tab to the new one. */
export function glideSegment(view, before) {
  if (!before?.seg || reducedMotion()) return;
  const cur = view.querySelector('.segmented [aria-current="page"]');
  const nav = cur?.parentElement;
  if (!cur || [...nav.querySelectorAll('a')].map((a) => a.getAttribute('href')).join('|') !== before.seg.key) return;
  if (before.seg.left === cur.offsetLeft) return;
  const ind = document.createElement('span');
  ind.className = 'seg-ind';
  Object.assign(ind.style, { left: `${cur.offsetLeft}px`, top: `${cur.offsetTop}px`, width: `${cur.offsetWidth}px`, height: `${cur.offsetHeight}px` });
  nav.classList.add('seg-anim');
  nav.prepend(ind);
  const done = () => { ind.remove(); nav.classList.remove('seg-anim'); };
  const anim = ind.animate?.([
    { transform: `translateX(${before.seg.left - cur.offsetLeft}px)`, width: `${before.seg.width}px` },
    { transform: 'translateX(0)', width: `${cur.offsetWidth}px` }
  ], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' });
  if (anim) anim.finished.then(done, done); else done();
}

/**
 * Edge swipe → back (only as installed home-screen app: in the Safari tab iOS has its own gesture).
 * `canGoBack()` returns the back target (href) or null; `goBack(href)` performs the navigation.
 */
export function enableSwipeBack(view, { canGoBack, goBack, edge = 24, threshold = 0.28 }) {
  let s = null;
  const reset = (animate) => {
    if (animate && !reducedMotion()) {
      view.style.transition = 'transform .2s cubic-bezier(.2,.8,.2,1)';
      view.style.transform = 'translateX(0)';
      view.addEventListener('transitionend', () => { view.style.transition = ''; view.style.transform = ''; view.classList.remove('swiping'); }, { once: true });
    } else { view.style.transition = ''; view.style.transform = ''; view.classList.remove('swiping'); }
  };
  document.addEventListener('touchstart', (e) => {
    s = null;
    if (e.touches.length !== 1 || !isStandalone() || document.querySelector('.modal-backdrop')) return;
    const t = e.touches[0];
    if (t.clientX > edge) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const href = canGoBack();
    if (!href) return;
    s = { x: t.clientX, y: t.clientY, t: performance.now(), href, locked: null, dx: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!s) return;
    const t = e.touches[0]; const dx = t.clientX - s.x; const dy = t.clientY - s.y;
    if (s.locked === null && Math.hypot(dx, dy) > 8) s.locked = Math.abs(dx) > Math.abs(dy) * 1.2 && dx > 0;
    if (s.locked === false) { s = null; return; }
    if (!s.locked) return;
    e.preventDefault();
    s.dx = Math.max(0, dx);
    view.classList.add('swiping');
    view.style.transition = 'none';
    view.style.transform = `translateX(${s.dx}px)`;
  }, { passive: false });
  const end = () => {
    if (!s) return;
    const { dx, t, href, locked } = s; s = null;
    if (!locked) return;
    const v = dx / Math.max(1, performance.now() - t); // px per ms
    if (dx > window.innerWidth * threshold || (v > 0.5 && dx > 40)) {
      view.style.transition = reducedMotion() ? 'none' : 'transform .22s ease-out';
      view.style.transform = 'translateX(100%)';
      setTimeout(() => goBack(href), reducedMotion() ? 0 : 220);
    } else reset(true);
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', () => { if (s) { s = null; reset(true); } }, { passive: true });
  return { reset: () => reset(false) };
}
