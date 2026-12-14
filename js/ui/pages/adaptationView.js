// Anpassungs-Monitor: form curve (fitness / fatigue / form) with projection to competition day,
// plus the adaptation areas (endurance, strength, power, speed, recovery).
import { html } from '../dom.js';
import { chart } from '../charts.js';
import { fmt, isNum } from '../../core/util.js';
import { addDays, startOfDay, formatDate, dayKey } from '../../core/dates.js';
import { formCurve, formState, adaptationAreas, AREA_STATUS } from '../../core/analytics/adaptation.js';
import { competitionPreparation } from '../../core/analytics/race.js';

const VERDICT = { better: ['↗', 'good-text'], worse: ['↘', 'warn-text'], warn: ['!', 'crit-text'], same: ['→', 'muted'] };

export function adaptationTab({ repo }) {
  const data = repo.snapshot(); const now = new Date();
  const prep = competitionPreparation(data.goals || [], data.swims || [], { generatedAt: now });
  const next = prep.upcoming.find((u) => u.daysUntilCompetition <= 120) || null;
  const until = next ? startOfDay(next.goal.competitionDate) : addDays(now, 14);
  const curve = formCurve(data, { now, until, history: 90 });
  const areas = adaptationAreas(data, now);
  const st = formState(curve.today?.formPct);
  const raceDay = next ? curve.end : null;
  const raceSt = formState(raceDay?.formPct);
  const hasData = curve.daysOfData > 0;

  // nothing before the first workout
  const shownFrom = dayKey(addDays(now, -curve.daysOfData));
  const shown = (p) => p.day >= shownFrom;
  const pts = (key, projected) => curve.series.filter(shown).filter((p) => (projected ? p.projected || p.day === curve.today?.day : !p.projected)).map((p) => ({ x: p.day, y: Math.round(p[key] * 10) / 10 }));
  const pctPts = (projected) => curve.series.filter(shown).filter((p) => isNum(p.formPct) && (projected ? p.projected || p.day === curve.today?.day : !p.projected)).map((p) => ({ x: p.day, y: Math.round(p.formPct) }));

  const formCard = html`<div class="card adapt-form">
    <h2>Formkurve</h2>
    ${hasData ? html`
      <div class="adapt-now">
        <div><span class="eyebrow">Heute</span><div class="adapt-state"><span class="badge ${st.cls}">${st.label}</span>${isNum(curve.today?.formPct) ? html` <span class="muted small">${fmt(curve.today.formPct, 0)} %</span>` : ''}</div></div>
        ${next ? html`<div><span class="eyebrow">${next.goal.competitionName} · ${formatDate(next.goal.competitionDate)}</span><div class="adapt-state"><span class="badge ${raceSt.cls}">${raceSt.label}</span>${isNum(raceDay?.formPct) ? html` <span class="muted small">${fmt(raceDay.formPct, 0)} % (Prognose)</span>` : ''}</div></div>` : ''}
      </div>
      ${st.text ? html`<p class="small">${st.text}</p>` : ''}
      ${next && raceSt.key ? html`<p class="small"><b>Wettkampftag:</b> ${raceSt.key === 'fresh' || raceSt.key === 'veryFresh' ? 'Mit dem aktuellen Plan kommst du frisch an. ' : raceSt.key === 'neutral' ? 'Mit dem aktuellen Plan kommst du ausgeglichen an – etwas mehr Entlastung in den letzten 10 Tagen würde helfen. ' : 'Mit dem aktuellen Plan wärst du am Wettkampftag noch ermüdet – den Taper mit dem Trainer besprechen. '}${curve.plannedDays ? `Berechnet aus ${curve.plannedDays} geplanten Trainingstagen.` : 'Es sind keine Einheiten geplant – dann wird Ruhe angenommen und die Prognose ist zu optimistisch.'}</p>` : ''}
      <h3 class="small muted">Fitness & Ermüdung (Belastungspunkte)</h3>
      ${chart({ type: 'line', height: 190, ariaLabel: 'Fitness und Ermüdung', series: [
        { name: 'Fitness', slot: 0, points: pts('ctl', false) }, { name: 'Ermüdung', slot: 1, points: pts('atl', false) },
        ...(curve.series.some((p) => p.projected) ? [{ name: 'Fitness (Plan)', slot: 0, dashed: true, dots: false, points: pts('ctl', true) }, { name: 'Ermüdung (Plan)', slot: 1, dashed: true, dots: false, points: pts('atl', true) }] : [])
      ] })}
      <h3 class="small muted">Form = Fitness − Ermüdung (in % der Fitness)</h3>
      ${chart({ type: 'line', height: 170, yUnit: '%', ariaLabel: 'Form in Prozent', refLines: [{ y: 0, label: '0' }], series: [
        { name: 'Form', slot: 2, points: pctPts(false) }, ...(curve.series.some((p) => p.projected) ? [{ name: 'Form (Plan)', slot: 2, dashed: true, dots: false, points: pctPts(true) }] : [])
      ] })}
      <details class="small"><summary>Wie wird das berechnet?</summary>
        <p>Jede Einheit bekommt Belastungspunkte aus den WHOOP-Herzfrequenzzonen (TRIMP). <b>Fitness</b> ist der Durchschnitt der letzten ~6 Wochen, <b>Ermüdung</b> der letzten ~7 Tage. Ist die Ermüdung kleiner als die Fitness, bist du frisch. Das Modell (Banister, Fitness-Ermüdungs-Modell) ist eine Näherung – es kennt weder Schlaf noch Stress, deshalb stehen unten Erholungswerte dabei.</p>
        <p>Geplante Einheiten werden ${Object.keys(curve.personal).length ? 'mit deinen eigenen Werten der letzten 60 Tage' : 'mit Standardwerten'} geschätzt, oder aus den Zonenminuten, wenn im Plan eingetragen.</p>
      </details>
      ${curve.settled ? '' : html`<p class="note small">Erst ${curve.daysOfData} Tage Daten – die Kurve wird nach etwa 4 Wochen verlässlich.</p>`}
    ` : html`<p class="muted small">Sobald WHOOP-Trainings da sind, entsteht hier die Formkurve.</p>`}
  </div>`;

  const areaCard = (a) => {
    const s = AREA_STATUS[a.status];
    return html`<div class="card adapt-area"><div class="card-head"><h2>${a.title}</h2>${s ? html`<span class="badge ${s.cls}">${s.icon} ${s.label}</span>` : ''}</div>
      ${a.metrics.length ? html`<ul class="adapt-metrics">${a.metrics.map((m) => { const [ic, cls] = VERDICT[m.verdict] || VERDICT.same; return html`<li>
        <div class="adapt-m-main"><span class="${cls}" aria-hidden="true">${ic}</span> ${m.label}<div class="muted tiny">${m.source}${m.date ? ` · ${formatDate(m.date)}` : ''}</div>${m.note ? html`<div class="tiny">${m.note}</div>` : ''}</div>
        <div class="adapt-m-val">${isNum(m.value) ? html`<b>${fmt(m.value, Math.abs(m.value) < 10 ? 2 : Math.abs(m.value) < 100 ? 1 : 0)}</b> ${m.unit}` : ''}${isNum(m.change) ? html`<div class="tiny ${cls}">${m.change > 0 ? '+' : ''}${fmt(m.change, 1)} %</div>` : ''}</div></li>`; })}</ul>`
        : html`<p class="muted small" style="margin:0">${a.empty}</p>`}
    </div>`;
  };

  return { html: html`${formCard}
    <h2 class="section-title">Anpassung nach Bereichen</h2>
    <p class="muted small">Verglichen wird immer mit deinen eigenen früheren Werten – nicht mit Normen.</p>
    ${areas.areas.map(areaCard)}
    <p class="muted small">Tests: <a href="#/training/tests/new?p=controlSet">Kontrollserie eintragen</a> (alle 4 Wochen, Herzfrequenz und Züge freiwillig).</p>` };
}
