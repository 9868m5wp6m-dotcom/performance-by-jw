// Competition database: results for any distance (official / training test / relay split, 25 m and 50 m kept
// separate), bests (PB, season best, season average, improvement), competitions with location, qualification
// times, first vs second half from splits and the race-day context (recovery, sleep, load, taper).
import { html, icon, topbar, toast, segmented, subTabs, emptyState, metric, confirmDialog } from '../dom.js';
import { input, select, textarea, checkbox, formValues, showError, readNumber, readTime, readTimes, readDate, fail } from '../forms.js';
import { fmt, fmtSwimTime, isNum, normalizeEvent } from '../../core/util.js';
import { toDateInput, iso, formatDate, toDate } from '../../core/dates.js';
import { COURSES, RESULT_TYPES } from '../../core/model.js';
import { competitionPreparation, analyseSplits } from '../../core/analytics/race.js';
import { RACE_DISTANCES, RACE_STROKES, RACE_ROUNDS, TAPER_STATES, parseEvent, eventName, halves, lapsFromCumulative, annotateResults, bestTimesTable, competitions, raceDayContext, validQualifications, newQualification, seasonOf } from '../../core/analytics/raceDb.js';
import { TRAINING_TABS, PLAN_SUBTABS } from './training.js';
import { bindDelete, courseLabel, backTo } from './shared.js';

const TYPE_BADGE = { official: 'accent', trainingTest: '', relaySplit: 'est' };
const VIEWS = [['best', 'Bestzeiten'], ['comp', 'Wettkämpfe'], ['quali', 'Qualifikation']];
const t = (s) => (isNum(s) ? fmtSwimTime(s) : '—');
const pct = (v) => (isNum(v) ? `${v > 0 ? '−' : v < 0 ? '+' : '±'}${fmt(Math.abs(v), 1)} %` : '');
const signed = (v) => (isNum(v) ? `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), 2)} s` : '—');

function badges(a) {
  if (!a) return '';
  return html`${a.isPB ? html` <span class="badge good">PB</span>` : ''}${!a.isPB && a.isSB ? html` <span class="badge accent">SB</span>` : ''}`;
}

function resultLine(r, ann, { showEvent = true } = {}) {
  const h = halves(r); const a = ann.get(r.id);
  return html`<li><a class="list-item" href="#/training/races/${r.id}"><div class="li-main">
    <div class="li-title">${showEvent ? `${r.event} · ` : ''}${t(r.timeSeconds)} s${badges(a)} <span class="badge ${TYPE_BADGE[r.resultType]}">${RESULT_TYPES[r.resultType]}</span></div>
    <div class="li-sub">${formatDate(r.date)}${r.competition && showEvent === false ? ` · ${r.competition}` : ''}${r.round ? ` · ${r.round}` : ''}${isNum(r.place) ? ` · Platz ${r.place}` : ''}${h ? ` · 2. Hälfte ${signed(h.diff)}` : ''}${a?.improvementPct ? ` · ${pct(a.improvementPct)} schneller` : ''}${isNum(r.reactionSeconds) ? ` · RT ${fmt(r.reactionSeconds, 2)} s` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`;
}

