// Schwimmeinheiten aus Text: ein Trainingsplan, wie man ihn aufschreibt oder von einer KI bekommt,
// wird in einzelne Wiederholungen übersetzt. Das Gegenstück zu `text.js` (Kraft), nur fürs Wasser.
//
// Erkannte Schreibweisen (eine Serie je Zeile):
//   "8 x 50 Freistil GA2, P 15"   ·  "4x100 Lagen Schwelle 1:25"   ·  "2 x 4 x 50 Sprint"
//   "400 Freistil locker"          ·  "Einschwimmen 400"            ·  "200 Beine"
//   "6 x 100 auf 1:40"             ·  "8x50m Kraul P:20"            ·  "10 × 25 Antritt"
// Pausen: "P 15", "P:15", "Pause 20", "Pause 20s", "20 s Pause", "auf 1:40" (Abgangszeit), "@1:40".
// Zielzeit: "1:25", "1:25,5", "0:58", "58s" – wenn es nicht als Pause oder Abgang gekennzeichnet ist.
//
// Bewusst zurückhaltend: Was nicht sicher erkennbar ist, wird NICHT geraten, sondern als Hinweis
// gemeldet. Lieber eine Zeile, die der Nutzer selbst nachträgt, als eine erfundene Serie.
import { makeSwimRep, STROKES, INTENSITIES } from '../model.js';
import { findDate } from './text.js';

/** Schwimmarten und ihre Schreibweisen. Längere Wörter zuerst, damit "Rückenlage" vor "Rücken" greift. */
const STROKE_WORDS = [
  ['butterfly', ['schmetterling', 'delfin', 'delphin', 'butterfly', 'fly', 'schmett']],
  ['backstroke', ['rückenlage', 'rueckenlage', 'rücken', 'ruecken', 'backstroke', 'back']],
  ['breaststroke', ['brustlage', 'brust', 'breaststroke', 'breast']],
  ['individualMedley', ['lagen', 'medley', 'im']],
  ['kick', ['beinarbeit', 'beine', 'kick', 'kicks', 'bein']],
  ['freestyle', ['freistil', 'kraul', 'freestyle', 'free', 'crawl', 'fr']]
];

/** Intensitäten und ihre Schreibweisen. */
const INTENSITY_WORDS = [
  ['recovery', ['regeneration', 'regenerativ', 'reko', 'locker', 'ruhig', 'easy', 'ausschwimmen', 'einschwimmen', 'warm-up', 'warmup', 'cool-down', 'cooldown']],
  ['technique', ['technik', 'koordination', 'drill', 'drills', 'tech', 'koord']],
  ['aerobic1', ['ga1', 'grundlage 1', 'grundlagenausdauer 1', 'en1', 'aerob 1']],
  ['aerobic2', ['ga2', 'grundlage 2', 'grundlagenausdauer 2', 'en2', 'aerob 2', 'aerob']],
  ['threshold', ['schwelle', 'threshold', 'ans', 'en3', 'tempo']],
  ['vo2max', ['vo2max', 'vo₂max', 'vo2', 'vo₂']],
  ['lactate', ['laktat', 'lactate', 'lakt']],
  ['sprint', ['sprint', 'antritt', 'maximal', 'all-out', 'allout', 'schnelligkeit']],
  ['strength', ['kraft', 'widerstand', 'zugseil', 'paddles', 'parachute', 'bremse']]
];

const fold = (s) => String(s).toLowerCase().replace(/[–—]/g, '-').replace(/×/g, 'x').trim();

