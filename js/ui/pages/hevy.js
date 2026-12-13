// Hevy live import page: setup (Hevy Pro API key + app key as Worker secrets), test, sync status.
import { html, icon, topbar, toast } from '../dom.js';
import { fmt } from '../../core/util.js';
import { formatDateTime } from '../../core/dates.js';
import { hevyState, proxyURL, isConfigured, setAppKey, setHevyProxy, newAppKey, testHevy, syncHevy, resetHevy } from '../../data/hevy.js';
import { demoBanner } from './shared.js';

export function renderHevy(view, { repo, rerender }) {
  const s = hevyState();
  if (!s.appKey) setAppKey(newAppKey());
  const st = hevyState();
  const last = st.lastResult;
  const active = Boolean(st.lastSyncAt && !st.lastError);
  view.innerHTML = String(html`
    ${topbar('Hevy', { back: '#/profile' })}
    ${demoBanner(repo)}
    <section class="section"><div class="card-head"><h2>${icon('strength')} Automatischer Import</h2><span class="badge ${isConfigured() && st.lastSyncAt && !st.lastError ? 'good' : ''}">${st.lastSyncAt && !st.lastError ? 'aktiv' : 'nicht eingerichtet'}</span></div>
      <p class="muted small">Deine Hevy-Trainings (Übungen, Sätze, kg, Wdh., Aufwärm-/Versagenssätze, RPE) kommen beim Öffnen der App automatisch herein – höchstens alle 30 Minuten. Beim ersten Abruf die letzten 12 Monate. Gelöschte Hevy-Trainings werden auch hier entfernt. Nichts wird an Hevy zurückgeschrieben.</p>
      ${st.lastSyncAt ? html`<p class="small">Letzter Abruf: ${formatDateTime(st.lastSyncAt)}${last ? ` · neu ${fmt(last.added)}, aktualisiert ${fmt(last.updated + last.replaced)}, gelöscht ${fmt(last.deleted)}${last.skipped ? `, ${fmt(last.skipped)} übersprungen (schon manuell erfasst)` : ''}` : ''}</p>` : ''}
      ${st.lastError ? html`<div class="banner-strip warn">${icon('alert')}<div class="grow small">${st.lastError}</div></div>` : ''}
      <div class="btn-row"><button class="btn primary" id="h-sync" ${repo.mode === 'demo' ? 'disabled' : ''}>${icon('download')}Jetzt abrufen</button><button class="btn" id="h-test">Verbindung testen</button><button class="btn ghost" id="h-full" ${repo.mode === 'demo' ? 'disabled' : ''}>Alles neu laden</button></div>
      ${repo.mode === 'demo' ? html`<p class="note">Im Demo-Modus wird nichts aus Hevy übernommen.</p>` : ''}
    </section>
    <section class="section"><details ${active ? '' : 'open'}><summary><h2 style="display:inline">Einrichtung${active ? ' & Schlüssel' : ' (einmalig, ca. 10 Minuten)'}</h2></summary>
      <ol class="steps small">
        <li><strong>Hevy Pro</strong> ist nötig – nur Pro-Nutzer bekommen einen API-Schlüssel.</li>
        <li>Am Computer oder Handy-Browser <strong>hevy.com</strong> öffnen → Settings → <strong>Developer</strong> → API-Schlüssel erstellen und kopieren. <em>Nicht</em> in einen Chat einfügen.</li>
        <li>Bei Cloudflare deinen Worker (der von WHOOP) öffnen → Settings → Variables and Secrets → <strong>Add</strong> → Typ <strong>Secret</strong>, Name <code>HEVY_API_KEY</code>, Wert = Hevy-Schlüssel → Deploy.</li>
        <li>Noch ein Secret: Name <code>HEVY_APP_KEY</code>, Wert = dein App-Schlüssel von unten (Kopieren-Knopf) → Deploy.</li>
        <li>Worker-Code kopieren <button class="btn small" id="h-code" type="button">${icon('copy')}Code kopieren</button> – bei Cloudflare im selben Worker unter „Edit code“ alles ersetzen und <strong>Deploy</strong> drücken. Der Code enthält WHOOP <em>und</em> Hevy; WHOOP läuft unverändert weiter.</li>
        <li>Hier „Verbindung testen“, dann „Jetzt abrufen“.</li>
      </ol>
      <div class="field"><label for="h-key">Dein App-Schlüssel (für HEVY_APP_KEY)</label><div class="row" style="gap:8px"><input class="input" id="h-key" value="${st.appKey}" readonly><button class="btn" id="h-copy">${icon('copy')}Kopieren</button></div>
        <div class="hint">Zufällig erzeugt und nur auf diesem Gerät gespeichert. Er erlaubt nur das Lesen deiner Hevy-Trainings über deinen Worker. Auf dem iPad denselben Schlüssel eintragen: <button class="linkish" id="h-edit" type="button">Schlüssel ändern</button></div></div>
      <div class="field"><label for="h-proxy">Worker-Adresse</label><input class="input" id="h-proxy" value="${proxyURL()}" placeholder="https://…workers.dev" autocomplete="off"><div class="hint">Normalerweise dieselbe wie bei WHOOP – wird automatisch übernommen.</div></div>
      <p class="note">Sicherheit: Der Hevy-Schlüssel liegt nur als Secret in deinem Cloudflare-Konto, nicht in der App. Der Worker beantwortet nur lesende Anfragen nach Trainings und nur mit dem passenden App-Schlüssel.</p>
    </details></section>`);
  const run = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message, { error: true, ms: 7000 }); } finally { btn.disabled = false; rerender(); } };
  let code = null;
  fetch('whoop/worker.js').then((r) => r.ok ? r.text() : null).then((t) => { code = t; }).catch(() => {});
  view.querySelector('#h-code').addEventListener('click', async () => {
    if (!code) { toast('Code wird noch geladen, bitte gleich nochmal tippen.'); return; }
    try { await navigator.clipboard.writeText(code); toast('Worker-Code kopiert.'); } catch { toast('Kopieren nicht erlaubt – bitte unter Profil → WHOOP „Code ansehen“.', { error: true, ms: 6000 }); }
  });
  view.querySelector('#h-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(hevyState().appKey); toast('App-Schlüssel kopiert.'); } catch { view.querySelector('#h-key').select(); } });
  view.querySelector('#h-edit').addEventListener('click', () => { const v = prompt('App-Schlüssel (mind. 16 Zeichen), z. B. vom anderen Gerät:', hevyState().appKey); if (v && v.trim().length >= 16) { setAppKey(v); resetHevy(); rerender(); } else if (v) toast('Mindestens 16 Zeichen.', { error: true }); });
  view.querySelector('#h-proxy').addEventListener('change', (e) => { setHevyProxy(e.target.value); toast('Adresse gespeichert.'); });
  view.querySelector('#h-test').addEventListener('click', (e) => run(e.currentTarget, async () => { const r = await testHevy(); toast(`Verbindung ok – ${fmt(r.count)} Trainings in Hevy.`, { ms: 5000 }); }));
  view.querySelector('#h-sync').addEventListener('click', (e) => run(e.currentTarget, async () => { const r = await syncHevy(repo); toast(`Hevy: ${r.added} neu, ${r.updated + r.replaced} aktualisiert, ${r.deleted} gelöscht.`, { ms: 5000 }); }));
  view.querySelector('#h-full').addEventListener('click', (e) => run(e.currentTarget, async () => { const r = await syncHevy(repo, { full: true }); toast(`Hevy: ${r.added} neu, ${r.updated + r.replaced} aktualisiert.`, { ms: 5000 }); }));
}
