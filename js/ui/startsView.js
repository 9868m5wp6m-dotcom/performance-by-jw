// Card for start/dive tracking (used on Training → Schwimmen and Analyse → Wettkampf).
import { html, icon, metric } from './dom.js';
import { chart } from './charts.js';
import { fmt, fmtSwimTime, isNum } from '../core/util.js';
import { formatShortDate } from '../core/dates.js';
import { STROKES } from '../core/model.js';
import { startSummary } from '../core/analytics/starts.js';

const sec = (v) => (isNum(v) ? fmtSwimTime(v) : '—');

export function startsCard(swims, { now = new Date(), compact = false } = {}) {
  const sum = startSummary(swims, { now });
  if (!sum.count) {
    return html`<div class="card"><h2>${icon('swim')} Startsprünge</h2><p class="muted small" style="margin:0">Noch keine Starts erfasst. In jeder Schwimmeinheit gibt es unten den Bereich „Startsprünge“: Startart, Zeit bis 15 m, Auftauchweite und Delfinkicks.</p>
      <div class="btn-row" style="margin-top:10px"><a class="btn small" href="#/training/swim/new">${icon('plus')}Einheit mit Starts erfassen</a></div></div>`;
  }
  const main = sum.byType.slice().sort((a, b) => b.timedCount - a.timedCount)[0];
  const delta = isNum(main.recentMean) && isNum(main.previousMean) ? main.recentMean - main.previousMean : null;
  const timedTypes = sum.byType.filter((t) => t.series.length > 1);
  return html`<div class="card"><div class="card-head"><h2>${icon('swim')} Startsprünge · 12 Monate</h2><span class="badge">${sum.count} Starts</span></div>
    <p class="small muted" style="margin:0 0 10px">Hauptwerte für <strong>${main.label}</strong> (häufigste Startart).</p>
    <div class="metrics">
      ${metric('Bestzeit 15 m', sec(main.best?.time15Seconds), { unit: 's', sub: main.best ? `${formatShortDate(main.best.date)} · ${STROKES[main.best.stroke]}` : 'noch keine Zeit' })}
      ${metric('Ø letzte 5', sec(main.recentMean), { unit: 's', sub: isNum(delta) ? `${delta <= 0 ? '▼' : '▲'} ${fmt(Math.abs(delta), 2)} s ggü. den 5 davor${delta <= 0 ? ' (schneller)' : ' (langsamer)'}` : 'Vergleich ab 6 getimten Starts' })}
      ${metric('Ø Auftauchen', isNum(main.breakout) ? fmt(main.breakout, 1) : '—', { unit: 'm', sub: 'erlaubt bis 15 m' })}
      ${metric('Ø Delfinkicks', isNum(main.kicks) ? fmt(main.kicks, 1) : '—', { sub: isNum(main.reaction) ? `Reaktion Ø ${fmt(main.reaction, 2)} s` : '' })}
    </div>
    ${!compact && timedTypes.length ? chart({ type: 'line', height: 180, series: timedTypes.slice(0, 3).map((t, i) => ({ name: t.label, slot: i, points: t.series.map((p) => ({ x: p.x, y: p.y })) })), yUnit: 's', yFormat: (v) => fmtSwimTime(v), ariaLabel: 'Beste 15-m-Zeit pro Einheit je Startart' }) : ''}
    ${sum.byType.length > 1 ? html`<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Startart</th><th class="num">Starts</th><th class="num">Beste 15 m</th><th class="num">Ø letzte 5</th></tr></thead>
      <tbody>${sum.byType.map((t) => html`<tr><td>${t.label}</td><td class="num">${t.count}</td><td class="num">${sec(t.best?.time15Seconds)}</td><td class="num">${sec(t.recentMean)}</td></tr>`)}</tbody></table></div>` : ''}
    <p class="note">Niedriger = schneller. Diagramm: beste 15-m-Zeit pro Einheit. Nur gleiche Startarten werden verglichen. Vergleichbar bleiben die Zeiten, wenn du immer gleich misst (gleiche Marke, gleiche Stoppmethode, möglichst Video).</p>
  </div>`;
}