/** "1:25", "1:25,5", "58", "58,2" → Sekunden. Null, wenn es keine Zeit ist. */
export function parseSwimTime(raw) {
  const t = String(raw).replace(',', '.').trim();
  const m = t.match(/^(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (m) { const sec = Number(m[2]); return sec < 60 ? Number(m[1]) * 60 + sec : null; }
  if (/^\d{1,3}(\.\d+)?$/.test(t)) { const v = Number(t); return v > 0 ? v : null; }
  return null;
}

/** Findet die Beckenlänge im ganzen Text ("25-m-Becken", "50m Bahn", "Kurzbahn"). */
export function findCourse(text) {
  const t = fold(text);
  if (/\b(50)\s*-?\s*m\s*-?\s*(becken|bahn)|langbahn|50er\s*becken/.test(t)) return 50;
  if (/\b(25)\s*-?\s*m\s*-?\s*(becken|bahn)|kurzbahn|25er\s*becken/.test(t)) return 25;
  return null;
}

/**
 * Kopfzeilen: Datum, Wochentag, Beckenangabe. Darin stehen Zahlen, die sonst als Serie durchgingen
 * („25 m Becken" wäre eine 25-m-Wiederholung). Eine Zeile mit „x" dazwischen ist nie eine Kopfzeile.
 */
export function isHeaderLine(raw) {
  const line = fold(raw);
  if (/\d\s*x\s*\d/.test(line)) return false;
  return /becken|bahn|kurzbahn|langbahn/.test(line)
    || /\b\d{1,2}\.\d{1,2}\.\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/.test(line)
    || /^(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)/.test(line);
}

function strokeOf(line) {
  for (const [key, words] of STROKE_WORDS) {
    for (const w of words) {
      // "im" nur als eigenes Wort, sonst würde jedes "im Wasser" zu Lagen.
      if (new RegExp(`(^|[^a-zäöüß])${w}([^a-zäöüß]|$)`, 'i').test(line)) return key;
    }
  }
  return null;
}

function intensityOf(line) {
  for (const [key, words] of INTENSITY_WORDS) {
    for (const w of words) if (line.includes(w)) return key;
  }
  return null;
}

/**
 * Eine einzelne Zeile deuten. Gibt `{ count, distance, stroke, intensity, rest, target, sendOff }`
 * zurück oder null, wenn die Zeile keine Serie ist (Überschrift, leer, Kommentar).
 */
export function parseSwimLine(raw) {
  // Aufzählungszeichen weg – aber vorsichtig: „4 x 100" darf seine 4 nicht verlieren. Eine Zahl
  // gilt nur dann als Listenpunkt, wenn direkt ein Punkt oder eine Klammer folgt („1. ", „2) ").
  const line = fold(raw).replace(/^\s*(?:[-•*·–]+\s*|\d{1,2}[.)]\s+)/, '');
  if (!line) return null;
  if (isHeaderLine(line)) return null;

  // Erst Zeiten herauslösen, damit "8 x 50" nicht mit "1:25" durcheinandergerät.
  let rest = null; let target = null; let sendOff = null;
  let work = line;

  // Pause: "p 15", "p:15", "pause 20", "pause 20 s", "20 s pause", "15er pause"
  const restM = work.match(/\b(?:p|pause|rest)\s*:?\s*(\d{1,2}:\d{2}|\d{1,3})\s*(?:s|sek|sekunden)?\b/)
    || work.match(/\b(\d{1,3})\s*(?:s|sek|sekunden)?\s*pause\b/);
  if (restM) { rest = parseSwimTime(restM[1]); work = work.replace(restM[0], ' '); }

  // Abgangszeit: "auf 1:40", "@1:40", "start alle 1:40"
  const sendM = work.match(/\b(?:auf|@|alle|start alle|abgang)\s*:?\s*(\d{1,2}:\d{2}(?:[.,]\d+)?)\b/);
  if (sendM) { sendOff = parseSwimTime(sendM[1]); work = work.replace(sendM[0], ' '); }

  // Zielzeit: eine übrige Zeit mit Doppelpunkt, oder "in 58s"
  const timeM = work.match(/\b(\d{1,2}:\d{1,2}(?:[.,]\d+)?)\b/) || work.match(/\bin\s+(\d{1,3}(?:[.,]\d+)?)\s*(?:s|sek)\b/);
  if (timeM) { target = parseSwimTime(timeM[1]); work = work.replace(timeM[0], ' '); }

  // Jetzt die Mengenangabe. "2 x 4 x 50" = 8 x 50; "8 x 50" = 8 x 50; "400" = 1 x 400.
  // Klammern fallen weg, damit auch „3 x (4 x 50 Rücken)" als zwölf Wiederholungen gelesen wird.
  work = work.replace(/[()[\]{}]/g, ' ');
  let count = 1; let distance = null;
  const nested = work.match(/\b(\d{1,2})\s*x\s*(\d{1,2})\s*x\s*(\d{2,4})\s*m?\b/);
  const simple = work.match(/\b(\d{1,3})\s*x\s*(\d{2,4})\s*m?\b/);
  const plain = work.match(/\b(\d{2,4})\s*m\b/) || work.match(/^(\d{2,4})\b/) || work.match(/\b(\d{2,4})\b/);
  if (nested) { count = Number(nested[1]) * Number(nested[2]); distance = Number(nested[3]); }
  else if (simple) { count = Number(simple[1]); distance = Number(simple[2]); }
  else if (plain) { distance = Number(plain[1]); }
  if (!distance || distance < 15 || distance > 10000 || count < 1 || count > 200) return null;

  return {
    count, distance,
    stroke: strokeOf(line),
    intensity: intensityOf(line),
    rest: rest ?? null,
    target: target ?? null,
    sendOff: sendOff ?? null,
    text: String(raw).trim()
  };
}

/**
 * Den ganzen Text in eine Einheit übersetzen.
 * `completed` legt fest, ob es eine geplante (false) oder absolvierte (true) Einheit wird.
 * Rückgabe: `{ session, warnings, unparsed }` – `session` ist noch nicht gespeichert und kann
 * in der Vorschau geprüft werden.
 */
export function parseSwimText(text, { completed = false, now = new Date() } = {}) {
  const warnings = []; const unparsed = []; const reps = [];
  const lines = String(text || '').split(/\r?\n/);

  let lastStroke = null; let lastIntensity = null; let title = '';
  let noStroke = 0; let noIntensity = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const p = parseSwimLine(line);
    if (!p) {
      // Die erste sinnvolle Zeile ohne Serie ist der Titel.
      const header = isHeaderLine(line);
      if (!title && !header && line.length <= 80 && !/^[#>_*\s-]*$/.test(line)) title = line.replace(/^#+\s*/, '').replace(/[*_#]/g, '').trim();
      else if (!header && line.length > 3 && /\d/.test(line)) unparsed.push(line);
      continue;
    }
    // Fehlt die Lage oder die Intensität, gilt die der Zeile davor – so wie man es auch liest
    // („8 x 50 Freistil GA2" und darunter „8 x 50" meint dieselbe Lage).
    const warmOrCool = /ein\s?schwimmen|aus\s?schwimmen|warm-?up|cool-?down/i.test(p.text);
    // Nach einer Beinserie und beim Ein-/Ausschwimmen wird nichts vererbt: „Ausschwimmen 200"
    // direkt unter „200 Beine" meint Schwimmen, nicht weiter Beine.
    if (warmOrCool) lastStroke = null;
    const stroke = p.stroke || lastStroke || 'freestyle';
    const intensity = p.intensity || lastIntensity || 'aerobic1';
    lastStroke = p.stroke === 'kick' ? null : (p.stroke || lastStroke);
    if (p.intensity) lastIntensity = p.intensity;

    // Abgangszeit: Die App kennt nur Pause. Pause = Abgang − Zielzeit, wenn beides dasteht.
    let restSeconds = p.rest;
    if (restSeconds == null && p.sendOff != null) {
      restSeconds = p.target != null ? Math.max(0, Math.round(p.sendOff - p.target)) : null;
      if (restSeconds == null) warnings.push(`„${p.text}“: Abgangszeit erkannt, aber ohne Zielzeit lässt sich die Pause daraus nicht berechnen – Pause bleibt 0.`);
    }

    for (let i = 0; i < p.count; i++) {
      reps.push(makeSwimRep({
        distanceMeters: p.distance, stroke, intensity,
        targetSeconds: completed ? null : p.target,
        actualSeconds: completed ? p.target : null,
        restSeconds: Math.round(restSeconds || 0),
        completed
      }));
    }
    if (!p.stroke && !lastStroke) noStroke++;
    if (!p.intensity && !lastIntensity) noIntensity++;
  }

  if (!reps.length) return { session: null, warnings, unparsed, error: 'In diesem Text konnte ich keine Serien erkennen. Erwartet werden Zeilen wie „8 x 50 Freistil GA2, P 15“.' };

  const date = findDate(text) || now;
  const course = findCourse(text);
  const session = {
    date: date.toISOString(),
    courseMeters: course || 25,
    title: title || 'Schwimmeinheit',
    reps,
    planned: !completed,
    starts: [],
    notes: ''
  };
  if (noStroke) warnings.push(`${noStroke === 1 ? 'Eine Serie' : `${noStroke} Serien`} ohne erkennbare Lage – als Freistil eingetragen.`);
  if (noIntensity) warnings.push(`${noIntensity === 1 ? 'Eine Serie' : `${noIntensity} Serien`} ohne erkennbare Intensität – als GA1 eingetragen.`);
  if (!course) warnings.push('Keine Beckenlänge im Text gefunden – 25 m angenommen. In der Vorschau änderbar.');
  if (!findDate(text)) warnings.push('Kein Datum im Text gefunden – heute angenommen. In der Vorschau änderbar.');
  if (unparsed.length) warnings.push(`${unparsed.length} Zeile(n) mit Zahlen konnte ich nicht deuten: ${unparsed.slice(0, 3).map((x) => `„${x}“`).join(', ')}${unparsed.length > 3 ? ' …' : ''}`);
  return { session, warnings, unparsed };
}

export { STROKES, INTENSITIES };
