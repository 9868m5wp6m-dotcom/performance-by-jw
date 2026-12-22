// Training plans: list, detail with plan/actual audit and next-week preview, plan & session editors, periodization scaffold.
import { html, icon, topbar, toast, metric, segmented, subTabs, emptyState, noteList, changeText } from '../dom.js';
import { input, select, textarea, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { progress } from '../charts.js';
import { fmt, isNum, uuid } from '../../core/util.js';
import { toDateInput, iso, formatDate, formatShortDate, formatWeekdayDate, startOfWeek, toDate, addDays, dayKey } from '../../core/dates.js';
import { PLAN_STATUS, PLANNED_KIND, PLANNED_STATUS, plannedSessionMeters } from '../../core/model.js';
import { trainingAdherence, auditTrainingPlan, plannedTrainingPreview, weeklyTrainingTrend, buildPeriodization, periodizationIsValid, PHASE_TITLES } from '../../core/analytics/training.js';
import { TRAINING_TABS, PLAN_SUBTABS } from './training.js';
import { bindDelete } from './shared.js';
import { periodizationStatus, scaleTargets, TARGET_KEYS, TARGET_LABELS, COUNT_TARGETS, validateWeekTargets } from '../../core/analytics/periodTargets.js';
import { periodTable, sourceNote, weekTargetBars } from '../periodView.js';
import { fmtMin } from '../zonesView.js';
import { sortRhythm, WEEKDAY_SHORT } from '../../core/weekRhythm.js';
import { sessionKindFields, wireKindFields, readKindFields } from './planRhythm.js';
import { sessionSummary } from './home.js';
import { isConfigured as githubReady, githubState } from '../../data/githubSync.js';

export function renderPlanList(view, { repo }) {
  const plans = repo.data.plans.slice().sort((a, b) => (a.status === 'active' ? -1 : 0) - (b.status === 'active' ? -1 : 0) || toDate(b.startDate) - toDate(a.startDate));
  view.innerHTML = String(html`
    ${topbar('Trainingspläne', { actions: html`<a class="btn primary small" href="#/training/plan/new">${icon('plus')}Neu</a>` })}
    ${segmented(TRAINING_TABS, '#/training/plan')}
    ${subTabs(PLAN_SUBTABS, '#/training/plan')}
    <div class="card">${plans.length ? html`<ul class="list">${plans.map((p) => {
      const a = trainingAdherence(p, repo.data);
      return html`<li><a class="list-item" href="#/training/plan/${p.id}"><div class="li-main"><div class="li-title">${p.name} <span class="badge ${p.status === 'active' ? 'accent' : ''}">${PLAN_STATUS[p.status]}</span></div>
        <div class="li-sub">${formatDate(p.startDate)} – ${formatDate(p.endDate)} · ${p.sessions.length} Einheiten${a.plannedSessions ? ` · ${fmt(a.completionPercent)} % erledigt` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`;
    })}</ul>` : emptyState('Noch kein Trainingsplan angelegt.', { href: '#/training/plan/new', label: 'Plan anlegen' })}</div>
    <div class="card"><h2>${icon('sparkle')} Plan mit KI erstellen oder anpassen</h2><p class="muted small">Phasen, Zielminuten pro Intensität (locker/mittel/hart) und Einheiten – passend zu Ziel, Wettkämpfen und deiner Belastung der letzten Wochen.</p><a class="btn primary" href="#/training/plan/ai">Mit KI planen</a></div>
    <div class="card"><h2>${icon('calendar')} Periodisierung entwerfen</h2><p class="muted small">Erzeugt ein transparentes Phasengerüst (Grundlagen, Aufbau, Entlastung, Wettkampfspezifisch, Taper) als Ausgangspunkt für einen Plan – keine individuelle physiologische Verordnung.</p><a class="btn" href="#/training/plan/periodization">Gerüst erstellen</a></div>
  `);
}

export function renderPlanDetail(view, { repo, params }) {
  const plan = repo.get('plans', params.id);
  if (!plan) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/plan' })}<div class="card">Plan nicht gefunden.</div>`); return; }
  const data = repo.snapshot();
  const a = trainingAdherence(plan, data);
  const audit = auditTrainingPlan(plan, data);
  const preview = plannedTrainingPreview(plan, weeklyTrainingTrend(data, { weeks: 9 }).weeks, new Date());
  const rows = new Map(audit.rows.map((r) => [r.plannedSessionID, r]));
  const weeks = new Map();
  for (const s of plan.sessions.slice().sort((x, y) => toDate(x.date) - toDate(y.date))) {
    const k = dayKey(startOfWeek(s.date));
    if (!weeks.has(k)) weeks.set(k, []);
    weeks.get(k).push(s);
  }
  const phases = plan.periodization || [];
  const pstat = periodizationStatus(plan, data, new Date());
  const cw = pstat.rows.find((r) => r.current) || null;
  // Swim meters of the current week (Mon–Sun): planned in this plan vs. entered swims.
  const wkStart = startOfWeek(new Date()); const wkEnd = addDays(wkStart, 7);
  const inWk = (d) => toDate(d) >= wkStart && toDate(d) < wkEnd;
  const wk = {
    planned: plan.sessions.filter((x) => x.kind === 'swimming' && x.status !== 'skipped' && inWk(x.date)).reduce((t, x) => t + plannedSessionMeters(x), 0),
    actual: (data.swims || []).filter((x) => !x.planned && inWk(x.date)).reduce((t, x) => t + x.reps.filter((r) => r.completed).reduce((u, r) => u + r.distanceMeters, 0), 0)
  };
  const hasTargets = pstat.rows.some((r) => r.targets);
  const curRow = pstat.rows.find((r) => r.current);

  view.innerHTML = String(html`
    ${topbar(plan.name, { back: '#/training/plan', actions: html`<a class="btn small" href="#/training/plan/ai?plan=${plan.id}">${icon('sparkle')}Mit KI</a><a class="btn small" href="#/training/plan/${plan.id}/edit">${icon('edit')}Bearbeiten</a>` })}
    <p class="muted small" style="margin-top:-8px">${PLAN_STATUS[plan.status]} · ${formatDate(plan.startDate)} – ${formatDate(plan.endDate)}${plan.primaryGoal ? ` · Ziel: ${plan.primaryGoal}` : ''}</p>
    ${plan.weeklyFocus?.length ? html`<div class="chips" style="margin-bottom:12px">${plan.weeklyFocus.map((f) => html`<span class="badge accent">${f}</span>`)}</div>` : ''}
    ${githubReady() ? html`<a class="card row-link inbox-link" href="#/training/plan/ai?plan=${plan.id}&inbox=1"><span class="tile-icon">${icon('download')}</span><div class="li-main"><div class="li-title">Plan von Claude holen</div><div class="li-sub">${githubState().inboxPlanAt ? `Zuletzt übernommen am ${formatDate(githubState().inboxPlanAt)}` : 'Neuen Plan aus deinem Daten-Repo übernehmen (mit Vorschau)'}</div></div><span class="chev">${icon('chevron')}</span></a>` : ''}
    <a class="card row-link rhythm-link" href="#/training/plan/${plan.id}/rhythm"><span class="tile-icon">${icon('calendar')}</span><div class="li-main"><div class="li-title">Wochenrhythmus</div><div class="li-sub">${plan.weekRhythm?.length ? sortRhythm(plan.weekRhythm).map((e) => `${WEEKDAY_SHORT[e.weekday]} ${e.title}`).join(' · ') : 'Festlegen, was an welchem Wochentag ansteht (z. B. Mo Kraft, Di Verein)'}</div></div><span class="chev">${icon('chevron')}</span></a>
    <div class="card"><h2>Umsetzung</h2>
      <div class="metrics">
        ${metric('Fällige Einheiten', fmt(a.dueSessions), { sub: `bis heute · ${fmt(a.plannedSessions)} im Plan` })}
        ${metric('Erledigt', fmt(a.completedSessions), { sub: `${fmt(a.dueCompletionPercent)} % der fälligen` })}
        ${metric('Ausgefallen', fmt(a.skippedSessions))}
        ${metric('Plan/Ist-Treffer', `${fmt(audit.matchPercent)} %`, { sub: `${audit.matchedSessions} zugeordnet` })}
      </div>
      <div class="stack" style="margin-top:12px">
        ${progress(`Schwimmmeter diese Woche${cw ? ` (Woche ${cw.week.weekNumber})` : ''}`, `${fmt(wk.actual)} von ${fmt(wk.planned)} m`, wk.planned ? (wk.actual / wk.planned) * 100 : null)}
        ${cw && isNum(cw.targets?.strengthSets) ? progress(`Kraftsätze diese Woche (Woche ${cw.week.weekNumber})`, `${fmt(cw.actual?.strengthSets || 0)} von ${fmt(cw.targets.strengthSets)}`, ((cw.actual?.strengthSets || 0) / (cw.targets.strengthSets || 1)) * 100) : ''}
        ${cw && isNum(cw.targets?.strengthSets) ? '' : progress('Kraftsätze bis heute', a.dueStrengthSets ? `${fmt(a.actualStrengthSets)} von ${fmt(a.dueStrengthSets)}` : `${fmt(a.actualStrengthSets)} (bisher keine Sätze geplant)`, a.dueStrengthSets ? (a.actualStrengthSets / a.dueStrengthSets) * 100 : null)}
        <p class="note" style="margin:0">Seit Planbeginn: ${fmt(a.actualSwimMeters)} von ${fmt(a.dueSwimMeters)} m geschwommen. Ganzer Plan: ${fmt(a.plannedSwimMeters)} m Schwimmen · ${fmt(a.plannedStrengthSets)} Kraftsätze. Schwimmmeter zählen, sobald die Einheit mit Metern eingetragen ist – WHOOP liefert keine Beckenmeter.</p>
      </div>
      <p class="note"><a href="#/coach/plan">Regelbasierter Plan-Check</a> · Zuordnung 1:1 je Tag und Art: Jede tatsächliche Einheit wird höchstens einer geplanten zugeordnet. ${audit.extraActualSessions} zusätzliche Einheiten ohne Plan, ${audit.unmatchedPlannedSessions} geplante ohne Ist-Einheit.</p>
    </div>
    <div class="card"><h2>Nächste 7 Tage im Vergleich</h2>
      <div class="table-wrap"><table><thead><tr><th>Kennzahl</th><th class="num">Geplant</th><th class="num">Ø letzte Wochen</th><th class="num">Abweichung</th></tr></thead>
      <tbody>${preview.metrics.map((m) => html`<tr><td>${m.title}</td><td class="num">${fmt(m.plannedValue)}</td><td class="num">${fmt(m.recentWeeklyAverage, 1)}</td><td class="num">${changeText(m.differencePercent)}</td></tr>`)}</tbody></table></div>
      ${noteList(preview.observations)}
      <details><summary>Grenzen dieser Auswertung</summary>${noteList(preview.limitations)}</details>
    </div>
    ${phases.length ? html`<div class="card"><div class="card-head"><h2>Periodisierung</h2><a class="btn small" href="#/training/plan/${plan.id}/targets">${icon('edit')}Wochenziele</a></div>
      ${curRow?.targets ? html`<div class="eyebrow">Diese Woche · ${curRow.week.phaseTitle}</div>${weekTargetBars(curRow)}<div style="height:12px"></div>` : ''}
      ${periodTable(pstat)}
      ${hasTargets ? sourceNote(curRow) : html`<p class="note">Noch keine Wochenziele. Über „Wochenziele“ trägst du ein, wie viele Minuten aerob und anaerob und wie viele Sprintmeter du pro Woche schaffen willst.</p>`}</div>` : ''}
    <div class="card"><div class="card-head"><h2>Einheiten</h2><a class="btn small primary" href="#/training/plan/${plan.id}/session/new">${icon('plus')}Einheit</a></div>
      ${weeks.size ? [...weeks.entries()].map(([wk, list]) => html`<div class="eyebrow" style="margin-top:12px">Woche ab ${formatDate(wk)}</div>
        <ul class="list">${list.map((s) => {
          const r = rows.get(s.id);
          const amount = s.kind === 'swimming' ? (plannedSessionMeters(s) ? `${fmt(plannedSessionMeters(s))} m` : '') : s.kind === 'strength' ? (s.strengthSets?.length ? `${s.strengthSets.length} Sätze` : s.routineName ? `Routine ${s.routineName}` : '') : '';
          const matched = r?.matchedActualID ? html`<span class="badge good">${icon('check', { size: 12 })} Ist-Einheit</span>` : '';
          return html`<li><a class="list-item" href="#/training/plan/${plan.id}/session/${s.id}"><span class="kind-bar ${s.kind}"></span><div class="li-main"><div class="li-title">${s.title}${s.fixed ? html` <span class="badge">Verein</span>` : ''} <span class="badge ${s.status === 'completed' ? 'good' : s.status === 'skipped' ? 'crit' : ''}">${PLANNED_STATUS[s.status]}</span> ${matched}</div>
            <div class="li-sub">${formatWeekdayDate(s.date)} · ${PLANNED_KIND[s.kind]}${s.focus ? ` · ${s.focus}` : ''}${amount ? ` · ${amount}` : ''}${s.plannedDurationMinutes && s.kind !== 'recovery' ? ` · ${s.plannedDurationMinutes} min` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`;
        })}</ul>`) : emptyState('Noch keine Einheiten im Plan.')}
    </div>
  `);
}

export function renderPlanEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('plans', params.id) : null;
  const fromScaffold = params.query.scaffold ? JSON.parse(sessionStorage.getItem('pbjw-scaffold') || 'null') : null;
  const today = new Date();
  const p = existing ? structuredClone(existing) : {
    id: null, name: fromScaffold?.name || '', primaryGoal: fromScaffold?.primaryGoal || '', startDate: iso(fromScaffold?.startDate || today),
    endDate: iso(fromScaffold?.endDate || addDays(today, 27)), status: 'draft', weeklyFocus: [], sessions: [], notes: '', periodization: fromScaffold?.periodization || [], baseTargets: fromScaffold?.baseTargets || null
  };
  view.innerHTML = String(html`
    ${topbar(existing ? 'Plan bearbeiten' : 'Neuer Trainingsplan', { back: existing ? `#/training/plan/${p.id}` : '#/training/plan' })}
    <form class="card form" id="plan-form" novalidate>
      ${input({ label: 'Name', name: 'name', value: p.name, required: true })}
      ${input({ label: 'Hauptziel', name: 'primaryGoal', value: p.primaryGoal })}
      <div class="field-row">${input({ label: 'Start', name: 'startDate', type: 'date', value: toDateInput(p.startDate), required: true })}${input({ label: 'Ende', name: 'endDate', type: 'date', value: toDateInput(p.endDate), required: true })}</div>
      ${select({ label: 'Status', name: 'status', value: p.status, options: Object.entries(PLAN_STATUS) })}
      ${input({ label: 'Wochenfokus', name: 'weeklyFocus', value: (p.weeklyFocus || []).join(', '), hint: 'Mehrere Schwerpunkte mit Komma trennen.' })}
      ${textarea({ label: 'Notizen', name: 'notes', value: p.notes })}
      ${p.periodization?.length ? html`<p class="note">Enthält ein Periodisierungsgerüst mit ${p.periodization.length} Wochen.</p>` : ''}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#plan-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const start = readDate(v.startDate, '00:00', 'startDate');
      const end = readDate(v.endDate, '23:59', 'endDate');
      const record = { ...p, id: p.id || undefined, name: v.name, primaryGoal: v.primaryGoal, startDate: iso(start), endDate: iso(end), status: v.status, weeklyFocus: v.weeklyFocus.split(',').map((x) => x.trim()).filter(Boolean), notes: v.notes };
      if (record.status === 'active') {
        const others = repo.data.plans.filter((x) => x.status === 'active' && x.id !== p.id);
        for (const o of others) await repo.save('plans', { ...o, status: 'completed' });
        if (others.length) toast(`${others.length} anderer aktiver Plan wurde als abgeschlossen markiert.`);
      }
      const saved = await repo.save('plans', record);
      sessionStorage.removeItem('pbjw-scaffold');
      toast('Plan gespeichert.');
      location.hash = `#/training/plan/${saved.id}`;
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'plans', id: p.id, what: 'Trainingsplan', back: '#/training/plan' });
  return { keep: true };
}

