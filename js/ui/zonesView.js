// Shared views for heart-rate zones: weekly stacked bars (low / moderate / high), distribution, targets.
// Ordered intensity uses one blue ramp (light = locker → dark = hart); every value is also printed
// and a table view exists, so colour is never the only carrier of meaning.
import { html, raw } from './dom.js';
import { fmt, isNum } from '../core/util.js';
import { formatShortDate } from '../core/dates.js';
import { BANDS, ZONES, zoneTargetCheck, bandMinutes } from '../core/analytics/zones.js';
import { ZONE_GUIDE, ZONE_NOTES } from '../core/analytics/zonePlan.js';

const BAND_KEYS = Object.keys(BANDS);
export const fmtMin = (m) => { if (!isNum(m)) return '—'; const t = Math.round(m); return t >= 90 ? `${fmt(Math.floor(t / 60))} h ${String(t % 60).padStart(2, '0')}` : `${fmt(t)} min`; };

const ZI = [0, 1, 2, 3, 4, 5];
const GROUPS = [['low', 'Locker', [1, 2]], ['moderate', 'Mittel', [3]], ['high', 'Hart', [4, 5]]];
const zsum = (z, list) => list.reduce((a, i) => a + (z[i] || 0), 0);

/** Legend Z0–Z5 (one blue ramp, light = easy → dark = hard; Z0 grey). */
export function zoneLegend() {
  return html`<div class="chart-legend zone-legend">${ZI.map((i) => html`<span><i class="zc${i}"></i>Z${i}</span>`)}</div>`;
}

/** One stacked bar with all six zones (2 px gaps between segments). */
export function zoneStack(zones, { label = 'Minuten pro Zone' } = {}) {
  const z = ZI.map((i) => zones?.[i] || 0); const tot = z.reduce((a, b) => a + b, 0);
  if (!tot) return '';
  return html`<div class="zone-stack" role="img" aria-label="${label}: ${ZI.map((i) => `Zone ${i} ${Math.round(z[i])} min`).join(', ')}">${ZI.map((i) => (z[i] > 0 ? html`<span class="zc${i}" style="flex:${z[i].toFixed(2)}"></span>` : ''))}</div>`;
}

/**
 * Every zone on its own row, grouped and summed as locker (Z1+Z2) / mittel (Z3) / hart (Z4+Z5),
 * optionally with the weekly target per group. Zone 0 is listed apart: it never counts towards targets.
 * counted: group minutes that count for the target (e.g. land minutes weighted); defaults to the plain sum.
 */
export function zoneGroups(zones, { targets = null, counted = null, compact = false } = {}) {
  const z = ZI.map((i) => zones?.[i] || 0);
  const cnt = counted || bandMinutes(z);
  const weighted = counted && GROUPS.some(([k, , l]) => Math.abs((counted[k] || 0) - zsum(z, l)) >= 1);
  const head = (k, name, list) => {
    const t = targets?.[k];
    return html`<div class="zg-head"><span>${name} · ${list.map((i) => `Z${i}`).join(' + ')}</span><span><b>${fmtMin(cnt[k] || 0)}</b>${isNum(t) ? html` <small>von ${fmtMin(t)}</small>` : ''}</span></div>`;
  };
  const bar = (k, list) => (isNum(targets?.[k]) && targets[k] > 0 ? html`<div class="zg-target"><span class="zc${list[list.length - 1]}" style="width:${Math.min(100, ((cnt[k] || 0) / targets[k]) * 100).toFixed(1)}%"></span></div>` : '');
  if (compact) {
    return html`<div class="zone-groups compact">${GROUPS.map(([k, name, list]) => html`<div class="zg">${head(k, name, list)}<div class="zg-inline small muted">${list.map((i) => `Z${i} ${fmt(Math.round(z[i]))} min`).join(' · ')}</div>${bar(k, list)}</div>`)}
      <p class="tiny muted" style="margin:4px 0 0">Z0 (unter 50 %): ${fmt(Math.round(z[0]))} min – zählt nicht zum Ziel.</p></div>`;
  }
  return html`<div class="zone-groups">${GROUPS.map(([k, name, list]) => html`<div class="zg">${head(k, name, list)}
      ${list.map((i) => html`<div class="zg-row"><i class="zc${i}"></i><span>${ZONES[i].label} <span class="muted">· ${ZONES[i].name} · ${ZONES[i].range}</span></span><b>${fmtMin(z[i])}</b></div>`)}
      ${bar(k, list)}</div>`)}
    <div class="zg-row zg-zero"><i class="zc0"></i><span>${ZONES[0].label} <span class="muted">· ${ZONES[0].name} · ${ZONES[0].range}</span></span><b>${fmtMin(z[0])}</b></div>
    <p class="note">Zone 0 zählt nicht zu den Zielen (Pausen, sehr ruhiges Ein- und Ausschwimmen).${weighted ? ' Rad, Ergo & Lauf zählen fürs Ziel gewichtet (Z1 gar nicht, Z2–3 × 0,8, Z4–5 × 0,4) – darum weicht die Gruppensumme von den Einzelzonen ab.' : ''}</p></div>`;
}

