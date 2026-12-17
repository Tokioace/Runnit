# Runnit 1v1 – reproduzierbare Zwei-Geräte-Abnahme (develop)

Stand: 2026-11-19. Diese Checkliste beschreibt **manuelle Feldtests**, keine bereits bestandenen Tests. Ausschließlich die zu Testbeginn tatsächlich gemergte `develop`-Version verwenden. Keine offenen PR-Previews mischen.

## Voraussetzungen

- Zwei unterschiedliche Testkonten auf zwei iPhones, je Safari/PWA; Berechtigungen für Standort nach bewusster Nutzeraktion erteilen
- Sicherer, freier und legal zugänglicher Ort ohne Verkehr; nicht während des Gehens auf den Bildschirm schauen
- Beide Geräte mit sichtbarer Uhrzeit, Build-/Commitkennung soweit verfügbar und gleicher `develop`-Version
- Nur Testdaten verwenden; **keine** GPS-Rohkoordinaten, Auth-Tokens, privaten Standorte oder personenbezogenen Screenshots in GitHub-Issues veröffentlichen
- Vor jedem Szenario beide Geräte zurück zur Karte, keine aktive Lobby oder Rennsession; Status im Testprotokoll notieren

## Testmatrix

| ID | Aktion | Erwartetes Ergebnis auf Gerät A (Host) | Erwartetes Ergebnis auf Gerät B (Gast) |
| --- | --- | --- | --- |
| D01 | A erstellt im zulässigen Radius ein Event | Genau eine eigene Event-Fahne, Event eindeutig öffnbar | Event nur an tatsächlicher Kartenposition sichtbar, nach Aktualisierung beitretbar |
| D02 | B tritt einmal bei, tippt anschließend erneut / wiederholt die Aktion | Genau ein zugeordneter Gast, keine zweite Lobby | Genau eine Teilnahme; keine Doppelanmeldung |
| D03 | Nur A markiert Ready | Lobby bleibt, kein verfrühter Countdown | Sieht A als bereit; eigener Ready-Status unverändert |
| D04 | B markiert Ready | Synchroner Countdown, kein doppelter Start | Derselbe Countdown und derselbe Matchbezug |
| D05 | Beide beenden regulär | Eigener Ergebnisbildschirm mit eigener Zeit und korrektem Ausgang | Eigener Ergebnisbildschirm, komplementärer Ausgang; Gleichstand bei gleichen Zeiten |
| D06 | Ergebnis auf beiden Geräten schließen | Karte ohne aktive alte Rennsession; neues Event möglich | Karte ohne aktive alte Rennsession; erneuter Beitritt möglich |
| D07 | A bricht vor Beitritt ab | Event und Fahne verschwinden | Kein Beitritt in storniertes Event möglich |
| D08 | A bricht in der Lobby ab | Keine festhängende Lobby; Karte wieder nutzbar | Abbruch sichtbar; Karte wieder nutzbar |
| D09 | Abbruch während des Rennens (soweit UI erlaubt) | Eindeutige Abbruchanzeige, kein Sieg und keine Bestenzeit | Eindeutige Abbruchanzeige, kein Sieg und keine Bestenzeit |
| D10 | B verliert kurz die Verbindung und verbindet sich wieder | Keine doppelte Rennsession oder Event-Fahne | Nach Wiederverbindung korrekter Status oder eindeutige Wiederherstellungs-/Fehlermeldung |
| D11 | Safari/PWA wird kurz in den Hintergrund gesetzt | Kein stillschweigender Anspruch auf weiterlaufende IMU-Messung | Unterbrechung erkennbar; keine erfundene Zeit, Schritte oder GPS-Genauigkeit |
| D12 | Ergebnisansicht schließen, App neu öffnen | Keine verwaiste aktive Session; Verlauf zeigt nur tatsächlich abgeschlossene Duelle | Gleiche Konsistenz; kein falscher Sieg aus nur einseitig gespeicherten Daten |

## Messprotokoll pro Szenario

`Datum/Uhrzeit (lokal) | develop-SHA | iOS/Safari-Version A/B | ID | bestanden/fehlgeschlagen/nicht testbar | Schritte zur Reproduktion | erwarteter/erhaltener Zustand A/B | redigierter Screenshot/Log (optional)`

Ein Szenario gilt nur als **bestanden**, wenn beide Geräte beobachtet wurden. Netzwerk- und Sensorprobleme separat notieren; GPS-Genauigkeit kann durch TypeScript-, Build- oder Unit-Tests nicht bestätigt werden. Normales Gehen im `/gps-lab` ist ein separater Walking-Sensortest, **kein** Sprint-/1v1-Ergebnis.

## Fehlerpriorisierung

