# RUNNIT · Löschbestätigung im Testbetrieb

**Schritte 104 bis 106 · Stand 27. Dezember 2026 · RUNNIT-TEST**

Der Testserver verarbeitet jetzt die Bestätigung zu einem geprüften Löschantrag. Für die Schritte 105 und 106 durchlief jeweils ein neu angelegtes Wegwerfkonto den gesamten Weg durch Supabase Auth, die Datenbank, das Löschskript und den Bestätigungsdienst. Die Mail wurde simuliert. Der bereits bestätigte Empfang einer Nachricht über die eigene Domain gehört zu Schritt 103.

## Was dauerhaft eingerichtet ist

- Nur Testidentitäten mit dem vom Server gesetzten Merkmal `runnit_qa` und einer aktiven Sitzung können einen eigenen Antrag anlegen. Die beiden bisherigen Testkonten sind ausgeschlossen. Die Datenbank setzt den Zeitstempel und weist einen zweiten Antrag für dasselbe Konto ab.
- Die private Tabelle `runnit_mail.jobs` speichert keine E-Mail-Adresse und keinen Anmeldeschlüssel. Der Dienst bindet die Vorbereitung an die verifizierte Identität, die Sitzung, einen Prüfwert des Tokens und ein unabhängiges Duell. Die Vorbereitung läuft nach 15 Minuten ab.
- Die Edge Function `runnit-test-erasure-receipt` verlangt den serverseitigen Projektschlüssel. Eine App kann weder den Empfänger wählen noch eine Löschung über die Funktion auslösen. Der Löschvorgang bleibt dem gesonderten Testskript vorbehalten.
- Der Bestätigungsdienst prüft die Ablehnung der bisherigen Sitzung bei Auth und PostgREST sowie das Fehlen der zugehörigen Daten. Ein einzelner Datenbankvorgang reserviert den Auftrag und entfernt den Bezug zu Konto, Sitzung und Kontrollduell.
- Die Standardeinstellung simuliert die Zustellung. Ein Versand im Testbetrieb erfordert eine gesonderte, befristete Freigabe für den einzelnen Vorgang und ein serverseitig konfiguriertes Testpostfach. Unklare Antworten führen zur manuellen Prüfung. Es gibt keinen automatischen zweiten Lösch- oder Versandversuch.
- Ein stündlicher Auftrag markiert abgelaufene Vorbereitungen und unklare Versandvorgänge zur Prüfung und entfernt Einträge, die älter als 24 Stunden sind. Er hat keine Versandfunktion. Die Einrichtung ist bestätigt. Ein späterer planmäßiger Durchlauf wurde noch nicht beobachtet.

## Private Strecken und Freigabeprüfung

Schritt 104 hatte dem Server Leserechte an der Spalte `private_courses.user_id` eingeräumt. Damit stimmten nur noch 14 der 16 geprüften Street-Funktionen mit dem erwarteten Stand überein. Schritt 106 entzog das Recht. Der unveränderte Prüfer meldete vor und nach dem Löschtest wieder 16 von 16 und `runnit/street-v8`. Serveruhr und Ergebnisfunktionen bestanden die Prüfung ebenfalls.

Nur auf RUNNIT-TEST fragt das Skript über `runnit_test_course_count` die Anzahl privater Strecken ab. Die Prüfung verlangt ein markiertes E-Mail-Testkonto mit einem höchstens eine Stunde alten Antrag. Nach der Löschung gilt die Freigabe nur für die in der Vorbereitung gebundene Kennung und höchstens 15 Minuten ab Vorbereitung. Keine andere App-Rolle kann die Funktion aufrufen. Bei einer fehlenden oder ungültigen Antwort stoppt das Skript. Es weicht nie auf eine Tabellenabfrage aus. Nach der Vorbereitung prüft es vor der Löschung erneut die Restlaufzeit von Sitzung und Kontrollduell.

## Prüfnachweise

