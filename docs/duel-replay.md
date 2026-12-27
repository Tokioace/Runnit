# Gemeinsames Replay – isolierter SQL-Kandidat

Prüfung auf dem frischen PostGIS-Schema der bestehenden CI direkt nach `test_rival_contacts.sql` im Job `full-schema` ausführen.

```sh
docker exec "$DB_CONTAINER" psql -X -U postgres -d runnit_schema_test -v ON_ERROR_STOP=1 -f /tmp/db/release-candidates/test_duel_replay.sql
```

Der Test verwendet die bestehenden synthetischen Auth-Rollen, installiert `rival_contacts.sql` und `duel_replay.sql` gemeinsam und rollt vollständig zurück. Ein separater Installationsversuch setzt die geprüften Session-, Ergebnis- und Löschregeln sowie `rival_contacts.sql` voraus. Als postgres mit `psql -X -1 -v ON_ERROR_STOP=1` in READ COMMITTED laden. Dieser Entwurf aktiviert keine Funktion in der App und plant keinen Dienst ein.

## Zustimmung und Abruf

In der Offline-Probe erscheint „Gemeinsames Replay“ nur nach einem bestätigten 1v1 über 50, 60 oder 100 m mit vollständiger eigener Spur. Das Öffnen prüft den Status. Erst „Meine Spur freigeben“ oder „Spur mit Look freigeben“ sendet die eigene Spur. Das Schließen beendet die Anzeige. „Freigabe widerrufen“ beendet die Freigabe, sobald der Server den Widerruf verarbeitet. Eine frühere Anzeige oder externe Kopie lässt sich nachträglich nicht zurückholen. Keine automatische Freigabe, auch bei einer Revanche.

`public.duel_replay(p_user_id uuid,p_duel_id uuid,p_action text,p_run jsonb)` läuft mit der aktiven Supabase-Sitzung. Bei `share` enthält die eigene Spur aus dem bestätigten Lauf ausschließlich `{timeMs,points:[{ms,m}]}`. Bei `status`, `look_support`, `take`, `take_look` und `revoke` ist `p_run` SQL NULL. Identisch wiederholte Freigaben verlängern die Frist nicht. Der erste gültige Inhalt bleibt unveränderlich. Status nach einer unklaren Antwort nachlesen.

- `available` bedeutet, dass keine eigene Zustimmung vorliegt. `waiting` steht für die eigene Freigabe ohne freigegebenes Paar.
- `ready` erlaubt `take` oder `take_look`. Nur deren erfolgreiche Antworten enthalten `mine` und `peer`, jeweils als SprintGhost mit optionalem Look bei `take_look`. Ansonsten sind diese Felder null. Nur der erfolgreiche Paarabruf enthält zusätzlich `remainingMs` zwischen 1 und 600.000. Die Restdauer endet spätestens zehn Minuten nach dem zweiten Zieleintrag oder früher mit Ablauf einer der Sitzungen. Die App zieht vorsorglich die volle Anfragedauer ab. Statusabfragen verlängern die lokale Anzeige nicht. Wiederholte Abrufe aus denselben beiden Sitzungen sind möglich.
- `closed` deckt Ablehnung, Widerruf, Sperre, Fristende und ungültige Eingaben ab. Die App muss frühere Anzeigen dann leeren. Sessionfehler liefern zusätzlich SQLSTATE 42501. Die lokale eigene Wiedergabe und bestätigte Zielzeiten bleiben unabhängig verfügbar.

Der Client gleicht bereits die erste Anfrage mit dem Login ab, in dem das Rennen stattfand. Das Verlassen der Seite stoppt ausstehende Lesezugriffe und entfernt die Gegenspur. Ein angeforderter Widerruf darf bis zum Zeitlimit der Anfrage oder dem Ende der Sitzung weiterlaufen. Bei unklarer Antwort sperrt der Client den erneuten Abruf in diesem Login bis zur Klärung. Er merkt sich dafür nur die Duell-ID im Arbeitsspeicher. Eine unbestätigte Zustellung nach einem App-Abbruch lässt sich so nicht garantieren.

