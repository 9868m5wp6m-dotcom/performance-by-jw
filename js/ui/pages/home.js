// Home (slim): "+" to record anything, due reminders, today (recovery value, readiness, planned sessions), next competition.
import { html, icon, raw, modal } from '../dom.js';
import { recoveryHero, latestRecovery } from '../recoveryView.js';
import { fmt, fmtSwimTime, isNum } from '../../core/util.js';
import { formatLongDate, dayKey, toDate } from '../../core/dates.js';
import { competitionPreparation } from '../../core/analytics/race.js';
import { weighInStatus } from '../../core/analytics/nutrition.js';
import { storageBanner, demoBanner, exportBackup } from './shared.js';
import { loadSession } from './live.js';
import { sessionStats } from '../../core/live.js';
import { reportDue } from '../../core/aiReport.js';
import { readiness } from '../../core/analytics/readiness.js';
import { respiratoryStatus } from '../../core/analytics/lifestyle.js';
import { planWeekFor } from '../../core/analytics/zones.js';
import { PLANNED_KIND } from '../../core/model.js';

function greeting(now) {
  const h = now.getHours();
  return h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : 'Guten Abend';
}

/** In-app reminders: the browser cannot deliver reliable background notifications without a push server. */
export function dueReminders(data, reminders, now = new Date(), { mode = 'real' } = {}) {
  const out = [];
  const settings = data.settings || {};
  const ageDays = (v) => (v ? Math.floor((now - toDate(v)) / 86_400_000) : null);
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
  const lastWeight = data.measurements.filter((m) => m.kind === 'bodyWeight').reduce((a, m) => (!a || toDate(m.measuredAt) > toDate(a) ? m.measuredAt : a), null);
  const weightAge = ageDays(lastWeight);
  if (weightAge === null || weightAge > 14) {
    out.push({ id: 'weigh', icon: 'scale', title: weightAge === null ? 'Noch kein Körpergewicht erfasst' : `Letztes Gewicht vor ${weightAge} Tagen`, text: 'Relative Kraft und Ernährungsziele brauchen ein aktuelles Gewicht. Wiegen landet über Apple Health auch automatisch hier.', href: '#/body/new?from=home', action: 'Gewicht eintragen' });
  } else if (!weigh.done && now.getDay() !== 1) {
    out.push({ id: 'weigh', icon: 'scale', title: `Wiegen diese Woche: ${weigh.count} von ${weigh.target}`, text: 'Für einen Wochenmittelwert braucht es mindestens zwei Messungen pro Woche.', href: '#/body/new?from=home', action: 'Gewicht eintragen' });
  }
  const hi = settings.healthImport;
  if (hi && ageDays(hi.at) >= 3) {
    out.push({ id: 'health', icon: 'food', title: `Apple Health seit ${ageDays(hi.at)} Tagen nicht übernommen`, text: 'Kurzbefehl ausführen (falls nicht automatisch), dann mit einem Tipp übernehmen.', href: '#/profile/health?from=home', action: 'Übernehmen' });
  }
  const records = ['swims', 'strength', 'meals', 'wellness', 'races', 'plans', 'goals', 'measurements', 'activities', 'routines'].reduce((a, c) => a + (data[c]?.length || 0), 0) + (settings.manualMaxes?.length || 0);
  const backupAge = ageDays(settings.lastExportAt);
  if (mode === 'real' && records >= 3 && (backupAge === null || backupAge >= 7)) {
    out.push({ id: 'backup', icon: 'database', title: backupAge === null ? 'Noch keine Sicherung' : `Letzte Sicherung vor ${backupAge} Tagen`, text: 'Deine Daten liegen nur auf diesem iPhone. Ein Tipp: Teilen-Menü öffnet sich → „In Dateien sichern“ → iCloud Drive.', button: 'backup', action: 'Jetzt sichern' });
  }
  return out;
}

