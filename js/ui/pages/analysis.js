// Analysis: period comparison & progressions, metric explorer, correlations (n shown, ≠ causation), race/sprint, nutrition & body.
import { html, icon, topbar, metric, segmented, subTabs, emptyState, noteList, changeText, severityBadge } from '../dom.js';
import { chart } from '../charts.js';
import { fmt, fmtSwimTime, isNum, groupBy, localeCompare, normalizeEvent } from '../../core/util.js';
import { formatDate, lastDays, toDate } from '../../core/dates.js';
import { STROKES, INTENSITIES, RESULT_TYPES } from '../../core/model.js';
import { trainingPeriodComparison, trainingPerformance, swimTrainingQuality } from '../../core/analytics/training.js';
import { strengthLabel, EXPLORER_METRICS, performanceExplorer, pairSeries } from '../../core/analytics/insights.js';
import { racePerformance, sprintPerformance, competitionPreparation } from '../../core/analytics/race.js';
import { nutritionPerformanceReview } from '../../core/analytics/nutrition.js';
import { demoBanner, courseLabel } from './shared.js';
import { dashboard, strengthTab, zonesTab, recoveryTab, cssCard } from './analysisTabs.js';
import { bodyTab } from './bodyTab.js';
import { startsCard } from '../startsView.js';
import { energyTab } from './energyTab.js';
import { patternsTab, profileTab, forecastTab, anomalyCard } from './patternsView.js';
import { relationships, findingText } from '../../core/analytics/patterns.js';
import { readiness } from '../../core/analytics/readiness.js';
import { recoveryHero, latestRecovery } from '../recoveryView.js';
import { checkInSection } from './recovery.js';
import { adaptationTab } from './adaptationView.js';

// Four tabs. The two long ones (Schwimmen, Erholung) are split into sections: only the chosen section is
// built, so no tab is an endless scroll. Old addresses stay valid – they open the section that holds their
// content (e.g. #/analysis/zones → Schwimmen, section "Herzfrequenzzonen").
const TABS = [['#/analysis', 'Überblick'], ['#/analysis/strength', 'Kraft'], ['#/analysis/swim', 'Schwimmen'], ['#/analysis/recovery', 'Erholung']];
const ALIAS = { zones: ['swim', 'zones'], races: ['swim', 'races'], body: ['recovery', 'body'], energy: ['recovery', 'energy'], nutrition: ['recovery', 'nutrition'] };
// Detail pages reached from the overview (own page with a back button instead of hidden chips).
const DETAIL = { correlations: 'Zusammenhänge', profile: 'Dein Profil', forecast: 'Prognose', explorer: 'Explorer', adaptation: 'Anpassung & Form' };
const RANGES = [[14, '14 T'], [30, '30 T'], [90, '90 T'], [180, '6 M'], [365, '1 J']];

export function renderAnalysis(view, ctx) {
  const raw = ctx.params.tab || '';
  if (DETAIL[raw]) {
    const fn = { explorer, correlations: patternsTab, profile: profileTab, forecast: forecastTab, adaptation: adaptationTab }[raw];
    const body = fn(ctx);
    view.innerHTML = String(html`${topbar(DETAIL[raw], { back: '#/analysis' })}${demoBanner(ctx.repo)}${body.html}`);
    body.bind?.(view);
    return;
  }
  const [tab, alias] = ALIAS[raw] || [raw, null];
  const fn = { '': overviewTab, strength: strengthTab, swim: swimTab, recovery: recoveryAll }[tab] || overviewTab;
  const body = fn(ctx, alias);
  const current = `#/analysis${tab ? `/${tab}` : ''}`;
  view.innerHTML = String(html`${topbar('Analyse')}${demoBanner(ctx.repo)}${segmented(TABS, current)}${body.html}`);
  body.bind?.(view);
}

/**
 * Wählt den Abschnitt eines langen Reiters und baut nur diesen.
 * `sections`: [[key, label, build]] – der erste Eintrag ist der Normalfall und kommt ohne `?s=` aus.
 * `extra` hält weitere Parameter (z. B. days) über den Wechsel hinweg fest.
 */
