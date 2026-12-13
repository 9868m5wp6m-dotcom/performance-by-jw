// Analyse → Zusammenhänge (personal patterns), Dein Profil (typical traits), Prognose (race-time trend), Auffälligkeiten.
import { html, icon, emptyState, noteList, raw } from '../dom.js';
import { chart } from '../charts.js';
import { fmt, fmtSwimTime, isNum, groupBy } from '../../core/util.js';
import { formatDate, toDate } from '../../core/dates.js';
import { allDataPoints } from '../../core/dataPoints.js';
import { relationships, findingText, athleteProfile, forecasts, OUTCOMES } from '../../core/analytics/patterns.js';
import { anomalies } from '../../core/analytics/reports.js';
import { formatParamValue } from '../../core/catalog.js';
import { courseLabel } from './shared.js';

const RANGES = [[90, '90 T'], [180, '6 M'], [365, '1 J']];

function findingCard(f, open = false) {
  return html`<details class="finding"${open ? raw(' open') : ''}><summary>
      <span class="finding-text">${findingText(f)}</span>
      <span class="finding-meta"><span class="badge ${f.goodWhenHigh ? 'good' : 'warn'}">${f.strength}</span> <span class="muted tiny">${f.n} Tage · r = ${fmt(f.r, 2)} · Diagramm ›</span></span></summary>
    <div class="finding-body">
      ${chart({ type: 'scatter', trend: true, series: [{ name: f.outcomeLabel, slot: 0, points: f.pairs.map((p) => ({ x: p[0], y: p[1] })) }], xLabel: `${f.predictorLabel}${f.predictorUnit ? ` (${f.predictorUnit})` : ''}`, yLabel: f.outcomeLabel, pointLabel: 'Tag', height: 190 })}
      <p class="note">${f.outcomeExplain}</p>
    </div></details>`;
}

export function patternsTab({ repo, params }) {
  const days = RANGES.some(([d]) => d === Number(params.query.days)) ? Number(params.query.days) : 180;
  const data = repo.snapshot();
  const rel = relationships(data, { days });
  const byOutcome = groupBy(rel.relevant, (f) => f.outcome);
  const weak = rel.findings.filter((f) => !rel.relevant.includes(f) && !(Math.abs(f.r) >= 0.3 && f.consistent));
  return { html: html`
    <div class="chips" style="margin-bottom:12px" role="group" aria-label="Zeitraum">${RANGES.map(([d, l]) => html`<a class="chip" href="#/analysis/correlations?days=${d}" aria-pressed="${d === days}">${l}</a>`)}</div>
    <div class="banner-strip">${icon('info')}<div class="grow small"><strong>Zusammenhang ist keine Ursache.</strong> Hier steht, was bei dir bisher gemeinsam auftrat – z. B. ob du nach kurzen Nächten langsamer warst. Ob das eine das andere verursacht, kann die App nicht wissen. Gezeigt wird nur, was mindestens 8 Tage mit beiden Werten hat und einen spürbaren Unterschied macht.</div></div>
    ${rel.relevant.length ? OUTCOMES.filter((o) => byOutcome.has(o.id)).map((o) => html`<div class="card"><h2>${o.label}</h2>
        ${byOutcome.get(o.id).slice(0, 5).map((f, i) => findingCard(f, i === 0))}</div>`)
      : html`<div class="card">${emptyState('Noch keine deutlichen Muster. Je mehr Tage mit getimten Wiederholungen, Tests, Schlaf- und Ernährungsdaten zusammenkommen, desto eher erscheinen hier Zusammenhänge.')}</div>`}
    ${weak.length ? html`<div class="card"><details><summary>${weak.length} weitere geprüfte Paare ohne klaren Zusammenhang</summary>
      <ul class="note-list">${weak.slice(0, 30).map((f) => html`<li>${f.predictorLabel} ↔ ${f.outcomeLabel}: r = ${fmt(f.r, 2)}, ${f.n} Tage</li>`)}</ul></details></div>` : ''}
    <div class="card">${noteList([
      'Leistung wird relativ zu deinem eigenen Normalwert gemessen (gleiche Strecke, Lage bzw. Übung), damit z. B. 50-m- und 200-m-Wiederholungen vergleichbar sind.',
      'Methode: Rangkorrelation (Spearman) und Vergleich oberes vs. unteres Drittel bzw. Tage mit/ohne.',
      'Bei vielen geprüften Paaren taucht auch mal ein Zufallstreffer auf – Muster erst ernst nehmen, wenn sie über Monate bestehen bleiben.'
    ], 'So wird gerechnet')}</div>` };
}

export function profileTab({ repo }) {
  const data = repo.snapshot();
  const prof = athleteProfile(data);
  return { html: html`
    ${prof.sections.length ? prof.sections.map((s) => html`<div class="card"><h2>${s.title}</h2>
      <ul class="list">${s.items.map((it) => html`<li class="list-item"><div class="li-main"><div class="li-title" style="white-space:normal">${it.label}</div>${it.note ? html`<div class="li-sub" style="white-space:normal">${it.note}</div>` : ''}</div><div class="li-value" style="white-space:nowrap">${it.value}</div></li>`)}</ul></div>`)
      : html`<div class="card">${emptyState(prof.minDataNote)}</div>`}
    <div class="card"><h2>Was bei dir zusammenhängt</h2>
      ${prof.patterns.length ? prof.patterns.map((f) => html`<p class="small" style="margin:0 0 10px">${f.goodWhenHigh ? '▲' : '▼'} ${findingText(f)} <span class="muted tiny">(${f.n} Tage)</span></p>`) : html`<p class="muted small">Noch keine deutlichen Muster.</p>`}
      <a class="btn small" href="#/analysis/correlations">Alle Zusammenhänge</a></div>
    <p class="note" style="margin:0 4px 16px">${prof.minDataNote} Alles wird lokal aus deinen Daten berechnet.</p>` };
}