Beide Antworten erneut gegen die bestätigten Konten, Distanz und Zeiten prüfen. Freigaben und Abrufe nur im Speicher der aktiven Ansicht halten. Bei Konto- oder Sitzungswechsel, Schließen, Verbindungsabbruch oder Widerruf verwerfen. Vor erneutem Anzeigen Status prüfen. Für einen laufenden Vergleich regelmäßig und nach Rückkehr in den Vordergrund nachprüfen. Keine Spuren in URLs, Logs, Analyse, Screenshots mit echten Konten, Browser-Cache oder dauerhaften Warteschlangen ablegen. Gateways müssen Antwort-Caching und Body-Logging ausschließen. Vor Aktivierung Gateway-Limits, Fehlerraten, Sessionwechsel, konkurrierende Sperren und echte Geräte prüfen.

## Ablauf und Löschung

Ein Löschlauf mit null entfernten Zeilen kann einen Rückstand haben. Der [Paralleltest](../db/release-candidates/test_sprint_duel.sh) sperrt einen abgelaufenen leeren Beleg. Die Bereinigung muss ihn überspringen, die bisherige Bestätigung zurücknehmen und damit das Angebot einer neuen Freigabe für das 60-m-Duell sperren. Erst nach Freigabe der Zeile und erfolgreichem Folgelauf darf das Angebot wieder erscheinen.

Der Betriebscheck verlangt genau einen passenden Zeitplan. Auch ein zweiter pausierter Auftrag mit demselben Bereinigungsaufruf löst eine Warnung aus. Der [isolierte Katalogtest](../db/release-candidates/test_duel_replay_preflight.sql) bildet die Zeitplanzeilen nur innerhalb einer zurückgerollten Transaktion nach. Er installiert keinen Dienst.

Der [Zeitplan für Supabase Cron](../db/release-candidates/duel_replay_worker.sql) ist ein separat zu prüfender Kandidat. Erst nach bestandener Katalogprüfung und Freigabe der Aufbewahrung einrichten. Er benötigt den vorhandenen Scheduler und die geprüfte private Bereinigungsfunktion. Ein bereits belegter Name oder ein anderer sichtbarer Replay-Auftrag führt zum Abbruch. Der Auftrag für abgelaufene Duelle bleibt unverändert.

Der [Betriebscheck](../db/release-candidates/duel_replay_worker_health.sql) liefert nach Installation nur den Zeitplanstatus, die Aktualität des letzten vollständigen Durchlaufs und die Anzahl überfälliger Einträge. Eine Restmenge nach einem Durchlauf entzieht die bisherige Bestätigung sofort. Neue Freigaben bleiben gesperrt, bis der Rückstand abgearbeitet ist. Bei einer vollen Charge den nächsten Durchlauf abwarten oder als Betreiber eine weitere kurze Transaktion ausführen. Die App darf den Löschlauf weder auslösen noch bestätigen.

Jeder Abruf prüft die serverseitige Frist ab dem späteren Zieleintrag. Widerruf und Kontaktsperre entfernen Spuren und Sitzungshashes unmittelbar aus der Tabelle. Ein leerer Beleg verhindert verspätetes Wiederanlegen bis zum Fristende. Kontolöschung und Duelllöschung räumen über Fremdschlüssel auf.

Für die physische Tabellenbereinigung vor einer Freigabe einen kontrollierten vorhandenen Worker als Eigentümer minütlich `SELECT runnit_private.cleanup_duel_replays(100);` aufrufen lassen. Immer in einer eigenen kurzen Transaktion, bei vollem Batch wiederholen. Keine Berechtigung an App-Rollen vergeben. Eine ausbleibende Bestätigung für zwei Minuten stoppt neue Spur-Uploads. Die Frist sperrt auch bei einem ausgefallenen Worker den Abruf. Bei Fehlern den Worker wiederherstellen und überfällige Zeilen bis zum leeren Rückstand abarbeiten. Den Zeitpunkt des letzten erfolgreichen Laufs und die Anzahl überfälliger Zeilen überwachen. Nur die Zähler erfassen. Vor Aktivierung den Löschlauf einschließlich Wiederanlauf sowie die Aufbewahrungsregeln von WAL, Backups und Protokollen prüfen. Zeilenlöschung garantiert keine sofortige physische Entfernung alter Sicherungskopien.

