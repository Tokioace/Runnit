# Native Ghost Run – Geräteabnahme

Status: offen. CI ist kein Gerätebeleg. Keine Produktionsänderungen.

## Voraussetzungen
- Signierter iPhone-Build mit dokumentiertem Commit, iOS-Version und Gerätemodell.
- Beta-Backend; keine produktiven Konten oder Ranglisten.
- Vermessene gerade Strecke, unabhängige Zeitmessung mit gemeinsamem GO und Ziellinie; Referenzunsicherheit dokumentieren.

## Funktionale Matrix

Aktive Sprints sind 50, 60 und 100 m. Die Prüfung historischer Daten erfolgt mit bereits gespeicherten Läufen und Exporten. Bei einem Upgrade müssen Distanz und Messwerte erhalten bleiben. Ein historischer Lauf darf keine Startoption erzeugen.

| Fall | Erwartung |
| --- | --- |
| 50, 60, 100 m | Countdown, GO, Lauf, Abschluss, Export; Ziel korrekt |
| GPS vor GO fehlt | Kein ungültiger Start; erneute Vorbereitung möglich |
| Standort verweigert oder reduziert | Kein unerwarteter nativer Dialog im Countdown; keine verifizierte Fusion |
| Abbruch während Countdown/GO/Lauf | Kein alter nativer Lauf im Folgelauf |
| Hintergrund, Sperre, Seitenwechsel | Messung beendet oder als unterbrochen behandelt |
| Wiederholter Lauf und Kontowechsel | Keine fremde oder alte terminale Antwort; alte native Deadline-/Watchdog-Callbacks dürfen Ersatz-Probe nicht beeinflussen |
| Früher Export | pending im JSON sichtbar; erneuter Export nach Antwort möglich |
| Ausbleibende native Read-Antwort | Caller-Deadline 15 s; Diagnose-Owner wird bei aktuellem Read geschlossen, ID-gebundener Stop bleibt erforderlich. Späte Read-Antwort verändert keinen Folgelauf; Start/Arm/Stop werden nicht durch bloßen Timeout freigegeben. Web-Messung unabhängig. |
| Späte Zielbestätigung | Native Motion-/Ballistic-Zusammenfassung auf interpoliertes Ziel begrenzt; ausgelassene Samples nach Ziel verändern frühere vollständige Evidenz nicht, am oder vor Ziel bleibt die Evidenz unvollständig |
| Web/PWA ohne Bridge | Bestehender Ablauf bleibt funktionsfähig |
| Lokaler Orientierungs-Export | Nur expliziter JSON-Export des passenden abgeschlossenen/abgebrochenen nativen Ghost/Solo-Laufs; keine Rohdaten in Live-Bridge, Konto oder Netzwerk; alter Build, pending oder retired → null; erneuter Export nach terminaler Antwort möglich |
| Native Orientierung | Gleichzeitige Gerätebeschleunigung, Schwerkraft, Drehrate und Rotationsmatrix aus einem Core-Motion-Event; relative native Arm-Zeit; fehlende oder abgeschnittene Daten nicht ersetzen |

### Lokaler Orientierungsnachweis (U09/U10)
Der optionale Block `native_orientation_trace` nutzt `runnit-native-orientation-v1`, `reference-to-device-v1`, Zeiteinheit ms relativ zu **native arm** (nicht Web-GO), Beschleunigung/Schwerkraft m/s², Drehrate rad/s und eine zeilenweise 3×3-Referenz-zu-Gerät-Matrix. Beim nativen Share müssen der ganzzahlige Zieldistanz-Dateiname, die aktuelle Run-ID, terminaler nativer Status, Probe-Elapseddauer und nativer Arm-Offset zum vorhandenen Diagnose-Snapshot passen. Ein abweichendes oder fehlendes natives Zeitfenster lässt den Orientierungsblock null; der übrige Export bleibt erhalten. Die bestehende native Arm-Offset-Spanne begrenzt den Abgleich zur Web-Zeit; niemals die beiden Zeitachsen ungeprüft gleichsetzen. Die 0,001-ms-Grenze im nativen Abgleich toleriert ausschließlich numerische Rundung, keine Messunsicherheit. Der Block endet beim nativen interpolierten Finish bzw. nativen Stop; der Web-Finish kann abweichen. Für eine gemeinsame Leistungsanalyse nur belegte überlappende Fenster verwenden. `retained_samples`, `missing_orientation_samples` und `truncated` beziehen sich auf das bestehende native Erfassungsfenster; Lücken anhand der relativen Zeitstempel prüfen. Keine absolute Position, Run-ID, Konto-ID oder Gerätekennung im Block. Nur ein begrenzter In-Memory-Puffer, keine zusätzlichen Sensorlistener oder Frequenzänderungen; native Rohdaten bleiben bis zum aktiven lokalen Share in Native. Nicht mehr exportierbare Läufe werden über den bestehenden ID-gebundenen stopProbe mit expliziter Discard-Option verworfen (Reset, Screen-/Kontowechsel, nicht bestätigte Armierung); neuer Probe-Start bzw. Deaktivierung bleiben zusätzliche Rückfallgrenzen. Bereits ausdrücklich geteilte Dateien lassen sich nicht zurückrufen. Bei fehlender Bridge-Bestätigung keine sichere Löschung behaupten. Die native 1v1-Anbindung bleibt gemäß U09 offen; der gemeinsame lokale Exporter bleibt rückwärtskompatibel. Keine privaten Referenz-JSONs im Repository. Keine Änderung der offiziellen Rennmessung, Kalman-Grenzen, Schritt- oder Geschwindigkeitsstatistik.

