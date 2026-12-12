// Training plans: list, detail with plan/actual audit and next-week preview, plan & session editors, periodization scaffold.
import { html, icon, topbar, toast, metric, segmented, subTabs, emptyState, noteList, changeText } from '../dom.js';
import { input, select, textarea, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { progress } from '../charts.js';
import { fmt, isNum, uuid } from '../../core/util.js';
import { toDateInput, iso, formatDate, formatWeekdayDate, startOfWeek, toDate, addDays, dayKey } from '../../core/dates.js';
import { PLAN_STATUS, PLANNED_KIND, PLANNED_STATUS, plannedSessionMeters } from '../../core/model.js';
import { trainingAdherence, auditTrainingPlan, plannedTrainingPreview, weeklyTrainingTrend, buildPeriodization, periodizationIsValid, PHASE_TITLES } from '../../core/analytics/training.js';
import { TRAINING_TABS, PLAN_SUBTABS } from './training.js';
import { weeklyZones } from '../../core/analytics/zones.js';
import { bindDelete } from './shared.js';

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
  const hasZones = phases.some((p) => p.zoneTargets);
  const zoneWeeks = new Map(weeklyZones(data.activities, { weeks: 60, endingAt: new Date(), kind: 'endurance' }).map((w) => [dayKey(w.weekStart), w]));
  const fmtM = (m) => (Number.isFinite(m) ? `${Math.round(m)}` : '–');

  view.innerHTML = String(html`
    ${topbar(plan.name, { back: '#/training/plan', actions: html`<a class="btn small" href="#/training/plan/ai?plan=${plan.id}">${icon('sparkle')}Mit KI</a><a class="btn small" href="#/training/plan/${plan.id}/edit">${icon('edit')}Bearbeiten</a>` })}
    <p class="muted small" style="margin-top:-8px">${PLAN_STATUS[plan.status]} · ${formatDate(plan.startDate)} – ${formatDate(plan.endDate)}${plan.primaryGoal ? ` · Ziel: ${plan.primaryGoal}` : ''}</p>
    ${plan.weeklyFocus?.length ? html`<div class="chips" style="margin-bottom:12px">${plan.weeklyFocus.map((f) => html`<span class="badge accent">${f}</span>`)}</div>` : ''}
    <div class="card"><h2>Umsetzung</h2>
      <div class="metrics">
        ${metric('Fällige Einheiten', fmt(a.plannedSessions), { sub: 'bis heute' })}
        ${metric('Erledigt', fmt(a.completedSessions), { sub: `${fmt(a.completionPercent)} %` })}
        ${metric('Ausgefallen', fmt(a.skippedSessions))}
        ${metric('Plan/Ist-Treffer', `${fmt(audit.matchPercent)} %`, { sub: `${audit.matchedSessions} zugeordnet` })}
      </div>
      <div class="stack" style="margin-top:12px">
        ${progress('Schwimmmeter', `${fmt(a.actualSwimMeters)} von ${fmt(a.plannedSwimMeters)} m`, a.swimMeterCompletionPercent)}
        ${progress('Kraftsätze', `${fmt(a.actualStrengthSets)} von ${fmt(a.plannedStrengthSets)}`, a.strengthSetCompletionPercent)}
      </div>
      <p class="note"><a href="#/coach/plan">Regelbasierter Plan-Check</a> · Zuordnung 1:1 je Tag und Art: Jede tatsächliche Einheit wird höchstens einer geplanten zugeordnet. ${audit.extraActualSessions} zusätzliche Einheiten ohne Plan, ${audit.unmatchedPlannedSessions} geplante ohne Ist-Einheit.</p>
    </div>
    <div class="card"><h2>Nächste 7 Tage im Vergleich</h2>
      <div class="table-wrap"><table><thead><tr><th>Kennzahl</th><th class="num">Geplant</th><th class="num">Ø letzte Wochen</th><th class="num">Abweichung</th></tr></thead>
      <tbody>${preview.metrics.map((m) => html`<tr><td>${m.title}</td><td class="num">${fmt(m.plannedValue)}</td><td class="num">${fmt(m.recentWeeklyAverage, 1)}</td><td class="num">${changeText(m.differencePercent)}</td></tr>`)}</tbody></table></div>
      ${noteList(preview.observations)}
      <details><summary>Grenzen dieser Auswertung</summary>${noteList(preview.limitations)}</details>
    </div>
    ${phases.length ? html`<div class="card"><h2>Periodisierung</h2><div class="table-wrap"><table><thead><tr><th>Woche</th><th>Phase</th><th class="num">Last</th>${hasZones ? html`<th class="num">Locker Ziel / Ist</th><th class="num">Mittel</th><th class="num">Hart</th>` : ''}</tr></thead>
      <tbody>${phases.map((p) => { const ist = zoneWeeks.get(dayKey(startOfWeek(p.startDate))); const cell = (k) => (p.zoneTargets ? `${fmtM(p.zoneTargets[k])} / ${ist && toDate(p.startDate) <= new Date() ? fmtM(ist.bands[k]) : '–'}` : '—');
        return html`<tr><td>${p.weekNumber} · ${formatDate(p.startDate)}<div class="muted tiny" style="white-space:normal">${p.focus}${p.strengthFocus ? html`<br>Kraft: ${p.strengthFocus}` : ''}</div></td><td>${p.phaseTitle}</td><td class="num">${p.targetLoadPercent} %</td>${hasZones ? html`<td class="num">${cell('low')}</td><td class="num">${cell('moderate')}</td><td class="num">${cell('high')}</td>` : ''}</tr>`; })}</tbody></table></div>
      ${hasZones ? html`<p class="note">Ausdauer-Minuten pro Woche (Schwimmen + Rad, Ergo & Lauf): Ziel / Ist aus WHOOP (locker Z1–2, mittel Z3, hart Z4–5).</p>` : html`<p class="note">Noch keine Zonenziele – über „Mit KI“ ergänzen.</p>`}</div>` : ''}
    <div class="card"><div class="card-head"><h2>Einheiten</h2><a class="btn small primary" href="#/training/plan/${plan.id}/session/new">${icon('plus')}Einheit</a></div>
      ${weeks.size ? [...weeks.entries()].map(([wk, list]) => html`<div class="eyebrow" style="margin-top:12px">Woche ab ${formatDate(wk)}</div>
        <ul class="list">${list.map((s) => {
          const r = rows.get(s.id);
          const amount = s.kind === 'swimming' ? (plannedSessionMeters(s) ? `${fmt(plannedSessionMeters(s))} m` : '') : s.kind === 'strength' ? (s.strengthSets?.length ? `${s.strengthSets.length} Sätze` : s.routineName ? `Routine ${s.routineName}` : '') : '';
          const matched = r?.matchedActualID ? html`<span class="badge good">${icon('check', { size: 12 })} Ist-Einheit</span>` : '';
          return html`<li><a class="list-item" href="#/training/plan/${plan.id}/session/${s.id}"><div class="li-main"><div class="li-title">${s.title} <span class="badge ${s.status === 'completed' ? 'good' : s.status === 'skipped' ? 'crit' : ''}">${PLANNED_STATUS[s.status]}</span> ${matched}</div>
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
    endDate: iso(fromScaffold?.endDate || addDays(today, 27)), status: 'draft', weeklyFocus: [], sessions: [], notes: '', periodization: fromScaffold?.periodization || []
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
  if (!plan) { view.innerHTML = 'Plan nicht gefunden.'; return; }
  const existing = params.sid !== 'new' ? plan.sessions.find((s) => s.id === params.sid) : null;
  const start = toDate(plan.startDate);
  const s = existing ? structuredClone(existing) : { id: uuid(), date: iso(new Date(Math.max(Date.now(), start.getTime()))), kind: 'swimming', title: '', focus: '', plannedMeters: 0, plannedDurationMinutes: null, swimReps: [], strengthSets: [], notes: '', status: 'scheduled' };
  const d = toDate(s.date);
  view.innerHTML = String(html`
    ${topbar(existing ? s.title : 'Geplante Einheit', { back: `#/training/plan/${plan.id}` })}
    <form class="card form" id="ps-form" novalidate>
      ${input({ label: 'Titel', name: 'title', value: s.title, required: true })}
      <div class="field-row">${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(s.date), required: true, min: toDateInput(plan.startDate), max: toDateInput(plan.endDate) })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, required: true })}</div>
      <div class="field-row">${select({ label: 'Art', name: 'kind', value: s.kind, options: Object.entries(PLANNED_KIND) })}${select({ label: 'Status', name: 'status', value: s.status, options: Object.entries(PLANNED_STATUS) })}</div>
      ${input({ label: 'Fokus', name: 'focus', value: s.focus })}
      <div class="field-row">${input({ label: 'Geplante Meter', name: 'plannedMeters', value: s.plannedMeters || '', type: 'integer', hint: 'Nur für Schwimmeinheiten.' })}${input({ label: 'Dauer (min)', name: 'plannedDurationMinutes', value: s.plannedDurationMinutes ?? '', type: 'integer' })}</div>
      ${s.swimReps?.length ? html`<p class="note">Enthält ${s.swimReps.length} geplante Schwimmwiederholungen (${fmt(s.swimReps.reduce((a, r) => a + r.distanceMeters, 0))} m).</p>` : ''}
      ${s.strengthSets?.length ? html`<p class="note">Enthält ${s.strengthSets.length} geplante Kraftsätze: ${[...new Set(s.strengthSets.map((x) => x.exercise))].join(', ')}.</p>` : ''}
      ${textarea({ label: 'Notizen', name: 'notes', value: s.notes })}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="del-session">${icon('trash')}Entfernen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#ps-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const session = { ...s, title: v.title, date: iso(readDate(v.date, v.time)), kind: v.kind, status: v.status, focus: v.focus, notes: v.notes,
        plannedMeters: readNumber(v.plannedMeters || '0', { field: 'plannedMeters', label: 'Geplante Meter', integer: true, min: 0 }),
        plannedDurationMinutes: readNumber(v.plannedDurationMinutes, { field: 'plannedDurationMinutes', label: 'Dauer', integer: true, min: 1 }) };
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
  const weeks = buildPeriodization(t);
  view.innerHTML = String(html`
    ${topbar('Periodisierung', { back: '#/training/plan' })}
    <form class="card form" id="per-form" novalidate>
      ${input({ label: 'Hauptziel', name: 'goal', value: t.primaryGoal, required: true })}
      <div class="field-row">${input({ label: 'Startwoche', name: 'start', type: 'date', value: toDateInput(t.startDate), required: true })}${input({ label: 'Wochen (2–52)', name: 'weeks', value: t.numberOfWeeks, type: 'integer', required: true })}</div>
      <div class="field-row">${input({ label: 'Entlastung alle … Wochen (2–8)', name: 'rec', value: t.recoveryEvery, type: 'integer', required: true })}${input({ label: 'Taper-Wochen', name: 'taper', value: t.taperWeeks, type: 'integer', required: true })}</div>
      <button class="btn" type="submit">Vorschau aktualisieren</button>
    </form>
    <div class="card"><h2>Vorschau</h2>
      ${periodizationIsValid(t) ? html`<div class="table-wrap"><table><thead><tr><th>Woche</th><th>Phase</th><th class="num">Ziel-Last</th><th>Fokus</th></tr></thead>
        <tbody>${weeks.map((w) => html`<tr><td>${w.weekNumber} · ${formatDate(w.startDate)}</td><td>${w.phaseTitle}</td><td class="num">${w.targetLoadPercent} %</td><td style="white-space:normal">${w.focus}</td></tr>`)}</tbody></table></div>
        <p class="note">Ziel-Last ist ein relativer Planungswert (100 % = normale Trainingswoche), kein gemessener Belastungsscore.</p>
        <button class="btn primary" id="create" type="button">${icon('plus')}Als Planentwurf übernehmen</button>`
      : html`<p class="muted small">Bitte gültige Werte eingeben: 2–52 Wochen, Entlastung alle 2–8 Wochen, weniger Taper-Wochen als Gesamtwochen und ein Ziel.</p>`}
    </div>`);
  const form = view.querySelector('#per-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formValues(form);
    location.hash = `#/training/plan/periodization?${new URLSearchParams({ goal: v.goal, start: v.start, weeks: v.weeks, rec: v.rec, taper: v.taper })}`;
  });
  view.querySelector('#create')?.addEventListener('click', () => {
    sessionStorage.setItem('pbjw-scaffold', JSON.stringify({ name: `Periodisierung: ${t.primaryGoal}`, primaryGoal: t.primaryGoal, startDate: weeks[0].startDate, endDate: weeks[weeks.length - 1].endDate, periodization: weeks }));
    location.hash = '#/training/plan/new?scaffold=1';
  });
  return { keep: true };
}

function readDateSafe(s) { try { return readDate(s, '00:00'); } catch { return new Date(); } }
export { isNum, fail };
