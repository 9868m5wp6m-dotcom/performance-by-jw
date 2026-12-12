// Race results (official / training test / relay split, 25 m and 50 m kept separate) and competition goals.
import { html, icon, topbar, toast, segmented, subTabs, emptyState, metric } from '../dom.js';
import { input, select, textarea, checkbox, formValues, showError, readNumber, readTime, readTimes, readDate, fail } from '../forms.js';
import { fmt, fmtSwimTime, isNum, groupBy, localeCompare, normalizeEvent } from '../../core/util.js';
import { toDateInput, iso, formatDate, toDate } from '../../core/dates.js';
import { COURSES, RESULT_TYPES } from '../../core/model.js';
import { competitionPreparation, analyseSplits } from '../../core/analytics/race.js';
import { TRAINING_TABS, PLAN_SUBTABS } from './training.js';
import { bindDelete, courseLabel, backTo } from './shared.js';

const TYPE_BADGE = { official: 'accent', trainingTest: '', relaySplit: 'est' };
const EVENT_SUGGESTIONS = ['50 m Freistil', '100 m Freistil', '200 m Freistil', '50 m Schmetterling', '100 m Schmetterling', '50 m Rücken', '100 m Rücken', '50 m Brust', '100 m Brust', '100 m Lagen', '200 m Lagen', '4×50 m Freistil Staffel', '4×100 m Freistil Staffel'];

