# Funktionsstand – Performance by JW (Web)

Stand: 12.12.2026 · Version 1.0.0 · Datenmodell v1 · IndexedDB v2

Prüfung: 53 Unit-Tests (Node, `TZ=Europe/Berlin`) bestanden · Browser-Test (Chromium, iPhone-13-Emulation + Desktop) mit 21 Prüfungen bestanden, inkl. Offline-Neustart · alle 48 Ansichten ohne Konsolenfehler und ohne horizontales Überlaufen auf 390 px Breite.

Nicht geprüft: echtes iPhone/iPad-Safari, Installation über HTTPS, Bildschirmleser (VoiceOver), sehr große Datenmengen (> 5 Jahre).

## Fertig

| Bereich | Umfang |
|---|---|
| Fundament | PWA-Hülle, Router, Navigation (unten mobil, seitlich am Desktop), Designsystem, IndexedDB mit Migrationen, Repository-Schicht, Validierung |
| Schwimmen | Einheiten mit einzelnen Wiederholungen (Distanz, Lage, Intensität, Ziel-/Ist-Zeit, Pause, Zwischenzeiten, Zugfrequenz, Notiz, absolviert), Serien-Erfassung, geplant vs. absolviert, 25/50 m getrennt, RPE, Ermüdung, Technik |
| Kraft | Workouts mit Sätzen (Wdh., Gewicht, RIR, absolviert), Übung hinzufügen/kopieren, e1RM (Epley ≤ 12 Wdh.), Übungsübersicht |
| VBT | Erfassung je Wiederholung pro Satz, Bindung an Übung + Last, Geschwindigkeitsverlust je Satz, Verlauf je Übung/Last (nie zusammengelegt), Kaskaden beim Löschen |
| Pläne | Pläne mit Einheiten, Status, Umsetzung, Plan/Ist-Abgleich 1:1, Vorschau nächste 7 Tage, Periodisierungsgerüst |
| Wettkampf | Ergebnisse (offiziell / Zeittest / Staffel-Split getrennt), Splits, Reaktionszeit, Taper, Wettkampfziele mit Phase und Abstand, Sprintanalyse (Median der letzten 10) |
| Recovery | Täglicher Check-in (6 Skalen 1–10, Tastatur-bedienbar), Messwerte (HRV, Recovery, Ruhepuls, Schlaf, Strain, Atemfrequenz), nur vorhandene Werte werden gezeigt |
| Ernährung | Mahlzeiten mit Makros/Ballaststoffen, Tagesansicht, Ziel nur nach Freigabe, Vorschlag mit Begründung (nie automatisch aktiv), Energiebilanz nur mit Verbrauchswert, fehlende Tage ≠ 0 kcal |
| Körper | Gewicht, Körperfett, Muskelmasse, fettfreie Masse (abgeleitet nur am selben Tag), Wochenmittel nur ab 2 Messungen, Wiege-Erinnerung |
| Analyse | 28-Tage-Vergleich, Tempo-/Kraft-Progression, Zielzeiten-Treffer, Explorer (21 Metriken, Tage/Wochen, Abdeckung), Zusammenhänge mit r, n und „Korrelation ≠ Kausalität“, Wettkampf- und Ernährungsanalyse |
| Coach | Lokale, regelbasierte Empfehlungen mit Beobachtung/Begründung/Evidenz (annehmen/ausblenden), Chat zu eigenen Daten, Wochen-/30-Tage-/8-Wochen-/Athletenbericht, Plan-Check |
| Daten | JSON-Sicherung, Wiederherstellung mit Vorschau + Bestätigung, Swift-Export-Import, CSV-Export (9 Tabellen, Formelschutz), lokale Sicherungen (automatisch vor Überschreiben/Löschen), dauerhafter Speicher anfragbar, Erinnerung an Sicherungsdatei |
| Import | WHOOP-CSV, Hevy-CSV, Messwert-CSV; Prüf-Warteschlange mit Freigabe/Ablehnung, Dublettenschutz, Herkunftsprüfung |
| KI-Wochenbericht (v1.5) | KI-Coach → „KI-Bericht“: Ziel speichern, Projekt-Anweisungen für ein Claude-/ChatGPT-Projekt kopieren, Bericht der letzten 7/14/28 Tage (Tageswerte, Ø vs. 4 Wochen davor, Kraftsätze mit W/A/F, 1RM-Fortschritt, Schwimmzeiten, WHOOP-Workouts, Check-ins, Ernährung, Wettkampfziele, Datenlücken) teilen/kopieren/als Datei, Rohdaten als JSON; Kategorien abwählbar. Wöchentliche Erinnerung auf der Startseite plus Kalendereintrag (.ics, wiederkehrend mit Alarm). Kein automatischer Versand, keine Kosten. |
| Übersicht & Navigation (v1.6) | Startseite: „Heute“-Karte mit Bereitschaft (Recovery/HRV/Ruhepuls/Schlaf gegen eigenen 28-Tage-Schnitt), geplanten Einheiten und Wochenintensität. Training: Woche · Schwimmen · Kraft · Plan · Wettkampf. Analyse: Überblick · Kraft · Zonen · Erholung · Schwimmen · Körper & Ernährung · Explorer. KI-Coach: KI-Coach · Hinweise · Schnellfragen. Doppelte Karten entfernt. |
| WHOOP mehr Daten (v1.6) | WHOOP-Werte werden standardmäßig automatisch übernommen (abschaltbar), einmaliges Nachladen von 90 Tagen, Sync alle 2 h beim Öffnen. Neu: Tief-/REM-/Leichtschlaf, Wachzeit, Schlafbedarf, Schlafschuld, Störungen, max. Herzfrequenz aus dem Körperprofil. WHOOP-Schwimmeinheiten erscheinen ohne Protokoll; Details nur optional („Details optional“). |
| Herzfrequenzzonen (v1.6) | Minuten pro Woche in Locker (Z1–2) / Mittel (Z3) / Hart (Z4–5) je Sportart, Verteilung (polarisiert/pyramidal/schwellenbetont), Soll/Ist gegen Zonenziele des aktiven Plans. |
| Kraft-Kennzahlen (v1.6) | Geschätztes 1RM (Epley ≤ 12 Wdh.), relative Kraft (Kniebeuge, Trap-Bar/Kreuzheben, Klimmzug inkl. Körpergewicht, Bank, Schulterdrücken ÷ Körpergewicht), Zug:Druck, Unter-:Oberkörper, Sätze pro Muskelgruppe, Intensitätsbereiche, Belastung 7:28 Tage, VBT-Zusammenfassung. Einordnung nur als grobe Orientierung. |
| Plan mit KI (v1.6) | Plan → „Plan mit KI“: Anfrage (inkl. letzte 8 Wochen, ohne Namen) kopieren, Antwort (JSON) einfügen, prüfen, als neuer Plan speichern oder bestehenden Plan anpassen (Sicherung vorher). Enthält Wochenziele in Zonenminuten und Einheiten mit Zielzone. |
| Training importieren (v1.6) | Kraft → Import: Text einfügen (Hevy-Teilen-Text, „3x5 100kg“, „100x10, 110x10“, W/F-Kennzeichen, lbs), Vorschau, speichern. Plus Umwandlungs-Anfrage für eine externe KI. |
| Maximalkraft (v1.7) | Analyse → Kraft: Bestwerte aus dem Training für 30 Tage / 90 Tage / 12 Monate, Allzeit-Bestwert und **eigene Maximalwerte** (selbst eingetragen, getrennt gespeichert, nicht vermischt). Kennzahlen (relativ, Zug:Druck, Unter-:Oberkörper) werden automatisch aus den bewegten Gewichten berechnet; eigene Werte daneben. „Klimmzüge“ (Plural) wird erkannt. |
| Ausdauer-Zonen (v1.7) | WHOOP-Sportarten Rad, Ergometer, Laufen, Rudern usw. = „Rad, Ergo & Lauf“. Wochenziele und Soll/Ist gelten für Ausdauer (Schwimmen + Rad, Ergo & Lauf, ohne Kraft und Alltagsbewegung). Plan mit KI und KI-Bericht fragen nach Zonenminuten gesamt, je Sportart und je Einheit sowie nach einem Kraftschwerpunkt pro Woche; neue Einheitenart „Rad, Ergo & Lauf“. |
| Navigation (v1.7) | Training: Woche · Schwimmen · Kraft · Plan (Wettkämpfe darunter). Analyse: Überblick · Kraft · Ausdauer · Erholung (jeweils mit Unterauswahl; Explorer/Zusammenhänge über den Überblick). KI-Coach: KI-Bericht · Hinweise der App. |
| Zonen-Empfehlung (v1.8) | Jede Woche Zielminuten locker/mittel/hart für Ausdauer: aus dem Plan oder – ohne Planziel – von der App berechnet (Phase aus Plan oder nächstem Wettkampf, Basis = Ø der letzten 4 Wochen, max. +10 %, Verteilung je Phase). Tagesempfehlung nach Tagesform und offenen Minuten. Aufteilung Schwimmen / Rad-Ergo-Lauf. „Zonen erklärt“ mit Sprechtest, RPE, Beispielen und Hinweis auf niedrigere Herzfrequenz im Wasser. Auf Startseite, Training → Woche und Analyse → Ausdauer. |
| Belastung & HRV (v1.8) | Analyse → Erholung: Trainingsbelastung als Edwards-TRIMP aus WHOOP-Zonen, Verhältnis 7 : 28 Tage, Monotonie (Foster); HRV-7-Tage-Schnitt gegen persönlichen Normalbereich (60 Tage, ± 0,5 SD, nach Plews/AIS) – fließt auch in die Tagesform ein. |
| Schwimmtempo CSS (v1.8) | Analyse → Ausdauer → Schwimmzeiten: Critical Swim Speed aus 400-m- und 200-m-Zeit (oder aus Wettkampfzeiten) mit Tempo-Zonen pro 100 m. |
| Hevy live (v1.8) | Profil → Hevy: automatischer Import über den eigenen Cloudflare-Worker (Hevy Pro nötig). Hevy-Schlüssel nur als Worker-Secret HEVY_API_KEY, Zugriff nur mit App-Schlüssel (HEVY_APP_KEY, im Gerät). Erstabruf 12 Monate, danach Änderungen/Löschungen über /v1/workouts/events, beim Öffnen max. alle 30 min. Gleiche Einheit aus Text-Import wird ersetzt. Worker-Code muss einmal neu eingefügt werden. |
| Bedienung (v1.8) | Ruhigere Optik: weniger Kacheln, flache Kennzahlen, Startseite als Tagesübersicht (Tagesform-Leiste, Zonen-Empfehlung, Schnell-Erfassen als wischbare Leiste), sanfte Seitenübergänge. |
| Apple Health (v1.9) | Profil → Apple Health: Ernährung (z. B. Foodvisor) und Körpergewicht per iOS-Kurzbefehl (Zeilen „Typ;Datum;Wert;Einheit“), Übernahme per Zwischenablage, Datei oder Einfügen. Eine Tagessumme pro Tag (wird aktualisiert, nicht doppelt gezählt), angeschnittener ältester Tag überschreibt nicht. Web-Apps können Apple Health nicht direkt lesen. |
| Erinnerungen (v1.9) | Startseite: Sicherung fällig (≥ 7 Tage, Teilen-Dialog → „In Dateien sichern“), Gewicht älter als 14 Tage, Apple Health seit ≥ 3 Tagen nicht übernommen. |
| Datenfundament (v2.0) | Parameter-Katalog (`js/core/catalog.js`, > 100 Kennzahlen mit Bedeutung, Einheit, Messmethode, Richtung). `js/core/dataPoints.js` macht aus allen Daten selbstbeschreibende Messpunkte (Einheit, Zeitpunkt, Quelle, Methode, Trainingseinheit, Block/Phase, Qualität, Status, persönliche 28-Tage-Referenz, Ausreißer-Markierung). Export als JSON (mit Erklärungen) oder CSV unter Daten & Sicherung; Kennzahlen-Lexikon unter Profil. |
| Wettkampf-Datenbank (v2.1) | Training → Plan → Wettkämpfe & Ziele: Ansichten Bestzeiten (PB, SB ab 1. Sept., Ø Saison, Steigerung %, ggü. Vorsaison), Wettkämpfe (Datum, Name, Ort, Becken) und Qualifikationszeiten (Normen mit Abstand). Erfassung: Strecke 15–1500 m oder frei/Staffel, Lage, Ort, Lauf, Platz, Splits (auch Durchgangszeiten), Reaktionszeit, Taper (Vorschlag aus Plan), Bedingungen. Detail: 1. vs. 2. Hälfte, PB/SB, Rahmen am Wettkampftag (Recovery, HRV, Ruhepuls, Schlaf, Belastung, Phase, Check-in). |
| Energie-Übersicht (v2.2) | Home: „Energie gestern“ (gegessen, verbrannt, Bilanz, Protein) + 7-Tage-Kurzfazit. Analyse → Energie: Ø Aufnahme/Verbrauch/Bilanz/Grundumsatz/Training/Gewicht, Verlauf gegessen vs. verbrannt, Bilanz-Balken, erwartete vs. tatsächliche Gewichtsänderung (7700 kcal/kg), Zusammensetzung des Verbrauchs, Makroverteilung (% und g/kg), Gewicht + 7-Tage-Trend, Tagestabelle. Grundumsatz: Katch-McArdle (mit Körperfett) oder Mifflin-St Jeor (Profil: Größe, Geburtsjahr, Geschlecht). Heute zählt nicht zur Bilanz. |
| Tests & Diagnostik (v2.3) | Training → Tests: Sprungtest (CMJ, SJ, Drop Jump, Kontaktzeit → RSI, EUR), Krafttest 1/3/5/10RM (→ e1RM, relative Kraft), isometrische Kraft + RFD (→ N/kg), Laktat-Stufentest (Schwimmen oder Watt → Schwellen bei 2/4 mmol inkl. Puls), Spiroergometrie/VO₂max, FTP, Sprinttest, Schwimmökonomie (→ Strecke/Zug, Zugfrequenz, SWOLF), Beweglichkeit, Atmung & Lunge (→ Tiffeneau). Je Kennzahl Verlauf, Bestwert und besser/schlechter ggü. dem letzten Test (nur vergleichbarer Kontext). Gespeichert in den Einstellungen (`diagnostics`, im Backup enthalten), erscheint im Datenpunkt-Export. Körperanalyse → Körperwerte. |
| Lifestyle & Atemfrequenz (v2.4) | Check-in → „Alltag“ (optional): Koffein gestern, Alkohol gestern, Lern-/Prüfungsstress, Schritte, Prüfungsphase (wird vom letzten Check-in übernommen). Apple-Health-Import auch für Schritte und Koffein (Tageswerte, größerer Wert gewinnt). Analyse → Erholung: Atemfrequenz mit persönlichem Normalwert und Infekt-Frühwarnung (+1/min; zusätzlich Hinweis auf Home), „Alltag und Erholung“ vergleicht HRV/Recovery/Schlaf/Ruhepuls an Tagen mit und ohne Alkohol, viel Koffein, Prüfungsphase, hohem Lernstress (ab je 3 Tagen). |
| Berichte, Zusammenhänge, Profil, Prognose, Auffälligkeiten (v2.5) | KI-Coach → Berichte: Woche/Monat/Quartal/Saison mit Vor-/Zurück, Vergleich zum Zeitraum davor (laufende Woche: gleiche Anzahl Tage), „Das Wichtigste“ (Bestzeiten, Tests, deutliche Veränderungen, Auffälligkeiten). Analyse → Zusammenhänge: Training/Schlaf/Erholung/Ernährung/Körper/Alltag vs. Schwimm-, Wettkampf-, Kraft-, Sprungleistung (relativ zum Normalwert) und HRV/Recovery am Morgen danach; Spearman, oberes vs. unteres Drittel bzw. mit/ohne, ab 8 Tagen, je Bereich nur das stärkste Muster. Dein Profil: typische Merkmale (HRV-Bereich, Schlaf, Umfang, Intensitätsverteilung, Renneinteilung, Taper-Effekt, relative Kraft, Protein g/kg) + wichtigste Muster. Prognose: gewichteter Zeittrend je Strecke (Wettkampf + Zeittests, max. 0,5 %/Monat), Spanne, Chance aufs Ziel. Überblick: Auffälligkeiten der letzten 14 Tage (laufender Tag ausgenommen). |
| Testbatterie Schwimmen & Atmung (v2.6) | Training → Tests nach Energiesystem gruppiert, jeder Test mit Schritt-für-Schritt-Anleitung (Standard-Aufwärmen) und Wiederholungsintervall („fällig“-Hinweis): Schnelligkeit (15-m-Sprint 3×, Start & Unterwasser, Beinschlag 25 m), anaerob-laktazid (Laktatbildung 100 m max + Laktat 1/3/5/7 min, Laktattoleranz 6×50 m → Ermüdungsindex), aerob (CSS 400+200 → übernimmt Tempo-Zonen, T30, aerober Effizienztest Puls bei festem Tempo, Laktat-Stufentest), Atmung (BOLT, statisches Atemanhalten an Land + CO₂-Tabelle mit Sicherheitshinweis, Lunge). |
| KI-Antwort einfügen (v2.7) | KI-Coach → KI-Bericht → „4. KI-Antwort einfügen“: Die Projekt-Anweisungen verlangen von der KI eine Analyse getrennt nach Daten/Evidenz (nur mit Quellen-ID)/Interpretation/Hypothese/Datenlücken und am Ende einen festen JSON-Block `"pbjw": "ziele-update"` (Ernährungsziel, Wettkampfziele, Hinweise). Die App findet den Block auch zwischen anderen Code-Blöcken, prüft alle Werte (gleiche Regeln wie bei manueller Eingabe), ergänzt Teilwerte mit dem aktuellen Ziel, warnt bei großen Sprüngen (> 20 % kcal, > 5 % Zielzeit, Makros ≠ kcal, Datum in der Vergangenheit) und zeigt Vorher/Neu mit Begründung. Übernommen wird nur, was angehakt und bestätigt ist (nicht im Demo-Modus); Protokoll in der Einstellung `aiGoalUpdates` (letzte 20, im Backup). |
| Bedienung & Animationen (v2.8) | Seitenübergänge mit Richtung (View Transitions ab iOS 18: Detailseite gleitet von rechts herein, Zurück nach rechts hinaus, Bereichswechsel blendet über; Tab-Leiste bleibt stehen; ältere Browser: kurze Einblend-Animation mit Richtung). Zurück stellt die Scroll-Position wieder her. Speichern/Daten-Updates animieren nicht mehr (kein Flackern). Antipp-Rückmeldung für Knöpfe, Chips, Kacheln, Listen, Tabs. Markierung der Tab-Leisten gleitet zum neuen Tab. Diagramme bauen sich beim Öffnen auf (Linien zeichnen, Balken und Fortschrittsbalken wachsen). Dialoge fahren als Blatt von unten ein/aus, Meldungen gleiten ein/aus. Als Home-Bildschirm-App: vom linken Rand wischen = zurück (nur auf Seiten mit Zurück-Pfeil; kurzes oder senkrechtes Wischen bricht ab). „Bewegung reduzieren“ in iOS schaltet alles ab. Neues Modul `js/ui/motion.js`. |
| Kraft & Routinen (v1.4) | Routinen liegen direkt auf der Kraft-Seite. Satztypen W (Aufwärmen), A (Arbeitssatz), F (bis Muskelversagen) per Tipp auf die Satznummer – Aufwärmsätze zählen nicht in Volumen/Statistik. Pause pro Übung (Chip „Pause“ im Live-Training oder im Routinen-Editor), wird in der Routine und als Standard je Übung gemerkt. WHOOP-Krafteinheiten ohne erfasste Sätze erscheinen in der Trainingsliste („Sätze nachtragen“). |
| KI-Routinen (v1.4) | „Mit KI“: App baut eine Anfrage (Ziel, Tage, Dauer, Geräte, optional bisheriges Training/Routinen) zum Kopieren in eine beliebige KI-App; deren JSON-Antwort wird eingefügt, geprüft, als Vorschau gezeigt und gespeichert. Kein API-Schlüssel, keine Kosten, keine Daten verlassen das Gerät ohne Kopieren durch den Nutzer. |
| WHOOP-Werte (v1.4) | Zusätzlich SpO₂, Hauttemperatur, Schlafeffizienz, Schlafkonstanz, Tages-Ø-Herzfrequenz; Kalorien aus Zyklus (Schätzung). VO2max, Stress und WHOOP-Auswertungen bietet die offizielle API nicht. |
| Live-Krafttraining (v1.2) | Vollbild-Modus ohne Navigation: Satz für Satz abhaken, Werte vom letzten Mal als Vorschlag, Pausen-Timer mit Ton/Vibration (−15/+15/Weiter, Dauer wählbar), Bildschirm bleibt an (Wake Lock, wo unterstützt), Übungssuche, Training wiederholen; laufendes Training bleibt beim Schließen erhalten (localStorage) und wird beim Beenden als normales Kraftworkout gespeichert. Schnell-Erfassen auf Home kehrt nach Zurück/Speichern zur Startseite zurück. |
| Gym-Routinen (v1.3) | Routinen mit Übungen, Sätzen und Zielwerten, gruppiert nach Programm; „als Nächstes“ je Programm; Start direkt ins Live-Training (Ziele als Vorschlag); Routine aus bestehendem Training übernehmen. IndexedDB v3 mit eigenem Store, Teil der Sicherung. |
| WHOOP-Workouts (v1.3) | Abruf der WHOOP-Workouts (Ø/max. Herzfrequenz, Strain, Energie, Zeit in HF-Zonen) und automatische Zuordnung zu Kraft- und Schwimmtrainings (Start ±2 h, passende Sportart). Nachträglich über „Letzte 90 Tage abrufen“. Den Herzfrequenz-Verlauf liefert die WHOOP-API nicht. |
| WHOOP-Abruf (v1.1) | OAuth über eigenen Cloudflare Worker (`whoop/worker.js`, hält das Client Secret, speichert nichts); Abruf von Zyklen, Recovery und Schlaf (API v2) beim App-Start alle 6 h oder per Knopf; gleiche IDs wie CSV-Import → keine Dubletten; Werte gehen in die Prüf-Warteschlange oder optional direkt in die Daten. Tokens liegen nur im localStorage dieses Geräts und nicht in Sicherungen. |
| Sonstiges | Profil, Erinnerungen (in der App), Datenqualität, Demo-Modus in getrennter Datenbank, Datenschutz-Seite mit Datenminimierungs-Vorschau |

