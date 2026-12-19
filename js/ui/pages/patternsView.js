// Analyse → Zusammenhänge (personal patterns), Dein Profil (typical traits), Prognose (race-time trend), Auffälligkeiten.
import { html, icon, emptyState, noteList, raw, metric } from '../dom.js';
import { chart, progress } from '../charts.js';
import { fmt, fmtSwimTime, isNum, groupBy } from '../../core/util.js';
import { formatDate, toDate } from '../../core/dates.js';
import { allDataPoints } from '../../core/dataPoints.js';
import { relationships, findingText, athleteProfile, forecasts, OUTCOMES } from '../../core/analytics/patterns.js';
import { anomalies } from '../../core/analytics/reports.js';
import { formatParamValue } from '../../core/catalog.js';
import { courseLabel } from './shared.js';

const RANGES = [[90, '90 T'], [180, '6 M'], [365, '1 J']];

function findingCard(f, open = false) {
  const meta = `${f.n} Tage · r = ${fmt(f.r, 2)}${f.adjusted ? ' (Belastung herausgerechnet)' : ''} · p = ${f.pValue < 0.001 ? '< 0,001' : fmt(f.pValue, 3)}`;
  return html`<details class="finding"${open ? raw(' open') : ''}><summary>
      <span class="finding-text">${findingText(f)}</span>
      <span class="finding-meta"><span class="badge ${f.confirmed ? (f.goodWhenHigh ? 'good' : 'warn') : ''}">${f.confirmed ? `belastbar · ${f.strength}` : 'Hinweis, noch nicht bestätigt'}</span> <span class="muted tiny">${meta} · Diagramm ›</span></span></summary>
    <div class="finding-body">
      ${chart({ type: 'scatter', trend: true, series: [{ name: f.outcomeLabel, slot: 0, points: f.pairs.map((p) => ({ x: p[0], y: p[1] })) }], xLabel: `${f.predictorLabel}${f.predictorUnit ? ` (${f.predictorUnit})` : ''}`, yLabel: f.outcomeLabel, pointLabel: 'Tag', height: 190 })}
      <p class="note">${f.outcomeExplain}${f.detrended ? ' HRV, Recovery und Ruhepuls werden als Abweichung von deinem eigenen Normalwert der umliegenden 4 Wochen verglichen.' : ''} Effektive Datenmenge nach Berücksichtigung der Tag-zu-Tag-Ähnlichkeit: ${fmt(f.nEff, 0)} Tage.</p>
    </div></details>`;
}

