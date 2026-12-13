// Kennzahlen-Lexikon: every parameter the app knows – meaning, unit, method, direction, how many values exist,
// latest value and personal reference. Plus the full data export for external AI tools.
import { html, icon, topbar, toast } from '../dom.js';
import { fmt } from '../../core/util.js';
import { formatDate } from '../../core/dates.js';
import { PARAMETERS, CATEGORIES, formatParamValue } from '../../core/catalog.js';
import { allDataPoints, parameterSummary, dataPointsCSV, dataPointsPackage } from '../../core/dataPoints.js';
import { demoBanner, backTo, shareFile, fileStamp } from './shared.js';
import { APP_VERSION } from './profile.js';

export async function exportDataPoints(repo, kind) {
  const data = repo.snapshot();
  const rows = allDataPoints(data);
  if (!rows.length) { toast('Noch keine Messwerte vorhanden.', { error: true }); return; }
  const demo = repo.mode === 'demo' ? 'DEMO_' : '';
  if (kind === 'csv') await shareFile(`messwerte_${demo}${fileStamp()}.csv`, `﻿${dataPointsCSV(rows)}`, 'text/csv');
  else await shareFile(`messwerte_${demo}${fileStamp()}.json`, JSON.stringify(dataPointsPackage(data, rows, { appVersion: APP_VERSION }), null, 1));
  toast(`${fmt(rows.length)} Messwerte exportiert.`);
}

export function exportCard() {
  return html`<div class="card"><h2>${icon('download')} Alle Messwerte für KI & Auswertung</h2>
    <p class="muted small">Jeder Wert als eigene Zeile – mit Einheit, Zeitpunkt, Quelle, Messmethode, zugehöriger Einheit, Trainingsblock und Phase, Messqualität, Status und deiner persönlichen Referenz (Median der 28 Tage davor). Die JSON-Datei enthält zusätzlich die Erklärung jedes Parameters – ideal zum Hochladen bei ChatGPT, Claude & Co.</p>
    <div class="btn-row"><button class="btn primary" data-dp="json" type="button">${icon('download')}JSON mit Erklärungen</button><button class="btn" data-dp="csv" type="button">CSV-Tabelle</button><a class="btn ghost" href="#/profile/glossary">Kennzahlen-Lexikon</a></div></div>`;
}

export function bindExportCard(view, repo) {
  view.querySelectorAll('[data-dp]').forEach((b) => b.addEventListener('click', () => exportDataPoints(repo, b.dataset.dp)));
}

export function renderGlossary(view, { repo, params, rerender }) {
  const q = (params.query.q || '').toLowerCase();
  const summary = parameterSummary(allDataPoints(repo.snapshot()));
  const entries = Object.entries(PARAMETERS).filter(([k, p]) => !q || `${k} ${p.label} ${p.description}`.toLowerCase().includes(q));
  const byCat = Object.keys(CATEGORIES).map((c) => [c, entries.filter(([, p]) => p.category === c)]).filter(([, l]) => l.length);
  const known = Object.keys(PARAMETERS).filter((k) => summary[k]).length;
  view.innerHTML = String(html`
    ${topbar('Kennzahlen-Lexikon', { back: backTo(params, '#/profile') })}
    ${demoBanner(repo)}
    <section class="section">
      <p class="muted small">Was jede Kennzahl bedeutet, wie sie gemessen wird und ob höher oder niedriger besser ist. ${fmt(known)} von ${fmt(Object.keys(PARAMETERS).length)} Kennzahlen haben bei dir schon Werte.</p>
      <input class="input" id="g-q" type="search" placeholder="Suchen, z. B. HRV, RSI, Laktat" value="${params.query.q || ''}" autocomplete="off">
    </section>
    ${byCat.map(([c, list]) => html`<section class="section"><details ${q ? 'open' : ''}><summary><h2 style="display:inline">${CATEGORIES[c]}</h2> <span class="muted small">${fmt(list.length)} · ${fmt(list.filter(([k]) => summary[k]).length)} mit Werten</span></summary>
      <ul class="guide" style="list-style:none;padding-left:0;margin-top:8px">${list.map(([k, p]) => { const s = summary[k]; return html`<li class="guide-row"><div class="guide-title"><strong>${p.label}</strong>${p.unit ? html` <span class="muted small">${p.unit}</span>` : ''}${p.better ? html` <span class="badge">${p.better === 'higher' ? 'höher = besser' : 'niedriger = besser'}</span>` : ''}</div>
        <p class="small" style="margin:2px 0">${p.description}</p>
        <p class="muted small" style="margin:0">${p.method ? `Messung: ${p.method}` : ''}${s ? ` · ${fmt(s.count)} Werte · zuletzt ${formatParamValue(k, s.last.value)} ${s.last.unit} (${formatDate(s.last.timestamp)})${s.last.reference !== null ? ` · deine Referenz ${formatParamValue(k, s.last.reference)}` : ''}` : ' · noch keine Werte'}</p></li>`; })}</ul></details></section>`)}
    ${exportCard()}`);
  bindExportCard(view, repo);
  const box = view.querySelector('#g-q');
  box.addEventListener('change', () => { location.hash = `#/profile/glossary${box.value ? `?q=${encodeURIComponent(box.value)}` : ''}`; });
}
