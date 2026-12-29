// Profile & settings: athlete profile, reminders, data (backup/restore/CSV/snapshots), imports with review queue,
// data quality, demo mode, privacy & AI boundary.
import { html, icon, topbar, toast, metric, emptyState, noteList, confirmDialog, modal, download, readFile } from '../dom.js';
import { input, select, checkbox, formValues, showError, readNumber } from '../forms.js';
import { fmt, groupBy } from '../../core/util.js';
import { formatDate, formatDateTime, iso, dayKey, toDate } from '../../core/dates.js';
import { MEASUREMENT_KINDS, ORIGIN_LABELS, DATA_SCHEMA_VERSION, defaultReminders } from '../../core/model.js';
import { WEEKDAYS, MAX_CUSTOM, cleanCustomReminder, cleanCustomList } from '../../core/reminders.js';
import { pushSupported, isStandalone, permissionState, pushState, enablePush, disablePush, syncSchedule, showTestNotification, ensureKeys, publicKey, privateKeyText, setPublicKey, testPushFromWorker } from '../../data/push.js';
import { csvTables, COLLECTIONS } from '../../core/backup.js';
import { parseWhoopCSV, parseMeasurementCSV, parseHevyCSV } from '../../core/import/providers.js';
import { dataQuality, QUALITY_LABELS, coachContext, buildModelRequest } from '../../core/analytics/coach.js';
import { lastDays } from '../../core/dates.js';
import { IDB_VERSION } from '../../data/db.js';
import { demoBanner, exportBackup, backupState } from './shared.js';
import { exportCard, bindExportCard } from './glossary.js';
import { isConnected, whoopState } from '../../data/whoop.js';
import { hevyState, isConfigured as hevyConfigured } from '../../data/hevy.js';
import { githubState, isConfigured as githubConfigured } from '../../data/githubSync.js';

export const APP_VERSION = '2.39.1';
const COLLECTION_LABELS = { measurements: 'Messwerte', swims: 'Schwimmeinheiten', strength: 'Kraftworkouts', meals: 'Mahlzeiten', wellness: 'Check-ins', races: 'Wettkampfergebnisse', plans: 'Trainingspläne', goals: 'Wettkampfziele', vbt: 'VBT-Messungen', importQueue: 'Import-Warteschlange', externalRecords: 'Importprotokoll', routines: 'Gym-Routinen', activities: 'WHOOP-Workouts' };

export function renderProfile(view, { repo }) {
  const p = repo.profile();
  const pending = repo.data.importQueue.filter((c) => c.status === 'pending').length;
  const item = (href, ic, title, sub) => html`<li><a class="list-item" href="${href}"><span class="tile-icon" style="width:34px;height:34px">${icon(ic)}</span><div class="li-main"><div class="li-title">${title}</div><div class="li-sub">${sub}</div></div><span class="chev">${icon('chevron')}</span></a></li>`;
  view.innerHTML = String(html`
    ${topbar('Profil')}
    ${demoBanner(repo)}
    <div class="card"><div class="row"><div class="brand-logo" style="width:52px;height:52px;font-size:1.1rem">${(p.displayName || 'JW').slice(0, 2).toUpperCase()}</div>
      <div class="grow"><div class="li-title">${p.displayName || 'Athlet:in'}</div><div class="li-sub">${p.primarySport} · ${p.primaryEvent || 'keine Hauptdisziplin'} · bevorzugt ${p.preferredPoolMeters}-m-Becken</div></div>
      <a class="btn small" href="#/profile/edit">${icon('edit')}Bearbeiten</a></div>
      ${p.trainingFocus ? html`<p class="small muted" style="margin:12px 0 0">Fokus: ${p.trainingFocus}</p>` : ''}
    </div>
    <h2 class="section-title">Verbindungen</h2>
    <div class="card"><ul class="list">
      ${item('#/profile/whoop', 'heart', 'WHOOP', isConnected() ? `verbunden${whoopState().lastSyncAt ? ` · zuletzt ${formatDateTime(whoopState().lastSyncAt)}` : ''}` : 'nicht verbunden – automatisch abrufen einrichten')}
      ${item('#/profile/hevy', 'strength', 'Hevy', hevyState().lastSyncAt && !hevyState().lastError ? `aktiv · zuletzt ${formatDateTime(hevyState().lastSyncAt)}` : hevyConfigured() && hevyState().lastError ? 'Fehler – bitte prüfen' : 'automatischer Import (Hevy Pro) – einrichten')}
      ${item('#/profile/github', 'upload', 'GitHub-Datensicherung', githubConfigured() && githubState().lastError ? 'Fehler – bitte prüfen' : githubConfigured() && githubState().lastSyncAt ? `aktiv · zuletzt ${formatDateTime(githubState().lastSyncAt)}` : 'automatisch in privates Repository sichern – einrichten')}
      ${item('#/profile/health', 'food', 'Apple Health', repo.setting('healthImport') ? `Ernährung & Gewicht · zuletzt ${formatDateTime(repo.setting('healthImport').at)}` : 'Ernährung inkl. Mikronährstoffe (z. B. Yazio) & Gewicht per Kurzbefehl')}
      ${item('#/profile/import', 'upload', 'Datei-Import', pending ? `${pending} Werte warten auf Prüfung` : 'WHOOP-, Hevy- und Messwert-CSV')}
    </ul></div>
    <h2 class="section-title">Daten</h2>
    <div class="card"><ul class="list">
      ${item('#/profile/data', 'database', 'Sicherung', repo.mode === 'real' ? `${backupState(repo).due ? '⚠︎ ' : ''}${backupState(repo).text[0].toUpperCase()}${backupState(repo).text.slice(1)} · Export, Wiederherstellung` : 'Sicherung, Export, Wiederherstellung')}
      ${item('#/measurements', 'edit', 'Messwerte korrigieren', 'Gewicht, HRV, Schlaf … ansehen, ändern, löschen')}
      ${item('#/profile/quality', 'check', 'Datenqualität', 'Vollständigkeit der letzten 30 Tage')}
    </ul></div>
    <h2 class="section-title">Einstellungen</h2>
    <div class="card"><ul class="list">
      ${item('#/nutrition/targets', 'food', 'Ernährungsziel', repo.setting('targets')?.approvedByUser ? `${fmt(repo.setting('targets').calories)} kcal freigegeben` : 'kein Ziel freigegeben')}
      ${item('#/profile/supplements', 'list', 'Meine Nahrungsergänzung', Object.keys(repo.setting('supplementDoses') || {}).length ? `${Object.keys(repo.setting('supplementDoses')).length} Standarddosen festgelegt` : 'Übliche Mengen festlegen')}
      ${item('#/profile/reminders', 'bell', 'Erinnerungen', 'Check-in, Schwimmdokumentation, Wiegen')}
      <li><label class="list-item toggle-row"><span class="tile-icon" style="width:34px;height:34px">${icon('info')}</span><div class="li-main"><div class="li-title">Erklärungen immer zeigen</div><div class="li-sub">Sonst hinter dem kleinen ⓘ an jeder Karte</div></div><input type="checkbox" id="show-notes" ${localStorage.getItem('pbjw.showNotes') === '1' ? html`checked` : ''}></label></li>
      ${item('#/profile/demo', 'flask', 'Demo-Modus', repo.mode === 'demo' ? 'aktiv – Beispieldaten' : 'aus – echte Daten')}
    </ul></div>
    <h2 class="section-title">Hilfe</h2>
    <div class="card"><ul class="list">
      ${item('#/profile/glossary', 'list', 'Kennzahlen-Lexikon', 'Was jede Kennzahl bedeutet und wie sie gemessen wird')}
      ${item('#/profile/privacy', 'shield', 'Datenschutz & KI', 'Was gespeichert wird, keine Cloud')}
    </ul></div>
    <p class="muted tiny" style="text-align:center">Performance by JW · Version ${APP_VERSION} · Datenmodell v${DATA_SCHEMA_VERSION} · Datenbank v${IDB_VERSION}</p>
  `);
  view.querySelector('#show-notes').addEventListener('change', (e) => {
    localStorage.setItem('pbjw.showNotes', e.target.checked ? '1' : '0');
    toast(e.target.checked ? 'Erklärungen werden immer gezeigt.' : 'Erklärungen sind hinter ⓘ eingeklappt.');
  });
}

