// Training: overview, swim & strength lists, VBT analysis.
import { html, icon, metric, emptyState, segmented, topbar, noteList, changeText } from '../dom.js';
import { chart, progress } from '../charts.js';
import { fmt, fmtSwimTime, isNum, mean } from '../../core/util.js';
import { formatDate, formatWeekdayDate, lastDays, toDate } from '../../core/dates.js';
import { completedMeters, plannedMeters, completedSetCount, completedTonnageKg, INTENSITIES, INTENSITY_ORDER, STROKES } from '../../core/model.js';
import { trainingSummary, weeklyTrainingTrend, trainingLoadReview, swimPerformanceSummary, strengthExerciseSummaries, swimTrainingQuality } from '../../core/analytics/training.js';
import { vbtPerformance } from '../../core/analytics/vbt.js';
import { demoBanner, hrBadge } from './shared.js';
import { routinesSection, bindRoutineStarts } from './routines.js';
import { activityFor, sportKind, sportLabel } from '../../core/import/whoop.js';
import { formatTime } from '../../core/dates.js';

export const TRAINING_TABS = [
  ['#/training', 'Übersicht'], ['#/training/swim', 'Schwimmen'], ['#/training/strength', 'Kraft'],
  ['#/training/vbt', 'VBT'], ['#/training/plan', 'Plan'], ['#/training/races', 'Wettkampf']
];

export function renderTrainingOverview(view, { repo }) {
  const data = repo.snapshot();
  const now = new Date();
  const r28 = lastDays(28, now);
  const s = trainingSummary(data, r28);
  const swim = swimPerformanceSummary(data, r28);
  const trend = weeklyTrainingTrend(data, { weeks: 12, endingAt: now });
  const load = trainingLoadReview(weeklyTrainingTrend(data, { weeks: 9, endingAt: now }).weeks, now);
  const quality = swimTrainingQuality(data, r28);
  const done = trend.weeks.slice(0, -1);
  const wk = (w) => w.weekStart;
  const intensity = INTENSITY_ORDER.map((k) => quality.intensityVolumes.find((v) => v.intensity === k)).filter(Boolean);
  const totalI = intensity.reduce((a, v) => a + v.meters, 0);

  view.innerHTML = String(html`
    ${topbar('Training')}
    ${demoBanner(repo)}
    ${segmented(TRAINING_TABS, '#/training')}
    <div class="card"><div class="card-head"><h2>Letzte 28 Tage</h2></div>
      <div class="metrics">
        ${metric('Schwimmeinheiten', fmt(s.sessionCount))}
        ${metric('Geschwommen', fmt(s.completedMeters), { unit: 'm', sub: `geplant ${fmt(s.plannedMeters)} m` })}
        ${metric('Sprintmeter', fmt(swim.sprintMeters), { unit: 'm' })}
        ${metric('Ø Tempo getimt', isNum(swim.averageSecondsPer100m) ? fmtSwimTime(swim.averageSecondsPer100m) : '—', { unit: 's/100 m', sub: `${swim.timedRepetitions} getimte Wdh.` })}
        ${metric('Krafteinheiten', fmt(s.strengthWorkoutCount))}
        ${metric('Arbeitssätze', fmt(s.completedStrengthSets))}
        ${metric('Kraftvolumen', fmt(s.completedTonnageKg), { unit: 'kg' })}
        ${metric('Zieltreffer', isNum(quality.onTargetPercent) ? fmt(quality.onTargetPercent) : '—', { unit: '%', sub: `±${quality.tolerancePercent} % · ${quality.targetedRepetitionCount} Wdh. mit Zielzeit` })}
      </div>
    </div>

    <div class="cols-md-2">
      <div class="card"><h2>Schwimmumfang pro Woche</h2>
        ${chart({ type: 'bar', series: [{ name: 'Schwimmmeter', points: done.map((w) => ({ x: wk(w), y: w.swimMeters, note: `${w.swimSessions} Einheiten` })) }], yUnit: 'm', xHeader: 'Woche ab', xFormat: (d) => formatDate(d), ariaLabel: 'Schwimmmeter pro abgeschlossener Kalenderwoche', height: 180 })}
        <p class="note">Nur abgeschlossene Kalenderwochen (Mo–So). Eine Woche ohne dokumentierte Einheit zeigt 0 m – das heißt „nichts erfasst“, nicht zwingend „kein Training“.</p>
      </div>
      <div class="card"><h2>Kraft-Arbeitssätze pro Woche</h2>
        ${chart({ type: 'bar', series: [{ name: 'Arbeitssätze', slot: 1, points: done.map((w) => ({ x: wk(w), y: w.completedStrengthSets, note: `${w.strengthWorkouts} Workouts` })) }], xHeader: 'Woche ab', xFormat: (d) => formatDate(d), ariaLabel: 'Kraft-Arbeitssätze pro Woche', height: 180 })}
      </div>
    </div>

    <div class="card"><h2>Belastungsvergleich (4 vs. 4 Wochen)</h2>
      <div class="table-wrap"><table><thead><tr><th>Dimension</th><th class="num">Vorher Ø</th><th class="num">Zuletzt Ø</th><th class="num">Veränderung</th></tr></thead>
        <tbody>${load.comparisons.map((c) => html`<tr><td>${c.title}<div class="muted tiny">${c.unit} · ${c.recentObservedWeeks}/${c.previousObservedWeeks} Wochen mit Daten</div></td><td class="num">${fmt(c.previousAverage)}</td><td class="num">${fmt(c.recentAverage)}</td><td class="num">${changeText(c.changePercent)}</td></tr>`)}</tbody></table></div>
      <p class="note">${load.note}</p>
    </div>

    <div class="card"><h2>Intensitätsverteilung (28 Tage)</h2>
      ${intensity.length ? html`<div class="stack">${intensity.map((v) => progress(INTENSITIES[v.intensity], `${fmt(v.meters)} m · ${fmt((v.meters / totalI) * 100)} %`, (v.meters / totalI) * 100))}</div>` : emptyState('Keine absolvierten Wiederholungen im Zeitraum.')}
    </div>
    ${recentActivities(repo)}
  `);
}