function sections(ctx, base, list, alias, extra = {}) {
  const want = alias || ctx.params.query.s;
  const key = list.some(([k]) => k === want) ? want : list[0][0];
  const link = (k) => {
    const p = new URLSearchParams();
    if (k !== list[0][0]) p.set('s', k);
    for (const [n, v] of Object.entries(extra)) if (v != null) p.set(n, String(v));
    const q = p.toString();
    return `${base}${q ? `?${q}` : ''}`;
  };
  const body = list.find(([k]) => k === key)[2](ctx);
  return { key, link, tabs: subTabs(list.map(([k, label]) => [link(k), label]), link(key)), body };
}

// ---------- Overview ----------
function overviewTab(ctx) {
  const d = dashboard(ctx);
  const data = ctx.repo.snapshot();
  const cmp = trainingPeriodComparison(data, { daysPerPeriod: 28 });
  const rel = relationships(data, { days: 180 });
  const top = rel.relevant.slice(0, 3);
  const link = (href, ic, title, sub) => html`<li><a class="list-item" href="${href}"><span class="tile-icon" style="width:34px;height:34px">${icon(ic)}</span><div class="li-main"><div class="li-title">${title}</div><div class="li-sub">${sub}</div></div><span class="chev">${icon('chevron')}</span></a></li>`;
  return { html: html`${d.html}
    <div class="card"><div class="card-head"><h2>Zusammenhänge</h2><a class="small" href="#/analysis/correlations">Alle ${icon('chevron', { size: 12 })}</a></div>
      ${top.length ? top.map((f) => html`<p class="small" style="margin:0 0 12px">${f.goodWhenHigh ? '▲' : '▼'} ${findingText(f)} <span class="badge ${f.confirmed ? 'good' : ''}">${f.confirmed ? 'belastbar' : 'Hinweis'}</span></p>`)
        : html`<p class="muted small" style="margin:0">${rel.tooFew.length ? `Noch zu wenig gemeinsame Tage – mindestens ${rel.minPairs} pro Paar nötig (bisher höchstens ${rel.tooFew[0].n}).` : rel.tested ? `${rel.tested} Paare geprüft, nichts hält der Zufallsprüfung stand.` : 'Sobald genug Daten da sind, erscheinen hier Muster.'}</p>`}
    </div>
    <div class="card"><h2>28 Tage im Vergleich zu den 28 Tagen davor</h2>
      <details><summary>Tabelle anzeigen (${cmp.comparisons.length} Kennzahlen)</summary>
      <div class="table-wrap"><table><thead><tr><th>Kennzahl</th><th class="num">Vorher</th><th class="num">Zuletzt</th><th class="num">Veränderung</th></tr></thead>
      <tbody>${cmp.comparisons.map((c) => html`<tr><td>${c.title}<div class="muted tiny">${c.unit}</div></td><td class="num">${fmt(c.previousValue, c.unit === 's/100 m' || c.unit === 'm/s' ? 2 : 0)}</td><td class="num">${fmt(c.currentValue, c.unit === 's/100 m' || c.unit === 'm/s' ? 2 : 0)}</td><td class="num">${changeText(c.percentageChange)}</td></tr>`)}</tbody></table></div>
      ${cmp.notes.length ? html`<div class="note">${noteList(cmp.notes)}</div>` : ''}
      </details>
    </div>
    ${anomalyCard(data)}
    <div class="card"><h2>Weitere Auswertungen</h2><ul class="list">
      ${link('#/analysis/adaptation', 'heart', 'Anpassung & Form', 'Formkurve, Prognose zum Wettkampf, Fortschritt je Bereich')}
      ${link('#/analysis/forecast', 'trophy', 'Prognose', 'Zeitentwicklung und Chance aufs Wettkampfziel')}
      ${link('#/analysis/profile', 'list', 'Dein Profil', 'Deine typischen Werte und Gewohnheiten')}
      ${link('#/coach/reports', 'coach', 'Berichte', 'Woche, Monat, Saison')}
      ${link('#/analysis/explorer', 'sparkle', 'Explorer', 'Zwei beliebige Werte selbst vergleichen')}
    </ul></div>` };
}

const SWIM_SECTIONS = [
  ['races', 'Wettkampf', races],
  ['starts', 'Starts', (ctx) => ({ html: startsCard(ctx.repo.snapshot().swims) })],
  ['training', 'Training', (ctx) => { const c = cssCard(ctx); const a = swimProgress(ctx); return { html: html`${c.html}${a.html}`, bind(view) { c.bind?.(view); a.bind?.(view); } }; }],
  ['zones', 'Herzfrequenzzonen', zonesTab]
];

