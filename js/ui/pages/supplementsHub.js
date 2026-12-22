// Supplemente: Nachschlagewerk mit Quellen und eigenes Einnahme-Tagebuch.
// Verbotene Substanzen stehen nur zur Information drin: ohne Dosierung, ohne Wirkspiegel
// und ohne Eintragen-Knopf.
import { html, icon, topbar, toast, metric, emptyState, segmented } from '../dom.js';
import { input, select, textarea, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { chart } from '../charts.js';
import { fmt, isNum } from '../../core/util.js';
import { toDateInput, iso, dayKey, fromDayKey, formatWeekdayDate, formatTime, toDate, addDays } from '../../core/dates.js';
import { SUBSTANCES, CATEGORIES, substanceById, isBanned, canLog, DOPING_LABELS, EVIDENCE_LABELS, CONTAMINATION_LABELS, UNITS, unitOf, bestEvidence, pkText } from '../../core/supplements/catalog.js';
import { searchSubstances, filterSubstances } from '../../core/supplements/search.js';
import { sourceList } from '../../core/supplements/sources.js';
import { hasCurve, dayCurve, remainingPercent } from '../../core/supplements/kinetics.js';
import { intakesOfDay, takenSubstanceIds, intakeSummary, inReferenceUnit } from '../../core/supplements/analysis.js';
import { bindDelete, demoBanner, backTo } from './shared.js';
import { FOOD_TABS } from './nutrition.js';

// Eine Menge, die sich nicht in die Referenzeinheit des Stoffs umrechnen lässt (z. B. „1 Stück“
// bei einem Stoff, der in mg geführt wird), kann in Summen und Kurven nicht mitgerechnet werden.
// Der Eintrag bleibt erhalten – aber er wird als solcher gekennzeichnet, statt still zu fehlen.
const uncounted = (x) => inReferenceUnit(x.substanceId, Number(x.amount), x.unit) === null;

const LIST_PAGE = 15;
const v0 = (x) => (isNum(x) ? String(x).replace('.', ',') : '');
const dopingBadge = (s) => {
  const st = s.doping?.status || 'erlaubt';
  const cls = st === 'erlaubt' ? 'good' : st === 'grenzwert' ? 'warn' : 'crit';
  return html`<span class="badge ${cls}">${DOPING_LABELS[st] || st}</span>`;
};

/** Übersicht: Suche, Filter, Tagebuch des Tages. */
export function renderSupplements(view, { repo, params }) {
  const data = repo.snapshot();
  const intakes = data.supplementIntakes || [];
  const q = params.query.q || '';
  const category = params.query.cat || '';
  const day = params.query.day || dayKey(new Date());
  const takenIds = takenSubstanceIds(intakes);
  const onlyTaken = params.query.only === 'taken';
  const rows = filterSubstances(searchSubstances(q), { category, onlyTaken, takenIds });
  const list = rows.map((x) => x.s);
  const viaOf = new Map(rows.filter((x) => x.via).map((x) => [x.s.id, x.via]));
  const today = intakesOfDay(intakes, day).map((x) => ({ x, s: substanceById(x.substanceId) }));
  const isToday = day === dayKey(new Date());
  // Der ganze Katalog auf einmal war fuenf Bildschirme Liste; es wird seitenweise nachgeladen.
  const limit = Math.max(LIST_PAGE, Number(params.query.limit) || LIST_PAGE);
  const shown = list.slice(0, limit);
  const link = (over) => {
    const p = { q, cat: category, only: onlyTaken ? 'taken' : '', day: isToday ? '' : day, ...over };
    const qs = Object.entries(p).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    return `#/supplements${qs ? `?${qs}` : ''}`;
  };

  view.innerHTML = String(html`
    ${topbar('Supplemente', { actions: html`<a class="btn small" href="#/supplements/intake/new?day=${day}">${icon('plus')}Einnahme</a>` })}
    ${demoBanner(repo)}
    ${segmented(FOOD_TABS, '#/supplements')}

    <div class="card">
      <div class="row-between"><a class="icon-btn" href="${link({ day: dayKey(addDays(fromDayKey(day), -1)) })}" aria-label="Vorheriger Tag">${icon('back')}</a><h2 style="margin:0">${isToday ? 'Heute genommen' : formatWeekdayDate(fromDayKey(day))}</h2>${isToday ? html`<span style="width:40px"></span>` : html`<a class="icon-btn" href="${link({ day: dayKey(addDays(fromDayKey(day), 1)) })}" aria-label="Nächster Tag">${icon('chevron')}</a>`}</div>
      ${today.length ? html`<ul class="list" style="margin-top:12px">${today.map(({ x, s }) => html`<li><a class="list-item" href="#/supplements/intake/${x.id}?back=${encodeURIComponent(link({}))}"><div class="li-main"><div class="li-title">${s?.name || x.substanceId}</div><div class="li-sub">${formatTime(x.takenAt)} Uhr${x.note ? ` · ${x.note}` : ''}${isNum(x.kcal) ? ` · ${fmt(x.kcal)} kcal` : ''}${uncounted(x) ? ' · zählt nicht in die Summen' : ''}</div></div><div class="li-value">${v0(x.amount)} ${x.unit}</div></a></li>`)}</ul>`
        : html`<p class="muted small" style="margin-top:12px">Für diesen Tag ist nichts eingetragen. Ein leerer Tag heißt „nicht erfasst“, nicht „nichts genommen“.</p>`}
    </div>

    <div class="card">
      <h2>Nachschlagen</h2>
      <form class="form" id="sup-search" novalidate>
        ${input({ label: 'Suche', name: 'q', value: q, optional: false, placeholder: 'Name, Zweitname oder Wirkstoff', hint: 'Findet auch Zweitnamen und verzeiht Tippfehler, z. B. „Bisglycinat“ oder „Backpulver“.' })}
        ${select({ label: 'Bereich', name: 'cat', value: category, options: [['', 'alle Bereiche'], ...Object.entries(CATEGORIES)] })}
        <label class="check"><input type="checkbox" name="only" ${onlyTaken ? 'checked' : ''}> <span>nur, was ich schon eingetragen habe</span></label>
      </form>
      <p class="tiny muted">${list.length > shown.length ? `${shown.length} von ${list.length} Treffern` : `${list.length} von ${SUBSTANCES.length} Einträgen`}. Jede Zahl steht mit Quelle im Eintrag.</p>
      ${list.length ? html`<ul class="list">${shown.map((s) => html`<li><a class="list-item" href="#/supplements/s/${s.id}"><div class="li-main"><div class="li-title">${s.name} ${isBanned(s) ? html`<span class="badge crit">verboten</span>` : ''}</div><div class="li-sub">${CATEGORIES[s.category]}${bestEvidence(s) ? ` · ${EVIDENCE_LABELS[bestEvidence(s)]}` : ''}${viaOf.get(s.id) ? ` · gefunden über „${viaOf.get(s.id)}“` : ''}</div></div><div class="li-value">${icon('chevron')}</div></a></li>`)}</ul>`
        : emptyState('Dazu ist nichts hinterlegt. Vielleicht anders geschrieben oder noch nicht im Katalog.')}
      ${list.length > shown.length ? html`<a class="btn" style="width:100%;margin-top:12px" href="${link({ limit: String(limit + LIST_PAGE) })}">Weitere ${Math.min(LIST_PAGE, list.length - shown.length)} anzeigen</a>` : ''}
    </div>

    ${suppSummaryCard(intakes)}

    <p class="note">Dieser Bereich ist ein Nachschlagewerk und ein Tagebuch, keine Empfehlung und keine ärztliche Beratung. Verbotene Substanzen stehen nur zur Information drin, ohne Dosierung und ohne Eintragmöglichkeit.</p>`);

  const form = view.querySelector('#sup-search');
  let timer = null;
  const apply = () => { location.hash = link({ q: form.q.value.trim(), cat: form.cat.value, only: form.only.checked ? 'taken' : '' }); };
  form.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 350); });
  form.cat.addEventListener('change', apply);
  form.only.addEventListener('change', apply);
  form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
}

