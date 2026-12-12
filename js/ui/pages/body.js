// Body composition: weight, body fat, fat-free and muscle mass. Only values that exist are shown;
// weekly mean weight requires at least two readings in that week. No photos, no circumferences.
import { html, icon, topbar, toast, metric, emptyState, changeText } from '../dom.js';
import { input, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { chart } from '../charts.js';
import { fmt, isNum, uuid } from '../../core/util.js';
import { toDateInput, iso, formatDate, formatDateTime, toDate, lastDays, inRange } from '../../core/dates.js';
import { BODY_KINDS, MEASUREMENT_KINDS, ORIGIN_LABELS } from '../../core/model.js';
import { bodyComposition, weeklyBodyWeight, weighInStatus } from '../../core/analytics/nutrition.js';
import { demoBanner, backTo } from './shared.js';

export function renderBody(view, { repo, params }) {
  const data = repo.snapshot();
  const days = Number(params.query.days || 90);
  const r = lastDays(days);
  const inR = data.measurements.filter((m) => BODY_KINDS.includes(m.kind) && inRange(m.measuredAt, r));
  const comp = bodyComposition(inR);
  const weekly = weeklyBodyWeight(inR);
  const weigh = weighInStatus(data.measurements);
  const latest = comp.latest;
  const list = data.measurements.filter((m) => BODY_KINDS.includes(m.kind)).sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt)).slice(0, 20);
  const raw = (k) => inR.filter((m) => m.kind === k).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
  const cards = [];
  if (latest && isNum(latest.weightKg)) cards.push(metric('Gewicht', fmt(latest.weightKg, 1), { unit: 'kg', sub: html`${changeText(comp.weightChangeKg, { unit: 'kg', digits: 1 })} im Zeitraum` }));
  if (latest && isNum(latest.bodyFatPercent)) cards.push(metric('Körperfett', fmt(latest.bodyFatPercent, 1), { unit: '%', sub: html`${changeText(comp.bodyFatChangePercentagePoints, { unit: 'Pp.', digits: 1 })}` }));
  if (latest && isNum(latest.fatFreeMassKg)) cards.push(metric('Fettfreie Masse', fmt(latest.fatFreeMassKg, 1), { unit: 'kg', sub: latest.derivedFatFreeMass ? 'berechnet aus Gewicht & KF %' : 'gemessen' }));
  if (latest && isNum(latest.muscleMassKg)) cards.push(metric('Muskelmasse', fmt(latest.muscleMassKg, 1), { unit: 'kg', sub: html`${changeText(comp.muscleMassChangeKg, { unit: 'kg', digits: 1 })}` }));

  view.innerHTML = String(html`
    ${topbar('Körper', { back: '#/home', actions: html`<a class="btn primary small" href="#/body/new">${icon('plus')}Messung</a>` })}
    ${demoBanner(repo)}
    <div class="chips" style="margin-bottom:12px">${[30, 90, 180, 365].map((d) => html`<a class="chip" href="#/body?days=${d}" aria-pressed="${d === days}">${d} Tage</a>`)}</div>
    <div class="banner-strip ${weigh.done ? '' : 'warn'}">${icon('scale')}<div class="grow"><strong>Diese Woche ${weigh.count} von ${weigh.target} Wiegungen</strong><p class="small muted">Empfehlung: zweimal pro Woche morgens nüchtern wiegen, damit ein Wochenmittel entsteht.</p></div></div>
    ${cards.length ? html`<div class="card"><h2>Aktuell${latest ? ` · ${formatDate(latest.date)}` : ''}</h2><div class="metrics">${cards}</div>
      ${latest?.hasEstimate ? html`<p class="note">Enthält geschätzte Werte einer Quelle.</p>` : ''}</div>` : html`<div class="card">${emptyState('Im Zeitraum sind keine Körperwerte erfasst.', { href: '#/body/new', label: 'Messung eintragen' })}</div>`}
    ${weekly.length ? html`<div class="card"><h2>Wochenmittel Körpergewicht</h2>
      ${chart({ type: 'line', series: [{ name: 'Wochenmittel', points: weekly.map((w) => ({ x: w.weekStart, y: w.averageKg, note: `${w.readingCount} Messungen` })) }], yUnit: 'kg', yFormat: (v) => fmt(v, 1), xHeader: 'Woche ab', ariaLabel: 'Wöchentliches Durchschnittsgewicht' })}
      <p class="note">Nur Wochen mit mindestens zwei Messungen erhalten einen Mittelwert; andere Wochen bleiben leer.</p></div>` : ''}
    ${BODY_KINDS.filter((k) => raw(k).length).map((k) => html`<div class="card"><h2>${MEASUREMENT_KINDS[k].label}</h2>
      ${chart({ type: 'line', series: [{ name: MEASUREMENT_KINDS[k].label, slot: k === 'bodyWeight' ? 0 : k === 'bodyFatPercent' ? 1 : 2, points: raw(k).map((m) => ({ x: m.measuredAt, y: m.value, note: ORIGIN_LABELS[m.origin] || m.origin })) }], yUnit: MEASUREMENT_KINDS[k].unit, yFormat: (v) => fmt(v, 1), height: 170, ariaLabel: `${MEASUREMENT_KINDS[k].label} Einzelmessungen` })}</div>`)}
    <div class="card"><h2>Letzte Messungen</h2>
      ${list.length ? html`<ul class="list">${list.map((m) => html`<li><a class="list-item" href="#/measurement/${m.id}"><div class="li-main"><div class="li-title">${MEASUREMENT_KINDS[m.kind].label}</div><div class="li-sub">${formatDateTime(m.measuredAt)} · ${ORIGIN_LABELS[m.origin] || m.origin}${m.isEstimate ? ' · geschätzt' : ''}</div></div><div class="li-value">${fmt(m.value, 1)} ${MEASUREMENT_KINDS[m.kind].unit}</div></a></li>`)}</ul>` : emptyState('Noch keine Messungen.')}
    </div>
  `);
}

