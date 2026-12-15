// Swim session editor with individual repetitions (target/actual times, rest, splits, completion).
import { html, icon, topbar, toast, metric, $$ } from '../dom.js';
import { input, select, textarea, checkbox, formValues, showError, readNumber, readTime, readTimes, readDate, fail, RPE_OPTIONS } from '../forms.js';
import { sessionMinutes } from '../../core/dataPoints.js';
import { fmt, fmtSwimTime, isNum, mean, uuid } from '../../core/util.js';
import { toDateInput, iso, formatWeekdayDate, dayKey } from '../../core/dates.js';
import { STROKES, INTENSITIES, INTENSITY_ORDER, START_TYPES, makeSwimRep, makeSwimStart } from '../../core/model.js';
import { bindDelete, backTo, activityCard } from './shared.js';
import { activityFor } from '../../core/import/whoop.js';

const strokeOpts = Object.entries(STROKES);
const intensityOpts = INTENSITY_ORDER.map((k) => [k, INTENSITIES[k]]);
const scaleOpts = [['', '–'], ...Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)])];

function timeText(v) { return isNum(v) ? fmtSwimTime(v) : ''; }

function repCard(r, i) {
  return html`<div class="subcard" data-rep="${r.id}" data-skip>
    <div class="subcard-head"><span>Wiederholung ${i + 1}</span><span class="row">
      <button type="button" class="icon-btn" data-act="dup" aria-label="Wiederholung ${i + 1} duplizieren">${icon('copy')}</button>
      <button type="button" class="icon-btn" data-act="del" aria-label="Wiederholung ${i + 1} entfernen">${icon('trash')}</button></span></div>
    <div class="form">
      <div class="field-row three">
        ${input({ label: 'Distanz (m)', name: 'distanceMeters', value: r.distanceMeters, type: 'integer', required: true })}
        ${select({ label: 'Lage', name: 'stroke', value: r.stroke, options: strokeOpts })}
        ${select({ label: 'Intensität', name: 'intensity', value: r.intensity, options: intensityOpts })}
      </div>
      <div class="field-row three">
        ${input({ label: 'Zielzeit', name: 'targetSeconds', value: timeText(r.targetSeconds), placeholder: '0:32,00', inputmode: 'decimal' })}
        ${input({ label: 'Ist-Zeit', name: 'actualSeconds', value: timeText(r.actualSeconds), placeholder: '0:31,80', inputmode: 'decimal' })}
        ${input({ label: 'Pause (s)', name: 'restSeconds', value: r.restSeconds, type: 'integer', required: true })}
      </div>
      <div class="field-row">
        ${input({ label: 'Zwischenzeiten', name: 'splitsSeconds', value: (r.splitsSeconds || []).map(fmtSwimTime).join('; '), placeholder: '14,9; 16,1', hint: 'Mit Semikolon oder Leerzeichen trennen.', inputmode: 'decimal' })}
        ${input({ label: 'Zugfrequenz (Züge/min)', name: 'strokeRate', value: r.strokeRate ?? '', type: 'decimal' })}
      </div>
      ${input({ label: 'Notiz', name: 'notes', value: r.notes || '' })}
      ${checkbox({ label: 'Absolviert', name: 'completed', checked: r.completed })}
    </div></div>`;
}

const startTypeOpts = Object.entries(START_TYPES);
const startStrokeOpts = Object.entries(STROKES).filter(([k]) => k !== 'kick' && k !== 'individualMedley');
const numText = (v) => (isNum(v) ? String(v).replace('.', ',') : '');