function suppSummaryCard(intakes) {
  const rows = intakeSummary(intakes, { days: 30 });
  if (!rows.length) return '';
  return html`<div class="card"><h2>Letzte 30 Tage</h2>
    <table class="micro-table"><thead><tr><th>Substanz</th><th class="num">Tage</th><th class="num">Ø je Einnahmetag</th></tr></thead>
      <tbody>${rows.map((x) => html`<tr><td><a href="#/supplements/s/${x.id}">${x.name}</a></td><td class="num">${x.daysTaken} von 30</td><td class="num">${fmt(x.perTakenDay, x.perTakenDay % 1 ? 1 : 0)} ${x.unit}</td></tr>`)}</tbody></table>
    <p class="note">Nur aus eigenen Einträgen. Diese Zahlen stehen auch im KI-Bericht.</p></div>`;
}

/** Einzelner Eintrag: Wirkung, Quellen, Wirkspiegel, Dosierung – je nach Status. */
export function renderSubstance(view, { repo, params }) {
  const s = substanceById(params.id);
  if (!s) { view.innerHTML = String(html`${topbar('Unbekannt', { back: '#/supplements' })}${emptyState('Diesen Eintrag gibt es nicht.')}`); return; }
  const data = repo.snapshot();
  const intakes = (data.supplementIntakes || []).filter((x) => x.substanceId === s.id).sort((a, b) => toDate(b.takenAt) - toDate(a.takenAt));
  const banned = isBanned(s);
  const pk = { halfLife: pkText(s.pk?.halfLife), tmax: pkText(s.pk?.tmax), duration: pkText(s.pk?.duration) };
  const srcLine = (src) => (src ? html`<span class="tiny muted"> Quelle: ${sourceList([src]).map((x) => (x.url ? html`<a href="${x.url}" target="_blank" rel="noopener">${x.label}</a>` : x.label))}</span>` : '');
  const day = new Date();
  const curve = !banned && hasCurve(s) ? dayCurve(intakes, s, day) : null;
  const last = intakes[0] ? toDate(intakes[0].takenAt) : null;
  const sinceH = last ? (Date.now() - last.getTime()) / 3_600_000 : null;
  const rest = !banned && hasCurve(s) && sinceH !== null && sinceH >= 0 && sinceH <= 96 ? remainingPercent(s, sinceH) : null;

  view.innerHTML = String(html`
    ${topbar(s.name, { back: backTo(params, '#/supplements'), actions: canLog(s) ? html`<a class="btn small" href="#/supplements/intake/new?substance=${s.id}">${icon('plus')}Einnahme</a>` : '' })}

    <div class="card">
      <div class="badge-row">${dopingBadge(s)}<span class="badge">${CATEGORIES[s.category]}</span>${bestEvidence(s) ? html`<span class="badge">${bestEvidence(s)} · ${EVIDENCE_LABELS[bestEvidence(s)]}</span>` : ''}${s.contamination ? html`<span class="badge ${s.contamination === 'gering' ? 'good' : 'warn'}">${CONTAMINATION_LABELS[s.contamination]}</span>` : ''}</div>
      ${s.aliases?.length ? html`<p class="tiny muted">Auch: ${s.aliases.join(', ')}</p>` : ''}
      <p>${s.mechanism}</p>
      ${banned ? html`<p class="banner-strip warn small">${icon('alert')}<span>${s.doping?.note || 'Diese Substanz steht auf der Verbotsliste.'} Deshalb stehen hier bewusst keine Dosierungen, keine Halbwertszeiten und keine Nachweiszeiten – und sie lässt sich nicht ins Tagebuch eintragen.</span></p>` : ''}
    </div>

    <div class="card"><h2>Was belegt ist</h2>
      <ul class="note-list">${(s.effects || []).map((e) => html`<li>${e.text} <span class="badge">${e.evidence} · ${EVIDENCE_LABELS[e.evidence]}</span></li>`)}</ul>
      ${s.doping?.wadaClass ? html`<p class="small"><strong>WADA-Klasse:</strong> ${s.doping.wadaClass}</p>` : ''}
    </div>

    ${banned ? '' : html`<div class="card"><h2>Zeitlicher Verlauf</h2>
      <div class="metrics">${metric('Halbwertszeit', pk.halfLife.text)}${metric('Wirkungsgipfel', pk.tmax.text)}${metric('Wirkdauer', pk.duration.text)}</div>
      ${['halfLife', 'tmax', 'duration'].map((k) => (pk[k].note ? html`<p class="tiny muted">${pk[k].note}${srcLine(pk[k].src)}</p>` : ''))}
      ${hasCurve(s) ? html`
        ${isNum(rest) ? html`<p class="small">Seit der letzten Einnahme sind ${fmt(sinceH, 1)} Stunden vergangen: geschätzt noch <strong>${fmt(rest)} %</strong> des Höchstwerts dieser Einnahme.</p>` : ''}
        ${curve ? chart({ type: 'line', height: 180, xFormat: (x) => `${String(new Date(x).getHours()).padStart(2, '0')}:${String(new Date(x).getMinutes()).padStart(2, '0')} Uhr`, series: [{ name: 'geschätzter Wirkspiegel (% vom Tageshöchstwert)', points: curve.map((p) => ({ x: p.t, y: Math.round(p.v) })) }], ariaLabel: `Geschätzter Verlauf von ${s.name} heute` })
          : html`<p class="muted small">Sobald eine Einnahme eingetragen ist, wird hier der geschätzte Verlauf über den Tag gezeichnet.</p>`}
        <p class="note">Die Kurve ist eine grobe Schätzung aus Halbwertszeit und Wirkungsgipfel, keine Messung des Blutspiegels. Der Abbau schwankt zwischen Menschen stark.</p>`
        : html`<p class="muted small">Für ${s.name} gibt es keine belegte Halbwertszeit und keinen belegten Wirkungsgipfel. Deshalb wird bewusst keine Kurve gezeichnet.</p>`}
    </div>`}

    ${banned || !s.dosing ? '' : html`<div class="card"><h2>Dosierung in Studien</h2><p>${s.dosing.text}${srcLine(s.dosing.src)}</p><p class="note">Das ist die in Studien verwendete Menge, keine Empfehlung für dich.</p></div>`}

    <div class="card"><h2>Nebenwirkungen und Wechselwirkungen</h2>
      <p>${s.sideEffects || 'Keine Angaben hinterlegt.'}</p>
      ${s.interactions ? html`<p class="small"><strong>Wechselwirkungen:</strong> ${s.interactions}</p>` : ''}
    </div>

    ${s.explain ? html`<div class="card"><details><summary>Ausführlich erklärt</summary>${s.explain.split('\n\n').map((p) => html`<p>${p}</p>`)}</details></div>` : ''}

    <div class="card"><h2>Quellen</h2>
      <ul class="note-list">${sourceList(s.sources || []).map((x) => html`<li>${x.url ? html`<a href="${x.url}" target="_blank" rel="noopener">${x.label}</a>` : x.label}${x.pmid ? html` <span class="tiny muted">PubMed ${x.pmid}</span>` : ''}</li>`)}</ul>
      <p class="note">Angaben aus Fachliteratur, überwiegend über PubMed geprüft. Wo nichts gemessen wurde, steht „nicht untersucht“ statt einer Zahl.</p>
    </div>

    ${canLog(s) ? html`<div class="card"><div class="card-head"><h2>Meine Einträge</h2><a class="btn small" href="#/supplements/intake/new?substance=${s.id}">${icon('plus')}Einnahme</a></div>
      ${intakes.length ? html`<ul class="list">${intakes.slice(0, 30).map((x) => html`<li><a class="list-item" href="#/supplements/intake/${x.id}?back=${encodeURIComponent(`#/supplements/s/${s.id}`)}"><div class="li-main"><div class="li-title">${formatWeekdayDate(x.takenAt)}</div><div class="li-sub">${formatTime(x.takenAt)} Uhr${x.note ? ` · ${x.note}` : ''}${uncounted(x) ? ' · zählt nicht in die Summen' : ''}</div></div><div class="li-value">${v0(x.amount)} ${x.unit}</div></a></li>`)}</ul>`
        : html`<p class="muted small">Noch nichts eingetragen.</p>`}
    </div>` : ''}`);
}

