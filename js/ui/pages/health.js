// Apple Health import via iOS Shortcut: nutrition day totals (e.g. from Foodvisor) and body weight.
// Web apps cannot read Apple Health directly; the Shortcut collects the values, the user pastes them here.
import { html, icon, topbar, toast, readFile } from '../dom.js';
import { fmt } from '../../core/util.js';
import { iso, formatDateTime, formatDate, fromDayKey } from '../../core/dates.js';
import { parseHealthExport, planHealthImport, mergeWithBuffer } from '../../core/import/health.js';
import { demoBanner, backTo } from './shared.js';

export const EXAMPLE = 'Nahrungsenergie;2026-12-12T12:30:00+01:00;640;kcal\nProtein;2026-12-12T12:30:00+01:00;42,5;g\nGewicht;2026-12-12T07:10:00+01:00;78,4;kg';

/** Imports the Shortcut text into the repo. Returns a summary for the UI. */
export async function importHealthText(repo, text) {
  const parsed = parseHealthExport(text);
  if (!parsed.report.used) throw new Error(parsed.report.lines ? `Keine passenden Werte gefunden. ${parsed.report.problems[0] || ''}` : 'Kein Text gefunden – zuerst den Kurzbefehl ausführen.');
  const merged = mergeWithBuffer(parsed, repo.setting('healthBuffer'));
  const plan = planHealthImport(merged.parsed, repo.data, { cutOldest: false });
  await repo.saveSetting('healthBuffer', merged.buffer);
  const meals = plan.meals.map(({ manualSameDay, dayTotal, ...m }) => m);
  if (meals.length) await repo.saveMany('meals', meals);
  if (plan.measurements.length) await repo.saveMany('measurements', plan.measurements);
  const result = { at: iso(new Date()), days: meals.length, weights: plan.measurements.filter((m) => m.kind === 'bodyWeight').length, extras: plan.measurements.filter((m) => m.kind !== 'bodyWeight').length, skipped: plan.skipped, kinds: [...new Set(parsed.nutrition.flatMap((d) => [...d.has]))], ignored: parsed.report.ignored, problems: parsed.report.problems, mixedDays: plan.meals.filter((m) => m.manualSameDay).map((m) => m.externalID.slice(-10)) };
  await repo.saveSetting('healthImport', result);
  return result;
}