function startCard(st, i) {
  return html`<div class="subcard" data-start="${st.id}" data-skip>
    <div class="subcard-head"><span>Start ${i + 1}</span><span class="row">
      <button type="button" class="icon-btn" data-sact="dup" aria-label="Start ${i + 1} duplizieren">${icon('copy')}</button>
      <button type="button" class="icon-btn" data-sact="del" aria-label="Start ${i + 1} entfernen">${icon('trash')}</button></span></div>
    <div class="form">
      <div class="field-row">${select({ label: 'Startart', name: 'type', value: st.type, options: startTypeOpts })}${select({ label: 'Lage', name: 'stroke', value: st.stroke, options: startStrokeOpts })}</div>
      <div class="field-row three">
        ${input({ label: 'Zeit 15 m (s)', name: 'time15Seconds', value: timeText(st.time15Seconds), placeholder: '6,85', inputmode: 'decimal', optional: false })}
        ${input({ label: 'Auftauchen (m)', name: 'breakoutMeters', value: numText(st.breakoutMeters), placeholder: '11', inputmode: 'decimal', optional: false })}
        ${input({ label: 'Delfinkicks', name: 'dolphinKicks', value: st.dolphinKicks ?? '', placeholder: '5', inputmode: 'numeric', optional: false })}
      </div>
      <div class="field-row">${input({ label: 'Reaktion (s)', name: 'reactionSeconds', value: numText(st.reactionSeconds), placeholder: 'optional', inputmode: 'decimal', optional: false })}${input({ label: 'Notiz', name: 'notes', value: st.notes || '', placeholder: 'z. B. Eintauchen zu flach', optional: false })}</div>
    </div></div>`;
}

