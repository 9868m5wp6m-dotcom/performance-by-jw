// Gym routines: templates for live strength training, grouped by program (e.g. "PPL": Push, Pull, Beine).
import { html, icon, topbar, toast, confirmDialog } from '../dom.js';
import { fmt, uuid } from '../../core/util.js';
import { formatDate, iso } from '../../core/dates.js';
import { SET_TYPES } from '../../core/model.js';
import { routinePrograms, routineExercisesFromWorkout, sessionFromRoutine, REST_CHOICES, formatClock } from '../../core/live.js';
import { pickExercise, loadSession } from './live.js';

const kg = (v) => (v === null || v === undefined ? '' : fmt(v, Number.isInteger(v) ? 0 : 1).replace(/\./g, ''));
const num = (v) => {
  const t = String(v ?? '').replace(',', '.').trim();
  const n = Number(t);
  return t === '' || !Number.isFinite(n) ? null : n;
};

/** Routines card for the Kraft page: programs with their routines, "next" marker and start buttons. */
export function routinesSection(repo) {
  const programs = routinePrograms(repo.data.routines, repo.data.strength);
  return html`<div class="card"><div class="card-head"><h2>${icon('list')} Routinen</h2><span class="row"><a class="btn small" href="#/training/routines/ai">${icon('sparkle')}Mit KI</a><a class="btn small" href="#/training/routines/new">${icon('plus')}Neu</a></span></div>
    ${programs.length ? programs.map((p) => html`${programs.length > 1 || p.name !== 'Ohne Programm' ? html`<h3>${p.name}</h3>` : ''}
      <ul class="list">${p.routines.map((r) => html`<li><div class="list-item"><a class="li-main" href="#/training/routines/${r.id}"><div class="li-title">${r.name}${r.id === p.nextID ? html` <span class="badge good">als Nächstes</span>` : ''}</div>
        <div class="li-sub">${r.exercises.map((e) => e.name).join(' · ')}</div><div class="li-sub">${r.exercises.reduce((a, e) => a + e.sets.length, 0)} Sätze${r.lastDoneAt ? ` · zuletzt ${formatDate(r.lastDoneAt)}` : ' · noch nie gemacht'}</div></a>
        <button class="btn small primary" data-start-routine="${r.id}">Start</button></div></li>`)}</ul>`)
      : html`<p class="muted small" style="margin:0">Lege dein Trainingsprogramm als Routinen an (z. B. Programm „Push/Pull/Beine“ mit den Routinen „Push“, „Pull“, „Beine“) – selbst oder mit einer KI. Dann startest du mit einem Tipp.</p>`}
  </div>`;
}

export function bindRoutineStarts(view, repo) {
  for (const b of view.querySelectorAll('[data-start-routine]')) b.addEventListener('click', async () => {
    if (loadSession(repo) && !(await confirmDialog({ title: 'Es läuft schon ein Training', body: 'Das laufende Training wird verworfen und die Routine neu gestartet.', confirmLabel: 'Trotzdem starten', danger: true }))) return;
    localStorage.setItem(`pbjw-live-${repo.mode}`, JSON.stringify(sessionFromRoutine(repo.get('routines', b.dataset.startRoutine))));
    location.hash = '#/live';
  });
}

