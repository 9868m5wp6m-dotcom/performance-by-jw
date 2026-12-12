// Home: brand banner, due reminders, quick capture, current week, next competition, coach highlights.
import { html, icon, metric, changeText, emptyState, raw } from '../dom.js';
import { fmt, fmtSwimTime, isNum } from '../../core/util.js';
import { formatLongDate, formatDate, dayKey, lastDays, toDate, startOfWeek } from '../../core/dates.js';
import { weeklyReport, coachRecommendations, PRIORITY_LABELS, CATEGORY_LABELS } from '../../core/analytics/coach.js';
import { competitionPreparation } from '../../core/analytics/race.js';
import { weighInStatus } from '../../core/analytics/nutrition.js';
import { MEASUREMENT_KINDS } from '../../core/model.js';
import { storageBanner, demoBanner } from './shared.js';
import { loadSession } from './live.js';
import { sessionStats } from '../../core/live.js';
import { reportDue } from '../../core/aiReport.js';
import { readiness } from '../../core/analytics/readiness.js';
import { weeklyZones, planWeekFor, zoneTargetCheck } from '../../core/analytics/zones.js';
import { PLANNED_KIND } from '../../core/model.js';
import { fmtMin, targetRows } from '../zonesView.js';

function greeting(now) {
  const h = now.getHours();
  return h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : 'Guten Abend';
}

/** In-app reminders: the browser cannot deliver reliable background notifications without a push server. */
export function dueReminders(data, reminders, now = new Date()) {
  const out = [];
  const today = dayKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const at = (t) => { const [h, m] = String(t || '00:00').split(':').map(Number); return h * 60 + (m || 0); };
  if (reminders.dailyCheckIn?.enabled && minutes >= at(reminders.dailyCheckIn.time) && !data.wellness.some((c) => dayKey(c.date) === today)) {
    out.push({ id: 'checkin', icon: 'heart', title: 'Täglicher Check-in offen', text: 'Wie fühlst du dich heute? Dauert unter einer Minute.', href: '#/recovery/checkin?from=home', action: 'Check-in starten' });
  }
  const sw = reminders.swimDocumentation;
  if (sw?.enabled && sw.weekdays?.includes(now.getDay()) && minutes >= at(sw.time) && !data.swims.some((s) => !s.planned && dayKey(s.date) === today)) {
    out.push({ id: 'swim', icon: 'swim', title: 'Schwimmtraining dokumentieren', text: 'Heute ist ein geplanter Dokumentationstag. Trag die Einheit ein, solange sie frisch ist.', href: '#/training/swim/new?from=home', action: 'Einheit erfassen' });
  }
  const weigh = weighInStatus(data.measurements, now);
  if (!weigh.done && now.getDay() !== 1) {
    out.push({ id: 'weigh', icon: 'scale', title: `Wiegen diese Woche: ${weigh.count} von ${weigh.target}`, text: 'Für einen Wochenmittelwert braucht es mindestens zwei Messungen pro Woche.', href: '#/body/new?from=home', action: 'Gewicht eintragen' });
  }
  return out;
}

