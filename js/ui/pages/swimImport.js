// Schwimmen → „Einheit hochladen": Text einfügen oder eine Datei (Text, Markdown, PDF) wählen,
// Vorschau prüfen, speichern. Das Gegenstück zum Kraft-Text-Import.
import { html, icon, topbar, toast } from '../dom.js';
import { textarea, input, select, formValues } from '../forms.js';
import { fmt } from '../../core/util.js';
import { formatWeekdayDate, toDateInput, fromDateInput, iso } from '../../core/dates.js';
import { STROKES, INTENSITIES } from '../../core/model.js';
import { uuid } from '../../core/util.js';
import { parseSwimText } from '../../core/import/swimText.js';
import { pdfToText } from '../../core/import/pdfText.js';

const EXAMPLE = `Schwelleneinheit
22.12.2026 – 25 m Becken

Einschwimmen 400 Freistil locker
4 x 100 Lagen Technik, P 20
8 x 50 Freistil GA2, P 15
6 x 100 Freistil Schwelle auf 1:40 in 1:25
10 x 25 Sprint, Pause 45
200 Beine locker
Ausschwimmen 200`;

/** Serien gleicher Art wieder zusammenfassen, damit die Vorschau lesbar bleibt. */
function groupReps(reps) {
  const out = [];
  for (const r of reps) {
    const last = out[out.length - 1];
    const same = last && last.r.distanceMeters === r.distanceMeters && last.r.stroke === r.stroke
      && last.r.intensity === r.intensity && last.r.restSeconds === r.restSeconds
      && last.r.targetSeconds === r.targetSeconds && last.r.actualSeconds === r.actualSeconds;
    if (same) last.n++; else out.push({ n: 1, r });
  }
  return out;
}

const timeText = (sec) => (sec == null ? '' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);

export function renderSwimImport(view, { repo }) {
  let parsed = null;

  view.innerHTML = String(html`
    ${topbar('Einheit hochladen', { back: '#/training/swim' })}
    <div class="banner-strip">${icon('upload')}<div class="grow small">Füge die Einheit als Text ein oder wähle eine Datei (Text, Markdown oder PDF). Die App erkennt Serien wie „8 x 50 Freistil GA2, P 15“ und rechnet Meter, Sprintmeter und Zonen daraus aus. Vor dem Speichern siehst du eine Vorschau.</div></div>

    <form class="card form" id="si-form" novalidate>
      <div class="btn-row" style="margin-bottom:12px">
        <button class="btn grow" type="button" id="si-pick">${icon('upload')}Datei wählen</button>
        <button class="btn ghost" type="button" id="si-example">Beispiel</button>
      </div>
      <input type="file" id="si-file" accept=".txt,.md,.markdown,.pdf,text/plain,text/markdown,application/pdf" hidden>
      ${textarea({ label: 'Einheit als Text', name: 'text', rows: 11, value: '' })}
      ${select({ label: 'Was ist das?', name: 'kind', value: 'done', options: [['done', 'Absolviert – ich habe es so geschwommen'], ['planned', 'Geplant – steht noch an']] })}
      <div class="field-row">${input({ label: 'Datum (falls nicht im Text)', name: 'date', type: 'date', value: '' })}${select({ label: 'Becken', name: 'course', value: '', options: [['', 'aus dem Text'], ['25', '25 m'], ['50', '50 m']] })}</div>
      <button class="btn primary" type="submit">${icon('check')}Erkennen</button>
    </form>

    <div id="si-preview"></div>

    <div class="card"><h2>Wird etwas nicht erkannt?</h2>
      <p class="muted small">Die App rät nichts: Eine Zeile, die sie nicht sicher deuten kann, lässt sie weg und sagt es dir. Du kannst die Vorschau danach im Formular noch ändern. Gut erkannt werden Zeilen nach dem Muster <em>Anzahl × Strecke, Lage, Intensität, Pause</em>.</p>
      <p class="note">Bei einem PDF, das nur aus Bildern besteht (z. B. ein Foto oder Scan), steckt kein Text drin. Dann hilft nur abtippen oder kopieren.</p></div>`);

  const form = view.querySelector('#si-form');
  const box = view.querySelector('#si-preview');
  const file = view.querySelector('#si-file');

  view.querySelector('#si-example').addEventListener('click', () => { form.text.value = EXAMPLE; });
  view.querySelector('#si-pick').addEventListener('click', () => file.click());

  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        toast('PDF wird gelesen …');
        form.text.value = await pdfToText(await f.arrayBuffer());
      } else {
        form.text.value = await f.text();
      }
      toast(`„${f.name}“ eingelesen – jetzt „Erkennen“ antippen.`);
    } catch (err) {
      toast(err.message, { error: true, ms: 7000 });
    } finally {
      file.value = ''; // dieselbe Datei soll noch einmal gewählt werden können
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formValues(form);
    const completed = v.kind === 'done';
    const r = parseSwimText(v.text, { completed });
    if (!r.session) {
      parsed = null;
      box.innerHTML = String(html`<div class="card"><p class="small" style="color:var(--critical)">${r.error}</p>${r.unparsed.length ? html`<p class="note">Nicht gedeutet: ${r.unparsed.slice(0, 5).map((x) => `„${x}“`).join(', ')}</p>` : ''}</div>`);
      return;
    }
    // Angaben aus dem Formular haben Vorrang vor dem, was im Text stand.
    if (v.date) r.session.date = iso(fromDateInput(v.date, '12:00'));
    if (v.course) r.session.courseMeters = Number(v.course);
    // `repo.save` vergibt die Kennung selbst, falls keine da ist – eine eigene macht die
    // Vorschau aber nachvollziehbar, falls zweimal auf Speichern getippt wird.
    parsed = { id: uuid(), ...r.session };

    const groups = groupReps(parsed.reps);
    const meters = parsed.reps.reduce((a, x) => a + x.distanceMeters, 0);
    box.innerHTML = String(html`<div class="card">
      <h2>Vorschau: ${parsed.title}</h2>
      <p class="muted small">${formatWeekdayDate(parsed.date)} · ${parsed.courseMeters} m Becken · ${fmt(meters)} m gesamt · ${completed ? 'absolviert' : 'geplant'}</p>
      <div class="table-wrap"><table><thead><tr><th>Serie</th><th>Lage</th><th>Intensität</th><th class="num">Pause</th><th class="num">Zeit</th></tr></thead>
        <tbody>${groups.map(({ n, r: rep }) => html`<tr>
          <td>${n} × ${rep.distanceMeters} m</td>
          <td>${STROKES[rep.stroke]}</td>
          <td>${INTENSITIES[rep.intensity]}</td>
          <td class="num">${rep.restSeconds ? `${rep.restSeconds} s` : '–'}</td>
          <td class="num">${timeText(rep.actualSeconds ?? rep.targetSeconds) || '–'}</td></tr>`)}</tbody></table></div>
      ${r.warnings.length ? html`<p class="note">${r.warnings.join(' ')}</p>` : ''}
      <div class="btn-row" style="margin-top:12px"><button class="btn primary grow" id="si-save" type="button">${icon('check')}Speichern</button></div>
      <p class="note">Nach dem Speichern öffnet sich die Einheit – dort lässt sich jede Zeile noch anpassen.</p>
    </div>`);

    box.querySelector('#si-save').addEventListener('click', async () => {
      try {
        const saved = await repo.save('swims', parsed);
        toast('Einheit übernommen.');
        location.hash = `#/training/swim/${saved.id}`;
      } catch (err) { toast(err.message, { error: true, ms: 7000 }); }
    });
  });

  return { keep: true };
}

export { toDateInput };
