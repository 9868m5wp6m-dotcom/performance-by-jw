// Live strength training: full-screen, set-by-set with previous values, rest timer and wake lock.
// The running session lives in localStorage (per data mode) so closing the app loses nothing.
import { html, icon, topbar, toast, modal, confirmDialog } from '../dom.js';
import { fmt } from '../../core/util.js';
import { formatDate, toDate } from '../../core/dates.js';
import { newSession, newExercise, newSet, previousSets, knownExercises, recentTemplates, sessionFromWorkout, sessionFromRoutine, routinePrograms, sessionStats, sessionToWorkout, formatClock, REST_CHOICES, restFor, typeIndex } from '../../core/live.js';
import { SET_TYPES } from '../../core/model.js';
import { backTo } from './shared.js';
import { RPE_WORDS } from '../forms.js';

const key = (repo) => `pbjw-live-${repo.mode}`;
export function loadSession(repo) {
  try { return JSON.parse(localStorage.getItem(key(repo))); } catch { return null; }
}
/** Topbar button for training pages: "Läuft · 12 min" while a session is running, else the start button. */
export function liveButton(repo, startLabel = 'Training starten', startIcon = 'strength') {
  const live = loadSession(repo);
  if (!live) return html`<a class="btn primary small" href="#/live">${icon(startIcon)}${startLabel}</a>`;
  const min = Math.max(0, Math.round((Date.now() - toDate(live.startedAt)) / 60000));
  return html`<a class="btn primary small live-btn" href="#/live" aria-label="Laufendes Training fortsetzen, seit ${min} Minuten"><i class="live-dot" aria-hidden="true"></i>Läuft · ${min} min</a>`;
}
const storeSession = (repo, s) => (s ? localStorage.setItem(key(repo), JSON.stringify(s)) : localStorage.removeItem(key(repo)));

const num = (v) => {
  const n = Number(String(v).replace(',', '.').trim());
  return String(v).trim() === '' || !Number.isFinite(n) ? null : n;
};
const kg = (v) => (v === null || v === undefined ? '' : fmt(v, Number.isInteger(v) ? 0 : 1).replace(/\./g, ''));

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}

let audio = null;
function beep() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    if (!audio) return;
    for (const [t, f] of [[0, 880], [0.25, 880], [0.5, 1175]]) {
      const o = audio.createOscillator(); const g = audio.createGain();
      o.frequency.value = f; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.25, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.2);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.21);
    }
  } catch { /* sound is optional */ }
}
function unlockAudio() {
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { audio = null; }
}

