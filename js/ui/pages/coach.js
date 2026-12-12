// Local, rule-based coach. It never calls an external AI service and never claims to be generative AI.
import { html, icon, topbar, metric, segmented, subTabs, emptyState, noteList, severityBadge, changeText, toast } from '../dom.js';
import { fmt, isNum } from '../../core/util.js';
import { formatDate, formatTime, lastDays } from '../../core/dates.js';
import { coachRecommendations, CATEGORY_LABELS, PRIORITY_LABELS, weeklyReport, monthlyReport, longitudinalReport, athleteReview, adaptiveTrainingReview, coachAnswer } from '../../core/analytics/coach.js';
import { demoBanner } from './shared.js';

export const COACH_TABS = [['#/coach/ai', 'KI-Bericht'], ['#/coach', 'Hinweise der App']];
const HINT_SUB = [['#/coach', 'Hinweise'], ['#/coach/chat', 'Schnellfragen'], ['#/coach/reports', 'Berichte']];
const TABS = COACH_TABS;
const SUGGESTIONS = ['Wie war meine Woche?', 'Wie viele Sprintmeter in den letzten 14 Tagen?', 'Bestzeiten', 'Wie lange bis zum Wettkampf?', 'Wie ist meine HRV diese Woche?', 'Ernährung der letzten 30 Tage', 'Gibt es Zusammenhänge?', 'Datenqualität'];

const disclaimer = html`<div class="banner-strip">${icon('shield')}<div class="grow small"><strong>Lokaler, regelbasierter Coach.</strong> Alle Auswertungen laufen auf diesem Gerät nach festen, nachvollziehbaren Regeln. Es ist keine generative KI angebunden und es werden keine Daten übertragen. Hinweise sind keine medizinische Beratung und ersetzen keinen Trainer.</div></div>`;

export function renderCoach(view, ctx) {
  const tab = ctx.params.tab || '';
  const fn = { '': recommendations, chat, reports, plan }[tab] || recommendations;
  const body = fn(ctx);
  const here = `#/coach${tab ? `/${tab}` : ''}`;
  view.innerHTML = String(html`${topbar('KI-Coach')}${demoBanner(ctx.repo)}${segmented(TABS, '#/coach')}${HINT_SUB.some(([h]) => h === here) ? subTabs(HINT_SUB, here) : ''}${disclaimer}${body.html}`);
  body.bind?.(view);
  return { keep: tab === 'chat' };
}

function recommendations({ repo, params }) {
  const days = Number(params.query.days || 14);
  const recs = coachRecommendations(repo.snapshot(), lastDays(days));
  const states = repo.setting('recStates') || {};
  const visible = recs.filter((r) => states[r.id]?.status !== 'dismissed');
  const dismissed = recs.filter((r) => states[r.id]?.status === 'dismissed');
  return {
    html: html`
      <div class="chips" style="margin-bottom:12px">${[7, 14, 30].map((d) => html`<a class="chip" href="#/coach?days=${d}" aria-pressed="${d === days}">${d} Tage</a>`)}</div>
      ${visible.length ? visible.map((r) => html`<div class="card rec ${r.priority}">
        <div class="rec-meta"><span class="badge">${CATEGORY_LABELS[r.category]}</span>${severityBadge(r.priority)}<span class="badge">Sicherheit ${fmt(r.confidence * 100)} %</span>${states[r.id]?.status === 'accepted' ? html`<span class="badge good">${icon('check', { size: 12 })} angenommen</span>` : ''}</div>
        <h2>${r.title}</h2>
        <p><strong>Beobachtung:</strong> ${r.observation}</p>
        <p class="muted">${r.rationale}</p>
        <p><strong>Nächster Schritt:</strong> ${r.suggestedNextStep}</p>
        <ul class="evidence">${r.evidence.map((e) => html`<li>${e}</li>`)}</ul>
        <div class="btn-row" style="margin-top:10px">
          ${states[r.id]?.status !== 'accepted' ? html`<button class="btn small" data-rec="${r.id}" data-status="accepted">${icon('check')}Annehmen</button>` : ''}
          <button class="btn small ghost" data-rec="${r.id}" data-status="dismissed">Ausblenden</button>
        </div>
      </div>`) : html`<div class="card">${emptyState(`Für die letzten ${days} Tage überschreitet keine Regel ihren Schwellenwert. Das ist keine Garantie, dass alles optimal ist – nur, dass die definierten Signale nicht auftreten.`)}</div>`}
      ${dismissed.length ? html`<details class="card"><summary>${dismissed.length} ausgeblendete Hinweise</summary>${dismissed.map((r) => html`<div class="list-item"><div class="li-main"><div class="li-title">${r.title}</div></div><button class="btn small" data-rec="${r.id}" data-status="">Wieder anzeigen</button></div>`)}</details>` : ''}
      <p class="note">„Annehmen“ ändert nichts automatisch an Plänen, Zielen oder Daten – es markiert nur, dass du den Hinweis berücksichtigen willst.</p>`,
    bind(view) {
      for (const b of view.querySelectorAll('[data-rec]')) {
        b.addEventListener('click', async () => {
          const next = { ...(repo.setting('recStates') || {}) };
          if (b.dataset.status) next[b.dataset.rec] = { status: b.dataset.status, at: new Date().toISOString() }; else delete next[b.dataset.rec];
          await repo.saveSetting('recStates', next);
        });
      }
    }
  };
}