## Prüfung vor der Beta

[duel_pair_preflight.sql](../db/release-candidates/duel_pair_preflight.sql) liest ausschließlich den PostgreSQL-Katalog. Sie prüft beide Schnittstellen samt Rückgabetyp, Ausführungsrechten, Suchpfad und Prüfsumme der geprüften Funktionskörper. Der Sammelabruf für historische Ergebnisse läuft mit den Rechten des Aufrufers. Der gemeinsame Replay-Abruf hat einen eigenen geschützten Berechtigungskontext.

Am 17.12. ergab die Abfrage auf RUNNIT-BETA zweimal `missing-signature`. Der reguläre Verlauf kann bei einer eindeutig fehlenden Sammelfunktion auf einzelne Ergebnisabfragen zurückgreifen. Die App darf keine gegnerische Spur aus Endzeiten erfinden. Der Betreiber muss vor einer Aktivierung insbesondere Löschfristen, Aufräumprozess, Widerruf und Verhalten zweier Geräte nachweisen.

Der Wegwerftest `test_upgrade_sprint_slots.sql` bindet den Replay-Kandidaten nach den Street-Funktionen innerhalb des rücksetzbaren Upgrades ein. Er prüft auch absichtlich veränderte Berechtigungen und Eigenschaften und erwartet danach die Wiederherstellung des Ausgangszustands. Das Skript ist ausschließlich für die synthetische Testdatenbank bestimmt.

## V372 · Ausfall der Bereinigung

Die isolierte SQL-Probe wiederholt denselben gültigen Upload mit einer über zwei Minuten alten Bestätigung, einer Bestätigung aus der Zukunft und nach erfolgreicher Bereinigung. In den ersten beiden Fällen muss der Speicher leer bleiben. Erst nach der Wiederherstellung wird die erste Einwilligung angenommen. Der Versuch wird über einen Savepoint zurückgesetzt. Am Ende darf eine Teilbereinigung von zwei der fünf abgelaufenen Belege die Bestätigung nicht erneuern. Der letzte Durchgang muss sie erneuern. Diese Prüfung startet keinen Dienst und belegt keinen laufenden Betrieb.

## V384 · Neue Freigaben bei unterbrochener Bereinigung

Für eine bislang nicht geteilte Spur prüfen Status, Abruf und Übermittlung denselben aktuellen Bereinigungsnachweis. Ein fehlender, über zwei Minuten alter oder in der Zukunft liegender Nachweis ergibt `closed`. Dadurch bietet die App keine neue Zustimmung an, wenn sie die Spur aktuell nicht speichern könnte. Die Prüfung beim Schreiben bleibt notwendig, da der Dienst nach der Statusabfrage ausfallen kann. Wer bereits zugestimmt hat, muss weiterhin den Wartezustand sehen und seine Spur widerrufen können. Die [isolierte SQL-Probe](../db/release-candidates/test_duel_replay.sql) prüft dafür beide Rollen, den leeren Widerrufsbeleg und die Rückkehr nach einer erfolgreichen Bereinigung.

Die Änderung betrifft den Installationskandidaten. Der gemeinsame 1v1-Abruf bleibt auf die isolierte Kontoprobe beschränkt, bis die Installation, der Betrieb des Bereinigungsdienstes, der Widerruf auf zwei Geräten und der Datenschutz nachgewiesen sind. Das lokale Replay der eigenen Spur ist unabhängig davon verfügbar.

## V393 · Fehlende Schnittstelle bei der Freigabe

Nur die genaue PostgREST-Antwort auf die Statusfrage mit HTTP 404, leerem Datenteil, PGRST202 und der erwarteten Funktionssignatur bedeutet, dass der Server das gemeinsame Replay zurzeit nicht anbietet. Die eigene Spur bleibt verfügbar. Ein bewusster erneuter Abruf kann nach der Umstellung die normale Einwilligung anbieten. Die App überträgt dabei keine Punkte.

Fehlt die Funktion während einer bestehenden Freigabe, die fremde Spur aus der Ansicht nehmen und den Widerruf weiter anbieten. Nach einer verlorenen Widerrufsantwort gilt die Freigabe als ungeklärt, bis der Dienst die Schließung bestätigt. Ein fehlender Endpunkt liefert keine Bestätigung. Beim erneuten Öffnen mit derselben Sitzung keine fremde Spur wiederherstellen, solange die Antwort aussteht.

