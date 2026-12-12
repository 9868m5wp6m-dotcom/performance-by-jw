// Analysis tabs: at-a-glance dashboard, strength key figures, heart-rate zones, recovery & sleep.
import { html, icon, metric, emptyState, noteList, toast, confirmDialog } from '../dom.js';
import { chart } from '../charts.js';
import { fmt, isNum, mean, uuid } from '../../core/util.js';
import { lastDays, toDate, addDays, dayKey, formatShortDate, inRange, iso, fromDateInput } from '../../core/dates.js';
import { MEASUREMENT_KINDS, epley } from '../../core/model.js';
import { strengthDashboard, liftTrend, KEY_FIGURES, LIFTS, MANUAL_LIFTS, STRENGTH_PERIODS } from '../../core/analytics/strength.js';
import { weeklyZones, intensityDistribution, zonesBySport, planWeekFor, zoneTargetCheck, KIND_LABELS, ZONES } from '../../core/analytics/zones.js';
import { vbtPerformance } from '../../core/analytics/vbt.js';
import { weeklyBandBars, distributionBlock, targetRows, zoneMinutesTable, fmtMin } from '../zonesView.js';

const ratio = (v) => (isNum(v) ? fmt(v, 2) : '—');
const kpi = (label, value, sub = '', href = null) => {
  const body = html`<span class="kpi-label">${label}</span><span class="kpi-value">${value}</span>${sub ? html`<span class="kpi-sub">${sub}</span>` : ''}`;
  return href ? html`<a class="kpi" href="${href}" style="color:inherit">${body}</a>` : html`<div class="kpi">${body}</div>`;
};
const arrow = (cur, prev, digits = 2, unit = '') => (isNum(cur) && isNum(prev) ? `${cur - prev > 0 ? '▲ +' : cur - prev < 0 ? '▼ −' : '■ ±'}${fmt(Math.abs(cur - prev), digits)}${unit} ggü. davor` : '');

function dailyMeans(measurements, kind, r) {
  const map = new Map();
  for (const m of measurements) if (m.kind === kind && isNum(m.value) && inRange(m.measuredAt, r)) { const k = dayKey(m.measuredAt); map.set(k, [...(map.get(k) || []), m.value]); }
  return [...map].map(([k, v]) => ({ x: k, y: mean(v) })).sort((a, b) => (a.x < b.x ? -1 : 1));
}
const avgOf = (measurements, kind, days, offset = 0, now = new Date()) => {
  const r = { start: addDays(now, -(days + offset)), end: addDays(now, -offset) };
  const pts = dailyMeans(measurements, kind, r);
  return pts.length ? mean(pts.map((p) => p.y)) : null;
};