export function forecastTab({ repo }) {
  const data = repo.snapshot();
  const list = forecasts(data);
  return { html: html`
    <div class="banner-strip">${icon('info')}<div class="grow small"><strong>Trend, keine Garantie.</strong> Die Prognose verlängert den Verlauf deiner Wettkampf- und Testzeiten der letzten 2 Jahre (neuere zählen mehr). Taper, Form am Tag und Technik kann sie nicht kennen. Die Verbesserung ist auf höchstens 0,5 % pro Monat begrenzt.</div></div>
    ${list.length ? list.map((f) => html`<div class="card"><div class="card-head"><h2>${f.event} · ${courseLabel(f.course)}</h2>${f.goal ? html`<span class="badge accent">Ziel</span>` : ''}</div>
      ${f.enough ? html`
        <div class="metrics">
          ${html`<div class="metric"><div class="metric-label">Prognose ${formatDate(f.date)}</div><div class="metric-value">${fmtSwimTime(f.predicted)}<small>s</small></div><div class="metric-sub">Spanne ${fmtSwimTime(f.low)}–${fmtSwimTime(f.high)} s</div></div>`}
          ${html`<div class="metric"><div class="metric-label">Bestzeit</div><div class="metric-value">${fmtSwimTime(f.best)}<small>s</small></div><div class="metric-sub">zuletzt ${fmtSwimTime(f.latest.timeSeconds)} s</div></div>`}
          ${f.goal ? html`<div class="metric"><div class="metric-label">Ziel ${fmtSwimTime(f.goal.targetSeconds)} s</div><div class="metric-value">${f.probability < 0.01 ? '< 1' : f.probability > 0.99 ? '> 99' : Math.round(f.probability * 100)}<small>%</small></div><div class="metric-sub">Chance laut Trend</div></div>` : ''}
          ${html`<div class="metric"><div class="metric-label">Trend</div><div class="metric-value">${f.slopePerMonth <= 0 ? '−' : '+'}${fmt(Math.abs(f.slopePerMonth), 2)}<small>s/Monat</small></div><div class="metric-sub">${f.slopePerMonth < -0.005 ? 'wird schneller' : f.slopePerMonth > 0.005 ? 'wird langsamer' : 'stabil'}</div></div>`}
        </div>
        ${chart({ type: 'line', series: [{ name: 'Zeiten', points: f.points.map((p) => ({ x: toDate(p.date), y: p.time })) }, { name: 'Prognose', dashed: true, slot: 1, points: [{ x: toDate(f.latest.date), y: f.latest.timeSeconds }, { x: toDate(f.date), y: f.predicted }] }], refLines: f.goal ? [{ y: f.goal.targetSeconds, label: 'Ziel' }] : [], yUnit: 's', yFormat: (v) => fmtSwimTime(v), height: 180, ariaLabel: `Zeitverlauf und Prognose ${f.event}` })}
        <p class="note">${f.n} Zeiten${f.nTests ? `, davon ${f.nTests} Trainingszeittests` : ''} · Sicherheit ${f.confidence}${f.horizonDays > 120 ? ' (weit in der Zukunft)' : ''}.${f.goal ? ` Für das Ziel fehlen laut Trend ${fmt(Math.max(0, f.predicted - f.goal.targetSeconds), 2)} s.` : ''}</p>`
      : html`<p class="muted small">Für eine Prognose braucht es mindestens 3 Zeiten (Wettkampf oder Zeittest) dieser Strecke aus den letzten 2 Jahren – bisher ${f.n}.</p>`}
    </div>`) : html`<div class="card">${emptyState('Lege ein Wettkampfziel an oder trage mindestens 3 Zeiten einer Strecke ein.', { href: '#/training/races', label: 'Wettkämpfe & Ziele' })}</div>`}` };
}

/** Compact anomaly card for the analysis overview. */
export function anomalyCard(data) {
  const pts = allDataPoints(data);
  const list = anomalies(data, { points: pts }).slice(0, 6);
  return html`<div class="card"><div class="card-head"><h2>${icon('alert')} Auffälligkeiten · 14 Tage</h2></div>
    ${list.length ? html`<ul class="list">${list.map((a) => html`<li class="list-item"><div class="li-main"><div class="li-title" style="white-space:normal">${a.label}${a.context ? html` <span class="muted small">· ${a.context}</span>` : ''}</div>
      <div class="li-sub">${formatDate(a.timestamp)} · normal ${isNum(a.reference) ? formatParamValue(a.parameter, a.reference) : '—'} ${a.unit}</div></div>
      <div class="li-value" style="text-align:right"><b>${formatParamValue(a.parameter, a.value)}</b> ${a.unit}${isNum(a.deviationPct) ? html`<div><span class="badge ${a.judgement}">${a.deviationPct > 0 ? '+' : '−'}${fmt(Math.abs(a.deviationPct))} %</span></div>` : ''}</div></li>`)}</ul>
      <p class="note">Werte weit außerhalb deines eigenen Normalbereichs (gleicher Wert, gleicher Kontext). Kann echte Veränderung sein – oder ein Mess-/Tippfehler.</p>`
      : html`<p class="muted small" style="margin:0">Keine ungewöhnlichen Werte – alles im Rahmen deiner Normalbereiche.</p>`}
  </div>`;
}
