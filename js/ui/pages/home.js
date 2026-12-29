// Home (slim): "+" to record anything, due reminders, today (recovery value, readiness, planned sessions), next competition.
import { html, icon, raw, modal } from '../dom.js';
import { recoveryHero, latestRecovery } from '../recoveryView.js';
import { fmt, fmtSwimTime, isNum } from '../../core/util.js';
import { formatLongDate, formatDateTime, dayKey, toDate, addDays } from '../../core/dates.js';
import { competitionPreparation } from '../../core/analytics/race.js';
import { weighInStatus } from '../../core/analytics/nutrition.js';
import { storageBanner, demoBanner, exportBackup } from './shared.js';
import { loadSession } from './live.js';
import { sessionStats } from '../../core/live.js';
import { reportDue, lastDueAt, aiCoachSettings } from '../../core/aiReport.js';
import { preparationProgress } from '../../core/analytics/goalProgress.js';
import { githubState, isConfigured as githubConfigured } from '../../data/githubSync.js';
import { isDismissed, dismiss, wireNotices } from '../dismiss.js';
import { testSchedule } from '../../core/analytics/diagnostics.js';
import { readiness } from '../../core/analytics/readiness.js';
import { respiratoryStatus } from '../../core/analytics/lifestyle.js';
import { planWeekFor } from '../../core/analytics/zones.js';
import { PLANNED_KIND } from '../../core/model.js';

function greeting(now) {
  const h = now.getHours();
  return h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : 'Guten Abend';
}

