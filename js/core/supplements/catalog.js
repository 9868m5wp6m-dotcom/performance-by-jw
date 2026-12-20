// Zugriff auf den Substanz-Katalog: Nachschlagen, Einteilung, Einheiten und die Frage,
// was eingetragen werden darf. Reine Funktionen, keine Oberfläche.
import { SUBSTANCE_DATA, CATEGORIES } from './substances.js';
import { SOURCES, sourceList } from './sources.js';

export { CATEGORIES, SOURCES, sourceList };

/** Alle Substanzen, alphabetisch nach Name. */
export const SUBSTANCES = [...SUBSTANCE_DATA].sort((a, b) => a.name.localeCompare(b.name, 'de'));

const BY_ID = new Map(SUBSTANCES.map((s) => [s.id, s]));

export const substanceById = (id) => BY_ID.get(id) || null;

/** Status, bei denen die App weder Dosierung noch Kinetik zeigt und kein Eintragen erlaubt. */
export const BANNED_STATUS = ['verboten', 'im-wettkampf-verboten'];
export const isBanned = (s) => Boolean(s) && BANNED_STATUS.includes(s.doping?.status);

/** Darf diese Substanz ins Einnahme-Tagebuch? Verbotene nicht. */
export const canLog = (s) => Boolean(s) && !isBanned(s);

export const DOPING_LABELS = {
  erlaubt: 'erlaubt',
  grenzwert: 'nur bis Grenzwert',
  'im-wettkampf-verboten': 'im Wettkampf verboten',
  verboten: 'verboten'
};

export const EVIDENCE_LABELS = {
  A: 'gut belegt',
  B: 'teilweise belegt',
  C: 'schwach belegt',
  D: 'nicht am Menschen untersucht'
};

export const CONTAMINATION_LABELS = {
  gering: 'geringes Verunreinigungsrisiko',
  mittel: 'mittleres Verunreinigungsrisiko',
  hoch: 'hohes Verunreinigungsrisiko'
};

/** Einheiten, die beim Eintragen zur Auswahl stehen. Die erste ist die Vorgabe der Substanz. */
export const UNITS = ['mg', 'g', 'µg', 'I.E.', 'ml', 'mmol', 'Stück'];

/** Vorgeschlagene Einheit einer Substanz (sonst 'mg'). */
export const unitOf = (id) => substanceById(id)?.unit || 'mg';

/** Beste Studienlage-Stufe eines Eintrags ('A' … 'D'), oder null ohne Angaben. */
export function bestEvidence(s) {
  const order = ['A', 'B', 'C', 'D'];
  const found = (s?.effects || []).map((e) => e.evidence).filter((x) => order.includes(x));
  return found.length ? order[Math.min(...found.map((x) => order.indexOf(x)))] : null;
}

/**
 * Anzeigetext eines pharmakokinetischen Werts, immer mit Quelle.
 * Ohne Messung: „nicht untersucht“ – es wird nie eine Zahl erfunden.
 */
export function pkText(entry) {
  if (!entry || !Number.isFinite(entry.value)) return { text: 'nicht untersucht', note: '', src: null };
  const num = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const range = Array.isArray(entry.range) ? ` (Spanne ${num(entry.range[0])}–${num(entry.range[1])} ${entry.unit})` : '';
  return { text: `${num(entry.value)} ${entry.unit}${range}`, note: entry.note || '', src: entry.src || null };
}

/** Substanzen einer Kategorie. */
export const byCategory = (category) => SUBSTANCES.filter((s) => s.category === category);