// ---------- Start screen ----------
function renderStart(view, { repo, params, rerender }) {
  const templates = recentTemplates(repo.data.strength);
  const programs = routinePrograms(repo.data.routines, repo.data.strength);
  view.innerHTML = String(html`
    ${topbar('Krafttraining', { back: backTo(params, '#/training/strength'), actions: html`<a class="btn small" href="#/training/routines">${icon('list')}Routinen</a>` })}
    ${programs.length ? html`<div class="card"><h2>${icon('list')} Meine Routinen</h2>
      ${programs.map((p) => html`${programs.length > 1 || p.name !== 'Ohne Programm' ? html`<h3>${p.name}</h3>` : ''}<ul class="list">${p.routines.map((r) => html`<li><button class="list-item" type="button" data-routine="${r.id}"><div class="li-main"><div class="li-title">${r.name}${r.id === p.nextID ? html` <span class="badge good">als Nächstes</span>` : ''}</div><div class="li-sub">${r.exercises.length} ${r.exercises.length === 1 ? 'Übung' : 'Übungen'} · ${r.exercises.reduce((a, e) => a + e.sets.length, 0)} Sätze${r.lastDoneAt ? ` · zuletzt ${formatDate(r.lastDoneAt)}` : ''}</div></div><span class="btn small primary" aria-hidden="true">Start</span></button></li>`)}</ul>`)}
    </div>` : html`<div class="banner-strip">${icon('list')}<div class="grow"><strong>Tipp: Routinen anlegen</strong><p class="muted small">Lege dein Trainingsprogramm einmal als Routinen an (z. B. „Push“, „Pull“, „Beine“). Dann startest du hier mit einem Tipp – Übungen, Sätze und Zielgewichte sind schon drin.</p><a class="btn small primary" href="#/training/routines/new">Erste Routine anlegen</a></div></div>`}
    <div class="card"><h2>${icon('strength')} Freies Training</h2>
      <div class="field"><label for="lv-name">Name</label><input class="input" id="lv-name" value="Krafttraining" autocomplete="off"></div>
      <button class="btn primary block" id="lv-empty" style="margin-top:12px">${icon('plus')}Leeres Training starten</button>
    </div>
    ${templates.length ? html`<div class="card"><h2>Früheres Training wiederholen</h2>
      <p class="muted small">Gleiche Übungen und Satzanzahl. Die Werte vom letzten Mal stehen grau daneben – mit ✓ übernimmst du sie, oder du tippst neue ein.</p>
      <ul class="list">${templates.map((w) => html`<li><button class="list-item" data-tpl="${w.id}" type="button"><div class="li-main"><div class="li-title">${w.trainingDay}</div><div class="li-sub">${formatDate(w.date)} · ${[...new Set(w.sets.map((s) => s.exercise))].length} Übung(en) · ${w.sets.length} Sätze</div></div><span class="chev">${icon('chevron')}</span></button></li>`)}</ul></div>` : ''}
    <p class="note" style="text-align:center"><a href="#/training/strength/new">Training nachträglich als Formular erfassen</a></p>`);
  const start = (session) => { storeSession(repo, session); rerender(); };
  view.querySelector('#lv-empty').addEventListener('click', () => start(newSession({ name: view.querySelector('#lv-name').value || 'Krafttraining' })));
  for (const b of view.querySelectorAll('[data-tpl]')) b.addEventListener('click', () => start(sessionFromWorkout(repo.get('strength', b.dataset.tpl))));
  for (const b of view.querySelectorAll('[data-routine]')) b.addEventListener('click', () => start(sessionFromRoutine(repo.get('routines', b.dataset.routine))));
}