/** Einnahme eintragen oder ändern. */
export function renderIntakeEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('supplementIntakes', params.id) : null;
  const preset = params.query.substance || existing?.substanceId || '';
  const s = substanceById(preset);
  const day = params.query.day ? fromDayKey(params.query.day) : new Date();
  const when = existing ? toDate(existing.takenAt) : day;
  const back = backTo(params, s ? `#/supplements/s/${s.id}` : '#/supplements');
  const unit = existing?.unit || (s ? unitOf(s.id) : 'mg');

  view.innerHTML = String(html`
    ${topbar(existing ? 'Einnahme ändern' : 'Einnahme eintragen', { back })}
    <form class="card form" id="in-form" novalidate>
      <div class="field" id="sub-pick">
        ${input({ label: 'Stoff suchen', name: 'subq', value: '', optional: false, placeholder: 'Name, Zweitname oder Wirkstoff', hint: 'Zum Beispiel „Bisglycinat“, „Backpulver“ oder „Rote Beete“. Tippfehler sind erlaubt.' })}
        <input type="hidden" name="substanceId" value="${preset}">
        <div class="pick-current" id="sub-current"></div>
        <ul class="list pick-list" id="sub-list"></ul>
      </div>
      <div class="field-row">${input({ label: 'Tag', name: 'date', type: 'date', value: toDateInput(when), required: true })}${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`, required: true })}</div>
      <div class="field-row">${input({ label: 'Menge', name: 'amount', type: 'decimal', value: v0(existing?.amount), required: true })}${select({ label: 'Einheit', name: 'unit', value: unit, options: UNITS.map((u) => [u, u]) })}</div>
      <details><summary>Nährwerte (nur bei Pulvern und Riegeln nötig)</summary>
        <div class="field-row">${input({ label: 'Kalorien (kcal)', name: 'kcal', type: 'integer', value: v0(existing?.kcal) })}${input({ label: 'Eiweiß (g)', name: 'proteinGrams', type: 'decimal', value: v0(existing?.proteinGrams) })}</div>
        <div class="field-row">${input({ label: 'Kohlenhydrate (g)', name: 'carbohydrateGrams', type: 'decimal', value: v0(existing?.carbohydrateGrams) })}${input({ label: 'Fett (g)', name: 'fatGrams', type: 'decimal', value: v0(existing?.fatGrams) })}</div>
        <p class="tiny muted">Wird in die Tagessumme der Ernährung gerechnet und dort als Supplement ausgewiesen.</p>
      </details>
      ${textarea({ label: 'Notiz', name: 'note', value: existing?.note || '', rows: 2, hint: 'Marke, Charge, warum, wie vertragen.' })}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>
        ${existing ? html`<button class="btn danger" type="button" id="in-del">${icon('trash')}Löschen</button>` : ''}</div>
    </form>
    <p class="note">Nur Substanzen, die nicht auf der Verbotsliste stehen, lassen sich eintragen.</p>`);

  const form = view.querySelector('#in-form');
  const unitSel = form.unit;
  const listEl = view.querySelector('#sub-list');
  const currentEl = view.querySelector('#sub-current');
  const loggable = SUBSTANCES.filter(canLog);

  // Auswahl per Suche: dieselbe Logik wie im Lexikon, damit Zweitnamen und Tippfehler
  // auch hier funktionieren. Das versteckte Feld hält die tatsächlich gewählte Substanz.
  function paint(query) {
    const chosen = substanceById(form.substanceId.value);
    currentEl.innerHTML = String(chosen
      ? html`Gewählt: <strong>${chosen.name}</strong> <span class="tiny muted">${CATEGORIES[chosen.category]}</span>`
      : html`<span class="muted">Noch nichts gewählt.</span>`);
    const rows = searchSubstances(query, loggable);
    const show = query.trim() ? rows.slice(0, 12) : rows.slice(0, 8);
    listEl.innerHTML = String(html`${show.map(({ s: x, via }) => html`<li><button type="button" class="list-item" data-pick="${x.id}" aria-pressed="${x.id === form.substanceId.value}"><div class="li-main"><div class="li-title">${x.name}</div><div class="li-sub">${CATEGORIES[x.category]}${via ? ` · gefunden über „${via}“` : ''}</div></div><div class="li-value">${unitOf(x.id)}</div></button></li>`)}
      ${!show.length ? html`<li class="muted small" style="padding:12px">Nichts gefunden. Vielleicht anders geschrieben – oder der Stoff steht auf der Verbotsliste und lässt sich nicht eintragen.</li>` : ''}
      ${!query.trim() && rows.length > show.length ? html`<li class="tiny muted" style="padding:8px 12px">… und ${rows.length - show.length} weitere. Tippe oben einen Namen ein.</li>` : ''}`);
  }
  paint('');
  form.subq.addEventListener('input', () => paint(form.subq.value));
  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick]');
    if (!btn) return;
    form.substanceId.value = btn.dataset.pick;
    if (!existing) unitSel.value = unitOf(form.substanceId.value);
    paint(form.subq.value);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      if (!substanceById(v.substanceId)) fail('Bitte oben einen Stoff suchen und antippen.', 'subq');
      const at = readDate(v.date, v.time || '12:00');
      const rec = {
        id: existing?.id,
        substanceId: v.substanceId,
        takenAt: iso(at),
        amount: readNumber(v.amount, { field: 'amount', label: 'Menge', required: true, min: 0.01, max: 100000 }),
        unit: v.unit,
        origin: 'manual',
        note: (v.note || '').trim() || null,
        kcal: readNumber(v.kcal, { field: 'kcal', label: 'Kalorien', integer: true, min: 0, max: 5000 }),
        proteinGrams: readNumber(v.proteinGrams, { field: 'proteinGrams', label: 'Eiweiß', min: 0, max: 5000 }),
        carbohydrateGrams: readNumber(v.carbohydrateGrams, { field: 'carbohydrateGrams', label: 'Kohlenhydrate', min: 0, max: 5000 }),
        fatGrams: readNumber(v.fatGrams, { field: 'fatGrams', label: 'Fett', min: 0, max: 5000 })
      };
      await repo.save('supplementIntakes', rec);
      toast(`${substanceById(rec.substanceId)?.name || 'Einnahme'} gespeichert.`);
      location.hash = back;
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#in-del', { repo, collection: 'supplementIntakes', id: existing?.id, what: 'Einnahme', back });
  return { keep: true };
}