// ---------- Overview ----------
export function dashboard({ repo }) {
  const data = repo.snapshot(); const now = new Date(); const m = data.measurements;
  const sd = strengthDashboard(data, now);
  const weeks = weeklyZones(data.activities, { weeks: 5, endingAt: now, kind: 'endurance' });
  const cur = weeks[weeks.length - 1];
  const dist = intensityDistribution(weeks.slice(0, 4).reduce((acc, w) => acc.map((v, i) => v + w.zones[i]), [0, 0, 0, 0, 0, 0]));
  const pw = planWeekFor(data.plans, now);
  const check = zoneTargetCheck(cur, pw?.week?.zoneTargets);
  const swimW = weeklyZones(data.activities, { weeks: 5, endingAt: now, kind: 'swim' });
  const v7 = (k) => avgOf(m, k, 7, 0, now); const v28 = (k) => avgOf(m, k, 28, 7, now);
  const latestBW = sd.bodyWeight;
  return {
    html: html`
      <div class="card"><div class="card-head"><h2>${icon('heart')} Erholung · Ø 7 Tage</h2><a class="small" href="#/analysis/recovery">Details ${icon('chevron', { size: 12 })}</a></div>
        <div class="kpi-grid">
          ${kpi('Recovery', isNum(v7('recoveryScore')) ? `${fmt(v7('recoveryScore'))} %` : '—', arrow(v7('recoveryScore'), v28('recoveryScore'), 0, ' %'))}
          ${kpi('HRV', isNum(v7('hrv')) ? `${fmt(v7('hrv'))} ms` : '—', arrow(v7('hrv'), v28('hrv'), 0, ' ms'))}
          ${kpi('Ruhepuls', isNum(v7('restingHeartRate')) ? `${fmt(v7('restingHeartRate'))} bpm` : '—', arrow(v7('restingHeartRate'), v28('restingHeartRate'), 0, ' bpm'))}
          ${kpi('Schlaf', isNum(v7('sleepDuration')) ? `${fmt(v7('sleepDuration'), 1)} h` : '—', isNum(v7('sleepNeed')) ? `Bedarf ${fmt(v7('sleepNeed'), 1)} h` : arrow(v7('sleepDuration'), v28('sleepDuration'), 1, ' h'))}
        </div><p class="note">„ggü. davor“ = Durchschnitt der 28 Tage vor dieser Woche.</p></div>
      <div class="card"><div class="card-head"><h2>${icon('training')} Ausdauer-Intensität · diese Woche</h2><a class="small" href="#/analysis/zones">Details ${icon('chevron', { size: 12 })}</a></div>
        <div class="kpi-grid">
          ${kpi('Locker (Z1–2)', fmtMin(cur.bands.low), check ? `Ziel ${fmtMin(check[0].target)}` : '')}
          ${kpi('Mittel (Z3)', fmtMin(cur.bands.moderate), check ? `Ziel ${fmtMin(check[1].target)}` : '')}
          ${kpi('Hart (Z4–5)', fmtMin(cur.bands.high), check ? `Ziel ${fmtMin(check[2].target)}` : '')}
          ${kpi('Muster 4 Wochen', dist ? dist.model : '—', dist ? `${fmt(dist.pct.low)} / ${fmt(dist.pct.moderate)} / ${fmt(dist.pct.high)} %` : 'keine Zonendaten')}
        </div>${pw && !check ? html`<p class="note">Im aktiven Plan „${pw.plan.name}“ sind für diese Woche keine Zonenziele hinterlegt – lass sie dir unter Training → Plan → „Mit KI anpassen“ erstellen.</p>` : ''}</div>
      <div class="card"><div class="card-head"><h2>${icon('strength')} Kraft · beste Werte 12 Wochen</h2><a class="small" href="#/analysis/strength">Details ${icon('chevron', { size: 12 })}</a></div>
        <div class="kpi-grid">
          ${['relSquat', 'relTrap', 'relPull', 'relBench', 'pullPush', 'lowerUpper'].map((id) => { const f = KEY_FIGURES.find((x) => x.id === id); const v = sd.figures[id]; return kpi(f.label, ratio(v?.value), v?.tier ? v.tier : arrow(v?.value, sd.figuresPrev[id]?.value)); })}
          ${kpi('Belastung 7 : 28 Tage', ratio(sd.workload.ratio), isNum(sd.workload.ratio) ? (sd.workload.ratio > 1.3 ? 'deutlich mehr als üblich' : sd.workload.ratio < 0.8 ? 'deutlich weniger als üblich' : 'im üblichen Bereich') : 'zu wenig Daten')}
        </div>${!isNum(latestBW) ? html`<p class="note">Für die Werte relativ zum Körpergewicht fehlt eine Gewichtsmessung – unter Körper eintragen.</p>` : ''}</div>
      <div class="card"><div class="card-head"><h2>${icon('swim')} Schwimmen · diese Woche</h2><a class="small" href="#/analysis/races">Details ${icon('chevron', { size: 12 })}</a></div>
        <div class="kpi-grid">
          ${kpi('Einheiten (WHOOP)', fmt(swimW[4].sessions), `Ø ${fmt(mean(swimW.slice(0, 4).map((w) => w.sessions)) ?? 0, 1)} pro Woche davor`)}
          ${kpi('Zeit im Wasser', fmtMin(swimW[4].minutes), `Ø ${fmtMin(mean(swimW.slice(0, 4).map((w) => w.minutes)) ?? 0)} davor`)}
          ${kpi('Hart (Z4–5)', fmtMin(swimW[4].bands.high), `Ø ${fmtMin(mean(swimW.slice(0, 4).map((w) => w.bands.high)) ?? 0)} davor`)}
          ${kpi('Körpergewicht', isNum(latestBW) ? `${fmt(latestBW, 1)} kg` : '—', '')}
        </div></div>`
  };
}

