// Home: brand banner, due reminders, quick capture, current week, next competition, coach highlights.
import { html, icon, metric, changeText, emptyState, raw } from '../dom.js';
import { fmt, fmtSwimTime, isNum } from '../../core/util.js';
import { formatLongDate, formatDate, dayKey, lastDays, toDate, startOfWeek } from '../../core/dates.js';
import { weeklyReport, coachRecommendations, PRIORITY_LABELS, CATEGORY_LABELS } from '../../core/analytics/coach.js';
import { competitionPreparation } from '../../core/analytics/race.js';
import { weighInStatus } from '../../core/analytics/nutrition.js';
import { MEASUREMENT_KINDS } from '../../core/model.js';
import { storageBanner, demoBanner, exportBackup } from './shared.js';
import { loadSession } from './live.js';
import { sessionStats } from '../../core/live.js';
import { reportDue } from '../../core/aiReport.js';
import { readiness } from '../../core/analytics/readiness.js';
import { energyHome } from '../../core/analytics/energy.js';
import { respiratoryStatus } from '../../core/analytics/lifestyle.js';
import { weeklyZones, planWeekFor, zoneTargetCheck } from '../../core/analytics/zones.js';
import { PLANNED_KIND } from '../../core/model.js';
import { recommendationBlock } from '../zonesView.js';
import { zoneRecommendation } from '../../core/analytics/zonePlan.js';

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
  const week = weeklyReport(data, now);
  const prep = competitionPreparation(data.goals, data.races, { generatedAt: now });
  const next = prep.upcoming[0] || null;
  const recs = coachRecommendations(data, lastDays(14, now)).slice(0, 2);
  const reminders = dueReminders(data, repo.reminders(), now, { mode: repo.mode });
  const resp = respiratoryStatus(data.measurements, now);
  if (resp.enough && resp.level === 'high') reminders.unshift({ id: 'resp', icon: 'alert', title: `Atemfrequenz erhöht (+${fmt(resp.delta, 1)})`, text: 'Oft ein frühes Infekt-Zeichen. Heute eher locker trainieren und auf Symptome achten.', href: '#/analysis/recovery', action: 'Ansehen' });
  if (reportDue(repo.setting('aiCoach'), now)) reminders.push({ id: 'aireport', icon: 'sparkle', title: 'Wochenbericht für deinen KI-Coach', text: 'Teile die Daten der Woche mit deiner KI – sie wertet Trends aus und plant die nächste Woche.', href: '#/coach/ai?from=home', action: 'Bericht erstellen' });
  const latest = (kind) => data.measurements.filter((m) => m.kind === kind).sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt))[0] || null;
  const todayCheck = data.wellness.find((c) => dayKey(c.date) === dayKey(now));
  const rd = readiness(data, now);
  const pw = planWeekFor(data.plans, now);
  const activePlan = pw?.plan || data.plans.find((p) => p.status === 'active') || null;
  const todaySessions = activePlan ? activePlan.sessions.filter((x) => dayKey(x.date) === dayKey(now)).sort((a, b) => toDate(a.date) - toDate(b.date)) : [];


  const rec = zoneRecommendation(data, now);

  view.innerHTML = String(html`
    <header class="home-head"><div><h1>${greeting(now)}${profile.displayName ? `, ${profile.displayName}` : ''}</h1><p class="muted small">${formatLongDate(now)}</p></div><div class="brand-logo small" aria-label="Performance by JW">JW</div></header>
    ${demoBanner(repo)}
    ${storageBanner(repo)}
    ${!totalRecords && repo.mode === 'real' ? html`
      <section class="section"><h2>${icon('sparkle')} Willkommen</h2>
        <p class="muted small">Alle Daten bleiben ausschließlich in diesem Browser auf deinem Gerät. Es gibt kein Konto und keinen Server.</p>
        <div class="btn-row"><a class="btn primary" href="#/profile/edit">Profil einrichten</a><a class="btn" href="#/profile/whoop">WHOOP verbinden</a><a class="btn" href="#/profile/import">Daten importieren</a></div>
      </section>` : ''}
    ${liveBanner(repo)}
    ${reminders.map((r) => html`<div class="banner-strip">${icon(r.icon)}<div class="grow"><strong>${r.title}</strong><p class="muted small">${r.text}</p>${r.button ? html`<button class="btn small primary" type="button" data-rem="${r.button}">${r.action}</button>` : html`<a class="btn small primary" href="${r.href}">${r.action}</a>`}</div></div>`)}

    ${todaySection(rd, todaySessions, activePlan)}
    <section class="section"><div class="card-head"><h2>Herzfrequenzzonen diese Woche</h2><a class="small" href="#/analysis/zones">Details ${icon('chevron', { size: 12 })}</a></div>
      ${recommendationBlock(rec, { compact: true })}
      <p class="small" style="margin:8px 0 0"><a href="#/analysis/zones?guide=1">Was bedeuten die Zonen?</a></p>
    </section>

    ${energySection(energyHome(data, now))}

    <div class="quick-row" role="group" aria-label="Schnell erfassen">
      <a class="pill" href="#/live?from=home">${icon('strength')}Kraft starten</a>
      <a class="pill" href="#/training/strength/import">${icon('upload')}Hevy-Text</a>
      <a class="pill" href="#/recovery/checkin?from=home">${icon('heart')}${todayCheck ? 'Check-in ändern' : 'Check-in'}</a>
      <a class="pill" href="#/training/swim/new?from=home">${icon('swim')}Extra-Schwimmen</a>
      ${data.settings?.healthImport ? html`<a class="pill" href="#/profile/health?from=home">${icon('food')}Apple Health</a>` : html`<a class="pill" href="#/nutrition/meal/new?from=home">${icon('food')}Mahlzeit</a>`}
      <a class="pill" href="#/body/new?from=home">${icon('scale')}Gewicht</a>
      <a class="pill" href="#/training/races/new?from=home">${icon('trophy')}Zeit</a>
    </div>

    ${next ? html`<a class="section row-link" href="#/training/races"><div class="li-main"><div class="eyebrow">Nächster Wettkampf · noch ${next.daysUntilCompetition} Tage</div><div class="li-title">${next.goal.competitionName}</div>
      <div class="li-sub">${next.goal.event} · Ziel ${fmtSwimTime(next.goal.targetSeconds)} s${next.officialPersonalBest ? ` · Bestzeit ${fmtSwimTime(next.officialPersonalBest.timeSeconds)} s` : ''}${isNum(next.secondsToTarget) ? ` · ${fmt(next.secondsToTarget, 2)} s fehlen` : ''}</div></div><span class="chev">${icon('chevron')}</span></a>` : ''}

    ${recs.length ? html`<section class="section"><div class="card-head"><h2>Hinweise</h2><a class="small" href="#/coach">Alle</a></div>
      ${recs.map((r) => html`<div class="list-item"><div class="li-main"><div class="li-title" style="white-space:normal">${r.title}</div><div class="li-sub" style="white-space:normal">${r.observation}</div></div></div>`)}</section>` : ''}
  `);
  view.querySelector('[data-rem="backup"]')?.addEventListener('click', () => exportBackup(repo));
}