/** In-app reminders: the browser cannot deliver reliable background notifications without a push server. */
export function dueReminders(data, reminders, now = new Date(), { mode = 'real', cloudBackupAt = null } = {}) {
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
  const ctrl = testSchedule(settings.diagnostics, now).controlSet;
  if (mode === 'real' && (ctrl.due || ctrl.never)) {
    out.push({ id: 'controlSet', until: addDays(now, ctrl.never ? 14 : 3), icon: 'heart', title: ctrl.never ? 'Kontrollserie: erste Messung' : `Kontrollserie fällig (zuletzt vor ${ctrl.since} Tagen)`, text: 'Alle 4 Wochen: 4 × 200 m im festen Tempo (+ optional 4 × 50 m max). Puls und Züge nur, wenn du sie messen kannst.', href: '#/training/tests/new?p=controlSet&from=home', action: 'Anleitung & eintragen' });
  }
  const hi = settings.healthImport;
  if (hi && ageDays(hi.at) >= 3) {
    out.push({ id: 'health', icon: 'food', title: `Apple Health seit ${ageDays(hi.at)} Tagen nicht übernommen`, text: 'Kurzbefehl ausführen (falls nicht automatisch), dann mit einem Tipp übernehmen.', href: '#/profile/health?from=home', action: 'Übernehmen' });
  }
  const records = ['swims', 'strength', 'meals', 'wellness', 'races', 'plans', 'goals', 'measurements', 'activities', 'routines'].reduce((a, c) => a + (data[c]?.length || 0), 0) + (settings.manualMaxes?.length || 0);
  const backupAge = ageDays(settings.lastExportAt);
  const cloudAge = ageDays(cloudBackupAt);
  if (mode === 'real' && records >= 3 && (backupAge === null || backupAge >= 7) && !(cloudAge !== null && cloudAge < 7)) {
    out.push({ until: addDays(now, 3), id: 'backup', icon: 'database', title: backupAge === null ? 'Noch keine Sicherung' : `Letzte Sicherung vor ${backupAge} Tagen`, text: 'Deine Daten liegen nur auf diesem iPhone. Ein Tipp: Teilen-Menü öffnet sich → „In Dateien sichern“ → iCloud Drive.', button: 'backup', action: 'Jetzt sichern' });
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
  const gh = githubState();
  const reminders = dueReminders(data, repo.reminders(), now, { mode: repo.mode, cloudBackupAt: githubConfigured() && !gh.lastError ? gh.lastSyncAt : null });
  const resp = respiratoryStatus(data.measurements, now);
  if (resp.enough && resp.level === 'high') reminders.unshift({ id: 'resp', icon: 'alert', title: `Atemfrequenz erhöht (+${fmt(resp.delta, 1)})`, text: 'Oft ein frühes Infekt-Zeichen. Heute eher locker trainieren und auf Symptome achten.', href: '#/analysis/recovery', action: 'Ansehen' });
  if (reportDue(repo.setting('aiCoach'), now)) {
    const nextDue = addDays(lastDueAt(aiCoachSettings(repo.setting('aiCoach')), now), 7);
    reminders.push(githubConfigured() && gh.lastSyncAt && !gh.lastError
      ? { id: 'aireport', until: nextDue, icon: 'sparkle', title: 'Wochenbesprechung mit Claude', text: `Deine Daten sind bei GitHub gesichert (zuletzt ${formatDateTime(gh.lastSyncAt)}). Neue Sitzung öffnen und „Wochenbesprechung“ schreiben – Claude liest die Daten direkt.`, button: 'meeting', action: 'Erledigt' }
      : { id: 'aireport', until: nextDue, icon: 'sparkle', title: 'Wochenbericht für deinen KI-Coach', text: 'Teile die Daten der Woche mit deiner KI – sie wertet Trends aus und plant die nächste Woche.', href: '#/coach/ai?from=home', action: 'Bericht erstellen' });
  }
  const notices = reminders.filter((r) => !isDismissed(r.id, now));
  const rd = readiness(data, now);
  const pw = planWeekFor(data.plans, now);
  const activePlan = pw?.plan || data.plans.find((p) => p.status === 'active') || null;
  const todaySessions = activePlan ? activePlan.sessions.filter((x) => dayKey(x.date) === dayKey(now)).sort((a, b) => toDate(a.date) - toDate(b.date)) : [];


  view.innerHTML = String(html`
    <header class="home-head"><div><h1>${greeting(now)}${profile.displayName ? `, ${profile.displayName}` : ''}</h1><p class="muted small">${formatLongDate(now)}</p></div>
      <button class="plus-btn" type="button" id="capture" aria-label="Etwas erfassen">${icon('plus')}</button></header>
    ${next ? goalHero(next, prep.upcoming.filter((u) => u !== next && u.goal.competitionName === next.goal.competitionName && u.daysUntilCompetition === next.daysUntilCompetition), preparationProgress(next.goal, data.plans, now)) : ''}
    ${demoBanner(repo)}
    ${storageBanner(repo)}
    ${!totalRecords && repo.mode === 'real' ? html`
      <section class="section"><h2>${icon('sparkle')} Willkommen</h2>
        <p class="muted small">Alle Daten bleiben ausschließlich in diesem Browser auf deinem Gerät. Es gibt kein Konto und keinen Server.</p>
        <div class="btn-row"><a class="btn primary" href="#/profile/edit">Profil einrichten</a><a class="btn" href="#/profile/whoop">WHOOP verbinden</a><a class="btn" href="#/profile/import">Daten importieren</a></div>
      </section>` : ''}
    ${liveBanner(repo)}
    ${notices.map((r) => html`<div class="banner-strip notice ${r.id === 'resp' ? 'warn' : ''}" data-notice="${r.id}">${icon(r.icon)}<div class="grow"><strong>${r.title}</strong><p class="muted small">${r.text}</p>${r.button ? html`<button class="btn small primary" type="button" data-rem="${r.button}">${r.action}</button>` : html`<a class="btn small primary" href="${r.href}">${r.action}</a>`}</div><button class="notice-x" type="button" aria-label="Ausblenden">${icon('x')}</button></div>`)}

    ${todaySection(rd, todaySessions, activePlan, latestRecovery(data.measurements, now), data.meals.filter((m) => dayKey(m.date) === dayKey(now)))}

  `);
  view.querySelector('[data-rem="backup"]')?.addEventListener('click', () => exportBackup(repo));
  view.querySelector('[data-rem="meeting"]')?.addEventListener('click', (e) => { e.currentTarget.closest('[data-notice]')?.querySelector('.notice-x')?.click(); });
  wireNotices(view, (id) => {
    const r = notices.find((x) => x.id === id);
    if (id === 'aireport') repo.saveSetting('aiCoach', { ...aiCoachSettings(repo.setting('aiCoach')), lastReportAt: new Date().toISOString() });
    else dismiss(id, r?.until);
  });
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
      ${item('#/training/swim/import', 'upload', 'Schwimmen hochladen', 'Text, Datei oder PDF')}
      ${item('#/training/strength/import', 'upload', 'Kraft hochladen', 'Text, Datei oder PDF')}
      ${item('#/training/races/new?from=home', 'trophy', 'Wettkampfzeit')}
      <!-- Ohne Protokoll weiß der Test-Editor nicht, was er öffnen soll, und schickt einen
           kommentarlos zurück. Deshalb hier auf die Testauswahl verlinken. -->
      ${item('#/training/tests?s=start', 'flask', 'Test')}
    </div>
    <div class="cap-group">Körper & Erholung</div>
    <div class="cap-grid">
      ${item('#/recovery/checkin?from=home', 'heart', todayCheck ? 'Check-in ändern' : 'Check-in', 'Müdigkeit, Schlaf, Alltag')}
      ${item('#/body/new?from=home', 'scale', 'Gewicht', 'und Körperwerte')}
      ${item('#/measurement/new?kind=hrv&from=home', 'plus', 'Messwert', 'HRV, Ruhepuls …')}
      ${item('#/nutrition/day?from=home', 'food', 'Tagessumme', 'kcal, Eiweiß, KH, Fett')}
      ${item('#/nutrition/meal/new?from=home', 'food', 'Mahlzeit')}
      ${item('#/supplements/intake/new?from=home', 'pill', 'Supplement', 'Einnahme eintragen')}
    </div>
    <div class="btn-row end" style="margin-top:12px"><button class="btn" data-close="false">Schließen</button></div>`, { label: 'Erfassen' });
}
function todaySection(rd, sessions, plan, rec, meals = []) {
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
    <div class="advice-box ${cls || 'none'}">${rd.level ? html`<strong>${rd.label}</strong>` : ''}<span>${rd.advice}</span>${rd.reasons.length ? html`<span class="muted small">${rd.reasons.join(' · ')}</span>` : ''}</div>
    <a class="list-item food-row" href="#/nutrition"><span class="tile-icon" style="width:34px;height:34px">${icon('food')}</span><div class="li-main"><div class="li-title">Ernährung</div><div class="li-sub">${meals.length ? `${fmt(meals.reduce((a, m) => a + (m.calories || 0), 0))} kcal · Eiweiß ${fmt(meals.reduce((a, m) => a + (m.proteinGrams || 0), 0))} g` : 'Heute noch nichts eingetragen – Tagessumme eintragen'}</div></div><span class="chev">${icon('chevron')}</span></a>
    ${sessions.length ? html`<div class="eyebrow" style="margin-top:12px">Heute geplant</div><ul class="list">${sessions.map((x) => html`<li><a class="list-item" href="#/training/plan/${plan.id}/session/${x.id}"><span class="kind-bar ${x.kind}"></span><div class="li-main"><div class="li-title">${x.title}${x.fixed ? html` <span class="badge">Verein</span>` : ''}</div><div class="li-sub">${x.status === 'completed' ? '✓ erledigt · ' : ''}${sessionSummary(x)}${x.kind === 'swimming' && x.status === 'scheduled' ? html`<div class="tiny accent-text">Nach dem Training antippen → „Geschwommen – Meter eintragen“</div>` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>` : ''}
  </section>`;
}

export { raw };

/** One line per planned session, with only the fields that fit its kind. */
export function sessionSummary(x) {
  const t = x.date ? toDate(x.date) : null;
  const time = t ? `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
  const parts = [time, PLANNED_KIND[x.kind]];
  if (x.focus) parts.push(x.focus);
  if (x.kind === 'strength' && x.routineName) parts.push(`Routine ${x.routineName}`);
  if (x.kind === 'strength' && x.strengthSets?.length) parts.push(`${x.strengthSets.length} Sätze`);
  if (x.kind === 'swimming' && x.plannedMeters) parts.push(`${fmt(x.plannedMeters)} m`);
  if (x.plannedDurationMinutes) parts.push(`${x.plannedDurationMinutes} min`);
  if (x.targetZone && x.kind !== 'strength') parts.push(x.targetZone);
  return parts.filter(Boolean).join(' · ');
}

const PHASE_CLASS = { base: 'accent', specific: 'accent', taper: 'warn', competitionDay: 'good' };
function goalHero(next, more, prog) {
  const g = next.goal;
  const d = next.daysUntilCompetition;
  const gap = next.secondsToTarget;
  return html`<a class="goal-hero ${next.phase}" href="#/training/races">
    <div class="goal-top"><span class="eyebrow">Dein Ziel</span><span class="badge ${PHASE_CLASS[next.phase] || ''}">${next.phaseTitle}</span></div>
    <div class="goal-main">
      <div class="goal-count"><b>${d === 0 ? 'Heute' : fmt(d)}</b><small>${d === 0 ? 'Wettkampftag' : d === 1 ? 'Tag' : 'Tage'}</small></div>
      <div class="goal-text"><div class="goal-name">${g.competitionName}</div>
        <div class="goal-event">${g.event}${more.length ? ` + ${more.map((m) => m.goal.event).join(', ')}` : ''}</div></div>
    </div>
    <div class="goal-times"><span>Ziel <b>${fmtSwimTime(g.targetSeconds)}</b></span>${next.officialPersonalBest ? html`<span>Bestzeit <b>${fmtSwimTime(next.officialPersonalBest.timeSeconds)}</b></span>` : ''}${isNum(gap) ? html`<span class="${gap <= 0 ? 'good-text' : 'accent-text'}">${gap <= 0 ? 'Ziel erreicht ✓' : `noch ${fmt(gap, 2)} s`}</span>` : ''}</div>
    <div class="goal-progress"><div class="progress-label"><span>Vorbereitung</span><span>${prog.percent} %</span></div><div class="goal-track" role="progressbar" aria-valuenow="${prog.percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${prog.percent}%"></span></div></div>
    ${next.phase === 'taper' ? html`<p class="goal-taper">Taper-Phase: Umfang reduzieren, Intensität und Starts beibehalten, viel schlafen – Details mit dem Trainer abstimmen.</p>` : ''}
  </a>`;
}

function liveBanner(repo) {
  const live = loadSession(repo);
  if (!live) return '';
  const min = Math.max(0, Math.round((Date.now() - toDate(live.startedAt)) / 60000));
  const st = sessionStats(live);
  return html`<div class="banner-strip live-banner">${icon('strength')}<div class="grow"><strong>${live.name || 'Krafttraining'} läuft seit ${min} min</strong><p class="muted small">${st.done} Sätze abgehakt · ${fmt(st.volume)} kg Volumen</p><a class="btn small primary" href="#/live?from=home">Fortsetzen</a></div></div>`;
}