export function renderHome(view, { repo }) {
  const data = repo.snapshot();
  const now = new Date();
  const profile = repo.profile();
  const totalRecords = data.swims.length + data.strength.length + data.measurements.length + data.meals.length + data.wellness.length + data.races.length;
  const week = weeklyReport(data, now);
  const prep = competitionPreparation(data.goals, data.races, { generatedAt: now });
  const next = prep.upcoming[0] || null;
  const recs = coachRecommendations(data, lastDays(14, now)).slice(0, 2);
  const reminders = dueReminders(data, repo.reminders(), now);
  if (reportDue(repo.setting('aiCoach'), now)) reminders.push({ id: 'aireport', icon: 'sparkle', title: 'Wochenbericht für deinen KI-Coach', text: 'Teile die Daten der Woche mit deiner KI – sie wertet Trends aus und plant die nächste Woche.', href: '#/coach/ai?from=home', action: 'Bericht erstellen' });
  const latest = (kind) => data.measurements.filter((m) => m.kind === kind).sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt))[0] || null;
  const todayCheck = data.wellness.find((c) => dayKey(c.date) === dayKey(now));
  const rd = readiness(data, now);
  const pw = planWeekFor(data.plans, now);
  const activePlan = pw?.plan || data.plans.find((p) => p.status === 'active') || null;
  const todaySessions = activePlan ? activePlan.sessions.filter((x) => dayKey(x.date) === dayKey(now)).sort((a, b) => toDate(a.date) - toDate(b.date)) : [];
  const zw = weeklyZones(data.activities, { weeks: 1, endingAt: now, kind: 'endurance' })[0];


  view.innerHTML = String(html`
    <h1 class="sr-only">Home</h1>
    ${demoBanner(repo)}
    <section class="banner" aria-label="Performance by JW">
      <div class="brand-mark"><div class="brand-logo">JW</div><div><div class="brand-name">Performance <span>by JW</span></div><div class="brand-sub">Your Personal Athlete OS</div></div></div>
      <div class="banner-meta"><span>${greeting(now)}${profile.displayName ? `, ${profile.displayName}` : ''}</span><span aria-hidden="true">·</span><span>${formatLongDate(now)}</span></div>
    </section>
    ${storageBanner(repo)}
    ${!totalRecords && repo.mode === 'real' ? html`
      <div class="card"><h2>${icon('sparkle')} Willkommen</h2>
        <p class="muted small">Alle Daten bleiben ausschließlich in diesem Browser auf deinem Gerät. Es gibt kein Konto und keinen Server.</p>
        <div class="btn-row"><a class="btn primary" href="#/profile/edit">Profil einrichten</a><a class="btn" href="#/training/swim/new">Erste Einheit erfassen</a><a class="btn" href="#/profile/import">Daten importieren</a><a class="btn ghost" href="#/profile/demo">Beispieldaten ansehen</a></div>
      </div>` : ''}
    ${liveBanner(repo)}
    ${reminders.map((r) => html`<div class="banner-strip">${icon(r.icon)}<div class="grow"><strong>${r.title}</strong><p class="muted small">${r.text}</p><a class="btn small primary" href="${r.href}">${r.action}</a></div></div>`)}

    ${todayCard(data, rd, todaySessions, activePlan, zw)}
    <div class="card">
      <div class="card-head"><h2>Schnell erfassen</h2></div>
      <div class="fab-row">
        <a class="btn" href="#/training/swim/new?from=home">${icon('swim')}Schwimmen</a>
        <a class="btn" href="#/live?from=home">${icon('strength')}Kraft</a>
        <a class="btn" href="#/recovery/checkin?from=home">${icon('heart')}${todayCheck ? 'Check-in ändern' : 'Check-in'}</a>
        <a class="btn" href="#/nutrition/meal/new?from=home">${icon('food')}Mahlzeit</a>
        <a class="btn" href="#/body/new?from=home">${icon('scale')}Gewicht</a>
        <a class="btn" href="#/training/races/new?from=home">${icon('trophy')}Zeit</a>
      </div>
    </div>

    <nav class="tiles" aria-label="Bereiche">
      ${tile('#/training', 'training', 'Training', `${week.currentWeek.sessionCount} Schwimm- · ${week.currentWeek.strengthWorkoutCount} Krafteinheiten diese Woche`)}
      ${tile('#/recovery', 'heart', 'Recovery', todayCheck ? 'Check-in heute erledigt' : 'Check-in heute offen')}
      ${tile('#/nutrition', 'food', 'Ernährung', `${week.currentWeekLoggedNutritionDays} Tage protokolliert`)}
      ${tile('#/body', 'body', 'Körper', bodyLine(latest('bodyWeight')))}
      ${tile('#/training/races', 'trophy', 'Wettkampf', next ? `${next.daysUntilCompetition} Tage bis ${next.goal.competitionName}` : `${data.races.length} Ergebnisse`)}
    </nav>

    ${next ? html`<div class="card"><div class="card-head"><h2>${icon('target')} Nächstes Wettkampfziel</h2><a class="small" href="#/analysis/races">Analyse</a></div>
      <div class="row-between"><div><div class="li-title">${next.goal.competitionName}</div><div class="li-sub">${next.goal.event} · ${next.goal.course === '50m' ? '50-m-Becken' : '25-m-Becken'} · ${formatDate(next.goal.competitionDate)}</div></div><div class="hero-number" style="font-size:1.8rem">${next.daysUntilCompetition}<span class="muted small"> Tage</span></div></div>
      <div class="metrics" style="margin-top:10px">${metric('Zielzeit', fmtSwimTime(next.goal.targetSeconds), { unit: 's' })}${metric('Offizielle Bestzeit', next.officialPersonalBest ? fmtSwimTime(next.officialPersonalBest.timeSeconds) : '—', { unit: 's', sub: next.officialPersonalBest ? formatDate(next.officialPersonalBest.date) : 'kein offizielles Ergebnis' })}${metric('Abstand zum Ziel', isNum(next.secondsToTarget) ? fmt(next.secondsToTarget, 2) : '—', { unit: 's' })}${metric('Phase', next.phaseTitle)}</div>
    </div>` : ''}

    <div class="card"><div class="card-head"><h2>${icon('coach')} Coach-Hinweise</h2><a class="small" href="#/coach">Alle</a></div>
      ${recs.length ? recs.map((r) => html`<div class="list-item"><div class="li-main"><div class="li-title">${r.title}</div><div class="li-sub">${CATEGORY_LABELS[r.category]} · Priorität ${PRIORITY_LABELS[r.priority]} · ${r.observation}</div></div></div>`)
        : html`<p class="muted small">Für die letzten 14 Tage gibt es keine regelbasierten Hinweise. Das bedeutet nur, dass keine definierte Schwelle überschritten wurde.</p>`}
    </div>

  `);
}