function energySection(e) {
  if (!e.anything) return '';
  const y = e.yesterday; const w = e.week;
  const k = (v) => (isNum(v) ? fmt(v) : '—');
  const bal = (v) => (isNum(v) ? `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v))}` : '—');
  const parts = [];
  if (isNum(w.avgBalance)) parts.push(`Ø Bilanz ${bal(w.avgBalance)} kcal`);
  if (isNum(w.proteinPerKg)) parts.push(`Protein ${fmt(w.proteinPerKg, 1)} g/kg`);
  if (isNum(w.weightChange)) parts.push(`Gewicht ${w.weightChange > 0 ? '+' : w.weightChange < 0 ? '−' : '±'}${fmt(Math.abs(w.weightChange), 1)} kg`);
  return html`<section class="section"><div class="card-head"><h2>Energie gestern</h2><a class="small" href="#/analysis/energy">Verlauf ${icon('chevron', { size: 12 })}</a></div>
    <a class="stat-strip" href="#/analysis/energy">
      <span><b>${k(y.intake)}</b><small>gegessen kcal</small></span>
      <span><b>${k(y.expenditure)}</b><small>verbrannt kcal</small></span>
      <span><b>${bal(y.balance)}</b><small>Bilanz kcal</small></span>
      <span><b>${isNum(y.protein) ? fmt(y.protein) : '—'}</b><small>Protein g</small></span>
    </a>
    ${parts.length ? html`<p class="small muted" style="margin:10px 0 0">Letzte 7 Tage: ${parts.join(' · ')}</p>` : ''}
  </section>`;
}

function todaySection(rd, sessions, plan) {
  const pct = (v) => (isNum(v) ? `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v))} %` : '');
  const cls = { high: 'good', medium: 'accent', low: 'warn' }[rd.level] || '';
  return html`<section class="section today">
    <div class="card-head"><h2>Heute</h2>${rd.level ? html`<span class="badge ${cls}">${rd.label}</span>` : ''}</div>
    <a class="stat-strip" href="#/analysis/recovery">
      <span><b>${rd.rec ? `${fmt(rd.rec.value)} %` : '—'}</b><small>Recovery</small></span>
      <span><b>${rd.hrv ? fmt(rd.hrv.value) : '—'}</b><small>HRV ms${isNum(rd.hrvDelta) ? ` · ${pct(rd.hrvDelta)}` : ''}</small></span>
      <span><b>${rd.rhr ? fmt(rd.rhr.value) : '—'}</b><small>Ruhepuls${isNum(rd.rhrDelta) ? ` · ${rd.rhrDelta > 0 ? '+' : rd.rhrDelta < 0 ? '−' : '±'}${fmt(Math.abs(rd.rhrDelta))}` : ''}</small></span>
      <span><b>${rd.sleep ? `${fmt(rd.sleep.value, 1)} h` : '—'}</b><small>Schlaf${rd.need ? ` / ${fmt(rd.need.value, 1)}` : ''}</small></span>
    </a>
    <p class="small" style="margin:10px 0 0">${rd.advice}${rd.reasons.length ? html` <span class="muted">(${rd.reasons.join(' · ')})</span>` : ''}</p>
    ${sessions.length ? html`<ul class="list" style="margin-top:6px">${sessions.map((x) => html`<li><a class="list-item" href="#/training/plan/${plan.id}/session/${x.id}"><div class="li-main"><div class="li-title">${x.title}</div><div class="li-sub">Geplant · ${PLANNED_KIND[x.kind]}${x.plannedDurationMinutes ? ` · ${x.plannedDurationMinutes} min` : ''}${x.targetZone ? ` · ${x.targetZone}` : ''}</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul>` : ''}
  </section>`;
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

