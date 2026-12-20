// Suche im Substanz-Katalog. Findet Zweitnamen, Handelsnamen und Salzformen und verzeiht
// kleine Tippfehler. Läuft rein lokal und ohne Netz.
import { SUBSTANCES } from './catalog.js';

/** Vereinheitlicht Eingaben: Kleinbuchstaben, Umlaute, keine Binde-/Leerzeichen. */
export function normalize(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '');
}

/** Levenshtein-Abstand, abgebrochen sobald er `maxDist` übersteigt. */
export function editDistance(a, b, maxDist = 3) {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > maxDist) return maxDist + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Wie viele Tippfehler bei dieser Suchlänge verziehen werden. */
export const tolerance = (len) => (len <= 2 ? 0 : len <= 6 ? 1 : 2);

// Je kleiner, desto weiter oben: exakter Name → Zweitname → Wortanfang → enthalten → Tippfehler.
const RANK = { name: 0, alias: 1, prefix: 2, aliasPrefix: 3, contains: 4, aliasContains: 5, fuzzy: 6 };

function matchOne(s, q) {
  const name = normalize(s.name);
  if (name === q) return { score: RANK.name, via: null };
  const aliases = (s.aliases || []).map((a) => [a, normalize(a)]);
  const exactAlias = aliases.find(([, n]) => n === q);
  if (exactAlias) return { score: RANK.alias, via: exactAlias[0] };
  if (name.startsWith(q)) return { score: RANK.prefix, via: null };
  const prefAlias = aliases.find(([, n]) => n.startsWith(q));
  if (prefAlias) return { score: RANK.aliasPrefix, via: prefAlias[0] };
  if (q.length >= 3) {
    if (name.includes(q)) return { score: RANK.contains, via: null };
    const incAlias = aliases.find(([, n]) => n.includes(q));
    if (incAlias) return { score: RANK.aliasContains, via: incAlias[0] };
  }
  const max = tolerance(q.length);
  if (max > 0) {
    if (editDistance(q, name, max) <= max) return { score: RANK.fuzzy, via: null };
    const fuzzyAlias = aliases.find(([, n]) => editDistance(q, n, max) <= max);
    if (fuzzyAlias) return { score: RANK.fuzzy, via: fuzzyAlias[0] };
  }
  return null;
}

/**
 * Sucht `query` im Katalog. Leere Suche gibt alle Einträge alphabetisch zurück.
 * `via` nennt den Zweitnamen, über den der Treffer gefunden wurde („gefunden über Bisglycinat“).
 */
export function searchSubstances(query, list = SUBSTANCES) {
  const q = normalize(query);
  if (!q) return list.map((s) => ({ s, score: RANK.name, via: null }));
  const out = [];
  for (const s of list) {
    const m = matchOne(s, q);
    if (m) out.push({ s, ...m });
  }
  return out.sort((a, b) => a.score - b.score || a.s.name.localeCompare(b.s.name, 'de'));
}

/** Filter der Lexikon-Ansicht; `takenIds` sind die Substanzen, die schon einmal eingetragen wurden. */
export function filterSubstances(rows, { category = null, evidence = null, doping = null, onlyTaken = false, takenIds = [] } = {}) {
  const taken = new Set(takenIds);
  return rows.filter(({ s }) => {
    if (category && s.category !== category) return false;
    if (doping === 'erlaubt' && s.doping.status !== 'erlaubt') return false;
    if (doping === 'verboten' && s.doping.status === 'erlaubt') return false;
    if (evidence && !(s.effects || []).some((e) => e.evidence === evidence)) return false;
    if (onlyTaken && !taken.has(s.id)) return false;
    return true;
  });
}