export function renderProfileEdit(view, { repo }) {
  const p = repo.profile();
  view.innerHTML = String(html`
    ${topbar('Profil bearbeiten', { back: '#/profile' })}
    <form class="card form" id="p-form" novalidate>
      ${input({ label: 'Name', name: 'displayName', value: p.displayName, hint: 'Wird nur lokal zur Begrüßung genutzt.' })}
      ${input({ label: 'Sportart', name: 'primarySport', value: p.primarySport, required: true })}
      ${input({ label: 'Hauptdisziplin', name: 'primaryEvent', value: p.primaryEvent })}
      ${select({ label: 'Bevorzugte Beckenlänge', name: 'preferredPoolMeters', value: p.preferredPoolMeters, options: [['25', '25 m'], ['50', '50 m']] })}
      ${input({ label: 'Trainingsfokus', name: 'trainingFocus', value: p.trainingFocus })}
      <h3 style="margin:8px 0 0">Für den Grundumsatz</h3>
      <div class="field-row">${input({ label: 'Größe (cm)', name: 'heightCm', value: p.heightCm ? String(p.heightCm) : '', type: 'integer' })}${input({ label: 'Geburtsjahr', name: 'birthYear', value: p.birthYear ? String(p.birthYear) : '', type: 'integer' })}</div>
      ${select({ label: 'Geschlecht (für die Formel)', name: 'sex', value: p.sex || '', options: [['', 'keine Angabe'], ['male', 'männlich'], ['female', 'weiblich']] })}
      <p class="note">Nur für die Grundumsatz-Formel (Mifflin-St Jeor). Mit gemessenem Körperfett nutzt die App automatisch die genauere Katch-McArdle-Formel.</p>
      <button class="btn primary" type="submit">${icon('check')}Speichern</button>
    </form>`);
  const form = view.querySelector('#p-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const heightCm = readNumber(v.heightCm, { field: 'heightCm', label: 'Größe', integer: true, min: 120, max: 230 });
      const birthYear = readNumber(v.birthYear, { field: 'birthYear', label: 'Geburtsjahr', integer: true, min: 1930, max: new Date().getFullYear() - 8 });
      await repo.saveSetting('profile', { ...p, ...v, heightCm, birthYear, preferredPoolMeters: Number(v.preferredPoolMeters), onboardingCompleted: true, updatedAt: iso(new Date()) });
      toast('Profil gespeichert.');
      location.hash = '#/profile';
    } catch (err) { showError(form, err); }
  });
  return { keep: true };
}

