// Local-calendar date helpers. All stored timestamps are ISO-8601 strings (UTC instants).
// Day/week logic is always evaluated in the device's local time zone, mirroring
// Swift's Calendar.current behaviour in the reference implementation.

export const DAY_MS = 86_400_000;

export function toDate(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === 'number') return new Date(value);
  if (typeof value === 'string') return new Date(value);
  return new Date(NaN);
}

export function isValidDate(value) {
  const d = toDate(value);
  return !Number.isNaN(d.getTime());
}

export function startOfDay(value) {
  const d = toDate(value);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(value) {
  const d = startOfDay(value);
  d.setDate(d.getDate() + 1);
  return new Date(d.getTime() - 1);
}

/** DST-safe calendar day addition. */
export function addDays(value, days) {
  const d = toDate(value);
  d.setDate(d.getDate() + days);
  return d;
}

export function addSeconds(value, seconds) {
  return new Date(toDate(value).getTime() + seconds * 1000);
}

/** Local day key YYYY-MM-DD. */
export function dayKey(value) {
  const d = toDate(value);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parses a local day key (YYYY-MM-DD) to local midnight. */
export function fromDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Monday-based week start (local midnight). */
export function startOfWeek(value) {
  const d = startOfDay(value);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d;
}

/** Number of calendar days between two local dates (b - a). */
export function daysBetween(a, b) {
  const sa = startOfDay(a);
  const sb = startOfDay(b);
  // Use UTC midnight of the local calendar dates to avoid DST hour drift.
  const ua = Date.UTC(sa.getFullYear(), sa.getMonth(), sa.getDate());
  const ub = Date.UTC(sb.getFullYear(), sb.getMonth(), sb.getDate());
  return Math.round((ub - ua) / DAY_MS);
}

export function range(start, end) {
  return { start: toDate(start), end: toDate(end) };
}

export function rangeIsValid(r) {
  return r && isValidDate(r.start) && isValidDate(r.end) && toDate(r.start) <= toDate(r.end);
}

export function inRange(value, r) {
  const t = toDate(value).getTime();
  return t >= toDate(r.start).getTime() && t <= toDate(r.end).getTime();
}

/** Range covering the last `days` calendar days including today (start of first day → now). */
export function lastDays(days, now = new Date()) {
  return { start: startOfDay(addDays(now, -(days - 1))), end: toDate(now) };
}

/** All local day starts in a range (inclusive). */
export function eachDay(r) {
  const out = [];
  const start = startOfDay(r.start);
  const count = daysBetween(start, r.end) + 1;
  for (let i = 0; i < count; i++) out.push(addDays(start, i));
  return out;
}

export function iso(value) {
  return toDate(value).toISOString();
}

/** Value for <input type="date"> in local time. */
export function toDateInput(value) {
  return dayKey(value);
}

/** Value for <input type="datetime-local"> in local time. */
export function toDateTimeInput(value) {
  const d = toDate(value);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dayKey(d)}T${hh}:${mm}`;
}

/** Parse <input type="date"> (local) optionally with a time "HH:MM". */
export function fromDateInput(dateStr, timeStr = '12:00') {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '12:00').split(':').map(Number);
  const out = new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
  return Number.isNaN(out.getTime()) ? null : out;
}

export function fromDateTimeInput(value) {
  if (!value) return null;
  const [date, time] = value.split('T');
  return fromDateInput(date, time);
}

const fmtDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtShort = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
const fmtWeekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtLong = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export const formatDate = (v) => (isValidDate(v) ? fmtDate.format(toDate(v)) : '—');
export const formatShortDate = (v) => (isValidDate(v) ? fmtShort.format(toDate(v)) : '—');
export const formatWeekdayDate = (v) => (isValidDate(v) ? fmtWeekday.format(toDate(v)) : '—');
export const formatLongDate = (v) => (isValidDate(v) ? fmtLong.format(toDate(v)) : '—');
export const formatTime = (v) => (isValidDate(v) ? fmtTime.format(toDate(v)) : '—');
export const formatDateTime = (v) => (isValidDate(v) ? `${formatDate(v)}, ${formatTime(v)}` : '—');
