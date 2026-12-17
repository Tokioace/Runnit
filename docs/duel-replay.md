# Gemeinsames Replay – isolierter SQL-Kandidat

Prüfung auf dem frischen PostGIS-Schema der bestehenden CI direkt nach `test_rival_contacts.sql` im Job `full-schema` ausführen.

```sh
docker exec "$DB_CONTAINER" psql -X -U postgres -d runnit_schema_test -v ON_ERROR_STOP=1 -f /tmp/db/release-candidates/test_duel_replay.sql
```

Der Test verwendet die bestehenden synthetischen Auth-Rollen, installiert `rival_contacts.sql` und `duel_replay.sql` gemeinsam und rollt vollständig zurück. Ein separater Installationsversuch setzt die geprüften Session-, Ergebnis- und Löschregeln sowie `rival_contacts.sql` voraus. Als postgres mit `psql -X -1 -v ON_ERROR_STOP=1` in READ COMMITTED laden. Dieser Entwurf aktiviert keine Funktion in der App und plant keinen Dienst ein.

## Zustimmung und Abruf

Die App zeigt „Gemeinsames Replay“ erst beim bestätigten 1v1 über 50, 60 oder 100 m mit vollständiger eigener Spur an. Ein möglicher Einwilligungstext lautet „Meine Zeit- und Streckenpunkte für dieses Duell freigeben. Erst wenn ihr beide zustimmt, könnt ihr beide Läufe vergleichen. Die Freigabe endet zehn Minuten nach dem zweiten Zieleintrag. Du kannst sie vorher widerrufen.“ Füge eine eigenständige Bestätigung und „Freigabe widerrufen“ hinzu. Eine frühere Anzeige oder externe Kopie lässt sich nachträglich nicht zurückholen. Neue Übertragungen sind unabhängig von Rennen und Wertung. Keinerlei automatische Freigaben, auch bei einer Revanche.

`public.duel_replay(p_user_id uuid,p_duel_id uuid,p_action text,p_run jsonb)` läuft mit der aktiven Supabase-Sitzung. Nur `share` nimmt die eigene Spur aus dem bestätigten Lauf an. Sie enthält ausschließlich `{timeMs,points:[{ms,m}]}`. Bei `status`, `take` und `revoke` ist `p_run` SQL NULL. Identisch wiederholte Freigaben verlängern die Frist nicht. Der erste gültige Inhalt bleibt unveränderlich. Status nach einer unklaren Antwort nachlesen.

- `available` bedeutet, dass keine eigene Zustimmung vorliegt. `waiting` steht für die eigene Freigabe ohne freigegebenes Paar.
- `ready` erlaubt `take`. Nur dessen erfolgreiche Antwort enthält `mine` und `peer`, jeweils als SprintGhost. Ansonsten sind diese Felder null. Wiederholte Abrufe aus denselben beiden Sitzungen sind möglich.
- `closed` deckt Ablehnung, Widerruf, Sperre, Fristende und ungültige Eingaben ab. Die App muss frühere Anzeigen dann leeren. Sessionfehler liefern zusätzlich SQLSTATE 42501. Die lokale eigene Wiedergabe und bestätigte Zielzeiten bleiben unabhängig verfügbar.

Beide Antworten erneut gegen die bestätigten Konten, Distanz und Zeiten prüfen. Freigaben und Abrufe nur im Speicher der aktiven Ansicht halten. Bei Konto- oder Sitzungswechsel, Schließen, Verbindungsabbruch oder Widerruf verwerfen. Vor erneutem Anzeigen Status prüfen. Für einen laufenden Vergleich regelmäßig und nach Rückkehr in den Vordergrund nachprüfen. Keine Spuren in URLs, Logs, Analyse, Screenshots mit echten Konten, Browser-Cache oder dauerhaften Warteschlangen ablegen. Gateways müssen Antwort-Caching und Body-Logging ausschließen. Vor Aktivierung Gateway-Limits, Fehlerraten, Sessionwechsel, konkurrierende Sperren und echte Geräte prüfen.

## Ablauf und Löschung

Jeder Abruf prüft die serverseitige Frist ab dem späteren Zieleintrag. Widerruf und Kontaktsperre entfernen Spuren und Sitzungshashes unmittelbar aus der Tabelle. Ein leerer Beleg verhindert verspätetes Wiederanlegen bis zum Fristende. Kontolöschung und Duelllöschung räumen über Fremdschlüssel auf.

Für die physische Tabellenbereinigung vor einer Freigabe einen kontrollierten vorhandenen Worker als Eigentümer minütlich `SELECT runnit_private.cleanup_duel_replays(100);` aufrufen lassen. Immer in einer eigenen kurzen Transaktion, bei vollem Batch wiederholen. Keine Berechtigung an App-Rollen vergeben. Eine ausbleibende Bestätigung für zwei Minuten stoppt neue Spur-Uploads. Die Frist sperrt auch bei einem ausgefallenen Worker den Abruf. Bei Fehlern den Worker wiederherstellen und überfällige Zeilen bis zum leeren Rückstand abarbeiten. Den Zeitpunkt des letzten erfolgreichen Laufs und die Anzahl überfälliger Zeilen überwachen. Nur die Zähler erfassen. Vor Aktivierung den Löschlauf einschließlich Wiederanlauf sowie die Aufbewahrungsregeln von WAL, Backups und Protokollen prüfen. Zeilenlöschung garantiert keine sofortige physische Entfernung alter Sicherungskopien.
