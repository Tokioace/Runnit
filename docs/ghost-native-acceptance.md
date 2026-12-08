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

## Referenzmessung
30–50 unabhängige Läufe über alle drei Distanzen, verschiedene Gerätepositionen und GPS-Bedingungen. Vorab Grenzwerte für Zeitfehler, Distanzfehler, Ausfallquote und Referenzunsicherheit vereinbaren. Fehlende native Ergebnisse mitzählen; keine Auswahl nur erfolgreicher Läufe. Median, 95. Perzentil, Maximum und Ausfallquote getrennt nach Distanz und Messmethode auswerten. Native und Web-Zeit sind keine unabhängigen Referenzen. 0,1 s und 1 m sind Zielwerte, keine belegte Leistung.

FairPlay separat mit normalen Läufen, sicher kontrollierten Transportmustern und fehlenden Sensordaten prüfen. Keine automatische Sanktion. Keine privaten Koordinaten oder Identifikatoren in GitHub.

## Freigabe
Erst nach dokumentierter Ghost-Abnahme native Architektur auf 1v1 übertragen. Offizielle Zeitmessung und Ranglisten erst nach eigener Validierung ändern. Release-Tracker #399 nur mit tatsächlichen Belegen aktualisieren.
