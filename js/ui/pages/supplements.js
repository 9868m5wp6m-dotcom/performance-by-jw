// Supplement doses: standard doses (profile setting `supplementDoses`) and the shared dose inputs
// used in the check-in, where a day's dose can differ from the standard.
import { html, icon, topbar, toast } from '../dom.js';
import { input, select, checkbox, showError } from '../forms.js';
import { fmt, isNum } from '../../core/util.js';
import { SUPPLEMENTS, SUPPLEMENT_DOSES, MAGNESIUM_BASIS, validateDoses, ValidationError, askedSupplements } from '../../core/model.js';
import { backTo } from './shared.js';

const numText = (v) => (isNum(v) ? String(v).replace('.', ',') : '');

/** "5 g", "2000 I.E. D3 + 100 µg K2" – short text of one supplement's dose, or ''. */
export function doseText(supp, d) {
  if (!d) return '';
  const defs = SUPPLEMENT_DOSES[supp] || [];
  const parts = defs.filter((x) => isNum(d[x.c]?.value)).map((x) => `${fmt(d[x.c].value, d[x.c].value % 1 ? 1 : 0)} ${d[x.c].unit}${defs.length > 1 ? ` ${x.label.replace('Vitamin ', '')}` : ''}`);
  return parts.join(' + ');
}

/** Inputs for the dose components of the given supplements. Names: `${prefix}${supp}_${comp}` and `…_unit`. */
export function doseFields(keys, doses, { prefix = 'dose_', hints = false } = {}) {
  return html`${keys.map((k) => html`<div class="dose-row" data-dose="${k}">
    ${(SUPPLEMENT_DOSES[k] || []).map((x) => {
      const d = doses?.[k]?.[x.c] || {};
      const unit = x.units.includes(d.unit) ? d.unit : x.units[0];
      return html`<div class="field-row dose-fields">${input({ label: `${x.label} (${x.units.length > 1 ? 'Menge' : unit})`, name: `${prefix}${k}_${x.c}`, value: numText(d.value), type: 'decimal', optional: false, placeholder: '–', hint: hints ? x.hint : '' })}
        ${x.units.length > 1 ? select({ label: 'Einheit', name: `${prefix}${k}_${x.c}_unit`, value: unit, options: x.units.map((u) => [u, u]) }) : ''}</div>`;
    })}
    ${hints && k === 'magnesium' ? select({ label: 'Die Menge bezieht sich auf', name: `${prefix}${k}_basis`, value: doses?.magnesium?.basis || 'elemental', options: Object.entries(MAGNESIUM_BASIS), hint: 'Steht auf der Packung meist als „davon Magnesium“. Reines Bisglycinat enthält nur etwa 14 % Magnesium.' }) : ''}
  </div>`)}`;
}

/** Reads dose inputs for `keys`; empty inputs are left out. Throws a ValidationError for bad input. */
export function readDoses(form, keys, { prefix = 'dose_', basis = null } = {}) {
  const out = {};
  for (const k of keys) {
    const comps = {};
    for (const x of SUPPLEMENT_DOSES[k] || []) {
      const el = form.elements[`${prefix}${k}_${x.c}`];
      const raw = String(el?.value || '').trim().replace(',', '.');
      if (!raw) continue;
      const v = Number(raw);
      if (!Number.isFinite(v)) throw new ValidationError(`${x.label}: „${el.value}“ ist keine Zahl.`, `${prefix}${k}_${x.c}`);
      const unitEl = form.elements[`${prefix}${k}_${x.c}_unit`];
      comps[x.c] = { value: v, unit: unitEl ? unitEl.value : x.units[0] };
    }
    const b = form.elements[`${prefix}${k}_basis`]?.value || (k === 'magnesium' ? basis : null);
    if (Object.keys(comps).length) { if (b) comps.basis = b; out[k] = comps; }
  }
  const msg = validateDoses(out);
  if (msg) throw new ValidationError(msg);
  return out;
}

export function renderSupplementSettings(view, { repo, params }) {
  const doses = repo.setting('supplementDoses') || {};
  const asked = askedSupplements(repo.setting('supplementAsk'));
  const back = backTo(params, '#/profile');
  view.innerHTML = String(html`
    ${topbar('Meine Nahrungsergänzung', { back })}
    <form class="form" id="sd-form" novalidate>
      <div class="card"><p class="small" style="margin:0">Trag einmal ein, wie viel du üblicherweise nimmst. Im Check-in hakst du dann nur an – die Menge wird automatisch gespeichert. Nur wenn du an einem Tag mehr oder weniger nimmst, änderst du sie dort.</p></div>
      ${Object.entries(SUPPLEMENTS).map(([k, x]) => html`<div class="card form"><h2>${x.label}${x.detail ? html` <span class="muted small">${x.detail}</span>` : ''}</h2>${doseFields([k], doses, { prefix: 'std_', hints: true })}${checkbox({ label: 'Jeden Morgen im Check-in einzeln fragen (Ja/Nein + Menge)', name: `ask_${k}`, checked: asked.includes(k), hint: x.ask ? 'Standard für Schlafmittel, die du nicht täglich nimmst.' : '' })}</div>`)}
      <p class="note">Leer lassen, was du nicht nimmst. Eine geänderte Standarddosis gilt ab dem nächsten Check-in; frühere Tage behalten ihre Menge.</p>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button></div>
    </form>`);
  const form = view.querySelector('#sd-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const out = readDoses(form, Object.keys(SUPPLEMENTS), { prefix: 'std_' });
      await repo.saveSetting('supplementDoses', out);
      await repo.saveSetting('supplementAsk', Object.keys(SUPPLEMENTS).filter((k) => form.elements[`ask_${k}`]?.checked));
      toast('Standarddosen gespeichert.');
      location.hash = back;
    } catch (err) { showError(form, err); }
  });
  return { keep: true };
}
