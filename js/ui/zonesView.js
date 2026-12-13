// Shared views for heart-rate zones: weekly stacked bars (low / moderate / high), distribution, targets.
// Ordered intensity uses one blue ramp (light = locker → dark = hart); every value is also printed
// and a table view exists, so colour is never the only carrier of meaning.
import { html, raw } from './dom.js';
import { fmt, isNum } from '../core/util.js';
import { formatShortDate } from '../core/dates.js';
import { BANDS, ZONES, zoneTargetCheck } from '../core/analytics/zones.js';
import { ZONE_GUIDE, ZONE_NOTES } from '../core/analytics/zonePlan.js';

const BAND_KEYS = Object.keys(BANDS);
export const fmtMin = (m) => { if (!isNum(m)) return '—'; const t = Math.round(m); return t >= 90 ? `${fmt(Math.floor(t / 60))} h ${String(t % 60).padStart(2, '0')}` : `${fmt(t)} min`; };

export function bandLegend() {
  return html`<div class="chart-legend">${BAND_KEYS.map((k) => html`<span><i class="band-${k}"></i>${BANDS[k].label}</span>`)}</div>`;
}

/** One horizontal stacked bar per week; optional dashed target marker = sum of targets. */
export function weeklyBandBars(weeks, { targetFor = null } = {}) {
  const totals = weeks.map((w) => w.bands.low + w.bands.moderate + w.bands.high);
  const targets = weeks.map((w) => { const t = targetFor?.(w); return t ? (t.low || 0) + (t.moderate || 0) + (t.high || 0) : null; });
  const max = Math.max(1, ...totals, ...targets.filter(isNum));
  return html`${bandLegend()}<div class="band-bars" role="table" aria-label="Minuten pro Intensitätsbereich und Woche">
    ${weeks.map((w, i) => html`<div class="band-row" role="row">
      <span role="cell" class="small">${formatShortDate(w.weekStart)}${w.partial ? html` <span class="muted tiny">läuft</span>` : ''}</span>
      <span role="cell" class="band-track" title="${BAND_KEYS.map((k) => `${BANDS[k].label}: ${fmtMin(w.bands[k])}`).join(' · ')}">
        ${BAND_KEYS.map((k) => (w.bands[k] > 0 ? html`<span class="band-seg band-${k}" style="width:${((w.bands[k] / max) * 100).toFixed(2)}%"></span>` : ''))}
        ${isNum(targets[i]) ? html`<span class="band-target" style="left:${((targets[i] / max) * 100).toFixed(2)}%" title="Ziel ${fmtMin(targets[i])}"></span>` : ''}
      </span>
      <span role="cell" class="small num">${fmtMin(totals[i])}</span></div>`)}
  </div>
  <details><summary>Tabelle anzeigen</summary><div class="table-wrap"><table><thead><tr><th>Woche ab</th>${BAND_KEYS.map((k) => html`<th class="num">${BANDS[k].label}</th>`)}<th class="num">Summe</th><th class="num">Einheiten</th></tr></thead>
    <tbody>${weeks.map((w, i) => html`<tr><td>${formatShortDate(w.weekStart)}${w.partial ? ' (läuft)' : ''}</td>${BAND_KEYS.map((k) => html`<td class="num">${fmtMin(w.bands[k])}</td>`)}<td class="num">${fmtMin(totals[i])}</td><td class="num">${w.sessions}</td></tr>`)}</tbody></table></div></details>`;
}

export function distributionBlock(dist) {
  if (!dist) return html`<p class="muted small">Noch keine Zonen-Daten im Zeitraum.</p>`;
  return html`<div class="band-split" role="img" aria-label="Verteilung ${BAND_KEYS.map((k) => `${BANDS[k].label} ${fmt(dist.pct[k])} %`).join(', ')}">
      ${BAND_KEYS.map((k) => (dist.pct[k] > 0 ? html`<span class="band-seg band-${k}" style="width:${dist.pct[k].toFixed(2)}%"></span>` : ''))}</div>
    <div class="metrics" style="margin-top:10px">${BAND_KEYS.map((k) => html`<div class="metric"><div class="metric-label"><i class="band-dot band-${k}"></i>${BANDS[k].label}</div><div class="metric-value">${fmt(dist.pct[k])}<small>%</small></div><div class="metric-sub">${fmtMin(dist.minutes[k])}</div></div>`)}</div>
    <p class="small" style="margin:8px 0 0">Muster: <strong>${dist.model}</strong></p>`;
}