export function patternsTab({ repo, params }) {
  const days = RANGES.some(([d]) => d === Number(params.query.days)) ? Number(params.query.days) : 180;
  const data = repo.snapshot();
  const rel = relationships(data, { days });
  const byOutcome = groupBy(rel.relevant, (f) => f.outcome);
  const weak = rel.findings.filter((f) => !f.confirmed && !f.hint);
  const confirmed = rel.relevant.filter((f) => f.confirmed).length;
  return { html: html`
    <div class="chips" style="margin-bottom:12px" role="group" aria-label="Zeitraum">${RANGES.map(([d, l]) => html`<a class="chip" href="#/analysis/correlations?days=${d}" aria-pressed="${d === days}">${l}</a>`)}</div>
    <div class="banner-strip">${icon('info')}<div class="grow small"><strong>Zusammenhang ist keine Ursache.</strong> Hier steht, was bei dir bisher gemeinsam auftrat. Gezeigt wird nur, was mindestens ${rel.minPairs} Tage mit beiden Werten hat und eine Zufallsprüfung besteht. <strong>Belastbar</strong> = übersteht die Korrektur für ${rel.tested} gleichzeitig geprüfte Paare; <strong>Hinweis</strong> = auffällig, aber noch nicht bestätigt.</div></div>
    <div class="card"><div class="metrics">${metric('Geprüfte Paare', fmt(rel.tested))}${metric('Belastbar', fmt(confirmed))}${metric('Hinweise', fmt(rel.relevant.length - confirmed))}${metric('Zu wenig Daten', fmt(rel.tooFew.length))}</div></div>
    ${rel.relevant.length ? OUTCOMES.filter((o) => byOutcome.has(o.id)).map((o) => html`<div class="card"><h2>${o.label}</h2>
        ${byOutcome.get(o.id).slice(0, 5).map((f, i) => findingCard(f, i === 0))}</div>`)
      : html`<div class="card">${emptyState(rel.tested ? 'Noch nichts, das die Zufallsprüfung besteht. Das ist normal: Echte, kleine Effekte brauchen oft 2–3 Monate Daten.' : 'Noch keine Muster. Je mehr Tage mit getimten Wiederholungen, Tests, Schlaf- und Ernährungsdaten zusammenkommen, desto eher erscheinen hier Zusammenhänge.')}</div>`}
    ${rel.tooFew.length ? html`<div class="card"><h2>Noch zu wenig Daten</h2>
      <div class="stack-sm">${rel.tooFew.slice(0, 6).map((x) => progress(`${x.predictor} ↔ ${x.outcome}`, `${x.n} von ${x.needed} Tagen`, (x.n / x.needed) * 100))}</div>
      <p class="note">Tage mit beiden Werten im Verhältnis zum Minimum. Darunter sind Zufallstreffer zu häufig.</p></div>` : ''}
    ${weak.length ? html`<div class="card"><details><summary>${weak.length} weitere geprüfte Paare ohne klaren Zusammenhang</summary>
      <ul class="note-list">${weak.slice(0, 40).map((f) => html`<li>${f.predictorLabel} ↔ ${f.outcomeLabel}: r = ${fmt(f.r, 2)}, ${f.n} Tage${f.explainedByLoad ? ' – durch die Trainingsbelastung erklärt' : ''}</li>`)}</ul></details></div>` : ''}
    <div class="card">${noteList([
      'Leistung wird relativ zu deinem eigenen Normalwert gemessen (gleiche Strecke, Lage bzw. Übung), damit z. B. 50-m- und 200-m-Wiederholungen vergleichbar sind.',
      'HRV, Recovery und Ruhepuls werden als Abweichung von deinem Normalwert der umliegenden 4 Wochen verglichen – so erzeugen langsame Trends keine Scheinzusammenhänge.',
      'Die Trainingsbelastung wird herausgerechnet (Teilkorrelation). Verschwindet ein Zusammenhang dabei, wird er nicht gezeigt.',
      `Tage, an denen du im Check-in „krank“ oder „kündigt sich an“ angegeben hast, werden herausgenommen${rel.illDays ? ` (im Zeitraum ${rel.illDays} Tage)` : ''}.`,
      'Effekte, die erst später wirken, sind eigene Paare: z. B. Alkohol am Abend → HRV am nächsten Morgen, Ø Schlaf der letzten 3 Nächte.',
      'Statistik: Rangkorrelation (Spearman), p-Wert mit effektiver Datenmenge (aufeinanderfolgende Tage ähneln sich) und Korrektur für viele gleichzeitige Tests (Benjamini-Hochberg, 10 %).'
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
      ${prof.patterns.length ? prof.patterns.map((f) => html`<p class="small" style="margin:0 0 10px">${f.goodWhenHigh ? '▲' : '▼'} ${findingText(f)} <span class="muted tiny">(${f.n} Tage · ${f.confirmed ? 'belastbar' : 'Hinweis'})</span></p>`) : html`<p class="muted small">Noch keine deutlichen Muster.</p>`}
      <a class="btn small" href="#/analysis/correlations">Alle Zusammenhänge</a></div>
    <p class="note" style="margin:0 4px 16px">${prof.minDataNote} Alles wird lokal aus deinen Daten berechnet.</p>` };
}

export function forecastTab({ repo }) {
  const data = repo.snapshot();
  const list = forecasts(data);
  return { html: html`
    <div class="banner-strip">${icon('info')}<div class="grow small"><strong>Trend, keine Garantie.</strong> Die Prognose verlängert den Verlauf deiner Wettkampf- und Testzeiten der letzten 2 Jahre (neuere zählen mehr). Taper, Form am Tag und Technik kann sie nicht kennen. Die Verbesserung ist auf höchstens 0,5 % pro Monat begrenzt. Bei wenigen Zeiten ist die Spanne bewusst breiter; die Chance aufs Ziel erscheint erst ab 6 Zeiten.</div></div>
    ${list.length ? list.map((f) => html`<div class="card"><div class="card-head"><h2>${f.event} · ${courseLabel(f.course)}</h2>${f.goal ? html`<span class="badge accent">Ziel</span>` : ''}</div>
      ${f.enough ? html`
        <div class="metrics">
          ${html`<div class="metric"><div class="metric-label">Prognose ${formatDate(f.date)}</div><div class="metric-value">${fmtSwimTime(f.predicted)}<small>s</small></div><div class="metric-sub">Spanne ${fmtSwimTime(f.low)}–${fmtSwimTime(f.high)} s</div></div>`}
          ${html`<div class="metric"><div class="metric-label">Bestzeit</div><div class="metric-value">${fmtSwimTime(f.best)}<small>s</small></div><div class="metric-sub">zuletzt ${fmtSwimTime(f.latest.timeSeconds)} s</div></div>`}
          ${f.goal ? html`<div class="metric"><div class="metric-label">Ziel ${fmtSwimTime(f.goal.targetSeconds)} s</div>${isNum(f.probability) ? html`<div class="metric-value">${f.probability < 0.01 ? '< 1' : f.probability > 0.99 ? '> 99' : Math.round(f.probability * 100)}<small>%</small></div><div class="metric-sub">Chance laut Trend</div>` : html`<div class="metric-value">–</div><div class="metric-sub">Chance erst ab ${f.probabilityNeeds} Zeiten (bisher ${f.n})</div>`}</div>` : ''}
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
