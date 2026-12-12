# Performance by JW – Web-App (PWA)

**Your Personal Athlete OS** – mobile-first Web-App für Schwimm- und Krafttraining, VBT, Recovery, Ernährung, Körperwerte, Wettkämpfe, Analyse und einen lokalen, regelbasierten Coach.

- Reines HTML, CSS und JavaScript (ES-Module). Keine Frameworks, kein Build-Schritt, keine CDN-Abhängigkeiten.
- **Alle Daten bleiben lokal** im Browser (IndexedDB). Kein Konto, kein Server, keine Cloud, kein Tracking.
- Funktioniert offline (Service Worker) und lässt sich als App installieren (über HTTPS).
- Die Swift-Referenz im Projektordner bleibt unverändert und dient als fachliche Spezifikation.

## Lokal starten

Voraussetzung: Python 3 (auf macOS vorinstalliert) – oder jeder andere statische Webserver.

```bash
cd web
python3 -m http.server 8080
```

Dann im Browser öffnen: <http://localhost:8080>

> Die Datei `index.html` direkt per Doppelklick (`file://`) zu öffnen funktioniert **nicht**, weil Browser ES-Module und Service Worker dort blockieren.

Im selben WLAN vom iPhone/iPad aus testen: `python3 -m http.server 8080 --bind 0.0.0.0` und `http://<IP-des-Rechners>:8080` öffnen. Ohne HTTPS gibt es dort keinen Offline-Cache und keine Installation – die Daten werden aber trotzdem lokal im Browser gespeichert.

## Auf dem iPhone installieren

Safari installiert Web-Apps („Zum Home-Bildschirm“) mit Offline-Funktion nur, wenn sie über **HTTPS** ausgeliefert werden. Dafür reicht ein kostenloses statisches Hosting des Ordners `web/` (z. B. GitHub Pages, Cloudflare Pages, Netlify – jeweils im kostenlosen Tarif). Das ist **nicht eingerichtet**, weil es ein externes Konto erfordert; vor jeder Einrichtung wird gefragt.

Wichtig: Das Hosting liefert nur die App-Dateien aus. Deine Trainingsdaten werden nie hochgeladen – sie liegen weiterhin nur im Speicher des jeweiligen Geräts. Jede installierte Web-App hat auf iOS einen eigenen Speicher: Daten aus Safari wandern nicht automatisch mit → über **Profil → Daten & Sicherung** exportieren und importieren.

## Tests

```bash
cd web
TZ=Europe/Berlin node --test 'tests/*.test.mjs'
```

Node.js ≥ 20, keine Abhängigkeiten. Die Zeitzone wird festgelegt, damit Tages- und Wochengrenzen (inkl. Sommerzeit) reproduzierbar geprüft werden.

Optionaler Browser-Test (braucht Playwright/Chromium, Server muss laufen):

```bash
node tests/e2e/browser.e2e.cjs http://127.0.0.1:8080/
```

## Ordnerstruktur

| Pfad | Inhalt |
|---|---|
| `index.html`, `manifest.webmanifest`, `sw.js`, `icons/` | App-Hülle, PWA-Manifest, Offline-Cache, Icons |
| `css/app.css` | Designsystem (Dark Premium, Electric Blue), Layout, Komponenten |
| `js/app.js` | Start, Router, Navigation, Service-Worker-Registrierung |
| `js/core/` | Fachlogik ohne Browser-APIs (in Node testbar) |
| `js/core/model.js` | Datenmodell, Labels, Validierung (Feldnamen kompatibel zur Swift-Version) |
| `js/core/analytics/` | Training, Wettkampf/Sprint, VBT, Zusammenhänge/Explorer, Ernährung/Körper, Coach |
| `js/core/import/` | CSV-Parser, WHOOP-/Hevy-/Messwert-Import, WHOOP-API-Umrechnung |
| `js/data/whoop.js`, `whoop/worker.js` | WHOOP-Anmeldung und -Abruf; Cloudflare-Zwischendienst (wird vom Nutzer selbst bei Cloudflare eingefügt) |
| `js/core/backup.js` | Sicherungsformat, Migrationen, Swift-Export-Konvertierung, CSV-Tabellen |
| `js/core/sample.js` | Generator für Beispieldaten (nur Demo-Modus, eigene Datenbank) |
| `js/data/db.js` | IndexedDB mit versionierten Migrationen (Fallback: flüchtiger Speicher) |
| `js/data/repo.js` | Repository-/Service-Schicht: Validierung, Kaskaden, Import-Prüfung, Sicherungen |
| `js/ui/` | DOM-Helfer, Formulare, SVG-Diagramme, Seiten |
| `tests/` | Unit-Tests (Node) und Browser-Test |
| `docs/STATUS.md` | Funktionsstand: fertig / teilweise / offen / nicht möglich |

## Datenschutz und Grenzen

- Keine externen Requests: strenge Content-Security-Policy (`connect-src 'self'`), keine Schriftarten oder Skripte von Drittanbietern.
- Kein Git-Commit von Nutzerdaten: Exporte (`*.json`, `*.csv`) sind per `.gitignore` ausgeschlossen. Beispieldaten werden zur Laufzeit erzeugt und nie in Dateien geschrieben.
- WHOOP: optionaler Abruf über einen eigenen, kostenlosen Cloudflare Worker, der das Client Secret hält und nichts speichert. Keine Live-Anbindung an Apple Health, Hevy oder Enode: Import nur über selbst exportierte Dateien, mit Prüf-Warteschlange.
- Der Coach ist lokal und regelbasiert – keine generative KI, keine Datenübertragung.
- Browser-Speicher kann durch „Websitedaten löschen“ verloren gehen → regelmäßig eine JSON-Sicherung exportieren (die App erinnert daran).
