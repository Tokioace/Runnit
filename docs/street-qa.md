# Lokale Abnahme für Street Rivals

## Wiederholen

Auf dem integrierten Experiment mit laufendem lokalen Preview-Server ausführen. Die Browsertests nehmen ausschließlich HTTP auf `127.0.0.1` an. Sie blockieren browserseitige Anfragen an externe Origins und verwenden erfundene Konten und Koordinaten.

```bash
node --test scripts/street-qa-api.mjs
STREET_QA_ORIGIN=http://127.0.0.1:5173 node scripts/street-qa-browser.mjs
```

Der API-Test startet einen eigenen Loopback-Server mit frischer SQLite-Datenbank im Arbeitsspeicher. `STREET_QA_APP` ermöglicht die Ausführung gegen einen anderen lokalen Experiment-Worktree. Der Browsertest benötigt Playwright mit Chromium. `STREET_QA_PLAYWRIGHT` kann auf ein vorhandenes Playwright-Modul und `STREET_QA_BROWSER` auf eine vorhandene Browserdatei zeigen. `STREET_QA_OUTPUT` bestimmt den Screenshot-Ordner. Mit `STREET_QA_SMOKE=0` läuft nur die Browser-Interaktionssuite. `STREET_QA_ENGINE=webkit` benötigt die entsprechende Playwright-WebKit-Laufzeit.

## Prüfumfang

| Prüfung | Beobachtung |
| --- | --- |
| Lokaler API-Server | Sieben Tests vom 12.12.2026 bestanden. Anmeldung, Sitzungsbindung, Logout und Origin-Prüfung, private Strecken und Läufe, Streckenversionen, 60-m-Duell mit Beitritt, serverseitigem Starttermin und Abbruch, Chat-Mitgliedschaften und wiederholtes Senden, Crew-Einladungen und Terminabstimmungen, Profilfreigaben und Anmeldelimit. |
| Chromium 156 | Zwei getrennte Browser-Kontexte mit Registrierung und lokalen Sitzungen. Intro und Reduced Motion, Tutorial-Navigation und Skip, Runner-Look nach Reload, Ziel-Links aller neun Sprintauswahlen, direkter Chat und Crew, Terminwahl und Absage, Karteneditor mit privater Speicherung, Start und Abbruch der Strecke sowie Zugriffsschutz für das zweite Konto. Die zweite Integration bestätigte zusätzlich 60 m Solo vom Countdown bis zur privaten Speicherung, Ghost-Auswahl und -Abbruch mit der erzeugten Aufzeichnung, Logout/Wiederanmeldung und Wiederholen nach simuliertem Verbindungsfehler. Für Rennen verwendete Chromium synthetische Standortdaten. |
| Portrait | 117 Seitenaufrufe der ersten Integration. 13 Seiten auf 320×568, 375×667, 375×812, 390×844, 393×852, 402×874, 414×896, 430×932 und 440×956. Jede Seite lud im vorgesehenen Viewport. Dokumentbreite entsprach der jeweiligen Viewportbreite. Screenshots an den beiden Randbreiten und für den Karteneditor. |
| WebKit | Der vorhandene Playwright-Download wurde mit HTTP 403 blockiert. Der lokal extrahierte WebKitGTK-Browser konnte den fest erwarteten NetworkProcess-Pfad nicht auflösen. WebKit- und iOS-Geräteabnahme offen. |
| SQL | Früherer isolierter lokaler PostgreSQL-Lauf mit Fresh Schema und kanonischen SQL-Prüfungen erfolgreich. Der Street-Preview-Dienst verwendet SQLite. |

Erste Browserlogs und Screenshots liegen im Testlauf unter `/tmp/qa/street-chromium.log` und `/tmp/qa/street-chromium/`. Der zweite Interaktionslauf mit Ergebnis-Screenshot liegt unter `/tmp/qa/street-chromium-v2b.log` und `/tmp/qa/street-chromium-v2b/`. Der Harness protokolliert je Seite Viewport, Dokumentbreite und Titel. Die lokalen Aufzeichnungen enthalten ausschließlich die erzeugten Testidentitäten. Die Kartenansichten zeigten den Fallback bei geblockten externen Tiles. Safari-spezifische Safe Areas, native Tastatur, VoiceOver und physische GPS-/IMU-Messung benötigen weitere Prüfung.

Die Preview prüft übermittelte Läufe in der Testumgebung. Signierte Geräte- und unabhängige Messnachweise für sportliche Wettkampfwertung sind weiterhin offen.
