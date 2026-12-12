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
  const recoveryKinds = ['recoveryScore', 'hrv', 'restingHeartRate', 'sleepDuration'].map((k) => [k, latest(k)]).filter(([, m]) => m && (now - toDate(m.measuredAt)) < 3 * 86400000);
  const todayCheck = data.wellness.find((c) => dayKey(c.date) === dayKey(now));
  const ws = startOfWeek(now);

  const recent = [
    ...data.swims.filter((s) => !s.planned).map((s) => ({ date: s.date, icon: 'swim', title: s.title, sub: `${fmt(s.reps.filter((r) => r.completed).reduce((a, r) => a + r.distanceMeters, 0))} m · ${s.courseMeters}-m-Becken`, href: `#/training/swim/${s.id}` })),
    ...data.strength.map((w) => ({ date: w.date, icon: 'strength', title: w.trainingDay, sub: `${w.sets.filter((s) => s.completed).length} Arbeitssätze`, href: `#/training/strength/${w.id}` })),
    ...data.races.map((r) => ({ date: r.date, icon: 'trophy', title: `${r.event} · ${fmtSwimTime(r.timeSeconds)} s`, sub: r.competition || 'Zeittest', href: `#/training/races/${r.id}` }))
  ].sort((a, b) => toDate(b.date) - toDate(a.date)).slice(0, 5);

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

    <div class="card">
      <div class="card-head"><h2>Diese Woche</h2><span class="muted tiny">seit ${formatDate(ws)}</span></div>
      <div class="metrics">
        ${metric('Schwimmmeter', fmt(week.currentWeek.completedMeters), { unit: 'm', sub: html`Vorwoche ${fmt(week.previousWeek.completedMeters)} m` })}
        ${metric('Schwimmeinheiten', fmt(week.currentWeek.sessionCount), { sub: html`Vorwoche ${fmt(week.previousWeek.sessionCount)}` })}
        ${metric('Kraft-Arbeitssätze', fmt(week.currentWeek.completedStrengthSets), { sub: html`Vorwoche ${fmt(week.previousWeek.completedStrengthSets)}` })}
        ${metric('Check-ins', fmt(week.currentWeekWellnessCheckIns), { sub: html`Vorwoche ${fmt(week.previousWeekWellnessCheckIns)}` })}
      </div>
      <p class="note">Die laufende Woche ist noch nicht abgeschlossen; Vergleiche mit der Vorwoche sind deshalb vorläufig.</p>
    </div>

    ${recoveryKinds.length ? html`<div class="card"><div class="card-head"><h2>Recovery aktuell</h2><a class="small" href="#/recovery">Details</a></div>
      <div class="metrics">${recoveryKinds.map(([k, m]) => metric(MEASUREMENT_KINDS[k].label, fmt(m.value, k === 'sleepDuration' ? 1 : 0), { unit: MEASUREMENT_KINDS[k].unit, est: m.isEstimate, sub: `${formatDate(m.measuredAt)} · ${m.origin === 'manual' ? 'manuell' : m.origin === 'whoop' ? 'WHOOP' : m.origin}` }))}</div></div>` : ''}

    ${next ? html`<div class="card"><div class="card-head"><h2>${icon('target')} Nächstes Wettkampfziel</h2><a class="small" href="#/analysis/races">Analyse</a></div>
      <div class="row-between"><div><div class="li-title">${next.goal.competitionName}</div><div class="li-sub">${next.goal.event} · ${next.goal.course === '50m' ? '50-m-Becken' : '25-m-Becken'} · ${formatDate(next.goal.competitionDate)}</div></div><div class="hero-number" style="font-size:1.8rem">${next.daysUntilCompetition}<span class="muted small"> Tage</span></div></div>
      <div class="metrics" style="margin-top:10px">${metric('Zielzeit', fmtSwimTime(next.goal.targetSeconds), { unit: 's' })}${metric('Offizielle Bestzeit', next.officialPersonalBest ? fmtSwimTime(next.officialPersonalBest.timeSeconds) : '—', { unit: 's', sub: next.officialPersonalBest ? formatDate(next.officialPersonalBest.date) : 'kein offizielles Ergebnis' })}${metric('Abstand zum Ziel', isNum(next.secondsToTarget) ? fmt(next.secondsToTarget, 2) : '—', { unit: 's' })}${metric('Phase', next.phaseTitle)}</div>
    </div>` : ''}

    <div class="card"><div class="card-head"><h2>${icon('coach')} Coach-Hinweise</h2><a class="small" href="#/coach">Alle</a></div>
      ${recs.length ? recs.map((r) => html`<div class="list-item"><div class="li-main"><div class="li-title">${r.title}</div><div class="li-sub">${CATEGORY_LABELS[r.category]} · Priorität ${PRIORITY_LABELS[r.priority]} · ${r.observation}</div></div></div>`)
        : html`<p class="muted small">Für die letzten 14 Tage gibt es keine regelbasierten Hinweise. Das bedeutet nur, dass keine definierte Schwelle überschritten wurde.</p>`}
    </div>

    <div class="card"><div class="card-head"><h2>Zuletzt erfasst</h2></div>
      ${recent.length ? html`<ul class="list">${recent.map((r) => html`<li><a class="list-item" href="${r.href}"><span class="tile-icon" style="width:34px;height:34px">${icon(r.icon)}</span><div class="li-main"><div class="li-title">${r.title}</div><div class="li-sub">${formatDate(r.date)} · ${r.sub}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>`
        : emptyState('Noch keine Einträge vorhanden.')}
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
