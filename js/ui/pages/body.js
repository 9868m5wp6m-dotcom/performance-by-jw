// Body measurement entry (weight, body fat, muscle and fat-free mass). The overview lives in
// Analyse → Körper (bodyTab.js); #/body is an alias for it.
import { html, icon, topbar, toast } from '../dom.js';
import { input, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { uuid } from '../../core/util.js';
import { toDateInput, iso } from '../../core/dates.js';
import { BODY_KINDS, MEASUREMENT_KINDS } from '../../core/model.js';
import { backTo } from './shared.js';

export function renderBodyEntry(view, { repo, params }) {
  const now = new Date();
  view.innerHTML = String(html`
    ${topbar('Körpermessung', { back: backTo(params, '#/body') })}
    <form class="card form" id="b-form" novalidate>
      <div class="field-row">${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(now), required: true })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, required: true })}</div>
      ${input({ label: 'Körpergewicht (kg)', name: 'bodyWeight', type: 'decimal', hint: 'Möglichst morgens nüchtern, gleiche Waage.' })}
      ${input({ label: 'Körperfett (%)', name: 'bodyFatPercent', type: 'decimal' })}
      <div class="field-row">${input({ label: 'Muskelmasse (kg)', name: 'muscleMass', type: 'decimal' })}${input({ label: 'Fettfreie Masse (kg)', name: 'fatFreeMass', type: 'decimal' })}</div>
      <p class="note">Nur ausgefüllte Felder werden gespeichert. Leere Felder bedeuten „nicht gemessen“.</p>
      <button class="btn primary" type="submit">${icon('check')}Speichern</button>
    </form>`);
  const form = view.querySelector('#b-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const at = iso(readDate(v.date, v.time));
      const recs = [];
      for (const k of BODY_KINDS) {
        const val = readNumber(v[k], { field: k, label: MEASUREMENT_KINDS[k].label, min: 0.1 });
        if (val !== null) recs.push({ id: uuid(), kind: k, value: val, unit: MEASUREMENT_KINDS[k].unit, measuredAt: at, origin: 'manual', externalID: null, isEstimate: false });
      }
      if (!recs.length) fail('Bitte mindestens einen Wert eintragen.', 'bodyWeight');
      await repo.saveMany('measurements', recs);
      toast(`${recs.length} Messwert${recs.length > 1 ? 'e' : ''} gespeichert.`);
      location.hash = backTo(params, '#/body');
    } catch (err) { showError(form, err); }
  });
  return { keep: true };
}
