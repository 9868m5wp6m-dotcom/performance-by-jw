// One simple recovery number (WHOOP recovery score, 0–100 %) with the WHOOP colour bands, shown on Home and
// at the top of Analyse → Erholung. Falls back to the latest value of the last 7 days with its date.
import { html, raw } from './dom.js';
import { fmt, isNum } from '../core/util.js';
import { toDate, dayKey, formatDate } from '../core/dates.js';

/** Latest recovery score: today's (since yesterday) or, failing that, the last one within 7 days. */
export function latestRecovery(measurements, now = new Date()) {
  const list = (measurements || []).filter((m) => m.kind === 'recoveryScore' && isNum(m.value) && toDate(m.measuredAt) <= now)
    .sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt));
  const m = list[0];
  if (!m) return null;
  const ageDays = Math.floor((now - toDate(m.measuredAt)) / 86_400_000);
  if (ageDays > 7) return null;
  const band = m.value >= 67 ? 'good' : m.value >= 34 ? 'mid' : 'low';
  return { value: m.value, at: m.measuredAt, today: dayKey(m.measuredAt) === dayKey(now) || ageDays < 1, band, label: { good: 'gut erholt', mid: 'mittel erholt', low: 'wenig erholt' }[band] };
}

/** Ring with the recovery value. `size` in px. */
export function recoveryRing(rec, { size = 92 } = {}) {
  const r = 42; const c = 2 * Math.PI * r;
  const pct = rec ? Math.max(0, Math.min(100, rec.value)) : 0;
  return html`<div class="rec-ring ${rec ? `rec-${rec.band}` : 'rec-none'}" style="width:${size}px;height:${size}px" role="img" aria-label="${rec ? `Recovery ${Math.round(rec.value)} Prozent, ${rec.label}` : 'Keine Recovery'}">
    ${raw(`<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="rec-track" cx="50" cy="50" r="${r}"/><circle class="rec-arc" cx="50" cy="50" r="${r}" stroke-dasharray="${((pct / 100) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/></svg>`)}
    <span class="rec-val">${rec ? fmt(rec.value) : '—'}<small>${rec ? '%' : ''}</small></span></div>`;
}

/** Compact hero: ring + label + date + optional extra line. */
export function recoveryHero(rec, { extra = '', href = '' } = {}) {
  const sub = rec ? (rec.today ? 'WHOOP · heute' : `WHOOP · ${formatDate(rec.at)}`) : 'Noch kein Recovery-Wert. Verbinde WHOOP unter Profil.';
  const inner = html`${recoveryRing(rec)}<div class="rec-text"><div class="eyebrow">Recovery</div><div class="rec-label">${rec ? rec.label : 'keine Daten'}</div><div class="muted small">${sub}</div>${extra}</div>`;
  return href ? html`<a class="rec-hero" href="${href}">${inner}</a>` : html`<div class="rec-hero">${inner}</div>`;
}
