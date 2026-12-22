// Strength workout editor (sets with reps, load, RIR) and per-repetition VBT capture.
import { html, icon, topbar, toast, metric, confirmDialog, $$, emptyState } from '../dom.js';
import { input, select, textarea, checkbox, formValues, showError, readNumber, readNumbers, readDate, fail, RPE_OPTIONS } from '../forms.js';
import { sessionMinutes } from '../../core/dataPoints.js';
import { fmt, uuid, localeCompare, isNum } from '../../core/util.js';
import { toDateInput, iso, formatWeekdayDate, addSeconds, toDate } from '../../core/dates.js';
import { makeStrengthSet, completedSetCount, completedTonnageKg, epley, validateVBT } from '../../core/model.js';
import { vbtPerformance } from '../../core/analytics/vbt.js';
import { bindDelete, activityCard } from './shared.js';
import { activityFor } from '../../core/import/whoop.js';

const rirOpts = [['', '–'], ...Array.from({ length: 11 }, (_, i) => [String(i), String(i)])];

function setRow(s, i) {
  return html`<div class="subcard" data-set="${s.id}" data-skip>
    <div class="subcard-head"><span>Satz ${i + 1}</span><span class="row">
      <button type="button" class="icon-btn" data-act="dup" aria-label="Satz ${i + 1} kopieren">${icon('copy')}</button>
      <button type="button" class="icon-btn" data-act="del" aria-label="Satz ${i + 1} entfernen">${icon('trash')}</button></span></div>
    <div class="form">
      ${input({ label: 'Übung', name: 'exercise', value: s.exercise, required: true, list: 'exercise-list' })}
      <div class="field-row three">
        ${input({ label: 'Wdh.', name: 'reps', value: s.reps, type: 'integer', required: true })}
        ${input({ label: 'Gewicht (kg)', name: 'weightKg', value: fmt(s.weightKg, Number.isInteger(s.weightKg) ? 0 : 1).replace(/\./g, ''), type: 'decimal', required: true })}
        ${select({ label: 'RIR', name: 'rir', value: s.rir ?? '', options: rirOpts })}
      </div>
      ${checkbox({ label: 'Abgeschlossener Arbeitssatz', name: 'completed', checked: s.completed })}
    </div></div>`;
}