### Rhythmus-Kandidat und Integrationsgrenze
Die privaten Offline-Replays V8 bis V12.1 verwenden standardmäßig denselben V8-Detektor. V9 (nur Betrag) und V10 (lokale PCA) bleiben negative Vergleichsvarianten; V11 (echte Matrixprojektion), V12 (native A/B-Auswertung) und V12.1 (Fenster-/Lückenprüfung) bleiben diagnostische Ergänzungen, nicht neue offizielle Schrittzähler. Der erste signierte native Export ermöglicht erstmals einen Vergleich auf echten nativen Samples; die native und Web-Spur müssen getrennt bleiben. Eine rhythmisch passende Endwelle kann knapp unter der Prominenzgrenze liegen. Keine globale Absenkung oder künstliche Ergänzung von Schritten anhand eines einzelnen Nutzerlaufs; Randkandidaten vorab mit unabhängigen Referenzen und Negativkontrollen prüfen.

Integrationsvorbereitung: `motionEventSample` liefert beiden Rennmodi den gleichen bereits validierten, vorzeichenbehafteten Vektor und Betrag aus einem DeviceMotion-Event. Ghost/Solo nutzt diese Werte im vorhandenen lokalen Trace, 1v1 erhält sie im vorhandenen begrenzten In-Memory-Capture; keine neuen Listener, kein Rohdatenexport für Duel, keine Änderung der bisherigen Schrittzählung oder FairPlay-Aggregate. Nächster Schritt: die V8-Referenz in einen einzigen gemeinsamen, deterministischen, verzögerten Diagnosepfad portieren; synthetische Parität für Frequenz, Achsenrotation, harmonische Auswahl, Randwellen, Lücken, GO/Finish und Reset prüfen. Bestehende Zeit-, GPS-, Filter- und Serververträge unverändert lassen. CPU/RAM und Bestätigungsverzögerung auf dem Gerät messen; keine zweite produktive Race Engine, keine neue Schrittzähler-Version im Backend vor Freigabe. Private Rohdaten und Referenzexporte bleiben außerhalb des öffentlichen Repositorys.

## Referenzmessung
30–50 unabhängige Läufe über alle drei Distanzen, verschiedene Gerätepositionen und GPS-Bedingungen. Vorab Grenzwerte für Zeitfehler, Distanzfehler, Ausfallquote und Referenzunsicherheit vereinbaren. Fehlende native Ergebnisse mitzählen; keine Auswahl nur erfolgreicher Läufe. Median, 95. Perzentil, Maximum und Ausfallquote getrennt nach Distanz und Messmethode auswerten. Native und Web-Zeit sind keine unabhängigen Referenzen. 0,1 s und 1 m sind Zielwerte, keine belegte Leistung.

FairPlay separat mit normalen Läufen, sicher kontrollierten Transportmustern und fehlenden Sensordaten prüfen. Keine automatische Sanktion. Keine privaten Koordinaten oder Identifikatoren in GitHub.

## Freigabe
Erst nach dokumentierter Ghost-Abnahme native Architektur auf 1v1 übertragen. Offizielle Zeitmessung und Ranglisten erst nach eigener Validierung ändern. Release-Tracker #399 nur mit tatsächlichen Belegen aktualisieren.

### Lokaler rhythmischer Replay (Diagnose, keine Abnahme)

`node --experimental-strip-types scripts/replay-rhythm-diagnostics.mjs /privater/pfad/export.json`

