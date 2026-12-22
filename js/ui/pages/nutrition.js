// Nutrition: daily log vs. approved targets, energy balance (only with real expenditure data), meals, target proposals (approval required).
import { html, icon, topbar, toast, metric, emptyState, noteList, confirmDialog, segmented } from '../dom.js';
import { input, select, textarea, formValues, showError, readNumber, readDate, fail } from '../forms.js';
import { chart, progress } from '../charts.js';
import { fmt, isNum, localeCompare } from '../../core/util.js';
import { toDateInput, iso, formatDate, formatWeekdayDate, formatTime, lastDays, toDate, dayKey, fromDayKey, addDays } from '../../core/dates.js';
import { MEAL_TYPES, ORIGIN_LABELS } from '../../core/model.js';
import { nutritionInsights, proposeNutritionTargets, microSummary, microDigits } from '../../core/analytics/nutrition.js';
import { MICROS } from '../../core/import/health.js';
import { bindDelete, demoBanner, backTo } from './shared.js';

/** Die beiden Bereiche des Reiters „Ernährung“. */
export const FOOD_TABS = [['#/nutrition', 'Essen'], ['#/supplements', 'Supplemente']];

export function renderNutrition(view, { repo, params }) {
  const data = repo.snapshot();
  const day = params.query.day || dayKey(new Date());
  const target = data.targets?.approvedByUser ? data.targets : null;
  const meals = data.meals.filter((m) => dayKey(m.date) === day).sort((a, b) => toDate(a.date) - toDate(b.date));
  const tot = (k) => meals.reduce((a, m) => a + (m[k] || 0), 0);
  const r14 = lastDays(14);
  const ins = nutritionInsights(data.meals, data.measurements, target, r14, data.supplementIntakes || []);
  const proposal = proposeNutritionTargets(data);
  const prevDay = dayKey(addDays(fromDayKey(day), -1));
  const nextDay = dayKey(addDays(fromDayKey(day), 1));
  const isToday = day === dayKey(new Date());
  const logged = ins.days.filter((d) => isNum(d.intakeCalories));
  const balance = ins.days.filter((d) => isNum(d.energyBalanceCalories));
  const dayMicros = {};
  for (const m of meals) for (const [k, v] of Object.entries(m.micros || {})) if (isNum(v)) dayMicros[k] = (dayMicros[k] || 0) + v;
  const dayMicroRows = MICROS.filter(([k]) => isNum(dayMicros[k]));
  const m7 = microSummary(data.meals, lastDays(7));
  const m28 = new Map(microSummary(data.meals, lastDays(28)).map((x) => [x.key, x]));

  view.innerHTML = String(html`
    ${topbar('Ernährung', { actions: html`<a class="btn small" href="#/nutrition/meal/new?day=${day}">${icon('plus')}Mahlzeit</a>` })}
    ${demoBanner(repo)}
    ${segmented(FOOD_TABS, '#/nutrition')}
    <div class="card">
      <div class="row-between"><a class="icon-btn" href="#/nutrition?day=${prevDay}" aria-label="Vorheriger Tag">${icon('back')}</a><h2 style="margin:0">${isToday ? 'Heute' : formatWeekdayDate(fromDayKey(day))}</h2>${isToday ? html`<span style="width:40px"></span>` : html`<a class="icon-btn" href="#/nutrition?day=${nextDay}" aria-label="Nächster Tag">${icon('chevron')}</a>`}</div>
      ${meals.length ? html`
        <div class="stack" style="margin-top:12px">
          ${target ? html`
            ${progress('Kalorien', `${fmt(tot('calories'))} / ${fmt(target.calories)} kcal`, (tot('calories') / target.calories) * 100)}
            ${progress('Protein', `${fmt(tot('proteinGrams'))} / ${fmt(target.proteinGrams)} g`, (tot('proteinGrams') / target.proteinGrams) * 100)}
            ${progress('Kohlenhydrate', `${fmt(tot('carbohydrateGrams'))} / ${fmt(target.carbohydrateGrams)} g`, (tot('carbohydrateGrams') / target.carbohydrateGrams) * 100)}
            ${progress('Fett', `${fmt(tot('fatGrams'))} / ${fmt(target.fatGrams)} g`, (tot('fatGrams') / target.fatGrams) * 100)}`
          : html`<div class="metrics">${metric('Kalorien', fmt(tot('calories')), { unit: 'kcal' })}${metric('Protein', fmt(tot('proteinGrams')), { unit: 'g' })}${metric('Kohlenhydrate', fmt(tot('carbohydrateGrams')), { unit: 'g' })}${metric('Fett', fmt(tot('fatGrams')), { unit: 'g' })}</div>`}
        </div>
        <ul class="list" style="margin-top:8px">${meals.map((m) => html`<li><a class="list-item" href="#/nutrition/meal/${m.id}"><div class="li-main"><div class="li-title">${m.name}</div><div class="li-sub">${m.mealType} · ${formatTime(m.date)} · P ${fmt(m.proteinGrams)} g · KH ${fmt(m.carbohydrateGrams)} g · F ${fmt(m.fatGrams)} g</div></div><div class="li-value">${fmt(m.calories)} kcal</div></a></li>`)}</ul>`
      : html`<p class="muted small" style="margin-top:12px">Noch nichts eingetragen. Am einfachsten abends die Tagessumme aus YAZIO übernehmen (kcal, Eiweiß, KH, Fett). Ein leerer Tag gilt nicht als 0 kcal, sondern als „nicht erfasst“.</p>`}
      ${dayMicroRows.length ? html`<details class="micro-day"><summary>Mikronährstoffe an diesem Tag (${dayMicroRows.length} Werte)</summary>
        <table class="micro-table"><tbody>${dayMicroRows.map(([k, label, unit]) => html`<tr><td>${label}</td><td class="num">${fmt(dayMicros[k], microDigits(dayMicros[k]))} ${unit}</td></tr>`)}</tbody></table></details>` : ''}
      <a class="btn ${meals.length ? '' : 'primary'} grow day-total-btn" style="margin-top:12px;width:100%" href="#/nutrition/day?day=${day}&back=${encodeURIComponent(`#/nutrition?day=${day}`)}">${icon(meals.some((x) => x.dayTotal) ? 'edit' : 'plus')}${meals.some((x) => x.dayTotal) ? 'Tagessumme ändern' : 'Tagessumme eintragen'}</a>
    </div>

    <div class="card"><div class="card-head"><h2>Mikronährstoffe · 7 Tage</h2><a class="btn small" href="#/profile/health?back=${encodeURIComponent('#/nutrition')}">Apple Health</a></div>
      ${m7.length ? html`<table class="micro-table"><thead><tr><th>Nährstoff</th><th class="num">Ø 7 Tage</th><th class="num">Ø 28 Tage</th></tr></thead><tbody>${m7.map((x) => html`<tr><td>${x.label}<div class="tiny muted">${x.days} von 7 Tagen</div></td><td class="num">${fmt(x.avg, microDigits(x.avg))} ${x.unit}</td><td class="num">${m28.has(x.key) ? `${fmt(m28.get(x.key).avg, microDigits(m28.get(x.key).avg))} ${x.unit}` : '–'}</td></tr>`)}</tbody></table>
        <p class="note">Ø pro Tag, nur über Tage mit Wert. Kommt automatisch aus Apple Health (z. B. Yazio) und steht jede Woche im Bericht. Richtwerte zum Vergleich sind noch nicht hinterlegt.</p>`
        : html`<p class="muted small">Noch keine Mikronährstoffe. Sie kommen automatisch aus Apple Health, sobald der Kurzbefehl eingerichtet ist (Eisen, Magnesium, Vitamin D, Zucker …).</p>`}
    </div>

    <div class="card"><div class="card-head"><h2>Ernährungsziel</h2><a class="btn small" href="#/nutrition/targets">${target ? 'Ändern' : 'Festlegen'}</a></div>
      ${target ? html`<div class="metrics">${metric('Kalorien', fmt(target.calories), { unit: 'kcal' })}${metric('Protein', fmt(target.proteinGrams), { unit: 'g' })}${metric('Kohlenhydrate', fmt(target.carbohydrateGrams), { unit: 'g' })}${metric('Fett', fmt(target.fatGrams), { unit: 'g' })}</div><p class="note">Von dir freigegeben am ${formatDate(target.updatedAt)}.</p>`
        : html`<p class="muted small">Noch kein freigegebenes Ziel. Ziele werden nie automatisch gesetzt.</p>`}
      ${proposal.available ? html`<div class="subcard" style="margin-top:12px"><div class="subcard-head">Vorschlag aus deinen Daten <span class="badge">nicht aktiv</span></div>
        <div class="metrics">${metric('Kalorien', fmt(proposal.calories), { unit: 'kcal' })}${metric('Protein', fmt(proposal.proteinGrams), { unit: 'g' })}${metric('Kohlenhydrate', fmt(proposal.carbohydrateGrams), { unit: 'g' })}${metric('Fett', fmt(proposal.fatGrams), { unit: 'g' })}</div>
        ${noteList(proposal.explanation)}
        <button class="btn small" id="apply-proposal" type="button" style="margin-top:12px">Vorschlag prüfen und übernehmen</button></div>`
      : html`<details><summary>Warum gibt es keinen automatischen Vorschlag?</summary>${noteList(proposal.reasons)}</details>`}
    </div>

    <div class="card"><h2>Letzte 14 Tage</h2>
      <div class="metrics">${metric('Protokollierte Tage', `${ins.loggedDays}/14`)}${metric('Ø Kalorien', fmt(ins.averageCalories), { unit: 'kcal', sub: 'nur erfasste Tage' })}${metric('Ø Protein', fmt(ins.averageProteinGrams), { unit: 'g' })}${metric('Ø Ballaststoffe', fmt(ins.averageFiberGrams), { unit: 'g' })}</div>
      ${chart({ type: 'bar', series: [{ name: 'Kalorienaufnahme', points: logged.map((d) => ({ x: d.day, y: d.intakeCalories, note: `${d.mealCount} Mahlzeiten` })) }], yUnit: 'kcal', xFormat: (d) => formatDate(d), refLines: target ? [{ y: target.calories, label: `Ziel ${fmt(target.calories)}` }] : [], ariaLabel: 'Kalorienaufnahme pro protokolliertem Tag', height: 180 })}
      ${balance.length ? html`<h3>Energiebilanz (Aufnahme − Verbrauch)</h3>
        ${chart({ type: 'bar', series: [{ name: 'Energiebilanz', slot: 2, points: balance.map((d) => ({ x: d.day, y: d.energyBalanceCalories, note: d.expenditureIsEstimate ? `Verbrauch geschätzt (${ORIGIN_LABELS[d.expenditureOrigin] || d.expenditureOrigin})` : 'Verbrauch gemessen' })) }], yUnit: 'kcal', xFormat: (d) => formatDate(d), ariaLabel: 'Tägliche Energiebilanz', height: 170 })}
        <p class="note">Bilanz nur an Tagen mit Mahlzeiten und Verbrauchswert der Quelle (${ins.balanceDays} Tage, Ø ${fmt(ins.averageBalance)} kcal). Verbrauchswerte von Wearables sind Schätzungen.</p>` : html`<p class="note">Keine Energiebilanz: dafür braucht es einen Verbrauchswert (z. B. WHOOP-Import) an protokollierten Tagen.</p>`}
      ${noteList(ins.notes)}
    </div>
  `);
  view.querySelector('#apply-proposal')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Vorschlag als Ziel übernehmen?', body: `${fmt(proposal.calories)} kcal · ${fmt(proposal.proteinGrams)} g Protein · ${fmt(proposal.carbohydrateGrams)} g Kohlenhydrate · ${fmt(proposal.fatGrams)} g Fett. Der Vorschlag ist eine heuristische Schätzung aus deinen protokollierten Daten und ersetzt keine Ernährungsberatung.`, confirmLabel: 'Freigeben' });
    if (!ok) return;
    await repo.saveSetting('targets', { calories: proposal.calories, proteinGrams: proposal.proteinGrams, carbohydrateGrams: proposal.carbohydrateGrams, fatGrams: proposal.fatGrams, updatedAt: iso(new Date()), approvedByUser: true, source: 'proposal' });
    toast('Ernährungsziel freigegeben.');
  });
}

export function renderMealEditor(view, { repo, params }) {
  const existing = params.id ? repo.get('meals', params.id) : null;
  if (params.id && !existing) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back: '#/nutrition' })}<div class="card">Mahlzeit nicht gefunden.</div>`); return; }
  const now = new Date();
  const day = params.query.day ? fromDayKey(params.query.day) : now;
  const base = new Date(day.getFullYear(), day.getMonth(), day.getDate(), now.getHours(), now.getMinutes());
  const guessType = now.getHours() < 10 ? 'Frühstück' : now.getHours() < 15 ? 'Mittagessen' : now.getHours() < 18 ? 'Snack' : 'Abendessen';
  const m = existing ? structuredClone(existing) : { id: null, date: iso(base), mealType: guessType, name: '', calories: null, proteinGrams: null, carbohydrateGrams: null, fatGrams: null, fiberGrams: null, origin: 'manual' };
  const recentNames = [...new Map(repo.data.meals.slice().sort((a, b) => toDate(b.date) - toDate(a.date)).map((x) => [x.name, x])).values()].slice(0, 30);
  const d = toDate(m.date);
  const v0 = (x) => (isNum(x) ? String(x).replace('.', ',') : '');
  view.innerHTML = String(html`
    ${topbar(existing ? m.name : 'Mahlzeit erfassen', { back: backTo(params, `#/nutrition?day=${dayKey(m.date)}`) })}
    <datalist id="meal-list">${recentNames.map((x) => html`<option value="${x.name}"></option>`)}</datalist>
    <form class="card form" id="meal-form" novalidate>
      ${input({ label: 'Name', name: 'name', value: m.name, required: true, list: 'meal-list', hint: 'Bekannte Mahlzeiten übernehmen ihre Nährwerte, wenn die Felder leer sind.' })}
      <div class="field-row">${select({ label: 'Mahlzeit', name: 'mealType', value: m.mealType, options: MEAL_TYPES.map((t) => [t, t]) })}${input({ label: 'Datum', name: 'date', type: 'date', value: toDateInput(m.date), required: true })}</div>
      ${input({ label: 'Uhrzeit', name: 'time', type: 'time', value: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, required: true })}
      <div class="field-row">${input({ label: 'Kalorien (kcal)', name: 'calories', value: v0(m.calories), type: 'integer', required: true })}${input({ label: 'Protein (g)', name: 'proteinGrams', value: v0(m.proteinGrams), type: 'decimal', required: true })}</div>
      <div class="field-row">${input({ label: 'Kohlenhydrate (g)', name: 'carbohydrateGrams', value: v0(m.carbohydrateGrams), type: 'decimal', required: true })}${input({ label: 'Fett (g)', name: 'fatGrams', value: v0(m.fatGrams), type: 'decimal', required: true })}</div>
      ${input({ label: 'Ballaststoffe (g)', name: 'fiberGrams', value: v0(m.fiberGrams), type: 'decimal' })}
      <p class="note" id="kcal-check"></p>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button>${existing ? html`<button class="btn danger" type="button" id="delete">${icon('trash')}Löschen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#meal-form');
  const check = () => {
    const n = (k) => Number(String(form[k].value).replace(',', '.'));
    const est = n('proteinGrams') * 4 + n('carbohydrateGrams') * 4 + n('fatGrams') * 9;
    const kcal = n('calories');
    const el = view.querySelector('#kcal-check');
    el.textContent = kcal > 0 && est > 0 && Math.abs(est - kcal) / kcal > 0.2 ? `Hinweis: Aus den Makros ergeben sich etwa ${fmt(est)} kcal – das weicht mehr als 20 % von ${fmt(kcal)} kcal ab. Bitte prüfen.` : '';
  };
  form.addEventListener('input', check);
  form.name.addEventListener('change', () => {
    const known = recentNames.find((x) => x.name === form.name.value);
    if (!known || form.calories.value) return;
    for (const k of ['calories', 'proteinGrams', 'carbohydrateGrams', 'fatGrams', 'fiberGrams']) form[k].value = v0(known[k]);
    check();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const rec = { ...m, id: m.id || undefined, name: v.name, mealType: v.mealType, date: iso(readDate(v.date, v.time)),
        calories: readNumber(v.calories, { field: 'calories', label: 'Kalorien', integer: true, required: true, min: 0 }),
        proteinGrams: readNumber(v.proteinGrams, { field: 'proteinGrams', label: 'Protein', required: true, min: 0 }),
        carbohydrateGrams: readNumber(v.carbohydrateGrams, { field: 'carbohydrateGrams', label: 'Kohlenhydrate', required: true, min: 0 }),
        fatGrams: readNumber(v.fatGrams, { field: 'fatGrams', label: 'Fett', required: true, min: 0 }),
        fiberGrams: readNumber(v.fiberGrams, { field: 'fiberGrams', label: 'Ballaststoffe', min: 0 }) };
      await repo.save('meals', rec);
      toast('Mahlzeit gespeichert.');
      location.hash = backTo(params, `#/nutrition?day=${dayKey(rec.date)}`);
    } catch (err) { showError(form, err); }
  });
  bindDelete(view, '#delete', { repo, collection: 'meals', id: m.id, what: 'Mahlzeit', back: '#/nutrition' });
  return { keep: true };
}

