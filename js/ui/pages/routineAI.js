// "Routinen mit KI": build a prompt for any AI app (Claude, ChatGPT, …), paste the answer back,
// preview and store as routines. No API key, no costs, nothing is sent automatically.
import { html, icon, topbar, toast, confirmDialog, noteList } from '../dom.js';
import { input, textarea, checkbox, select, formValues } from '../forms.js';
import { formatClock } from '../../core/live.js';
import { SET_TYPES } from '../../core/model.js';
import { buildRoutinePrompt, parseRoutineAnswer } from '../../core/routineAI.js';
import { fmt } from '../../core/util.js';

export function renderRoutineAI(view, { repo }) {
  let parsed = null;
  view.innerHTML = String(html`
    ${topbar('Routinen mit KI', { back: '#/training/strength' })}
    <div class="banner-strip">${icon('sparkle')}<div class="grow small">So funktioniert es: Die App schreibt dir eine fertige Anfrage. Du kopierst sie in deine KI-App (z. B. Claude oder ChatGPT), kopierst die Antwort zurück und die App legt daraus deine Routinen an. <strong>Kostenlos, ohne Zugangsschlüssel</strong> – es wird nur gesendet, was du selbst kopierst.</div></div>
    <form class="card form" id="ai-form" novalidate>
      <h2>1. Was soll die KI machen?</h2>
      ${select({ label: 'Aufgabe', name: 'mode', value: 'create', options: [['create', 'Neues Programm erstellen'], ['convert', 'Mein bestehendes Programm übernehmen'], ['revise', 'Meine Routinen überarbeiten']] })}
      <div data-mode="create revise">
        ${input({ label: 'Ziel', name: 'goal', placeholder: 'z. B. Schnellkraft für Sprints und Starts, Oberkörper kräftigen' })}
        <div class="field-row">${input({ label: 'Krafttage pro Woche', name: 'days', placeholder: 'z. B. 3' })}${input({ label: 'Minuten pro Einheit', name: 'duration', placeholder: 'z. B. 60' })}</div>
        ${input({ label: 'Ausrüstung', name: 'equipment', placeholder: 'z. B. Fitnessstudio komplett, Trap-Bar' })}
        ${textarea({ label: 'Hinweise / Einschränkungen', name: 'notes', rows: 2, value: '' })}
      </div>
      <div data-mode="convert" hidden>
        ${textarea({ label: 'Dein Programm (einfach so einfügen, wie es in deinen Notizen steht)', name: 'program', rows: 8 })}
      </div>
      ${checkbox({ label: 'Mein Krafttraining der letzten 8 Wochen mitschicken (Übungen und beste Sätze, keine persönlichen Daten)', name: 'includeHistory', checked: true })}
      <div data-mode="revise" hidden>${checkbox({ label: 'Meine aktuellen Routinen mitschicken', name: 'includeRoutines', checked: true })}</div>
      <button class="btn primary" type="submit">${icon('copy')}Anfrage erstellen & kopieren</button>
      <details id="ai-prompt-box" hidden><summary class="small">Anfrage ansehen</summary><textarea class="input" id="ai-prompt" rows="10" readonly style="font-size:.78rem;margin-top:8px"></textarea></details>
    </form>
    <div class="card form">
      <h2>2. Antwort der KI einfügen</h2>
      <p class="muted small" style="margin:0">Öffne deine KI-App, füge die Anfrage ein und schick sie ab. Dann die <strong>komplette Antwort</strong> kopieren und hier einfügen.</p>
      <textarea class="input" id="ai-answer" rows="8" placeholder="{ &quot;program&quot;: … }"></textarea>
      <button class="btn" id="ai-check">${icon('check')}Antwort prüfen</button>
      <div id="ai-preview"></div>
    </div>`);

  const form = view.querySelector('#ai-form');
  const syncMode = () => {
    const mode = form.mode.value;
    for (const el of form.querySelectorAll('[data-mode]')) el.hidden = !el.dataset.mode.split(' ').includes(mode);
  };
  form.mode.addEventListener('change', syncMode);
  syncMode();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formValues(form);
    if (v.mode === 'convert' && !String(v.program || '').trim()) { toast('Bitte zuerst dein Programm einfügen.', { error: true }); return; }
    const prompt = buildRoutinePrompt({ ...v, mode: v.mode === 'revise' ? 'create' : v.mode, includeHistory: Boolean(v.includeHistory), includeRoutines: v.mode === 'revise' && Boolean(v.includeRoutines) }, repo.snapshot());
    const box = view.querySelector('#ai-prompt');
    box.value = prompt;
    view.querySelector('#ai-prompt-box').hidden = false;
    try { await navigator.clipboard.writeText(prompt); toast('Anfrage kopiert – jetzt in deine KI-App einfügen.', { ms: 5000 }); }
    catch { view.querySelector('#ai-prompt-box').open = true; box.select(); toast('Kopieren nicht erlaubt: Anfrage ist markiert, bitte manuell kopieren.', { ms: 5000 }); }
  });

  const preview = view.querySelector('#ai-preview');
  view.querySelector('#ai-check').addEventListener('click', () => {
    try {
      parsed = parseRoutineAnswer(view.querySelector('#ai-answer').value, repo.data.routines);
    } catch (err) { parsed = null; preview.innerHTML = String(html`<div class="form-error" style="margin-top:12px">${err.message}</div>`); return; }
    const same = repo.data.routines.filter((r) => (r.program || '').trim().toLowerCase() === parsed.program.toLowerCase());
    preview.innerHTML = String(html`<div class="subcard" style="margin-top:12px"><div class="subcard-head">${parsed.program} · ${parsed.routines.length} Routinen</div>
      ${parsed.notes ? html`<p class="small">${parsed.notes}</p>` : ''}
      ${parsed.routines.map((r) => html`<h3>${r.name} <span class="muted tiny">Pause ${formatClock(r.restSeconds)}</span></h3><ul class="note-list">${r.exercises.map((ex) => html`<li><strong>${ex.name}</strong>: ${ex.sets.map((s) => `${(s.type || 'working') === 'working' ? '' : `${SET_TYPES[s.type].short} `}${s.weightKg !== null ? `${fmt(s.weightKg, 1)} kg × ` : ''}${s.reps ?? '?'}`).join(', ')}${ex.restSeconds !== null ? ` · Pause ${formatClock(ex.restSeconds)}` : ''}</li>`)}</ul>`)}
      ${noteList(parsed.warnings, parsed.warnings.length ? 'Hinweise' : null)}
      <p class="note">Die KI kann sich irren: Prüfe Übungen und Gewichte. Du kannst jede Routine danach noch bearbeiten.</p>
      <div class="btn-row"><button class="btn primary" id="ai-save">${icon('check')}${same.length ? `Programm „${parsed.program}“ ersetzen` : 'Routinen speichern'}</button></div></div>`);
    preview.querySelector('#ai-save').addEventListener('click', async () => {
      if (same.length && !(await confirmDialog({ title: `Programm „${parsed.program}“ ersetzen?`, body: `${same.length} bestehende Routinen dieses Programms werden durch die neuen ersetzt. Gemachte Trainings bleiben erhalten.`, confirmLabel: 'Ersetzen', danger: true }))) return;
      try {
        for (const r of same) await repo.remove('routines', r.id);
        await repo.saveMany('routines', parsed.routines);
        toast(`${parsed.routines.length} Routinen gespeichert.`);
        location.hash = '#/training/strength';
      } catch (err) { toast(err.message, { error: true, ms: 6000 }); }
    });
  });
  return { keep: true };
}