// ---------- Strength ----------
const kg = (b) => (b ? `${fmt(b.e1rm, 1)} kg` : '—');
const setTxt = (b) => (b ? `${fmt(b.set.weightKg, 1)} kg × ${b.set.reps}${b.date ? ` · ${formatShortDate(b.date)}` : ''}` : '');

export function strengthTab({ repo, params }) {
  const data = repo.snapshot(); const now = new Date();
  const days = STRENGTH_PERIODS.some(([d]) => String(d) === params.query.days) ? Number(params.query.days) : 90;
  const pLabel = STRENGTH_PERIODS.find(([d]) => d === days)[1];
  const sd = strengthDashboard(data, now, { days });
  const sel = LIFTS[params.query.lift] ? params.query.lift : (sd.lifts.find((l) => ['squat', 'bench', 'pullup', 'deadlift', 'trapBar'].includes(l.key)) || sd.lifts[0])?.key;
  const trend = sel ? liftTrend(data, sel, { weeks: 26, now }) : [];
  const vbt = vbtPerformance(data.vbt);
  const ints = sd.intensity; const totalI = Object.values(ints.buckets).reduce((a, b) => a + b, 0);
  const q = (k, v) => { const o = { days: String(days), ...(params.query.lift ? { lift: params.query.lift } : {}), [k]: String(v) }; return `#/analysis/strength?${new URLSearchParams(o)}`; };
  const entries = sd.manualEntries.slice().sort((x, y) => toDate(y.date) - toDate(x.date));
  const today = dayKey(now);
  return {
    html: html`
      <div class="chips" style="margin-bottom:12px;align-items:center" role="group" aria-label="Zeitraum für Bestwerte"><span class="small muted">Bestwerte aus:</span>${STRENGTH_PERIODS.map(([d, l]) => html`<a class="chip" href="${q('days', d)}" aria-pressed="${d === days}">${l}</a>`)}</div>
      <div class="card"><h2>Kraft-Kennzahlen</h2>
        <ul class="list">${KEY_FIGURES.map((f) => { const v = sd.figures[f.id]; const p = sd.figuresPrev[f.id]; const all = sd.figuresAll[f.id]; const own = sd.figuresOwn[f.id];
          const extra = [isNum(all?.value) ? `Allzeit ${ratio(all.value)}` : '', isNum(own?.value) ? `eigener Wert ${ratio(own.value)}` : ''].filter(Boolean).join(' · ');
          return html`<li class="list-item" style="align-items:flex-start"><div class="li-main"><div class="li-title" style="white-space:normal">${f.label} ${v?.tier ? html`<span class="tier">${v.tier}</span>` : ''}</div>
            <div class="li-sub" style="white-space:normal">${f.why}${v?.source ? ` Aus ${v.source.exercise}: ${fmt(v.source.set.weightKg, 1)} kg × ${v.source.set.reps}.` : ''}</div>
            ${extra ? html`<div class="small" style="margin-top:4px">${extra}</div>` : ''}</div>
            <div class="li-value" style="text-align:right">${ratio(v?.value)}<div class="muted tiny">${isNum(p?.value) ? `davor ${ratio(p.value)}` : v ? 'neu' : `keine Daten`}</div></div></li>`; })}</ul>
        <p class="note">Große Zahl = bester Wert aus deinem Training der letzten ${pLabel}; „davor“ = die ${pLabel} davor. Berechnet als geschätztes 1RM (Epley, Sätze ≤ 12 Wdh.) ÷ Körpergewicht am Trainingstag${isNum(sd.bodyWeight) ? ` (aktuell ${fmt(sd.bodyWeight, 1)} kg)` : ' – noch keine Gewichtsmessung'}. Beim Klimmzug und bei Dips zählt Körpergewicht + Zusatzlast. Die Einordnung ist eine grobe Orientierung für trainierte Erwachsene, kein Grenzwert aus Studien.</p></div>
      <div class="card"><h2>Maximalkraft je Übung</h2>
        ${sd.lifts.length ? html`<ul class="list">${sd.lifts.map((l) => html`<li class="list-item" style="display:block">
            <div class="li-title"><a href="${q('lift', l.key)}">${l.label}</a>${isNum(l.rel) ? html` <span class="muted small">${ratio(l.rel)} × KG</span>` : ''}</div>
            <div class="max-grid">
              <div><span class="kpi-label">${pLabel}</span><strong>${kg(l.period)}</strong><span class="muted tiny">${l.period ? setTxt(l.period) : 'kein Satz'}${l.period && isNum(l.previous) ? html`<br>${l.period.e1rm - l.previous >= 0 ? '▲ +' : '▼ −'}${fmt(Math.abs(l.period.e1rm - l.previous), 1)} kg` : ''}</span></div>
              <div><span class="kpi-label">Allzeit</span><strong>${kg(l.all)}</strong><span class="muted tiny">${setTxt(l.all)}</span></div>
              <div><span class="kpi-label">Eigener Wert</span><strong>${kg(l.own)}</strong><span class="muted tiny">${l.own ? setTxt(l.own) : 'nicht eingetragen'}</span></div>
            </div></li>`)}</ul>
          <p class="note">Training-Werte rechnet die App selbst aus deinen Arbeitssätzen aus (geschätztes 1RM). „Eigener Wert“ sind Maximalwerte, die du unten selbst einträgst, z. B. aus einem Test – sie werden getrennt angezeigt und nicht mit den Trainingswerten vermischt.</p>`
          : emptyState('Noch keine Arbeitssätze und keine eigenen Werte.')}
        ${sd.unknownExercises.length ? html`<p class="note">Nicht zugeordnet (zählen bei Muskelgruppen als „Sonstige“): ${sd.unknownExercises.slice(0, 12).join(', ')}.</p>` : ''}</div>
      <div class="card" id="own-max"><h2>Eigene Maximalwerte</h2>
        <form id="mm-form" novalidate>
          <div class="field"><label for="mm-lift">Übung</label><select class="input" id="mm-lift" name="lift">${MANUAL_LIFTS.map((k) => html`<option value="${k}">${LIFTS[k].label}</option>`)}</select></div>
          <div class="field-row">
            <div class="field"><label for="mm-kg">Gewicht (kg)</label><input class="input" id="mm-kg" name="weightKg" inputmode="decimal" placeholder="z. B. 140" autocomplete="off"><div class="hint">Klimmzug/Dips: nur Zusatzlast</div></div>
            <div class="field"><label for="mm-reps">Wdh.</label><input class="input" id="mm-reps" name="reps" inputmode="numeric" value="1" autocomplete="off"><div class="hint">1 = echtes Maximum</div></div>
          </div>
          <div class="field"><label for="mm-date">Datum</label><input class="input" id="mm-date" name="date" type="date" value="${today}" max="${today}"></div>
          <button class="btn primary block" type="submit">${icon('plus')} Wert eintragen</button>
        </form>
        ${entries.length ? html`<ul class="list" style="margin-top:12px">${entries.map((e) => html`<li class="list-item"><div class="li-main"><div class="li-title">${LIFTS[e.lift].label}</div><div class="li-sub">${formatShortDate(e.date)}${e.reps > 1 ? ` · ${e.reps} Wdh. → ≈ ${fmt(epley(e.weightKg + (LIFTS[e.lift].bodyweight ? (isNum(sd.bodyWeight) ? sd.bodyWeight : 0) : 0), e.reps), 1)} kg 1RM` : ''}</div></div>
          <div class="li-value">${LIFTS[e.lift].bodyweight ? '+' : ''}${fmt(e.weightKg, 1)} kg${e.reps > 1 ? ` × ${e.reps}` : ''}</div><button class="icon-btn" data-mm-del="${e.id}" aria-label="Wert löschen">${icon('trash')}</button></li>`)}</ul>` : html`<p class="muted small" style="margin-top:8px">Noch keine eigenen Werte.</p>`}
      </div>
      ${sel ? html`<div class="card"><h2>Verlauf: ${LIFTS[sel].label}</h2>
        <div class="field"><label for="lift-sel">Übung</label><select class="input" id="lift-sel">${sd.lifts.map((l) => html`<option value="${l.key}" ${l.key === sel ? html`selected` : ''}>${l.label}</option>`)}</select></div>
        ${chart({ type: 'line', series: [{ name: 'e1RM', slot: 1, points: trend.map((p) => ({ x: p.x, y: p.y, note: p.note })) }], yUnit: 'kg', yFormat: (v) => fmt(v, 1), ariaLabel: `Geschätztes 1RM ${LIFTS[sel].label} pro Woche`, height: 180 })}
        ${trend.some((p) => isNum(p.rel)) ? html`<h3>Relativ zum Körpergewicht</h3>${chart({ type: 'line', series: [{ name: '÷ Körpergewicht', slot: 2, points: trend.filter((p) => isNum(p.rel)).map((p) => ({ x: p.x, y: p.rel })) }], yFormat: (v) => fmt(v, 2), ariaLabel: `${LIFTS[sel].label} relativ zum Körpergewicht`, height: 150 })}` : ''}
        ${sd.lifts.find((l) => l.key === sel)?.own ? html`<p class="note">Dein eigener Wert: ${kg(sd.lifts.find((l) => l.key === sel).own)} (${setTxt(sd.lifts.find((l) => l.key === sel).own)}).</p>` : ''}
      </div>` : ''}
      <div class="card"><h2>Arbeitssätze pro Muskelgruppe und Woche</h2>
        ${sd.muscleGroups.length ? html`<div class="zone-bars">${sd.muscleGroups.map((g) => html`<div class="zone-row"><span class="small">${g.group}</span><span class="zone-track"><span class="zone-fill" style="width:${Math.min(100, (g.perWeek / 20) * 100)}%"></span></span><span class="small num">${fmt(g.perWeek, 1)}</span></div>`)}</div>
          <p class="note">Ø der letzten 4 Wochen. Balken voll = 20 Sätze. Für Muskelaufbau gelten etwa 10–20 harte Sätze pro Muskelgruppe und Woche als wirksam; für Schwimmer mit hohem Wasserumfang reicht für Kraft oft weniger.</p>` : emptyState('Keine Arbeitssätze in den letzten 4 Wochen.')}</div>
      <div class="card"><h2>Intensität & Belastung (4 Wochen)</h2>
        <div class="kpi-grid">
          ${Object.entries(ints.buckets).map(([k, v]) => kpi(`${k} vom 1RM`, totalI ? `${fmt((v / totalI) * 100)} %` : '—', `${v} Sätze`))}
          ${kpi('Bis Muskelversagen', isNum(ints.failureShare) ? `${fmt(ints.failureShare)} %` : '—', 'Anteil der Arbeitssätze')}
          ${kpi('Ø RIR', isNum(ints.averageRIR) ? fmt(ints.averageRIR, 1) : '—', 'Wdh. in Reserve')}
          ${kpi('Volumen 7 : 28 Tage', ratio(sd.workload.ratio), `${fmt(sd.workload.acute)} kg vs. Ø ${fmt(sd.workload.chronic)} kg`)}
        </div>
        <p class="note">Maximalkraft entsteht vor allem bei ≥ 80–85 % des 1RM, Schnellkraft bei leichteren Lasten mit maximaler Geschwindigkeit. Volumenverhältnis 0,8–1,3 gilt als gleichmäßige Steigerung; darüber steigt die Belastung sprunghaft (Faustregel, wissenschaftlich umstritten).</p></div>
      <div class="card"><div class="card-head"><h2>Velocity-Based Training</h2><a class="small" href="#/training/vbt">VBT-Details ${icon('chevron', { size: 12 })}</a></div>
        ${vbt.progressions.length ? html`<div class="table-wrap"><table><thead><tr><th>Übung · Last</th><th class="num">Letzte m/s</th><th class="num">Beste m/s</th><th class="num">Messungen</th></tr></thead>
          <tbody>${vbt.progressions.slice(0, 12).map((p) => html`<tr><td>${p.exercise} · ${fmt(p.loadKg, 1)} kg</td><td class="num">${fmt(p.latestMeanVelocity, 2)}</td><td class="num">${fmt(p.bestMeanVelocity, 2)}</td><td class="num">${p.points.length}</td></tr>`)}</tbody></table></div>
          ${vbt.velocityLossBySet.length ? html`<p class="small" style="margin-top:8px">Ø Geschwindigkeitsverlust pro Satz: <strong>${fmt(mean(vbt.velocityLossBySet.slice(0, 20).map((v) => v.percentage)), 0)} %</strong> (letzte ${Math.min(20, vbt.velocityLossBySet.length)} Sätze). Für Schnellkraft werden oft 10–20 % Verlust als Satzende genutzt.</p>` : ''}`
          : html`<p class="muted small">Noch keine VBT-Messungen. Erfassen kannst du sie in einem Krafttraining über „VBT erfassen“.</p>`}
        <p class="note">Bei gleicher Last zeigt eine höhere Geschwindigkeit als üblich gute Tagesform, eine deutlich niedrigere Ermüdung.</p></div>
      <div class="card">${noteList(['Belege: Relative Unterkörperkraft hängt mit Start- und Abstoßleistung zusammen (Keiner et al. 2021). Relative Klimmzugkraft war bei Schwimmerinnen mit Sprintzeiten verknüpft (Kao, ASU). Bankdrück-Leistung korrelierte mit Kurz- und Wiederholungssprints (2023). Meta-Analysen: Wassertraining + Landtraining verbessert Schwimmleistung stärker als Wassertraining allein.', 'Das sind Zusammenhänge, keine festen Zielwerte – entscheidend ist dein eigener Verlauf.'], 'Hintergrund')}</div>`,
    bind(view) {
      view.querySelector('#lift-sel')?.addEventListener('change', (e) => { location.hash = q('lift', e.target.value); });
      view.querySelector('#mm-form')?.addEventListener('submit', async (ev) => {
        ev.preventDefault(); const f = ev.target;
        const w = Number(String(f.weightKg.value).replace(',', '.')); const reps = Number(f.reps.value);
        if (!(f.weightKg.value.trim() !== '' && Number.isFinite(w) && w >= 0 && w <= 1000)) return toast('Bitte ein Gewicht zwischen 0 und 1000 kg eingeben.', { error: true });
        if (!(Number.isInteger(reps) && reps >= 1 && reps <= 12)) return toast('Wiederholungen: 1 bis 12.', { error: true });
        if (!f.date.value) return toast('Bitte ein Datum wählen.', { error: true });
        const list = [...(repo.setting('manualMaxes') || []), { id: uuid(), lift: f.lift.value, weightKg: w, reps, date: iso(fromDateInput(f.date.value)), createdAt: iso(new Date()) }];
        await repo.saveSetting('manualMaxes', list); toast('Wert gespeichert.');
      });
      view.querySelectorAll('[data-mm-del]').forEach((b) => b.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: 'Eigenen Wert löschen?', confirmLabel: 'Löschen', danger: true }))) return;
        await repo.saveSetting('manualMaxes', (repo.setting('manualMaxes') || []).filter((e) => e.id !== b.dataset.mmDel)); toast('Gelöscht.');
      }));
    }
  };
}

