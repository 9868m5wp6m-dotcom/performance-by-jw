// KI-Coach → "KI-Bericht": weekly report for an external AI chat/project chosen by the user.
// Nothing is sent automatically: the user copies, shares or downloads the text themselves.
import { html, icon, topbar, segmented, toast, download } from '../dom.js';
import { textarea, checkbox, select, input, formValues } from '../forms.js';
import { fmt } from '../../core/util.js';
import { formatDateTime } from '../../core/dates.js';
import { aiCoachSettings, buildAIReport, buildRawExport, buildProjectInstructions, buildReminderICS, WEEKDAYS } from '../../core/aiReport.js';
import { demoBanner } from './shared.js';
import { COACH_TABS } from './coach.js';

const SECTION_LABELS = [['training', 'Training (Kraft, Schwimmen, WHOOP-Workouts)'], ['recovery', 'Recovery, Schlaf & Befinden'], ['nutrition', 'Ernährung'], ['body', 'Körperwerte (Gewicht, Körperfett …)'], ['races', 'Wettkampfziele & Zeiten']];

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok;
  }
}

/** Share as file where supported (iOS/Android share sheet → ChatGPT, Claude, Mail …), else as text. */
async function shareText(text, filename, title) {
  if (!navigator.share) return 'unsupported';
  try {
    const file = new File([text], filename, { type: 'text/plain' });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title });
    else await navigator.share({ title, text });
    return 'shared';
  } catch (e) { return e?.name === 'AbortError' ? 'aborted' : 'unsupported'; }
}

