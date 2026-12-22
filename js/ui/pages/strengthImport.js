// Kraft → "Training importieren": paste text (Hevy share text, notes, other apps), preview, save.
import { html, icon, topbar, toast } from '../dom.js';
import { textarea, input, formValues } from '../forms.js';
import { fmt } from '../../core/util.js';
import { formatWeekdayDate, formatTime, toDateInput, fromDateInput } from '../../core/dates.js';
import { SET_TYPES } from '../../core/model.js';
import { parseWorkoutText, conversionPrompt } from '../../core/import/text.js';
import { pdfToText } from '../../core/import/pdfText.js';

const EXAMPLE = 'Push\n10.12.2026 18:00\n\nBankdrücken\nSatz 1 (W): 40 kg x 10\nSatz 2: 80 kg x 8\nSatz 3 (F): 75 kg x 9\n\nKlimmzug: 3x8\nSchulterdrücken 40kg 3x10 RIR 2';

export function renderStrengthImport(view, { repo }) {
  let parsed = null;
  view.innerHTML = String(html`
    ${topbar('Training importieren', { back: '#/training/strength' })}
    <div class="banner-strip">${icon('upload')}<div class="grow small">Füge ein Training als Text ein oder wähle eine Datei (Text, Markdown, PDF) – z. B. aus Hevy „Training teilen → Text kopieren“, aus deinen Notizen oder einer anderen App. Die App erkennt Übungen, Sätze, kg × Wdh., W/F-Sätze und RIR.</div></div>
    <form class="card form" id="ti-form" novalidate>
      <div class="btn-row" style="margin-bottom:12px">
        <button class="btn grow" type="button" id="ti-pick">${icon('upload')}Datei wählen</button>
        <button class="btn ghost" type="button" id="ti-example">Beispiel</button>
      </div>
      <input type="file" id="ti-file" accept=".txt,.md,.markdown,.pdf,text/plain,text/markdown,application/pdf" hidden>
      ${textarea({ label: 'Training als Text', name: 'text', rows: 10, value: '' })}
      <div class="field-row">${input({ label: 'Datum (falls nicht im Text)', name: 'date', type: 'date', value: '' })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: '' })}</div>
      ${input({ label: 'Name des Trainings (optional)', name: 'name', value: '', placeholder: 'z. B. Oberkörper A' })}
      <button class="btn primary" type="submit">${icon('check')}Erkennen</button>
    </form>
    <div id="ti-preview"></div>
    <div class="card"><h2>Format wird nicht erkannt?</h2><p class="muted small">Kopiere eine Anfrage, die deinen Text von einer KI (Claude, ChatGPT …) ins passende Format bringen lässt. Die Antwort fügst du oben ein.</p>
      <button class="btn small" type="button" id="ti-ai">${icon('copy')}KI-Anfrage kopieren</button>
      <p class="note">Für viele Trainings auf einmal: Hevy-Export als CSV unter Profil → Import.</p></div>`);
  const form = view.querySelector('#ti-form');
  const box = view.querySelector('#ti-preview');
  const file = view.querySelector('#ti-file');
  view.querySelector('#ti-example').addEventListener('click', () => { form.text.value = EXAMPLE; });
  view.querySelector('#ti-pick').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { toast('PDF wird gelesen …'); form.text.value = await pdfToText(await f.arrayBuffer()); }
      else form.text.value = await f.text();
      toast(`„${f.name}“ eingelesen – jetzt „Erkennen“ antippen.`);
    } catch (err) { toast(err.message, { error: true, ms: 7000 }); }
    finally { file.value = ''; }
  });
  view.querySelector('#ti-ai').addEventListener('click', async () => {
    const text = conversionPrompt(form.text.value);
    try { await navigator.clipboard.writeText(text); toast('Anfrage kopiert – in deiner KI-App einfügen.'); } catch { toast('Kopieren nicht möglich.', { error: true }); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formValues(form);
    try {
      const date = v.date ? fromDateInput(v.date, v.time || '12:00') : null;
      parsed = parseWorkoutText(v.text, { date, name: v.name || '' });
    } catch (err) { parsed = null; box.innerHTML = String(html`<div class="card"><p class="small" style="color:var(--critical,#ff7b7c)">${err.message}</p></div>`); return; }
    if (!parsed.recognised) { box.innerHTML = String(html`<div class="card"><p class="small">Keine Sätze erkannt. Prüfe das Format (z. B. „80 kg x 8“ oder „3x8 80kg“) oder nutze die KI-Anfrage unten.</p></div>`); return; }
    const w = parsed.workout;
    box.innerHTML = String(html`<div class="card"><h2>Vorschau: ${w.trainingDay}</h2>
      <p class="muted small">${formatWeekdayDate(w.date)}, ${formatTime(w.date)}${parsed.dateFound ? '' : ' (kein Datum im Text – heute angenommen, oben änderbar)'} · ${w.sets.filter((s) => s.completed).length} Arbeitssätze · ${w.sets.filter((s) => s.setType === 'warmup').length} Aufwärmsätze</p>
      ${parsed.exercises.map((ex) => html`<h3>${ex.name}</h3><p class="small" style="margin:0">${ex.sets.map((s) => `${s.type !== 'working' ? `${SET_TYPES[s.type].short} ` : ''}${fmt(s.weightKg, s.weightKg % 1 ? 2 : 0)} kg × ${s.reps}${s.rir !== null && s.rir !== undefined && s.type !== 'failure' ? ` (RIR ${fmt(s.rir)})` : ''}`).join(' · ')}</p>`)}
      ${parsed.warnings.length ? html`<p class="note">${parsed.warnings.join(' ')}</p>` : ''}
      <div class="btn-row" style="margin-top:12px"><button class="btn primary grow" id="ti-save" type="button">${icon('check')}Speichern</button></div></div>`);
    box.querySelector('#ti-save').addEventListener('click', async () => {
      try { await repo.save('strength', parsed.workout); toast('Training importiert.'); location.hash = `#/training/strength/${parsed.workout.id}`; }
      catch (err) { toast(err.message, { error: true }); }
    });
  });
  return { keep: true };
}

export { toDateInput };