export function renderHome(view, { repo }) {
  const data = repo.snapshot();
  const now = new Date();
  const profile = repo.profile();
  const totalRecords = data.swims.length + data.strength.length + data.measurements.length + data.meals.length + data.wellness.length + data.races.length;
  const prep = competitionPreparation(data.goals, data.races, { generatedAt: now });
  const next = prep.upcoming[0] || null;
  const reminders = dueReminders(data, repo.reminders(), now, { mode: repo.mode });
  const resp = respiratoryStatus(data.measurements, now);
  if (resp.enough && resp.level === 'high') reminders.unshift({ id: 'resp', icon: 'alert', title: `Atemfrequenz erhöht (+${fmt(resp.delta, 1)})`, text: 'Oft ein frühes Infekt-Zeichen. Heute eher locker trainieren und auf Symptome achten.', href: '#/analysis/recovery', action: 'Ansehen' });
  if (reportDue(repo.setting('aiCoach'), now)) reminders.push({ id: 'aireport', icon: 'sparkle', title: 'Wochenbericht für deinen KI-Coach', text: 'Teile die Daten der Woche mit deiner KI – sie wertet Trends aus und plant die nächste Woche.', href: '#/coach/ai?from=home', action: 'Bericht erstellen' });
  const rd = readiness(data, now);
  const pw = planWeekFor(data.plans, now);
  const activePlan = pw?.plan || data.plans.find((p) => p.status === 'active') || null;
  const todaySessions = activePlan ? activePlan.sessions.filter((x) => dayKey(x.date) === dayKey(now)).sort((a, b) => toDate(a.date) - toDate(b.date)) : [];


  view.innerHTML = String(html`
    <header class="home-head"><div><h1>${greeting(now)}${profile.displayName ? `, ${profile.displayName}` : ''}</h1><p class="muted small">${formatLongDate(now)}</p></div>
      <button class="plus-btn" type="button" id="capture" aria-label="Etwas erfassen">${icon('plus')}</button></header>
    ${demoBanner(repo)}
    ${storageBanner(repo)}
    ${!totalRecords && repo.mode === 'real' ? html`
      <section class="section"><h2>${icon('sparkle')} Willkommen</h2>
        <p class="muted small">Alle Daten bleiben ausschließlich in diesem Browser auf deinem Gerät. Es gibt kein Konto und keinen Server.</p>
        <div class="btn-row"><a class="btn primary" href="#/profile/edit">Profil einrichten</a><a class="btn" href="#/profile/whoop">WHOOP verbinden</a><a class="btn" href="#/profile/import">Daten importieren</a></div>
      </section>` : ''}
    ${liveBanner(repo)}
    ${reminders.map((r) => html`<div class="banner-strip">${icon(r.icon)}<div class="grow"><strong>${r.title}</strong><p class="muted small">${r.text}</p>${r.button ? html`<button class="btn small primary" type="button" data-rem="${r.button}">${r.action}</button>` : html`<a class="btn small primary" href="${r.href}">${r.action}</a>`}</div></div>`)}

    ${todaySection(rd, todaySessions, activePlan, latestRecovery(data.measurements, now))}

    ${next ? html`<a class="section row-link" href="#/training/races"><div class="li-main"><div class="eyebrow">Nächster Wettkampf · noch ${next.daysUntilCompetition} Tage</div><div class="li-title">${next.goal.competitionName}</div>
      <div class="li-sub">${next.goal.event} · Ziel ${fmtSwimTime(next.goal.targetSeconds)} s${next.officialPersonalBest ? ` · Bestzeit ${fmtSwimTime(next.officialPersonalBest.timeSeconds)} s` : ''}${isNum(next.secondsToTarget) ? ` · ${fmt(next.secondsToTarget, 2)} s fehlen` : ''}</div></div><span class="chev">${icon('chevron')}</span></a>` : ''}
  `);
  view.querySelector('[data-rem="backup"]')?.addEventListener('click', () => exportBackup(repo));
  view.querySelector('#capture').addEventListener('click', () => openCapture(repo));
}