// ---------- Heart-rate zones ----------
export function zonesTab({ repo, params }) {
  const data = repo.snapshot(); const now = new Date();
  const kind = KIND_LABELS[params.query.kind] ? params.query.kind : 'endurance';
  const n = [8, 12, 26].includes(Number(params.query.weeks)) ? Number(params.query.weeks) : 12;
  const weeks = weeklyZones(data.activities, { weeks: n, endingAt: now, kind });
  const cur = weeks[weeks.length - 1];
  const last4 = weeks.slice(-5, -1);
  const zones4 = last4.reduce((acc, w) => acc.map((v, i) => v + w.zones[i]), [0, 0, 0, 0, 0, 0]);
  const dist = intensityDistribution(zones4);
  const pw = kind === 'endurance' ? planWeekFor(data.plans, now) : null;
  const check = zoneTargetCheck(cur, pw?.week?.zoneTargets);
  const bySport = zonesBySport(data.activities, { start: addDays(now, -27), end: now });
  const maxHR = repo.setting('whoopBody')?.maxHeartRate;
  const q = (k, v) => `#/analysis/zones?${new URLSearchParams({ kind, weeks: n, [k]: v })}`;
  return {
    html: html`
      <div class="field-row" style="margin-bottom:4px">
        <div class="field"><label for="z-kind">Sportart</label><select class="input" id="z-kind">${Object.entries(KIND_LABELS).map(([k, l]) => html`<option value="${k}" ${k === kind ? html`selected` : ''}>${l}</option>`)}</select></div>
        <div class="field"><label for="z-weeks">Zeitraum</label><select class="input" id="z-weeks">${[8, 12, 26].map((w) => html`<option value="${w}" ${w === n ? html`selected` : ''}>${w} Wochen</option>`)}</select></div>
      </div>
      <div class="card"><h2>Diese Woche${check ? html` · Ziel aus „${pw.plan.name}“` : ''}</h2>
        ${check ? targetRows(check) : html`<div class="kpi-grid">${kpi('Locker (Z1–2)', fmtMin(cur.bands.low))}${kpi('Mittel (Z3)', fmtMin(cur.bands.moderate))}${kpi('Hart (Z4–5)', fmtMin(cur.bands.high))}${kpi('Einheiten', fmt(cur.sessions), fmtMin(cur.minutes))}</div>
          <p class="note">${kind === 'endurance' ? '' : 'Wochenziele gelten für „Ausdauer“ (Schwimmen + Rad, Ergo & Lauf, ohne Kraft und Alltagsbewegung). '}Wochenziele pro Intensität kommen aus deinem Trainingsplan. Unter Training → Plan → „Mit KI anpassen“ lässt du sie dir passend zu Ziel und Periodisierung erstellen.</p>`}</div>
      <div class="card"><h2>Minuten pro Intensität und Woche</h2>
        ${weeks.some((w) => w.sessions) ? weeklyBandBars(weeks, { targetFor: kind === 'endurance' ? (w) => planWeekFor(data.plans, w.weekStart)?.week?.zoneTargets : null }) : emptyState('Noch keine WHOOP-Workouts mit Zonendaten. Profil → WHOOP → „Letzte 90 Tage abrufen“.')}
        <p class="note">Gestrichelte Linie = Wochenziel aus dem Plan (Summe). Grundlage: WHOOP-Zonen nach % deiner max. Herzfrequenz${isNum(maxHR) ? ` (WHOOP: ${maxHR} bpm)` : ''}.</p></div>
      <div class="card"><h2>Verteilung der letzten 4 abgeschlossenen Wochen</h2>${distributionBlock(dist)}
        <p class="note">Polarisiert ≈ viel locker, wenig mittel, gezielt hart (z. B. 80/5/15). In einer Studie mit Nachwuchs-Schwimmern brachte das etwas mehr Verbesserung über 100 m bei weniger Ermüdung als schwellenbetontes Training; der Unterschied war klein. Viele Spitzenschwimmer trainieren pyramidal (locker > mittel > hart). Zonen nach Herzfrequenz sind im Wasser nur eine Annäherung: Bei kurzen Sprints steigt der Puls verzögert.</p></div>
      <div class="card"><h2>Nach Zone (4 Wochen)</h2>${zoneMinutesTable(zones4)}
        <p class="note">${ZONES.map((z) => `${z.label} ${z.name}`).join(' · ')}</p></div>
      <div class="card"><h2>Nach Sportart (28 Tage)</h2>
        ${bySport.length ? html`<div class="table-wrap"><table><thead><tr><th>Sport</th><th class="num">Einheiten</th><th class="num">Zeit</th><th class="num">Z1–2</th><th class="num">Z3</th><th class="num">Z4–5</th><th class="num">Strain</th></tr></thead>
          <tbody>${bySport.map((s) => html`<tr><td>${s.sport}</td><td class="num">${s.sessions}</td><td class="num">${fmtMin(s.minutes)}</td><td class="num">${fmtMin(s.zones[1] + s.zones[2])}</td><td class="num">${fmtMin(s.zones[3])}</td><td class="num">${fmtMin(s.zones[4] + s.zones[5])}</td><td class="num">${fmt(s.strain, 1)}</td></tr>`)}</tbody></table></div>` : emptyState('Keine Workouts in den letzten 28 Tagen.')}</div>`
    , bind(view) {
      view.querySelector('#z-kind')?.addEventListener('change', (e) => { location.hash = q('kind', e.target.value); });
      view.querySelector('#z-weeks')?.addEventListener('change', (e) => { location.hash = q('weeks', e.target.value); });
    }
  };
}