/** Target vs actual rows for a week. */
export function targetRows(check) {
  if (!check) return '';
  return html`<div class="stack">${check.map((c) => html`<div>
    <div class="progress-label"><span><i class="band-dot band-${c.band}"></i>${c.label}</span><span class="small">${fmtMin(c.actual)} von ${isNum(c.target) ? fmtMin(c.target) : '—'}</span></div>
    <div class="zone-track"><span class="band-seg band-${c.band}" style="display:block;height:100%;width:${Math.min(100, c.percent || 0).toFixed(1)}%"></span></div></div>`)}</div>`;
}

export function zoneMinutesTable(zones) {
  const max = Math.max(1, ...zones);
  return html`<div class="zone-bars" role="table" aria-label="Minuten pro Herzfrequenz-Zone">${ZONES.map((z, i) => html`<div class="zone-row" role="row"><span role="cell" class="small">${z.label} · ${z.range}</span><span class="zone-track" role="cell"><span class="zone-fill" style="width:${Math.round((zones[i] / max) * 100)}%"></span></span><span role="cell" class="small num">${fmtMin(zones[i])}</span></div>`)}</div>`;
}

/** Weekly zone recommendation: target vs. done per band, source, today's advice, reasons. */
export function recommendationBlock(rec, { compact = false } = {}) {
  const check = zoneTargetCheck({ bands: rec.done }, rec.targets);
  const tot = (b) => (b.low || 0) + (b.moderate || 0) + (b.high || 0);
  return html`<div class="zrec">
    <div class="rec-head"><span class="eyebrow">${rec.source === 'plan' ? 'Ziel aus deinem Plan' : 'Empfehlung der App'} · ${rec.phaseTitle}</span><span class="small muted">${fmtMin(tot(rec.done))} von ${fmtMin(tot(rec.targets))}</span></div>
    ${targetRows(check)}
    <div class="today-advice ${rec.today.kind}"><strong>${rec.today.title}</strong><span>${rec.today.text}</span></div>
    ${compact ? '' : html`
      ${rec.perSport ? html`<p class="small" style="margin:10px 0 0">Aufteilung: Schwimmen ${fmtMin(tot(rec.perSport.swim || {}))} · Rad, Ergo & Lauf ${fmtMin(tot(rec.perSport.cardio || {}))}${rec.perSport.fromPlan ? ' (aus dem Plan)' : ' (nach deinem bisherigen Verhältnis)'}</p>` : ''}
      <details class="why"><summary>Warum diese Zahlen?</summary><ul class="plain">${rec.reasons.map((r) => html`<li>${r}</li>`)}<li>${rec.distribution.why} Verteilung ca. ${Math.round(rec.distribution.low * 100)} / ${Math.round(rec.distribution.moderate * 100)} / ${Math.round(rec.distribution.high * 100)} % (locker / mittel / hart).</li><li>Gezählt wird aktives Ausdauertraining (Schwimmen + Rad, Ergo & Lauf), nicht Krafttraining und Alltagsbewegung.</li></ul></details>`}
  </div>`;
}

/** What the zones mean, with talk test / RPE and examples. */
export function zoneGuideBlock() {
  return html`<div class="guide">${ZONE_GUIDE.map((z) => html`<div class="guide-row"><div class="guide-title"><i class="band-dot band-${z.band}"></i><strong>${z.name} · ${z.zones}</strong><span class="muted small">${z.pct}</span></div>
      <p class="small" style="margin:4px 0">${z.what}</p>
      <p class="tiny muted" style="margin:0">Gefühl: ${z.talk} · ${z.rpe}<br>${z.examples}</p></div>`)}
    <ul class="plain small muted" style="margin-top:10px">${ZONE_NOTES.map((n) => html`<li>${n}</li>`)}</ul></div>`;
}

export { raw };
