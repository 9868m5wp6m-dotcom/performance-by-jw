// Training → Tests: diagnostics hub (protocol picker, latest values with better/worse trend) and the test editor.
import { html, icon, topbar, segmented, subTabs, toast, confirmDialog, emptyState, raw } from '../dom.js';
import { chart } from '../charts.js';
import { input, select, textarea, formValues, readNumber, readNumbers, readTime, readTimes, readDate, showError, fail } from '../forms.js';
import { fmt, fmtSwimTime, isNum, uuid, groupBy } from '../../core/util.js';
import { formatDate, toDateInput, iso, toDate } from '../../core/dates.js';
import { CATEGORIES, PARAMETERS, formatParamValue } from '../../core/catalog.js';
import { PROTOCOLS, SYSTEMS, testSchedule, LIFT_OPTIONS, evaluateTest, contextLabel, validDiagnostics, diagnosticTrends, bodyWeightAt, parseSteps } from '../../core/analytics/diagnostics.js';
import { TRAINING_TABS } from './training.js';
import { demoBanner, backTo } from './shared.js';

const VERDICT = { better: ['besser', 'good', '▲'], worse: ['schlechter', 'warn', '▼'], same: ['gleich', '', '='] };
const TIME_PARAMS = new Set(['sprintTime', 'swimRepTime', 'lt1Pace', 'lt2Pace']);
const show = (param, v) => (TIME_PARAMS.has(param) && v >= 60 ? fmtSwimTime(v) : formatParamValue(param, v));

export function renderTests(view, { repo, params }) {
  const data = repo.snapshot();
  const list = validDiagnostics(data.settings?.diagnostics);
  const trends = diagnosticTrends(list);
  const byCat = groupBy(trends, (t) => t.category);
  const recent = list.slice().sort((a, b) => toDate(b.date) - toDate(a.date)).slice(0, 8);
  const sched = testSchedule(list);
  const due = Object.entries(sched).filter(([, d]) => d.due);
  // Zwei Dinge auf einer Seite: Ergebnisse ansehen und einen neuen Test starten. Wer noch nichts hat, fängt beim Starten an.
  const sec = params.query.s === 'start' || (!trends.length && params.query.s !== 'werte') ? 'start' : 'werte';
  view.innerHTML = String(html`
    ${topbar('Tests & Diagnostik')}
    ${demoBanner(repo)}
    ${segmented(TRAINING_TABS, '#/training/tests')}
    ${due.length ? html`<div class="banner-strip">${icon('calendar')}<div class="grow small"><strong>Wieder fällig:</strong> ${due.map(([id, d], i) => html`${i ? ', ' : ''}<a href="#/training/tests/new?p=${id}">${PROTOCOLS[id].label}</a> <span class="muted">(vor ${d.since} T)</span>`)}</div></div>` : ''}
    ${subTabs([['#/training/tests', 'Meine Werte'], ['#/training/tests?s=start', 'Test starten']], sec === 'start' ? '#/training/tests?s=start' : '#/training/tests')}
    ${sec === 'start' ? html`
    <div class="card"><h2>Test auswählen</h2>
      <p class="muted small" style="margin:0 0 8px">Feste Tests mit Anleitung, sortiert nach Energiesystem. Gleiche Tests unter gleichen Bedingungen wiederholen – dann zeigt die App, ob du besser wirst.</p>
      ${SYSTEMS.map(([sid, title, ids]) => html`<h3 class="sys-title">${title}</h3>
        <div class="test-grid">${ids.map((id) => { const pr = PROTOCOLS[id]; const d = sched[id]; return html`<a class="test-tile" href="#/training/tests/new?p=${id}">${icon(pr.icon)}<span><span class="tt-name">${pr.label}</span><span class="tt-sub${d.due ? ' due' : ''}">${d.never ? `alle ${Math.round(d.every / 7)} Wo.` : d.due ? `fällig · vor ${d.since} T` : `vor ${d.since} T`}</span></span></a>`; })}</div>`)}
      <h3 class="sys-title">Körper</h3><div class="test-grid"><a class="test-tile" href="#/body/new">${icon('scale')}<span><span class="tt-name">Körperanalyse</span><span class="tt-sub">Gewicht, Fett, Muskeln</span></span></a></div>
      <p class="note">Tipp: gleiche Tageszeit, gleiches Aufwärmen, ausgeruht (kein hartes Training am Vortag). Harte Tests (Laktattoleranz, CSS) nicht in der Woche vor einem Wettkampf.</p>
    </div>` : html`
    ${!trends.length ? html`<div class="card">${emptyState('Noch keine Testergebnisse.', { href: '#/training/tests?s=start', label: 'Test starten' })}</div>` : html`
      ${Object.keys(CATEGORIES).filter((c) => byCat.has(c)).map((c) => html`<div class="card"><h2>${CATEGORIES[c]}</h2>
        <ul class="list">${byCat.get(c).map((t) => trendRow(t))}</ul></div>`)}
      <p class="note" style="margin:0 4px 16px">▲ besser / ▼ schlechter im Vergleich zum vorigen Test (Änderungen unter 1 % = gleich). „berechnet“ = von der App aus deinen Eingaben ermittelt.</p>`}
    ${recent.length ? html`<div class="card"><h2>Letzte Tests</h2><ul class="list">${recent.map((t) => html`<li><a class="list-item" href="#/training/tests/${t.id}"><div class="li-main"><div class="li-title">${PROTOCOLS[t.protocol].label}</div><div class="li-sub">${formatDate(t.date)}${contextLabel(t) ? ` · ${contextLabel(t)}` : ''} · ${Object.keys(t.values || {}).length} Werte</div></div><span class="chev">${icon('chevron')}</span></a></li>`)}</ul></div>` : ''}`}
  `);
}