// ---------- Recovery & sleep ----------
const REC_CHARTS = [['recoveryScore', 0], ['hrv', 1], ['restingHeartRate', 2], ['sleepDuration', 0]];
export function recoveryTab({ repo, params }) {
  const data = repo.snapshot(); const now = new Date(); const m = data.measurements;
  const days = [30, 90, 180].includes(Number(params.query.days)) ? Number(params.query.days) : 30;
  const r = lastDays(days, now);
  const stages = ['deepSleep', 'remSleep', 'lightSleep', 'awakeTime'];
  const v = (k, d, off = 0) => avgOf(m, k, d, off, now);
  const unitOf = (k) => MEASUREMENT_KINDS[k].unit;
  const digits = (k) => (unitOf(k) === 'h' ? 1 : 0);
  return {
    html: html`
      <div class="chips" style="margin-bottom:12px">${[30, 90, 180].map((d) => html`<a class="chip" href="#/analysis/recovery?days=${d}" aria-pressed="${d === days}">${d} Tage</a>`)}</div>
      <div class="card"><h2>Ø 7 Tage vs. 28 Tage davor</h2>
        <div class="table-wrap"><table><thead><tr><th>Wert</th><th class="num">7 Tage</th><th class="num">28 Tage davor</th></tr></thead>
          <tbody>${['recoveryScore', 'hrv', 'restingHeartRate', 'respiratoryRate', 'spo2', 'skinTemperature', 'sleepDuration', 'sleepNeed', 'sleepDebt', 'sleepQuality', 'sleepEfficiency', 'sleepConsistency', 'sleepDisturbances', 'strain', 'caloriesExpended'].filter((k) => isNum(v(k, 7)) || isNum(v(k, 28, 7))).map((k) => html`<tr><td>${MEASUREMENT_KINDS[k].label}</td><td class="num">${fmt(v(k, 7), k === 'skinTemperature' ? 1 : digits(k))} ${unitOf(k)}</td><td class="num">${fmt(v(k, 28, 7), k === 'skinTemperature' ? 1 : digits(k))} ${unitOf(k)}</td></tr>`)}</tbody></table></div>
        <p class="note">HRV und Ruhepuls sind am aussagekräftigsten im Vergleich zu deinem eigenen Normalwert: HRV deutlich darunter und Ruhepuls darüber deuten auf unvollständige Erholung, Stress oder beginnende Krankheit hin.</p></div>
      <div class="card"><h2>Schlafphasen (Ø 7 Tage)</h2>
        ${stages.some((k) => isNum(v(k, 7))) ? html`<div class="kpi-grid">${stages.map((k) => kpi(MEASUREMENT_KINDS[k].label, isNum(v(k, 7)) ? `${fmt(v(k, 7), 1)} h` : '—', isNum(v(k, 28, 7)) ? `davor ${fmt(v(k, 28, 7), 1)} h` : ''))}</div>`
          : html`<p class="muted small">Schlafphasen kommen mit dem nächsten WHOOP-Abruf (die App lädt dafür einmalig 90 Tage neu).</p>`}</div>
      ${REC_CHARTS.map(([k, slot]) => { const pts = dailyMeans(m, k, r); return html`<div class="card"><h2>${MEASUREMENT_KINDS[k].label}</h2>${chart({ type: 'line', series: [{ name: MEASUREMENT_KINDS[k].label, slot, points: pts.map((p) => ({ x: p.x, y: p.y })) }], yUnit: unitOf(k), yFormat: (x) => fmt(x, digits(k) || (k === 'hrv' ? 0 : 0)), height: 160, ariaLabel: `${MEASUREMENT_KINDS[k].label} pro Tag` })}</div>`; })}`
  };
}

export { formatShortDate, toDate };