function swimTab(ctx, alias) {
  const s = sections(ctx, '#/analysis/swim', SWIM_SECTIONS, alias);
  return { html: html`${s.tabs}${s.body.html}`, bind(view) { s.body.bind?.(view); } };
}

const RECOVERY_SECTIONS = [
  ['rec', 'Erholung', recoveryTab],
  ['checkin', 'Check-in', (ctx) => ({ html: checkInSection(ctx) })],
  ['body', 'Körper', bodyTab],
  ['energy', 'Energie', energyTab],
  ['nutrition', 'Ernährung', nutrition]
];

function recoveryAll(ctx, alias) {
  const days = [30, 90, 180].includes(Number(ctx.params.query.days)) ? Number(ctx.params.query.days) : 90;
  const c2 = { ...ctx, params: { ...ctx.params, query: { ...ctx.params.query, days: String(days) } } };
  const data = ctx.repo.snapshot(); const now = new Date();
  const rd = readiness(data, now);
  const s = sections(c2, '#/analysis/recovery', RECOVERY_SECTIONS, alias, { days: days === 90 ? null : days });
  // Der Zeitraum gilt für alle Abschnitte außer Ernährung, die immer 14 Tage zeigt.
  const rangeLink = (d) => `#/analysis/recovery?${new URLSearchParams({ ...(s.key === 'rec' ? {} : { s: s.key }), ...(d === 90 ? {} : { days: String(d) }) })}`.replace(/\?$/, '');
  return {
    html: html`
      <div class="card">${recoveryHero(latestRecovery(data.measurements, now), { extra: rd.level ? html`<p class="small" style="margin:8px 0 0">${rd.label}: ${rd.advice}</p>` : '' })}</div>
      ${s.tabs}
      ${s.key === 'nutrition' ? '' : html`<div class="chips subtle" style="margin-bottom:12px" role="group" aria-label="Zeitraum">${[30, 90, 180].map((d) => html`<a class="chip" href="${rangeLink(d)}" aria-pressed="${d === days}">${d} Tage</a>`)}</div>`}
      ${s.body.html}`,
    bind(view) { s.body.bind?.(view); }
  };
}