export function renderReminders(view, { repo, rerender }) {
  const r = repo.reminders();
  const custom = cleanCustomList(r.custom);
  const days = WEEKDAYS;
  const p = pushState();
  const perm = permissionState();
  const canPush = pushSupported() && isStandalone();
  const pushOn = Boolean(p.enabledAt) && perm === 'granted';
  const dayList = (wd) => (wd.length ? days.filter(([d]) => wd.includes(d)).map(([, l]) => l).join(', ') : 'täglich');
  view.innerHTML = String(html`
    ${topbar('Erinnerungen', { back: '#/profile' })}

    <section class="section"><div class="card-head"><h2>${icon('bell')} Mitteilungen</h2>${pushOn ? html`<span class="badge good">an</span>` : html`<span class="badge">aus</span>`}</div>
      ${!pushSupported() ? html`<p class="small">Dieser Browser kann keine Mitteilungen.</p>`
        : !isStandalone() ? html`<div class="banner-strip warn">${icon('alert')}<div class="grow small">Mitteilungen gehen auf dem iPhone nur, wenn die App auf dem <strong>Home-Bildschirm</strong> liegt. In Safari: Teilen → „Zum Home-Bildschirm“, dann die App von dort öffnen und hier wiederkommen.</div></div>`
        : html`<p class="small muted">Erinnerungen kommen dann auch auf den Sperrbildschirm, wenn die App geschlossen ist. Der Text bleibt dabei auf dem Gerät – nach draußen geht nur, zu welcher Minute etwas ansteht.</p>
          ${perm === 'denied' ? html`<div class="banner-strip warn">${icon('alert')}<div class="grow small">Mitteilungen sind für diese App abgelehnt. iPhone-Einstellungen → Mitteilungen → Performance JW → erlauben, dann hier wieder einschalten.</div></div>` : ''}
          <div class="btn-row">
            ${pushOn ? html`<button class="btn" id="p-off" type="button">Ausschalten</button>` : html`<button class="btn primary grow" id="p-on" type="button">${icon('bell')}Mitteilungen einschalten</button>`}
            ${perm === 'granted' ? html`<button class="btn" id="p-demo" type="button">Beispiel zeigen</button>` : ''}
          </div>
          ${pushOn ? html`<p class="small">Angemeldet seit ${formatDateTime(p.enabledAt)} · ${fmt(p.timeCount || 0)} Uhrzeit(en) hinterlegt</p>` : ''}
          ${p.lastError ? html`<p class="note">${p.lastError}</p>` : ''}
          <details><summary class="small">Einmalig einrichten (Cloudflare)</summary>
            <p class="small muted">Damit dich eine Mitteilung auch bei geschlossener App erreicht, muss jemand zur richtigen Minute anklopfen. Das macht dein Cloudflare-Worker – kostenlos.</p>
            <ol class="steps small">
              <li>Worker-Code auf den neuesten Stand bringen (Profil → Apple Health → „Code kopieren“), bei Cloudflare einfügen und <strong>Deploy</strong>.</li>
              <li>Bei Cloudflare → Settings → Variables and Secrets → <strong>Add</strong>, Typ <strong>Secret</strong>, Name <code>VAPID_PRIVATE_JWK</code>, Wert = der Schlüssel unten → <strong>Deploy</strong>.</li>
              <li>Bei Cloudflare → Settings → <strong>Trigger Events</strong> → Cron Triggers → <strong>Add</strong> → <code>* * * * *</code> (jede Minute) → Deploy.</li>
              <li>Hier <button class="btn small" id="p-test" type="button">Echte Mitteilung testen</button></li>
            </ol>
            <div class="field"><label for="p-priv">Privater Schlüssel (für <code>VAPID_PRIVATE_JWK</code>)</label>
              <div class="row" style="gap:8px"><input class="input" id="p-priv" value="${privateKeyText() ? '••••••••  (zum Kopieren antippen)' : '– wird beim Einschalten erzeugt –'}" readonly><button class="btn" id="p-privcopy" type="button">${icon('copy')}Kopieren</button></div>
              <div class="hint">Wird auf diesem Gerät erzeugt und bleibt nur hier – nicht in Sicherungen, nicht in Exporten. Nur bei Cloudflare eintragen, nie in einen Chat.</div></div>
            <div class="field"><label for="p-pub">Öffentlicher Schlüssel</label>
              <div class="row" style="gap:8px"><input class="input" id="p-pub" value="${publicKey()}" readonly><button class="btn" id="p-pubcopy" type="button">${icon('copy')}Kopieren</button></div>
              <div class="hint">Darf überall stehen. Auf einem zweiten Gerät denselben eintragen, sonst nimmt der Worker dessen Anmeldung nicht an: <button class="linkish" id="p-pubedit" type="button">eintragen</button></div></div>
          </details>`}
    </section>

    <section class="section"><div class="card-head"><h2>Eigene Erinnerungen</h2><span class="badge">${fmt(custom.length)}</span></div>
      <p class="small muted">Beliebig viele, mit eigenem Text, Uhrzeit und Wochentagen. Ohne ausgewählten Tag kommt sie täglich.</p>
      ${custom.length ? html`<div class="list">${custom.map((c) => html`<div class="list-row">
          <div class="grow"><div>${c.enabled ? '' : '⏸ '}${c.text}</div><div class="muted small">${c.time} · ${dayList(c.weekdays)}${c.enabled ? '' : ' · pausiert'}</div></div>
          <button class="btn small" data-toggle="${c.id}" type="button">${c.enabled ? 'Pause' : 'An'}</button>
          <button class="btn small" data-edit="${c.id}" type="button">${icon('edit')}</button>
          <button class="btn small" data-del="${c.id}" type="button">${icon('trash')}</button>
        </div>`)}</div>` : emptyState('Noch keine eigene Erinnerung.')}
      ${custom.length >= MAX_CUSTOM ? html`<p class="note">Mehr als ${fmt(MAX_CUSTOM)} Erinnerungen gehen nicht.</p>` : html`<div class="btn-row"><button class="btn primary grow" id="c-add" type="button">${icon('plus')}Erinnerung hinzufügen</button></div>`}
    </section>

    <form class="card form" id="r-form">
      <h2>Feste Erinnerungen</h2>
      <h3 class="small">Täglicher Check-in</h3>
      ${checkbox({ label: 'Erinnern', name: 'ciOn', checked: r.dailyCheckIn.enabled })}
      ${input({ label: 'Uhrzeit', name: 'ciTime', type: 'time', value: r.dailyCheckIn.time, required: true })}
      <div class="divider"></div>
      <h3 class="small">Schwimmtraining dokumentieren</h3>
      ${checkbox({ label: 'Erinnern', name: 'swOn', checked: r.swimDocumentation.enabled })}
      <div class="chips" role="group" aria-label="Wochentage">${days.map(([d, l]) => html`<label class="chip"><input type="checkbox" name="wd${d}" ${r.swimDocumentation.weekdays.includes(d) ? html`checked` : ''} style="margin-right:8px">${l}</label>`)}</div>
      ${input({ label: 'Uhrzeit', name: 'swTime', type: 'time', value: r.swimDocumentation.time, required: true })}
      <p class="note">Wiegen: Wenn in der laufenden Woche weniger als zwei Gewichtsmessungen vorliegen, erscheint ab Dienstag ein Hinweis in der App.</p>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button><button class="btn" type="button" id="reset">Standard</button></div>
    </form>`);

  // Nach jeder Änderung müssen die Uhrzeiten neu hochgeladen werden, sonst klopft der Worker
  // zur alten Minute an. Ein Fehler dabei darf das Speichern nicht rückgängig machen.
  const afterChange = async () => {
    try { await syncSchedule(repo.reminders()); }
    catch (e) { toast(`Gespeichert. Die Uhrzeiten konnten noch nicht hochgeladen werden: ${e.message}`, { error: true, ms: 8000 }); }
  };
  const saveCustom = async (list) => {
    await repo.saveSetting('reminders', { ...repo.reminders(), custom: list });
    await afterChange();
    rerender();
  };

  const form = view.querySelector('#r-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formValues(form);
    // `custom` wird mitgenommen: sonst wären die eigenen Erinnerungen nach dem Speichern weg.
    await repo.saveSetting('reminders', {
      ...repo.reminders(),
      dailyCheckIn: { enabled: v.ciOn, time: v.ciTime || '08:00' },
      swimDocumentation: { enabled: v.swOn, time: v.swTime || '20:00', weekdays: days.map(([d]) => d).filter((d) => v[`wd${d}`]) }
    });
    await afterChange();
    toast('Erinnerungen gespeichert.');
    rerender();
  });
  view.querySelector('#reset').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Standard wiederherstellen?', body: 'Die beiden festen Erinnerungen werden zurückgesetzt. Deine eigenen bleiben erhalten.', confirmLabel: 'Zurücksetzen' })) return;
    await repo.saveSetting('reminders', { ...defaultReminders(), custom: cleanCustomList(repo.reminders().custom) });
    await afterChange();
    toast('Standard wiederhergestellt.');
    rerender();
  });

  // ---------- Eigene Erinnerungen ----------
  const editCustom = async (existing) => {
    const current = existing || { text: '', time: '20:00', weekdays: [], enabled: true };
    const body = html`<h2>${existing ? 'Erinnerung ändern' : 'Neue Erinnerung'}</h2>
      <form class="form" id="c-form">
        ${input({ label: 'Text der Mitteilung', name: 'text', value: current.text, required: true, placeholder: 'z. B. Proteinshake trinken' })}
        ${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: current.time, required: true })}
        <div class="field"><label>Wochentage</label>
          <div class="chips" role="group" aria-label="Wochentage">${days.map(([d, l]) => html`<label class="chip"><input type="checkbox" name="d${d}" ${current.weekdays.includes(d) ? html`checked` : ''} style="margin-right:8px">${l}</label>`)}</div>
          <div class="hint">Keiner ausgewählt = täglich.</div></div>
        <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button><button class="btn" type="button" data-close="modal">Abbrechen</button></div>
      </form>`;
    const saved = await modal(body, {
      label: existing ? 'Erinnerung ändern' : 'Neue Erinnerung',
      onMount(dialog, close) {
        const f = dialog.querySelector('#c-form');
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const v = formValues(f);
          try {
            // Erst prüfen, dann schließen: eine unbrauchbare Eingabe soll den Dialog offen lassen,
            // damit der eingetippte Text nicht verloren geht.
            close(cleanCustomReminder({ id: current.id, text: v.text, time: v.time, enabled: current.enabled, weekdays: days.map(([d]) => d).filter((d) => v[`d${d}`]) }));
          } catch (err) { showError(f, err); }
        });
      }
    });
    if (!saved || typeof saved !== 'object') return;
    const list = cleanCustomList(repo.reminders().custom);
    const at = list.findIndex((x) => x.id === saved.id);
    if (at >= 0) list[at] = saved; else list.push(saved);
    await saveCustom(list);
    toast(existing ? 'Erinnerung geändert.' : 'Erinnerung angelegt.');
  };
  view.querySelector('#c-add')?.addEventListener('click', () => editCustom(null));
  for (const btn of view.querySelectorAll('[data-edit]')) {
    btn.addEventListener('click', () => editCustom(cleanCustomList(repo.reminders().custom).find((x) => x.id === btn.dataset.edit)));
  }
  for (const btn of view.querySelectorAll('[data-toggle]')) {
    btn.addEventListener('click', async () => {
      const list = cleanCustomList(repo.reminders().custom).map((x) => (x.id === btn.dataset.toggle ? { ...x, enabled: !x.enabled } : x));
      await saveCustom(list);
    });
  }
  for (const btn of view.querySelectorAll('[data-del]')) {
    btn.addEventListener('click', async () => {
      const one = cleanCustomList(repo.reminders().custom).find((x) => x.id === btn.dataset.del);
      if (!await confirmDialog({ title: 'Erinnerung löschen?', body: one?.text || '', confirmLabel: 'Löschen', danger: true })) return;
      await saveCustom(cleanCustomList(repo.reminders().custom).filter((x) => x.id !== btn.dataset.del));
      toast('Erinnerung gelöscht.');
    });
  }

  // ---------- Mitteilungen ----------
  const copyText = async (text, done) => {
    if (!text) { toast('Noch nichts zu kopieren.'); return; }
    try { await navigator.clipboard.writeText(text); toast(done); }
    catch { toast('Kopieren nicht erlaubt.', { error: true }); }
  };
  view.querySelector('#p-on')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { const res = await enablePush(repo.reminders()); toast(`Mitteilungen sind an – ${fmt(res.times.length)} Uhrzeit(en) hinterlegt.`, { ms: 6000 }); }
    catch (err) { toast(err.message, { error: true, ms: 9000 }); }
    finally { rerender(); }
  });
  view.querySelector('#p-off')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { await disablePush(); toast('Mitteilungen aus. Die Erinnerungen erscheinen weiter in der App.'); }
    catch (err) { toast(err.message, { error: true, ms: 7000 }); }
    finally { rerender(); }
  });
  view.querySelector('#p-demo')?.addEventListener('click', async () => {
    try { await showTestNotification(); } catch (err) { toast(err.message, { error: true, ms: 6000 }); }
  });
  view.querySelector('#p-privcopy')?.addEventListener('click', async () => {
    await ensureKeys().catch(() => {});
    copyText(privateKeyText(), 'Privater Schlüssel kopiert. Nur bei Cloudflare einfügen.');
    rerender();
  });
  view.querySelector('#p-pubcopy')?.addEventListener('click', () => copyText(publicKey(), 'Öffentlicher Schlüssel kopiert.'));
  view.querySelector('#p-pubedit')?.addEventListener('click', () => {
    const v = prompt('Öffentlicher Schlüssel vom anderen Gerät:', publicKey());
    if (v === null) return;
    try { setPublicKey(v); toast('Übernommen. Jetzt „Mitteilungen einschalten“ antippen.', { ms: 7000 }); rerender(); }
    catch (err) { toast(err.message, { error: true, ms: 8000 }); }
  });
  view.querySelector('#p-test')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { toast(await testPushFromWorker(), { ms: 8000 }); }
    catch (err) { toast(err.message, { error: true, ms: 9000 }); }
    finally { e.currentTarget.disabled = false; }
  });
  return { keep: true };
}

