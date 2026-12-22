// Recovery: daily check-in (subjective 1–10), device/manual recovery metrics and the generic measurement editor.
import { html, icon, topbar, toast, metric, emptyState, raw } from '../dom.js';
import { input, select, textarea, checkbox, scale, bindScales, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { chart } from '../charts.js';
import { fmt, isNum, mean } from '../../core/util.js';
import { toDateInput, iso, formatDate, formatWeekdayDate, lastDays, toDate, dayKey, inRange } from '../../core/dates.js';
import { WELLNESS_FIELDS, LIFESTYLE_FIELDS, MEASUREMENT_KINDS, RECOVERY_KINDS, ORIGIN_LABELS, ILLNESS, SUPPLEMENTS, LIFESTYLE_FLAGS, askedSupplements , COMPLAINT_REGIONS } from '../../core/model.js';
import { doseFields, readDoses, doseText } from './supplements.js';
import { wellnessAverages } from '../../core/analytics/coach.js';
import { bindDelete, demoBanner, backTo } from './shared.js';


/** Check-in part of Analyse → Erholung (today, averages, latest). The old Recovery page is merged into that tab. */
export function checkInSection({ repo, params }) {
  const data = repo.snapshot();
  const days = Number(params.query.days) || 90;
  const r = lastDays(days);
  const today = data.wellness.find((c) => dayKey(c.date) === dayKey(new Date()));
  const checks = data.wellness.filter((c) => inRange(c.date, r)).sort((a, b) => toDate(a.date) - toDate(b.date));
  const avg = wellnessAverages(checks);
  const recent = data.wellness.slice().sort((a, b) => toDate(b.date) - toDate(a.date)).slice(0, 5);
  const periods = illnessPeriods(data.wellness, r);
  return html`
    ${periods.length ? html`<div class="card"><h2>Krankheitsphasen (${days} Tage)</h2><ul class="list">${periods.map((p) => html`<li class="list-item"><div class="li-main"><div class="li-title">${formatDate(p.start)}${p.end !== p.start ? ` – ${formatDate(p.end)}` : ''}${p.open ? ' · noch offen' : ''}</div>
      <div class="li-sub">${Object.entries(p.counts).map(([k, n]) => `${ILLNESS[k].label} ${n} ${n === 1 ? 'Tag' : 'Tage'}`).join(' · ')}</div></div></li>`)}</ul>
      <p class="note">Aus deinen Check-ins. Diese Tage werden aus den Leistungs-Zusammenhängen herausgenommen, damit eine Erkältung nicht wie ein Trainingseffekt aussieht.</p></div>` : ''}
    <div class="card"><div class="card-head"><h2>${icon('heart')} Heutiger Check-in</h2><a class="btn small ${today ? '' : 'primary'}" href="#/recovery/checkin">${today ? 'Ändern' : 'Jetzt eintragen'}</a></div>
      ${today?.illness ? html`<p class="state"><span class="badge ${today.illness === 'recovering' ? 'accent' : 'warn'}">${ILLNESS[today.illness].label}</span></p>` : ''}
      ${today ? html`<div class="metrics">${WELLNESS_FIELDS.map((f) => metric(f.label, today[f.key], { unit: '/10' }))}</div>` : html`<p class="muted small">Heute noch kein Check-in.</p>`}
      <p class="note">Subjektive Werte (1–10) ergänzen Gerätedaten, ersetzen sie aber nicht.</p>
    </div>
    ${avg ? html`<div class="card"><h2>Check-in-Verlauf (${days} Tage)</h2>
      <div class="metrics">${WELLNESS_FIELDS.map((f) => metric(f.label, fmt(avg[f.key], 1), { unit: '/10' }))}</div>
      ${chart({ type: 'line', series: [
        { name: 'Müdigkeit', points: checks.map((c) => ({ x: c.date, y: c.fatigue })) },
        { name: 'Beinermüdung', points: checks.map((c) => ({ x: c.date, y: c.legFatigue })) },
        { name: 'Schlafqualität', points: checks.map((c) => ({ x: c.date, y: c.sleepQuality })) }
      ], yUnit: '/10', ariaLabel: 'Verlauf subjektiver Check-in-Werte' })}
      <p class="note">${avg.checkInCount} Check-ins an ${days} Tagen. Tage ohne Check-in fließen nicht als Wert ein.</p>
      ${recent.length ? html`<h3>Letzte Check-ins</h3><ul class="list">${recent.map((c) => html`<li><a class="list-item" href="#/recovery/checkin?id=${c.id}"><div class="li-main"><div class="li-title">${formatWeekdayDate(c.date)}${c.illness ? html` <span class="badge ${c.illness === 'recovering' ? 'accent' : 'warn'}">${ILLNESS[c.illness].short}</span>` : ''}</div>
        <div class="li-sub">Müdigkeit ${c.fatigue} · Muskelkater ${c.soreness} · Motivation ${c.motivation} · Beine ${c.legFatigue} · Schlaf ${c.sleepQuality}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>` : ''}
    </div>` : ''}`;
}

/** Consecutive check-ins with an illness status (gaps up to 2 days bridge one phase). */
export function illnessPeriods(wellness, r) {
  const list = (wellness || []).filter((c) => inRange(c.date, r)).sort((a, b) => toDate(a.date) - toDate(b.date));
  const out = []; let cur = null;
  for (const c of list) {
    if (!c.illness) { if (cur) { out.push(cur); cur = null; } continue; }
    if (cur && toDate(c.date) - toDate(cur.end) > 2.5 * 86_400_000) { out.push(cur); cur = null; }
    if (!cur) cur = { start: c.date, end: c.date, counts: {} };
    cur.end = c.date; cur.counts[c.illness] = (cur.counts[c.illness] || 0) + 1;
  }
  if (cur) { cur.open = true; out.push(cur); }
  return out.reverse();
}

export function renderCheckIn(view, { repo, params }) {
  const existing = params.query.id ? repo.get('wellness', params.query.id) : repo.data.wellness.find((c) => dayKey(c.date) === dayKey(new Date()));
  const c = existing ? structuredClone(existing) : { id: null, date: iso(new Date()), notes: '' };
  const prevCheck = repo.data.wellness.filter((w) => w.id !== c.id && toDate(w.date) < toDate(c.date)).sort((a, b) => toDate(b.date) - toDate(a.date))[0];
  const examDefault = typeof c.examPhase === 'boolean' ? c.examPhase : Boolean(prevCheck?.examPhase);
  const yKey = dayKey(new Date(toDate(c.date).getTime() - 86_400_000));
  const healthSteps = repo.data.measurements.find((m) => m.kind === 'steps' && dayKey(m.measuredAt) === yKey) || null;
  const lifestyleOpen = LIFESTYLE_FIELDS.some((f) => isNum(c[f.key])) || examDefault || Object.keys(LIFESTYLE_FLAGS).some((k) => c[k] === true);
  // illness status carries over from a recent check-in (≤ 3 days) until you change it
  const prevIll = prevCheck && prevCheck.illness && (toDate(c.date) - toDate(prevCheck.date)) <= 3 * 86_400_000 ? prevCheck.illness : '';
  const illness = typeof c.illness === 'string' ? c.illness : prevIll;
  // regular supplements carry over from the last check-in (≤ 3 days), melatonin does not
  const prevSupp = !Array.isArray(c.supplements) && prevCheck && Array.isArray(prevCheck.supplements) && (toDate(c.date) - toDate(prevCheck.date)) <= 3 * 86_400_000
    ? prevCheck.supplements.filter((k) => SUPPLEMENTS[k]?.carry) : null;
  const supp = Array.isArray(c.supplements) ? c.supplements : prevSupp || [];
  // complaints carry over from a recent check-in (≤ 3 days): ongoing issues are common, change them if it got better
  const prevComp = !Array.isArray(c.complaints) && prevCheck && Array.isArray(prevCheck.complaints) && prevCheck.complaints.length && (toDate(c.date) - toDate(prevCheck.date)) <= 3 * 86_400_000 ? prevCheck.complaints : null;
  const comps = Array.isArray(c.complaints) ? c.complaints : prevComp || [];
  const painOf = (k) => comps.find((x) => x.region === k)?.pain ?? null;
  const asked = askedSupplements(repo.setting('supplementAsk'));
  const chipKeys = Object.keys(SUPPLEMENTS).filter((k) => !asked.includes(k));
  const askVal = (k) => (Array.isArray(c.supplements) ? (c.supplements.includes(k) ? 'yes' : 'no') : '');
  const stdDoses = repo.setting('supplementDoses') || {};
  const dayDoses = { ...stdDoses, ...(c.supplementDoses || {}) };
  const differs = Object.entries(c.supplementDoses || {}).some(([k, d]) => doseText(k, d) !== doseText(k, stdDoses[k]));
  const stdSummary = chipKeys.filter((k) => doseText(k, stdDoses[k])).map((k) => `${SUPPLEMENTS[k].label} ${doseText(k, stdDoses[k])}`).join(' · ');
  view.innerHTML = String(html`
    ${topbar(existing ? `Check-in ${formatDate(c.date)}` : 'Täglicher Check-in', { back: backTo(params, '#/analysis/recovery') })}
    <form class="card form" id="ci-form" novalidate>
      ${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(c.date), required: true, max: toDateInput(new Date()) })}
      <fieldset class="field ill-field"><legend>Gesundheit</legend>
        <div class="ill-grid">${[['', 'Gesund', 'alles normal'], ...Object.entries(ILLNESS).map(([k, x]) => [k, x.label, x.hint])].map(([k, l, h]) => html`<label class="ill-opt"><input type="radio" name="illness" value="${k}" ${k === illness ? html`checked` : ''}><span><b>${l}</b><small>${h}</small></span></label>`)}</div>
        ${prevIll && typeof c.illness !== 'string' ? html`<p class="small muted" style="margin:8px 0 0">Vom letzten Check-in übernommen – bitte anpassen, wenn es sich geändert hat.</p>` : ''}
      </fieldset>
      ${asked.length ? html`<fieldset class="field supp-field ask-field"><legend>Gestern zum Schlafen genommen?</legend>
        ${asked.map((k) => html`<div class="ask-row" data-ask="${k}"><span class="ask-label">${SUPPLEMENTS[k].label}</span>
          <div class="ask-opts">${[['no', 'Nein'], ['yes', 'Ja']].map(([v, l]) => html`<label class="ask-opt"><input type="radio" name="ask_${k}" value="${v}" ${askVal(k) === v ? html`checked` : ''}><span>${l}</span></label>`)}</div>
          <div class="ask-dose" ${askVal(k) === 'yes' ? '' : html`hidden`}>${doseFields([k], dayDoses)}</div></div>`)}
      </fieldset>` : ''}
      <fieldset class="field supp-field"><legend>Gestern genommen</legend>
        <div class="supp-grid">${chipKeys.map((k) => [k, SUPPLEMENTS[k]]).map(([k, x]) => html`<label class="supp-opt"><input type="checkbox" name="supp_${k}" ${supp.includes(k) ? html`checked` : ''}><span>${x.label}${x.detail ? html`<small>${x.detail}</small>` : ''}</span></label>`)}</div>
        ${prevSupp?.length ? html`<p class="small muted" style="margin:8px 0 0">Regelmäßiges vom letzten Check-in übernommen – abwählen, was du gestern nicht genommen hast.</p>` : ''}
        <details class="dose-edit"${differs ? html` open` : ''}><summary>${stdSummary ? 'Menge gestern anders?' : 'Menge eintragen (optional)'}</summary>
          <p class="small muted" style="margin:8px 0 8px">${stdSummary ? `Standard: ${stdSummary}. Gespeichert wird nur für angehakte Mittel.` : 'Tipp: Leg deine übliche Menge einmal fest, dann musst du hier nichts mehr eintippen.'} <a href="#/profile/supplements?back=${encodeURIComponent('#/recovery/checkin')}">Standard festlegen</a></p>
          ${doseFields(chipKeys, dayDoses)}
        </details>
      </fieldset>
      <details class="field complaints"${comps.length ? raw(' open') : ''}><summary>Beschwerden / Schmerzen${comps.length ? ` (${comps.length})` : ' (optional)'}</summary>
        <p class="small muted" style="margin:8px 0 8px">Stelle antippen, dann Stärke wählen (1 = kaum spürbar, 10 = stark).</p>
        <div class="supp-grid">${Object.entries(COMPLAINT_REGIONS).map(([k, l]) => html`<label class="supp-opt"><input type="checkbox" name="cmp_${k}" ${painOf(k) ? raw('checked') : ''}><span>${l}</span></label>`)}</div>
        <div class="cmp-rows">${Object.entries(COMPLAINT_REGIONS).map(([k, l]) => html`<div class="cmp-row" data-cmp="${k}" ${painOf(k) ? '' : raw('hidden')}><span>${l}</span><select class="input" name="cmpPain_${k}" aria-label="Stärke ${l}"><option value="">Stärke …</option>${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => html`<option value="${n}" ${painOf(k) === n ? raw('selected') : ''}>${n}</option>`)}</select></div>`)}</div>
        ${prevComp ? html`<p class="small muted" style="margin:8px 0 0">Vom letzten Check-in übernommen – abwählen, wenn es weg ist.</p>` : ''}
      </details>
      <div>${WELLNESS_FIELDS.map((f) => scale({ label: f.label, name: f.key, value: c[f.key] ?? null, hint: f.hint }))}</div>
      <details class="lifestyle"${lifestyleOpen ? raw(' open') : ''}><summary>Alltag: Koffein, Alkohol, spätes Essen, Lernen, Schritte (optional)</summary>
        ${LIFESTYLE_FIELDS.filter((f) => !(f.key === 'steps' && healthSteps)).map((f) => input({ label: f.label, name: f.key, value: isNum(c[f.key]) ? String(c[f.key]) : '', type: 'integer', hint: f.hint }))}
        ${healthSteps ? html`<p class="note">Schritte gestern: ${fmt(healthSteps.value)} (aus Apple Health)</p>` : ''}
        ${Object.entries(LIFESTYLE_FLAGS).map(([k, f]) => checkbox({ label: `${f.label} (gestern)`, name: k, checked: c[k] === true }))}
        ${checkbox({ label: 'Ich bin gerade in einer Lern- oder Prüfungsphase', name: 'examPhase', checked: examDefault })}
      </details>
      ${textarea({ label: 'Notiz', name: 'notes', value: c.notes })}
      <p class="note">Pro Tag gibt es genau einen Check-in. Ein erneutes Speichern für denselben Tag aktualisiert ihn.</p>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#ci-form');
  bindScales(form);
  form.querySelectorAll('input[name^="cmp_"]').forEach((cb) => cb.addEventListener('change', () => {
    const row = form.querySelector(`.cmp-row[data-cmp="${cb.name.slice(4)}"]`); row.hidden = !cb.checked;
    if (cb.checked) row.querySelector('select').focus();
  }));
  form.querySelectorAll('.ask-row').forEach((row) => row.addEventListener('change', () => {
    const yes = row.querySelector('input[value=yes]').checked;
    row.querySelector('.ask-dose').hidden = !yes;
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const rec = { ...c, id: c.id || undefined, date: iso(readDate(v.date, existing ? `${toDate(c.date).getHours()}:${toDate(c.date).getMinutes()}` : `${new Date().getHours()}:${new Date().getMinutes()}`)), notes: v.notes };
      for (const f of WELLNESS_FIELDS) { if (!v[f.key]) fail(`Bitte „${f.label}“ bewerten.`, f.key); rec[f.key] = Number(v[f.key]); }
      for (const f of LIFESTYLE_FIELDS) { if (f.key in v) rec[f.key] = readNumber(v[f.key], { field: f.key, label: f.label, integer: true, min: f.min, max: f.max }); }
      rec.examPhase = Boolean(v.examPhase);
      rec.illness = v.illness || '';
      for (const k of asked) if (!v[`ask_${k}`]) fail(`Bitte angeben, ob du gestern ${SUPPLEMENTS[k].label} genommen hast.`, `ask_${k}`);
      rec.supplements = Object.keys(SUPPLEMENTS).filter((k) => (asked.includes(k) ? v[`ask_${k}`] === 'yes' : v[`supp_${k}`]));
      const doses = readDoses(form, rec.supplements, { basis: stdDoses.magnesium?.basis || null });
      if (Object.keys(doses).length) rec.supplementDoses = doses; else delete rec.supplementDoses;
      for (const k of Object.keys(LIFESTYLE_FLAGS)) rec[k] = Boolean(v[k]);
      rec.complaints = Object.keys(COMPLAINT_REGIONS).filter((k) => v[`cmp_${k}`]).map((k) => {
        if (!v[`cmpPain_${k}`]) fail(`Bitte die Stärke für „${COMPLAINT_REGIONS[k]}“ wählen.`, `cmpPain_${k}`);
        return { region: k, pain: Number(v[`cmpPain_${k}`]) };
      });
      await repo.save('wellness', rec);
      toast('Check-in gespeichert.');
      location.hash = backTo(params, '#/analysis/recovery');
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'wellness', id: c.id, what: 'Check-in', back: '#/analysis/recovery' });
  return { keep: true };
}