// ---------- Live screen ----------
export function renderLive(view, ctx) {
  const { repo, params } = ctx;
  let session = loadSession(repo);
  if (!session) { renderStart(view, ctx); return { keep: true }; }
  document.body.classList.add('live-mode');
  keepAwake(true);
  const exit = backTo(params, '#/training/strength');
  const save = () => storeSession(repo, session);
  const prevCache = new Map();
  const prevFor = (name, kind = 'working') => {
    const k = `${kind}|${name}`;
    if (!prevCache.has(k)) prevCache.set(k, previousSets(repo.data.strength, name, session.startedAt, kind));
    return prevCache.get(k);
  };
  // "Previous" for a set: same kind (warm-up vs. working) and same position within that kind.
  const prevOf = (ex, i) => prevFor(ex.name, ex.sets[i].type === 'warmup' ? 'warmup' : 'working')[typeIndex(ex.sets, i)];
  const label = (ex, i) => {
    const t = ex.sets[i].type || 'working';
    return t === 'working' ? String(typeIndex(ex.sets, i) + 1) : SET_TYPES[t].short;
  };

  view.innerHTML = String(html`
    <div class="live">
      <header class="live-head">
        <a class="icon-btn" href="${exit}" aria-label="Minimieren – Training läuft weiter">${icon('back')}</a>
        <input class="live-name" id="lv-title" value="${session.name}" aria-label="Name des Trainings" autocomplete="off">
        <button class="btn primary small" id="lv-finish">${icon('check')}Fertig</button>
      </header>
      <div class="live-stats"><div><span class="tiny muted">Dauer</span><strong id="lv-clock">0:00</strong></div><div><span class="tiny muted">Volumen</span><strong id="lv-vol">0 kg</strong></div><div><span class="tiny muted">Sätze</span><strong id="lv-sets">0</strong></div></div>
      <div id="lv-exercises"></div>
      <button class="btn block" id="lv-add" style="margin-top:8px">${icon('plus')}Übung hinzufügen</button>
      <div class="btn-row" style="margin-top:16px;justify-content:space-between">
        <button class="btn ghost small" id="lv-rest-default">${icon('bell')}Pause: <span id="lv-rest-label"></span></button>
        <button class="btn ghost small danger-text" id="lv-discard">Training verwerfen</button>
      </div>
    </div>
    <div class="rest-bar" id="lv-rest" hidden>
      <div class="rest-progress" id="lv-rest-progress"></div>
      <button class="icon-btn" data-rest="-15" aria-label="15 Sekunden weniger">−15</button>
      <div class="rest-time"><span class="tiny">Pause</span><strong id="lv-rest-time">0:00</strong></div>
      <button class="icon-btn" data-rest="15" aria-label="15 Sekunden mehr">+15</button>
      <button class="btn small" data-rest="skip">Weiter</button>
    </div>`);

  const exBox = view.querySelector('#lv-exercises');
  const drawExercises = () => {
    exBox.innerHTML = String(html`${session.exercises.map((ex) => {
      return html`<section class="card live-ex" data-ex="${ex.id}">
        <div class="card-head"><div><h2>${ex.name}</h2><button class="rest-chip" data-act="ex-rest" aria-label="Pausenzeit für ${ex.name} ändern">${icon('bell', { size: 12 })} Pause ${formatClock(restFor(session, ex))}</button></div><button class="icon-btn" data-act="ex-menu" aria-label="Optionen für ${ex.name}">${icon('list')}</button></div>
        <div class="live-grid live-grid-head"><span>Satz</span><span>Vorher</span><span>kg</span><span>Wdh.</span><span aria-hidden="true">${icon('check', { size: 14 })}</span></div>
        ${ex.sets.map((s, i) => {
          const p = prevOf(ex, i);
          const t = s.target || {};
          const phKg = t.weightKg ?? p?.weightKg; const phReps = t.reps ?? p?.reps;
          return html`<div class="live-grid live-row ${s.done ? 'done' : ''}" data-set="${s.id}">
            <button type="button" class="set-no type-${s.type || 'working'}" data-act="set-type" aria-label="Satz ${label(ex, i)}: ${SET_TYPES[s.type || 'working'].label} – Satzart ändern">${label(ex, i)}</button>
            <button type="button" class="prev" data-act="use-prev" ${p ? '' : 'disabled'} aria-label="${p ? `Vorher ${kg(p.weightKg)} kg mal ${p.reps} übernehmen` : 'Kein Vorwert'}">${p ? `${kg(p.weightKg)} × ${p.reps}` : '—'}</button>
            <input class="input live-in" inputmode="decimal" data-f="weightKg" value="${kg(s.weightKg)}" placeholder="${phKg !== undefined && phKg !== null ? kg(phKg) : 'kg'}" aria-label="Gewicht Satz ${i + 1}">
            <input class="input live-in" inputmode="numeric" data-f="reps" value="${s.reps ?? ''}" placeholder="${phReps ? String(phReps) : 'Wdh.'}" aria-label="Wiederholungen Satz ${i + 1}">
            <button type="button" class="tick" data-act="tick" aria-pressed="${s.done}" aria-label="Satz ${i + 1} ${s.done ? 'nicht mehr abhaken' : 'abhaken'}">${icon('check')}</button>
          </div>`;
        })}
        <div class="btn-row" style="margin-top:12px"><button class="btn small" data-act="add-set">${icon('plus')}Satz</button>${ex.sets.length ? html`<button class="btn small ghost" data-act="del-set">Letzten Satz entfernen</button>` : ''}</div>
      </section>`;
    })}`);
    if (!session.exercises.length) exBox.innerHTML = String(html`<div class="card"><p class="muted small" style="margin:0">Füge deine erste Übung hinzu. Die Werte vom letzten Mal stehen dann direkt daneben.</p></div>`);
    drawStats();
  };
  const drawStats = () => {
    const st = sessionStats(session);
    view.querySelector('#lv-vol').textContent = `${fmt(st.volume)} kg`;
    view.querySelector('#lv-sets').textContent = String(st.done);
    view.querySelector('#lv-rest-label').textContent = formatClock(session.restSeconds);
  };
  const find = (el) => {
    const ex = session.exercises.find((e) => e.id === el.closest('[data-ex]')?.dataset.ex);
    const set = ex?.sets.find((s) => s.id === el.closest('[data-set]')?.dataset.set);
    return { ex, set };
  };

  // Typing updates the session without re-rendering (keeps focus and keyboard).
  exBox.addEventListener('input', (e) => {
    const f = e.target.dataset.f; if (!f) return;
    const { set } = find(e.target); if (!set) return;
    set[f] = num(e.target.value);
    if (f === 'reps' && set.reps !== null) set.reps = Math.round(set.reps);
    save(); drawStats();
  });
  exBox.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const { ex, set } = find(btn);
    const act = btn.dataset.act;
    if (act === 'tick' && set) {
      unlockAudio();
      const i = ex.sets.indexOf(set); const p = prevOf(ex, i);
      if (!set.done) {
        if (set.weightKg === null) set.weightKg = set.target?.weightKg ?? p?.weightKg ?? ex.sets[i - 1]?.weightKg ?? 0;
        if (set.reps === null) set.reps = set.target?.reps ?? p?.reps ?? ex.sets[i - 1]?.reps ?? null;
        if (!(set.reps > 0)) { toast('Bitte erst die Wiederholungen eintragen.', { error: true }); btn.closest('[data-set]').querySelector('[data-f="reps"]').focus(); return; }
        set.done = true;
        const rest = restFor(session, ex);
        session.rest = rest > 0 ? { until: Date.now() + rest * 1000, total: rest } : null;
      } else set.done = false;
    } else if (act === 'use-prev' && set) {
      const p = prevOf(ex, ex.sets.indexOf(set));
      if (p) { set.weightKg = p.weightKg; set.reps = p.reps; }
    } else if (act === 'set-type' && set) {
      const i = ex.sets.indexOf(set);
      const pick = await modal(html`<h2>Satz ${label(ex, i)} · ${ex.name}</h2><div class="stack">
        ${Object.entries(SET_TYPES).map(([k, t]) => html`<button class="btn block ${(set.type || 'working') === k ? 'primary' : ''}" data-close="${k}"><span class="type-letter type-${k}">${t.short}</span>${t.label}</button>`)}
        <button class="btn block danger" data-close="delete">${icon('trash')}Satz entfernen</button>
        <button class="btn block ghost" data-close="false">Abbrechen</button></div>`, { label: 'Satzart wählen' });
      if (pick === 'delete') ex.sets.splice(i, 1);
      else if (SET_TYPES[pick]) set.type = pick;
      else return;
    } else if (act === 'ex-rest' && ex) {
      const cur = restFor(session, ex);
      const pick = await modal(html`<h2>Pause nach jedem Satz · ${ex.name}</h2><div class="fab-row">${[0, ...REST_CHOICES].map((s) => html`<button class="btn ${s === cur ? 'primary' : ''}" data-close="r${s}">${s ? formatClock(s) : 'Keine'}</button>`)}</div><p class="note">Wird für diese Übung gemerkt${session.routineID ? ' und in der Routine gespeichert' : ''}.</p><div class="btn-row end" style="margin-top:12px"><button class="btn ghost" data-close="false">Abbrechen</button></div>`, { label: 'Pausenzeit der Übung' });
      if (typeof pick !== 'string' || !pick.startsWith('r')) return;
      ex.restSeconds = Number(pick.slice(1));
      await rememberRest(repo, session, ex);
    } else if (act === 'add-set' && ex) {
      const last = ex.sets[ex.sets.length - 1];
      ex.sets.push(newSet(last || prevFor(ex.name)[0] || {}, last?.target || null, last?.type === 'warmup' ? 'warmup' : 'working'));
    } else if (act === 'del-set' && ex) {
      ex.sets.pop();
    } else if (act === 'ex-menu' && ex) {
      const choice = await modal(html`<h2>${ex.name}</h2><div class="stack">
        <button class="btn block" data-close="up">Nach oben</button><button class="btn block" data-close="down">Nach unten</button>
        <button class="btn block" data-close="rename">Umbenennen</button><button class="btn block danger" data-close="remove">Übung entfernen</button>
        <button class="btn block ghost" data-close="false">Abbrechen</button></div>`, { label: `Optionen ${ex.name}` });
      const i = session.exercises.indexOf(ex);
      if (choice === 'up' && i > 0) session.exercises.splice(i - 1, 0, ...session.exercises.splice(i, 1));
      if (choice === 'down' && i < session.exercises.length - 1) session.exercises.splice(i + 1, 0, ...session.exercises.splice(i, 1));
      if (choice === 'rename') { const n = await pickExercise(repo, ex.name); if (n) ex.name = n; }
      if (choice === 'remove' && (!ex.sets.some((s) => s.done) || await confirmDialog({ title: 'Übung entfernen?', body: 'Abgehakte Sätze dieser Übung gehen verloren.', confirmLabel: 'Entfernen', danger: true }))) session.exercises.splice(i, 1);
    } else return;
    save(); drawExercises(); drawRest();
  });

  view.querySelector('#lv-title').addEventListener('input', (e) => { session.name = e.target.value; save(); });
  view.querySelector('#lv-add').addEventListener('click', async () => {
    const name = await pickExercise(repo);
    if (!name) return;
    const prev = previousSets(repo.data.strength, name, session.startedAt);
    const warm = previousSets(repo.data.strength, name, session.startedAt, 'warmup');
    const remembered = repo.setting('exerciseRest')?.[name.trim().toLowerCase()] ?? null;
    session.exercises.push(newExercise(name, [...warm.map(() => newSet({}, null, 'warmup')), ...(prev.length ? prev.map(() => newSet()) : [newSet()])], remembered));
    save(); drawExercises();
    exBox.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  view.querySelector('#lv-rest-default').addEventListener('click', async () => {
    const pick = await modal(html`<h2>Pausenzeit nach jedem Satz</h2><div class="fab-row">${REST_CHOICES.map((s) => html`<button class="btn ${s === session.restSeconds ? 'primary' : ''}" data-close="${s}">${formatClock(s)}</button>`)}</div><div class="btn-row end" style="margin-top:12px"><button class="btn ghost" data-close="false">Abbrechen</button></div>`, { label: 'Pausenzeit' });
    if (pick && Number(pick)) { session.restSeconds = Number(pick); save(); drawStats(); }
  });
  view.querySelector('#lv-discard').addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Training verwerfen?', body: 'Alle Einträge dieses Trainings werden gelöscht. Gespeicherte Workouts bleiben unberührt.', confirmLabel: 'Verwerfen', danger: true }))) return;
    storeSession(repo, null); keepAwake(false); document.body.classList.remove('live-mode');
    toast('Training verworfen.'); location.hash = exit;
  });
  view.querySelector('#lv-finish').addEventListener('click', async () => {
    const st = sessionStats(session);
    const workout = sessionToWorkout(session);
    if (!workout.sets.length) { toast('Noch kein Satz abgehakt. Hake erledigte Sätze mit ✓ ab.', { error: true, ms: 5000 }); return; }
    let rpe = null;
    const ok = await modal(html`<h2>Training beenden?</h2>
      <p class="muted small">${workout.sets.length} Sätze · ${fmt(st.volume)} kg Volumen · ${workout.durationMinutes} min.${st.open ? ` ${st.open} nicht abgehakte Sätze werden nicht gespeichert.` : ''}</p>
      <div class="field"><label>Wie anstrengend war das Training insgesamt? (optional)</label>
        <div class="rpe-grid" role="group" aria-label="Anstrengung 1 bis 10">${Array.from({ length: 10 }, (_, i) => html`<button type="button" class="chip" data-rpe="${i + 1}" aria-pressed="false">${i + 1}</button>`)}</div>
        <p class="small muted" id="rpe-word" style="margin:8px 0 0">1 = sehr leicht · 5 = hart · 10 = maximal</p></div>
      <div class="btn-row end" style="margin-top:16px"><button class="btn" data-close="false">Abbrechen</button><button class="btn primary" data-close="true">Speichern</button></div>`, {
      label: 'Training beenden',
      onMount(dialog) {
        dialog.querySelector('.rpe-grid').addEventListener('click', (e) => {
          const b = e.target.closest('[data-rpe]'); if (!b) return;
          rpe = rpe === Number(b.dataset.rpe) ? null : Number(b.dataset.rpe);
          for (const x of dialog.querySelectorAll('[data-rpe]')) x.setAttribute('aria-pressed', String(Number(x.dataset.rpe) === rpe));
          dialog.querySelector('#rpe-word').textContent = rpe ? `${rpe} · ${RPE_WORDS[rpe]}` : '1 = sehr leicht · 5 = hart · 10 = maximal';
        });
      }
    });
    if (ok !== true) return;
    workout.rpe = rpe;
    try {
      const saved = await repo.save('strength', workout);
      storeSession(repo, null); keepAwake(false); document.body.classList.remove('live-mode');
      toast('Training gespeichert. Stark!');
      location.hash = `#/training/strength/${saved.id}`;
    } catch (err) { toast(err.message, { error: true, ms: 6000 }); }
  });

  // Rest timer bar
  const restBar = view.querySelector('#lv-rest');
  const drawRest = () => {
    const r = session.rest;
    if (!r) { restBar.hidden = true; return; }
    const left = (r.until - Date.now()) / 1000;
    if (left <= 0) { session.rest = null; save(); restBar.hidden = true; beep(); toast('Pause vorbei – nächster Satz!'); return; }
    restBar.hidden = false;
    view.querySelector('#lv-rest-time').textContent = formatClock(Math.ceil(left));
    view.querySelector('#lv-rest-progress').style.width = `${Math.max(0, Math.min(100, (left / r.total) * 100))}%`;
  };
  restBar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rest]'); if (!b || !session.rest) return;
    if (b.dataset.rest === 'skip') session.rest = null;
    else { const d = Number(b.dataset.rest); session.rest.until += d * 1000; session.rest.total = Math.max(session.rest.total + d, 1); }
    save(); drawRest();
  });

  const clock = view.querySelector('#lv-clock');
  const tick = () => {
    if (!document.body.contains(clock)) { clearInterval(timer); keepAwake(false); document.removeEventListener('visibilitychange', onVis); return; }
    clock.textContent = formatClock((Date.now() - toDate(session.startedAt)) / 1000);
    drawRest();
  };
  const onVis = () => { if (document.visibilityState === 'visible') { keepAwake(true); tick(); } };
  document.addEventListener('visibilitychange', onVis);
  const timer = setInterval(tick, 1000);
  drawExercises(); tick();
  return { keep: true };
}