/** Daily total (e.g. read off YAZIO in the evening): one record per day, saved again = corrected. */
export function renderDayTotal(view, { repo, params }) {
  const day = params.query.day ? fromDayKey(params.query.day) : new Date();
  const key = dayKey(day);
  const id = `day-total-${key}`;
  const m = repo.get('meals', id) || { id, calories: null, proteinGrams: null, carbohydrateGrams: null, fatGrams: null, fiberGrams: null };
  const others = repo.data.meals.filter((x) => x.id !== id && dayKey(x.date) === key);
  const v0 = (x) => (isNum(x) ? String(x).replace('.', ',') : '');
  view.innerHTML = String(html`
    ${topbar('Tagessumme Ernährung', { back: backTo(params, '#/home') })}
    <form class="card form" id="dt-form" novalidate>
      <p class="muted small">Die Summe des ganzen Tages, z. B. abends aus YAZIO abgelesen. Erneut speichern korrigiert den Tag.</p>
      ${input({ label: 'Tag', name: 'date', type: 'date', value: toDateInput(day), required: true })}
      <div class="field-row">${input({ label: 'Kalorien (kcal)', name: 'calories', value: v0(m.calories), type: 'integer', required: true })}${input({ label: 'Eiweiß (g)', name: 'proteinGrams', value: v0(m.proteinGrams), type: 'decimal', required: true })}</div>
      <div class="field-row">${input({ label: 'Kohlenhydrate (g)', name: 'carbohydrateGrams', value: v0(m.carbohydrateGrams), type: 'decimal', required: true })}${input({ label: 'Fett (g)', name: 'fatGrams', value: v0(m.fatGrams), type: 'decimal', required: true })}</div>
      ${input({ label: 'Ballaststoffe (g)', name: 'fiberGrams', value: v0(m.fiberGrams), type: 'decimal' })}
      ${others.length ? html`<p class="banner-strip warn small">${icon('alert')}<span>An diesem Tag gibt es schon ${others.length} weitere${others.length === 1 ? 'n Eintrag' : ' Einträge'} (${others.map((x) => x.name).join(', ')}). Sonst zählt der Tag doppelt – ggf. dort löschen.</span></p>` : ''}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button></div>
    </form>`);
  const form = view.querySelector('#dt-form');
  // Früher sprang die Seite beim Datumswechsel sofort auf den anderen Tag und alles Eingetippte
  // war weg. Jetzt bleibt das Formular stehen; gespeichert wird auf das eingestellte Datum.
  // Nur wenn noch nichts eingetippt wurde, wird direkt zum anderen Tag gewechselt.
  form.date.addEventListener('change', () => {
    const typed = ['calories', 'proteinGrams', 'carbohydrateGrams', 'fatGrams', 'fiberGrams'].some((k) => form[k]?.value !== '');
    if (form.date.value && !typed) location.hash = `#/nutrition/day?day=${form.date.value}&back=${encodeURIComponent(params.query.back || '#/nutrition')}`;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const d = readDate(v.date, '21:00');
      // Den vorhandenen Datensatz mitnehmen: Ein Tageseintrag aus Apple Health kann Felder haben,
      // die dieses Formular gar nicht zeigt (z. B. einzelne Nährstoffe). Die gingen sonst beim
      // ersten Korrigieren von Hand verloren.
      const prev = repo.get('meals', `day-total-${dayKey(d)}`) || {};
      const rec = { ...prev, id: `day-total-${dayKey(d)}`, date: iso(d), mealType: 'Tagessumme', name: 'Tagessumme', origin: 'manual', dayTotal: true,
        calories: readNumber(v.calories, { field: 'calories', label: 'Kalorien', integer: true, required: true, min: 0, max: 10000 }),
        proteinGrams: readNumber(v.proteinGrams, { field: 'proteinGrams', label: 'Eiweiß', required: true, min: 0, max: 1500 }),
        carbohydrateGrams: readNumber(v.carbohydrateGrams, { field: 'carbohydrateGrams', label: 'Kohlenhydrate', required: true, min: 0, max: 1500 }),
        fatGrams: readNumber(v.fatGrams, { field: 'fatGrams', label: 'Fett', required: true, min: 0, max: 1500 }),
        fiberGrams: readNumber(v.fiberGrams, { field: 'fiberGrams', label: 'Ballaststoffe', min: 0, max: 299 }) };
      await repo.save('meals', rec);
      toast(`Tagessumme ${formatDate(d)} gespeichert.`);
      location.hash = backTo(params, '#/home');
    } catch (err) { showError(form, err); }
  });
  return { keep: true };
}

