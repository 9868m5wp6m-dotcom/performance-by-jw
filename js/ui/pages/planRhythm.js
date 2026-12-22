// Weekly rhythm of a plan (which sessions on which weekday, incl. fixed club sessions) and the shared
// kind-specific session fields used by the rhythm entry and the single planned session.
import { html, icon, topbar, toast, emptyState } from '../dom.js';
import { input, select, textarea, checkbox, formValues, showError, readNumber } from '../forms.js';
import { uuid, fmt } from '../../core/util.js';
import { PLANNED_KIND } from '../../core/model.js';
import { WEEKDAYS_MO, WEEKDAY_SHORT, applyRhythm, sortRhythm, validateRhythmEntry } from '../../core/weekRhythm.js';

const FOCUS_HINT = { swimming: 'z. B. Technik, Sprint, GA1', strength: 'z. B. Explosivkraft, Maximalkraft', cardio: 'z. B. Z2 locker', recovery: 'z. B. Mobility, Spaziergang' };

/** Fields that depend on the kind; hidden ones are ignored when saving. */
export function sessionKindFields(s, routines = []) {
  const names = [...new Set(routines.map((r) => r.name))];
  return html`
    ${input({ label: 'Schwerpunkt', name: 'focus', value: s.focus || '', placeholder: FOCUS_HINT[s.kind] || '' })}
    <div class="kind-field" data-kinds="strength">${names.length
      ? select({ label: 'Routine', name: 'routineName', value: s.routineName || '', options: [['', '– keine –'], ...names.map((n) => [n, n])], hint: 'Deine Hevy-/App-Routinen.' })
      : input({ label: 'Routine', name: 'routineName', value: s.routineName || '', placeholder: 'z. B. Unterkörper A' })}</div>
    <div class="field-row">
      <div class="kind-field" data-kinds="swimming">${input({ label: 'Geplante Meter', name: 'plannedMeters', value: s.plannedMeters || '', type: 'integer' })}</div>
      ${input({ label: 'Dauer (min)', name: 'plannedDurationMinutes', value: s.plannedDurationMinutes ?? '', type: 'integer' })}
    </div>
    <div class="kind-field" data-kinds="swimming cardio">${input({ label: 'Zielzone', name: 'targetZone', value: s.targetZone || '', placeholder: 'z. B. Z2 oder Z4–5' })}</div>
    ${checkbox({ label: 'Liegt nicht bei mir (z. B. Vereinstraining)', name: 'fixed', checked: Boolean(s.fixed), hint: 'Die Einheit steht fest – die App plant keinen Inhalt dafür, zählt sie aber bei Belastung und Wochenzielen mit.' })}`;
}

export function wireKindFields(form) {
  const kind = form.querySelector('[name=kind]');
  const update = () => {
    for (const el of form.querySelectorAll('.kind-field')) el.hidden = !el.dataset.kinds.split(' ').includes(kind.value);
    const f = form.querySelector('[name=focus]'); if (f) f.placeholder = FOCUS_HINT[kind.value] || '';
  };
  kind.addEventListener('change', update); update();
}

export function readKindFields(v) {
  const kind = v.kind;
  return {
    focus: (v.focus || '').trim(),
    plannedMeters: kind === 'swimming' ? readNumber(v.plannedMeters || '0', { field: 'plannedMeters', label: 'Geplante Meter', integer: true, min: 0, max: 20000 }) : 0,
    plannedDurationMinutes: readNumber(v.plannedDurationMinutes, { field: 'plannedDurationMinutes', label: 'Dauer', integer: true, min: 1, max: 600 }),
    targetZone: ['swimming', 'cardio'].includes(kind) ? (v.targetZone || '').trim() : '',
    routineName: kind === 'strength' ? (v.routineName || '').trim() || null : null,
    fixed: Boolean(v.fixed)
  };
}