Der Befehl liest den vorhandenen Ghost/Solo-Export lokal und gibt ausschließlich
abgeleitete Kandidaten, Frequenzherkunft, relative Zeitfenster und
Erfassungsevidenz aus. Keine Dateinamen, GPS-Positionen, Rohvektoren, Identitäten,
Netzwerkzugriffe oder Writes. Web-GO und native Arm-Zeitbasis werden getrennt
ausgewertet; native Vektoren bleiben in Geräteachsen. Keine Annahme eines
gemeinsamen Rennfensters und keine Orientierungsprojektion in diesem Schritt.
Fehlende, abgeschnittene oder explizit unterbrochene Aufzeichnungen ohne
Unterbrechungsgrenzen sind nicht als vollständiger Replay auswertbar; sichtbare
Zeitlücken kennzeichnen ein partielles Ergebnis. `observed-prefix` bezeichnet
nur die vorhandene Spur, ausdrücklich keine verifizierte Schrittzahl.
Ein retrospektiver Finish-Cutoff wird über die gemeinsame
`replayRhythmPrefix`-Funktion vor der Filterung erzwungen.

Die Frequenzherkunft stammt aus derselben Spektralanalyse wie der Kandidat:
`baseFrequencyHz`, `frequencyHz`, `harmonicSelected`, `channel`.
Ein dominantes schnelles Spektrum kann auch **ohne** explizite Harmonikauswahl
auftreten. Deshalb niemals pauschal schnelle Kandidaten halbieren oder anhand
eines alten Live-Zählers als Fehlzählung einstufen. Unabhängige Fußkontakt-
Referenz und unterschiedliche Tragepositionen bleiben erforderlich.

Numerische Abgrenzung zur Python-V8: exakt sechs Sekunden sind im TypeScript
ein halboffenes Raster mit 360 Punkten. Bei absoluter Sekundenarithmetik kann
NumPy `arange` durch binäre Rundung vereinzelt den 361. Endpunkt aufnehmen.
Das kann eine grenznahe terminale Prominenz verändern. Kein Nachbau des
Gleitkommaeffekts und keine globale Schwellenänderung; Randwellen separat
validieren. Private Originalaufzeichnungen gehören nicht ins Repository.

### Gemeinsamer Web-Rhythmus im manuellen Rennexport

Ghost/Solo und der lokale 1v1-Ergebnisowner ergänzen den optionalen
`rhythm_diagnostic`-Block erst bei ausdrücklichem Diagnoseexport. Es werden nur
Kandidatenzahl, Harmonikauswahl-Anzahl, Frequenzspanne und Erfassungsevidenz
ausgegeben, keine Ereigniszeitreihe oder Rohvektoren beim Duel. Ghost nutzt
bestehende gerundete Exportwerte; Duel nutzt den bereits erfassten
Terminal-Prefix ohne neue Listener. Der Reader ist nicht Teil des
Server-/Recovery-Payloads und gibt seine Sample-Referenzen nach erster
Auswertung frei. Kein Replay während des Rennens oder beim Ergebnis-Submit.
Keine Änderung an bestehenden Schritt-, GPS-, FairPlay- oder
Abnahmemetriken. Abgeschnittene, explizit unterbrochene oder ungültige Spuren
bleiben unavailable, erkannte Lücken partial. Die native Arm-Spur bleibt
separat; die Matrixkorrektur folgt im Offline-Replay. Geräte-CPU und
Exportlatenz müssen noch gemessen werden.

### V11-Orientierung im privaten Offline-Replay

Der vorhandene CLI-Befehl enthält zusätzlich `nativeCorrected` und
`attitudeStatus`. Native Roh- und korrigierte Spur benutzen denselben
Sample-Prefix und dieselbe V8-Auswertung, getrennt von Web-GO.
Die transponierte reference-to-device-Matrix projiziert in ein fixes
Bezugssystem, einschließlich vertikaler Achse. Orthogonalität und
Determinante +1 werden mit V11-Toleranz 0,001 geprüft; fehlende,
ungültige oder zeitlich nicht zugehörige Matrizen werden nie ersetzt.
Der bereits gemessene Betrag bleibt erhalten. Keine Umrechnung in g,
keine geografische ENU-Zusage und keine Kompensation realer Dreh- oder
Kontaktbeschleunigung. Die V12.1-Terminal- und Randlückenprüfung folgt
separat; die Ergebnisse sind ausschließlich diagnostisch.

### V12.1-Preflight für die native Offline-Auswertung