export function renderAIReport(view, { repo }) {
  const s = aiCoachSettings(repo.setting('aiCoach'));
  const profile = repo.profile();
  const appUrl = new URL('./#/coach/ai', location.href).href;
  view.innerHTML = String(html`
    ${topbar('KI-Coach')}${demoBanner(repo)}${segmented(COACH_TABS, '#/coach/ai')}
    <div class="banner-strip">${icon('sparkle')}<div class="grow small"><strong>Echte Auswertung mit einer KI deiner Wahl</strong> (z. B. Claude oder ChatGPT). Die App fasst deine Daten zu einem Bericht zusammen, du teilst ihn in deinen KI-Chat. <strong>Kostenlos und ohne Zugangsschlüssel</strong> – es verlässt nur das dein Gerät, was du selbst teilst oder kopierst.</div></div>

    <div class="card"><h2>${icon('sparkle')} Weitere KI-Helfer</h2>
      <div class="btn-row"><a class="btn small" href="#/training/plan/ai">${icon('calendar')}Plan & Periodisierung</a><a class="btn small" href="#/training/routines/ai">${icon('strength')}Gym-Routinen</a><a class="btn small" href="#/training/strength/import">${icon('upload')}Training importieren</a></div>
      <p class="note">Alle funktionieren gleich: Anfrage kopieren → in deiner KI-App einfügen → Antwort zurück in die App.</p></div>
    <form class="card form" id="ar-goal" novalidate>
      <h2>${icon('target')} 1. Einmalig: Ziel & KI-Projekt</h2>
      ${textarea({ label: 'Mein Ziel (die KI richtet alles danach aus)', name: 'goal', value: s.goal, rows: 3, hint: 'z. B. „50 m Freistil unter 24,0 s bis Juni, dabei Maximalkraft halten und 2 kg Muskelmasse aufbauen“' })}
      <div class="btn-row"><button class="btn" type="submit">${icon('check')}Ziel speichern</button><button class="btn primary" type="button" id="ar-instr">${icon('copy')}Projekt-Anweisungen kopieren</button></div>
      <details><summary class="small">So richtest du das KI-Projekt ein</summary>
        <ol class="small muted" style="padding-left:18px;margin:8px 0 0">
          <li><strong>Claude-App:</strong> Projekte → Neues Projekt (z. B. „Mein Coach“) → bei <em>Anweisungen</em> den kopierten Text einfügen.</li>
          <li><strong>ChatGPT-App:</strong> Neues Projekt → Projekteinstellungen → <em>Anweisungen</em> → einfügen.</li>
          <li>Ab dann jede Woche im <strong>selben Projekt</strong> einen neuen Chat starten und den Bericht hineinteilen. So sieht die KI auch die früheren Wochen und erkennt Trends.</li>
          <li>Ziel geändert? Speichern, Anweisungen neu kopieren und im Projekt ersetzen.</li>
        </ol>
      </details>
    </form>

    <form class="card form" id="ar-form" novalidate>
      <h2>${icon('send')} 2. Bericht erstellen & teilen</h2>
      ${select({ label: 'Zeitraum', name: 'weeks', value: String(s.weeks), options: [['1', 'Letzte 7 Tage'], ['2', 'Letzte 14 Tage'], ['4', 'Letzte 4 Wochen']] })}
      <p class="small muted" style="margin:4px 0 0">Was soll rein?</p>${SECTION_LABELS.map(([k, l]) => checkbox({ label: l, name: `sec_${k}`, checked: s.sections[k] }))}
      ${textarea({ label: 'Diesmal besonders wichtig', name: 'question', rows: 2, value: '', hint: 'z. B. „Schulter zwickt seit Mittwoch“ oder „Soll ich nächste Woche deloaden?“' })}
      <p class="small muted" id="ar-stats"></p>
      <div class="btn-row">
        <button class="btn primary grow" type="button" id="ar-share">${icon('send')}Bericht teilen</button>
        <button class="btn" type="button" id="ar-copy">${icon('copy')}Kopieren</button>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn small" type="button" id="ar-file">${icon('download')}Als Textdatei</button>
        <button class="btn small" type="button" id="ar-raw">${icon('download')}Rohdaten (JSON)</button>
      </div>
      <p class="note">Tipp: „Bericht teilen“ öffnet das Teilen-Menü – dort die Claude- oder ChatGPT-App wählen und im Coach-Projekt senden. Die Rohdaten-Datei enthält alle Einzelwerte für KIs, die Dateien auswerten können.${s.lastReportAt ? ` Zuletzt erstellt: ${formatDateTime(s.lastReportAt)}.` : ''}</p>
      <details><summary class="small">Bericht ansehen</summary><textarea class="input" id="ar-preview" rows="14" readonly style="font-size:.74rem;margin-top:8px;font-family:ui-monospace,monospace"></textarea></details>
    </form>

    <form class="card form" id="ar-rem" novalidate>
      <h2>${icon('bell')} 3. Wöchentliche Erinnerung</h2>
      ${checkbox({ label: 'Auf der Startseite erinnern, bis der Bericht erstellt ist', name: 'reminder', checked: s.reminder })}
      <div class="field-row">${select({ label: 'Tag', name: 'weekday', value: String(s.weekday), options: WEEKDAYS.map(([d, l]) => [String(d), l]) })}${input({ label: 'Ab Uhrzeit', name: 'time', type: 'time', value: s.time, required: true })}</div>
      <div class="btn-row"><button class="btn" type="submit">${icon('check')}Speichern</button><button class="btn" type="button" id="ar-ics">${icon('calendar')}In Kalender eintragen</button></div>
      <p class="note">Die App selbst kann im Hintergrund keine Mitteilung schicken (dafür bräuchte es einen Push-Server). Der Kalendereintrag wiederholt sich jede Woche und meldet sich pünktlich mit Ton – auch wenn die App zu ist.</p>
    </form>`);

  const form = view.querySelector('#ar-form');
  const goalForm = view.querySelector('#ar-goal');
  const remForm = view.querySelector('#ar-rem');
  const current = () => ({ ...aiCoachSettings(repo.setting('aiCoach')), ...settingsFromForms() });
  function settingsFromForms() {
    const v = formValues(form); const g = formValues(goalForm); const r = formValues(remForm);
    return {
      goal: g.goal || '', weeks: Number(v.weeks) || 1, reminder: Boolean(r.reminder), weekday: Number(r.weekday), time: r.time || '19:00',
      sections: Object.fromEntries(SECTION_LABELS.map(([k]) => [k, Boolean(v[`sec_${k}`])]))
    };
  }
  const save = (extra = {}) => repo.saveSetting('aiCoach', { ...current(), ...extra });
  function report() {
    const c = current();
    return buildAIReport(repo.snapshot(), { weeks: c.weeks, goal: c.goal, question: formValues(form).question || '', sections: c.sections, profile, targets: repo.snapshot().targets, demo: repo.mode === 'demo' });
  }
  function refresh() {
    const r = report();
    view.querySelector('#ar-preview').value = r.text;
    const st = r.stats;
    view.querySelector('#ar-stats').textContent = `Enthält: ${st.strength} Krafteinheiten · ${st.swims} Schwimmeinheiten · ${st.activities} WHOOP-Workouts · Messwerte an ${st.measurementDays} Tagen · Ernährung an ${st.mealDays} Tagen · ${st.wellness} Check-ins (${fmt(st.chars)} Zeichen).`;
  }
  refresh();
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  goalForm.addEventListener('input', refresh);

  const done = async (msg) => { await save({ lastReportAt: new Date().toISOString() }); toast(msg, { ms: 5000 }); };
  view.querySelector('#ar-share').addEventListener('click', async () => {
    const r = report();
    const res = await shareText(r.text, r.filename, 'Performance-Bericht');
    if (res === 'shared') await done('Bericht geteilt.');
    else if (res === 'unsupported') { if (await copyText(r.text)) await done('Teilen geht hier nicht – Bericht wurde kopiert. Jetzt im KI-Chat einfügen.'); else toast('Teilen nicht möglich. Bitte „Als Textdatei“ nutzen.', { error: true }); }
  });
  view.querySelector('#ar-copy').addEventListener('click', async () => {
    if (await copyText(report().text)) await done('Bericht kopiert – jetzt im KI-Chat einfügen.');
    else toast('Kopieren nicht möglich. Öffne „Bericht ansehen“ und markiere den Text.', { error: true });
  });
  view.querySelector('#ar-file').addEventListener('click', async () => { const r = report(); download(r.filename, r.text, 'text/plain'); await done('Bericht gespeichert.'); });
  view.querySelector('#ar-raw').addEventListener('click', async () => {
    const c = current(); const raw = buildRawExport(repo.snapshot(), { weeks: c.weeks, sections: c.sections });
    const res = await shareText(raw.json, raw.filename, 'Performance-Rohdaten').catch(() => 'unsupported');
    if (res === 'unsupported') download(raw.filename, raw.json, 'application/json');
    if (res !== 'aborted') await done('Rohdaten exportiert.');
  });
  view.querySelector('#ar-instr').addEventListener('click', async () => {
    const text = buildProjectInstructions({ goal: formValues(goalForm).goal || '', profile, goals: repo.data.goals });
    await save();
    if (await copyText(text)) toast('Projekt-Anweisungen kopiert – im KI-Projekt bei „Anweisungen“ einfügen.', { ms: 6000 });
    else toast('Kopieren nicht möglich.', { error: true });
  });
  goalForm.addEventListener('submit', async (e) => { e.preventDefault(); await save(); toast('Ziel gespeichert.'); });
  remForm.addEventListener('submit', async (e) => { e.preventDefault(); await save(); toast('Erinnerung gespeichert.'); });
  view.querySelector('#ar-ics').addEventListener('click', async () => {
    await save();
    const c = current();
    const ics = buildReminderICS({ weekday: c.weekday, time: c.time, url: appUrl });
    download('wochenbericht-erinnerung.ics', ics, 'text/calendar');
    toast('Kalenderdatei erstellt – „Hinzufügen“ bzw. „Zum Kalender hinzufügen“ antippen.', { ms: 6000 });
  });
  return { keep: true };
}