// ---------- Data & backup ----------
function stamp() { const d = new Date(); return `${dayKey(d)}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`; }

export function renderData(view, { repo, rerender }) {
  const counts = COLLECTIONS.filter((c) => !['importQueue', 'externalRecords'].includes(c)).map((c) => [c, repo.data[c].length]);
  const total = counts.reduce((a, [, n]) => a + n, 0);
  const last = repo.setting('lastExportAt');
  view.innerHTML = String(html`
    ${topbar('Daten & Sicherung', { back: '#/profile' })}
    ${demoBanner(repo)}
    <div class="card"><h2>${icon('database')} Gespeichert in diesem Browser</h2>
      <div class="table-wrap"><table><tbody>${counts.map(([c, n]) => html`<tr><td>${COLLECTION_LABELS[c]}</td><td class="num">${fmt(n)}</td></tr>`)}</tbody></table></div>
      <dl class="kv" id="storage" style="margin-top:12px"><dt>Speicher</dt><dd>wird ermittelt …</dd></dl>
      <p class="note">Die Daten liegen in IndexedDB dieses Browsers auf diesem Gerät. Ein anderer Browser oder ein anderes Gerät sieht sie nicht. Löschen der Websitedaten entfernt sie.</p>
      <div class="btn-row"><a class="btn small" href="#/measurements">${icon('edit')}Messwerte ansehen & korrigieren</a><button class="btn small" id="persist" type="button">Dauerhaften Speicher anfragen</button></div>
    </div>
    <div class="card"><h2>${icon('download')} Sicherung</h2>
      ${repo.mode === 'real' ? html`<div class="banner-strip ${backupState(repo).due ? 'warn' : ''}" style="margin-bottom:12px">${icon(backupState(repo).due ? 'alert' : 'check')}<div class="grow"><strong>${last ? `Letzte Sicherung: ${formatDateTime(last)}` : 'Noch keine Sicherung erstellt'}</strong><p class="small muted">${backupState(repo).due ? 'Empfehlung: einmal pro Woche sichern. Home erinnert dich daran.' : 'Alles gut. Die nächste Erinnerung kommt in 7 Tagen.'}</p></div></div>` : ''}
      <p class="muted small">Eine Datei mit allen Daten und Einstellungen. Sie wird vor dem Speichern geprüft, ob sie sich wiederherstellen lässt.</p>
      <ol class="steps small"><li>„Jetzt sichern“ tippen – das Teilen-Menü öffnet sich.</li><li>„In Dateien sichern“ wählen.</li><li>iCloud Drive → z. B. Ordner „Performance by JW“ → Sichern.</li></ol>
      <p class="note">So liegt die Sicherung in iCloud und übersteht auch ein verlorenes oder neues iPhone. Zugangsdaten (WHOOP, Hevy) sind nicht enthalten – die verbindest du nach einer Wiederherstellung neu.</p>
      <div class="btn-row"><button class="btn primary" id="export-json" ${total ? '' : html`disabled`}>${icon('download')}Jetzt sichern</button></div>
      <h3>CSV-Export (für Tabellen)</h3>
      <div class="btn-row" id="csv-buttons">${Object.keys(csvTables(repo.data)).map((k) => html`<button class="btn small" data-csv="${k}">${k}.csv</button>`)}</div>
      <p class="note">CSV-Dateien sind UTF-8, kommagetrennt mit Dezimalpunkt (international lesbar; in Excel ggf. über „Daten → Aus Text/CSV“ öffnen). Werte, die mit = + − @ beginnen, werden gegen Formel-Ausführung geschützt.</p>
    </div>
    ${exportCard()}
    <div class="card"><h2>${icon('upload')} Sicherung wiederherstellen</h2>
      <p class="muted small">Akzeptiert Sicherungen dieser App und JSON-Exporte der Swift-Version. Vor dem Überschreiben siehst du eine Vorschau und musst bestätigen. Der aktuelle Stand wird vorher automatisch lokal gesichert.</p>
      <label class="btn" for="restore-file">${icon('upload')}Datei wählen</label><input type="file" id="restore-file" accept=".json,application/json" hidden>
    </div>
    <div class="card"><h2>Lokale Sicherungen</h2><div id="snapshots"><p class="muted small">wird geladen …</p></div>
      <button class="btn small" id="snap-now" type="button">${icon('plus')}Jetzt lokal sichern</button>
      <p class="note">Bis zu 5 Sicherungen werden in diesem Browser aufbewahrt (automatisch vor Wiederherstellung und Löschen). Sie schützen vor Bedienfehlern, nicht vor dem Löschen der Browserdaten – dafür ist die JSON-Datei da.</p>
    </div>
    <div class="card"><h2>${icon('trash')} Alle Daten löschen</h2>
      <p class="muted small">Entfernt alle ${repo.mode === 'demo' ? 'Demo-' : ''}Daten und Einstellungen aus diesem Browser. Vorher wird automatisch eine lokale Sicherung angelegt.</p>
      <button class="btn danger" id="wipe">Alle Daten löschen</button>
    </div>`);

  repo.storageInfo().then((s) => {
    const el = view.querySelector('#storage');
    if (!el) return;
    const mb = (b) => `${fmt(b / 1048576, 1)} MB`;
    el.innerHTML = String(html`<dt>Speicher</dt><dd>${s.persistent ? 'IndexedDB' : 'nur flüchtig (nicht gespeichert!)'}</dd><dt>Dauerhaft geschützt</dt><dd>${s.persisted === true ? 'ja' : s.persisted === false ? 'nein (Browser darf bei Platzmangel löschen)' : 'unbekannt'}</dd>${s.usage !== null ? html`<dt>Belegt</dt><dd>${mb(s.usage)}${s.quota ? ` von ca. ${mb(s.quota)}` : ''}</dd>` : ''}`);
  });
  view.querySelector('#persist').addEventListener('click', async () => {
    const ok = await repo.requestPersistence();
    toast(ok ? 'Der Browser schützt die Daten jetzt vor automatischem Löschen.' : 'Der Browser hat dauerhaften Speicher nicht gewährt. Regelmäßige Sicherungsdateien sind deshalb besonders wichtig.');
    rerender();
  });
  view.querySelector('#export-json').addEventListener('click', async () => {
    await exportBackup(repo);
    rerender();
  });
  bindExportCard(view, repo);
  view.querySelector('#csv-buttons').addEventListener('click', (e) => {
    const b = e.target.closest('[data-csv]');
    if (!b) return;
    const tables = csvTables(repo.data);
    download(`${b.dataset.csv}_${stamp()}.csv`, `﻿${tables[b.dataset.csv]}`, 'text/csv');
  });
  view.querySelector('#restore-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const report = repo.inspect(await readFile(file));
    await restorePreview(repo, report, file.name);
  });
  const drawSnaps = async () => {
    const list = await repo.listSnapshots();
    const el = view.querySelector('#snapshots');
    if (!el) return;
    el.innerHTML = list.length ? String(html`<ul class="list">${list.map((s) => html`<li class="list-item"><div class="li-main"><div class="li-title">${formatDateTime(s.createdAt)}</div><div class="li-sub">${s.reason} · ${fmt(s.recordCount)} Einträge</div></div>
      <button class="btn small" data-snap="${s.id}">Wiederherstellen</button><button class="icon-btn" data-snap-del="${s.id}" aria-label="Sicherung löschen">${icon('trash')}</button></li>`)}</ul>`) : '<p class="muted small">Noch keine lokalen Sicherungen.</p>';
  };
  drawSnaps();
  view.querySelector('#snapshots').addEventListener('click', async (e) => {
    const r = e.target.closest('[data-snap]'); const d = e.target.closest('[data-snap-del]');
    if (r && await confirmDialog({ title: 'Lokale Sicherung wiederherstellen?', body: 'Der aktuelle Stand wird durch diese Sicherung ersetzt. Der aktuelle Stand wird vorher selbst gesichert.', confirmLabel: 'Wiederherstellen', danger: true })) {
      try { await repo.restoreSnapshot(r.dataset.snap); toast('Sicherung wiederhergestellt.'); } catch (err) { toast(err.message, { error: true }); }
      drawSnaps();
    }
    if (d) { await repo.deleteSnapshot(d.dataset.snapDel); drawSnaps(); }
  });
  view.querySelector('#snap-now').addEventListener('click', async () => { await repo.createSnapshot('Manuell'); toast('Lokale Sicherung erstellt.'); drawSnaps(); });
  view.querySelector('#wipe').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Wirklich alle Daten löschen?', body: html`Alle Einträge und Einstellungen in diesem Browser werden entfernt. <strong>Hast du eine aktuelle Sicherungsdatei?</strong>`, confirmLabel: 'Weiter', danger: true });
    if (!ok) return;
    const ok2 = await confirmDialog({ title: 'Letzte Bestätigung', body: 'Dieser Schritt kann nur über eine Sicherung rückgängig gemacht werden.', confirmLabel: 'Endgültig löschen', danger: true });
    if (!ok2) return;
    await repo.wipe();
    toast('Alle Daten gelöscht. Eine lokale Sicherung wurde vorher angelegt.');
    rerender();
  });
}

