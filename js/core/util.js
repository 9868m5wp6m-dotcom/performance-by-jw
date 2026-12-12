// Small, dependency-free helpers shared by analytics and UI.

export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID().toUpperCase();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`.toUpperCase();
}

export const sum = (values) => values.reduce((a, b) => a + b, 0);

/** Mean of finite values; null for an empty list (never 0). */
export function mean(values) {
  const v = values.filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  return v.length ? sum(v) / v.length : null;
}

export function median(values) {
  const v = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

export function minBy(items, fn) {
  let best = null;
  for (const item of items) if (best === null || fn(item) < fn(best)) best = item;
  return best;
}

export function maxBy(items, fn) {
  let best = null;
  for (const item of items) if (best === null || fn(item) > fn(best)) best = item;
  return best;
}

/** Percentage change; null if baseline is missing or not positive. */
export function pctChange(current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  if (!(previous > 0)) return null;
  return ((current - previous) / previous) * 100;
}

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function localeCompare(a, b) {
  return String(a).localeCompare(String(b), 'de', { sensitivity: 'base' });
}

/** Whitespace-normalised, lower-case event key (mirrors Swift normalizedEvent). */
export function normalizeEvent(event) {
  return String(event || '').trim().split(/\s+/).filter(Boolean).join(' ').toLowerCase();
}

/** Strips diacritics and lower-cases (mirrors Swift folding). */
export function fold(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// ---------- Number formatting (German locale) ----------
const nfCache = new Map();
function nf(digits) {
  if (!nfCache.has(digits)) {
    nfCache.set(digits, new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  }
  return nfCache.get(digits);
}

export function fmt(value, digits = 0, fallback = '—') {
  if (!isNum(value)) return fallback;
  return nf(digits).format(value);
}

export function fmtSigned(value, digits = 1, fallback = '—') {
  if (!isNum(value)) return fallback;
  const s = nf(digits).format(Math.abs(value));
  return `${value >= 0 ? '+' : '−'}${s}`;
}

export function fmtPct(value, digits = 1, fallback = '—') {
  if (!isNum(value)) return fallback;
  return `${fmtSigned(value, digits)} %`;
}

/** Swim time: 25.43 → "25,43"; 65.2 → "1:05,20". */
export function fmtSwimTime(seconds, fallback = '—') {
  if (!isNum(seconds) || seconds < 0) return fallback;
  if (seconds < 60) return nf(2).format(seconds);
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${nf(2).format(s).padStart(5, '0')}`;
}

/** Parses "1:05,20", "65.2", "65,2" or "0:28.4" to seconds; null when invalid. */
export function parseSwimTime(input) {
  if (input === null || input === undefined) return null;
  const text = String(input).trim().replace(/\s+/g, '');
  if (!text) return null;
  const parts = text.split(':');
  if (parts.length > 3) return null;
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i].replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(raw)) return null;
    const v = Number(raw);
    if (i < parts.length - 1 && raw.includes('.')) return null;
    total = total * 60 + v;
  }
  return Number.isFinite(total) && total > 0 ? Math.round(total * 1000) / 1000 : null;
}

/** Parses a German or English decimal number; empty → null; invalid → NaN. */
export function parseNumber(input) {
  if (input === null || input === undefined) return null;
  const text = String(input).trim();
  if (!text) return null;
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  if (!/^[-+]?\d*\.?\d+$/.test(normalized)) return NaN;
  return Number(normalized);
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
