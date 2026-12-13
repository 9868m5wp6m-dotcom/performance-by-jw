// Analyse → Körper: current weight, 7-day mean, change and pace, weight history, other body values,
// and the latest measurements with a direct way to correct or delete them.
import { html, icon, metric, emptyState } from '../dom.js';
import { chart } from '../charts.js';
import { fmt, fmtSigned, isNum } from '../../core/util.js';
import { formatDate, formatDateTime, formatShortDate, toDate, lastDays, inRange } from '../../core/dates.js';
import { BODY_KINDS, MEASUREMENT_KINDS, ORIGIN_LABELS } from '../../core/model.js';
import { bodyComposition, weighInStatus } from '../../core/analytics/nutrition.js';
import { weightOverview } from '../../core/analytics/body.js';

const RANGES = [[30, '30 T'], [90, '90 T'], [180, '6 M'], [365, '1 J'], [3650, 'Alles']];
const ageText = (d) => (d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`);

export function bodyTab({ repo, params }) {
  const days = Number(params.query.days) || 90;
  const data = repo.snapshot();
  const now = new Date();
  const w = weightOverview(data.measurements, { days, now });
  const weigh = weighInStatus(data.measurements, now);
  const r = lastDays(days);
  const inR = data.measurements.filter((m) => BODY_KINDS.includes(m.kind) && inRange(m.measuredAt, r));
  const comp = bodyComposition(inR);
  const latest = comp.latest;
  const series = (k) => inR.filter((m) => m.kind === k).sort((a, b) => toDate(a.measuredAt) - toDate(b.measuredAt));
  const others = BODY_KINDS.filter((k) => k !== 'bodyWeight' && series(k).length);
  const recent = data.measurements.filter((m) => BODY_KINDS.includes(m.kind)).sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt)).slice(0, 8);
  const back = encodeURIComponent(`#/analysis/body${days !== 90 ? `?days=${days}` : ''}`);
  const pace = isNum(w.perWeek) ? (Math.abs(w.perWeek) < 0.1 ? 'stabil' : `${fmtSigned(w.perWeek, 2)} kg pro Woche`) : '';

  return { html: html`
    <div class="chips" style="margin-bottom:12px" role="group" aria-label="Zeitraum">${RANGES.map(([d, l]) => html`<a class="chip" href="#/analysis/body?days=${d}" aria-pressed="${d === days}">${l}</a>`)}</div>
    ${w.latest ? html`
    <div class="card">
      <div class="card-head"><h2>${icon('scale')} Körpergewicht</h2><a class="btn primary small" href="#/body/new?back=${back}">${icon('plus')}Wiegen</a></div>
      <div class="weight-hero"><span class="weight-now">${fmt(w.latest.kg, 1)}</span><span class="weight-unit">kg</span></div>
      <p class="small muted" style="margin:0 0 12px">Zuletzt gewogen ${ageText(w.latest.ageDays)} (${formatDateTime(w.latest.at)}) · ${ORIGIN_LABELS[w.latest.origin] || w.latest.origin}</p>
      <div class="metrics">
        ${metric('7-Tage-Schnitt', isNum(w.avg7) ? fmt(w.avg7, 1) : '—', { unit: 'kg', sub: isNum(w.avg7) ? 'glättet Tagesschwankungen' : 'keine Messung in den letzten 7 Tagen' })}
        ${metric('Veränderung', isNum(w.change) ? fmtSigned(w.change, 1) : '—', { unit: 'kg', sub: isNum(w.change) ? `im Zeitraum (7-Tage-Schnitt)` : 'zu wenige Messungen' })}
        ${metric('Tempo', isNum(w.perWeek) ? (Math.abs(w.perWeek) < 0.1 ? '±0' : fmtSigned(w.perWeek, 2)) : '—', { unit: isNum(w.perWeek) ? 'kg/Wo.' : '', sub: pace ? (pace === 'stabil' ? 'Gewicht stabil' : 'Trend im Zeitraum') : 'ab 4 Wiegetagen über 10 Tage' })}
        ${metric('Spanne', isNum(w.min) ? `${fmt(w.min, 1)}–${fmt(w.max, 1)}` : '—', { unit: 'kg', sub: `${w.count} Messungen im Zeitraum` })}
      </div>
    </div>
    ${w.series.length > 1 ? html`<div class="card"><h2>Verlauf</h2>
      ${chart({ type: 'line', height: 210, series: [
        { name: 'Gewogen', slot: 1, points: w.series.map((d) => ({ x: d.date.toISOString(), y: d.kg, note: d.n > 1 ? `Mittel aus ${d.n} Messungen` : '' })) },
        { name: '7-Tage-Schnitt', slot: 0, points: w.series.filter((d) => isNum(d.avg7)).map((d) => ({ x: d.date.toISOString(), y: d.avg7 })) }
      ], yUnit: 'kg', yFormat: (v) => fmt(v, 1), ariaLabel: 'Körpergewicht: Einzelwerte und 7-Tage-Schnitt' })}
      <p class="note">Mehrere Messungen an einem Tag zählen als Tagesmittel. Der 7-Tage-Schnitt zeigt den Trend ohne Wasser- und Essensschwankungen.</p></div>`
    : html`<div class="card"><p class="small muted" style="margin:0">Für einen Verlauf braucht es mindestens zwei Wiegetage im Zeitraum.</p></div>`}`
    : html`<div class="card">${emptyState('Noch kein Körpergewicht erfasst. Wiegen landet über Apple Health auch automatisch hier.', { href: `#/body/new?back=${back}`, label: 'Gewicht eintragen' })}</div>`}

    <div class="banner-strip ${weigh.done ? '' : 'warn'}">${icon('scale')}<div class="grow"><strong>Diese Woche ${weigh.count} von ${weigh.target} Wiegungen</strong><p class="small muted">Am besten zweimal pro Woche morgens nüchtern, gleiche Waage.</p></div></div>

    ${latest && (isNum(latest.bodyFatPercent) || isNum(latest.fatFreeMassKg) || isNum(latest.muscleMassKg)) ? html`<div class="card"><h2>Körperzusammensetzung · ${formatDate(latest.date)}</h2><div class="metrics">
      ${isNum(latest.bodyFatPercent) ? metric('Körperfett', fmt(latest.bodyFatPercent, 1), { unit: '%', sub: isNum(comp.bodyFatChangePercentagePoints) ? `${fmtSigned(comp.bodyFatChangePercentagePoints, 1)} Pp. im Zeitraum` : '' }) : ''}
      ${isNum(latest.fatFreeMassKg) ? metric('Fettfreie Masse', fmt(latest.fatFreeMassKg, 1), { unit: 'kg', sub: latest.derivedFatFreeMass ? 'berechnet aus Gewicht & KF %' : 'gemessen' }) : ''}
      ${isNum(latest.muscleMassKg) ? metric('Muskelmasse', fmt(latest.muscleMassKg, 1), { unit: 'kg', sub: isNum(comp.muscleMassChangeKg) ? `${fmtSigned(comp.muscleMassChangeKg, 1)} kg im Zeitraum` : '' }) : ''}
    </div>${latest.hasEstimate ? html`<p class="note">Enthält geschätzte Werte einer Quelle.</p>` : ''}</div>` : ''}
    ${others.map((k) => html`<div class="card"><h2>${MEASUREMENT_KINDS[k].label}</h2>
      ${chart({ type: 'line', height: 160, series: [{ name: MEASUREMENT_KINDS[k].label, slot: k === 'bodyFatPercent' ? 1 : 2, points: series(k).map((m) => ({ x: m.measuredAt, y: m.value, note: ORIGIN_LABELS[m.origin] || m.origin })) }], yUnit: MEASUREMENT_KINDS[k].unit, yFormat: (v) => fmt(v, 1), ariaLabel: `${MEASUREMENT_KINDS[k].label} im Zeitraum` })}</div>`)}

    <div class="card">
      <div class="card-head"><h2>Letzte Messungen</h2><a class="btn small" href="#/measurements?group=body&back=${back}">${icon('edit')}Alle bearbeiten</a></div>
      ${recent.length ? html`<ul class="list">${recent.map((m) => html`<li><a class="list-item" href="#/measurement/${m.id}?back=${back}"><div class="li-main"><div class="li-title">${MEASUREMENT_KINDS[m.kind].label}</div><div class="li-sub">${formatShortDate(m.measuredAt)} · ${ORIGIN_LABELS[m.origin] || m.origin}${m.isEstimate ? ' · geschätzt' : ''}</div></div><div class="li-value">${fmt(m.value, 1)} ${MEASUREMENT_KINDS[m.kind].unit}</div>${icon('chevron')}</a></li>`)}</ul>
        <p class="note">Antippen zum Korrigieren oder Löschen.</p>` : html`<p class="small muted">Noch keine Messungen.</p>`}
    </div>` };
}
