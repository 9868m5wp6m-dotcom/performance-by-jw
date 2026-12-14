// Hidden Home notices: { id: untilISO } in localStorage (UI state of this device, not athlete data).
import { endOfDay } from '../core/dates.js';
import { reducedMotion } from './motion.js';

const KEY = 'pbjw-dismissed';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export function isDismissed(id, now = new Date()) { const u = read()[id]; return Boolean(u && new Date(u) > now); }

export function dismiss(id, until = endOfDay(new Date())) {
  const m = read(); const now = Date.now();
  for (const [k, v] of Object.entries(m)) if (new Date(v).getTime() < now) delete m[k]; // tidy up
  m[id] = new Date(until).toISOString();
  localStorage.setItem(KEY, JSON.stringify(m));
}

/** × button and horizontal swipe on every `[data-notice]` element inside `root`. `onDismiss(id)` runs after it is gone. */
export function wireNotices(root, onDismiss) {
  const remove = (el, dir = 1) => {
    const done = () => { el.remove(); onDismiss(el.dataset.notice); };
    if (reducedMotion()) { done(); return; }
    el.style.transition = 'transform .22s ease, opacity .22s ease';
    el.style.transform = `translateX(${dir * 110}%)`; el.style.opacity = '0';
    setTimeout(done, 230);
  };
  for (const el of root.querySelectorAll('[data-notice]')) {
    el.querySelector('.notice-x')?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); remove(el); });
    let s = null;
    el.addEventListener('touchstart', (e) => { if (e.touches.length === 1 && e.touches[0].clientX > 30) s = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, locked: null }; }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (!s) return;
      const dx = e.touches[0].clientX - s.x; const dy = e.touches[0].clientY - s.y;
      if (s.locked === null && Math.hypot(dx, dy) > 8) s.locked = Math.abs(dx) > Math.abs(dy) * 1.3;
      if (s.locked === false) { s = null; return; }
      if (!s.locked) return;
      s.dx = dx; el.style.transition = 'none'; el.style.transform = `translateX(${dx}px)`; el.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 300));
    }, { passive: true });
    el.addEventListener('touchend', () => {
      if (!s) return;
      const { dx } = s; s = null;
      if (Math.abs(dx) > 90) { remove(el, Math.sign(dx)); return; }
      el.style.transition = 'transform .2s ease, opacity .2s ease'; el.style.transform = ''; el.style.opacity = '';
    });
  }
}
