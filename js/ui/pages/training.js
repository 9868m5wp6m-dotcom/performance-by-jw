// Training: overview, swim & strength lists, VBT analysis.
import { html, icon, metric, emptyState, segmented, topbar, noteList, changeText } from '../dom.js';
import { chart, progress } from '../charts.js';
import { fmt, fmtSwimTime, isNum, mean, sum } from '../../core/util.js';
import { weeklyZones, intensityDistribution, planWeekFor, zoneTargetCheck } from '../../core/analytics/zones.js';
import { weeklyBandBars, distributionBlock, fmtMin, targetRows, recommendationBlock } from '../zonesView.js';
import { zoneRecommendation } from '../../core/analytics/zonePlan.js';
import { currentPeriodWeek } from '../../core/analytics/periodTargets.js';
import { weekTargetBars } from '../periodView.js';
import { formatDate, formatWeekdayDate, lastDays, toDate, startOfWeek, addDays, inRange } from '../../core/dates.js';
import { completedMeters, plannedMeters, completedSetCount, completedTonnageKg, INTENSITIES, INTENSITY_ORDER, STROKES, PLANNED_KIND } from '../../core/model.js';
import { trainingSummary, weeklyTrainingTrend, trainingLoadReview, swimPerformanceSummary, strengthExerciseSummaries, swimTrainingQuality } from '../../core/analytics/training.js';
import { vbtPerformance } from '../../core/analytics/vbt.js';
import { demoBanner, hrBadge } from './shared.js';
import { routinesSection, bindRoutineStarts } from './routines.js';
import { activityFor, sportKind, sportLabel } from '../../core/import/whoop.js';
import { formatTime } from '../../core/dates.js';
import { liveButton } from './live.js';
import { startsCard } from '../startsView.js';

export const TRAINING_TABS = [
  ['#/training', 'Woche'], ['#/training/swim', 'Schwimmen'], ['#/training/strength', 'Kraft'],
  ['#/training/plan', 'Plan'], ['#/training/tests', 'Tests']
];
export const PLAN_SUBTABS = [['#/training/plan', 'Trainingspläne'], ['#/training/races', 'Wettkämpfe & Ziele']];

