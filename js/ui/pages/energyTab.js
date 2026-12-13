// Analyse → Energie: intake vs. expenditure, BMR, training expenditure, balance, macros, weight.
import { html, metric, noteList } from '../dom.js';
import { chart, progress } from '../charts.js';
import { fmt, fmtSigned, isNum } from '../../core/util.js';
import { formatShortDate, formatWeekdayDate } from '../../core/dates.js';
import { energyDays, energySummary, bmrMissing } from '../../core/analytics/energy.js';

const RANGES = [[14, '14 T'], [30, '30 T'], [90, '90 T'], [180, '6 M'], [365, '1 J']];
const kcal = (v) => (isNum(v) ? fmt(v) : '—');

export function energyTab({ repo, params }) {
  const days = Number(params.query.days) || 30;
  const data = repo.snapshot();
  const rows = energyDays(data, { days, now: new Date() });
  const s = energySummary(rows);
  const profile = data.settings?.profile || {};
  const missing = bmrMissing(profile, rows.some((r) => isNum(r.weightCarried)), rows.some((r) => isNum(r.ffm)));
  const pts = (key) => rows.filter((r) => isNum(r[key])).map((r) => ({ x: r.day, y: r[key] }));
  const expPts = rows.filter((r) => isNum(r.expenditure) && !r.isToday).map((r) => ({ x: r.day, y: r.expenditure }));
  const empty = !s.loggedDays && !s.expenditureDays;
  const recent = rows.slice().reverse().filter((r) => isNum(r.intake) || isNum(r.expenditure) || isNum(r.weight)).slice(0, 14);

  return { html: html`
    <div class="chips" style="margin-bottom:12px" role="group" aria-label="Zeitraum">${RANGES.map(([d, l]) => html`<a class="chip" href="#/analysis/energy?days=${d}" aria-pressed="${d === days}">${l}</a>`)}</div>
    ${empty ? html`<div class="card"><h2>Noch keine Energiedaten</h2><p class="muted small">Sobald Mahlzeiten (z. B. per Apple-Health-Import) und der Verbrauch von WHOOP da sind, siehst du hier Aufnahme, Verbrauch, Grundumsatz und Bilanz.</p><div class="btn-row"><a class="btn small" href="#/profile/health">Apple Health importieren</a><a class="btn small" href="#/profile/whoop">WHOOP verbinden</a></div></div>` : ''}
    <div class="card"><h2>Durchschnitt pro Tag</h2>
      <div class="metrics">
        ${metric('Gegessen', kcal(s.avgIntake), { unit: 'kcal', sub: `${s.loggedDays} von ${s.days} Tagen erfasst` })}
        ${metric('Verbrannt (WHOOP)', kcal(s.avgExpenditure), { unit: 'kcal', sub: `${s.expenditureDays} Tage`, est: s.expenditureDays > 0 })}
        ${metric('Bilanz', isNum(s.avgBalance) ? fmtSigned(s.avgBalance, 0) : '—', { unit: 'kcal', sub: isNum(s.avgBalance) ? (s.avgBalance < -150 ? 'Defizit' : s.avgBalance > 150 ? 'Überschuss' : 'etwa ausgeglichen') : 'braucht beides am selben Tag' })}
        ${metric('Grundumsatz', kcal(s.avgBmr), { unit: 'kcal', sub: s.bmrMethod ? s.bmrMethod.split(' (')[0] : 'Angaben fehlen' })}
        ${metric('Training', kcal(s.avgTraining), { unit: 'kcal', sub: `an ${s.trainingDays} Trainingstagen` })}
        ${metric('Gewicht', isNum(s.weightNow) ? fmt(s.weightNow, 1) : '—', { unit: 'kg', sub: isNum(s.weightChange) ? `${fmtSigned(s.weightChange, 1)} kg im Zeitraum (Trend)` : '' })}
      </div>
      ${missing ? html`<p class="note">Für den Grundumsatz fehlt noch: ${missing.join(', ')}. <a href="#/profile/edit">Im Profil ergänzen</a></p>` : ''}
    </div>

    ${expPts.length || pts('intake').length ? html`<div class="card"><h2>Gegessen und verbrannt</h2>
      ${chart({ type: 'line', series: [
        { name: 'Gegessen', points: pts('intake'), slot: 0 },
        { name: 'Verbrannt', points: expPts, slot: 1 },
        ...(rows.some((r) => isNum(r.bmr)) ? [{ name: 'Grundumsatz', points: pts('bmr'), slot: 2, dashed: true }] : [])
      ], yUnit: 'kcal', yFormat: (v) => fmt(v), height: 200, ariaLabel: 'Kalorienaufnahme und Verbrauch pro Tag' })}
      <p class="note">Der heutige Verbrauch ist noch nicht vollständig und wird deshalb nicht gezeigt. Tage ohne Mahlzeiten bleiben leer, nicht 0.</p></div>` : ''}

    ${s.balanceDays ? html`<div class="card"><h2>Energiebilanz pro Tag</h2>
      ${chart({ type: 'bar', series: [{ name: 'Bilanz', points: pts('balance') }], yUnit: 'kcal', yFormat: (v) => fmtSigned(v, 0), height: 170, ariaLabel: 'Energiebilanz pro Tag' })}
      <div class="metrics">${metric('Summe', fmtSigned(s.sumBalance, 0), { unit: 'kcal', sub: `${s.balanceDays} Tage mit beiden Werten` })}
        ${metric('Erwartet laut Bilanz', isNum(s.expectedWeightChange) ? fmtSigned(s.expectedWeightChange, 1) : '—', { unit: 'kg', sub: '7700 kcal ≈ 1 kg' })}
        ${metric('Tatsächlich (Trend)', isNum(s.weightChange) ? fmtSigned(s.weightChange, 1) : '—', { unit: 'kg' })}</div>
      ${isNum(s.expectedWeightChange) && isNum(s.weightChange) && Math.abs(s.expectedWeightChange - s.weightChange) > 1 ? html`<p class="note">Erwartung und Waage weichen deutlich ab. Häufige Gründe: nicht alles geloggt, WHOOP schätzt den Verbrauch zu hoch/niedrig, Wasser- oder Glykogenschwankungen.</p>` : ''}
      <p class="note">Über null = mehr gegessen als verbrannt, unter null = Defizit.</p></div>` : ''}

    ${rows.some((r) => isNum(r.training)) ? html`<div class="card"><h2>Woraus der Verbrauch besteht</h2>
      ${s.avgBmr && s.avgExpenditure ? html`
        ${progress('Grundumsatz', `${kcal(s.avgBmr)} kcal`, s.avgBmr / s.avgExpenditure * 100)}
        ${progress('Training (Ø pro Tag im Zeitraum)', `${kcal(rowsAvg(rows, 'training'))} kcal`, rowsAvg(rows, 'training') / s.avgExpenditure * 100)}
        ${progress('Alltag & Verdauung (Rest)', `${kcal(rowsAvg(rows, 'rest'))} kcal`, rowsAvg(rows, 'rest') / s.avgExpenditure * 100)}
        <p class="note">Anteile am Ø-Gesamtverbrauch von ${kcal(s.avgExpenditure)} kcal.</p>` : ''}
      ${chart({ type: 'bar', series: [{ name: 'Trainingsverbrauch', points: pts('training'), slot: 1 }], yUnit: 'kcal', yFormat: (v) => fmt(v), height: 150, ariaLabel: 'Trainingsverbrauch pro Tag' })}</div>` : ''}

    ${s.macroPct ? html`<div class="card"><h2>Makroverteilung</h2>
      ${progress('Kohlenhydrate', `${fmt(s.avgCarbs)} g · ${fmt(s.macroPct.carbs)} %${isNum(s.carbsPerKg) ? ` · ${fmt(s.carbsPerKg, 1)} g/kg` : ''}`, s.macroPct.carbs)}
      ${progress('Protein', `${fmt(s.avgProtein)} g · ${fmt(s.macroPct.protein)} %${isNum(s.proteinPerKg) ? ` · ${fmt(s.proteinPerKg, 1)} g/kg` : ''}`, s.macroPct.protein)}
      ${progress('Fett', `${fmt(s.avgFat)} g · ${fmt(s.macroPct.fat)} %${isNum(s.fatPerKg) ? ` · ${fmt(s.fatPerKg, 1)} g/kg` : ''}`, s.macroPct.fat)}
      <p class="note">Ø der erfassten Tage. Orientierung für Schwimmer: Protein etwa 1,6–2,2 g/kg, Kohlenhydrate je nach Umfang 4–8 g/kg.</p></div>` : ''}

    ${pts('weightCarried').length ? html`<div class="card"><h2>Gewicht</h2>
      ${chart({ type: 'line', series: [{ name: 'Gewogen', points: pts('weight'), slot: 0 }, { name: 'Trend (7 Tage)', points: pts('weightTrend'), slot: 1, dashed: true }], yUnit: 'kg', yFormat: (v) => fmt(v, 1), height: 180, ariaLabel: 'Körpergewicht und Trend' })}</div>` : ''}

    ${recent.length ? html`<div class="card"><h2>Tage im Detail</h2><div class="table-wrap"><table><thead><tr><th>Tag</th><th class="num">Essen</th><th class="num">Verbr.</th><th class="num">Bilanz</th></tr></thead>
      <tbody>${recent.map((r) => html`<tr><td style="min-width:0">${formatWeekdayDate(r.day).replace('., ', ' ')}${r.isToday ? html` <span class="muted tiny">heute</span>` : ''}</td><td class="num">${kcal(r.intake)}</td><td class="num">${kcal(r.expenditure)}</td><td class="num">${isNum(r.balance) ? fmtSigned(r.balance, 0) : '—'}</td></tr>`)}</tbody></table></div></div>` : ''}

    <div class="card">${noteList([
      'Verbrauch = WHOOP-Tageswert (Schätzung des Armbands). Grundumsatz = Formel, Training = Summe der WHOOP-Aktivitäten, Rest = Verbrauch − Grundumsatz − Training.',
      'Die Bilanz zählt nur Tage, an denen sowohl Mahlzeiten als auch ein Verbrauchswert vorliegen.',
      `Stand: ${formatShortDate(new Date())}`
    ], 'So wird gerechnet')}</div>` };
}

function rowsAvg(rows, key) {
  const withExp = rows.filter((r) => isNum(r.expenditure) && !r.isToday);
  if (!withExp.length) return null;
  return withExp.reduce((a, r) => a + (r[key] || 0), 0) / withExp.length;
}