export function renderRaces(view, { repo }) {
  const data = repo.snapshot();
  const prep = competitionPreparation(data.goals, data.races);
  const groups = [...groupBy(data.races, (r) => `${normalizeEvent(r.event)}|${r.course}`).values()]
    .sort((a, b) => localeCompare(a[0].event, b[0].event) || a[0].course.localeCompare(b[0].course));

  view.innerHTML = String(html`
    ${topbar('Wettkampf', { actions: html`<a class="btn primary small" href="#/training/races/new">${icon('plus')}Zeit</a>` })}
    ${segmented(TRAINING_TABS, '#/training/plan')}
    ${subTabs(PLAN_SUBTABS, '#/training/races')}
    <div class="card"><div class="card-head"><h2>${icon('target')} Wettkampfziele</h2><a class="btn small" href="#/training/goals/new">${icon('plus')}Ziel</a></div>
      ${[...prep.upcoming, ...prep.past].length ? html`<ul class="list">${[...prep.upcoming, ...prep.past].map((p) => html`<li><a class="list-item" href="#/training/goals/${p.goal.id}"><div class="li-main">
        <div class="li-title">${p.goal.competitionName}${p.goal.priority ? html` <span class="badge accent">Hauptziel</span>` : ''}</div>
        <div class="li-sub">${p.goal.event} · ${courseLabel(p.goal.course)} · ${formatDate(p.goal.competitionDate)} · Ziel ${fmtSwimTime(p.goal.targetSeconds)} s · ${p.phaseTitle}${p.daysUntilCompetition >= 0 ? ` · noch ${p.daysUntilCompetition} Tage` : ''}</div></div>
        <div class="li-value">${p.targetAchieved ? html`<span class="badge good">${icon('check', { size: 12 })} erreicht</span>` : isNum(p.secondsToTarget) ? html`<span class="small">${fmt(p.secondsToTarget, 2)} s fehlen</span>` : html`<span class="muted small">keine offizielle Zeit</span>`}</div></a></li>`)}</ul>`
      : emptyState('Noch kein Wettkampfziel gesetzt.')}
      <p class="note">${prep.note}</p>
    </div>
    ${groups.length ? groups.map((list) => {
      const sorted = list.slice().sort((a, b) => toDate(b.date) - toDate(a.date));
      const best = (t) => list.filter((r) => r.resultType === t).sort((a, b) => a.timeSeconds - b.timeSeconds)[0];
      return html`<div class="card"><div class="card-head"><h2>${list[0].event}</h2><span class="badge">${courseLabel(list[0].course)}</span></div>
        <div class="metrics">${Object.keys(RESULT_TYPES).map((t) => { const b = best(t); return metric(`Bestzeit ${t === 'official' ? 'offiziell' : t === 'trainingTest' ? 'Zeittest' : 'Staffel-Split'}`, b ? fmtSwimTime(b.timeSeconds) : '—', { unit: 's', sub: b ? formatDate(b.date) : 'keine' }); })}</div>
        <ul class="list" style="margin-top:8px">${sorted.map((r) => html`<li><a class="list-item" href="#/training/races/${r.id}"><div class="li-main"><div class="li-title">${fmtSwimTime(r.timeSeconds)} s <span class="badge ${TYPE_BADGE[r.resultType]}">${RESULT_TYPES[r.resultType]}</span></div>
          <div class="li-sub">${formatDate(r.date)}${r.competition ? ` · ${r.competition}` : ''}${r.splitsSeconds.length ? ` · Splits ${r.splitsSeconds.map(fmtSwimTime).join(' / ')}` : ''}${isNum(r.reactionSeconds) ? ` · RT ${fmt(r.reactionSeconds, 2)} s` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>
      </div>`;
    }) : html`<div class="card">${emptyState('Noch keine Wettkampf- oder Testzeiten erfasst.', { href: '#/training/races/new', label: 'Zeit erfassen' })}</div>`}
    <p class="note">Offizielle Zeiten, Trainingstests und Staffel-Splits werden getrennt geführt und nie zu einer gemeinsamen Bestzeit vermischt. 25-m- und 50-m-Becken sind eigene Wertungen.</p>
  `);
}

export function renderRaceEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('races', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/races' })}<div class="card">Ergebnis nicht gefunden.</div>`); return; }
  const pref = repo.profile().preferredPoolMeters === 50 ? '50m' : '25m';
  const r = existing ? structuredClone(existing) : { id: null, event: repo.profile().primaryEvent || '', course: pref, resultType: 'official', timeSeconds: null, date: iso(new Date()), competition: '', splitsSeconds: [], reactionSeconds: null, conditions: '', taperState: '' };
  const events = [...new Set([...repo.data.races.map((x) => x.event), ...EVENT_SUGGESTIONS])];
  const splits = existing ? analyseSplits(existing) : null;
  view.innerHTML = String(html`
    ${topbar(existing ? `${r.event} · ${fmtSwimTime(r.timeSeconds)} s` : 'Zeit erfassen', { back: backTo(params, '#/training/races') })}
    <datalist id="event-list">${events.map((e) => html`<option value="${e}"></option>`)}</datalist>
    <form class="card form" id="race-form" novalidate>
      ${input({ label: 'Disziplin', name: 'event', value: r.event, required: true, list: 'event-list' })}
      <div class="field-row">${select({ label: 'Becken', name: 'course', value: r.course, options: Object.entries(COURSES) })}${select({ label: 'Art des Ergebnisses', name: 'resultType', value: r.resultType, options: Object.entries(RESULT_TYPES) })}</div>
      <div class="field-row">${input({ label: 'Zeit', name: 'time', value: isNum(r.timeSeconds) ? fmtSwimTime(r.timeSeconds) : '', required: true, placeholder: '23,48 oder 1:02,15', inputmode: 'decimal' })}${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(r.date), required: true })}</div>
      ${input({ label: 'Wettkampf / Anlass', name: 'competition', value: r.competition || '' })}
      ${input({ label: 'Zwischenzeiten', name: 'splits', value: r.splitsSeconds.map(fmtSwimTime).join('; '), hint: 'Je Teilstrecke (z. B. 25-m-Splits), mit Semikolon trennen.', inputmode: 'decimal' })}
      <div class="field-row">${input({ label: 'Reaktionszeit (s)', name: 'reaction', value: isNum(r.reactionSeconds) ? fmt(r.reactionSeconds, 2) : '', type: 'decimal' })}${input({ label: 'Taper-Zustand', name: 'taperState', value: r.taperState || '', placeholder: 'z. B. voller Taper' })}</div>
      ${textarea({ label: 'Bedingungen', name: 'conditions', value: r.conditions || '' })}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>
    ${splits && splits.splits.length ? html`<div class="card"><h2>Split-Analyse</h2><div class="metrics">${metric('Ø Split', fmtSwimTime(splits.averageSplitSeconds), { unit: 's' })}${metric('Schnellster', fmtSwimTime(splits.fastestSplitSeconds), { unit: 's' })}${metric('Langsamster', fmtSwimTime(splits.slowestSplitSeconds), { unit: 's' })}${metric('Letzter − erster', fmt(splits.lastMinusFirstSplitSeconds, 2), { unit: 's' })}</div>
      ${Math.abs(splits.splits.reduce((a, s) => a + s.seconds, 0) - r.timeSeconds) > 0.05 ? html`<p class="note">Die Summe der Zwischenzeiten (${fmtSwimTime(splits.splits.reduce((a, s) => a + s.seconds, 0))} s) weicht von der Endzeit ab – evtl. fehlt ein Split.</p>` : ''}</div>` : ''}`);
  const form = view.querySelector('#race-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const record = { ...r, id: r.id || undefined, event: v.event.replace(/\s+/g, ' '), course: v.course, resultType: v.resultType,
        timeSeconds: readTime(v.time, { field: 'time', label: 'Zeit', required: true }), date: iso(readDate(v.date, '12:00')),
        competition: v.competition || null, splitsSeconds: readTimes(v.splits, { field: 'splits', label: 'Zwischenzeiten' }),
        reactionSeconds: readNumber(v.reaction, { field: 'reaction', label: 'Reaktionszeit', min: 0.01, max: 2.99 }), taperState: v.taperState, conditions: v.conditions };
      await repo.save('races', record);
      toast('Ergebnis gespeichert.');
      location.hash = backTo(params, '#/training/races');
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'races', id: r.id, what: 'Ergebnis', back: '#/training/races' });
  return { keep: true };
}