`nativePreflight` weist die native Terminalfensterprüfung separat aus:
gültiges Ziel 50/60/100 m oder ein archivierter 75-m-Export, terminaler nativer Status, gültiger Startoffset,
nicht invalider Sprint und native Spurdauer höchstens Probezeit minus
Arm-Offset plus 0,001 ms. Kein Abgleich mit Web-Elapsed, keine Gleichsetzung
eines abgeschlossenen Probevorgangs mit einem erfolgreichen Rennfinish.
Erfassungslücken größer als 250 ms werden an beiden Rändern und innerhalb
der Spur getrennt dokumentiert. Bei Randlücken sind beide A/B-Replays
`partial`; `gapCount` bleibt die interne Stream-Lückenzahl.
`nativePreflight.edgeGapCount`, `leadingUnobservedMs` und
`trailingUnobservedMs` machen die Randlücken explizit.
Strukturell ungültige Exporte werden weiterhin abgelehnt; unpassendes
Terminalfenster, fehlende/trunkierte/zu kurze Spur oder ungültige native
Bewegung ergibt keine native Kandidatenzahl. Bei ungültiger Rotationsmatrix
bleibt die rohe Diagnose wie in V11 erhalten, die Korrektur ist nicht
verfügbar. Alle Ergebnisse sind rein diagnostisch; unabhängige Referenz
und physische Geräteabnahme bleiben erforderlich.

### Randwellen-Audit im privaten Replay

`peakAudit` zählt verworfene lokale Maxima der bestehenden Distanz- und
Prominenzselektion im jeweils neu festgeschriebenen Streamintervall.
Bis zu 128 abgeleitete Randbeobachtungen pro Spur werden ausgegeben,
mit Ablehnungsgrund, Prominenz/Schwelle (bei Distanzverwerfung null),
relativer Fensterposition und Frequenz. Die Randzone umfasst eine
Periodendauer am analysierten Bout-Rand; sie ist keine zusätzliche
Schrittschwelle und nicht zwangsläufig ein tatsächlicher Bewegungsrand.
Keine zweite Filterung, kein neuer bestätigter Kandidat, keine
nachträgliche Schwellenabsenkung. Die App ruft den Observer nicht auf.

### GPS-/IMU-Intervallkontext im privaten Replay

`gpsRhythmContext` vergleicht vorhandene GPS-Stützintervalle mit der
V8-Web-GO-Spur. Höchstgeschwindigkeit und die beiden Stützintervalle einer
GPS-Beschleunigungsdifferenz bleiben getrennt. Der Anteil überlappender
rhythmischer Fenster wird aus ihrer Vereinigung berechnet, nicht doppelt
gezählt. Erfasst werden lokale Kandidaten, IMU-Abdeckung und Lücken sowie
bereits exportierter Positionsgenauigkeitskontext ohne Koordinaten.
Die Intervalle werden auf GO und das Replay-Ende begrenzt; fehlende
Zeitpunkte oder unvereinbare Zeitbasis sind unverfügbar. Bei weniger als
zwei Samples keine gemessene Null für die Überlappung. Lücken, weniger
als 70 % Abdeckung oder abgeschnittene Intervalle bleiben partial
(bestehende konservative Abdeckungsgrenze). Auch vollständige Erfassung
ohne erkanntes V8-Fenster beweist keinen Stillstand. Kein Vergleich mit
nativen Arm-Zeitpunkten, keine neue GPS-Berechnung oder Geschwindigkeits-
korrektur, kein Anti-Cheat- oder Abnahmeurteil.

## U09 – Unabhängige Fußkontakt-Referenz (vorläufiges Feldprotokoll)

Keine Abnahme durch CI oder durch Übereinstimmung mit früheren App-Zählern.
Vor der Datenerhebung Gerätemodell, iOS, Build-Commit, Trageposition,
Tempo, Streckenmarken und Referenzmethode lokal dokumentieren.
Bestehenden Feldplan verwenden, getrennt für Ghost/Solo und 1v1:

```sh
node --experimental-strip-types scripts/summarize-gps-field-trials.mjs --plan ghost > private-ghost-plan.json
node --experimental-strip-types scripts/summarize-gps-field-trials.mjs --ghost --rhythm private-ghost-plan.json
node --experimental-strip-types scripts/summarize-gps-field-trials.mjs --plan duel > private-duel-plan.json
node --experimental-strip-types scripts/summarize-gps-field-trials.mjs --duel --rhythm private-duel-plan.json
```

30–50 vorab geplante Versuche je Abnahmemodus, mindestens zehn je 50/60/100 m.
Innerhalb jeder Distanz langsames Laufen und Sprinten sowie unterschiedliche
Hand-/Taschenpositionen vorab verteilen; nicht nur erfolgreiche Exporte
auswählen. Ghost und Solo im Ghost-Plan lokal kennzeichnen; für 1v1 beide
Teilnehmer unabhängig beobachten, keine Teilnehmer als unabhängige
Wiederholungen derselben Bedingungen ausgeben. Zwischen Sprints erholen,
Test nur auf sicherer, gerader und vermessener Strecke.

