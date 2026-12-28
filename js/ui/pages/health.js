// Apple Health import via iOS Shortcut: nutrition day totals incl. micronutrients (e.g. from Yazio) and body weight.
// Web apps cannot read Apple Health directly; the Shortcut collects the values, the user pastes them here.
import { html, icon, topbar, toast, readFile } from '../dom.js';
import { fmt } from '../../core/util.js';
import { iso, formatDateTime, formatDate, fromDayKey } from '../../core/dates.js';
import { parseHealthExport, planHealthImport, mergeWithBuffer } from '../../core/import/health.js';
import { demoBanner, backTo } from './shared.js';
import { githubState, isConfigured as githubReady, repoName, INBOX_HEALTH, healthKey, newHealthKey, setHealthKey } from '../../data/githubSync.js';
import { autoHealthInbox, healthUploadUrl, testHealthUpload } from '../../data/healthInbox.js';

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
  const gh = githubState();
  const ghOk = githubReady();
  // Der Schlüssel entsteht beim ersten Öffnen und bleibt nur auf diesem Gerät.
  if (!healthKey()) setHealthKey(newHealthKey());
  const upKey = healthKey();
  const upUrl = healthUploadUrl();
  view.innerHTML = String(html`
    ${topbar('Apple Health', { back: backTo(params, '#/profile') })}
    ${demoBanner(repo)}
    <section class="section"><div class="card-head"><h2>${icon('food')} Ernährung & Gewicht übernehmen</h2>${last ? html`<span class="badge good">eingerichtet</span>` : ''}</div>
      <p class="muted small">Kalorien, Makros, Mikronährstoffe (z. B. Eisen, Magnesium, Vitamin D, Zucker) und Körpergewicht aus Apple Health – z. B. aus Yazio. Ein Apple-Kurzbefehl sammelt die Werte und lädt sie automatisch in dein privates Daten-Repository; die App holt sie beim Öffnen. Einfügen per Hand geht weiterhin.</p>
      <div class="subcard"><div class="subcard-head">Automatisch über GitHub ${ghOk ? (gh.healthLastAt ? html`<span class="badge good">aktiv</span>` : html`<span class="badge">wartet auf erste Datei</span>`) : html`<span class="badge warn">GitHub fehlt</span>`}</div>
        ${ghOk ? html`<p class="small">${gh.healthLastAt ? `Zuletzt übernommen: ${formatDateTime(gh.healthLastAt)} (${gh.healthLastName})` : 'Noch keine Datei vom Kurzbefehl angekommen.'}${gh.healthCheckAt ? ` · Zuletzt nachgesehen: ${formatDateTime(gh.healthCheckAt)}` : ''}</p>
          ${gh.healthLastSummary?.problems?.length ? html`<p class="note">Probleme: ${gh.healthLastSummary.problems.join(' · ')}</p>` : ''}
          <button class="btn small" id="ah-inbox" type="button" ${repo.mode === 'demo' ? 'disabled' : ''}>Jetzt nachsehen</button>`
        : html`<p class="small">Zuerst unter <a href="#/profile/github">Profil → GitHub</a> dein privates Daten-Repository verbinden.</p>`}
      </div>
      ${last ? html`<p class="small">Zuletzt: ${formatDateTime(last.at)} · ${fmt(last.days)} Tage Ernährung, ${fmt(last.weights)} Gewichtswerte${last.extras ? `, ${fmt(last.extras)} Schritt-/Koffeinwerte` : ''}${last.ignored ? ` · ${fmt(last.ignored)} Zeilen ignoriert` : ''}</p>` : ''}
      ${last?.mixedDays?.length ? html`<div class="banner-strip warn">${icon('alert')}<div class="grow small">An ${fmt(last.mixedDays.length)} Tag(en) gibt es zusätzlich manuell erfasste Mahlzeiten (${last.mixedDays.map((d) => formatDate(fromDayKey(d))).join(', ')}). Sie werden zur Tagessumme addiert – bitte doppelte Einträge löschen.</div></div>` : ''}
      ${last?.skipped?.length ? html`<p class="note">Übersprungen: ${last.skipped.join(' · ')}</p>` : ''}
      <label class="small" for="ah-text"><strong>Hier lange tippen → „Einsetzen“</strong> – wird sofort übernommen</label>
      <textarea class="input" id="ah-text" rows="3" placeholder="Lange tippen → Einsetzen" style="margin-top:8px;font-family:ui-monospace,monospace;font-size:.75rem" ${repo.mode === 'demo' ? 'disabled' : ''}></textarea>
      <div class="btn-row">
        <button class="btn small" id="ah-go" ${repo.mode === 'demo' ? 'disabled' : ''}>Übernehmen</button>
        <button class="btn small ghost" id="ah-paste" ${repo.mode === 'demo' ? 'disabled' : ''}>Aus Zwischenablage lesen</button>
        <label class="btn small ghost" for="ah-file">Datei wählen</label><input type="file" id="ah-file" accept=".txt,.csv,text/plain" hidden>
      </div>
      ${repo.mode === 'demo' ? html`<p class="note">Im Demo-Modus wird nichts übernommen.</p>` : ''}
      <p class="note">Pro Tag entsteht ein Eintrag „Tagessumme Apple Health“. Erneutes Übernehmen aktualisiert ihn, statt ihn doppelt zu zählen. Gewicht landet unter Körper. Alles bleibt auf diesem Gerät.</p>
    </section>

    <section class="section"><details ${last ? '' : 'open'}><summary><h2 style="display:inline">Kurzbefehl einrichten (einmalig, ca. 10 Min.)</h2></summary>
      <p class="small muted">Voraussetzung: deine Ernährungs-App (z. B. Yazio) schreibt in Apple Health. Prüfen: Health-App → oben rechts auf dein <strong>Profilbild</strong> → <strong>Apps</strong> → <strong>YAZIO</strong> → Schreibrechte für Energie, Makros und Mikronährstoffe an. Ob Daten ankommen, siehst du unter Health → <strong>Entdecken</strong> → Ernährung → Protein.</p>
      <ol class="steps small">
        <li>App <strong>Kurzbefehle</strong> öffnen → <strong>+</strong> → Name „PBJW Health“.</li>
        <li>Aktion zum <strong>Suchen von Health-Daten</strong> hinzufügen: in der Aktionssuche „Health“ eingeben und die Aktion mit „… suchen“ wählen (englisch „Find Health Samples“; der deutsche Name hängt von der iOS-Version ab).<br>
          Typ: <strong>Nahrungsenergie</strong> · Filter <strong>Startdatum</strong> „in den letzten <strong>7</strong> Tagen“ · falls angeboten <strong>Gruppieren nach: Tag</strong>.</li>
        <li>Aktion <strong>„Mit jedem wiederholen“</strong> (Repeat with Each) direkt darunter.</li>
        <li>In die Wiederholung die Aktion <strong>„Text“</strong> legen und so füllen – die blauen Felder über „Variable auswählen → Wiederholungsobjekt“ und dann die Eigenschaft wählen:<br>
          <code>Typ</code>;<code>Startdatum</code>;<code>Wert</code>;<code>Einheit</code><br>
          (also: Wiederholungsobjekt → Typ, ein Semikolon, Wiederholungsobjekt → Startdatum, Semikolon, … ). Beim Startdatum am besten Datumsformat <strong>ISO 8601</strong> wählen.</li>
        <li>Ebenfalls in die Wiederholung: <strong>„Zu Variable hinzufügen“</strong> → Variable <strong>Daten</strong>.</li>
        <li>Die Schritte 2–5 noch dreimal anlegen (lange auf die Aktion tippen → <strong>Duplizieren</strong>) und nur den Typ ändern: <strong>Protein</strong>, <strong>Kohlenhydrate</strong>, <strong>Fett gesamt</strong>. Für die Wochenauswertung zusätzlich je ein Block für die <strong>Mikronährstoffe</strong>, die du sehen willst, z. B. <strong>Zucker</strong>, <strong>Gesättigte Fettsäuren</strong>, <strong>Natrium</strong>, <strong>Eisen</strong>, <strong>Magnesium</strong>, <strong>Vitamin D</strong>, <strong>Calcium</strong>, <strong>Kalium</strong>, <strong>Zink</strong>, <strong>Vitamin C</strong>, <strong>Vitamin B12</strong>, <strong>Folat</strong> (alle Typen aus Apple Health werden erkannt). Optional <strong>Ballaststoffe</strong>, <strong>Schritte</strong> und <strong>Koffein</strong> (je mit „Gruppieren nach: Tag“) – die landen im Check-in-Bereich „Alltag“ und in den Auswertungen.</li>
        <li>Einmal mehr für <strong>Gewicht</strong> (Körpergewicht), hier ohne „Gruppieren“.</li>
        <li>Ganz am Ende: <strong>„In Zwischenablage kopieren“</strong> mit der Variable <strong>Daten</strong>.</li>
        <li>Testen: Kurzbefehl antippen, dann hier ins Feld lange tippen → <strong>„Einsetzen“</strong>.</li>
      </ol>
      <h3>Automatisch hochladen (statt Einfügen)</h3>
      <p class="small muted">Der Kurzbefehl schickt die Zeilen nur noch als Text an deinen Cloudflare-Worker – Dateiname, Kodierung und GitHub erledigt der Worker. Drei Schritte am Kurzbefehl, dafür einmalig drei Secrets bei Cloudflare.</p>
      <h4 class="small">Einmalig bei Cloudflare</h4>
      <ol class="steps small">
        <li>Worker-Code kopieren <button class="btn small" id="ah-code" type="button">${icon('copy')}Code kopieren</button> – bei Cloudflare deinen Worker (der von WHOOP) öffnen → <strong>Edit code</strong> → alles ersetzen → <strong>Deploy</strong>. WHOOP und Hevy laufen unverändert weiter.</li>
        <li>Einen GitHub-Token nur für dieses Repository anlegen: github.com → Settings → Developer settings → Fine-grained tokens → Generate new token · Repository access: <strong>nur ${repoName() || 'dein Daten-Repository'}</strong> · Permissions: <strong>Contents: Read and write</strong> · Ablauf z. B. 1 Jahr. Den Token nur bei Cloudflare eintragen – nie in einen Chat.</li>
        <li>Bei Cloudflare → Settings → Variables and Secrets → <strong>Add</strong>, Typ <strong>Secret</strong>, dreimal, danach <strong>Deploy</strong>:<br>
          <code>HEALTH_KEY</code> = dein Schlüssel von unten · <code>DATA_REPO</code> = <code>${repoName() || 'name/dein-daten-repository'}</code> · <code>DATA_REPO_TOKEN</code> = der GitHub-Token</li>
        <li>Hier <button class="btn small" id="ah-test" type="button">Verbindung testen</button></li>
      </ol>
      <div class="field"><label for="ah-key">Dein Schlüssel (für <code>HEALTH_KEY</code>)</label><div class="row" style="gap:8px"><input class="input" id="ah-key" value="${upKey}" readonly><button class="btn" id="ah-keycopy" type="button">${icon('copy')}Kopieren</button></div>
        <div class="hint">Zufällig erzeugt und nur auf diesem Gerät gespeichert – nicht in Sicherungen, nicht in Exporten. Er erlaubt ausschließlich das Ablegen einer Datei in <code>${INBOX_HEALTH}</code>. Auf einem zweiten Gerät denselben Schlüssel eintragen: <button class="linkish" id="ah-keyedit" type="button">Schlüssel ändern</button></div></div>
      <h4 class="small">Am Ende des Kurzbefehls</h4>
      <ol class="steps small">
        <li><strong>„Text kombinieren“</strong> → Variable <strong>Daten</strong>, Trennzeichen <strong>Neue Zeile</strong>.</li>
        <li><strong>„Inhalte von URL abrufen“</strong> mit der Adresse<br>
          ${upUrl ? html`<code style="word-break:break-all">${upUrl}</code> <button class="btn small" id="ah-urlcopy" type="button">${icon('copy')}Kopieren</button>` : html`<em>– zuerst unter <a href="#/profile/whoop">Profil → WHOOP</a> die Worker-Adresse eintragen</em>`}<br>
          Methode <strong>POST</strong> · Header <code>X-Health-Key</code> = dein Schlüssel von oben · Haupttext <strong>Datei</strong> → Variable <strong>Kombinierter Text</strong>.</li>
        <li>Testen: Kurzbefehl ausführen. Er zeigt <em>„Gespeichert: … Zeilen.“</em> – dann hier oben <strong>„Jetzt nachsehen“</strong> tippen.</li>
      </ol>
      <p class="note small">Kein Datumsformat, kein Base64, kein „sha“ mehr: der Worker vergibt den Dateinamen selbst. Schlägt etwas fehl, antwortet er im Klartext, was fehlt.</p>
      <p class="small"><strong>Automatisch jeden Abend:</strong> Kurzbefehle → <strong>Automation</strong> → <strong>+</strong> → <strong>Tageszeit</strong> (z. B. 21:30, täglich) → <strong>Sofort ausführen</strong> → Kurzbefehl „PBJW Health“. Mit dem Hochladen oben kommt alles von selbst; sonst in der App ins Feld lange tippen → „Einsetzen“.</p>
      <details><summary>So sieht der Text aus, den der Kurzbefehl erzeugt</summary><pre class="small" style="white-space:pre-wrap">${EXAMPLE}</pre>
        <p class="note">Deutsche oder englische Typnamen, Komma oder Punkt, „kcal“/„kJ“/„g“/„kg“ und deutsche Datumsangaben werden erkannt. Andere Werte (Schritte, aktive Energie …) werden ignoriert.</p></details>
    </details></section>`);

  const run = async (getText) => {
    try {
      const text = await getText();
      const r = await importHealthText(repo, text);
      const got = { energy: 'Kalorien', protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett', fiber: 'Ballaststoffe' };
      const recv = r.kinds.map((k) => got[k]).filter(Boolean).join(', ');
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
  view.querySelector('#ah-inbox')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      const r = await autoHealthInbox(repo, { force: true });
      toast(!r ? 'GitHub ist nicht eingerichtet.' : r.files ? `${r.files} Datei(en) vom Kurzbefehl: ${r.days} Tage Ernährung, ${r.weights} Gewichtswerte übernommen.${r.problems.length ? ` ${r.problems[0]}` : ''}` : 'Keine neue Datei vom Kurzbefehl.', { ms: 6000, error: Boolean(r?.problems?.length && !r.days) });
    } catch (err) { toast(`GitHub: ${err.message}`, { error: true, ms: 6000 }); }
    rerender();
  });
  view.querySelector('#ah-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) run(() => readFile(f)); });

  // --- Automatisch hochladen: Worker-Code, Schlüssel, Adresse, Test ---
  const copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); toast(done); }
    catch { toast('Kopieren nicht erlaubt – bitte das Feld lange antippen und „Kopieren“ wählen.', { error: true, ms: 6000 }); }
  };
  let workerCode = null;
  fetch('whoop/worker.js').then((r) => (r.ok ? r.text() : null)).then((t) => { workerCode = t; }).catch(() => {});
  view.querySelector('#ah-code')?.addEventListener('click', () => {
    if (!workerCode) { toast('Code wird noch geladen, bitte gleich nochmal tippen.'); return; }
    copy(workerCode, 'Worker-Code kopiert.');
  });
  view.querySelector('#ah-keycopy')?.addEventListener('click', () => copy(healthKey(), 'Schlüssel kopiert.'));
  view.querySelector('#ah-urlcopy')?.addEventListener('click', () => copy(healthUploadUrl(), 'Adresse kopiert.'));
  view.querySelector('#ah-keyedit')?.addEventListener('click', () => {
    const v = prompt('Schlüssel (mind. 16 Zeichen), z. B. vom anderen Gerät:', healthKey());
    if (v === null) return;
    try { setHealthKey(v); toast('Schlüssel gespeichert. Bei Cloudflare HEALTH_KEY auf denselben Wert setzen.', { ms: 7000 }); rerender(); }
    catch (err) { toast(err.message, { error: true }); }
  });
  view.querySelector('#ah-test')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { await testHealthUpload(); toast('Der Worker ist bereit für Apple Health.', { ms: 5000 }); }
    catch (err) { toast(err.message, { error: true, ms: 9000 }); }
    finally { e.currentTarget.disabled = false; }
  });
}