/** "+" sheet: every way to record something, in one place. The existing buttons elsewhere stay. */
export function openCapture(repo) {
  const data = repo.snapshot();
  const live = loadSession(repo);
  const todayCheck = data.wellness.some((c) => dayKey(c.date) === dayKey(new Date()));
  const item = (href, ic, title, sub = '') => html`<a class="cap-item" href="${href}" data-close="nav"><span class="tile-icon">${icon(ic)}</span><span><span class="cap-title">${title}</span>${sub ? html`<span class="cap-sub">${sub}</span>` : ''}</span></a>`;
  return modal(html`<h2>Erfassen</h2>
    <div class="cap-group">Training</div>
    <div class="cap-grid">
      ${item('#/live?from=home', 'strength', live ? 'Training fortsetzen' : 'Kraft starten', live ? 'läuft gerade' : 'live mitschreiben')}
      ${item('#/training/swim/new?from=home', 'swim', 'Schwimmen', 'Einheit inkl. Starts')}
      ${item('#/training/strength/new?from=home', 'edit', 'Kraft nachtragen')}
      ${item('#/training/strength/import', 'upload', 'Hevy-Text')}
      ${item('#/training/races/new?from=home', 'trophy', 'Wettkampfzeit')}
      ${item('#/training/tests/new?from=home', 'flask', 'Test')}
    </div>
    <div class="cap-group">Körper & Erholung</div>
    <div class="cap-grid">
      ${item('#/recovery/checkin?from=home', 'heart', todayCheck ? 'Check-in ändern' : 'Check-in', 'Müdigkeit, Schlaf, Alltag')}
      ${item('#/body/new?from=home', 'scale', 'Gewicht', 'und Körperwerte')}
      ${item('#/measurement/new?kind=hrv&from=home', 'plus', 'Messwert', 'HRV, Ruhepuls …')}
      ${item('#/nutrition/meal/new?from=home', 'food', 'Mahlzeit')}
    </div>
    <div class="btn-row end" style="margin-top:14px"><button class="btn" data-close="false">Schließen</button></div>`, { label: 'Erfassen' });
}
function todaySection(rd, sessions, plan, rec) {
  const pct = (v) => (isNum(v) ? `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v))} %` : '');
  const cls = { high: 'good', medium: 'accent', low: 'warn' }[rd.level] || '';
  return html`<section class="section today">
    <div class="card-head"><h2>Heute</h2>${rd.level ? html`<span class="badge ${cls}">${rd.label}</span>` : ''}</div>
    ${recoveryHero(rec, { href: '#/analysis/recovery' })}
    <a class="stat-strip three" href="#/analysis/recovery">
      <span><b>${rd.hrv ? fmt(rd.hrv.value) : '—'}</b><small>HRV ms${isNum(rd.hrvDelta) ? ` · ${pct(rd.hrvDelta)}` : ''}</small></span>
      <span><b>${rd.rhr ? fmt(rd.rhr.value) : '—'}</b><small>Ruhepuls${isNum(rd.rhrDelta) ? ` · ${rd.rhrDelta > 0 ? '+' : rd.rhrDelta < 0 ? '−' : '±'}${fmt(Math.abs(rd.rhrDelta))}` : ''}</small></span>
      <span><b>${rd.sleep ? `${fmt(rd.sleep.value, 1)} h` : '—'}</b><small>Schlaf${rd.need ? ` / ${fmt(rd.need.value, 1)}` : ''}</small></span>
    </a>
    <p class="small" style="margin:10px 0 0">${rd.advice}${rd.reasons.length ? html` <span class="muted">(${rd.reasons.join(' · ')})</span>` : ''}</p>
    ${sessions.length ? html`<ul class="list" style="margin-top:6px">${sessions.map((x) => html`<li><a class="list-item" href="#/training/plan/${plan.id}/session/${x.id}"><div class="li-main"><div class="li-title">${x.title}</div><div class="li-sub">Geplant · ${PLANNED_KIND[x.kind]}${x.plannedDurationMinutes ? ` · ${x.plannedDurationMinutes} min` : ''}${x.targetZone ? ` · ${x.targetZone}` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>` : ''}
  </section>`;
}

export { raw };

function liveBanner(repo) {
  const live = loadSession(repo);
  if (!live) return '';
  const min = Math.max(0, Math.round((Date.now() - toDate(live.startedAt)) / 60000));
  const st = sessionStats(live);
  return html`<div class="banner-strip live-banner">${icon('strength')}<div class="grow"><strong>${live.name || 'Krafttraining'} läuft seit ${min} min</strong><p class="muted small">${st.done} Sätze abgehakt · ${fmt(st.volume)} kg Volumen</p><a class="btn small primary" href="#/live?from=home">Fortsetzen</a></div></div>`;
}