Die [V392-Probe](https://github.com/Tokioace/Runnit/actions/runs/50136032660/job/154595694259) hat die gemeinsame Freigabe und den Widerruf am selben synthetischen 60-m-Duell wie die Ergebnis- und Historienprobe geprüft. Die wiederhergestellte Kopie begann ohne Serveruhr, Sammelabfrage und gemeinsames Replay. Eine aktive Bereinigung auf dem vorgesehenen Dienst oder ein Test auf zwei iPhones ist damit nicht belegt.

## V394 · Widerruf bei ausbleibender Antwort

Ein Statusabruf kann bei einem 60-m-Duell ohne Versionskennung `closed` ergeben, obwohl der Dienst mit gültiger Kennung weiter `ready` liefert. Das prüft [der SQL-Test zum Mischbetrieb](../db/release-candidates/test_duel_replay.sql). Das bloße Nachlesen darf daher niemals einen ausgebliebenen Widerrufsbeleg ersetzen.

- Beim Absenden einer Freigabe merkt sich die App pro aktiver Anmeldung die Duell-ID und den Zustand. Eine fehlende Statusfunktion oder ein überholender Lesezugriff darf nach dem Neuaufbau der Ansicht weder eine zweite Übermittlung anbieten noch die Widerrufsoption verlieren.
- Beim Widerruf verschwindet die Gegenspur sofort. Bleibt die Antwort aus, bleibt der Widerruf ungeklärt und kann ausdrücklich wiederholt werden. Keine automatische Wiederholung. Weder ein späteres `closed` noch ein späteres `ready` über den Leseweg dürfen die Sperre entfernen.
- Nach einer gültigen direkten `revoke`-Antwort bleibt das Duell in dieser Anmeldung für die Wiedergabe gesperrt. Die allgemeine Antwort `closed` verspricht keine physische Löschung. Die Zustandsdaten enthalten keine Spuren und werden weder im Browser-Speicher noch in der Keychain abgelegt. Nach dem Ende des Prozesses gibt es keine Zustellgarantie.

Im Zwei-Konten-Test den ersten Widerruf vor der Verarbeitung mit HTTP 502 scheitern lassen. Die Ansicht zweimal schließen und erneut öffnen. Trotz der unterschiedlichen Statusantworten darf der erste Runner nur seine eigene Spur sehen. Der zweite sieht beide, bis der erste den Widerruf wiederholt und die nächste Berechtigungsprüfung die Gegenansicht beendet. Auf zwei iPhones mit einem dafür eingerichteten Testdienst wiederholen.

### Installation und Berechtigungen prüfen

Die [Katalogprüfung für Replay-Daten](../db/release-candidates/duel_replay_preflight.sql) ergänzt die [Prüfung der beiden öffentlichen Duellfunktionen](../db/release-candidates/duel_pair_preflight.sql). Auf PostgreSQL 17 genau eine Zeile mit `replay_match=true` und siebenmal `matched` erwarten. Fehler oder fehlende Werte offenlassen. Die Abfrage ruft keine App-Funktion auf und liest weder Sitzungen noch Laufdaten.

Sie vergleicht die vier geprüften Funktionskörper, Parameter, Rückgabetypen, Ausführungsrechte und den Standardwert der Bereinigung. Für beide privaten Tabellen kontrolliert sie unter anderem Spaltenrechte, RLS und den Ausschluss aus der Realtime-Publikation. Der Sperrtrigger muss nach neuen oder geänderten Kontakten auf die vorgesehene Funktion verweisen und aktiv sein.

Für `duel_replays` müssen genau drei Fremdschlüssel bestehen. Die Duellkennung verweist auf `public.duels.id`, beide Teilnehmer auf `public.users.id`. Alle drei UUIDs sind Pflichtfelder. Die Datenbank muss die Schlüssel validiert haben und sofort prüfen. Beim Löschen einer referenzierten Zeile wird der Replay-Eintrag automatisch entfernt. Die Prüfung kontrolliert die internen Trigger auf beiden Seiten jedes Schlüssels. Bei Abweichung meldet der interne Bericht `unsafe-links`. Ein anderer Name der Verknüpfung nach einer Wiederherstellung ist zulässig.

Die getrennte [isolierte Gegenprobe](../db/release-candidates/test_duel_replay_preflight.sql) verwendet nur die wiederhergestellte 951-Kopie in CI. Sie verändert nacheinander zwanzig Eigenschaften in einer zurückgerollten Transaktion. Den Test und die Installationsskripte niemals auf dem gehosteten Projekt ausführen.

Am 17. Dezember 2026 um 19:43 UTC lieferte die rein lesende Katalogprüfung auf RUNNIT-BETA vier fehlende Signaturen, zwei fehlende Tabellen und einen fehlenden Sperrtrigger. Die individuelle Wiedergabe bleibt möglich. Ein späterer positiver Katalogvergleich allein belegt weder das regelmäßige Löschen noch die Wirkung von Widerruf und Sperre über zwei Geräte.

## V401

Der reguläre Client fragt nach der Statusprüfung mit `look_support` die Unterstützung für den Look ab. Nur ein eindeutig bestätigter Vertrag bietet die zweite Schaltfläche an. Die einfache Freigabe überträgt ausschließlich den relativen Verlauf. Bei `share_look` kommt ein Feld `look` hinzu. Es enthält genau zwölf Indizes in der Reihenfolge Modell, Gesicht, Hautton, Frisur, Haarfarbe, Körperbau, Oberteil, Hose, Schuhe, Accessoire, Akzent und Stofffarbe. Jeder Wert muss im zugehörigen Creator-Katalog liegen. Keine Profilbilder, Namen oder freien Textfelder. Die App liest den Look bei der ausdrücklichen Freigabe im aktiven Konto. Spätere Änderungen werden nicht nachgesendet.

`take` entfernt beide Looks für ältere Clients. `take_look` liefert pro Spur höchstens den freigegebenen Look. Weder Status noch Verfügbarkeitsprüfung geben Auskunft über das Aussehen. Für die gegnerische Spur ohne Look zeigt die App eine einfarbige Silhouette und kennzeichnet den Look als privat. Dieselben Fristen, Zugriffskontrollen, Sitzungsprüfungen und Löschregeln wie für die Spur gelten auch für den Look. Ein ungeklärter Widerruf bleibt bei einem veralteten Freigabeknopf derselben Sitzung gesperrt. Der Gegnerlook gehört nur zur aktiven Anzeige. Er darf das lokale Profil nie überschreiben.

Die eigene Spur und der eigene Ghost verwenden den gespeicherten lokalen Look des Kontos. Bei geänderten Farben oder Brillen bleiben die Creator-Werte in beiden Bahnen erhalten. Vier exakt passende Bildfolgen entlasten die kleinen Ansichten. Andere Looks laufen sichtbar mit dem jeweiligen 3D-Modell. Ohne WebGL oder bei Ladefehlern bleibt die vereinfachte Zeichnung als technische Rückfallebene verfügbar. Der Serverteil liegt weiterhin ausschließlich als isolierter Kandidat vor.

## V404

Ergänzung zu V401. Widerruft jemand die Freigabe, entfernen alle offenen Ansichten desselben Duells am selben Sitzungssignal im laufenden JavaScript-Kontext sofort die fremde Spur und den fremden Look. Bei ausbleibender Bestätigung bleibt der Widerruf ungeklärt. Die Benachrichtigung überträgt weder Namen noch Profildetails. Andere Sitzungen und Geräte bleiben auf ihre Statusprüfung im Abstand von fünf Sekunden und die bestehende Ablaufgrenze angewiesen. Keine lokale Meldung verlängert eine Freigabe.

## V470

Am 18.12.2026 zwischen 23:26 und 23:32 UTC ergab die rein lesende Prüfung von RUNNIT-BETA zweimal `missing-signature` für die gemeinsamen Schnittstellen und `missing` für die Uhr. Der Katalog bestätigt für neue Funktionen von `postgres` in `public` ein Standardrecht für `service_role`. Die aggregierte Prüfung fand hierfür keinen globalen Eintrag. Der vorhandene Einzelabruf `get_duel_results(uuid)` ist für die App-Rolle nicht weitervergebbar.

Damit konnten die bisherigen Kandidaten für Sammelabruf und Uhr bei der Installation einen zusätzlichen Leser erhalten. Beide entziehen die Standardrechte explizit und gewähren nur der App-Rolle den Aufruf. Die Katalogprüfungen für diese beiden Funktionen und das gemeinsame Replay beanstanden auch weitergebbare App-Rechte und zusätzliche direkte Leser außerhalb des Eigentümers. Das Entziehen von Rechten erfolgt ausschließlich im Entwurf und in Wegwerftests. Keine globalen Standardrechte des Projekts ändern.

Die isolierte Wiederherstellungsprobe stellt die beobachtete Voreinstellung ausschließlich innerhalb der bewachten Transaktion für diese beiden Kandidaten nach. Sie kontrolliert anschließend auch die wirksamen Rechte. Abweichende Rechte in den Negativproben werden am Sicherungspunkt zurückgesetzt. Die echte Wartungsfreigabe und ein Test mit zwei Konten über PostgREST bleiben erforderlich.

## V485 · Widerruf nach dem Schließen des Zielbilds

In der isolierten Kontoprobe das bestätigte Duell unter „Meine Rennen“ auswählen. Die Aktion unter dem Wochenziel nennt Distanz und Zeitpunkt. Eine zweite Bestätigung erklärt die Sperre für beide Teilnehmer. Die Auswahl sagt nichts über eine bestehende Freigabe aus. Die eigene Zielzeit erlaubt keine sichere Berechnung des Ablaufs, weil die zweite Serverbestätigung später eintreffen kann.

Beim Öffnen des Dialogs keine Spur abrufen und keine Freigabe ändern. Erst die Bestätigung darf nach erneuter Sitzungsprüfung genau `revoke` mit leerer Laufspur senden. Das sperrt den Vergleich auch bei einer noch ausstehenden Erstfreigabe. Bereits geöffnete Vergleiche desselben Logins blenden die Gegenspur sofort aus. Nach einer verlorenen Antwort nur auf ausdrücklichen Wunsch erneut versuchen. Bei Leseproblemen im Verlauf ist dieser zusätzliche Weg noch nicht gesichert. Die Prüfung mit echten Geräten und dem Löschdienst steht aus.

## V486 · Widerruf bei unvollständigem Verlauf

Die laufende Sitzung merkt sich ab einer eigenen Freigabe oder einer bestätigten gemeinsamen Spur den Verweis auf das Duell, das aktive Sprintziel und den lokalen Zeitpunkt der Aktion. Keine Strecke, Zielzeiten, Tokens, Profilmerkmale oder Positionen ergänzen. Ist der Verlauf fehlerhaft, unvollständig oder noch im Aufbau, kann „Meine Rennen“ damit vorübergehend einen eigenen Widerruf anbieten. Das Betreten der Seite allein löst keinen Replay-Abruf aus. Den Zustand nach einem erneuten Lesen nicht als Nachweis eines Widerrufs interpretieren.

Die Hilfsanzeige verwendet ein Zeitfenster von zehn Minuten auf dem Gerät. Die verbindliche Frist prüft der Server ab Eingang der zweiten Zielzeit. Nach einem Neustart oder einer anderen Anmeldung gibt es keinen lokalen Verweis mehr. Dann bleibt das bestätigte Duell im geladenen Verlauf der Weg zum Widerruf. Mit dem minimalen Verweis ist ausschließlich `revoke` erlaubt. Die laufende Anmeldung wird vor und nach dem Aufruf überprüft. Bei verlorener Antwort bleibt das Ergebnis offen, bis der Anwender den Widerruf ausdrücklich erneut versucht.

Für die isolierte Wiederholung zwei unterschiedliche Nutzer, eine dritte Sitzung desselben Kontos, einen verzögerten Upload, eine unterbrochene Antwort und eine fehlgeschlagene Statistikabfrage getrennt prüfen. Das [Opt-in für das vorhandene iOS-Paket](ios-native-preview.md#v486--gemeinsame-replays-im-bestehenden-ios-workflow) ist keine Freigabe für den Betrieb.