function trendRow(t) {
  const v = t.verdict ? VERDICT[t.verdict] : null;
  const unit = TIME_PARAMS.has(t.param) && t.latest.value >= 60 ? '' : t.unit;
  return html`<li><details class="trend-row"><summary>
      <div class="li-main"><div class="li-title" style="white-space:normal">${t.label}</div>
        <div class="li-sub" style="white-space:normal">${t.context ? `${t.context} · ` : ''}${formatDate(t.latest.date)}${t.points.length > 1 ? ` · ${t.points.length} Tests` : ''}${t.latest.computed ? ' · berechnet' : ''}${t.isBest ? ' · Bestwert' : ''}</div></div>
      <div class="trend-val"><b>${show(t.param, t.latest.value)}</b><small>${unit}</small>
        ${v ? html`<span class="badge ${v[1]}">${v[2]} ${v[0]}${isNum(t.changePct) && t.verdict !== 'same' ? ` ${t.changePct > 0 ? '+' : '−'}${fmt(Math.abs(t.changePct), 1)} %` : ''}</span>` : ''}</div>
    </summary>
    <div class="trend-body">
      <p class="muted small">${PARAMETERS[t.param].description}</p>
      ${t.points.length > 1 ? chart({ type: 'line', series: [{ name: t.label, points: t.points.map((p) => ({ x: toDate(p.date), y: p.value })) }], yUnit: t.unit, yFormat: (y) => show(t.param, y), height: 140, ariaLabel: `${t.label} Verlauf` }) : ''}
      <ul class="note-list">${t.points.slice().reverse().map((p) => html`<li><a href="#/training/tests/${p.testId}">${formatDate(p.date)}</a>: ${show(t.param, p.value)} ${unit}</li>`)}</ul>
      ${t.better ? html`<p class="note">${t.better === 'higher' ? 'Höher ist besser.' : 'Niedriger ist besser.'}${isNum(t.best) ? ` Bestwert: ${show(t.param, t.best)} ${unit}` : ''}</p>` : ''}
    </div></details></li>`;
}