export function renderStrengthEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('strength', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/strength' })}<div class="card">Dieses Workout existiert nicht (mehr).</div>`); return; }
  const fromWhoop = !existing && params.query?.whoop ? repo.get('activities', params.query.whoop) : null;
  const w = existing ? structuredClone(existing) : { id: null, date: fromWhoop ? fromWhoop.start : iso(new Date()), programName: '', trainingDay: fromWhoop ? 'Krafttraining' : '', sets: [], notes: '' };
  let sets = w.sets.map((s) => makeStrengthSet(s));
  const known = [...new Set(repo.data.strength.flatMap((x) => x.sets.map((s) => s.exercise.trim())))].sort(localeCompare);
  const vbt = existing ? repo.data.vbt.filter((v) => v.workoutID === w.id) : [];
  const d = new Date(w.date);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  const whoopMin = sessionMinutes({ date: fromWhoop ? fromWhoop.start : w.date, durationMinutes: null }, 'strength', repo.data.activities);
  view.innerHTML = String(html`
    ${topbar(existing ? w.trainingDay : 'Krafttraining erfassen', { back: '#/training/strength' })}
    ${fromWhoop ? html`<div class="banner-strip">${icon('heart')}<div class="grow small">Datum und Uhrzeit kommen aus deiner WHOOP-Aufzeichnung. Trag die Übungen und Sätze ein – Herzfrequenz und Strain werden danach automatisch angezeigt.</div></div>${activityCard(fromWhoop)}` : ''}
    ${existing ? html`<p class="muted small" style="margin-top:-8px">${formatWeekdayDate(w.date)}${w.origin === 'hevy' ? ' · importiert aus Hevy-CSV' : ''}</p>${activityCard(activityFor(w, 'strength', repo.data.activities))}` : ''}
    <datalist id="exercise-list">${known.map((k) => html`<option value="${k}"></option>`)}</datalist>
    <form class="form" id="strength-form" novalidate>
      <div class="card form">
        ${input({ label: 'Trainingstag', name: 'trainingDay', value: w.trainingDay, required: true, placeholder: 'z. B. Unterkörper A' })}
        ${input({ label: 'Programm', name: 'programName', value: w.programName || '' })}
        <div class="field-row">${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(w.date), required: true })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: time, required: true })}</div>
        <div class="field-row">${select({ label: 'Anstrengung (1–10)', name: 'rpe', value: w.rpe ?? '', options: RPE_OPTIONS })}${input({ label: 'Dauer (min)', name: 'durationMinutes', value: w.durationMinutes ? String(w.durationMinutes) : '', type: 'integer', placeholder: whoopMin ? `WHOOP: ${whoopMin}` : 'optional' })}</div>
        <p class="note">Anstrengung der ganzen Einheit, etwa 30 min danach. Zusammen mit der Dauer ergibt das die Trainingslast – bei Krafttraining genauer als die Herzfrequenz.</p>
        ${textarea({ label: 'Notizen', name: 'notes', value: w.notes || '' })}
      </div>
      <div class="card">
        <div class="card-head"><h2>Sätze</h2><span class="badge" id="set-count"></span></div>
        <div class="metrics" id="str-summary" style="margin-bottom:12px"></div>
        <div class="stack" id="sets"></div>
        <div class="subcard" style="margin-top:12px" data-skip>
          <div class="subcard-head">Übung hinzufügen</div>
          <div class="form">
            ${input({ label: 'Übung', name: 'bEx', list: 'exercise-list', required: true, placeholder: 'z. B. Kniebeuge' })}
            <div class="field-row three">
              ${input({ label: 'Sätze', name: 'bSets', value: 3, type: 'integer', required: true })}
              ${input({ label: 'Wdh.', name: 'bReps', value: 5, type: 'integer', required: true })}
              ${input({ label: 'Gewicht (kg)', name: 'bKg', value: '', type: 'decimal', required: true })}
            </div>
            <div class="field-row">${select({ label: 'RIR', name: 'bRir', value: '', options: rirOpts })}<div class="field"><span class="field-label">&nbsp;</span>${checkbox({ label: 'Abgeschlossen', name: 'bDone', checked: true })}</div></div>
            <button type="button" class="btn" id="add-ex">${icon('plus')}Übung hinzufügen</button>
          </div>
        </div>
      </div>
      ${existing ? html`<div class="card"><div class="card-head"><h2>${icon('vbt')} VBT-Messungen</h2><a class="btn small" href="#/training/strength/${w.id}/vbt">${icon('plus')}Erfassen</a></div>
        <p class="muted small">${vbt.length ? `${vbt.length} Wiederholungen mit Geschwindigkeits- oder Leistungswerten.` : 'Noch keine VBT-Werte zu diesem Workout.'}</p></div>` : ''}
      <div class="sticky-actions btn-row">
        <button class="btn primary grow" type="submit">${icon('check')}Speichern</button>
        ${existing ? html`<a class="btn" href="#/training/routines/new?workout=${w.id}">${icon('list')}Als Routine speichern</a><button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}
      </div>
    </form>`);

  const form = view.querySelector('#strength-form');
  const setsEl = view.querySelector('#sets');

  const readSets = (strict) => $$('[data-set]', setsEl).map((card, i) => {
    const v = {};
    for (const el of card.querySelectorAll('[name]')) v[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
    const base = sets.find((s) => s.id === card.dataset.set) || makeStrengthSet();
    const n = i + 1;
    if (!strict) {
      const num = (x) => { const t = Number(String(x).replace(',', '.')); return x !== '' && Number.isFinite(t) ? t : null; };
      return { ...base, exercise: v.exercise, reps: num(v.reps), weightKg: num(v.weightKg), rir: num(v.rir), completed: v.completed };
    }
    if (!v.exercise) fail(`Satz ${n}: Übung fehlt.`, 'exercise');
    return {
      ...base, exercise: v.exercise,
      reps: readNumber(v.reps, { field: 'reps', label: `Satz ${n} Wiederholungen`, integer: true, required: true, min: 1 }),
      weightKg: readNumber(v.weightKg, { field: 'weightKg', label: `Satz ${n} Gewicht`, required: true, min: 0 }),
      rir: v.rir === '' ? null : Number(v.rir), completed: v.completed
    };
  });

  const draw = () => {
    setsEl.innerHTML = sets.length ? String(html`${sets.map((s, i) => setRow(s, i))}`) : '<p class="muted small">Noch keine Sätze. Füge unten eine Übung hinzu.</p>';
    summary();
  };
  const summary = () => {
    const cur = readSets(false);
    const done = cur.filter((s) => s.completed && s.reps > 0 && s.weightKg !== null);
    const ton = done.reduce((a, s) => a + s.reps * s.weightKg, 0);
    const exs = new Set(cur.map((s) => s.exercise.toLowerCase()).filter(Boolean)).size;
    view.querySelector('#set-count').textContent = `${cur.length} Sätze`;
    view.querySelector('#str-summary').innerHTML = String(html`${metric('Übungen', fmt(exs))}${metric('Arbeitssätze', fmt(done.length))}${metric('Volumen', fmt(ton), { unit: 'kg' })}`);
  };
  setsEl.addEventListener('input', summary);
  setsEl.addEventListener('change', summary);
  setsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    sets = readSets(false).map((s) => ({ ...s, reps: s.reps ?? 0, weightKg: s.weightKg ?? 0 }));
    const idx = sets.findIndex((s) => s.id === btn.closest('[data-set]').dataset.set);
    if (btn.dataset.act === 'del') sets.splice(idx, 1);
    else sets.splice(idx + 1, 0, { ...sets[idx], id: uuid() });
    draw();
  });
  view.querySelector('#add-ex').addEventListener('click', () => {
    try {
      const ex = form.bEx.value.trim();
      if (!ex) fail('Bitte eine Übung angeben.', 'bEx');
      const n = readNumber(form.bSets.value, { field: 'bSets', label: 'Sätze', integer: true, required: true, min: 1, max: 30 });
      const reps = readNumber(form.bReps.value, { field: 'bReps', label: 'Wiederholungen', integer: true, required: true, min: 1 });
      const kg = readNumber(form.bKg.value, { field: 'bKg', label: 'Gewicht', required: true, min: 0 });
      sets = readSets(false).map((s) => ({ ...s, reps: s.reps ?? 0, weightKg: s.weightKg ?? 0 }));
      for (let i = 0; i < n; i++) sets.push(makeStrengthSet({ exercise: ex, reps, weightKg: kg, rir: form.bRir.value === '' ? null : Number(form.bRir.value), completed: form.bDone.checked }));
      form.bEx.value = ''; form.querySelector('.form-error')?.remove();
      draw();
    } catch (e) { showError(form, e); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const parsed = readSets(true);
      if (!parsed.length) fail('Bitte mindestens einen Satz erfassen.', 'bEx');
      // Set numbers are assigned per exercise in list order.
      const counter = new Map();
      const finalSets = parsed.map((s) => { const k = s.exercise.toLowerCase(); counter.set(k, (counter.get(k) || 0) + 1); return { ...s, setNumber: counter.get(k) }; });
      const record = { ...w, id: w.id || undefined, trainingDay: v.trainingDay, programName: v.programName, notes: v.notes, date: iso(readDate(v.date, v.time)), sets: finalSets, rpe: v.rpe ? Number(v.rpe) : null, durationMinutes: readNumber(v.durationMinutes, { field: 'durationMinutes', label: 'Dauer', integer: true, min: 1, max: 600 }),
        // Von Hand bearbeitet: Ein späterer Hevy-Abruf soll die Korrektur nicht überschreiben
        // (genau wie bei WHOOP-Trainings).
        ...(w.origin === 'hevy' ? { editedByUser: true, editedAt: new Date().toISOString() } : {}) };
      // VBT consistency: reps bound to removed sets are deleted; exercise/load follow the set.
      const ids = new Set(finalSets.map((s) => s.id));
      const orphaned = vbt.filter((m) => m.strengthSetID && !ids.has(m.strengthSetID));
      if (orphaned.length) {
        const ok = await confirmDialog({ title: 'VBT-Messungen entfernen?', body: `${orphaned.length} VBT-Wiederholungen gehören zu Sätzen, die du gelöscht hast. Sie werden mit entfernt.`, confirmLabel: 'Speichern und entfernen', danger: true });
        if (!ok) return;
      }
      const saved = await repo.save('strength', record);
      for (const m of orphaned) await repo.remove('vbt', m.id);
      const updates = vbt.filter((m) => m.strengthSetID && ids.has(m.strengthSetID)).map((m) => {
        const st = finalSets.find((s) => s.id === m.strengthSetID);
        return st.exercise !== m.exercise || st.weightKg !== m.loadKg ? { ...m, exercise: st.exercise, loadKg: st.weightKg } : null;
      }).filter(Boolean);
      if (updates.length) await repo.saveMany('vbt', updates);
      toast('Workout gespeichert.');
      location.hash = existing ? '#/training/strength' : `#/training/strength/${saved.id}`;
    } catch (err) { showError(form, err); }
  });

  bindDelete(view, '#delete', { repo, collection: 'strength', id: w.id, what: 'Workout', back: '#/training/strength', extra: vbt.length ? `Auch ${vbt.length} zugehörige VBT-Messungen werden gelöscht.` : '' });
  draw();
  return { keep: true };
}