export function renderTrainingOverview(view, { repo }) {
  const data = repo.snapshot();
  const now = new Date();
  const weekStart = startOfWeek(now);
  const weekRange = { start: weekStart, end: addDays(weekStart, 7) };
  const zw = weeklyZones(data.activities, { weeks: 1, endingAt: now, kind: 'endurance' })[0];
  const pw = planWeekFor(data.plans, now);
  const cpw = currentPeriodWeek(data, now);
  const swims = data.swims.filter((s) => !s.planned && inRange(s.date, weekRange));
  const strength = data.strength.filter((w) => inRange(w.date, weekRange));
  const acts = data.activities.filter((a) => inRange(a.start, weekRange));
  const swimActs = acts.filter((a) => sportKind(a.sport) === 'swim');
  const strActs = acts.filter((a) => sportKind(a.sport) === 'strength');
  const usedS = new Set(swims.map((s) => activityFor(s, 'swim', data.activities)?.id).filter(Boolean));
  const usedK = new Set(strength.map((w) => activityFor(w, 'strength', data.activities)?.id).filter(Boolean));
  const swimCount = swims.length + swimActs.filter((a) => !usedS.has(a.id)).length;
  const strengthCount = strength.length + strActs.filter((a) => !usedK.has(a.id)).length;
  const cardioCount = acts.filter((a) => sportKind(a.sport) === 'cardio').length;
  const planned = pw ? pw.plan.sessions.filter((x) => inRange(x.date, weekRange)).sort((a, b) => toDate(a.date) - toDate(b.date)) : [];
  const items = [
    ...swims.map((s) => ({ at: toDate(s.date), title: s.title, sub: `${fmt(completedMeters(s))} m${s.sprintMeters > 0 ? ` · Sprint ${fmt(s.sprintMeters)} m` : ''}`, href: `#/training/swim/${s.id}`, a: activityFor(s, 'swim', data.activities), kind: 'swim' })),
    ...strength.map((w) => ({ at: toDate(w.date), title: w.trainingDay, sub: `${completedSetCount(w)} Arbeitssätze`, href: `#/training/strength/${w.id}`, a: activityFor(w, 'strength', data.activities), kind: 'strength' })),
    ...acts.filter((a) => !usedS.has(a.id) && !usedK.has(a.id)).map((a) => ({ at: toDate(a.start), title: sportLabel(a.sport), sub: 'WHOOP', href: sportKind(a.sport) === 'swim' ? `#/training/swim/new?whoop=${a.id}` : sportKind(a.sport) === 'strength' ? `#/training/strength/new?whoop=${a.id}` : null, a, kind: sportKind(a.sport) }))
  ].sort((x, y) => y.at - x.at);
  const ico = { swim: 'swim', strength: 'strength', cardio: 'heart', other: 'heart' };
  view.innerHTML = String(html`
    ${topbar('Training', { actions: liveButton(repo) })}
    ${demoBanner(repo)}
    ${segmented(TRAINING_TABS, '#/training')}
    <div class="card"><div class="card-head"><h2>Diese Woche</h2><span class="muted small">ab ${formatDate(weekStart)}</span></div>
      <div class="kpi-grid">
        <div class="kpi"><span class="kpi-label">Schwimmen</span><span class="kpi-value">${fmt(swimCount)}</span><span class="kpi-sub">${pw ? `geplant ${pw.plan.sessions.filter((x) => x.kind === 'swimming' && inRange(x.date, weekRange)).length}` : 'Einheiten'}</span></div>
        <div class="kpi"><span class="kpi-label">Kraft</span><span class="kpi-value">${fmt(strengthCount)}</span><span class="kpi-sub">${pw ? `geplant ${pw.plan.sessions.filter((x) => x.kind === 'strength' && inRange(x.date, weekRange)).length}` : 'Einheiten'}</span></div>
        <div class="kpi"><span class="kpi-label">Rad, Ergo & Lauf</span><span class="kpi-value">${fmt(cardioCount)}</span><span class="kpi-sub">${pw ? `geplant ${pw.plan.sessions.filter((x) => x.kind === 'cardio' && inRange(x.date, weekRange)).length}` : 'Einheiten (WHOOP)'}</span></div>
        <div class="kpi"><span class="kpi-label">Ausdauerzeit (WHOOP)</span><span class="kpi-value">${fmtMin(zw.minutes)}</span><span class="kpi-sub">Schwimmen + Rad, Ergo & Lauf</span></div>
      </div>
      ${pw ? html`<p class="small" style="margin-top:8px">Phase: <strong>${pw.week.phaseTitle || '—'}</strong>${pw.week.focus ? ` · ${pw.week.focus}` : ''}${pw.week.strengthFocus ? html`<br>Kraft: ${pw.week.strengthFocus}` : ''}</p>` : ''}
      ${cpw?.targets ? html`<h3>Wochenziele</h3>${weekTargetBars(cpw)}<p class="note">Rad, Ergo & Lauf zählen weniger (aerob × 0,8, hart × 0,4) · <a href="#/training/plan/${cpw.plan.id}">Periodisierung</a> · <a href="#/training/plan/${cpw.plan.id}/targets">Ziele ändern</a></p>` : ''}
      <h3>Herzfrequenzzonen</h3>
      ${recommendationBlock(zoneRecommendation(data, now), { compact: true })}
      <p class="note"><a href="#/analysis/zones">Empfehlung & Verlauf</a> · <a href="#/analysis/zones?guide=1">Zonen erklärt</a></p>
    </div>
    ${planned.length ? html`<div class="card"><div class="card-head"><h2>${icon('calendar')} Plan dieser Woche</h2><a class="small" href="#/training/plan/${pw.plan.id}">${pw.plan.name}</a></div>
      <ul class="list">${planned.map((x) => html`<li><a class="list-item" href="#/training/plan/${pw.plan.id}/session/${x.id}"><div class="li-main"><div class="li-title">${x.title} ${x.status === 'completed' ? html`<span class="badge good">erledigt</span>` : x.status === 'skipped' ? html`<span class="badge">ausgefallen</span>` : ''}</div>
        <div class="li-sub">${formatWeekdayDate(x.date)} · ${PLANNED_KIND[x.kind]}${x.plannedDurationMinutes ? ` · ${x.plannedDurationMinutes} min` : ''}${x.plannedMeters ? ` · ${fmt(x.plannedMeters)} m` : ''}${x.targetZone ? ` · ${x.targetZone}` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul></div>` : ''}
    <div class="card"><h2>Einheiten dieser Woche</h2>
      ${items.length ? html`<ul class="list">${items.map((it) => { const body = html`<div class="li-main"><div class="li-title">${icon(ico[it.kind] || 'heart', { size: 14 })} ${it.title}${hrBadge(it.a)}</div><div class="li-sub">${formatWeekdayDate(it.at)}, ${formatTime(it.at)} · ${it.sub}${it.a ? ` · ${Math.round((toDate(it.a.end) - toDate(it.a.start)) / 60000)} min · Strain ${fmt(it.a.strain, 1)}` : ''}</div></div>`;
        return it.href ? html`<li><a class="list-item" href="${it.href}">${body}<span class="chev">${icon('chevron')}</span></a></li>` : html`<li><div class="list-item">${body}</div></li>`; })}</ul>`
        : emptyState('Diese Woche noch kein Training erfasst oder von WHOOP übertragen.')}
    </div>
  `);
}

export function renderSwimList(view, { repo, params }) {
  const showPlanned = params.query.planned === '1';
  const data = repo.snapshot();
  const swims = data.swims.filter((s) => Boolean(s.planned) === showPlanned).sort((a, b) => toDate(b.date) - toDate(a.date));
  // WHOOP swim workouts count as sessions on their own; documenting meters/sets is optional.
  const linked = new Set(data.swims.filter((s) => !s.planned).map((s) => activityFor(s, 'swim', data.activities)?.id).filter(Boolean));
  const whoopSwims = data.activities.filter((a) => sportKind(a.sport) === 'swim');
  const orphans = whoopSwims.filter((a) => !linked.has(a.id));
  const weeks = weeklyZones(data.activities, { weeks: 8, kind: 'swim' });
  const cur = weeks[weeks.length - 1];
  const last4 = weeks.slice(-5, -1);
  const dist = intensityDistribution(last4.reduce((acc, w) => acc.map((v, i) => v + w.zones[i]), [0, 0, 0, 0, 0, 0]));
  const items = showPlanned ? swims.map((s) => ({ at: toDate(s.date), s })) : [...swims.map((s) => ({ at: toDate(s.date), s })), ...orphans.map((a) => ({ at: toDate(a.start), a }))].sort((x, y) => y.at - x.at);
  const weekMeters = sum(data.swims.filter((s) => !s.planned && toDate(s.date) >= cur.weekStart).map(completedMeters));
  view.innerHTML = String(html`
    ${topbar('Schwimmen', { actions: html`<a class="btn primary small" href="#/training/swim/new${showPlanned ? '?planned=1' : ''}">${icon('plus')}Neu</a>` })}
    ${segmented(TRAINING_TABS, '#/training/swim')}
    ${showPlanned ? '' : html`<div class="card"><div class="card-head"><h2>Diese Woche</h2><a class="small" href="#/analysis/zones?kind=swim">Zonen-Analyse ${icon('chevron', { size: 12 })}</a></div>
      <div class="kpi-grid">
        <div class="kpi"><span class="kpi-label">Einheiten</span><span class="kpi-value">${fmt(Math.max(cur.sessions, data.swims.filter((s) => !s.planned && toDate(s.date) >= cur.weekStart).length))}</span><span class="kpi-sub">Ø ${fmt(mean(last4.map((w) => w.sessions)) ?? 0, 1)} in den 4 Wochen davor</span></div>
        <div class="kpi"><span class="kpi-label">Zeit im Wasser (WHOOP)</span><span class="kpi-value">${fmtMin(cur.minutes)}</span><span class="kpi-sub">Ø ${fmtMin(mean(last4.map((w) => w.minutes)) ?? 0)} pro Woche davor</span></div>
        <div class="kpi"><span class="kpi-label">Locker / Mittel / Hart</span><span class="kpi-value" style="font-size:1rem">${fmtMin(cur.bands.low)} · ${fmtMin(cur.bands.moderate)} · ${fmtMin(cur.bands.high)}</span><span class="kpi-sub">Z1–2 · Z3 · Z4–5</span></div>
        <div class="kpi"><span class="kpi-label">Strain Schwimmen</span><span class="kpi-value">${fmt(cur.strain, 1)}</span><span class="kpi-sub">${weekMeters ? `${fmt(weekMeters)} m dokumentiert` : 'Meter optional'}</span></div>
      </div></div>
      <div class="card"><h2>Zeit pro Intensität und Woche</h2>${whoopSwims.length ? weeklyBandBars(weeks) : emptyState('Noch keine WHOOP-Schwimmeinheiten. Stell bei WHOOP die Aktivität „Schwimmen“ ein – dann erscheinen sie hier automatisch.')}
        ${dist ? html`<h3>Verteilung der letzten 4 Wochen</h3>${distributionBlock(dist)}` : ''}</div>
      ${startsCard(data.swims)}`}
    <div class="chips" style="margin-bottom:12px">
      <a class="chip" href="#/training/swim" aria-pressed="${!showPlanned}">Absolviert</a>
      <a class="chip" href="#/training/swim?planned=1" aria-pressed="${showPlanned}">Geplant</a>
    </div>
    <div class="card">${items.length ? html`<ul class="list">${items.slice(0, 60).map(({ s, a }) => {
      if (a) return html`<li><a class="list-item" href="#/training/swim/new?whoop=${a.id}"><div class="li-main"><div class="li-title">${sportLabel(a.sport)} <span class="badge accent">WHOOP</span>${hrBadge(a)}</div>
        <div class="li-sub">${formatWeekdayDate(a.start)}, ${formatTime(a.start)} · ${Math.round((toDate(a.end) - toDate(a.start)) / 60000)} min · Strain ${fmt(a.strain, 1)} · Details optional</div></div>
        <div class="li-value">${a.distanceMeters ? `${fmt(a.distanceMeters)} m` : '—'}</div><span class="chev">${icon('chevron')}</span></a></li>`;
      const timed = s.reps.filter((r) => r.completed && isNum(r.actualSeconds)).length;
      return html`<li><a class="list-item" href="#/training/swim/${s.id}"><div class="li-main"><div class="li-title">${s.title}${showPlanned ? '' : hrBadge(activityFor(s, 'swim', data.activities))}</div>
        <div class="li-sub">${formatWeekdayDate(s.date)} · ${s.courseMeters}-m-Becken · ${s.reps.length} Wdh.${timed ? ` · ${timed} getimt` : ''}${s.starts?.length ? ` · ${s.starts.length} ${s.starts.length === 1 ? 'Start' : 'Starts'}` : ''}${isNum(s.rpe) ? ` · RPE ${s.rpe}` : ''}</div></div>
        <div class="li-value">${fmt(showPlanned ? plannedMeters(s) : completedMeters(s))} m${!showPlanned && s.sprintMeters > 0 ? html`<div class="tiny muted">Sprint ${fmt(s.sprintMeters)} m</div>` : ''}</div><span class="chev">${icon('chevron')}</span></a></li>`;
    })}</ul>` : emptyState(showPlanned ? 'Keine geplanten Schwimmeinheiten.' : 'Noch keine Schwimmeinheit – weder dokumentiert noch von WHOOP.', { href: '#/training/swim/new', label: 'Einheit erfassen' })}</div>
  `);
}

export function renderStrengthList(view, { repo }) {
  const data = repo.snapshot();
  const vbtCount = new Map();
  for (const v of data.vbt) vbtCount.set(v.workoutID, (vbtCount.get(v.workoutID) || 0) + 1);
  // Logged workouts plus WHOOP strength sessions that have no logged workout yet ("Sätze nachtragen").
  const used = new Set(data.strength.map((w) => activityFor(w, 'strength', data.activities)?.id).filter(Boolean));
  const orphans = data.activities.filter((a) => sportKind(a.sport) === 'strength' && !used.has(a.id));
  const items = [...data.strength.map((w) => ({ at: toDate(w.date), w })), ...orphans.map((a) => ({ at: toDate(a.start), a }))].sort((x, y) => y.at - x.at);
  view.innerHTML = String(html`
    ${topbar('Kraft', { actions: html`<a class="btn small" href="#/training/strength/import">${icon('upload')}Import</a>${liveButton(repo, 'Starten', 'plus')}` })}
    ${segmented(TRAINING_TABS, '#/training/strength')}
    ${routinesSection(repo)}
    <div class="card"><h2>Trainings</h2>${items.length ? html`<ul class="list">${items.map(({ w, a }) => w
      ? html`<li><a class="list-item" href="#/training/strength/${w.id}"><div class="li-main"><div class="li-title">${w.trainingDay}${w.origin === 'hevy' ? html` <span class="badge accent">Hevy</span>` : ''}${hrBadge(activityFor(w, 'strength', data.activities))}</div>
        <div class="li-sub">${formatWeekdayDate(w.date)} · ${completedSetCount(w)} Arbeitssätze · ${fmt(completedTonnageKg(w))} kg${vbtCount.get(w.id) ? ` · ${vbtCount.get(w.id)} VBT-Wdh.` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`
      : html`<li><a class="list-item" href="#/training/strength/new?whoop=${a.id}"><div class="li-main"><div class="li-title">WHOOP: ${sportLabel(a.sport)} <span class="badge accent">ohne Sätze</span>${hrBadge(a)}</div>
        <div class="li-sub">${formatWeekdayDate(a.start)}, ${formatTime(a.start)} · ${Math.round((toDate(a.end) - toDate(a.start)) / 60000)} min · Strain ${fmt(a.strain, 1)} · Sätze nachtragen</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>`
      : emptyState('Noch kein Krafttraining dokumentiert.', { href: '#/live', label: 'Training starten' })}</div>
    <div class="card"><div class="btn-row"><a class="btn small" href="#/analysis/strength">${icon('analysis')}Kraft-Kennzahlen</a><a class="btn small" href="#/training/vbt">VBT-Auswertung</a><a class="btn small" href="#/training/strength/import">${icon('upload')}Text importieren</a><a class="btn small" href="#/profile/hevy">${icon('download')}Hevy automatisch</a></div></div>
  `);
  bindRoutineStarts(view, repo);
}

export function renderVBT(view, { repo, params }) {
  const data = repo.snapshot();
  const perf = vbtPerformance(data.vbt);
  const groups = perf.progressions.slice().sort((a, b) => b.points.length - a.points.length);
  const sel = groups.find((g) => g.id === params.query.g) || groups[0] || null;
  const losses = perf.velocityLossBySet.slice().sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt)).slice(0, 15);
  view.innerHTML = String(html`
    ${topbar('Velocity Based Training', { back: '#/analysis/strength' })}
    ${!groups.length ? html`<div class="card">${emptyState('Noch keine VBT-Messungen. VBT-Werte werden pro Wiederholung direkt in einem Kraftworkout erfasst.', { href: '#/training/strength', label: 'Zu den Workouts' })}</div>` : html`
    <div class="card"><h2>Mittlere Geschwindigkeit je Übung und Last</h2>
      <div class="field"><label for="vbt-group">Übung · Last</label><select class="input" id="vbt-group">${groups.map((g) => html`<option value="${g.id}" ${g === sel ? html`selected` : ''}>${g.exercise} · ${fmt(g.loadKg, 1)} kg (${g.points.length} Wdh.)</option>`)}</select></div>
      <div class="metrics" style="margin:12px 0">${metric('Zuletzt', fmt(sel.latestMeanVelocity, 2), { unit: 'm/s' })}${metric('Bestwert', fmt(sel.bestMeanVelocity, 2), { unit: 'm/s' })}${metric('Leistung zuletzt', fmt(sel.latestMeanPower), { unit: 'W' })}${metric('Leistung Bestwert', fmt(sel.bestMeanPower), { unit: 'W' })}</div>
      ${chart({ type: 'line', series: [{ name: 'Mittlere Geschwindigkeit', points: sel.points.filter((p) => isNum(p.meanVelocityMetersPerSecond)).map((p) => ({ x: p.measuredAt, y: p.meanVelocityMetersPerSecond })) }], yUnit: 'm/s', yFormat: (v) => fmt(v, 2), ariaLabel: `Mittlere Geschwindigkeit ${sel.exercise} bei ${sel.loadKg} kg` })}
      <p class="note">Übungen und Lasten werden nie zusammengelegt: jede Kombination ist eine eigene Reihe. Jeder Punkt ist eine Wiederholung.</p>
    </div>
    <div class="card"><h2>Geschwindigkeitsverlust pro Satz</h2>
      <div class="table-wrap"><table><thead><tr><th>Datum</th><th>Übung</th><th class="num">Last</th><th class="num">Wdh.</th><th class="num">Erste</th><th class="num">Letzte</th><th class="num">Verlust</th></tr></thead>
      <tbody>${losses.map((l) => html`<tr><td>${formatDate(l.measuredAt)}</td><td>${l.exercise}</td><td class="num">${fmt(l.loadKg, 1)} kg</td><td class="num">${l.repCount}</td><td class="num">${fmt(l.firstMeanVelocity, 2)}</td><td class="num">${fmt(l.lastMeanVelocity, 2)}</td><td class="num">${fmt(l.percentage, 1)} %</td></tr>`)}</tbody></table></div>
      <p class="note">Verlust = (erste − letzte mittlere Geschwindigkeit) / erste, in Reihenfolge der Messzeitpunkte innerhalb eines Satzes. Mindestens zwei Wiederholungen nötig.</p>
    </div>`}
  `);
  view.querySelector('#vbt-group')?.addEventListener('change', (e) => { location.hash = `#/training/vbt?g=${encodeURIComponent(e.target.value)}`; });
}

export { STROKES, mean, noteList };


