// Small DOM helpers: escaped HTML templates, toasts, dialogs, icons, formatting widgets.
import { escapeHtml } from '../core/util.js';

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));

function value(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(value).join('');
  return escapeHtml(String(v));
}

/** Tagged template: interpolations are HTML-escaped unless wrapped in raw() or produced by html``. */
export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += value(values[i]) + strings[i + 1];
  return new Raw(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function on(root, event, selector, handler) {
  root.addEventListener(event, (e) => {
    const target = e.target.closest(selector);
    if (target && root.contains(target)) handler(e, target);
  });
}

// ---------- Toast ----------
let toastTimer = null;
export function toast(message, { error = false, ms = 3200 } = {}) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  const wasShown = !el.hidden && el.classList.contains('show');
  el.className = `toast${error ? ' error' : ''}${wasShown ? ' show' : ''}`;
  el.textContent = message;
  el.hidden = false;
  if (!wasShown) { void el.offsetWidth; el.classList.add('show'); }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    toastTimer = setTimeout(() => { el.hidden = true; }, 380);
  }, ms);
}

// ---------- Modal dialogs ----------
export function modal(content, { onMount, label = 'Dialog' } = {}) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(label)}">${value(content)}</div>`;
    document.body.appendChild(backdrop);
    const dialog = backdrop.firstElementChild;
    requestAnimationFrame(() => requestAnimationFrame(() => backdrop.classList.add('open')));
    let closed = false;
    const close = (result) => {
      if (closed) return;
      closed = true;
      // Slide out, then remove; callers continue immediately.
      backdrop.classList.remove('open');
      backdrop.classList.add('closing');
      const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => backdrop.remove(), reduce ? 0 : 420);
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
      resolve(result);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(null); });
    on(dialog, 'click', '[data-close]', (e, t) => close(t.dataset.close === 'true' ? true : t.dataset.close === 'false' ? false : t.dataset.close));
    onMount?.(dialog, close);
    (dialog.querySelector('[autofocus]') || dialog.querySelector('button, input, select, textarea'))?.focus();
  });
}

export function confirmDialog({ title, body = '', confirmLabel = 'Bestätigen', danger = false, cancelLabel = 'Abbrechen' }) {
  return modal(html`
    <h2>${title}</h2>
    <div class="muted small">${body}</div>
    <div class="btn-row end" style="margin-top:16px">
      <button class="btn" data-close="false">${cancelLabel}</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" data-close="true">${confirmLabel}</button>
    </div>`, { label: title }).then((r) => r === true);
}

// ---------- Icons (inline SVG, stroke-based, no external assets) ----------
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  training: '<path d="M2 16c2 0 2-1.5 4-1.5S8 16 10 16s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5"/><path d="M2 20c2 0 2-1.5 4-1.5S8 20 10 20s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5"/><circle cx="15" cy="5" r="2"/><path d="m6 12 4-4 3 2 3-2"/>',
  analysis: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="m7 15 4-5 3 3 5-6"/>',
  coach: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12Z"/><path d="M9 11h.01M12 11h.01M15 11h.01"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  swim: '<path d="M2 18c2 0 2-1.5 4-1.5S8 18 10 18s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5"/><circle cx="16" cy="7" r="2"/><path d="m5 14 5-5 3 2.5L16 10"/>',
  strength: '<path d="M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12"/>',
  vbt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/><path d="M3 12h4l2-3 3 6 2-3h7"/>',
  food: '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 3c-2 2-2 6 0 8v10"/>',
  body: '<circle cx="12" cy="4.5" r="2"/><path d="M6 8h12M12 8v6M9 21l3-7 3 7"/>',
  scale: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8.5 9a4 4 0 0 1 7 0L12 11Z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 21h8M9 17h6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13 7 4 4"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17h.01"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 21h4"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/>',
  flask: '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7 15h10"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7-7-1Z"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  nutrition: '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 3c-2 2-2 6 0 8v10"/>',
  pill: '<path d="M10.5 3.5 3.5 10.5a5 5 0 0 0 7 7l7-7a5 5 0 0 0-7-7Z"/><path d="m7 7 7 7"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'
};

export function icon(name, { size = null, label = null } = {}) {
  const s = size ? ` width="${size}" height="${size}"` : '';
  const a = label ? ` role="img" aria-label="${escapeHtml(label)}"` : ' aria-hidden="true"';
  return raw(`<svg class="ic" viewBox="0 0 24 24"${s}${a} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name] || P.info}</svg>`);
}

// ---------- Reusable widgets ----------
export function metric(label, val, { unit = '', sub = '', est = false } = {}) {
  return html`<div class="metric"><div class="metric-label">${label}${est ? html` <span class="badge est" title="Geschätzter Wert der Quelle">geschätzt</span>` : ''}</div>
    <div class="metric-value">${val}${unit && val !== '—' ? html`<small>${unit}</small>` : ''}</div>${sub ? html`<div class="metric-sub">${sub}</div>` : ''}</div>`;
}

export function emptyState(text, action = null) {
  return html`<div class="empty"><div>${text}</div>${action ? html`<a class="btn primary small" href="${action.href}">${icon('plus')}${action.label}</a>` : ''}</div>`;
}

export function noteList(items, title = null) {
  if (!items?.length) return '';
  return html`${title ? html`<div class="eyebrow" style="margin-top:12px">${title}</div>` : ''}<ul class="note-list">${items.map((n) => html`<li>${n}</li>`)}</ul>`;
}

export function topbar(title, { back = null, actions = '' } = {}) {
  return html`<header class="topbar">${back ? html`<a class="back" href="${back}" aria-label="Zurück">${icon('back')}</a>` : ''}<h1>${title}</h1>${actions}</header>`;
}

/** Second-level choice inside a tab (small chips). */
export function subTabs(items, current) {
  return html`<div class="chips" style="margin-bottom:12px" role="group">${items.map(([href, label]) => html`<a class="chip" href="${href}" aria-pressed="${href === current}">${label}</a>`)}</div>`;
}

export function segmented(items, current) {
  return html`<nav class="segmented" aria-label="Bereiche">${items.map(([href, label]) => html`<a href="${href}" ${href === current ? raw('aria-current="page"') : ''}>${label}</a>`)}</nav>`;
}

export function originBadge(origin, isEstimate = false, labels = {}) {
  if (!origin) return '';
  return html`<span class="badge${origin === 'manual' ? '' : ' accent'}">${labels[origin] || origin}</span>${isEstimate ? html` <span class="badge est">geschätzt</span>` : ''}`;
}

export function severityBadge(severity) {
  const map = { caution: ['warn', 'Prüfen'], warning: ['warn', 'Achtung'], information: ['accent', 'Info'], high: ['crit', 'Hoch'], medium: ['warn', 'Mittel'], low: ['', 'Niedrig'] };
  const [cls, label] = map[severity] || ['', severity];
  return html`<span class="badge ${cls}">${label}</span>`;
}

/** Signed change with direction word so meaning is never color-only. */
export function changeText(value, { unit = '%', digits = 0, fmtFn = null } = {}) {
  if (value === null || value === undefined || !Number.isFinite(value)) return html`<span class="muted">—</span>`;
  const s = fmtFn ? fmtFn(value) : new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: digits, signDisplay: 'exceptZero' }).format(value);
  const arrow = value > 0 ? '▲' : value < 0 ? '▼' : '■';
  return html`<span>${arrow} ${s}${unit ? ` ${unit}` : ''}</span>`;
}

export function download(filename, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function readFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}
