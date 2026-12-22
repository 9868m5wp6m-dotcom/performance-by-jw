// Form building blocks: labelled inputs, selects, 1–10 scales, error display and parsing.
import { html, raw, $$ } from './dom.js';
import { ValidationError } from '../core/model.js';

let fid = 0;
const attrs = (o) => raw(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== false)
  .map(([k, v]) => (v === true ? k : `${k}="${String(v).replace(/"/g, '&quot;')}"`)).join(' '));

/** Text/number/date input with label. type 'decimal' renders a text input with decimal keyboard (accepts comma). */
export function input({ label, name, value = '', type = 'text', hint = '', required = false, placeholder = '', min = null, max = null, step = null, inputmode = null, autocomplete = 'off', list = null, extra = {}, optional = true }) {
  const id = `f${++fid}`;
  let t = type; let mode = inputmode;
  if (type === 'decimal') { t = 'text'; mode = 'decimal'; }
  if (type === 'integer') { t = 'text'; mode = 'numeric'; }
  const v = value === null || value === undefined ? '' : value;
  return html`<div class="field"><label for="${id}">${label}${required || !optional ? '' : html` <span class="muted tiny">(optional)</span>`}</label>
    <input class="input" ${attrs({ id, name, type: t, value: v, placeholder, min, max, step, inputmode: mode, required, autocomplete, list, 'aria-describedby': hint ? `${id}h` : null, ...extra })}>
    ${hint ? html`<div class="hint" id="${id}h">${hint}</div>` : ''}</div>`;
}

export function textarea({ label, name, value = '', hint = '', rows = 3, optional = true }) {
  const id = `f${++fid}`;
  return html`<div class="field"><label for="${id}">${label}${optional ? html` <span class="muted tiny">(optional)</span>` : ''}</label>
    <textarea class="input" id="${id}" name="${name}" rows="${rows}">${value || ''}</textarea>${hint ? html`<div class="hint">${hint}</div>` : ''}</div>`;
}