export function renderSwimList(view, { repo, params }) {
  const showPlanned = params.query.planned === '1';
  const swims = repo.data.swims.filter((s) => Boolean(s.planned) === showPlanned).sort((a, b) => toDate(b.date) - toDate(a.date));
  view.innerHTML = String(html`
    ${topbar('Schwimmen', { actions: html`<a class="btn primary small" href="#/training/swim/new${showPlanned ? '?planned=1' : ''}">${icon('plus')}Neu</a>` })}
    ${segmented(TRAINING_TABS, '#/training/swim')}
    <div class="chips" style="margin-bottom:12px">
      <a class="chip" href="#/training/swim" aria-pressed="${!showPlanned}">Absolviert</a>
      <a class="chip" href="#/training/swim?planned=1" aria-pressed="${showPlanned}">Geplant</a>
    </div>
    <div class="card">${swims.length ? html`<ul class="list">${swims.map((s) => {
      const timed = s.reps.filter((r) => r.completed && isNum(r.actualSeconds)).length;
      return html`<li><a class="list-item" href="#/training/swim/${s.id}"><div class="li-main"><div class="li-title">${s.title}${showPlanned ? '' : hrBadge(activityFor(s, 'swim', repo.data.activities))}</div>
        <div class="li-sub">${formatWeekdayDate(s.date)} · ${s.courseMeters}-m-Becken · ${s.reps.length} Wdh.${timed ? ` · ${timed} getimt` : ''}${isNum(s.rpe) ? ` · RPE ${s.rpe}` : ''}</div></div>
        <div class="li-value">${fmt(showPlanned ? plannedMeters(s) : completedMeters(s))} m</div><span class="chev">${icon('chevron')}</span></a></li>`;
    })}</ul>` : emptyState(showPlanned ? 'Keine geplanten Schwimmeinheiten.' : 'Noch keine Schwimmeinheit dokumentiert.', { href: '#/training/swim/new', label: 'Einheit erfassen' })}</div>
  `);
}