export function renderGoalEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('goals', params.id) : null;
  const g = existing ? structuredClone(existing) : { id: null, competitionName: '', competitionDate: iso(new Date(Date.now() + 42 * 864e5)), event: repo.profile().primaryEvent || '', course: repo.profile().preferredPoolMeters === 50 ? '50m' : '25m', targetSeconds: null, priority: false, notes: '' };
  const events = [...new Set([...repo.data.races.map((x) => x.event), ...EVENT_SUGGESTIONS])];
  view.innerHTML = String(html`
    ${topbar(existing ? g.competitionName : 'Wettkampfziel', { back: '#/training/races' })}
    <datalist id="event-list">${events.map((e) => html`<option value="${e}"></option>`)}</datalist>
    <form class="card form" id="goal-form" novalidate>
      ${input({ label: 'Wettkampf', name: 'competitionName', value: g.competitionName, required: true })}
      ${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(g.competitionDate), required: true })}
      ${input({ label: 'Disziplin', name: 'event', value: g.event, required: true, list: 'event-list' })}
      <div class="field-row">${select({ label: 'Becken', name: 'course', value: g.course, options: Object.entries(COURSES) })}${input({ label: 'Zielzeit', name: 'target', value: isNum(g.targetSeconds) ? fmtSwimTime(g.targetSeconds) : '', required: true, inputmode: 'decimal', placeholder: '23,20' })}</div>
      ${checkbox({ label: 'Hauptwettkampf der Saison', name: 'priority', checked: g.priority })}
      ${textarea({ label: 'Notizen', name: 'notes', value: g.notes })}
      <p class="note">Der Abstand zur Zielzeit wird nur mit offiziellen Ergebnissen derselben Disziplin und Beckenlänge berechnet.</p>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#goal-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const rec = { ...g, id: g.id || undefined, competitionName: v.competitionName, competitionDate: iso(readDate(v.date, '09:00')), event: v.event, course: v.course, targetSeconds: readTime(v.target, { field: 'target', label: 'Zielzeit', required: true }), priority: v.priority, notes: v.notes };
      await repo.save('goals', rec);
      toast('Wettkampfziel gespeichert.');
      location.hash = '#/training/races';
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'goals', id: g.id, what: 'Wettkampfziel', back: '#/training/races' });
  return { keep: true };
}

export { fail };