async function restorePreview(repo, report, name) {
  const rows = COLLECTIONS.filter((c) => report.counts?.[c] || report.invalid?.[c]);
  const ok = await modal(html`
    <h2>Sicherung prüfen</h2>
    <p class="small muted">${name}${report.source === 'swift' ? ' · Swift-Export' : ''}${report.backup?.exportedAt ? ` · erstellt ${formatDateTime(report.backup.exportedAt)}` : ''}</p>
    ${report.errors.length ? html`<div class="form-error">${report.errors.join(' ')}</div>` : html`
      <div class="table-wrap"><table><thead><tr><th>Bereich</th><th class="num">In Datei</th><th class="num">Gültig</th><th class="num">Aktuell</th></tr></thead>
      <tbody>${rows.map((c) => html`<tr><td>${COLLECTION_LABELS[c]}</td><td class="num">${report.counts[c] || 0}</td><td class="num">${report.backup.data[c].length}</td><td class="num">${repo.data[c].length}</td></tr>`)}</tbody></table></div>
      ${report.migrations.length ? html`<p class="note">Angewendete Migrationen: ${report.migrations.join(', ')}</p>` : ''}
      ${noteList(report.warnings, 'Hinweise')}
      <div class="banner-strip warn" style="margin-top:12px">${icon('alert')}<div class="grow small">Beim Wiederherstellen werden <strong>alle aktuellen ${repo.mode === 'demo' ? 'Demo-' : ''}Daten ersetzt</strong>. Ungültige Einträge werden nicht übernommen. Der aktuelle Stand wird vorher lokal gesichert.</div></div>`}
    <div class="btn-row end" style="margin-top:12px"><button class="btn" data-close="false">Abbrechen</button>${report.ok ? html`<button class="btn primary" data-close="true">Daten ersetzen</button>` : ''}</div>`, { label: 'Sicherung prüfen' });
  if (ok !== true) return;
  try {
    await repo.restore(report);
    toast('Sicherung wiederhergestellt.');
  } catch (e) { toast(`Wiederherstellung fehlgeschlagen, alter Stand bleibt erhalten: ${e.message}`, { error: true, ms: 6000 }); }
}