export function renderTestEditor(view, { repo, params }) {
  const data = repo.snapshot();
  const list = validDiagnostics(data.settings?.diagnostics);
  const existing = params.id ? list.find((t) => t.id === params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Test', { back: '#/training/tests' })}<div class="card">${emptyState('Dieser Test existiert nicht mehr.')}</div>`); return; }
  const pid = existing?.protocol || params.query.p;
  const p = PROTOCOLS[pid];
  if (!p) { location.hash = '#/training/tests'; return; }
  const inp = existing?.inputs || {};
  const val = (k) => (inp[k] === undefined || inp[k] === null ? '' : inp[k]);
  const numStr = (k, fd) => {
    const v = val(k); if (v === '') return '';
    if (Array.isArray(v)) return v.map((x) => (fd?.times ? fmtSwimTime(x) : String(x).replace('.', ','))).join('; ');
    return fd?.time ? fmtSwimTime(v) : String(v).replace('.', ',');
  };
  const doneBefore = list.some((t) => t.protocol === pid);
  const ctxField = (c) => {
    if (c.kind === 'lift') return select({ label: c.label, name: c.key, value: val(c.key) || 'squat', options: LIFT_OPTIONS });
    if (c.kind === 'choice') return select({ label: c.label, name: c.key, value: String(val(c.key) || c.options[0][0]), options: c.options });
    if (c.kind === 'text') return input({ label: c.label, name: c.key, value: val(c.key), inputmode: 'decimal' });
    return input({ label: c.label, name: c.key, value: numStr(c.key), type: 'decimal' });
  };
  view.innerHTML = String(html`
    ${topbar(p.label, { back: backTo(params, '#/training/tests') })}
    ${demoBanner(repo)}
    <form class="card form" id="t-form" novalidate>
      <p class="muted small" style="margin:0">${p.about}</p>
      ${p.howto ? html`<details class="howto"${!doneBefore && !existing ? raw(' open') : ''}><summary>So geht der Test</summary><ol class="steps small">${p.howto.map((h) => html`<li>${h}</li>`)}</ol></details>` : ''}
      ${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(existing?.date || new Date()), required: true })}
      ${p.context.map(ctxField)}
      ${p.steps ? textarea({ label: 'Stufen (eine pro Zeile)', name: 'steps', value: val('steps'), hint: 'Tempo oder Watt; Laktat; Puls – z. B. 1:24,0; 1,3; 141', rows: 6 }) : ''}
      ${p.fields.map((fd) => input({ label: fd.label, name: fd.key, value: numStr(fd.key, fd), type: fd.integer ? 'integer' : fd.time || fd.times || fd.numbers ? 'text' : 'decimal', hint: fd.hint ? fd.hint : fd.times ? 'mit ; trennen, z. B. 7,85; 7,92; 7,80' : fd.numbers ? 'mit ; trennen, z. B. 8,1; 11,4; 12,0' : fd.time ? 'z. B. 12,45 oder 1:05,20' : '', inputmode: fd.time || fd.times || fd.numbers ? 'decimal' : null }))}
      ${textarea({ label: 'Notiz', name: 'note', value: existing?.note || '', hint: 'z. B. Bedingungen, wer gemessen hat, Messgerät' })}
      <div id="t-preview"></div>
      <button class="btn primary" type="submit">${icon('check')}Speichern</button>
      ${existing ? html`<button class="btn danger" type="button" id="t-del">${icon('trash')}Test löschen</button>` : ''}
    </form>`);
  const form = view.querySelector('#t-form');

  const read = () => {
    const v = formValues(form);
    const date = readDate(v.date, '12:00');
    const inputs = {};
    for (const c of p.context) inputs[c.key] = c.kind === 'number' ? readNumber(v[c.key], { field: c.key, label: c.label, min: 0 }) : v[c.key];
    if (p.steps) inputs.steps = v.steps || '';
    for (const fd of p.fields) {
      if (fd.times) { inputs[fd.key] = readTimes(v[fd.key], { field: fd.key, label: fd.label }); continue; }
      if (fd.numbers) { inputs[fd.key] = readNumbers(v[fd.key], { field: fd.key, label: fd.label }); continue; }
      inputs[fd.key] = fd.time ? readTime(v[fd.key], { field: fd.key, label: fd.label }) : readNumber(v[fd.key], { field: fd.key, label: fd.label, integer: Boolean(fd.integer), min: 0 });
    }
    const bw = bodyWeightAt(data, date);
    const ev = evaluateTest(pid, inputs, { bodyWeight: bw });
    return { date, inputs, ev, note: (v.note || '').trim() };
  };
  const preview = () => {
    const box = view.querySelector('#t-preview');
    try {
      const { ev, inputs } = read();
      const comp = ev.computed;
      const stepsN = p.steps ? parseSteps(inputs.steps || '', inputs.mode).length : 0;
      box.innerHTML = String(comp.length || stepsN ? html`<div class="banner-strip">${icon('sparkle')}<div class="grow"><strong>Berechnet</strong>
        ${p.steps ? html`<p class="small muted">${stepsN} Stufen erkannt${stepsN && !comp.some((k) => /lt\d/.test(k)) ? ' – Schwelle noch nicht erreicht/zu wenige Stufen' : ''}</p>` : ''}
        <p class="small">${comp.map((k) => `${PARAMETERS[k].label}: ${show(k, ev.values[k])} ${TIME_PARAMS.has(k) && ev.values[k] >= 60 ? '' : PARAMETERS[k].unit}`).join(' · ')}</p></div></div>` : '');
    } catch { box.innerHTML = ''; }
  };
  form.addEventListener('input', preview);
  preview();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { date, inputs, ev, note } = read();
      if (!Object.keys(ev.values).length) fail(p.steps ? 'Bitte mindestens zwei Stufen eintragen (Tempo/Watt; Laktat; Puls).' : 'Bitte mindestens einen Wert eintragen.', p.steps ? 'steps' : p.fields[0]?.key);
      const entry = { id: existing?.id || uuid(), date: iso(date), protocol: pid, inputs, values: ev.values, computed: ev.computed, context: contextLabel({ protocol: pid, inputs }), note, createdAt: existing?.createdAt || iso(new Date()), updatedAt: iso(new Date()) };
      const all = (Array.isArray(repo.setting('diagnostics')) ? repo.setting('diagnostics') : []).filter((t) => t.id !== entry.id);
      await repo.saveSetting('diagnostics', [...all, entry]);
      if (pid === 'cssSwim' && isNum(entry.values.css)) {
        const cur = repo.setting('cssTest');
        if (!cur?.date || toDate(cur.date) <= date) await repo.saveSetting('cssTest', { t200: entry.values.time200, t400: entry.values.time400, date: entry.date, fromTest: entry.id });
      }
      const trends = diagnosticTrends([...all, entry]).filter((t) => t.latest.testId === entry.id && t.verdict);
      const b = trends.filter((t) => t.verdict === 'better').length; const w = trends.filter((t) => t.verdict === 'worse').length;
      toast(trends.length ? `Gespeichert: ${b} besser, ${w} schlechter als beim letzten Mal.` : 'Test gespeichert.');
      location.hash = '#/training/tests';
    } catch (err) { showError(form, err); }
  });
  view.querySelector('#t-del')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Test löschen?', body: 'Der Test wird dauerhaft aus dem lokalen Speicher entfernt.', confirmLabel: 'Löschen', danger: true });
    if (!ok) return;
    await repo.saveSetting('diagnostics', (repo.setting('diagnostics') || []).filter((t) => t.id !== existing.id));
    toast('Test gelöscht.'); location.hash = '#/training/tests';
  });
  return { keep: true };
}