function swimProgress({ repo, params }) {
  const data = repo.snapshot();
  const perf = trainingPerformance(data);
  const swimSel = perf.swimProgressions.find((p) => p.id === params.query.swim) || perf.swimProgressions.slice().sort((a, b) => b.points.length - a.points.length)[0];
  const quality = swimTrainingQuality(data, lastDays(28));
  const swimLabel = (p) => `${p.distanceMeters} m ${STROKES[p.stroke]} · ${p.courseMeters}-m-Becken`;
  return {
    html: html`
      <div class="card"><h2>Schwimmtempo-Progression</h2>
        ${perf.swimProgressions.length ? html`
          <div class="field"><label for="swim-sel">Distanz · Lage · Becken</label><select class="input" id="swim-sel">${perf.swimProgressions.map((p) => html`<option value="${p.id}" ${p === swimSel ? html`selected` : ''}>${swimLabel(p)} (${p.points.length})</option>`)}</select></div>
          <div class="metrics" style="margin:12px 0">${metric('Beste Zeit', fmtSwimTime(swimSel.bestTimeSeconds), { unit: 's' })}${metric('Letzte Zeit', fmtSwimTime(swimSel.latestTimeSeconds), { unit: 's' })}${metric('Bestes Tempo', fmtSwimTime(swimSel.bestSecondsPer100m), { unit: 's/100 m' })}${metric('Wiederholungen', fmt(swimSel.points.length))}</div>
          ${chart({ type: 'line', series: [{ name: 'Zeit', points: swimSel.points.map((p) => ({ x: p.date, y: p.timeSeconds, note: `${INTENSITIES[p.intensity]} · ${p.sessionTitle}` })) }], yUnit: 's', yFormat: (v) => fmtSwimTime(v), ariaLabel: `Zeiten ${swimLabel(swimSel)}` })}
          <p class="note">Niedrigere Werte = schneller. Nur absolvierte, getimte Wiederholungen mit exakt gleicher Distanz, Lage und Beckenlänge; Intensitäten können sich unterscheiden (im Tooltip).</p>`
        : emptyState('Noch keine getimten Wiederholungen.')}
      </div>
      <div class="card"><h2>Zielzeiten-Treffer (28 Tage)</h2>
        <div class="metrics">${metric('Zieltreffer', isNum(quality.onTargetPercent) ? fmt(quality.onTargetPercent) : '—', { unit: '%', sub: `Toleranz ±${quality.tolerancePercent} %` })}${metric('Ø Abweichung', isNum(quality.meanAbsoluteTargetDeviationPercent) ? fmt(quality.meanAbsoluteTargetDeviationPercent, 1) : '—', { unit: '%' })}${metric('Mit Zielzeit', fmt(quality.targetedRepetitionCount))}${metric('Zielabdeckung', isNum(quality.targetCoveragePercent) ? fmt(quality.targetCoveragePercent) : '—', { unit: '%' })}</div>
        ${quality.targetExecutionGroups.length ? html`<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Gruppe</th><th class="num">Wdh.</th><th class="num">Treffer</th><th class="num">Ø Δ Zeit</th></tr></thead>
          <tbody>${quality.targetExecutionGroups.map((g) => html`<tr><td>${g.distanceMeters} m ${STROKES[g.stroke]} · ${INTENSITIES[g.intensity]} · ${g.courseMeters} m</td><td class="num">${g.repetitionCount}</td><td class="num">${g.onTargetCount}</td><td class="num">${fmt(g.meanDeltaSeconds, 2)} s</td></tr>`)}</tbody></table></div>
          <p class="note">Δ Zeit = Ist − Ziel; positiv bedeutet langsamer als geplant.</p>` : ''}
      </div>`,
    bind(view) {
      // Die Auswahl gehört zu „Schwimmtempo-Progression“ im Abschnitt Training und wird dort über
      // `swim` gelesen. Vorher führte sie zum Wettkampf-Abschnitt, der `swim` gar nicht kennt –
      // die Auswahl war damit wirkungslos und die Seite sprang weg.
      view.querySelector('#swim-sel')?.addEventListener('change', (e) => { location.hash = `#/analysis/swim?s=training&swim=${encodeURIComponent(e.target.value)}`; });
    }
  };
}