// ---------- Import ----------
function detect(text) {
  const head = text.slice(0, 2000).toLowerCase();
  if (head.includes('exercise_title')) return 'hevy';
  if (head.includes('cycle start time') || head.includes('recovery score') || head.includes('heart rate variability')) return 'whoop';
  if (/(^|[;,])\s*kind\s*([;,]|$)/m.test(head.split('\n')[0])) return 'measurements';
  return null;
}

export function renderImport(view, { repo, rerender }) {
  const pending = repo.data.importQueue.filter((c) => c.status === 'pending').sort((a, b) => toDate(a.payload.measuredAt) - toDate(b.payload.measuredAt));
  const processed = repo.data.importQueue.filter((c) => c.status !== 'pending').length;
  const byKind = [...groupBy(pending, (c) => `${c.origin}|${c.recordType}`).entries()];
  view.innerHTML = String(html`
    ${topbar('Import', { back: '#/profile' })}
    ${demoBanner(repo)}
    <div class="banner-strip">${icon('shield')}<div class="grow small">Hier importierst du Dateien, die du selbst exportierst. Für WHOOP gibt es zusätzlich den automatischen Abruf unter <a href="#/profile/whoop">Profil → WHOOP</a>. Zu Apple Health, Hevy und anderen Diensten gibt es keine Live-Verbindung.</div></div>
    <div class="card"><h2>Datei importieren</h2>
      <ul class="note-list">
        <li><strong>WHOOP:</strong> App → Profil → Export my data → <em>physiological_cycles.csv</em> (Recovery, HRV, Ruhepuls, Schlaf, Strain, Energieverbrauch).</li>
        <li><strong>Hevy:</strong> Einstellungen → Daten exportieren → <em>workouts.csv</em> (Kraftsätze; Aufwärmsätze zählen nicht als Arbeitssätze).</li>
        <li><strong>Messwerte-CSV:</strong> Spalten <code>date;kind;value</code> (optional <code>unit;origin;is_estimate</code>), z. B. aus einer Waage oder Apple Health über eine Export-App. Gültige <code>kind</code>-Werte: ${Object.keys(MEASUREMENT_KINDS).join(', ')}.</li>
      </ul>
      <div class="field" style="margin-top:12px"><label for="imp-type">Format</label><select class="input" id="imp-type"><option value="auto">Automatisch erkennen</option><option value="whoop">WHOOP physiological_cycles.csv</option><option value="hevy">Hevy workouts.csv</option><option value="measurements">Messwerte-CSV</option></select></div>
      <label class="btn primary" for="imp-file" style="margin-top:12px">${icon('upload')}CSV-Datei wählen</label><input type="file" id="imp-file" accept=".csv,text/csv,text/plain" hidden>
      <div id="imp-result"></div>
    </div>
    <div class="card"><div class="card-head"><h2>Prüf-Warteschlange</h2><span class="badge ${pending.length ? 'warn' : ''}">${pending.length} offen</span></div>
      ${pending.length ? html`
        <p class="muted small">Importierte Messwerte werden erst nach deiner Freigabe gespeichert. Bereits bekannte Werte (gleiche Quelle + ID) werden nie doppelt aufgenommen.</p>
        <div class="table-wrap"><table><thead><tr><th>Quelle · Messwert</th><th class="num">Anzahl</th><th>Zeitraum</th><th></th></tr></thead>
        <tbody>${byKind.map(([key, list]) => { const [o, k] = key.split('|'); return html`<tr><td>${ORIGIN_LABELS[o] || o} · ${MEASUREMENT_KINDS[k]?.label || k}${list.some((c) => c.payload.isEstimate) ? html` <span class="badge est">geschätzt</span>` : ''}</td><td class="num">${list.length}</td><td>${formatDate(list[0].payload.measuredAt)} – ${formatDate(list[list.length - 1].payload.measuredAt)}</td><td><button class="btn small" data-approve-group="${key}">Freigeben</button> <button class="btn small ghost" data-reject-group="${key}">Ablehnen</button></td></tr>`; })}</tbody></table></div>
        <details><summary>Einzelwerte ansehen (erste 100)</summary><div class="table-wrap"><table><thead><tr><th>Datum</th><th>Messwert</th><th class="num">Wert</th></tr></thead><tbody>${pending.slice(0, 100).map((c) => html`<tr><td>${formatDateTime(c.payload.measuredAt)}</td><td>${MEASUREMENT_KINDS[c.recordType]?.label}</td><td class="num">${fmt(c.payload.value, 1)} ${c.payload.unit}</td></tr>`)}</tbody></table></div></details>
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="approve-all">${icon('check')}Alle ${pending.length} freigeben</button><button class="btn danger" id="reject-all">Alle ablehnen</button></div>`
      : html`<p class="muted small">Keine offenen Werte.</p>`}
      ${processed ? html`<button class="btn small ghost" id="clear-processed" style="margin-top:12px">${processed} erledigte Einträge aus der Liste entfernen</button>` : ''}
    </div>`);

  const result = view.querySelector('#imp-result');
  view.querySelector('#imp-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const text = await readFile(file);
    let type = view.querySelector('#imp-type').value;
    if (type === 'auto') type = detect(text);
    if (!type) { result.innerHTML = String(html`<div class="form-error" style="margin-top:12px">Format nicht erkannt. Bitte oben das Format auswählen.</div>`); return; }
    if (type === 'hevy') {
      const r = parseHevyCSV(text);
      const known = new Set(repo.data.strength.map((w) => w.externalID).filter(Boolean));
      const fresh = r.workouts.filter((w) => !known.has(w.externalID));
      result.innerHTML = String(html`<div class="subcard" style="margin-top:12px"><div class="subcard-head">Hevy-Vorschau · ${file.name}</div>
        <div class="metrics">${metric('Zeilen', fmt(r.rowCount))}${metric('Workouts', fmt(r.workouts.length))}${metric('Neu', fmt(fresh.length))}${metric('Bereits vorhanden', fmt(r.workouts.length - fresh.length))}</div>
        ${fresh.length ? html`<ul class="note-list">${fresh.slice(0, 8).map((w) => html`<li>${formatDate(w.date)} · ${w.trainingDay} · ${w.sets.filter((s) => s.completed).length} Arbeitssätze</li>`)}${fresh.length > 8 ? html`<li>… und ${fresh.length - 8} weitere</li>` : ''}</ul>` : ''}
        ${noteList(r.errors.slice(0, 10), r.errors.length ? `${r.errors.length} Hinweise` : null)}
        ${r.skippedRows ? html`<p class="note">${r.skippedRows} Zeilen ohne Wiederholungen (z. B. Zeit-/Distanzübungen) wurden übersprungen.</p>` : ''}
        ${fresh.length ? html`<button class="btn primary" id="hevy-import" style="margin-top:12px">${fresh.length} Workouts übernehmen</button>` : ''}</div>`);
      result.querySelector('#hevy-import')?.addEventListener('click', async () => {
        const out = await repo.importWorkouts(fresh);
        toast(`${out.imported} Workouts importiert${out.duplicates ? `, ${out.duplicates} übersprungen` : ''}.`);
        rerender();
      });
      return;
    }
    const r = type === 'whoop' ? parseWhoopCSV(text) : parseMeasurementCSV(text);
    const kinds = [...groupBy(r.samples, (s) => s.kind).entries()];
    result.innerHTML = String(html`<div class="subcard" style="margin-top:12px"><div class="subcard-head">${type === 'whoop' ? 'WHOOP' : 'Messwerte'}-Vorschau · ${file.name}</div>
      <div class="metrics">${metric('Zeilen', fmt(r.rowCount))}${metric('Messwerte', fmt(r.samples.length))}</div>
      ${r.mappedColumns ? noteList(r.mappedColumns, 'Erkannte Spalten') : ''}
      ${kinds.length ? html`<ul class="note-list">${kinds.map(([k, list]) => html`<li>${MEASUREMENT_KINDS[k].label}: ${list.length} Werte</li>`)}</ul>` : ''}
      ${noteList(r.errors.slice(0, 10), r.errors.length ? `${r.errors.length} Hinweise` : null)}
      ${r.samples.length ? html`<button class="btn primary" id="stage" style="margin-top:12px">Zur Prüfung vormerken</button>` : ''}</div>`);
    result.querySelector('#stage')?.addEventListener('click', async () => {
      let queued = 0; let dup = 0;
      for (const [origin, list] of groupBy(r.samples, (s) => s.origin)) { const o = await repo.stageImports(list, origin); queued += o.queuedForReview; dup += o.duplicates; }
      toast(`${queued} Werte zur Prüfung vorgemerkt${dup ? `, ${dup} bereits bekannt` : ''}.`);
      rerender();
    });
  });
  const ids = (key) => pending.filter((c) => !key || `${c.origin}|${c.recordType}` === key).map((c) => c.id);
  view.querySelector('#approve-all')?.addEventListener('click', async () => { const o = await repo.approveImports(ids()); toast(`${o.approved} Werte gespeichert${o.invalid ? `, ${o.invalid} ungültig` : ''}.`); });
  view.querySelector('#reject-all')?.addEventListener('click', async () => { if (await confirmDialog({ title: 'Alle ablehnen?', body: 'Abgelehnte Werte werden gemerkt und bei einem erneuten Import nicht wieder angeboten.', confirmLabel: 'Ablehnen', danger: true })) { await repo.rejectImports(ids()); toast('Abgelehnt.'); } });
  for (const b of view.querySelectorAll('[data-approve-group]')) b.addEventListener('click', async () => { const o = await repo.approveImports(ids(b.dataset.approveGroup)); toast(`${o.approved} Werte gespeichert.`); });
  for (const b of view.querySelectorAll('[data-reject-group]')) b.addEventListener('click', async () => { await repo.rejectImports(ids(b.dataset.rejectGroup)); toast('Abgelehnt.'); });
  view.querySelector('#clear-processed')?.addEventListener('click', async () => { await repo.clearProcessedImports(); toast('Liste bereinigt. Das Importprotokoll gegen Dubletten bleibt erhalten.'); });
}