function tile(href, ic, title, value) {
  return html`<a class="tile" href="${href}"><span class="tile-icon">${icon(ic)}</span><span class="tile-title">${title}</span><span class="tile-value">${value}</span></a>`;
}

function bodyLine(m) {
  return m ? `${fmt(m.value, 1)} kg · ${formatDate(m.measuredAt)}` : 'Noch kein Gewicht erfasst';
}

export { raw };

function liveBanner(repo) {
  const live = loadSession(repo);
  if (!live) return '';
  const min = Math.max(0, Math.round((Date.now() - toDate(live.startedAt)) / 60000));
  const st = sessionStats(live);
  return html`<div class="banner-strip live-banner">${icon('strength')}<div class="grow"><strong>${live.name || 'Krafttraining'} läuft seit ${min} min</strong><p class="muted small">${st.done} Sätze abgehakt · ${fmt(st.volume)} kg Volumen</p><a class="btn small primary" href="#/live?from=home">Fortsetzen</a></div></div>`;
}

function todayCard(data, rd, sessions, plan, zw) {
  const pct = (v) => (isNum(v) ? `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v))} %` : '');
  const cls = { high: 'good', medium: 'accent', low: 'warn' }[rd.level] || '';
  const check = zoneTargetCheck(zw, planWeekFor(data.plans, new Date())?.week?.zoneTargets);
  return html`<div class="card"><div class="card-head"><h2>${icon('heart')} Heute</h2>${rd.level ? html`<span class="badge ${cls}">${rd.label}</span>` : ''}</div>
    <div class="kpi-grid">
      <a class="kpi" href="#/analysis/recovery" style="color:inherit"><span class="kpi-label">Recovery</span><span class="kpi-value">${rd.rec ? `${fmt(rd.rec.value)} %` : '—'}</span><span class="kpi-sub">WHOOP</span></a>
      <a class="kpi" href="#/analysis/recovery" style="color:inherit"><span class="kpi-label">HRV</span><span class="kpi-value">${rd.hrv ? `${fmt(rd.hrv.value)} ms` : '—'}</span><span class="kpi-sub">${isNum(rd.hrvDelta) ? `${pct(rd.hrvDelta)} ggü. Normalwert` : 'Normalwert ab 5 Tagen'}</span></a>
      <a class="kpi" href="#/analysis/recovery" style="color:inherit"><span class="kpi-label">Ruhepuls</span><span class="kpi-value">${rd.rhr ? `${fmt(rd.rhr.value)}` : '—'}<small> bpm</small></span><span class="kpi-sub">${isNum(rd.rhrDelta) ? `${rd.rhrDelta > 0 ? '+' : rd.rhrDelta < 0 ? '−' : '±'}${fmt(Math.abs(rd.rhrDelta))} bpm ggü. Normal` : ''}</span></a>
      <a class="kpi" href="#/analysis/recovery" style="color:inherit"><span class="kpi-label">Schlaf</span><span class="kpi-value">${rd.sleep ? `${fmt(rd.sleep.value, 1)} h` : '—'}</span><span class="kpi-sub">${rd.need ? `Bedarf ${fmt(rd.need.value, 1)} h` : ''}</span></a>
    </div>
    <p class="small" style="margin:10px 0 0">${rd.advice}${rd.reasons.length ? html` <span class="muted">(${rd.reasons.join(' · ')})</span>` : ''}</p>
    ${sessions.length ? html`<h3>Geplant heute</h3><ul class="list">${sessions.map((x) => html`<li><a class="list-item" href="#/training/plan/${plan.id}/session/${x.id}"><div class="li-main"><div class="li-title">${x.title}</div><div class="li-sub">${PLANNED_KIND[x.kind]}${x.plannedDurationMinutes ? ` · ${x.plannedDurationMinutes} min` : ''}${x.targetZone ? ` · ${x.targetZone}` : ''}${x.routineName ? ` · Routine ${x.routineName}` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>` : ''}
    <h3>Woche: Ausdauer-Intensität${check ? ' vs. Ziel' : ''}</h3>
    ${check ? targetRows(check) : html`<p class="small" style="margin:0">Locker ${fmtMin(zw.bands.low)} · Mittel ${fmtMin(zw.bands.moderate)} · Hart ${fmtMin(zw.bands.high)} <a href="#/training">Woche ansehen</a></p>`}
    <p class="note">Tagesform = Orientierung aus Recovery, HRV und Ruhepuls im Vergleich zu deinem 28-Tage-Normalwert, Schlaf und Check-in – keine medizinische Bewertung.</p>
  </div>`;
}