export function renderStrengthList(view, { repo }) {
  const data = repo.snapshot();
  const vbtCount = new Map();
  for (const v of data.vbt) vbtCount.set(v.workoutID, (vbtCount.get(v.workoutID) || 0) + 1);
  const exercises = strengthExerciseSummaries(data, lastDays(56)).slice(0, 8);
  // Logged workouts plus WHOOP strength sessions that have no logged workout yet ("Sätze nachtragen").
  const used = new Set(data.strength.map((w) => activityFor(w, 'strength', data.activities)?.id).filter(Boolean));
  const orphans = data.activities.filter((a) => sportKind(a.sport) === 'strength' && !used.has(a.id));
  const items = [...data.strength.map((w) => ({ at: toDate(w.date), w })), ...orphans.map((a) => ({ at: toDate(a.start), a }))].sort((x, y) => y.at - x.at);
  view.innerHTML = String(html`
    ${topbar('Kraft', { actions: html`<a class="btn primary small" href="#/live">${icon('plus')}Training starten</a>` })}
    ${segmented(TRAINING_TABS, '#/training/strength')}
    ${routinesSection(repo)}
    <div class="card"><h2>Trainings</h2>${items.length ? html`<ul class="list">${items.map(({ w, a }) => w
      ? html`<li><a class="list-item" href="#/training/strength/${w.id}"><div class="li-main"><div class="li-title">${w.trainingDay}${w.origin === 'hevy' ? html` <span class="badge accent">Hevy</span>` : ''}${hrBadge(activityFor(w, 'strength', data.activities))}</div>
        <div class="li-sub">${formatWeekdayDate(w.date)} · ${completedSetCount(w)} Arbeitssätze · ${fmt(completedTonnageKg(w))} kg${vbtCount.get(w.id) ? ` · ${vbtCount.get(w.id)} VBT-Wdh.` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`
      : html`<li><a class="list-item" href="#/training/strength/new?whoop=${a.id}"><div class="li-main"><div class="li-title">WHOOP: ${sportLabel(a.sport)} <span class="badge accent">ohne Sätze</span>${hrBadge(a)}</div>
        <div class="li-sub">${formatWeekdayDate(a.start)}, ${formatTime(a.start)} · ${Math.round((toDate(a.end) - toDate(a.start)) / 60000)} min · Strain ${fmt(a.strain, 1)} · Sätze nachtragen</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>`
      : emptyState('Noch kein Krafttraining dokumentiert.', { href: '#/live', label: 'Training starten' })}</div>
    ${exercises.length ? html`<div class="card"><h2>Übungen (8 Wochen)</h2><div class="table-wrap"><table><thead><tr><th>Übung</th><th class="num">Sätze</th><th class="num">Bestes Gewicht</th><th class="num">e1RM</th><th class="num">Zuletzt</th></tr></thead>
      <tbody>${exercises.map((e) => html`<tr><td>${e.exercise}</td><td class="num">${e.completedSets}</td><td class="num">${fmt(e.bestWeightKg, 1)} kg</td><td class="num">${isNum(e.bestEstimatedOneRepMaxKg) ? `${fmt(e.bestEstimatedOneRepMaxKg, 1)} kg` : '—'}</td><td class="num">${formatDate(e.latestDate)}</td></tr>`)}</tbody></table></div>
      <p class="note">e1RM nach Epley, nur aus abgeschlossenen Arbeitssätzen mit höchstens 12 Wiederholungen – eine Schätzung, kein getesteter Maximalwert. Aufwärmsätze zählen nicht.</p></div>` : ''}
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
    ${topbar('Velocity Based Training')}
    ${segmented(TRAINING_TABS, '#/training/vbt')}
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

function recentActivities(repo) {
  const acts = repo.data.activities.slice().sort((a, b) => new Date(b.start) - new Date(a.start)).slice(0, 8);
  if (!acts.length) return '';
  const linked = (a) => {
    const kind = sportKind(a.sport);
    const pool = kind === 'swim' ? repo.data.swims.filter((s) => !s.planned) : repo.data.strength;
    const rec = pool.find((r) => activityFor(r, kind === 'swim' ? 'swim' : 'strength', [a]) === a);
    return rec ? (kind === 'swim' ? `#/training/swim/${rec.id}` : `#/training/strength/${rec.id}`) : null;
  };
  return html`<div class="card"><h2>${icon('heart')} WHOOP-Workouts</h2>
    <ul class="list">${acts.map((a) => { const href = linked(a); const body = html`<div class="li-main"><div class="li-title">${sportLabel(a.sport)}</div><div class="li-sub">${formatWeekdayDate(a.start)}, ${formatTime(a.start)} · ${Math.round((new Date(a.end) - new Date(a.start)) / 60000)} min · Strain ${fmt(a.strain, 1)}${href ? ' · zugeordnet' : ''}</div></div><div class="li-value">${a.averageHeartRate ? `Ø ${a.averageHeartRate}` : '—'}<span class="tiny muted"> bpm</span></div>`;
      return href ? html`<li><a class="list-item" href="${href}">${body}<span class="chev">${icon('chevron')}</span></a></li>` : html`<li><div class="list-item">${body}</div></li>`; })}</ul>
    <p class="note">Herzfrequenz, Strain und Zonen kommen aus WHOOP und werden deinen Trainings automatisch zugeordnet (Start innerhalb von 2 Stunden). Den Verlauf der Herzfrequenz stellt WHOOP nicht bereit, nur Durchschnitt, Maximum und Zonen.</p></div>`;
}

