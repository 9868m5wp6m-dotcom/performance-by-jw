// GitHub data backup page: setup (private repo + fine-grained token), test, upload status.
import { html, icon, topbar, toast } from '../dom.js';
import { formatDateTime } from '../../core/dates.js';
import { githubState, isConfigured, repoName, setRepo, setToken, disconnect, testGithub, syncGithub } from '../../data/githubSync.js';
import { demoBanner } from './shared.js';
import { APP_VERSION } from './profile.js';

export function renderGithub(view, { repo, rerender }) {
  const st = githubState();
  const last = st.lastResult;
  const active = Boolean(isConfigured() && st.lastSyncAt && !st.lastError);
  const demo = repo.mode === 'demo';
  view.innerHTML = String(html`
    ${topbar('GitHub-Datensicherung', { back: '#/profile' })}
    ${demoBanner(repo)}
    <section class="section"><div class="card-head"><h2>${icon('upload')} Automatische Sicherung</h2><span class="badge ${active ? 'good' : ''}">${active ? 'aktiv' : isConfigured() ? 'eingerichtet' : 'nicht eingerichtet'}</span></div>
      <p class="muted small">Die App lädt beim Öffnen (höchstens alle 15 Minuten) und eine Minute nach jeder Änderung den aktuellen Stand in dein <strong>privates</strong> GitHub-Repository: Bericht der letzten 7 Tage, alle Rohdaten seit Beginn, eine vollständige Sicherung und für jede abgeschlossene Woche einen eigenen Ordner. Unveränderte Dateien werden nicht erneut hochgeladen.</p>
      ${repoName() ? html`<p class="small">Repository: <strong>${repoName()}</strong>${st.token ? '' : ' · noch kein Schlüssel'}</p>` : ''}
      ${st.lastSyncAt ? html`<p class="small" id="gh-last">Zuletzt hochgeladen: ${formatDateTime(st.lastSyncAt)}${last ? ` · ${last.changed ? `${last.changed} von ${last.files} Dateien aktualisiert` : 'alles schon aktuell'}` : ''}</p>` : ''}
      ${st.lastError ? html`<div class="banner-strip warn" id="gh-error">${icon('alert')}<div class="grow small">${st.lastError}</div></div>` : ''}
      <div class="btn-row"><button class="btn primary" id="gh-sync" ${demo || !isConfigured() ? 'disabled' : ''}>${icon('upload')}Jetzt hochladen</button><button class="btn" id="gh-test" ${isConfigured() ? '' : 'disabled'}>Verbindung testen</button></div>
      ${demo ? html`<p class="note">Im Demo-Modus wird nichts hochgeladen.</p>` : ''}
    </section>
    <section class="section"><details ${active ? '' : 'open'}><summary><h2 style="display:inline">Einrichtung${active ? ' & Schlüssel' : ' (einmalig, ca. 5 Minuten)'}</h2></summary>
      <ol class="steps small">
        <li>Bei <strong>github.com</strong> anmelden → oben rechts <strong>+</strong> → <strong>New repository</strong>. Name z. B. <code>performance-daten</code>, <strong>Private</strong> wählen, Häkchen bei „Add a README file“ → <strong>Create repository</strong>.</li>
        <li>Profilbild → <strong>Settings</strong> → ganz unten <strong>Developer settings</strong> → <strong>Personal access tokens</strong> → <strong>Fine-grained tokens</strong> → <strong>Generate new token</strong>.</li>
        <li>Name z. B. „Performance-App“, Ablauf z. B. 1 Jahr. <strong>Repository access: Only select repositories</strong> → nur <code>performance-daten</code> auswählen.</li>
        <li><strong>Permissions</strong> → Repository permissions → <strong>Contents: Read and write</strong>. Sonst nichts. → <strong>Generate token</strong> und kopieren. <em>Nicht</em> in einen Chat einfügen.</li>
        <li>Unten Repository-Name und Schlüssel eintragen → „Speichern“, dann „Verbindung testen“ und „Jetzt hochladen“.</li>
      </ol>
      <form id="gh-form" autocomplete="off">
        <div class="field"><label for="gh-repo">Repository</label><input class="input" id="gh-repo" name="repo" value="${repoName()}" placeholder="dein-name/performance-daten" autocapitalize="off" spellcheck="false"><div class="hint">Dein GitHub-Name / Name des Repositorys (oder die Adresse aus dem Browser).</div></div>
        <div class="field"><label for="gh-token">Zugangsschlüssel</label><input class="input" id="gh-token" name="token" type="password" placeholder="${st.token ? 'gespeichert – nur zum Ändern neu eintragen' : 'github_pat_…'}" autocapitalize="off" spellcheck="false"><div class="hint">Bleibt nur auf diesem Gerät gespeichert – nie in Sicherungen, Exporten oder im Repository.</div></div>
        <div class="btn-row"><button class="btn primary" type="submit">Speichern</button>${st.token ? html`<button class="btn ghost" type="button" id="gh-disconnect">Schlüssel entfernen</button>` : ''}</div>
      </form>
      <p class="note">Gut zu wissen: Die Daten liegen bei GitHub <strong>unverschlüsselt</strong>, aber privat – nur du (und wem du Zugriff gibst) kann sie sehen. Die App prüft vor jedem Hochladen, dass das Repository privat ist. Der Schlüssel darf nur dieses eine Repository lesen und schreiben und lässt sich bei GitHub jederzeit löschen. Auf dem iPad einen eigenen Schlüssel eintragen (oder denselben).</p>
    </details></section>`);
  const run = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message, { error: true, ms: 7000 }); } finally { rerender(); } };
  view.querySelector('#gh-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    try {
      setRepo(f.repo.value);
      if (f.token.value.trim()) setToken(f.token.value);
      f.token.value = '';
      toast('Gespeichert.');
      rerender();
    } catch (err) { toast(err.message, { error: true, ms: 6000 }); }
  });
  view.querySelector('#gh-disconnect')?.addEventListener('click', () => { if (confirm('Schlüssel von diesem Gerät entfernen? Die Daten bei GitHub bleiben erhalten.')) { disconnect(); rerender(); } });
  view.querySelector('#gh-test').addEventListener('click', (e) => run(e.currentTarget, async () => { const r = await testGithub(); toast(`Verbindung ok – „${r.name}“ ist privat und beschreibbar.`, { ms: 5000 }); }));
  view.querySelector('#gh-sync').addEventListener('click', (e) => run(e.currentTarget, async () => {
    const r = await syncGithub(repo, { force: true, appVersion: APP_VERSION });
    toast(r.changed ? `Hochgeladen: ${r.changed} Dateien aktualisiert.` : 'Alles schon aktuell.', { ms: 5000 });
  }));
}