export function renderPlanSession(view, { repo, params }) {
  const plan = repo.get('plans', params.id);
  if (!plan) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/plan' })}<div class="card">Plan nicht gefunden.</div>`); return; }
  const existing = params.sid !== 'new' ? plan.sessions.find((s) => s.id === params.sid) : null;
  const start = toDate(plan.startDate);
  const s = existing ? structuredClone(existing) : { id: uuid(), date: iso(new Date(Math.max(Date.now(), start.getTime()))), kind: 'swimming', title: '', focus: '', plannedMeters: 0, plannedDurationMinutes: null, swimReps: [], strengthSets: [], notes: '', status: 'scheduled' };
  const d = toDate(s.date);
  view.innerHTML = String(html`
    ${topbar(existing ? s.title : 'Geplante Einheit', { back: `#/training/plan/${plan.id}` })}
    ${existing && s.kind === 'swimming' && s.status === 'scheduled' && toDate(s.date) <= new Date(new Date().setHours(23, 59, 59, 999)) ? (() => {
      const act = (repo.data.activities || []).find((a) => a.sport === 'swimming' && dayKey(a.start) === dayKey(s.date));
      return html`<a class="btn primary" style="width:100%;margin-bottom:12px" href="#/training/swim/new?plan=${s.id}${act ? `&whoop=${act.id}` : ''}&back=${encodeURIComponent(`#/training/plan/${plan.id}`)}">${icon('check')}Geschwommen – Meter eintragen</a>`;
    })() : ''}
    <form class="card form" id="ps-form" novalidate>
      ${input({ label: 'Titel', name: 'title', value: s.title, required: true })}
      <div class="field-row">${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(s.date), required: true, min: toDateInput(plan.startDate), max: toDateInput(plan.endDate) })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, required: true })}</div>
      <div class="field-row">${select({ label: 'Art', name: 'kind', value: s.kind, options: Object.entries(PLANNED_KIND) })}${select({ label: 'Status', name: 'status', value: s.status, options: Object.entries(PLANNED_STATUS) })}</div>
      ${sessionKindFields(s, repo.data.routines || [])}
      ${s.swimReps?.length ? html`<p class="note">Enthält ${s.swimReps.length} geplante Schwimmwiederholungen (${fmt(s.swimReps.reduce((a, r) => a + r.distanceMeters, 0))} m).</p>` : ''}
      ${s.strengthSets?.length ? strengthTargets(s.strengthSets) : ''}
      ${textarea({ label: 'Notizen', name: 'notes', value: s.notes })}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="del-session">${icon('trash')}Entfernen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#ps-form');
  wireKindFields(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const session = { ...s, title: v.title, date: iso(readDate(v.date, v.time)), kind: v.kind, status: v.status, notes: v.notes, ...readKindFields(v), ...(s.origin === 'rhythm' ? { edited: true } : {}) };
      const sessions = existing ? plan.sessions.map((x) => (x.id === s.id ? session : x)) : [...plan.sessions, session];
      await repo.save('plans', { ...plan, sessions });
      toast('Einheit gespeichert.');
      location.hash = `#/training/plan/${plan.id}`;
    } catch (err) { showError(form, err); }
  });
  view.querySelector('#del-session')?.addEventListener('click', async () => {
    await repo.save('plans', { ...plan, sessions: plan.sessions.filter((x) => x.id !== s.id) });
    toast('Einheit entfernt.');
    location.hash = `#/training/plan/${plan.id}`;
  });
  return { keep: true };
}