/** options: [[value, label]] */
export function select({ label, name, value = '', options, hint = '', required = true }) {
  const id = `f${++fid}`;
  return html`<div class="field"><label for="${id}">${label}</label>
    <select class="input" id="${id}" name="${name}">${options.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value) ? raw('selected') : ''}>${l}</option>`)}</select>
    ${hint ? html`<div class="hint">${hint}</div>` : ''}${required ? '' : ''}</div>`;
}

export function checkbox({ label, name, checked = false, hint = '' }) {
  return html`<label class="check"><input type="checkbox" name="${name}" ${checked ? raw('checked') : ''}><span>${label}${hint ? html`<br><span class="muted tiny">${hint}</span>` : ''}</span></label>`;
}

/** Accessible 1–10 radio group rendered as buttons. Value lives in a hidden input. */
export function scale({ label, name, value = null, hint = '' }) {
  const id = `f${++fid}`;
  return html`<div class="scale-field"><div class="row-between"><span class="field-label" id="${id}">${label}</span><span class="badge accent" data-scale-value="${name}">${value ?? '–'}</span></div>
    ${hint ? html`<div class="hint muted tiny" style="margin:4px 0 8px">${hint}</div>` : ''}
    <input type="hidden" name="${name}" value="${value ?? ''}">
    <div class="scale" role="radiogroup" aria-labelledby="${id}" data-scale="${name}">
      ${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => html`<button type="button" role="radio" aria-checked="${n === value ? 'true' : 'false'}" tabindex="${n === (value || 1) ? 0 : -1}" data-v="${n}">${n}</button>`)}
    </div></div>`;
}

export function bindScales(root) {
  for (const group of $$('[data-scale]', root)) {
    const name = group.dataset.scale;
    const hidden = root.querySelector(`input[name="${name}"]`);
    const badge = root.querySelector(`[data-scale-value="${name}"]`);
    const set = (v, focus = false) => {
      hidden.value = v; badge.textContent = v;
      for (const b of group.children) {
        const on = Number(b.dataset.v) === Number(v);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      }
    };
    group.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) set(b.dataset.v); });
    group.addEventListener('keydown', (e) => {
      const cur = Number(hidden.value) || 1;
      if (['ArrowRight', 'ArrowUp'].includes(e.key)) { e.preventDefault(); set(Math.min(10, cur + 1), true); }
      if (['ArrowLeft', 'ArrowDown'].includes(e.key)) { e.preventDefault(); set(Math.max(1, cur - 1), true); }
    });
  }
}

export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.closest('[data-skip]')) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; else if (!(el.name in out)) out[el.name] = ''; }
    else out[el.name] = el.value.trim();
  }
  return out;
}

export function showError(form, err) {
  let box = form.querySelector('.form-error');
  if (!box) {
    box = document.createElement('div');
    box.className = 'form-error';
    box.setAttribute('role', 'alert');
    form.prepend(box);
  }
  for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  box.textContent = err instanceof ValidationError || err?.name === 'ValidationError' ? err.message : `Speichern fehlgeschlagen: ${err?.message || err}`;
  if (err?.field) {
    const el = form.querySelector(`[name="${err.field}"]`);
    if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); }
  }
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export function clearError(form) { form.querySelector('.form-error')?.remove(); }

export const fail = (message, field) => { throw new ValidationError(message, field); };

// ---------- Parsing helpers (missing stays null, never silently zero) ----------
import { parseNumber, parseSwimTime } from '../core/util.js';
import { fromDateInput } from '../core/dates.js';

export function readNumber(value, { field, label, integer = false, required = false, min = null, max = null }) {
  const n = parseNumber(value);
  if (n === null) { if (required) fail(`${label}: Bitte einen Wert eingeben.`, field); return null; }
  if (Number.isNaN(n)) fail(`${label}: „${value}“ ist keine gültige Zahl.`, field);
  if (integer && !Number.isInteger(n)) fail(`${label}: Bitte eine ganze Zahl eingeben.`, field);
  if (min !== null && n < min) fail(`${label}: Der Wert muss mindestens ${String(min).replace('.', ',')} sein.`, field);
  if (max !== null && n > max) fail(`${label}: Der Wert darf höchstens ${String(max).replace('.', ',')} sein.`, field);
  return n;
}

export function readTime(value, { field, label, required = false }) {
  if (!String(value || '').trim()) { if (required) fail(`${label}: Bitte eine Zeit eingeben.`, field); return null; }
  const t = parseSwimTime(value);
  if (t === null) fail(`${label}: Zeit bitte als 28,45 oder 1:05,20 eingeben.`, field);
  return t;
}

export function readTimes(value, { field, label }) {
  const parts = String(value || '').split(/[;\s|]+/).filter(Boolean);
  return parts.map((p, i) => { const t = parseSwimTime(p); if (t === null) fail(`${label}: Eintrag ${i + 1} („${p}“) ist keine gültige Zeit.`, field); return t; });
}

export function readNumbers(value, { field, label, min = 0 }) {
  const parts = String(value || '').split(/[;\s|]+/).filter(Boolean);
  return parts.map((p, i) => {
    const n = parseNumber(p);
    if (n === null || Number.isNaN(n) || n <= min) fail(`${label}: Eintrag ${i + 1} („${p}“) ist ungültig.`, field);
    return n;
  });
}

export function readDate(dateStr, timeStr = '12:00', field = 'date') {
  const d = fromDateInput(dateStr, timeStr || '12:00');
  if (!d) fail('Bitte ein gültiges Datum angeben.', field);
  return d;
}

/** Session RPE (Borg CR-10, Foster): how hard was the whole session, about 30 min afterwards. */
export const RPE_WORDS = { 1: 'sehr leicht', 2: 'leicht', 3: 'moderat', 4: 'etwas hart', 5: 'hart', 6: 'hart', 7: 'sehr hart', 8: 'sehr hart', 9: 'extrem hart', 10: 'maximal' };
export const RPE_OPTIONS = [['', '–'], ...Array.from({ length: 10 }, (_, i) => [String(i + 1), `${i + 1} · ${RPE_WORDS[i + 1]}`])];