/** Six small columns for one workout, with the group sums above. */
export function zoneColumns(zones) {
  const z = ZI.map((i) => zones?.[i] || 0); const max = Math.max(1, ...z);
  if (!z.some((v) => v > 0)) return html`<p class="small muted">Keine Zonendaten.</p>`;
  const b = bandMinutes(z);
  return html`<p class="small" style="margin:12px 0 4px"><span class="badge accent">Locker ${fmt(Math.round(b.low))} · Mittel ${fmt(Math.round(b.moderate))} · Hart ${fmt(Math.round(b.high))} min</span></p>
    <div class="zone-cols" role="table" aria-label="Minuten pro Zone">${ZI.map((i) => html`<div role="row"><div class="zcol"><span class="zc${i}" style="height:${Math.max(2, Math.round((z[i] / max) * 52))}px"></span></div><b role="cell">${fmt(Math.round(z[i]))}</b><small role="cell">Z${i}</small></div>`)}</div>`;
}

export function bandLegend() {
  return html`<div class="chart-legend">${BAND_KEYS.map((k) => html`<span><i class="band-${k}"></i>${BANDS[k].label}</span>`)}</div>`;
}

/** One horizontal stacked bar per week with all six zones; optional dashed target marker = sum of targets (Z1–5). */
export function weeklyBandBars(weeks, { targetFor = null } = {}) {
  const zt = (w) => ZI.map((i) => w.zones?.[i] || 0);
  const totals = weeks.map((w) => zt(w).reduce((a, b) => a + b, 0));
  const targets = weeks.map((w) => { const t = targetFor?.(w); return t ? (t.low || 0) + (t.moderate || 0) + (t.high || 0) : null; });
  const max = Math.max(1, ...totals, ...targets.filter(isNum));
  return html`${zoneLegend()}<div class="band-bars" role="table" aria-label="Minuten pro Herzfrequenz-Zone und Woche">
    ${weeks.map((w, i) => html`<details class="band-week"><summary class="band-row" role="row">
      <span role="cell" class="small">${formatShortDate(w.weekStart)}${w.partial ? html` <span class="muted tiny">läuft</span>` : ''}</span>
      <span role="cell" class="band-track zone-track6">
        ${ZI.map((k) => (zt(w)[k] > 0 ? html`<span class="band-seg zc${k}" style="width:${((zt(w)[k] / max) * 100).toFixed(2)}%"></span>` : ''))}
        ${isNum(targets[i]) ? html`<span class="band-target" style="left:${((targets[i] / max) * 100).toFixed(2)}%" title="Ziel ${fmtMin(targets[i])}"></span>` : ''}
      </span>
      <span role="cell" class="small num">${fmtMin(totals[i])}</span></summary>
      <div class="band-week-detail small">${ZI.map((k) => html`<span><i class="zc${k}"></i>Z${k} ${fmt(Math.round(zt(w)[k]))}</span>`)}<span class="muted">· Locker ${fmt(Math.round(w.bands.low))} · Mittel ${fmt(Math.round(w.bands.moderate))} · Hart ${fmt(Math.round(w.bands.high))} min</span></div></details>`)}
  </div>
  <details><summary>Tabelle anzeigen</summary><div class="table-wrap"><table><thead><tr><th>Woche ab</th>${ZI.map((k) => html`<th class="num">Z${k}</th>`)}<th class="num">Locker</th><th class="num">Mittel</th><th class="num">Hart</th><th class="num">Einheiten</th></tr></thead>
    <tbody>${weeks.map((w) => html`<tr><td>${formatShortDate(w.weekStart)}${w.partial ? ' (läuft)' : ''}</td>${ZI.map((k) => html`<td class="num">${fmt(Math.round(zt(w)[k]))}</td>`)}${BAND_KEYS.map((k) => html`<td class="num">${fmt(Math.round(w.bands[k]))}</td>`)}<td class="num">${w.sessions}</td></tr>`)}</tbody></table></div></details>`;
}

