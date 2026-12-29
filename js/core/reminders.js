// Erinnerungen: die beiden festen (Check-in, Schwimmdokumentation) und beliebig viele eigene.
// Reine Funktionen, damit sie in Node geprüft werden können – die Oberfläche und der Service
// Worker benutzen dieselbe Logik, damit beide dieselbe Erinnerung zur selben Minute meinen.
//
// Absicht beim Zuschnitt: Der Text einer Erinnerung verlässt das Gerät NIE. Nach draußen geht
// nur, zu welcher Minute an welchen Wochentagen überhaupt etwas ansteht (siehe pushSchedule).
import { uuid } from './util.js';

export const WEEKDAYS = [[1, 'Mo'], [2, 'Di'], [3, 'Mi'], [4, 'Do'], [5, 'Fr'], [6, 'Sa'], [0, 'So']];
export const MAX_CUSTOM = 30;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const isTime = (t) => TIME_RE.test(String(t || ''));

/** Prüft eine eigene Erinnerung und gibt sie aufgeräumt zurück. Wirft mit Klartext-Meldung. */
export function cleanCustomReminder(input) {
  const text = String(input?.text || '').trim().replace(/\s+/g, ' ');
  if (!text) throw new Error('Bitte einen Text für die Mitteilung eingeben.');
  if (text.length > 120) throw new Error('Der Text ist zu lang (höchstens 120 Zeichen).');
  if (!isTime(input?.time)) throw new Error('Bitte eine Uhrzeit zwischen 00:00 und 23:59 wählen.');
  const weekdays = [...new Set((Array.isArray(input?.weekdays) ? input.weekdays : [])
    .map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return {
    id: String(input?.id || '').trim() || uuid(),
    text,
    time: input.time,
    weekdays, // leer = jeden Tag
    enabled: input?.enabled !== false
  };
}

/** Die gespeicherte Liste aufräumen; kaputte Einträge fliegen raus statt die App zu blockieren. */
export function cleanCustomList(list) {
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    try { out.push(cleanCustomReminder(r)); } catch { /* unbrauchbarer Eintrag wird übergangen */ }
    if (out.length >= MAX_CUSTOM) break;
  }
  return out;
}

/**
 * Alle Erinnerungen in einer Form, inklusive der beiden festen. `reminders` ist das, was
 * repo.reminders() liefert. Die festen behalten ihre Kennung, damit ein Antippen der Mitteilung
 * auf die passende Seite führen kann.
 */
export function allReminders(reminders) {
  const r = reminders || {};
  const fixed = [];
  if (r.dailyCheckIn?.enabled && isTime(r.dailyCheckIn.time)) {
    fixed.push({ id: 'dailyCheckIn', text: 'Täglicher Check-in', time: r.dailyCheckIn.time, weekdays: [], enabled: true, link: '#/recovery/checkin', fixed: true });
  }
  if (r.swimDocumentation?.enabled && isTime(r.swimDocumentation.time)) {
    const wd = Array.isArray(r.swimDocumentation.weekdays) ? r.swimDocumentation.weekdays : [];
    fixed.push({ id: 'swimDocumentation', text: 'Schwimmtraining dokumentieren', time: r.swimDocumentation.time, weekdays: wd, enabled: true, link: '#/training/swim/new', fixed: true });
  }
  return [...fixed, ...cleanCustomList(r.custom).map((c) => ({ ...c, link: '#/home', fixed: false }))];
}

const onDay = (rem, weekday) => !rem.weekdays.length || rem.weekdays.includes(weekday);

/**
 * Welche Erinnerungen genau zu dieser Minute anstehen. `date` ist Ortszeit des Geräts.
 * `toleranceMin` erlaubt eine kleine Verspätung – eine Mitteilung, die eine Minute zu spät
 * ankommt, soll trotzdem den richtigen Text zeigen.
 */
export function dueReminders(reminders, date, { toleranceMin = 2 } = {}) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return allReminders(reminders).filter((rem) => {
    if (!rem.enabled) return false;
    const [h, m] = rem.time.split(':').map(Number);
    const at = h * 60 + m;
    // Nur nach hinten tolerant: eine Erinnerung darf nie zu früh kommen.
    const late = minutes - at;
    if (late < 0 || late > toleranceMin) return false;
    // Über Mitternacht hinweg gibt es keine Toleranz nötig, weil 00:00 selbst getroffen wird.
    return onDay(rem, date.getDay());
  });
}

/**
 * Was der Worker wissen muss, um anzuklopfen: nur Uhrzeiten und Wochentage – keine Texte.
 * Gleiche Uhrzeiten werden zusammengefasst, damit nie zwei Mitteilungen für dieselbe Minute
 * rausgehen (das Gerät zeigt dann beide Texte).
 */
export function pushSchedule(reminders) {
  const byTime = new Map();
  for (const rem of allReminders(reminders)) {
    if (!rem.enabled) continue;
    const prev = byTime.get(rem.time);
    // Ein leeres Wochentags-Feld heißt „jeden Tag“ und schluckt alles andere zu dieser Zeit.
    // Sortiert, damit bei gleichem Inhalt immer dieselbe Datei herauskommt und das
    // Daten-Repository keine Änderung bekommt, die keine ist.
    if (!prev) byTime.set(rem.time, rem.weekdays.length ? [...new Set(rem.weekdays)].sort() : []);
    else if (prev.length && rem.weekdays.length) byTime.set(rem.time, [...new Set([...prev, ...rem.weekdays])].sort());
    else byTime.set(rem.time, []);
  }
  return [...byTime.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([t, d]) => ({ t, d }));
}