export function renderRaces(view, { repo, params, rerender }) {
  const data = repo.snapshot();
  const v = VIEWS.some(([k]) => k === params.query.v) ? params.query.v : 'best';
  const prep = competitionPreparation(data.goals, data.races);
  const ann = annotateResults(data.races);
  const quals = validQualifications(data.settings.qualifications);
  const season = seasonOf(new Date());
  let body = '';
  if (v === 'best') {
    const rows = bestTimesTable(data.races, quals);
    body = rows.length ? html`<section class="section"><div class="card-head"><h2>${icon('trophy')} Bestzeiten</h2><span class="muted small">Saison ${season.key}</span></div>
      <ul class="list">${rows.map((row) => html`<li><details><summary class="list-item" style="cursor:pointer"><div class="li-main">
        <div class="li-title">${row.event} <span class="muted small">${courseLabel(row.course)}</span>${row.qualifications.map((q) => html` <span class="badge ${q.achieved ? 'good' : 'warn'}">${q.name}${q.achieved ? ' ✓' : ` ${signed(q.gap)}`}</span>`)}</div>
        <div class="li-sub">PB <strong>${t(row.pb?.timeSeconds)}</strong> (${formatDate(row.pb?.date)})${row.sb ? ` · SB ${t(row.sb.timeSeconds)}` : ' · noch keine SB'}${isNum(row.seasonAverage) ? ` · Ø Saison ${t(row.seasonAverage)} (${row.seasonCount}×)` : ''}${isNum(row.improvementPct) && row.improvementPct > 0 ? ` · ${pct(row.improvementPct)} seit dem ersten Rennen` : ''}${isNum(row.vsLastSeasonPct) ? ` · ggü. Vorsaison ${pct(row.vsLastSeasonPct)}` : ''}${row.officialOnly ? '' : ' · nur Testzeiten'}</div></div></summary>
        <ul class="list" style="margin:0 0 8px 12px">${data.races.filter((r) => r.course === row.course && normalizeEvent(r.event) === normalizeEvent(row.event)).sort((a, b) => toDate(b.date) - toDate(a.date)).map((r) => resultLine(r, ann, { showEvent: false }))}</ul></details></li>`)}</ul>
      <p class="note">PB = persönliche Bestzeit, SB = Saisonbestzeit (Saison ab 1. September). Offizielle Zeiten, Zeittests und Staffel-Splits werden getrennt gewertet; gibt es offizielle Zeiten, zählen nur diese. Antippen zeigt alle Rennen der Strecke.</p></section>`
      : html`<section class="section">${emptyState('Noch keine Wettkampf- oder Testzeiten erfasst.', { href: '#/training/races/new', label: 'Zeit erfassen' })}</section>`;
  } else if (v === 'comp') {
    const comps = competitions(data.races);
    body = comps.length ? comps.map((c) => html`<section class="section"><div class="card-head"><h2 style="font-size:1rem">${c.name}</h2><span class="muted small">${formatDate(c.date)}</span></div>
      <p class="muted small" style="margin:0 0 4px">${[c.location, courseLabel(c.course), `${c.results.length} ${c.results.length === 1 ? 'Rennen' : 'Rennen'}`].filter(Boolean).join(' · ')}</p>
      <ul class="list">${c.results.map((r) => resultLine(r, ann))}</ul></section>`)
      : html`<section class="section">${emptyState('Noch keine Wettkämpfe erfasst.', { href: '#/training/races/new', label: 'Zeit erfassen' })}</section>`;
  } else {
    const rows = bestTimesTable(data.races, quals);
    const pbOf = (q) => rows.find((r) => r.qualifications.some((x) => x.id === q.id))?.pb || null;
    const events = [...new Set([...data.races.map((r) => r.event), ...RACE_DISTANCES.flatMap((d) => Object.keys(RACE_STROKES).map((s) => eventName(d, s)))])];
    body = html`<section class="section"><h2>${icon('target')} Qualifikationszeiten</h2>
      ${quals.length ? html`<ul class="list">${quals.map((q) => { const pb = pbOf(q); const gap = pb ? pb.timeSeconds - q.seconds : null; return html`<li class="list-item"><div class="li-main"><div class="li-title">${q.name}: ${q.event} · ${courseLabel(q.course)}</div>
        <div class="li-sub">Norm ${t(q.seconds)} s${q.deadline ? ` · bis ${formatDate(q.deadline)}` : ''} · ${pb ? (gap <= 0 ? html`<strong>erfüllt</strong> mit ${t(pb.timeSeconds)} s (${formatDate(pb.date)})` : html`PB ${t(pb.timeSeconds)} s – es fehlen <strong>${fmt(gap, 2)} s</strong> (${fmt((gap / pb.timeSeconds) * 100, 1)} %)`) : 'noch keine offizielle Zeit'}</div></div>
        <button class="icon-btn" type="button" data-qdel="${q.id}" aria-label="Löschen">${icon('trash')}</button></li>`; })}</ul>` : html`<p class="muted small">Trag die Pflichtzeiten deiner Ziel-Meisterschaften ein (z. B. „DM 2027“). Die App vergleicht sie automatisch mit deinen Bestzeiten.</p>`}
      <datalist id="q-events">${events.map((e) => html`<option value="${e}"></option>`)}</datalist>
      <form class="form" id="q-form" novalidate style="margin-top:12px">
        ${input({ label: 'Meisterschaft / Norm', name: 'name', placeholder: 'z. B. DM 2027', required: true })}
        <div class="field-row">${input({ label: 'Strecke', name: 'event', list: 'q-events', placeholder: '100 m Freistil', required: true })}${select({ label: 'Becken', name: 'course', value: '50m', options: Object.entries(COURSES) })}</div>
        <div class="field-row">${input({ label: 'Pflichtzeit', name: 'time', placeholder: '55,20', inputmode: 'decimal', required: true })}${input({ label: 'Stichtag (optional)', name: 'deadline', type: 'date' })}</div>
        <button class="btn primary" type="submit">${icon('plus')}Hinzufügen</button></form></section>`;
  }
  view.innerHTML = String(html`
    ${topbar('Wettkampf', { actions: html`<a class="btn primary small" href="#/training/races/new">${icon('plus')}Zeit</a>` })}
    ${segmented(TRAINING_TABS, '#/training/plan')}
    ${subTabs(PLAN_SUBTABS, '#/training/races')}
    <section class="section"><div class="card-head"><h2>${icon('target')} Ziele</h2><a class="btn small" href="#/training/goals/new">${icon('plus')}Ziel</a></div>
      ${[...prep.upcoming, ...prep.past].length ? html`<ul class="list">${[...prep.upcoming, ...prep.past.slice(0, 3)].map((p) => html`<li><a class="list-item" href="#/training/goals/${p.goal.id}"><div class="li-main">
        <div class="li-title">${p.goal.competitionName}${p.goal.priority ? html` <span class="badge accent">Hauptziel</span>` : ''}</div>
        <div class="li-sub">${p.goal.event} · ${courseLabel(p.goal.course)} · ${formatDate(p.goal.competitionDate)} · Ziel ${t(p.goal.targetSeconds)} s${p.daysUntilCompetition >= 0 ? ` · noch ${p.daysUntilCompetition} Tage` : ''}</div></div>
        <div class="li-value">${p.targetAchieved ? html`<span class="badge good">erreicht</span>` : isNum(p.secondsToTarget) ? html`<span class="small">${fmt(p.secondsToTarget, 2)} s fehlen</span>` : ''}</div></a></li>`)}</ul>`
      : html`<p class="muted small">Noch kein Wettkampfziel gesetzt.</p>`}</section>
    <div class="chips" style="margin:4px 0 8px" role="group">${VIEWS.map(([k, l]) => html`<a class="chip" href="#/training/races?v=${k}" aria-pressed="${k === v}">${l}</a>`)}</div>
    ${body}`);
  const qf = view.querySelector('#q-form');
  qf?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const f = formValues(qf);
      if (!f.name.trim()) fail('Bitte die Meisterschaft benennen.', 'name');
      if (!f.event.trim()) fail('Bitte die Strecke angeben.', 'event');
      const q = newQualification({ name: f.name, event: f.event.replace(/\s+/g, ' ').trim(), course: f.course, seconds: readTime(f.time, { field: 'time', label: 'Pflichtzeit', required: true }), deadline: f.deadline ? readDate(f.deadline) : null });
      await repo.saveSetting('qualifications', [...quals, q]);
      toast('Qualifikationszeit gespeichert.');
    } catch (err) { showError(qf, err); }
  });
  view.querySelectorAll('[data-qdel]').forEach((b) => b.addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Qualifikationszeit löschen?', confirmLabel: 'Löschen', danger: true })) await repo.saveSetting('qualifications', quals.filter((q) => q.id !== b.dataset.qdel));
  }));
}