| Prüfung | Ergebnis |
| --- | --- |
| Zugriffsrechte der Funktion | Gast und öffentlicher App-Schlüssel erhielten HTTP 403. Eine zusätzliche Empfängeradresse führte zu HTTP 400. Der Server erhielt HTTP 200. |
| Datenbank | Die in einer Transaktion getesteten Schutzregeln für Konto, Sitzung, doppelte Anträge, vorzeitigen Versand, Mehrfachzugriff und nachträgliche Statusänderung bestanden. Die Testdaten wurden zurückgerollt. |
| Skripte und Dienst | 31 Tests zu Löschung und Sitzungen sowie 14 simulierte Dienstszenarien bestanden. Die Ausführung erfolgte im Arbeitsspeicher. |
| Testlauf über Supabase | In Schritt 106 speicherte das neue Testkonto eine eigene Strecke. Die Zählung ergab vor der Löschung eins und danach null. Das Löschskript bereitete die Bestätigung vor, entfernte das Wegwerfkonto per Auth-Admin-API und prüfte das Ergebnis. Die unabhängige Nachkontrolle fand keine Streckenschlüssel dieses Kontos. |
| Alte Sitzung | Auth antwortete mit HTTP 403. PostgREST lieferte HTTP 200 mit einer leeren Liste. Das zuvor sichtbare Kontrollduell war unabhängig davon weiter vorhanden. |
| Abschluss | Pro Durchlauf blieb genau ein Eintrag mit dem Status `simulated` ohne Konto-, Sitzungs- oder Duellbezug zurück. Die Datenbank sperrte die Versandfreigabe während des gesamten Durchlaufs zusätzlich. Der erneute Abschluss wurde mit HTTP 409 abgewiesen. |
| Nachkontrolle | Beide ursprünglichen Konten und Profile, zwei Wochenziele, drei Sprintzeiten, eine private Strecke und zwei Streckenschlüssel blieben unverändert. Keine offenen Anträge, Sitzungen oder Testduelle. Die temporären Helfer wurden entfernt. Die frühere Testfunktion `runnit-qa101` liefert in Version 13 nur noch HTTP 410 bei aktivierter JWT-Prüfung. |

Ein zusätzlicher Supabase-Hinweis zur Auswertung der Sitzungsdaten wurde mit einer angepassten Zugriffsklausel behoben. Die drei zuvor vorhandenen Warnkategorien blieben bestehen. Sie betreffen Funktionen mit erhöhten Rechten und den deaktivierten Schutz vor kompromittierten Passwörtern.

## Grenzen und Übernahme

Die Datenbankänderungen und der Bestätigungsdienst sind auf RUNNIT-TEST aktiv. Die SQL-Datei fasst die getesteten Änderungen für eine leere Warteschlange zusammen. Die separate Testdatenbank für den bisherigen Löschtest ohne Warteschlange bleibt unterstützt. Die App-Freigabe, RUNNIT-BETA, Produktion und iOS bleiben unverändert.

Für reguläre Nutzer fehlen weiterhin die sichere Zuordnung zum bestätigten persönlichen Postfach, der Umgang mit externen Identitätsanbietern, die Prüfung der Aufbewahrung und die Freigabe des App-Ablaufs einschließlich Gerätetest. Das Testpostfach darf dafür nicht als allgemeines Ziel verwendet werden.

## Hinweise zum Quellcode

Die Funktion liegt unter `supabase/functions/runnit-test-erasure-receipt`. Nur für diesen Endpunkt ist `verify_jwt = false` gesetzt. Die Funktion vergleicht den Header `apikey` mit dem serverseitigen Standardschlüssel und lehnt andere Schlüssel ab. Sie akzeptiert die Phasen `check`, `prepare` und `complete`. Für Vorbereitung und Abschluss validiert sie zusätzlich die Sitzung gegen Auth und das Kontrollduell. Zugangsdaten gehören ausschließlich in die Serverumgebung. Die Testzustellung benötigt sowohl `RUNNIT_TEST_RECEIPT_TO` und `RESEND_API_KEY` als auch eine gültige Freigabe im Feld `permit_until`. Kein Client hat Zugriff auf dieses Feld.

Für die in Supabase geprüfte Version 1 des Dienstes gelten diese funktionsspezifischen Einstellungen.

```toml
[functions.runnit-test-erasure-receipt]
entrypoint = "./functions/runnit-test-erasure-receipt/index.js"
verify_jwt = false
```

Die Datei `db/release-candidates/runnit_test_receipts.sql` ist für ein isoliertes Testprojekt im dokumentierten Ausgangszustand bestimmt. Sie setzt die Schutzregeln und die Prüfungen in einer Transaktion um. Auf dem bereits eingerichteten Testserver keinesfalls erneut ausführen. Die reguläre SQL-Prüfung in GitHub führt diese projektspezifische Datei nicht aus. Für einen isolierten Nachbau müssen die Projektbindung und die übrigen Testvoraussetzungen vorab separat geprüft werden.

Ohne Netz und ohne echte Zugangsdaten lassen sich die Tests mit `node --test tests/accountErasureOperator.test.mjs tests/accountErasureSessionProbe.test.mjs tests/accountErasureNotice.test.mjs` ausführen. Beim Status `review` ist die Löschung bestätigt, der Versand aber unklar. Das Skript meldet in diesem Fall Exitcode 2. Den Versandstatus getrennt klären und keinen Löschvorgang wiederholen.