- **P0:** Falsche Sieger, doppelte Ergebnisse, nicht verlassbare Lobby, alte aktive Session verhindert neue Rennen, Standort-/Auth-Datenleck
- **P1:** Verzögerte Synchronisierung, falsch platzierte oder doppelte Event-Fahnen, unklare Sensorunterbrechung
- **P2:** Visuelle Abweichungen ohne Einfluss auf Ablauf oder Daten

## Nächste technische Aufgabe nach der Feldabnahme

Nur anhand reproduzierbarer Fehler aus der Matrix einen eng begrenzten Fix vom dann aktuellen `origin/develop` ableiten. TypeScript, komplette Testsuite, Build, unabhängiges CodeQL und Security-Audit für den **exakten PR-Head** prüfen; bei fehlenden oder roten Checks kein automatischer Merge. `main` unverändert lassen, keine Feature-Branch-Deployments auslösen.


## Technischer Nachweisabgleich (2026-12-09)

Stand: develop `c63f1fcba4d519ab3d819ac875ed9f8547b54491`, gemergter #766. Die nachstehende Zuordnung ist eine Bestandsaufnahme vorhandener Regressionen und isolierter SQL-Checks, **keine bestandene Feldabnahme**. D01–D12 bleiben in der manuellen Matrix oben offen. Das Quality-Log von [#766](https://github.com/Tokioace/Runnit/actions/runs/48189926421) meldet 1393/1393 Tests, 0 Fehler, Abbrüche oder übersprungene Tests; [isolierte SQL-Validierung](https://github.com/Tokioace/Runnit/actions/runs/48189926391) erfolgreich in beiden Jobs. Die vier ausgelösten PR-Workflows waren grün.

| ID | Vorhandene technische Evidenz (Auswahl) | Verbleibender Nachweis |
| --- | --- | --- |
| D01 | #755/#756: hostChallengeSubmissionGuard, hostedDuelCancellation, knownNonOpenRaceDiscovery; isoliertes Create-/Duplicate-Guard-SQL | reale Erstellung, Radius, Sichtbarkeit beider Geräte |
| D02 | #353/#232: Join-Guards, isoliertes Join-/Duplicate-/Outsider-SQL, bestehende Recovery-Identitätsguards | tatsächlicher konkurrierender Join und Realtime |
| D03 | #356/#587: twoClientReadyReordering, Ready-/Abort-Lock-Reihenfolge im isolierten PostgreSQL | Ready-Anzeige und Serverzustand beider Geräte |
| D04 | #596/#598/#684/#685/#711: duelClock, duelDelayedCountdown, twoClientReadyReordering, arcadeGoHandoff; U02/U03 Codeabschluss dokumentiert | echte gemeinsame GO-Zeit, Uhrabweichung und installierter RPC |
| D05 | #298/#752/#757: duelResultSnapshotValidation, duelFinishTwoPlayer, finishRefresh; isolierte parallele Ergebnis-Submissions | komplementäre Ergebnisse, tatsächliche Zielzeiten, Gleichstand |
| D06 | #299/#336/#752: completedDuelResultExit, duelFinishReconnect, duelFinishTwoPlayer; lokale Beendigung ohne erneuten Write | unabhängige Rückkehr und erneutes Rennen auf A/B |
| D07 | #348/#755/#756: hostedCancellationLifetime, hostedDuelCancellation, knownNonOpenRaceDiscovery | reale Event-Entfernung und Join-Abweisung |
| D08 | #341/#345/#587/#734: readyLobbyAbortLifetime, abortMatchedDuel, Ready-/Abort-SQL | reale Lobby-Beendigung für beide Teilnehmer |
| D09 | #689/#734/#757: duelAbortRecovery, duelGpsAbortResume, duelMotionAbortResume; Server-Teilnehmer-/Terminalguards und isoliertes Abort-SQL | realer Abbruch während Lauf, kein falscher Sieg/Bestzeit |
| D10 | #305/#750/#751/#752: duelOnlineRecovery, duelRecoveryQueue, duelFinishReconnect, finishRefresh | reale Offline-/Reconnect-Sequenz, keine doppelte Session |
| D11 | #686/#689/#718: duelMotionEvidence, GPS-/Motion-Abort-Recovery, GO-/Clock-Guards | iOS Hintergrund, Lock, Sensorunterbrechung und sichtbare Rückmeldung |
| D12 | #303/#386/#397/#398/#750/#757: duelPersistedRecoveryPriority, duelRecoveryHint, duelRecoveryQueue, runner-history-paired-identity, duelAbortRecovery | App-Neustart, Konto-/Ergebniswiederherstellung auf A/B |