export function distributionBlock(dist) {
  if (!dist) return html`<p class="muted small">Noch keine Zonen-Daten im Zeitraum.</p>`;
  return html`<div class="band-split" role="img" aria-label="Verteilung ${BAND_KEYS.map((k) => `${BANDS[k].label} ${fmt(dist.pct[k])} %`).join(', ')}">
      ${BAND_KEYS.map((k) => (dist.pct[k] > 0 ? html`<span class="band-seg band-${k}" style="width:${dist.pct[k].toFixed(2)}%"></span>` : ''))}</div>
    <div class="metrics" style="margin-top:12px">${BAND_KEYS.map((k) => html`<div class="metric"><div class="metric-label"><i class="band-dot band-${k}"></i>${BANDS[k].label}</div><div class="metric-value">${fmt(dist.pct[k])}<small>%</small></div><div class="metric-sub">${fmtMin(dist.minutes[k])}</div></div>`)}</div>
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
  return html`${zoneStack(zones)}${zoneGroups(zones)}`;
}

/** Weekly zone recommendation: target vs. done per band, source, today's advice, reasons. */
export function recommendationBlock(rec, { compact = false } = {}) {
  const check = zoneTargetCheck({ bands: rec.done }, rec.targets);
  const tot = (b) => (b.low || 0) + (b.moderate || 0) + (b.high || 0);
  return html`<div class="zrec">
    <div class="rec-head"><span class="eyebrow">${rec.source === 'plan' ? 'Ziel aus deinem Plan' : 'Empfehlung der App'} · ${rec.phaseTitle}</span><span class="small muted">${fmtMin(tot(rec.done))} von ${fmtMin(tot(rec.targets))}</span></div>
    ${rec.doneZones ? html`${zoneStack(rec.doneZones)}${zoneGroups(rec.doneZones, { targets: rec.targets, counted: rec.done, compact })}` : targetRows(check)}
    <div class="today-advice ${rec.today.kind}"><strong>${rec.today.title}</strong><span>${rec.today.text}</span></div>
    ${compact ? '' : html`
      ${rec.perSport ? html`<p class="small" style="margin:12px 0 0">Aufteilung: Schwimmen ${fmtMin(tot(rec.perSport.swim || {}))} · Rad, Ergo & Lauf ${fmtMin(tot(rec.perSport.cardio || {}))}${rec.perSport.fromPlan ? ' (aus dem Plan)' : ' (nach deinem bisherigen Verhältnis)'}</p>` : ''}
      <details class="why"><summary>Warum diese Zahlen?</summary><ul class="plain">${rec.reasons.map((r) => html`<li>${r}</li>`)}<li>${rec.distribution.why} Verteilung ca. ${Math.round(rec.distribution.low * 100)} / ${Math.round(rec.distribution.moderate * 100)} / ${Math.round(rec.distribution.high * 100)} % (locker / mittel / hart).</li><li>Gezählt wird aktives Ausdauertraining (Schwimmen + Rad, Ergo & Lauf), nicht Krafttraining und Alltagsbewegung.</li></ul></details>`}
  </div>`;
}

/** What the zones mean, with talk test / RPE and examples. */
export function zoneGuideBlock() {
  return html`<div class="guide">${ZONE_GUIDE.map((z) => html`<div class="guide-row"><div class="guide-title"><i class="band-dot band-${z.band}"></i><strong>${z.name} · ${z.zones}</strong><span class="muted small">${z.pct}</span></div>
      <p class="small" style="margin:4px 0">${z.what}</p>
      <p class="tiny muted" style="margin:0">Gefühl: ${z.talk} · ${z.rpe}<br>${z.examples}</p></div>`)}
    <ul class="plain small muted" style="margin-top:12px">${ZONE_NOTES.map((n) => html`<li>${n}</li>`)}</ul></div>`;
}

export { raw };
