// Recovery: daily check-in (subjective 1–10), device/manual recovery metrics and the generic measurement editor.
import { html, icon, topbar, toast, metric, emptyState, raw } from '../dom.js';
import { input, select, textarea, checkbox, scale, bindScales, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { chart } from '../charts.js';
import { fmt, isNum, mean } from '../../core/util.js';
import { toDateInput, iso, formatDate, formatWeekdayDate, lastDays, toDate, dayKey, inRange } from '../../core/dates.js';
import { WELLNESS_FIELDS, LIFESTYLE_FIELDS, MEASUREMENT_KINDS, RECOVERY_KINDS, ORIGIN_LABELS } from '../../core/model.js';
import { wellnessAverages } from '../../core/analytics/coach.js';
import { bindDelete, demoBanner, backTo } from './shared.js';

const series = (data, kind, r) => data.measurements.filter((m) => m.kind === kind && inRange(m.measuredAt, r)).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));

export function renderRecovery(view, { repo, params }) {
  const data = repo.snapshot();
  const days = Number(params.query.days || 30);
  const r = lastDays(days);
  const today = data.wellness.find((c) => dayKey(c.date) === dayKey(new Date()));
  const checks = data.wellness.filter((c) => inRange(c.date, r)).sort((a, b) => toDate(a.date) - toDate(b.date));
  const avg = wellnessAverages(checks);
  const kinds = RECOVERY_KINDS.filter((k) => series(data, k, r).length);
  const latest = (k) => series(data, k, r).at(-1);
  const recent = data.wellness.slice().sort((a, b) => toDate(b.date) - toDate(a.date)).slice(0, 10);

  view.innerHTML = String(html`
    ${topbar('Recovery', { back: '#/home', actions: html`<a class="btn small" href="#/measurement/new?kind=hrv">${icon('plus')}Messwert</a>` })}
    ${demoBanner(repo)}
    <div class="chips" style="margin-bottom:12px">${[7, 30, 90].map((d) => html`<a class="chip" href="#/recovery?days=${d}" aria-pressed="${d === days}">${d} Tage</a>`)}</div>
    <div class="card"><div class="card-head"><h2>${icon('heart')} Heutiger Check-in</h2><a class="btn small ${today ? '' : 'primary'}" href="#/recovery/checkin">${today ? 'Ändern' : 'Jetzt eintragen'}</a></div>
      ${today ? html`<div class="metrics">${WELLNESS_FIELDS.map((f) => metric(f.label, today[f.key], { unit: '/10' }))}</div>` : html`<p class="muted small">Heute noch kein Check-in. Subjektive Werte (1–10) ergänzen Gerätedaten, ersetzen sie aber nicht.</p>`}
    </div>
    ${avg ? html`<div class="card"><h2>Check-in-Mittelwerte (${days} Tage)</h2>
      <div class="metrics">${WELLNESS_FIELDS.map((f) => metric(f.label, fmt(avg[f.key === 'fatigue' ? 'fatigue' : f.key], 1), { unit: '/10' }))}</div>
      <p class="note">${avg.checkInCount} Check-ins an ${days} Tagen. Tage ohne Check-in fließen nicht als Wert ein.</p>
      ${chart({ type: 'line', series: [
        { name: 'Müdigkeit', points: checks.map((c) => ({ x: c.date, y: c.fatigue })) },
        { name: 'Beinermüdung', points: checks.map((c) => ({ x: c.date, y: c.legFatigue })) },
        { name: 'Schlafqualität', points: checks.map((c) => ({ x: c.date, y: c.sleepQuality })) }
      ], yUnit: '/10', ariaLabel: 'Verlauf subjektiver Check-in-Werte' })}
    </div>` : ''}
    <div class="card"><div class="card-head"><h2>Messwerte</h2><a class="small" href="#/measurements?group=recovery&back=%23%2Frecovery">Bearbeiten ${icon('chevron', { size: 12 })}</a></div>
      ${kinds.length ? html`<div class="metrics">${kinds.map((k) => { const m = latest(k); return metric(MEASUREMENT_KINDS[k].label, fmt(m.value, k === 'sleepDuration' || k === 'respiratoryRate' ? 1 : 0), { unit: MEASUREMENT_KINDS[k].unit, est: m.isEstimate, sub: `${formatDate(m.measuredAt)} · ${ORIGIN_LABELS[m.origin] || m.origin}` }); })}</div>`
        : html`<p class="muted small">Keine HRV-, Recovery-, Ruhepuls- oder Schlafwerte im Zeitraum. Du kannst sie manuell eintragen oder einen WHOOP-CSV-Export importieren.</p><div class="btn-row"><a class="btn small" href="#/measurement/new?kind=hrv">Manuell eintragen</a><a class="btn small" href="#/profile/import">CSV importieren</a></div>`}
    </div>
    ${kinds.map((k) => { const s = series(data, k, r); return html`<div class="card"><h2>${MEASUREMENT_KINDS[k].label}</h2>
      ${chart({ type: 'line', series: [{ name: MEASUREMENT_KINDS[k].label, points: s.map((m) => ({ x: m.measuredAt, y: m.value, note: m.isEstimate ? 'geschätzt' : (ORIGIN_LABELS[m.origin] || m.origin) })) }], yUnit: MEASUREMENT_KINDS[k].unit, height: 170, ariaLabel: `${MEASUREMENT_KINDS[k].label} Verlauf` })}
      <p class="note">${s.length} Messungen · Ø ${fmt(mean(s.map((m) => m.value)), 1)} ${MEASUREMENT_KINDS[k].unit}. Fehlende Tage werden nicht aufgefüllt.</p></div>`; })}
    <div class="card"><h2>Letzte Check-ins</h2>
      ${recent.length ? html`<ul class="list">${recent.map((c) => html`<li><a class="list-item" href="#/recovery/checkin?id=${c.id}"><div class="li-main"><div class="li-title">${formatWeekdayDate(c.date)}</div>
        <div class="li-sub">Müdigkeit ${c.fatigue} · Muskelkater ${c.soreness} · Motivation ${c.motivation} · Beine ${c.legFatigue} · Oberkörper ${c.upperBodyFatigue} · Schlaf ${c.sleepQuality}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>` : emptyState('Noch keine Check-ins.', { href: '#/recovery/checkin', label: 'Check-in' })}
    </div>
  `);
}

export function renderCheckIn(view, { repo, params }) {
  const existing = params.query.id ? repo.get('wellness', params.query.id) : repo.data.wellness.find((c) => dayKey(c.date) === dayKey(new Date()));
  const c = existing ? structuredClone(existing) : { id: null, date: iso(new Date()), notes: '' };
  const prevCheck = repo.data.wellness.filter((w) => w.id !== c.id && toDate(w.date) < toDate(c.date)).sort((a, b) => toDate(b.date) - toDate(a.date))[0];
  const examDefault = typeof c.examPhase === 'boolean' ? c.examPhase : Boolean(prevCheck?.examPhase);
  const yKey = dayKey(new Date(toDate(c.date).getTime() - 86_400_000));
  const healthSteps = repo.data.measurements.find((m) => m.kind === 'steps' && dayKey(m.measuredAt) === yKey) || null;
  const lifestyleOpen = LIFESTYLE_FIELDS.some((f) => isNum(c[f.key])) || examDefault;
  view.innerHTML = String(html`
    ${topbar(existing ? `Check-in ${formatDate(c.date)}` : 'Täglicher Check-in', { back: backTo(params, '#/recovery') })}
    <form class="card form" id="ci-form" novalidate>
      ${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(c.date), required: true, max: toDateInput(new Date()) })}
      <div>${WELLNESS_FIELDS.map((f) => scale({ label: f.label, name: f.key, value: c[f.key] ?? null, hint: f.hint }))}</div>
      <details class="lifestyle"${lifestyleOpen ? raw(' open') : ''}><summary>Alltag: Koffein, Alkohol, Lernen, Schritte (optional)</summary>
        ${LIFESTYLE_FIELDS.filter((f) => !(f.key === 'steps' && healthSteps)).map((f) => input({ label: f.label, name: f.key, value: isNum(c[f.key]) ? String(c[f.key]) : '', type: 'integer', hint: f.hint }))}
        ${healthSteps ? html`<p class="note">Schritte gestern: ${fmt(healthSteps.value)} (aus Apple Health)</p>` : ''}
        ${checkbox({ label: 'Ich bin gerade in einer Lern- oder Prüfungsphase', name: 'examPhase', checked: examDefault })}
      </details>
      ${textarea({ label: 'Notiz', name: 'notes', value: c.notes })}
      <p class="note">Pro Tag gibt es genau einen Check-in. Ein erneutes Speichern für denselben Tag aktualisiert ihn.</p>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#ci-form');
  bindScales(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const rec = { ...c, id: c.id || undefined, date: iso(readDate(v.date, existing ? `${toDate(c.date).getHours()}:${toDate(c.date).getMinutes()}` : `${new Date().getHours()}:${new Date().getMinutes()}`)), notes: v.notes };
      for (const f of WELLNESS_FIELDS) { if (!v[f.key]) fail(`Bitte „${f.label}“ bewerten.`, f.key); rec[f.key] = Number(v[f.key]); }
      for (const f of LIFESTYLE_FIELDS) { if (f.key in v) rec[f.key] = readNumber(v[f.key], { field: f.key, label: f.label, integer: true, min: f.min, max: f.max }); }
      rec.examPhase = Boolean(v.examPhase);
      await repo.save('wellness', rec);
      toast('Check-in gespeichert.');
      location.hash = backTo(params, '#/recovery');
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'wellness', id: c.id, what: 'Check-in', back: '#/recovery' });
  return { keep: true };
}

/** Generic single measurement editor (any kind). */
export function renderMeasurementEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('measurements', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/home' })}<div class="card">Messwert nicht gefunden.</div>`); return; }
  const kind = existing?.kind || params.query.kind || 'hrv';
  const m = existing ? structuredClone(existing) : { id: null, kind, value: null, unit: MEASUREMENT_KINDS[kind]?.unit || '', measuredAt: iso(new Date()), origin: 'manual', externalID: null, isEstimate: false };
  const groupHome = (k) => (MEASUREMENT_KINDS[k]?.group === 'body' ? '#/analysis/body' : '#/recovery');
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