// ---------- Data quality ----------
export function renderQuality(view, { repo }) {
  const q = dataQuality(repo.snapshot());
  const cls = { complete: 'good', partial: 'warn', missing: 'crit', attention: 'warn' };
  const ic = { complete: 'check', partial: 'info', missing: 'x', attention: 'alert' };
  const strengthIDs = new Set(repo.data.strength.map((w) => w.id));
  const orphanVBT = repo.data.vbt.filter((v) => !strengthIDs.has(v.workoutID)).length;
  view.innerHTML = String(html`
    ${topbar('Datenqualität', { back: '#/profile' })}
    <div class="card"><div class="metrics">${metric('Einträge (30 T)', fmt(q.totalRecords))}${metric('Bereiche mit Lücken', fmt(q.attentionCount))}${metric('Offene Importe', fmt(q.pendingImports))}${metric('Aktive Pläne', fmt(q.activePlans))}</div></div>
    ${q.domains.map((d) => html`<div class="card"><div class="card-head"><h2>${d.title}</h2><span class="badge ${cls[d.level]}">${icon(ic[d.level], { size: 12 })} ${QUALITY_LABELS[d.level]}</span></div>
      <p class="small">${d.explanation}</p><p class="muted small">${d.activeDays} aktive Tage · zuletzt ${d.lastRecordedAt ? formatDate(d.lastRecordedAt) : '—'}</p>${d.recommendation ? html`<p class="small"><strong>Tipp:</strong> ${d.recommendation}</p>` : ''}</div>`)}
    <div class="card"><h2>Technische Prüfung</h2><dl class="kv"><dt>VBT ohne Workout</dt><dd>${orphanVBT}</dd><dt>Datenbankversion</dt><dd>${IDB_VERSION}</dd><dt>Datenmodell</dt><dd>${DATA_SCHEMA_VERSION}</dd><dt>Speicher</dt><dd>${repo.isPersistent ? 'IndexedDB' : 'flüchtig'}</dd></dl></div>`);
}