export function renderHealth(view, { repo, params, rerender }) {
  const last = repo.setting('healthImport');
  view.innerHTML = String(html`
    ${topbar('Apple Health', { back: backTo(params, '#/profile') })}
    ${demoBanner(repo)}
    <section class="section"><div class="card-head"><h2>${icon('food')} Ernährung & Gewicht übernehmen</h2>${last ? html`<span class="badge good">eingerichtet</span>` : ''}</div>
      <p class="muted small">Kalorien, Protein, Kohlenhydrate, Fett und Körpergewicht aus Apple Health – z. B. aus Foodvisor. Ein Apple-Kurzbefehl sammelt die Werte, hier setzt du sie ein.</p>
      ${last ? html`<p class="small">Zuletzt: ${formatDateTime(last.at)} · ${fmt(last.days)} Tage Ernährung, ${fmt(last.weights)} Gewichtswerte${last.extras ? `, ${fmt(last.extras)} Schritt-/Koffeinwerte` : ''}${last.ignored ? ` · ${fmt(last.ignored)} Zeilen ignoriert` : ''}</p>` : ''}
      ${last?.mixedDays?.length ? html`<div class="banner-strip warn">${icon('alert')}<div class="grow small">An ${fmt(last.mixedDays.length)} Tag(en) gibt es zusätzlich manuell erfasste Mahlzeiten (${last.mixedDays.map((d) => formatDate(fromDayKey(d))).join(', ')}). Sie werden zur Tagessumme addiert – bitte doppelte Einträge löschen.</div></div>` : ''}
      ${last?.skipped?.length ? html`<p class="note">Übersprungen: ${last.skipped.join(' · ')}</p>` : ''}
      <label class="small" for="ah-text"><strong>Hier lange tippen → „Einsetzen“</strong> – wird sofort übernommen</label>
      <textarea class="input" id="ah-text" rows="3" placeholder="Lange tippen → Einsetzen" style="margin-top:6px;font-family:ui-monospace,monospace;font-size:.75rem" ${repo.mode === 'demo' ? 'disabled' : ''}></textarea>
      <div class="btn-row">
        <button class="btn small" id="ah-go" ${repo.mode === 'demo' ? 'disabled' : ''}>Übernehmen</button>
        <button class="btn small ghost" id="ah-paste" ${repo.mode === 'demo' ? 'disabled' : ''}>Aus Zwischenablage lesen</button>
        <label class="btn small ghost" for="ah-file">Datei wählen</label><input type="file" id="ah-file" accept=".txt,.csv,text/plain" hidden>
      </div>
      ${repo.mode === 'demo' ? html`<p class="note">Im Demo-Modus wird nichts übernommen.</p>` : ''}
      <p class="note">Pro Tag entsteht ein Eintrag „Tagessumme Apple Health“. Erneutes Übernehmen aktualisiert ihn, statt ihn doppelt zu zählen. Gewicht landet unter Körper. Alles bleibt auf diesem Gerät.</p>
    </section>

    <section class="section"><details ${last ? '' : 'open'}><summary><h2 style="display:inline">Kurzbefehl einrichten (einmalig, ca. 10 Min.)</h2></summary>
      <p class="small muted">Voraussetzung: Foodvisor schreibt in Apple Health. Prüfen: Health-App → oben rechts auf dein <strong>Profilbild</strong> → <strong>Apps</strong> (unter Datenschutz) → <strong>Foodvisor</strong> → Schreibrechte für Energie, Protein, Kohlenhydrate, Fett an. Alternativ: Einstellungen → Apps → Health → Datenzugriff & Geräte → Foodvisor. Ob Daten ankommen, siehst du unter Health → <strong>Entdecken</strong> → Ernährung → Protein.</p>
      <ol class="steps small">
        <li>App <strong>Kurzbefehle</strong> öffnen → <strong>+</strong> → Name „PBJW Health“.</li>
        <li>Aktion zum <strong>Suchen von Health-Daten</strong> hinzufügen: in der Aktionssuche „Health“ eingeben und die Aktion mit „… suchen“ wählen (englisch „Find Health Samples“; der deutsche Name hängt von der iOS-Version ab).<br>
          Typ: <strong>Nahrungsenergie</strong> · Filter <strong>Startdatum</strong> „in den letzten <strong>7</strong> Tagen“ · falls angeboten <strong>Gruppieren nach: Tag</strong>.</li>
        <li>Aktion <strong>„Mit jedem wiederholen“</strong> (Repeat with Each) direkt darunter.</li>
        <li>In die Wiederholung die Aktion <strong>„Text“</strong> legen und so füllen – die blauen Felder über „Variable auswählen → Wiederholungsobjekt“ und dann die Eigenschaft wählen:<br>
          <code>Typ</code>;<code>Startdatum</code>;<code>Wert</code>;<code>Einheit</code><br>
          (also: Wiederholungsobjekt → Typ, ein Semikolon, Wiederholungsobjekt → Startdatum, Semikolon, … ). Beim Startdatum am besten Datumsformat <strong>ISO 8601</strong> wählen.</li>
        <li>Ebenfalls in die Wiederholung: <strong>„Zu Variable hinzufügen“</strong> → Variable <strong>Daten</strong>.</li>
        <li>Die Schritte 2–5 noch dreimal anlegen (lange auf die Aktion tippen → <strong>Duplizieren</strong>) und nur den Typ ändern: <strong>Protein</strong>, <strong>Kohlenhydrate</strong>, <strong>Fett gesamt</strong>. Optional <strong>Ballaststoffe</strong>, <strong>Schritte</strong> und <strong>Koffein</strong> (je mit „Gruppieren nach: Tag“) – die landen im Check-in-Bereich „Alltag“ und in den Auswertungen.</li>
        <li>Einmal mehr für <strong>Gewicht</strong> (Körpergewicht), hier ohne „Gruppieren“.</li>
        <li>Ganz am Ende: <strong>„In Zwischenablage kopieren“</strong> mit der Variable <strong>Daten</strong>.</li>
        <li>Testen: Kurzbefehl antippen, dann hier ins Feld lange tippen → <strong>„Einsetzen“</strong>.</li>
      </ol>
      <p class="small"><strong>Automatisch jeden Abend:</strong> Kurzbefehle → <strong>Automation</strong> → <strong>+</strong> → <strong>Tageszeit</strong> (z. B. 21:30, täglich) → <strong>Sofort ausführen</strong> → Kurzbefehl „PBJW Health“. Danach in der App ins Feld lange tippen → „Einsetzen“.</p>
      <details><summary>So sieht der Text aus, den der Kurzbefehl erzeugt</summary><pre class="small" style="white-space:pre-wrap">${EXAMPLE}</pre>
        <p class="note">Deutsche oder englische Typnamen, Komma oder Punkt, „kcal“/„kJ“/„g“/„kg“ und deutsche Datumsangaben werden erkannt. Andere Werte (Schritte, aktive Energie …) werden ignoriert.</p></details>
    </details></section>`);

  const run = async (getText) => {
    try {
      const text = await getText();
      const r = await importHealthText(repo, text);
      const got = { energy: 'Kalorien', protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett', fiber: 'Ballaststoffe' };
      const recv = r.kinds.map((k) => got[k]).join(', ');
      toast(r.days || r.weights || r.extras ? `Apple Health: ${r.days} Tage Ernährung, ${r.weights} Gewichtswerte${r.extras ? `, ${r.extras} Schritt-/Koffeinwerte` : ''} übernommen.` : r.skipped.length ? `${recv || 'Werte'} erhalten und gemerkt – ${r.skipped[0].split(': ')[1]}.` : 'Apple Health: alles schon aktuell.', { ms: 6000 });
    } catch (e) { toast(e.message, { error: true, ms: 7000 }); }
    rerender();
  };
  view.querySelector('#ah-paste').addEventListener('click', () => run(async () => {
    if (!navigator.clipboard?.readText) throw new Error('Bitte ins Feld oben lange tippen → „Einsetzen“.');
    try { return await navigator.clipboard.readText(); } catch { throw new Error('Direktes Lesen nicht erlaubt – bitte ins Feld oben lange tippen → „Einsetzen“.'); }
  }));
  const box = view.querySelector('#ah-text');
  view.querySelector('#ah-go').addEventListener('click', () => run(async () => box.value));
  // Pasting into the field imports at once (iOS web apps usually may not read the clipboard by button).
  box.addEventListener('paste', (e) => {
    const t = e.clipboardData?.getData('text');
    if (t) { e.preventDefault(); box.value = t; run(async () => t); }
    else setTimeout(() => { if (box.value.trim()) run(async () => box.value); }, 50);
  });
  view.querySelector('#ah-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) run(() => readFile(f)); });
}
