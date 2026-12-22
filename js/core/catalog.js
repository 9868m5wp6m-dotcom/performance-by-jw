// Parameter catalog: what every value in the app means. Each data point the app stores or derives points to one
// entry here (label, unit, category, explanation, how it is measured, and whether higher or lower is better).
// Used by the glossary page, the data export for external AI tools and the test/diagnostics module.
import { SUBSTANCES, canLog } from './supplements/catalog.js';

export const CATEGORIES = {
  recovery: 'Erholung & Schlaf', body: 'Körper', nutrition: 'Ernährung & Energie', load: 'Trainingsbelastung',
  swim: 'Schwimmen (Training)', race: 'Wettkampf', strength: 'Kraft', power: 'Schnellkraft & Explosivkraft',
  endurance: 'Ausdauer-Diagnostik', mobility: 'Beweglichkeit', wellness: 'Wohlbefinden', lifestyle: 'Lifestyle & Alltag'
};

const P = (category, label, unit, description, { method = '', better = null, decimals = 1 } = {}) => ({ category, label, unit, description, method, better, decimals });

export const PARAMETERS = {
  // ---- Erholung & Schlaf (WHOOP) ----
  recoveryScore: P('recovery', 'Recovery', '%', 'Tagesform-Score von WHOOP aus HRV, Ruhepuls, Schlaf und Atemfrequenz.', { method: 'WHOOP-Algorithmus, morgens', better: 'higher', decimals: 0 }),
  hrv: P('recovery', 'HRV (RMSSD)', 'ms', 'Herzfrequenzvariabilität im Schlaf. Höher als dein Normalbereich = gut erholt; deutlich darunter = Belastung, Stress oder Krankheit.', { method: 'WHOOP, Tiefschlafphasen', better: 'higher', decimals: 0 }),
  restingHeartRate: P('recovery', 'Ruhepuls', 'bpm', 'Niedrigster stabiler Puls im Schlaf. Erhöht bei Ermüdung, Hitze, Alkohol oder Infekt.', { method: 'WHOOP, Schlaf', better: 'lower', decimals: 0 }),
  respiratoryRate: P('recovery', 'Atemfrequenz', 'Atemzüge/min', 'Atemzüge pro Minute im Schlaf. Sehr stabil; ein Anstieg um ≥ 1 kündigt oft einen Infekt an.', { method: 'WHOOP, Schlaf', better: 'lower' }),
  spo2: P('recovery', 'Blutsauerstoff', '%', 'Sauerstoffsättigung im Schlaf.', { method: 'WHOOP, Schlaf', better: 'higher', decimals: 0 }),
  skinTemperature: P('recovery', 'Hauttemperatur', '°C', 'Hauttemperatur im Schlaf; Abweichungen vom Normalwert deuten auf Infekt oder Zyklus hin.', { method: 'WHOOP, Schlaf' }),
  sleepDuration: P('recovery', 'Schlafdauer', 'h', 'Tatsächlich geschlafene Zeit (ohne Wachphasen).', { method: 'WHOOP', better: 'higher' }),
  sleepNeed: P('recovery', 'Schlafbedarf', 'h', 'Von WHOOP berechneter Bedarf inkl. Schlafschuld und Belastung.', { method: 'WHOOP' }),
  sleepDebt: P('recovery', 'Schlafschuld', 'h', 'Fehlender Schlaf der letzten Nächte.', { method: 'WHOOP', better: 'lower' }),
  sleepQuality: P('recovery', 'Schlafleistung', '%', 'Geschlafen ÷ Bedarf.', { method: 'WHOOP', better: 'higher', decimals: 0 }),
  sleepEfficiency: P('recovery', 'Schlafeffizienz', '%', 'Anteil der Zeit im Bett, in der du geschlafen hast.', { method: 'WHOOP', better: 'higher', decimals: 0 }),
  sleepConsistency: P('recovery', 'Schlafkonstanz', '%', 'Wie gleichmäßig Einschlaf- und Aufwachzeiten sind.', { method: 'WHOOP', better: 'higher', decimals: 0 }),
  deepSleep: P('recovery', 'Tiefschlaf', 'h', 'Tiefschlaf (SWS) – wichtig für körperliche Regeneration.', { method: 'WHOOP', better: 'higher' }),
  remSleep: P('recovery', 'REM-Schlaf', 'h', 'REM-Schlaf – wichtig für Lernen und Technik.', { method: 'WHOOP', better: 'higher' }),
  lightSleep: P('recovery', 'Leichtschlaf', 'h', 'Leichtschlafphasen.', { method: 'WHOOP' }),
  awakeTime: P('recovery', 'Wachzeit im Bett', 'h', 'Wache Zeit zwischen Einschlafen und Aufstehen.', { method: 'WHOOP', better: 'lower' }),
  sleepDisturbances: P('recovery', 'Schlafstörungen', 'Anzahl', 'Anzahl der Aufwachphasen.', { method: 'WHOOP', better: 'lower', decimals: 0 }),
  strain: P('load', 'Strain (Tag)', '0–21', 'WHOOP-Tagesbelastung aus Herz-Kreislauf-Beanspruchung (logarithmisch).', { method: 'WHOOP' }),
  dayAverageHeartRate: P('recovery', 'Ø Herzfrequenz (Tag)', 'bpm', 'Durchschnittspuls über den ganzen Tag.', { method: 'WHOOP' }),
  // ---- Körper ----
  bodyWeight: P('body', 'Körpergewicht', 'kg', 'Morgens nüchtern gemessen ist am vergleichbarsten. Basis für relative Kraft und Ernährungsziele.', { method: 'Waage / Apple Health / manuell' }),
  bodyFatPercent: P('body', 'Körperfett', '%', 'Fettanteil am Körpergewicht. Messmethode (BIA, DEXA, Caliper) immer gleich halten.', { method: 'BIA-Waage / DEXA / Caliper', better: 'lower' }),
  fatFreeMass: P('body', 'Fettfreie Masse', 'kg', 'Gewicht ohne Fett (Muskeln, Knochen, Wasser).', { method: 'berechnet oder gemessen', better: 'higher' }),
  muscleMass: P('body', 'Muskelmasse', 'kg', 'Skelettmuskelmasse.', { method: 'BIA / DEXA', better: 'higher' }),
  // ---- Ernährung & Energie ----
  caloriesConsumed: P('nutrition', 'Kalorienaufnahme', 'kcal', 'Gegessene Energie pro Tag.', { method: 'Mahlzeiten / Apple Health (z. B. Foodvisor)', decimals: 0 }),
  caloriesExpended: P('nutrition', 'Energieverbrauch gesamt', 'kcal', 'Gesamtverbrauch pro Tag (Grundumsatz + Alltag + Training).', { method: 'WHOOP (Schätzung aus Puls)', decimals: 0 }),
  energyBalance: P('nutrition', 'Energiebilanz', 'kcal', 'Aufnahme − Verbrauch. Negativ = Defizit, positiv = Überschuss.', { method: 'berechnet', decimals: 0 }),
  basalMetabolicRate: P('nutrition', 'Grundumsatz', 'kcal', 'Verbrauch in völliger Ruhe.', { method: 'Mifflin-St-Jeor bzw. Katch-McArdle (mit Körperfett)', decimals: 0 }),
  trainingCalories: P('nutrition', 'Trainingsverbrauch', 'kcal', 'Energie der aufgezeichneten Trainingseinheiten.', { method: 'WHOOP-Workouts', decimals: 0 }),
  proteinGrams: P('nutrition', 'Protein', 'g', 'Eiweiß pro Tag. Richtwert Kraft-/Schnellkraftsport 1,6–2,2 g/kg.', { method: 'Mahlzeiten / Apple Health', decimals: 0 }),
  proteinPerKg: P('nutrition', 'Protein je kg', 'g/kg', 'Protein ÷ Körpergewicht.', { method: 'berechnet', better: 'higher' }),
  carbohydrateGrams: P('nutrition', 'Kohlenhydrate', 'g', 'Kohlenhydrate pro Tag. Richtwert bei viel Training 5–8 g/kg.', { method: 'Mahlzeiten / Apple Health', decimals: 0 }),
  fatGrams: P('nutrition', 'Fett', 'g', 'Fett pro Tag.', { method: 'Mahlzeiten / Apple Health', decimals: 0 }),
  fiberGrams: P('nutrition', 'Ballaststoffe', 'g', 'Ballaststoffe pro Tag.', { method: 'Mahlzeiten / Apple Health', decimals: 0 }),
  // ---- Trainingsbelastung ----
  trimp: P('load', 'Trainingsbelastung (TRIMP)', 'Punkte', 'Minuten je Pulszone × Zonennummer (Edwards). Misst die innere Belastung.', { method: 'berechnet aus WHOOP-Zonen', decimals: 0 }),
  sessionRpeLoad: P('load', 'Session-RPE-Last', 'AU', 'Anstrengung (1–10) × Dauer in Minuten (Foster).', { method: 'berechnet', decimals: 0 }),
  activityMinutes: P('load', 'Trainingsdauer', 'min', 'Dauer einer aufgezeichneten Einheit.', { method: 'WHOOP', decimals: 0 }),
  activityStrain: P('load', 'Strain (Einheit)', '0–21', 'WHOOP-Belastung einer Einheit.', { method: 'WHOOP' }),
  activityAvgHR: P('load', 'Ø Puls (Einheit)', 'bpm', 'Durchschnittspuls einer Einheit.', { method: 'WHOOP', decimals: 0 }),
  activityMaxHR: P('load', 'Max. Puls (Einheit)', 'bpm', 'Höchster Puls einer Einheit.', { method: 'WHOOP', decimals: 0 }),
  activityCalories: P('load', 'Energie (Einheit)', 'kcal', 'Energieverbrauch einer Einheit.', { method: 'WHOOP', decimals: 0 }),
  zoneMinutesLow: P('load', 'Minuten locker (Z1–2)', 'min', 'Zeit in Zone 1–2 (50–70 % HFmax).', { method: 'WHOOP', decimals: 0 }),
  zoneMinutesModerate: P('load', 'Minuten mittel (Z3)', 'min', 'Zeit in Zone 3 (70–80 % HFmax).', { method: 'WHOOP', decimals: 0 }),
  zoneMinutesHigh: P('load', 'Minuten hart (Z4–5)', 'min', 'Zeit in Zone 4–5 (> 80 % HFmax).', { method: 'WHOOP', decimals: 0 }),
  // ---- Schwimmen ----
  swimMeters: P('swim', 'Schwimmumfang', 'm', 'Absolvierte Meter einer Einheit.', { method: 'Protokoll', decimals: 0 }),
  swimRpe: P('swim', 'Anstrengung (RPE)', '1–10', 'Subjektive Anstrengung der Einheit.', { method: 'Eigenangabe', decimals: 0 }),
  strengthRpe: P('strength', 'Anstrengung Krafttraining (RPE)', '1–10', 'Subjektive Anstrengung der ganzen Krafteinheit (nicht pro Satz).', { method: 'Eigenangabe', decimals: 0 }),
  strokesPerLength: P('swim', 'Züge pro Bahn', 'Züge', 'Armzüge pro Bahn bei gleichem Tempo. Weniger Züge bei gleichem Tempo = jeder Zug trägt weiter (bessere Technik bzw. Ökonomie). Nur bei gleicher Beckenlänge, Lage und gleichem Tempo vergleichen.', { method: 'Zählen (1 Zug = 1 Arm)', better: 'lower', decimals: 1 }),
  swimRepTime: P('swim', 'Wiederholungszeit', 's', 'Gestoppte Zeit einer Wiederholung (Strecke und Lage im Kontext).', { method: 'Stoppuhr / Trainer', better: 'lower', decimals: 2 }),
  swimRepPace: P('swim', 'Tempo je 100 m', 's/100 m', 'Zeit hochgerechnet auf 100 m.', { method: 'berechnet', better: 'lower', decimals: 2 }),
  strokeRate: P('swim', 'Zugfrequenz', 'Züge/min', 'Armzüge pro Minute.', { method: 'Stoppuhr / Sensor' }),
  distancePerStroke: P('swim', 'Strecke pro Zug', 'm', 'Zurückgelegte Meter pro Armzug – Maß für Effizienz.', { method: 'Bahnlänge ÷ Zugzahl', better: 'higher', decimals: 2 }),
  swolf: P('swim', 'SWOLF', 'Punkte', 'Zeit + Zugzahl für eine Bahn. Niedriger = ökonomischer (nur bei gleichem Tempo vergleichen).', { method: 'Zeit + Züge je Bahn', better: 'lower', decimals: 0 }),
  css: P('swim', 'Critical Swim Speed', 's/100 m', 'Schwellentempo aus 400-m- und 200-m-Test: 200 ÷ (t400 − t200).', { method: 'Test 400 m + 200 m', better: 'lower', decimals: 2 }),
  maxSpeed: P('swim', 'Maximale Schwimmgeschwindigkeit', 'm/s', 'Strecke ÷ beste Zeit im kurzen Maximalsprint (alaktisch).', { method: 'Sprinttest', better: 'higher', decimals: 2 }),
  time100Max: P('swim', '100 m maximal (Laktattest)', 's', 'Zeit im 100-m-Maximaltest zur Laktatbildung.', { method: 'Laktatbildungstest', better: 'lower', decimals: 2 }),
  lactatePeak: P('swim', 'Laktat-Spitzenwert nach Maximaltest', 'mmol/l', 'Höchster Laktatwert 1–7 min nach maximaler Belastung. Hoch = große anaerobe (laktazide) Kapazität; bei Ausdauerfokus sinkt er oft.', { method: 'Laktatmessung Ohr/Finger', decimals: 1 }),
  repeatSprintMean: P('swim', 'Ø Zeit Wiederholungssprints', 's', 'Durchschnitt der maximalen 50-m-Wiederholungen im Laktattoleranztest.', { method: 'Laktattoleranztest', better: 'lower', decimals: 2 }),
  fatigueIndex: P('swim', 'Ermüdungsindex', '%', 'Wie stark die Zeiten über die Serie abfallen: (langsamste − schnellste) ÷ schnellste. Niedrig = gute Laktattoleranz.', { method: 'berechnet', better: 'lower', decimals: 1 }),
  time400: P('swim', '400 m maximal', 's', 'Zeit im 400-m-Test (CSS-Test, aerob-anaerobe Leistung).', { method: 'CSS-Test', better: 'lower', decimals: 2 }),
  time200: P('swim', '200 m maximal', 's', 'Zeit im 200-m-Test (CSS-Test).', { method: 'CSS-Test', better: 'lower', decimals: 2 }),
  t30Distance: P('swim', 'T30-Strecke', 'm', 'Strecke in 30 Minuten Dauerschwimmen so weit wie möglich.', { method: 'T30-Test', better: 'higher', decimals: 0 }),
  t30Pace: P('swim', 'T30-Tempo', 's/100 m', 'Durchschnittstempo im T30 – sehr nah an der aeroben Schwelle.', { method: 'berechnet', better: 'lower', decimals: 2 }),
  ctrlHrEnd: P('swim', 'Kontrollserie: Puls nach 4 × 200 m', 'bpm', 'Puls direkt nach der Kontrollserie im immer gleichen Tempo. Sinkt er über Monate, ist die aerobe Fitness besser.', { method: 'Kontrollserie', better: 'lower', decimals: 0 }),
  hrRecovery60: P('swim', 'Erholungspuls (Abfall in 60 s)', 'bpm', 'Um wie viele Schläge der Puls in der ersten Minute nach der Belastung fällt. Größerer Abfall = schnellere Erholung des Herz-Kreislauf-Systems (gut belegter Fitnessmarker).', { method: 'Kontrollserie: Puls direkt danach − 60 s später', better: 'higher', decimals: 0 }),
  ctrlSpl: P('swim', 'Kontrollserie: Züge pro Bahn', 'Züge', 'Armzüge pro Bahn auf der letzten 200 der Kontrollserie. Weniger Züge bei gleichem Tempo = bessere Technik/Ökonomie.', { method: 'Zählen (1 Zug = 1 Arm)', better: 'lower', decimals: 1 }),
  ctrlRpe: P('swim', 'Kontrollserie: Anstrengung', '1–10', 'Wie schwer sich das feste Tempo angefühlt hat. Fühlt sich dasselbe Tempo leichter an, ist das ein Zeichen von Anpassung.', { method: 'Eigenangabe', better: 'lower', decimals: 0 }),
  ctrlPace100: P('swim', 'Kontrollserie: Ø Tempo je 100 m', 's', 'Tatsächlich geschwommenes Tempo der 4 × 200 m. Wichtig zur Kontrolle: Puls und Züge sind nur bei gleichem Tempo vergleichbar.', { method: 'berechnet aus den Zeiten', decimals: 1 }),
  ctrlSprintMean: P('swim', 'Kontrollserie: Ø 4 × 50 m max', 's', 'Durchschnitt der vier maximalen 50er – Geschwindigkeitsausdauer.', { method: 'berechnet', better: 'lower', decimals: 2 }),
  ctrlDropOff: P('swim', 'Kontrollserie: Abfall über 4 × 50 m', '%', 'Wie stark die 50er-Zeiten abfallen: (langsamste − schnellste) ÷ schnellste. Niedrig = gute Geschwindigkeitsausdauer.', { method: 'berechnet', better: 'lower', decimals: 1 }),
  hrAtPace: P('swim', 'Puls bei festem Tempo', 'bpm', 'Puls direkt nach 200-m-Wiederholungen in immer gleichem Tempo. Sinkt er, ist die aerobe Fitness besser.', { method: 'Aerober Effizienztest', better: 'lower', decimals: 0 }),
  kick25: P('swim', 'Beinschlag 25 m maximal', 's', 'Zeit für 25 m nur Beine (Stromlinie, ohne Brett).', { method: 'Beinschlagtest', better: 'lower', decimals: 2 }),
  underwaterDistance: P('swim', 'Unterwasserstrecke nach Start', 'm', 'Distanz bis zum Auftauchen nach dem Startsprung.', { method: 'Bahnmarkierung / Video', better: 'higher', decimals: 1 }),
  startTime15: P('swim', 'Startzeit bis 15 m', 's', 'Vom Startsignal bis der Kopf die 15-m-Marke passiert.', { method: 'Stoppuhr / Video', better: 'lower', decimals: 2 }),
  breathsPer50: P('swim', 'Atemzüge auf 50 m', 'Atemzüge', 'Atemzüge auf 50 m im Wettkampftempo (Atemmuster).', { method: 'Zählen / Video', decimals: 0 }),
  bolt: P('endurance', 'BOLT (CO₂-Toleranz)', 's', 'Body Oxygen Level Test: nach normalem Ausatmen Nase zu, Zeit bis zum ersten deutlichen Atemreiz. Unter 20 s = niedrige, über 40 s = hohe CO₂-Toleranz.', { method: 'Stoppuhr, in Ruhe', better: 'higher', decimals: 0 }),
  co2Table: P('endurance', 'CO₂-Tabelle geschafft', 'Runden', 'Anzahl geschaffter Runden der CO₂-Tabelle an Land (8 Runden, Haltezeit gleich, Pause sinkt).', { method: 'Atemtraining an Land', better: 'higher', decimals: 0 }),
  // ---- Wettkampf ----
  raceTime: P('race', 'Endzeit', 's', 'Offizielle Zeit, Zeittest oder Staffel-Split (immer getrennt gewertet).', { method: 'elektronische / Hand-Zeitnahme', better: 'lower', decimals: 2 }),
  raceSplit: P('race', 'Zwischenzeit', 's', 'Zeit für eine Teilstrecke.', { method: 'Zeitnahme', better: 'lower', decimals: 2 }),
  raceReaction: P('race', 'Reaktionszeit', 's', 'Zeit vom Startsignal bis zum Verlassen des Blocks.', { method: 'Startblock-Sensor', better: 'lower', decimals: 2 }),
  raceHalfDiff: P('race', 'Differenz 2. − 1. Hälfte', 's', 'Positiv = zweite Hälfte langsamer. Typisch 100 m Kraul: +1,5 bis +3 s.', { method: 'berechnet aus Splits', decimals: 2 }),
  // ---- Kraft ----
  e1rm: P('strength', 'Geschätztes 1RM', 'kg', 'Maximalkraft geschätzt aus Gewicht × Wiederholungen (Epley).', { method: 'berechnet aus Sätzen', better: 'higher' }),
  tonnage: P('strength', 'Volumen (Tonnage)', 'kg', 'Summe Gewicht × Wiederholungen aller Arbeitssätze.', { method: 'berechnet', decimals: 0 }),
  workingSets: P('strength', 'Arbeitssätze', 'Sätze', 'Anzahl der Arbeitssätze (ohne Aufwärmen).', { method: 'Protokoll', decimals: 0 }),
  rm1: P('strength', '1RM (getestet)', 'kg', 'Höchstes Gewicht für genau 1 saubere Wiederholung.', { method: 'Krafttest', better: 'higher' }),
  rm3: P('strength', '3RM', 'kg', 'Höchstes Gewicht für 3 Wiederholungen.', { method: 'Krafttest', better: 'higher' }),
  rm5: P('strength', '5RM', 'kg', 'Höchstes Gewicht für 5 Wiederholungen.', { method: 'Krafttest', better: 'higher' }),
  rm10: P('strength', '10RM', 'kg', 'Höchstes Gewicht für 10 Wiederholungen (Kraftausdauer-nah).', { method: 'Krafttest', better: 'higher' }),
  maxReps: P('strength', 'Max. Wiederholungen', 'Wdh.', 'Wiederholungen bis zum Versagen bei festem Gewicht (z. B. Klimmzüge) – Kraftausdauer.', { method: 'Test', better: 'higher', decimals: 0 }),
  relativeStrength: P('strength', 'Relative Kraft', '× KG', 'Maximalkraft ÷ Körpergewicht.', { method: 'berechnet', better: 'higher', decimals: 2 }),
  isometricForce: P('strength', 'Maximale isometrische Kraft', 'N', 'Höchste Kraft gegen festen Widerstand (z. B. IMTP).', { method: 'Kraftmessplatte / Zugsensor', better: 'higher', decimals: 0 }),
  manualMax: P('strength', 'Eigener Maximalwert', 'kg', 'Selbst eingetragener Bestwert.', { method: 'Eigenangabe', better: 'higher' }),
  // ---- Schnellkraft ----
  meanVelocity: P('power', 'Mittlere Geschwindigkeit', 'm/s', 'Mittlere Hantelgeschwindigkeit der konzentrischen Phase.', { method: 'VBT-Sensor / Kamera', better: 'higher', decimals: 2 }),
  peakVelocity: P('power', 'Spitzengeschwindigkeit', 'm/s', 'Höchste Hantelgeschwindigkeit.', { method: 'VBT-Sensor', better: 'higher', decimals: 2 }),
  meanPower: P('power', 'Mittlere Leistung', 'W', 'Mittlere Leistung der konzentrischen Phase.', { method: 'VBT-Sensor', better: 'higher', decimals: 0 }),
  peakPower: P('power', 'Spitzenleistung', 'W', 'Höchste Leistung.', { method: 'VBT-Sensor', better: 'higher', decimals: 0 }),
  velocityLoss: P('power', 'Geschwindigkeitsverlust', '%', 'Abfall von der schnellsten zur letzten Wiederholung eines Satzes. > 20–25 % = viel Ermüdung.', { method: 'VBT-Sensor', better: 'lower', decimals: 0 }),
  rfd: P('power', 'Kraftanstiegsrate (RFD)', 'N/s', 'Wie schnell Kraft aufgebaut wird (z. B. 0–200 ms).', { method: 'Kraftmessplatte', better: 'higher', decimals: 0 }),
  cmjHeight: P('power', 'Sprunghöhe CMJ', 'cm', 'Countermovement Jump (Hände an der Hüfte). Wöchentlich gemessen ein guter Ermüdungsmarker.', { method: 'Sprungmatte / App (My Jump) / Kraftplatte', better: 'higher' }),
  sjHeight: P('power', 'Sprunghöhe Squat Jump', 'cm', 'Sprung aus der Hocke ohne Ausholbewegung.', { method: 'Sprungmatte / App', better: 'higher' }),
  dropJumpHeight: P('power', 'Sprunghöhe Drop Jump', 'cm', 'Sprung nach Niedersprung von einer Box.', { method: 'Sprungmatte / App', better: 'higher' }),
  groundContactTime: P('power', 'Bodenkontaktzeit', 'ms', 'Kontaktzeit beim Drop Jump.', { method: 'Sprungmatte / App', better: 'lower', decimals: 0 }),
  rsi: P('power', 'Reactive Strength Index', 'm/s', 'Sprunghöhe ÷ Bodenkontaktzeit (Drop Jump). Reaktivkraft.', { method: 'berechnet', better: 'higher', decimals: 2 }),
  eur: P('power', 'Eccentric Utilization Ratio', '', 'CMJ ÷ Squat Jump. Wie gut die Ausholbewegung genutzt wird (≈ 1,1 typisch).', { method: 'berechnet', decimals: 2 }),
  isometricForceRel: P('power', 'Isometrische Kraft relativ', 'N/kg', 'Maximale isometrische Kraft ÷ Körpergewicht.', { method: 'berechnet', better: 'higher', decimals: 1 }),
  vitalCapacity: P('endurance', 'Vitalkapazität', 'l', 'Maximal ausatembares Luftvolumen nach tiefster Einatmung.', { method: 'Spirometer', better: 'higher', decimals: 2 }),
  fev1: P('endurance', 'Einsekundenkapazität (FEV1)', 'l', 'In der ersten Sekunde maximal ausgeatmete Luft.', { method: 'Spirometer', better: 'higher', decimals: 2 }),
  tiffeneau: P('endurance', 'Tiffeneau-Index', '%', 'FEV1 ÷ Vitalkapazität. Unter ~70 % kann auf eine Atemwegsverengung hinweisen (ärztlich abklären).', { method: 'berechnet', decimals: 0 }),
  peakFlow: P('endurance', 'Peak Flow', 'l/min', 'Maximaler Ausatemstrom.', { method: 'Peak-Flow-Meter', better: 'higher', decimals: 0 }),
  breathHold: P('endurance', 'Atem anhalten', 's', 'Statisches Atemanhalten (nur an Land und nie allein im Wasser üben).', { method: 'Stoppuhr', better: 'higher', decimals: 0 }),
  // ---- Ausdauer-Diagnostik ----
  vo2max: P('endurance', 'VO₂max', 'ml/kg/min', 'Maximale Sauerstoffaufnahme pro kg.', { method: 'Spiroergometrie', better: 'higher' }),
  vo2maxAbs: P('endurance', 'VO₂max absolut', 'l/min', 'Maximale Sauerstoffaufnahme gesamt.', { method: 'Spiroergometrie', better: 'higher', decimals: 2 }),
  maxHeartRate: P('endurance', 'Max. Herzfrequenz', 'bpm', 'Höchster gemessener Puls im Ausbelastungstest.', { method: 'Stufentest', decimals: 0 }),
  veMax: P('endurance', 'Max. Atemminutenvolumen', 'l/min', 'Eingeatmete Luft pro Minute bei Ausbelastung.', { method: 'Spiroergometrie', decimals: 0 }),
  rerMax: P('endurance', 'RER max.', '', 'Respiratorischer Quotient bei Ausbelastung (> 1,10 = gut ausbelastet).', { method: 'Spiroergometrie', decimals: 2 }),
  lactateMax: P('endurance', 'Max. Laktat', 'mmol/l', 'Höchster Laktatwert nach Ausbelastung.', { method: 'Laktatmessung', decimals: 1 }),
  lt2Speed: P('endurance', 'Leistung bei 4 mmol (Rad/Ergo)', 'W', 'Interpoliert aus dem Laktat-Stufentest (anaerobe Schwelle, 4-mmol-Methode).', { method: 'Stufentest + Laktat', better: 'higher', decimals: 0 }),
  lt2Pace: P('endurance', 'Schwimmtempo bei 4 mmol', 's/100 m', 'Interpoliert aus dem Laktat-Stufentest im Wasser (anaerobe Schwelle).', { method: 'Stufentest + Laktat', better: 'lower', decimals: 2 }),
  lt1Pace: P('endurance', 'Schwimmtempo bei 2 mmol', 's/100 m', 'Interpoliert aus dem Stufentest im Wasser (aerobe Schwelle).', { method: 'Stufentest + Laktat', better: 'lower', decimals: 2 }),
  lt1HeartRate: P('endurance', 'Puls bei 2 mmol', 'bpm', 'Herzfrequenz an der aeroben Schwelle.', { method: 'Stufentest + Laktat', decimals: 0 }),
  power20: P('endurance', '20-min-Leistung', 'W', 'Durchschnittsleistung im 20-Minuten-Test.', { method: '20-min-Test Rad/Ergo', better: 'higher', decimals: 0 }),
  lt1Speed: P('endurance', 'Leistung bei 2 mmol (Rad/Ergo)', 'W', 'Interpoliert aus dem Stufentest (aerobe Schwelle).', { method: 'Stufentest + Laktat', better: 'higher', decimals: 0 }),
  lt2HeartRate: P('endurance', 'Puls bei 4 mmol', 'bpm', 'Herzfrequenz an der anaeroben Schwelle.', { method: 'Stufentest + Laktat', decimals: 0 }),
  ftp: P('endurance', 'FTP (Rad/Ergo)', 'W', 'Schwellenleistung ≈ 95 % der 20-min-Leistung.', { method: '20-min-Test', better: 'higher', decimals: 0 }),
  sprintTime: P('endurance', 'Sprintzeit', 's', 'Zeit für eine kurze Sprintstrecke (z. B. 15 m, 25 m).', { method: 'Zeitnahme', better: 'lower', decimals: 2 }),
  // ---- Beweglichkeit ----
  sitAndReach: P('mobility', 'Sit-and-Reach', 'cm', 'Rumpfbeuge im Sitzen (Fußsohlen = 0).', { method: 'Messbox', better: 'higher' }),
  shoulderFlexion: P('mobility', 'Schulterbeweglichkeit', '°', 'Schulterflexion (Arme über Kopf).', { method: 'Goniometer / App', better: 'higher', decimals: 0 }),
  ankleDorsiflexion: P('mobility', 'Sprunggelenk (Knie-zur-Wand)', 'cm', 'Abstand Zehen–Wand, bei dem das Knie die Wand noch berührt.', { method: 'Maßband', better: 'higher' }),
  // ---- Wohlbefinden ----
  fatigue: P('wellness', 'Müdigkeit', '1–10', 'Allgemeine Müdigkeit (1 = frisch).', { method: 'Check-in', better: 'lower', decimals: 0 }),
  soreness: P('wellness', 'Muskelkater', '1–10', 'Muskelkater (1 = keiner).', { method: 'Check-in', better: 'lower', decimals: 0 }),
  motivation: P('wellness', 'Motivation', '1–10', 'Motivation (10 = sehr hoch).', { method: 'Check-in', better: 'higher', decimals: 0 }),
  legFatigue: P('wellness', 'Beinermüdung', '1–10', 'Beinermüdung (1 = frisch).', { method: 'Check-in', better: 'lower', decimals: 0 }),
  upperBodyFatigue: P('wellness', 'Oberkörperermüdung', '1–10', 'Oberkörperermüdung (1 = frisch).', { method: 'Check-in', better: 'lower', decimals: 0 }),
  sleepQualitySubjective: P('wellness', 'Schlafqualität (gefühlt)', '1–10', 'Eigene Einschätzung (10 = sehr gut).', { method: 'Check-in', better: 'higher', decimals: 0 }),
  // ---- Lifestyle ----
  steps: P('lifestyle', 'Schritte', 'Schritte', 'Alltagsbewegung pro Tag.', { method: 'iPhone / Apple Health / WHOOP', decimals: 0 }),
  caffeineMg: P('lifestyle', 'Koffein', 'mg', 'Koffein pro Tag (Tasse Kaffee ≈ 80–100 mg). Spät am Tag verschlechtert es oft den Schlaf.', { method: 'Check-in / Apple Health', decimals: 0 }),
  alcoholDrinks: P('lifestyle', 'Alkohol', 'Getränke', 'Standardgetränke pro Tag (0,33 l Bier ≈ 1). Senkt HRV und Schlafqualität deutlich.', { method: 'Check-in', better: 'lower', decimals: 0 }),
  studyStress: P('lifestyle', 'Lern-/Prüfungsstress', '1–10', 'Belastung durch Lernen, Prüfungen, Arbeit (1 = keiner).', { method: 'Check-in', better: 'lower', decimals: 0 }),
  examPhase: P('lifestyle', 'Prüfungsphase', 'ja/nein', 'Tag liegt in einer Lern- oder Prüfungsphase.', { method: 'Check-in', decimals: 0 }),
  illness: P('lifestyle', 'Krank / kündigt sich an', 'ja/nein', 'Check-in-Status „kündigt sich an“ oder „krank“. Solche Tage werden aus den Leistungs-Zusammenhängen herausgenommen.', { method: 'Check-in', decimals: 0 }),
  complaintMax: P('wellness', 'Stärkste Beschwerde', '0–10', 'Stärkster angegebener Schmerz an diesem Tag (0 = keine Beschwerden). Zeigt z. B., ob Beschwerden nach Belastungsspitzen kommen.', { method: 'Check-in', better: 'lower', decimals: 0 }),
  complaintPain: P('wellness', 'Beschwerden je Körperstelle', '1–10', 'Schmerzstärke an einer Körperstelle (Kontext = Stelle). Wiederkehrende Stellen bei Trainer oder Physio ansprechen.', { method: 'Check-in', better: 'lower', decimals: 0 }),
  supp_creatine: P('lifestyle', 'Kreatin genommen', 'ja/nein', 'Kreatin am Vortag eingenommen (Check-in).', { method: 'Check-in', decimals: 0 }),
  supp_magnesium: P('lifestyle', 'Magnesium genommen', 'ja/nein', 'Magnesium (Bisglycinat) am Vortag/Vorabend eingenommen.', { method: 'Check-in', decimals: 0 }),
  supp_vitaminD: P('lifestyle', 'Vitamin D3 + K2 genommen', 'ja/nein', 'Vitamin D3 + K2 am Vortag eingenommen.', { method: 'Check-in', decimals: 0 }),
  supp_ashwagandha: P('lifestyle', 'Ashwagandha genommen', 'ja/nein', 'Ashwagandha am Vortag eingenommen.', { method: 'Check-in', decimals: 0 }),
  supp_melatonin: P('lifestyle', 'Melatonin genommen', 'ja/nein', 'Melatonin am Vorabend eingenommen.', { method: 'Check-in', decimals: 0 }),
  lateCaffeine: P('lifestyle', 'Koffein nach 14 Uhr', 'ja/nein', 'Koffein am Nachmittag/Abend des Vortags. Verkürzt oft den Schlaf.', { method: 'Check-in', better: 'lower', decimals: 0 }),
  lateMeal: P('lifestyle', 'Spätes großes Essen', 'ja/nein', 'Große Mahlzeit weniger als 2 h vor dem Schlafen.', { method: 'Check-in', better: 'lower', decimals: 0 }),
  dose_creatine_amount: P('lifestyle', 'Kreatin Menge', 'g', 'Eingenommene Menge Kreatin am Vortag.', { method: 'Check-in (Standarddosis oder Tagesangabe)', decimals: 1 }),
  dose_magnesium_amount: P('lifestyle', 'Magnesium Menge', 'mg', 'Eingenommenes Magnesium am Vortag (Bezug siehe Kontext: reines Magnesium oder ganze Verbindung).', { method: 'Check-in (Standarddosis oder Tagesangabe)', decimals: 0 }),
  dose_vitaminD_d3: P('lifestyle', 'Vitamin D3 Menge', 'I.E.', 'Vitamin D3 am Vortag, umgerechnet in I.E. (1 µg = 40 I.E.).', { method: 'Check-in (Standarddosis oder Tagesangabe)', decimals: 0 }),
  dose_vitaminD_k2: P('lifestyle', 'Vitamin K2 Menge', 'µg', 'Vitamin K2 am Vortag.', { method: 'Check-in (Standarddosis oder Tagesangabe)', decimals: 0 }),
  dose_ashwagandha_amount: P('lifestyle', 'Ashwagandha Menge', 'mg', 'Ashwagandha am Vortag.', { method: 'Check-in (tägliche Abfrage)', decimals: 0 }),
  dose_melatonin_amount: P('lifestyle', 'Melatonin Menge', 'mg', 'Melatonin am Vorabend.', { method: 'Check-in (tägliche Abfrage)', decimals: 1 }),
  sprintMeters: P('swim', 'Sprintmeter', 'm', 'Sprintmeter einer Schwimmeinheit (eingetragen oder Summe der Sprint-Wiederholungen).', { method: 'Schwimmeinheit', decimals: 0 }),
  swimFatigue: P('swim', 'Ermüdung nach dem Schwimmen', '1–10', 'Wie erschöpft du nach der Einheit warst (1 = frisch, 10 = völlig erschöpft).', { method: 'Schwimmeinheit', better: 'lower', decimals: 0 }),
  sessionDuration: P('swim', 'Dauer der Einheit', 'min', 'Selbst eingetragene Dauer einer Einheit (Schwimmen oder Kraft, siehe Kontext). Ohne Eintrag nutzt die App die WHOOP-Dauer.', { method: 'Eingabe', decimals: 0 }),
  startTime15: P('swim', 'Start: Zeit bis 15 m', 's', 'Zeit vom Startsignal bis 15 m.', { method: 'Stoppuhr / Video', better: 'lower', decimals: 2 }),
  startReaction: P('swim', 'Start: Reaktionszeit', 's', 'Zeit vom Signal bis zum Verlassen des Blocks.', { method: 'Stoppuhr / Video / Anlage', better: 'lower', decimals: 2 }),
  startBreakout: P('swim', 'Start: Auftauchweite', 'm', 'Distanz bis zum Auftauchen nach dem Start.', { method: 'Video / Bahnmarkierung', better: 'higher', decimals: 1 }),
  startDolphinKicks: P('swim', 'Start: Delfinkicks', 'Anzahl', 'Delfinkicks unter Wasser nach dem Start.', { method: 'Zählen / Video', decimals: 0 })
};