export function renderBodyEntry(view, { repo, params }) {
  const now = new Date();
  view.innerHTML = String(html`
    ${topbar('Körpermessung', { back: backTo(params, '#/body') })}
    <form class="card form" id="b-form" novalidate>
      <div class="field-row">${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(now), required: true })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, required: true })}</div>
      ${input({ label: 'Körpergewicht (kg)', name: 'bodyWeight', type: 'decimal', hint: 'Möglichst morgens nüchtern, gleiche Waage.' })}
      ${input({ label: 'Körperfett (%)', name: 'bodyFatPercent', type: 'decimal' })}
      <div class="field-row">${input({ label: 'Muskelmasse (kg)', name: 'muscleMass', type: 'decimal' })}${input({ label: 'Fettfreie Masse (kg)', name: 'fatFreeMass', type: 'decimal' })}</div>
      <p class="note">Nur ausgefüllte Felder werden gespeichert. Leere Felder bedeuten „nicht gemessen“.</p>
      <button class="btn primary" type="submit">${icon('check')}Speichern</button>
    </form>`);
  const form = view.querySelector('#b-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const at = iso(readDate(v.date, v.time));
      const recs = [];
      for (const k of BODY_KINDS) {
        const val = readNumber(v[k], { field: k, label: MEASUREMENT_KINDS[k].label, min: 0.1 });
        if (val !== null) recs.push({ id: uuid(), kind: k, value: val, unit: MEASUREMENT_KINDS[k].unit, measuredAt: at, origin: 'manual', externalID: null, isEstimate: false });
      }
      if (!recs.length) fail('Bitte mindestens einen Wert eintragen.', 'bodyWeight');
      await repo.saveMany('measurements', recs);
      toast(`${recs.length} Messwert${recs.length > 1 ? 'e' : ''} gespeichert.`);
      location.hash = backTo(params, '#/body');
    } catch (err) { showError(form, err); }
  });
  return { keep: true };
}
