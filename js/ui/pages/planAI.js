// Training → Plan → "Mit KI": prompt for creating/adapting a periodised plan incl. weekly zone minutes,
// paste the JSON answer back, preview, save. No API key, nothing sent automatically.
import { html, raw, icon, topbar, toast, confirmDialog } from '../dom.js';
import { input, textarea, select, checkbox, formValues } from '../forms.js';
import { fmt } from '../../core/util.js';
import { formatDate, formatWeekdayDate, toDateInput, fromDateInput, startOfWeek, addDays, toDate } from '../../core/dates.js';
import { PLANNED_KIND } from '../../core/model.js';
import { buildPlanPrompt, parsePlanAnswer } from '../../core/planAI.js';
import { fetchInboxPlan, markInboxPlanTaken, githubState, isConfigured } from '../../data/githubSync.js';

const fmtMin = (m) => { const t = Math.round(m); return t >= 90 ? `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, '0')}` : `${t} min`; };

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok;
  }
}

export function renderPlanAI(view, { repo, params }) {
  const plans = repo.data.plans.slice().sort((a, b) => (a.status === 'active' ? -1 : 1) - (b.status === 'active' ? -1 : 1));
  const preset = params.query.plan ? repo.get('plans', params.query.plan) : null;
  let parsed = null;
  // Inbox mode: the plan comes from eingang/plan.json in the private data repository (left there by Claude).
  const inbox = params.query.inbox === '1' && preset;
  let inboxSha = null;
  view.innerHTML = String(html`
    ${topbar(inbox ? 'Plan von Claude' : 'Plan mit KI', { back: preset ? `#/training/plan/${preset.id}` : '#/training/plan' })}
    ${inbox ? html`<div class="card" id="pa-inbox"><h2>${icon('download')} Plan aus deinem Daten-Repo</h2><p class="muted small" id="pa-inbox-status">Lade den Plan aus GitHub …</p></div>` : ''}
    <div class="banner-strip"${inbox ? raw(' hidden') : ''}>${icon('sparkle')}<div class="grow small">Die App schreibt eine Anfrage mit deinem Ziel, deinen Wettkämpfen, dem bestehenden Plan und deiner tatsächlichen Belastung der letzten 8 Wochen (inkl. WHOOP-Zonen). Die KI liefert Phasen, <strong>Zielminuten pro Intensität und Woche</strong> und die Einheiten. Du fügst die Antwort ein, siehst eine Vorschau und übernimmst sie.</div></div>
    <form class="card form" id="pa-form" novalidate${inbox ? raw(' hidden') : ''}>
      <h2>1. Anfrage erstellen</h2>
      ${select({ label: 'Aufgabe', name: 'mode', value: preset ? 'adapt' : (plans.length ? 'adapt' : 'create'), options: [['adapt', 'Bestehenden Plan anpassen'], ['create', 'Neuen Plan erstellen']] })}
      <div data-show="adapt">${select({ label: 'Plan', name: 'plan', value: preset?.id || plans[0]?.id || '', options: plans.length ? plans.map((p) => [p.id, `${p.name} (${formatDate(p.startDate)} – ${formatDate(p.endDate)})`]) : [['', 'Noch kein Plan vorhanden']] })}</div>
      ${input({ label: 'Ziel', name: 'goal', value: preset?.primaryGoal || '', placeholder: 'z. B. 50 m Freistil unter 24,0 s bei der DM' })}
      <div class="field-row">${input({ label: 'Start (Montag)', name: 'start', type: 'date', value: toDateInput(preset ? startOfWeek(new Date()) : startOfWeek(addDays(new Date(), 7))) })}${input({ label: 'Wochen', name: 'weeks', value: '8', placeholder: '8' })}</div>
      <div class="field-row">${input({ label: 'Schwimmeinheiten / Woche', name: 'swimDays', placeholder: 'z. B. 6' })}${input({ label: 'Krafteinheiten / Woche', name: 'strengthDays', placeholder: 'z. B. 2–3' })}</div>
      <div class="field-row">${input({ label: 'Rad / Ergo / Lauf pro Woche', name: 'cardioDays', placeholder: 'z. B. 2' })}${input({ label: 'Typische Dauer (min)', name: 'sessionMinutes', placeholder: 'z. B. 90' })}</div>
      ${textarea({ label: 'Hinweise', name: 'notes', rows: 2, value: '', hint: 'z. B. Trainingszeiten, Verletzungen, Prüfungsphase, Trainingslager' })}
      ${checkbox({ label: 'Meine letzten 8 Wochen mitschicken (Umfang, Zonen, Kraft, Recovery – keine Namen)', name: 'includeHistory', checked: true })}
      <button class="btn primary" type="submit">${icon('copy')}Anfrage erstellen & kopieren</button>
      <details id="pa-prompt-box" hidden><summary class="small">Anfrage ansehen</summary><textarea class="input" id="pa-prompt" rows="10" readonly style="font-size:.74rem;margin-top:8px"></textarea></details>
    </form>
    <div class="card form"${inbox ? raw(' style="padding-top:4px"') : ''}>
      ${inbox ? '' : html`<h2>2. Antwort der KI einfügen</h2>`}
      <textarea class="input" id="pa-answer" rows="8" placeholder="Komplette Antwort hier einfügen …"${inbox ? raw(' hidden') : ''}></textarea>
      <button class="btn" type="button" id="pa-check"${inbox ? raw(' hidden') : ''}>${icon('check')}Antwort prüfen</button>
      <div id="pa-preview"></div>
    </div>`);
  const form = view.querySelector('#pa-form');
  const sync = () => { const m = form.mode.value; view.querySelectorAll('[data-show]').forEach((el) => { el.hidden = el.dataset.show !== m; }); };
  form.mode.addEventListener('change', sync); sync();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formValues(form);
    const plan = v.mode === 'adapt' ? repo.get('plans', v.plan) : null;
    const prompt = buildPlanPrompt({ mode: v.mode, goal: v.goal, startDate: fromDateInput(v.start) || null, weeks: Number(v.weeks) || 8, swimDays: v.swimDays, strengthDays: v.strengthDays, cardioDays: v.cardioDays, sessionMinutes: v.sessionMinutes, notes: v.notes, plan, includeHistory: v.includeHistory },
      { ...repo.snapshot(), profile: repo.profile() });
    view.querySelector('#pa-prompt').value = prompt; view.querySelector('#pa-prompt-box').hidden = false;
    toast((await copy(prompt)) ? 'Anfrage kopiert – jetzt in deiner KI-App einfügen.' : 'Kopieren nicht möglich – unter „Anfrage ansehen“ markieren.', { ms: 5000 });
  });
  view.querySelector('#pa-check').addEventListener('click', () => {
    const box = view.querySelector('#pa-preview');
    const v = formValues(form);
    const base = v.mode === 'adapt' ? repo.get('plans', v.plan) : null;
    try { parsed = { ...parsePlanAnswer(view.querySelector('#pa-answer').value, { base, fallbackStart: fromDateInput(v.start) }), base }; }
    catch (err) { parsed = null; box.innerHTML = String(html`<p class="small" style="color:#ff7b7c;margin-top:12px">${err.message}</p>`); return; }
    const p = parsed.plan;
    const weeks = p.periodization.filter((w) => !base || toDate(w.endDate) >= startOfWeek(new Date()));
    box.innerHTML = String(html`<div style="margin-top:12px"><h3>${p.name}</h3><p class="muted small">${formatDate(p.startDate)} – ${formatDate(p.endDate)} · ${parsed.weeks} Wochen · ${parsed.sessions} Einheiten${p.primaryGoal ? ` · Ziel: ${p.primaryGoal}` : ''}</p>
      ${p.notes ? html`<p class="small">${p.notes}</p>` : ''}
      <div class="table-wrap"><table><thead><tr><th>Woche</th><th>Phase</th><th class="num">Locker</th><th class="num">Mittel</th><th class="num">Hart</th><th class="num">Einh.</th></tr></thead>
        <tbody>${weeks.map((w) => { const n = p.sessions.filter((s) => toDate(s.date) >= toDate(w.startDate) && toDate(s.date) <= addDays(toDate(w.endDate), 1)).length; return html`<tr><td>${w.weekNumber} · ${formatDate(w.startDate)}<div class="muted tiny" style="white-space:normal">${w.focus}${w.strengthFocus ? html`<br>Kraft: ${w.strengthFocus}` : ''}${w.zoneTargetsBySport?.cardio ? html`<br>davon Rad/Ergo/Lauf ${fmtMin(w.zoneTargetsBySport.cardio.low + w.zoneTargetsBySport.cardio.moderate + w.zoneTargetsBySport.cardio.high)}` : ''}</div></td><td>${w.phaseTitle}</td><td class="num">${w.zoneTargets ? fmtMin(w.zoneTargets.low) : '—'}</td><td class="num">${w.zoneTargets ? fmtMin(w.zoneTargets.moderate) : '—'}</td><td class="num">${w.zoneTargets ? fmtMin(w.zoneTargets.high) : '—'}</td><td class="num">${n}</td></tr>`; })}</tbody></table></div>
      <details><summary class="small">Einheiten ansehen</summary><ul class="list">${p.sessions.filter((s) => toDate(s.date) >= startOfWeek(new Date())).slice(0, 60).map((s) => html`<li class="list-item"><div class="li-main"><div class="li-title">${s.title}</div><div class="li-sub">${formatWeekdayDate(s.date)} · ${PLANNED_KIND[s.kind]}${s.plannedDurationMinutes ? ` · ${s.plannedDurationMinutes} min` : ''}${s.plannedMeters ? ` · ${fmt(s.plannedMeters)} m` : ''}${s.targetZone ? ` · ${s.targetZone}` : ''}</div></div></li>`)}</ul></details>
      ${parsed.warnings.length ? html`<p class="note">${parsed.warnings.join(' ')}</p>` : ''}
      ${checkbox({ label: 'Als aktiven Plan verwenden (Zonenziele erscheinen in Training und Analyse)', name: 'activate', checked: true })}
      <div class="btn-row" style="margin-top:12px"><button class="btn primary grow" type="button" id="pa-save">${icon('check')}${base ? 'Plan aktualisieren' : 'Plan speichern'}</button></div></div>`);
    box.querySelector('#pa-save').addEventListener('click', async () => {
      if (base && !(await confirmDialog({ title: 'Plan aktualisieren?', body: `„${base.name}“ wird ab heute durch den Vorschlag der KI ersetzt. Vergangene Einheiten bleiben erhalten. Vorher wird automatisch eine lokale Sicherung erstellt.`, confirmLabel: 'Aktualisieren' }))) return;
      try {
        const activate = box.querySelector('[name="activate"]').checked;
        const plan = { ...parsed.plan, status: activate ? 'active' : parsed.plan.status };
        if (base) { try { await repo.createSnapshot('Automatisch vor KI-Plan-Update'); } catch { /* optional */ } }
        await repo.save('plans', plan);
        if (inboxSha) markInboxPlanTaken(inboxSha);
        if (activate) for (const other of repo.data.plans.filter((x) => x.id !== plan.id && x.status === 'active')) await repo.save('plans', { ...other, status: 'draft' });
        toast(base ? 'Plan aktualisiert.' : 'Plan gespeichert.');
        location.hash = `#/training/plan/${plan.id}`;
      } catch (err) { toast(err.message, { error: true }); }
    });
  });
  if (inbox) {
    const status = view.querySelector('#pa-inbox-status');
    (async () => {
      try {
        if (!isConfigured()) { status.textContent = 'Die GitHub-Sicherung ist auf diesem Gerät noch nicht eingerichtet (Profil → GitHub).'; return; }
        const f = await fetchInboxPlan();
        if (!f) { status.textContent = 'Im Moment liegt kein Plan von Claude bereit.'; return; }
        inboxSha = f.sha;
        const at = githubState().inboxPlanAt;
        status.textContent = f.alreadyTaken ? `Diesen Plan hast du${at ? ` am ${formatDate(at)}` : ''} schon übernommen. Du kannst ihn erneut übernehmen – geänderte Einheiten ab heute werden dann wieder ersetzt.` : 'Plan gefunden. Prüf die Vorschau und tippe unten auf „Plan aktualisieren“. Vorher legt die App automatisch eine Sicherung an.';
        view.querySelector('#pa-answer').value = f.text;
        view.querySelector('#pa-check').click();
      } catch (err) { status.textContent = err.message; }
    })();
  }
  return { keep: true };
}
