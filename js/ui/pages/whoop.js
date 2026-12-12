// WHOOP connection page: setup steps for the user's own Cloudflare Worker, sign-in, sync status.
import { html, icon, topbar, toast, metric, confirmDialog } from '../dom.js';
import { fmt } from '../../core/util.js';
import { formatDateTime } from '../../core/dates.js';
import { whoopState, isConnected, setProxy, setAutoApprove, pingProxy, startLogin, syncWhoop, disconnect } from '../../data/whoop.js';
import { demoBanner } from './shared.js';

export function renderWhoop(view, { repo, rerender }) {
  const s = whoopState();
  const connected = isConnected();
  const last = s.lastResult;
  const step = (n, title, done, body) => html`<div class="subcard" style="margin-top:12px"><div class="subcard-head"><span class="row" style="gap:8px">${done ? icon('check') : html`<span class="badge">${n}</span>`}<span>${title}</span></span></div>${body}</div>`;
  view.innerHTML = String(html`
    ${topbar('WHOOP', { back: '#/profile' })}
    ${demoBanner(repo)}
    ${repo.mode === 'demo' ? html`<div class="banner-strip warn">${icon('info')}<div class="grow small">Im Demo-Modus ist die WHOOP-Verbindung ausgeschaltet. Wechsle zu deinen echten Daten.</div></div>` : ''}
    <div class="card"><div class="card-head"><h2>${icon('heart')} Verbindung</h2><span class="badge ${connected ? 'good' : ''}">${connected ? 'verbunden' : 'nicht verbunden'}</span></div>
      ${connected ? html`
        <div class="metrics">${metric('Letzter Abruf', s.lastSyncAt ? formatDateTime(s.lastSyncAt) : '—')}${metric('Neue Werte', last ? fmt(last.queued) : '—')}${metric('Schon vorhanden', last ? fmt(last.duplicates) : '—')}${metric('Workouts mit Herzfrequenz', fmt(repo.data.activities.length))}</div>
        ${last?.workoutsMissing ? html`<div class="banner-strip warn">${icon('alert')}<div class="grow small">Workouts konnten nicht abgerufen werden. Wahrscheinlich fehlt die Freigabe dafür: Bitte unten auf <strong>„Neu verbinden“</strong> tippen und bei WHOOP alles erlauben.</div></div>` : ''}
        <p class="muted small">Die App holt beim Öffnen automatisch neue Werte, wenn der letzte Abruf älter als 6 Stunden ist: Recovery, HRV, Ruhepuls, Schlaf, Atemfrequenz, Strain und Energieverbrauch – und deine Workouts mit Herzfrequenz, Strain und Herzfrequenz-Zonen. Die Workouts werden automatisch deinen eingetragenen Kraft- und Schwimmtrainings zugeordnet.</p>
        <div class="btn-row"><button class="btn primary" id="w-sync" ${repo.mode === 'demo' ? 'disabled' : ''}>${icon('download')}Jetzt abrufen</button><button class="btn" id="w-sync90" ${repo.mode === 'demo' ? 'disabled' : ''}>Letzte 90 Tage abrufen</button><button class="btn danger" id="w-off">Trennen</button></div>`
      : html`<p class="muted small">Einmal einrichten, dann kommen deine WHOOP-Werte automatisch in die App. Deine Daten werden nur auf diesem Gerät gespeichert. Der Zwischendienst leitet nur weiter und speichert nichts.</p>`}
      ${!connected && s.lastError ? html`<details style="margin-top:10px"><summary class="small">Letzte Fehlermeldung von WHOOP (${formatDateTime(s.lastError.at)})</summary><pre class="small" style="white-space:pre-wrap;word-break:break-word">${s.lastError.status} ${s.lastError.body}</pre></details>` : ''}
      <div class="divider"></div>
      <label class="check"><input type="checkbox" id="w-auto" ${s.autoApprove !== false ? 'checked' : ''}> <span>Neue WHOOP-Werte ohne Prüfung übernehmen</span></label>
      <p class="note">Aus: neue Werte landen zuerst unter Profil → Import zur Freigabe.</p>
    </div>
    <div class="card"><h2>Einrichtung</h2>
      ${step(1, 'Zwischendienst bei Cloudflare anlegen', Boolean(s.proxyUrl), html`
        <p class="small">Den Code kopieren und bei Cloudflare in einen neuen Worker einfügen. Danach dort das Secret <code>WHOOP_CLIENT_SECRET</code> eintragen.</p>
        <div class="btn-row"><button class="btn" id="w-copy">${icon('copy')}Code kopieren</button></div>
        <details><summary>Code ansehen</summary><textarea class="input" id="w-code" rows="8" readonly style="font-family:ui-monospace,monospace;font-size:.72rem;margin-top:8px">Lade …</textarea></details>`)}
      ${step(2, 'Adresse des Zwischendienstes eintragen', Boolean(s.proxyUrl), html`
        <div class="field"><label for="w-url">Adresse (endet auf .workers.dev)</label><input class="input" id="w-url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="whoop-proxy.name.workers.dev" value="${s.proxyUrl || ''}"></div>
        <div class="btn-row"><button class="btn" id="w-save">${icon('check')}Speichern & testen</button></div>`)}
      ${step(3, 'Mit WHOOP verbinden', connected, html`
        <p class="small">Du wirst zu WHOOP weitergeleitet, meldest dich an und erlaubst den Lesezugriff. Danach kommst du hierher zurück.</p>
        <button class="btn primary" id="w-login" ${!s.proxyUrl || repo.mode === 'demo' ? 'disabled' : ''}>${icon('heart')}${connected ? 'Neu verbinden' : 'Mit WHOOP verbinden'}</button>`)}
    </div>`);

  let code = null;
  const codeBox = view.querySelector('#w-code');
  fetch('whoop/worker.js').then((r) => r.text()).then((t) => { code = t; codeBox.value = t; }).catch(() => { codeBox.value = 'Code konnte nicht geladen werden.'; });
  view.querySelector('#w-copy').addEventListener('click', async () => {
    if (!code) { toast('Code wird noch geladen, bitte gleich nochmal tippen.'); return; }
    try { await navigator.clipboard.writeText(code); toast('Code kopiert.'); }
    catch { codeBox.closest('details').open = true; codeBox.select(); toast('Kopieren nicht erlaubt: Code ist markiert, bitte manuell kopieren.', { ms: 5000 }); }
  });
  view.querySelector('#w-save').addEventListener('click', async () => {
    try {
      setProxy(view.querySelector('#w-url').value);
      const info = await pingProxy();
      toast(info.version ? `Zwischendienst erreichbar (Code-Version ${info.version}, Secret ${info.secretLength} Zeichen${info.secretLooksMasked ? ' – sieht nach Punkten statt echten Zeichen aus!' : ''}).` : 'Zwischendienst erreichbar und eingerichtet (alte Code-Version).', { ms: 8000 });
    } catch (e) { toast(e.message, { error: true, ms: 6000 }); }
    rerender();
  });
  view.querySelector('#w-login')?.addEventListener('click', () => startLogin());
  view.querySelector('#w-auto').addEventListener('change', (e) => { setAutoApprove(e.target.checked); toast(e.target.checked ? 'Neue Werte werden direkt übernommen.' : 'Neue Werte gehen zuerst in die Prüfung.'); });
  const run = async (btn, days) => {
    btn.disabled = true; btn.textContent = 'Rufe ab …';
    try {
      const r = await syncWhoop(repo, { days });
      const values = r.approved ? `${r.approved} neue Werte übernommen` : r.queuedForReview ? `${r.queuedForReview} neue Werte warten unter Import auf Freigabe` : 'keine neuen Tageswerte';
      toast(`${values} · ${r.activities} Workouts mit Herzfrequenz abgeglichen.`, { ms: 6000 });
    } catch (e) { toast(e.message, { error: true, ms: 6000 }); }
    rerender();
  };
  view.querySelector('#w-sync')?.addEventListener('click', (e) => run(e.currentTarget));
  view.querySelector('#w-sync90')?.addEventListener('click', (e) => run(e.currentTarget, 90));
  view.querySelector('#w-off')?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'WHOOP trennen?', body: 'Die Anmeldung wird von diesem Gerät entfernt. Bereits übernommene Werte bleiben erhalten. Den Zugriff kannst du zusätzlich in der WHOOP-App widerrufen.', confirmLabel: 'Trennen', danger: true }))) return;
    disconnect(); toast('WHOOP getrennt.'); rerender();
  });
  return { keep: true };
}