function bubble(m) {
  return html`<div class="bubble ${m.role}">${m.text}${m.evidence?.length ? html`<ul class="evidence">${m.evidence.map((e) => html`<li>${e}</li>`)}</ul>` : ''}${m.confidenceNote ? html`<div class="evidence">${m.confidenceNote}</div>` : ''}</div>`;
}

function chat({ repo, rerender }) {
  const history = repo.setting('chat') || [];
  return {
    html: html`
      <div class="card">
        <div class="chat" id="chat" aria-live="polite">${history.length ? history.map(bubble) : bubble({ role: 'assistant', text: 'Frag mich nach deinen Trainings-, Recovery-, Ernährungs- oder Wettkampfdaten. Ich antworte ausschließlich mit Werten, die lokal gespeichert sind, und sage, wenn Daten fehlen.' })}</div>
        <div class="chips" style="margin-top:10px">${SUGGESTIONS.map((s) => html`<button type="button" class="chip" data-q="${s}">${s}</button>`)}</div>
        <form class="chat-input" id="chat-form"><label class="sr-only" for="chat-q">Frage</label><input class="input" id="chat-q" name="q" placeholder="Frage stellen …" autocomplete="off"><button class="btn primary" type="submit" aria-label="Senden">${icon('send')}</button></form>
        ${history.length ? html`<button class="btn small ghost" id="chat-clear" style="margin-top:8px">Verlauf löschen</button>` : ''}
      </div>`,
    bind(view) {
      const box = view.querySelector('#chat');
      box.scrollTop = box.scrollHeight;
      const ask = async (q) => {
        if (!q.trim()) return;
        const user = { role: 'user', text: q.trim(), createdAt: new Date().toISOString() };
        const answer = coachAnswer(q, repo.snapshot());
        const next = [...(repo.setting('chat') || []), user, answer].slice(-60);
        box.insertAdjacentHTML('beforeend', String(bubble(user)) + String(bubble(answer)));
        box.scrollTop = box.scrollHeight;
        await repo.saveSetting('chat', next);
      };
      view.querySelector('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); const i = view.querySelector('#chat-q'); ask(i.value); i.value = ''; i.focus(); });
      for (const c of view.querySelectorAll('[data-q]')) c.addEventListener('click', () => ask(c.dataset.q));
      view.querySelector('#chat-clear')?.addEventListener('click', async () => { await repo.saveSetting('chat', []); toast('Verlauf gelöscht.'); rerender(); });
    }
  };
}

function reports({ repo }) {
  const data = repo.snapshot();
  const w = weeklyReport(data);
  const m = monthlyReport(data);
  const l = longitudinalReport(data);
  const a = athleteReview(data);
  const row = (label, cur, prev, digits = 0) => html`<tr><td>${label}</td><td class="num">${fmt(prev, digits)}</td><td class="num">${fmt(cur, digits)}</td></tr>`;
  return {
    html: html`
      <div class="card"><h2>Wochenbericht</h2><p class="muted small">${w.headline}</p>
        <div class="metrics">${metric('Schwimmmeter', fmt(w.currentWeek.completedMeters), { unit: 'm', sub: html`${changeText(w.swimMeterChangePercent)} vs. Vorwoche` })}${metric('Einheiten', fmt(w.currentWeek.sessionCount))}${metric('Krafteinheiten', fmt(w.currentWeek.strengthWorkoutCount))}${metric('Ernährungstage', fmt(w.currentWeekLoggedNutritionDays))}</div>
        ${noteList(w.observations)}<details><summary>Grenzen</summary>${noteList(w.limitations)}</details></div>
      <div class="card"><h2>30-Tage-Bericht</h2>
        <div class="table-wrap"><table><thead><tr><th>Kennzahl</th><th class="num">Vorherige 30 T</th><th class="num">Letzte 30 T</th></tr></thead><tbody>
          ${row('Schwimmeinheiten', m.current.swimSessions, m.previous.swimSessions)}${row('Schwimmmeter', m.current.swimMeters, m.previous.swimMeters)}${row('Sprintmeter', m.current.sprintMeters, m.previous.sprintMeters)}${row('Krafteinheiten', m.current.strengthWorkouts, m.previous.strengthWorkouts)}${row('Kraftsätze', m.current.strengthSets, m.previous.strengthSets)}${row('Ernährungstage', m.current.nutritionDays, m.previous.nutritionDays)}${row('Check-ins', m.current.wellnessCheckIns, m.previous.wellnessCheckIns)}${row('Wettkampfergebnisse', m.current.raceResults, m.previous.raceResults)}${row('Gewichtsänderung (kg)', m.current.bodyWeightChangeKg, m.previous.bodyWeightChangeKg, 1)}
        </tbody></table></div>${noteList(m.observations)}<details><summary>Grenzen</summary>${noteList(m.limitations)}</details></div>
      <div class="card"><h2>8-Wochen-Verlauf</h2>${noteList(l.observations)}${l.recommendations?.length ? noteList(l.recommendations, 'Hinweise') : ''}<details><summary>Grenzen</summary>${noteList(l.limitations)}</details></div>
      <div class="card"><h2>Athletenbericht (Gesamtbild)</h2>
        <div class="metrics">${metric('Schwimmeinheiten', fmt(a.dataCoverage.swimSessions), { sub: '30 Tage' })}${metric('Krafteinheiten', fmt(a.dataCoverage.strengthWorkouts))}${metric('Mahlzeiten', fmt(a.dataCoverage.meals))}${metric('Messwerte', fmt(a.dataCoverage.measurements))}</div>
        ${noteList(a.observations)}<details><summary>Grenzen</summary>${noteList(a.limitations)}</details></div>`
  };
}

function plan({ repo }) {
  const data = repo.snapshot();
  const active = data.plans.find((p) => p.status === 'active');
  if (!active) return { html: html`<div class="card">${emptyState('Kein aktiver Trainingsplan. Der Plan-Check vergleicht den aktiven Plan mit deinen Daten.', { href: '#/training/plan', label: 'Zu den Plänen' })}</div>` };
  const r = adaptiveTrainingReview(active, data);
  return {
    html: html`
      <div class="card"><h2>${r.planName}</h2>
        <div class="metrics">${metric('Check-ins (7 T)', fmt(r.recoveryCheckIns))}${metric('Ø Müdigkeit', fmt(r.averageFatigue, 1), { unit: '/10' })}${metric('Ø Beinermüdung', fmt(r.averageLegFatigue, 1), { unit: '/10' })}${metric('Ø Schlafqualität', fmt(r.averageSleepQuality, 1), { unit: '/10' })}</div>
        ${r.nextCompetition ? html`<p class="small" style="margin-top:10px">Nächster Wettkampf: <strong>${r.nextCompetition.goal.competitionName}</strong> in ${r.nextCompetition.daysUntilCompetition} Tagen (${r.nextCompetition.phaseTitle}).</p>` : ''}
      </div>
      ${r.plannedWeek ? html`<div class="card"><h2>Geplante Woche</h2><div class="table-wrap"><table><thead><tr><th>Kennzahl</th><th class="num">Geplant</th><th class="num">Ø zuletzt</th><th class="num">Abweichung</th></tr></thead>
        <tbody>${r.plannedWeek.metrics.map((x) => html`<tr><td>${x.title}</td><td class="num">${fmt(x.plannedValue)}</td><td class="num">${fmt(x.recentWeeklyAverage, 1)}</td><td class="num">${changeText(x.differencePercent)}</td></tr>`)}</tbody></table></div>${noteList(r.plannedWeek.observations)}</div>` : ''}
      ${r.suggestions.map((s) => html`<div class="card rec ${s.severity === 'caution' ? 'medium' : 'low'}"><div class="rec-meta">${severityBadge(s.severity)}</div><h2>${s.title}</h2><p>${s.observation}</p><p><strong>Vorschlag:</strong> ${s.suggestedAction}</p>${s.evidence?.length ? html`<ul class="evidence">${s.evidence.map((e) => html`<li>${e}</li>`)}</ul>` : ''}</div>`)}
      <div class="card">${noteList(r.limitations, 'Grenzen')}<p class="note">Der Plan-Check ändert den Plan nie automatisch.</p></div>`
  };
}

export { formatDate, formatTime, isNum };