// ---------- Explorer ----------
function explorer({ repo, params }) {
  const q = params.query;
  const days = Number(q.days || 90);
  const gran = q.g === 'daily' ? 'daily' : 'weekly';
  const a = EXPLORER_METRICS[q.a] ? q.a : 'swimMeters';
  const b = EXPLORER_METRICS[q.b] ? q.b : '';
  const exp = performanceExplorer(repo.snapshot(), lastDays(days), { granularity: gran, metrics: [a, b].filter(Boolean) });
  const sa = exp.series[0]; const sb = b ? exp.series[1] : null;
  const pair = sb ? pairSeries(sa, sb) : null;
  const groups = [...groupBy(Object.entries(EXPLORER_METRICS), ([, m]) => m.group).entries()];
  const opts = (sel, allowNone) => html`${allowNone ? html`<option value="">— keine —</option>` : ''}${groups.map(([g, list]) => html`<optgroup label="${g}">${list.map(([k, m]) => html`<option value="${k}" ${k === sel ? html`selected` : ''}>${m.title}</option>`)}</optgroup>`)}`;
  const seriesCard = (s, slot) => html`<div class="card"><div class="card-head"><h2>${s.title}</h2><span class="badge">${s.unit || 'Wert'} · ${s.agg === 'sum' ? 'Summe' : 'Mittel'}</span></div>
    <div class="metrics" style="margin-bottom:12px">${metric('Zuletzt', fmt(s.latestValue, s.unit === 'kg' || s.unit === '/10' ? 1 : 0), { unit: s.unit })}${metric('Durchschnitt', fmt(s.averageValue, 1), { unit: s.unit })}${metric('Min / Max', s.points.length ? `${fmt(s.minimumValue, 1)} / ${fmt(s.maximumValue, 1)}` : '—')}${metric('Abdeckung', `${fmt(s.coveragePercent)} %`, { sub: `${s.observedDays} von ${s.periodDays} ${gran === 'daily' ? 'Tagen' : 'Wochen'}` })}</div>
    ${chart({ type: 'line', series: [{ name: s.title, slot, points: s.points.map((p) => ({ x: p.date, y: p.value, note: `${p.sampleCount} Werte${p.estimatedSamples ? `, ${p.estimatedSamples} geschätzt` : ''}${p.sourceSummary ? ` · ${p.sourceSummary}` : ''}` })) }], yUnit: s.unit, ariaLabel: `${s.title} Verlauf` })}</div>`;
  return {
    html: html`
      <form class="card form" id="exp-form">
        <div class="field-row"><div class="field"><label for="ea">Metrik</label><select class="input" id="ea" name="a">${opts(a, false)}</select></div><div class="field"><label for="eb">Vergleichen mit</label><select class="input" id="eb" name="b">${opts(b, true)}</select></div></div>
        <p class="small" style="margin:0"><a href="#/analysis/correlations">Automatisch gefundene Zusammenhänge ansehen ${icon('chevron', { size: 12 })}</a></p>
        <div class="field-row"><div class="field"><label for="ed">Zeitraum</label><select class="input" id="ed" name="days">${RANGES.map(([d, l]) => html`<option value="${d}" ${d === days ? html`selected` : ''}>${l.replace(' T', ' Tage').replace(' M', ' Monate').replace(' J', ' Jahr')}</option>`)}</select></div><div class="field"><label for="eg">Auflösung</label><select class="input" id="eg" name="g"><option value="weekly" ${gran === 'weekly' ? html`selected` : ''}>Wochen</option><option value="daily" ${gran === 'daily' ? html`selected` : ''}>Tage</option></select></div></div>
      </form>
      ${seriesCard(sa, 0)}
      ${sb ? seriesCard(sb, 1) : ''}
      ${pair ? html`<div class="card"><h2>${sa.title} × ${sb.title}</h2>
        ${pair.coefficient !== null ? html`<div class="metrics" style="margin-bottom:12px">${metric('Korrelation r', fmt(pair.coefficient, 2), { sub: strengthLabel(pair.coefficient) })}${metric('Wertepaare n', fmt(pair.sampleCount))}</div>` : html`<p class="muted small">Nur ${pair.sampleCount} gemeinsame ${gran === 'daily' ? 'Tage' : 'Wochen'} – mindestens ${pair.minimumPairs} nötig, deshalb kein Koeffizient.</p>`}
        ${chart({ type: 'scatter', trend: pair.coefficient !== null, series: [{ name: 'Paare', slot: 2, points: pair.pairs.map((p) => ({ x: p[0], y: p[1] })) }], xLabel: `${sa.title}${sa.unit ? ` (${sa.unit})` : ''}`, yLabel: `${sb.title}${sb.unit ? ` (${sb.unit})` : ''}`, pointLabel: 'Paar', height: 220 })}
        <p class="note"><strong>Korrelation ≠ Kausalität.</strong> Der Wert beschreibt nur, wie stark sich beide Größen in deinen Daten gemeinsam verändern.</p></div>` : ''}
      <div class="card">${noteList(exp.notes, 'Hinweise')}</div>`,
    bind(view) {
      const form = view.querySelector('#exp-form');
      form.addEventListener('change', () => { const f = new FormData(form); location.hash = `#/analysis/explorer?${new URLSearchParams([...f.entries()])}`; });
    }
  };
}