SQL-Evidenz stammt aus synthetischem PostgreSQL mit Release-Kandidaten (siehe [Release-Integration](duel-release-integration.md)); sie ist kein Beleg für die Installation oder die exakte Supabase-API-/Realtime-Konfiguration. Der Abgleich verknüpft bestehende Tests, nicht einen neuen End-to-End-Test. Insbesondere D04 ist auf Code-/Regressionsebene bereits durch U02/U03 bearbeitet; keine erneute Zeitarchitektur. D05–D12 besitzen vorhandene Schutzpfade; ohne reproduzierbaren weiteren Fehler keine spekulativen Doppelimplementierungen. Ein vollständiger manueller Durchlauf und die Freigabe bleiben offen (**0/12 praktische Szenarien**). Nächster unabhängiger Arbeitsblock: Auth/Kernfunktionen nach AGENTS.md; Rückkehr bei verfügbarer Geräte-/Backend-Evidenz oder konkretem neuen Befund.

## Ergänzung für den nativen Test ab V370

Vor D01 bis D12 die [Buildangaben](ios-native-preview.md#v370--build-auf-dem-iphone-erkennen) auf beiden iPhones getrennt erfassen. Version, Build und vollständigen Commit mit dem für die Abnahme ausgewählten Workflow abgleichen. Nur diese drei Angaben übertragen. Ein Bild des ganzen Kontobereichs kann Namen und E-Mail-Adresse offenlegen. Bei fehlender Kennzeichnung den Paketnachweis über App Store Connect und den zugehörigen Workflow herstellen. Ein erfolgreicher simulierter Durchlauf ist kein physischer Zwei-Geräte-Test.

## V376 · Zielreihenfolge auf zwei Geräten vergleichen

Für D04 und D05 beide Pläne vor dem ersten Lauf anlegen. Eine gemeinsame Versuchsnummer steht für genau ein Duell gleicher Distanz. Erst die installierten Builds und den tatsächlichen Start beider Geräte gegen dieselbe externe Zeitbasis kontrollieren. Die unabhängigen Zielzeiten beider Läufer müssen ab demselben Start gemessen sein. Den sichtbaren Ausgang beider Ergebnisansichten separat protokollieren. Die lokalen Berichte enthalten keine Angaben, aus denen sich ein gemeinsamer Start, die Identität eines Duells oder das Serverurteil nachträglich beweisen ließe.

Nach den [Einzelauswertungen](gps-field-validation.md) beide lokalen Duellpläne über ihre Versuchsnummern verknüpfen. Keine ausgefüllten Pläne in das Repository übernehmen.

```sh
node scripts/compare-duel-trials.mjs /lokal/A.json /lokal/B.json
```

Der Vergleich verlangt dieselben Versuchsnummern und Distanzen, die Zeilenreihenfolge ist beliebig. Beide Dateien werden vorab vollständig nach dem bestehenden Berichtsschema validiert. Aktuelle und archivierte Distanzpläne dürfen nicht vermischt werden. Je Distanz gibt die Auswertung nur Summen aus. Sie trennt beidseitig nicht gestartete Versuche, einseitige Versuche, unvollständige Berichte, identische Exporte und fehlende Referenzen. Beim selben Export unter mehreren Versuchsnummern bleiben sämtliche betroffenen Paare von der Zeitwertung ausgenommen. Auch identische Exporte beider Geräte für ein Duell sind mehrdeutig und dürfen keinen Gleichstand belegen. Die übrigen Paare mit GPS-Lücke oder Wiederaufnahme auf mindestens einem Gerät erscheinen gesondert.

Bei den vergleichbaren Paaren sind gleiche und vertauschte Reihenfolge, beidseitiger Gleichstand und Gleichstand nur in der App oder nur bei der Referenz getrennt gezählt. Der Abstandsfehler ist der Betrag der Differenz zwischen den beiden vorzeichenbehafteten Zeitabständen A minus B. Beispiel mit vertauschter Reihenfolge. Die App sieht A um 3 ms hinten, die Referenz sieht A um 1 ms vorn. Das ergibt 4 ms Fehler. Fehlende Vergleiche liefern `null` für die Fehlermaße. Die Messunsicherheit der Referenz bleibt gesondert zu beurteilen. Auch vollständig ausgefüllte Pläne setzen keine Freigabe.

## V380 · Mehrfach verwendete Berichte

Sowohl die Einzelauswertung als auch der Paarvergleich erkennen identische 1v1-Berichte unabhängig von der Reihenfolge der JSON-Felder. Ohne eindeutige Läuferkennung lässt sich nicht entscheiden, welcher Versuch zu einem solchen Bericht gehört. Alle betroffenen Versuche bleiben im Nenner. Sie zählen als `identicalReports` und liefern keine bestätigte Zeit, Leistung oder Rhythmusabweichung. Die Einzelauswertung prüft innerhalb eines Plans, der Paarvergleich zusätzlich über beide Pläne hinweg.

Die exportierte Duellzeit muss sich aus einer ganzzahligen Millisekundenzahl ergeben. Beispielhaft ist 8,123 s gültig. Eine Angabe von 8,1234 s als Gerätezeit wird abgewiesen, bevor aus Rundung ein vermeintlicher Gleichstand entsteht. Die unabhängige Referenz darf eine feinere Auflösung haben. Die Auswertung selbst ist kein Nachweis für eine gemeinsame Startzeit oder für zwei unterschiedliche Geräte.

## 60 m im 1v1 auf zwei iPhones

D04 bis D06 auf der tatsächlich vorgesehenen Kontenanbindung prüfen. In beiden Apps denselben freigegebenen Build nachweisen. Nur mit dafür freigegebenen Testkonten und Namen arbeiten. Den vorherigen Stand beider Historien einschließlich persönlicher Rekorde sichern. Bei einem gesperrten 60-m-Start mit dem genauen Hinweis abbrechen und den Fall als offen führen. Ein Lauf über eine andere Distanz beantwortet diese Frage nicht.

1. Auf A genau ein 60-m-Duell eröffnen, auf B beitreten. Nach dem ersten Ready darf noch kein Countdown laufen. Nach dem zweiten das gemeinsame GO und eine unabhängige Zeitreferenz aufzeichnen. Mit einem Hinweis auf eine unkalibrierte Geräteuhr bleibt der gemeinsame Start ungeprüft.
2. Eigene und gegnerische Zeiten, Reihenfolge und Abstände auf beiden Seiten vergleichen. Nach später Bestätigung muss die erste gespeicherte Zeit erhalten bleiben. Das Ziel bleibt bei 60 m, auch wenn der bestätigende GPS-Punkt dahinter liegt.
3. Vor dem Ausloggen am selben Duell zunächst nur auf A zustimmen. Jeder behält die eigene Spur. Erst mit Zustimmung von B und laufender Bereinigung beide Bahnen erwarten. Bei gleichen Wiedergabezeiten müssen die Seiten vertauscht dieselben Positionen zeigen. Die Zielmarken jeder Bahn einzeln antippen. Auf A widerrufen und auch auf B das Ende der gemeinsamen Ansicht prüfen. Ohne gewertete vollständige Spur bleibt der Replay-Fall offen.
4. Zum Kartenbild zurückkehren, eine alte aktive Sitzung ausschließen. Nach App-Neustart und erneuter Anmeldung den 60-m-Eintrag, frühere Zielzeiten, Einstellungen und Kontozuordnung prüfen. Ein temporäres gemeinsames Replay ist kein dauerhafter Verlaufseintrag.
5. Mit beiden Testpersonen die Sichtbarkeit in der 60-m-Zeitliste und den Rekorden prüfen. Beide privat, nur A, beide öffentlich, nur B, beide wieder privat. Nach jeder Änderung neu laden und als Gast gegenprüfen. Die Rangliste zeigt die persönliche Bestzeit, nicht zwingend den jüngsten Lauf. Bei längeren Listen die Platzgrenze beachten. Die eigenen Zielzeiten bleiben von den Freigaben unberührt.

Der [isolierte SQL-Lauf mit den beiden Verlaufsmodulen](https://github.com/Tokioace/Runnit/actions/runs/50136032660/job/154595694259) ist die technische Vorprüfung. Die Installation auf dem vorgesehenen Dienst, die Realtime-Zustellung und der gemeinsame Start auf zwei iPhones bleiben gesondert nachzuweisen.

## Mehrdeutige Exporte mit unterschiedlichem Detailumfang

Ein älterer Bericht kann ohne Leistungsblock, Rhythmusdaten oder ergänzende Intervallwerte vorliegen. Stimmen alle auf beiden Seiten vorhandenen Werte überein, bleibt die Zuordnung mehrdeutig. Der Einzelvergleich und der Paarvergleich zählen die betroffenen Versuche unter `identicalReports`. Das gilt auch, wenn ein kurzer Bericht zu mehreren ausführlichen Berichten passt. Kein betroffener Versuch belegt einen Gleichstand oder fließt als Messfehler von null Millisekunden ein.

Unterscheiden sich gemeinsame Messwerte, etwa die Anzahl der erfassten Bewegungssignale, bleibt der Vergleich bei gleicher Zielzeit möglich. Der tatsächliche Start auf zwei Geräten und die unabhängige Referenz sind weiterhin vor Ort nachzuweisen.

Für Geschwindigkeits- und Beschleunigungsintervalle sind die relativen Zeitgrenzen allein oder die vollständigen Felder des jeweiligen Exports zulässig. Zusätzliche Angaben wie Koordinaten oder Benutzerkennungen machen den Bericht ungültig. Auch mehrdeutige Kopien durchlaufen diese Prüfung. Den fehlerhaften Export lokal belassen und den Versuch gemäß Feldprotokoll als `failed-invalid-export` dokumentieren.
