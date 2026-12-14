# Backlog – zurückgestellte Ideen

Dinge, die bewusst (noch) nicht gebaut oder vorerst entfernt wurden. Neueste oben.

| Idee | Warum zurückgestellt | Was es bräuchte |
|---|---|---|
| Wöchentlicher Bericht per E-Mail (zusätzlich zur GitHub-Sicherung) | Vorerst weggelassen (Nutzer-Entscheidung): Auswertung läuft über das GitHub-Daten-Repository, E-Mail nur nötig für Lesen im Postfach oder andere KI | Versand über den vorhandenen Cloudflare-Worker. Kostenlose Wege: (a) Cloudflare Email Routing + `send_email`-Binding – braucht eine eigene Domain bei Cloudflare, sendet nur an bestätigte eigene Adressen; (b) Resend Free (3.000 Mails/Monat) – ohne Domain nur an die eigene Konto-Adresse; API-Schlüssel nur als Worker-Secret. App schickt Bericht + Rohdaten-JSON wöchentlich (z. B. Sonntag) an den Worker, geschützt mit App-Schlüssel wie bei Hevy. **Entschieden:** keine eigene Domain → Weg (b) Resend. Nutzer legt eine eigene, getrennte E-Mail-Adresse nur für Trainingsdaten an (am Handy abrufbar) und registriert damit Resend. Inhalt: kompletter, vollständiger Bericht (Text + alle Rohdaten-JSON als Anhang). |
| Apnoe-/Tauchtests im Wasser (dynamisch) | Gefahr Schwimmbad-Blackout – nur an Land getestet | Nur unter Aufsicht; ggf. Trainer-Modus |
| Testtage im Trainingsplan automatisch einplanen | „Fällig“-Hinweis reicht vorerst | Plan-KI/Periodisierung um Testwochen erweitern |
| Alte feste Korrelationsliste (9 Paare, Pearson) | Ersetzt durch „Zusammenhänge“ (v2.5): alle Bereiche, Spearman, Leistung relativ zum eigenen Normalwert, Klartext | – (entfernt) |
| Alte Karten „Wochenbericht“ und „30-Tage-Bericht“ im Coach | Ersetzt durch Berichte Woche/Monat/Quartal/Saison (v2.5); 8-Wochen-Verlauf und Gesamtbild sind eingeklappt noch da | – (entfernt) |
| Prognose aus Trainingszeiten/CSS (nicht nur Wettkampf + Zeittests) | Trainingswiederholungen sind zu kontextabhängig für eine ehrliche Vorhersage | Standardisierte Testserien (z. B. 4×50 max) über Monate |
| Statistische Korrektur für viele Vergleiche (Mehrfachtests) | Für Laien schwer verständlich; Hinweistext + Schwelle (r ≥ 0,3, ≥ 8 Tage, spürbarer Effekt) reichen vorerst | Permutationstest oder FDR-Korrektur |
| Prüfungsphasen als Zeitraum (von–bis) planen | Check-in-Häkchen (wird übernommen) reicht vorerst | Eigener Kalender-Eintrag „Prüfungsphase“ |
| Energieversorgung (Ernährungs-Timing, Kohlenhydrat-Periodisierung) | Vom Nutzer selbst als „hat Zeit“ markiert | Mahlzeiten mit Uhrzeit vs. Training, Regeln je Einheit |
| RFD, Peak/Mean Power, Geschwindigkeitsverlust automatisch | Braucht den externen Sensor (kommt noch) | Sensor-Anbindung; bis dahin manuell im Test-Modul |
| Jahresvergleich der Trainingsplanung | Sinnvoll erst ab ≥ 1 Saison Daten in der App | Pläne + Ist-Werte je Saison nebeneinander |
| Kurzbefehl als fertige Datei | iOS importiert nur signierte Kurzbefehle (Mac nötig) | Mac mit `shortcuts sign` oder iCloud-Link des Nutzers |
| Direktes Lesen von Apple Health | Web-Apps haben keinen HealthKit-Zugriff | Eigene iOS-App (Apple-Entwicklerkonto, 99 €/Jahr) |
| Barcode-Scanner (Open Food Facts) | Foodvisor + Apple Health deckt Ernährung ab | Kamera-Barcode + Open-Food-Facts-Abfrage |