function contextCard(ctx) {
  if (!ctx.hasAny) return '';
  const d = (v, b, digits = 0) => (isNum(v) && isNum(b) ? ` (${v - b >= 0 ? '+' : '−'}${fmt(Math.abs(v - b), digits)} ggü. Normal)` : '');
  return html`<section class="section"><h2>${icon('heart')} Rahmen am Wettkampftag</h2>
    <ul class="plain small" style="list-style:none;padding:0;margin:0">
      ${isNum(ctx.recovery) ? html`<li>Recovery: <strong>${fmt(ctx.recovery)} %</strong></li>` : ''}
      ${isNum(ctx.hrv) ? html`<li>HRV: <strong>${fmt(ctx.hrv)} ms</strong>${d(ctx.hrv, ctx.hrvBaseline)}</li>` : ''}
      ${isNum(ctx.restingHeartRate) ? html`<li>Ruhepuls: <strong>${fmt(ctx.restingHeartRate)} bpm</strong>${d(ctx.restingHeartRate, ctx.rhrBaseline)}</li>` : ''}
      ${isNum(ctx.sleep) ? html`<li>Schlaf: <strong>${fmt(ctx.sleep, 1)} h</strong>${isNum(ctx.sleepNeed) ? ` von ${fmt(ctx.sleepNeed, 1)} h Bedarf` : ''}</li>` : ''}
      ${isNum(ctx.loadRatio) ? html`<li>Belastung 7 : 28 Tage: <strong>${fmt(ctx.loadRatio, 2)}</strong> ${ctx.loadRatio < 0.8 ? '(frisch / getapert)' : ctx.loadRatio > 1.3 ? '(viel Belastung vorher)' : ''}</li>` : ''}
      ${ctx.phase ? html`<li>Trainingsphase laut Plan: <strong>${ctx.phase}</strong></li>` : ''}
      ${ctx.checkIn ? html`<li>Check-in: Müdigkeit ${ctx.checkIn.fatigue}/10 · Motivation ${ctx.checkIn.motivation}/10</li>` : ''}
    </ul><p class="note">Automatisch aus WHOOP, Plan und Check-in übernommen.</p></section>`;
}