export function renderSwimEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('swims', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/swim' })}<div class="card">Diese Einheit existiert nicht (mehr).</div>`); return; }
  const profile = repo.profile();
  const isPlanned = existing ? Boolean(existing.planned) : params.query.planned === '1';
  const fromWhoop = !existing && params.query.whoop ? repo.get('activities', params.query.whoop) : null;
  // The planned swim of that day (from ?plan=<sessionId>, else the first scheduled swim on the WHOOP day) – for title and meters.
  const planHit = existing ? null : (() => {
    for (const p of repo.data.plans || []) {
      const hit = params.query.plan ? (p.sessions || []).find((x) => x.id === params.query.plan)
        : fromWhoop ? (p.sessions || []).find((x) => x.kind === 'swimming' && x.status === 'scheduled' && dayKey(x.date) === dayKey(fromWhoop.start)) : null;
      if (hit) return { plan: p, session: hit };
    }
    return null;
  })();
  const s = existing ? structuredClone(existing) : {
    id: null, date: iso(fromWhoop ? fromWhoop.start : planHit ? planHit.session.date : new Date()), courseMeters: profile.preferredPoolMeters || 25, title: planHit?.session.title || (fromWhoop ? 'Schwimmen' : ''), planned: isPlanned, reps: [], notes: '', rpe: null, perceivedFatigue: null, technique: ''
  };
  const planMeters = planHit?.session.plannedMeters || 0;
  let reps = s.reps.map((r) => makeSwimRep(r));
  let starts = (s.starts || []).map((x) => makeSwimStart(x));
  const d = new Date(s.date);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  const whoopMin = sessionMinutes({ date: s.date, durationMinutes: null }, 'swim', repo.data.activities);
  view.innerHTML = String(html`
    ${topbar(existing ? s.title : isPlanned ? 'Geplante Einheit' : 'Schwimmeinheit erfassen', { back: backTo(params, '#/training/swim' + (isPlanned ? '?planned=1' : '')) })}
    ${existing ? html`<p class="muted small" style="margin-top:-8px">${formatWeekdayDate(s.date)}</p>${s.planned ? '' : activityCard(activityFor(s, 'swim', repo.data.activities))}` : ''}
    ${fromWhoop ? html`<div class="banner-strip">${icon('heart')}<div class="grow small">Details zur WHOOP-Einheit vom ${formatWeekdayDate(fromWhoop.start)} nachtragen. Puls und Zonen hängen automatisch dran und zählen auch ohne Eintrag. Die Meter kennt WHOOP nicht – die zählen erst, wenn du sie hier einträgst.</div></div>` : ''}
    <form class="form" id="swim-form" novalidate>
      ${!existing && !isPlanned ? html`<div class="card form total-meters"><h2 style="margin:0">Meter</h2>${input({ label: 'Geschwommene Meter gesamt', name: 'totalMeters', value: '', type: 'integer', placeholder: planMeters ? `geplant: ${fmt(planMeters)}` : 'z. B. 3000', hint: 'Reicht allein – Einzelwiederholungen weiter unten sind optional.' })}
        ${planMeters ? html`<button type="button" class="btn" id="as-planned">${icon('check')}Wie geplant: ${fmt(planMeters)} m</button>` : ''}</div>` : ''}
      <div class="card form">
        ${input({ label: 'Titel', name: 'title', value: s.title, required: true, placeholder: 'z. B. Sprint-Set 50 m' })}
        <div class="field-row">${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(s.date), required: true })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: time, required: true })}</div>
        ${select({ label: 'Becken', name: 'courseMeters', value: s.courseMeters, options: [['25', '25-m-Becken'], ['50', '50-m-Becken']] })}
        ${checkbox({ label: 'Geplante Einheit', name: 'planned', checked: s.planned, hint: 'Geplante Einheiten zählen nicht als absolviertes Training und dürfen keine absolvierten Wiederholungen enthalten.' })}
        <div class="field-row">${select({ label: 'Anstrengung (1–10)', name: 'rpe', value: s.rpe ?? '', options: RPE_OPTIONS })}${input({ label: 'Dauer (min)', name: 'durationMinutes', value: s.durationMinutes ? String(s.durationMinutes) : '', type: 'integer', placeholder: whoopMin ? `WHOOP: ${whoopMin}` : 'optional' })}</div>
        <div class="field-row">${select({ label: 'Ermüdung danach', name: 'perceivedFatigue', value: s.perceivedFatigue ?? '', options: scaleOpts })}${input({ label: 'Sprintmeter', name: 'sprintMeters', value: isNum(s.sprintMeters) ? String(s.sprintMeters) : '', type: 'integer', placeholder: 'z. B. 400', hint: 'Summe aller Sprints. Reicht allein, z. B. beim Trainertermin.' })}</div>
        <p class="note">Anstrengung der ganzen Einheit, etwa 30 min danach. Anstrengung × Dauer ergibt die Trainingslast (Session-RPE). Ohne Dauer nimmt die App die passende WHOOP-Aufzeichnung.</p>
        ${textarea({ label: 'Technik-Notiz', name: 'technique', value: s.technique || '' })}
        ${textarea({ label: 'Notizen', name: 'notes', value: s.notes || '' })}
      </div>

      <div class="card">
        <div class="card-head"><h2>Wiederholungen</h2><span class="badge" id="rep-count"></span></div>
        <div class="metrics" id="swim-summary" style="margin-bottom:12px"></div>
        <div class="stack" id="reps"></div>
        <div class="subcard" style="margin-top:12px" data-skip>
          <div class="subcard-head">Serie hinzufügen</div>
          <div class="form">
            <div class="field-row three">
              ${input({ label: 'Anzahl', name: 'bCount', value: 4, type: 'integer', required: true })}
              ${input({ label: 'Distanz (m)', name: 'bDist', value: 50, type: 'integer', required: true })}
              ${input({ label: 'Pause (s)', name: 'bRest', value: 30, type: 'integer', required: true })}
            </div>
            <div class="field-row three">
              ${select({ label: 'Lage', name: 'bStroke', value: 'freestyle', options: strokeOpts })}
              ${select({ label: 'Intensität', name: 'bInt', value: 'aerobic1', options: intensityOpts })}
              ${input({ label: 'Zielzeit', name: 'bTarget', placeholder: '0:32,00', inputmode: 'decimal' })}
            </div>
            ${checkbox({ label: 'Als absolviert markieren', name: 'bDone', checked: !s.planned })}
            <button type="button" class="btn" id="add-block">${icon('plus')}Serie hinzufügen</button>
          </div>
        </div>
      </div>

      <div class="card" id="starts-card" ${s.planned ? html`hidden` : ''}>
        <div class="card-head"><h2>${icon('swim')} Startsprünge</h2><span class="badge" id="start-count"></span></div>
        <p class="muted small" style="margin:0 0 10px">Zeit bis 15 m = vom Startsignal, bis der Kopf die 15-m-Marke passiert (Stoppuhr oder Video). Alles außer Startart und Lage ist optional.</p>
        <div class="stack" id="starts"></div>
        <div class="btn-row" style="margin-top:10px"><button type="button" class="btn" id="add-start">${icon('plus')}Start hinzufügen</button></div>
      </div>

      <div class="sticky-actions btn-row">
        <button class="btn primary grow" type="submit">${icon('check')}Speichern</button>
        ${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}
      </div>
    </form>
    ${fromWhoop ? activityCard(fromWhoop) : ''}`);

  const form = view.querySelector('#swim-form');
  view.querySelector('#as-planned')?.addEventListener('click', () => { const f = form.querySelector('[name="totalMeters"]'); f.value = String(planMeters); f.dispatchEvent(new Event('input', { bubbles: true })); });
  const repsEl = view.querySelector('#reps');

  const readReps = (strict) => $$('[data-rep]', repsEl).map((card, i) => {
    const v = {};
    for (const el of card.querySelectorAll('[name]')) v[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
    const n = i + 1;
    const base = reps.find((r) => r.id === card.dataset.rep) || makeSwimRep();
    if (!strict) {
      const num = (x) => { const t = Number(String(x).replace(',', '.')); return Number.isFinite(t) ? t : null; };
      return { ...base, distanceMeters: num(v.distanceMeters) ?? 0, stroke: v.stroke, intensity: v.intensity, targetSeconds: readTimeSafe(v.targetSeconds), actualSeconds: readTimeSafe(v.actualSeconds), restSeconds: num(v.restSeconds) ?? 0, splitsText: v.splitsSeconds, strokeRate: num(v.strokeRate), notes: v.notes, completed: v.completed };
    }
    return {
      ...base,
      distanceMeters: readNumber(v.distanceMeters, { field: 'distanceMeters', label: `Wdh. ${n} Distanz`, integer: true, required: true, min: 1 }),
      stroke: v.stroke, intensity: v.intensity,
      targetSeconds: readTime(v.targetSeconds, { field: 'targetSeconds', label: `Wdh. ${n} Zielzeit` }),
      actualSeconds: readTime(v.actualSeconds, { field: 'actualSeconds', label: `Wdh. ${n} Ist-Zeit` }),
      restSeconds: readNumber(v.restSeconds || '0', { field: 'restSeconds', label: `Wdh. ${n} Pause`, integer: true, min: 0 }),
      splitsSeconds: readTimes(v.splitsSeconds, { field: 'splitsSeconds', label: `Wdh. ${n} Zwischenzeiten` }),
      strokeRate: readNumber(v.strokeRate, { field: 'strokeRate', label: `Wdh. ${n} Zugfrequenz`, min: 1, max: 200 }),
      notes: v.notes, completed: v.completed
    };
  });

  const startsEl = view.querySelector('#starts');
  const readStarts = (strict) => $$('[data-start]', startsEl).map((card, i) => {
    const v = {};
    for (const el of card.querySelectorAll('[name]')) v[el.name] = el.value.trim();
    const n = i + 1;
    const base = starts.find((x) => x.id === card.dataset.start) || makeSwimStart();
    if (!strict) {
      const num = (x) => { const t = Number(String(x).replace(',', '.')); return String(x).trim() && Number.isFinite(t) ? t : null; };
      return { ...base, type: v.type, stroke: v.stroke, time15Seconds: readTimeSafe(v.time15Seconds), breakoutMeters: num(v.breakoutMeters), dolphinKicks: num(v.dolphinKicks), reactionSeconds: num(v.reactionSeconds), notes: v.notes };
    }
    return {
      ...base, type: v.type, stroke: v.stroke,
      time15Seconds: readTime(v.time15Seconds, { field: 'time15Seconds', label: `Start ${n} Zeit 15 m` }),
      breakoutMeters: readNumber(v.breakoutMeters, { field: 'breakoutMeters', label: `Start ${n} Auftauchen`, min: 0, max: 15 }),
      dolphinKicks: readNumber(v.dolphinKicks, { field: 'dolphinKicks', label: `Start ${n} Delfinkicks`, integer: true, min: 0, max: 30 }),
      reactionSeconds: readNumber(v.reactionSeconds, { field: 'reactionSeconds', label: `Start ${n} Reaktion`, min: 0.01, max: 2 }),
      notes: v.notes
    };
  });
  function drawStarts() {
    startsEl.innerHTML = starts.length ? String(html`${starts.map((x, i) => startCard(x, i))}`) : '<p class="muted small" style="margin:0">Noch keine Starts in dieser Einheit.</p>';
    view.querySelector('#start-count').textContent = `${starts.length} ${starts.length === 1 ? 'Start' : 'Starts'}`;
  }
  view.querySelector('#add-start').addEventListener('click', () => {
    starts = readStarts(false);
    const last = starts.at(-1);
    starts.push(makeSwimStart({ type: last?.type, stroke: last?.stroke }));
    drawStarts();
    startsEl.querySelector('[data-start]:last-child input[name="time15Seconds"]')?.focus();
  });
  startsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sact]');
    if (!btn) return;
    starts = readStarts(false);
    const idx = starts.findIndex((x) => x.id === btn.closest('[data-start]').dataset.start);
    if (btn.dataset.sact === 'del') starts.splice(idx, 1);
    else starts.splice(idx + 1, 0, makeSwimStart({ type: starts[idx].type, stroke: starts[idx].stroke }));
    drawStarts();
  });

  function readTimeSafe(t) { try { return readTime(t, { field: 'x', label: 'x' }); } catch { return null; } }

  function snapshotReps() {
    // Keep typed values when re-rendering the list (lenient parse, splits as text).
    reps = readReps(false).map((r) => ({ ...r, splitsSeconds: String(r.splitsText || '').split(/[;\s]+/).filter(Boolean).map(readTimeSafe).filter(isNum) }));
  }

  function drawReps() {
    repsEl.innerHTML = String(html`${reps.map((r, i) => repCard(r, i))}`);
    if (!reps.length) repsEl.innerHTML = '<p class="muted small">Noch keine Wiederholungen. Füge unten eine Serie hinzu.</p>';
    summary();
  }

  function summary() {
    const cur = $$('[data-rep]', repsEl).length ? readReps(false) : [];
    const planned = cur.reduce((a, r) => a + (r.distanceMeters || 0), 0);
    const done = cur.filter((r) => r.completed).reduce((a, r) => a + (r.distanceMeters || 0), 0);
    const timed = cur.filter((r) => r.completed && isNum(r.actualSeconds) && r.distanceMeters > 0);
    const pace = mean(timed.filter((r) => r.stroke === 'freestyle').map((r) => (r.actualSeconds / r.distanceMeters) * 100));
    view.querySelector('#rep-count').textContent = `${cur.length} Wdh.`;
    view.querySelector('#swim-summary').innerHTML = String(html`${metric('Geplant', fmt(planned), { unit: 'm' })}${metric('Absolviert', fmt(done), { unit: 'm' })}${metric('Getimt', fmt(timed.length))}${metric('Ø Kraul', pace === null ? '—' : fmtSwimTime(pace), { unit: 's/100 m' })}`);
  }

  repsEl.addEventListener('input', summary);
  repsEl.addEventListener('change', summary);
  repsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    snapshotReps();
    const id = btn.closest('[data-rep]').dataset.rep;
    const idx = reps.findIndex((r) => r.id === id);
    if (btn.dataset.act === 'del') reps.splice(idx, 1);
    else reps.splice(idx + 1, 0, { ...structuredClone(reps[idx]), id: uuid(), actualSeconds: null, splitsSeconds: [] });
    drawReps();
  });

  view.querySelector('#add-block').addEventListener('click', () => {
    const v = formValues(form);
    try {
      const count = readNumber(form.bCount.value, { field: 'bCount', label: 'Anzahl', integer: true, required: true, min: 1, max: 100 });
      const dist = readNumber(form.bDist.value, { field: 'bDist', label: 'Distanz', integer: true, required: true, min: 1 });
      const rest = readNumber(form.bRest.value || '0', { field: 'bRest', label: 'Pause', integer: true, min: 0 });
      const target = readTime(form.bTarget.value, { field: 'bTarget', label: 'Zielzeit' });
      if (form.planned.checked && form.bDone.checked) fail('Geplante Einheiten können keine absolvierten Wiederholungen enthalten.', 'bDone');
      snapshotReps();
      for (let i = 0; i < count; i++) reps.push(makeSwimRep({ distanceMeters: dist, stroke: form.bStroke.value, intensity: form.bInt.value, targetSeconds: target, restSeconds: rest, completed: form.bDone.checked }));
      form.querySelector('.form-error')?.remove();
      drawReps();
      void v;
    } catch (e) { showError(form, e); }
  });

  form.planned.addEventListener('change', () => { form.bDone.checked = !form.planned.checked; view.querySelector('#starts-card').hidden = form.planned.checked; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const record = {
        ...s,
        id: s.id || undefined,
        title: v.title,
        date: iso(readDate(v.date, v.time)),
        courseMeters: Number(v.courseMeters),
        planned: v.planned,
        rpe: v.rpe ? Number(v.rpe) : null,
        durationMinutes: readNumber(v.durationMinutes, { field: 'durationMinutes', label: 'Dauer', integer: true, min: 1, max: 600 }),
        perceivedFatigue: v.perceivedFatigue ? Number(v.perceivedFatigue) : null,
        sprintMeters: v.planned ? null : readNumber(v.sprintMeters, { field: 'sprintMeters', label: 'Sprintmeter', integer: true, min: 0, max: 10000 }),
        technique: v.technique, notes: v.notes,
        reps: readReps(true).map(({ splitsText, ...r }) => r),
        starts: v.planned ? [] : readStarts(true)
      };
      const total = v.totalMeters !== undefined ? readNumber(v.totalMeters, { field: 'totalMeters', label: 'Meter gesamt', integer: true, min: 1, max: 10000 }) : null;
      if (total && !record.reps.length) record.reps = [makeSwimRep({ distanceMeters: total, completed: !record.planned, notes: 'Gesamtumfang (ohne Einzelwiederholungen)' })];
      if (!record.reps.length && !record.starts.length && !(record.sprintMeters > 0)) fail('Bitte die Meter gesamt, Sprintmeter, mindestens eine Wiederholung oder einen Startsprung erfassen.', total === null && v.totalMeters !== undefined ? 'totalMeters' : 'bCount');
      const saved = await repo.save('swims', record);
      // The planned session of that day counts as done.
      if (planHit && !record.planned && planHit.session.status === 'scheduled' && dayKey(record.date) === dayKey(planHit.session.date)) {
        const p = repo.get('plans', planHit.plan.id);
        if (p) await repo.save('plans', { ...p, sessions: p.sessions.map((x) => (x.id === planHit.session.id ? { ...x, status: 'completed' } : x)) });
      }
      toast('Schwimmeinheit gespeichert.');
      location.hash = backTo(params, `#/training/swim${saved.planned ? '?planned=1' : ''}`);
    } catch (err) { showError(form, err); }
  });

  bindDelete(view, '#delete', { repo, collection: 'swims', id: s.id, what: 'Schwimmeinheit', back: '#/training/swim' });
  drawReps();
  drawStarts();
  return { keep: true };
}
