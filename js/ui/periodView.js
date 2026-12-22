// Views for periodization week targets: aerobic / anaerobic minutes and sprint meters, target vs. actual.
import { html } from './dom.js';
import { progress } from './charts.js';
import { fmt, isNum } from '../core/util.js';
import { formatShortDate } from '../core/dates.js';
import { TARGET_KEYS, TARGET_LABELS, LAND_FACTORS, targetPercent } from '../core/analytics/periodTargets.js';
import { fmtMin } from './zonesView.js';

export const fmtFactor = (f) => String(Math.round(f * 100) / 100).replace('.', ',');
export const fmtVal = (k, v) => (!isNum(v) ? '–' : k === 'sprintMeters' ? `${fmt(v)} m` : k === 'strengthSets' ? `${fmt(v)}` : fmtMin(v));

/** Target vs. actual bars for one week (row from periodizationStatus / currentPeriodWeek). */
export function weekTargetBars(row) {
  const t = row.targets;
  if (!t) return html`<p class="muted small">Für diese Woche sind keine Ziele hinterlegt.</p>`;
  const a = row.actual || {};
  return html`<div class="stack">${TARGET_KEYS.filter((k) => isNum(t[k])).map((k) => progress(TARGET_LABELS[k], `${fmtVal(k, a[k] ?? 0)} von ${fmtVal(k, t[k])}`, targetPercent(a[k] ?? 0, t[k]) ?? 0))}</div>`;
}

/** Explains where the actual numbers come from (shown once per card). */
export function sourceNote(row = null) {
  const l = row?.actual?.land;
  const split = l && (l.aerobic + l.anaerobic + (l.z1 || 0)) > 0
    ? ` Diese Woche an Land: ${fmtMin(l.aerobic)} aerob + ${fmtMin(l.anaerobic)} hart, zählt als ${fmtMin(l.counted)}.` : '';
  return html`<p class="note">Ist aus WHOOP-Zonen. Wasser: aerob = Z1–3, anaerob = Z4–5 (ab 80 % HFmax, eine Näherung an die Schwelle). Rad, Ergo & Lauf: aerob erst ab Z2 und × ${fmtFactor(LAND_FACTORS.aerobic)}, anaerob × ${fmtFactor(LAND_FACTORS.anaerobic)} (10 min hart an Land = ${fmtFactor(10 * LAND_FACTORS.anaerobic)} min).${split} Sprintmeter aus deinen Schwimmeinheiten, weil kurze Sprints den Puls kaum hochtreiben. Kraftsätze = abgeschlossene Arbeitssätze aus Hevy (ohne Aufwärmsätze).</p>`;
}

const SHORT = { aerobicMin: 'Aerob', anaerobicMin: 'Anaerob', sprintMeters: 'Sprint', strengthSets: 'Sätze' };

/** Table of all weeks: week with phase and load, then target / actual per key (narrow enough for phones). */
export function periodTable(status) {
  const cell = (r, k) => {
    const t = r.targets?.[k]; const a = r.actual?.[k];
    if (!isNum(t) && !isNum(a)) return '–';
    const pct = targetPercent(a, t);
    return html`${isNum(t) ? fmtVal(k, t) : '–'}<div class="tiny ${pct !== null && pct >= 90 ? 'good-text' : 'muted'}">${r.actual ? fmtVal(k, a) : ''}</div>`;
  };
  return html`<div class="table-wrap"><table class="period-table"><thead><tr><th>Woche</th>${TARGET_KEYS.map((k) => html`<th class="num">${SHORT[k]}</th>`)}</tr></thead>
    <tbody>${status.rows.map((r) => html`<tr class="${r.current ? 'current' : ''}"><td>${r.week.weekNumber} · ${formatShortDate(r.week.startDate)}<div class="muted tiny">${r.week.phaseTitle} · ${r.week.targetLoadPercent} %${r.current ? html` · <strong class="accent-text">jetzt</strong>` : ''}</div></td>
      ${TARGET_KEYS.map((k) => html`<td class="num">${cell(r, k)}</td>`)}</tr>`)}</tbody></table></div>
    <p class="tiny muted" style="margin:8px 0 0">Je Zelle oben Ziel, darunter Ist (grün ab 90 %). Prozent = Wochenlast der Phase.</p>`;
}