Referenz: ein zweites Gerät oder Beobachter zeichnet beide Füße und die
Start-/Zielereignisse auf, bevorzugt Video mit dokumentierter Bildrate
(z. B. 120 fps), ohne Gesicht oder Standort zu veröffentlichen.
GO/Finish-Zeitmarken und Unsicherheit in der Referenzaufnahme prüfen.
Ein Schritt ist ein tatsächlicher Fußkontakt im inklusiven Web-GO- bis
Web-Finish-Fenster; nicht Abstoß, Armbewegung oder ein durch App-Signale
erratener Kontakt. Unabhängig vom App-JSON zählen, idealerweise zweite
Zählung ohne Kenntnis der App-Ergebnisse; bei uneiniger oder zeitlich
nicht auflösbarer Randzuordnung bleibt steps null. Physischer Ziellinien-
übertritt und Web-Finish können abweichen; unabhängige Zeitreferenz für
die vermessene Strecke getrennt erfassen. Native Arm-/Finish-Fenster
benötigen eine eigene belegte Zuordnung; keine direkte Gleichsetzung.

In jeden bestehenden Slot das lokale Exportobjekt als report eintragen,
outcome entsprechend dem bestehenden Vertrag, referencePerformance.steps
als unabhängige Anzahl oder null; speedInterval und accelerationInterval
null, sofern keine passende unabhängige Intervallreferenz vorliegt.
Fehlgeschlagene Exporte als failed-no-export/failed-invalid-export zählen.
Bei --rhythm werden Altzählung und V8 auf demselben Referenzpaar verglichen.
Nur vollständige, passende V8-Prefixe ohne Lücken und mit vorhandener
Schrittzahl zählen als rhythmische Evidenz; native und unpaarige Ergebnisse
fließen nicht in die gepaarten Fehlerstatistiken ein. Alle Versuche bleiben
im Nenner. Null Fehler bei fehlender Referenz wird nie angenommen.
Das Werkzeug liefert deskriptive Ergebnisse, keine Freigabe.

Zusätzlich separate private Negativkontrollen (Stillstand, Smartphone-
Drehen ohne Schritte, kurzes Gehen/Stoppen, isolierte Bewegungsimpulse)
sowie bewusst schwache Start-/Endkontakte mit Video; keine Vermischung
mit den regulären Distanz-Slots. Private Replay-Dateien mit dem vorhandenen
replay-rhythm-diagnostics.mjs untersuchen. Für Randwellen-Kalibrierung
Versuche vorab in Kalibrierungs- und unangetastete Validierungsgruppen
trennen, einschließlich Negativkontrollen. Keine globale Prominenz-
Absenkung aufgrund eines einzelnen Laufs; keine Schwellenanpassung an
die Validierungsgruppe. Vor offizieller Freigabe Fehlergrenzen, tolerierte
Fehlzählungen und Ausfallquote anhand der beabsichtigten Nutzung ausdrücklich
festlegen. CPU, Exportlatenz, Speicher und Akkubelastung auf dem Gerät
prüfen. Keine privaten JSONs, Videos, Namen, IDs oder Standorte ins Repo.

### Adaptive Übergänge: zusätzliche synthetische Kontrollen (keine Feldabnahme)

`node --experimental-strip-types scripts/evaluate-rhythm-transition-controls.mjs`

Das opt-in Skript vergleicht V8, adaptive-activity-v1 und adaptive-transition-v1 auf denselben künstlichen Impulsen. Es verwendet die gemeinsamen bestehenden Übergangsfixtures, zwei zusätzliche Brems-/Neustartprofile und getrennte Nullreferenz-Kontrollen. Die Zuordnung ist strikt <200 ms und eins-zu-eins; zusätzliche Peaks und fehlende Impulse werden separat ausgewiesen. Dies ist nur ein reproduzierbarer synthetischer Test, keine kalibrierte Fußkontakt-Toleranz. Periodische Handbewegung ohne Fußkontakt und Rotation mit konstantem Betrag können Kandidaten erzeugen. Das ist eine offene Klassifikationsgrenze und kein Bestehen eines Feldtests. Keine private Datei wird eingelesen. Für echte Negativkontrollen vor Aktivierung Stillstand, einzelne Stöße, wiederholte Handybewegung im Stand, Drehung, in der Hand und Hosentasche getrennt mit Video und unabhängig gezählten Fußkontakten erfassen; bestehendes privates Feldprotokoll verwenden. Keine GPS-Geschwindigkeit oder Bewegung aus einem einzelnen IMU-Signal als sichere Fußkontaktbestätigung behandeln. Keine Änderungen offizieller Rennwerte.