export function renderPeriodization(view, { repo, params }) {
  const q = params.query;
  const t = { primaryGoal: q.goal || repo.profile().primaryEvent || '', startDate: q.start ? readDateSafe(q.start) : startOfWeek(addDays(new Date(), 7)), numberOfWeeks: Number(q.weeks || 8), recoveryEvery: Number(q.rec || 4), taperWeeks: Number(q.taper || 1) };
  let base = null;
  try { base = Object.fromEntries(TARGET_KEYS.map((k) => [k, q[k] ? readTarget(q[k], k, TARGET_LABELS[k]) : null])); } catch { base = null; }
  const weeks = buildPeriodization(t).map((w) => ({ ...w, targets: base ? scaleTargets(base, w) : null }));
  const withTargets = weeks.some((w) => w.targets);
  const cellT = (w, k) => (isNum(w.targets?.[k]) ? (k === 'sprintMeters' ? `${fmt(w.targets[k])} m` : k === 'strengthSets' ? fmt(w.targets[k]) : fmtMin(w.targets[k])) : '–');
  view.innerHTML = String(html`
    ${topbar('Periodisierung', { back: '#/training/plan' })}
    <form class="card form" id="per-form" novalidate>
      ${input({ label: 'Hauptziel', name: 'goal', value: t.primaryGoal, required: true })}
      <div class="field-row">${input({ label: 'Startwoche', name: 'start', type: 'date', value: toDateInput(t.startDate), required: true })}${input({ label: 'Wochen (2–52)', name: 'weeks', value: t.numberOfWeeks, type: 'integer', required: true })}</div>
      <div class="field-row">${input({ label: 'Entlastung alle … Wochen (2–8)', name: 'rec', value: t.recoveryEvery, type: 'integer', required: true })}${input({ label: 'Taper-Wochen', name: 'taper', value: t.taperWeeks, type: 'integer', required: true })}</div>
      <div class="eyebrow" style="margin-top:4px">Normalwoche (optional)</div>
      <div class="field-row">${TARGET_KEYS.map((k) => input({ label: TARGET_LABELS[k], name: k, value: q[k] || '', type: COUNT_TARGETS[k] ? 'integer' : 'text', placeholder: COUNT_TARGETS[k]?.unit || 'z. B. 6 h' }))}</div>
      <p class="hint" style="margin-top:-8px">Wird je Woche nach Phase umgerechnet; im Plan später pro Woche änderbar.</p>
      <button class="btn" type="submit">Vorschau aktualisieren</button>
    </form>
    <div class="card"><h2>Vorschau</h2>
      ${periodizationIsValid(t) ? html`<div class="table-wrap"><table><thead><tr><th>Woche</th>${withTargets ? '' : html`<th>Phase</th><th class="num">Ziel-Last</th>`}${withTargets ? html`<th class="num">Aerob</th><th class="num">Anaerob</th><th class="num">Sprint</th><th class="num">Sätze</th>` : html`<th>Fokus</th>`}</tr></thead>
        <tbody>${weeks.map((w) => withTargets
          ? html`<tr><td>${w.weekNumber} · ${formatShortDate(w.startDate)}<div class="muted tiny">${w.phaseTitle} · ${w.targetLoadPercent} %</div></td><td class="num">${cellT(w, 'aerobicMin')}</td><td class="num">${cellT(w, 'anaerobicMin')}</td><td class="num">${cellT(w, 'sprintMeters')}</td><td class="num">${cellT(w, 'strengthSets')}</td></tr>`
          : html`<tr><td>${w.weekNumber} · ${formatDate(w.startDate)}</td><td>${w.phaseTitle}</td><td class="num">${w.targetLoadPercent} %</td><td style="white-space:normal">${w.focus}</td></tr>`)}</tbody></table></div>
        <p class="note">Ziel-Last ist ein relativer Planungswert (100 % = normale Trainingswoche), kein gemessener Belastungsscore.</p>
        <button class="btn primary" id="create" type="button">${icon('plus')}Als Planentwurf übernehmen</button>`
      : html`<p class="muted small">Bitte gültige Werte eingeben: 2–52 Wochen, Entlastung alle 2–8 Wochen, weniger Taper-Wochen als Gesamtwochen und ein Ziel.</p>`}
    </div>`);
  const form = view.querySelector('#per-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formValues(form);
    try { TARGET_KEYS.forEach((k) => readTarget(v[k], k, TARGET_LABELS[k])); } catch (err) { showError(form, err); return; }
    location.hash = `#/training/plan/periodization?${new URLSearchParams({ goal: v.goal, start: v.start, weeks: v.weeks, rec: v.rec, taper: v.taper, ...Object.fromEntries(TARGET_KEYS.filter((k) => String(v[k] || '').trim()).map((k) => [k, v[k]])) })}`;
  });
  view.querySelector('#create')?.addEventListener('click', () => {
    sessionStorage.setItem('pbjw-scaffold', JSON.stringify({ name: `Periodisierung: ${t.primaryGoal}`, primaryGoal: t.primaryGoal, startDate: weeks[0].startDate, endDate: weeks[weeks.length - 1].endDate, periodization: weeks, baseTargets: base && TARGET_KEYS.some((k) => base[k] !== null) ? base : null }));
    location.hash = '#/training/plan/new?scaffold=1';
  });
  return { keep: true };
}