// ---------- Demo mode ----------
export function renderDemo(view, { repo, rerender }) {
  view.innerHTML = String(html`
    ${topbar('Demo-Modus', { back: '#/profile' })}
    <div class="card"><h2>${icon('flask')} ${repo.mode === 'demo' ? 'Demo-Modus ist aktiv' : 'Demo-Modus ist aus'}</h2>
      <p class="muted small">Der Demo-Modus nutzt eine <strong>eigene, getrennte Datenbank</strong> mit erfundenen Beispieldaten (16 Wochen Schwimmen, Kraft, VBT, Recovery, Ernährung, Wettkämpfe). Deine echten Daten werden dabei weder verändert noch mit Beispieldaten vermischt.</p>
      <div class="btn-row">${repo.mode === 'demo'
        ? html`<button class="btn primary" id="to-real">Zu meinen echten Daten</button><button class="btn" id="reset-demo">Beispieldaten neu erzeugen</button>`
        : html`<button class="btn primary" id="to-demo">Demo-Modus starten</button>`}</div>
    </div>`);
  view.querySelector('#to-demo')?.addEventListener('click', async () => { await repo.setMode('demo'); toast('Demo-Modus aktiv.'); location.hash = '#/home'; });
  view.querySelector('#to-real')?.addEventListener('click', async () => { await repo.setMode('real'); toast('Echte Daten aktiv.'); location.hash = '#/home'; });
  view.querySelector('#reset-demo')?.addEventListener('click', async () => { await repo.resetDemo(); toast('Beispieldaten neu erzeugt.'); rerender(); });
}

// ---------- Privacy & AI boundary ----------
export function renderPrivacy(view, { repo }) {
  let preview = null;
  try { preview = buildModelRequest(coachContext(repo.snapshot(), lastDays(30)), { ...repo.aiConsent(), enabled: true }); } catch { preview = null; }
  view.innerHTML = String(html`
    ${topbar('Datenschutz & KI', { back: '#/profile' })}
    <div class="card"><h2>${icon('shield')} Wo deine Daten liegen</h2>
      <ul class="note-list">
        <li>Alle Einträge liegen ausschließlich lokal in diesem Browser (IndexedDB). Es gibt kein Konto, keinen Server, kein Tracking und keine Analyse-Skripte.</li>
        <li>Die App lädt keine Schriftarten, Bibliotheken oder Bilder aus dem Internet.</li>
        <li>Daten verlassen das Gerät nur, wenn du selbst eine Sicherungs- oder CSV-Datei herunterlädst. Ausnahme, nur wenn du sie einrichtest: Die WHOOP-Verbindung holt deine WHOOP-Werte über deinen eigenen Cloudflare-Zwischendienst ab. Dabei werden keine App-Daten gesendet, und der Dienst speichert nichts.</li>
        <li>Beispieldaten liegen in einer getrennten Datenbank und vermischen sich nie mit echten Daten.</li>
      </ul></div>
    <div class="card"><h2>${icon('coach')} KI-Coach</h2>
      <p class="small">Der Coach in dieser Version ist <strong>regelbasiert und läuft lokal</strong>. Er ist keine generative KI und ruft keinen externen KI-Dienst auf.</p>
      <p class="muted small">Eine externe KI-Anbindung würde einen kostenpflichtigen Dienst und einen Server für den API-Schlüssel erfordern (Schlüssel dürfen nie im Browser liegen). Sie ist deshalb nicht enthalten und ließe sich nur mit deiner ausdrücklichen Zustimmung zu Kosten und Datenweitergabe ergänzen.</p>
      <details><summary>Welche Daten eine spätere KI-Anbindung höchstens bekäme (Datenminimierung)</summary>
        <p class="note">Nur zusammengefasste Kennzahlen der letzten 30 Tage, keine Einzeleinträge, keine Namen. Körperwerte sind standardmäßig ausgeschlossen.</p>
        ${preview ? html`<pre class="code">${JSON.stringify(preview, null, 2).slice(0, 4000)}</pre>` : html`<p class="muted small">Keine Vorschau verfügbar.</p>`}
      </details>
    </div>
    <div class="card"><h2>Installation als App</h2>
      <ul class="note-list"><li>Lokal (z. B. <code>http://localhost</code>) läuft die App im Browser inkl. Offline-Cache.</li><li>Für die Installation auf dem iPhone-Home-Bildschirm muss die App über <strong>HTTPS</strong> erreichbar sein (z. B. kostenloses Static-Hosting). Danach: Safari → Teilen → „Zum Home-Bildschirm“.</li><li>Achtung: Auf iOS hat jede installierte Web-App ihren eigenen Speicher. Daten aus Safari werden nicht automatisch übernommen – nutze Export/Import.</li></ul></div>`);
}

export { emptyState };