export function renderPlanRhythm(view, { repo, params }) {
  const plan = repo.get('plans', params.id);
  if (!plan) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/plan' })}<div class="card">Plan nicht gefunden.</div>`); return; }
  const rhythm = sortRhythm(plan.weekRhythm);
  const hasRhythmSessions = plan.sessions.some((s) => s.origin === 'rhythm');
  const futureOther = plan.sessions.filter((s) => s.status === 'scheduled' && s.origin !== 'rhythm' && new Date(s.date) >= new Date()).length;
  view.innerHTML = String(html`
    ${topbar('Wochenrhythmus', { back: `#/training/plan/${plan.id}` })}
    <p class="muted small" style="margin-top:-8px">Was an welchem Tag ansteht – gilt für jede Woche von „${plan.name}“. Einzelne Tage änderst du danach direkt im Plan.</p>
    ${WEEKDAYS_MO.map(([wd, name]) => { const list = rhythm.filter((e) => e.weekday === wd); return html`<div class="card rhythm-day">
      <div class="card-head"><h2>${name}</h2><a class="btn small" href="#/training/plan/${plan.id}/rhythm/new?day=${wd}">${icon('plus')}Einheit</a></div>
      ${list.length ? html`<ul class="list">${list.map((e) => html`<li><a class="list-item" href="#/training/plan/${plan.id}/rhythm/${e.id}"><span class="kind-bar ${e.kind}"></span><div class="li-main"><div class="li-title">${e.title}${e.fixed ? html` <span class="badge">Verein</span>` : ''}</div>
        <div class="li-sub">${e.time} · ${PLANNED_KIND[e.kind]}${e.focus ? ` · ${e.focus}` : ''}${e.routineName ? ` · Routine ${e.routineName}` : ''}${e.plannedMeters ? ` · ${fmt(e.plannedMeters)} m` : ''}${e.plannedDurationMinutes ? ` · ${e.plannedDurationMinutes} min` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>`
        : html`<p class="muted small" style="margin:0">frei</p>`}</div>`; })}
    <div class="card"><h2>Auf den Plan übertragen</h2>
      ${rhythm.length ? html`<form id="apply-form">
        <p class="small">Füllt jede Woche von heute bis ${new Date(plan.endDate).toLocaleDateString('de-DE')} mit diesen Einheiten. Erledigte und vergangene Einheiten bleiben unverändert.</p>
        <label class="check"><input type="radio" name="mode" value="rhythm" ${hasRhythmSessions || !futureOther ? 'checked' : ''}><span>Nur Rhythmus-Einheiten erneuern<br><span class="muted tiny">Von Hand geänderte Tage bleiben, andere geplante Einheiten auch.</span></span></label>
        <label class="check"><input type="radio" name="mode" value="all" ${!hasRhythmSessions && futureOther ? 'checked' : ''}><span>Alle geplanten Einheiten ab heute ersetzen<br><span class="muted tiny">${futureOther ? `Entfernt ${futureOther === 1 ? 'eine bisher geplante Einheit' : `${futureOther} bisher geplante Einheiten`} (z. B. aus dem KI-Plan).` : 'Es gibt keine anderen geplanten Einheiten.'}</span></span></label>
        <div class="btn-row"><button class="btn primary" type="submit">${icon('check')}Übertragen</button></div></form>`
        : emptyState('Noch keine Einheiten im Rhythmus. Tippe bei einem Tag auf „Einheit“.')}
    </div>`);
  view.querySelector('#apply-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mode = formValues(e.currentTarget).mode || 'rhythm';
    const r = applyRhythm(plan, { mode });
    await repo.save('plans', r.plan);
    toast(`Übertragen: ${r.added} Einheiten eingeplant${r.removed ? `, ${r.removed} ersetzt` : ''}.`, { ms: 5000 });
    location.hash = `#/training/plan/${plan.id}`;
  });
}

export function renderRhythmEntry(view, { repo, params }) {
  const plan = repo.get('plans', params.id);
  if (!plan) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/plan' })}<div class="card">Plan nicht gefunden.</div>`); return; }
  const existing = params.rid !== 'new' ? (plan.weekRhythm || []).find((e) => e.id === params.rid) : null;
  const day = Number(params.query?.day ?? 1);
  const e0 = existing || { id: uuid(), weekday: Number.isInteger(day) ? day : 1, time: '17:00', kind: 'strength', title: '', focus: '', plannedMeters: 0, plannedDurationMinutes: null, targetZone: '', routineName: null, fixed: false };
  const back = `#/training/plan/${plan.id}/rhythm`;
  view.innerHTML = String(html`
    ${topbar(existing ? existing.title : `Einheit am ${WEEKDAYS_MO.find(([w]) => w === e0.weekday)?.[1] || ''}`, { back })}
    <form class="card form" id="re-form" novalidate>
      <div class="field-row">${select({ label: 'Wochentag', name: 'weekday', value: e0.weekday, options: WEEKDAYS_MO })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: e0.time, required: true })}</div>
      ${select({ label: 'Art', name: 'kind', value: e0.kind, options: Object.entries(PLANNED_KIND) })}
      ${input({ label: 'Titel', name: 'title', value: e0.title, required: true, placeholder: 'z. B. Vereinstraining, Explosivkraft' })}
      ${sessionKindFields(e0, repo.data.routines || [])}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="re-del">${icon('trash')}Entfernen</button>` : ''}</div>
      <p class="note">Danach im Wochenrhythmus „Übertragen“ tippen, damit die Wochen im Plan aktualisiert werden.</p>
    </form>`);
  const form = view.querySelector('#re-form');
  wireKindFields(form);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const v = formValues(form);
      const entry = { id: e0.id, weekday: Number(v.weekday), time: v.time, kind: v.kind, title: (v.title || '').trim(), ...readKindFields(v) };
      validateRhythmEntry(entry);
      const list = (plan.weekRhythm || []).filter((x) => x.id !== entry.id);
      await repo.save('plans', { ...plan, weekRhythm: sortRhythm([...list, entry]) });
      toast(`${WEEKDAY_SHORT[entry.weekday]}: ${entry.title} gespeichert.`);
      location.hash = back;
    } catch (err) { showError(form, err); }
  });
  view.querySelector('#re-del')?.addEventListener('click', async () => {
    await repo.save('plans', { ...plan, weekRhythm: (plan.weekRhythm || []).filter((x) => x.id !== e0.id) });
    toast('Aus dem Rhythmus entfernt. „Übertragen“ entfernt sie auch aus den kommenden Wochen.', { ms: 5000 });
    location.hash = back;
  });
  // `keep` hält das Formular stehen, wenn im Hintergrund Daten ankommen (WHOOP, Hevy, Apple Health).
  // Ohne das würde die Seite neu gezeichnet und alles Eingetippte wäre weg.
  return { keep: true };
}