## Teilweise

- **Erinnerungen:** erscheinen beim Öffnen der App, nicht als Hintergrund-Benachrichtigung (siehe unten).
- **Geplante Einheiten im Plan:** Titel, Art, Meter, Dauer, Status editierbar; detaillierte geplante Wiederholungen/Sätze werden angezeigt, aber nicht im Plan-Editor bearbeitet.
- **Barrierefreiheit:** Tastaturbedienung, Labels, Fokus-Stil, Diagramme mit Tabellenansicht und Tastatur-Tooltip; nicht mit Screenreader auf echtem Gerät getestet.

## Offen (sinnvolle nächste Schritte)

- Kostenloses HTTPS-Hosting einrichten (nach deiner Zustimmung) und auf echtem iPhone testen.
- Lebensmitteldatenbank (z. B. Open-Food-Facts-Datei offline) – bewusst nicht ohne Zustimmung eingebunden.
- Vorlagen für wiederkehrende Schwimm-/Kraftprogramme.

## Technisch nicht möglich ohne native App oder Backend

| Funktion | Grund |
|---|---|
| Apple-Health-/HealthKit-Anbindung | Nur native iOS-Apps haben Zugriff. Web: Import über exportierte Dateien. |
| Hevy-/Enode-Live-Synchronisation | OAuth-Geheimnisse dürfen nicht im Browser liegen → bräuchte einen Server. Web: CSV-Import. (WHOOP: siehe Zwischendienst oben.) |
| WHOOP-Abruf im Hintergrund | Eine Web-App kann nicht zuverlässig im Hintergrund laufen; abgerufen wird beim Öffnen. |
| Push-Benachrichtigungen im Hintergrund | Braucht Push-Server (und auf iOS eine installierte HTTPS-Web-App). |
| Externe generative KI | Kostenpflichtig, API-Schlüssel braucht Server; nur mit ausdrücklicher Zustimmung. |
| Geräteübergreifender Abgleich | Braucht Server oder Cloud-Speicher; heute über Sicherungsdatei. |

