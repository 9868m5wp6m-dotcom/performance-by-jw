// One WHOOP workout: measured values (read-only) and a correction of sport type and note.
// Corrections are kept when WHOOP sends the workout again (editedByUser).
import { zoneColumns } from '../zonesView.js';
import { html, icon, topbar, toast } from '../dom.js';
import { select, textarea, formValues, showError } from '../forms.js';
import { fmt } from '../../core/util.js';
import { formatWeekdayDate, formatTime, toDate } from '../../core/dates.js';
import { sportLabel, sportKind, SPORT_CHOICES } from '../../core/import/whoop.js';

export function renderActivity(view, { repo, params }) {
  const a = repo.get('activities', params.id);
  const back = params.query?.back || '#/training';
  if (!a) { view.innerHTML = String(html`${topbar('Nicht gefunden', { back })}<div class="card">Training nicht gefunden.</div>`); return; }
  const min = Math.round((toDate(a.end) - toDate(a.start)) / 60000);
  const z = a.zoneMinutes || [];
  const options = SPORT_CHOICES.some(([k]) => k === a.sport) ? SPORT_CHOICES : [[a.sport, `${sportLabel(a.sport)} (von WHOOP)`], ...SPORT_CHOICES];
  const kind = sportKind(a.sport);
  view.innerHTML = String(html`
    ${topbar(sportLabel(a.sport), { back })}
    <div class="card"><div class="card-head"><h2>${icon('heart')} WHOOP-Training</h2>${a.editedByUser ? html`<span class="badge accent">korrigiert</span>` : ''}</div>
      <p class="small">${formatWeekdayDate(a.start)}, ${formatTime(a.start)}–${formatTime(a.end)} · ${fmt(min)} min</p>
      <div class="stat-strip three"><span><b>${a.strain !== null && a.strain !== undefined ? fmt(a.strain, 1) : '—'}</b><small>Strain</small></span><span><b>${a.averageHeartRate ?? '—'}</b><small>Ø Puls</small></span><span><b>${a.maxHeartRate ?? '—'}</b><small>Max. Puls</small></span></div>
      ${zoneColumns(z)}${a.kilocalories ? html`<p class="small muted" style="margin:8px 0 0">${fmt(a.kilocalories)} kcal</p>` : ''}
      ${a.whoopSport && a.whoopSport !== a.sport ? html`<p class="note">WHOOP nennt es „${sportLabel(a.whoopSport)}“.</p>` : ''}
    </div>
    <form class="card form" id="act-form" novalidate><h2>Korrigieren</h2>
      ${select({ label: 'Sportart', name: 'sport', value: a.sport, options, hint: 'Wichtig für die Zonen-Auswertung: Schwimmen zählt voll, Rad/Ergo/Laufen mit Land-Faktor, Kraft nicht als Ausdauer.' })}
      ${textarea({ label: 'Notiz', name: 'note', value: a.note || '' })}
      <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}Speichern</button></div>
      <p class="note">Messwerte (Puls, Strain, Zonen) kommen weiter von WHOOP. Deine Korrektur bleibt beim nächsten Abruf erhalten.</p>
    </form>
    ${kind === 'swim' || kind === 'strength' ? html`<div class="card"><a class="btn" href="#/training/${kind}/new?whoop=${a.id}">${icon('plus')}${kind === 'swim' ? 'Schwimmeinheit dazu erfassen' : 'Krafttraining dazu erfassen'}</a></div>` : ''}`);
  const form = view.querySelector('#act-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formValues(form);
      await repo.save('activities', { ...a, sport: v.sport, note: (v.note || '').trim(), editedByUser: true, editedAt: new Date().toISOString(), whoopSport: a.whoopSport || a.sport });
      toast('Gespeichert – bleibt auch beim nächsten WHOOP-Abruf so.');
      location.hash = back;
    } catch (err) { showError(form, err); }
  });
  // Siehe planRhythm: Das Korrekturformular darf nicht zurückgesetzt werden, wenn
  // zwischendurch ein Abruf neue Daten bringt.
  return { keep: true };
}
