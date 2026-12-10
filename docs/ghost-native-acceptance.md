# Native Ghost Run – Geräteabnahme

Status: offen. CI ist kein Gerätebeleg. Keine Produktionsänderungen.

## Voraussetzungen
- Signierter iPhone-Build mit dokumentiertem Commit, iOS-Version und Gerätemodell.
- Beta-Backend; keine produktiven Konten oder Ranglisten.
- Vermessene gerade Strecke, unabhängige Zeitmessung mit gemeinsamem GO und Ziellinie; Referenzunsicherheit dokumentieren.

## Funktionale Matrix
| Fall | Erwartung |
| --- | --- |
| 50, 75, 100 m | Countdown, GO, Lauf, Abschluss, Export; Ziel korrekt |
| GPS vor GO fehlt | Kein ungültiger Start; erneute Vorbereitung möglich |
| Standort verweigert oder reduziert | Kein unerwarteter nativer Dialog im Countdown; keine verifizierte Fusion |
| Abbruch während Countdown/GO/Lauf | Kein alter nativer Lauf im Folgelauf |
| Hintergrund, Sperre, Seitenwechsel | Messung beendet oder als unterbrochen behandelt |
| Wiederholter Lauf und Kontowechsel | Keine fremde oder alte terminale Antwort; alte native Deadline-/Watchdog-Callbacks dürfen Ersatz-Probe nicht beeinflussen |
| Früher Export | pending im JSON sichtbar; erneuter Export nach Antwort möglich |
| Ausbleibende native Read-Antwort | Caller-Deadline 15 s; Diagnose-Owner wird bei aktuellem Read geschlossen, ID-gebundener Stop bleibt erforderlich. Späte Read-Antwort verändert keinen Folgelauf; Start/Arm/Stop werden nicht durch bloßen Timeout freigegeben. Web-Messung unabhängig. |
| Späte Zielbestätigung | Native Motion-/Ballistic-Zusammenfassung auf interpoliertes Ziel begrenzt; ausgelassene Samples nach Ziel verändern frühere vollständige Evidenz nicht, am oder vor Ziel bleibt die Evidenz unvollständig |
| Web/PWA ohne Bridge | Bestehender Ablauf bleibt funktionsfähig |

## Optionale lokale Orientierungsspur (U09/U10)

Nur der manuell ausgelöste JSON-Export eines eindeutig zugeordneten, abgeschlossenen bzw. gestoppten nativen Ghost/Solo-Laufs kann das optionale Objekt `native_motion_trace` enthalten. Keine Rohdaten in `readProbe` / `stopProbe`-Antworten, auf dem Server, in der Historie oder in GitHub; der native Laufbezeichner wird nur als separater Exportparameter verwendet, nicht in der Datei gespeichert. Die vorhandene geschützte temporäre Share-Datei und ihre Cleanup-Regeln bleiben erhalten. Nur mit ausdrücklicher Nutzeraktion teilen.

- Schema `runnit-native-motion-trace-v1`, ausschließlich Diagnose, keine Rekord-/FairPlay-Autorität.
- `motion`: native ARM-relative `t_ms`, gerätebezogene gravitationsfreie `ax/ay/az` und `magnitude` in m/s², `gravity_g` (g), `rotation_rate_rad_s` (rad/s), `attitude_matrix` (9 Werte, row-major, Referenzsystem → Gerät; Transponierte für Gerät → Referenz).
- `reference_frame`: angeforderter Core-Motion-Rahmen, nicht kalibrierte Orientierungsgenauigkeit. `window_ms`, `captured_samples`, `missing_orientation_samples`, `truncated` dokumentieren die ausgewählte Spur. Bestehende validierte Magnitude-Samples und 3000er Puffergrenze bleiben unverändert; ungültige Samples sind keine Messbelege.
- Keine zusätzlichen Sensorlistener, keine Änderung der 50-Hz-Anforderung. Einmalige terminale Auswertung des vorhandenen Puffers; keine Rohdaten in Live-Bridge-Polling.
- Native ARM und Web GO sind unterschiedliche Zeitursprünge. Native interpolierte Zielzeit begrenzt die Spur, bei gestopptem/nicht fertig gemessenem Lauf der native Stopp. Nicht blind mit der Web-Zielzeit oder GPS-Spur zusammenführen; vorhandene ARM-Offset-Grenzen berücksichtigen. Der bestehende native 30-s-Probe-Hardstop umfasst die Vorbereitung.
- Fehlende/alte/ausstehende/unterbrochene native Messung oder nicht passende Lauf-ID: bestehender Export ohne Spur. Bei neuem Probe-Start wird die vorherige Spur verworfen. TestFlight-Build und physische Prüfung erforderlich; alte Web-JSONs können die fehlende Orientierung nicht rekonstruieren.
- 1v1 nutzt derzeit den bestehenden Web-Diagnoseexport ohne nativen Probe-Owner. Native Einbindung erst im vorgesehenen U09-Gerätepfad gemeinsam abnehmen; kein zweites Aufnahmeverfahren und keine fremde Ghost-Spur am Duell.

Gerätetests ergänzen: manuelles Exportieren nach abgeschlossenem bzw. abgebrochenem Lauf; relative Zeitstempel und Einheiten; Drehung/Handyentnahme; erneuter Export nach ausstehender nativer Antwort; Neustart/Logout und fremde Lauf-ID; keine Rohdaten im Live-Report oder Backend. Unabhängige manuelle Schritt-/Zeitreferenz, auch ohne gute GPS-Qualität; keine Rohspuren in Repository oder CI.

## Referenzmessung
30–50 unabhängige Läufe über alle drei Distanzen, verschiedene Gerätepositionen und GPS-Bedingungen. Vorab Grenzwerte für Zeitfehler, Distanzfehler, Ausfallquote und Referenzunsicherheit vereinbaren. Fehlende native Ergebnisse mitzählen; keine Auswahl nur erfolgreicher Läufe. Median, 95. Perzentil, Maximum und Ausfallquote getrennt nach Distanz und Messmethode auswerten. Native und Web-Zeit sind keine unabhängigen Referenzen. 0,1 s und 1 m sind Zielwerte, keine belegte Leistung.

FairPlay separat mit normalen Läufen, sicher kontrollierten Transportmustern und fehlenden Sensordaten prüfen. Keine automatische Sanktion. Keine privaten Koordinaten oder Identifikatoren in GitHub.

## Freigabe
Erst nach dokumentierter Ghost-Abnahme native Architektur auf 1v1 übertragen. Offizielle Zeitmessung und Ranglisten erst nach eigener Validierung ändern. Release-Tracker #399 nur mit tatsächlichen Belegen aktualisieren.
