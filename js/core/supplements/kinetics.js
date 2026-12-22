/**
 * Geschätzter Wirkspiegel über den Tag.
 *
 * Modell: orale Aufnahme in ein Kompartiment (Bateman-Funktion)
 *   C(t) ∝ ka/(ka − ke) · (e^(−ke·t) − e^(−ka·t))
 * ke folgt aus der Halbwertszeit (ke = ln2 / t½), ka wird so gewählt, dass der höchste Wert
 * beim gemessenen Wirkungsgipfel (Tmax) liegt.
 *
 * Die Kurve ist bewusst relativ (0–100 % vom Tageshöchstwert) und keine Vorhersage von
 * Blutwerten: Aufnahme und Abbau schwanken zwischen Menschen stark. Sie wird nur gezeichnet,
 * wenn Halbwertszeit und Tmax belegt sind.
 */

import { inReferenceUnit } from './analysis.js';

const H = 3_600_000;
const toHours = (v) => (v.unit === 'min' ? v.value / 60 : v.unit === 'Tage' ? v.value * 24 : v.value);

export const keFromHalfLife = (halfLifeH) => Math.LN2 / halfLifeH;

/**
 * Aufnahmekonstante ka, die den Gipfel auf `tmaxH` legt: aus tmax = ln(ka/ke)/(ka − ke),
 * numerisch über Bisektion. ka ist immer größer als ke.
 */
export function kaFromTmax(tmaxH, halfLifeH) {
  const ke = keFromHalfLife(halfLifeH);
  if (!(tmaxH > 0) || !(ke > 0)) return null;
  const peakOf = (ka) => Math.log(ka / ke) / (ka - ke);
  let lo = ke * 1.000001; let hi = ke * 2;
  for (let i = 0; i < 200 && peakOf(hi) > tmaxH; i++) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (peakOf(mid) > tmaxH) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Relativer Spiegel `doseRel` Stunden nach der Einnahme (0 vor der Einnahme). */
export function level(tH, doseRel, ka, ke) {
  if (!(tH > 0)) return 0;
  return doseRel * (ka / (ka - ke)) * (Math.exp(-ke * tH) - Math.exp(-ka * tH));
}

/** Hat die Substanz belegte Werte für eine Kurve? */
export function hasCurve(substance) {
  return Boolean(substance?.pk?.halfLife?.value && substance?.pk?.tmax?.value);
}

/**
 * Tageskurve einer Substanz aus den Einnahmen (auch vom Vortag, damit ein Rest bis in den
 * nächsten Tag reicht). `day` ist ein Date; zurück kommen Punkte in `stepMin`-Schritten,
 * skaliert auf 0–100 % des höchsten Werts dieses Tages, oder null ohne belegte Werte.
 */
export function dayCurve(intakes, substance, day, { stepMin = 10, lookbackH = 48 } = {}) {
  if (!hasCurve(substance)) return null;
  const halfLifeH = toHours(substance.pk.halfLife);
  const tmaxH = toHours(substance.pk.tmax);
  const ke = keFromHalfLife(halfLifeH);
  const ka = kaFromTmax(tmaxH, halfLifeH);
  if (!ka) return null;

  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const end = start + 24 * H;
  const relevant = (intakes || [])
    .filter((x) => x.substanceId === substance.id)
    // Alle Mengen erst in die Referenzeinheit des Stoffs umrechnen. Sonst wäre 0,2 g Koffein
    // gegenüber einer 50-mg-Tablette der kleinere Wert und die Kurve stünde auf dem Kopf.
    // Was sich nicht umrechnen lässt (z. B. „1 Stück“), zählt hier nicht mit.
    .map((x) => ({ t: new Date(x.takenAt).getTime(), amount: inReferenceUnit(substance.id, Number(x.amount), x.unit) || 0 }))
    .filter((x) => Number.isFinite(x.t) && x.amount > 0 && x.t < end && x.t >= start - lookbackH * H);
  if (!relevant.length) return null;

  const biggest = Math.max(...relevant.map((x) => x.amount));
  const points = [];
  for (let ms = start; ms <= end; ms += stepMin * 60_000) {
    const v = relevant.reduce((a, x) => a + level((ms - x.t) / H, x.amount / biggest, ka, ke), 0);
    points.push({ t: new Date(ms), v });
  }
  const peak = Math.max(...points.map((p) => p.v));
  if (!(peak > 0)) return null;
  return points.map((p) => ({ t: p.t, v: (p.v / peak) * 100 }));
}

/** Zeitpunkt des höchsten Werts einer Kurve. */
export function peakOfCurve(points) {
  if (!points?.length) return null;
  return points.reduce((a, b) => (b.v > a.v ? b : a));
}

/** Restanteil in Prozent, `hoursAfter` Stunden nach einer einzelnen Einnahme. */
export function remainingPercent(substance, hoursAfter) {
  if (!hasCurve(substance)) return null;
  const halfLifeH = toHours(substance.pk.halfLife);
  const ke = keFromHalfLife(halfLifeH);
  const ka = kaFromTmax(toHours(substance.pk.tmax), halfLifeH);
  const tmaxH = toHours(substance.pk.tmax);
  const peak = level(tmaxH, 1, ka, ke);
  if (!(peak > 0)) return null;
  return (level(hoursAfter, 1, ka, ke) / peak) * 100;
}