export function renderRaceEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('races', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/races' })}<div class="card">Ergebnis nicht gefunden.</div>`); return; }
  const profile = repo.profile();
  const pref = profile.preferredPoolMeters === 50 ? '50m' : '25m';
  const last = repo.data.races.slice().sort((a, b) => toDate(b.date) - toDate(a.date))[0];
  const r = existing ? structuredClone(existing) : { id: null, event: profile.primaryEvent || '50 m Freistil', course: last?.course || pref, resultType: 'official', timeSeconds: null, date: iso(new Date()), competition: last && toDate(last.date) > new Date(Date.now() - 3 * 864e5) ? last.competition : '', location: last && toDate(last.date) > new Date(Date.now() - 3 * 864e5) ? last.location || '' : '', round: '', place: null, splitsSeconds: [], reactionSeconds: null, conditions: '', taperState: '' };
  const pe = parseEvent(r.event);
  const custom = !pe.distance || !pe.stroke || !RACE_DISTANCES.includes(pe.distance) || pe.relay;
  const ctx = raceDayContext(repo.snapshot(), r.date);
  if (!existing && !r.taperState && ctx.suggestedTaper) r.taperState = ctx.suggestedTaper;
  const ann = existing ? annotateResults(repo.data.races).get(existing.id) : null;
  const h = existing ? halves(existing) : null;
  const splits = existing ? analyseSplits(existing) : null;
  view.innerHTML = String(html`
    ${topbar(existing ? `${r.event} · ${t(r.timeSeconds)} s` : 'Zeit erfassen', { back: backTo(params, '#/training/races') })}
    ${existing && (ann?.isPB || ann?.isSB || h) ? html`<section class="section"><div class="stat-strip" style="pointer-events:none">
      ${ann ? html`<span><b>${ann.isPB ? 'PB' : ann.isSB ? 'SB' : ann.previousPB ? signed(ann.vsPreviousPB) : '1. Rennen'}</b><small>${ann.isPB && ann.improvementPct ? `${fmt(ann.improvementPct, 1)} % schneller` : ann.isPB ? 'Bestzeit' : ann.isSB ? 'Saisonbestzeit' : 'zur Bestzeit davor'}</small></span>` : ''}
      ${h ? html`<span><b>${t(h.first)}</b><small>1. Hälfte</small></span><span><b>${t(h.second)}</b><small>2. Hälfte</small></span><span><b>${signed(h.diff)}</b><small>${fmt(h.diffPct, 1)} % Abfall</small></span>` : ''}
    </div></section>` : ''}
    <form class="card form" id="race-form" novalidate>
      <div class="field-row">${select({ label: 'Strecke', name: 'distance', value: custom ? 'custom' : String(pe.distance), options: [...RACE_DISTANCES.map((d) => [String(d), `${d} m`]), ['custom', 'andere / Staffel']] })}${select({ label: 'Lage', name: 'stroke', value: pe.stroke || 'freestyle', options: Object.entries(RACE_STROKES) })}</div>
      <div id="custom-event" ${custom ? '' : 'hidden'}>${input({ label: 'Bezeichnung', name: 'event', value: custom ? r.event : '', placeholder: 'z. B. 30 m Freistil oder 4×50 m Freistil Staffel' })}</div>
      <div class="field-row">${select({ label: 'Becken', name: 'course', value: r.course, options: Object.entries(COURSES) })}${select({ label: 'Art', name: 'resultType', value: r.resultType, options: Object.entries(RESULT_TYPES) })}</div>
      <div class="field-row">${input({ label: 'Endzeit', name: 'time', value: isNum(r.timeSeconds) ? fmtSwimTime(r.timeSeconds) : '', required: true, placeholder: '23,48 oder 1:02,15', inputmode: 'decimal' })}${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(r.date), required: true })}</div>
      ${input({ label: 'Wettkampf', name: 'competition', value: r.competition || '', placeholder: 'z. B. Bezirksmeisterschaften' })}
      <div class="field-row">${input({ label: 'Ort', name: 'location', value: r.location || '' })}${select({ label: 'Lauf', name: 'round', value: r.round || '', options: [['', '—'], ...RACE_ROUNDS.map((x) => [x, x])] })}</div>
      ${input({ label: 'Zwischenzeiten', name: 'splits', value: (r.splitsSeconds || []).map(fmtSwimTime).join('; '), hint: 'Zeiten je Teilstrecke (z. B. 25-m- oder 50-m-Splits) mit Semikolon trennen. Eine einzelne Zeit gilt als Durchgangszeit zur Hälfte.', inputmode: 'decimal' })}
      ${checkbox({ label: 'Das sind Durchgangszeiten (laufende Uhr) – in Teilzeiten umrechnen', name: 'cumulative', checked: false })}
      <div class="field-row">${input({ label: 'Reaktionszeit (s)', name: 'reaction', value: isNum(r.reactionSeconds) ? fmt(r.reactionSeconds, 2) : '', type: 'decimal' })}${input({ label: 'Platz', name: 'place', value: isNum(r.place) ? String(r.place) : '', type: 'integer' })}</div>
      ${select({ label: 'Taper', name: 'taperState', value: TAPER_STATES[r.taperState] ? r.taperState : '', options: [['', 'unbekannt'], ...Object.entries(TAPER_STATES)], hint: ctx.phase ? `Laut Plan: ${ctx.phase}` : '' })}
      ${textarea({ label: 'Bedingungen', name: 'conditions', value: r.conditions || '', placeholder: 'z. B. Wassertemperatur, Bahn, Zeitplan, Anreise, Gefühl' })}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>
    ${splits && splits.splits.length > 1 ? html`<section class="section"><h2>Splits</h2><div class="metrics">${metric('Ø Split', t(splits.averageSplitSeconds), { unit: 's' })}${metric('Schnellster', t(splits.fastestSplitSeconds), { unit: 's' })}${metric('Langsamster', t(splits.slowestSplitSeconds), { unit: 's' })}${metric('Letzter − erster', fmt(splits.lastMinusFirstSplitSeconds, 2), { unit: 's' })}</div>
      ${Math.abs(splits.splits.reduce((a, s) => a + s.seconds, 0) - r.timeSeconds) > 0.05 ? html`<p class="note">Die Summe der Zwischenzeiten (${t(splits.splits.reduce((a, s) => a + s.seconds, 0))} s) weicht von der Endzeit ab – evtl. fehlt ein Split oder es sind Durchgangszeiten.</p>` : ''}</section>` : ''}
    ${existing ? contextCard(ctx) : ''}`);
  const form = view.querySelector('#race-form');
  form.distance.addEventListener('change', () => { view.querySelector('#custom-event').hidden = form.distance.value !== 'custom'; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const event = v.distance === 'custom' ? v.event.replace(/\s+/g, ' ').trim() : eventName(Number(v.distance), v.stroke);
      if (!event) fail('Bitte die Strecke angeben.', 'event');
      let splitsSeconds = readTimes(v.splits, { field: 'splits', label: 'Zwischenzeiten' });
      if (v.cumulative && splitsSeconds.length) { const laps = lapsFromCumulative(splitsSeconds); if (!laps) fail('Durchgangszeiten müssen aufsteigend sein.', 'splits'); splitsSeconds = laps; }
      const record = { ...r, id: r.id || undefined, event, course: v.course, resultType: v.resultType,
        timeSeconds: readTime(v.time, { field: 'time', label: 'Endzeit', required: true }), date: iso(readDate(v.date, '12:00')),
        competition: v.competition.trim() || null, location: v.location.trim(), round: v.round, place: readNumber(v.place, { field: 'place', label: 'Platz', integer: true, min: 1, max: 999 }),
        splitsSeconds, reactionSeconds: readNumber(v.reaction, { field: 'reaction', label: 'Reaktionszeit', min: 0.01, max: 2.99 }), taperState: v.taperState, conditions: v.conditions };
      await repo.save('races', record);
      const a = annotateResults(repo.data.races).get(repo.data.races.find((x) => x.date === record.date && x.event === record.event && x.timeSeconds === record.timeSeconds)?.id);
      toast(a?.isPB ? `Neue Bestzeit! ${a.improvementPct ? `${fmt(a.improvementPct, 1)} % schneller.` : ''}` : a?.isSB ? 'Neue Saisonbestzeit!' : 'Ergebnis gespeichert.');
      location.hash = backTo(params, '#/training/races?v=comp');
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'races', id: r.id, what: 'Ergebnis', back: '#/training/races' });
  return { keep: true };
}

const EVENT_SUGGESTIONS = RACE_DISTANCES.flatMap((d) => Object.keys(RACE_STROKES).map((s) => eventName(d, s)));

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