// ---------- VBT capture per repetition ----------
export function renderWorkoutVBT(view, { repo, params }) {
  const w = repo.get('strength', params.id);
  if (!w) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/training/strength' })}<div class="card">Workout nicht gefunden.</div>`); return; }
  const measurements = repo.data.vbt.filter((v) => v.workoutID === w.id);
  const loss = new Map(vbtPerformance(measurements).velocityLossBySet.map((l) => [l.strengthSetID, l]));
  const bySet = (id) => measurements.filter((m) => m.strengthSetID === id).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
  const unbound = measurements.filter((m) => !m.strengthSetID || !w.sets.some((s) => s.id === m.strengthSetID));
  const preselect = params.query.set || w.sets.find((s) => s.completed && !bySet(s.id).length)?.id || w.sets[0]?.id;

  view.innerHTML = String(html`
    ${topbar('VBT erfassen', { back: `#/training/strength/${w.id}` })}
    <p class="muted small" style="margin-top:-8px">${w.trainingDay} · ${formatWeekdayDate(w.date)}</p>
    <form class="card form" id="vbt-form" novalidate>
      ${select({ label: 'Satz', name: 'setID', value: preselect, options: w.sets.map((s) => [s.id, `${s.exercise} · Satz ${s.setNumber} · ${s.reps} × ${fmt(s.weightKg, 1)} kg${bySet(s.id).length ? ` · ${bySet(s.id).length} Wdh. erfasst` : ''}`]) })}
      ${input({ label: 'Mittlere Geschwindigkeit je Wiederholung (m/s)', name: 'mean', placeholder: '0,62 0,60 0,57 0,55 0,51', inputmode: 'decimal', hint: 'Eine Zahl pro Wiederholung in Reihenfolge, getrennt durch Leerzeichen oder Semikolon.' })}
      ${input({ label: 'Spitzengeschwindigkeit je Wiederholung (m/s)', name: 'peak', placeholder: '0,95 0,92 …', inputmode: 'decimal' })}
      <div class="field-row">${input({ label: 'Mittlere Leistung je Wdh. (W)', name: 'meanP', inputmode: 'decimal' })}${input({ label: 'Spitzenleistung je Wdh. (W)', name: 'peakP', inputmode: 'decimal' })}</div>
      ${checkbox({ label: 'Vorhandene Messungen dieses Satzes ersetzen', name: 'replace', checked: true })}
      <p class="note">Jede Wiederholung wird als eigene Messung gespeichert und dem Satz (Übung + Last) zugeordnet. Übungen und Lasten werden nie zusammengelegt. Fehlende Werte bleiben leer.</p>
      <button class="btn primary" type="submit">${icon('check')}Speichern</button>
    </form>
    <div class="card" id="vbt-sets"><h2>Erfasste Sätze</h2>
      ${w.sets.filter((s) => bySet(s.id).length).length ? html`<ul class="list">${w.sets.filter((s) => bySet(s.id).length).map((s) => {
        const reps = bySet(s.id); const l = loss.get(s.id);
        return html`<li class="list-item"><div class="li-main"><div class="li-title">${s.exercise} · Satz ${s.setNumber} · ${fmt(s.weightKg, 1)} kg</div>
          <div class="li-sub">${reps.map((m) => (isNum(m.meanVelocityMetersPerSecond) ? fmt(m.meanVelocityMetersPerSecond, 2) : '–')).join(' · ')} m/s${l ? ` · Verlust ${fmt(l.percentage, 1)} %` : ''}</div></div>
          <button class="icon-btn" data-del-set="${s.id}" aria-label="VBT-Messungen dieses Satzes löschen">${icon('trash')}</button></li>`;
      })}</ul>` : emptyState('Noch keine VBT-Werte erfasst.')}
      ${unbound.length ? html`<p class="note">${unbound.length} ältere Messungen ohne Satzzuordnung (z. B. aus Importen) werden nach Übung und Last gruppiert.</p>` : ''}
    </div>`);

  const form = view.querySelector('#vbt-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const set = w.sets.find((s) => s.id === v.setID);
      if (!set) fail('Bitte einen Satz wählen.', 'setID');
      const mean = readNumbers(v.mean, { field: 'mean', label: 'Mittlere Geschwindigkeit' });
      const peak = readNumbers(v.peak, { field: 'peak', label: 'Spitzengeschwindigkeit' });
      const meanP = readNumbers(v.meanP, { field: 'meanP', label: 'Mittlere Leistung' });
      const peakP = readNumbers(v.peakP, { field: 'peakP', label: 'Spitzenleistung' });
      const n = Math.max(mean.length, peak.length, meanP.length, peakP.length);
      if (!n) fail('Bitte mindestens einen Messwert eingeben.', 'mean');
      for (const [arr, name, label] of [[mean, 'mean', 'Mittlere Geschwindigkeit'], [peak, 'peak', 'Spitzengeschwindigkeit'], [meanP, 'meanP', 'Mittlere Leistung'], [peakP, 'peakP', 'Spitzenleistung']]) {
        if (arr.length && arr.length !== n) fail(`${label}: ${arr.length} Werte, erwartet ${n} (eine pro Wiederholung).`, name);
      }
      if (n > set.reps) fail(`Der Satz hat ${set.reps} Wiederholungen, aber ${n} Messwerte wurden eingegeben.`, 'mean');
      const start = toDate(w.date);
      const records = Array.from({ length: n }, (_, i) => ({
        id: uuid(), workoutID: w.id, strengthSetID: set.id, exercise: set.exercise, loadKg: set.weightKg,
        measuredAt: iso(addSeconds(start, w.sets.indexOf(set) * 300 + i * 4)),
        meanVelocityMetersPerSecond: mean[i] ?? null, peakVelocityMetersPerSecond: peak[i] ?? null,
        meanPowerWatts: meanP[i] ?? null, peakPowerWatts: peakP[i] ?? null, origin: 'manual', externalID: null
      }));
      for (const r of records) validateVBT(r);
      if (v.replace) for (const m of bySet(set.id)) await repo.remove('vbt', m.id);
      await repo.saveMany('vbt', records);
      toast(`${n} VBT-Wiederholungen gespeichert.`);
      renderWorkoutVBT(view, { repo, params: { ...params, query: {} } });
    } catch (err) { showError(form, err); }
  });
  view.querySelector('#vbt-sets').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del-set]');
    if (!b) return;
    if (!(await confirmDialog({ title: 'VBT-Werte löschen?', body: 'Alle VBT-Wiederholungen dieses Satzes werden entfernt.', confirmLabel: 'Löschen', danger: true }))) return;
    for (const m of bySet(b.dataset.delSet)) await repo.remove('vbt', m.id);
    toast('VBT-Werte gelöscht.');
    renderWorkoutVBT(view, { repo, params: { ...params, query: {} } });
  });
  return { keep: true };
}

export { completedSetCount, completedTonnageKg, epley };