## Abgleich mit der Swift-Referenz

| Swift (`Sources/PerformanceCore`) | Web |
|---|---|
| DomainModels, AthleteProfile | `js/core/model.js` |
| SQLiteDatabase, Repository, DatabaseLocation | `js/data/db.js`, `js/data/repo.js` |
| TrainingIntelligence, TrainingLoadReview, TrainingPlanning, PlannedTrainingPreview, TrainingPerformanceAnalytics, SwimTrainingQualityAnalytics, TrainingPeriodComparison | `js/core/analytics/training.js` |
| RacePerformanceAnalytics, SprintPerformanceAnalytics, CompetitionPreparation | `js/core/analytics/race.js` |
| VBTAnalytics | `js/core/analytics/vbt.js` |
| PerformanceInsights, PerformanceTrendAnalyzer, PerformanceExplorer | `js/core/analytics/insights.js` |
| NutritionIntelligence, BodyCompositionAnalytics, NutritionPerformanceReview | `js/core/analytics/nutrition.js` |
| CoachRecommendations, CoachContext, CoachChatEngine, CoachProviderBoundary, MonthlyPerformanceReport, AthletePerformanceReview, AdaptiveTrainingReview, DataQuality, PerformanceControlCenter | `js/core/analytics/coach.js` |
| DatabaseDiagnostics | Profil → Datenqualität (technische Prüfung) |
| ProviderIntegration (Import-Warteschlange) | `js/core/import/providers.js` + Repository |
| HealthKitImportService | nicht übertragbar (siehe oben) |
| Backend (OAuth-Server) | nicht übernommen – kein Backend in dieser Version |
