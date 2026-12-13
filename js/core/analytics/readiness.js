// Daily readiness from the latest WHOOP values compared with the athlete's own baseline (28 days).
// Transparent rules, an orientation – not a medical or physiological diagnosis.
import { mean, isNum } from '../util.js';
import { addDays, toDate, dayKey, startOfDay } from '../dates.js';
import { hrvStatus } from './load.js';

function latestToday(measurements, kind, now) {
  const from = addDays(startOfDay(now), -1);
  const list = measurements.filter((m) => m.kind === kind && isNum(m.value) && toDate(m.measuredAt) >= from && toDate(m.measuredAt) <= now)
    .sort((a, b) => toDate(b.measuredAt) - toDate(a.measuredAt));
  return list[0] || null;
}
function baseline(measurements, kind, now) {
  const start = addDays(startOfDay(now), -28); const end = startOfDay(now);
  const byDay = new Map();
  for (const m of measurements) if (m.kind === kind && isNum(m.value) && toDate(m.measuredAt) >= start && toDate(m.measuredAt) < end) byDay.set(dayKey(m.measuredAt), m.value);
  return byDay.size >= 5 ? mean([...byDay.values()]) : null;
}

export function readiness(data, now = new Date()) {
  const m = data.measurements || [];
  const rec = latestToday(m, 'recoveryScore', now);
  const hrv = latestToday(m, 'hrv', now); const hrvBase = baseline(m, 'hrv', now);
  const rhr = latestToday(m, 'restingHeartRate', now); const rhrBase = baseline(m, 'restingHeartRate', now);
  const sleep = latestToday(m, 'sleepDuration', now); const need = latestToday(m, 'sleepNeed', now);
  const check = (data.wellness || []).find((c) => dayKey(c.date) === dayKey(now)) || null;
  const hrvDelta = hrv && isNum(hrvBase) ? ((hrv.value - hrvBase) / hrvBase) * 100 : null;
  const rhrDelta = rhr && isNum(rhrBase) ? rhr.value - rhrBase : null;
  const reasons = []; let score = 0; let signals = 0;
  if (rec) { signals++; if (rec.value >= 67) score += 1; else if (rec.value < 34) { score -= 2; reasons.push(`Recovery nur ${Math.round(rec.value)} %`); } }
  if (isNum(hrvDelta)) { signals++; if (hrvDelta <= -15) { score -= 2; reasons.push(`HRV ${Math.round(hrvDelta)} % unter deinem Normalwert`); } else if (hrvDelta <= -7) { score -= 1; reasons.push(`HRV leicht unter Normalwert (${Math.round(hrvDelta)} %)`); } else if (hrvDelta >= 5) score += 1; }
  const hv = hrvStatus(m, now);
  if (hv.enough && hv.status === 'below') { score -= 1; reasons.push(`HRV-Wochenschnitt unter deinem Normalbereich (${Math.round(hv.rolling)} ms)`); }
  if (isNum(rhrDelta)) { signals++; if (rhrDelta >= 5) { score -= 1; reasons.push(`Ruhepuls ${Math.round(rhrDelta)} bpm über Normalwert`); } }
  if (sleep && need) { signals++; if (sleep.value < need.value - 1.5) { score -= 1; reasons.push(`${(need.value - sleep.value).toFixed(1).replace('.', ',')} h weniger Schlaf als benötigt`); } }
  if (check) { signals++; const tired = Math.max(check.fatigue || 0, check.soreness || 0); if (tired >= 8) { score -= 1; reasons.push('Check-in: hohe Müdigkeit/Muskelkater'); } }
  // illness status from today's check-in, or carried over from one of the last 2 days
  const recent = (data.wellness || []).filter((c) => toDate(c.date) <= now && toDate(c.date) >= addDays(startOfDay(now), -2)).sort((a, b) => toDate(b.date) - toDate(a.date))[0];
  const illness = recent?.illness || '';
  if (illness === 'sick') {
    return { level: 'low', label: 'Krank – Pause', advice: 'Kein Training mit Intensität. Bei Fieber, Gliederschmerzen oder Symptomen unterhalb des Halses: ganz pausieren. Erst nach 24 h ohne Fieber langsam wieder einsteigen.', reasons: ['Check-in: krank'], illness, rec, hrv, hrvBase, hrvDelta, rhr, rhrBase, rhrDelta, sleep, need };
  }
  if (illness === 'coming') { signals++; score -= 2; reasons.unshift('Check-in: Krankheit kündigt sich an'); }
  if (illness === 'recovering') { signals++; reasons.unshift('Check-in: in Genesung – langsam steigern'); }
  if (!signals) return { level: null, label: 'Keine aktuellen Werte', advice: 'Für eine Einschätzung fehlen heutige WHOOP-Werte oder ein Check-in.', reasons, rec, hrv, hrvBase, hrvDelta, rhr, rhrBase, rhrDelta, sleep, need };
  let level = score <= -2 ? 'low' : score >= 1 && !reasons.length ? 'high' : 'medium';
  if (illness === 'recovering' && level === 'high') level = 'medium';
  const label = { high: 'Bereit für Intensität', medium: 'Normal trainieren', low: 'Eher locker / Erholung' }[level];
  const advice = { high: 'Gute Voraussetzungen für harte Einheiten (Sprint, schwere Sätze).', medium: 'Geplantes Training ist ok – bei harten Einheiten auf das Gefühl achten.', low: 'Heute eher locker (Z1–2, Technik) oder Erholung; harte Einheit ggf. verschieben.' }[level];
  return { level, label, advice: illness === 'coming' ? 'Erste Anzeichen: heute nur locker (Z1–2) oder Pause, viel schlafen, auf Symptome achten.' : illness === 'recovering' ? 'Nach Krankheit: die ersten Tage locker und kürzer, Intensität erst steigern, wenn Ruhepuls und HRV wieder normal sind.' : advice, reasons, illness, rec, hrv, hrvBase, hrvDelta, rhr, rhrBase, rhrDelta, sleep, need };
}