/** Minutes from "360", "6 h", "6,5h" or "6:30" (hours:minutes). */
export function parseMinutes(value, { field, label }) {
  const t = String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  let m = null;
  let x;
  if ((x = t.match(/^(\d{1,3}):([0-5]\d)$/))) m = Number(x[1]) * 60 + Number(x[2]);
  else if ((x = t.match(/^(\d+(?:[.,]\d+)?)(h|std)$/))) m = Number(x[1].replace(',', '.')) * 60;
  else if ((x = t.match(/^(\d+)(min|m)?$/))) m = Number(x[1]);
  if (m === null || !Number.isFinite(m)) fail(`${label}: „${value}“ bitte als Minuten (z. B. 360), Stunden (6 h) oder 6:00 eingeben.`, field);
  m = Math.round(m);
  if (m > 3000) fail(`${label}: höchstens 3000 Minuten pro Woche.`, field);
  return m;
}
const readTarget = (v, k, label) => (COUNT_TARGETS[k] ? readNumber(v, { field: label, label, integer: true, min: 0, max: COUNT_TARGETS[k].max }) : parseMinutes(v, { field: label, label }));
const showTarget = (k, v) => (v === null || v === undefined ? '' : String(v));

export function renderPlanTargets(view, { repo, params }) {
  const plan = repo.get('plans', params.id);
  if (!plan) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/plan' })}<div class="card">Plan nicht gefunden.</div>`); return; }
  const weeks = plan.periodization || [];
  const base = plan.baseTargets || {};
  view.innerHTML = String(html`
    ${topbar('Wochenziele', { back: `#/training/plan/${plan.id}` })}
    <p class="muted small" style="margin-top:-8px">${plan.name}</p>
    <form class="form" id="tg-form" novalidate>
      <div class="card form"><h2>Normalwoche</h2>
        <p class="muted small" style="margin-top:-4px">Was du in einer normalen Woche (100 % Last) schaffen willst. „Verteilen“ rechnet das auf alle Wochen um: Aerob folgt der Wochenlast der Phase, anaerob und Sprint ebenso – nur im Taper bleiben sie gleich (Umfang runter, Intensität halten). Danach kannst du jede Woche einzeln anpassen.</p>
        <div class="field-row">${TARGET_KEYS.map((k) => input({ label: TARGET_LABELS[k], name: `base_${k}`, value: showTarget(k, base[k]), type: COUNT_TARGETS[k] ? 'integer' : 'text', placeholder: COUNT_TARGETS[k]?.unit || 'z. B. 6 h' }))}</div>
        <button class="btn" type="button" id="spread">Auf alle Wochen verteilen</button>
      </div>
      <div class="card"><h2>Pro Woche</h2>
        <p class="muted small" style="margin-top:-4px">Minuten als Zahl (360), in Stunden (6 h) oder als 6:00. Leer = kein Ziel.</p>
        ${weeks.length ? html`<div class="stack">${weeks.map((w, i) => html`<div class="subcard"><div class="subcard-head">Woche ${w.weekNumber} · ${formatDate(w.startDate)} <div class="muted tiny" style="font-weight:400">${w.phaseTitle} · Last ${w.targetLoadPercent} %</div></div>
          <div class="field-row">${TARGET_KEYS.map((k) => input({ label: TARGET_LABELS[k], name: `w${i}_${k}`, value: showTarget(k, w.targets?.[k]), type: COUNT_TARGETS[k] ? 'integer' : 'text', optional: false }))}</div></div>`)}</div>`
        : html`<p class="muted small">Dieser Plan hat noch kein Periodisierungsgerüst. Erstelle eines unter Pläne → „Periodisierung entwerfen“ oder mit der KI.</p>`}
      </div>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button></div>
    </form>`);
  const form = view.querySelector('#tg-form');
  const readBase = () => Object.fromEntries(TARGET_KEYS.map((k) => [k, readTarget(form[`base_${k}`].value, k, `Normalwoche ${TARGET_LABELS[k]}`)]));
  view.querySelector('#spread').addEventListener('click', () => {
    try {
      const b = readBase();
      if (TARGET_KEYS.every((k) => b[k] === null)) fail('Bitte zuerst mindestens einen Wert für die Normalwoche eingeben.', 'base_aerobicMin');
      weeks.forEach((w, i) => { const t = scaleTargets(b, w); TARGET_KEYS.forEach((k) => { form[`w${i}_${k}`].value = showTarget(k, t?.[k]); }); });
      form.querySelector('.form-error')?.remove();
      toast('Auf alle Wochen verteilt – noch nicht gespeichert.');
    } catch (err) { showError(form, err); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const b = readBase();
      const periodization = weeks.map((w, i) => {
        const t = Object.fromEntries(TARGET_KEYS.map((k) => [k, readTarget(form[`w${i}_${k}`].value, k, `Woche ${w.weekNumber}: ${TARGET_LABELS[k]}`)]));
        const msg = validateWeekTargets(t); if (msg) fail(`Woche ${w.weekNumber}: ${msg}`);
        return { ...w, targets: TARGET_KEYS.some((k) => t[k] !== null) ? t : null };
      });
      await repo.save('plans', { ...plan, periodization, baseTargets: TARGET_KEYS.some((k) => b[k] !== null) ? b : null });
      toast('Wochenziele gespeichert.');
      location.hash = `#/training/plan/${plan.id}`;
    } catch (err) { showError(form, err); }
  });
  return { keep: true };
}