/** Remembers an exercise's rest time for future sessions and stores it in the routine the session came from. */
async function rememberRest(repo, session, ex) {
  const key = ex.name.trim().toLowerCase();
  await repo.saveSetting('exerciseRest', { ...(repo.setting('exerciseRest') || {}), [key]: ex.restSeconds });
  const routine = session.routineID ? repo.get('routines', session.routineID) : null;
  const target = routine?.exercises.find((e) => e.name.trim().toLowerCase() === key);
  if (target) {
    target.restSeconds = ex.restSeconds;
    try { await repo.save('routines', routine); } catch { /* routine stays unchanged if invalid */ }
  }
}

/** Exercise picker: search known exercises or create a new one. Resolves to a name or null. */
export function pickExercise(repo, current = '') {
  const all = knownExercises(repo.data.strength);
  return modal(html`<h2>${current ? 'Übung umbenennen' : 'Übung hinzufügen'}</h2>
    <input class="input" id="px-q" placeholder="Suchen oder neue Übung eingeben" value="${current}" autocomplete="off" autofocus>
    <div class="px-list" id="px-list"></div>
    <div class="btn-row end" style="margin-top:12px"><button class="btn ghost" data-close="false">Abbrechen</button></div>`, {
    label: 'Übung wählen',
    onMount(dialog, close) {
      const q = dialog.querySelector('#px-q'); const list = dialog.querySelector('#px-list');
      const draw = () => {
        const term = q.value.trim().toLowerCase();
        const hits = all.filter((n) => n.toLowerCase().includes(term)).slice(0, 30);
        const exact = all.some((n) => n.toLowerCase() === term);
        list.innerHTML = String(html`${term && !exact ? html`<button class="list-item" data-pick="${q.value.trim()}">${icon('plus')}<div class="li-main"><div class="li-title">„${q.value.trim()}“ neu anlegen</div></div></button>` : ''}
          ${hits.map((n) => html`<button class="list-item" data-pick="${n}"><div class="li-main"><div class="li-title">${n}</div></div></button>`)}
          ${!term && !all.length ? html`<p class="muted small">Tippe den Namen deiner ersten Übung ein, z. B. „Kniebeuge“.</p>` : ''}`);
      };
      q.addEventListener('input', draw);
      // preventDefault: otherwise the Enter key also "clicks" the button that gets focus back and reopens the picker.
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (q.value.trim()) close(q.value.trim()); } });
      list.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) close(b.dataset.pick); });
      draw();
    }
  }).then((r) => (typeof r === 'string' && r.trim() ? r.trim() : null));
}