export function renderTargets(view, { repo }) {
  const t = repo.setting('targets') || {};
  view.innerHTML = String(html`
    ${topbar('Ernährungsziel', { back: '#/nutrition' })}
    <form class="card form" id="t-form" novalidate>
      <p class="muted small">Ziele gelten erst nach deiner ausdrücklichen Freigabe. Die App ändert sie nie selbstständig.</p>
      <div class="field-row">${input({ label: 'Kalorien (kcal)', name: 'calories', value: t.calories ?? '', type: 'integer', required: true })}${input({ label: 'Protein (g)', name: 'proteinGrams', value: t.proteinGrams ?? '', type: 'decimal', required: true })}</div>
      <div class="field-row">${input({ label: 'Kohlenhydrate (g)', name: 'carbohydrateGrams', value: t.carbohydrateGrams ?? '', type: 'decimal', required: true })}${input({ label: 'Fett (g)', name: 'fatGrams', value: t.fatGrams ?? '', type: 'decimal', required: true })}</div>
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Ziel freigeben</button>${t.calories ? html`<button class="btn danger" type="button" id="clear">Ziel entfernen</button>` : ''}</div>
    </form>`);
  const form = view.querySelector('#t-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      const rec = { calories: readNumber(v.calories, { field: 'calories', label: 'Kalorien', integer: true, required: true, min: 1 }),
        proteinGrams: readNumber(v.proteinGrams, { field: 'proteinGrams', label: 'Protein', required: true, min: 0 }),
        carbohydrateGrams: readNumber(v.carbohydrateGrams, { field: 'carbohydrateGrams', label: 'Kohlenhydrate', required: true, min: 0 }),
        fatGrams: readNumber(v.fatGrams, { field: 'fatGrams', label: 'Fett', required: true, min: 0 }), updatedAt: iso(new Date()), approvedByUser: true, source: 'manual' };
      await repo.saveSetting('targets', rec);
      toast('Ernährungsziel freigegeben.');
      location.hash = '#/nutrition';
    } catch (err) { showError(form, err); }
  });
  view.querySelector('#clear')?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Ziel entfernen?', body: 'Ohne Ziel werden Tageswerte ohne Soll-Vergleich angezeigt.', confirmLabel: 'Entfernen', danger: true }))) return;
    await repo.saveSetting('targets', null);
    toast('Ziel entfernt.');
    location.hash = '#/nutrition';
  });
  return { keep: true };
}

export { textarea, fail, localeCompare };