// Supplemente: Für jede eintragbare Substanz gibt es automatisch einen Parameter `intake_<id>`.
// So erscheinen Einnahmen im Lexikon, im Rohdaten-Export und in den Zusammenhängen, ohne dass
// der Katalog bei jedem neuen Eintrag von Hand nachgezogen werden muss.
for (const s of SUBSTANCES) {
  if (!canLog(s)) continue;
  PARAMETERS[`intake_${s.id}`] = P('lifestyle', `${s.name} eingenommen`, s.unit || 'mg',
    `Im Supplemente-Tagebuch erfasste Tagesmenge ${s.name}.`,
    { method: 'Supplemente-Tagebuch', decimals: s.unit === 'g' ? 1 : 0 });
}

/** Maps a stored measurement kind to its catalog key (identical names except the subjective sleep score). */
export const paramFor = (key) => PARAMETERS[key] || null;

export function formatParamValue(key, value) {
  const p = PARAMETERS[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: p ? p.decimals : 2 }).format(value);
}

export const ORIGIN_METHOD = {
  whoop: 'WHOOP-Armband', appleHealth: 'Apple Health', hevy: 'Hevy-App', manual: 'manuelle Eingabe', demo: 'Beispieldaten',
  openFoodFacts: 'Open Food Facts', bls: 'Bundeslebensmittelschlüssel', other: 'Import', computed: 'in der App berechnet',
  'text-import': 'Text-Import (Hevy)'
};