export function renderRoutineEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('routines', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/strength' })}<div class="card">Diese Routine gibt es nicht (mehr).</div>`); return; }
  const fromWorkout = params.query?.workout ? repo.get('strength', params.query.workout) : null;
  const r = existing ? structuredClone(existing) : {
    id: null, name: fromWorkout?.trainingDay || '', program: fromWorkout?.programName || '', restSeconds: 120, notes: '',
    exercises: fromWorkout ? routineExercisesFromWorkout(fromWorkout) : [], order: repo.data.routines.length
  };
  const programs = [...new Set(repo.data.routines.map((x) => (x.program || '').trim()).filter(Boolean))];
  const workouts = repo.data.strength.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 15);

  view.innerHTML = String(html`
    ${topbar(existing ? r.name : 'Neue Routine', { back: '#/training/strength' })}
    <datalist id="program-list">${programs.map((p) => html`<option value="${p}"></option>`)}</datalist>
    <div class="card form">
      <div class="field"><label for="rt-name">Name der Routine</label><input class="input" id="rt-name" value="${r.name}" placeholder="z. B. Push, Tag A, Oberkörper" autocomplete="off"></div>
      <div class="field"><label for="rt-program">Programm <span class="muted tiny">(optional)</span></label><input class="input" id="rt-program" list="program-list" value="${r.program || ''}" placeholder="z. B. Push/Pull/Beine" autocomplete="off"></div>
      <div class="field"><label for="rt-rest">Standard-Pause nach jedem Satz</label><select class="input" id="rt-rest">${REST_CHOICES.map((s) => html`<option value="${s}" ${s === (r.restSeconds || 120) ? 'selected' : ''}>${formatClock(s)} min</option>`)}</select></div>
      ${!existing && workouts.length ? html`<div class="field"><label for="rt-from">Aus einem Training übernehmen <span class="muted tiny">(optional)</span></label><select class="input" id="rt-from"><option value="">–</option>${workouts.map((w) => html`<option value="${w.id}" ${fromWorkout?.id === w.id ? 'selected' : ''}>${w.trainingDay} · ${formatDate(w.date)}</option>`)}</select></div>` : ''}
    </div>
    <div id="rt-exercises"></div>
    <button class="btn block" id="rt-add">${icon('plus')}Übung hinzufügen</button>
    <div class="form-error" id="rt-error" role="alert" hidden></div>
    <div class="btn-row" style="margin-top:16px">
      <button class="btn primary" id="rt-save">${icon('check')}Routine speichern</button>
      ${existing ? html`<button class="btn" id="rt-start">${icon('strength')}Speichern & starten</button><button class="btn danger" id="rt-delete">${icon('trash')}Löschen</button>` : ''}
    </div>`);

  const box = view.querySelector('#rt-exercises');
  const draw = () => {
    box.innerHTML = String(html`${r.exercises.map((ex, ei) => html`<section class="card" data-ex="${ei}">
      <div class="card-head"><h2>${ex.name}</h2><span class="row">
        <button class="icon-btn" data-act="up" aria-label="${ex.name} nach oben" ${ei === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" data-act="down" aria-label="${ex.name} nach unten" ${ei === r.exercises.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-btn" data-act="remove" aria-label="${ex.name} entfernen">${icon('trash')}</button></span></div>
      <div class="field" style="margin-bottom:8px"><label>Pause nach jedem Satz</label><select class="input" data-f="restSeconds"><option value="">wie Standard</option>${[0, ...REST_CHOICES].map((sec) => html`<option value="${sec}" ${ex.restSeconds === sec ? 'selected' : ''}>${sec ? `${formatClock(sec)} min` : 'keine Pause'}</option>`)}</select></div>
      <div class="routine-grid routine-head"><span>Satz</span><span>kg</span><span>Wdh.</span><span></span></div>
      ${ex.sets.map((s, si) => { const t = s.type || 'working'; const n = ex.sets.slice(0, si + 1).filter((x) => (x.type || 'working') !== 'warmup').length; return html`<div class="routine-grid" data-set="${si}">
        <button type="button" class="set-no type-${t}" data-act="set-type" aria-label="Satz ${si + 1}: ${SET_TYPES[t].label} – tippen zum Wechseln (W, A, F)">${t === 'working' ? n : SET_TYPES[t].short}</button>
        <input class="input live-in" inputmode="decimal" data-f="weightKg" value="${kg(s.weightKg)}" placeholder="kg" aria-label="${ex.name} Satz ${si + 1} Gewicht">
        <input class="input live-in" inputmode="numeric" data-f="reps" value="${s.reps ?? ''}" placeholder="Wdh." aria-label="${ex.name} Satz ${si + 1} Wiederholungen">
        <button class="icon-btn" data-act="del-set" aria-label="Satz ${si + 1} entfernen" ${ex.sets.length < 2 ? 'disabled' : ''}>${icon('x')}</button>
      </div>`; })}
      <p class="note">Tipp auf die Satznummer wechselt zwischen <strong>W</strong> Aufwärmsatz, <strong>A</strong> Arbeitssatz und <strong>F</strong> bis Muskelversagen.</p>
      <button class="btn small" data-act="add-set" style="margin-top:8px">${icon('plus')}Satz</button>
    </section>`)}`);
    if (!r.exercises.length) box.innerHTML = String(html`<div class="card"><p class="muted small" style="margin:0">Füge die Übungen deiner Routine hinzu. Gewicht und Wiederholungen sind dein Ziel – im Training stehen sie als Vorschlag da. Leer lassen heißt: Werte vom letzten Mal.</p></div>`);
  };
  box.addEventListener('change', (e) => {
    if (e.target.dataset.f !== 'restSeconds') return;
    const ex = r.exercises[Number(e.target.closest('[data-ex]').dataset.ex)];
    ex.restSeconds = e.target.value === '' ? null : Number(e.target.value);
  });
  box.addEventListener('input', (e) => {
    const f = e.target.dataset.f; if (!f || f === 'restSeconds') return;
    const ex = r.exercises[Number(e.target.closest('[data-ex]').dataset.ex)];
    const s = ex.sets[Number(e.target.closest('[data-set]').dataset.set)];
    const v = num(e.target.value);
    s[f] = f === 'reps' && v !== null ? Math.round(v) : v;
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const ei = Number(b.closest('[data-ex]').dataset.ex); const ex = r.exercises[ei];
    const act = b.dataset.act;
    if (act === 'up' && ei > 0) r.exercises.splice(ei - 1, 0, ...r.exercises.splice(ei, 1));
    if (act === 'down' && ei < r.exercises.length - 1) r.exercises.splice(ei + 1, 0, ...r.exercises.splice(ei, 1));
    if (act === 'remove') r.exercises.splice(ei, 1);
    if (act === 'add-set') { const last = ex.sets[ex.sets.length - 1] || {}; ex.sets.push({ reps: last.reps ?? null, weightKg: last.weightKg ?? null, type: last.type === 'warmup' ? 'warmup' : 'working' }); }
    if (act === 'set-type') { const s = ex.sets[Number(b.closest('[data-set]').dataset.set)]; const order = ['warmup', 'working', 'failure']; s.type = order[(order.indexOf(s.type || 'working') + 1) % 3]; }
    if (act === 'del-set' && ex.sets.length > 1) ex.sets.splice(Number(b.closest('[data-set]').dataset.set), 1);
    draw();
  });
  view.querySelector('#rt-add').addEventListener('click', async () => {
    const name = await pickExercise(repo);
    if (!name) return;
    r.exercises.push({ name, sets: [{ reps: null, weightKg: null }, { reps: null, weightKg: null }, { reps: null, weightKg: null }] });
    draw();
    box.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  view.querySelector('#rt-from')?.addEventListener('change', (e) => {
    const w = repo.get('strength', e.target.value);
    if (!w) return;
    r.exercises = routineExercisesFromWorkout(w);
    const nameEl = view.querySelector('#rt-name');
    if (!nameEl.value.trim()) nameEl.value = w.trainingDay;
    draw();
  });

  const save = async () => {
    const err = view.querySelector('#rt-error');
    err.hidden = true;
    const record = { ...r, id: r.id || uuid(), name: view.querySelector('#rt-name').value.trim(), program: view.querySelector('#rt-program').value.trim(), restSeconds: Number(view.querySelector('#rt-rest').value), updatedAt: iso(new Date()) };
    try {
      const saved = await repo.save('routines', record);
      r.id = saved.id;
      return saved;
    } catch (e) { err.textContent = e.message; err.hidden = false; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); return null; }
  };
  view.querySelector('#rt-save').addEventListener('click', async () => {
    const saved = await save(); if (!saved) return;
    toast('Routine gespeichert.'); location.hash = '#/training/strength';
  });
  view.querySelector('#rt-start')?.addEventListener('click', async () => {
    const saved = await save(); if (!saved) return;
    if (loadSession(repo) && !(await confirmDialog({ title: 'Es läuft schon ein Training', body: 'Das laufende Training wird verworfen und die Routine gestartet.', confirmLabel: 'Trotzdem starten', danger: true }))) return;
    localStorage.setItem(`pbjw-live-${repo.mode}`, JSON.stringify(sessionFromRoutine(saved)));
    location.hash = '#/live';
  });
  view.querySelector('#rt-delete')?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Routine löschen?', body: 'Bereits gemachte Trainings bleiben erhalten.', confirmLabel: 'Löschen', danger: true }))) return;
    await repo.remove('routines', r.id); toast('Routine gelöscht.'); location.hash = '#/training/strength';
  });
  draw();
  return { keep: true };
}