/** Generic single measurement editor (any kind). */
export function renderMeasurementEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('measurements', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/home' })}<div class="card">Messwert nicht gefunden.</div>`); return; }
  const kind = existing?.kind || params.query.kind || 'hrv';
  const m = existing ? structuredClone(existing) : { id: null, kind, value: null, unit: MEASUREMENT_KINDS[kind]?.unit || '', measuredAt: iso(new Date()), origin: 'manual', externalID: null, isEstimate: false };
  const groupHome = (k) => (MEASUREMENT_KINDS[k]?.group === 'body' ? '#/analysis/body' : '#/analysis/recovery');
  const back = backTo(params, groupHome(m.kind));
  const d = toDate(m.measuredAt);
  view.innerHTML = String(html`
    ${topbar(existing ? MEASUREMENT_KINDS[m.kind].label : 'Messwert erfassen', { back })}
    <form class="card form" id="m-form" novalidate>
      ${existing && m.origin !== 'manual' ? html`<div class="banner-strip">${icon('info')}<div class="grow small">Importiert aus ${ORIGIN_LABELS[m.origin] || m.origin}${m.isEstimate ? ' (von der Quelle geschätzt)' : ''}. Deine Korrektur bleibt erhalten und wird bei späteren Synchronisationen nicht überschrieben.</div></div>` : ''}
      ${select({ label: 'Messwert', name: 'kind', value: m.kind, options: Object.entries(MEASUREMENT_KINDS).map(([k, x]) => [k, `${x.label}${x.unit ? ` (${x.unit})` : ''}`]) })}
      ${input({ label: 'Wert', name: 'value', value: isNum(m.value) ? String(m.value).replace('.', ',') : '', type: 'decimal', required: true })}
      <div class="field-row">${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(m.measuredAt), required: true })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, required: true })}</div>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#m-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const rec = { ...m, id: m.id || undefined, kind: v.kind, unit: MEASUREMENT_KINDS[v.kind].unit, value: readNumber(v.value, { field: 'value', label: 'Wert', required: true }), measuredAt: iso(readDate(v.date, v.time)) };
      // A corrected imported value is protected from being overwritten by a later sync.
      if (existing && m.origin !== 'manual') rec.editedByUser = true;
      await repo.save('measurements', rec);
      toast('Messwert gespeichert.');
      location.hash = backTo(params, groupHome(rec.kind));
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'measurements', id: m.id, what: 'Messwert', back });
  return { keep: true };
}

export { raw };