// ---------- Correlations ----------
// ---------- Races ----------
function races({ repo, params }) {
  const data = repo.snapshot();
  const perf = racePerformance(data.races);
  const sprint = sprintPerformance(data.races, data);
  const prep = competitionPreparation(data.goals, data.races);
  const progs = perf.progression.filter((p) => p.results.length >= 1).sort((a, b) => b.results.length - a.results.length);
  const sel = progs.find((p) => p.id === params.query.p) || progs[0];
  const sprintRows = sprint.events.filter((e) => e.officialBest || e.trainingTestBest || e.relayBest || e.trainingRepCount);
  return {
    html: html`
      ${prep.upcoming.length ? html`<div class="card"><h2>${icon('target')} Wettkampfvorbereitung</h2><ul class="list">${prep.upcoming.map((p) => html`<li class="list-item"><div class="li-main"><div class="li-title">${p.goal.competitionName} · ${p.goal.event} (${courseLabel(p.goal.course)})</div>
        <div class="li-sub">${formatDate(p.goal.competitionDate)} · noch ${p.daysUntilCompetition} Tage · Phase: ${p.phaseTitle} · Ziel ${fmtSwimTime(p.goal.targetSeconds)} s · offizielle Bestzeit ${p.officialPersonalBest ? `${fmtSwimTime(p.officialPersonalBest.timeSeconds)} s` : '—'}</div></div>
        <div class="li-value">${p.targetAchieved ? html`<span class="badge good">erreicht</span>` : isNum(p.secondsToTarget) ? `${fmt(p.secondsToTarget, 2)} s` : '—'}</div></li>`)}</ul><p class="note">${prep.note}</p></div>` : ''}
      <div class="card"><h2>Zeitverlauf je Disziplin, Becken und Ergebnistyp</h2>
        ${sel ? html`<div class="field"><label for="prog-sel">Reihe</label><select class="input" id="prog-sel">${progs.map((p) => html`<option value="${p.id}" ${p === sel ? html`selected` : ''}>${p.event} · ${courseLabel(p.course)} · ${RESULT_TYPES[p.resultType]} (${p.results.length})</option>`)}</select></div>
          <div class="metrics" style="margin:12px 0">${metric('Bestzeit', fmtSwimTime(sel.personalBest.timeSeconds), { unit: 's', sub: formatDate(sel.personalBest.date) })}${metric('Erstes Ergebnis', fmtSwimTime(sel.firstResult.timeSeconds), { unit: 's' })}${metric('Letztes Ergebnis', fmtSwimTime(sel.latestResult.timeSeconds), { unit: 's' })}${metric('Seit erstem', isNum(sel.improvementFromFirstSeconds) ? fmt(sel.improvementFromFirstSeconds, 2) : '—', { unit: 's', sub: 'positiv = schneller' })}</div>
          ${chart({ type: 'line', series: [{ name: 'Zeit', points: sel.results.map((r) => ({ x: r.date, y: r.timeSeconds, note: r.competition || '' })) }], yUnit: 's', yFormat: (v) => fmtSwimTime(v), ariaLabel: `Zeitverlauf ${sel.event}` })}`
        : emptyState('Noch keine Ergebnisse.', { href: '#/training/races/new', label: 'Zeit erfassen' })}
      </div>
      <div class="card"><h2>Sprintanalyse</h2>
        ${sprintRows.length ? html`<div class="table-wrap"><table><thead><tr><th>Disziplin</th><th class="num">Offiziell</th><th class="num">Zeittest</th><th class="num">Staffel</th><th class="num">Schnellste Trainings-Wdh.</th><th class="num">Median letzte 10</th></tr></thead>
          <tbody>${sprintRows.map((e) => html`<tr><td>${e.event.title}<div class="muted tiny">${courseLabel(e.course)}</div></td><td class="num">${e.officialBest ? fmtSwimTime(e.officialBest.timeSeconds) : '—'}</td><td class="num">${e.trainingTestBest ? fmtSwimTime(e.trainingTestBest.timeSeconds) : '—'}</td><td class="num">${e.relayBest ? fmtSwimTime(e.relayBest.timeSeconds) : '—'}</td><td class="num">${e.fastestTrainingRep ? fmtSwimTime(e.fastestTrainingRep.seconds) : '—'}</td><td class="num">${isNum(e.recentTrainingRepMedian) ? fmtSwimTime(e.recentTrainingRepMedian) : '—'}${e.trainingRepCount ? html`<div class="muted tiny">n = ${Math.min(10, e.trainingRepCount)}</div>` : ''}</td></tr>`)}</tbody></table></div>` : emptyState('Keine Sprintergebnisse.')}
        <p class="note">${sprint.note}</p>
      </div>
      <div class="card"><h2>Bestzeiten nach Typ</h2>
        ${perf.eventSummaries.length ? html`<div class="table-wrap"><table><thead><tr><th>Disziplin</th><th class="num">Offiziell</th><th class="num">Zeittest</th><th class="num">Staffel-Split</th><th class="num">Test − offiziell</th></tr></thead>
        <tbody>${perf.eventSummaries.slice().sort((a, b) => localeCompare(a.event, b.event)).map((s) => html`<tr><td>${s.event}<div class="muted tiny">${courseLabel(s.course)} · ${s.resultCount} Ergebnisse</div></td><td class="num">${s.officialBest ? fmtSwimTime(s.officialBest.timeSeconds) : '—'}</td><td class="num">${s.trainingBest ? fmtSwimTime(s.trainingBest.timeSeconds) : '—'}</td><td class="num">${s.relayBest ? fmtSwimTime(s.relayBest.timeSeconds) : '—'}</td><td class="num">${isNum(s.trainingMinusOfficialBestSeconds) ? fmt(s.trainingMinusOfficialBestSeconds, 2) : '—'}</td></tr>`)}</tbody></table></div>` : ''}
        <p class="note">Staffel-Splits (fliegender Start) werden nie als offizielle Einzelbestzeit gewertet.</p>
      </div>`,
    bind(view) { view.querySelector('#prog-sel')?.addEventListener('change', (e) => { location.hash = `#/analysis/races?p=${encodeURIComponent(e.target.value)}`; }); }
  };
}