### Nativer Bewegungskontext (opt-in, keine Fußkontaktklassifikation)

`node --experimental-strip-types scripts/replay-rhythm-diagnostics.mjs --native-motion-context /privater/pfad/export.json`

Verwendet den bestehenden adaptiven Transition-Replay und dessen korrigierte native Arm-Zeitfenster. Je vorhandenes Sample einmal in oder außerhalb dieser Fenster: RMS der Gerätebeschleunigung, der Projektion auf den normierten Schwerkraftvektor, der horizontalen Komponente (Kreuzprodukt) und der Drehrate sowie vertikaler Beschleunigungsenergieanteil. Gleiche Samplegewichte, keine Zeitintegration, keine erneute FFT oder Interpolation. Der vorhandene native Terminal-/Lücken-/Matrix-Preflight bleibt maßgeblich; fehlende, ungültige oder abgeschnittene Daten liefern unavailable, partielle Evidenz bleibt partial. Leere Teilmengen liefern null statt einer erfundenen Nullmessung. Das Fehlen eines Rhythmusfensters beweist keinen Stillstand. Keine Gleichsetzung mit Web-GO, keine neuen Rohdaten im Bericht, keine zusätzlichen Sensorlistener. Die Auswertung nutzt dieselben Sensordaten und ist daher keine unabhängige Fußkontaktreferenz. Gyroskopwerte alleine unterscheiden Schritte nicht sicher von Handbewegung; keine Grenzwerte oder Sanktionen ableiten. Vor Klassifikation reale Negativkontrollen und unabhängige Fußkontaktreferenzen gemäß bestehendem Feldprotokoll.

### Kurztestreihe mit TestFlight #951 (Screening, keine Release-Abnahme)

Die vorhandenen Ghost-Exporte reichen aus; keine neue App-Version und keine GPS-Zieldurchquerung nötig. Je ein gestoppter Ghost 50 m pro Bedingung; bei wenig Platz nur gehen, nicht sprinten. Nach GO ca. 2 s ruhig, Bewegungsaufgabe, anschließend ca. 2 s ruhig stehen und stoppen. Möglichst innerhalb von 15–18 s nach GO bleiben, damit das native Fenster nicht vorzeitig endet; tatsächlich exportierte Dauer prüfen. Pro Bedingung eine separate Datei. Keine Bewegung während Countdown, keine Bewegung zum Stoppen des Handys als Fußkontakt zählen. Bei Fehler Datei nicht als Nullmessung behandeln, Versuch protokollieren.

| Slot | Aufgabe | Trageposition |
|---|---|---|
| S01 | 10 s ruhig stehen | Hand |
| S02 | 8–10 s Handy langsam hin und her drehen, Füße still | Hand |
| S03 | 8–10 s rhythmisch Handy auf/ab bewegen, Füße still | Hand |
| S04 | 10 s ruhig stehen | Hosentasche |
| S05 | 10 sehr langsame Schritte | Hosentasche |
| S06 | 10 normale Schritte | Hosentasche |
| S07 | 4 langsame, 4 etwas schnellere, 4 langsame Schritte | Hosentasche |
| S08 | 5 Schritte, 2 s Pause, 5 Schritte | Hosentasche |

Schrittzahlen sind Aufgaben, keine Referenzwerte. Alle tatsächlichen Fußkontakte einschließlich Bremsschritten unabhängig zählen; bei Abweichung tatsächliche Zahl notieren. Positive Referenzen möglichst mit zweitem Gerät/Beobachter nach bestehendem Protokoll; nur bei sicherer vollständiger Zuordnung zum jeweiligen Web-GO- bzw. nativen Arm-Prefix im jeweiligen Feld eintragen. Selbstzählung ohne unabhängigen Beobachter bleibt explorativ, im Auswerter Referenz null. Nullreferenz nur bei bestätigtem Stillstand der Füße über den gesamten jeweiligen Beobachtungszeitraum. Native und Web nicht gleichsetzen, fehlende/partielle Evidenz nicht als Null werten. S09–S16 wiederholen dieselben Bedingungen als getrennte Validierungsgruppe; erst nach festgelegten Änderungen verwenden, keine nachträgliche Abstimmung auf die Validierung. Wenn ein Versuch nicht auswertbar ist, ihn als Fehler behalten. Private Dateien und Videos nicht veröffentlichen.

