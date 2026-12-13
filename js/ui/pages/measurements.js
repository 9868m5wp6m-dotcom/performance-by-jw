// Messwerte: every stored measurement in one place, filterable by area and kind, newest first,
// grouped by day. Tap a value to correct or delete it; "Auswählen" deletes several at once.
// Deleted imported values are remembered by the repository, so a later import does not bring them back.
import { html, icon, topbar, toast, confirmDialog, emptyState } from '../dom.js';
import { fmt } from '../../core/util.js';
import { formatWeekdayDate, formatTime, dayKey, toDate } from '../../core/dates.js';
import { MEASUREMENT_KINDS, ORIGIN_LABELS } from '../../core/model.js';
import { demoBanner, backTo } from './shared.js';

const GROUPS = [['all', 'Alle'], ['body', 'Körper'], ['recovery', 'Erholung'], ['lifestyle', 'Alltag'], ['nutrition', 'Ernährung']];
const PAGE = 60;

const digits = (k) => (['bodyWeight', 'bodyFatPercent', 'fatFreeMass', 'muscleMass', 'sleepDuration', 'respiratoryRate', 'skinTemperature', 'bodyTemperature'].includes(k) ? 1 : 0);

export function renderMeasurements(view, { repo, params }) {
  const q = params.query;
  const group = GROUPS.some(([g]) => g === q.group) ? q.group : 'all';
  const kind = MEASUREMENT_KINDS[q.kind] && (group === 'all' || MEASUREMENT_KINDS[q.kind].group === group) ? q.kind : '';
  const limit = Math.max(PAGE, Number(q.limit) || PAGE);
  const back = backTo(params, '#/profile/data');
  const link = (o) => {
    const p = new URLSearchParams();
    const v = { group, kind, ...o };
    if (v.group && v.group !== 'all') p.set('group', v.group);
    if (v.kind) p.set('kind', v.kind);
    if (v.limit && v.limit > PAGE) p.set('limit', v.limit);
    if (q.back) p.set('back', q.back);
    const s = p.toString();
    return `#/measurements${s ? `?${s}` : ''}`;
  };
  const self = link({ limit });
  const all = repo.snapshot().measurements
    .filter((m) => MEASUREMENT_KINDS[m.kind] && (group === 'all' || MEASUREMENT_KINDS[m.kind].group === group) && (!kind || m.kind === kind))
    .sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt));
  const shown = all.slice(0, limit);
  const days = [];
  for (const m of shown) {
    const k = dayKey(m.measuredAt);
    if (days.at(-1)?.key !== k) days.push({ key: k, at: m.measuredAt, items: [] });
    days.at(-1).items.push(m);
  }
  const kinds = Object.entries(MEASUREMENT_KINDS).filter(([, x]) => group === 'all' || x.group === group);
  const enc = encodeURIComponent(self);

  view.innerHTML = String(html`
    ${topbar('Messwerte', { back, actions: all.length ? html`<button class="btn small" type="button" id="ms-select">Auswählen</button>` : '' })}
    ${demoBanner(repo)}
    <div class="chips" style="margin-bottom:10px" role="group" aria-label="Bereich">${GROUPS.map(([g, l]) => html`<a class="chip" href="${link({ group: g, kind: '', limit: 0 })}" aria-pressed="${g === group}">${l}</a>`)}</div>
    <div class="field" style="margin-bottom:12px"><label for="ms-kind">Art</label>
      <select class="input" id="ms-kind"><option value="">Alle Arten</option>${kinds.map(([k, x]) => html`<option value="${k}" ${k === kind ? html`selected` : ''}>${x.label}</option>`)}</select></div>
    ${all.length ? html`
      <p class="small muted" style="margin:0 0 8px">${fmt(all.length)} Werte${all.length > shown.length ? ` · die neuesten ${fmt(shown.length)} angezeigt` : ''}. Antippen zum Korrigieren oder Löschen.</p>
      <form id="ms-form">
      ${days.map((d) => html`<div class="card ms-day"><h3 class="ms-day-head">${formatWeekdayDate(d.at)}</h3><ul class="list">${d.items.map((m) => html`<li class="ms-row">
        <label class="ms-pick"><input type="checkbox" name="pick" value="${m.id}" aria-label="${MEASUREMENT_KINDS[m.kind].label} ${formatTime(m.measuredAt)} auswählen"></label>
        <a class="list-item" href="#/measurement/${m.id}?back=${enc}"><div class="li-main"><div class="li-title">${MEASUREMENT_KINDS[m.kind].label}</div><div class="li-sub">${formatTime(m.measuredAt)} · ${ORIGIN_LABELS[m.origin] || m.origin}${m.isEstimate ? ' · geschätzt' : ''}${m.editedByUser ? ' · korrigiert' : ''}</div></div><div class="li-value">${fmt(m.value, digits(m.kind))} ${MEASUREMENT_KINDS[m.kind].unit}</div>${icon('chevron')}</a></li>`)}</ul></div>`)}
      </form>
      ${all.length > shown.length ? html`<a class="btn" style="width:100%" href="${link({ limit: limit + PAGE })}">Weitere ${fmt(Math.min(PAGE, all.length - shown.length))} laden</a>` : ''}
      <div class="ms-bar" id="ms-bar" hidden><span id="ms-count">0 ausgewählt</span><button class="btn danger" type="button" id="ms-delete" disabled>${icon('trash')}Löschen</button></div>`
    : html`<div class="card">${emptyState(kind || group !== 'all' ? 'Keine Messwerte für diese Auswahl.' : 'Noch keine Messwerte gespeichert.', { href: '#/body/new?back=' + enc, label: 'Gewicht eintragen' })}</div>`}
  `);

  view.querySelector('#ms-kind').addEventListener('change', (e) => { location.hash = link({ kind: e.target.value, limit: 0 }); });
  const form = view.querySelector('#ms-form');
  if (!form) return;
  const bar = view.querySelector('#ms-bar');
  const del = view.querySelector('#ms-delete');
  const count = view.querySelector('#ms-count');
  const picked = () => [...form.querySelectorAll('input[name="pick"]:checked')].map((i) => i.value);
  const update = () => { const n = picked().length; count.textContent = `${n} ausgewählt`; del.disabled = !n; };
  const setMode = (on) => {
    view.classList.toggle('ms-selecting', on);
    bar.hidden = !on;
    view.querySelector('#ms-select').textContent = on ? 'Fertig' : 'Auswählen';
    if (!on) for (const i of form.querySelectorAll('input[name="pick"]')) i.checked = false;
    update();
  };
  view.querySelector('#ms-select').addEventListener('click', () => setMode(!view.classList.contains('ms-selecting')));
  form.addEventListener('change', update);
  // While selecting, tapping a row toggles it instead of opening the editor.
  form.addEventListener('click', (e) => {
    const a = e.target.closest('a.list-item');
    if (!a || !view.classList.contains('ms-selecting')) return;
    e.preventDefault();
    const box = a.parentElement.querySelector('input[name="pick"]');
    box.checked = !box.checked;
    update();
  });
  del.addEventListener('click', async () => {
    const ids = picked();
    if (!ids.length) return;
    const ok = await confirmDialog({ title: `${ids.length} Messwert${ids.length > 1 ? 'e' : ''} löschen?`, body: 'Die Werte werden dauerhaft aus dem lokalen Speicher entfernt. Importierte Werte werden beim nächsten Import nicht erneut übernommen.', confirmLabel: 'Löschen', danger: true });
    if (!ok) return;
    for (const id of ids) await repo.remove('measurements', id);
    view.classList.remove('ms-selecting');
    toast(`${ids.length} Messwert${ids.length > 1 ? 'e' : ''} gelöscht.`);
  });
}