// ---------- Nutrition & body ----------
function nutrition({ repo }) {
  const rev = nutritionPerformanceReview(repo.snapshot());
  const n = rev.nutrition;
  const bc = rev.bodyComposition;
  return {
    html: html`
      <div class="card"><div class="card-head"><h2>Ernährung und Leistung (14 Tage)</h2><a class="btn small" href="#/nutrition">Ernährung öffnen</a></div>
        <div class="metrics">${metric('Erfasste Tage', `${n.loggedDays}/14`)}${metric('Ø Kalorien', fmt(n.averageCalories), { unit: 'kcal' })}${metric('Ø Protein', fmt(n.averageProteinGrams), { unit: 'g' })}${metric('Ø Bilanz', isNum(n.averageBalance) ? fmt(n.averageBalance) : '—', { unit: 'kcal', sub: `${n.balanceDays} Tage mit Verbrauchswert` })}
          ${metric('Trainingstage', fmt(rev.trainingDays))}${metric('Schwimmmeter', fmt(rev.swimMeters), { unit: 'm' })}${metric('Krafteinheiten', fmt(rev.strengthWorkouts))}${metric('Gewichtstrend', isNum(rev.weeklyWeightChangeKgPerWeek) ? fmt(rev.weeklyWeightChangeKgPerWeek, 2) : '—', { unit: 'kg/Woche' })}</div>
      </div>
      ${rev.signals.length ? rev.signals.map((s) => html`<div class="card rec ${s.severity === 'caution' ? 'medium' : 'low'}"><div class="rec-meta">${severityBadge(s.severity)}</div><h2>${s.title}</h2><p>${s.observation}</p><p class="muted">${s.suggestedAction}</p></div>`)
        : html`<div class="card"><p class="muted small">Keine auffälligen Signale im Abgleich von Ernährung, Körperwerten und Training.</p></div>`}
      ${bc.snapshots.length ? html`<div class="card"><h2>Körperzusammensetzung</h2>
        ${chart({ type: 'line', series: [{ name: 'Gewicht', points: bc.snapshots.filter((s) => isNum(s.weightKg)).map((s) => ({ x: s.date, y: s.weightKg })) }], yUnit: 'kg', yFormat: (v) => fmt(v, 1), height: 170, ariaLabel: 'Körpergewicht' })}
        ${bc.snapshots.some((s) => isNum(s.fatFreeMassKg)) ? html`<h3>Fettfreie Masse</h3>${chart({ type: 'line', series: [{ name: 'Fettfreie Masse', slot: 2, points: bc.snapshots.filter((s) => isNum(s.fatFreeMassKg)).map((s) => ({ x: s.date, y: s.fatFreeMassKg, note: s.derivedFatFreeMass ? 'berechnet' : 'gemessen' })) }], yUnit: 'kg', yFormat: (v) => fmt(v, 1), height: 170, ariaLabel: 'Fettfreie Masse' })}` : ''}
        <p class="note">Gewicht und fettfreie Masse haben unterschiedliche Bedeutungen und werden in getrennten Diagrammen gezeigt.</p></div>` : ''}
      <div class="card">${noteList(rev.limitations, 'Grenzen')}</div>`
  };
}

export { normalizeEvent, toDate };