```sh
node --experimental-strip-types scripts/summarize-rhythm-short-trials.mjs --plan > private-short-plan.json
node --experimental-strip-types scripts/summarize-rhythm-short-trials.mjs private-short-plan.json
```

Die Slots behalten beide getrennten Referenzfelder (web/native), Status und den vorhandenen lokalen Ghost-Export als report. not-run, failed-no-export, failed-invalid-export oder captured; bei nicht erfasstem Export report null. Der Bericht verwendet den vorhandenen V8- und Transition-Replay, den korrigierten nativen Pfad und den bestehenden Bewegungskontext. Fehler nur auf paarweise vollständigen Spuren mit unabhängiger Referenz; alle Versuche bleiben im Nenner, Kalibrierung/Validierung und Nullkontrollen/Gehversuche getrennt. Nur lokale diagnostische Aggregation; keine offiziellen Werte, kein zusätzlicher Sensorlistener, keine Änderung der regulären 30–50 Distanzversuche oder Release-Freigabe.

Ab V314 darf derselbe gestoppte Lauf im Kurzplan nur einmal vorkommen. Bei identischem exaktem ISO-Zeitstempel aus dem Ghost-Export und identischen Webdaten weist das Werkzeug den gesamten Plan zurück. Das gilt auch zwischen Kalibrierung und Validierung und nach einer späteren nativen Antwort. Für jeden Versuch nur eine Exportfassung verwenden. Fehlversuche im ursprünglichen Slot behalten. Ein gleicher Zeitstempel allein genügt nicht. Bei alten Exporten ohne präzise Zeitangabe kann das Werkzeug die Unabhängigkeit nicht feststellen. Die Kurzdiagnose zählt weiterhin nicht als Abnahmenachweis.

## V318 · Anfangslücke beim gestoppten Ghost

In den Web-Aufzeichnungen ab Build 951 laufen die Zeitstempel ab GO. Bei gestoppten Läufen kann die überlieferte Lückenzahl nur die Abstände zwischen Messpunkten enthalten. Die lokale Diagnose und die private Wiedergabe prüfen deshalb zusätzlich den ersten gültigen Messpunkt im Verhältnis zu GO. Abstände über 250 ms ergeben einen unvollständigen Ausschnitt. Bei 250 ms bleibt der Anfang gültig. Eine bereits gemeldete Lücke wird nicht erneut addiert. Nach dem letzten Messpunkt wird keine Dauer geraten.

Im synthetischen Kurzversuch gingen zuvor sowohl 251 ms als auch 2.600 ms ohne Anfangsdaten als vollständiger Versuch mit Fehler null ein. Beide Varianten erhalten jetzt in Basis- und Kandidatenauswertung keine Paarung und keinen numerischen Fehler. Ein ungültiger Zeitstempel bleibt ein fehlerhafter Export. Die native Uhr, die Rennauswertung und die gespeicherten Berichte bleiben unverändert. Kein Ersatz für die Geräteversuche U09 und U10.

## V325 · Widersprüchliche Referenzdaten

Bei einem Abbruch durch Hintergrundwechsel, Verlassen der Seite, Uhrsprung oder GPS-Fehler stoppt der aktuelle Ghost-Einstieg ohne bestätigte Zielzeit. Ein Export mit `interrupted: true` und `run_state: "finished"` widerspricht diesem Ablauf. Die lokale Feldanalyse lehnt diese Kombination vor der Berechnung aller Kennzahlen ab. Das Original privat aufbewahren. Falls sich der Versuch nicht korrekt zuordnen lässt, bleibt er als `failed-invalid-export` mit `report: null` im Plan. Regulär gestoppte Läufe zählen weiterhin mit oder ohne Unterbrechung als Versuche.

Auch für die optionale Rhythmusanalyse muss die zugrunde liegende Bewegungsaufzeichnung vollständig sein. Eine zusammengefasste Kandidatenzahl kann widersprechende Angaben zu Sensorberechtigung, Lücken oder abgeschnittener Spur nicht ersetzen. Wie bei der Erfassung gelten maximal 30.000 Beobachtungen pro Modus und für die vollständige 1v1-Auswertung mindestens zehn. Eine unbekannte alte Zählerversion allein schließt die separate Rhythmusauswertung nicht aus. Fehlende Schrittdaten lassen unabhängig gültige GPS- und Zeitvergleiche bestehen.

Die Änderung betrifft ausschließlich die lokale Auswertung. Die drei Regressionstests arbeiten mit synthetischen Berichten. Die 30–50 realen Referenzsprints, ein signierter Gerätevergleich und die Abnahme der Messgenauigkeit stehen weiterhin aus.