function readDateSafe(s) { try { return readDate(s, '00:00'); } catch { return new Date(); } }
export { isNum, fail };

/** Planned strength sets grouped per exercise: „Kreuzheben 4 × 6 · 135 kg (70 %)“. */
export function strengthTargets(sets) {
  const groups = [];
  for (const x of sets) {
    const g = groups.find((y) => y.exercise === x.exercise && y.reps === x.reps && y.weightKg === x.weightKg);
    if (g) g.n++; else groups.push({ exercise: x.exercise, reps: x.reps, weightKg: x.weightKg, pct: x.percent1RM, note: x.loadNote, n: 1 });
  }
  const load = (g) => (g.weightKg > 0 ? `${g.note === 'Zusatzgewicht' ? '+' : ''}${fmt(g.weightKg, g.weightKg % 1 ? 1 : 0)} kg${g.pct ? ` (${g.pct} %)` : ''}` : g.note || 'ohne Zusatzlast');
  return html`<div class="strength-targets"><h3>Zielvorgaben Kraft · ${sets.length} Arbeitssätze</h3><ul class="list compact">${groups.map((g) => html`<li class="st-row"><span class="st-ex">${g.exercise}</span><span class="st-vol">${g.n} × ${g.reps}</span><span class="st-load">${load(g)}</span></li>`)}</ul></div>`;
}