## V367 · Zu kurze Kontrollen

Ein einzelnes Sample oder ein Abschnitt von 2.499 ms bei null beobachteten Schritten konnte zuvor als fehlerfreie Kontrolle erscheinen. Die Auswertung der Kurzversuche verlangt nun eine tatsächliche Entscheidung beider Verfahren pro Zeitbasis. Die bestehende Mindestdauer von 2.500 ms gilt ab Abschnittsbeginn. Auch ein als inaktiv bewerteter Abschnitt ist eine Entscheidung.

Fehlt diese Entscheidung, bleiben die Fehlerwerte leer und der Versuch zählt als nicht auswertbar. Ein ausdrücklicher Widerspruch bei der Web-Sensorfreigabe entwertet die Web-Auswertung. Eine unabhängig gültige native Aufzeichnung bleibt erhalten. Die Grenzfälle wurden mit synthetischen Daten geprüft. Keine Änderung der Live-Schritterkennung oder der Wettkampfwertung.

## V386 · Native Kurzversuche mit widersprüchlicher Spur

Im synthetischen Test lieferte eine Spur mit 151 gespeicherten Messwerten trotz einer Sprintzusammenfassung mit 225 Werten und einer Lücke einen absoluten Zählfehler von null. Vor der Korrektur scheiterten drei neue Regressionstests. Die lokale [Auswertung](../scripts/replay-rhythm-diagnostics.mjs) trennt nun die gesamte native Aufzeichnung von ihrem Sprintfenster.

- `motionSamples` enthält auch die Vorbereitung und darf größer als die Anzahl der gespeicherten Werte sein. Die optionale Zusammenfassung `motionAnalysis` für das Sprintfenster muss dagegen zur Zahl der Werte in der Orientierungsspur passen. Bei widersprüchlichen Angaben ist die native Beobachtung nicht auswertbar. Eine gemeldete Sprintlücke ergibt höchstens einen Teilbefund ohne Fehlerwert.
- Für den nativen Status `stopped` muss die Dauer der Spur zur Zeit zwischen dem nativen Start und dem Stopp passen. Es gilt dieselbe Rundungstoleranz von 0,001 ms wie in Swift. Bei `completed` kann die Spur am früheren nativen Ziel enden. Bei gestopptem Weblauf kann diese Zielzeit im Export ausgeblendet sein. Dann müssen die vorhandenen Angaben zu Distanz und bestätigten GPS-Punkten einen Zieleinlauf erlauben. Die Web-Zeitachse bleibt getrennt.
- Im [Kurzplan](../scripts/summarize-rhythm-short-trials.mjs) unterscheidet `nativeTraceStatus` bei erfassten Berichten unter anderem eine ausstehende Antwort, eine vorhandene terminale Sprintzusammenfassung ohne Orientierungsspur und widersprüchliche Sensordaten. Die Ausgabe enthält dafür nur feste Bezeichnungen.

Die vier fehlenden Spuren aus der früheren Testreihe lassen sich damit nicht nachträglich erklären. Eine abgeschlossene Messung kann ihre Zusammenfassung behalten, nachdem die App beim Verlassen des Vordergrunds die private Spur gelöscht hat. Die historischen Einzeldateien wurden hier nicht erneut ausgewertet. Erfassung, Schutzregeln, Schrittzählung und Wertung in der App bleiben unverändert. Die Tests verwenden ausschließlich künstliche Daten.

## V390 · Plausibilität der Web-Bewegungsspur

Bei einem Ghost-Bericht mit `motion` prüft die lokale Auswertung zusätzlich die Anzahl der Proben, streng steigende relative Zeitstempel, Anfang, Ende und Lücken des ausgewerteten Fensters. Eine leere Spur bei positivem Zähler, mehr als 250 ms ohne Probe oder eine ausgewiesene Kürzung im Zielfenster schließen die beiden Schrittvergleiche aus. Bei der letzten Probe wird die Rundung der Web-Zielzeit auf Millisekunden berücksichtigt. Der Vergleich zählt eine fehlende Messung nie als null Schritte.

Ein gültiges GPS-Ergebnis und der Umfang der geplanten Versuchsreihe bleiben erhalten. Altberichte ohne `motion` werden weiterhin nach den bisherigen Summen geprüft. Die Offline-Prüfung verändert keine Erfassung, Schrittschwelle oder Serverwertung. Auch eine plausible Spur belegt weder die richtige Schrittzahl noch die Unabhängigkeit der Referenzmessung.
