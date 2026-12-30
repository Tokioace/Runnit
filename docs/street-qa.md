# Lokale Abnahme für Street Rivals

## Persönlicher Runner und Chat im lokalen Designzweig

Für den Offline-Browserlauf auf `experiment/runnit-personal-aero` werden Konten, Zeitlisten, Nachrichten und alle Schreibantworten im Browser simuliert. Ein grüner Lauf belegt die Bedienung mit diesen Daten. Apple, Push, echte Konten und der Server bleiben unberührt.

```sh
VITE_RUNNIT_PODIUM_ENABLED=true RUNNIT_NATIVE_BACKEND_MODE=offline node scripts/build-native-preview-web.mjs
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-menus
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-podest --medals
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-anprobe --fitting
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-speicherschutz --conflict
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-runner-switch.mjs dist /tmp/runnit-kontowechsel
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-runner-switch.mjs dist /tmp/runnit-wechsel-im-ziel --finish
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-runner-switch.mjs dist /tmp/runnit-lobby-wechsel --inbox
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-gruppe --event --group
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-gruppe-ruhig --event --group --still
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-chat.mjs dist /tmp/runnit-eingang --audio
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-vergleich --return
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-standort --event --still --locate
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-look --look
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-rivalen --rivals
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-rivalen-film --rivals --film
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-contacts.mjs dist /tmp/runnit-kontakte
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-rueckkehr --private-return
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-calendar.mjs dist /tmp/runnit-kalender
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-plans.mjs dist /tmp/runnit-termine
STREET_QA_BROWSER=/usr/bin/chromium STREET_QA_DUEL_60=1 node scripts/qa-account-duel.mjs dist /tmp/runnit-revanche
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-chat.mjs dist /tmp/runnit-privat
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-chat.mjs dist /tmp/runnit-text --clip
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-chat --bubble
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-lobby --lobby
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-alt --legacy-1500
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-lobby-tour --replace --reconnect --crews --film
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-crew-chat.mjs dist /tmp/runnit-crew-lobby --lobby
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-chat.mjs dist /tmp/runnit-status --receipts
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-crew-chat.mjs dist /tmp/runnit-crew-chat
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-crews.mjs dist /tmp/runnit-crews
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-ziehen --gestures
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-ausblenden --dismiss
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-ersatz --replace
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-ersatz-netz --replace --reconnect
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-gasse --alley
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-strassen --street-names
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-kamera --street-names --follow --day
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-tore --editor-map --guidance --lights --night
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-himmel --sky --quarters --sunrise
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-orte --sky --places --full-places --day
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-hoefe --sky --places --details --day
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-hoefe-nacht --sky --places --details --night
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-wetter --weather --quarters --quarter
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-gelaende --relief --quarters --night
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-gewitter --traffic --quarters --night
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-film --traffic --film --quarters --night
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-route-approach.mjs dist /tmp/runnit-anlauf --compact --day
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-planen --editor-map
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-hof-planen --editor-map --details --day
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-hof-grenze --editor-map --seam --day
STREET_QA_BROWSER=/usr/bin/chromium RUNNIT_QA_MONACO=/tmp/monaco.osm.gz node scripts/qa-personal-menus.mjs dist /tmp/runnit-monaco --monaco --day
STREET_QA_BROWSER=/usr/bin/chromium RUNNIT_QA_MONACO=/tmp/monaco.osm.gz node scripts/qa-personal-menus.mjs dist /tmp/runnit-altstadt --monaco --old-town --day
STREET_QA_BROWSER=/usr/bin/chromium RUNNIT_QA_MONACO=/tmp/monaco.osm.gz node scripts/qa-personal-menus.mjs dist /tmp/runnit-altstadt-nacht --monaco --old-town --night
STREET_QA_BROWSER=/usr/bin/chromium RUNNIT_QA_MONACO=/tmp/monaco.osm.gz node scripts/qa-personal-menus.mjs dist /tmp/runnit-rampe --monaco --corner --day
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-vorschau --look --broken-preview
STREET_QA_BROWSER=/usr/bin/chromium RUNNIT_QA_MONACO=/tmp/monaco.osm.gz node scripts/qa-personal-menus.mjs dist /tmp/runnit-treppen --monaco --stairs --night
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-kurzer-weg --gestures --short-drop
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-hof-klein --editor-map --details --compact --night
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-landwechsel --regions --cancel-city
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-crew-chat.mjs dist /tmp/runnit-crew-zaehler --lobby --badge-recovery
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-planen-klein --editor-map --compact
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-gps-kreis --street-names --guidance
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-richtung --editor-map --guidance
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-turn --turn
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event --event
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-ruhig --event --still
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-drehen --event --still --rotate
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-flug-drehen --event --rotate
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-anflug-quer --event --rotate-flight
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-anflug-hoch --event --rotate-flight --landscape
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-klein --event --compact --still
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-eigen --event --compact --own --still
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-quer --event --landscape --still
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-klein-quer --event --landscape --compact --still
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-event-pause --event --large --interrupt
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-map-light.mjs /tmp/runnit-tageslicht
node scripts/qa-city-variety.mjs
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-seifenblase --soap
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-wiederverbinden --soap --reconnect
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-unterbrechung --recovery
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-inbox.mjs dist /tmp/runnit-inbox
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-durchgang --journey --still
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-kompass --event --still --rotate --locate --collide
```

Beim Eintreffen einer Nachricht im Profil bleiben Level, XP, Bestzeit und der Creator an ihrem Platz. `--soap` wartet auf den regulären Postfachabruf. `--soap --reconnect` simuliert zusätzlich eine Rückkehr ins Netz mit verzögerter Profilantwort. Beide prüfen das Layout in jedem Animationsbild bis zum Antippen.

1. Die Bubble mit dem Finger in die Bildschirmmitte ziehen und loslassen. Ohne Einrasten und ohne den Chat zu öffnen muss sie an dieser Stelle bleiben. Zwischen Home, Karte, Rennen, Rangliste, Rivalen, Profil und den Untermenüs wechseln. Die Bubble erneut verschieben und die App öffnen. Bei Drehung, auf kleinen Geräten und an den Rändern müssen Zahl und Schaltfläche erreichbar bleiben. Während einer Messung, im offenen Chat, beim Tippen und über Dialogen muss die Bubble pausieren. Nach Schließen des Tutorials die letzte Position prüfen.
2. Im Profil auf die verschobene Bubble tippen. Bei null, einem und mehreren Absendern öffnet sich die Chat-Lobby. Prüfen, dass weder die Kontaktliste noch ein Chat aufblitzt. Der Wechsel zwischen „Privat“ und „Crews“ sowie Filtern und Schließen dürfen weder einen Verlauf laden noch den Lesestand ändern. Erst die Wahl einer Zeile lädt genau diese Unterhaltung. In beiden Chats muss eine Nachricht vor der Lesebestätigung mindestens 1,2 Sekunden sichtbar sein. Vorschautext ist freiwillig. Bei Kontowechsel, Verbindungsverlust und Widerruf auf alte Inhalte prüfen.
3. In der synthetischen 60-m-Rangliste die drei Runner und die Zeiten prüfen. Bei `--medals` das Band am Kragen beider Siegermodelle, Gold und Pokal auf Platz 1 sowie die geprägten Ziffern auf Silber und Bronze kontrollieren. Bei 320, 390 und 440 Pixeln alle drei Zeiten über der Navigation lesen. Die Chat-Bubble darf in ihrer Standardposition den eigenen Rang nicht verdecken. Bei nicht freigegebenen Looks muss der Duellknopf frei bleiben. Mit `tests/podiumJoints.test.mjs` die Arm- und Handgelenke sowie den unveränderten Stand beider Modelle für Silber und Bronze prüfen. Danach vom eigenen Rang 280 zur Zeit auf Rang 279 springen. Unter Freigaben einen gespeicherten Look teilen und wieder entfernen. Vor einer Aktivierung den SQL-Kandidaten samt Widerruf und Löschung ausschließlich im dafür vorgesehenen isolierten Testschema prüfen.
4. Beide Creator-Modelle mit den neuen Gesichtern und Haaren im Profil und Replay vergleichen. Auf der Karte Standort, Richtung, Gehen, Laufen, Stillstand, veraltetes GPS und die Rückkehr zur flachen Ansicht prüfen. Synthetische Stadtbilder und simulierte Positionen ersetzen die iPhone-Prüfung vor Ort nicht.
5. Bei aktivierten Effekten und freigeschaltetem Ton eine neue private Nachricht empfangen. Das Doppelblub darf beim Wechsel zwischen Menüs nicht erneut erklingen. Beim Antippen muss ein einzelnes Plopp einsetzen. Die Blase soll vom Ablageort aus den Bildschirm ausfüllen und die Lobby freigeben. Aufblitzen der Kontaktliste, des Ladehinweises oder eine vorzeitige Lesebestätigung gelten als Fehler. Bei reduzierter Bewegung muss die Vergrößerung entfallen. Bei einer App-Pause während der Berührung oder einem fehlgeschlagenen Kontaktabruf darf ein erneuter Abruf keine Unterhaltung öffnen.

6. Die Bubble 450 ms ohne Ziehen halten. Erst dann soll unten das × erscheinen. Daneben und unterhalb des × loslassen sowie eine Berührung abbrechen. Die Bubble muss jeweils erhalten bleiben. Auf dem × loslassen. Ein kurzes, tiefes Blub muss genau einmal erklingen. Bei Abbruch, normalem Ziehen, stummen Effekten oder ausgeschalteten Tastentönen muss es ausbleiben. Das Menü einmal direkt und einmal nach einer Pause wechseln. Die Bubble bleibt in der laufenden Anmeldung verborgen, bis eine neue Nachricht erkannt wird. Dann muss sie rechts nahe der Bildschirmmitte zurückkehren. Mit `--replace` eine bereits gelesene Nachricht zwischen zwei Abrufen durch eine neuere mit gleichem Text ersetzen. Der Zähler bleibt auf 1. Mit dem SQL-Kandidaten muss die Bubble trotzdem einmal erscheinen und den Eingangston spielen. Ohne die neue Zeitangabe eines Servers ist nur ein gestiegener Zähler erkennbar.
7. Im Creator beide Modelle abwechselnd bearbeiten. Bei Mann fünf Gesichter, bei Frau vier, jeweils fünf Frisuren prüfen. Der Entwurf muss beim Zurückwechseln wieder da sein. Bei einem früheren Look außerhalb des aktuellen Katalogs nur die Kleidung wechseln und nach dem Speichern die bisherigen Gesichts- und Haar-IDs prüfen.
8. Mit `--alley` die vier Meter breite Testgasse aus zwei Blickwinkeln, in 2D und bei 320 Pixel Breite prüfen. Die Kamera drehen und den Standort beobachten. Es darf keine zweite Fassadenschicht erscheinen. Der Fußpunkt bleibt am GPS-Punkt. Die Figur muss vom Kopf bis zu den Füßen sichtbar bleiben. Am iPhone auch einen Punkt direkt an einer Wand, schwaches GPS und die Akkulast prüfen.
9. In `daylight.png` die drei Looks bei 0°, 90°, 180° und 270° sowie von der Seite vergleichen. Auf Gesicht, Falten im hellen und dunklen Stoff und Bodenkontakt achten. Die Helligkeitsprobe verwendet nur deckende Pixel der Figur. In der App auf Schattenrichtung und einen möglichen weißen Umriss achten.
10. Bei der Stadtprobe sowohl gleich große Häuser in einer Reihe als auch Höfe und L-förmige Häuser ansehen. Beim Verschieben und Drehen der Karte muss dasselbe Grundstück sein Aussehen behalten. Der rechnerische Variantenvergleich berücksichtigt weder die Farben noch die Position und misst keine visuelle Ähnlichkeit.
11. Mit `--look` einen kantigen Runner mit rotem Irokesenschnitt speichern. Das Porträt muss beim ersten Speichersignal zur Auswahl passen. Die Bubble soll bei 390 und 320 Pixeln „Sets“ und die Farbauswahl frei lassen. Auf Silber denselben Runner mit „Dein Look · Nur für dich“ prüfen. Kein Auftrag zur Veröffentlichung darf ausgelöst werden. Anschließend liefert der simulierte Server den identischen Look als freigegeben. Ohne WebGL2 muss auf Silber das passende gespeicherte Bild erscheinen. `tests/podiumOwnerCache.test.mjs` prüft alle drei Podestplätze, fremde Konten und Abweichungen einzelner Merkmale.
12. Mit `--lobby` auf der geöffneten Kontaktliste die Bubble antippen. Bei 390 Pixeln gibt es jetzt zwei Absender. Bei 320 Pixeln sind inzwischen alle Nachrichten gelesen. Jeweils die frische Liste prüfen, „Ungelesen“ und „Alle“ wählen und die Lobby ohne Lesezugriff schließen. Erneut öffnen und bei 390 Pixeln nur Skyline auswählen. Orbit bleibt ungelesen.
13. Mit `--turn` in der Testgasse ohne Kurs und Tempo Standortfolgen in Metern nach Norden simulieren. Bei 0 → 10 muss der Runner nach Norden laufen, bei 0 → 10 → 5 nach Süden und bei 0 → 8 → 8 stehen. Für jede Bildkontrolle bleibt die Uhrzeit des letzten Fixes fest. Das Skript prüft den Kamerawinkel der 3D-Figur. Es prüft weder die reale Ortungsgenauigkeit noch die Zeitmessung des Sprints.
14. Mit `--event` die leuchtende Flagge für das 91 Meter entfernte 60-m-Duell auf der Testkarte antippen. Während des Anflugs darf kein Fenster offen sein. Erst bei Ankunft dürfen Distanz, Gastgeber, Restzeit und Beitritt erscheinen. Über × zum Ausgangsblick zurückkehren. Die Position von GPS-Punkt und Flagge mit den ursprünglichen Bildschirmkoordinaten vergleichen. Schon vor Ende des Rückflugs müssen die Gebäude links und rechts der Startgasse vorhanden sein. Auf leere Häuserzeilen und nachträgliches Aufblitzen achten. Bei `--event --still` muss der Wechsel ohne Animation erfolgen. Mit echten Geräten auch bei langsamer Verbindung, Drehung, eigenen Events, gruppierten Rennen, manuellem Verschieben, Abbruch, Ablauf des Events und Listenwechsel prüfen.
15. Bei 320 × 568 und 568 × 320 mit `--compact`, 390 × 844 und 844 × 390 in der Standardgröße und 440 × 956 mit `--large` testen. Für Querformat `--landscape` ergänzen. Das Leuchtsignal muss auf der Karte erreichbar sein. Nach der Ankunft müssen × und „Beitreten“ oder beim eigenen Event (`--own`) „Absagen“ frei bleiben. Die Prüfung tippt nur auf ×. Anschließend muss auch die Chat-Bubble wieder an ihrer ursprünglichen Stelle stehen. `--interrupt` simuliert bei aktivierter Bewegung eine App-Pause nach dem Antippen. Nach der Rückkehr darf kein verspätetes Eventfenster erscheinen. Ein erneuter Tipp muss funktionieren.
16. Auf zwei Geräten während des Flugs zu Rennen A ein unabhängiges Rennen B starten und später absagen. A muss offen bleiben, solange es gültig ist. Bei Standortwechsel die Entfernungsangabe prüfen. Bei Ablauf von A darf kein Beitritt mehr möglich sein. Auch beim Herauszoomen muss eine Gruppe über die Zahl erreichbar sein. Die lokalen Tests für diese Fälle verwenden simulierte Ereignisse.
17. Die Ortswahl ist in Build 1500 ausgeschaltet. Für eine getrennte Offline-Prüfung mit simulierten Ranglisten und simulierter Ortssuche im lokalen Browserpaket sowohl `VITE_RUNNIT_PODIUM_ENABLED` als auch `VITE_BETA_REGIONS_ENABLED` einschalten. Mit `scripts/qa-personal-menus.mjs` und `--regions` auf „Global“ tippen, die Ortung verweigern und Berlin manuell auswählen. Zwischen Stadt, Land, Global und Distanz wechseln. Die gemeldeten Ränge müssen zur Auswahl gehören. Eine fehlgeschlagene Ortsabfrage darf keine globale Liste als lokale Wertung zeigen. Bei erneuter Ortung nur die gerundeten simulierten Koordinaten prüfen. Die aktuelle Stadt zu Rekorde mitnehmen, dort zum Land wechseln und zurückgehen. Nach Neuladen ist die manuelle Wahl verworfen. In der Variante ohne Regionsfilter mit `--regions-off` prüfen, dass der Ortswechsel fehlt. Kein Zugriff auf reale Standorte oder Änderung der Profilregion.
18. Bei `--pinned` das Podest oben und die persönliche Zeile mit Rang 280 über der Navigation prüfen. Am Anfang, nach dem Scrollen, am Ende und nach dem Sprung zur eigenen Zeile müssen beide an derselben Stelle bleiben. Die eigene Zeile im Feld muss die gleiche Zeit tragen. Nach dem Wechsel zur Distanz ohne Wertung darf keine alte Platzierung erscheinen. Auch den Sonderfall auf Platz 1 bis 3 überprüfen. Wenn Rang und Zeit in der Liste stehen, auf das Fadenkreuz tippen und den Anschluss zum eigenen Eintrag prüfen. In der App auf 320, 390 und 440 Pixeln sowie quer bei 568 und 844 Pixeln auf freie Tippflächen achten. Auf dem iPhone die Aussparung, die Leiste über dem Home-Indikator und das Scrollen nach dem Sprung separat abnehmen.
19. Mit `--scrollbar` zuerst 16 und danach 1.000 simulierte Platzierungen laden. Die gelbgrüne Markierung rechts muss bei der längeren Tabelle kürzer sein. Zwischen Podest und persönlicher Zeile am Griff zur Mitte ziehen. Den letzten Eintrag mit der Ende-Taste erreichen, zur eigenen Platzierung springen, mit dem Pfeil nach oben zurückkehren und auf die Spur tippen. Auf dem iPhone zusätzlich direkt neben einer Vergleichstaste wischen und den Bildschirm drehen. Kein ungewollter Vergleich und keine Bewegung der Top 3. Im direkten Zeitvergleich auf dem kleinen Display bis zum vollständigen Wertungshinweis scrollen.
20. Bei der Rückfahrt vom Karten-Event zur Liste wechseln oder die App anhalten. Nach der Rückkehr dürfen keine verspätete Kamerafahrt und kein erneut geöffnetes Fenster erscheinen. Eine in der Crew begonnene Berührung der Chat-Bubble erst im Kalender loslassen. Die Blase bleibt an ihrer Position und ein neuer Tipp öffnet die Lobby. Das Replay unmittelbar nach dem Öffnen verlassen und danach mit dem anderen Modell aufrufen. Auf fehlende Figuren und abgebrochene Vorschauen achten.
21. Mit `--return` in 1.000 Testeinträgen Platz 502 vergleichen. In der Hauptrangliste und unter „Rekorde“ einmal direkt schließen und einmal vorher einen App-Wechsel mit neuer Antwort simulieren. Vorherige Listenposition, Fokus des Vergleichsknopfs, Podest und persönliche Zeile prüfen. Im Querformat und bei 320, 375, 390 und 440 Pixeln müssen beide Zeiten mit Einheit vollständig in einer Zeile stehen. Auch vom oberen Podest, neben dem eigenen Rang und am Listenende zurückkehren.
22. Mit `--event --still --locate` beim geöffneten Event auf „Meinen Standort anzeigen“ tippen. Das Fenster muss sich schließen, die Karte zum Runner zurückkehren und der Marker wieder anwählbar sein. Auf dem Gerät danach die Übernahme eines frischen GPS-Punkts prüfen. Ohne Antippen darf ein Positionswechsel die Eventkarte nicht schließen.
23. Mit `--gestures` in der Postfachprüfung die Chat-Blase über das × ziehen und die App ohne vorangegangenes Pausensignal fortsetzen. Erst danach loslassen. Die Blase bleibt sichtbar und der nächste Tipp öffnet die Lobby. Mit `--look` den gespeicherten Creator-Look in Blase und Podest prüfen. Den Sonderfall eines fehlgeschlagenen Grafikexports bei unverändertem älterem Look deckt `tests/streetRunnerCache.test.mjs` ab.
24. In `--turn` nach dem Richtungswechsel zwei identische Positionen ohne Geschwindigkeitsangabe erst nach einer Sekunde und dann nach 250 ms liefern. In beiden Fällen muss der Runner stehen. Mit `tests/mapRunnerCity.test.mjs` zusätzlich prüfen, dass kleine fortlaufende Schritte weiterhin Bewegung ergeben.
25. Bei `--look` „Meine Looks“ öffnen und die Löschung von Platz 1 beginnen. Den Inhalt vor der Bestätigung ersetzen. Der Ersatz muss erhalten bleiben und der Dialog die Änderung melden. Das Speichern und Anprobieren auf Platz 2 muss weiter möglich sein. Auch unlesbare Speicherplätze und zwischenzeitlich belegte freie Plätze mit `tests/creatorLocker.test.mjs` prüfen.
26. Bei `--replace --reconnect` die Blase mit einer ungelesenen Nachricht ausblenden. Bei der Netzrückkehr eine neuere Nachricht mit gleichem Zähler und Vorschautext melden. Das Profil muss stehen bleiben. Die Blase muss zurückkehren und beim Antippen die Lobby öffnen. Nur die bewusste Auswahl eines Kontakts darf den privaten Verlauf anfordern. Das Testpostfach liefert die jüngste Sendezeit.
27. Im Standardpaket den eigenen Rang 82 antippen. Auf 320, 390 und 440 Pixeln sowie quer bei 568 und 844 Pixeln dürfen nur die Listenzeilen zwischen Podest und Fußleiste scrollen. Platz 100 muss erreichbar sein. Liefert eine ältere Abfrage zusätzlich nur den eigenen Rang außerhalb der Liste, darf die Fußleiste dafür keinen Sprung anbieten. Die letzte Variante von `--scrollbar` prüft die Darstellung ohne 3D-Posen.
28. Bei `--regions` auf „Deutschland“ wechseln. Der Name darf bei 320, 390 und 440 Pixeln nicht abgeschnitten sein. Für 50, 60 und 100 m je mindestens 44 × 44 CSS-Pixel Tippfläche prüfen. Auf dem iPhone zusätzlich einen langen Städtenamen und vergrößerte Schrift ausprobieren. Die komplette Bezeichnung muss im Auswahlfenster und für VoiceOver verfügbar bleiben.
29. Im getrennten Paket aus Punkt 17 unter „Rekorde“ bei „Deutschland“ und „Top Speed“ 1.000 simulierte Platzierungen laden. Die Fußleiste mit Platz 280 antippen. Direkt davor muss Platz 279 mit 18,07 km/h zu sehen sein, darunter der eigene Rang mit 18,00 km/h. Bis Platz 1.000 scrollen. Podest, Fußleiste und Navigation müssen stehen bleiben. Mit `tests/recordPages.test.mjs` zusätzlich alle fünf Kategorien, einen abgebrochenen Ladevorgang, doppelte Plätze und einen Wechsel des Datenstands prüfen.
30. Im Browser mit `--event --rotate` und mit zusätzlichem `--still` das geöffnete Event ins Querformat drehen. Flagge, × und Beitritt müssen bedienbar bleiben. Nach × muss die Kamera den Runner in der Mitte der sichtbaren Karte zeigen. Die Navigation liegt außerhalb der Karte. Nach dem Zurückdrehen müssen Flagge und Runner auf den ursprünglichen Positionen liegen. Auf dem iPhone gilt die Hochformatsperre. Dort den Flug, die Rückkehr und echte Standortmeldungen im Hochformat prüfen.
31. Bei der Chatvorschau ein geschütztes Leerzeichen vor „m“ genau an die Grenze von 56 Zeichen setzen. Die Vorschau darf mit der Zahl enden. Zähler und Sendezeit müssen erhalten bleiben. Beim Fortsetzen nach einer Änderung des gespeicherten Looks das Porträt auf der Blase, den eigenen Podestplatz, die Karte und beide Replay-Ansichten vergleichen. Bei unverändertem Look muss das laufende Replay weiterlaufen.
32. Bei der zweiten Antwort in Punkt 29 steigt AeroPilot auf Platz 278 mit 18,14 km/h. Im Feld und in der Fußleiste muss ein grüner Pfeil mit der 2 erscheinen. Platz 279 zeigt 18,07 km/h. Platz 1 und 2 tauschen die Reihenfolge. Beim nächsten unveränderten Abruf verschwinden die Pfeile. Bei der ersten Anzeige, nach einer Abmeldung oder bei der ersten Ansicht eines neuen Orts darf kein früherer Platz aus einem anderen Vergleich erscheinen.
33. Mit `--medals` bei 60 m prüfen, dass AeroPilot von Silber auf Gold steigt und NeonRush mit unveränderter Zeit auf Silber zurückfällt. Die Modelle müssen zur Person, Pose, Pokal und Medaille zum neuen Platz gehören. Bei 320, 390 und 440 Pixeln auf die Vergleichstasten, die Pfeile und die feste eigene Zeile achten. Anschließend die Anzeige ohne veröffentlichte Looks prüfen.
34. Mit `--fitting` eine neue Identität auslosen, Kleidung mischen und „Sunset Club“, „Midnight Jam“ und „Coastline“ anprobieren. Modell, Gesicht, Frisur, Körperbau, Haut- und Haarfarbe müssen im 3D-Modell gleich bleiben. „Runner übernehmen“ muss erreichbar bleiben. Erst „Look speichern“ darf den bisherigen lokalen Look ersetzen.
35. Mit `--event --group` drei benachbarte Rennen mit dem eigenen in der Mitte öffnen. Die Gruppe zeigt zuerst eine 3. Nach dem Antippen muss jede Flagge einzeln erreichbar sein. Beim Herauszoomen in vier Richtungen je 21 Pixel vom Mittelpunkt prüfen. Ein Tipp 18 Pixel seitlich muss die Gruppe vergrößern. Der Standort bleibt gleich. Mit `--still` wiederholen.
36. Mit `--audio` im offenen Direktchat die Verbindung unterbrechen und eine neue Nachricht empfangen. Beim Wiederverbinden muss der Eingangston einmal starten und enden. Bei Erstabruf, unveränderter Wiederholung und eigener Antwort muss er ausbleiben. Eine weitere Nachricht mit demselben Text und neuer ID löst ihn erneut aus. Die Web-Audio-Prüfung zählt Starts und Enden im Browser. Lautstärke und Wiedergabe auf dem iPhone separat prüfen.
37. Im Paket mit aktivierter Ortswahl und Podest die Rekorde auf demselben Gerät mit zwei Testkonten und als Gast öffnen. Nur A stimmt der automatischen Ortswahl zu. Bei erteilter Geräteberechtigung muss A nach der Rückkehr Berlin sehen, B und der Gast die globale Liste ohne automatische Standortabfrage. Die eigene Zeile und der private Runner gehören ausschließlich zum aktiven Konto. Beim Gast fehlen beide. Die manuelle Ortssuche bleibt für Gäste möglich. Nach Widerruf in A erneut testen. Auch eine alte geräteweite Einstellung darf keine Abfrage auslösen.
38. Mit `--region-consent` zusätzlich eine manuelle Standortabfrage offen halten. Vor der Antwort von A zu B wechseln, ohne die Seite neu zu laden. Die verspätete Position darf weder an die Ortssuche gehen noch die globale Liste von B verändern. Im Test werden sämtliche Netzwerkantworten abgefangen. Auf dem iPhone mit erteilter und verweigerter Standortberechtigung wiederholen.
39. Mit `qa-runner-switch.mjs` einen ungespeicherten Entwurf im Creator und ein geöffnetes Ghost-Replay bei erneuter Anmeldung, Wechsel des Kontos und Abmeldung prüfen. Beide Testkonten haben dieselben synthetischen 60-m-Zeiten. Das alte Modell darf in keinem der sechs Fälle erhalten bleiben. Die gespeicherten Looks und Spuren beider Konten müssen unverändert bleiben.

    Zusätzlich mit `--finish` drei Solo-Läufe mit simulierten Positionen und abgefangenen Speicheranfragen abschließen. Beim 50-m-Ziel im kleinen Replay nur `resume` auslösen und im Vollbild `pause` gefolgt von `resume`. Dabei jeweils einen geänderten Look ohne zusätzliches Speicherereignis einlesen. Beide Darstellungen müssen die aktuelle Figur ohne Zeitsprung zeigen. Mit offener Zieltafel neu anmelden, beim 100-m-Lauf im Vollbild das Konto wechseln und beim 60-m-Lauf abmelden. In allen drei Fällen müssen die bisherigen Ergebnisdaten, die Vergleichszeit und die Figur verschwinden. Keine weitere Ortung und keine zweite Übermittlung. Die Spuren sind pro Konto und Distanz getrennt zu prüfen. Auf einem iPhone zusätzlich den echten Hintergrundwechsel und die Rückkehr bei unverändertem Runner prüfen.
40. Mit `tests/mapAccountIsolation.test.mjs` einen Netzwechsel während des Ladens von eigenen und regionalen Rennen vormerken und die Sitzung beenden. Die erste Abfrage muss abbrechen, eine zweite darf nicht mehr starten. Mit `tests/bubbleSound.test.mjs` das Sitzungsende während des Tons und vor einer verzögerten Audiofreigabe prüfen. Auf dem iPhone müssen beide Situationen ohne Nachklang der alten Sitzung funktionieren. Der erste Eingangston des neuen Kontos darf nicht unterdrückt werden.

41. Im Crew-Reiter mit zwei aktiven Gruppen, einer Einladung und einer Crew mit einem aktiven Mitglied prüfen. Nur die beiden aktiven Gruppen dürfen als Chat erscheinen. Leitung und Zahl der bestätigten Mitglieder vergleichen. Die Schaltfläche „Crews verwalten“ führt zu „Rivalen → Crews“. Der Crew-Chat wird erst nach Auswahl geladen. Zurück, Vorwärts und Neuladen dürfen einen Verlauf weder öffnen noch erneut anfordern. Weder Namen noch Kennungen dürfen in Adresse oder Navigationszustand stehen.
42. Mit `--replace --reconnect --crews` die Blase auf das × ziehen und eine gleichlautende neue Nachricht bei gleichem Zähler empfangen. Über die Blase erst Privat öffnen, in die Crews wechseln und „Neon Pulse“ auswählen. Zur Lobby und zu Privat zurückkehren. Die Nachricht von Skyline muss noch ungelesen sein. Erst nach Auswahl und Anzeige prüfen, ob der private Lesestand einmal bestätigt wird. `--film` speichert außerhalb des Projekts Browserbilder und Zeitmarken samt den drei abgespielten Web-Audio-Puffern. Diese Aufnahme prüft keine iPhone-Lautsprecher.
43. Mit `--legacy-1500` den neuen Client gegen das simulierte alte Postfach prüfen. Bei gleicher ungelesener Anzahl bleibt eine ausgeblendete Blase verborgen. Bei steigender Anzahl erscheint sie ohne Textvorschau. Der Tipp muss in die Lobby führen. Die alte Schnittstelle kennt nur Summen, Liste und Lesestand.
44. Mit `--receipts` und in der Crew-Lobby mit `--lobby` bei 320 und 390 Pixeln prüfen. In jeder Sprechblase muss die Ortszeit immer unten rechts sichtbar sein, auch bei mehrzeiligem Text. Nur bei eigenen Nachrichten folgt direkt die Uhr für ausstehenden Versand, ein Haken für bestätigten Versand, zwei graue für Zustellung an alle oder zwei blaue für Lesebestätigung aller. Bei zwei Zustellungen und einer von zwei Lesebestätigungen bleiben beide Haken grau. Die Symbole öffnen kein Menü. Ein regulärer Abruf darf sie weder ausblenden noch verdoppeln.
45. Nur bei eingehenden Crew-Nachrichten den Namen am Anfang jeder Folge prüfen. Jeweils 550 Millisekunden auf eine fremde Nachricht drücken oder kurz auf den Avatar beziehungsweise den Crew-Namen tippen. Das Meldeformular muss die richtige Nachricht zeigen. Abbrechen, kurz tippen und scrollen dürfen keine Meldung senden. Erst die Wahl eines Grundes mit anschließender Bestätigung löst die Meldung aus. Im Chat gibt es keine Meldeflagge. Die Uhrzeit bleibt beim Ziehen sichtbar.
46. Nach Auswahl einer Crew sofort zurückgehen. Der Zähler bleibt unverändert. Anschließend beide Crews einzeln lesen. Der jeweils andere Zähler und private Nachrichten bleiben unberührt. Im Browser bei „Neon Pulse“ die erste Lesebestätigung mit HTTP 503 beantworten. Für beide sichtbaren Beiträge muss die App nochmals 1,2 Sekunden warten. Dieselben Beiträge dürfen dabei nur einmal erfolgreich bestätigt werden. In der isolierten PostgreSQL-Probe bindet `test_rival_crew_messages.sql` die Datei `test_rival_chat_receipts.sql` ein. Auch fremde Empfangsbestätigungen, spätere Beitritte und das Löschen nach einem Austritt prüfen. Auf Geräten die drei Rollen mit unabhängigen Konten wiederholen.
47. Am Beginn jedes lokalen Kalendertags steht mittig genau ein Datum. Heute, gestern, den ausgeschriebenen Wochentag vor zwei bis sechs Tagen und das volle Datum mit abgekürztem Wochentag und Jahr ab sieben Tagen prüfen. Über Mitternacht beginnt auch beim selben Absender eine neue Folge. Mit `TZ=Europe/Berlin node tests/accountContacts.test.mjs` die Grenzen über Zeitumstellung und Jahreswechsel prüfen.
48. Mit `--rivals` bei 320 × 568 und 390 × 844 samt Drehung die vier Ziele prüfen. Die Blase darf die Überschrift und die Schaltflächen in ihrer Ausgangsposition nicht überdecken. Nach Ziehen auf das × übernimmt „Chat-Lobby“ den Zähler. Lobby öffnen, zu Crews wechseln und zurückgehen. Die App darf dabei keinen Verlauf laden und keine Lesebestätigung senden. Zurück führt zum jeweiligen Ausgangsmenü. Mit `--film` zusätzlich die Bedienung im Hochformat aufzeichnen.
49. In „Kontakte“ die drei Punkte am Namen aufklappen. Bis zur Bestätigung dürfen Sperren und Entfernen keine Daten ändern. Nach Kontowechsel keine Auswahl beibehalten. Mit `--clip` prüfen, dass ein sichtbarer Zeitstempel bei verdecktem Text weder Einzelquittung noch den alten Lesestand auslöst. Dann den Text einblenden und nach 350 ms für weitere 350 ms abdecken, ohne den Fokus zu ändern oder zu scrollen. Erst nach mindestens 1.200 ms freier Sicht auf die letzte Zeile dürfen beide Anfragen starten.
    Mit `qa-runner-switch.mjs --inbox` auf einem Gerät zwei Testkonten mit eigenen Looks ohne gespeicherte Bilder verwenden. Nach erneuter Anmeldung von A die Antworten auf beide Zähleranfragen zurückhalten. Zu B wechseln und die Antworten von A freigeben. Bei B müssen „Orbit“ mit einer privaten und „Aero Striders“ mit vier Crew-Nachrichten sowie derselbe eigene Runner in beiden Reitern stehen. Vor der bewussten Auswahl darf kein Verlauf geladen werden. „Orbit“ öffnen, nach der Zustellbestätigung sofort abmelden und weitere 1.450 ms warten. Es darf keine Lesebestätigung folgen. Alle Anfragen lokal abfangen.

50. Ohne privates Postfach den Crew-Zähler und zwei unabhängige Lesestände prüfen. Bei `--legacy-1500` die bisherigen Summen und die Liste ohne neue Serverfunktionen prüfen.
51. Bei `--large-board` mit und ohne WebGL 10.000 simulierte Platzierungen, elf Abrufe und das fixierte Podest prüfen. Von Platz 9.983 zu 9.982 springen und bis zum letzten Platz scrollen.
52. „Rivalen → Kontakte“ zeigt nur bestätigte Personen. Eingehende und ausgehende Kontaktanfragen stehen unter „Anfragen“. Über das Plus frühere Duellgegner hinzufügen und über den Schild gesperrte Personen verwalten. Weder Termine, Nachrichten, Postfachfilter noch zusätzliche Menüleisten gehören in diese Ansicht. Der globale Blasenzähler darf aktualisieren. Beim Wechsel der Kontaktgruppen darf keine Unterhaltung oder Postfachliste geladen werden.
53. Bei reinen Chat-Meldungen auf Home die Glocke und die Rivalen-Kachel einzeln testen. Aus der Lobby zurück zu Home gehen. Bei Kontaktanfragen muss direkt deren Liste erscheinen, bei Terminen der Kalender und bei gemischten Meldungen die Rivalenübersicht. Mit `--private-return` den Privat-Chat sofort wieder verlassen, anschließend vorwärts navigieren und separat neu laden. Ohne gültige Auswahl müssen Kontaktliste und Blase mit unverändertem Zähler sichtbar sein.
54. In „Rivalen → Termine → 1v1 planen“ nur bestätigte Kontakte zur Auswahl zeigen. Bei verlorener Verbindung alle Namen ausblenden. Bei der Auswahl eines Runners bleiben Kennung und Name aus Adresse und Verlauf heraus. Zurück führt zum Kalender. Bei der Revanche aus dem Ergebnis die gerade gelaufene Distanz prüfen. In der Standardposition der Blase müssen Überschrift und das vollständige Eingabefeld für Datum und Uhrzeit einschließlich des rechten Symbols frei bleiben. Hierfür das leere Formular bei 320, 375, 390 und 440 Pixeln Breite öffnen. Den 60-m-Durchlauf mit zwei simulierten Konten einzeln ausführen.
55. Mit `--journey --still` im selben lokalen Konto den Creator-Look mit rotem Mohawk speichern. Die private Silberpose bleibt bei reiner Porträtaktualisierung erhalten. In der Lobby das gespeicherte Porträt und auf der Karte Modell, Merkmale, Kleidung und Farben im laufenden WebGL-Programm abgleichen. Keine Veröffentlichung des Looks. Für die Rückkehr ohne WebGL zusätzlich `--look` ausführen.
56. Mit `--event --still --rotate --locate --collide` die gespeicherte Position der Blase absichtlich über ein Kartenwerkzeug legen. Kompass, 2D/3D und Standorttaste müssen bei beiden Ausrichtungen bedienbar bleiben. In `--journey --still` auch „Zurück“, „Karte“ und „Liste“ vor und nach dem Event auf Überschneidungen mit Blase, Nachrichtenzahl und Sprechblase prüfen. Die Ausweichposition darf die gespeicherte Position nicht überschreiben.
57. Mit `--conflict` im Creator das Gesicht ändern und denselben lokalen Speicher aus einem zweiten Fenster aktualisieren. Abbrechen muss Entwurf und gespeicherten Look erhalten. Wird der Look während der Rückfrage erneut geändert, darf die überholte Bestätigung keine Daten überschreiben. Erst die neue ausdrückliche Auswahl „Look ersetzen“ speichert. Danach darf normales Speichern keine Rückfrage auslösen.
58. Mit `--rivals` die gemischte Home-Meldung mit sechs Hinweisen öffnen. Eine Kontaktanfrage gehört zu „Kontakte“, drei Terminanfragen zu „Termine“ und zwei Nachrichten zur Blase. Die Übersicht darf nur die vorhandenen Postfachsummen anfordern. Nach einem Netzwechsel mit null Anfragen bleiben allein die zwei Nachrichten sichtbar. „Kontakte“ muss weiterhin direkt bei den bestätigten Personen öffnen.

59. Mit `--street-names` die synthetischen Straßen der Hauptkarte in 3D, gedreht, flach und bei 320 × 568 prüfen. Jeder sichtbare Straßenname erscheint höchstens einmal. Die Namen bleiben auch im Vordergrund unter 12 Pixeln und dürfen keine Eingaben abfangen. Auf dem iPhone zusätzlich eine echte, mehrfach unterteilte Straße über eine Kachelgrenze verschieben und die Lesbarkeit im Tageslicht prüfen.
60. Mit `--editor-map` in „Neue Strecke“ zuerst die lokale Skizze öffnen. Erst „Standort zentrieren“ darf eine Position abfragen. Erst „Karte laden“ darf Kartenkacheln laden. Mit einem frischen Standort müssen derselbe persönliche Runner und dieselbe Beschriftung wie auf der Hauptkarte sichtbar sein. In 3D und 2D beide Griffe, die Kartentasten und die Koordinateneingabe bei sichtbarer Chatblase testen. Nach Ablauf des Standorts bleiben die gesetzten Punkte erhalten.
61. Mit `--event --rotate-flight` das Gerät während des Anflugs drehen, mit `--landscape` die Gegenrichtung prüfen. Im Querformat landet die Flagge neben dem Eventfenster, im Hochformat mittig. Schließen und anschließend zurückdrehen. Die GPS-Position muss unverändert sein. Bei `--pinned` einmal auf den eigenen Rang 280 tippen und vier Größen durchlaufen. Die gewählte Zeile muss zwischen Podest und Fußleiste sichtbar bleiben.

62. Mit `--street-names --guidance` einen simulierten Standort mit ±12 m in 3D, gedreht und flach prüfen. Der Bodenkreis liegt mittig am GPS-Punkt, ist in der Schräge verkürzt und in 2D rund. In 2D um 12 Pixel schieben. Mindestens zwei freie Schriftzüge müssen sich mit der Straße verschieben und beim Loslassen dort bleiben. Weiterhin jeden Namen höchstens einmal anzeigen.
63. Mit `--editor-map --guidance` eine breite manuelle Strecke anlegen und umkehren. Die Pfeile müssen die Richtung wechseln. A, B und die Kartenwerkzeuge müssen erreichbar bleiben. Die Chatblase auf den Pfeil ziehen und loslassen. Ein verdeckter Pfeil muss ausweichen oder verschwinden. Gleich danach muss der erste Tipp auf den 3D-Schalter in die flache Karte wechseln. Es bleibt bei einer expliziten Standortabfrage.
64. Auf dem iPhone mit echten Straßen wiederholen. Auch eine kurvige Strecke, denselben Hin- und Rückweg und einen schwachen GPS-Empfang prüfen. Ein abgelaufener Standort darf keinen Genauigkeitskreis behalten. Den Kreis nicht als Aussage über die gemessene Sprintdistanz werten.
65. Mit `--follow` langsame Bewegung, manuelles Schwenken und erneutes Zentrieren nachstellen. Mit `--lights` beide Glastore, Richtungstausch, Lichtspur und flache Ansicht prüfen. Den Anlauf bei 320 und 390 Pixeln gemäß [Start A finden](#start-a-finden) wiederholen.
66. Mit `--quarters --sky` und jeweils `--day`, `--sunrise`, `--sunset`, `--night` oder `--quarter` dieselben Teststraßen rendern. Anzeigen von Sonne, Mondphase und Sternen sowie Licht an Fassaden, Ufer und Straßen vergleichen. Die Autos bewegen sich nur in der geneigten Detailkarte. Bei reduzierter Bewegung muss die Szene ruhig bleiben.
67. Mit `--weather` alle acht simulierten Wetterlagen durchlaufen. Vor Einwilligung keine Abfrage. In der Anfrage ausschließlich gerundete Ortsdaten ohne Konto, Cookie oder Referrer. Bei bedecktem Himmel keine Himmelskörper. Mit `--traffic` laufende Fluganimationen und den stummen Blitz prüfen. Auf dem Gerät zusätzlich Bildrate, Hintergrund, Schließen, Kartenwechsel und die Einstellung „Bewegung reduzieren“ prüfen.
68. Mit `--relief` die im Browser dekodierten Höhen der synthetischen Testkacheln und die Rückkehr zur flachen Karte prüfen. Auf dem iPhone die Geländeoption separat aktivieren. An einer bekannten Steigung, in Seenähe und an der Küste die Bodenhöhe, Wassergrenzen, Gebäude, GPS und Tore prüfen. Die Höhendaten dürfen keine Zeitmessung oder Wertung verändern. Bei Ausfall der Höhenquelle müssen Straßen und Runner verfügbar bleiben.
69. Dieselbe Szene mit `--sky --quarters --day` und `--sky --quarters --night` ansehen. Mit zusätzlichem `--neon` ein zweites Outfit prüfen. Modell, Kleidung, Schuhe und Farben müssen erhalten bleiben. Nachts leuchten die vorhandenen Textilfarben ohne zusätzliche Bänder. Die Freigabe von Fotos bleibt beim Nutzer.
70. `--traffic --film` braucht Chromium und ffmpeg. In einem leeren Ausgabeordner starten. Der Export setzt die tatsächlichen Animationen der Testkarte für sechs Sekunden auf je 60 Zeitpunkte pro Sekunde und prüft 360 unterschiedliche Fahrzeugpositionen. Die MP4 enthält keine Tonspur. Für die Laufzeitmessung auf dem iPhone durch zwei Viertel gehen, die Karte drehen und wieder zentrieren. Bildrate, Wärmeentwicklung und Übergänge an Straßen- und Kachelgrenzen prüfen.

71. Mit `--places --full-places` die 13 Ansichten des fiktiven Testviertels ansehen. Wohnhäuser, Kirche mit Glockenturm, Rathaus, Bahnhof, Klinik, Burg, Stadion, Bahn, Schule, Halle und Becken müssen bei gedrehter Kamera am selben Ort bleiben. Fenster, Glasdächer, Tribünen und Laufbahnen dürfen keine Durchgänge überbauen. Eine Platzmarke neben einem Gebäude darf dessen Typ nicht ändern.
72. Mit `--places --details` bei Tag und Nacht `city-before.jpg`, `city-yards.jpg`, `city-lane.jpg` und `city-off.jpg` vergleichen. Der Browser fängt die Overpass-Anfrage lokal ab. Vor dem Einschalten kein Abruf, danach genau eine Anfrage für die gerundete Kartenmitte. Bei gleicher Kameraposition müssen zusätzliche Pflanzen und Dreiecke gerendert werden. Nach dem Ausschalten müssen wieder dieselben Anzahlen wie vorher vorliegen. Zusätzlich Gasse, Fußweg, private Zufahrt, Garagentor, Hecke, Zaun, Mauer und Sträucher auf erkennbare Grenzen prüfen.
73. Offen auf dem iPhone mit echten Kartendaten. An einem bekannten öffentlichen Ort auf der Stadtkarte unter dem Wettersymbol „Stadtdetails einschalten“ und ab Zoom 16 denselben Ausschnitt im Streckeneditor prüfen. Gasse, Innenhof, Garage, Bäume und Grundstücksgrenzen mit den erfassten Geometrien und vor Ort vergleichen. Nicht kartierte Details müssen fehlen. Einfahrten und private Wege sind keine Streckenempfehlung. Datenübertragung bei abgelehnter Freigabe, Kontowechsel, Hintergrund, offline und zurück sowie bei einer schnellen Kamerafahrt prüfen. Keine privaten Adressen, Fotos von Personen oder GPS-Spuren ins Protokoll übernehmen.

74. Mit `--editor-map --details` bei 390 × 844 und mit `--compact --night` bei 320 × 568 die simulierte einmalige Standortabfrage, die Karteneinwilligung und die zuvor aktivierten Stadtdetails prüfen. Vor „Karte laden“ keine Kachel oder Overpass-Anfrage. Gasse, Garage, Garten, Zaun und Baum bleiben nach dem Vergrößern, nach A und B und in 2D über denselben Abruf verfügbar. Nach Entzug der Freigabe müssen sie verschwinden. A und B bleiben bedienbar. Im kompakten Nachtbild „Am Forst“ und „Waldstraße“ auch nach dem Setzen der Punkte prüfen.
75. Mit `--regions --cancel-city` im Rekordfilter von Berlin über Land nach Frankreich wechseln, wieder „Stadt“ wählen und mit × schließen. Frankreich muss samt 100-m-Liste erscheinen. Erneut Berlin wählen. Nach dem Wechsel zur deutschen Geschwindigkeitsliste müssen der eigene Rang und die benachbarten Plätze bei 320, 390 und 440 Pixeln erreichbar bleiben.
76. Mit `--lobby --badge-recovery` drei ungelesene Crew-Nachrichten bei ausgefallenem privatem Postfach anzeigen. Danach im selben Konto einen fehlenden Crew-Endpunkt simulieren. Der alte Zähler muss verschwinden, ohne eine Nachricht als gelesen zu markieren. Die fehlende Schnittstelle wird für diese Anmeldung nicht erneut abgefragt. Im Test nach Neuladen und wieder verfügbarer Schnittstelle erneut drei Nachrichten sehen, beide Crews getrennt lesen und die Rückkehr zur Lobby prüfen.
77. In `tests/replayRunnerVisibility.test.mjs` beim Lookwechsel nacheinander eingereihte Sichtbarkeitsmeldungen und eine verspätete Meldung zur alten Darstellung auf derselben Zeichenfläche simulieren. Ergänzend mit `qa-runner-switch.mjs --finish` die tatsächlich gezeichneten Merkmale nach der Rückkehr zur App und den Wechsel zwischen kleinem Replay und Vollbild prüfen. Auf dem iPhone zusätzlich beim schnellen Scrollen und Wechsel der App den Runner auf der kleinen Spur kontrollieren.
78. Mit `--editor-map --seam --day` die Kartenmitte in einer Gasse um rund 1,5 m über die Rundungsgrenze und zurück bewegen. In `editor-yards.jpg` und `editor-seam.jpg` müssen dieselben Details am gleichen Ort sichtbar sein. Während der Minute darf der Browser nur einmal nachfragen. In `tests/mapDetailWatch.test.mjs` die Ablösung durch den nächsten Ausschnitt und das Verlassen der Abdeckung prüfen. In `tests/mapDetailData.test.mjs` müssen Wege und Zäune bis zum Rand reichen. Bei einem Verlauf aus dem Ausschnitt heraus und wieder hinein darf keine Abkürzung entstehen.

79. Für `--monaco` den [historischen Ausschnitt bei GraphHopper](https://github.com/graphhopper/graphhopper/blob/894fdb3264eef62726a3e5d808422ba3fd94d431/core/files/monaco.osm.gz) unverändert lokal als `/tmp/monaco.osm.gz` ablegen. [© OpenStreetMap-Mitwirkende, ODbL](https://www.openstreetmap.org/copyright), Juli 2012. `scripts/qa-monaco.py` prüft die SHA-256-Prüfsumme und erzeugt die benötigten Teilmengen im Speicher. Keine Rohdaten ins App-Paket oder ins Repository übernehmen. Der Test verwendet lokale Kacheln, drei simulierte GPS-Positionen und eine simulierte Overpass-Antwort. Er bildet weder Küsten noch Relationen vollständig ab.
80. Vor der Zustimmung darf es keine Zusatzabfrage geben. Danach im selben Ausschnitt genau eine. In 3D und im flachen Plan die übernommenen Baumkoordinaten vor der Kachelerstellung mit dem Ausschnitt vergleichen. Im Plan am Boulevard du Jardin Exotique müssen einzelne Kronen erscheinen, in 3D dürfen keine zusätzlichen Kreise zu sehen sein. Den vollständigen Namen am Boulevard und am Chemin des Révoires in der Nahansicht prüfen, die Rue Émile de Loth im Plan. Keine doppelten Namen. Am Chemin müssen Querstriche die Treppe kennzeichnen. In der Altstadt `streets.jpg` und `close.jpg` bei Tag und Nacht nebeneinander ansehen. Auf langen Häusern müssen einzelne Oberlichter erkennbar sein. Keine erfundenen Dachpools. Grundrisse, Gassen und Innenhöfe bleiben erhalten.
81. Die Chatblase mit `--gestures --short-drop` bei 320 und 390 Pixel Breite fünf Pixel vor dem Versteckziel ablegen. Nach langem Halten darf ein Pixel Bewegung die Blase nicht entfernen. Bei gezieltem Ziehen auf das Kreuz und Loslassen verschwindet sie. Bei einer neuen Nachricht wieder rechts einblenden. Bei der Rangliste eine vertauschte Reihenfolge in einer älteren Serverantwort abweisen. Im Creator die Vorschauleiste nach Modellwechsel und Rückkehr in die App prüfen.

82. `tests/mapRunnerCity.test.mjs` prüft bei langen Hauszeilen, Innenhöfen und Rücksprüngen beide Umlaufrichtungen der Polygone. Alle fünf Aufbauten müssen auf den eigenen Dachflächen bleiben. Höhen, Richtung und Mittelpunkt der Schatten mit dem jeweiligen Aufbau abgleichen. Im browserbasierten Monaco-Test an der Rue Basse auf die gestuften Terrassen vorne und die versetzten Glasflügel dahinter achten. Bei Tag und Nacht dürfen sich die Grundrisse und die Lage der Wege nicht ändern. Im Editor mit `--editor-map --seam --day` und `--editor-map --details --compact --night` die gleichen Kartendetails auch neben den Streckenpunkten prüfen.

83. Mit `--monaco --corner --day` die Rampe Major vor und nach Verschieben und Zoomen prüfen. Die Kontur der Kennung 864 muss zur Quelle passen. Im gesamten Auszug gleiche mehrteilige Kennungen auch bei umgekehrter Kachelreihenfolge verlangen. Im Streckeneditor mit `--editor-map --seam --day` alle 76 simulierten Geometrien prüfen. Nach Widerruf müssen alle Zusatzdaten verschwinden.

84. Mit `--look --broken-preview` den beschädigten ersten Platz im Schrank wiederherstellen. Der aktive zweite Look und sein Platz auf dem Podest bleiben erhalten.

85. In `tests/leaderboardAccountQueryLifetime.test.mjs` die globale und regionale Reihenfolge bei gleichen Punkten und falscher ELO-Sortierung prüfen. Die Offline-Schalter nicht auf den signierten internen Build übertragen.

Für Standardansicht, Ortswahl und Scrollgriff jeweils das zuletzt erstellte Paket verwenden. Die folgenden Befehle in einem separaten Arbeitsverzeichnis mit unverändertem Lockfile ausführen.

```sh
RUNNIT_NATIVE_BACKEND_MODE=offline node scripts/build-native-preview-web.mjs
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-account-rankings.mjs dist /tmp/runnit-rekorde
VITE_RUNNIT_PODIUM_ENABLED=true VITE_BETA_REGIONS_ENABLED=true RUNNIT_NATIVE_BACKEND_MODE=offline node scripts/build-native-preview-web.mjs
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-region --regions
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-region-flach --regions --no-webgl
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-ortskonto --region-consent
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-ortskonto-flach --region-consent --no-webgl
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-grosse-liste --large-board
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-grosse-liste-flach --large-board --no-webgl
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-griff --scrollbar
STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-personal-menus.mjs dist /tmp/runnit-griff-flach --scrollbar --no-webgl
```

## Lokale Serverproben für Lobby und Rangliste

Für diese Proben ausschließlich die leere, isolierte PostgreSQL-17-Testdatenbank mit PostGIS und der Kennung `runnit_schema_test` verwenden. Der Stand nach `test_rival_duel_start_race.sh` enthält die nötigen Testfunktionen. Vor dem nächsten Schritt mit Crews anhalten. Die Programme geben SQL aus, die jeweilige Testtransaktion wird vollständig zurückgerollt. Die Postfachprobe liest das vollständige lokale Git-Objekt von `c6266bfd`. In der isolierten Testumgebung mit den dortigen Verbindungsparametern ausführen.

```sh
trial=$(mktemp -d)
python3 -B scripts/rehearse-inbox-transition.py > "$trial/inbox-test.sql"
psql -X -v ON_ERROR_STOP=1 -d runnit_schema_test -f "$trial/inbox-test.sql"
python3 -B scripts/rehearse-podium-transition.py > "$trial/podium-test.sql"
psql -X -v ON_ERROR_STOP=1 -d runnit_schema_test -f "$trial/podium-test.sql"
psql -X -v ON_ERROR_STOP=1 -d runnit_schema_test -f db/release-candidates/test_runner_podium_scale.sql
```

- Postfach mit künstlichen Konten prüfen. Die alte Versionsprüfung muss bei alleiniger Änderung des Postfachs fehlschlagen. Bei gemeinsamer Umstellung müssen alte Summen, Listen, Lesestände und Zugriffsrechte erhalten bleiben. Eine neue Nachricht mit identischem Text und Zähler muss eine neuere Sendezeit liefern. Nach der Rücknahme muss der vorherige Stand wieder funktionieren.
- Der [Katalogabgleich](../db/release-candidates/runner_podium_preflight.sql) prüft Namen und grundlegende Voraussetzungen. Die Probe simuliert zunächst eine fehlende Funktion, dann die fünf fehlenden Funktionen. Danach müssen die bestehende Podestprüfung und die Rücknahme mit 283 Testkonten und 281 Plätzen gelingen. Die Probe bildet keine Kopie der realen Beta-Datenbank ab.

## iPhone-Test von 1.1 (1500)

Am 30.12.2026 bestätigte der Nutzer die Installation von TestFlight 1.1 (1500) und alle vier abgefragten Punkte auf seinem iPhone.

- Der Diagnoseexport nach dem Lauf gelang ohne Absturz.
- Über die Karte und über die Liste ließ sich ein Rennen absagen.
- Der Nutzer konnte Start A finden.
- Intro-Musik, Sprecher, Starttaste und Countdown waren hörbar.

Die Rückmeldung bezieht sich auf diese vier Abläufe. Die Messgenauigkeit bei 50, 60 und 100 m, zwei reale Konten und die neuen Entwürfe auf `experiment/runnit-personal-aero` sind getrennt zu prüfen.

## Start A finden

Im lokalen Designzweig nach der Sicherheitsbestätigung „Start A finden“ wählen. Vor dem Laden der Karte die lokale Skizze prüfen. Nach dem Laden müssen sich eigener Runner und A gemeinsam im Ausschnitt befinden. Manuell verschieben, über „Start A zeigen“ die automatische Kamera wieder aktivieren. Erst in Startnähe darf A leuchten, sich bei normaler Bewegung drehen und auf Tippen die Startlobby öffnen. Die Annäherung zählt nicht zur Laufzeit. Weggehen, GPS-Verlust und eine veraltete Position müssen die Freigabe zurücknehmen. Nach „Lauf starten“ muss ein neuer GPS-Punkt bei A eintreffen. Bei Abbruch keine Zeit speichern.

Für den früheren internen Build 1500 gilt weiterhin die dort bestätigte Suche mit Richtung, optionaler Kompassfreigabe und automatischem Start. Das ist kein Gerätetest der neuen Lobby.

Während der Diagnosevorbereitung die Ergebnisansicht schließen oder einen zweiten Lauf starten. Die Aktion muss bis zur Rückkehr aus dem Teilen warten. Danach müssen die Schaltflächen auch bei abgebrochener Freigabe funktionieren.

## Ton nach dem TestFlight-Update

1. Für den automatischen Vergleich `tests/streetBundledAudio.test.mjs` sowie im lokalen Browser `scripts/street-qa-opening.mjs`, `scripts/street-qa-intro-audio.mjs` und `scripts/street-qa-announcer.mjs` verwenden. Der Test der iOS-Antworten bildet den Dateidienst nach.
2. Auf dem iPhone nach dem Update mit eingeschalteten Tönen und normaler Bewegung das Intro einmal vollständig abspielen. Bei gesperrtem Ton „Ton aktivieren“ antippen. Musik und Effekte müssen parallel hörbar sein. „RUNNIT“ muss einmal beim Logo erklingen. „Start your run“ soll einen Bestätigungston und Stadionjubel auslösen. Im Menü darf nur die Menümusik weiterlaufen, sobald der Jubel endet.
3. Sprint öffnen und „Let’s Race“ prüfen. Im Demolauf „Ready“, „Set“ und „Go“ im Sekundentakt mit der Anzeige vergleichen. Abbrechen oder die App verlassen darf keine verspätete Ansage auslösen. Gespeicherte Schalter für Musik, Sprecher und Tastentöne sowie die iPhone-Stummschaltung respektieren. Ein Browserprotokoll ersetzt die Hörprobe auf dem Gerät nicht.

## Rückkehr aus der Sprintanmeldung

1. Aus der Gast-Demo 50, 60 und 100 m jeweils zum Solo wechseln. Die Zielflagge im Formular muss die richtige Distanz zeigen. Bei 50 m den oberen Home-Pfeil, bei 60 m die Gasttaste wählen. Home muss dieselbe Solo-Distanz zeigen. Einmal zurück führt zur Rennwahl. Vor der Anmeldung darf kein Konto entstehen.
2. Bei 60 m von der Anmeldung zur Registrierung und zurück wechseln. Nach erfolgreicher Anmeldung einmal zurückgehen. Die Rennwahl muss direkt erscheinen. Wieder in die Vorbereitung wechseln. Bei den drei Läufen von 50 auf 60 m, von 60 auf 100 m und von 100 auf 50 m Ghost wechseln. Den Pfeil zu Home antippen. Dort die aktive Distanz, den Modus und das nächste Rennziel prüfen. Keine neue Anmeldung, GPS-Anforderung oder Speicherung auslösen.
3. Ohne Sitzung je eine öffentliche Solo- und Ghost-Vorbereitung öffnen. Die Anmeldekarte und das Formular müssen zusammenpassen. Bei 320 × 568 und 125 % Schrift auf 100 m und die Zielflagge achten. Zusätzliche Parameter oder private Angaben dürfen kein Sprintziel im Formular erzeugen.
4. Auf dem iPhone die Rückkehr mit Tastatur, VoiceOver, Anmeldecode und echtem Konto separat prüfen. Der Browsertest deckt die simulierte Passwortanmeldung ab. Die Wiederkehr an einem späteren Tag bleibt offen.
5. Bei einer unbestätigten Speicherung nach dem Zieleinlauf den Pfeil zu Home wählen und die Rückfrage ablehnen. Die Zielansicht und derselbe Beleg müssen erhalten bleiben. Es darf kein zweiter Speichervorgang beginnen.

## Export nach langem Solo

1. `tests/ghostDiagnosticExport.test.mjs` simuliert ein 78 Sekunden langes Solo mit 4.680 Bewegungswerten und einer nach 30 Sekunden abgeschlossenen nativen Probe. Berichtserstellung und Dialog nacheinander scheitern lassen. Die Meldung muss direkt am Ergebnis erscheinen. Der nächste Versuch muss denselben Bericht ohne absolute Positionen und Laufkennung übergeben.
2. In `native/ios-preview/tests/main.swift` die vollständige Webaufzeichnung mit der begrenzten nativen Spur prüfen. Bei ausstehender Antwort und abweichender Distanz müssen die ursprünglichen Bytes erhalten bleiben.
3. Im iOS-Test mit synthetischen Daten „Diagnose exportieren“ doppelt antippen, abbrechen und erneut in „Dateien“ sichern. Vor dem Öffnen des Dialogs auch einen App-Wechsel und die Rückkehr zur Rennwahl prüfen. Kein verspäteter Dialog über einem anderen Ergebnis. Nach Abschluss muss der temporäre Export entfernt sein. Verlauf und Replay müssen erhalten bleiben.
4. Den gemeldeten Absturz anhand von Build, Ausnahmetyp, Abbruchgrund und betroffenem Thread aus dem Apple-Bericht untersuchen. Keine persönlichen Diagnose- oder Absturzdateien ins Repository übernehmen.

## Persönlicher Ghost im Replay

1. Im synthetischen 60-m-Solo die private Bestzeit als Ghost laufen lassen. Im großen Replay bei der 30-m-Marke beide Bahnen prüfen. Die persönliche Vergleichsfigur oben muss eisblau mit dunkler Kontur erscheinen. Eigenes Trikot, Bodenschatten, Bahn, Tempo und Beschriftungen müssen erhalten bleiben.
2. Beide Zielzeitpunkte antippen. In die kleine Ansicht wechseln und zum eigenen Zieleinlauf springen. `personal-ghost-30.png` und `personal-ghost-inline.png` mit den vorherigen Aufnahmen in gleicher Größe vergleichen. Bei Übereinstimmung der Positionen dürfen die Bahnen im Bild nicht ineinanderlaufen.
3. Beim 1v1 sowie bei fremden Ghosts darf der Filter auch bei identischer Kleidung nicht greifen. Fehlt ein verfügbarer Look, bleibt die neutrale Markierung. Auf echten iPhones noch Kontrast in Bewegung und Bildrate prüfen.

## Offener Vergleich im Solo

1. Mit einem simulierten Konto über 100 m das Ziel 15,001 s wählen und die private Speicherung aktivieren. Bei fehlender Antwort und bei einem Beleg mit falscher Zeit müssen die volle eigene Messzeit, „Ziel 15,001 s“ und „Vergleich offen“ zusammen sichtbar sein. Vor der Bestätigung dürfen weder Zeitvorteil noch neue Zielauswahl erscheinen.
2. Bei 320 × 568, dort auch mit 125 % Schrift, und 390 × 844 die Zeile unter der Zielzeit prüfen. Abbruch der Rückkehr zu Home und Netzwechsel dürfen den Beleg nicht verlieren. „Speicherstatus prüfen“ antippen. Nach passender Antwort muss dieselbe Messzeit mit dem korrekten Vergleich erscheinen. Ein zweiter Tipp auf dieselbe Stelle trifft den passiven Beleg. Genau eine Übertragung des Laufs zulassen.
3. Über 50, 60 und 100 m außerdem die Grenzfälle für Millisekunden, gleiche Zeiten und ungültige Zielwerte prüfen. Bei einem abgebrochenen Lauf, einem Ghost oder einem Solo ohne Ziel darf kein offener Vergleich erscheinen. Am iPhone die Ansage, den Netzwechsel und die Bedienung mit großer Schrift gesondert prüfen.

## Vom Ziel zum nächsten Solo

1. Nach dem ersten privat gespeicherten Solo „Freies Solo“ und „Zeit übernehmen“ vergleichen. Die erste Wahl öffnet die Vorbereitung ohne Vergleich. Die zweite führt mit der eigenen Messzeit zum selben Sprint. In `aero-first-solo-320` müssen beide Tasten ohne Scrollen erreichbar sein. Bei ausstehender Speicherung darf keine neue Zielauswahl erscheinen.
2. Auf 320 × 568 und 390 × 844 bei der bestätigten 100-m-Messung die Unterkante der zwei Ziele vor dem Scrollen prüfen. Mindestens 8 CSS-Pixel zum Rand lassen. Bei 125 % Schrift beide Ziele einzeln erreichen. Ein zweiter Tipp auf die Position der Speicherprüfung muss den passiven Beleg treffen. Bei direkter Bestätigung ohne Beleg die Überschrift über den Tasten prüfen.
3. Nach dem unterbrochenen Folgelauf die einzelne 50-m-Zeit aus dem Verlauf übernehmen. Einen zweiten Lauf mit abweichender Messzeit speichern, „Ziel behalten“ antippen und die ursprüngliche Zeit in Rennwahl und Vorbereitung prüfen. Die Auswahl darf weder GPS anfordern noch einen weiteren Lauf schreiben. Keine Zeit in Adresse oder Navigationszustand.
4. Beim privaten Ghost-Lauf die selbst gemessene Zeit in Zieltafel, Zeitkarte, Replay und nächstem Solo vergleichen. In der großen Ansicht zu beiden Zieleinläufen springen. Uhr, Regler und jeweilige Bahn müssen übereinstimmen. Bei 8,011 s gegen 9,122 s ergibt sich 1,111 s Vorsprung. Das 1v1 behält seine eigene Rundung. Die reale Bedienung mit VoiceOver und die Sensorprüfung bleiben Geräteaufgaben.

## Offenes Duell absagen

In der regulären App ein eigenes offenes Duell ohne Gegner über den Kartenmarker und über die Liste öffnen. Nach „Absagen“ muss die Bestätigung über der jeweiligen Ansicht erscheinen. Der Fokus liegt auf „Nein, Rennen behalten“. Beide Tasten müssen erreichbar sein. Nach Abbruch muss das Rennen erhalten bleiben. Erst „Ja, Rennen absagen“ darf eine Änderung für genau dieses Duell anfordern.

`scripts/qa-account-map.mjs` prüft nach einer verlorenen Erstellungsantwort das Behalten in der Liste und die Absage über den Marker. In der isolierten Browserprobe zusätzlich die Ablehnung der Änderung und den erneuten Versuch prüfen. Bei fehlender Bestätigung darf das offene Rennen nicht einfach verschwinden. Auf dem iPhone beide Wege mit einem Testkonto wiederholen.

## Von der Revanche zum Check-in

1. Die [Ansicht auf 32c2e47f](https://github.com/Tokioace/Runnit/actions/runs/52022802832/artifacts/17942305328) mit `aero-duel-rematch-320`, `-390` und `-440` vergleichen. Bei normaler Schrift mindestens 8 CSS-Pixel Platz zwischen der zweiten Hinweiszeile und der Navigation lassen. Bei 125 % Schrift müssen alle Bedienelemente nach dem Scrollen einzeln erreichbar bleiben.
2. Im leeren Feld „Datum und Uhrzeit wählen“ prüfen. Auf dem iPhone das Feld antippen, die Uhrzeit vor Ort wählen und die Anzeige nach dem Schließen mit dem System vergleichen. Bei 23:59 Uhr und beim nächsten Tageswechsel die Sortierung und Zeitzone kontrollieren. In Berlin am 28.03.2027 darf 02:30 Uhr keinen Vorschlag ergeben. Bei Offline-Rückkehr den sichtbaren Entwurf neu prüfen, bei Kontowechsel auch die Datumsvorschau verwerfen.
3. Bei ausgehender Anfrage und bestätigtem späterem Termin „Zu meinen Terminen“ öffnen. Eine zwischenzeitlich neu vereinbarte Startzeit muss beim Öffnen der Details nachgeladen werden. Den Kalenderaufruf, das Öffnen der Details und die aktive Ankunft getrennt zählen. Ohne Tipp auf „Ich bin vor Ort“ keine Ankunft. Erst bei weniger als einer Stunde Abstand „Zum Check-in“ zeigen. Bei unbestätigter Zusage und abgelaufenen Terminen keinen Check-in anbieten.
4. Bei 320, 375, 390 und 440 Pixeln Breite in `plans-outgoing`, `plans-four` und `plans-accepted` die Kalendertaste vor dem Scrollen prüfen. Ihr Mittelpunkt muss erreichbar sein. Bei zwei Vorschlägen und bei einer Zusage müssen zusätzlich die Standortinformation und das Check-in-Fenster mindestens 8 CSS-Pixel über der Navigation enden. Auf 320 × 568 mit zweizeiligen Datumsangaben wiederholen. Bei vier Vorschlägen auch nach unten scrollen und die letzte Zeile lesen.

## Eigene Zeit bei der Revanche

1. Mit zwei Testkonten die Zeit auf der 60-m-Zieltafel ablesen und „Revanche“ antippen. Bei beiden muss „Deine Zeit im Duell“ genau die jeweils eigene Anzeige einschließlich der letzten Stelle wiedergeben. Auf 320, 390 und 440 Pixeln die Aufnahmen `aero-duel-rematch-*` auf lesbare Ziffern, Abstand zum Dock und die leere Zeitwahl prüfen.
2. Zuerst 50 m, dann 100 m, dann wieder 60 m wählen. Nur bei 60 m ist der Bezug zum Duell sichtbar. Es bleiben ein leeres Eingabefeld und eine deaktivierte Sendetaste. Es darf nur die Abfrage des Terminstands erfolgen. Kein Zeitwert aus dem Lauf in URL oder Navigationszustand.
3. Ohne bestätigten Kontakt, beim Kontowechsel oder bei erneutem Login den Entwurf verwerfen. Während der Terminprüfung, bei bestehendem Termin und bei gesperrter Distanz die Zeit ausblenden. Auf dem iPhone zusätzlich den Wechsel in den Hintergrund und das Datumsfeld mit VoiceOver prüfen.

## Vom Demo-Ziel zum ersten Solo

Bei `Guest finish` die vier gemessenen Tasten nach dem Loslassen und nach der Drehung kontrollieren. Breite und Höhe jeweils mindestens 44 CSS-Pixel, `edge` mindestens null, `overflowX` und `overflowY` höchstens ein Rundungspixel, `hit` im Mittelpunkt wahr. Auf dem Gerät zusätzlich die Rückmeldung beim Drücken und die Ränder der Taste prüfen.

1. Bei 50 m „Zum Solo“ während des Laufs gedrückt halten. Erst nach Einblenden der Zieltafel loslassen. Die Demo muss im Ziel bleiben. Mit frischem Tipp „50 m selbst laufen“ wählen. „Reaktion“, „Zeitlupe“ und „Replay“ bleiben darunter. Bei 100 m und 125 % Schrift auf 320 × 568 und 568 × 320 jede Taste in der Mitte treffen können. In `aero-demo-large-100m-*` auf vollständige Wörter, das kleine m und den Abstand zur Zeitkarte achten.
2. In der Rennwahl bei 50 m kurz 1v1 und bei 60 m Ghost wählen. Bei Rückkehr zu Solo muss „Für Solo anmelden“ vor den Übungen stehen. Für eine direkt geöffnete Solo-Adresse ohne Gastdemo bleibt die gewöhnliche Anmeldung erhalten.
3. Vor Eingabe der Testdaten die Distanz auf `aero-demo-login-*` und „Als Gast zu Home“ prüfen. Bei 60 m zur Registrierung und zurück wechseln. Die Distanz muss jeweils im neuen Formular stehen. Das Feld „Anzeigename“ gehört nur zur Registrierung. Die Antwort der abgefangenen Testanmeldung und anschließend Distanz und Auslauf in der Vorbereitung prüfen. Den Weg mit VoiceOver und bei vergrößerter Schrift auf dem Gerät wiederholen.

## Gastdemo nach App-Wechsel

1. Auf Home als Gast 50 m auswählen. Die Stadion-Demo in der Seitenansicht bei 0,34 s unterbrechen. In der Browserprobe erst die beiden Ereignisse `pause` und `resume` ohne Sichtbarkeitswechsel auslösen, nach manuellem Fortsetzen die wiederhergestellte Seite über `pagehide` und `pageshow` simulieren. Nach jeweils acht weiteren Sekunden müssen Zeit, Distanz und Rückstand unverändert sein. Kein Ergebnis, kein Standortzugriff. Erst nach „Fortsetzen“ darf der Film weiterlaufen.
2. In `aero-stadium-first-340` und `aero-stadium-first-340-large` auf 320 × 568 zwischen Schuhschatten und gesamter Skala mindestens fünf CSS-Pixel prüfen. Beide Meterangaben neben dem Balken und beide Tasten innerhalb des Bilds halten. Bei 60 m aus der Pause mit Enter „Zum Solo“ wählen. Es folgt die Rennwahl über 60 m ohne Vergleichszeit. Der Pfeil führt zu derselben Distanz auf Home. Das X der Demo führt direkt dorthin.
3. Die Demo über 50, 60 und 100 m zu Ende spielen. Nach der Wahl des eigenen Laufs und simulierter Anmeldung die Distanz in der Vorbereitung bestätigen. Im Reaktionstest bei „Ready“ die App wechseln. Bei Rückkehr muss der Start unterbrochen sein, ohne neue Bestzeit oder Krone. Auf dem iPhone auch den Ton nach Unterbrechung während der Ansage und direkt nach „Go“ prüfen.
4. Bei 125 % Schrift den Gleichstand im 60-m-Replay in beiden Ausrichtungen prüfen. Beide Bahnnamen und der [Abschnittsvergleich](#abschnittsvergleich-im-replay) müssen vollständig lesbar sein. Im Hochformat muss der Zeitregler bei Vierteltempo mindestens 88 CSS-Pixel breit bleiben.

## Abschnittsvergleich im Replay

In der [Aufnahme auf c1675378](https://github.com/Tokioace/Runnit/actions/runs/52020387097/artifacts/17939894350) endet „Rivale 1,77 s schneller“ rechts außerhalb des Bildes. In `duel-expanded-pass-568-large` zusätzlich den Abstand der letzten Tastenreihe zum unteren Rand kontrollieren. Die Browserprobe misst auch „37,5–50 m“ mit „Rivale 120,08 s schneller“ in einer unsichtbaren Kopie der Überschrift. Diese Werte dienen nur der Platzprüfung.

Für ungewöhnlich lange Teilzeiten den 60-m-Ghost mit einem Halt von 101 bzw. 103 Sekunden und danach 5 m/s verwenden. Die ersten 15 m dauern dann 104,00 bzw. 106,00 s. Die Browserprobe misst die Breite der beiden Spalten einschließlich Fähnchen und die Zwischenzeittasten getrennt bei normaler und vergrößerter Schrift.

1. Im simulierten 60-m-Duell bei 5,25 s die [bisherigen Bilder](https://github.com/Tokioace/Runnit/actions/runs/52013135010/artifacts/17938111468) und die neue Anzeige bei derselben Breite vergleichen. Der Abstand in Metern gehört zum Zeitpunkt. Die Differenz in Sekunden gehört zum ganzen markierten Abschnitt. Von beiden Konten aus die Werte anhand der jeweiligen Teilzeiten prüfen.
2. Bei 320 × 568 die Zuordnung „Du“ links und „Rivale“ rechts für beide Spaltenpaare prüfen, im Ghost-Lauf entsprechend „Ghost“. Jede Taste muss mindestens 44 CSS-Pixel hoch sein und beim Antippen am eigenen Abschnittsanfang pausieren. Bei 125 % Schrift zwischen 320 × 568 und 568 × 320 drehen. Alle acht Zeiten, vier Distanzen und die Differenz müssen lesbar bleiben. Die aktuelle Markierung darf beim Pausieren nicht verspringen.
3. Über 50, 60 und 100 m gleiche Anzeigen, die Rundungsgrenze und fehlende Werte pro Bahn prüfen. Bei fehlendem Messpunkt muss der Vergleich offenbleiben. Nach Widerruf die andere Zeit und den Vergleich entfernen. Auf dem iPhone mit VoiceOver die Zuordnung der beiden Zeiten und die Aktion zum Springen kontrollieren.

## Überholszene im Replay

1. Das freigegebene 60-m-Duell aus beiden Perspektiven öffnen. „Überholszene“ und „0,25×“ müssen gemeinsam sichtbar sein. Mit Umschalt-Tab von „Replay schließen“ zur Szene wechseln. Mit Enter starten, pausieren und die Fokusfolge zurück zu „Replay schließen“ prüfen. Im Ghost-Vergleich ohne Führungswechsel muss die Taste fehlen.
2. Der Einstieg liegt 750 ms vor dem ersten geschätzten Führungswechsel dieses Duells. Beim erneuten Tipp in der laufenden Szene wieder dort beginnen. Nach dem Wechsel pausieren. Uhr, Positionen, Abstände und Führung müssen zueinander passen. Beim Sprung direkt auf den Wechsel steht „Gleichauf“.
3. Die Aufnahmen `duel-expanded-pass-320-large` und `duel-expanded-pass-568-large` bei 125 % Schrift ansehen. Beide Tasten müssen mindestens 44 × 44 CSS-Pixel groß sein und an ihren seitlichen Rändern das richtige Ziel treffen. Beim Drehen sollen Zeitpunkt und Tempo erhalten bleiben. Auf dem iPhone mit VoiceOver, Dynamic Type und echter Drehung wiederholen.
4. Bei Zoe die Unterkante der Shorts mit der [vorherigen Zielgeraden](https://github.com/Tokioace/Runnit/actions/runs/51997870777/artifacts/17932408061) vergleichen. Der Modelltest isoliert die Höhenänderung beim Kniehub auf beiden Seiten. Bei Zak und am Start beider Modelle muss sie null bleiben.

## Kniehub und Abstand zur Anzeige

1. In der 50-m-Gastdemo mit reduzierter Bewegung bei 340 ms und 320 × 568 die Bilder `aero-stadium-first-340` und `aero-stadium-first-340-large` prüfen. Der Kontaktpunkt muss der Sohle folgen. Zwischen Unterkante seines Schattens und Fortschritt sollen bei beiden Schriftgrößen mindestens fünf CSS-Pixel frei bleiben. Mit 390 × 844 und im Querformat Positionen mit dem [bisherigen Lauf](https://github.com/Tokioace/Runnit/actions/runs/51994155045/artifacts/17930636955) vergleichen.
2. Beide Teammodelle von hinten und von der Seite ansehen. Im Startblock bleibt der ursprüngliche Sitz der Shorts erhalten. Beim hohen Kniehub soll die hintere Stoffpartie mit dem Oberschenkel nachgeben. Den Übergang zur Haut am Saum, beide Schrittseiten und die Ferse bei 12,46 und 12,59 s prüfen. Dieselben Gelenke bewegen das Team-Replay. In der Zeitlupe dürfen weder Haut durch den Stoff noch einzelne Spitzen im Profil sichtbar werden.
3. `node tests/teamStride.test.mjs` vergleicht die Höhe der hinteren Stoffpartie mit ihrer Höhe bei fester Bindung ans Becken. Der Test umfasst 96 Posen eines Schrittes pro Seite und die beiden Positionen bei 12,59 s. Das ist eine Kontrolle der Modellgeometrie. Die Bildrate und das Zusammenspiel von Controller, Kamera und Material auf dem iPhone sind offen.

## Demo-Uhr und Folgelauf

1. Mit der regulären Offline-App in `scripts/qa-account-street.mjs` die Demo bei 340 ms sowie bei 4,92, 12,46 und 12,59 s betrachten. In Hochformat stehen die Distanz der Demo und die Zeit nebeneinander. Die Uhr bleibt der größte Wert. Messfeld, Titel und Zeit dürfen sich bei 320 Pixeln und 125 % Schrift nicht verdecken. Den schrägen Rand der Plakette und die Kontur des Ghosts vor der Bande mit den Bildern auf `1a260cce` vergleichen. Querformat, Zeitlupe, Arcade und Strecken behalten ihre Anordnung.
2. In `aero-stadium-ghost-line` und `aero-stadium-ghost-line-zoe` stehen die Kameras bei 99 m. Eigenen Schuh und Ghost auf den Fersenblock und die beiden gebogenen Kerben am Vorfuß prüfen. Ein frei schwebendes Muster, eine Markierung auf dem Schaft oder ein flackernder Übergang wären Fehler. In `tests/comicOutfit.test.mjs` prüft der Schnitt durch die Dreiecke beider Füße die Lage des Gummis. Die Geräteprüfung bei normalem Tempo und in der Zeitlupe ist gesondert nötig.
3. Nach einem bestätigten Vergleich mit Tab und Umschalt+Tab zwischen „Ziel behalten“ und „Letzte Zeit“ wechseln. Beide Namen müssen Zeit und Distanz enthalten. Im 50-m-Weg die Zeit vom Ergebnis bis zur Vorbereitung mit dem Original vergleichen. Die Aufnahme `aero-repeat-running-50` erfolgt nach einem frischen simulierten Fix. Beim folgenden Wechsel in den Hintergrund müssen Ortung und Versuch enden. Der erste Ghost bleibt erhalten.
4. Im Workflow `street-browser.yml` bleiben die Aufnahmen der Creator-Ansichten bei der Offline-Prüfung im Archiv `street-studio-looks`. Die GLBs, der Katalog und die Replay-Köpfe entstehen im anderen bestehenden Job nach den Browserprüfungen in `street-studio-review`. Beide Archive gehören zum selben Lauf. Laufzeit des Hauptjobs mit den 34 min 51 s auf `1a260cce` vergleichen. Das ist keine Messung der App-Geschwindigkeit.

## Start in der Seitenansicht

1. In der 50-m-Gastdemo nach dem Countdown die Uhr auf exakt 340 ms setzen. Der simulierte Weg ist rund 0,543 m, der Ghost etwa 0,061 m voraus. In `aero-stadium-first-340` müssen 0,5 m, 10,9 km/h, Rückstand 0,02 s und ein Fortschritt von 1 % zusammenpassen. Die übrigen Bilder pausieren in Echtzeit. Die auf Hundertstel angezeigte Uhr kann dabei gleich aussehen, während die Geschwindigkeit bereits abweicht.
2. Bei reduzierter Bewegung in `aero-stadium-390` und `aero-stadium-320` den blauen Ghost oben und das eigene Trikot unten unterscheiden. Die Schuhe sollen auf blauem Boden stehen. Die Schatten bleiben bei den Sohlen. Die festen Posen behalten den simulierten Abstand. Im Querformat auf 568 und 844 Pixeln beide Bahnen neben der Uhr prüfen.
3. Vor dem ersten Zehntelmeter „< 0,1 m“ zeigen. Ab zehn Metern und am Ziel zählen ganze absolvierte Meter. Bei Gleichstand entfällt die Richtungsangabe. In der 100-m-Demo bei 4,92 s Rückstand und bei 12,46 s sowie 12,59 s Vorsprung prüfen. Die Reaktionszeit im Arcade-Modus bleibt in Millisekunden.

## Fußaufsatz in der 3D-Demo

1. Mit `node tests/teamStride.test.mjs` für Zak und Zoe die tatsächlich verformten Sohlen gegen beide Schatten auf der Bahn prüfen. Über 50, 60 und 100 m sowie nach dem Zurückspringen im 100-m-Lauf muss der Höhenunterschied zum tiefsten Sohlenpunkt unter 3 mm im Modell liegen. Beim Aufsetzen muss der Punkt in der dunklen Kontaktfläche liegen. Das ist eine Modellprüfung. Sie sagt nichts über die Genauigkeit des GPS aus.
2. In der 100-m-Gastdemo die vier Höhen aus dem aktiven WebGL-Programm lesen. In `aero-stadium-ghost-chase` bei 4,92 s ist der Ghost im Stütz, der Spieler in der Flugphase. In `aero-stadium-ghost-plant` bei 12,46 s berührt ein Schuh des Ghosts die Bahn. In `aero-stadium-ghost-line` bei 12,59 s sind beide Schuhe des Ghosts in der Luft. Die Spiegelung darf sichtbar bleiben. Die dunkle Kontaktfläche soll sich beim Abheben lösen.
3. Auf dem iPhone die normale Wiedergabe und die verlangsamte Zielansicht in beiden Ausrichtungen prüfen. Schatten, Spiegelung und Wasserspritzer getrennt beurteilen. Die festen Browserzeitpunkte belegen keine Bildrate.

## Zielwahl nach einem Vergleich

1. Im regulären Konto ein Solo mit einer gespeicherten Vergleichszeit starten. Nach bestätigter Speicherung eines abweichenden Ergebnisses bei „Ziel behalten“ die ursprüngliche Zeit und bei „Letzte Zeit“ die soeben gemessene Zeit prüfen. Beide führen zur gleichen Distanz. „Freies Solo“ löscht die Auswahl. Bei gleichen Zeiten nur eine Übernahme zeigen. Während einer offenen Bestätigung dürfen beide Zeiten nicht zur Übernahme angeboten werden.
2. In `aero-repeat-solo-*` auf 320 und 390 Pixeln, auch auf 320 bei 125 % Schrift, Lesbarkeit und getrennte Trefferflächen prüfen. Die Tests in `tests/accountSprintFinish.test.mjs` prüfen für alle drei Distanzen auch Abstände von 1 ms und eine abgebrochene Navigation. Keine Zeit in der URL oder im Verlauf des Browsers ablegen.
3. Nach der Übernahme einer bestätigten 50-m-Zeit den zweiten Lauf ohne Speicherung starten. Nach der ersten gemessenen Strecke die App in den Hintergrund schicken. Die Standortüberwachung muss sofort enden. Beim Wiederöffnen dürfen weder Zeitvergleich noch Wiederholung der abgebrochenen Messung als Replay erscheinen. Der gespeicherte Ghost bleibt erhalten. „Neuer Sprint“ darf keine Ortung starten. Die Browserprobe simuliert den Wechsel. Auf dem iPhone mit echter Ortung wiederholen.
4. In beiden Aufnahmen der [Stadion-Demo](#gegenlicht-und-zeitkarte) die Unterschenkel gegen die blaue Bahn und die Schuhe im letzten Schritt mit dem Stand von `23dc7977` vergleichen. Die Spiegelung soll ihren vorherigen Farbverlauf behalten.

## Gegenlicht und Zeitkarte

1. Bei der 100-m-Gastdemo im regulären Offline-Build während des Countdowns von Querformat auf 390 × 844 wechseln. Im Artefakt `street-sprint-save-review` die Aufnahmen `aero-stadium-ghost-chase.webp` bei 4,92 s und `aero-stadium-ghost-line.webp` bei 12,59 s ansehen. Mit der Verfolgung und dem letzten Schritt bei gleicher Kameraposition vergleichen. Kopf, Schultern und Arm müssen vor den Wolken erkennbar bleiben. Der eigene Runner behält seine Farben. Der Test verlangt das aktive 3D-Modell und einen fehlerfreien WebGL-Kontext. Die Uhr läuft schrittweise, daraus keine Bildrate ableiten.
2. Für `aero-history-retry-*` bei 320 × 568, 390 × 844, 568 × 320 und 844 × 390 die linke und rechte Kante der Karte mit der Taste vergleichen. Die Taste muss mindestens 44 Pixel hoch sein. Oben und unten muss sie auf Berührung reagieren. Die Navigation darf sie nicht überdecken. Bei 568 × 320 Ergebnis öffnen, zurückkehren und 15,001 s als 100-m-Vergleich übernehmen. Auf einem iPhone mit seitlichen Sicherheitsabständen und VoiceOver wiederholen.

## Einzelne Zeit im Distanzfilter

1. Auf Home „Bestzeit“ öffnen. Für 50, 60 und 100 m jeweils ein bestätigtes Training ohne Unterbrechung und einen Lauf über eine andere Distanz verwenden. „Zeit übernehmen“ muss die gezeigte Zeit mit 7,536 s, 9,12 s bzw. 15,001 s in der Solo-Auswahl anzeigen. Es darf keine Standortanfrage geben.
2. In `aero-history-retry-*` die Ergebniskarte, die Zeit und die Taste bei 320, 390 und 844 Pixeln prüfen. Die Karte öffnet die Details. Beim Zurückkehren muss die Zeit wieder zur Auswahl stehen. Die Schnellwahl im Kopf soll die Karte nicht doppeln.
3. Bei fehlendem Unterbrechungsstatus bleibt der Eintrag lesbar. „Zeit übernehmen“ darf dann im Distanzfilter nicht erscheinen. Bei mehreren Läufen bleibt die Liste mit dem bisherigen Vergleich erhalten.

## Von der Stadion-Demo zum Solo

Die Offline-Probe wartet nach dem Wechsel auf 100 m und zurück auf den jeweiligen aktiven Distanzschalter. Den Link jeweils im selben Zustand prüfen. Mit der abgefangenen Testanmeldung müssen 50, 60 und 100 m die richtige Vorbereitung mit 70, 80 bzw. 120 m freier Bahn erreichen. Bei 125 % Schrift in `aero-demo-large-320` alle vier Tasten auf Sichtbarkeit prüfen.

1. Als Gast bei gewähltem 1v1 die Stadion-Demo öffnen. Für 50, 60 und 100 m am Ziel „selbst laufen“ wählen. Das X bleibt der Weg zu Home. „Reaktion“ bleibt ohne Anmeldung erreichbar. Der Weg ins Solo darf keine Demozeit als Vergleich übernehmen und keinen Standort anfordern.
2. In der Solo-Auswahl die hervorgehobene Anmeldung und die freie Bahn inklusive Auslauf prüfen. Bei 60 m die aktive Distanz und Solo erneut wählen, zu 100 m und wieder zurück wechseln. Aus Vorschau und „Zum Solo“ muss die Anmeldung erreichbar bleiben. Erst der Tipp auf „Für Solo anmelden“ öffnet den Login mit dem Ziel der jeweiligen Solo-Vorbereitung. Browserbilder siehe `aero-demo-finish-*` und `aero-demo-solo-*`.
3. Bei reduzierter Bewegung die Mitte des Kontaktschattens mit der unteren sichtbaren Schuhkante auf 320, 390, 568 und 844 Pixeln vergleichen. Die erlaubte Abweichung beträgt je Achse zwei CSS-Pixel. Beim Drehen müssen sich Bild und Schatten gemeinsam skalieren.
4. Bei fehlendem 3D-Modell mit aktivierter Bewegung die beiden Bahnen prüfen. In der Flugphase verschwindet der kleine Kontaktschatten. Die Bodenmarken halten mit der Pause an. Bei Vorsprung, Gleichstand und Rückstand die Ziellinie prüfen. Am Gerät zusätzlich das Umschalten bei reduzierter Bewegung und die Bildzeiten beobachten.

## Einstieg bei langsamer Verbindung

1. Die erste Antwort für die eigenen Sprintzeiten zurückhalten. Auf Home im Solo-Modus die Distanz wechseln. Bei 50, 60 und 100 m im regulären Build „Zeiten laden …“ und „Freies Solo“ prüfen. Das Rivalenporträt soll sichtbar bleiben. Bei 320 und 390 Pixeln `aero-home-pending-*` mit `aero-home-*` vergleichen. Im reinen 60-m-Gerätemodus gibt es keinen Verlauf aus dem Konto.
2. Bei 50 m die freie Taste gedrückt halten, die Antwort mit der Zeit von 7,536 s freigeben und erst dann loslassen. Im Rennmenü darf keine Vergleichszeit stehen. Nach erneuter Wahl von Home „Vergleichen“ antippen. Erst diese Wahl übernimmt 7,536 s. Beide Wege dürfen keinen Standort anfordern. Auf iOS mit Touch und VoiceOver wiederholen.
3. „Vergleichen“ bei 7,536 s drücken und die Antwort bei der Rückkehr ins Netz auf 7,537 s ändern. Beim Loslassen darf der neue Wert nicht übernommen werden. Als Gegenprobe bei unveränderter Zeit den Vergleich bis zur Vorbereitung öffnen.
4. Beide Verzögerungsfälle in Chromium mit Maus und Touch prüfen. Nach Touch-Abbruch auf Home bleiben. Erst Enter wählt die sichtbaren 7,537 s aus. Die Touch-Ereignisse im Browser ersetzen keinen Gerätetest.

## Lesbarkeit der Geschwindigkeiten

Im kompakten 60-m-Replay bei 5,250 s beide Geschwindigkeiten auf 320 und 390 Pixeln prüfen. In `duel-inline-chase-*` muss die Angabe mit Einheit in eine Zeile passen und mindestens 12 CSS-Pixel groß sein. Der Hinweis zum Aufholen steht unter der Geschwindigkeit. Der sichtbare Tastaturfokus soll innerhalb der 44 Pixel hohen Zeitleiste bleiben.

## Zeitstempel privater Strecken

Nur im [isolierten Wiederherstellungstest](../db/release-candidates/test_sprint_restored_upgrade.sql) bei allen 16 installierten Funktionen vier Änderungen einzeln prüfen und jeweils zurückrollen. Fehlender Standardwert, `now()`, erlaubtes NULL und eine generierte Spalte müssen die Kennung unterdrücken. Mit der Originalspalte und nach dem Neustart `runnit/street-v8` erwarten. Vorbereitung mit Upload, Prüfung vor Übertragung und der Anmeldetest müssen `runnit/street-v7` ablehnen.

## Folgelauf auf eigener Strecke

1. Die Streckenzeit von 18,00 s für diese Sitzung merken. Den Ghost wählen und den nächsten Lauf mit 10,80 s ohne Speichern abschließen. Im Ziel muss „Ghost fordern“ weiter 18,00 s zeigen. Ohne gemerkte Zeit bleibt „Zur Strecke“ allein in der ersten Zeile.
2. „Ghost fordern“ öffnet die Vorbereitung mit der gemerkten Zeit. Sicherheitsprüfung und Speichern müssen leer bleiben, der Start gesperrt. GPS und Reservierung dürfen sich dabei nicht ändern. „Ohne Ghost“ bereitet ein freies Training vor. Auf kurzen Displays muss die Streckenlinie links vom Runner bleiben. Die Ghost-Zeit braucht eine eigene Spalte ohne Umbruch. In `aero-route-rematch-*` bei 320 und 390 Pixeln die Zeiten und die Erreichbarkeit der Tasten vergleichen. Auf dem Gerät auch VoiceOver und große Schrift prüfen.
3. Bei lesbarer Tabelle und eindeutig fehlendem `save_private_course` im Editor bleiben. Name und zweite Wegalternative müssen auch nach Rückkehr ins Netz erhalten sein. Erst „Nur vorübergehend behalten“ öffnet den Entwurf. `route-storage-missing-save.webp` auf den Hinweis zum Verlust prüfen. Bei unklarer Bestätigung stattdessen die identische Version im Konto nachlesen und keine zweite Schreibanfrage auslösen.

## Solo-Vergleich nach dem Ziel

1. Im bestätigten Ergebnis eines 50-m-Solos „Zeit übernehmen“ antippen. Im Rennmenü und in der Vorbereitung die eigene Zeit abgleichen. Der Wechsel darf weder den Standort abfragen noch erneut speichern. Nach der Rückkehr ins Menü muss die Auswahl erloschen sein. In `aero-repeat-solo-*` bei 320 und 390 Pixeln prüfen, ob „Nächstes Solo“ vor dem Replay steht. Für 50 m die Zeit in `aero-repeat-finish-50` mit `aero-repeat-selected-50` vergleichen.
2. Den gespeicherten 100-m-Lauf mit 15,001 s wählen. Im Countdown die App unterbrechen, die Sensoren neu freigeben und bis ins Ziel laufen. `aero-solo-countdown-390` und `aero-solo-running-390` müssen dieselbe Zeit und eine erreichbare Abbruchtaste zeigen. Beim Laufen den Blick auf der Strecke lassen. Die Ansicht im Test durch eine zweite Person prüfen lassen.
3. Nach verlorener Bestätigung, bei falscher Rückmeldung oder offline die Taste ausblenden. Nach erfolgreicher Prüfung genau eine Speicherung bestätigen. Den Monatspokal über das Ergebnis öffnen. Nach dem Ghost-Lauf „Nochmal“ antippen und den besten lokalen Ghost prüfen. Bei lokalem 60-m-Lauf ohne Kontoeintrag darf kein Solo-Zeitlink erscheinen.
4. Mit 125 % Schrift bei 320 Pixeln den lokalen Ghost und die persönliche Vergleichszeit anhand der letzten Stelle unterscheiden. Auf dem Gerät zusätzlich mit VoiceOver, im Querformat und nach einer Neuanmeldung prüfen.
5. In der isolierten 50-m-Probe die erste Speicherung vor dem Einfügen ablehnen. Erst auf „Speichern erneut versuchen“ darf dieselbe Anfrage mit derselben Lauf-ID wiederholt werden. Nach der Bestätigung nochmals an dieselbe Stelle tippen. Dort muss der Beleg bleiben, der nächste Lauf darf sich nicht öffnen. Genau einen 50-m-Eintrag prüfen. „Mein Profil“ und „Zur Karte“ auch mit 125 % Schrift getrennt antippen.
6. Beim ersten gespeicherten Solo ohne Vergleich dieselbe Zeit in Zielkopf, Zeitkarte, letztem Replay-Abschnitt, Beleg und nächster Vorbereitung prüfen. Bei 320 Pixeln und 125 % Schrift müssen im eingebetteten Replay alle fünf Zeiten samt Einheit jeweils in einer Zeile stehen. Im Vollbild die letzte Taste antippen und die Ansage der Zielzeit mit der Anzeige vergleichen.

## Kompaktes Replay mit Abschnittsgewinn

1. Im geteilten 60-m-Replay die Bilder `duel-inline-chase-320` und `duel-inline-chase-390` mit beiden Profilen vergleichen. Der Browser prüft beim Sprung auf 5,250 Sekunden die im WebGL-Bild gezeichneten Konturen beider Läufer und misst deren Höhe. Die Füße müssen über der jeweiligen Fortschrittsanzeige bleiben. Der gemeinsame Zieleinlauf behält eine durchgehende Ziellinie.
2. Nach einer Niederlage mit schnellerem ersten Viertel die hervorgehobene Teilstrecke antippen. Das Replay pausiert am Anfang des Abschnitts. Die ausgewiesene Differenz muss den beiden angezeigten Abschnittszeiten im Vollbild entsprechen. Für 50, 60 und 100 m auch einen mittleren Abschnitt, Gleichstand auf Hundertstel und eine Messlücke prüfen.
3. Ohne positiven Gewinn, bei geteiltem Höchstwert, nach Widerruf oder fehlender zweiter Spur darf der Sprung nicht angeboten werden. Auf zwei echten iPhones zusätzlich das Zurückziehen der Freigabe, große Schrift, VoiceOver, Hintergrundwechsel und Wiedergabe unter Last prüfen.
4. Auf der Siegerseite bei laufender Wiedergabe „Hinspringen“ antippen. In `duel-inline-gain-zoe` müssen Uhr und hervorgehobener Abschnitt zu den selbst aus den Messpunkten ermittelten Zeiten passen. Nach einem Sprung auf null darf die Hervorhebung dieses späteren Abschnitts nicht mehr aktiv sein.
5. In der 60-m-Verfolgung bei 5,250 s für beide Körpermodelle die Silhouetten prüfen. Nur für dieses Bild der Testszene gelten mindestens 60 CSS-Pixel sichtbare Höhe bei 320 Pixeln und 72 bei 390. Bei den 3D-Modellen müssen beide Sohlen und der Körper jeweils einen Schatten auf dieselbe Bahn werfen. In der Flugphase die Abschwächung und beim Verlust der 3D-Ansicht das Verschwinden der Fußschatten prüfen. Auf dem iPhone die Bildzeiten vor und nach der Änderung vergleichen.

## Sprintvorbereitung

1. Im Konto „Solo vorbereiten“ öffnen. Zwischen 50, 60 und 100 m wechseln. Das Menü nennt mindestens 70, 80 und 120 m freie Bahn. Die Ziellinie vor der Sensorfreigabe folgt dem Verhältnis von Sprint zu Gesamtstrecke. Anzeige, Beschriftung und Speicherauswahl bei 320 und 390 Pixeln, 125 % Schrift und quer prüfen. Mit VoiceOver sollen Strecke und Auslauf ohne dekorative Elemente verständlich sein.
2. „Privat im Konto speichern“ aus- und wieder einschalten. Die Auswirkung unter dem Namen wechselt, kein vorzeitiger Standortzugriff. Bei lokalem 60-m-Lauf auf 951 darf es nur die separate lokale Wahl geben. Nach der Sensorfreigabe müssen Status und Fehler den Streckenhinweis ersetzen. Die Skizze ist keine Freigabe der Laufbahn.
3. Bei aktiven Hinweisen mit gespeicherter Ghost-Auswahl ohne Modus im Link zurückkehren. Erst ohne Aufzeichnung prüfen, dann auf eine Distanz mit Ghost wechseln. Eine verspätete erste Ansage darf die zweite nicht beenden. In Solo beim Wechsel der Distanz keine doppelte Ansage. Bei gesperrtem 60-m-Duell keine Aufforderung zum Öffnen.

4. Beim ersten Ghost-Hinweis den Abruf der Stimme länger als 4,5 s verzögern. Im Rennmenü erneut Ghost antippen, dann eine passende Spur bereitstellen. Die alte Aufnahme darf die neue weder abbrechen noch den Hinweis schließen. In `aero-coach-large-320` und `aero-coach-large-568` bei 125 % Schrift auf die Abstände zwischen Coach, Zurück, Karte und Rennarten achten. Auf dem iPhone die komplette Wiedergabe sowie den Stummschalter prüfen.
5. Ohne Scrollen müssen auch die Distanzen, Modi, die lokale Zeit, Replay, Löschen, „Ghost vorbereiten“, Reaktionstest, Vorschau und der Auslaufhinweis über der Navigation liegen. Auf 568 × 320 bei 125 % Schrift prüfen, dass „Lokaler“ zusammenbleibt. Anschließend im Querformat das Laden des Replays abbrechen und die Fokusrückkehr prüfen.

## Folgelauf auf Home

1. Als Gast „Dein Sprint“ und die Demo öffnen. Mit Testkonto am nächsten lokalen Tag in Solo 50 m die letzte gespeicherte Zeit und „Vergleichen“ prüfen. Bei Ghost, 1v1, einer anderen Distanz ohne passende Zeit und bei ausschließlich lokalen 60 m bleibt der normale Einstieg.
2. Aus Home im Rennmenü mit dem X die Zeit entfernen und ohne Vergleich bis zur Sensorfreigabe gehen. Auf iOS mit VoiceOver sowie bei großer Schrift wiederholen. Die Aufnahmen `aero-home-*` und `aero-comparison-*` zeigen die Auswahl in beiden Ausrichtungen. Bei kurzem Querformat steht die Zeit im Knopf.
3. Nach einem heutigen vollständigen Sprint auf derselben Distanz „Heute im Ziel“ prüfen. Ein heutiger gespeicherter Abbruch oder eine offene Duellwertung auf einer anderen Sprintdistanz unterdrücken die Empfehlung ebenfalls und bleiben ohne Pokaltag. Über den Verlauf bleibt die bewusste Wahl möglich.
4. Im isolierten Einstieg nach der Anmeldung für Home und „Meine Läufe“ jeweils eine Abfrage von `ghost_run_sessions` mit 13 Feldern prüfen. Runner DNA darf zusätzlich `max_accel_mps2` anfordern. Nur beim exakt fehlenden Beschleunigungsfeld ist die kürzere Wiederholung erlaubt. Nach einem Kontowechsel weder alte Messwerte noch eine offene Vergleichszeit zeigen.

## Solo-Vergleich aus dem Verlauf

1. In der [Kontoprobe](../scripts/qa-account-street.mjs) über den Monatspokal ein 50-m-Training mit 8,123 s öffnen. „Nochmal“ antippen. Die Flagge muss 8,123 s zeigen, der lokale Ghost daneben 8,124 s. In den Aufnahmen `aero-comparison-*` bei 320, 390, 440 und im Querformat die Lesbarkeit der Flagge, den Runner und den Startknopf kontrollieren.
2. Dieselbe Distanz und Solo erneut antippen. Die Auswahl bleibt erhalten. Nach „Solo vorbereiten“ muss die Vergleichszeit vor der Sensorfreigabe sichtbar sein. Zurückgehen oder die Distanz wechseln und zurückwechseln. Die Zeit muss verschwinden. Über 60 und 100 m auch mit nur einem Training wiederholen. Den lokalen 60-m-Ersatzweg, unterbrochene Trainings und alte Einträge ohne Unterbrechungsstatus ohne Vergleich öffnen.
3. Beim synthetischen 100-m-Lauf 15,001 s vorgeben. Bei abweichender Speicherantwort keinen Abstand anzeigen. Nach exakter Bestätigung Ziel, Beleg und letzte Zwischenzeit prüfen. Über „Nochmal“ neu beginnen. Ohne Speicherung darf nur die vollständige lokale Aufzeichnung den Abstand liefern. Den Moduswechsel und eine erneute Anmeldung desselben Kontos auf dem iPhone prüfen.
4. Den Betrag aus den gespeicherten Millisekunden bestimmen. Ein Abstand von 1 ms darf keinen Gleichstand und keine 1v1-Wertung erzeugen. Auf einem realen Gerät zusätzlich VoiceOver, größere Schrift und die GPS-Aufzeichnung im Freien prüfen.
5. Vor der Sensorfreigabe die Aufnahmen `aero-comparison-start-*` bei 320, 390 und 844 Pixeln mit `aero-comparison-large-320` bei 125 % Schriftgröße vergleichen. Die gewählte Zeit bleibt rechts neben dem Text, die Sensorfreigabe bleibt erreichbar. In der Liste stehen auch andere Distanzen. Die neuere 100-m-Messung zeigt 14,727 s. Sie ersetzt den gewählten 50-m-Lauf nicht.
6. Die [Verlaufsprobe](../scripts/qa-account-history.mjs) unterbricht die Bestätigung eines 60-m-Trainings. Nach der erneuten Prüfung muss im Beleg 8,123 s stehen. Der zweite Lauf mit 8,124 s bleibt unterscheidbar.
7. Nach dem Distanzwechsel zurück zu 50 m im Startbildschirm auf Ghost wechseln. In `aero-comparison-ghost-320` muss 8,124 s statt der verworfenen 8,123 s stehen. Beim Zurückschalten auf Solo bleibt die persönliche Vorgabe leer. Auf dem iPhone die feste Ghost-Zeit auch während des Countdowns, im Sprint und am letzten Punkt des lokalen Ghost-Replays prüfen. Die laufende Uhr behält Hundertstel. Bei fehlendem GPS darf kein Live-Vorsprung erscheinen.

## 100-m-Zeitlupe im Querformat

1. Im [Reaktionstest](../scripts/street-qa-ghost-trial.mjs) über 100 m mit reduzierter Bewegung gegen Rookie bei 200 ms tippen. Bei gestoppter Uhr zum Ergebnis, „Zeitlupe“ und sofort „Pause“ wählen. Bei 11,350 s zeigt der Test 88 m und 220 ms Vorsprung. Bei 568 × 320 liegt „Du“ unten weiter rechts. Ghost und sein blauer Fortschrittsbalken stehen jeweils oben. Die Schuhe bleiben auf der Bahn und über den Balken. Im Hochformat muss die Uhr denselben Wert anzeigen.
2. Auch bei einer Niederlage und bei Gleichstand die Positionen kontrollieren. Die Anzeige begrenzt den Abstand im Bild. Die Rechenwerte liegen in [duelFrame](../src/street/ui/ghostTrial.ts). Beim Spulen bleibt die schnellere Bahn auch nach dem Überqueren der Ziellinie vorne.
3. Für die Standbilder wurden beide Teamfiguren mit je zwei Stoffen aus [openTeamReplay](../src/street/motion/studio/teamReplay.ts) mit 384 × 384 Pixeln gerendert. Pro Outfit stehen Ghost und eigener Runner in einem transparenten WebP nebeneinander. Die Posen stammen aus den Schritten bei 14,83 und 14,23 m, unabhängig von der Position im Rennen. Ohne die Datei müssen die passenden Bilder aus der 96er-Serie erscheinen. Ein eigenes Outfit darf nie versehentlich den Teamlook erhalten. Bei normaler Bewegung den Wechsel zur 3D-Kamera und die Zeitlupe prüfen.
4. Zweimal gegen Rookie gewinnen, eine Niederlage und einen weiteren Rookie-Sieg auslösen. Eine Krone bleibt erhalten. Die Siegesserie beginnt neu. Der nächste Sieg darf keine Meldung über einen ersten Sieg auslösen. Gegen Pro und Elite weiterspielen und die drei Kronen mit der Ghost-Auswahl vergleichen.

## Check-in mit zweizeiligem Datum

1. Im [privaten 60-m-Termin](../scripts/qa-account-plans.mjs) den Check-in und die abgelehnte Abfrage bei 320 × 568, 375 × 667, 390 × 844 und 440 × 956 prüfen. Die Schaltflächen müssen jeweils mindestens 44 × 44 Pixel groß sein und ohne Scrollen mindestens 8 Pixel Abstand zur unteren Navigation haben.
2. Bei 320 Pixeln zusätzlich nur die Datumsbreite auf 10 em begrenzen, zwei Textzeilen bestätigen, erneut messen und die Begrenzung aufheben. Die lokale Uhrzeit kann bei unveränderter Schriftbreite unterschiedlich viel Platz brauchen. Auf dem iPhone mit größerer Schrift außerdem alle Aktionen durch Scrollen erreichen und mit VoiceOver prüfen.

## Vom Demo-Ziel zum Ghost

1. Auf Home als Gast 50, 60 und 100 m wählen. Die Stadion-Demo öffnen und mit stummgeschaltetem Ton beenden. Am Ziel müssen Distanz und „Demo-Ziel“ auch bei 320 Pixeln in eine Zeile passen. Die 50-m-Tafel zeigt 6,95 s und 7,18 s. Der simulierte Vorsprung beträgt 0,23 s. Zeitlupe, Replay und Home bleiben erreichbar.
2. „Reaktion testen“ öffnet die Auswahl im Ghost-Duell, ohne den Start auszulösen. Der Ton bleibt aus. Bei Effektlautstärke null muss der Schalter in beiden Ansichten ausgeschaltet und gesperrt bleiben. Erst nach „Duell starten“ bei Grün tippen. Erfasst wird die Fingerreaktion. Die Demo erzeugt keine Laufzeit im Konto. Über die Ghost-Auswahl zu Home zurückkehren. Distanz, Standortabfragen und Anmeldung kontrollieren.
3. Im Testkonto heute 50 m speichern. Danach acht neuere 100-m-Zeiten laden. Unter Runner DNA den 50-m-Pokal aufklappen. „Meine Läufe · 50 m“ muss die passenden Ergebnisse anzeigen. Die erste Zeit öffnen und über „Nochmal“ bis zur Solo-Auswahl gehen. Keine Sensorfreigabe oder automatische Messung auslösen.
4. Im vorhandenen isolierten 951-Test die Ausgabe `[training-profile-http]` prüfen. Nur die bestätigte fehlende Beschleunigungsspalte erlaubt die zweite Lesefassung. Vier aktive Trainings für Konto A und keines für Konto B mit jeweils drei Duellen vergleichen. Persönliche Rekorde und Pokaltage müssen zum Verlauf passen. Fremde, nicht angemeldete und abgelaufene Sitzungen dürfen keine fremden Trainings lesen. Kein Zugriff auf produktive Konten.

## Stadion-Demo und Monatspokal

1. Als Gast auf Home 100, 60 und 50 m auswählen. Die Stadion-Demo muss jeweils die passende Distanz anbieten. Ohne GPS und ohne Konto zur Vorschau wechseln. Nach dem Schließen ist dieselbe Distanz aktiv. Keine Bestzeit, kein Pokal und kein erfasster Lauf.
2. Im Konto den Fortschritt auf Home und unter Runner DNA abgleichen. Nur gespeicherte Läufe der gewählten Distanz zählen. Ein zweiter Lauf am selben Tag kann die Zeit verbessern. Der dritte verschiedene Tag füllt die letzte Pokalstufe. Frühere Pokale stammen nur aus dem geladenen Verlauf. Tageswechsel, Monatswechsel, Schaltjahr, Kontoübergang und rein lokale 60 m prüfen.
3. Im Vergleich bei 320 und 390 Pixeln auf die Lesbarkeit der Distanz, die Zielflaggen und das Profillicht achten. Der Bogen gehört hinter den Runner. Ohne Bewegung müssen Distanz und Abzeichen vollständig lesbar sein. Bei hoher Schriftgröße müssen alle Ziele erreichbar bleiben. Den Übergang zur Demo und den Rückweg auf dem iPhone mit VoiceOver prüfen.

Die automatischen Prüfungen in `qa-account-street.mjs` verwenden ausschließlich synthetische Konten und abgefangene Anfragen. Sie belegen weder echtes GPS noch eine Bindungswirkung. Die Darstellung der aktuellen Distanz und der Pokal hängen nicht von einer zusätzlichen Serverabfrage ab.

## Monatspokal nach dem Solo-Ziel

1. Über 50, 60 und 100 m die private Speicherung unmittelbar und nach einer verlorenen Antwort prüfen. Erst ein bestätigter, ununterbrochener Solo-Lauf ersetzt den DNA-Hinweis durch den Pokal. Der Link öffnet die Statistik der gelaufenen Distanz. „Spitze“ und zuverlässige Schrittwerte bleiben sichtbar, auch auf kleinen Bildschirmen.
2. Bei unklarer Speicherung oder offline bleiben der Haken und der Pokal aus. Nach erfolgreicher Nachprüfung muss der zweite Tipp auf derselben Stelle ohne weitere Speicherung oder Navigation bleiben. Ghost, lokal gespeicherte Läufe und Unterbrechungen behalten den üblichen DNA-Link. Erst der geladene Verlauf bestimmt die Anzahl der Lauftage.
3. Ein alter Eintrag mit Zielzeit und gleichzeitiger Unterbrechung bleibt im Verlauf, löst aber weder eine neue Zielflagge noch einen Pokaltag aus. Die vorhandenen XP bleiben erhalten.
4. Die Startseite mit eigener Kleidung, ohne gespeichertes Porträt und ohne WebGL2-API laden. Das Ersatzzeichen muss erscheinen. Kein Modell darf abgerufen werden. Vorhandene Bilder und die beiden Standardporträts bleiben nutzbar. Die Browserprobe simuliert die fehlende API, sie misst keine Ladezeit auf dem iPhone.

## Stadion und Profilbilder

Auf der Startseite ohne Anmeldung die Stadion-Demo wählen. Bei reduzierter Bewegung muss die Kulisse zum Stadion passen. Auf 320 und 390 Pixeln die Demo pausieren und die beiden getrennten Bahnen, die Zeit und die Rückkehr zur gewählten Distanz kontrollieren. Auf dem iPhone zusätzlich den Wechsel zwischen 3D und der statischen Ansicht prüfen.

Die isolierte 60-m-Probe legt für Zak und Zoe jeweils das originale WebP der fiktiven Figur aus dem Creator und ein Bildschirmfoto ab. Die Bildquelle muss mit dem im Profil gezeigten Bild übereinstimmen und 352 × 752 Pixel haben. Bei unscharfen Kanten zuerst die Quelle mit dem verkleinerten Bildschirmfoto vergleichen. Keine echten Konten verwenden.

**Vorschlag für eine freiwillige Nutzerprobe.** 20 Personen sehen die Startseite erstmals auf dem iPhone. Nach 30 Sekunden bewerten sie den ersten Eindruck von 1 bis 5. Festhalten, wie viele ohne Hilfe die Demo finden. Erst am achten Tag anonym nach einer freiwilligen Rückkehr an Tag sieben fragen. Auch Profil oder Demo zählen. Keine Erinnerung, keine neue Telemetrie und kein vorgeschriebener Lauf. Jeweils die Zahl der Wertungen ab 4, der selbstständigen Einstiege und der gemeldeten Rückkehrer bezogen auf alle Teilnehmenden berichten. Fehlende Antworten getrennt nennen. Diese Probe liefert einen ersten Hinweis auf die Nutzung, keinen Nachweis für eine bestimmte Ursache.

## Neues Konto nach der Wiederherstellung

Auf der isolierten PostgreSQL-17-Instanz prüft `test_sprint_new_runner.sql` nach dem letzten Neustart die Profilanlage durch den Auth-Dienst. Das neue Testkonto hat keinen Anzeigenamen. Es erhält einen neutralen Namen und nimmt nicht automatisch an der Rangliste teil. Die zwei übernommenen Laufverläufe bleiben privat.

Mit der Datenbankrolle der App alle 16 Street-Aufrufe prüfen. Eine private Strecke anlegen und nur als Eigentümer löschen. Posteingang, Kontakte, Kalender und Crews müssen leer sein. Ohne Kontakt oder Freigabe müssen Termin, Check-in, Chats und Meldungen abgewiesen werden. Anschließend die Transaktion zurückrollen und alle 13 Tabellen mit dem vorherigen Stand vergleichen.

Die Probe erzeugt keine E-Mail, keine echte Sitzung und keine Freigabe für Nachrichten. Den echten Anmeldeweg und die Zuordnung zu den alten Konten nach der genehmigten Umstellung auf zwei Geräten gesondert prüfen.

## Duellabbruch bei Netzverlust

1. Nach der ersten bestätigten Zeit die Abbruchfrage öffnen, die App verlassen und die Ergebnisabfrage bei der Rückkehr verzögern. Die Frage muss verschwinden. Die eigene Zeit bleibt stehen. Der Status des Gegners bleibt bis zur neuen Antwort unbekannt.
2. Zweimal den Abruf fehlschlagen lassen. Bei lokal gesichertem Versuch „Zur Karte · weiter prüfen“ und danach „1v1 · Ergebnis prüfen“ wählen. Keine Änderung senden. Beim nächsten bestätigten Einzelresultat darf die Abbruchfrage erst nach einem neuen Tastendruck erscheinen.
3. Während der Anmeldeprüfung die App wechseln oder das zweite Ziel erreichen. Weder ein zuvor angeforderter Abbruch noch ein erneutes Senden darf dann starten. Bereits verschickte Daten weiter mit dem Server abgleichen. Nach einer ausgebliebenen Abbruchantwort nur lesen, bis ein neuer Abruf den Stand bestätigt.

`scripts/qa-account-realtime.mjs` simuliert den Netzverlust im 60-m-Duell. Die Tests für die Anmeldung stehen in `tests/duelAbortActionScope.test.mjs` und `tests/duelFinishActionScope.test.mjs`. Auf zwei iPhones je 50, 60 und 100 m mit getrennten Konten wiederholen und die bestätigten Ergebnisse beider Teilnehmer vergleichen.

## Zielzeit nach dem App-Wechsel

1. Im simulierten 60-m-Duell die erste Übermittlung speichern, die Antwort verlieren und nach einem Abruffehler eine leere Ergebnisliste liefern. „Zielzeit erneut speichern“ muss jetzt sichtbar sein.
2. RUNNIT verlassen und wieder öffnen. Die erste neue Antwort zurückhalten. Auch bei „Status prüfen“ darf die alte Freigabe nicht mehr gelten. Die lokale Laufspur und der offene Versuch bleiben erhalten.
3. Die gespeicherte Zeit zurückgeben. „Deine Zeit ist gespeichert“ und genau ein Aufruf von `submit_duel_result` für dieses Konto müssen zusammenpassen. Eine spätere leere Liste darf die bestätigte Zeit nicht entfernen.

`tests/finishRefresh.test.mjs` prüft die Unterbrechung einer laufenden Abfrage durch App-Pause, alleinige Rückkehr, Seitenwechsel und Ausblenden. Die alten 75 m aus Build 951 bleiben auf das Lesen vorhandener Ergebnisse beschränkt. `scripts/qa-account-duel.mjs` prüft die Bedienung mit simulierten Antworten. Auf zwei echten Geräten mit Testkonten 50, 60 und 100 m einschließlich Bildschirmsperre, Netzwechsel und laufender Sitzungsprüfung wiederholen. Auf beiden Geräten Zeiten und Wertung abgleichen.

## Kontaktsperre vor dem Upload

1. Nur im [isolierten 951-Test](../db/release-candidates/test_sprint_restored_upgrade.sql) die fünf Trigger einzeln abschalten. Auch eine verengte Bedingung, ein fehlendes Ereignis, eine wirkungslose Funktion, ein zusätzliches Ausführungsrecht, deaktivierte Zeilensicherheit und ein freigegebenes Textfeld müssen die Kennung jeweils zurückhalten. Nach jeder Abweichung die Änderung zurückrollen. Zuletzt als Gast erneut `runnit/street-v8` erwarten.
2. Die Vorbereitung, die Prüfung des signierten Pakets und der getrennte Anmeldetest müssen die ältere Kennung `runnit/street-v6` ablehnen. Der Katalogabgleich erteilt keine Freigabe zur Übertragung.
3. Nach der genehmigten Serverintegration mit zwei Testkonten einen Kontakt samt Nachricht, Einladung, Termin und Check-in anlegen. Beim Sperren dürfen weder eine frühere Ankunft noch die alte Einladung wiederverwendbar bleiben. Nach einer neuen Kontaktannahme muss der bisherige Direktchat leer sein. Auf beiden iPhones Profil und bestehende Zielzeiten vor und nach der Sperre vergleichen.

## Sprint und Duell beim App-Wechsel

1. Im [Browserlauf mit Testkonto](../scripts/qa-account-street.mjs) den 100-m-Countdown starten. Die Pause eines Audioelements lässt die Ortung aktiv. Eine simulierte App-Pause bei sichtbarer Seite muss die Ortung sofort beenden. Bis zur Rückkehr und erneuten Freigabe bleiben GPS, Ergebnis und Speicherung aus. Anschließend den normalen Lauf abschließen.
2. Im [Duelltest](../tests/duelMotionEvidence.test.mjs) Seitenwechsel, App-Pause und eine einzelne Rückkehrmeldung auslösen. Keine Schritte oder Ziele über die Unterbrechung hinweg ergänzen. Auch alte Ereignisse nach einem Kontowechsel verwerfen.
3. Auf iPhones für 50, 60 und 100 m beim Countdown und kurz vor dem Ziel in eine andere App wechseln. Im Solo- und Ghost-Lauf die neue Freigabe und den fehlenden Zieleintrag prüfen. Beim Duell die Startzeit beider Konten vergleichen. Kein Sprung im Replay und keine Wertung allein aus verspäteten Messpunkten. Auch eine Displaysperre und die Rückkehr nach einer bereits bestätigten Zielzeit prüfen. Geräteabnahme offen.

## Streckentraining nach dem App-Wechsel

1. Im [Standorttest](../tests/courseLocation.test.mjs) den angeforderten Fix erst nach der simulierten App-Pause liefern. Die Rückkehr der Seite und der App in beiden Reihenfolgen prüfen. Auch ein inzwischen neu geöffnetes Verzeichnis darf erst nach beiden Ereignissen und einem weiteren Tipp auf „Nähe“ GPS anfordern.
2. In [der Browserprüfung](../scripts/qa-route-training.mjs) für eine private Strecke den Lauf beginnen. Das Pausieren eines Audioelements darf den Lauf nicht beenden. Bei der App-Pause muss die GPS-Beobachtung sofort enden. Die ursprüngliche Reservierung genau einmal freigeben. Ein verspäteter Zielpunkt darf keine Zeit erzeugen. Auch bei einer einzelnen Rückkehrmeldung die Sicherheitsbestätigung zurücksetzen.
3. Im isolierten Test mit einer geteilten Strecke das Ziel in 12 Sekunden erreichen, ohne die Zeit zu speichern. Während der neuen Prüfung müssen Name, Weg und Ergebnis verborgen bleiben. Bei identischer Version die Zielzeit wieder anzeigen, ohne GPS oder Reservierung zu erneuern. Bei umgekehrter Punktfolge trotz gleicher Länge das Ergebnis und die Strecke verborgen halten.
4. Auf dem iPhone den Wechsel vor der ersten Antwort, während der GPS-Suche, im Lauf und nach dem Zieleinlauf prüfen. Auf einem zweiten Gerät den Zugriff während der Pause entziehen. Den ersten sichtbaren Zustand nach dem Entsperren, die GPS-Anzeige des Systems und die vorherige Zeit prüfen. Ein Neustart des Prozesses stellt ungespeicherte Zielzeiten nicht wieder her.

## Freigabe nach der Rückkehr

1. Capacitor 8.6.2 meldet den Hintergrund und die Rückkehr einer geladenen Szene über `pause` und `resume` am Dokument. Diese Ereignisse können unabhängig von `pagehide`, `pageshow` und der sichtbaren Verbindung eintreffen. In [der Browserprüfung](../scripts/qa-account-duel.mjs) bleibt beim Pausieren eines Audioelements das gemeinsame 60-m-Replay bestehen. Die simulierte App-Pause muss dagegen das Vollbild und die fremde Spur noch während des Ereignisses entfernen.
2. Beide Reihenfolgen mit [Replay](../tests/duelReplayView.test.mjs), [Revanche](../tests/duelRematch.test.mjs) und [Termin](../tests/contactRefresh.test.mjs) prüfen. Solange eine der beiden Unterbrechungen anhält, dürfen weder ein sichtbares Fenster noch eine neue Verbindung die Gegenspur zurückholen. Die Revanche wartet zusätzlich auf die laufende Anmeldeprüfung. Die private Terminansicht verwirft ausstehende Antworten.
3. Auch eine einzelne Rückkehrmeldung muss die alte Gegenspur einschließlich Look und einen verspäteten Abruf verwerfen. Nach neuer Bestätigung die eigene Stelle im Replay kontrollieren. Die [Wiedergabe](../tests/replayClock.test.mjs) bleibt angehalten. Nach einem Prüffehler darf erst „Erneut prüfen“ wieder Daten anfordern.
4. Am Gerät zusätzlich mit einem zweiten Testkonto während des App-Wechsels widerrufen oder den Kontakt blockieren. Nach Entsperrung den ersten sichtbaren Frame, den Fokus, die eigene Zielzeit, beide Profile und den Zugang zur Revanche kontrollieren. Keine echten Konten oder GPS-Daten in die Browserprüfung übernehmen.

## Sichtschutz beim App-Wechsel

1. Mit Swift und Python `python3 native/ios-preview/tests/test_verify_ios_assets.py` ausführen. Die Prüfung verwendet die [installierten Szenenmethoden](../native/ios-preview/RunnitSessionVault.swift) und [synthetische Fenster](../native/ios-preview/tests/snapshotWindows.swift). Fremde Szenen dürfen den Schutz weder setzen noch aufheben. Bei zwei Hintergrundmeldungen muss eine einzige Abdeckung vor dem zuletzt erschienenen Dialog liegen. Nach der Aktivierung müssen beide ursprünglichen Ansichten erhalten sein.
2. Im signierten Build ein Testprofil, eine private Karte und das gemeinsame Replay nacheinander öffnen. Aus jeder Ansicht in die iOS-App-Übersicht wechseln. Erwartet wird eine dunkelblaue Fläche mit RUNNIT. Auf dem iPad auch nach einer Größenänderung und im Querformat auf sichtbare Ränder achten. Keine persönlichen Daten als Nachweis speichern.
3. Nach einem kurzen Wechsel ins Kontrollzentrum, einem Systemdialog und dem Entsperren prüfen, ob der Sichtschutz verschwindet. Navigation, Zeitkarte und VoiceOver müssen wieder erreichbar sein. Den Teilen-Dialog abbrechen und die ursprüngliche Ansicht kontrollieren. Die Abdeckung erstellt selbst kein Bildschirmfoto und verhindert keine manuellen Screenshots.
4. Im gemeinsamen Replay während des App-Wechsels am zweiten Gerät die Freigabe widerrufen. Auf dem ersten Gerät nach der Rückkehr dürfen Spur und Profil-Look des Rivalen nicht erneut erscheinen. Die eigene Zielzeit muss erhalten bleiben. Die Sichtprüfung und die erneute Serverprüfung getrennt protokollieren.

## Drei Distanzen nach dem Widerruf

1. In der bestehenden isolierten SQL-Prüfung ergänzt [test-sprint-http.sh](../scripts/test-sprint-http.sh) vor dem HTTP-Zugriff zwei abgeschlossene Duelle über das vorhandene [SQL-Szenario](../db/release-candidates/test_sprint_mixed_finishes.sql). Beim 50-m-Lauf startet die ältere App als Gastgeber, beim 100-m-Lauf als Herausforderer. Der ursprüngliche Testbestand bleibt für den Vergleich erhalten.
2. Beide Testkonten lesen die Ergebnisse über PostgREST. Über 50 m gewinnt der Herausforderer mit 7,50 gegen 7,51 s, über 60 m der Gastgeber mit 9,001 gegen 9,002 s und über 100 m der Gastgeber mit 14,01 gegen 14,02 s. Gastzugriff und eine fehlende Sitzung dürfen keine Ergebnispaare liefern.
3. [Gemeinsames Replay](../scripts/qa-replay-http.mjs) mit und ohne Profil-Look vergleichen. Im letzten Abschnitt liegen über 50 m nur für den Gastgeber 1.885 ms vor und über 60 m nur für den Herausforderer 2.252 ms. Keine Abschnittswertung bei fehlender Beobachtung. Über 100 m müssen beide Seiten den Gastgeber mit 3.380 gegenüber 3.520 ms vorn sehen.
4. Nach dem Widerruf dürfen weder Laufspuren noch Sitzungskennzeichen übrig bleiben. Die acht Ergebniszeilen einschließlich der beiden archivierten Belege und beide Profile müssen unverändert sein. [Einzelabruf und Sammelabruf](../scripts/qa-duel-finish-http.mjs) müssen dieselben drei sichtbaren Duelle, persönlichen Bestzeiten sowie zwei Siege für den Gastgeber und einen für den Herausforderer ergeben. Den Sammelabruf in der App dafür nicht aktivieren.
5. Auf zwei iPhones zusätzlich während des Replays die App wechseln. Nach Widerruf und Neustart kontrollieren, dass die freigegebene Ansicht verschwindet und die eigenen Ergebnisse weiterhin stimmen. Die isolierte Probe verwendet synthetische Sitzungen und Laufspuren.

## Bestand vor dem Signieren

1. `node --test tests/testflightAvailability.test.mjs` mit simulierten Antworten ausführen. Die [Vorprüfung](ios-native-preview.md#bestand-vor-dem-upload) liest ausschließlich die iOS-Buildliste. Die Reihenfolge darf sich ändern. Eine höhere interne, abgelaufene oder noch verarbeitete Nummer muss im Vergleich erhalten bleiben.
2. Fehlende 951, eine fremde App, eine andere Plattform, zusätzliche Seiten und Änderungen zwischen den beiden Antworten müssen die Auswertung stoppen. Eine interne oder abgelaufene 951 darf keinen aktiven externen Zugang vortäuschen.
3. Vor dem echten Upload den aktuellen Apple-Bestand und laufende Uploads in der privaten Sitzung prüfen. Nach dem Upload die Gruppen, Einladungen und Installation gesondert nachweisen.

## Check-in auf kleinen Displays

1. Im [Browsertest](../scripts/qa-account-plans.mjs) den 60-m-Termin bei 320 × 568, 375 × 667, 390 × 844 und 440 × 956 Pixeln öffnen. Bei Standardschrift müssen „Ich bin vor Ort“ und „Zurück zum Termin“ ohne Scrollen erreichbar sein.
2. Nach einer unsicheren Ankunft und abgelehnter Prüfung müssen Zurückziehen, Prüfen und Rückkehr gleichzeitig erreichbar sein. Jedes Ziel misst mindestens 44 × 44 Pixel. Mindestens acht Pixel Abstand zur unteren Navigation lassen. Die Vorher- und Nachherbilder bei 320 und 390 Pixeln vergleichen.
3. Am iPhone sichere Bildschirmränder und größere Schrift mit langen Namen kontrollieren. Bei vergrößerten Inhalten müssen alle Aktionen durch Scrollen erreichbar bleiben.

## Revanche bis zum Countdown

1. Im [Ergebnisbildschirm](../tests/duelRematch.test.mjs) den Kontakt nach dem Verlassen ausblenden. Bei der Rückkehr dürfen Fokus, Netz und Sichtbarkeit die Anmeldeprüfung nicht überholen. Bei Abmeldung bleibt die Abfrage aus. Nach einer Sperre darf die bisherige Einladung nicht wieder erscheinen.
2. In der [isolierten HTTP-Probe](../scripts/qa-rival-inbox-http.mjs) nach der ersten Absage eine neue Einladung für dieselbe Zeit annehmen. Beide App-Clients melden sich einzeln an der Startlinie. Die erfolgreiche zweite Antwort verwerfen. Beide Teilnehmer müssen dieselbe Duell-ID durch Statusabfragen wiederfinden. Die Kalender sind leer. Kein Teilnehmer ist schon bereit.
3. Beide Bereitschaftsmeldungen einzeln senden. Erst die zweite setzt den Start auf zehn Sekunden nach der Serverentscheidung. Beide Konten müssen dieselbe Uhrzeit lesen. Im Countdown abbrechen und die Ablehnung beider alten Check-ins prüfen. Die [Datenbankkontrolle](../scripts/test-sprint-http.sh) erwartet genau ein abgebrochenes privates Duell ohne Standort, unveränderte Profile und alle vier bisherigen Ergebniszeilen.
4. Am echten Gerät Wiederaufnahme, Sichtbarkeit der Revanche, gemeinsame Startzeit und Freigabe des Rennplatzes nach dem Abbruch auf beiden Seiten nachprüfen. Die HTTP-Probe misst keine Sensordaten oder iPhone-Latenzen.

## Revanche mit Termin

1. Im [Browser mit simulierten Antworten](../scripts/qa-account-plans.mjs) nach der verlorenen 100-m-Zusage den Termin lesen und die Absage öffnen. Ansicht verlassen und bei Netz und Fokus zurückkehren. Die Bestätigung muss verschwinden. Nach der Anmeldeprüfung muss genau eine Abfrage denselben Termin anzeigen. Weder Zusage noch Absage darf erneut gesendet werden.
2. In der [isolierten HTTP-Probe](../scripts/qa-rival-inbox-http.mjs) nach dem 60-m-Duell zwei Zeiten anbieten. Nachricht und Angebot müssen im selben Eintrag stehen. Die Antwort auf die erfolgreiche Zusage des zweiten Termins verwerfen. Über die App beide Kalender neu lesen und Zeit, Strecke, Kennung und Revision vergleichen.
3. Die Ankunft des zweiten Testkontos direkt über die isolierte HTTP-Schnittstelle simulieren. Die App muss den Wartestatus lesen. Nach der Absage durch den Gastgeber muss der alte Check-in abgewiesen werden. Beide Kalender müssen leer sein. Die ungelesene Nachricht bleibt bis zur Sperre erhalten. Auf zwei echten Geräten separat prüfen.

## Posteingang nach einem Duell

1. Im [regulären Browseraufbau](../scripts/qa-account-inbox.mjs) bei 320 und 390 Pixeln vier Meldungen auf Home prüfen. Bei Netzverlust muss der Zähler verschwinden. Vor der Rückkehr darf auch bei Netz, Sichtbarkeit und Fokus keine Abfrage erfolgen. Nach der Anmeldeprüfung genau eine neue Zusammenfassung erwarten. Die beiden ungelesenen Nachrichten erst nach sichtbarer Anzeige im Chat bestätigen.
2. In der [isolierten HTTP-Probe](../scripts/qa-rival-inbox-http.mjs) die regulären App-Funktionen mit den zwei Teilnehmern des wiederhergestellten 60-m-Duells aufrufen. Nur die netzisolierte Datenbank erhält ein fünfminütiges Meldefenster mit synthetischer Freigabe. Die Anmeldung und der Verlust einer erfolgreichen Sendeantwort sind simuliert. Über PostgREST die Anfrage annehmen, den Versand einmal nachlesen und Zusammenfassung und Liste getrennt vergleichen.
3. Gast, falsches Konto und inaktive Sitzung dürfen den Lesestand nicht ändern. Nach einer Antwort die Verbindung blockieren. Der alte Chat muss unzugänglich sein, Nachrichten und Lesestand müssen verschwinden. Beide Profile und alle vier Ergebniszeilen müssen identisch bleiben. Eine Prüfung mit realen iPhones und laufender Moderation steht aus.

## Duellergebnisse vor dem Upload

1. Die [lesende Abfrage](../db/release-candidates/duel_result_preflight.sql) prüft die einzige Signatur, Rückgabespalten, Funktionsinhalt, Eigentümer, Suchpfad und Rechte. Sie ruft keine Ergebnisse ab. Eine bestehende Ausführungsberechtigung für `service_role` ohne Weitergaberecht ist zulässig.
2. Nur in der [isolierten Wiederherstellungsprobe](../db/release-candidates/test_sprint_restored_upgrade.sql) die Ergebnisfunktion umbenennen, den Kontozugriff entziehen, Gastzugriff oder Weitergabe erlauben, den Ausführungskontext ändern, eine zweite Signatur hinzufügen und den Funktionsinhalt ändern. Jeweils als Gast eine leere Antwort prüfen und die einzelne Änderung zurückrollen. Anschließend und nach dem Neustart muss wieder `runnit/street-v8` erscheinen.
3. Bei der Vorbereitung, vor dem Upload und vor der Anmeldung im gehosteten Test die frühere Antwort `runnit/street-v5` ablehnen. Mit zwei angemeldeten Teilnehmern danach beide Zeiten im Ziel und nach dem erneuten Öffnen des Verlaufs prüfen. Die privaten Messwerte des Gegners dürfen dabei nicht erscheinen.

## Rückkehr zum ausgewählten Lauf

Im regulären Build bei 320 und 390 Pixeln eine 100-m-Zeit öffnen. In der simulierten Pause kommt eine neue Bestzeit hinzu. Netz und Fokus kehren zurück, während die Ansicht noch im Cache liegt. Vor der Rückkehr darf dadurch keine Verlaufsabfrage starten. Nach der Anmeldeprüfung genau einmal laden. Die Auswahl muss beim ursprünglichen Lauf bleiben und beim Schließen zur verschobenen Zeile zurückkehren. Bei einem Kontowechsel während der Pause ohne Benachrichtigung darf keine frühere Zeit erscheinen.

Für Duell und Zieleinlauf die regelmäßigen Abfragen während der Pause und der Anmeldeprüfung aussetzen. Die bestehende Warteschlange darf bei einer laufenden Anfrage nur eine Folgeabfrage starten. Auf dem iPhone zusätzlich Bildschirm sperren, App wechseln und Netz wiederherstellen. Einen Zielversuch niemals automatisch erneut senden.

## Ergebnisse den Teilnehmern zuordnen

Im [privaten Vergleich](fresh-database-rehearsal.md#runner-history-links-after-restore) jede vorhandene Zeit den Teilnehmern des jeweiligen Duells zuordnen. In der isolierten PostgreSQL-Probe eine Zeit auf ein drittes existierendes Testkonto übertragen. Dieser Fall, ein fehlender Duell- oder Kontoverweis und ein lediglich partieller eindeutiger Index müssen mit `RNHIS` stoppen. Die Zeit des Gastgebers bleibt gültig, wenn der Herausforderer und dessen Ergebnis fehlen. Nach jedem Versuch die Änderungen zurückrollen. Die echten Daten bleiben bis zur Freigabe der Sicherungsprobe ungeprüft.

## Rückkehr zur Streckenbestzeit

Im [Streckentest](../scripts/qa-route-training.mjs) das Replay der Bestzeit bei 320 und 390 Pixeln öffnen. Bei der 18-Sekunden-Aufzeichnung einen Zeitschritt vom Ziel zurückgehen. Bei 17.999 ms zeigen Regler und Anzeige „0:18,00 · vor dem Ziel“. Die Markierung bleibt bei 75 %. Erst bei 18.000 ms müssen die volle Distanz und „Ziel“ erscheinen. Nach einer Unterbrechung müssen Anmeldung und Zugriff auf die Streckenversion erneut bestätigt sein. Das Replay manuell öffnen, Zeichnung und fünf Sprungmarken vergleichen und ohne neue Ortung zur Hälfte springen.

Der [lokale Test](../tests/accountRouteHistory.test.mjs) prüft 100,2 m mit ungleichmäßigen Zeitabständen. Bei 25 % müssen Sprungmarke und Anzeige trotz gerundeter 4.194 ms dieselben 25,1 m nennen. Ein abgebrochener Folgeversuch darf die Bestzeit und die gespeicherten Messpunkte nicht ändern. Die Zeiten bleiben auf die laufende Anmeldung begrenzt.

## Replay im Hochformat

Im regulären 60-m-Kontolauf von `qa-account-duel.mjs` mit `STREET_QA_ACCOUNT_REPLAY_KIT=1` die Profil-Runner bei 320 × 568 und 390 × 844 prüfen. Im großen Replay auf halber Strecke pausieren und nacheinander 2×, 5×, 0,5×, 0,25× und 1× wählen. Position und Breite des Zeitreglers sowie die Laufzeit dürfen sich dabei nicht ändern.

Die Automatik misst die erreichbaren Flächen im Solo- und Duell-Replay. Start und Ziel brauchen jeweils mindestens 50 × 48 CSS-Pixel, der Zeitregler 88 Pixel Breite. Die Abschnittszeiten müssen bei Standardschrift mindestens 14 Pixel groß sein und in ihre Spalten passen. Die Aufnahme `duel-expanded-zak-320.webp` mit der großen Ansicht vergleichen. Auf einem echten iPhone mit größerer Schrift und VoiceOver nachprüfen.

## Kontobindung der Sitzung

Nur in der isolierten Probe von `test_sprint_restore.sh` getrennt den Kontoverweis und die Sitzungskennung gegen die des zweiten Testkontos tauschen. Auch eine ungültige Kennung und eine fehlende Kennung bei unbekanntem Widerrufsstatus müssen jeweils mit `RNAUT` stoppen. Widerrufene Altzeilen ohne Kontoverweis und historische Zeilen ohne Sitzung bleiben im Vergleich enthalten. Vor und nach der simulierten Erneuerung die Zuordnung beider Konten kontrollieren. Keine echten Anmeldedaten ausgeben.

## Aktive Builds beim TestFlight-Wechsel

1. Mit `node tests/testflightAvailability.test.mjs` die gemeinsame Verfügbarkeit von 951 und 1.1 mit simulierten Apple-Antworten prüfen. Einen weiteren inaktiven Build derselben Version zulassen.
2. Eine dritte aktive Beta vor der ersten Abfrage und separat während der Gruppenprüfung einblenden. Beide Fälle müssen scheitern. Im ersten Fall darf keine Einladung abgefragt werden. Die Prüfung muss auch bei einer fehlenden 951 in der Gesamtliste, einer abweichenden Ablaufzeit, unbekanntem Status oder einer weiteren Seite stoppen.
3. [Realen Wechsel](ios-native-preview.md#gemeinsame-testgruppen-während-des-updates) erst nach signiertem Upload prüfen. Das Update ohne Löschen auf dem iPhone und den Kontenerhalt separat nachweisen. Erst nach erfolgtem Wechsel auf einen einzigen externen Build prüfen. Die Skripte ändern die Verteilung nicht.

## GPS-Ausfall vor dem Streckenstart

1. Im [Streckentest](../scripts/qa-route-training.mjs) bei laufender Einzelabfrage einen Ausfall der Standortüberwachung vor Start A melden. Ohne Bewegung muss im nächsten Zwei-Sekunden-Intervall ein neuer Abruf möglich sein.
2. Einen Punkt aus der Zukunft, einen Punkt vom Zeitpunkt des Ausfalls und die alte Antwort mit aktuellem Zeitstempel zustellen. Es darf weder ein Start noch ein dritter Abruf erfolgen. Erst die Antwort der zweiten Abfrage bei A startet den Lauf. Bei erneutem Signalverlust muss der Lauf stoppen und genau eine Reservierung freigeben.
3. Separat nach dem Ausfall über die laufende Standortüberwachung starten. Eine verspätete Ablehnung der ersten Abfrage nach deren Zeitlimit muss das Training weiterhin stoppen. Nach einem Neustart des Trainings dürfen alte Antworten den neuen Versuch nicht beeinflussen.
4. Auf dem iPhone bei sicherem Stand im Freien einen kurzen GPS-Ausfall vor dem Start und den Entzug der Standortberechtigung getrennt prüfen. Keine echten Koordinaten protokollieren.

## Kontenerhalt nach der Umstellung

1. Nur im [isolierten Datenbanktest](../db/release-candidates/test_sprint_restore.sh) alle zehn fehlerhaften Verknüpfungen einzeln ablehnen. Bei unveränderter Zeilenzahl je eine Ghost-Zeit, archivierte Zeit, Stadt und Antragszeit ändern. Jede Änderung muss im Vergleich auffallen. Nach dem Zurückrollen muss der ursprüngliche Wert wieder vorliegen.
2. [Beide Anmeldungen](../db/release-candidates/test_sprint_profile_rows.sql) prüfen. Nur Konto A sieht seine Region und archivierte Zeit. Nur Konto B sieht seine Löschanfrage. Beide sehen den Ghost-Eintrag ohne Nutzer-ID und Koordinaten. Mit vertauschten Sitzungen bleiben alle vier Ansichten leer.
3. Im [zweiten lokalen Datenbankprozess](../db/release-candidates/test_sprint_cluster_restore.sh) 13 Tabellen über den Neustart vergleichen. Nur während des Austauschs der synthetischen Auth-Daten die eine geänderte Tabelle ausnehmen. Danach erneut alle 13 und den Zugriff beider Konten prüfen. Die echte Wiederherstellung separat abnehmen.

## Rückkehr zum gespeicherten Duell

1. Im [Wiederherstellungstest](../tests/duelRecoveryQueue.test.mjs) für beide Rollen bei 50, 60 und 100 m zuerst die gespeicherte ID prüfen. Eine falsche ID, zwei fremde Teilnehmer oder ein Fehler dürfen kein Duell übernehmen. Bei leerem Ergebnis die Liste abrufen und die alte ID nochmals prüfen, bevor eine andere bestätigte Paarung Vorrang erhält.
2. Im [Zwei-Konten-Test](../scripts/qa-account-map.mjs) die App-Ansicht des bereits bereiten Gastgebers vollständig entladen. Die Karte ohne Distanzvorgabe und ohne erneutes Setzen der Anmeldedaten laden. Die Duellliste ist für den Gastgeber nicht erreichbar. Die erste Statusabfrage muss die gespeicherte ID verwenden. Gegner, 60 m, „1 / 2 bereit“ und die gesperrte Taste kontrollieren. Danach den Gast einmal bereit melden und den gemeinsamen Start prüfen.
3. Im [Realtime-Test](../scripts/qa-account-realtime.mjs) den Speicher für eine Zielzeit sperren und eine andere Duell-ID hinterlegen. Nach dem Entsperren die zurückgestellte Uhr prüfen. Beide Listenabfragen müssen stattfinden. Bis zur Uhrkorrektur darf keine Einzelabfrage die andere ID übernehmen. Danach die ursprüngliche Zielzeit bestätigen.
4. Auf zwei freigegebenen iPhones je einmal als Gastgeber und als Gast nach bestätigter Bereitschaft die App beenden und neu öffnen. Mit der bestehenden Anmeldung die Karte aufrufen. Netz wechseln, Uhrzeit und angezeigten Gegner vergleichen. Den zweiten Läufer erst dann bereit melden. Ohne erneuten Schreibversuch genau einen gemeinsamen Start nachweisen. Beim verpassten Start darf kein Lauf nachträglich beginnen.

## Wechsel von der Karte ins Rennmenü

1. Im [Test zur Anmeldung](../tests/duelReadyRequestScope.test.mjs) für 50, 60 und 100 m die Karte während der Anmeldeprüfung, nach dem Versand und vor der Antwort schließen. Keine verspätete Antwort darf in der alten Ansicht starten. Eine neue Anmeldung desselben Kontos darf die Sperre nicht erben.
2. Im [Zwei-Konten-Test](../scripts/qa-account-map.mjs) vor der ersten Antwort des Servers über „Zur Karte“ ins Menü „Rennen“ und wieder zur Karte wechseln. Das 60-m-Duell muss den richtigen Gegner und eine gesperrte Bereitschaftstaste zeigen. Nach Verlust der Antwort während der Statusprüfung denselben Weg wiederholen. Erst nach negativer Einzelabfrage erneut bereit melden und den gemeinsamen Start prüfen.
3. Auf zwei iPhones zusätzlich während der Rückkehr das Netz wechseln. Nach kompletter Beendigung der App die Wiederherstellung aus dem Serverstatus separat prüfen. Die lokale Sperre gilt nur für die laufende Anmeldung im Speicher.
4. Leere und fehlgeschlagene Rennsuche bei 320 × 568, 390 × 844 und 844 × 390 prüfen. Nur bei Bedarf scrollen. Vor und nach der Aufnahme müssen Zustand, Position, Größe und Erreichbarkeit der Taste übereinstimmen.

## Verlorene Bereitschaftsantwort

1. Im [Eingabetest](../tests/duelReadyRequestScope.test.mjs) und im [Test der erneuten Abfrage](../tests/duelRecoveryQueue.test.mjs) beide Rollen über 50, 60 und 100 m prüfen. Ein früherer Abruf, fehlende Angaben, fremde Teilnehmer oder eine andere Distanz dürfen keinen neuen Versuch freigeben.
2. Im [Browserlauf](../scripts/qa-account-map.mjs) nach dem Beitritt vor der Erstellungsantwort die erste Bereitschaft des Gastgebers ohne Speicherung scheitern lassen. Während der Statusprüfung muss „Status wird geprüft“ gesperrt sein. Nach einer neuen negativen Antwort „Noch nicht bereit. Bitte erneut tippen.“ und die aktive Taste bei 320 und 390 Pixel Breite prüfen. Beide Ansichten stehen in der Bildübersicht „duel-ready“.
3. Den Gastgeber erneut bereit melden. Erst bei „1 / 2 bereit“ den Gast bestätigen. Beim Gast nur die Antwort verlieren. Auf beiden Seiten dieselbe Startzeit aus der Abfrage des Duells und den Übergang vom Countdown zum Lauf prüfen. Zwei bewusste Versuche beim Gastgeber, eine Anfrage beim Gast. Keine automatische Wiederholung.
4. Mit freigegebenen Konten auf zwei iPhones die Verbindung während der Eingabe unterbrechen. Nach Rückkehr Serverstatus, Bedienbarkeit, Startsignal und Wertung kontrollieren. Die Rollen tauschen. Der Browsertest misst keine Startabweichung echter Geräte.

## Beitritt vor der Erstellungsantwort

1. Im [Dialogtest](../tests/hostCreationConfirmation.test.mjs) für 50, 60 und 100 m den Entwurf, ein offenes Duell, die Lobby, den Countdown, den Lauf und das Ergebnis jeweils mit und ohne ausstehende Antwort prüfen. Ein bestätigtes Paar oder Ergebnis muss den Dialog schließen. Die laufende Anfrage behält ihre Sperre.
2. Im [Browserlauf](../scripts/qa-account-map.mjs) mit zwei getrennten Konten das Anlegen über 60 m beantworten, nachdem die zweite Person beigetreten ist und die Lobby beim Gastgeber sichtbar wurde. Bei beiden müssen Duell-ID und Distanz übereinstimmen, die Gegenseite erkennbar und die Bereitschaft noch unbestätigt sein. Genau einmal erstellen und einmal beitreten.
3. Vor der verspäteten Antwort beim Gastgeber die Erreichbarkeit von „Ich bin ready“ ohne tatsächliches Auslösen prüfen. Danach bei 320 und 390 Pixel Breite für beide Konten die mindestens 44 Pixel hohe Taste und „0 / 2 bereit“ kontrollieren. Die Ansichten in der [Designübersicht](../scripts/qa-street-sheets.mjs) unter „duel-pair“ vergleichen.
4. Auf zwei iPhones mit freigegebenen Testkonten den Empfang beim Gastgeber während der Erstellung unterbrechen. Auf dem zweiten Gerät dem angebotenen Duell beitreten. Nach Wiederverbindung auf beiden Geräten Gegner, Distanz, „0 / 2 bereit“ und Bedienbarkeit prüfen. Anschließend nacheinander bereit melden und den gemeinsamen Start prüfen.

## Bildschirmaufnahme im Crew-Chat

Im [isolierten Chat-Test](../scripts/qa-account-crew-chat.mjs) vor jeder Aufnahme das sichtbare Ziel, das Bildschirmformat und den Schutz der Testnachrichten prüfen. Nach einem Entzug oder einer Meldung müssen auch Texte und Entwürfe verschwunden bleiben. Bei einer Zeitüberschreitung der Aufnahme einmal nach erneuter Prüfung das Bild wiederholen. Keine Aktion erneut auslösen. Bei einem zweiten Timeout oder einem Prüffehler abbrechen.

## Fehlende Bestätigung nach dem Erstellen

1. Im [Dialogtest](../tests/hostCreationConfirmation.test.mjs) für 50, 60 und 100 m Fehler vor und nach dem Versand unterscheiden. Bei fehlender Bestätigung nach dem Versand muss der Dialog zur Prüfung führen. Bei abgewiesener Berechtigung und bereits vorhandenem Duell bleibt die jeweilige Meldung erhalten.
2. Im [Browserlauf](../scripts/qa-account-map.mjs) das 100-m-Duell im simulierten Dienst anlegen, die Antwort verlieren und die erste Abfrage eigener Rennen scheitern lassen. „Offene Rennen prüfen“ muss die Liste öffnen und das bestätigte Duell genau einmal mit „Absagen“ anzeigen. Nur eine Anfrage zum Erstellen zulassen.
3. Auf dem iPhone mit freigegebenem Testkonto unmittelbar nach dem Antippen das Netz wechseln. Nach Rückkehr zuerst den Rennstatus prüfen. Den Versuch mit einem zweiten iPhone wiederholen, das während der Unterbrechung beitritt. Dann die gemeinsame Lobby und die Duell-ID auf beiden Geräten vergleichen. Kein zweites Duell und keine doppelte Wertung.

## Vorübergehend gesperrte Duell-ID

1. Im [Kontotest](../tests/pendingDuelFinishUpgrade.test.mjs) nur den Zugriff auf die aktive Duell-ID sperren. Beim Neustart und während der Statusabfrage darf kein anderes Duell die bisherige Auswahl ersetzen. Eine vollständig lesbare lokale Zeit hat weiter Vorrang. Ein anderes Konto bleibt unabhängig.
2. Im [Browserlauf](../scripts/qa-account-map.mjs) bei zwei leeren Zielzeitspeichern nach dem Antippen von „Beitreten“ nur die bisherige Duell-ID unlesbar machen. Die Liste zeigt „Erst Speicher prüfen“. Beim Antippen von „Speicher erneut prüfen“ entsperren. Die App muss das bisherige Duell abfragen und die ID unverändert lassen. Kein automatischer Beitritt. Anschließend die separate 100-m-Zeit prüfen.
3. Auf dem iPhone mit Testkonto und ausstehender Duellbestätigung das Gerät sperren und die App erneut öffnen. Die tatsächliche Verfügbarkeit der lokalen Daten protokollieren. Das Sperren des Displays allein belegt keinen Lesefehler. Nach dem Entsperren Konto und bisherigen Rennstatus auf beiden Geräten vergleichen.

## Zielzeit während des Beitritts

1. Im [lokalen Test](../tests/pendingDuelFinishUpgrade.test.mjs) für 50, 60 und 100 m jeweils eine offene Zielzeit, eine zurückgestellte Uhr und einen gesperrten Speicher simulieren. Den Wechsel während der Anmeldeprüfung, während der Zusage und vor einer verlorenen Antwort auslösen. Vor Versand darf kein Beitritt erfolgen. Nach Versand darf der eine Beitritt nicht wiederholt werden. Die App muss die ursprüngliche Zeit unverändert lassen und die ausstehende Prüfung anstoßen.
2. Im [Browserlauf](../scripts/qa-account-map.mjs) nach Aktivierung von 60 m den Beitritt antippen und vor Abschluss der Anmeldung eine 100-m-Zeit in den Speicher des Testkontos legen. Nur den genauen Status des 100-m-Duells lesen. Der Beitrittsknopf muss „Erst Zielzeit prüfen“ weichen. Keine Zielzeit senden und keinen neuen Lauf starten.
3. Mit zwei iPhones und einem freigegebenen Testkonto nach einer Netzunterbrechung eine verspätete Bestätigung prüfen. Zuerst das frühere Ergebnis auflösen, anschließend ein inzwischen serverseitig bestätigtes Duell aus der Statusabfrage übernehmen. Bei unklarer Antwort den Beitritt nicht wiederholen. Keine echten Zeiten verwenden.

## Kontoprüfung vor dem Trainingsstart

Die Fehleranzeige muss den erreichten Zustand wiedergeben. Bei Zeitüberschreitung der Kontoabfrage oder abgelehnter Reservierung „Nicht gestartet“ erwarten. Nach einem Start bei A müssen Abbruch, Signalverlust oder entzogener Trainingsplatz „Lauf gestoppt“ anzeigen. Bei fehlender Trainingsschnittstelle bleibt es bei „Nur Vorschau“.

1. Im [SDK-Test](../tests/accountAuthTransport.test.mjs) den Beginn oder den Rest einer Kontoantwort zurückhalten. Nach zehn Sekunden muss die nächste Sitzungsabfrage durchlaufen. Eine spätere Ablehnung darf die Anmeldung nicht löschen. Auch bei einer erneuten Anmeldung desselben Kontos oder nach einer Erneuerung prüfen. Die Ablehnung der aktuellen Sitzung muss weiterhin abmelden.
2. Im [Streckentest](../scripts/qa-route-training.mjs) nach der Sicherheitsbestätigung die erste Kontoabfrage blockieren. Bei Zeitüberschreitung bleiben GPS und Trainingsreservierung aus. Erst mit erneuter Bestätigung und Start darf die App einen Platz belegen. Die verspätete Ablehnung des ersten Versuchs während der GPS-Suche darf den zweiten Versuch nicht beenden. Nach Abbruch genau eine Freigabe und keinen automatischen Neustart erwarten.
3. Auf dem iPhone mit einem zugelassenen Testkonto während der Startprüfung das Netz wechseln. Nach erneuter Verbindung Profil, Laufzeiten und Start prüfen. Den Versuch abbrechen und denselben Ablauf nach neuer Anmeldung wiederholen. Keine Schlüssel oder Standortdaten aufzeichnen. Die zehn Sekunden gelten nur für die einzelne Kontoabfrage. Weitere Prüfungen und eine pausierte App können die Gesamtzeit verlängern.

## Fehlende Bestätigung für Strecken

1. Im [privaten Streckentest](../scripts/qa-route-storage-retry.mjs) die Antwort auf „Endgültig löschen“ zurückhalten und dann ablehnen. Währenddessen und nach der Ablehnung dürfen Name, Karte, Bearbeiten, Training und Löschbestätigung nicht mehr erscheinen. „Strecke erneut prüfen“ darf nur die Version abrufen. Ist sie vorhanden, müssen beide Löschschritte wieder erforderlich sein.
2. Im zweiten Versuch die Testversion serverseitig entfernen, die Antwort aber durch HTTP 502 ersetzen. Erst nach manueller Prüfung darf „Strecke nicht verfügbar“ erscheinen. Das ist keine Löschquittung. Die App darf weder die Löschung wiederholen noch deshalb den lokalen Trainingsverlauf entfernen.
3. Der [reguläre Trainingslauf](../scripts/qa-route-training.mjs) startet zusätzlich die [isolierte Prüfung mit zwei Konten](../scripts/qa-shared-courses.mjs) in 320, 390 und 440 Pixel Breite. Bei 320 Pixeln gehen die Bestätigungen für Freigabe, Meldung und Widerruf verloren. Nach der Meldung nur den Zugriff neu prüfen. Bei 440 Pixeln die Freigabe während der Reservierung zurückziehen. Ohne gültigen Zugriff darf kein GPS starten. Genau diese Reservierung muss wieder frei werden.
4. Auf dem iPhone eine entbehrliche private Teststrecke verwenden. Während des Löschens die Verbindung wechseln. Nach Rückkehr prüfen, ob der Stand neu geladen wird. Keine echten privaten Laufwege für diese Prüfung teilen.

## Verzögerte Anmeldung nach dem Update

1. Im [SDK-Test](../tests/authSnapshotOrdering.test.mjs) die Sitzung aus Build 951 im Hintergrund ablaufen lassen. Einmal die ganze Antwort, einmal nur den restlichen Inhalt der Antwort zurückhalten. Nach acht Sekunden endet der einzelne Versuch. Der Schlüsselbund bleibt erhalten. Bei der nächsten Rückkehr muss die Erneuerung derselben Sitzung möglich sein. Eine verspätete Ablehnung darf den neuen Stand nicht löschen.
2. Im [Transporttest](../tests/accountAuthTransport.test.mjs) die Schlüsselbundabfrage vor und nach dem Versand verzögern. Nach Fristablauf keine verspätete Anfrage und keine Sperrzeit aus einer veralteten Antwort übernehmen. Den Abbruch über ein Request-Objekt und über die Optionen testen.
3. Im [Browserlauf](../scripts/qa-ios-relogin.mjs) die erste Erneuerung ohne Antwort lassen. Nach der Zeitüberschreitung und zwei vorübergehenden HTTP-Fehlern dieselbe Anmeldung wiederherstellen. Danach die alte Ablehnung zustellen und Profil, 60-m-Zeit und erneuten Start prüfen. Eine aktuelle, eindeutige Ablehnung muss weiterhin abmelden.
4. Mit einem freigegebenen Testkonto auf einem iPhone während der Erneuerung das Netz wechseln. Nach der Rückkehr Profil, 60-m-Verlauf, lokalen Lauf und Einstellungen mit dem Ausgangsstand vergleichen. Die acht Sekunden gelten je Versuch. Automatische Wiederholungen und eine pausierte App können die Wartezeit verlängern.

## Trainingsplatz und Sitzungswechsel

1. Im [App-Test](../tests/routeTrainingSlot.test.mjs) Anmeldung vor der Duellabfrage, während einer Reservierung und bei Verlängerung ablaufen lassen. Ohne bestätigte Anmeldung darf kein neuer Platz entstehen. Bei unklarer Antwort die ursprüngliche Reservierung einmal freigeben. Standortbeobachtungen nach Abbruch verwerfen.
2. Erneuert sich der Zugang derselben Sitzung vor Bestätigung des Platzes, für die spätere Freigabe den zuletzt geprüften Zugang verwenden. Eine andere Sitzung desselben Kontos darf die Freigabe nicht übernehmen. Beim Abbruch keine neue Anmeldung anfordern.
3. Am Ende des [isolierten HTTP-Tests](../scripts/qa-route-slot-http.mjs) die erste erfolgreiche Antwort auf die Reservierung verwerfen. Nach der Freigabe mit einem neuen Versuch starten. Die verspätete alte Freigabe muss abgewiesen werden. Ein 60-m-Duell muss während des Trainings abgewiesen werden und nach dessen Ende gelingen. Mit offenem Duell darf der Server keinen neuen Trainingsplatz anbieten. Die Testdatenbank wird anschließend verworfen.
4. Auf zwei iPhones nach einer Netzunterbrechung denselben Ablauf mit einem freigegebenen Testkonto prüfen. Bei ganz ausgefallener Verbindung kann die Freigabe ausbleiben. In diesem Fall bis zum Ablauf der serverseitigen Reservierung warten. Keine Übernahme eines unterbrochenen Laufs durch eine neue Anmeldung.

## Gemeinsamer Startschutz

1. Im [isolierten 951-Test](../db/release-candidates/test_sprint_restored_upgrade.sql) als `anon` die Kennung `runnit/street-v8` prüfen. Alle 16 öffentlichen Funktionen bleiben vorhanden. Jeweils nur einen Fehler simulieren und sofort zurückrollen.
2. Tabelle oder Ablaufspalte umbenennen, Leserecht auf die Bindung vergeben oder RLS abschalten. In jedem Fall muss die Kennung ausbleiben. Dasselbe gilt bei entzogenem Ausführungsrecht, falscher Volatilität der Sperrfunktion, fehlender Zulassungsbedingung oder veralteter Implementierung von `can_enter_duel`. Nach Rücknahme und Neustart die Kennung erneut prüfen.
3. Im simulierten Upload vor dem Build und nach der Signierung sowie im Anmeldetest vor der Passwortübermittlung die frühere Kennung ablehnen. Bei einer Abweichung keine neue Sitzung anlegen.
4. Nach freigegebener Umstellung auf zwei iPhones mit demselben Testkonto Training und 1v1 gleichzeitig starten. Nur eine Reservierung darf gelingen. Nach Freigabe den anderen Start erneut versuchen. Geräteprüfung offen.

## Streckenfreigaben im iOS-Paket

1. Im [Offline-Kontentest](../scripts/qa-device-web.mjs) mit deaktivierter Freigabe den erzeugten JavaScript-Bestand prüfen. Privates Speichern, Löschen und Trainingsreservierung bleiben im Paket. Die Schnittstelle zum Teilen und die Bedienelemente für Kopieren und Melden dürfen nicht enthalten sein. Der Text „Community-Strecken“ allein stammt auch aus der gemeinsamen Listenansicht.
2. [Paketprüfung](../tests/nativePreviewBackend.test.mjs) mit einer veralteten JavaScript-Datei ausführen. Vorbereitung und Upload-Prüfung müssen sie ablehnen. Beim Upload darf zuvor keine Serveranfrage stattfinden. Für synthetische Tests mit aktivierter Funktion muss der Code weiterhin verfügbar sein.
3. Der [isolierte PostgREST-Test](../scripts/qa-course-http.mjs) verwendet zwei Testkonten. Nach verlorener Antwort auf Freigabe und Widerruf nur die eigenen Freigaben abfragen. Nach einer Meldung muss auch ein neuer Code für dieselbe Version für das meldende Konto gesperrt bleiben. Das andere Konto muss die erneut freigegebene Version weiterhin lesen können. Der Test unterscheidet eine bestätigte Ablehnung von einem Netzfehler.
4. Vor einer Öffnung für echte Konten bleiben Datenschutz, Meldebearbeitung, Lasttests und Abnahme mit zwei iPhones zu klären. Der Test führt keine gehosteten Änderungen aus.

## Streckendetails nach Netzverlust

1. Im Testkonto eine private Strecke öffnen, „Version löschen“ antippen und vor der endgültigen Bestätigung die Verbindung trennen. Den letzten Schritt nicht bestätigen. Name, Karte, Verlauf, Bearbeiten und Löschbestätigung müssen verschwinden. „Meine Strecken“ muss erreichbar bleiben.
2. Verbindung wiederherstellen. Dieselbe Version muss nach einer neuen Zugriffsprüfung erscheinen. Die Löschbestätigung bleibt geschlossen. Bei schnellem Netzwechsel und nach Entsperren wiederholen. Keine erneute Speicherung, Löschung oder automatische Wiedergabe.
3. Nur mit freigeschalteter Testfunktion eine geteilte Strecke öffnen, „Strecke melden“ wählen und vor Bestätigung die Verbindung trennen. Während RUNNIT im Hintergrund ist, die Freigabe am zweiten Gerät zurückziehen. Bei Rückkehr muss die Ansicht „Strecke nicht verfügbar“ zeigen. Keine Meldung senden.

Der [Browsertest](../scripts/qa-route-storage-retry.mjs) simuliert Netz- und Zugriffswechsel. Er kontrolliert die Rückkehr zur Liste bei 320 und 390 Pixel Breite. Training und ungespeicherte Eingaben im Editor behalten ihre eigenen Regeln.

## Meine Strecken nach Netzverlust

1. Im Testkonto mit mehr als einer Seite privater Strecken einen lokalen Entwurf anlegen und unter „Meine Strecken“ suchen. „Ältere Strecken laden“ antippen und vor der Antwort die Verbindung trennen. Private Treffer und der Knopf für die nächste Seite müssen verschwinden. Der Suchtext bleibt. Der lokale Entwurf muss bei passendem Suchtext weiter erreichbar sein.
2. RUNNIT in den Hintergrund schicken. Auf dem zweiten Gerät die Liste des Testkontos ändern. Verbindung wiederherstellen und zur App zurückkehren. Erst beim Öffnen die erste Seite genau einmal neu lesen. Keine gespeicherte Strecke erneut schreiben. Eine verspätete Antwort der älteren Seite darf keinen entfernten Treffer ergänzen.
3. Während der Rückkehr aus einer Detailansicht abmelden und erneut mit demselben Konto anmelden. Die vorige Liste, der Suchtext und die lokalen Entwürfe des alten Logins dürfen nicht zurückkehren.

Der [Browsertest](../scripts/qa-route-storage-retry.mjs) hält die zweite Seite zurück und wechselt von 100 geladenen Versionen zu einer neuen Strecke. Er simuliert die Konten und die Verbindung. Die Prüfung mit zwei Geräten steht aus.

## Streckentraining bei Lesefehlern

1. Im Testkonto eine private Strecke auswählen. Bei der Startprüfung den Zugriff auf den Duellhinweis oder die gespeicherte 50- bzw. 60-m-Zeit sperren. Der Hinweis muss den Speicherzugriff nennen. Weder GPS noch die Reservierung des Trainingsplatzes dürfen starten.
2. Eine Zeit kurz vor der lokalen Geräteuhr simulieren, deren Zieleinlauf noch in der Zukunft liegt. Uhrzeitwarnung und „Zur Duellkarte“ erwarten. Die getrennte Prüfung mit einem Uhrsprung um fünf Stunden darf die gespeicherten Daten weder löschen noch neu schreiben. Nach Korrektur muss dieselbe Duell-ID wieder lesbar sein.
3. Ohne offene Zeit ein Streckentraining starten. Erst nach der Reservierung bei der GPS-Suche eine unlesbare 60-m-Zeit hinterlegen. Beim nächsten Standort die Ortung beenden und den Trainingsplatz genau einmal freigeben. Den Zugriff wieder erlauben und eine verspätete Zielposition liefern. Keine Wertung und kein automatischer Neustart. Die Sicherheitsbestätigung muss zurückgesetzt sein.

Der [Browserlauf](../scripts/qa-route-training.mjs) simuliert GPS, Speicher und Serverantworten. Beim iPhone-Test im selben Konto die Freigabe auch auf einem zweiten Gerät prüfen. Lesefehler und Sperrbildschirm können sich auf dem Gerät unterschiedlich verhalten.

## Privater Termin nach Netzverlust

1. Zwei Zeiten für ein privates 60-m-Duell eingeben. Die Verbindung unterbrechen, die Ansicht offen lassen. Offline dürfen weder Namen noch Termindaten oder Aktionen angezeigt werden. Nach Wiederverbindung bei weiterhin leerem Serverstand müssen die beiden Zeiten ohne Versand wieder erscheinen.
2. Einen bestätigten Termin öffnen und beim Eintritt in den Check-in die Statusantwort zurückhalten. Die Verbindung unterbrechen und den Termin im zweiten Testkonto absagen. Auf dem ersten Gerät die App wechseln. Die Verbindung vor der Rückkehr wiederherstellen.
3. Erst bei sichtbarer App den Termin genau einmal neu lesen. Die alte Statusantwort mit einer Lobby-ID verspätet freigeben. Kein automatischer Check-in, kein Ready, kein alter Termin, kein Lobby-Link und keine gespeicherte Duell-ID. Nach einem Kontowechsel dürfen auch keine privaten Entwürfe erscheinen.

Der [Browserlauf](../scripts/qa-account-plans.mjs) simuliert Netz- und App-Wechsel sowie den alten Serverstand. Die [Ereignistests](../tests/contactRefresh.test.mjs) prüfen auch eine Wiederverbindung im Hintergrund, Sitzungsende und das Schließen der Ansicht. Den echten Funkwechsel und Sperrbildschirm auf iPhones separat prüfen.

## Duell bei gesperrtem Gerätespeicher

Im anschließenden [Kartentest](../scripts/qa-account-map.mjs) die leere Liste und die Liste mit Ladefehler bei 390 × 844, 320 × 568 und 844 × 390 prüfen. Nach einem Zeitablauf beim Screenshot müssen dieselbe Ansicht und eine erreichbare Aktion vor dem zweiten Versuch erneut belegt sein. Eine falsche PNG-Größe, ein zweiter Zeitablauf oder eine verdeckte Aktion müssen den Test stoppen.

1. Im Testkonto eine offene 60-m-Zeit und den älteren Hinweis auf ein anderes Duell hinterlegen. Beim Neustart den Zugriff auf die Zielzeit unterbrechen. Trotz des Hinweises darf kein fremdes Duell geöffnet werden. „Speicher erneut prüfen“ muss erreichbar bleiben.
2. Den Zugriff bei zurückgestellter Geräteuhr wieder erlauben. Die Uhrzeitwarnung muss den Speicherhinweis ersetzen. Nach der Zeitkorrektur nur die ursprüngliche Duell-ID prüfen.
3. Ein 100-m-Angebot einblenden. Während der manuellen Prüfung der 60-m-Zeit den Zugriff erneut sperren. Die Zeit darf weder als gelöscht erscheinen noch einen Beitritt erlauben. Mit gesperrtem Speicher erneut prüfen, danach entsperren und wiederholen. Die lokal hinterlegte Messung muss unverändert sein.
4. [Automatischer Browserlauf](../scripts/qa-account-realtime.mjs) mit abgefangenen Anfragen und simuliertem Lesefehler. [Lokale Tests](../tests/pendingDuelFinishUpgrade.test.mjs) prüfen auch den Ausfall jeweils einer von zwei Speicherstellen. Auf dem iPhone separat mit einem echten App-Wechsel und Sperrbildschirm prüfen. Ob iOS dabei denselben Lesefehler erzeugt, ist offen.

## Private Zielzeit nach einem Verbindungsabbruch

1. Im Testkonto einen privaten 100-m-Solo-Lauf abschließen. Die Speicherantwort unterbrechen. Eine leere Antwort und eine um eine Millisekunde abweichende Zeit dürfen weder das Replay freigeben noch den Prüfbeleg löschen.
2. Bei laufender Statusabfrage die App wechseln und die Verbindung trennen. Frühe Netz- oder Fokusereignisse und eine verspätete passende Antwort dürfen keine Bestätigung auslösen. Nach der Rückkehr ohne Netz muss „Warte auf Verbindung …“ deaktiviert sein.
3. Die Verbindung wiederherstellen und die erste Abfrage erneut mit der abweichenden Zeit beantworten. Bei „Speicherstatus prüfen“ die exakte Messung liefern. Eine einzige Speicherung, die ursprüngliche Zeit, das Replay und die Entfernung des Prüfbelegs erwarten. Ein schneller zweiter Tipp darf keine andere Aktion auslösen.
4. Mit einem Ghost wiederholen. Während der offenen Prüfung ins zweite Testkonto wechseln. Die ausstehende Bestätigung darf dort nicht erscheinen. Erst im ursprünglichen Konto unter „Meine Rennen“ mit denselben Laufdaten bestätigen.

Der [Browserlauf](../scripts/qa-account-street.mjs) verwendet abgefangene Anfragen und eine simulierte 100-m-Messung. Die [Tests mit zurückgehaltenen Antworten](../tests/ghostSaveReconnect.test.mjs) prüfen auch das Beenden der Sitzung. Die Prüfung mit echtem Funkwechsel auf dem iPhone bleibt offen.

## Duell-Replay nach einer Unterbrechung

1. Auf zwei Testgeräten ein bestätigtes 60-m-Duell mit freigegebenen Profil-Looks öffnen. Auf dem schnelleren Gerät bis zum späteren Ziel des Gegenübers springen. Auf dem zweiten Gerät das Vollbild bei 5,25 s pausieren.
2. Auf dem ersten Gerät das Netz trennen und auf dem zweiten die App wechseln. Die fremde Spur und das Vollbild müssen sofort verschwinden. Auf dem ersten Gerät bleibt nur die eigene Zielzeit, auf dem zweiten die gewählte Position. Die Wiedergabe bleibt pausiert.
3. Die Verbindung wiederherstellen, dann zur App zurückkehren. Die fremde Bahn darf erst nach erneuter Bestätigung und frischem Abruf erscheinen. Bei zwischenzeitlichem Widerruf muss sie verschwunden bleiben.
4. Bei einer fehlgeschlagenen Statusprüfung die eigene Spur auf 3,60 s setzen. Das Netz trennen und wieder verbinden. Erst „Erneut prüfen“ darf den Vergleich neu laden. Die Position muss bei 3,60 s bleiben. Beim Kontowechsel darf das zweite Konto weder Spur noch Position übernehmen.

Der [Browserlauf mit zwei simulierten Konten](../scripts/qa-account-duel.mjs) prüft Netzverlust, Seitenwechsel, erneute Freigabe und manuelle Wiederaufnahme. Die eigene Zeit verbleibt nur im geöffneten Replay. Das präzisiert die frühere Regel aus V435 für die gemeinsame Abspielposition. Die Geräteabnahme mit Sperrbildschirm und Mobilfunkwechsel bleibt offen.

## Position im Rennverlauf

1. In „Meine Rennen“ die 100-m-Liste öffnen. „Beste Zeit der Liste“ wählen und unterhalb des Ergebnisses mehrere Einträge nach unten scrollen. Mit VoiceOver eine Zeile auswählen. Mindestens eine Minute warten. Die Uhr darf weder die Seite nach oben bewegen noch den Fokus zum Zurück-Knopf ziehen.
2. Den bereits geöffneten Lauf erneut antippen. Jetzt soll die App zum Ergebnis springen. Beim Schließen über „Zurück zum Verlauf“ soll der gewählte Eintrag wieder sichtbar und bedienbar sein.
3. Die Bestzeit erneut öffnen. In der Testumgebung beim Wiederverbinden eine schnellere Zeit laden. Das Ergebnis muss beim bisherigen Lauf bleiben. Beim Schließen muss der Fokus auf dessen Listenzeile zurückkehren, auch wenn neuere Läufe diese nach unten verschoben haben. Die Abkürzung oben zeigt die neue Bestzeit.
4. Bei geöffnetem Ergebnis ins zweite Testkonto wechseln. Die Auswahl und die Zeiten des ersten Kontos müssen verschwinden.

`scripts/qa-account-history.mjs` simuliert den Minutenwechsel, die erneute Verbindung und die Kontoübergabe. Bei 320 Pixeln kommen acht Läufe hinzu, bei 390 Pixeln einer. Die Geräteprüfung einschließlich VoiceOver bleibt offen.

## Letzter Schritt im Sprint-Replay

Im Solo-Replay für 50, 60 und 100 m den Zeitregler ans Ende setzen und eine Millisekunde zurückgehen. In der Browserprüfung dazu mit Fokus auf der Zeit die linke Pfeiltaste drücken. Bei einem normalen Sprinttempo liegt der Läufer noch wenige Millimeter vor dem Ziel. Die gerundete Zeit kann bereits mit der Zielzeit übereinstimmen. Bei 60 m muss dann „<60 m“ erscheinen und der zugängliche Wert „unter 60 m“ lauten. Der letzte Schritt am Distanzregler bleibt frei. Ein Tippen auf dessen rechtes Ende oder die Ende-Taste muss auf die genaue Zielzeit springen. Erst jetzt erscheinen „60,0 m“ und die letzte Zwischenzeit als aktiv.

Mit Ghost und 1v1 beide Bahnen getrennt prüfen. Während der zweite Läufer noch läuft, bleibt der erste im Ziel. Den Test nach Ende der Freigabe mit der eigenen Spur wiederholen. Auf dem iPhone die kompakte und große Ansicht per Berührung und VoiceOver prüfen. Die Wiedergabe darf keinen weiteren Lauf speichern. Automatisch mit `tests/sprintReplay.test.mjs` und dem Kontenablauf in `scripts/qa-account-duel.mjs` prüfen.

## Projektwahl vor der Wiederherstellungsprüfung

Auf dem geschützten Rechner mit Bash und Python 3 zuerst im geprüften Projektordner `bash scripts/verify-sprint-restore.sh --check-link` ausführen. Dafür werden weder Docker noch eine Anmeldung benötigt. Die Prüfung liest die vorhandene lokale Verknüpfung in `~/runnit-check/supabase/.temp/project-ref` und vergleicht sie mit dem Ziel des iOS-Builds in `scripts/synthetic-test-target.mjs`. Bei `STOP_PROJEKT` Projekt und Verknüpfung im Dashboard und in der CLI prüfen. Niemals den Inhalt der Datei zur Umgehung der Prüfung ändern.

`PROJEKT_OK` bestätigt ausschließlich die lokale Zuordnung. Kein Export, keine Schreibpause, keine Wiederherstellung und keine Serverfreigabe. Die [CLI-Prüfung](#v532) und [Diagnose](#v533) kontrollieren die Zuordnung unabhängig bei beiden Quellabfragen. Ein Wechsel während der Abfrage führt zum Abbruch. Die privaten libpq-Dienste sind ein eigener Zugangsweg. Deren Ziel wie bisher unabhängig bestätigen.

Mit `python3 -B scripts/test_sprint_restore.py` und den eingebauten Attrappen die falsche Projektwahl, die Umschaltung vor und nach der Inventur, einen unbekannten Prüfnamen und eine doppelte Spalte prüfen. Der Test darf weder echte Verbindungen verwenden noch Projektkennungen oder Inventarwerte ausgeben.

## Streckentraining und Entwurf nach einer Unterbrechung

Im [Streckentest](../scripts/qa-route-training.mjs) während der GPS-Messung die App verlassen. Den erneuten Abruf der privaten Strecke verzögern und eine verspätete Zielposition einspielen. Der GPS-Empfang muss stoppen und die App die Reservierung genau einmal freigeben. Bis zur Bestätigung weder den Weg anzeigen noch einen weiteren Start anbieten. Nach erfolgreicher Prüfung bleibt der Lauf abgebrochen. Die Sicherheitsbestätigung muss erneut angekreuzt werden. Vor dem nächsten Start die Version auf einem zweiten Testgerät entfernen. Bei der Rückkehr dürfen Name, Weg, Vorschau und Start nicht erscheinen.

Nach einem abgeschlossenen Training von 12,00 Sekunden den ersten Abruf nach der Rückkehr ablehnen. Erst nach „Erneut prüfen“ und erfolgreichem Abruf darf die bisherige Zielzeit erneut erscheinen. GPS und Reservierung bleiben aus. Im [Editor](../scripts/qa-route-storage-retry.mjs) vor dem Speichern die App wechseln. Name und gewählte Wegalternative müssen ohne weitere Wegsuche oder Schreibzugriff erhalten bleiben.

Die Simulation durch eine Prüfung mit zwei Testkonten auf echten Geräten ergänzen. Insbesondere die tatsächliche Freigabe am Server bei unterbrochenem Netz kontrollieren. Ein gesendeter Freigabeauftrag allein belegt diese Wirkung nicht. Keine echte Nutzerstrecke löschen.

## Private Strecke nach einer Unterbrechung

Im [Streckentest](../scripts/qa-route-training.mjs) eine private Strecke mit 18 Sekunden Trainingszeit und geöffnetem Replay ausblenden. Bei der Rückkehr die Antwort zur Strecke zurückhalten. Name, Karte, Zeit, Trainingsstart und Wiedergabe müssen bis zur erneuten Prüfung von Anmeldung und Version ausgeblendet bleiben. Nach Bestätigung bleibt die Zeit erhalten. Das Replay erst manuell bei null öffnen. Keine neue GPS-Abfrage oder Reservierung.

Während der Wiedergabe kurz die App wechseln. Bei inzwischen entfernter Version dürfen der alte Name, die Karte und das Replay nicht wieder erscheinen. Die gemerkte Zeit kann aus dem Sitzungsverlauf entfernt werden. Mit zwei Testgeräten und einem echten Netzwechsel wiederholen. Auch eine laufende Messung, einen offenen Entwurf und einen Kontowechsel getrennt prüfen. Keine echten Nutzerdaten für den Löschtest verwenden.

## Streckenliste nach dem letzten Training

Im [simulierten Verlauf](../scripts/qa-route-training.mjs) den Sprintabruf verzögern und scheitern lassen. Unter „Routen“ bei 320 × 568 und 390 × 844 Pixeln prüfen, dass „Erneut laden“, der erste gemerkte Lauf und „Alle Strecken“ vollständig über der Navigation liegen. Die Zeit bleibt beim erneuten Abruf erhalten.

Nur im Testkonto das letzte gemerkte Training einer nicht mehr verfügbaren Strecke löschen. Während die Sprintzeiten erneut laden, muss „Strecken öffnen“ bereits erreichbar sein. Nach dem Fehler dürfen weder die entfernte Zeit noch eine Aufforderung zum ersten Sprint erscheinen. Erst „Strecken öffnen“ darf nach erneuter Kontoprüfung die private Liste abrufen. Keine Positionsabfrage, Trainingsreservierung oder neue Sitzung. Mit echtem Netzwechsel und sicherem Bildschirmbereich auf dem iPhone wiederholen.

## Verknüpfungen der Laufhistorie

Beim [Vergleich der Sicherung](fresh-database-rehearsal.md#runner-history-links-after-restore) Quelle und isolierte Wiederherstellung getrennt prüfen. Auch nach dem Einschalten der Trigger können Verweise auf fehlende Profile oder Duelle bestehen bleiben. Bei `RNHIS` oder `STOP_LAUFVERLAUF` die Umstellung unterbrechen und die Ursache klären. Keine Konten oder Läufe zur Bereinigung löschen.

Nur im isolierten SQL-Test die neun Strukturfehler und sechs ungültigen Verweise einzeln einspielen. Jede Probe muss genau `RNHIS` liefern. Ein alter Ghost-Lauf mit zulässig leerer Profil-ID muss die Prüfung bestehen. Anschließend muss der Ausgangsbestand unverändert sein.

## Streckentraining bei verzögerten Sprintzeiten

Über `node --test tests/accountRouteHistory.test.mjs` die Reihenfolge der letzten abgeschlossenen Trainings prüfen. Eine ältere Strecke öffnen und einen weiteren Lauf abbrechen. Die Liste darf sich erst nach einem gemerkten Zieleinlauf umsortieren. Eine langsamere neue Zeit ändert die Bestzeit nicht. Bei 25 gespeicherten Streckenversionen bleibt die zuletzt aufgerufene Version vor Verdrängung geschützt.

Mit [simuliertem Sprintverlauf](../scripts/qa-route-training.mjs) während des Ladens „60 m“ wählen, den Abruf fehlschlagen lassen und über „Routen“ zum Streckentraining zurückkehren. Die Sprintliste darf keinen leeren Verlauf vortäuschen. Die Trainingszeit muss während der Störung und nach „Erneut laden“ gleich sein. Weder GPS noch die Abfrage privater Streckendaten dürfen dadurch starten. Filter und erneuten Abruf bei 320 und 390 Pixel Breite prüfen. Die Geräteprüfung bei echtem Netzwechsel bleibt offen.

## TestFlight beim Wechsel von 951

Mit `node tests/testflightAvailability.test.mjs` die [gemeinsamen Testgruppen](ios-native-preview.md#gemeinsame-testgruppen-während-des-updates) für die beiden iOS-Versionen ausschließlich mit simulierten Apple-Antworten prüfen. Die Reihenfolge für zwei Gruppen lautet 1.1, 951, erste Gruppe, zweite Gruppe, 951, 1.1. Die erste Seite jeder Gruppe wird nur einmal gelesen. Auch bei einer fehlenden oder zusätzlichen externen Gruppe, einem Statuswechsel, widersprüchlichen Kennungen oder dem Ablauf von 951 während der letzten Abfrage darf keine Bestätigung erscheinen. Der Bericht enthält keine Gruppen- oder Testpersonenkennungen.

## TestFlight-Einladungen

Mit `node --test tests/testflightAvailability.test.mjs` die [Gruppenprüfung](ios-native-preview.md#einladungen-vor-dem-wechsel-prüfen) ausschließlich mit simulierten Antworten ausführen. Die Standardprüfung muss bei einer Mitgliedskennung bleiben. Während 951 noch verteilt wird, darf die Einladungsprüfung für 1.1 gelingen, die Bestätigung als einzige externe Beta muss ausbleiben. Bei ausschließlich offenen Einladungen muss die Zahl der Gruppen mit beobachteter Annahme null sein. Ein Widerruf in der zweiten Gruppe ohne weitere Einladung, unbekannte Zustände und eine entfernte Zuordnung müssen eine Bestätigung verhindern. Keine fremden Folgelinks aufrufen oder Personenkennungen ausgeben.

## Löschung eines Duells und seines Replays

Nur im [isolierten SQL-Test](../db/release-candidates/test_duel_replay.sql) das synthetische 60-m-Duell mit einer ausstehenden Freigabe löschen. Der betreffende Replay-Eintrag muss verschwinden. Die vier anderen Replay-Einträge, beide Profile und beide Ergebnisse des 50-m-Duells müssen erhalten bleiben. Die Löschung zurückrollen und den Test der Kontolöschung getrennt ausführen.

Auf der [synthetischen Wiederherstellung](../db/release-candidates/test_duel_replay_preflight.sql) die Fremdschlüssel und ihre Trigger einzeln prüfen. Eine reine Umbenennung soll weiter funktionieren. Bei falschem Ziel, fehlendem Schlüssel, fehlender Löschweitergabe, optionaler Teilnehmerkennung, aufgeschobener oder fehlender Prüfung sowie deaktivierten Triggern muss die Replay-Bestätigung ausbleiben. Die übrigen Street-Funktionen bleiben davon unabhängig. Die reale Prüfung von Widerruf, Ablauf und Sperre auf zwei Geräten steht aus.

## Streckenverlauf ohne Serverzugriff

Über „Meine Rennen“ eine gemerkte Strecke öffnen. Bei einem Ladefehler „Verlauf löschen“ und „Behalten“ antippen. Zurück zum Filter „Routen“ wechseln. Beim nächsten Öffnen nach Entfernung auf einem zweiten Gerät darf weder die alte Karte noch der Name erscheinen. Keine GPS-Abfrage, keine Wiedergabe und kein Schreibzugriff. Erst nach Bestätigung nur die gemerkten Zeiten und den Ghost der betreffenden Version entfernen. Beim Rückweg muss der Eintrag fehlen.

Die [Browserprobe](../scripts/qa-route-training.mjs) simuliert eine fehlgeschlagene und eine leere Serverantwort sowie das erneute Öffnen bei vorhandenem Zugriff. Auf iPhones zusätzlich Kontowechsel, Community-Widerruf, große Schrift und VoiceOver beim Bestätigen prüfen.

## Streckentraining in Meine Rennen

Im [Browserlauf](../scripts/qa-route-training.mjs) ein privates Streckentraining ohne bisherige Sprintzeiten für diese Sitzung merken. Über Profil und „Meine Rennen“ zunächst „Alle“, danach „60 m“ und „Routen“ wählen. Nur bei „Alle“ und „Routen“ dürfen letzte Zeit und Bestzeit der Strecke sichtbar sein. Beim Öffnen muss die App Anmeldung und Version erneut prüfen. Kein automatischer GPS-Start und keine automatische Wiedergabe. Nach dem Löschen des Trainingsverlaufs darf es keinen Eintrag mehr geben.

Mit [zwei getrennten Sitzungen](../tests/accountRouteHistory.test.mjs) die gleiche Streckenkennung verwenden. Abweichende Zeiten, private und geteilte Version, Abmelden und Löschen getrennt prüfen. Die Zusammenfassung darf keine GPS-Daten oder Replay-Punkte enthalten. Auf einem iPhone zusätzlich den Kontowechsel sowie den Fall prüfen, dass die Strecke zwischenzeitlich auf einem zweiten Gerät entfernt wurde. Dann darf die alte Karte nicht erscheinen.

## Streckenviertel im Replay

In einer angemeldeten Sitzung die Aufzeichnung für eine private Strecke wählen. Nach dem Zieleinlauf über „Zur Strecke“ das Replay öffnen. Während der Wiedergabe zu 75 %, Start, Ziel, 25 % und 50 % wechseln. Jede Auswahl pausiert den Spieler. Uhr, Regler, Markierung auf der Strecke und hervorgehobene Taste müssen zusammenpassen. Nach dem Spulen bis zum Ende muss „Ziel“ ausgewählt sein.

Die [Browserprobe](../scripts/qa-route-training.mjs) nutzt eine Strecke mit Rückweg und 18 Sekunden Dauer bei 320 und 390 Pixel Breite. Die [Komponententests](../tests/sprintReplay.test.mjs) prüfen die erste Passage vor einer Pause, ungleichmäßiges Tempo und fehlende Endpunkte. Bei unvollständiger Aufzeichnung keine Streckensprünge anbieten. Auf dem iPhone die Bedienung mit VoiceOver, die Zeitansage und alle fünf Berührungsflächen prüfen. Es entstehen keine zusätzlichen gespeicherten Positionen.

## Serverbestätigung des gemeinsamen Replays

Im [isolierten 951-Bestand](../db/release-candidates/test_duel_replay_preflight.sql) die Antwort als Gast bei jeder der zwölf Abweichungen prüfen. Der Replay-Nachweis muss ausbleiben, während die übrigen Street-Dienste weiterhin bestätigt werden. Nach dem Zurückrollen und beim erneuten Verbindungsaufbau muss der Nachweis zurückkehren. Die [HTTP-Probe](../scripts/qa-sprint-http.mjs) verwendet dafür keine Anmeldung.

Im [Build-Test](../tests/nativePreviewBackend.test.mjs) eine funktionsfähige Vorbereitung und eine anschließende Serveränderung simulieren. Leere oder frühere Antworten, Weiterleitung, Teilantwort, Fehler oder ein unvollständiges Paket verhindern die Übertragung. Dieselben Kontrollen für einen Build ohne gemeinsames Replay müssen ohne den zusätzlichen Dienst auskommen. Geräte, Löschauftrag und tatsächliche Signierung sind getrennt zu prüfen.

## Rückkehr zur Streckenliste

Aus „Meine Strecken“ eine ältere Version öffnen und mit dem Pfeil zurückgehen. Suche und Rundkursfilter sollen erhalten bleiben. Die gewählte Karte soll auch ohne Suchfilter sichtbar oberhalb der Navigation stehen. Keine erneute Standortabfrage. Wenn der Nutzer bereits tippt, darf eine verspätete Antwort den Fokus nicht verschieben.

Die [Browserprobe](../scripts/qa-route-storage-retry.mjs) öffnet „Flussweg“ mit und ohne Suche. Jede Rückkehr fragt die erste Seite und höchstens die ausgewählte ältere Version erneut ab. Keine Wiederholung der übrigen Seiten. Wird die Version inzwischen entfernt, muss sie aus der Liste verschwinden. Den Suchtext weder in den Navigationszustand noch in beständige Speicher schreiben. Auf dem iPhone mit Tastatur, großer Schrift, Kontowechsel und langsamer Verbindung prüfen.

## Ältere private Strecken

Bei 101 privaten Versionen mit gleichem Zeitstempel die letzte über „Strecken suchen“ suchen. Auf der ersten Seite muss erkennbar sein, dass die Suche bisher nur geladene Strecken umfasst. „Ältere Strecken laden“ antippen und die Verbindung unterbrechen. Einen Eintrag der ersten Seite weiterhin finden, dann die ursprüngliche Suche wiederholen. Erst „Erneut versuchen“ darf die zweite Anfrage senden. Den Treffer öffnen und die aktuelle Version erneut aus dem Konto lesen. Ohne Suchbegriff müssen alle 101 Karten genau einmal erscheinen. Den Kontowechsel bei noch ausstehender Antwort getrennt prüfen.

Die [Browserprobe](../scripts/qa-route-storage-retry.mjs) nutzt simulierte Daten. Die [HTTP-Probe](../scripts/qa-course-http.mjs) prüft den Filter mit PostgREST und zwei Konten im isolierten Bestand. Auf dem iPhone zusätzlich bei großer Schrift und mit aktiver Tastatur prüfen.

## Widerruf aus dem Verlauf

Unter „Meine Rennen“ ein gespeichertes 60-m-Duell nach erneuter Anmeldung öffnen. Ohne vorheriges Abspielen die Replay-Freigabe beenden und die Antwort verlieren. In die Liste wechseln, auf 100 m filtern und wieder das Duell öffnen. Der erneute Versuch muss genau einmal angeboten werden. Mit einem fehlerhaften Trainingseintrag die Liste beim Netzwechsel ungültig machen. Zeiten ausblenden und den Widerruf weiterhin für diese Anmeldung anbieten. Erst nach einem ausdrücklichen Tipp erneut senden. Bei bestätigter Sperre und erneut geladener Liste darf es keinen dritten Versand geben.

Die [Browserprobe](../scripts/qa-account-history.mjs) simuliert Antworten. Im [getrennten HTTP-Test](../scripts/qa-duel-finish-http.mjs) das 60-m-Ergebnis für beide Konten nach dem Widerruf erneut laden. Einzelabruf und Sammelabfrage müssen 9,001 s und 9,002 s den richtigen Seiten zuordnen. Der alte 75-m-Eintrag darf nicht in die aktive Liste gelangen. Die Gegenseite und die abgelaufene Sitzung dürfen keine privaten Ergebniszeilen lesen. Auf zwei iPhones bleiben Netzwechsel und Wiederanmeldung am freigegebenen Dienst zu prüfen.

## Gemeinsame Startzeit

Im wiederhergestellten Testbestand `duel_server_clock()` vorübergehend umbenennen und getrennt das Ausführungsrecht für angemeldete Konten entziehen. In beiden Fällen darf der anonyme Aufruf keine Freigabe liefern. Nach dem Zurückrollen müssen die Rechte und die Freigabe wieder stimmen.

In der isolierten PostgREST-Probe müssen Gäste abgewiesen werden. Für zwei Testkonten liest die App je drei Zeitwerte in Millisekunden. Die beiden simulierten Geräteuhren gehen zwei Minuten vor beziehungsweise nach. Die aus derselben Startzeit berechneten Termine müssen nach Abzug der unterschiedlichen Zeitursprünge innerhalb der Summe beider halber Umlaufzeiten plus einer Millisekunde liegen. Eine Berechnung über die Geräteuhr zählt als Fehler. Auf zwei iPhones getrennt mit Mobilfunk, WLAN und nach Rückkehr aus dem Hintergrund prüfen.

## Zugriff auf private Strecken

Im [isolierten 951-Test](../db/release-candidates/test_sprint_restored_upgrade.sql) bleiben alle 16 Funktionen installiert. Getrennt prüfen, ob die anonyme Upload-Abfrage bei fehlender Tabelle, fehlender Punktespalte, abgeschalteter RLS, entfallener Sitzungsbedingung, zusätzlicher Regel, fehlendem Leserecht, Spaltenzugriff für Gäste, geerbtem Schreibrecht und entzogener Sitzungsprüfung jeweils keine Kennung liefert. Jede Abweichung im Test sofort zurückrollen. Danach und nach dem Neustart muss wieder `runnit/street-v8` erscheinen.

Die simulierte Anmeldung und der geprüfte iOS-Export müssen ältere Antworten ablehnen. Auf dem freigegebenen Ziel separat mit zwei Konten prüfen, ob der Ersteller die private Strecke nach dem Neustart wiederfindet und das andere Konto die Strecke nicht sieht.

## Ausbleibende Schlüsselbundantwort

Bei der Rückkehr zum Profil eine Antwort von `readSession` zurückhalten. Nach acht Sekunden muss „Erneut versuchen“ verfügbar sein, ohne private Daten anzuzeigen. Den Versuch starten, bevor die erste Antwort eintrifft. Dasselbe Profil mit der 60-m-Zeit von 8,12 s muss auch nach der verspäteten leeren Antwort sichtbar bleiben. Anschließend eine echte Abmeldung im Testkonto simulieren und den Wechsel zum Gast prüfen.

`tests/nativeVaultRecovery.test.mjs` prüft die Freigabe der Sperre im Supabase-SDK. `tests/nativeAuthStorage.test.mjs` prüft, dass Schreiben und Löschen weiter auf die Bestätigung warten. `scripts/qa-ios-relogin.mjs` nutzt das synthetische 951-Konto in Chromium. Auf dem iPhone bleiben das Update über die bestehende Installation, Sperren, Entsperren und ein Kaltstart mit demselben Konto offen.

## Schneller Rückweg

Mit `node --test tests/accountRouteHistory.test.mjs tests/accountRouteTraining.test.mjs tests/streetRaceService.test.mjs` die Wende zwischen den Messpunkten prüfen. Für 100 m hin und zurück mit synthetischen 10 m/s und Messungen im Sekundenabstand den ersten Punkt nach dem Start um 300, 500 und 600 ms versetzen. Bei 500 ms und ±3 m muss nach zweimal 95 m der Punkt bei 85 m als 115 m Fortschritt erkannt werden. Bei ±10 m bleibt der Vergleich einen weiteren Punkt lang aus. Nach 20 s die 22 ursprünglichen Zeitstempel im privaten Verlauf mit dem Streckenrechner des Testservers vergleichen. Nur Meter und Millisekunden dürfen im Replay stehen.

Die Folge 93, 93, 83 m bei ±3 m darf keinen Rückweg belegen. Für den Umweg um die 100-m-Marke wären 14 m in einer Sekunde nötig. Auch 95, 95, 82 m scheitert am zweiten Schritt. Bei ±1 m sind selbst 94, 94, 83 m zu weit von der Wende entfernt. Stillstand bei 89 m darf keine Reichweite ansammeln.

Auf dem iPhone eine markierte Strecke in sicherem Tempo hin und zurück laufen. Die hohen simulierten Geschwindigkeiten dienen nur dem Rechentest. Mit Referenzzeit, Messintervallen, Abstand zur Wende, Anzeige der Pause und anschließendem Verlauf vergleichen. Fehlende Messpunkte und abgebrochene Versuche mitprüfen.

## Unklare Wende im Training

Mit `node --test tests/accountRouteTraining.test.mjs tests/routeMetres.test.mjs tests/streetMotion.test.mjs` Wende, Stillstand, GPS-Ausfall, schnelleren Folgepunkt und die Rückkehr der Hinweise prüfen. Die Trainingsspur behält nur Meter und Millisekunden. Eine verpasste Wende wird nicht nachträglich als Messung eingetragen.

Im Verlaufstest von `scripts/qa-route-training.mjs` auf dem Hinweg einen eindeutigen Ghost-Vergleich aufbauen. Beim zweiten Lauf die Wende zwischen zwei Punkten passieren. Bei 91 m muss „Wende unklar“ trotz frischem GPS erscheinen. Der alte Abstand wäre größer als die 30-m-Grenze. Weder Ghost-Marke noch Abstand anzeigen. Bei 102 m den Vergleich wieder zeigen. Der Zieleinlauf bleibt bei 10,80 s. Diese Zeit ohne Einwilligung nicht in den Verlauf übernehmen.

Auf dem iPhone vor Ort mit Beobachter und deutlich markierter Wende prüfen. Bei unklarer Richtung keine neue Ansage zum Abstand, keine nachgeholte Ansage beim ersten eindeutigen Punkt. Bei zusätzlichem GPS-Ausfall hat der GPS-Hinweis Vorrang. Die Zeit läuft nur bis zum regulären GPS-Abbruch weiter.

## Ghost auf dem Rückweg

Mit `node --test tests/accountRouteHistory.test.mjs tests/streetRaceService.test.mjs` die ersten Meter nach einer erreichten Wende prüfen. Bei 2 m/s, einem Punkt pro Sekunde und 3 bzw. 15 m gemeldeter Genauigkeit muss der gespeicherte Ghost auch zwischen zwei Beobachtungen weiterlaufen. Je 50, 60 und 100 m bis zur Wende prüfen, mit einem zusätzlichen Wegpunkt drei Meter nach der Wende.

Bei zwei dicht aufeinanderfolgenden Wenden auf derselben Linie zunächst anhalten, die zweite Wende knapp verfehlen und dann erreichen. Weder Stillstand noch eine vorzeitige Richtungsänderung darf die nächste Teilstrecke freigeben. Bei einer Kreuzung vor einer noch offenen Kurve darf der Fortschritt nicht auf den späteren Abschnitt springen.

Auf dem iPhone zusätzlich ohne Messpunkt direkt an der Wende prüfen. Für diesen Fall gibt es keine neue Richtungsannahme. GPS-Streuung, verzögerte Beobachtungen und die tatsächliche Abweichung vom Referenzlauf bleiben offen.

## Strecken mit Wendepunkt

Mit `node --test tests/accountRouteHistory.test.mjs tests/streetRaceService.test.mjs tests/accountRouteTraining.test.mjs` die Zuordnung zur Hin- und Rückstrecke prüfen. Der Kontentest läuft mit synthetischen GPS-Daten in 360 Richtungen je 50, 60 und 100 m Schenkellänge. Auf dem Hinweg liegt ein zusätzlicher Punkt in der Mitte. Die Beobachtungen liegen einen Meter neben der Linie, mit 3 m gemeldeter Genauigkeit und 5 m/s. Die Sitzung muss jeweils genau eine Zeit enthalten. Der Ghost muss die Strecke 5 m vor der Wende, an der Wende und 5 m danach in der richtigen Reihenfolge wiedergeben.

Für den gemeinsamen Streckenrechner zusätzlich 100 m hin und zurück prüfen. Bei 95 m darf die Rückrichtung keinen Sprung auf 105 m auslösen. Eine Wende schon bei 90 m, eine übersprungene Haarnadelkurve und eine GPS-Lücke von mehr als drei Sekunden müssen weiterhin scheitern.

Auf dem iPhone die Richtung auf einer vor Ort geprüften Strecke bei mäßigem Tempo wechseln. Vorher und nachher Fortschritt, Ziel und gespeicherten Verlauf vergleichen. Die synthetische Probe liefert keine Aussage zur tatsächlichen GPS-Genauigkeit.

## TestFlight nach dem Wechsel

Mit `node --test tests/testflightAvailability.test.mjs` die [Prüfung aller iOS-Versionen](ios-native-preview.md#einzige-aktive-externe-ios-beta) ohne Apple-Zugriff testen. Ein gültiger Gruppenstatus für 1.1 darf bei gleichzeitig aktivem 951 keine alleinige externe Verfügbarkeit melden. Die zweite Abfrage muss auch eine Änderung während der Mitgliedschaftsprüfung erkennen. Weder Kennungen der Testpersonen und Gruppen noch Zugangsdaten im Ergebnis ausgeben.

## Überholen bei verzögerten Bildern

Im kompakten Vergleich bei 320 Pixeln nach der Rückkehr zum Replay den Überholvorgang während der Wiedergabe erneut starten. Die Uhr muss bei Vierteltempo über den Wechsel laufen und die Reihenfolge beider Bahnen muss stimmen. Bei einem Freigabefehler bleibt die fremde Spur verborgen. Die Prüfung muss in diesem Fall weiterhin fehlschlagen.

In `tests/replayClock.test.mjs` eine Bildverzögerung von 1 780 ms mit fertiger und noch belegter Grafik testen. Bei einem Paar mit mindestens einer Sekunde Verzögerung vor der nächsten regulären Zeichnung einmal 100 ms für Eingaben und Antworten frei lassen. Die Uhr, der erste Zieleinlauf und das Ende müssen unabhängig davon weiterlaufen.

## Anzeige der Zielbestätigung aus 951

Der Befehl `node scripts/qa-account-upgrade-finish.mjs /tmp/web951 dist /tmp/upgrade-finish` führt denselben Fall in zwei getrennten Browserkontexten aus. In jedem erzeugt nur 951 das Rennen und meldet das Ziel genau einmal. Im zweiten Durchgang baut der Test den regulären Einstieg mit der Serverabfrage für 60 m, ohne Simulatorcode, Test-Rechtstexte, Löschanträge oder geteilte Strecken. Das Ziel bleibt `runnit-preview.invalid`.

Beim ersten Start nach dem Wechsel antwortet die simulierte Funktion `runnit_sprint_capability` mit HTTP 404. Trotzdem muss der alte 75-m-Beleg die Solo-Vorbereitung sperren und direkt zum Duell führen. Beim Kontowechsel, bei der Rückkehr und beim Neustart antwortet der Testserver jeweils mit `runnit/sprint-60-v1`. Je Start ist genau eine Abfrage mit der zugehörigen Sitzung erforderlich. Das zweite Konto darf das Ergebnis weder lesen noch entfernen. Die zusätzlichen Aufnahmen liegen lokal unter `device/` im Ausgabeverzeichnis.

Bei einer verlorenen Antwort muss „Bestätigung offen“ sichtbar sein. Erst mit der eigenen Serverzeit wechselt die Überschrift zu „Im Ziel“. Dann im Test die zweite Zielzeit liefern, während der Duellstatus noch `matched` lautet. „Ergebnis ausstehend“ und „Beide Zeiten gespeichert“ müssen zusammen erscheinen. Der lokale Beleg bleibt erhalten, ein Abbruch ist gesperrt. Erst nach `completed` und beiden bestätigten Zeiten erscheint „Duell abgeschlossen“.

`scripts/qa-account-upgrade-finish.mjs` prüft bei 320, 390 und 440 Pixeln die Trennung von Symbol und Überschrift sowie die Erreichbarkeit aller sichtbaren Aktionen vor und nach der Bestätigung. Die alte Distanz, Platzierungen und neue Sendeversuche bleiben ausgeschlossen.

## Zielzeiten über PostgREST

Im SQL-Job „Fresh schema and combined release candidates“ liest `scripts/qa-duel-finish-http.mjs` die beiden abgeschlossenen Rennen aus der isolierten Testdatenbank. Beim historischen 75-m-Duell zuerst die Kennung des alten Clients verwenden, anschließend mit der neuen App dieselbe Startzeit, Distanz und beide Zielzeiten (12 581 und 12 582 ms) bestätigen. Diese alte Distanz bleibt für neue Sprints gesperrt.

Beim 60-m-Duell müssen beide Läufer dasselbe Rennen sehen. Die Anzeige muss 9,001 s und 9,002 s mit 1 ms Abstand und entgegengesetzter Wertung ausgeben. Das Feld `metrics_json` des Gegenübers bleibt leer. Eine inaktive Sitzung erhält keine Ergebnisse, ein Gast einen Berechtigungsfehler. Die Replay-Prüfung verwendet anschließend dieselbe Duell-ID.

Auf zwei iPhones beim Übergang von 951 zur signierten Beta die App nach der Zielmeldung schließen und wieder öffnen. Ergebnisse und Konto vor und nach dem Wechsel vergleichen, doppelte Zielmeldungen ausschließen und beim aktuellen Duell auch beide Replays prüfen.

## Zielbilder im Training

Im 100-m-Training die gerenderten Solo- und Ghost-Zielbilder bei 320 × 568 und 390 × 844 prüfen. Nach dem Wechsel zur Zielansicht zwei Bilder abwarten. Bei einem Zeitlimit der statischen Aufnahme die Ansicht erneut prüfen und genau eine weitere Aufnahme zulassen. Fehlendes Zielmotiv, abweichende Bildgröße, fehlende Überschrift oder ein zweites Zeitlimit bleiben Fehler. Die laufende Konfetti-Animation nur einmal aufnehmen. `tests/trainingProgress.test.mjs` prüft die Fehlergrenzen. Weder den Lauf noch eine Speicherung wiederholen.

## Neustart mit Zielzeit

- In `tests/duelRecoveryQueue.test.mjs` für 50, 60 und 100 m nur die gespeicherte Messung des angemeldeten Kontos priorisieren. Die exakte Abfrage hat drei Sekunden Zeit. Eine fremde Kennung, fehlende Teilnahme und fehlerhafte Antworten dürfen kein Ergebnis öffnen. Ohne passende Messung wieder die normale Suche verwenden.
- In `scripts/qa-account-realtime.mjs` die 60-m-Zeit bei unerreichbarer Duellliste manuell prüfen und zweimal neu laden. Bei beiden Neustarts nur das eigene Rennen abfragen, die ursprüngliche Messung und die Kennung eines weiteren ungelesenen Ergebnisses behalten. In `scripts/qa-account-upgrade-finish.mjs` den historischen Lauf aus 951 nach einem Kontowechsel wiederfinden. Keine neue Zielzeit senden.
- Auf dem iPhone offen. Nach einer Messung mit ausbleibender Antwort RUNNIT beenden und bei schlechter Verbindung neu öffnen. Mit einem anderen Konto darf die Zeit nicht sichtbar sein. Mit dem ursprünglichen Konto nach der Rückkehr ins Netz genau ein Ergebnis prüfen. Kontrollieren, dass die App bei ausstehendem Status keinen Sieg und keine bestätigte Zeit meldet.

## Abbruch ohne Empfangsbestätigung

- In `tests/duelAbortActionScope.test.mjs` beim Fehlschlag des Abbruchs eine ältere Statusanfrage offen halten. Erst eine danach begonnene Prüfung darf die Aktion abschließen. Während der Prüfung weder eine zweite Abbruchmeldung noch eine Zielzeit durchlassen. Ein Kontowechsel oder ein bereits beendetes Rennen muss die alte Aktion entwerten.
- In `tests/duelRecoveryQueue.test.mjs` beim Countdown und beim Laufen die direkte Abfrage des bestätigten Duells prüfen. Bei einer ausschließlich lokal vorliegenden Kennung die normale Suche beibehalten.
- In `scripts/qa-account-duel.mjs` mit `STREET_QA_REPLAY_GAP=both` beim 60-m-Duell den Abbruch übernehmen, aber HTTP 502 zurückgeben. Die Statusantwort verzögern. Der Abbruchknopf bleibt gesperrt und die gespeicherte Kennung erhalten. Erst nach Bestätigung zur Karte zurückkehren. Ein zweites Duell auf derselben Seite öffnen und die neue Kennung kontrollieren.
- Auf zwei iPhones noch offen. Nach dem Start die Verbindung direkt nach dem Abbruch unterbrechen, wiederherstellen und auf beiden Geräten das Ende des richtigen Duells prüfen. Anschließend ein neues Duell starten und sicherstellen, dass eine verspätete Antwort des alten Laufs es nicht beendet.

## Standortzugriff im 1v1

- In `tests/duelGpsErrorRecovery.test.mjs` den Zugriff nach dem ersten Punkt hinter der Ziellinie entziehen. Der nächste Punkt würde die Zeit bestätigen. Im Vordergrund, im Hintergrund und während eines scheiternden Abbruchs dürfen nach der Verweigerung keine Messdaten mehr übernommen werden. Bereits beendete oder geschlossene Messungen bleiben unverändert.
- In `scripts/qa-account-duel.mjs` mit `STREET_QA_REPLAY_GAP=both` den 100-m-Lauf mit zwei vorübergehenden GPS-Ausfällen und anschließend das 60-m-Duell mit verweigertem Standort prüfen. Die Anzeige bei 320 und 390 Pixeln sichern. Erst nach ausdrücklicher Bestätigung darf ein Abbruch gesendet werden. Vorher darf nur die Bereitschaft geschrieben worden sein.
- Noch offen auf zwei iPhones. Während des Duells in den Einstellungen den Standortzugriff entziehen und zur App zurückkehren. Prüfen, ob iOS die Verweigerung an die laufende Messung meldet. Bei Verweigerung müssen Messung und Replay gestoppt bleiben. Auf beiden Geräten Abbruch und Rückkehr zur Karte prüfen. Anschließend Zugriff erlauben und ein neues Duell starten.

## Anmeldung nach dem Entsperren

- In `tests/nativeAccountStartup.test.mjs` einen verzögerten Zugriff, mehrfache Rückkehr, einen verdeckten Start und das Ende einer noch laufenden Prüfung simulieren. Während der Prüfung keine zweite Anfrage beginnen. Nach einem Erfolg alle Startbeobachter entfernen.
- In `scripts/qa-ios-relogin.mjs` beim Start der regulären App die native Verbindung verzögern, einen gesperrten Schlüsselbund und eine unlesbare Antwort simulieren. Keine Kontodaten oder Gastansicht zeigen. Fokus und Netzwechsel dürfen keine neue Prüfung anstoßen. Nach der simulierten Rückkehr ohne weiteren Tastendruck das Profil AeroPilot und die 60-m-Bestzeit von 8,12 s prüfen. Keine echten Anmeldedaten verwenden.
- Auf dem iPhone noch offen. Nach dem Update von 951 mit freigegebenem Testkonto beim Start sperren, entsperren und zur App zurückkehren. Bei verfügbarer Sitzung Profil, Bestzeit und Verlauf vergleichen. Wenn die Anmeldung weiterhin nicht lesbar ist, muss der manuelle Versuch erreichbar bleiben. Den Test mit bereits geöffneter App getrennt durchführen.

## Private Strecke nach einem Verbindungsabbruch

- In `scripts/qa-route-storage-retry.mjs` die Bestätigung des privaten Speichervorgangs und das erste Nachlesen ausfallen lassen. Zuerst eine Version mit vertauschten Endpunkten liefern. Der Entwurf muss offen bleiben. Nach einer passenden Antwort müssen Name und ausgewählte Alternative erhalten sein. Erst „Strecke öffnen“ wechselt in die Detailansicht. Nach Kontowechsel und Rückkehr die Version vom Server laden. Nur ein Schreibzugriff.
- In `scripts/qa-course-http.mjs` den Speichercode der App an den isolierten PostgREST-Dienst anschließen. Nach dem tatsächlichen Schreiben die Bestätigung und das erste Nachlesen als ausgefallen simulieren. Die nächste Prüfung muss dieselbe Version mit genau einem Schreibzugriff bestätigen. Danach die wiederholte Übermittlung derselben Kennung separat auf Serverseite prüfen.
- Auf dem iPhone noch offen. Bei unterbrochenem Speichern den Editor verlassen oder im Hintergrund halten, Konto wechseln und eine gleich lange Strecke in Gegenrichtung prüfen. Ohne bestätigten Servereintrag nach einem Neustart keine Wiederherstellung versprechen.

## Private Trainings nach einem Neustart

- Der bestehende 951-Test in `scripts/qa-sprint-http.mjs` verwendet ausschließlich die synthetische Datenbank im isolierten SQL-Job. Beim 100-m-Lauf zuerst die unbekannte Beschleunigungsspalte senden. Nur nach HTTP 400 und dem passenden `PGRST204` darf die App dieselbe Kennung ohne das optionale Feld verwenden.
- `scripts/qa-training-http.mjs` erzeugt die Prüfvermerke aus den drei ursprünglich gesendeten Zusammenfassungen. Der Gerätespeicher und die Wiederverbindung sind simuliert. Der Prüfcode der App liest für jede Distanz die vollständige Zeile einmal über den privaten HTTP-Socket. Die Bestätigung muss alle Messwerte einschließlich der Nachkommastellen abgleichen. Auch bei bekannter Laufkennung dürfen Gast, fremdes Konto und eine unbekannte Sitzung keine Zeile erhalten. Anschließend den unveränderten Verlauf einschließlich der alten Zeiten prüfen.
- Für 50, 60 und 100 m mit und ohne das optionale Beschleunigungsfeld die Zuordnung aller Messwerte, die Kontotrennung, den Ablauf nach 24 Stunden und nicht verfügbaren Gerätespeicher prüfen. Dafür dient `tests/trainingReceipt.test.mjs`.
- In `scripts/qa-account-street.mjs` den Prüfvermerk eines 100-m-Solos mit verlorener Antwort nach einem schnelleren Ghost wieder einlesen. Nach dem Neuladen muss eine um 1 ms falsche Zeit unbestätigt bleiben. Erst die passende Antwort bestätigt den Lauf. Kein weiterer Schreibzugriff auf die Trainingstabelle, kein GPS-Start und keine Änderung am schnelleren Ghost.
- In `scripts/qa-account-history.mjs` unter „Meine Rennen“ einen offenen 60-m-Lauf beim Kontowechsel prüfen. Eine um 1 ms abweichende Antwort bleibt offen. Im zweiten Konto dürfen weder Hinweis noch Abfrage erscheinen. Das ursprüngliche Konto mit simuliertem Offline-Status öffnen. Bei der Wiederverbindung genau einmal auf Übereinstimmung prüfen. Die übrigen Verlaufsdaten werden im Test weiter lokal geliefert.
- Noch offen auf dem iPhone mit freigegebenen Testkonten. Nach einem bestätigten Serverschreibvorgang die Antwort unterbrechen und die App vollständig beenden. Im zweiten Konto darf der Vermerk weder sichtbar sein noch eine Abfrage auslösen. Im ersten Konto unter „Meine Rennen“ den exakten Eintrag genau einmal bestätigen. Die Prüfung auch im Flugmodus und nach Rückkehr aus dem Hintergrund wiederholen. Auch Speichern ohne Kontoeintrag prüfen.

## Profilbild bei knappem Speicher

- Das Vollbild im Profil hat nach dem Speichern auf Chromium 352 × 752 Bildpunkte. Für „Meine Looks“ bleibt es bei 176 × 376. Bei beiden Figuren dieselbe Pose und Kleidung bei gleicher Darstellungsgröße vergleichen. Der Lauf prüft in beiden Perspektiven zusätzlich die Zuordnung im gemeinsamen 60-m-Replay.
- Bei einer simulierten Speichergrenze das erste Schreiben der Bilder ablehnen. Nur die Ganzkörperaufnahme wird aus demselben Stand verkleinert. Das geänderte Visier und die übrigen Einstellungen müssen nach dem Neuladen erhalten bleiben. Scheitert auch die kleinere Fassung, keine alte Aufnahme löschen oder einem anderen Outfit zuordnen.
- Auf dem iPhone nach einem Update ein altes Bild prüfen, den Look erneut speichern und den Maßstab bei 320, 390 und 440 Pixeln vergleichen. Speicherverbrauch und Rückkehr nach einer Unterbrechung auf dem Gerät separat messen.

## Gespeichertes Duell als Solo-Ziel

1. Mit einem simulierten Konto für 50, 60 und 100 m jeweils den Verlauf frisch öffnen. Ein vollständiges 1v1 ohne freigegebene Spur wählen. Bei 9,015 s gegen 8,004 s muss „Meine Zeit schlagen“ 9,015 s anbieten. „Neues 1v1“ führt weiter zur Karte derselben Distanz.
2. Vor jedem Scrollen bei 390 × 844, 440 × 956, 844 × 390 und 320 × 568 sowie dort mit 125 % Schrift prüfen. Der Zurückpfeil und alle fünf Filter brauchen jeweils mindestens 44 × 44 CSS-Pixel. Zwischen Filterleiste und Navigation mindestens vier Pixel frei halten. Die Solo-Taste muss mit der vollständigen Zeit sichtbar sein. In der Rennwahl und Vorbereitung dieselbe Distanz, Solo und die eigene Zeit prüfen. Sensoren müssen inaktiv bleiben. Keine neuen Schreibvorgänge, keine Kennung oder Zeit in Adresse oder Navigationszustand.
3. Zweimal zurückgehen. In der Rennwahl muss das Vergleichsziel abgelaufen sein. Danach muss der ursprüngliche Verlauf erreichbar sein. Beim erneuten Laden, einer fremden Zeile oder einer archivierten Einzelzeit darf keine Duellzeit angeboten werden.
4. Die Aufnahmen von `scripts/qa-account-history.mjs` im Artefakt `street-history-solo` auswerten. Auf dem iPhone mit echtem Konto das Wiederöffnen am Folgetag und einen Folgelauf separat prüfen.

## Vom Duell zum eigenen Solo

Die [Browserprobe auf 33f6b804](https://github.com/Tokioace/Runnit/actions/runs/52073536752/job/161013662347) bestätigte beide Duelle über 50 und 100 m. Die kompakte Ansicht trennte die Auswahlgruppen um 15 CSS-Pixel. Die [gemeinsame Wiederholung](https://github.com/Tokioace/Runnit/actions/runs/52073536752/job/161013662731) sprang bei 320 und 390 Pixeln zum Beginn des Abschnitts 30–45 m bei 5,437 s. Der Kartentest desselben Auftrags blieb nach dem ersten Aufnahmeversuch bei der erneuten Prüfung der Ansicht hängen.

1. In der isolierten Browserprobe mit zwei simulierten Konten auf 60 m beide Richtungen auswerten. Nur bei vier belegten Abschnitten und einem eindeutigen größten Verlust „Trainingsfokus“ erwarten. Die angezeigte Differenz aus den beiden sichtbaren Teilzeiten prüfen. Der Sprung muss auf der eigenen Spur am Beginn dieses Abschnitts pausieren. Nach Widerruf darf die Taste keine fremde Zeit verraten.
2. In `tests/replayComparison.test.mjs` den Antritt nach zwei Sekunden Stillstand in beiden Perspektiven prüfen. Die lineare Kreuzung bei 3,167 s liegt noch innerhalb der geglätteten Bewegung. Erst der spätere belegte Wechsel bei 4,667 s ist als Überholszene zulässig.
3. Mit `STREET_QA_REMATCH_BLOCKED=1` in `scripts/qa-account-duel.mjs` je ein Duell über 100 und 50 m ohne Kontakt bestätigen. Das erste Konto schließt zur Karte. Das zweite wählt „Meine Zeit schlagen“. Die eigene Zeit muss auf dem Ergebnis, im Menü und in der Vorbereitung übereinstimmen. Keine Zeit oder Kennung in der Adresse und im Navigationszustand. Keine zusätzliche Ergebnisspeicherung oder GPS-Anforderung. Auf 320 und 390 Pixeln alle fünf Tasten mit mindestens 44 × 44 Pixeln prüfen. In der kompakten Zeile müssen Distanz und Sprintmodus mindestens 12 Pixel Abstand halten.
4. Auf echten Geräten für 50, 60 und 100 m nachholen. Vor Bestätigung, nach Abbruch und bei gesperrter Distanz kein Ziel anbieten. Mit einer gewechselten Sitzung darf kein alter Vergleich übernommen werden. Eine sichtbare Folgelaufoption belegt keine Wiederkehr.

## Anmeldung nach dem Wechsel zu Mail

Für den simulierten Neustart nach einer Codeanforderung für 60 m Solo das Dokument schließen. Im selben Browserkontext ein neues Fenster auf `/` öffnen. Es muss ohne vorherige URL und ohne Sitzung das leere Formular „Weiter mit Code“ anzeigen. Bei 390 × 844, 844 × 390 sowie bei 320 × 568 mit 125 % Schrift die Gasttaste, beide Felder, Anmeldung und Passwortweg prüfen. Im kleinen Hochformat müssen Logo und Gasttaste nebeneinander stehen. Von der Überschrift mit der Tabulatortaste zum sichtbar fokussierten Adressfeld wechseln. In einem weiteren Neustart mit 50 m Solo beide Felder füllen und „Mit Passwort anmelden“ wählen. Die leere Passwortanmeldung muss die 50 m behalten, ohne Anfrage oder GPS-Start. Erst nach aktiver Bestätigung die 60-m-Vorbereitung ohne GPS öffnen. Bei der simulierten Registrierung für 100 m Ghost die restliche Wartezeit prüfen und als Gast mit derselben Auswahl zu Home wechseln. Eine gültige Sitzung verdrängt das Formular. Bei vorübergehendem Lesefehler zuerst die Sitzung erneut prüfen.

Enthält die Bestätigungsmail nur einen Link, im Browser bestätigen und zu RUNNIT zurückkehren. Der Hinweis und „Mit Passwort anmelden“ müssen auf dem leeren Bestätigungsformular unter der primären Taste vollständig lesbar sein. Die simulierte Bedienprobe beginnt bei der Rückkehr und öffnet die leere Passwortanmeldung für 60 m Solo. Weder eine echte Nachricht noch eine Sitzung darf dadurch entstehen. Den tatsächlichen Versand und die Rückkehr aus Mail auf dem iPhone getrennt prüfen.

In der simulierten iOS-Variante 60 m Solo wählen, die Registrierung starten und einen abgelehnten Code prüfen. Dieselbe URL neu laden und „Ich habe schon einen E-Mail-Code“ wählen. Beide Felder müssen leer sein. Die öffentliche Sprintwahl bleibt sichtbar. Vor dem ersten Scrollen die Zielflagge, Adresse, Codefeld und Bestätigungstaste bei 320 × 568 mit 125 % Schrift, 844 × 390 und 390 × 844 prüfen. Als Bilder des Codeschritts nur diese drei leeren Ansichten und die drei leeren Anmeldeansichten nach dem Neustart freigeben. Nach gültiger Bestätigung müssen Solo, 60 m und mindestens 80 m freie Bahn erscheinen. Kein neuer Versand, kein gespeicherter Lauf und keine GPS-Anforderung. Ein echter App-Neustart auf der Startseite ist separat zu prüfen.

`scripts/qa-account-login.mjs` prüft mit abgefangenen Anfragen und simuliertem Schlüsselbund die Wiederaufnahme bei Passwortregistrierung und Anmeldung. Die Probe unterscheidet Neuladen auf derselben URL und Öffnen eines neuen Fensters auf der Startseite. Der echte iOS-Test steht aus.

1. Im freigegebenen Testkonto einen Code anfordern. Beim Wechsel zu Mail die App beenden. RUNNIT innerhalb von zehn Minuten erneut öffnen. Für einen zuvor gewählten Solo- oder Ghost-Sprint das leere Codeformular und die Distanz prüfen. Bei abgelaufener Frist den normalen Start prüfen und „Ich habe schon einen E-Mail-Code“ in der Anmeldung wählen. Es darf keine weitere Mail ausgelöst werden. Die App darf keine früheren Eingaben wiederherstellen.
2. Adresse und Code eingeben. Adresse korrigieren und das Leeren der Ziffern prüfen. Mit dem gültigen Code im selben Konto fortfahren. Nach Neustart die Konto-ID und bestehende Zeiten vergleichen.
3. Bei einer offenen Registrierung die Bestätigung gezielt erneut anfordern. Der Vorgang darf kein Passwort und keine neue Registrierung übertragen. Auch nach dem Wechsel zu Mail die Wartezeit und das Verhalten bei einem Versandlimit prüfen.
4. Nur das Ergebnis erfassen. Keine Mailadresse, Codes, Sitzungsschlüssel oder Kontodaten in Protokolle oder Bilder übernehmen.

## Wiederholen

Auf dem integrierten Experiment mit laufendem lokalen Preview-Server ausführen. Die Browsertests nehmen ausschließlich HTTP auf `127.0.0.1` an. Sie blockieren browserseitige Anfragen an externe Origins und verwenden erfundene Konten und Koordinaten.

```bash
node --test scripts/street-qa-api.mjs
STREET_QA_ORIGIN=http://127.0.0.1:5173 node scripts/street-qa-browser.mjs
```

Der API-Test startet einen eigenen Loopback-Server mit frischer SQLite-Datenbank im Arbeitsspeicher. `STREET_QA_APP` ermöglicht die Ausführung gegen einen anderen lokalen Experiment-Worktree. Der Browsertest benötigt Playwright mit Chromium. `STREET_QA_PLAYWRIGHT` kann auf ein vorhandenes Playwright-Modul und `STREET_QA_BROWSER` auf eine vorhandene Browserdatei zeigen. `STREET_QA_OUTPUT` bestimmt den Screenshot-Ordner. Mit `STREET_QA_SMOKE=0` läuft nur die Browser-Interaktionssuite. `STREET_QA_ENGINE=webkit` benötigt die entsprechende Playwright-WebKit-Laufzeit.

## Abschlussprüfung vom 12. Dezember 2026

Web-Code auf `06ae35e2`. Danach wurde der Test für das Ghost-Ziel bei 60 m vom Abbruchfall getrennt. Der vollständige Funktionsstand, die technischen Grenzen und der Migrationsplan stehen in [Street Rivals · Übergabe](street-rivals-status.md).

In einer isolierten Installation mit Node 24, Playwright, Chromium und laufender Web-Beta ausführen. Die regulären Tests verwenden keine produktiven Zugangsdaten.

```bash
node_modules/.bin/tsc --noEmit
npm run test:gps
node --test scripts/street-qa-api.mjs src/street/live/routeLobby.test.mjs
export STREET_QA_ORIGIN=http://127.0.0.1:5173
STREET_QA_ABORT_GHOST=1 node scripts/street-qa-browser.mjs
for distance in 50 60 100
do
  STREET_QA_DISTANCE=$distance STREET_QA_SMOKE=0 node scripts/street-qa-browser.mjs
  STREET_QA_DISTANCE=$distance node scripts/street-qa-sprint-duel.mjs
done
STREET_QA_DISTANCE=100 STREET_QA_NO_ANCHOR=1 node scripts/street-qa-sprint-duel.mjs
node scripts/street-qa-route-duel.mjs
```

| Nachweis im Abnahmepaket | Ergebnis |
| --- | --- |
| `final-gps.log`, `final-api.log`, `final-tsc.log` | 1.666 Tests der GPS-Suite, acht API- und fünf Lobbytests bestanden. TypeScript ohne Fehler. |
| `final-build.log`, `final-standard.log` | Separater Street- und Standard-Build erfolgreich. Warnungen zur Dateigröße beachten. |
| `final-matrix.log`, `chat-final-2.log` | 117 Hochformatansichten, elf Browserabläufe, zusätzlicher Chat-Test auf 320 × 568. |
| `rc-50.log`, `final-ghost.log`, `rc-100.log` | Solo und anschließender Ghost-Lauf bis zum Ziel für alle drei Distanzen. Die Matrix prüfte zusätzlich den 60-m-Abbruch. |
| `sprintduel-50.log`, `sprintduel.log`, `final-duel-0.log` | Erfolgreiche 50-, 60- und 100-m-Duelle mit zwei getrennten Sitzungen, gegensätzlichen Ergebnissen und vollständigen Spuren. |
| `sprintduel-100.log`, `rc-duel100.log`, `confirm-sprint-*.log` | Erster 100-m-Versuch mit fehlenden Spuren auf beiden Seiten, Ursache offen. Wiederholung und drei weitere Durchläufe erfolgreich. |
| `final-duel-1.log` | Ungenaues GPS vor dem Start. Beide Seiten zeigen den fehlenden Startnachweis, keine Siegerwertung. |
| `candidate-duel*.log` | Zwei abgeschlossene Street-Route-Duelle mit synthetischen Koordinaten und zwei Sitzungen. |
| `pg-race.log`, `street-ios-portrait.log` | Isolierte SQL-Suite und 40 Python-Tests zur iOS-Projektvorbereitung bestanden. Keine reale Geräteprüfung. |

Die Logs beziehen sich auf die einzelnen Testzeitpunkte. Temporäre Dateipfade darin gelten nur für die damalige Entwicklungsumgebung. Die Dateien unter Bilder zeigen synthetische Testkonten. Diagnosedateien und Datenbanken sind nicht Teil des Archivs.

## Frühere Integrationsprüfungen

| Prüfung | Beobachtung |
| --- | --- |
| Lokaler API-Server | Sieben Tests vom 12.12.2026 bestanden. Anmeldung, Sitzungsbindung, Logout und Origin-Prüfung, private Strecken und Läufe, Streckenversionen, 60-m-Duell mit Beitritt, serverseitigem Starttermin und Abbruch, Chat-Mitgliedschaften und wiederholtes Senden, Crew-Einladungen und Terminabstimmungen, Profilfreigaben und Anmeldelimit. |
| Chromium 156 | Zwei getrennte Browser-Kontexte mit Registrierung und lokalen Sitzungen. Intro und Reduced Motion, Tutorial-Navigation und Skip, Runner-Look nach Reload, Ziel-Links aller neun Sprintauswahlen, direkter Chat und Crew, Terminwahl und Absage, Karteneditor mit privater Speicherung, Start und Abbruch der Strecke sowie Zugriffsschutz für das zweite Konto. Die zweite Integration bestätigte zusätzlich 60 m Solo vom Countdown bis zur privaten Speicherung, Ghost-Auswahl und -Abbruch mit der erzeugten Aufzeichnung, Logout/Wiederanmeldung und Wiederholen nach simuliertem Verbindungsfehler. Für Rennen verwendete Chromium synthetische Standortdaten. |
| Portrait | 117 Seitenaufrufe der ersten Integration. 13 Seiten auf 320×568, 375×667, 375×812, 390×844, 393×852, 402×874, 414×896, 430×932 und 440×956. Jede Seite lud im vorgesehenen Viewport. Dokumentbreite entsprach der jeweiligen Viewportbreite. Screenshots an den beiden Randbreiten und für den Karteneditor. |
| WebKit | Der vorhandene Playwright-Download wurde mit HTTP 403 blockiert. Der lokal extrahierte WebKitGTK-Browser konnte den fest erwarteten NetworkProcess-Pfad nicht auflösen. WebKit- und iOS-Geräteabnahme offen. |
| SQL | Früherer isolierter lokaler PostgreSQL-Lauf mit Fresh Schema und kanonischen SQL-Prüfungen erfolgreich. Der Street-Preview-Dienst verwendet SQLite. |

Erste Browserlogs und Screenshots liegen im Testlauf unter `/tmp/qa/street-chromium.log` und `/tmp/qa/street-chromium/`. Der zweite Interaktionslauf mit Ergebnis-Screenshot liegt unter `/tmp/qa/street-chromium-v2b.log` und `/tmp/qa/street-chromium-v2b/`. Der Harness protokolliert je Seite Viewport, Dokumentbreite und Titel. Die lokalen Aufzeichnungen enthalten ausschließlich die erzeugten Testidentitäten. Die Kartenansichten zeigten den Fallback bei geblockten externen Tiles. Safari-spezifische Safe Areas, native Tastatur, VoiceOver und physische GPS-/IMU-Messung benötigen weitere Prüfung.

Die Preview prüft übermittelte Läufe in der Testumgebung. Signierte Geräte- und unabhängige Messnachweise für sportliche Wettkampfwertung sind weiterhin offen.

## Regulärer Einstieg ab V173

Mit Node 24, Playwright und Chromium ausführen. In einem separaten, sauberen Worktree des Quellstands von 951 (`42b5e79a`) und des Prüflings jeweils `npm ci` und `node scripts/build-native-preview-web.mjs` im Offline-Modus ausführen. Beide Ausgaben benötigen denselben Platzhalter `https://runnit-preview.invalid`. Keine echten Zugangsdaten setzen. Die Build-Verzeichnisse nicht committen.

```bash
node --experimental-strip-types --test tests/nativeUpgrade.test.mjs
node scripts/qa-account-upgrade.mjs /pfad/951/dist /pfad/kandidat/dist /tmp/runnit-upgrade
```

Optional `STREET_QA_PLAYWRIGHT` und `STREET_QA_BROWSER` wie oben. Der Browser lädt die beiden regulären Builds auf demselben abgefangenen Loopback-Origin. HTTP, WebSockets, Session und Positionsdaten sind isoliert. Die REST-Antworten stammen aus dem Testskript. Kein Server nötig. Der Test setzt bestehende SDK-Sitzungen ein, öffnet neue Seiten, wechselt die Identität und vergleicht historische Zeiten und Effektlautstärke. Er prüft die Auswahl auf Home, die fehlende Ghost-Referenz und bei 60 m den Weg vom Solo-Lauf über einen simulierten Gatewayfehler mit exaktem Readback zum Ghost-Vergleich und zum Profil. Zwei unterschiedliche Inserts, je einmal, keine fremde Referenz nach Kontowechsel. Der separate Node-Test bedient die echte Storage-Schnittstelle mit einem simulierten SessionVault und vergleicht Statistik, Rangliste und Wiederherstellung. Keine Aussage zu echter Keychain, Postgres-RLS, TestFlight oder Sensorpräzision.

## Gemischte Geräte und Wiederaufnahme ab V174

Die drei aktiven Distanzen sind einzeln prüfbar. Die 1v1-Prüfung verwendet das reguläre Offline-Paket, einen synthetischen Gegner und abgefangene REST-Antworten. Die Uhr startet erst mit einem simulierten bestätigten Servertermin. Realtime ist blockiert. Der Test deckt eine wiederhergestellte Lobby, einen verweigerten Standort, den Abbruch eines Altvorgangs ohne Startknopf und ein aktives 60-m-Duell bis zum bestätigten Abbruch ab.

```bash
for distance in 50 60 100
do
  node scripts/qa-account-upgrade.mjs /pfad/951/dist dist "/tmp/upgrade-$distance" "$distance"
done
node scripts/qa-account-duel.mjs dist /tmp/duel
```

Der [SQL-Test](../db/release-candidates/test_session_access_guard.sql) verwendet die isolierte PostgreSQL-17-Fixture aus dem SQL-Workflow. Der Header `X-Client-Info: runnit/sprint-60-v1` kennzeichnet kompatible Clients und ersetzt keine Identitäts- oder Zugriffsprüfung. Bei fehlendem Merkmal bleiben aktive 60-m-Duelle und private 60-m-Sprints für alte Geräte unsichtbar. Diese Regel ist bislang nur ein SQL-Kandidat. Vor einem Rollout in einer isolierten verbundenen Umgebung das tatsächliche Verhalten von PostgREST und Realtime mit beiden App-Versionen, gleichem Konto auf zwei Geräten, Reconnect, Unterbrechungen und Abbruch prüfen. Fehlende Header können zum Ausbleiben von 60-m-Realtime-Updates führen. Die regelmäßige REST-Abfrage allein ist kein Nachweis rechtzeitiger Starts.

## Duellabschluss ab V175

Der obige Aufruf von `qa-account-duel.mjs` führt zusätzlich zwei isolierte Benutzerkontexte aus einer wiederhergestellten 100-m-Lobby bis zum gemeinsamen Ergebnis. Alle externen Zugriffe bleiben abgefangen. Ein simulierter Server verwirft nach dem ersten Speichern die Antwort. Vor dem zweiten Zieleinlauf darf kein Sieger erscheinen. Beide Seiten müssen anschließend je einmal Ready und je einmal Speichern gesendet haben, beide Zeiten zeigen und ohne Abbruch zur Karte zurückkehren. [Vergleich](review/account-finish.webp) bei 390 × 844 mit reduzierter Bewegung, oben V174, unten V175, links Sieg und rechts zweiter Platz. Die Zeiten stammen aus getrennten synthetischen Läufen. Zusätzliche Kontrollen bei 320 × 568, 440 × 956 und 844 × 390. Die reale Zwei-Geräte-Prüfung mit Netzwechsel, Hintergrund, iOS-Audio und Revanche steht aus.

Der [SQL-Workflow](../.github/workflows/duel-sql-validation.yml) startet [zwei getrennte Verbindungen](../db/release-candidates/test_duel_slot_race.sh) im temporären PostGIS-Testcontainer. Beide verwenden dasselbe Konto und unterschiedliche Angebote. Erstellen und Beitreten in beiden Reihenfolgen sowie zwei Beitritte dürfen nach Commit nur einen aktiven Platz belegen. Nach Rollback muss der wartende Vorgang fortfahren können. Sitzungswiderruf während der Sperre verhindert beide Einstiegsarten. Ein inzwischen abgelaufenes Angebot darf nicht angenommen werden. Nur READ COMMITTED ist freigeschaltet. Für den Betrieb die aktive Bereinigung abgelaufener offener und verwaister zugeordneter Duelle prüfen. Bis zur Bereinigung blockieren solche Datensätze einen weiteren Einstieg.

## Streckenplanung ab V176

Nach dem regulären Offline-Build mit Node 24, Playwright und Chromium ausführen.

```bash
node scripts/qa-account-routes.mjs dist /tmp/routes
```

Der Browser fängt sämtliche Netzaufrufe ab und erwartet für den gewählten Weg genau eine explizit angeforderte, simulierte Fußwegsuche. Keine Karten- oder Höhenanfrage ohne Zutun. Die zeitlich schnellere von zwei synthetischen Verbindungen ist absichtlich länger. Kontrolliert werden die gewählte Geometrie, das Schließen als Rundkurs in einer neuen Version, Abbrechen und Bestätigen der Löschung, die Rückkehr zur Originalstrecke und die Sperre bei einem fremden Konto im gleichen Tab. Die Tests decken 320 × 568, 390 × 844, 440 × 956 und 844 × 390 ab.

[Gerenderter Zwischenstand und Überarbeitung](review/account-routes.webp) bei 390 × 844, jeweils Editor und Detailansicht. Oben erste Integration, unten beschriftete Koordinateneingabe, lesbarer Kartenhinweis und mehr Platz für die Aktionen. Der reguläre Build schließt auch die Vorschau-Verzeichnisansicht und den Vorschau-Speicheradapter aus. Die CPU-, GPS-, Datenschutz- und Lesbarkeitsprüfung auf dem iPhone ist separat erforderlich.

## Streckenschutz ab V177

Der V176-Test verwendet jetzt das in der App vorhandene Sitzungssignal. Beim Wechsel der Seite innerhalb der App bleibt der Entwurf erreichbar. Der Test prüft Geometrie, Versionierung, gezieltes Entfernen, fehlende Einträge in beiden Webspeichern und fehlende Wiederherstellung nach Reload auch unter demselben Konto. Der Unit-Test `tests/sessionCourses.test.mjs` ergänzt Sitzungserneuerung und Widerruf. Die native Paketprüfung schließt das Speichermodul der isolierten Webvorschau aus. Ein regulärer Upload der Zwischenversion V176 ist nicht belegt. Etwaige lokale Testdaten eines früheren V176-Browserlaufs werden weder importiert noch gelöscht.

## Bildvergleich ab V178

`scripts/qa-v172-reference.mjs` baut den festgelegten Git-Stand 1a000eda separat mit seiner isolierten Test-API. `node scripts/qa-account-street.mjs dist /tmp/account-street` öffnet dagegen das reguläre Offline-Paket mit abgefangenen Anfragen. Beide Prüfungen verwenden Chromium, reduzierte Bewegung, DPR 1 und ein synthetisches Konto ohne Läufe. Für den Bildvergleich 60 m auswählen.

[Oben V172, unten reguläres Paket](review/v172-account.webp). Home, Solo, Ghost und 1v1 bei 390 × 844. Im letzten Vergleich mit ImageMagick AE weichen 2786, 0, 102 und 0 Pixel ab. Bei 320 × 568 sind es 2026, 0, 0 und 0. Die Kachel auf Home führt zur eigenen Bilanz. Die geringe Abweichung im Ghost-Schriftzug trat im vorherigen Durchlauf nicht auf. Die Aufnahmen zeigen das Auswahlmenü. GPS, Rennverlauf, native Darstellung und Geräteleistung erfordern eigene Abnahmen.

Lokal 1814 Tests, 10 paketierte API-Tests, 42 iOS-Projektprüfungen, TypeScript und beide Builds erfolgreich. Browser-Upgrade von der 951-Webbasis mit simuliertem Sitzungsspeicher, Neustart, Kontowechsel, Solo und Ghost für 50, 60 und 100 m bestanden. Streckeneditor bei vier Größen geprüft. Historische Zeiten sind ausschließlich Archivdaten.

### Betriebsgrenze vom 13. Dezember 2026

Lesender Schemaabgleich mit der im iOS-Workflow referenzierten Beta. Neun Tabellen mit Sitzungspolicy, beide Duelltrigger aktiv. Ghost-Constraint, Ergebnisfunktion und drei Ranking-Funktionen haben noch die alte Distanzliste. Die neuen 60-m- und Teilnehmerprüfungen sowie die private Streckentabelle fehlen. Realtime publiziert Duelle. Ein lokaler frischer Schemaaufbau allein belegt deshalb keine Kompatibilität der bestehenden Installation. Keine Datenänderung, kein signierter Upload. Vor Rollout den konkreten Upgrade-Pfad, unveränderte Bestandsdaten, ältere Clients, Realtime und die tatsächlichen Testergeräte prüfen.

## Profil und Studio ab V179

[Original V172 oben, reguläres Paket unten](review/v172-studio.webp) bei 390 × 844 mit synthetischem Konto. Profil, Einstellungen, Intro-Titel, Tutorial und beide Creator-Modelle. Die Bildserien entstehen durch `scripts/qa-v172-reference.mjs` und `scripts/qa-account-studio.mjs`. Im letzten Chromium-Durchlauf lagen die absoluten Pixelabweichungen vor der Verkleinerung bei 4228, 6920, 0, 465, 0 und 1327. Auf dem Profil ersetzt die Kontoverwaltung den Demo-Zugang. Die Einstellungen zeigen die aktuelle Audioposition. Reduzierte Bewegung ist hier aktiviert. Die Aufnahmen belegen weder die vollständige Animation noch die Tonqualität auf dem Gerät.

[Private Runner DNA](review/account-dna.webp) zeigt gemessene Werte aus simulierten Läufen, Form, Archiv und Abzeichen. Fehlende Messwerte bleiben offen. Die Prüfung umfasst das Anheften und den Kontowechsel. 75 m erscheinen nur bei vorhandenen historischen Daten. Im Upgrade-Test von der Webbasis 951 mit 60 m wurden Tutorial, Neustart, Kontowechsel, Solo, Ghost und der Rückweg ins Konto ausgeführt. Weitere Browserläufe mit 50 und 100 m erfolgten vor der letzten Änderung am automatischen Tutorial.

Der Test mit echtem Supabase-SDK und simuliertem Transport tauscht die Sitzung im Speicher zwischen Identitätsabfrage und Mutation ohne vorheriges Auth-Ereignis. Die optionale Sicherung und das Entfernen des Outfits brechen vor dem PUT ab. Die Übertragung bindet den zuvor durch Auth geprüften Token an eine einzelne Änderung und speichert ihn nicht zusätzlich. Bei unklarer Antwort wird nur nachgelesen. Unter 320 und 390 Pixel Breite wurden Vorschau, lokale Übernahme, Modellwechsel, Wahl des Coaches und die Trennung zweier Konten geprüft.

[Private Strecken](review/account-private-routes.webp) benötigen eine ausdrückliche Auswahl. Die Browserprobe simuliert fehlende Tabellen bei vier Größen sowie einen aktiven Dienst bei 390 × 844. Die verlorene Speicherantwort wird mit Besitzer, Version und allen Punkten abgeglichen. Der Test kontrolliert zusätzlich Kontowechsel, verweigerte und bestätigte Löschung sowie beide Webspeicher. Die verwendeten Koordinaten sind synthetisch.

Lokal 1839 Tests, 10 paketierte API-Tests, 42 iOS-Projektprüfungen, TypeScript und beide Builds erfolgreich. Offene Abnahmen umfassen die reale Dienstkonfiguration, Upgrades auf demselben iPhone, die native Keychain, GPS, Audio, Leistung und die Testerfreigabe. Kein signierter Upload.

## Anmeldung und Streckentraining ab V180

[Anmeldung in V172, reguläre Anmeldung und Registrierung](review/account-login.webp). Die reguläre Anmeldung nutzt E-Mail und Passwort. Die Kontodaten und Anmeldeverfahren der isolierten Webversion werden nicht übernommen. `node scripts/qa-account-login.mjs dist /tmp/login` prüft Web und eine simulierte iOS-Umgebung bei 320, 390, 440 und 844 Pixel Breite. Nur im zweiten Durchlauf erhalten die beiden Auth-Standortprüfungen im Speicher die Capacitor-Adresse. Alle Netzanfragen sind abgefangen. Ein flüchtiger Vault ersetzt in dieser Simulation die Geräte-Keychain. Passwort, Registrierung, Gast, OTP, Sitzungswiederherstellung und sichere Zielauswahl bestanden. E-Mail-Zustellung, Keychain und WKWebView bleiben auf dem Gerät nachzuweisen.

[Streckenprüfung, GPS-Suche, Lauf, Ziel und Signalverlust](review/account-training.webp) mit synthetischen Koordinaten. `node scripts/qa-route-training.mjs dist /tmp/training` prüft den Abschluss, die Sperre durch ein Duell, GPS-Ausfall, Abbruch und Hintergrundwechsel. Nach Abbruch muss der Watch auch bei Kennung 0 entfernt sein und späte Positionen dürfen den Lauf nicht fortsetzen. Die Strecke wird über den vorhandenen Projektionsalgorithmus geprüft. Die Zeit bezieht sich auf den bestätigenden Messpunkt. Es gibt keine Zielinterpolation, offizielle Wertung, serverseitige Reservierung oder Speicherung der Trainingszeit. Ein parallel auf einem anderen Gerät eröffnetes Duell kann durch die Startprüfung allein nicht ausgeschlossen werden.

Lokal 1849 Tests, 10 paketierte API-Tests, 42 iOS-Projektprüfungen, TypeScript, beide Builds und der Browserlauf zur privaten Streckenverwaltung erfolgreich. Kein physischer Trainingslauf und kein TestFlight-Upload.

## Gast und Duellkarte ab V181

[Gastansicht V180 links und V181 rechts](review/account-guest.webp). [Duellkarte V172 oben und V181 unten](review/v172-map.webp). Beide Kartenläufe verwenden dieselbe synthetische Vektorkarte mit identischen Gebäuden und simulierten Positionen. Von links nach rechts fehlen Standortdaten, sind ungenau, veraltet oder aktuell. Es folgen Liste und Erstellungsdialog. Der reguläre Hinweis bei fehlendem Standort verweist auf RUNNIT und die Ortungsdienste des Geräts. Hierdurch verschiebt sich die Vorschau. Die übrigen Zustände zeigen geringe Unterschiede bei der Rasterung. Keine pixelgenaue Gleichheit belegt.

Zum Vergleich die V172-Webfassung von 1a000eda mit STREET_QA_MAP=1 und dem aktuellen scripts/qa-v172-reference.mjs aufnehmen. Den regulären Build mit `node scripts/qa-account-map.mjs dist /tmp/map` gegen dieselbe Szene bei 320 und 390 Pixel Breite prüfen. Die Startpunktauswahl bleibt bei schwachem oder altem GPS verfügbar. Die Veröffentlichung verlangt frisches und genaues GPS. Die Prüfung umfasst keine reale Kartenauslieferung, Ortung oder Serverfreigabe.

Lokal 1856 Tests, 10 paketierte API-Tests, 42 iOS-Projektprüfungen, TypeScript und beide Builds bestanden. Die Browserläufe für Login, Duell und Training erfolgten vor der letzten Anpassung der Kartenansicht. Die sechs Kartenansichten wurden danach erneut geprüft.

## Rennwiederholung ab V182

[Oben Duellabschluss V181 und V182 sowie aufgeklappte Wiedergabe, unten Duell, Solo und Ghost im Vollbild](review/account-replay.webp). Synthetische Browserläufe mit variablen Zeiten, keine Geräteabnahme. Der aus V172 übernommene Player illustriert eine Laufbewegung und interpoliert zwischen den Messpunkten. Wiedergegeben werden ausschließlich relative Zeit und Distanz. Kein Upload der lokalen Spur und kein Rückgriff auf frühere Bestzeiten.

Die drei Upgrade-Läufe ab Build 951 bestanden mit jeweils Solo und Ghost in 50, 60 und 100 m. Sie prüfen Start, Pause, Zwischenwert, Zielzeit, Schließen und Ausbleiben weiterer Schreibzugriffe. Beim 1v1 schlug der erste Test am Vergleich des letzten Messpunkts mit der Nenndistanz fehl. Nach Korrektur bestanden beide Seiten des 100-m-Duells mit verlorener erster Antwort sowie die übrigen Fälle in scripts/qa-account-duel.mjs. Der separate Negativlauf mit STREET_QA_REPLAY_GAP=1 ist nach der Korrektur noch zu wiederholen. Vor der Korrektur bestanden 1859 lokale Tests und 10 paketierte API-Tests. Danach waren beide Builds, TypeScript und 42 iOS-Projektprüfungen erfolgreich.

## Streckentraining und Rangliste ab V183

Der Kandidat route_training_slots.sql synchronisiert private Streckenläufe mit der Erstellung und Annahme von Duellen. Ablauf nach 60 Sekunden, Erneuerung alle 15 Sekunden. Das Gerät reserviert einen Sicherheitsabstand von 5 Sekunden. Ein fehlender oder abgelehnter Auftrag, Zeitfehler oder Sitzungsverlust sperrt den Start oder beendet den Versuch. Bei einem Abbruch wird nur die ursprüngliche Reservierung freigegeben. Solo und Ghost verwenden diese Sperre bislang nicht, auch in Build 951. Die SQL-Prüfung ersetzt weder den Nachweis der tatsächlichen Installation noch den Test auf zwei Geräten.

In einer temporären PostGIS-Instanz bestanden die zehn neuen Konkurrenzfälle und die erneute Ausführung der acht Duellfälle sowie die kombinierte Prüfung von Rennabschluss, Datenschutz und Löschung. Der anschließend erweiterte Preflight mit 16 booleschen Ergebnissen einschließlich Spaltenrechten, Eindeutigkeit und Realtime-Isolation ist noch einmal vollständig zu prüfen. Vor einer Umstellung ausstehende Gerätesendungen und aktive Altrennen unabhängig abgleichen.

Die reguläre Rangliste verwendet list_beta_runnit_records für öffentliche 1v1-Zeiten aller Zeiträume. Kein geschätzter Rang außerhalb der ersten 100 Einträge. Die Sichtbarkeit eines Vergleichspartners wird nach Navigation erneut geprüft. Der Einstieg /leaderboard?classic=1 erhält die bisherige Ansicht. Die Archivdistanz öffnet sie ebenfalls.

TypeScript, regulärer und Street-Build, 42 iOS-Projektprüfungen sowie alle 340 lokalen Testdateien bestanden nach Anpassung der Tests an die neue Distanzspalte und die Ranglistenroute. Die API-Prüfung scheiterte in der Sandbox am Öffnen des lokalen Ports. Offen sind erneuter API-Lauf, scripts/qa-account-rankings.mjs und scripts/qa-route-training.mjs mit dist und separatem Ausgabeverzeichnis, Vergleich mit scripts/qa-v172-reference.mjs sowie der Duelllauf mit STREET_QA_REPLAY_GAP=1. Keine Freigabe für TestFlight aus diesen Ergebnissen ableiten.

## Kontakte ab V184

Die Kontakte unter /rivals?tab=contacts beruhen auf einem Paar aus zwei bestätigten Ergebnissen. Die Liste dient ausschließlich der Beziehung zum angemeldeten Konto. Eine fremde Kennung in der URL kann keine Aktion auslösen. Der Client verifiziert Sitzung und Konto, bindet den Auftrag an die letzte gelesene Version und wiederholt bei unklarer Antwort keine Änderung. Die Rückkehr aus dem Hintergrund lädt eine frische Liste. Anzeigenamen mit unzulässigen Zeichen erhalten einen neutralen Ersatz, ohne die Sperrfunktion der übrigen Liste zu beeinträchtigen. Die Version eines privaten Kontaktstopps bleibt auf der eigenen Seite, sofern sich kein gemeinsamer Kontakt und keine offene Anfrage ändern.

rival_contacts.sql und test_rival_contacts.sql sind Kandidaten für die isolierte PostGIS-Prüfung nach den Trainingssperren. Keine produktive Installation. Der Test legt synthetische Konten und historische Duelle an und rollt seine Änderungen zurück. Die Ausführung und der Browserlauf mit scripts/qa-account-contacts.mjs stehen aus. Keine Chat- oder Geräteabnahme.

Alle 342 Testdateien bestanden im lokalen Durchlauf. Darunter sind acht Adaptertests, drei Prüfungen der Kontaktdarstellung als HTML und drei für Rivals. Beide Builds, TypeScript und 42 iOS-Projektprüfungen bestanden. Wegen des blockierten Loopback-Ports wurden zehn API-Fälle mit `STREET_QA_IN_PROCESS=1 node scripts/street-qa-api.mjs` direkt gegen den Web-Testdienst im Speicher ausgeführt. Alle zehn bestanden. Das prüft die Handler und ihre Antworten. Die Standardprüfung über HTTP bleibt zusätzlich erforderlich.

## Privater Textchat ab V185

Im Kontaktbereich öffnet nur ein bestätigter Eintrag die Ansicht. Die URL trägt keine Gegenstellen- oder Nachrichten-ID. Der Serverkandidat verlangt bei jeder Seite und jedem Versand die angemeldete Person, eine aktive Sitzung, beide Konten, ein abgeschlossenes Duell und die aktuelle gemeinsame Kontaktversion. Vor dem Einfügen wird eine vorhandene Quittung abgeglichen. Die Grenze von 30 neuen Nachrichten pro Minute gilt über Kontakte hinweg. Eine abgewiesene 31. Nachricht entfernt den Entwurf nicht. Die letzten 30 Texte und ältere Seiten werden bei sichtbarem Chat alle zehn Sekunden nachgelesen, auch nach einem ungeklärten Versand. Kein Realtime-Abonnement für private Tabellen.

Der SQL-Kandidat entfernt beim Beenden der Beziehung den zugehörigen privaten Chat. Eine neue Verbindung beginnt leer. Dieser Vertrag ist vor einem Einsatz mit Meldungen, Moderation, Aufbewahrung und Datenschutz abzugleichen. Es wurde kein echtes Konto bearbeitet und keine Datenbank umgestellt. Noch offen sind die isolierte Ausführung von test_rival_messages.sql, der Browserlauf mit scripts/qa-account-chat.mjs, Geräteabnahme, Meldungen, Crew, Sprachnachrichten und geteilte Inhalte.

Lokal beide Builds, TypeScript, 42 iOS-Projektprüfungen und 10 direkte Handler-Tests bestanden. `node scripts/qa-offline-suite.mjs` prüft mit dem bestehenden TAP-Prüfer jede Datei einzeln, wenn der Sammellauf nur die Anzahl der Dateien ausgibt. Die erste Addition im parallelen Testskript meldete 1894. Die Wiederholung mit korrigierter Addition ergab 1899 bestandene Fälle in 343 Dateien. Keine Aussage über Netzwerk, WebKit oder das Verhalten im Freien.

## Gaststart ab V186

Der Eintritt über die unveränderte Wurzel wartet auf die Kontowiederherstellung. Die Rückkehr von einer Registrierung, URLs mit Suchparametern, Wiederherstellungslinks und Fehler bei der Anmeldung lösen kein automatisches Intro aus. Bei reduzierter Bewegung wird das Intro wie in V172 übersprungen. Öffentliche Navigation legt kein Supabase-Konto an und setzt keine Gastpräferenz. Die ausdrücklich gewählte Gastoption in der Anmeldung bleibt erhalten.

Die vorhandenen Originalaufnahmen der Titelkarte aus V172 und dem Studio-Durchlauf V179 waren bei 320 und 390 Pixel Breite jeweils pixelgleich. [Übersicht](review/v172-studio.webp). Diese Messung betrifft nur die beiden früher gerenderten Titelkarten. Die ergänzten Schritte in scripts/qa-account-login.mjs prüfen den neuen Weg ab Kaltstart mit und ohne Bewegungsreduktion. Für V186 steht der Browserlauf noch aus.

Das Offline-Testskript addiert die Fälle pro Datei nun erst nach abgeschlossenem Lesen. So überschreiben zeitgleich gelesene Zusammenfassungen keinen früheren Zählerstand. Zwei vollständige Läufe bestätigten je 1902 bestandene Fälle in 344 Dateien. TypeScript, beide Builds, 42 iOS-Projektprüfungen und zehn API-Fälle im Speicher bestanden.

## Simulatorstart ab V187

Die bisherige Bestätigung auf der Wurzelroute konnte der geladenen Oberfläche zuvorkommen. Der manuelle Job erwartet im frischen Simulator mit Standardbewegung beide Ansichten. Nach erfolgreichem Sensor-Bridge-Ping und synthetischer Keychain-Probe wartet die App auf das Intro mit Titelbild, Logo, geladenen Schriften und erreichbarer Starttaste. Der Simulator speichert das Bild und quittiert die Aufnahme. Erst dann löst das Skript die echte Schaltfläche im DOM aus. Home muss mit erreichbarem Rennlink und 50/60/100 m erscheinen. Die Prüfung erfasst keine echten Taps oder Sensorwerte.

Die Diagnose enthält zwei PNGs und eine Übersicht mit SHA, Modus und Bildprüfsummen. Größe, Hochformat, PNG-Prüfsummen und unterschiedliche Dateien sind technische Kriterien. Licht, Figuren, Typografie und Abstände anhand der Bilder bei gleicher Auflösung mit V172 vergleichen. Die Offline-Rangliste kann ohne Dienst keine Rekorde liefern. Ein einzelnes Home bei reduzierter Bewegung ist separat im Browserpfad vorgesehen und genügt dem vollständigen Simulatorlauf nicht.

Lokal bestanden beide Builds, TypeScript, 1906 Tests in 344 Dateien, 42 iOS-Projektprüfungen und zehn direkte API-Tests. Zwölf Fälle der Marker- und PNG-Auswertung mit vorhandenen V172-Browserbildern prüften unter anderem falsche Einmalkennungen, gleiche und beschädigte Bilder. Der erweiterte Login-Browsertest ist syntaktisch geprüft, seine drei URL-Ersetzungen passen zum erzeugten Bundle. Browserausführung, Swift-Kompilierung, neuer Simulatorlauf und Geräteabnahme bleiben offen.

## Meldeschutz ab V188

Die ungeschützte Nachrichtenfunktion aus V185 erhält keine direkte App-Berechtigung mehr. Erst der mit einer Meldeprüfung versehene Zugang im [SQL-Entwurf](../db/release-candidates/rival_reports.sql) kann Nachrichten lesen und senden. Vorgabe ist gesperrt. Die Meldefunktion muss mit den geprüften Parametern und Rechten vorhanden sein. Zusätzlich sind eine befristete Betreiberfreigabe, eine Aufbewahrungsdauer von 1 bis 30 Tagen, eine weniger als eine Stunde zurückliegende Bereinigung und keine abgelaufenen Fälle erforderlich. Das sind technische Grenzen für die Erprobung. Betreiber, Prüfung, Löschfristen und ein überwachter regelmäßiger Aufruf von `runnit_private.purge_expired_rival_reports()` sind vor echter Freischaltung festzulegen. Es wurde kein Zeitplan installiert. Eine abgelaufene Frist allein löscht keine Daten.

Im Chat kann man eine empfangene Nachricht auswählen, den Grund angeben und die Folgen vor dem Absenden prüfen. Abbrechen lässt einen ausstehenden eigenen Versand bestehen. Die Zugriffsprüfung läuft bei geöffnetem Formular weiter. Der Dienst prüft Anmeldung, Kontaktversion und Absender, entnimmt den Text selbst und sperrt den Kontakt in derselben Transaktion. Der übrige Verlauf wird beim Sperren für beide entfernt. Nur die gemeldete Nachricht, Fallgrund, Kontozuordnung, Referenzen und Fristen bleiben zur Prüfung. Beide Kontolöschungen entfernen den Fall. Eine unklare Antwort löst kein automatisches erneutes Absenden aus. Manuelles Wiederholen verwendet genau dieselbe Meldung.

Lokal bestanden 1914 Tests in 345 Dateien einschließlich der Adaptertests mit simulierten Antworten und der statisch gerenderten Bestätigung. TypeScript, beide Builds, 42 iOS-Projektprüfungen und zehn direkte API-Tests bestanden. [PostGIS-Rollback-Test](../db/release-candidates/test_rival_reports.sql) in die Schema-Prüfung aufgenommen, Ausführung offen. `node scripts/qa-account-chat.mjs dist /tmp/account-chat` ist syntaktisch geprüft. Bildschirmaufnahmen, Bedienung, reale Zustellung, Moderation und Löschbetrieb bleiben offen. Keine Live-Änderung.

## Sprintziel ab V189

Die bisherigen Kontoaufnahmen zeigten nach dem Lauf ein gesondertes Zeitfeld über der Bahn. Die reguläre App verwendet nun Zielfoto, Schrift, Abstände, Vergleichsbalken und Runner-DNA-Link aus dem V172-Ergebnis. Das Ziel bleibt eine Trainingsmessung. Der Account-Pfad liest keine Vorschau-Rangplätze und schreibt keinen zusätzlichen Verlauf. Ein ununterbrochener vollständiger relativer Verlauf und ein passender Zeitwert sind Voraussetzung für den Ghost-Vergleich. Bei weniger als 10 ms Abstand und bei widersprüchlicher Rundung zeigt der Ghost-Vergleich drei Nachkommastellen. Das ist keine Aussage über die Sensorpräzision.

Die Zeitkarte enthält Disziplin, Distanz, Zeit und den Hinweis auf ungeprüftes Training. Die Diagnose ist eine getrennte bewusste Aktion. Der bisherige Speicher- und Wiederholschutz, das Profil, die Sensorhinweise und der klassische Einstieg bleiben erhalten. Bei laufender Speicherung ist „Nochmal“ gesperrt. Die Browserprüfung für das Upgrade aus 951 kontrolliert zusätzlich die beiden Zielansichten, PNG, Diagnose, Replay und Neustart ohne weiteres Schreiben.

Lokal bestanden TypeScript, beide Builds, 1919 Tests in 346 Dateien, 42 iOS-Projektprüfungen und zehn direkte API-Tests. Der neue statische React-Test prüft die wirklichen Anzeigekomponenten in den drei aktiven Distanzen, einschließlich Gleichstand, Rückstand, fehlender Spur und unterbrochener Messung. Kein neuer Browser- oder iPhone-Bildnachweis. Den erweiterten Upgrade-Lauf bei 320 und 390 Pixel Breite, das iOS-Teilen, reduzierte Bewegung, Stummschalter und die Wirkung der Titelbilder noch überprüfen. Der Build meldet große Chunks und einen bereits statisch eingebundenen Replay-Import.

## Zeitkarte ab V190

Der iOS-Dialog für Solo und Ghost verwendet eine eigene Capacitor-Schnittstelle. Die Auswahl „Karte teilen“ erzeugt die Vorschau. Erst „Teilen oder sichern“ übergibt deren PNG. Der Aufruf bleibt auf der aktiven lokalen Trainingsseite. Der Dienst prüft eine einzelne PNG-Datei mit 1080 × 1080 Pixeln und höchstens 6 MiB. Er zeichnet das Bild ohne ursprüngliche Metadaten neu und reicht nur das Bild an die Systemauswahl. Die App schreibt keine temporäre Zeitkartendatei, fordert keinen Zugriff auf Fotos an und schickt keine Diagnose mit. Ein Abbruch lässt die Vorschau geöffnet. Der Webpfad behält Download und optionale Web-Share-Funktion.

Zwei zusätzliche Prüfungen setzen die drei nativen Plugins in einer synthetischen SceneDelegate-Vorlage zusammen und erkennen eine fehlende oder doppelte Registrierung. Die 44 iOS-Projektprüfungen, 1927 Tests in 348 Dateien, TypeScript, beide Builds und zehn direkte API-Tests bestanden. Die Bildübertragung wurde mit einer synthetischen PNG-Datei und simulierter Bridge geprüft. Die Swift-Tests für die Zeitkarte lesen den Quellcode. Swift-Kompilierung, ImageIO und UIKit wurden hier nicht ausgeführt.

Den regulären Zielbildschirm auf dem Gerät mit der V172-Referenz vergleichen. Zeitkarte bei deaktiviertem Netz prüfen. Vorschau schließen, erneut öffnen, Teilen abbrechen, erneut aufrufen, Hintergrundwechsel und Speichern in Dateien prüfen. Auf einem iPad zusätzlich die Verankerung der Auswahl kontrollieren. Im erhaltenen Bild Disziplin, Distanz, Zeit, Trainingshinweis, Farben, Ausrichtung und fehlende Kontodaten prüfen. Der Browser-Test erfasst zusätzlich die tatsächlichen Textaufrufe des Canvas. Er ist noch auszuführen.

## Duellnachweis ab V191

Der reguläre Browserlauf von V190 (`cb116fc7`) nutzte Chromium mit abgefangenen Anfragen und synthetischen Konten. [Gaststart](review/v190-intro.webp) von links nach rechts mit Titel V172, Titel V190 und Home V190. Vor der WebP-Kompression jeweils null abweichende Pixel beim Vergleich der Titel-PNGs bei 320 und 390 CSS-Pixeln mit reduzierter Bewegung. [60-m-Zielbilder](review/v190-sprint.webp) oben Solo, unten Ghost, links V182, rechts V190. Unabhängige Zeitverläufe. Der Abstand von 1 ms im Ghost-Lauf bleibt erkennbar. Die Zeitkarte zeigt nur die eigene Trainingszeit. Kein Nachweis durch eine signierte App.

Der Wechsel von 951 über Neustart und Kontowechsel bis zum Ghost sowie Login, Kontakte, Rangliste, Strecken und Duell mit GPS-Lücke liefen durch. Die Chatprüfung stoppte vorzeitig beim ersten Sendeversuch. Die Sichtbarkeit einer deaktivierten Wiederholung belegte keine verlorene Antwort. Separater Nachtest erforderlich. GitHub prüfte für V190 die SQL-Kandidaten in PostGIS und die Swift-Messlogik unter Linux. Simulator und signiertes Archiv wurden übersprungen.

V191 hält pro angezeigtem Rennen die bestätigte Zieldistanz, Rollen und ganzzahligen Zeiten fest. Ein Wechsel von matched zu completed verlangt ein neues vollständiges Ergebnispaar für den Sieg. Ein hängender Abruf verhindert das Verlassen des beendeten Rennens nicht. Teilantworten dürfen weder ein Ergebnis umkehren noch getrennte Läufe verbinden oder die eigene Zeit zum erneuten Senden freigeben. Der Verlust der Teilnahme entfernt die Anzeige. Bei inkonsistenter Rundung werden beide Zeiten in Tausendstelsekunden gezeigt. Keine Änderung von Messung oder Wertung. Im isolierten Stand bestanden 1.931 Fälle in 348 Dateien, 44 iOS-Projektprüfungen und zehn API-Fälle im Prozess sowie TypeScript und beide Builds.

## 1v1-Ziel ab V192

[Bildvergleich](review/v192-duel.webp) bei 390 × 844, von links nach rechts V172 aus dem ursprünglichen City-Archiv, der reguläre V190-Abschluss und V192. Oben 100-m-Sieg. Links unten ist die V172-Vorlage für eine Niederlage ein Ghost über 60 m. Die beiden rechten Bilder zeigen das unterlegene Gerät im 100-m-Duell mit unterbrochener eigener Aufzeichnung. Die Zeitwerte der unabhängigen Durchläufe unterscheiden sich. [Schmale Ansicht und Karten](review/v192-card.webp). Die gemeinsame Zielgrafik, Typografie, Zeitbalken und Runner DNA sind übernommen. Der reguläre Pfad hat eine eigene Kopfleiste, ein aufklappbares Replay und Diagnose. Revanche, Gesichter und Rangveränderung fehlen noch. Keine Demo-Werte einblenden.

Chromium mit reduzierter Bewegung und abgefangenen Anfragen. Im Git-Arbeitsbaum mit passenden Abhängigkeiten erzeugt `STREET_QA_FINISH=1 node scripts/qa-v172-reference.mjs /tmp/reference` 30 Bilder aus dem ursprünglichen Commit. Für den regulären Offline-Build `STREET_QA_REPLAY_GAP=1 node scripts/qa-account-duel.mjs dist /tmp/duel`. Beide Seiten prüfen bei 320, 390, 440 und 844 CSS-Pixeln die Trefferfläche und Sichtbarkeit beider Aktionen sowie Ergebnis, Abstand, Export und genau einen Schreibvorgang für Ready und Zielzeit je Konto. Für den Spieler mit GPS-Lücke bleibt das Replay gesperrt. Die 1080 × 1080 PNG-Datei trägt die eigene Zeit, Distanz und den Hinweis „ungeprüft“. Keine Namen, Koordinaten oder fremden Zeiten. Der iOS-Dialog prüft nun auch beim 1v1 den ursprünglichen Pfad bis zum Abschluss. Prüfung auf signierten Geräten offen.

Der erneute Lauf mit `qa-account-chat.mjs` bestand einschließlich unterbrochener Übermittlung, Nachlesen, Melden und Sperren. `qa-account-upgrade.mjs` bestand mit 951, Kontowechsel und 60 m Solo/Ghost. V192 bestand im isolierten Stand 1.939 Testfälle in 348 Dateien, 45 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Builds. Die echte Datenbank und Moderation bleiben unverändert.

## Wiederaufnahme ab V193

Eine gültige ausstehende Zielzeit liefert bei fehlendem aktivem Schlüssel nur den Hinweis auf das eigene Duell. Das Gerät übermittelt nichts automatisch. Vor Countdown, Wiederherstellung und dem Verwerfen einer Zielzeit nach Abschluss müssen Rollen, Distanz und Start zum gespeicherten Lauf passen. Fehlt die Distanz, wird kein 50-m-Lauf angenommen. Ändert die Ready-Antwort das Ziel, folgt eine Nachlese. Eine unbestätigte Abbruchmeldung für einen lokalen Hinweis erfordert die genaue Kontoabfrage. Solange eine Zielzeit aussteht, bleiben neues Hosting und Beitritt gesperrt. Der ursprüngliche Hinweis für einen alten Lauf erlaubt keine neue Auswahl seiner Distanz.

Beide Builds, TypeScript, 45 iOS-Projektprüfungen, zehn API-Tests im Prozess und nach Aktualisierung der veralteten Ready- und Realtime-Fixtures 1.945 Testfälle in 348 Dateien bestanden. Die Wiederherstellung auf zwei iPhones nach Netzverlust bleibt offen.

## Private Termine ab V194

V194 ergänzt unter Kontakte die Terminabstimmung für beidseitig bestätigte Rivalen. Es gibt einen offenen Plan je Kontaktpaar, mit einer Distanz von 50, 60 oder 100 m und bis zu vier vorgeschlagenen Zeitpunkten. Eingaben in lokaler Zeit werden als absolute Millisekunden geprüft. Der Empfänger stimmt genau einem Zeitpunkt zu. Beide Seiten können absagen. Der Client verwirft die Ansicht bei Sitzungswechsel oder Wechsel in den Hintergrund. Nach mehrdeutigem Versand ist nur die Nachlese möglich.

Der SQL-Kandidat `rival_duel_plans.sql` benötigt die Kontakt- und Sitzungsschutzfunktionen. Nur in disponibler PostGIS-Umgebung mit `test_rival_duel_plans.sql` prüfen. Keine Freigabe für echte Daten. Die private Tabelle ist aus Realtime ausgeschlossen. Der Aufruf `runnit_private.cleanup_rival_duel_plans(100)` ist für postgres vorgesehen und bisher nicht eingeplant. Unbeantwortete Zeiten verfallen mit der letzten Option, Zusagen eine Stunde nach dem Termin. Der Bereinigungslauf entfernt dann die Termindaten. Die Empfangsbestätigung zum Schutz vor verzögerten Wiederholungen ist 25 bis 49 Stunden nach der letzten Option zur Löschung fällig. Kontaktentzug entfernt die zugehörigen Einträge. Vor Aktivierung Bereinigung und Zugriffsprüfungen nachweisen. Kein öffentlicher Eintrag, keine Positionsübermittlung und kein Rennstart durch die Zusage.

Offline mit `node scripts/qa-account-plans.mjs dist /tmp/plans` acht Ansichten je 320 und 390 Pixel durchlaufen. Einschließlich unterbrochener Zusage, erneuter Abfrage, Absage, Hintergrund und Kontowechsel. Auch Duell mit GPS-Lücke, Kontakte und Chat bestanden. Anschließend den kompakten Kopfbereich auf schmalen Geräten angepasst. Der finale lokale Stand bestand beide Builds, TypeScript, 45 iOS-Projektprüfungen, zehn API-Fälle im Prozess und 1.956 Testfälle in 349 Dateien. Eine private Startfreigabe fehlt noch.

## Simulator und Replay ab V195

[Simulator 49245181050](https://github.com/Tokioace/Runnit/actions/runs/49245181050) für V192 `fb40a528` unter macOS. Unsignierter Offline-Build der bestehenden App. Kompilierung, Start vom Intro bis Home, Sensorbrücke und synthetischer Keychain-Rundlauf erfolgreich. [Prüfsummen](review/v192-simulator.json) gegen beide 1206 × 2622 PNG-Dateien aus Artefakt 16732051441 geprüft. [Vergleich](review/v192-simulator.webp) von links nach rechts Titel V172 in Chromium, Titel und Home V192 im iOS-Simulator und erste Korrektur V196 in Chromium. Die Abstände von Statusleiste, Kamera und Home-Indikator ändern den Bildausschnitt. Der rechte Screenshot zeigt einen anderen Distanzzustand. Keine reale Sensor-, Konten- oder TestFlight-Abnahme.

[Replay](review/v195-replay.webp) oben V172 aus dem City-Archiv, V192 und V195 beim 1v1-Sieg. Unten Solo aus dem City-Archiv und reguläres Solo und Ghost nach Wechsel von 951. V195 zeigt das pausierte Replay direkt bei vollständigem eigenem Verlauf und passender gespeicherter Zeit. Theater, Zwischenzeiten, Pause und Neustart ohne weitere Speicherung geprüft. Bei GPS-Lücke kein Player. [Terminabstimmung](review/v194-plans.webp) aus dem synthetischen Test mit lokaler Browserzeitzone. Alle fünf regulären GitHub-Workflows von V194 einschließlich [SQL-Test](https://github.com/Tokioace/Runnit/actions/runs/49246743851) bestanden.

### Gesperrter Standort im Offline-Simulator

Der zusätzliche Nachweis bleibt bis zum ersten erfolgreichen macOS-Lauf offen. Den bestehenden manuellen Simulatorlauf mit geprüftem SHA und ausschließlich `build_simulator=true` verwenden. Der Debug-Build läuft auf einem frischen Simulator mit lokaler Ad-hoc-Signatur. Keine Apple-Zugangsdaten, kein TestFlight und kein Backend mit Konten. Der bisherige V192-Nachweis behält sein Format v2. Auch der separat konfigurierte synthetische Modus bleibt bei Intro und Home.

Für den Offline-Lauf entzieht `smoke-ios-preview.sh` nur diesem Simulator und `app.runnit.ios` vor dem Start die Standortfreigabe. Nach Sensor-Ping, synthetischem Keychain-Rundlauf und beiden bestätigten Bildschirmaufnahmen prüft Swift die tatsächliche Ablehnung durch Core Location. Nur bei gültiger Simulator-Nonce, zusätzlichem Startflag und Offline-Konfiguration wechselt der Test auf die bestehende Gastseite `/native-sensors` und betätigt „Sensortest starten“. Die Brücke prüft denselben Berechtigungswert, den die reguläre Startlogik verarbeitet. Jede andere Berechtigung einschließlich „noch nicht entschieden“ beendet den Test vor einer Anfrage oder Messung.

Im Artefakt `runnit-ios-smoke-diagnostics` müssen `result.json` mit Schema `runnit-ios-smoke-v3`, dem geprüften Commit und `locationAuthorization=denied` sowie drei verschiedene, gleich große Hochformatbilder mit passenden Prüfsummen vorliegen. `denied.png` auf sichtbaren Hinweis „Standortzugriff verweigert“, aktiven Startknopf, deaktiviertes Beenden und fehlende Messwerte prüfen. Der Nachweis betrifft die lokale Sensor-Diagnose. Der angemeldete Sprint, die Standortabfrage von WebKit und physische GPS- oder IMU-Messungen bleiben separat zu prüfen.

## Platz für Home ab V196

In V192 überdeckte die Navigation im Simulator den unteren Teil der Rangliste. V196 zieht die oberen und unteren Systemabstände anteilig von den Bildflächen ab. `qa-account-login.mjs` prüft die Unterkante und die tatsächlichen Klickziele bei einem simulierten Ausfall der Rangliste für 390 × 844, 393 × 852, 402 × 874 und 430 × 932. Bei allen vier Chromium-Größen blieben 16 CSS-Pixel zwischen Reaktionsstart und Navigation. Offline- und Street-Build, TypeScript, 1.956 Fälle aus 349 Dateien, 45 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden.

[Zweiter Simulatorlauf](https://github.com/Tokioace/Runnit/actions/runs/49248014066) bei `4f51578c` erfolgreich. [V192 und V196 im direkten Vergleich](review/v196-simulator.webp) zeigen links Home vor und nach der Korrektur, rechts beide Intros. Beide Aktionen der Rangliste liegen jetzt oberhalb der Navigation. [Commit und Prüfsummen](review/v196-simulator.json) mit beiden heruntergeladenen PNGs abgeglichen. Sensorbrücke und synthetischer Keychain-Rundlauf bestanden. Offline-Simulator ohne Signierung und Upload.

## Privater Check-in ab V198

V197 schützt die ausstehende Zielmeldung vor Solo und Ghost. Ein direkt zugeordnetes Duell löst für Beteiligte die bestehende Wiederaufnahme aus. V198 ergänzt nach beidseitiger Terminzusage den [Check-in, die Wartephase und den Weg zur Lobby](review/v198-check-in.webp). Maximal 90 Sekunden warten, höchstens eine Stunde vor oder nach dem Termin. Keine Standortübertragung, öffentliche Ausschreibung oder automatische Ready-Bestätigung. Bei Rückkehr ohne sichtbaren Termin führt „Aktives Duell suchen“ zur regulären Wiederaufnahme.

`scripts/qa-account-plans.mjs` prüfte in Chromium bei 320 und 390 Pixeln mit abgefangenem Verkehr zwei unterschiedliche Verbindungsabbrüche. Beim ersten erreichte die Ankunft den simulierten Dienst nicht. Erst nach Statusprüfung und erneutem Tippen verwendete die App denselben Beleg. Beim zweiten ging die Antwort nach Speicherung verloren. Die Statusprüfung erlaubte daraufhin den Widerruf. Nach einem neuen Check-in führte eine reine Abfrage zur Lobby. Belege liegen pro Anmeldung und Kontakt im Arbeitsspeicher. Die Screenshots zeigen synthetische Konten. Der separate Test `qa-account-duel.mjs` prüfte auch die abgewiesene Archivdistanz und 50, 60 und 100 m. Offline- und Street-Build, TypeScript, 1.969 Fälle aus 350 Dateien, 45 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden.

Der SQL-Kandidat `rival_duel_start.sql` benötigt die vorherigen Termin-, Sitzungs- und Rennsperren. Prüfung über `test_rival_duel_start.sql` ausschließlich in der isolierten PostGIS-Umgebung. Die reguläre Datenbank wurde nicht verändert. Unabhängige Geräte und Verbindungen bleiben zu prüfen.

## Parallele Ankünfte ab V199

Der [isolierte V198-Lauf](https://github.com/Tokioace/Runnit/actions/runs/49249927670) einschließlich Rollbacktest für private Ankünfte war erfolgreich. Der zusätzliche Test `test_rival_duel_start_race.sh` verwendet vier Verbindungen in der flüchtigen Testdatenbank. Er prüft konkurrierende Ankünfte, einen Trainingsstart und ein öffentliches Angebot, beobachtet die tatsächlichen Sperren und verlangt genau einen privaten Treffer. Der manuelle Simulatorlauf verlangt jetzt zusätzlich die oben beschriebene verweigerte Standortfreigabe. Offline- und Street-Build, TypeScript, 1.972 Fälle aus 350 Dateien, 45 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden.

## Revanche und Realtime ab V200

[Vergleich bei 390 Pixeln](review/v200-rematch.webp) von links nach rechts mit V172 aus dem City-Archiv, V198 und V200 beim regulären Sieg sowie dem neuen Weg zum Termin. Das eigene Bild kommt wie in V172 aus dem lokalen Creator. Das Emblem des Gegenübers beruht nur auf dem sichtbaren Namen. Alte E-Mail-Adressen, IDs und Steuerzeichen werden im Zielvergleich ausgeblendet. Demo-Platzierungen und ungeprüfte Bestzeiten entfallen. Der Zurück-Pfeil bleibt erhalten.

`qa-account-duel.mjs` prüfte beide Seiten bei 390, 320, 440 und 844 Pixeln mit abgefangenem Netzwerk. Im ersten Lauf waren beide Kontakte bestätigt, eine Aufzeichnung hatte eine simulierte GPS-Lücke. Nach einem 100-m-Duell führte „Revanche“ auf beiden Seiten zum passenden Kontakt mit 100 m, leerer Uhrzeit und deaktiviertem Senden. Keine Kennung in URL oder Navigationszustand. Der getrennte Lauf mit `STREET_QA_REMATCH_BLOCKED=1` zeigte auf beiden Seiten „Zur Karte“. Keine Revanche bei Archivdistanz. Der erste Navigationsversuch verlor die Auswahl bei einem verzögerten Routenwechsel. V200 löscht sie beim tatsächlichen Verlassen des Plans oder Anmeldewechsel.

[Realtime-Test](review/v200-realtime.webp) mit `qa-account-realtime.mjs` bei 320 und 390 Pixeln. Der reguläre SDK-Kanal empfängt lokal nachgebildete Phoenix-Nachrichten. Eine fremde Lobby bleibt unsichtbar. Die eigene öffnet erst nach autorisierter Abfrage, mit 60 m und null Bereitschaftsmeldungen trotz abweichender Nachricht. Nach Verbindungsabbruch genügt die leere Liste allein nicht zum Schließen. Erst die exakte Abfrage bestätigt die verpasste Absage. Keine Schreiboperation. Dies prüft den Client, der Dienst und zwei unabhängige iPhones stehen aus.

Offline- und Street-Build, TypeScript, 1.974 Fälle aus 350 Dateien, 45 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Die Browserbilder stammen aus dem Stand vor dem Auslagern der unveränderten Namensprüfung in eine einzeln getestete Funktion.

## Unterbrochene Zielbestätigung beim Update ab V201

Der Chromium-Job in `.github/workflows/street-browser.yml` baut zuerst den unveränderten Quellstand `42b5e79a` mit dem Offline-Ziel. Erst danach erhält der separate Simulatorversuch seinen Testzugang. Im ersten Test den Abruf des Ergebnisses bis zur sichtbaren Fehlermeldung sperren. Beim Wechsel in die neue App und bei der Rückkehr ins ursprüngliche Konto müssen die Statusabfragen direkt das betroffene Duell laden. Die Abrufe dürfen keine Liste neuer Duelle und keine weitere Zielmeldung auslösen. Die vier synthetischen Ansichten liegen nach Erfolg in `street-951-finish-review`. Ein echter Installationstest bleibt erforderlich.

`node scripts/qa-account-upgrade-finish.mjs /tmp/web951 dist /tmp/upgrade-finish` mit den Offline-Webbuilds der bestehenden Version 951 und des regulären Kandidaten. Der Test lässt den alten Build die bereits zugeordnete historische Distanz mit synthetischen Positionswerten beenden. Der simulierte Server erfasst die Zielmeldung und bricht die Antwort ab. Der Test schreibt die ausstehende Meldung nicht selbst. Die Prüfung vergleicht unter derselben Browseradresse die gespeicherten Zeiten, Distanz, Konten und Duell-ID. Es gibt genau einen Ready-Aufruf und eine Zielübermittlung, beide im alten Build.

[Wiederaufnahme](review/v201-upgrade.webp) von links nach rechts mit unbestätigtem Ziel in 951, gesperrtem Einzelstart nach dem Wechsel, bestätigter eigener Zeit und abgeschlossenem Ergebnis im Archiv. Ein Tipp auf die hervorgehobene Aktion führt zum Duell. Der erste Ergebnisabruf scheitert. Erst die bestätigte Abfrage zeigt die gespeicherte Zeit. Ein zweites Konto erhält keinen Einblick. Die ausstehende Meldung verschwindet nach dem bestätigten Ergebnis und die aktive Duell-ID nach Schließen des Ergebnisses. Beim Neustart erscheint kein altes Rennen. Der Einzelstart ruft vor Klärung keine Ortung auf. Neue Ziele bleiben 50, 60 und 100 m.

[Oberfläche vor und nach der Korrektur](review/v201-actions.webp) mit zwei separaten Testläufen. Links führt bei ausstehendem Ergebnis die Hauptaktion zum Duell. Rechts nutzt der Archivvergleich die ganze Breite. Diese Browserprüfung ersetzt keine Installation über TestFlight mit bestehender iOS-Keychain.

[Simulator V199](https://github.com/Tokioace/Runnit/actions/runs/49250326280) erreichte Intro und Home, scheiterte am Marker für die verweigerte Standortberechtigung. Die Aufnahme zeigte die Sensor-Diagnose noch vor Betätigung. Das deaktivierte „Beenden“ hat absichtlich 50 Prozent Deckkraft. V201 akzeptiert diesen Wert ausschließlich für diese deaktivierte Taste. Die aktive Taste, Statusmeldung und alle Vorfahren müssen weiterhin mindestens 95 Prozent Deckkraft haben. Der Rückweg liegt im korrigierten Layout unterhalb des oberen Systembereichs. Die native Prüfung verlangt unverändert eine echte Ablehnung durch Core Location im Simulator. Offline- und Street-Build, TypeScript, 1.974 Fälle aus 350 Dateien, 45 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden.

## Privates Postfach ab V202

[Home, Kontakte, Chat und Home nach dem Lesen](review/v202-inbox.webp). In der regulären App lädt die Glocke nur Summen. Bei zwei ungelesenen Nachrichten, einer Kontaktanfrage und einem Terminvorschlag zeigt sie vier Hinweise. Die Kontaktliste ordnet die Zähler nur dem passenden bestätigten Kontakt mit derselben Revision zu. Nach dem Lesen bleiben die beiden Anfragen erhalten.

Der Client verwendet pro sichtbarer Ansicht höchstens eine laufende Abfrage, aktualisiert nach 30 Sekunden und verwirft die Daten beim Ausblenden. Bei fehlendem Dienst bleiben die übrigen Funktionen nutzbar. Die Lesemarkierung betrifft ausschließlich den eigenen Zähler. Der Client prüft Fokus, Sichtbarkeit und Treffer im Textbereich mit 1,2 Sekunden Abstand. Die jüngste sichtbare eingehende Nachricht aus der geladenen Seite bestimmt die Leseposition. Ein Konto kann den Lesestand der anderen Person nicht abfragen. Keine Nachrichtentexte, Kontaktkennungen oder Lesepositionen im Browser-Verlauf oder dauerhaften Postfachspeicher des Clients.

`scripts/qa-account-inbox.mjs` durchlief bei 390 und 320 Pixeln den regulären Einstieg mit abgefangenem Netzwerk. Auf dem kleinen Bildschirm lagen zuerst 30 eigene Antworten vor den beiden eingehenden Nachrichten. Erst beim Lesen der früheren Seite erfolgte genau eine Bestätigung. Auch die neun weiteren Browserläufe für Kontakte, Chat, Termine, Anmeldung, Home, Rangliste, Studio, Strecken und den Wechsel von 951 bestanden mit simuliert fehlendem Postfachdienst. Offline- und Street-Build, TypeScript, 1.985 Fälle aus 351 Dateien, 45 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden.

`db/release-candidates/rival_inbox.sql` und der Rollbacktest setzen die privaten Vorstufen voraus. Das Nachrichtenregister benötigt bei Installation eine Schreibsperre. Nur im isolierten PostGIS prüfen. Bei fehlender Moderationsfreigabe werden keine Nachrichtenzähler geliefert. Kein Live-Rollout und keine Push-Benachrichtigung.

## Simulator und Speicherwechsel ab V203

[GitHub-Lauf V201](https://github.com/Tokioace/Runnit/actions/runs/49253632794) auf `4d1f0b21` bestand mit frischem Simulator. Core Location meldete verweigerten Zugriff. Sensorbrücke, Schlüsselbund-Rundlauf und drei Bildprüfsummen wurden geprüft. [Bildvergleich mit dem Fehlversuch V199](review/v201-simulator.webp) und [Beleg](review/v201-simulator.json). Der [isolierte SQL-Lauf V202](https://github.com/Tokioace/Runnit/actions/runs/49255438444) bestand separat.

Der manuelle Offline-Simulatorjob baut nun zusätzlich 1.0 (951) aus `42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5` mit unverändertem Swift-Code. Nur die alte Vorschau erhält eine Web-Prüfroutine. Sie schreibt eine zufällige Kennung über den damaligen nativen Schlüsselbund in einen eigenen Testschlüssel und verknüpft diese mit einer offenen historischen Zielbestätigung im Webspeicher. Der neue Build wird ohne Deinstallation über denselben Bundle-Identifier installiert. Er muss die Kennung, den offenen Lauf, die Kontozuordnung und die Effektlautstärke wiederfinden. Eine erneuerte Installationsmarke, eine abweichende Quelle oder ein veralteter Nachweis lassen den Test scheitern. Der Bericht enthält keine Kontodaten oder Standorte.

Lokal bestanden 2.000 Testfälle in 353 Dateien, beide Webbuilds, TypeScript, 45 iOS-Projektprüfungen und zehn paketierte API-Tests. Die lokalen Shell-Tests simulieren die Apple-Werkzeuge. Der [GitHub-Lauf V203](https://github.com/Tokioace/Runnit/actions/runs/49256528817) hat beide Builds auf demselben Simulator ohne Deinstallation geprüft. [Bericht](review/v203-simulator.json) mit den beiden Commit-IDs, upgrade951=true und drei überprüften SHA-256-Prüfsummen. [Bildfolge](review/v203-simulator.webp) mit Intro, Gast-Home und verweigertem Standort. Der synthetische Schlüssel ist absichtlich von einer echten Anmeldung getrennt. Die Erneuerung einer echten Supabase-Sitzung, die Schlüsselbundrechte des signierten Builds und das Update über TestFlight benötigen eigene Nachweise.

## Streckensuche ab V204

[Bildvergleich](review/v204-routes.webp) in Chromium bei 390 × 844. Oben die Übersicht, unten derselbe synthetische Fußweg. Von links nach rechts Original V172 (`1a000eda`, `STREET_QA_ROUTES=1 node scripts/qa-v172-reference.mjs`), regulärer Einstieg V202, regulärer Einstieg V204. V172 zeigt die Rückfallansicht ohne WebGL. Der reguläre Einstieg zeigt die lokale Skizze bis zur Kartenfreigabe. Beide verwenden die Kopfzeile, die Suchleiste, die Wegdarstellung und den Versionskopf gemeinsam. Die Kontofassung zeigt eigene Strecken und Rundkurse. Öffentliche Suche, Rekorde und Freigaben sind noch offen.

`scripts/qa-account-routes.mjs` prüft 320, 390, 440 und 844 Pixel Breite, bei 390 zusätzlich privaten Speicher mit Testkonto, Namenssuche, Filter und nähere Startpunkte. Nach einem Abbruch darf der verspätete erste Fix die Liste nicht mehr beeinflussen. Das Entfernen der Entfernung stellt die Reihenfolge wieder her. Weder URL noch Webspeicher enthalten den Standort. Bei Konten gilt die Kartengrenze von ±60 m und unter 30 Sekunden. Beim Verbergen oder Sitzungsende wird der Fix verworfen. Die Auswertung bleibt auf dem Gerät.

2.006 lokale Testfälle in 354 Dateien, TypeScript, beide Webbuilds, 45 Projektprüfungen, zehn API-Tests und neun synthetische Trainingsfälle bestanden. Keine reale GPS- oder Kartenabnahme.

## Ghost im Streckentraining ab V205

[Bildfolge](review/v205-training.webp) aus dem regulären Offline-Build mit Testkonto. Die erste Zeile zeigt die getrennten Einwilligungen für Verlauf und Vergleich sowie das Training. Darunter folgen Ziel, Replay der ersten Zeit und Löschbestätigung. `scripts/qa-route-training.mjs` prüft zehn Szenarien mit simuliertem GPS. Der erste Lauf über 111,2 m in 18,00 s wird ausdrücklich gemerkt. Der schnellere zweite Lauf in 10,80 s bleibt ohne Einwilligung aus dem Verlauf. Bis einschließlich 30 m Differenz bleiben sowohl Anzeige als auch Coach bei der V172-Regel für unsichere Vergleiche. Der Test prüft beide Seiten der Grenze. Die Zeiten sind Schätzungen bis zum letzten Messpunkt, ohne Wertung.

Im Arbeitsspeicher bleiben pro Anmeldung höchstens 25 Versionen, je fünf Zeiten und eine Bestspur aus maximal 4.096 Paaren aus Metern und Millisekunden. Die Spur enthält keine absoluten Zeit- oder Ortsangaben. Abmeldung, Neuladen und bestätigte Löschung der Version entfernen auch den Verlauf. Das Training verwendet weiterhin die serverseitige Platzreservierung. Keine Erweiterung der Supabase-Schreibrechte. Lokal bestanden 2.013 Fälle in 355 Dateien, beide Builds, TypeScript, 45 iOS-Projektprüfungen, zehn API-Tests und fünf Browserdurchläufe für die Streckenverwaltung. Die Geräteabnahme bleibt offen.

## Höhenprofil ab V206

[Gerenderter Vergleich](review/v206-terrain.webp) des originalen V172-Entwurfs, der privaten Version im regulären Einstieg und des geöffneten Höhenprofils. Die Höhen sind Testdaten. Im Editor und in den Details erscheint das gemeinsame V172-Profil. Erst „Höhen von AWS laden“ sendet eine Anfrage. Der Hinweis davor erklärt, dass IP-Adresse und grobe Lage aus Kachelkennungen erkennbar sein können. Maximal acht aufeinanderfolgende Kacheln mit je 1 MiB und 15 Sekunden Frist für die gesamte Anfrage. Sitzungsende beendet laufende Arbeit.

`scripts/qa-account-routes.mjs` fängt alle Anfragen ab und prüft an einer synthetischen Kachel Abbruch, ungültige Antwort, erneutes Laden, den letzten Streckenpunkt und Kontowechsel. Fünf Browserfälle für die Strecken, zehn für das Training, 2.018 lokale Tests in 355 Dateien, TypeScript, beide Webbuilds, 45 Projektprüfungen und zehn API-Tests bestanden. Keine Abnahme des Kartendienstes oder echter Geländewerte.

## Paketgrenze ab V207

Kontrollversuch mit ausgeschaltetem `VITE_IOS_PREVIEW_SMOKE`, fiktivem Projekt und lokaler Konfiguration. V206 enthielt weiterhin die JavaScript-Kennungen für den inaktiven Simulator-Rundlauf und die 951-Probe. Die statische Bedingung am Aufruf in `App.tsx` entfernt das Modul aus dem V207-Gerätebuild. `verifyPreviewBundle` weist das frühere Paket zurück und akzeptiert das neue. Auch ein übrig gebliebenes Skript in einem Unterverzeichnis führt zum Abbruch. Der reguläre Offline-Simulatorbuild enthält die erwarteten Prüfkennungen weiterhin. 2.019 lokale Fälle in 355 Dateien, beide Webbuilds, TypeScript, 45 iOS-Projektprüfungen und zehn API-Tests bestanden. Keine Signierung und kein Apple-Upload.

## Zwei Konten ab V208

[Aufnahmen](review/v208-duel.webp) aus `STREET_QA_DUEL_60=1 STREET_QA_REPLAY_GAP=1 node scripts/qa-account-duel.mjs dist <Ausgabe>`. Beide synthetischen Konten finden denselben 60-m-Lauf nach dem Neueinstieg ohne WebSocket. Der erste Client liest den verlorenen Zielbeleg über REST nach. Beide erhalten das bestätigte Paar. Die unterbrochene eigene Aufzeichnung beim zweiten Konto verhindert dort ein Replay. Die Revanche übernimmt 60 m, ohne etwas zu senden. Auf der Rangliste erscheint nur das vom simulierten Dienst freigegebene Konto. Der Gegenlauf mit `STREET_QA_REMATCH_BLOCKED=1` prüft die Sperre.

Lesende Katalogprüfung RUNNIT-BETA am 14.12.2026 ohne Zugriff auf Nutzerdatensätze. Die Realtime-Publikation enthält Duelle. Die Funktionen für Ergebnisabgabe, Ergebnisabruf und die globale Zeitentabelle sind mit authentifizierter Rolle grundsätzlich aufrufbar. Die 60-m-Kennung, die gemeinsame Startplatzprüfung und die 60-m-Erweiterung der Ghost-Distanzprüfung fehlen. Für die authentifizierte Rolle waren keine aufrufbaren Kandidaten für Serveruhr, private Strecken, Trainingsplatz, Kontakte, Planung, privaten Start, Chat, Postfach oder Meldungen feststellbar. Das ist eine Bestandsaufnahme anhand von Namen und Rechten. Die vollständige Funktions-, Richtlinien- und Geräteprüfung bleibt erforderlich. Keine Änderung am Dienst.

## Revancheprobe ab V209

Nur der rücksetzbare CI-Zweig von `scripts/build-release-rehearsal.py` erzeugt die zusätzliche Probe. Zwei synthetische Bestandskonten, ein historisches Ergebnispaar und ein belegter Trainingsplatz bestehen vor dem Einspielen der privaten Revanchefunktionen. Die Probe kontrolliert fremde Sitzungen, alte Clients und die gegenseitige Sperre von Training und Duell. Nach Freigabe soll genau eine private Paarung ohne Startort und ohne automatische Bereitschaft entstehen. Die Prüfung vergleicht anschließend die vorherigen Daten und setzt beide Prüfschritte zurück. Der Commitpfad bleibt unverändert. 16 Python-Tests bestanden. Der [isolierte SQL-Lauf](https://github.com/Tokioace/Runnit/actions/runs/49260744455) bestätigt Paarung, erhaltenen Altbestand und Rollback mit der Meldung `[partial-rematch]`.

## Kontostart ab V210

Der manuelle Offline-Simulator erhält eine isolierte Quellkopie des gewählten Commits mit eigenen Ausgabedateien. Das reguläre Supabase-SDK verwendet dort einen lokalen Antwortadapter. Die WebView darf Netzwerkressourcen nur vom gebündelten Ursprung laden. Die App prüft zunächst unverändert den Gaststart nach 951 und die verweigerte Standortfreigabe. Danach erzeugt ein eigener Start eine kurze synthetische Sitzung. Ein weiterer Prozess muss sie ohne erneutes Setzen aus dem Schlüsselbund übernehmen. Erst nach den Bildern von Home, Sprint und Profil wird die Sitzung lokal abgemeldet und der geleerte Schlüssel kontrolliert. Die einmalige Testkennung von 951 muss dabei erhalten bleiben.

Die Kontoaufnahmen prüfen ein neues synthetisches Konto im Kandidaten. Echte Apple-Schlüsselbundrechte, echte Supabase-Sitzungserneuerung über den Versionswechsel und reale Nutzerhistorien bleiben offen. Die Diagnosen enthalten weder Sitzungstoken noch reale Kundendaten. Bei einem Fehler des Kontotests bleibt der separate Nachweis des früheren Speicherwechsels auswertbar.

Lokal geprüft mit zwei unabhängigen JavaScript-Starts und nachgebildeter Brücke in Chromium. Für diesen Vorabtest wurde ausschließlich im Browser die Herkunftsprüfung auf den abgefangenen lokalen Testursprung umgelegt. Der Simulator selbst verlangt weiterhin `capacitor://localhost`. Das simulierte Gerätepaket blieb frei von Prüfroutinen. Die Ausführung auf macOS steht noch aus.

## Privater Kalender ab V211

Die reguläre App lädt die Kontaktliste und den privaten Kalender beim Öffnen der Terminübersicht. Die Antwort muss zur aktuellen Sitzung, Kontaktversion und Paarung passen. Keine Kontakt-ID oder Einladung im Link. Ein Eintrag öffnet den separat neu gelesenen Plan. Die Übersicht hat keine Schreibrechte, startet weder GPS noch Check-in und markiert keine Nachrichten als gelesen. Für Zeitangaben gilt die Gerätezeitzone. Der Server entscheidet weiterhin über gültige Fenster. Auf dem Server fehlt der Vertrag bis zu einer separat geprüften Einführung.

`scripts/qa-account-calendar.mjs` prüft mit synthetischen Konten den Wechsel von einem offenen Vorschlag zur inzwischen bestätigten Uhrzeit, abgelaufene Optionen, Kontaktwechsel, fehlende Berechtigung, fehlende Funktion, Hintergrund und Kontowechsel. Die erste Terminzeile muss bei 320 × 568, 390 × 844 und 844 × 390 vollständig erreichbar sein. Die [Querformatprobe](review/v211-landscape.webp) zeigt den ersten Entwurf und den verkürzten Kopf im selben Browser. Der Kontakttest wartet vor dem Austausch des simulierten Kontos auf die Antwort zur letzten Postfachabfrage der ursprünglichen Sitzung. Die gesamte SQL-Probe läuft unter `ROLLBACK` im leeren Testprojekt.

[Gerenderter Vergleich](review/v211-calendar.webp) von links nach rechts zeigt den leeren Bereich „Termine“ der festgeschriebenen V172 (`STREET_QA_SOCIAL=1 node scripts/qa-v172-reference.mjs`), den leeren regulären Kalender, die drei Gruppen und die nach erneuter Abfrage bereits bestätigte Anfrage. Identisches Motiv und Terminlayout, abweichender Titel und eigene Aktionsleiste. Browserprobe ohne Gerätefreigabe. Beide Web-Builds, TypeScript, 2.040 lokale Tests in 359 Dateien, 45 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden.

## Private Crews ab V212

Der reguläre Einstieg verwendet die V172-Szene und den gemeinsamen Reiterstil. Der [Vergleich](review/v212-crews.webp) zeigt links das Original aus `1a000eda`, daneben die leere Crew-Übersicht des regulären Kontos, die Einladung und die Ansicht nach Beitritt. Die Links führen zu den vorhandenen Kontofunktionen. Die Hinweise des isolierten Tutorials fehlen hier. [Querformat](review/v212-social.webp) zeigt den Abstand im ersten Entwurf, den korrigierten Mitgliederbereich und die ebenfalls korrigierte Terminliste. Alle Aufnahmen stammen aus Chromium mit synthetischen Daten.

Der neue Vertrag sieht bis zu zwölf Personen und acht Crews einschließlich Einladungen vor. Einladung nur bei paarweise bestätigtem Kontakt und beidseitigem Duellnachweis. Vor dem Beitritt sind nur die Leitung und der feste Titel „Private Crew“ sichtbar. Eine offene Einladung kann durch einen Kontaktabbruch kein bestehendes Mitglied entfernen. Bei Kontaktverlust zwischen zwei Gästen mit gleicher Rolle verlieren beide ihren Platz, die Leitung bleibt bestehen. Nach Ablehnen, Verlassen, Entfernen oder Auflösen gilt für dieselbe Leitung und Person eine Sperre von 24 Stunden über alle Crews hinweg.

`scripts/qa-account-crews.mjs` prüft die Rollen mit zwei simulierten Sitzungen, 16 Änderungsversuchen, Hintergrundwechsel, veralteter Revision, verlorener Antwort, vorzeitigem Wiedereinladen und unerlaubten Mitgliederdaten. Nach unbestätigter Mutation ist ausschließlich ein neues Lesen möglich. Keine Speicherung der Crew in URLs oder Webspeichern. Die Prüfung erfolgt bei 320 × 568, 390 × 844 und 844 × 390. `db/release-candidates/test_rival_crews.sql` ist für eine gesonderte Wegwerf-Datenbank mit Rollback bestimmt.

Vor einem echten Einsatz sind die implizite Bestätigung gegenseitiger Kontakte bei erfolgreicher Einladung, Moderation und Meldung von Crew-Namen nach Beitritt sowie Bereinigung abgelaufener Sperren zu prüfen. Die Crew-Funktion ist im realen Backend nicht freigeschaltet. Der direkte private Chat bleibt separat abgesichert. Crew-Chat, Gruppenplanung und Crew-Rangliste folgen getrennt.

Beide Web-Builds, TypeScript, 2.053 lokale Tests in 360 Dateien, 45 iOS-Projektprüfungen und zehn paketierte API-Tests im Prozess bestanden. Keine Geräte- oder Serverfreigabe.

## Startseite und Bildvergleich ab V213

[Home bei 390 und 320 Pixeln Breite](review/v213-home.webp) zeigt je Zeile die Referenz, V211 und V213. Die Rivalenkachel öffnet bei leerem Postfach die private Terminübersicht. Meldungen führen weiter zu den Kontakten. Das Plus öffnet die Crews, ohne deren Daten bereits auf Home anzufordern. Die Tür des Haus-Symbols erhält auch auf `/home` die Füllung aus V172.

[Messprotokoll der 20 Browserbilder](review/v213-pixels.json) über `node scripts/qa-v172-parity.mjs REFERENZ STREET STUDIO` mit ImageMagick und den Ausgaben von `qa-v172-reference.mjs`, `qa-account-street.mjs` und `qa-account-studio.mjs`. Chromium 156, reduzierte Bewegung, leeres synthetisches Konto. Jedes RGBA-Pixel der PNGs wird in Originalgröße gezählt. Home mit 60 m, Sprint Solo, Ghost und 1v1, Titel und erste Creator-Ansicht waren in beiden Größen identisch. Zweites Modell bei 320, Einstellungen, Profil und Tutorial zeigen Unterschiede. Der reguläre Profilweg führt zu Kontoschutz statt Demowelt. Keine Folgerung zu anderen Zuständen, Animation, iOS oder sportlicher Qualität. Beide Builds, TypeScript, 2.053 lokale Tests, 45 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden.

Die [isolierte SQL-Prüfung V212](https://github.com/Tokioace/Runnit/actions/runs/49265181478) bestätigte Rollen, Kapazität, Kontolöschung, Kontaktverlust und Sitzungen. `test_rival_crews_race.sh` ergänzt den Test um konkurrierende Einladungen und Sitzungswiderruf beim Warten im Wegwerf-Container.

## Kaltstart von 951 ab V214

Im [Lauf 49261990821](https://github.com/Tokioace/Runnit/actions/runs/49261990821) erschien die ursprüngliche Startseite, aber die Bestätigung für 951 blieb aus. Der Fehler lag vor dem Ersetzen des alten Bundles, daher gibt es für diesen Lauf keinen Nachweis für den Kontostart. Die Ursache ist offen. Für die erste, frisch gestartete Simulator-WebView wartet der Wegwerftest nun höchstens 30 Sekunden auf Sichtbarkeit und die Shell höchstens 180 statt 60 Schleifendurchläufe auf die Bestätigung der alten Version. Alle späteren Fristen und Inhaltsprüfungen bleiben bestehen. Kein automatisches Nachsenden, keine zweite Installation bei Fehlschlag.

Nur die historische Offline-Quellkopie zeigt beim Test eine feste Phasenbezeichnung. Der Fehler-Screenshot enthält dadurch ggf. die zuletzt erreichte Operation. Keine Ausgabe von Fehlermeldungen aus der Bridge, Sitzungsdaten, Kontokennungen oder Prüfschlüsseln. Das originale Swift-Projekt von 951, der Kandidat für Geräte und die veröffentlichte App bleiben davon unberührt.

## EXPLORER ab V215

[Profilvergleich](review/v215-profile.webp) von links nach rechts mit V172, V213 und V215. Die siebte Medaille EXPLORER entspricht der ersten abgeschlossenen Street Route in V172. Auf dem regulären Einstieg zählt nur ein mit Einwilligung für diese Sitzung gespeichertes Training. Home, Profil und Runner DNA berechnen genau einmal 50 persönliche XP aus demselben Verlauf. Keine Änderung an Sprintzeiten, Duellbilanz, Rangliste oder Konto-Metadaten. Bei einem temporären Abzeichen bleibt die bisherige Auswahl für Sprintmedaillen erhalten.

[Gerenderter Ablauf](review/v215-explorer.webp) nach einem gemerkten Training, im Profil und nach Entfernen des letzten Verlaufs. `qa-route-training.mjs` prüft ohne Seitenneustart freiwillige Aufnahme, Profilwechsel, Pin, Löschung und Rücknahme der XP mit synthetischen Positionsdaten. Der Test ohne Einwilligung vergibt keine XP. Webspeicher bleiben frei von Route und Abzeichen. Ein Sitzungssignal ohne Verlauf, ein Widerruf und ein erneuter Zieleinlauf sind separat getestet. Zehn Trainingsszenarien, Profil, Creator, beide Builds, TypeScript, 2.055 Tests in 360 Dateien, 45 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Keine Aussage zur GPS-Genauigkeit im Freien.

## Crew-Namen melden ab V216

Der [Browserablauf](review/v216-crew-reports.webp) zeigt die verborgene Bezeichnung, Bestätigung mit Grund, verlorene Antwort und bestätigte Meldung. Die jeweilige Rolle entscheidet über den Zugriff. Die Leitung sieht den eigenen Titel. Eine eingeladene Person sieht nur „Private Crew“. Bei Mitgliedern muss der Server die Meldemöglichkeit ausdrücklich bestätigen. Ein fehlendes Feld oder frei gewählter Titel trotz geschlossener Moderation verwirft die gesamte Ansicht. Frühere Bildschirmaufnahmen von Mitgliedern mit echtem Namen setzen ab jetzt dieses Prüfungsfenster voraus.

Der isolierte Serverkandidat sperrt die Leitung in derselben Transaktion wie die Erfassung des serverseitig gelesenen Titels. Die bestehende Kontaktsperre beendet gemeinsame Mitgliedschaften und entfernt den direkten Chat. Der Beleg enthält den Namen, Meldegrund, beteiligte Konten, Crew-Kennung, Version und Fristen. Er enthält keine Mitgliederliste, Nachrichten, Positionen oder frei formulierte Beschwerde. Eigene Betreiberfreigabe und funktionierende Bereinigung sind Voraussetzungen für die Anzeige fremder Titel. Das standardmäßig geschlossene Fenster ist unabhängig vom direkten Chat. Bei Antwortverlust lädt „Neu laden“ ausschließlich die Liste neu.

`scripts/qa-account-crews.mjs` prüft auch Abbruch, fehlende Meldemöglichkeit, unzulässige Klartextantwort, ausbleibende Bestätigung und Kontowechsel. Der direkte Chat verwendet dasselbe Formular mit eigenen Hinweisen. Browserproben für Crew und direkten Chat bestanden. SQL ausschließlich als Kandidat für die isolierte Prüfung. Kein Moderationsdienst eingerichtet.

## Crew-Chat ab V217

Der [gerenderte Ablauf](review/v217-crew-chat.webp) zeigt Verlauf, ältere Beiträge, einen unbestätigten Versand, Meldung, Bestätigung und entzogenen Zugriff. Aufruf über Rivalen und Crews. Die Unterhaltung öffnet erst ab zwei bestätigten Mitgliedern. Neue Mitglieder können bisherige Beiträge lesen. Bei Austritt werden Beiträge des austretenden Mitglieds gelöscht. Separat gemeldete Inhalte unterliegen der angegebenen Aufbewahrungsfrist.

`scripts/qa-account-crew-chat.mjs` prüft mit synthetischen Konten drei Bildschirmformate, darunter 320 × 568. Bei ausstehender Aktualisierung bleiben Entwurf und Eingabefokus erhalten. Die App prüft nach verlorener Versandantwort erst den Verlauf. Sie sendet nie automatisch erneut. Bei Wechsel in den Hintergrund verwirft sie den Entwurf und verlangt eine neue Mitgliederliste. Der Browserlauf prüft auch unzulässige Absender, den Erhalt älterer Seiten und den Entzug der Mitgliedschaft während der Auswahl des Meldegrundes. Die Meldung zeigt Absender und Zeit. Eine erneute Berechtigungsprüfung nach 15 Sekunden verwirft bei Ablehnung auch das Zitat. Direktchat und Crew-Verwaltung wurden separat durchlaufen.

Der Kandidat `test_rival_crew_messages.sql` ist für die isolierte PostGIS-Prüfung mit Rollback vorgesehen. Chat und Moderation müssen gesondert freigegeben werden. Das Lesen erfolgt bei geöffneter Unterhaltung seitenweise mit periodischer Aktualisierung. Es gibt weder Push-Benachrichtigungen noch eine Veröffentlichung der Texte über Realtime. Keine Live-Migration. Lokal bestanden 2.069 Tests in 361 Dateien, 45 iOS-Projektprüfungen und zehn paketierte API-Tests.

[Isolierte SQL-Ausführung V217](https://github.com/Tokioace/Runnit/actions/runs/49269908550/job/151585188052) bestanden. Im Protokoll sind die beiden Prüfungen für Crew-Namen und Nachrichten einschließlich Rechteprüfung, Ratenbegrenzung, Meldung und Löschung bestätigt.

## Sitzungswechsel ab V218

`tests/runnerHistoryScope.test.mjs` reproduzierte am alten Stand vier Fehler bei der begrenzten Historie. Die neue Sitzung desselben Nutzers beginnt ohne die Zeilen der alten Sitzung. Ein Abbruch stoppt beide Lesevorgänge sowie wartende Aktualisierungen. Eine vorher beendete Sitzung startet keinen Abruf. Verspätete Duellinformationen dürfen weder weitere RPCs auslösen noch die neue Anzeige ersetzen. Home, Coach, Runner DNA, Rivalen, Profil, Statistik und die klassische Rangliste reichen das Sitzungssignal durch.

[Home im Vergleich](review/v218-home.webp) von links nach rechts mit V172 und dem regulären Einstieg V218 bei 390 × 844 in Chromium sowie dem iOS-Simulator V214 bei 402 × 874 Punkten. Die Simulatoraufnahme zeigt die native Statusleiste und den abweichenden Punktestand des synthetischen Altprofils. [Pixelvergleich V218](review/v218-pixels.json) mit 20 Ansichten in zwei Formaten. Sprint Solo, Ghost, 1v1 und der Intro-Titel stimmen in beiden Größen pixelweise überein. Restabweichungen betreffen unter anderem Home bei 390, die kleinen Outfit-Vorschauen, Profil und Kontoeinstellungen. Kein Beleg für vollständige visuelle Gleichheit.

[Simulator V214](https://github.com/Tokioace/Runnit/actions/runs/49267069924) insgesamt fehlgeschlagen. [Teilnachweis](review/v214-upgrade.json) für den 951-Wechsel mit verifizierten Prüfsummen von Intro, Home und verweigerter Ortung. Die nachfolgende separate Kontoprüfung erreichte nach Neustart Home mit 60 m. Es fehlt der nächste Marker für Sprint. Die Ursache ist noch offen. V218 wartet bei langsamer Screenshot-Bestätigung bis zu 90 Sekunden, kontrolliert weiterhin die aktive Seite und prüft unmittelbar vor dem Klick den sichtbaren 60-m-Link erneut. Nur die Debug-Simulatorprüfung wartet auf diese Bestätigung. Mit der lokalen Testbrücke in Chromium sind alle fünf Kontoabschnitte durchlaufen. Lokal bestanden 2.074 Tests in 362 Dateien, 45 iOS-Projektprüfungen und zehn paketierte API-Tests.

## Anmeldung aus 951 ab V219

Im [Browservergleich](review/v219-session.webp) sind die angemeldete ursprüngliche Startseite, das neue Home, die Sprintauswahl und der Profileintrag aus dem Archiv zu sehen. Nur das exportierte Webpaket von 42b5e79a darf die synthetische Sitzung erzeugen. Das alte SDK liest den gespeicherten Eintrag des Testkontos mit 12,34 s. Die drei folgenden Starts des Kandidaten prüfen die Sitzung mit dem unveränderten Speicheradapter und vergleichen Kennung, Zeit und Distanz des Archivlaufs. Die offene historische Zielbestätigung eines zweiten Testkontos bleibt getrennt.

`scripts/qa-ios-session-upgrade.mjs` erhielt die beiden isolierten Webpakete und ein leeres Ausgabeverzeichnis. Chromium verwendet eine lokale Speicherbrücke und einen Ersatz für das Capacitor-URL-Schema. Der Test sperrt externe Zugriffe und lehnt ein erneutes Schreiben der Sitzung durch den Kandidaten ab. Alle neun Prüfpunkte einschließlich Profil und Abmeldung bestanden. Lokal außerdem 2.076 Tests in 362 Dateien, 45 iOS-Projektprüfungen, zehn paketierte API-Tests und die strikte TypeScript-Prüfung des Simulator-Einstiegs bestanden.

Im nativen Offline-Workflow muss das frühere SDK den regulären Schlüssel der isolierten Vorschau im simulierten Schlüsselbund hinterlegen. Nach dem Austausch folgen Intro, angemeldetes Home und verweigerte Ortung. Erst nach zwei weiteren Prozessstarts, sechs verschiedenen Aufnahmen, dem Archivnachweis und der Abmeldung darf ein Bericht mit Schema `runnit-ios-account-v2` entstehen. Die früheren v1-Berichte belegen eine spätere Anmeldung. Beide Simulatorpakete blockieren externe Verbindungen. Kein signiertes Gerät, kein Apple-Upload.

## Meine Rennen ab V220

Im angemeldeten Konto öffnet /stats den V172-Verlauf. „Statistik und Wochenziel“ führt zur bisherigen Auswertung. Der letzte Lauf im Profil öffnet das Ergebnis über eine flüchtige, sitzungsgebundene Auswahl. Zurück führt zum fokussierten Eintrag. Der Verlauf zeigt begrenzte Abfragen (bis zu 150 je Quelle), persönliche Zeiten und vollständige, zusammengehörende Duellzeiten. Er kennzeichnet Einzelzeiten als Training, weil die gespeicherten Daten Solo und Ghost nicht verlässlich unterscheiden. 75 m bleiben im Archiv. Die Zeitkarte teilt ein PNG. Auf dem iPhone steht die Prüfung des Teilen-Dialogs noch aus.

- [V172 oben, V220 unten](review/v220-history.webp) bei 390 × 844. [Trend und Ergebnisdetails](review/v220-detail.webp) bei 320 × 568 einschließlich eines Duells mit 1 ms Vorsprung. [RGBA-Vergleich](review/v220-pixels.json) bei beiden Größen mit reduzierter Bewegung. 15 von 24 Frames identisch, darunter beide leeren Verläufe. Bei der historischen 12,34-s-Zeit unterscheiden sich die Titel Archiv und Training. Abweichungen auch bei Profil, Einstellungen, Tutorial und der zweiten Creator-Ansicht bei 320 px.
- Browserläufe mit scripts/qa-account-history.mjs, qa-account-street.mjs und qa-account-studio.mjs bestanden. Beide Webbuilds, TypeScript, 2.089 Tests in 363 Dateien, 45 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Synthetische Daten und lokaler Transport.

### Nachprüfung des V218-Simulators

[Workflow 49270588047](https://github.com/Tokioace/Runnit/actions/runs/49270588047) für d6af1b72 erfolgreich. Alle sechs SHA-256-Werte der [Upgrade-Belege](review/v218-simulator.json) und [Kontobelege](review/v218-account.json) stimmen mit den PNGs überein. Intro, Home und verweigerter Standort sichtbar. Der [Vergleich](review/v218-account.webp) zeigt oben V172 im Browser und unten die Simulatorbilder mit abweichenden Daten und Bildschirmmaßen. Konto-Home sichtbar, Sprint und Profil zeigen nur den Ladezustand. Zwei verschiedene Bildhashes können durch den animierten Spinner entstehen. Keine visuelle Abnahme. Diese Fassung prüfte die synthetische SDK-Anmeldung separat nach dem Upgrade. Der Sitzungsübergang aus 951 selbst ist erst ab V219 im Prüfablauf enthalten.

## Simulatorbilder ab V221

Vor den drei Kontobildern werden sichtbare Bedienelemente über drei Renderzyklen und nach der Bestätigung nochmals geprüft. Für Sprint muss das Motiv geladen sein. Der Simulator hält die aktuelle Seite bis zur Bildbestätigung fest. Bei ungewöhnlich wenig Bilddetail (normalisiert unter einem komprimierten Bit pro Pixel der PNG-Zeilen) versucht er maximal sechs Aufnahmen. Dieser Filter verwirft die beiden echten V218-Ladebilder und akzeptiert das damalige Konto-Home. Er erkennt weder die richtige Ansicht noch ihre gestalterische Qualität. Die Sensoransicht ist von diesem nur für die drei bebilderten Kontoseiten vorgesehenen Filter ausgenommen.

Die Tests simulieren eine verzögerte Darstellung und einen permanenten Ladebildschirm. Der zweite Fall scheitert vor dem Wechsel ins Profil ohne Kontobeleg. 25 gezielte Prüfungen, beide Webbuilds, TypeScript, 2.090 Tests in 363 Dateien, 45 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. [Browserprobe mit synthetischer Brücke](review/v221-account.webp) über vier Seitenstarts und neun Prüfpunkte bestanden. Der neue Simulatorlauf ist separat zu bewerten.

## Gemeinsame Rivalenprobe ab V222

Die bestehende Prüfung des Teilstands führt vor der separaten Revancheprobe zehn private Erweiterungen gemeinsam aus. Die ursprüngliche synthetische Belegung mit Konto, Einstellungen, Archiv und Ghost-Daten liegt vor dem Delta vor. Erst danach legt die Probe den zweiten Teilnehmer, ein abgeschlossenes historisches Duell und den Trainingsplatz an. Damit prüft sie deren Erhalt über die Rivalen-Erweiterungen. Ein vollständiger Abzug des früheren Betriebssystems oder einer Benutzerdatenbank wird nicht verwendet.

- Alle zwölf öffentlichen Rivalenfunktionen im selben Schema. Rechte, Funktionsinhaber, Sitzungsregeln, verweigerte fremde Sitzung, Termin und Kalender, getrennte Direkt- und Gruppennachrichten mit gleicher lokaler Nachrichtenkennung. Vor Freigabe bleiben Texte und Crew-Namen geschützt.
- Drei unabhängige Meldewege mit getrennten Aufbewahrungsfristen und gemeinsamer Sperre. Separater Löschtest nur mit künstlichem Gegenkonto. Eigene Zeit, Zeitpunkt, Schritte und Distanz werden gegen das ursprüngliche Ergebnis geprüft. Tabellen und Funktionen werden über Savepoints und Rollback zurückgesetzt.
- Lokal mit PostgreSQL 17 und PostGIS 3.5 ohne Netzwerk ausgeführt. 16 bisherige und sieben neue Python-Prüfungen sowie test_fresh_schema.sql einschließlich Prüfung nach Commit des bisherigen isolierten Deltas bestanden. Der neue Teil steht ausschließlich in --partial-output. Das bestehende Archiv und der Commitpfad enthalten keine Rivalen-Erweiterungen. Keine Betriebsfreigabe oder Änderungen an Supabase.

## Optionale iOS-Haptik ab V223

Der V172-Schalter in „Coach und Sound“ war an die Vibrationsfunktion des Browsers gebunden. Im iOS-Paket verwendet er jetzt die vorhandene persönliche Einstellung auch mit dem lokalen Capacitor-Plugin. Voreinstellung aus. Vorschau beim Einschalten, Reaktionsübung, Ziel bei Streckentraining und vorhandenen Ergebnisfeiern. Keine neuen Impulse während des Starts oder der laufenden Sprintmessung. Die native Seite verwirft Impulse bei aktiver Sensorerfassung, falscher Seite, verdeckter App, Verzögerung über 100 ms ab Methodeneintritt oder Abstand unter 500 ms. Keine Übertragung von Lauf-, Konto- oder Abfrageparametern.

[Browservergleich](review/v223-haptics.webp) mit V172 links und synthetischer iOS-Brücke rechts bei abweichenden Bildmaßen, Lautstärke und Schalterstellung. In der 951-Upgradeprobe mit deaktiviertem navigator.vibrate genau ein Vorschauaufruf beim Einschalten. Ausschalten, erneute Wiederherstellung und Abmeldung ohne weitere Impulse. Der Simulator muss beim Kontostart die Plugin-Verfügbarkeit bestätigen. Ein iPhone muss tatsächliche Impulse, die Wirkung der Systemeinstellungen und das Verhalten bei laufender Messung bestätigen.

Beide Webbuilds, TypeScript, 2.102 lokale Tests in 365 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Die Swift-Prüfungen waren lokal statisch.

## Bestandsdaten vor dem 60-m-Upgrade ab V224

Die isolierte Vorversion in db/release-candidates/test_upgrade_sprint_slots.sql enthält vor dem Sprint-Delta zwei synthetische Konten und Sitzungen, eine private Ghost-Zeit und ein abgeschlossenes 75-m-Duell mit 12.581 und 12.582 ms. Das historische Paar wird im abgeschotteten Test vor der Prüfung importiert. Die Lebenszyklusprüfung ist vor der ersten Abfrage und während des gesamten Upgrades aktiv. Das Delta selbst ist unverändert.

Die Probe vergleicht komplette Konto-, Sitzungs-, Profil-, Duelldaten und Ergebnisse einschließlich Schritten und Messdistanz. Beide Teilnehmer lesen mit der bisherigen und der neuen Abfrage weiterhin die unveränderten Zeiten. Die alte Geräteansicht sieht die neue 60-m-Lobby nicht. Mit neuer Kompatibilitätsangabe ist der Beitritt möglich. Ein neuer Lauf oder eine neue Lobby über 75 m wird abgelehnt. Nach Sitzungsverlust werden auch Paarabfragen verweigert. Rollback stellt den ursprünglichen Stand einschließlich beider Ergebnisse wieder her.

Lokal zweimal mit PostgreSQL 17 und PostGIS 3.5 in frischen Containern ohne Netzwerk ausgeführt. Beim zweiten Durchgang zusätzlich die Ablehnung der archivierten Distanz für neue Lobbys geprüft. Frisches Schema, kombinierte Erweiterungen, Vorprüfung, parallele Duell- und Trainingssperren, private Strecken und Sprint-Upgrade bestanden. Die vier synthetischen RPC-Rümpfe in dieser Probe testen Schutzbedingungen. Das Verhalten der installierten Ranglisten und der echten Ergebnisspeicherung erfordert weiterhin separate Abnahme.

## iOS-Upgrade auf V221

[GitHub-Lauf 49275688355](https://github.com/Tokioace/Runnit/actions/runs/49275688355) erfolgreich auf 62080c23. [Upgradebeleg](review/v221-simulator.json) mit dem instrumentierten 951-Vorgänger aus 42b5e79a, [Kontobeleg](review/v221-account.json) mit synthetischer SDK-Anmeldung aus diesem Vorgänger, Wiederherstellung, Archivzeit und Abmeldung. Alle sechs PNG-Prüfsummen mit dem Artefakt abgeglichen. Intro, angemeldetes Home mit 100 m, verweigerter Standort, Home nach Wiederherstellung mit 60 m, Solo-Lobby mit 60 m und Profil mit Archivzeit 12,34 s sichtbar. [V218 oben und V221 unten](review/v221-ios-before-after.webp) bei jeweils 1206 × 2622 Bildpunkten im Original. [V172 im Browser und V221 im Simulator](review/v221-ios-reference.webp) mit abweichenden Kontodaten, Safe Areas und Bildmaßen. Die beiden Ladebilder sind behoben.

Das ist ein unsignierter, isolierter Simulatorlauf ohne Zugriff auf reale Konten, keine Geräte- oder TestFlight-Abnahme. Der Apple-Uploadjob war deaktiviert.

## Ranglistenfreigabe ab V225

[Vergleich mit V172 und V218](review/v225-rankings.webp) von links nach rechts. Bei fehlendem eigenen Eintrag führt die V172-Kachel zur Freigabe. Ein fehlender Top-100-Platz belegt keine private Einstellung. Der obere Link bleibt auch bei belegtem Platz erreichbar. Die neue Ansicht teilt sich die bestätigte Einstellung mit dem bisherigen Profil. Sie lädt weder Laufhistorie noch Profilentwürfe. Der Rückweg erhält die Distanz. Sichtbarkeitswechsel lösen einen erneuten Abruf aus. Fehlende Bestätigung oder fremde Antwort sperrt den Schalter bis zum erneuten Abruf. Bei abgelaufener Sitzung werden alte Antworten verworfen. Keine automatische Wiederholung einer Änderung.

[320-Pixel-Vergleich](review/v225-consent.webp) mit der zunächst abgeschnittenen Rückkehr links und der Korrektur für beide Zustände und eine unbestätigte Änderung. Browserprüfung über scripts/qa-account-rankings.mjs mit abgefangenen Anfragen, synthetischem Konto und beiden Fenstergrößen bestanden. Die Prüfung umfasst Ein- und Ausschalten, fremde Antwort, erneutes Lesen, Archiv, Gastzugriff und die Trefferfläche des Rückwegs. Beide Webbuilds, TypeScript, 2.103 Tests in 365 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden.

## Aktive Sprintdistanzen ab V226

Die Anleitungen für iOS, GPS, Ghost und Duelle verwenden bei neuen Läufen 50, 60 und 100 m. Die Auswertung trennt archivierte Reihen mit 75 m und lehnt gemischte Pläne ab. Der neue Abschnitt `coverage` unterscheidet geplante Versuche, erfolgte Versuche, vorhandene und fehlende Zeitvergleiche sowie noch nicht gelaufene Slots. Der leere Ghost-Plan erzeugte im CLI-Test 30 geplante und null erfolgte Versuche. Kein Messnachweis.

34 gezielte Prüfungen des Auswerters, 2.104 lokale Tests, 46 iOS-Projektprüfungen, 10 paketierte API-Tests, beide Webbuilds und TypeScript bestanden.

## Private Schnittstellen und Simulatornachweis ab V227

Der [Simulatorlauf V225](https://github.com/Tokioace/Runnit/actions/runs/49280453281) auf `cf1624f4` ist erfolgreich. Alle sechs PNG-Dateien (1206 × 2622) stimmen mit den Prüfsummen in [Start](review/v225-simulator.json) und [Konto](review/v225-account.json) überein. Das instrumentierte 951 schreibt vor dem Update die synthetische Sitzung. Nach Installation über derselben App sind SDK-Sitzung, Tresor, Sensorbrücke, Standortverweigerung, Neustart, Profilarchiv (12,34 s) und Abmeldung geprüft. Nur 50/60/100 m sind auswählbar. Das Haptik-Plugin ist registriert. Die Wirkung am Gerät, echte Konten und TestFlight bleiben offen.

[Oben V221, unten V225](review/v225-ios-comparison.webp) zeigt die drei Kontoseiten ohne sichtbaren Rückschritt. [Oben V172 im Web, unten V225 im Simulator](review/v225-ios-reference.webp) zeigt dieselbe Bildsprache und die Verschiebung durch die iOS-Sicherheitsabstände. Die Standortsuche im Sprint liegt unter dem sichtbaren Rand. Im Profil kommt der Archivlauf hinzu. Die Bilder mit unterschiedlichen Kontoständen und Viewports erlauben keinen pixelgenauen Gleichheitsnachweis.

`db/release-candidates/street_contract_preflight.sql` liest ausschließlich PostgreSQL-Kataloge für 15 private Funktionen. Es prüft Namen, Typen, Anzahl der Vorgabewerte, Rückgabeform, Überladungen, Eigentümer, Suchpfad und Ausführungsrechte. Keine Aussagen zu Funktionsinhalt, aktivierten Moderationswegen oder PostgREST-Cache. Die isolierte gemeinsame Upgrade-Probe bindet private Strecken ein und erwartet fehlende, installierte, absichtlich beschädigte und wiederhergestellte Signaturen. 8 + 16 Python-Tests bestanden. Die PostGIS-Ausführung folgt im Zweig. Keine Änderung einer verbundenen Datenbank.

## Rollen und Standardrechte ab V228

[PostGIS V227](https://github.com/Tokioace/Runnit/actions/runs/49286992775) brach beim Erstellen der temporären Ansicht ab. PostgreSQL verbietet eine regrole-Konstante in der gespeicherten Abfrage. Die Eigentümerprüfung löst die Rolle jetzt zur Laufzeit auf. Zusätzlich prüft sie Schema-USAGE, NULL-Verhalten und Volatilität. In der isolierten Transaktion werden breite Standardrechte simuliert und ihre vollständige Rücknahme geprüft. Vier lokale SQL-Kandidaten entziehen explizite Ausführungs- und Tabellenrechte für service_role. 10 + 16 Python-Tests bestanden. Die korrigierte PostGIS-Probe bleibt bis zur Ausführung offen.

## 60 m im bestehenden Ranglistensystem ab V229

Am 14.12.2026 ergab die rein lesende Bestandsprüfung auf RUNNIT-BETA zunächst 14 von 16 passenden Bedingungen. Die Prüfsummen aller sieben Funktionen stimmten. In den beiden Rekordfunktionen steht die alte Distanzliste jeweils einmal mit und einmal ohne Leerzeichen. Der Upgrade-Generator erwartete zwei Vorkommen mit Leerzeichen. Er hätte vor der Ausführung abgebrochen. Die nachgelagerte Kontrolle erwartete ebenfalls eine andere Schreibweise.

Eingangskontrolle, Generator, synthetische Rekordfunktionen und Rückrechnung verlangen jetzt die exakten getrennten Anzahlen. Alle sieben Prüfsummen bleiben unverändert. Die erneute Katalogabfrage meldete 16 von 16. Eine reine SELECT-Probe mit der Ersetzung im Speicher und der umgekehrten Prüfung ergab für alle vier betroffenen Funktionen zusammen true. Kein Aufruf von Anwendungsfunktionen, keine Benutzerzeilen, keine Datenbankänderung. Die separate Bestandsabfrage fand keine der 15 privaten Strecken- und Rivalensignaturen. Die 16 Eingangswerte belegen den erwarteten Altbestand vor der Umstellung.

6 + 2 Python-Tests bestanden. Die neue isolierte PostGIS-Probe muss die vier synthetischen Rümpfe mit echten Prüfsummen ablehnen, die passende Testversion akzeptieren und den Übergang vor, während und nach der Rücknahme nachweisen. [Anleitung](fresh-database-rehearsal.md#legacy-sprint-inventory-and-transition). Wiederherstellbarkeit, laufende Rennen, ausstehende Einreichungen, echte Wertung und Geräte bleiben separat zu prüfen.

## Standortsuche im Sprint ab V230

[Vergleich](review/v230-sprint-insets.webp) oben links mit der abgeschnittenen Suche im Simulator von V225. Rechts daneben folgen Chromium-Aufnahmen des regulären Builds mit 402 und 375 Pixel Breite, darunter Ghost mit 390, 1v1 mit 393 und Solo mit 440 Pixel Breite. Die Plattformen sind getrennt zu bewerten. Der Hochformatstil berücksichtigt nur im Sprint die oberen und unteren iOS-Sicherheitsabstände bei Bildhöhe und Zwischenräumen. Das Dock, die Kartenhinweise, die Tastenhöhen und Street Routes bleiben unverändert.

`scripts/qa-account-street.mjs` prüft die obere und untere Trefferfläche des 44 px hohen Suchknopfs und den Abstand zum Dock vor jedem Scrollen. Alle drei Modi bestanden bei 375 × 812, 390 × 844, 393 × 852, 402 × 874 und 440 × 956. Kleinster Abstand 17,31 px. Die Suche wurde dabei nicht ausgelöst. Gegen die V172-Webreferenz ohne zusätzliche Sicherheitsränder sind beide Solo- und Ghost-Aufnahmen sowie 1v1 bei 320 px pixelgleich. 1v1 bei 390 px weicht bei 19 Bildpunkten im Streifen y=493–499 ab.

Die lokale Webprüfung umfasst den nativen Offline-Export, TypeScript, Street-Build, 2.104 Fälle aus 365 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests. Browser mit synthetischer Sitzung. Eine neue Simulatoraufnahme und die Prüfung auf realen Geräten stehen aus.

## Sichtprüfung beim Konto-Upgrade ab V231

[Isolierte PostGIS-Prüfung V230](https://github.com/Tokioace/Runnit/actions/runs/49314918404/job/151742186309) hat alle 15 privaten Schnittstellen mit Negativproben geprüft. Die gemeinsame Probe bestätigt den Erhalt der synthetischen Konten, Moderation und Rücknahme. Die 16 Eingangskriterien mit Testprüfsummen bestanden. Die echten Prüfsummen lehnten genau die vier synthetischen Funktionen ab. Nach dem Wechsel waren die Rückrechnung, historischen Daten, Ghost, Duellpaar und Rollback erfolgreich. Damit ist der SQL-Fehler aus V227 im Entwurf behoben.

Der Simulator-Adapter verlangt auf der Sprintseite vor und nach der Aufnahme die gesamte Suchschaltfläche oberhalb des Docks, eine Höhe von mindestens 44 CSS-Pixeln und erfolgreiche Treffertests an der Mitte und beiden Rändern. Kein Scrollen und keine Standortabfrage. Das eigenständige TypeScript-Ziel für den Adapter sowie beide Testsuiten zur iOS-Brücke und Buildvorbereitung bestanden. Alle neun Schritte der [Browserprobe](review/v231-account-upgrade.webp) vom 951-Export bis zur Abmeldung mit synthetischer SDK-Sitzung waren erfolgreich. Oben V225 im Simulator, unten V231 in Chromium mit 402 × 874 und Sicherheitsrändern von 62 und 34 px nach dem Neustart. Die untere Reihe simuliert die native Brücke. Eine erneute iOS-Aufnahme bleibt separat nachzuweisen.

## Profil nach dem Zieleinlauf ab V232

Beim Wechsel vom Ergebnis ins Profil erschien bei reinen 50- oder 60-m-Konten bisher eine leere 100-m-Bestzeit. Das Profil wählt jetzt den letzten gültigen Abschluss auf einer aktiven Distanz. Bestzeit aus den geladenen Läufen, gemessene Höchstgeschwindigkeit, Beschleunigung, 28-Tage-Kurve und die Links zur eigenen DNA bleiben bei dieser Distanz. Archivzeiten bleiben im Verlauf erhalten. Ohne aktiven Abschluss bleibt die V172-Ausgangsansicht bei 100 m. Die Home-Auswahl und die manuelle DNA-Auswahl bleiben unabhängig.

Zwei zusätzliche Datenprüfungen und vier React-Renderprüfungen mit synthetischen Konten decken Duelle, Training, eine ältere Bestzeit außerhalb der Formperiode, andere Distanzen, fehlende Sensorwerte und ein reines Archivkonto ab. 2.110 Tests in 366 Dateien, TypeScript, beide Web-Builds, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden lokal. Die Browserprobe für Solo und Ghost prüft zusätzlich Bestzeit, Form und Verlinkung. Chromium konnte für diesen Stand bisher nicht starten. Visuelle Abnahme ausstehend.

## Von Runner DNA zum Lauf ab V233

[Verlauf bei 390 und 320 px](review/v233-dna.webp) mit Links zur Distanzliste und zu einzelnen Zeiten. Der Archivrekord öffnet die gespeicherte Zeit ohne Distanzvorgabe für ein neues Rennen. Die acht letzten Zeilen verwenden ein kurzlebiges Ticket der aktuellen Sitzung. Keine Konto- oder Laufkennung gelangt in URL, DOM oder Navigationszustand. Training umfasst Solo und Ghost. Zeitstempelgleichstände behalten die Reihenfolge von „Meine Rennen“. 8,123 und 8,124 s bleiben unterscheidbar.

[Profil vor und nach der Korrektur](review/v233-profile.webp) zeigt oben die frühere 100-m-Leeranzeige nach 60 m und unten Bestzeit, Messwerte und Form. Links jeweils Solo, rechts danach Ghost. Unterschiedliche synthetische Messläufe, keine Aussage über echte Messgenauigkeit. Bei 50, 60 und 100 m bestanden je Übernahme von 951, Neustart, Kontowechsel, Rückkehr, Solo und Ghost. Die Verlaufstests prüften zusätzlich die Auswahl der zweiten engen Zeit, den Archivrekord, die gefilterte Bestzeit, Datenschutz und Zurücknavigation. TypeScript, beide Builds, 2.112 lokale Fälle in 366 Dateien, 46 iOS-Projektprüfungen und 10 API-Tests bestanden.

Die geschützte Vercel-Webvorschau `dpl_CRYDq3Jf3X7Wgr6CSVvWbjBcRAyh` enthält den isolierten Street-Build aus `0dbad5b8`. Alle Webdateien stimmen mit dem Street-Build von V233 überein. Zehn Tests am separat gebündelten Servermodul bestanden. Die Dokumente unter /, /city/ und /city/intro sowie index-CGXYFj5t.js antworteten mit HTTP 200. Die reguläre Kontoanbindung und die iOS-Brücke sind separat zu prüfen.

## Knappe Zeiten im Profil ab V234

Wenn die Form einen Abstand in Millisekunden ausweist oder zwei persönliche Zeiten derselben Distanz weniger als eine Hundertstel auseinanderliegen, zeigt das Konto die zusammengehörigen Zeiten mit drei Nachkommastellen. Die kompakte Formkurve bewahrt in den SVG-Titeln und der zugänglichen Beschreibung die gespeicherten Millisekunden. Die Anzeige ändert weder gespeicherte Zeiten noch die Messgenauigkeit.

2.113 Tests in 366 Dateien, beide Web-Builds, TypeScript, 46 iOS-Projektprüfungen und 10 API-Tests waren erfolgreich. Die React-Prüfung umfasst 1 und 23 ms Differenz, gemischte Distanzen und ältere Läufe. Der erste neue Browsertest wurde durch einen Namenskonflikt im Prüfskript gestoppt. Er ist behoben und die Testdaten 12,345 und 12,368 s wurden separat geprüft. Noch keine erfolgreiche neue Browseraufnahme für diese Änderung. Der zusätzliche manuelle Simulatorstart für V233 wurde nicht bestätigt. Die fünf automatischen Workflows für V233 sind grün.

## Widerruf beim privaten Check-in ab V235

Bleibt nach einem verlorenen Check-in dieselbe Generation frei, kann die Anfrage noch unterwegs sein. Die App bietet mit dem vorhandenen Sitzungsbeleg Widerruf und erneuten Check-in an. Beides verlangt einen eigenen Tastendruck. Der Dienstaufruf prüft vor und nach der Kontenprüfung auf ein anderes Duell und ausstehende Zielzeiten. Ein neuer Konflikt verhindert die Ankunft, lässt Statusprüfung und Widerruf zu. Bei Ablauf des Termins im Check-in bleibt der Weg zur Duellsuche offen.

Zwölf gezielte Fälle in `rivalDuelStart.test.mjs` bestanden, darunter eine laufende Anmeldung mit neuem Duellhinweis und der Widerruf eines verzögerten Versuchs. Isoliert bestanden beide Builds, TypeScript, 2.114 Tests in 366 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess. `qa-account-plans.mjs` enthält den zusätzlichen Browserablauf. Sichtprüfung, der Dienst auf RUNNIT-BETA und die Prüfung auf zwei Geräten stehen aus.

## Zielzeit bei Netzwechsel ab V236

Ein leerer Status oder fehlende Teilnahme blendet die privaten Ergebnisse aus. „Zur Karte · Weiter prüfen“ lässt das Duell und die ausstehende Zielmeldung bestehen. Sobald die bestätigte Zeile wieder sichtbar ist, kann dasselbe Duell fortgesetzt werden. Vorher ließen sich zwei Fehler beim Wiederlesen reproduzieren. Jetzt bestehen 22 gezielte Tests, beide Builds, TypeScript, 2.115 Tests in 366 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess.

Offline in Chromium mit abgefangenem Verkehr bestanden [Check-in und Widerruf](review/v236-check-in.webp), [Profil und Upgrade von 951 mit 60 m](review/v236-profile.webp), Verlauf und zwei simulierte 60-m-Läufer mit `STREET_QA_DUEL_60=1 STREET_QA_DUEL_HIDDEN=1`. Je eine Ready-Meldung und Zielzeit, beide lokalen Schlüssel beim Minimieren unverändert und erst nach dem Ergebnis gelöscht. Der erste Kontaktabzug zeigt eine Kollision mit dem Kartenhinweis. Position korrigiert, erneute Sichtprüfung mit vier Größen offen. Die unabhängige Nachprüfung fand zusätzlich einen widersprüchlichen Endstatus mit ausgetauschtem Gegner. Geräte- und Datenbankabnahme bleiben offen.

## Verbindliche Duellzuordnung ab V237

Der Ergebnisbildschirm prüft auch den ersten Status nach einem Zieleinlauf gegen die auf der Karte bestätigte Identität. Ein abweichender Gegner, eine vertauschte Rolle oder ein anderer Start darf keine Zeit löschen, keinen Sieger erzeugen und keinen endgültigen Status setzen. Der Abbruch eines aktiven Rennens per Realtime löst eine gezielte Abfrage aus. Die Karte vergleicht sie vor dem Aufräumen mit einer etwaigen ausstehenden Zielzeit und den Angaben vom Start. Die Bestätigung des eigenen Abbruchbefehls bleibt unverändert.

Zwei neue Fälle prüfen den Vergleich mit dem zugelassenen Rennen und die Rückkehr nach widersprüchlichen Endmeldungen. Ein älterer Test erwartete die Beschränkung der Statusprüfung auf unbestätigte Hinweise. Auf alle aktiven Duelle angepasst und erneut ausgeführt. Beide Builds, TypeScript, 2.117 Tests in 366 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Nachweis auf echten Geräten offen.

## Sitzungswechsel im Rennen ab V238

Karte, Solo und Ghost verwenden für die Laufzeit zusätzlich zum Konto die bestehende Sitzung. Ein neuer Login sperrt ausstehende Kontenänderungen und alte Kartenaktionen bereits beim Abbruch des Sitzungssignals. Die Ghost-Messung gibt ihre Sensoren frei. Eine Token-Erneuerung derselben Sitzung behält die bisherigen Komponenten. Die lokale Kennung ist flüchtig. Die gespeicherten Rennen und Anmeldedaten bleiben unverändert.

[Vorher und nachher bei 390 Pixeln, anschließend 320 und 440 Pixel](review/v238-map.webp). Die Taste für das ausstehende Ergebnis verdeckt den Kartenhinweis nicht mehr. Beide Aktionen sind auch bei 844 × 390 getrennt. [Verbindungsverlust und Ergebnis beider Läufer](review/v238-finish.webp) im regulären Einstieg mit simulierten 60 m. Die private Zeit verschwand bei fehlender Leseberechtigung aus der Anzeige, blieb lokal erhalten und wurde je Teilnehmer genau einmal gesendet. Separate Realtime-Probe mit lokal beantworteten Phoenix-Nachrichten bestand einschließlich verpasstem Abbruch ohne Ready oder Schreibzugriff. Keine reale Sportmessung.

Unabhängige Durchsicht von V237/V238 ohne weiteren schweren Befund. Mit Node 24 in isolierter Kopie beide Builds, TypeScript, 2.118 Tests in 366 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Geräteprüfung für Sensorfreigabe, reale Server und TestFlight stehen aus.

## Vom Sprint zu Street Routes ab V239

[Bahnauswahl und Streckenentwurf bei 390 und 320 Pixeln](review/v239-track.webp). Die Suche übermittelt den gerundeten Standort erst beim Antippen. Das Laden der Karte und die Bestätigung vor Ort sind zwei getrennte Schritte. Ein Wechsel des Kartenausschnitts kann die Bestätigung zurücksetzen. Erst nach der Prüfung öffnet „Als Entwurf öffnen“ die Strecke. Der Entwurf enthält nur A und B. Der Auslauf bleibt auf der Bahnkarte markiert. Der Weg zur Kontospeicherung führt separat über den Editor und benötigt den privaten Streckendienst. Der Entwurf verschwindet beim Neuladen, Abmelden oder Sitzungswechsel. Browserprüfung mit synthetischer Vektorkarte und abgefangenem Verkehr, ohne echten Standort oder Speicherung im Konto.

[Vergleich über Home](review/v239-rival.webp) mit automatischer Auswahl, dann gezielt angetippter dritter Person bei 390 und 320 Pixeln und entfallener Freigabe. Bei 8,104 gegenüber 8,420 Sekunden erscheinen 316 ms Vorsprung. Bei Rücknahme der Freigabe wird keine andere Person ausgewählt. Beide Browserabläufe, 15 Prüfungen der Standortsuche, TypeScript, beide Builds, 2.119 Tests in 366 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden.

## Bestätigung beim Duellabschluss ab V240

Im [iOS-Lauf für V238](https://github.com/Tokioace/Runnit/actions/runs/49401444003) wurde die instrumentierte Vorgängerversion aus `42b5e79a` mit `b2404a5a` überschrieben. Die synthetische Sitzung, Tresor, Sensorbrücke, Start, Standortverweigerung, Neustart, Archiv und Abmeldung wurden geprüft. Alle sechs PNG-Dateien mit 1206 × 2622 Pixeln stimmen mit [Start](review/v238-simulator.json) und [Konto](review/v238-account.json) überein. [V225 oben und V238 unten](review/v238-ios-comparison.webp) zeigt die jetzt vollständig sichtbare und per Treffertest erreichbare Standortsuche. [V172 Web oben und V238 iOS unten](review/v238-ios-reference.webp) zeigt die beibehaltene Bildsprache, weniger Bildhöhe im Sprint, den iOS-Sicherheitsabstand und den Archivlauf im Profil. Kein Pixelgleichheitsnachweis, keine signierte Geräteabnahme.

`qa-account-realtime.mjs` simuliert am regulären Einstieg nach einem Neustart ein widersprüchliches Abschlussereignis bei unsichtbarer Duellzeile. V239 löschte den lokalen Beleg über 8.214 ms. V240 nutzt bei aktiver ID dieselbe authentifizierte Prüfung wie bei Abbruch. Ein fehlender Datensatz lässt den Beleg bestehen. Ein Ergebnis vom Zweitgerät ohne aktives Duell bleibt erreichbar. Das Szenario belegt eine Schutzmaßnahme, keinen beobachteten Produktionsvorfall. Der Hinweis auf die offene Zeit fehlt nach dem Neustart noch.

Beide Webbuilds, TypeScript, 2.120 Tests in 366 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Chromium mit synthetischen Konten prüfte außerdem die private Einladung, Wiederverbindung und zwei 60-m-Teilnehmer bei kurzzeitig unsichtbarer Zeile. Keine echten Nutzer oder Messungen.

## Zielzeit und Streckenende ab V241

[Oben V240, unten V241](review/v241-resume.webp) zeigt die Wiederaufnahme bei 390 und 320 Pixeln. Der Test spielt eine in einem anderen Tab gespeicherte Zeit durch eine zwischenzeitliche Änderung des lokalen Speichers nach. Der neue Beleg bleibt bei widersprüchlichem Abschluss und unsichtbarer Zeile erhalten. Beim Neustart hat er Vorrang vor einem abweichenden unbestätigten Schlüssel. Eine bereits bestätigte Teilnahme behält Vorrang. „Zielzeit lokal · Prüfen“ wartet auf den nächsten frischen Leseversuch, ohne die Zeit einzureichen. Beide synthetischen 60-m-Teilnehmer kamen bei kurzzeitig fehlender Zeile ins Ergebnis.

[Editor vorher, nachher und gespeicherter Weg](review/v241-route.webp) zeigt denselben synthetischen Fußweg von 733 m. Der Weg endet rund 30 m vor dem geplanten gemeinsamen Ziel. Name, Typ und Markierungen folgen der gewählten Geometrie. Nur die Buchstaben rücken auseinander. Die geschlossene Alternative bleibt ein Rundkurs. Ein zu naher vorletzter Punkt verhindert das Schließen ohne Punktverlust. `STREET_QA_ROUTES_OFFSET=1 node scripts/qa-account-routes.mjs dist /tmp/routes-offset` prüft auch die Beschriftung bei 320, 390, 440 und 844 Pixeln. Die regulären lokalen und privaten Wege sowie das GPS-Training liefen zusätzlich auf dem Zwischenstand vor der letzten Korrektur der Skizze.

2.129 lokale Tests in 367 Dateien, beide Webbuilds, TypeScript, 46 iOS-Projektprüfungen, zehn paketierte API-Tests. Browser mit synthetischen Daten, kein Feldtest.

## Freigaben für Street Routes ab V242

Nur Offline-Fixtures und die explizit synthetische iOS-Testkonfiguration erhalten die Freigabeoberfläche. Im bestehenden internen Betaziel bleibt sie ausgeschaltet. Keine Installation auf RUNNIT-BETA. Der reguläre Einstieg verwendet den Supabase-Client mit verifizierter Sitzung. Es gibt keinen Austausch gegen den Web-Democlient.

Der [Ablauf mit zwei Testkonten](review/v242-shared.webp) zeigt Bestätigung, Verwaltung, Suche, schreibgeschützte Streckenansicht und Meldung. Der Herausgeber muss die konkrete Version nach Hinweis auf den genauen Verlauf ausdrücklich freigeben. Die Übersicht seiner Freigaben ist unabhängig vom 50er-Feed und von den letzten 100 privaten Versionen. Eine andere Person sieht nur die eigene öffentliche Kennung der Freigabe, Name, Länge und geplanten Weg. Lokale Trainingshistorie und Ghost sind pro Sitzung und Version getrennt. Die App verifiziert den Zugang beim Öffnen und vor dem GPS-Start. Fremde private IDs oder Bearbeitung über einen Freigabelink werden nicht zugelassen. Bereits gesehene Inhalte lassen sich durch Widerruf nicht zurückholen.

`node scripts/qa-shared-courses.mjs dist /tmp/shared` prüft 320 und 390 Pixel. Ein zweites synthetisches Konto liest den Weg, meldet eine andere Version und versucht den Trainingsaufruf aus der offenen Ansicht nach dem Widerruf. Bei 320 Pixeln gehen die Antworten auf Freigabe und Widerruf verloren. Jeweils ein Schreibaufruf mit anschließender Besitzprüfung. Beim ersten Test der privaten Strecken löste die Rückkehr vom Training zusätzlich eine Identitätsprüfung aus. Die Verwaltung wird jetzt erst auf Anforderung geladen.

SQL-Kandidat `db/release-candidates/shared_courses.sql` nach privaten Strecken und Kontakten. Eigene, beidseitig blockierte, gemeldete, zurückgezogene und gelöschte Versionen werden im isolierten Rollbacktest getrennt geprüft. Nach Löschung bleibt der Hash der verbrauchten Zufallskennung ohne Kontozuordnung gesperrt. Moderationsbetrieb, Missbrauchsschutz unter Last, reale Geräte und förmliche Datenschutzabnahme bleiben offen.

[Oben V241, unten V242](review/v242-private.webp) zeigt bei 390 Pixeln die neue Verknüpfung und die eigene Version. Der Zugang zur Verwaltung liegt am unteren Rand teilweise hinter dem Dock und wird durch Scrollen erreichbar. Nächste Korrektur ist die sichtbare Höhe der Skizze.

2.138 lokale Tests in 368 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests, beide Webbuilds und TypeScript bestanden. Die regulären Tests für private Strecken und alle zehn synthetischen Trainingsszenarien liefen erneut erfolgreich. Die SQL-Ausführung im Zweig steht noch aus.

## Widerruf beim Trainingsstart ab V243

[Vorher und nachher bei 390 Pixeln, rechts der Widerruf bei 320 Pixeln](review/v243-management.webp). Die Zeichnung nutzt weniger Höhe. Die obere und untere Kante der mindestens 44 Pixel hohen Verwaltungsaktion bestehen den Treffertest. Bei bereits geöffneter Startvorschau wird der Zugriff nach Betätigen der Starttaste erneut gelesen. Der Widerruf vor dem Versuch entfernt die Skizze, ohne GPS zu starten. Für einen Widerruf während der Reservierung fehlt noch eine weitere Prüfung.

Der [isolierte PostGIS-Lauf V242](https://github.com/Tokioace/Runnit/actions/runs/49420160792/job/152118150639) bestätigt Freigabe, Projektion, beidseitige Sperren, Melden, Widerruf, Wiederholungen, Sichtbarkeit vor Begrenzung und Kontolöschung. Alle fünf PR-Workflows bestanden. Keine verbundene Datenbank wurde geändert.

V243 bestand beide Builds, TypeScript, 2.138 lokale Tests, 46 iOS-Projektprüfungen, zehn paketierte API-Tests, Zwei-Konten-Freigaben und die regulären privaten Streckentests mit synthetischen Daten.

## Streckencodes und Trainingszugriff ab V244

Der Code bezeichnet ausschließlich eine öffentliche Freigabeversion. Kopieren erfolgt auf Wunsch. Ohne Zugriff auf die Zwischenablage lässt sich der Code vollständig markieren. Auch bei ausgefallener Liste bleiben Eingabe und Verwaltung erreichbar. Keine automatische Weitergabe und keine Aktivierung in der internen Beta.

Chromium mit zwei synthetischen Konten bei 320, 390 und 440 px. [Oben die erste Fassung, unten der vollständig lesbare Code bei 320 px](review/v244-code.webp). Die Probe bei 440 px hält die Reservierung bis zum Widerruf zurück. Danach folgen eine erneute Prüfung, genau eine Freigabe des Trainingsplatzes und kein GPS-Start. [Verwaltung und abgewiesener Trainingsstart](review/v244-revoke.webp). Ein Widerruf nach der letzten Prüfung bleibt eine Grenze dieser clientseitigen Kontrolle.

Beide Builds, TypeScript, 2.139 Tests in 368 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Kein Nachweis für den produktiven Dienst oder ein Gerät.

## Private Strecken nach dem iOS-Upgrade ab V245

[Chromium-Vergleich](review/v245-routes.webp) von links nach rechts. V172 mit leerem Verzeichnis bei 390 px, dann regulärer Sprint, Strecken und Profil mit simulierten iOS-Rändern bei 402 px. Gleiche Illustration und Schalter. Die Kontoansicht zeigt zuerst die eigenen Strecken, getrennt von der Community. Im separaten Offline-Test liefert der SDK-Transport nur für die exakte eigene Verzeichnisabfrage eine künstliche Strecke von 491 m. Fremde Konten, andere Felder und Schreibversuche werden abgewiesen.

Der Debug-Simulator quittiert die vier Kontoaufnahmen in fester Reihenfolge. Der neue Bericht `runnit-ios-account-v3` verlangt zusammen mit dem Upgrade sieben verschiedene PNGs. Eine übersprungene Streckenaufnahme darf keinen Nachweis erzeugen. Die Testseite prüft Motiv, eigene Version und Platz oberhalb der Navigation.

Build 951 aus `42b5e79a` mit geprüften Originalquellen erneut instrumentiert. Die Browserprobe erreichte alle Marker bis zum Logout. Beide Builds, TypeScript einschließlich Simulatoradapter, 2.139 Tests in 368 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Der Browser ersetzt die native Bridge. Die Simulatorprüfung bleibt separat.

## Gastprofil und lokaler Creator ab V246

[Vergleich Gastprofil und Creator bei 390 px](review/v246-guest.webp) von oben nach unten. Originaler Street-Build aus `1a000eda` mit `STREET_QA_GUEST=1`, regulärer Einstieg mit WebGL und Chromium mit simulierter iOS-Bridge ohne WebGL. Die unterste Zeile zeigt den illustrierten Ersatz. Im regulären Einstieg ersetzt das klassische Profil den Link zur isolierten Demo.

Die Gastansicht lädt keine private Historie. Ein lokal gespeicherter Look übersteht den Neustart und bleibt beim Anmelden im getrennten Gastspeicher. Alle zehn Tutorialschritte sind erreichbar. Geschützte Kapitel werden Gästen über dem Rennmenü erklärt. Der Rückweg zum Profil bleibt beim Wechsel zwischen Registrierung und Login erhalten. Fremde Rücksprungadressen verfallen.

Prüfung mit synthetischer Anmeldung, Einmalcode, Rückkehr zum Profil und getrennten Einstellungen. 320, 390, 440 und 844 px im Querformat geprüft. Auch die separate Creator-Probe mit privater Sicherung bestand. Beide Builds, TypeScript, 2.139 Tests in 368 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Keine Geräteabnahme.

## Ranglistenfreigabe aus der Runner DNA ab V247

Das Schild öffnet die bestehende Freigabe für 1v1-Ergebnisse. Der Rückweg stellt Registerkarte und aktive Sprintdistanz wieder her. Der Link enthält weder Konto-ID noch frei wählbares Ziel. Öffnen und Zurückkehren lösten in der Browserprobe keine Änderung der Freigabe aus. Ein Widerruf, eine unbestätigte Änderung und erneutes Laden wurden separat geprüft.

[320 px](review/v247-dna.webp) und [Querformat vor und nach Korrektur](review/v247-land.webp). Das Schild ist bei geringer Höhe am Profilkopf verankert. Der Rückweg ist bei 844 × 390 vollständig sichtbar. Die Prüfung deckt 320, 390, 440 und 844 px ab. Beide Builds, TypeScript, 2.140 Tests in 368 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden.

### Simulatornachweis für V245

[Apple-Runner](https://github.com/Tokioace/Runnit/actions/runs/49422954621/job/152128343505) mit `491a7aaa` über dem instrumentierten Vorgänger `42b5e79a`. Sieben unterschiedliche PNGs von 1206 × 2622 mit geprüften SHA-256-Werten aus [Upgrade](review/v245-simulator.json) und [Kontobericht](review/v245-account.json). [Intro, Home und verweigerte Standortfreigabe](review/v245-ios-launch.webp). [Oben V172 in Chromium, unten iOS-Simulator](review/v245-ios-reference.webp). Konto, 60-m-Auswahl, Streckenübersicht einschließlich eigener Version und Archivlauf von 12,34 s sind sichtbar. Im Profil steht der Archivlauf oberhalb der Schnellzugriffe. Im Simulator sind die temporären Coach-Hinweise bei der Aufnahme bereits verschwunden. Motiv, Rennwahl und Navigation bleiben erkennbar. Die Offline-Probe belegt weder den Live-Dienst noch die späteren Änderungen ab V246 oder TestFlight.

## Streckenfreigaben im gemeinsamen Upgrade-Test ab V248

Die bestehende Katalogabfrage prüft jetzt auch `public.shared_courses(text,uuid,uuid)` mit zwei optionalen Parametern. Bei der erneuten Abfrage in RUNNIT-BETA fehlten alle 16 erwarteten Signaturen. Keine Kontozeilen gelesen, keine DDL- oder Datenänderung. Ein Web- oder Simulatorerfolg reicht weiterhin nicht für die Freigabe.

Nur im zurückgerollten Teilupgrade mit synthetischen Konten wird eine private Strecke unter einem eigenen Link veröffentlicht. Eine fremde Sitzung muss scheitern. Nach jeder der drei Meldungen zu Chat oder Crew müssen der direkte Zugriff und die Sichtbarkeit in der Liste entfallen, während der Eintrag des Eigentümers erhalten bleibt. Die separate Probe zur Kontolöschung prüft vorab Meldung, Version, Eigentümer und verknüpften Schlüssel. Nachher muss nur der anonymisierte Sperrwert des Links bleiben. Die Prüfung des historischen Duellergebnisses bleibt bestehen. Kein Einbau in das auslieferbare SQL-Paket.

35 lokale Generatortests bestanden. Die Ausführung des kombinierten SQL in PostgreSQL 17 mit PostGIS ist separat über GitHub nachzuweisen. [GitHub-Prüfstand V247](https://github.com/Tokioace/Runnit/commit/779903def65f1d96f4de79234fbb7ca921ec9e7b) mit fünf erfolgreichen Workflows.

## Trainingsziel in Street Routes ab V249

[Vorher, erster Entwurf und finale Ansicht](review/v249-training.webp) bei 390 px. Die Markierungen A und B oder A/B verdeutlichen die Laufrichtung. Der Streckenausschnitt zeigt ausschließlich den geplanten Verlauf. Die Zeit endet wie zuvor beim letzten akzeptierten Messpunkt. Die Genauigkeitsangabe bezieht sich auf diesen Standort. Weder Rang noch Sieg werden daraus abgeleitet. [Vergleich mit dem eigenen Ghost bei 320 und 390 px](review/v249-ghost.webp). Der zweite Lauf ohne Einwilligung überschreibt den gespeicherten Ghost nicht.

Zehn synthetische Trainingsszenarien im regulären Chromium-Einstieg bestanden. Beide Zielaktionen sind bei 320, 390, 440 und 844 px vollständig sichtbar und antippbar. „Noch einmal“ kehrt ohne neue GPS-Anforderung zur Startprüfung zurück. Die Einwilligung zur Speicherung und die Sicherheitsbestätigung sind zurückgesetzt. Beide Builds, TypeScript, 2.140 Tests in 368 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Keine Messabnahme im Feld.

[PostGIS-Lauf zu V248](https://github.com/Tokioace/Runnit/actions/runs/49427765061/job/152144556546) bestätigt die 16 Signaturen mit Negativkontrollen, das gemeinsame Teilupgrade, Sperren, getrennte Moderation, Entfernung des synthetischen Gegenkontos und vollständiges Zurückrollen. Alle fünf PR-Workflows waren erfolgreich.

## Zeitkarte für Street Routes ab V250

[Ergebnis und Kartenvorschau](review/v250-card.webp) mit synthetischen Testdaten. Der erste Tipp bereitet die Vorschau vor, der zweite übergibt eine quadratische PNG-Datei. In Chromium wurden die drei Texte beim Zeichnen kontrolliert. Die 1080 × 1080 Pixel enthalten die eigene Zeit, die Sportart und die Kennzeichnung als ungeprüftes Training. Schließen allein löst keine Übergabe aus.

Der separate native Aufruf akzeptiert im gebündelten iOS-Client nur die eindeutige Trainingsadresse für die gewählte Streckenversion. Die Adresse selbst bleibt außerhalb der Brückenargumente. Bei Navigation vor Übergabe wird das Bild verworfen. Eine bereits an das System übergebene Freigabe kann die App nicht zurückholen. Eine verspätete Antwort gehört nicht zur neuen Strecke.

Beide Builds, TypeScript, 2.142 Tests in 368 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests und zehn Chromium-Trainingsszenarien bestanden. Der Web-Teilen-Dialog war simuliert. Native Kompilierung, Darstellung und Abbruch auf dem Gerät sind separat zu prüfen. Alle fünf GitHub-Workflows zu V249 waren erfolgreich.

## Creator nach dem iOS-Upgrade ab V251

Nach dem synthetischen Upgrade von 1.0 (951) führt die Probe vom Profil in den Creator, wechselt das Modell und prüft die unveränderte lokale Auswahl vor dem Speichern. Danach muss derselbe Look nach dem Weg über das Profil beim erneuten Öffnen ausgewählt sein. Die Gastgarderobe bleibt getrennt. Erst nach erneuter Profilprüfung folgt die Abmeldung.

Der DEBUG-Lauf verlangt acht unterschiedliche Aufnahmen (runnit-ios-account-v4). Ein sichtbares SVG ist für die Prüfung der lokalen Auswahl zulässig. Die Qualität der WebGL-Darstellung ist separat zu bewerten.

Beim Übertragen des lokal geprüften Zwischenstands brach die Cloud-Verbindung ab. Der hier rekonstruierte Test benötigt eine eigene Prüfung. Keine Übertragung der lokalen Prüfergebnisse, keine Apple-Abnahme. Die fünf Workflows zum Vorgänger a14598ee waren erfolgreich.

## Zielansicht und Zeitkarte ab V252

V251 ist auf 45ec6299 mit allen sechs Workflows bestätigt. [Chromium-Upgradetest](https://github.com/Tokioace/Runnit/actions/runs/49432142078) mit instrumentierter 951, synthetischem Konto, lokalem Creator, Rückkehr zum Profil und Abmeldung bestanden.

[Vorher](review/v250-card.webp) · [Erste Fassung](review/v252-draft.webp) · [Überarbeitet](review/v252-finish.webp). Selbe Teststrecke, derselbe Ghost, dieselbe Zeit. Erste zwei Spalten bei 390 × 844. Im letzten Vergleich zusätzlich dieselbe Zielansicht mit simulierten oberen und unteren Rändern von 47 und 34 px sowie der Dialog bei 320 × 568. Ergebnis und Streckenverlauf erhalten mehr Raum. Die zweite Fassung verwendet ein dezentes Raster für die schematische Strecke. Die Zeitkarte passt das Motiv in der Breite ein und vergrößert den Trainingshinweis. GPS-Schätzung und exportierte Felder bleiben unverändert.

[Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/49433143441) auf 6623fd39 bestanden. Zielansicht bei 320, 360, 390, 440 und 844 px, zusätzlich 125 % Schriftgröße bei 390 px, Fokus nach Escape, Alt-Text und Trefferflächen im Dialog geprüft. Beide Varianten haben sechs grüne Workflows. Die CI-Aufnahmen sind synthetisch. Keine Gerätemessung, kein Nachweis des iOS-Teilen-Dialogs und keine pauschale visuelle Freigabe.

## Stabile Sprint- und DNA-Auswahl ab V253

Auf dem regulären Vorläuferbuild V251 sprang der Viewport im neuen Tastaturtest beim Wechsel der Sprintdistanz von 64 px auf 0. Jetzt setzen nur explizit markierte Ersetzungen der Auswahl auf /races und /dna den Seitenanfang aus. Normale Links, Zurück und Vorwärts sowie die Sichtbarkeitsprüfung bleiben erhalten. Keine Übernahme von Konto- oder Tutorialdaten in die Markierung.

Chromium mit synthetischen Konten, 320 × 568 und 125 % Schriftgröße. Sprintdistanz, Solo und Ghost sowie Profilansicht und Form-Distanz mit Enter gewechselt. Nach zwei Frames bleiben Tastaturfokus und Scrollposition erhalten. Die regulären Browserprüfungen für Sprint und Verlauf sowie 2.142 lokale Tests, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Die Browserprüfungen laufen jetzt zusätzlich in der lesenden CI für öffentliche PRs. Die Aufnahmen stehen als kurzlebiges Artefakt bereit.

## Navigation beim Laden ab V254

[Vorher und nachher](review/v254-loading.webp), je ein Paar bei 390 × 844 und 320 × 568. Dieselbe reguläre Home-Ansicht, identisches synthetisches Konto und absichtlich verzögertes Sprint-Modul. Die Ladeansicht zeigt weder das vorherige Profil noch dessen Namen. Die Navigation bleibt bei gewöhnlichen Menüwechseln erreichbar. Während der Anmeldung, auf der Karte und bei aktiven Läufen erhält die Ladeansicht kein Dock.

Der Chromium-Test öffnet Rennen, wechselt während der Verzögerung zurück auf Home, schließt das dort erwartete Tutorial und öffnet Rennen erneut. Ohne weitere private Crew- oder Terminabfragen. Keine Animation der Ladeansicht bei reduzierter Bewegung. Danach Solo, Ghost, 1v1 und die weiteren regulären Browserprüfungen bestanden. Lokal zusätzlich 2.142 Tests in 368 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Der gestartete Apple-Simulatorlauf gehört zu V252.

## Profil bis zum Dock ab V255

[Vorher oben und nachher unten](review/v255-profile.webp). Links und Mitte je ein reguläres Konto mit zwei Läufen und simulierten iPhone-Rändern bei 375 × 812 und 402 × 874. Rechts das Gastprofil bei 390 × 844. Die Anmeldung erklärt Bestzeiten und Rivalen. Der lokale Look ist getrennt. Bei angemeldeten Konten bleiben die letzten Läufe, der Creator und die direkten Wege zu Konto, Datenschutz und Abmeldung erhalten.

Vorher überdeckte das Dock in der Testhistorie bei 375, 390, 402 und 440 px Breite zwischen 6,8 und 47,6 px der Profiloptionen. Nach zwei Durchgängen bleiben bei diesen vier Größen mindestens 44 px zwischen Profiloptionen und Dock. Im kompakten Format 320 × 568 ist Scrollen erforderlich. Der Test prüft beide Kanten jeder Profiloption und Kontoaktion nach dem Scrollen. Login, OTP, Gast-Creator, Verlauf und Kontowechsel liefen mit synthetischen Daten in Chromium. Keine echten Anmeldungen. 2.142 lokale Tests, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden.

## Private Auswahl im Zeitvergleich ab V256

[Auswahl und zurückgezogene Freigabe](review/v256-comparison.webp) im regulären Chromium-Build mit synthetischen Konten. Home erstellt erst beim Öffnen des Vergleichs ein Ticket zur aktiven Sitzung, Person und Distanz. Nach Reload ohne aktives Ticket erscheint kein Ersatzgegner. Die erneute manuelle Auswahl bleibt möglich. Bei fehlender Freigabe bleibt der Vergleich ebenfalls leer. Geprüft wurden beide Home-Links, URL und Navigationseintrag ohne Konto-IDs, fremde und abgelaufene Sitzungen, Freigabewechsel und die erneute Auswahl. Lokal bestanden 2.144 Tests in 369 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests.

**Nachtrag zu V252** — [Apple-Simulatorlauf 49437729710](https://github.com/Tokioace/Runnit/actions/runs/49437729710) auf 6623fd391c5addebae935ba18131955c83b1268a mit Originalquellen 42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5, instrumentierter 951 und synthetischen Offline-Antworten. Native Kompilierung und Upgrade bestanden. [Startnachweis](review/v252-simulator.json), [Kontonachweis](review/v252-account.json) und [acht Aufnahmen](review/v252-simulator.webp) überprüft. Alle SHA-256-Werte stimmen, acht verschiedene PNGs bei 1206 × 2622 px. Die Creator-Aufnahme zeigt die gespeicherte Auswahl nach dem erneuten Öffnen. Das Dock verdeckt in diesem älteren Profil einen Teil der Optionen. V255 verbessert das Layout in Chromium. Die nachfolgenden Änderungen brauchen eine neue Simulatorprüfung. Keine Signatur, kein Upload, keine Bestätigung von WebGL, Gerätesensoren oder Live-Daten.

## Coach nach dem Laden ab V257

[Verzögerter Einstieg und Sprint](review/v257-tips.webp). Der alte Hinweis lief schon im Ladebildschirm. Jetzt bleibt die Navigation bedienbar. Erst in der Sprintauswahl erscheint der GPS-Hinweis. Bei 320 und 390 px liegen Zoe und der Hinweis zwischen den beiden Navigationsbuttons und oberhalb der Moduswahl. Das Tutorial bleibt zwischen den Zielseiten gemountet.

Der reguläre Chromium-Test hält das Sprint-Modul 4,8 s zurück und prüft, dass der Tipp weder zu sehen noch als gelesen gespeichert ist. Nach dem Laden wird er bewusst geschlossen. Der Gaststart spielt den 2,84-s-Jubelpuffer in Chromium mindestens 2,4 s ab. Das ist eine Laufzeitprüfung des Web-Audio-Knotens. Lautstärke, Stummschalter und akustische Qualität am iPhone bleiben offen. Login, Gast, OTP, Sprint, 2.144 lokale Tests, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Sechs GitHub-Workflows zu V256 erfolgreich.

## Streckenvorschau ab V258

[Einzeltreffer im Hochformat](review/v258-courses.webp) und [Querformat mit Editor und Detailansicht](review/v258-landscape.webp). Oben bzw. links der frühere Zustand. Bei genau einem Treffer im eigenen Verzeichnis zeigt dieselbe Verknüpfung jetzt die größere lokale Skizze, Distanz, Streckenform und „Strecke prüfen“. Die Detailansicht bleibt der nächste Schritt vor dem Training. Keine zusätzliche Standort- oder Kartenabfrage. Mehrere Treffer, öffentliche Liste und leerer Zustand behalten ihre Darstellung.

Bei 320, 375, 390, 402, 440 und 844 px prüft Chromium alle vier Ecken, seitlichen Überlauf, Navigation und GPS-Zugriffe. Die erste Querformat-Fassung überlagerte Titel im Editor und in den Details. Nach unabhängiger Prüfung begrenzt die Regel den Titel auf die Übersicht. Beide Kopfleisten haben zusätzliche Bedienprüfungen. Getrennte synthetische Upgrade-Probe ab 951 im Browser inklusive 491-m-Strecke, Creator und Abmeldung bestanden. 2.144 lokale Tests, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Alle sechs GitHub-Workflows zu V257 erfolgreich. Kein Gerätenachweis.

## Öffentliche Zeiten und Vergleiche ab V259

[Leere Liste und Ladefehler vorher und nachher](review/v259-rankings.webp). Home und die reguläre Liste erklären die fehlende öffentliche 1v1-Zeit ohne Rang- oder Freigabeversprechen. Beim Fehler bleibt die Distanz sichtbar und „Erneut laden“ hat eine eigene Zeile. Die direkte Gegnerwahl ersetzt den aktuellen Verlaufseintrag mit einem undurchsichtigen Ticket. Der letzte gültige Vergleich ist an Distanz und Sitzung gebunden. Nach Neuladen, Widerruf oder Rückkehr zu einem abgelaufenen Vergleich erscheint kein Ersatzgegner.

Chromium mit synthetischen Konten. Geprüft wurden alle drei Distanzen auf Home für Gäste und Mitglieder bei 320 und 390 px, die erneute Abfrage nach einem Fehler bei 100 m, Tastengröße und Textabstand bei 320, 390, 440 und 844 px, die Auswahl ohne weitere Abfrage, Fokus, Navigation ohne Konto-IDs, Reload, identische Distanz in zwei Verlaufseinträgen sowie Vor und Zurück. 2.144 lokale Tests, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden.

**Nachtrag zu V258** — Alle sechs GitHub-Workflows erfolgreich. [Apple-Simulatorlauf 49443264031](https://github.com/Tokioace/Runnit/actions/runs/49443264031) auf 4ed92fb33b05821cc8f082123f25e88b71a18e60 mit instrumentierten 951-Quellen 42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5 und synthetischen Offline-Antworten. [Start](review/v258-simulator.json), [Konto](review/v258-account.json), [acht Ansichten](review/v258-simulator.webp) sowie [V252 und V258 im Vergleich](review/v258-upgrade.webp). Alle acht PNGs bei 1206 × 2622 px haben verschiedene und bestätigte SHA-256-Werte. Die größere Streckenskizze und die zusätzlichen Profiloptionen bis zur Abmeldung liegen oberhalb der Navigation. Der historische Lauf bleibt im Archiv, der Creator zeigt die gespeicherte Auswahl. Die Ranglistentexte im Simulator stammen noch aus V258. Kein signierter Build oder Upload.

## Stabile Navigation ab V260

Der Ladebildschirm und das fertige Sprintmenü hängen die Navigation nacheinander ein. Die frühere CSS-Regel startete bei jedem Einhängen eine Bewegung um 7 px und blendete den aktiven Link aus 42 % Deckkraft ein. V260 nimmt den Link aus dieser Regel und aus der Verkleinerung beim Drücken heraus. Das Symbol reagiert bei aktivierter Bewegung weiterhin.

Der Vergleich des gebauten CSS mit PostCSS bestätigt die Entfernung beider Regeln am Link. Der neue Regressionstest schlägt mit den V259-Stilen erwartungsgemäß fehl. Beide neuen Tests bestehen mit V260. Regulärer Build, Webvorschau, Typprüfung, 2.146 lokale Tests in 370 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Syntax und Upload-Pfad der Browserprüfung wurden separat kontrolliert.

**Offene Sichtprüfung** — Chromium konnte in der eingeschränkten Umgebung nicht gestartet werden. Die erneute Ausführung endete mit einem Verbindungsabbruch. In `scripts/qa-account-street.mjs` den kalten Wechsel mit reduzierter Bewegung und bei regulärer Bewegung prüfen. Die zweite Passage verwendet 390 × 844 px mit 47 und 34 px sicheren Rändern. Bei beiden Porträts in `screens/menus/dock-loading.png` und `screens/menus/dock-ready.png` müssen Position, Größe und Erreichbarkeit beider Ränder von „Rennen“ gleich bleiben. Die Bildschirmaufnahmen und das Ereignisprotokoll im Workflow auswerten. Kein abgeschlossener Browser- oder Gerätenachweis für V260.

## Auswahl ohne randomUUID ab V261

Die direkte Auswahl aus Profil, Runner DNA und Rangliste übergab bisher nur mit `crypto.randomUUID` zuverlässig eine Referenz an die Zielseite. Eine WebView ohne diese Funktion konnte eine Ausnahme auslösen oder beim Vergleich den nächstliegenden Gegner anzeigen. Die Auswirkung wurde als Kompatibilitätsrisiko im Code identifiziert. Ein Ausfall auf einem konkreten iPhone ist nicht bestätigt.

Die gemeinsame Navigation verwendet ersatzweise 16 sichere Zufallsbytes aus `crypto.getRandomValues`. Die tatsächlichen Personen und Läufe bleiben in der aktiven Sitzung. Fehlt die sichere Zufallsquelle oder schlägt der Zugriff fehl, verfällt die vorherige Auswahl. Der Verlauf zeigt seine Liste und einen Hinweis, die Rangliste meldet einen nicht verfügbaren Vergleich. Die Erzeugung von Schlüsseln für Rennen, Anmeldung und Schreibzugriffe bleibt unverändert.

Geprüft wurden getrennte Sitzungen und Distanzen, ausbleibende und fehlschlagende Zufallsquellen, ein gesperrter Zugriff auf die Crypto-Eigenschaft und die gerenderte Ranglistenkomponente ohne Ersatzgegner. In der isolierten Kopie mit identischem Lockfile bestanden der reguläre und der Street-Build, die Typprüfung, 2.149 Tests in 371 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests. Die neuen Browserfälle in `qa-account-history.mjs` und `qa-account-rankings.mjs` sind syntaktisch geprüft. Chromium, der echte iOS-WebView und GitHub-Checks für diesen Stand bleiben offen.

## Kompatibilität im regulären Client ab V262

Der ältere SDK-Test setzte das 60-m-Merkmal in seiner eigenen Clientkonfiguration. Der neue Test in `tests/iosSprintCapability.test.mjs` lädt den regulären Client mit den beiden synthetischen Vite-Werten. Er fängt die HTTP-Anfragen des installierten SDK im Prozess ab. Der nachgestellte native Schlüsselspeicher liefert eine bestehende Sitzung. Keine Live-Konten, Netzwerkanfragen, GPS-Messungen oder Datenbankänderungen.

Geprüft sind die Wiederherstellung der Sitzung, die öffentliche 60-m-Liste, der eigene historische 75-m-Eintrag mit 12,34 s, die Abfrage aktiver Duelle sowie isolierte Aufrufe für Erstellung, Beitritt, Bereitschaft, Zielmeldung und Ergebnis. Ein neuer 75-m-Start endet vor dem Versand. Keine dieser Antworten belegt ein reales Rennen. In einer separaten Testkopie ließ das absichtlich geänderte Clientmerkmal die neue Prüfung wie erwartet scheitern.

Für den Offline-Simulator kontrolliert nur der Kandidat auf Datenanfragen `X-Client-Info: runnit/sprint-60-v1`. Der Test behält einen Fehler auch dann, wenn das SDK ihn abfängt. Die Vorgängerversion und ihre per Hash geprüfte Testanbindung bleiben unverändert. Das Merkmal beschreibt die Clientfähigkeiten. Es verleiht keine Berechtigung. Das reguläre Paket muss den zusätzlichen Prüfcode ausschließen. Der Vergleich der beiden gebauten Pakete bestätigt die Trennung.

Lokal bestanden 2.151 Tests in 372 Dateien, beide Webbuilds, die Typprüfungen einschließlich des Simulatorzusatzes, 46 iOS-Projektprüfungen und 10 paketierte API-Tests. Der neue Prüfweg im Apple-Simulator, Chromium, die echte Gateway-Weiterleitung, Datenbankrichtlinien und der Mischbetrieb mit und ohne Realtime stehen aus. Keine signierte Installation und kein Upload.

## Übergang ins Sprintmenü ab V263

Die [Browserprüfung von V262](https://github.com/Tokioace/Runnit/actions/runs/49496223801) und die fünf weiteren PR-Prüfungen sind grün. Lokal bestanden in Chromium die regulären Einstiege für Verlauf und Rangliste einschließlich der [Auswahl ohne randomUUID](review/v262-choices.webp), das Upgrade von Build 951 für 60 m in Solo und Ghost sowie der Wechsel von Home zu Rennen. Alle Konten sind synthetisch. Der [Vergleich V259 und V262](review/v262-dock.webp) zeigt je zweimal denselben Übergang bei 390 × 844 mit 47 und 34 px Sicherheitsabstand. V259 startete den Eintrittseffekt am aktiven Tab zweimal. V262 behielt in beiden Phasen dieselben Koordinaten und die Trefffläche von rund 63 × 53 CSS-Pixeln.

Im [Vergleich V262 und V263](review/v263-loading.webp) stehen links die beiden frühen Aufnahmen mit Bewegung bei 390 × 844, rechts die beiden mit reduzierter Bewegung bei 320 × 568. Jeweils zuerst V262. Der Schriftzug verdeckte vorher den Fluchtpunkt und erschien zu Beginn fast unsichtbar. Jetzt liegen Logo und Ziel auf der abgedunkelten Laufbahn. Die Lichtspur läuft höchstens viermal und bleibt bei reduzierter Bewegung statisch. Nur bekannte Menüziele erhalten einen festen Text. Keine Kontonamen oder URL-Werte im Ladetext. Das Sprintmodul wurde in Chromium zurückgehalten. Dabei wurden Lesbarkeit, Animationen, Navigationswechsel und der verzögerte Coach geprüft. Regulärer und Street-Build, Typprüfung, 2.151 Tests in 372 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden.

Zusätzliche unabhängige Prüfung und Reproduktion in Chromium gegen V263 mit verzögertem Sprintmodul. Ohne Vorauswahl verlinkte die Karte anfangs auf 100 m, nach dem Laden auf 60 m. Ein weiterer Druck auf Rennen vor dem Laden verwarf die explizite Wahl Solo 50 m zugunsten eines gespeicherten Ghost 100 m. Der auf Profil gesetzte Tastaturfokus ging in beiden Fällen beim Modulwechsel verloren. Keine Rennen gestartet.

## Distanz und Fokus ab V264

Die Karte und das Sprintmenü lesen bei direktem Einstieg ohne Vorauswahl denselben Standard von 60 m. Solange das Modul lädt, löst ein zweiter normaler Druck auf den bereits geöffneten Menüpunkt keine neue Navigation aus. Unterseiten wie Street Routes behalten den Rückweg zum Sprintmenü. Bei gesetztem Fokus im Lade-Menü wird derselbe Link nach dem Austausch fokussiert, falls die Adresse gleich bleibt und kein anderes Element den Fokus erhalten hat. Die zweite unabhängige Prüfung führte zur Ausnahme für modifizierte Klicks und zur Gegenprobe mit der Eingabetaste beim Wechsel zu Home.

In Chromium hielt `qa-account-street.mjs` den echten Sprintcode in zwei weiteren Tabs zurück. Ohne Vorauswahl blieb die Karte bei 60 m. Trotz gespeichertem Ghost über 100 m blieb die ausdrückliche Wahl Solo 50 m nach einem weiteren Druck erhalten. In beiden Fällen blieb Profil fokussiert. Beim vorzeitigen Wechsel zu Home griff die Navigation nicht in den Fokus des Tutorials ein. Der Test für beide Bewegungsmodi und die fünf Sicherheitsabstände in Solo, Ghost und 1v1 bestand. Beide Webbuilds, Typprüfung, 2.151 Tests in 372 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden lokal. Die Prüfung im nativen WebView mit VoiceOver steht aus.

## Rangliste und iOS-Nachweis ab V265

[Vergleich der Rangliste](review/v265-rankings.webp). Oben jeweils V264 und V265 mit verzögerter Antwort über 50 m und ungültiger Antwort über 100 m bei 390 × 844. Unten die leere Rangliste über 60 m vor und nach der Änderung und beide Anforderungen auf V265 bei 320 × 568. Die Anfrage und der Fehler benutzen dieselbe Überschrift, Position und Stadionansicht. „Alle Zeiten“ ist ein Zeitraum. Auf kleinen Geräten dunkelt die Fläche hinter dem Text über dem Schuh ab. Eine unabhängige Sichtprüfung der zwölf Paare fand noch eine Zeile Höhenunterschied bei 320 px. Die schmale Karte reserviert jetzt beide Zeilen. Chromium vergleicht Breite, Höhe und Position der beiden Zustände exakt bei 320 × 568, 390 × 844, 440 × 956 und 844 × 390. „Erneut laden“ wurde per Eingabetaste betätigt. Der Fokus blieb im Ergebnisbereich. Weder alte Plätze noch eine erfundene leere Liste erschienen bei einem Fehler.

V265 bestand lokal die regulären und isolierten Webbuilds, Typprüfung, 2.151 Tests in 372 Dateien, 46 iOS-Projektprüfungen, 10 paketierte API-Tests sowie Ranglisten- und Realtime-Szenarien in Chromium. Die getrennten Browser-Upgrades von Build 951 über 50 und 100 m auf V264 bestanden mit Neustart, Kontowechsel, Solo und Ghost. Der entsprechende 60-m-Lauf wurde gegen V262 ausgeführt. Alle sechs PR-Prüfungen für V264 sind grün.

[iOS-Simulator V262](https://github.com/Tokioace/Runnit/actions/runs/49496975337) mit Kandidat `cf2717a2` und Vorgänger `42b5e79a`. [Startprotokoll](review/v262-simulator.json), [Kontoprotokoll](review/v262-account.json) und [acht Aufnahmen](review/v262-simulator.webp). Alle acht unterschiedlichen PNG-Dateien bei 1206 × 2622 anhand der SHA-256-Werte, Reihenfolge, Quellstände und Protokollfelder geprüft. Offline mit synthetischer 951-Sitzung, Archivzeit über 75 m, Wiederherstellung, Abmeldung, Sensorbrücke, nativem Sitzungsspeicher und verweigertem Standort. [V258 und V262](review/v262-upgrade.webp) zeigen dasselbe Konto mit 60 m auf Home und im Sprintmenü. Auf Home bezeichnet der neue Text präziser die fehlende öffentliche Zeit. Auf der Sprintaufnahme ist in V262 der GPS-Hinweis sichtbar, bei V258 das Logo. Die Hinweisphase unterscheidet sich, daher kein zeitgleicher Animationsvergleich. Die Aufnahmen belegen weder spätere Versionen noch eine echte GPS-Messung, eine signierte Installation oder Testerzugang.

## Wiederaufnahme bei Listenfehlern ab V266

[Vergleich V265 und V266](review/v266-recovery.webp) bei 390 × 844. Gleicher synthetischer 60-m-Zieleinlauf, derselbe aktive Account, keine weitere Realtime-Nachricht. Die Suche nach aktuellen Duellen liefert HTTP 503. Der Einzelstatus und beide Ergebniszeilen sind lesbar. V265 blieb nach „Zielzeit lokal · Prüfen“ auf der Karte. V266 prüft das konkrete Duell, bestätigt die Paarung und zeigt den Zeitvergleich. In V266 wurde zuvor auch der Ausfall beider Lesewege geprüft. Die lokale Zielmeldung und ein anderer gespeicherter Ergebnishinweis blieben erhalten. Keine erneute Übertragung der Zeit. Die Ergebnisanzeige nutzt ausschließlich die synthetischen Serverzeiten.

Bei fehlender Duell-ID darf eine nicht verfügbare Liste weder die Lobby leeren noch eine Vorschau freigeben. Bei Zeitablauf der Liste folgt für ein bekanntes Rennen die Einzelabfrage mit eigenem Zeitlimit. Ein abgebrochenes Konto und ein neuerer Zustand beenden die alte Abfrage. Die unabhängige Prüfung hat die Sperren geprüft und ein ausdrückliches Warten auf die wieder aktive Schaltfläche empfohlen. Der aktualisierte Chromium-Test bestand erneut. Er ist jetzt Teil des Browser-Workflows. Zusätzlich verlief der Upgrade-Test mit einer offenen Zielmeldung aus 951 erfolgreich, einschließlich Schutz vor konkurrierendem Solo-Start, Kontowechsel und Neustart. Nur die Vorgängerversion begann diesen historischen Lauf.

Beide Webbuilds, Typprüfung, 2.151 lokale Tests in 372 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Der Browser verwendet den regulären Client mit abgefangenen HTTP- und WebSocket-Aufrufen. Echte Realtime-Zustellung, RLS und physische Geräte bleiben offen.

## 1v1-Ergebnis ohne Replay ab V267

[Hochformat](review/v267-results.webp) mit identischem synthetischem Ergebnis über 60 m bei 390 × 844 und 320 × 568, jeweils V266 und V267. [Querformat](review/v267-wide.webp) bei 844 × 390 oben V266, unten V267. Unter dem Ergebnis blieben bei 320, 390 und 440 px Breite bisher 141, 324 und 391 CSS-Pixel frei. Nach dem Umbau sind es jeweils 12 px. Bei 393 × 852 mit 59 px oben und 34 px unten wurden aus 270 px noch 46 px einschließlich Sicherheitsabstand. Alle vier geprüften Bedienelemente trafen an beiden Rändern und waren mindestens 44 × 44 px groß. Keine horizontale Verschiebung. Keine künstlich ergänzten Messdaten.

[Weitere Zustände](review/v267-states.webp) mit langem Namen bei Gleichstand, unterbrochener Gegenspur aus Sicht des betroffenen Kontos, vollständigem eigenen Replay und wiederhergestelltem Archiv. Beim ersten Entwurf verdeckte der untere Rand im Querformat einen Teil der Revanche. Der Zeitvergleich und die Aktionen teilen sich jetzt die rechte Spalte, die Fotofläche nutzt links die verfügbare Höhe. Eine unabhängige Sichtprüfung fand außerdem den angeschnittenen hinteren Läufer bei Gleichstand auf dem größten Gerät. Der korrigierte Bildausschnitt zeigt beide Gesichter.

Chromium am regulären Einstieg mit synthetischen Antworten. Der Standardlauf und `STREET_QA_DUEL_TIE=1` für `qa-account-realtime.mjs` prüfen das bestätigte Ergebnis ohne Replay. Die Zwei-Konten-Probe mit `STREET_QA_DUEL_60=1 STREET_QA_REPLAY_GAP=1` für `qa-account-duel.mjs` bestand mit Replay, Unterbrechung, Revanche und Rangliste. Der Archivvergleich stammt aus der zweiten Layoutprobe vor der abschließenden Anpassung des Bildausschnitts für Niederlage und Gleichstand sowie der Querformatabstände. Diese Änderungen betreffen das abgebildete Archiv im Hochformat mit Sieg nicht. Der Upgrade-Test mit offener 951-Zeit bestand. Lokal beide Builds und Typprüfung erfolgreich, 2.151 Tests in 372 Dateien, 46 iOS-Projektprüfungen, 10 paketierte API-Tests. Native und reale Geräteabnahme dieses Ergebnisbilds offen.

## Rangliste in der iOS-Probe ab V268

[Upgrade-Probe in Chromium](review/v268-account-browser.webp) mit den beiden isolierten Webpaketen und der nachgebildeten nativen Brücke bei 402 × 874. Das Konto aus 951 öffnet Home, Sprint, Street Routes, Rangliste, Profil und den Creator, bestätigt den gespeicherten Look und meldet sich ab. Die Rangliste zeigt bei 60 m genau die synthetische öffentliche Zeit von NeonRush. AeroPilot erhält keinen künstlichen Rang. Der Test prüft beide Rückwege zu den eigenen Freigaben, ohne deren Zustand aus der Platzierung abzuleiten oder zu ändern.

Nur die temporäre Kandidatenkopie liefert den zusätzlichen Testdatensatz aus. Die Anbindung aus 951 wird vor der Anpassung gegen SHA-256 geprüft und nach dem Build wiederhergestellt. Die regulären Assets enthalten weder die beiden synthetischen Konto-IDs noch den Transportmarker. Bei der unabhängigen Prüfung waren eine falsche Abfragegrenze und eine verdeckte Ergebniszeile als mögliche Fehlbestätigungen aufgefallen. Die Probe erfordert deshalb eine erfolgreiche Top-100-Abfrage über 60 m. Ein Abruf von drei Zeilen auf Home reicht nicht. Die Ergebniszeile muss sichtbar, in der Mitte erreichbar und oberhalb des Docks sein. Negative Tests umfassen Gastzugriff, falsche Distanz oder Größe, veränderte Testanbindung und ausgelassene Ranglistenaufnahme.

Nur die Debug-Simulatorbrücke akzeptiert den zusätzlichen Schritt auf dem exakten lokalen Pfad `/leaderboard` ohne Query oder Fragment. Sie bestätigt weiterhin streng nacheinander. Das Kontoprotokoll `runnit-ios-account-v5` verlangt sechs Kontoaufnahmen. Zusammen mit dem unveränderten Startprotokoll sind neun verschiedene Aufnahmen erforderlich. Der Browsertest ersetzt weder WebKit noch die echte Keychain. Beide Webbuilds, Typprüfungen einschließlich Simulator, 2.152 Tests in 372 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden lokal. Die Ausführung auf dem Apple-Runner steht noch aus.

## Zielzeiten im 1v1 ab V269

[Vergleich bei 390 × 844](review/v269-waiting.webp). Links der bisherige Stand mit einer und zwei Zeiten, rechts die beiden korrigierten Zustände. Bei zwei bestätigten Zeiten und noch offenem Rennstatus wechselt der Hinweis zur ausstehenden Entscheidung. Die Abbruchbestätigung schließt. Das Podium wartet weiter auf den bestätigten Abschluss. „Status prüfen“ nutzt die serialisierte Leseabfrage. Ein zweiter Speicherversuch wird nicht ausgelöst.

Chromium mit simulierten Antworten im regulären Einstieg. `qa-account-realtime.mjs` hält die Kartensuche an, erzwingt nach der ersten Zeit einen weiteren HTTP 503 beim Abruf der Ergebnisse und prüft die Rückkehr über „Status prüfen“. Die lokale Zeit und ein separates ungelesenes Duell bleiben erhalten. Eintreffende zweite Zeit bei offenem Abbruchdialog, Fokus, keine vorschnelle Wertung, Sieg und Gleichstand mit langem Namen bei 320, 390, 393 mit sicheren Rändern, 440 und 844 Pixeln Breite geprüft. Eine zusätzliche Zwei-Konten-Probe mit verborgenem Rennstatus und GPS-Lücke lief beim ersten Entwurf. Echte Funkabbrüche und zwei iPhones bleiben offen.

## Rekorde und Woche ab V270

[Ansichten 067 und 111 vor und nach der Umstellung](review/v270-records-week.webp), jeweils mit Testdaten. [Archiv, Wertung, Rivalen und Wochenziel](review/v270-states.webp). Die frühere Oberfläche „Legends“ und die violette Statistik entfallen im regulären Einstieg. Auch die bisherigen Direktlinks `/leaderboard?classic=1` und `/stats?classic=1` laden Street Rivals. Die neuen Einstiege heißen „Rekorde“ und „Statistik und Wochenziel“. Nur ein gemeinsames Navigationsmenü je Ansicht. Historische 75 m bleiben Archiv, ohne Startaktion.

`qa-account-rankings.mjs` prüft Rekorde und Archiv mit der echten React-Navigation und simulierten Serverantworten. Den Umbruch der Kategoriebezeichnung korrigiert und die Trefferflächen bei 320, 390, 440 und 844 Pixeln Breite kontrolliert. `qa-account-history.mjs` prüft diese Formate für die Woche, die Vorauswahl eines belegten Ghost-Tabs, die Bestzeiten beider Modi, den Leistungsverlauf und die Rückkehr ins Laufbuch. Die Änderung von drei auf fünf Kilometer im simulierten Konto bleibt beim erneuten Öffnen über den alten Link erhalten. Eine erste Fassung zeigte beim Zurückgehen einen Anzeigefehler. Nach Entfernen des doppelten Scroll-Aufrufs erfolgreich wiederholt.

Reguläres Offline-Webpaket, TypeScript, Street-Build, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess und 2.152 lokale Tests in 372 Dateien erfolgreich. Kein Zugriff auf produktive Konten und keine Aussage zur Geräteabnahme.

## Sensoransicht ab V271

[Frame 003 vor und nach der Umstellung](review/v271-sensors.webp). Die Ansicht gehört zum GPS-Feldtest unter `/native-sensors` und ist ausschließlich in der nativen Laufzeit registriert. Beim simulierten Upgrade wird sie gezielt geöffnet, um einen verweigerten Standortzugriff nachzuweisen. Die reale App startet den Test erst durch Tippen. Die lokale Probe, Start- und Stoppsperren, erlaubten Distanzen und die Verarbeitung bei Wechsel in den Hintergrund bleiben unverändert.

`qa-ios-session-upgrade.mjs` mit zwei temporären Offline-Paketen in Chromium und nachgebildeter iOS-Brücke. Der komplette Weg von 951 über Intro, Home und abgelehnten Standortzugriff bis zur wiederhergestellten Sitzung und Abmeldung lief durch. Status und Bedienflächen bei 320, 390, 402 mit sicheren Rändern, 440 und 844 Pixeln Breite im sichtbaren Bereich. Die aktiven Ziele wurden im Browser per Treffertest geprüft. Die früheren iOS-Aufnahmen belegen diese Gestaltung noch nicht.

[Unsignierte Probe V268](https://github.com/Tokioace/Runnit/actions/runs/49505929613) bei `50d71453` erfolgreich. Das Protokoll bestätigt die Übernahme der synthetischen Sitzung aus 951, das Archiv und die Abmeldung. Die Originaldatei mit 34.376.578 Byte überschreitet das Übertragungslimit von 32 MiB. Der direkte Abruf über die GitHub-CLI wurde mit HTTP 403 abgewiesen. Für diesen Lauf fehlen deshalb der unabhängige lokale Bild- und Hashabgleich. Beim nächsten Offline-Lauf beide Artefakte in dasselbe temporäre Verzeichnis entpacken. `runnit-ios-smoke-diagnostics` enthält die Protokolle und die drei Startaufnahmen. `runnit-ios-account-screens` enthält sechs unveränderte PNGs des Kontos. SHA-256, Abmessungen, neun verschiedene Aufnahmen, Commit, Quelle und Reihenfolge vor der Sichtprüfung abgleichen. Keine Änderung am signierten Workflow.

## Knappe Zeiten ab V272

[Rekorde und Bilanz](review/v272-records.webp). Die Reihung richtet sich nach der validierten Platzierung. Bei kleinen Abständen nutzt die Anzeige dieselben Dezimalstellen wie der direkte Vergleich. 8,100 s und 8,104 s bleiben unterscheidbar. Das beschreibt die gespeicherten Werte, ohne eine Messgenauigkeit zu behaupten. Die persönliche Bilanz benennt die Grenze von 150 geladenen Einträgen. Die Wochenansicht nennt bei den Bestzeiten den längeren Bezugszeitraum.

`qa-account-rankings.mjs` prüft eine umgekehrt gelieferte 60-m-Liste und den anschließenden Kategoriewechsel. Die fünf distanzübergreifenden Kategorien nutzen den bestehenden SQL-Standardparameter 50, da auch dort das Argument validiert wird. Bestzeiten verwenden unverändert die ausgewählte Distanz. Keine Datenbankänderung.

Beide Web-Builds, TypeScript, 2.153 lokale Tests in 372 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess erfolgreich. Die Aufteilung der Diagnoseartefakte muss im nächsten Simulatorlauf bestätigt werden.

## GPS-Feldtest ab V273

[Vorher und nachher](review/v273-gps.webp) beim Rückweg von 003. Je zwei Aufnahmen mit 60 m, zuerst beim Öffnen mit 402 × 874 und sicheren Rändern, dann bei verweigertem Zugriff mit 320 × 568. Der Feldtest fordert GPS erst nach dem Tippen an. Ein Messblock erscheint erst mit Testbeginn. Bei veraltetem Startpunkt verschwindet auch die Genauigkeit. Nach dem Ende oder einem Abbruch führt der Weg zur nativen Diagnose am freiwilligen Export und dem Hinweis auf lokale Daten vorbei.

Die Browserprobe mit nachgebildeter iOS-Brücke prüfte 320, 390, 402, 440 und 844 Pixel Breite, verweigerten Zugriff, erneutes Vorbereiten, verspätete Rückrufe, Ablauf der Startposition, manuellen Abbruch, Export ohne Koordinaten und Freigabe der Ortung beim Wechsel. Bei 125 % Schrift war „60 Meter“ angeschnitten. Die Aufnahmen zeigen den Stand vor der Kürzung auf „60 m“. Der ergänzte Durchlauf verwendet „100 m“ bei 125 % und reduzierter Bewegung.

## Rückweg und Fokus ab V274

Die Zurück-Aktion einer laufenden Diagnose wartet auf eine gültige Stoppantwort mit derselben Mess-ID. Bleibt die Bestätigung aus, verschwindet der alte Messbericht. Ein erneuter Versuch verwendet dieselbe ID. Nach 30 Sekunden ohne Klärung bietet die Ansicht einen gesonderten Ausgang ohne Bestätigung. Das ist kein Nachweis eines Stopps. Der native Zeitbegrenzer und die Aufräumlogik bei erzwungenem Verlassen bleiben erhalten.

Die nachgebildete Brücke hat eine verspätete und anschließend ungültige Stoppantwort, die Wiederholung per Schaltfläche, die Rückkehr nach bestätigtem Stopp und die Anmeldung aus 951 bis zur Abmeldung durchlaufen. Zwei ergänzte Fälle betreffen den erneuten Zurück-Tipp nach fehlerhaftem Stopp und Zurück während des Starts. Der letzte lokale Browserstart wurde unterbrochen. Diese Fälle und die gekürzte Streckenanzeige in der PR-Prüfung nachweisen. Reale Geräte und App Store Connect separat prüfen.

Im regulären 1v1-Browserlauf mit synthetischen Antworten wurde der Fokus beim Eintreffen der zweiten Zeit mit offenem und geschlossenem Dialog geprüft. Nur bei Fokus in der verschwindenden Aktion übernimmt „Status prüfen“. Die gespeicherte Zeit bleibt erhalten. Beide Web-Builds, TypeScript, 2.155 Tests in 373 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess erfolgreich.

## Home, Creator und Sensorwechsel ab V275

[Direktvergleich](review/v275-home-creator.webp). Jeweils vorher und nachher im regulären Browser-Einstieg. Home mit einem Rang bei 60 m und 402 × 874 inklusive sicherer Ränder. Creator mit bestätigter privater Sicherung bei 390 × 844. Die Einzelplatzierung nutzt den Raum für Rang und Zeit. Im Creator bleibt beim Warten der Fokus erhalten, die Sicherung ist optisch hervorgehoben. Die Browserprobe prüfte verzögerte Antwort, Doppeltastendruck, Nachlesen nach HTTP 502, Modellwechsel und Kontotrennung. Die unabhängige Sichtprüfung fand auch bei 320 Pixeln keinen abgeschnittenen Text.

Der alte statische Import des Höhenprofils holte das Kartenmodul bereits für die Listen. Im Build vor der Trennung hatte dieses Skript 1.080.739 unkomprimierte Bytes. Die Browserprobe `qa-account-routes.mjs` prüft den tatsächlichen Abruf anhand des gebauten MapLibre-Codes. Kein Abruf für die private oder öffentliche Liste, Abruf im Editor und in der Detailansicht, Höhenkacheln nur auf Anforderung. Kein Geschwindigkeitsversprechen für ein iPhone.

`qa-ios-session-upgrade.mjs` erprobt verweigerten Standortzugriff, Startantwort nach Seitenwechsel, ungültige und ausbleibende Stoppbestätigung, explizite Wiederholung und den nächsten Test trotz blockierter alter Lese- und Startantworten. Die Probe auf V276 bestand auch mit dem echten 15-Sekunden-Zeitlimit der simulierten Brücke und nachweislich eingetroffenen alten Antworten. Der erneute Abgleich prüft die gespeicherte offene Zielmeldung aus 951 einschließlich 75 m, Lauf-ID, 12,9 Sekunden, Lautstärke und Kontotrennung bei Neustart und Abmeldung. 100 m sind bei 320 Pixeln Breite und 125 % Schrift im Auswahlfeld vollständig sichtbar. Keine physische Sensormessung.

## Wochenwerte und Coach ab V276

Die 60-m-Browserprobe `qa-account-upgrade.mjs` mit synthetischen Bewegungslücken bestand auf V275 für Solo und Ghost einschließlich Kontowechsel, Zeitkarte und Replay. Ein erster Durchlauf überschritt das Zeitlimit bei einer Bildschirmaufnahme. Nur für die Aufnahme wurde das Zeitlimit erhöht. Unvollständige Schrittzahlen bleiben im Detail als erfasste Teilwerte sichtbar. Verlauf und Woche berücksichtigen bekannte Lücken und Unterbrechungen. Der Wochenwert zeigt bei teilweiser Abdeckung den Umfang. Zeiten und Laufanzahl bleiben erhalten. Der Kandidat liest die vorhandenen Felder auch bei fehlender optionaler Beschleunigung. Die historische 951-Projektion ist unverändert.

Der Coach wartet bei Seitenkapiteln auf den geladenen Zielbildschirm. Die lokale Wahl bleibt bei einem Schreibfehler im jeweiligen Kontext nutzbar und wird als ungespeichert gekennzeichnet. Die Sitzungskennung trennt auch zwei Anmeldungen derselben Person. Die Tests für den verzögerten Ghost-Einstieg, die temporäre Coachwahl und eine Woche mit gemischter Datenqualität sind im PR-Browserlauf nachzuweisen.

Beide Web-Builds, TypeScript, 2.158 lokale Tests in 373 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess auf V276 bestanden. Die Abnahme von Audio, VoiceOver und Sensoren auf realen Geräten sowie TestFlight bleiben separat.

## Konto und Zielvergleich ab V277

[Browservergleich](review/v277-account.webp) aus der regulären App, oben Stand V275 und V277 bei 390 × 844, unten V277 bei 844 × 390. `qa-account-upgrade.mjs` startet auf der synthetischen 951-Sitzung, prüft das historische 75-m-Ergebnis im Profil und nach der Rückkehr aus dem Konto. Bei 320, 390, 440 und 844 Pixeln prüft es Bedienelemente und simulierte sichere Ränder. Hinzu kommen beide Passwortaktionen bei 320, die fünf Tabs und der native HTML-Dialog mit Wechsel in die Privatsphäre, Escape und Fokus-Rückgabe. Nach dem ersten Fehlschlag bei Umschalt+Tab begrenzt der Dialog die Tabfolge an den Rändern. Beim ersten Querformat überdeckte das Dock im Startausschnitt die unteren Laufwerte. Im erneuten Durchlauf waren alle sechs Werte sichtbar. Konto-, Neustart-, Wechsel-, Solo- und Ghost-Probe bestanden.

`qa-account-street.mjs` prüft den Kaltstart bis Home mit aktivierter Bewegung einschließlich Abrufen und Wiedergabeversuchen der Menümusik. `qa-account-realtime.mjs` bestand mit und ohne `STREET_QA_DUEL_TIE=1`. Geprüft sind eine ausstehende Zeit, ein Abstand von 1 ms ohne Platzierung im Wartezustand sowie ein bestätigter Abstand von 206 ms und Gleichstand. Die Nachkommastellen beschreiben gespeicherte Werte. Sie belegen keine Messgenauigkeit auf der Straße.

Ungeprüfte Optionen für die gepaarte Historie und vollständige Statistik bleiben auch bei abweichenden Umgebungswerten im nativen Build deaktiviert. Lokale Prüfung mit beiden Web-Builds, TypeScript, 2.160 Tests in 373 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. [PR-Browserlauf V276](https://github.com/Tokioace/Runnit/actions/runs/49852603154) einschließlich Wochenansicht, Coach, Creator und Sitzung bestanden. Beim separaten unsignierten Simulatorlauf V276 erhielt der erste Versuch keinen macOS-Runner. Nur der Simulatorjob wurde erneut gestartet.

## Karte und Duellsuche ab V278

[Regulärer Browser mit simuliertem GPS](review/v278-map.webp) links oben vor der Änderung der leeren Liste, rechts oben danach, unten Querformat. `qa-account-map.mjs` prüft alte Direktlinks mit dem bestehenden Standard von 50 m und expliziten 60 m. Beim erneuten Antippen der Karte gilt die angezeigte Distanz. Ohne Standort bleibt die Vorschau ohne GPS getrennt. Bei verweigertem, ungenauem, veraltetem und wieder freigegebenem GPS wurden keine IP-Ortung, Rückwärtssuche oder Anfragen zur Stadtrangliste registriert. Die Karte behält die normale standortbezogene Suche nach Duellen mit dem angemeldeten Konto. Keine Speicherung eines Duells im Test.

Bei HTTP 503 für eigene und nahe Rennen zeigt bereits der Kartenumschalter eine Warnung. Auf der Liste teilen sich beide Fehler einen Hinweis mit Wiederholungsaktion. Der Test lässt zuerst nur die eigenen Rennen wieder laden, dann die Suche im Umkreis. Erst nach erfolgreicher Wiederholung mit einer leeren Liste erscheint die Meldung zu fehlenden Rennen. Die Aktion war bei 320 × 568, 390 × 844 und 844 × 390 erreichbar. Der separate Komponententest deckt Transportabbruch, vorherige Angebote und eine fehlgeschlagene Namensabfrage ab. Der PR-Browserlauf enthält ab hier die Kartenprobe und ein kompaktes Bild der vier Zustände.

V277 mit sechs grünen PR-Prüfungen einschließlich [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/49867237773). Lokal für V278 beide Web-Builds, TypeScript, 2.161 Tests in 373 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Die Ortungswerte stammen aus der Simulation. Der reale Geräte- und Gateway-Nachweis steht aus.

## Profil und Diagnoseexport ab V279

[Unsignierter Simulatorlauf V276](https://github.com/Tokioace/Runnit/actions/runs/49858240300) im zweiten Versuch erfolgreich. Die Aufnahmen aus `runnit-ios-smoke-diagnostics` und `runnit-ios-account-screens` wurden mit den SHA-256-Angaben in `result.json` und `account.json` verglichen. Alle neun Dateien sind verschieden und messen 1206 × 2622 Pixel. [Sichtprüfung](review/v276-simulator.webp) von Intro, Home, verweigertem Standort sowie Konto mit Home, Sprint, Routes, Rangliste, Profil und Creator. Sensorbrücke, synthetische Keychain, Wiederherstellung aus dem instrumentierten 951-Vorgänger, archivierter Wert und lokale Abmeldung bestätigt. Keine signierte Installation und keine Kommunikation mit dem echten Kontosystem.

Im V276-Profil war trotz der 60-m-Auswahl auf Home die leere 100-m-Karte sichtbar. V279 übernimmt für die erste Zeit die Wahl im Tab. Nach dem ersten aktuellen Lauf gilt weiter die zuletzt gelaufene aktive Distanz. `qa-account-upgrade.mjs` enthält einen historischen Sieg und einen Trainingslauf über 75 m. Nach Wahl von 60 m führt der Profil-Link zum passenden Solo-Start. Die archivierten Werte bleiben sichtbar. Die Profilbilanz bleibt nach einem 60-m-Training ohne 60-m-Duell offen, während die Runner DNA den früheren Sieg enthält. Upgrade, Neustart, Wechsel, Rückkehr, Solo und Ghost im regulären Offline-Browser bestanden. Die neue iOS-Prüfung verlangt ebenfalls den sichtbaren 60-m-Link.

Beim Teilen der Diagnose prüft die native Brücke das aktive Fenster, die tatsächliche Präsentation und den Eigentümer des laufenden Aufrufs. Eine abgewiesene Präsentation löst die Bereinigung des temporären Exports aus und meldet den Fehler zurück. Lässt sich die Datei nicht entfernen, gibt die App einen eigenen Hinweis ohne Dateipfad. Vor der nächsten Freigabe muss das Entfernen gelingen. Der JavaScript-Test mit nachgebildeter Brücke erlaubt danach einen erneuten Versuch desselben Laufs. Auf echten Geräten bleiben Abbruch, lange offene Freigabe und später Callback zu prüfen. Keine Änderung der Messung.

Beide Web-Builds, TypeScript, 2.167 Tests in 373 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess auf V279 bestanden. [PR-Browserlauf V278](https://github.com/Tokioace/Runnit/actions/runs/49869078945) einschließlich Kartenfehler und Wiederholung bestätigt.

## Creator und Modellwechsel ab V280

[Vergleich vom regulären Einstieg](review/v280-creator.webp), je Modell zuerst V279, dann V280, jeweils 390 × 844. Vorher gemessene Trefferhöhe der Modellwahl im Hochformat 36 Pixel. Mit `STREET_QA_STUDIO_TURN=1` prüft `qa-account-studio.mjs` beide Silhouetten bei 390 × 844, 320 × 568, 320 × 504 und 568 × 320 mit wenigstens 44 × 44 CSS-Pixeln, getrennten Flächen und drei Treffpunkten je Modellschalter. Die erweiterte Prüfung dreht die Figuren bei aktivierter Ruhebewegung und nimmt je vier Ansichten auf. Hände, Handschuh und Oberschenkel auch bei der schmalen Statur mit Race Split geprüft. Der Test für lokale Speicherung, freiwillige Sicherung und Trennung der Konten bestand im Anschluss. Keine echte Kontosicherung ausgelöst.

Die CPU-Stichprobe ist in [Street Studio](street-studio.md#v280--hände-und-outfitvergleich) beschrieben. Beim normalen Test werden Modellbytes, aktualisierte Stoffe, Farbwechsel, Verdrängung eines älteren Schnitts und Zahl der WebGL-Puffer geprüft. V280 lokal mit beiden Web-Builds, TypeScript, 2.168 Tests in 374 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. V279 mit allen sechs PR-Prüfungen einschließlich [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/49871648955).

## Freigabe beim Seitenwechsel ab V281

`qa-account-rankings.mjs` hält im regulären Offline-Build die Antwort auf das Ausschalten der Veröffentlichung zurück. Vor V281 startete beim Wiederöffnen eine dritte Abfrage der Freigabe, obwohl erst zwei abgeschlossen sein durften. V281 wartet auch mit dem Abruf der 60-m-Liste. Die Navigation bleibt nutzbar. Zurück unter Freigaben ist die Checkbox gesperrt. Nach Ende des Schreibversuchs bestätigt eine neue kontogebundene Abfrage „Privat“. Eine Antwort für eine fremde ID bleibt unbestätigt.

Nur das Ende des auf 15 Sekunden begrenzten Schreibversuchs wird an das lokale Sitzungssignal gebunden. Die Sperre speichert weder Benutzerkennung noch Einstellung. Ein Timeout beweist keinen Rollback auf dem Server. Kein Schutz über Prozessneustarts oder andere Geräte hinweg. Lokale Prüfung mit beiden Builds, TypeScript, 2.170 Tests in 374 Dateien, 46 iOS-Projektprüfungen, 10 paketierten API-Tests und dem Chromium-Ablauf mit synthetischer Sitzung. Nach unabhängiger Prüfung den Gastabruf bei gerade beendeter Sitzung zusätzlich vom Warten ausgenommen und im Effekt-Test geprüft.

## Wochenziel und Rangliste ab V282

[Bildvergleich](review/v282-compact.webp) mit synthetischen Konten, links V281 und rechts V282. In `qa-account-history.mjs` ergeben neun gemessene 100-m-Strecken und eine Messung von 96 m zuerst 996 m. Das alte Instrument zeigte 100 % und zweimal 1,00 km. Jetzt 99 %, 996 m und „Noch 4 m“. Erst mit dem vollständigen zehnten Lauf zeigen beide zugänglichen Texte 100 Prozent. Die Wochensumme gleicht Additionsfehler aus, ohne Streckenwerte zu runden. Grenztest mit zehnmal 95,3 m plus 47 m und knapp darunter. Bei 320 × 568 und 390 × 844 wird die Unterkante der mindestens 44 Pixel hohen Zielanpassung gegen die Navigation geprüft.

`qa-account-rankings.mjs` prüft die Unterkante des Hinweises bei drei Einträgen und das Touchziel „Routen“. Die verkürzte Kopfzeile betrifft nur kurze Hochformate ohne aktiven Coach-Hinweis. `qa-ios-session-upgrade.mjs` hat mit emulierter Brücke den Pfad Rangliste → Freigaben → Privat → Rangliste mit 60 m → Profil → Creator → Abmeldung bestanden. Nur ein neuer erfolgreicher Lesezugriff für das wiederhergestellte synthetische Konto zählt. Kein Schreiben und keine zusätzlichen Bildmarker. Lokal beide Builds, TypeScript, 2.173 Tests in 374 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Der lokale Browserlauf ist kein WKWebView-Nachweis.

## Outfits im Replay ab V283

[Vergrößerte 60-m-Wiedergabe aus zwei Testkonten](review/v283-replay.webp), je Zeile links V282 und rechts V283, bei 30 m in 390 × 844. Im regulären Offline-Build mit Chromium, SwiftShader, `STREET_QA_DUEL_60=1 STREET_QA_ACCOUNT_REPLAY_KIT=1` und `scripts/qa-account-duel.mjs` sind beim ersten Konto die freie Schulter und der Aufdruck des Court Jersey sichtbar, beim zweiten die langen Ärmel und der dunkle Einsatz des Speed Suit. Die Probe prüft pro Konto eine einmalige Texturübergabe und ausgewählte Farben der 2D-Vorlage. Beide Durchläufe samt Ergebnis, Replay, Revanche und Rangliste mit lokaler Antwortsimulation bestanden. Kein Abruf echter Outfits oder GPS-Messungen.

Bei 128 × 128 RGBA und sechs Mipmap-Stufen ergeben sich rechnerisch 87.360 Byte pro Druck ohne Treiberaufwand. Die Vorbereitung prüft einmalig den WebGL-Fehlerstatus. Bei fehlgeschlagenem Upload bleiben die Schnitte ohne Druck erhalten. Die reduzierte Bewegung und das kleine Replay verwenden weiter die Vektorfigur. Vor der abschließenden Fehlerstatusprüfung lokal 2.175 Tests in 374 Dateien, TypeScript, beide Builds, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Danach TypeScript, regulären Build, die 14 Kit-Tests inklusive simulierter Speicherknappheit und den WebGL-Duellablauf erneut geprüft.

## Archiv und Referenzmessungen ab V284

[Form nach Aufruf aus dem Archiv](review/v284-archive.webp). V283 links sprang auf 100 m. V284 rechts behält die in diesem Tab gewählten 60 m. Der reguläre Browsertest öffnet das historische 75-m-Ergebnis über das synthetische Konto. Nach dem Wechsel in Runner DNA zu 50 m zeigen Karte und Solo-Einstieg auf 50 m. Die zuvor auf Home getroffene Auswahl bleibt erhalten.

`summarize-gps-field-trials.mjs --ghost` lehnt über verschiedene Plätze erneut eingereichte Aufnahmen mit identischem ISO-Abschlusszeitpunkt und denselben Webdaten ab. Eine spätere native Antwort oder andere JSON-Schlüsselreihenfolge zählt nicht als neuer Versuch. Tests verwenden auch beide Projektionen des tatsächlichen Exportcodes. Unterschiedliche Spuren und ältere Dateien ohne exakten Zeitstempel bleiben lesbar. Für Letztere fehlt ein verlässlicher Dublettenabgleich. Ein bestandener Bericht belegt weder unabhängige Messungen noch Genauigkeit. Lokal beide Builds, TypeScript, 2.179 Tests in 374 Dateien, 46 iOS-Projektprüfungen, 10 paketierte API-Tests und der Browserlauf für den Verlauf bestanden. V282 wurde im GitHub-Browserlauf abgelöst, der Folgecommit V283 bestand alle sechs Prüfungen.

## 3D-Export und Browserprüfung ab V285

Die [Anleitung zur Modellübertragung](runner-3d.md) benennt Größen, Materialzuordnung und offene Prüfungen. Die Tests vergleichen Geometrie, Farben, Positionen, UV-Koordinaten und Binärstruktur mit dem echten Creator. Die beiden GLB-Ausgaben sind ausschließlich für die Grafikprüfung und werden nicht mit der App ausgeliefert.

Im [GitHub-Browserlauf V284](https://github.com/Tokioace/Runnit/actions/runs/49877802249) war unmittelbar nach dem Tippen auf 50 m noch der vorherige 60-m-Knopf ausgewählt. Jetzt wartet der Test auf die aktive Auswahl über den konkreten Knopfnamen und `aria-pressed`. Anschließend prüft er weiter die eindeutige Auswahl sowie Kartenlink, Sprintlink und unveränderte Home-Präferenz. Der erneute lokale Ablauf mit `qa-account-history.mjs` bestand.

V285 lokal mit 2.184 Tests in 376 Dateien, beiden Builds, TypeScript, 46 iOS-Projektprüfungen und 10 paketierten API-Tests geprüft. Nach dem ersten Import wurde der Spiegel des Visiers angepasst. Die Akzentfarbe des Trikots ist im Shader nur ein Wahlschalter. Der GLB-Export bildet den blauen beziehungsweise pinken Himmel jetzt als statischen Verlauf ab. Die fünf Exporttests und beide Blender-Importe danach erneut ausgeführt.

## Gesichter und Bodenkontakt ab V286

[Studio](review/v286-faces.webp) je Modell links V284 und rechts V286. `STREET_QA_STUDIO_FACE=1 STREET_QA_STUDIO_TURN=1` prüft im regulären Browserablauf mit `qa-account-studio.mjs` beide Gesichtsansichten mit und ohne Visier, sehr dunkle Haut und hellen Stoff. Beim bloßen Anprobieren bleiben lokaler und serverseitiger Speicher unverändert. Haarlicht und Kontur folgen der Oberfläche. Die Kataloge und die Fotoillustrationen sind kein Ersatz für diese Prüfung.

[Replay beim halben 60-m-Duell](review/v286-contact.webp) mit zwei lokalen Testkonten. Beide Schuhschatten ändern Position, Deckkraft und Ausdehnung über die Schritthöhe. Bei Bedarf wird das gesamte Skelett in der Darstellung angehoben. Die Messdaten bleiben unverändert. Die optionale WebGL-Probe aus V283 prüft auf 320 und 390 Pixel Breite identische Projektionsflächen für Schatten und Läufer. Nach erzwungenem Kontextverlust müssen die Schatten verschwinden und die Vektorfigur an derselben Zeit stehen.

Lokal 2.184 Tests in 376 Dateien, zwei Builds, TypeScript, 46 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Nach unabhängiger Prüfung kam ein zusätzlicher Test für die tatsächlichen Schuhvertices an 201 Positionen je Distanz und Fuß hinzu. Alle 15 Tests in `streetIntroKit.test.mjs` bestanden. Reale Gerätebildrate, Wärmeentwicklung und Energieverbrauch sind nicht beurteilt.

## Augen und Spiegelvisiere ab V287

[Jeweils links V286 und rechts V287](review/v287-faces.webp). Die mittleren 135 Grad des Kopfs nutzen drei Viertel der bisherigen 512 Pixel breiten Kachel. Creator und Katalog prüfen dieselbe monotone, symmetrische Zuordnung bis zur Naht. Der Rückenaufdruck bleibt auf dem Trikot. Beim Wechsel zwischen weißem und dunklem Stoff entfällt ein Upload der Kopftextur. Die Reflexe am Visier entstehen im vorhandenen Shader.

Mit `STREET_QA_STUDIO_FACE=1` beide Gesichter auch um 45 Grad gedreht geprüft. Bei der dunkelsten Haut wirkt der Schatten zwischen Nase und Mund noch zu breit. Die Bilder stammen aus Chromium im regulären Offline-Build. Die zwei statischen GLB-Dateien wurden in Blender 4.3.2 eingelesen. Die Lichtberechnung der App ist in diesen Dateien nicht enthalten. UE5 und iPhone-Leistung bleiben ungeprüft.

TypeScript, beide Builds, 2.186 Tests in 376 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Tests lokal bestanden. Der [V284-Simulatorjob](https://github.com/Tokioace/Runnit/actions/runs/49877888668/job/153705785415) wurde wegen fehlender Kapazität für macOS arm64 abgebrochen. Kein neuer Apple-Upload.

## Sprintzyklus ab V288

[Regulärer Offline-Build vor und nach dem Wechsel der Visierfarbe](review/v288-replay.webp). Mit `STREET_QA_ACCOUNT_REPLAY_KIT=1 STREET_QA_DUEL_60=1` lief der Zweikontentest in Chromium auf 320 und 390 Pixel Breite. Der Übergang auf die Vektordarstellung bei Verlust von WebGL ist im selben Test enthalten. Distanz, Uhr und Trikot bleiben unverändert.

[Blender-Prüfung](runner-3d.md#animierte-replay-modelle) beider animierter Exporte. Der Stand umfasst 2.198 bestandene lokale Tests in 380 Dateien, TypeScript, beide Builds, 46 iOS-Projektprüfungen und 10 paketierte API-Tests. Keine neue Apple-Verarbeitung, keine mobile Leistungsabnahme und kein ausgeführter Unreal-Import.

## Persönliches Replay ab V289

[Creator mit dem dunkelsten Hautton](review/v289-portrait.webp), links V287 und rechts V289. Wärmeres Licht zwischen Nase und Mund. Die 128 × 128 Pixel des Gesichts im großen Replay entstehen einmal beim Öffnen aus dem persönlichen Look. Mit sechs Mipmap-Stufen beansprucht die weitere RGBA8-Schicht rechnerisch 87.360 Byte vor Treiberaufwand. Die kleine Ansicht und der Ghost laden keine zusätzliche Schicht. Der GLB-Export erkennt die bemalte Gesichtspartie am selben Materialindex. Das seitliche Flattern der einzelnen Zopfspitzen im WebGL-Shader ist kein Bestandteil des exportierten Skeletts.

Zwei synthetische 60-m-Konten bei 320 und 390 Pixel Breite geprüft, einmal ohne Brille und einmal mit rosa Visier. Nach dem ersten Bildvergleich wurde die blaue Reflexion im Replay reduziert. Die neue Browserprüfung prüft Trikot, Hautton, Kontrast an beiden Augen und den Wechsel zur Vektordarstellung bei WebGL-Verlust. Für die Farbkorrektur und Augenprüfung die Bilder und das Ergebnis des GitHub-Laufs heranziehen. TypeScript, beide Builds, 2.199 lokale Tests in 380 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Keine signierte Geräteabnahme.

## Gesichter ab V290

[Creator vor und nach V290](review/v290-creator.webp), je Zeile erst V289 aus lokalem Chromium, dann V290 von vorn, schräg und mit Visier aus [Chromium im PR](https://github.com/Tokioace/Runnit/actions/runs/49902207635). Augen, Mund und Kiefer wirken bei gleicher Ansicht natürlicher. In V290 waren noch alte Katalogbilder und abrupte Übergänge an Haaransatz und Schläfen sichtbar. Der Browser prüft ab V291 alle sechs Gesichtsauswahlen anhand der tatsächlich in die Haupttextur gezeichneten Kachel. Beim Vergleich auch die Varianten ohne Visier und den dunkelsten Hautton öffnen.

Die beiden Jobs der [SQL-Prüfung V290](https://github.com/Tokioace/Runnit/actions/runs/49902207740) scheiterten auch nach Wiederholung vor der SQL-Ausführung beim Abruf der öffentlichen Docker-Images. V291 nutzt die beiden Manifest-Digests aus dem [erfolgreichen V289-Lauf](https://github.com/Tokioace/Runnit/actions/runs/49892514670), eine leere temporäre Registry-Konfiguration und bei Bedarf denselben Digest über einen Spiegel. Nur ein laufender Container mit internem TCP-Zugriff über Loopback darf die vorhandenen Prüfschritte starten. Keine veröffentlichten Ports. Ohne verfügbares Image bleibt die Prüfung rot.

## Creator nach dem Neustart ab V295

Im synthetischen 951-Upgrade speichert der erste Prüflauf nach der Übernahme im Creator das Modell ohne Visier. Beim nächsten Start muss das Konto die zwölf gespeicherten Felder und drei dekodierbare Bilder in den vorgesehenen Abmessungen liefern. Home muss das passende Porträt vor dem nächsten Creator-Aufruf anzeigen, das Profil die entsprechende Figur. Das zweite Modell darf die erste Auswahl erst beim Speichern ablösen. Der Gast und zwei weitere Test-IDs bleiben ohne Einträge. Nach lokaler Abmeldung bleiben die Werte im Bereich des richtigen Kontos und verschwinden aus der Oberfläche. Die Messdaten und das noch ausstehende historische Ergebnis werden weiter geprüft.

Zwei lokale Fehlertests prüfen fehlende Werte, unerwartete Bildquellen, abweichende Look-Felder und kontofremde Einträge. Die Bilddekodierung und das Anzeigen gehören zum Browser- und Simulatorlauf. Die Browserprobe verwendet eine simulierte Brücke. Ein Neustart im iOS-Simulator sowie signierte Geräte bleiben separat nachzuweisen.

[Aufnahmen des Creators bei 320 Pixeln](review/v294-cuts.webp) aus V292 und [V294](https://github.com/Tokioace/Runnit/actions/runs/49911401762). Der automatische Seitenwinkel zeigt den Knoten. [Vergrößertes Replay vor der Korrektur](review/v294-replay.webp) mit sieben Frisuren je Modell. Spalten vier und fünf zeigen dieselbe Form. Die gemeinsame Pose stammt aus dem Replay-Renderer, der Hintergrund ist für den Vergleich neutral. Die spätere Browseraufnahme mit den geänderten Schnitten separat prüfen.

## Gespeicherter Look und Frisuren ab V296

[Browserlauf V295](https://github.com/Tokioace/Runnit/actions/runs/49912827037) mit der lokalen 951-Brücke bestanden. [Home, Profil und Creator](review/v295-account.webp) zeigen zuerst das wiederhergestellte erste Modell ohne Visier und nach dem bewussten Wechsel das zweite Modell. Der archivierte 75-m-Lauf bleibt erhalten. [Frisuren im Replay](review/v295-replay.webp), je Zeile links Kurz und Buzz Cut in V294, rechts dasselbe Paar in V295. Die Formen sind jetzt unterscheidbar. Die groben Ohren, die eckige Kopfform und die Abweichungen zum Creator bleiben sichtbar. Beide ZIP-Artefakte wurden vor der Sichtprüfung gegen den SHA-256-Wert aus GitHub geprüft. Keine Geräteabnahme.

V296 lokal mit Node 24, TypeScript, regulärem Build, Street-Build und iOS-Offline-Webbuild geprüft. 2.214 lokale Tests in 383 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests im Prozess erfolgreich. Nach der unabhängigen Prüfung werden die beiden Coachbilder im Dialog erst mit dem ersten Öffnen angefordert. Die Browserprobe vergleicht zusätzlich die lokalen Einstellungen nach der Anprobe und nach dem Rückgängigmachen. TypeScript, regulärer Build und iOS-Offline-Webbuild danach wiederholt.

## Begrüßung und Bildschutz ab V297

V296 bei `9557406e` mit sechs grünen Prüfungen einschließlich Browser. Der erweiterte Ablauf dreht die Begrüßung im kleinen Fenster, verliert und erneuert den WebGL-Kontext und vergleicht die gespeicherten Bilder beider Haltungen. Bei verlorenem Kontext darf kein leeres Bild den Cache ersetzen. Lokal 2.219 Tests in 383 Dateien, TypeScript, regulärer Web-Build für iOS und Street-Build, 46 iOS-Projektprüfungen und 10 paketierte API-Prüfungen im Prozess. Browserprüfung der neuen Pose und Geräteabnahme getrennt nachweisen.

## Replay-Modell ab V298

[Browserlauf V297](https://github.com/Tokioace/Runnit/actions/runs/49916107777) mit erfolgreichem Kontextverlust, Wiederaufbau, Bildvergleich und [Drehung](review/v297-pose.webp). Die Bildprüfung zeigt auf dem kleinen Bildschirm viel Abstand über dem Kopf bei seitlicher Drehung. Blender 4.3.2 importierte alle vier statischen Modelle mit endlichen Koordinaten und UVs. Beide animierten Modelle bestanden je 31 Posen mit 64 Knochen. Das sind noch die kompakten Replay-Köpfe. Kein Nachweis eines UE5-Imports.

V298 lokal 2.224 Tests in 384 Dateien, beide Web-Builds, TypeScript, 46 iOS-Projektprüfungen und 10 paketierte API-Prüfungen im Prozess. Neue Tests für Gesicht, Material, Haarschwung, Nacken, Indexbereich und Freigabe bei verweigertem Grafikpuffer. Keine iPhone-Leistungsmessung.

## Drehung und Saum ab V299

[V298 im Browser](https://github.com/Tokioace/Runnit/actions/runs/49917660124). Alle sieben Frisuren beider Modelle sowie eigene und fremde Wiederholung bei 320 und 390 Pixeln gesichtet. Katalogkacheln jetzt mit 192 × 240 Pixeln. V299 prüft 49 Drehwinkel bei vier Seitenverhältnissen. Der unabhängige Review fand einen abgeschnittenen Scheitel im Querformat und einen unvollständigen Brustdruck auf Zoes kurzem Hoodie. Beide wurden korrigiert und durch Tests abgesichert.

V299 lokal 2.228 Tests in 384 Dateien, TypeScript, beide Web-Builds, 46 iOS-Projektprüfungen und 10 paketierte API-Prüfungen im Prozess. Bei 84 Varianten maximal 65.091 Vertices in der Begrüßung mit Visier, High Braids, Cargo und Air Glide. Kein Nachweis für iPhone-Bildrate oder Gerätebudget.

## Modellwechsel ab V300

[Browserlauf V299](https://github.com/Tokioace/Runnit/actions/runs/49918958395) mit sechs erfolgreichen PR-Prüfungen. V300 ergänzt die Kontrolle im Querformat mit einer Vierteldrehung sowie beide Gesichter ohne Visier. Lokal TypeScript, beide Web-Builds, 2.232 Tests in 384 Dateien, 46 iOS-Projektprüfungen und 10 paketierte API-Prüfungen im Prozess.

Die isolierte Speicherumstellung vor den Änderungen am Ärmel ergab in 200 Vergleichen bitgleiche Ausgaben. Lokaler V299/V300-Vergleich in Node 24.22.3 mit wechselnder Reihenfolge, fünf Aufwärmpaaren und elf Messpaaren für beide Coaches. Median der CPU-Zeit pro Modell bei der Begrüßung 100,67 → 78,07 ms, in Ruhe 65,06 → 39,84 ms und für den Sprintkopf 13,96 → 8,97 ms. Median der Prozessspitze aus je drei frischen Prozessen mit zwölf wechselnden Begrüßungen, Cargo, Air Glide und High Braids 321.064 → 149.804 KiB. Enthält Node und Laufzeitumgebung. Kein GPU-, iPhone- oder Bildratennachweis.

## V301 · Porträts

V300 (`dffe45a7`) bestand alle sechs GitHub-Läufe einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49920323209). Vier statische und zwei animierte Modelle darin wurden in Blender importiert, die animierten mit je 31 Posen. V301 lokal aus dem Git-Index mit Node 24, regulärem iOS-Webpaket, TypeScript und Street-Build geprüft. 2.234 Tests aus 384 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Fälle bestanden. Beide Gesichter in sechs Hauttönen und aus vier Blickrichtungen ohne Visier lokal gesichtet. Das sind getrennte Ansichten. Der nächste Browserlauf prüft die automatische Begrüßung und die Rückkehr zur ruhigen Pose. Keine Aussage zur Bildrate auf einem iPhone.

## V302 · Laufexport und bisherige Modelle

Sechs grüne GitHub-Läufe für V301, darunter [Browser und Modellpaket](https://github.com/Tokioace/Runnit/actions/runs/49921791978). Vier statische und zwei animierte Modelle in Blender geladen. Lokal für V302 bestanden TypeScript, iOS-Webpaket, Street-Build, 46 iOS-Prüfungen, zehn API-Fälle und 2.239 Offline-Tests aus 385 Dateien. Der Speichertest prüft zwei unterschiedlich große Modelle zusammen gegen 7 MiB und weiterhin die Verdrängung des zu großen Paares. Nach der Verkleinerung der Hände lag das erste Modell für sich unter 3,5 MiB. Keine Änderung am Speicherlimit.

## V303 · Anatomie und Modellwechsel

V302 bei `0db085c6` bestand sechs GitHub-Läufe einschließlich [Browser und Laufexport](https://github.com/Tokioace/Runnit/actions/runs/49923599207). Blender importierte vier statische und vier bewegliche Modelle aus dem geprüften Artefakt. Zak mit 96 Knochen und 23.941 Punkten sowie Zoe mit 106 Knochen und 24.169 Punkten bestanden jeweils 31 Prüfposen. Dies betrifft weiterhin die bisherigen Sprintfiguren.

V303 lokal mit 2.245 Tests aus 386 Dateien, 46 iOS-Projektprüfungen, zehn paketierten API-Fällen, TypeScript und beiden Web-Builds erfolgreich. Die Modelle sind in der vorbereiteten Webausgabe bytegleich. Die [Anatomieprüfung](athlete-models.md) in Mesa und die Chromium-Aufnahmen werden getrennt bewertet. Noch kein Nachweis für ein physisches iPhone.

## V304 · Saum und Ausrichtung

V303 (`19758210`) mit sechs grünen GitHub-Läufen. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49924942566) prüfte beide Modelle, Visier, Porträt, Tastaturdrehung, Kontextverlust und die Rückkehr ohne Veränderung der gespeicherten Looks. Die [Browserbilder](review/v303-app.webp) zeigten viel Raum über dem Kopf und die je nach Bildschirmhöhe versetzte Bühne. V304 richtet die Oberfläche am Fußpunkt aus und verschiebt die Kamera bei hohen Porträtformaten.

Der neue Kantentest schlug mit den beiden ursprünglichen Modellen an. Mit der an die Hüfte angepassten Schnittgrenze bilden die offenen Stoffkanten unter der Taille pro Figur zwei geschlossene Ringe auf der Saumhöhe. Der [Vergleich aus vier Winkeln](review/v304-shorts.webp) prüft auch die Flächen hinter den Händen. Die aus den sieben geprüften Eingaben und dem lokalen Studio erzeugten Binärdateien stimmten in zwei unabhängigen Durchläufen byteweise überein.

Der lokale Abschluss umfasst TypeScript, das reguläre iOS-Webpaket, den Street-Build, 2.247 Tests aus 386 Dateien, 46 iOS-Projektprüfungen und zehn API-Fälle. Vite weist weiterhin auf JavaScript-Pakete über 500 kB hin. Dies ist keine Messung der iPhone-Ladezeit.

## V305 · Bearbeitbare Figuren

V304 bestand sechs GitHub-Prüfungen. [Galerie im Browser](review/v304-app.webp). Der [lokale Vergleich für V305](review/v305-creator.webp) verwendet in beiden Versionen dieselben Coach-Looks. Der Browserlauf kontrolliert zusätzlich den tatsächlich an WebGL übertragenen Kopf im großen Creator. Die Vorschauen aus dem GitHub-Katalog verwenden den gleichen Ausschnitt.

Lokal bestanden das reguläre iOS-Webpaket, TypeScript, der Street-Build, 2.251 Tests aus 386 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Tests. Geprüft werden auch die bytegenaue Extraktion, die getrennte Fehlerbehandlung, ein abgebrochener Abruf, unveränderte Geometrie beim Farbwechsel und die Gelenkzuordnung in den verschiedenen Schnitten. Die Paketgrößenwarnung von Vite bleibt offen. Kein iPhone-Leistungsnachweis und keine TestFlight-Freigabe.

## V306 · Creator und Replay

V305 bestand alle sechs GitHub-Prüfungen. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49929710834) prüfte beide Modellkennungen im großen Creator. Der [Bildvergleich](review/v305-app.webp) zeigt oben V304 und unten V305. Der ernstere Ausdruck im unteren Bild war Anlass für die Abstimmung der lächelnden Porträts in V306.

Lokal bestanden der reguläre Webbau für die iOS-Vorschau, TypeScript, der Street-Build, 2.254 Tests aus 386 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Fälle. Die unabhängige Prüfung unter Mesa schloss die Shader für Creator und Wiedergabe ein. Die Stichprobe für den umfangreichen Look mit Zöpfen, Kapuze, Cargo, Air Glide und Visier erreichte 63.023 Punkte. Der 16-Bit-Indexbereich muss auch bei weiterer Verfeinerung eingehalten werden. Framezeiten und Wärmeentwicklung auf echten iPhones sind offen.

## V307 · Modellübergabe und Katalog

V306 bestand alle sechs GitHub-Prüfungen. Im [Browservergleich](review/v306-app.webp) steht V304 oben und V306 unten. Die 39 Kopfbilder wurden aus dem per SHA-256 geprüften Studio-Artefakt des [V306-Laufs](https://github.com/Tokioace/Runnit/actions/runs/49931022841) übernommen. Der Test prüft die Dateinamen aller Optionen, Transparenz, Maße und unterschiedliche Inhalte. Die statischen Auswahlbilder haben 192 × 240 Pixel, Stadtporträts 320 × 320 Pixel. Die persönliche Live-Vorschau bleibt bei 112 × 140 Pixeln. Die zusätzlichen 242.064 Bytes fallen ausschließlich bei den paketierten Bildern an.

V307 bestand den regulären iOS-Webbau, TypeScript, den Street-Build, 2.261 Tests aus 387 Dateien, 46 iOS-Projektprüfungen sowie zehn paketierte API-Fälle. Blender 4.3.2 hat die neue lokale Geometrie mit den bisherigen Texturen aus V305 eingelesen. Die endgültigen Browsertexturen mit der Überblendung zur gewählten Hautfarbe erfordern eine eigene Kontrolle. Die Prüfung in Unreal und auf Geräten bleibt offen.

## V308 · Galerie und Augen

V307 bestand alle sechs GitHub-Prüfungen. [Browservergleich](review/v307-app.webp) mit V304 oben und V307 unten. Der [Modellimport](runner-3d.md) in Blender schloss die vier tatsächlichen Browsertexturen für die statischen Figuren und beide Fußkontakte der vier Laufmodelle ein.

V308 bestand den regulären iOS-Webbau, TypeScript, den Street-Build, 2.263 Tests aus 387 Dateien, 46 iOS-Projektprüfungen und zehn paketierte API-Fälle. Die Figuren ließen sich bytegenau aus den dokumentierten Eingaben nachbauen. Die beiden Kopfausschnitte blieben unverändert. Die neue Prüfung gleicht Mundpunkte der Galerie mit dem Replay ab. Ein lokaler Steuerungstest prüfte die Motion-Einstellung, Sichtbarkeit, Wiederöffnung und den Kontextverlust mit simulierter Zeit. Der ergänzte Browsertest beobachtet die Lidstellung beim tatsächlichen Zeichnen.

## V310 · Porträt bei einem Ladefehler erhalten

Der Test `tests/streetRunnerCache.test.mjs` prüft die lokalen Profilbilder für beide Modelle. Ein ausdrückliches Speichern prüft die zwölf Merkmale des gerade gespeicherten Looks. Steht der passende anatomische Kopf nicht zur Verfügung, bleiben drei bereits vorhandene Bilder desselben Looks erhalten. Ein Lesefehler am Bildspeicher bricht die Ersatzaufnahme ab. Bei einem neuen Look oder einem unvollständigen Satz können Ersatzbilder entstehen. Drei neue Bilder werden als eine Einheit gespeichert. Der Schnelltest prüft Datentyp, Länge und erlaubte Data-URL-Form. Die tatsächliche Dekodierung der Bilder ist Teil der separaten iOS-Upgradeprüfung.

Mit `STREET_QA_STUDIO_FACE=1` simuliert `scripts/qa-account-studio.mjs` nach der Anprobe einmal eine defekte Porträtdatei für das zweite Modell. Im synthetischen Eigentümerkonto müssen alle drei Bilder, sämtliche Looks, die fremden Kontoschlüssel und die private Sicherung unverändert bleiben. Der Test kontrolliert, dass der andere Kopf und seine Textur im selben Bildschirm geladen werden. Nach dem erneuten Laden muss die erste Auswahl mit der richtigen Geometrie wiederhergestellt sein. Die Aufnahmen heißen `owner-cut-fallback.png` und `owner-cut-restored.png`. Aussagen über Gerätespeicher und TestFlight erfordern separate Nachweise.

## V340 · Vom Solo-Lauf ins Ghost-Replay

Der Ablauf in `scripts/qa-account-street.mjs` beginnt auf dem regulären Einstieg mit einem angemeldeten Testkonto ohne gespeicherten 100-m-Ghost. Im Ghost-Menü den ersten Solo-Lauf wählen, Sensoren im Test freigeben und Countdown abwarten. Synthetische Positionsmeldungen alle 500 ms, erster Punkt in Ruhe, danach beschleunigte Bewegung. Ein abgefangener Speicheraufruf darf nur die private Zusammenfassung für das Testkonto enthalten. Weitere Felder, Koordinaten, verschachtelte Objekte und doppelte Schreibzugriffe sind unzulässig. Kein echter Netzwerkdienst beteiligt.

Den lokalen Datensatz mit den Feldern Zeit, Zeitpunkte und Distanzen prüfen und die Seite neu laden. Bei der Wiedergabe trägt Zoe das im Test nach dem Lauf ausgewählte Team-Outfit. Bei 0,6 m die Ansicht für die Sichtprüfung sichern, ins Ziel springen und die Millisekunden mit der gespeicherten Zusammenfassung vergleichen. Die lokale Spur muss unverändert sein. Beim erneuten Ansehen darf keine Standortanfrage ausgelöst werden.

Lokale Vorprüfung mit dem GPS-Evaluator und der Speicherung des Geräte-Ghosts. 500 Zeitabstände von 1 bis 500 ms zwischen Start und erstem simuliertem Punkt. Alle 500 Wiedergabezeiten entsprachen der jeweils bestätigten Zusammenfassung. Zusätzlich zwei zulässige Varianten der Zusammenfassung und zehn Gegenproben im simulierten Transport. Die Tests ersetzen keine Laufmessung auf dem Gerät und keine serverseitige Rechteprüfung.

## V344 · Quelldateien des iOS-Simulators

Der isolierte Upgrade-Test überlagert vier Quelldateien in einer privaten Arbeitskopie. In der Fehlerprobe konnte die vorherige Fassung eine Datei mit zweitem Hardlink ändern. Tauschte die Probe den Pfad während des Builds durch einen symbolischen Link aus, schrieb die Wiederherstellung auf das neue Ziel.

Der Build öffnet alle vier Dateien vor dem ersten Schreibvorgang. Jeder Deskriptor muss eine reguläre Datei mit einem einzigen Link bezeichnen. Die Prüfung des Inhalts, das Schreiben und das Wiederherstellen verwenden denselben Deskriptor. Auch nach einem Teilfehler beginnt die Wiederherstellung bei Byte null und setzt die Dateilänge zurück. Schlägt sie selbst fehl, werden die übrigen Dateien weiter bearbeitet und die Fehler gemeinsam gemeldet. Eine solche Arbeitskopie verwerfen.

Die acht Tests in `tests/iosAccountDispatch.test.mjs` prüfen unter anderem Links, Pfadtausch, unvollständige Schreibvorgänge und Fehler während der Wiederherstellung. Bei 28 ergänzenden lokalen Fehlersimulationen waren alle 106 geprüften Deskriptoren danach geschlossen. Im vollständigen Offline-Web-Build war die Sicherheitsrichtlinie vor dem ersten Script eingetragen. Anschließend stimmten die vier SHA-256-Prüfsummen der Quellen wieder mit den Ausgangswerten überein. Auch der folgende reguläre Web-Build gelang.

Die privaten Elternverzeichnisse bleiben Voraussetzung. O_NOFOLLOW schützt die letzte Pfadkomponente. Die Prüfung betrifft den lokalen Build und seine Browserprobe. Das verwendete Testkonto bleibt auf die isolierte Umgebung beschränkt. Geräte-Upgrade, Schlüsselbund und reale Konten sind weiterhin gesondert zu prüfen.

## V346 · Integrität der lokalen Testergebnisse

Der Offline-Lauf prüft jede TAP-Zusammenfassung einzeln. Der Testprozess schreibt nun in eine exklusiv erzeugte und vor dem Start aus dem Verzeichnis entfernte Datei. Der Prüfer liest über denselben offenen Deskriptor ab Byte null. Der Prozess erhält keinen geerbten Binärmodus des übergeordneten Node-Testläufers. Der Abschluss wartet auf alle vier Arbeiter, bevor das temporäre Verzeichnis entfernt wird.

Der neue Test `tests/offlineSuite.test.mjs` führt eine isolierte Mini-Suite mit vollständigem, unvollständigem, übersprungenem und abgebrochenem Ergebnis aus. Nur der vollständige Durchlauf darf Erfolg melden. Das temporäre Verzeichnis muss jeweils leer zurückbleiben. Die Probe bestand auch bei einem übergeordneten Testprozess mit binärer Ausgabe.

Die Überprüfung der 26 bei V345 offenen CodeQL-Kommentare umfasst außerdem eine feste Textsuche im Upgrade-Test, die Auswertung der Aufrufe an die Haptik-Bridge und die markierten Importe, Operatorabstände und Anweisungsenden. Die regulären Build-Ziele, das Messverfahren und die Freigaberegeln bleiben bestehen. Den Status der Kommentare am neuen GitHub-Stand getrennt vom Workflow-Ergebnis prüfen.

## V347 · Ghost nach Neustart und App-Wechsel

Der gepinnte Build 951 hält seine GPS- und IMU-Punkte im Arbeitsspeicher. Die Kontoübersicht enthält den archivierten 75-m-Abschluss ohne Streckenpunkte. Der Upgrade-Test prüft diesen Abschluss weiterhin separat. Erst der Kandidat speichert für das wiederhergestellte Testkonto einen synthetischen 60-m-Ghost mit fünf Punkten und 8,00 s. Bereits vorhandene Daten lassen die Probe abbrechen.

Nach einem Neustart den Ghost über die sichtbare Taste im Sprintmenü öffnen. Bei 15 m alle Tempowechsel bis zum Vierteltempo durchlaufen. Auf 30 m springen, das Tempo bestätigen, auf Normaltempo wechseln und bei 60 m die Zielzeit prüfen. Nach dem Schließen muss die Taste den Fokus zurückerhalten. Vor und nach dem Besuch bleibt die Spur unverändert. Die Browserprobe beobachtet die Schlüssel unabhängig vom Simulatorcode.

Ein zweiter Test verwendet das reguläre Konto mit dem aufgezeichneten synthetischen 100-m-Lauf. Bei Vierteltempo nach der Hälfte einen Seitenwechsel ohne Sichtbarkeitsmeldung nachstellen. Während der Unterbrechung darf kein aktives 3D-Bild verbleiben. Nach Rückkehr muss Zoe an der pausierten Zeit stehen. Ein im Hintergrund ersetzter oder gelöschter Ghost muss das veraltete Replay schließen, auch wenn kein Speicherereignis angekommen ist.

Lokal sprang die Wiedergabe bei einem simulierten Seitenwechsel nach 16 Sekunden von 2,1 s ins Ziel. Jetzt bricht das Verlassen der Seite den laufenden Bildauftrag sofort ab. In der Wiederholung blieb die Uhr bei 2,1 s. Bei fünffachem Tempo zeigten Anzeige und Wiedergabeposition beide 2.540 ms. Vier zusätzliche Uhrentests schlugen am vorherigen Stand fehl. Die lokalen Animationstests und die Chromium-Ereignisse ersetzen keine Unterbrechung in WKWebView auf einem realen iPhone.

## V348 · Ghost vor der Startfreigabe

Sprintmenü und Vorbereitung lesen den lokalen Ghost für dieselbe Konto-ID, Distanz und Umgebung. Sie reagieren auf Änderungen des zugehörigen Eintrags und prüfen die Auswahl nach dem Zurückkehren auf die Seite. Beim Tippen auf die Sensorfreigabe und den Start zählt die vollständige Spur einschließlich Zwischenpunkten. Eine abweichende Spur erfordert einen neuen Tipp. Vor dem GPS-Start nach einer asynchronen Prüfung zählt der zuletzt gewählte Modus. Bei einer inzwischen fehlenden Spur endet die laufende Vorbereitung und Solo bleibt erreichbar.

Vom Countdown bis zum Ergebnis bleibt die beim Start gewählte Referenz erhalten. So kann ein schnellerer gespeicherter Lauf seinen eigenen Vergleich nicht verdrängen. Kehrt die App nach einem abgebrochenen Countdown zur Vorbereitung zurück, liest sie den Geräte-Ghost neu. Geteilte Ghosts verwenden weiter ihre eigene Referenz.

In der Browserprobe zuerst 100 m solo mit synthetischen Sensorwerten absolvieren. Aus dem Ghost-Menü in die Vorbereitung wechseln. Die Zweitseite ersetzt den lokalen Ghost durch 11,00 s und entfernt ihn anschließend, während für ein anderes Konto noch eine Spur vorhanden ist. Nach der Rückkehr aus dem simulierten Seitencache die ursprüngliche Referenz prüfen. Anschließend nur einen Zwischenpunkt unmittelbar vor der Sensorfreigabe ändern. Weitere Fälle löschen die Spur bei der Duellprüfung und direkt beim Starttipp. Die Prüfung zählt GPS-Aufrufe und offene Standortabfragen. Sie verwendet keine echten Standorte.

## V349 · Bestzeit beim Ghost-Lauf

Im Anschluss an die Starttests aus V348 den lokalen 100-m-Ghost mit einer schnelleren simulierten Spur schlagen. Während des Countdowns ersetzt ein zweiter Tab den Ghost. Die Zeit während des Laufs muss zur ursprünglich angezeigten Spur gehören. Vor dem Zieleinlauf stellt der zweite Tab die ursprüngliche Spur wieder her. Der Test prüft beide Zeiten im Ergebnis nach dem Speichern und die neue Bestzeit bei „Nochmal“, im Sprintmenü und im Replay. Das simulierte Konto akzeptiert nur zwei unterschiedliche, vollständige Messzusammenfassungen und keine GPS-Spur.

## V350 · Zielbild und Jubel

[Aufnahme aus V349](review/v349-ghost.webp). Im 100-m-Test blieb der Gegner mit 12,45 s im Ergebnis erhalten. Bei „Nochmal“, im Sprintmenü und im neuen Replay galt die Bestzeit von 11,01 s. Das bildschirmfüllende Konfetti überdeckte Teile der Wertung und der Tasten.

Bei einem Rennen im regulären Zielbild sitzt die Feier jetzt im Foto hinter der Wertung. Das eigenständige Finale und die Reaktionsübung behalten ihre bisherigen Flächen. Die Browserprobe prüft die Grenzen des Canvas, die Zeichenreihenfolge, die Wiederholung per Jubeltaste, sichtbare Pixeldaten und das Abschalten bei reduzierter Bewegung. Die Aufnahme entsteht nach dem Einblenden des Ergebnisses.

## V352 · Duell bei unterbrochener Ortung

[Chromium-Vergleich des ersten Schritts](review/v351-replay.webp) bei 0,88 s und 0,6 m. V350 links, V351 rechts. Zoe führt den Schuh im ersten Kniehub tiefer. Strecke, Abschnittszeiten und Wiedergabeposition bleiben gleich.

Bei einem 1v1 hatte die Zielkarte auch nach einem GPS-Fehler in der sichtbaren App empfohlen, RUNNIT im Vordergrund zu lassen. Die lokale Wiedergabe merkt sich jetzt nur den ersten Ausfallgrund und verwirft die unvollständige Spur. Standortfreigabe, Ortungsausfall, Hintergrund und sonstige Unterbrechung haben eigene Hinweise. Ein verspäteter Fehler ändert ein fertiges Replay nicht. Die App sendet keinen neuen Fehlerbericht. Zeitmessung, erneute Zielbestätigung und Serverwertung bleiben unverändert.

Die synthetische Browserprobe mit `STREET_QA_REPLAY_GAP=both` prüft zwei Konten über 100 m. Beide bleiben im Vordergrund. Nach zwei Sekunden fällt auf einer Seite die Ortung aus, auf der anderen läuft die Anfrage in ein Zeitlimit. Die erste Antwort zum gespeicherten Ergebnis geht verloren. Beide müssen ihre Zeiten bestätigt sehen, ohne doppelte Übermittlung und ohne Wiedergabe aus lückenhaften Daten. Zusätzlich die Hinweise und die Bedienelemente beider Zielkarten sichten. Das ungestörte 60-m-Duell behält seine Wiedergabeprüfung. Beides sind lokale Testdaten ohne Aussage zur GPS-Genauigkeit auf iPhones.

[V352 im Browser](review/v352-duell.webp). Zwei 100-m-Läufe mit simulierter Unterbrechung. Beide Seiten zeigen nach der Wiederherstellung dieselben Zeiten und dieselbe Reihenfolge. Das Ergebnis bleibt lesbar, der Ortungshinweis erklärt die fehlende Wiedergabe und beide bieten die Revanche an. Der separate 60-m-Test mit vollständigen Spuren hat die lokale Wiedergabe bei 320 und 390 px bestanden. Keine der Zielkarten leitet aus der Zeit des Gegners einen Laufverlauf ab.

## V354 · Zwei Bahnen im Ghost-Replay

Im regulären Konto nach einem bestätigten Solo-Lauf gegen den gespeicherten Ghost laufen. Bei einer neuen Bestzeit muss im Ziel der zuvor beim Countdown gewählte Ghost erscheinen. Nutzer, Distanz und aktive Sitzung müssen übereinstimmen. Die nächste Runde nutzt den neuen Rekord. Keine zweite Speicherung, kein Upload der Vergleichsspur und keine Änderung an Messung oder Ergebnis.

Eine gemeinsame Uhr ab GO bewegt zwei Figuren anhand ihrer jeweiligen Zeit- und Streckenpunkte. Der erste Finisher bleibt im Ziel, die Uhr läuft bis zum zweiten. Die Differenz der Zielzeiten bleibt sichtbar. Die Kamera vergrößert kleine Abstände, die beiden Balken haben denselben vollen Streckenmaßstab. Distanzsprünge und Abschnitte beziehen sich auf den eigenen Lauf. Die Zwischenpositionen sind interpoliert. Bei weniger als 10 cm Abstand steht „Gleichauf“.

„Holt auf“ verlangt mindestens einen Meter aufgeholten Rückstand in einer Sekunde bei fortbestehender Führung der anderen Bahn. „Legt zu“ vergleicht zwei aufeinanderfolgende Sekunden mit jeweils mindestens 1 m/s eigener Tempozunahme und 1 m/s mehr Zunahme als auf der anderen Bahn. Beide Hinweise enden beim ersten Zieleinlauf. Pausen, Rückschritte, Sprünge über 12 m/s, Lücken über 600 ms und künstliche Start- oder Zielpunkte liefern keine Grundlage für einen betroffenen Tempowert. Keine gemessene Momentanbeschleunigung.

Die Chromium-Probe prüft zwei laufende Zoe-Modelle, beide Zieleinläufe und einen Rücksprung auf 45 Prozent der gemeinsamen Zeit. In der normalen Ansicht dienen zwei SVG-Figuren als Vorschau. Vergrößert laufen zwei 288er Canvas-Flächen, solange die Gerätefunktionen das zulassen. Speicher, Bildrate und Wärme auf dem iPhone bleiben zu prüfen. Die Anzeige unterstützt auch zwei 1v1-Spuren. Der reguläre Duellabschluss kennt bisher nur die eigene Spur und die gegnerische Endzeit. Keine simulierte Gegnerbewegung daraus ableiten.

## V355 · Gemeinsames 1v1-Replay im isolierten Test

Der reguläre Einstieg bietet den Austausch ausschließlich mit dem Offline-Smoke-Build und dem synthetischen Vorschauhost an. Ohne vollständige eigene Spur und zwei zugeordnete Ergebniszeiten gibt es keine Freigabe. Die eigene Wiedergabe bleibt unabhängig verfügbar. Der [SQL-Kandidat](duel-replay.md) ist nicht ausgerollt. Kein automatischer Austausch, kein Zugriff aus der Street-Test-API und keine Umstellung des iOS-Backends.

„Gemeinsames Replay“ prüft den Status. Erst „Meine Spur freigeben“ übermittelt die eigene Folge aus Millisekunden und Metern. Die zweite Bahn setzt zwei Freigaben voraus. GPS-Koordinaten und Outfits werden nicht ausgetauscht. Das eigene Modell mit einer anderen Trikotfarbe steht für den Rivalen. Das Modell zeigt dessen Zeitverlauf und stellt kein Abbild des Spielers dar.

Nach dem Freigeben aktualisiert die Ansicht den Status im Vordergrund alle fünf Sekunden. Ein eigenes Zurückziehen entfernt die Gegenspur sofort. Beim Gegenüber geschieht das nach der nächsten Statusprüfung. Das Schließen der Vergleichsansicht beendet die lokalen Abfragen. Es ersetzt keinen Widerruf. Nach erneutem Öffnen, Rückkehr in den Vordergrund und Wiederverbindung ist eine neue Prüfung nötig. Die Serverfreigabe gilt höchstens zehn Minuten ab zweitem Zieleintrag. Vor einer Freischaltung außerhalb der Offline-Probe sind unter anderem Bereinigung, Last, Sitzungswechsel, Sperren und Geräteverhalten nachzuweisen.

Der 60-m-Browsertest prüft die getrennten Zustimmungen nach den beiden individuellen Wiedergaben. Die beiden Zeitregler müssen jeweils bis zur späteren Zielzeit reichen. Beide Ansichten werden auf den ersten und zweiten Zieleinlauf und anschließend zurück in den Sprint gesetzt. Die vier Positionen je Zeitpunkt stammen aus den zwei synthetischen Aufzeichnungen. Nach dem Widerruf muss auf beiden Seiten wieder die eigene Dauer gelten. Die Browserprobe verwendet abgefangene Anfragen. Der SQL-Test läuft davon getrennt in einer zurückgerollten Transaktion auf dem leeren CI-Schema.

[Erster Ghost-Vergleich in Chromium](review/v354-ghost.webp). Bei 5,60 s zeigen die beiden Spuren 40,9 und 35,5 m. Nach dem eigenen Zieleinlauf bei 11,02 s setzt der Ghost bis 12,44 s fort. Der erste Bildstand platziert die obere Figur vor dem Himmel. V355 setzt die gemeinsame Bahnkante oberhalb beider Schuhpaare. Im nächsten Browserbild die Bodenlinie, die Abstände und beide Beschriftungen prüfen.

## V356 · Unterbrechungen beim 1v1-Vergleich

[Ghost und 1v1 im Browser bei V355](review/v355-pair.webp). Beide Schuhpaare sind auf der Bahn. Der Test mit zwei Konten über 60 m zeigte nach dem Widerruf auf beiden Seiten wieder ausschließlich den eigenen Verlauf. Die getrennte PostGIS-Prüfung mit synthetischen Konten war ebenfalls erfolgreich.

V356 prüft den Wechsel aus dem vergrößerten Vergleich. Die erste Seite verliert die Verbindung. Die zweite Seite verlässt die Ansicht, erhält ein verfrühtes Online-Ereignis und kehrt erst danach zurück. Die gegnerische Spur muss verschwinden, der eigene Verlauf erhalten bleiben. Erst nach Rückkehr und neuer Statusprüfung darf der Abruf erfolgen. Keine zweite Übertragung der eigenen Spur. Den zweiten Vergleich bei 320 × 568 px vergrößern. Die erste Person widerruft, während die zweite noch den Dialog sieht. Das gemeinsame Bild muss schließen und der Fokus auf die Erklärung zurückkehren.

Der Abruf hat ein eigenes Zeitlimit für die Anzeige. Nach Ablauf entfernt die Ansicht die zweite Spur auch dann, wenn eine Statusanfrage noch läuft. Die Tests simulieren verspätete Antworten, den Wechsel des Logins vor dem ersten Zugriff und den Verlust einer Bestätigung. Sie prüfen ebenfalls, dass der Widerruf nach einem Ladefehler erreichbar bleibt und das Schließen einer Ansicht ihn nicht abbricht. Ein tatsächlicher Prozessabbruch oder Netzverlust kann die Zustellung weiterhin verhindern. Keine automatische Wiederholung einer schreibenden Anfrage. Freigabe und Widerruf bleiben auf die isolierte Probe beschränkt.

[Chromium bei 320 × 568 und 390 × 844 px](review/v356-replay.webp). Beide Testkonten zeigen nach 4,22 s dieselben 32,4 und 20,3 m, entgegengesetzte Perspektiven und jeweils beide Bahnen mit sichtbaren Bedienelementen. Wiederaufnahme und Widerruf bestanden im isolierten Test. Die SQL-Probe lief getrennt mit begrenzter Sitzung.

## V357 · Teambesetzung im vergrößerten Vergleich

Beim Öffnen jeweils zwei aktive Team-Canvas und nur einen Abruf des passenden Modells erwarten. Auch nach dem Schließen und erneuten Öffnen muss die gemeinsame Vorbereitung wieder funktionieren. Die synthetische 1v1-Probe prüft für beide Seiten lokal gewählte Körper und getrennte Trikotfarben. Sie überträgt keinen gegnerischen Look.

[Gerenderte Vergleiche mit Zak und Zoe](review/v357-replay.webp). [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50026231469) bestand die Prüfung auf je einen Abruf pro Dialog. Auf 320 und 390 px sind beide Figuren, der Vorsprung und die Bedienung vollständig sichtbar. Der 100-m-Ghost hat eine eigene cyanfarbene Silhouette.

## V358 · Aufholen und Tempo

Die vergrößerte Ansicht und das kleine Replay verwenden pro Bild denselben Vergleich für Position, Bewegung, Abstand und beide Geschwindigkeiten. Die Geschwindigkeiten zeigen die mittlere Vorwärtsbewegung der vergangenen Sekunde. „Holst auf“ bzw. „Holt auf“ steht darunter. Der ansteigende Pfeil bedeutet, dass die eigene Bahn im Vergleich zur vorigen Sekunde mindestens 1 m/s zugelegt hat und ihre Zunahme mindestens 1 m/s stärker ausfällt als auf der anderen Bahn. Bei gleichzeitigem Aufholen ist beides auch als Text für die Sprachausgabe vorhanden. Keine Aussage über die momentane Beschleunigung.

Der Vergleich prüft jeden Messzeitpunkt beider Spuren in der letzten Sekunde. Wenn sich der Abstand zwischendurch vergrößert, die Führung wechselt oder beide gleichauf sind, entfällt der Aufholhinweis. Der Nettogewinn muss mindestens einen Meter betragen. Die geglättete Startbewegung kann den Hinweis zusätzlich unterdrücken, wenn die Figuren zuletzt sichtbar auseinanderlaufen. Die Glättung liefert selbst keine Tempowerte. Gleichauf bedeutet weniger als 0,1 m Abstand im Replay. Für den Zieleinlauf gelten die erfassten Zeiten.

Die isolierte Browserprobe für 60 m simuliert einen späteren Sieger, der erst zurückliegt, nach drei Sekunden Tempo zulegt und überholt. Nach 5,25 s beide Geschwindigkeiten gegen die Rohspuren prüfen und sicherstellen, dass der Zusatz in die linke Spalte passt. Nach 7,60 s muss sich die Führung gedreht haben. Am ersten und letzten Zielzeitpunkt darf kein Aufholhinweis erscheinen. Zusätzlich lokal mit 10.000 synthetischen Paaren bei versetzten Abtastungen geprüft. Startversatz je 0 bis 499 ms, Intervalle 460 bis 540 ms. Keine Geräte- oder GNSS-Messung.

[Beide Perspektiven in Chromium](review/v358-aufholen.webp). In der synthetischen 60-m-Probe bei 5,25 s lag der spätere Sieger mit 24,3 m noch 4,2 m zurück. Beide Ansichten zeigten 9,5 und 5,0 m/s und den Aufholhinweis unter dem höheren Wert. Bei 7,60 s bestätigte die Prüfung die umgekehrte Reihenfolge. Die Werte stammen aus der Probe und sind keine Messung der Ortungsgenauigkeit.

## V359 · Externe Beta und Unterbrechungen

### Bestandsprüfung vom 17.12.2026

RUNNIT-BETA, PostgreSQL 17. Nur Katalogabfragen. Keine Daten aus Profilen, Sitzungen, Meldungen oder Läufen gelesen. Keine Installation oder Änderung. Die tatsächliche Laufumgebung bleibt für die externe Freigabe offen.

| Prüfung | Beobachtung | Auswirkung |
| --- | --- | --- |
| [Eingang des Sprint-Upgrades](../db/release-candidates/sprint_slot_input_preflight.sql) | Eine Ergebniszeile, alle 16 Werte wahr. | Der geprüfte Altstand stimmt mit dem Eingang der [Upgrade-Probe](fresh-database-rehearsal.md#legacy-sprint-inventory-and-transition) überein. Die Speicherregel für Ghost-Läufe enthält noch 50, 75 und 100 m. Die neue 60-m-Ablage ist nicht verfügbar. |
| [Street-Schnittstellen](../db/release-candidates/street_contract_preflight.sql) | Für alle 16 Einträge fehlt die erwartete Signatur. | Private und geteilte Strecken, reserviertes Training, Kontakte, Nachrichten, Crew, Kalender und Meldefunktionen sind gegen diesen Stand nicht vollständig nutzbar. |
| Zusätzlicher Namensabgleich der vom Client verwendeten Funktionen in `pg_catalog.pg_proc` für `public` | Unter anderem fehlen `duel_server_clock`, `duel_replay` und `get_duel_history_pairs`. Die ebenfalls fehlende Funktion `street_private_duel` gehört ausschließlich zum Webexperiment. Der reguläre Terminstart benötigt `rival_duel_start` aus der 16er-Prüfung. | Die getrennten Browser- und SQL-Proben sind keine verbundenen 1v1-Nachweise. Es gilt weiterhin die [Freigabegrenze des Replay-Kandidaten](duel-replay.md). |
| [Bestehende iOS-Pipeline](../.github/workflows/ios-preview.yml) | Der verbundene signierte Modus für das bekannte Projekt ist auf die interne Beta begrenzt. | Vor externem Test die echte Kontenumgebung, Freigaben, Löschweg und Rechtsinformationen prüfen. Keine Umdeklaration als synthetisches Projekt. Kein neuer Apple-Upload. |

Die 35 lokalen Python-Tests der vier Werkzeuge für Eingang, Sprint-Upgrade, Probelauf und Rivalen bestehen. Das ersetzt weder eine Wiederherstellungsprobe noch die Prüfung des Mischbetriebs. Keine Sammelinstallation der für Wegwerfdatenbanken vorgesehenen SQL-Pakete.

### Prüfungen im regulären Einstieg

- Ghost auf diesem Gerät nach ausdrücklicher Bestätigung entfernen. Bei Abbruch, Escape, Konto- oder Spurwechsel die gespeicherten Werte erhalten. Die Browserprobe ersetzt bei gleicher Endzeit einen Zwischenwert aus demselben und aus einem zweiten Tab. Nach bestätigter Entfernung müssen ein zweites Konto, eine andere Distanz und der Street-Testbereich unverändert sein. Web Storage bietet kein atomisches Vergleichen und Löschen über mehrere Tabs.
- Native Diagnose bei fehlender Armierungsantwort nach 15 s auslaufen lassen. Ein später Bericht darf den Nachfolger nicht beeinflussen. Bei unbestätigtem Stopp nur den Stopp der alten Kennung nachprüfen. Keine Änderung der Rennwertung oder der U09-Abnahme.
- Revanche bei Netzverlust und beim Verlassen ausblenden. Bei Rückkehr erst nach neuer Kontaktprüfung anbieten. Kein Abruf bei verfrühtem Online-Ereignis aus einer pausierten Seite.
- Street Routes nach einem simulierten HTTP 503 erneut prüfen. Name und zweite Fußwegalternative bleiben erhalten. Nur die bewusste Auswahl des privaten Speichers mit anschließendem Speichern darf eine Schreibanfrage auslösen.
- In „Meine Looks“ führen die Team-Schaltflächen direkt zu Zak und Zoe mit Visier. Hoodie-Varianten und drei Speicherplätze bleiben erhalten. Die Vorschau und zweimaliges Rückgängigmachen dürfen den gespeicherten Look nicht ändern.

[Chromium 50029936135](https://github.com/Tokioace/Runnit/actions/runs/50029936135) und fünf weitere Prüfungen bei `36a2d156` bestanden. Sichtprüfung mit synthetischen Daten.

- [Ghost](review/v359-ghost.webp) zeigt vorher, nachher und die Rückfrage mit Distanz und Zeit. Entfernen und Abspielen bleiben getrennt.
- [Street Routes](review/v359-routes.webp) zeigt den erneuten Versuch und die wieder verfügbare Speicherwahl mit unverändertem Namen und 441 m. Die Ausschnitte zeigen die Bedienelemente im Editor.
- [Meine Looks](review/v359-looks.webp) zeigt vorher und nachher bei 390 px und die schmale Fassung bei 320 px. Die Team- und Hoodie-Varianten sind getrennt beschriftet.

## V360 · Home, Sprint und Profil

Aus dem Überblick über 156 Ansichten ausgewählt.

- Home bündelt die sekundären Ziele mit cyanfarbenen Pfeilen und schrägen Chromkanten. Die primäre Aktion behält das leuchtende Grün.
- Sprint rückt die Athleten oberhalb der Distanzen ins Bild. Bei 320 × 568 px prüft Chromium für Solo, Ghost und 1v1 den vollständigen Standort-Hinweis neben der mindestens 44 × 44 px großen Suche, den Abstand zur Navigation und den Treffer am unteren Tastenrand.
- Profil zeigt Name, Level und segmentierten XP-Fortschritt mit den vorhandenen Kontowerten. Keine zusätzliche Rangwertung.

Die Konto-Upgrade-Probe öffnet die Rückfrage für den gespeicherten 60-m-Ghost, bricht ab und prüft Fokus und unveränderte Spur. Die isolierte PostGIS-Probe führt im 951-Test nach dem Sprint-Upgrade die Street-Skripte an einem Speicherpunkt aus. Erwartet werden 16 fehlende und danach 16 passende Signaturen, Zugriff auf das historische Duell und den alten Ghost als Eigentümer und Rücknahme auf den Sprint-Zwischenstand. Nur synthetische Testdaten. Die Transaktionsprüfung belegt keine Wiederherstellung aus einem Backup.

V360 bei `d6cc5b9b` mit sechs erfolgreichen Prüfungen. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50032513362) zeigt im [direkten Vergleich](review/v360-design.webp) oben V359 und unten V360. Die Standortinformation steht bei 320 px vollständig über der Navigation. Abstand und Trefferfläche wurden für die drei Modi ohne gespeicherten Ghost geprüft. Der historische Eintrag bleibt als Archiv gekennzeichnet. Die [isolierte SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50032513599/job/154233657162) bestätigt 16 fehlende und anschließend 16 passende Signaturen, den erhaltenen historischen Zugriff und das Zurücksetzen auf den Zwischenstand.

## V361 · Bildvergleich und Mischbetrieb

- Der Browserlauf erstellt das zusätzliche Artefakt `street-design-review` aus benannten synthetischen Bildschirmaufnahmen. Je sechs Ansichten pro Reihe, dieselbe Reihenfolge bei 320 × 568 und 390 × 844. Die zehn Reihen decken unter anderem Menü, Creator, GPS, Ergebnisse, Ranglisten und Fehlerzustände ab. Weitere Zustände wie Replay und Querformat bleiben in den separaten Prüfungen. Die Übersicht dient der Sichtprüfung und ist keine automatische Designabnahme.
- Street Routes verwendet Eisblau für die ausgewählte Wegvariante. Die durchgezogene Linie bleibt erhalten. Bei einem Speicherfehler stehen Warnung und erneuter Versuch zusammen. Die Browserprobe betätigt „Prüfen“ und kontrolliert danach die obere und untere Trefferfläche von „Speichern“ oberhalb der Navigation bei beiden Breiten.
- „Meine Looks“ richtet Bühne und Farbstreifen der drei Plätze aus. Die Löschtaste trägt die Nummer des belegten Platzes. Kontrolle bei 320 × 504, 568 × 320 und 390 × 844.
- Die PostGIS-Probe wechselt innerhalb einer Transaktion zwischen zwei Logins desselben Testkontos. Ein aktives 60-m-Duell soll im alten Client unsichtbar bleiben und dennoch einen zweiten Start sperren. Nach Ablauf des älteren Logins darf auch ein anderer Versionsheader keine Rechte zurückgeben. Die erste Sitzung soll das Duell und das Archiv weiter lesen können. Keine Aussage über gleichzeitig konkurrierende Datenbankverbindungen.
- Bei zwei simulierten Geräteuhren mit +1,5 s und −2,2 s Versatz fiel das GO nach erfolgreichem Serverabgleich im Test zusammen. Ohne erfolgreiche Zeitabfrage lagen die simulierten Starts 3,7 s auseinander. Dieser Versuch veranschaulicht das Risiko des Rückfalls auf die lokale Uhr, keine Gerätemessung. Vor externer Freigabe müssen die Serverfunktion und der Start auf zwei iPhones geprüft werden.
- [TestFlight](ios-native-preview.md#v361--testflight-upload-retries) schließt einen zweiten Upload mit unveränderter Laufnummer bei erneuter Ausführung aus.
- Die reguläre 1v1-Lobby ergänzt nach erfolgloser Kalibrierung ohne noch gültige Messung einen Hinweis zum möglichen Startversatz. Bei erfolgreicher neuer Messung verschwindet er. Die 60-m-Browserprobe simuliert fehlende Serverzeit beim Gastgeber und erneuten Abgleich vor Ready. Das zusätzliche Bild `duel-60.webp` zeigt beide Lobby-Zustände und den Weg bis zum Ergebnis. Keine Änderung der Startzeit oder der Toleranzen.

V361 `92ea561b` mit sechs erfolgreichen Prüfungen. [PostGIS](https://github.com/Tokioace/Runnit/actions/runs/50034452251/job/154240316187) bestätigte den Wechsel der beiden Testlogins, Ablauf, Trainingssperre, Wiederaufnahme und Rollback. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50034452225) lieferte 20 Reihen mit je sechs Bildern und eine separate 60-m-Reihe. Spindböden ausgerichtet, Speichern nach „Prüfen“ sichtbar und unterschiedliche Lobbyhinweise bei fehlender und verfügbarer Serverzeit.

## V362 · Ghost-Hinweis und Serveruhr

Der Trainer erhält ausschließlich die Verfügbarkeit der geprüften lokalen Spur aus dem aktiven Sprintmenü. Ohne Aufzeichnung bleibt der bisherige Hinweis. Mit passender Aufzeichnung folgt der vorhandene GPS-Hinweis in Text und Sprache. Die Information über bereits angezeigte Hinweise bleibt beim Ghost, auch wenn dieselbe Audiodatei wie bei Solo verwendet wird. Abstände bei geladener Spur und Tastaturfokus für kleine Anzeigen nachjustiert. Die Chromium-Probe wechselt den lokalen Ghost während eines Hinweises aus einem zweiten Tab und prüft bei 320 × 568 die Standortsuche, die Wiedergabe und das Entfernen. Die gesonderte Audioprobe für den isolierten Street-Modus ist außerhalb des regulären Browserlaufs auszuführen.

Die [lesende Katalogprüfung der Serveruhr](../db/release-candidates/duel_server_clock_preflight.sql) ergab in RUNNIT-BETA am 17.12.2026 `missing`, Rückgabetyp unbekannt. Nur PostgreSQL-Katalog, kein Aufruf der Funktion und keine Nutzerdaten. Diese zusätzliche Prüfung ist getrennt von den 16 Street-Signaturen. Sie prüft auch Funktionskörper, Typ, Überladung und Rechte. Die CI verändert Berechtigungen und falsche Signaturen ausschließlich in der Wegwerfdatenbank. Ein Katalogtreffer allein würde die Erreichbarkeit über PostgREST und den Zeitabgleich auf zwei Geräten offenlassen.

V362 `3970ecd0` bestand alle sechs Prüfungen. Im [Chromium-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50036469664) zeigt die 320er-Reihe den Wechsel von der fehlenden Spur zum GPS-Hinweis, mit Standortsuche oberhalb der Navigation. Die [isolierte SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50036469659) bestand, die Serveruhr fehlt weiterhin im echten Katalog. Keine Live-Änderung.

## V364 · Sitzungsschutz und visuelle Proben

- Eine erneute Anmeldung desselben Kontos konnte im synthetischen Test bereits vor dem ersten SDK-Lesevorgang die Sitzung tauschen, während der Creator noch den alten Dialog anzeigte. Der Dialog verwendet jetzt den flüchtigen Sitzungsschlüssel. Die Sicherung vergleicht jeden SDK-Lesestand mit der Sitzung, die den Dialog geöffnet hat. Tests decken Laden, Speichern, Löschen, verspätete Antwort und normale Token-Erneuerung sowie die simulierte Wiederherstellung aus 951 ab. Keine Anmeldedaten in React-Schlüsseln.
- Die Duellliste reserviert unter „Offene Duelle“ Platz für die Abbruchmeldung. Rivals gruppiert Kontakte, Verlauf und Rekorde gemeinsam. Die Prüfungen testen die Trefferflächen bei 320, 390 und 568 Pixeln Breite.
- Im regulären Browserlauf wird die Demo bei identischem Zeitstand mit fehlendem und verfügbarem Zak-Modell aufgenommen. Danach Kontextverlust und Wiederherstellung prüfen. Beim Schließen der großen 1v1-Wiedergabe beide Bildfolgen in der kleinen Ansicht prüfen.

V363 `45c16283` bestand alle sechs Prüfungen. Die [Chromium-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50038424965) zeigte die neuen Modelle bereits beim Einstieg und beim Wechsel im Creator. Der gezielte Wechsel zurück zum Hoodie sowie die private Sicherung und der Kontowechsel liefen durch. [Vorher und nachher](review/v363-einstieg.webp) sowie [1v1 und Ghost](review/v363-duell-ghost.webp) aus dem regulären Build mit synthetischen Konten, ohne Apple-Gerät.

V364 `47d2b58b` bestand alle sechs Prüfungen. [Stadion im regulären Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50040725084) und [Bildvergleich](review/v364-stadion.webp).

## V365 · Beta und Sitzungswechsel

- 1v1 merkt sich den Widerruf auch dann, wenn der Browser bereits offline ist und die Benachrichtigung noch fehlt. Nach Rückkehr wird der Status geprüft. Der erneute Widerruf bleibt eine bewusste Aktion. Lokal gesperrte Daten gelten damit noch nicht als serverseitig widerrufen.
- Nach dem Ausblenden der Lobby wird die Serverzeit neu abgeglichen. Der Test simuliert auch einen verspäteten Zeitstempel bei eingefrorener Uhr. Der echte Geräteversuch bleibt offen.
- Streckentraining und Community prüfen bereits vor dem ersten Zugriff die Anmeldung der geöffneten Ansicht. Bei Abmeldung endet die Reservierung lokal. Eine laufende Aufräumanfrage behält ihre ursprüngliche Berechtigung.
- Im weiterhin deaktivierten Löschdialog muss eine zum Konto passende Zeile den Eingang belegen. Bei unklarem Ausgang nach dem Absenden bleibt nur die Statusabfrage. Vor Freigabe zusätzlich den Austausch der Anmeldung bei gleicher Konto-ID absichern.
- Beim Wechsel zur Liste werden Karteninhalt und Kartensteuerung gemeinsam verborgen. Die Browserprobe prüft Anzeige, Tastaturfokus und Rückkehr samt Quellenangabe. Der native Webbuild vergleicht den vollständigen Street-Ordner byteweise mit der Vorlage und verlangt beide Athleten, Replay-Varianten und Stimmen.

V365 `7dca6174` bestand alle sechs Prüfungen. Im [Chromium-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50063318226) verschwinden Kartengrafik und Quellenangabe gemeinsam hinter der Liste. [Vergleich bei 320 Pixeln](review/v365-karte.webp), oben V364 und unten V365. Bei 390 Pixeln verbleibt ohne Standort noch viel Leerraum.

## V366 · Kontodialoge und Datenschutz

- Die Kontoansichten verwenden die lokale Sitzungsnummer. Bei Erneuerung des Tokens bleibt der Entwurf erhalten. Nach einer Neuanmeldung beim selben Konto werden offene Ansichten zurückgesetzt. Die Browserprobe öffnet den Ranglisten-Datenschutz bei 320 und 390 Pixeln ohne Scrollen. Ein synthetischer Passwortentwurf wird nie abgesendet.
- Beim Speichern von Passwort, Name, Profil und Schrittkalibrierung prüft die App die vom Auth-SDK tatsächlich gewählte Anmeldung unmittelbar vor dem Versand. Der Test mit absichtlich verzögertem Antwortinhalt reproduzierte eine Wiederherstellung der alten Sitzung. Nach der Korrektur behielt das SDK die zweite Anmeldung. Ein bereits versandter Auftrag lässt sich clientseitig nicht rückgängig machen.
- Namensabgleich und Ranglistenfreigabe verwenden das beim Abgleich gewählte Token. Löschanfragen bleiben deaktiviert. Ihre synthetischen Tests decken den Wechsel beim Öffnen, während der Identitätsprüfung und vor der Bestätigung ab. Keine echten Konten verändert.
- Die CodeQL-Hinweise 131 und 132 zu V365 betrafen den Vergleich der Street-Dateien. Der Build öffnet jetzt ohne Linkverfolgung, prüft und liest denselben Dateideskriptor. Die lokalen Tests weisen Verknüpfungen zu inhaltsgleichen Dateien und Verzeichnissen auf beiden Seiten zurück.
- Für den regulären privaten Terminstart gilt der Weg über `AccountDuelCheckIn` und `rival_duel_start`. Die Bestandsprüfung V359 unterscheidet nun ausdrücklich den isolierten Testadapter.

V366 `291f33b8` mit sechs erfolgreichen Prüfungen und beiden geschlossenen CodeQL-Hinweisen. [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50065583760) mit Erneuerung und neuer Anmeldung. [Kontodialoge](review/v366-datenschutz.webp) links V279b und rechts V366 bei 320 und 390 Pixeln. Die synthetische Lautstärke der Rennsignale unterscheidet sich zwischen den Testkonten.

## V367 · Standort und Beta-Probe

- Ohne GPS bleiben Standortprüfung und ungewertete Rennvorschau klar getrennt. Eine leere Antwort während der Standortsuche belegt keine Abwesenheit von Duellen. Die bisherige Testkarte enthielt bei Zoomstufe 2 keine Kacheln. Die neue Testansicht zeigt eine fiktive Küste. Sie gehört ausschließlich in die Bildschirmprüfung. Der Vergleich mit V365 enthält damit einen Wechsel der Kartengrundlage.
- Alle sieben Aktionen für geteilte Strecken berücksichtigen die Anmeldung der geöffneten Ansicht und den Abbruch der jeweiligen Aktion. Die SDK-Prüfung mit synthetischen Konten trennt einen regulären Tokenwechsel von der erneuten Anmeldung desselben Nutzers.
- [Kurze Bewegungskontrollen](ghost-native-acceptance.md#v367--zu-kurze-kontrollen) mit fehlender Auswertung zählen nicht als fehlerfreie Messung.
- Die neue [Paarprüfung](duel-replay.md#prüfung-vor-der-beta) ergab in RUNNIT-BETA zweimal `missing-signature`. Nur Metadaten gelesen. Kein Funktionsaufruf auf Anwendungsdaten, keine Migration. In der Testdatenbank sollen bestehende Ergebnisse lesbar bleiben, der historische Lauf keine fremde Spur liefern und eine abgelaufene Anmeldung keinen Replay-Status erhalten. Alle Änderungen am Testbestand werden zurückgerollt.

- Für `fc43ef5c5b679c577471c3349bf751d2c4fa1745` bestanden alle sechs GitHub-Prüfungen einschließlich der [Browserprobe](https://github.com/Tokioace/Runnit/actions/runs/50067749417). [Standort vorher und nachher](review/v367-standort.webp) mit 320 und 390 Pixeln. Die künstliche Küste gehört nur zur Offline-Prüfung.

## V368 · Profil und private Strecken

- Die Kontoansicht verwendet das zum gespeicherten Outfit gehörende Porträt. Ohne hinterlegte E-Mail-Adresse entfällt die widersprüchliche Warnung über eine fehlende Bestätigung. Musik und Rennsignale lassen sich im Kontodialog aufklappen. Die Browserprobe prüft die Tastaturreihenfolge und den Wert nach erneutem Öffnen.
- Der gemeinsame Streckenzugriff prüft die beim Öffnen verwendete Anmeldung und trennt deren Lebensdauer von der gerade sichtbaren Ansicht. Private Listen, Details, Änderungen und Rücklesen verwenden diesen Schutz ebenfalls. Die Trainingsprobe zählt die zusätzlichen Identitätsprüfungen für den Streckenabruf getrennt von der Startfreigabe.
- [Temporärer Webbuild für die Geräteprüfung](ios-native-preview.md#v368--offline-prüfung-der-webinhalte-für-geräte) mit langen Testtexten und bewusst verlorener Antwort auf die Kontoanfrage. Keine Änderung der Freigabeschalter.

- Die erste Probe hat nach genau einer Anfrage einen fehlenden Testabruf für das persönliche Duellarchiv gemeldet. V368.1 prüft die Eigentümerbindung auch dafür. Bei `8a28adc8ff9d4d249f671b560d3a82fba5b07fa3` alle sechs Prüfungen erfolgreich. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50070473695), [Konto vorher und nachher](review/v368-konto.webp) und [synthetische Rechtstexte und Statusabfrage](review/v368-geraeteprobe.webp). Kein echtes Konto betroffen. Beim Scrollen verschwindet der Dialogkopf noch.

## V369 · Wochenansicht und Zielvergleich

- Die Balken über dem Wochenziel zählen abgeschlossene Läufe. Die Einheit ist jetzt direkt über der Grafik sichtbar. In der kleinen Rangliste müssen die letzten Textzeilen unter „Wertung“ und „Rivalen“ vollständig im sichtbaren Bereich liegen. Der Browsertest misst dafür den Text selbst.
- Im gemeinsamen [Replay](street-studio.md#v369--haut-und-knappe-zieleinläufe) werden die Anzeige der Bahn, die eingeblendete Zeit und die Sprachausgabe des Zeitreglers bei beiden Ankünften miteinander abgeglichen. Der erste Zieleinlauf darf für die andere Bahn noch keinen Zieleinlauf anzeigen.

- Alle sechs Prüfungen für `2b57f1feeb6a6daaaa6b39fe6b81d5fafc2aef9b` erfolgreich. [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50072492921), [Wertung, Rivalen und Woche](review/v369-woche.webp) oben vorher und unten nachher bei 320 Pixeln. [Creator](review/v369-creator.webp) links vorher, rechts nachher. [Aufholjagd und erster Zieleinlauf](review/v369-ziel.webp) in einem synthetischen 60-m-Duell. [PostgreSQL](https://github.com/Tokioace/Runnit/actions/runs/50072492904) hat die beiden Abbrüche bei aktiven Duellen unter Sperre bestätigt.

## V370 · Gerät und Streckentraining

- [Build auf dem iPhone erkennen](ios-native-preview.md#v370--build-auf-dem-iphone-erkennen). Die Browserprobe simuliert die lokale Herkunft und den Buildbeleg im Speicher, öffnet ihn auf 320 Pixeln an der Anmeldung sowie nach der Wiederherstellung des Kontos im Profildialog. Das ist keine Prüfung der echten WKWebView.
- Im Kontodialog scrollt das Formular getrennt vom Kopf. Der Schließen-Knopf muss bei Bestätigung, unklarer Antwort und Eingangsbestätigung erreichbar bleiben.
- Die lokale Streckenskizze zeigt vor der Karte, wann der Entwurf verloren geht. Bei wenig Höhe nutzen Standort und Kartenstatus dieselbe Zeile. Der GPS-Start und die Markierungen A und B werden im Browsertest überprüft. Bei fehlgeschlagener Duellsuche auf der Karte ergänzt „Ladefehler“ das Warnsymbol.
- Laufende Trainings zeigen Gesamtstrecke, Fortschritt und Reststrecke in ganzen Metern. Die Restanzeige wird erst nach dem Runden der anderen beiden Werte ermittelt. Auf der 111-m-Teststrecke stehen damit nach 56 m noch 55 m aus. Die Anzeige bleibt vor der Ziellinie bei mindestens einem verbleibenden Meter. Wegverfolgung, Audioereignisse und gespeicherte Messwerte verwenden dieselben Rohwerte wie zuvor.
- Bei `1665ab567007fc2d3d9f9a0b7357d02d38875a39` waren alle sechs Prüfungen erfolgreich. [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50074659139), [Strecken](review/v370-strecken.webp) oben vorher und unten nachher bei 320 Pixeln. [Buildhinweis und Kontodialog](review/v370-testbuild.webp) mit künstlichem Beleg 1234 im Browser. Keine Signierung oder Verteilung.

## V372 · Streckendetails und Ghost-Verlauf

- Im Entwurf bei 320 × 568 Pixeln war das Höhenprofil hinter der Navigation halb verdeckt. Die Taste „Karte laden“ darf bei schmalen Hochformaten zweizeilig sein. Den vollständigen Hinweis vor der Kartenfreigabe beibehalten. Die Browserprobe prüft die Fläche von Kartentaste und Höhenprofil sowie die Position beider Bedienelemente oberhalb der Navigation.
- Die [REST-Probe](hosted-auth-smoke.md#v372--compatibility-during-the-951-upgrade) für ein isoliertes Testprojekt unterscheidet den fehlenden, älteren und aktuellen Client-Hinweis. Alle drei Varianten sind lokal mit simulierten Antworten geprüft. Keine Ausführung an echten Konten.
- Zak behält das blaue, Zoe das pinke Standardvisier der Teammodelle auch im Vektorreplay mit geändertem Trikotakzent. Die Prüfung umfasst das erneute Öffnen bei Solo, Ghost und 1v1. Die früheren modularen Looks behalten ihre Akzentwahl.

Bei `e2c94dc800dddf9723a107b36e5adc02ca0b208d` alle sechs Prüfungen erfolgreich. [320 × 568 vorher und nachher](review/v372-strecke.webp), [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50079557782), [isolierte SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50079557764). Das Höhenprofil ist rechts vollständig zugänglich.

## V373 · Coach und Sound, installierte Web-App

Bei 390 × 844 Pixeln soll die unterste Reihe mit Tutorial und Intro in der eingeklappten Soundansicht schon beim Öffnen vollständig sichtbar sein. Die Kopfzeile und die Abstände im Hochformat sind dafür insgesamt 30 Pixel kürzer. Bei 320 × 568 Pixeln bleiben beide Links nach Scrollen erreichbar. In der Browserprobe zählen neben der Höhe von mindestens 44 Pixeln auch die Trefferflächen an beiden Rändern.

Der reguläre Web-Einstieg nutzt das lokale R-Symbol der Street-Ansichten, das Touch-Symbol für iOS und Schnellzugriffe auf Reaktionsstart, Sprint und Street Routes. Die bestehende Manifest-ID, der Startpfad und der Geltungsbereich bleiben gleich. Die beiden Web-Builds verweisen weiterhin auf ihre jeweiligen Manifeste. Die native App behält ihr bisheriges App-Symbol und die Bundle-ID. Die lokal geprüften Dateien belegen keine Installation auf dem Homescreen.

Bei `2c6973bb` liefen alle sechs GitHub-Prüfungen erfolgreich. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50081587294) zeigt die [Ziellinie](review/v373-ziel.webp) bei 9,40 s mit noch 12,6 m und bei 12,06 s mit endgültigem Vorsprung von 2,66 s. [Coach und Sound](review/v373-coach.webp) bei 390 × 844 links vorher und rechts nachher.

## V374 · Erneut anmelden und auf den Gegner warten

Die Browserprobe für das Upgrade von 951 verwendet nach dem lokalen Abmelden denselben Speicher und wechselt zum regulären Offline-Build. Jetzt über das Formular zum selben synthetischen Konto zurückkehren. Die neue Sitzung muss nach Neuladen im simulierten Vault wiedererkannt werden. Das Profil muss Zoe mit ihrem gespeicherten Outfit und 8,12 s über 60 m zeigen. 12,34 s über 75 m bleiben im Archiv. Der lokale 60-m-Ghost mit 8,00 s bleibt davon getrennt. Haptik bleibt aus und die erneut gelesene Ranglistenfreigabe bleibt privat. Keine echten Konten, Netzaufrufe, Freigaben oder Schlüssel verwenden. U09 und U10 auf iOS bleiben offen.

Bei einem regulären 1v1 nach bestätigter eigener Zielzeit die vollständige lokale Spur ansehen. Bei fehlender Gegnerzeit bleibt der zweite Platzhalter offen. An einem Zwischenpunkt anhalten, den Status während eines Lesefehlers prüfen und bis zur endgültigen Bestätigung beider Zeiten warten. Position und Tastaturfokus im Replay müssen erhalten bleiben. Bei unterbrochener Aufzeichnung oder entzogenem Zugriff darf die Spur nicht erscheinen. Der gemeinsame Abruf bleibt auf die isolierte Probe beschränkt.

In der globalen Rangliste die Lade- und Fehleransicht mit neuem Duellmotiv bei 390 und 320 Pixeln prüfen. Bei 130 Prozent Schriftgröße müssen Hinweis und erneuter Versuch im sichtbaren Kartenbereich bleiben. Die erneute Anfrage darf die gewählte Distanz nicht wechseln.

Alle sechs Prüfungen zu `d3653de2` waren erfolgreich. Die Aufnahmen aus dem [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50086128766) zeigen [erneute Anmeldung, Wartezeit und pausiertes Replay nach einem Lesefehler](review/v374-konto.webp) und die [Rangliste jeweils vorher und nachher](review/v374-rangliste.webp). Das [iOS-Projekt 1.1 (1156)](https://github.com/Tokioace/Runnit/actions/runs/50086128784) gehört zum temporären PR-Merge `e2126a6f`. Signieren und Hochladen wurden übersprungen.

## V375 · Reaktionstest und Abschnittszeiten

„Reaktionstest · Ohne GPS“ führt zur Fingerreaktion. Das echte Ghost-Rennen bleibt eine eigene Aktion und verlangt weiterhin eine Aufzeichnung für die gewählte Distanz. Mit und ohne Aufzeichnung bei 320 und 390 Pixeln die Breite, das Linkziel und die Erreichbarkeit der Taste prüfen.

Im großen Replay die Zeiten für vier gleich lange Abschnitte nebeneinander ablesen. Beide Reihen beziehen sich auf dieselben Distanzen. Die Zeiten pro Abschnitt sind Differenzen zwischen den ersten Durchgängen, bei Rückwärtsbewegung zählt die erste Überquerung. Das Fähnchen bezeichnet den schnelleren Abschnitt, nicht den momentanen Führenden oder den Gesamtsieger. Wenn beide Werte auf Hundertstel gleich sind, bleibt das Fähnchen aus. GO und Ziel allein liefern keinen Messpunkt. Fehlt auf einer Seite eine Beobachtung, steht dort ein Strich. Ein Tipp auf die Zeile springt zum Beginn des eigenen Abschnitts. Die animierten Zwischenpositionen bleiben Illustrationen. Für Gast- und lokale Einzelansichten bleibt die bisherige Darstellung der eigenen Zeiten erhalten.

Die erneute Anmeldung prüft genau einen konfigurierten Offline-Endpunkt im regulären Eintrittsmodul. Das behebt [CodeQL 133](https://github.com/Tokioace/Runnit/security/code-scanning/133) im Prüfskript. Ein Vorkommen des Hostnamens an anderer Stelle oder in einer längeren URL genügt nicht. Der verbundene iOS-Build setzt eine direkte Antwort mit HTTP 200 und eingeschalteter E-Mail-Anmeldung voraus. Eingeladene Tester können sich auch bei gesperrter Registrierung anmelden. Der Paketvergleich verlangt neben den beiden Streckenpaketen alle 34 deutschen Kapitel und Hinweise von Zak und Zoe selbst dann, wenn eine Datei in beiden verglichenen Verzeichnissen fehlt. Zur getrennten Prüfung von Aufnahme und Text siehe [Stimmen](street-voices.md).

Alle sechs Prüfungen auf `03d906b6` liefen erfolgreich, der CodeQL-Kommentar ist geschlossen. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50088934515) prüfte die Zeiten beider Läufer aus beiden Perspektiven. [Abschnitte vorher und nachher](review/v375-abschnitte.webp) zeigen links den Ghost und rechts das 1v1 mit getrennten synthetischen Läufen. Das [kompakte Replay und die Ghost-Auswahl](review/v375-ghost.webp) zeigen den neuen Reaktionstest. Das [iOS-Projekt 1.1 (1157)](https://github.com/Tokioace/Runnit/actions/runs/50088934347) wurde aus dem temporären Merge `ff9e585d` vorbereitet. Kein signiertes Archiv und kein Upload.

## V376 · Wochenziel nach der Rückkehr und Coach-Ansagen

Nach dem erneuten Anmelden mit der synthetischen Sitzung die archivierte Zeit aus dem Profil öffnen. Keine Aktion darf einen neuen 75-m-Lauf anbieten. Über den Verlauf zu Statistik und Wochenziel wechseln. Das gespeicherte Ziel von 3 km abwarten, dann 8,12 s über 60 m mit der archivierten Zeit von 12,34 s abgleichen. In dieser Probe bleiben alle 1v1-Bestzeiten leer. Die lokale Ghost-Spur hat eine eigene Zeit von 8,00 s.

Die reguläre Tour führt über Ghost und 1v1 zu Rivalen. Den tatsächlichen Audioanfang und die sichtbare Seite gemeinsam prüfen. Die Kontenansicht bietet keine Namenssuche im Rivalenverlauf. Dort gilt jetzt der Hinweis zum Vergleich gleicher Distanzen. Die geschnittenen [GPS-Ansagen](street-voices.md) von Zak und Zoe werden aus den lokalen Dateien decodiert. Die Prüfung hört keine Kopfhörer oder iPhone-Lautsprecher ab.

Für den späteren Geräteversuch gibt es eine [lokale Paarauswertung](duel-two-device-recovery-matrix.md#v376--zielreihenfolge-auf-zwei-geräten-vergleichen). Leere oder doppelt verwendete Protokolle zählen nicht als erfolgreiche Vergleiche. Der Test mit leeren Vorlagen liefert null ausgewertete Rennen.

Alle sechs Prüfungen auf `f6a95df5` liefen erfolgreich. Die [Aufnahmen](review/v376-statistik.webp) aus dem [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50091181895) zeigen die Rückkehr zum Profil, das Archiv, das Wochenziel mit getrennten Bestzeiten und die Tour mit Zoe. Die Zeit im Archivbild ist während der Einblendung noch blass. [iOS 1.1 (1158)](https://github.com/Tokioace/Runnit/actions/runs/50091181695) wurde aus dem temporären Merge `2c08908b` vorbereitet. Kein signiertes Archiv und kein Upload.

## V377 · Duellliste und Bahnsuche

1. Im regulären Kontobuild direkt `/map?view=list` öffnen. Die GPS-Beobachtung, die eigenen offenen Duelle und die Suche im Umkreis laufen bereits. Dabei dürfen noch keine 3D-Karte, Kartenstile oder Kacheln geladen werden. Die erste Karte öffnen, auf 2D stellen und über die Liste zurückwechseln. Kamera, Canvas und GPS-Beobachtung bleiben erhalten.
2. In der 60-m-Bahnsuche das synthetische Testoval finden und vor der Kartenfreigabe die Seite ausblenden. Die alte Entfernung muss verschwinden. Ohne erneutes Antippen dürfen weder Standort noch Karte angefordert werden. Die gerundete Ortsangabe an Overpass vor dem erneuten Suchen erläutern.
3. Karte laden und die Prüfung vor Ort bestätigen. Beim Verlassen und Wiederherstellen der Seite muss auch dieser Haken verschwinden. Dieselbe Bahn erneut suchen. Erst nach erneutem Laden und erneuter Bestätigung lässt sie sich als privater Entwurf öffnen. Die Offline-Probe ersetzt keine Prüfung des Standortwechsels auf iOS.
4. Eine abgewiesene Weiterleitung beim Berechnen des Fußwegs wie einen ausgefallenen Dienst behandeln. Die Wegpunkte bleiben für eine manuelle Planung verfügbar. Keine automatische Luftlinie. Die Anfragen an Overpass, FOSSGIS, Photon und den Höhendienst folgen keinen Weiterleitungen.

Alle sechs Prüfungen auf `8cea720a` bestanden. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50093573760) wurden die [erneute Standortabfrage](review/v377-bahnsuche.webp) bei 320 Pixeln und [Karte und Liste](review/v377-duellkarte.webp) mit synthetischen Daten geprüft. [iOS 1.1 (1159)](https://github.com/Tokioace/Runnit/actions/runs/50093573694) wurde aus dem temporären Merge `625b0f9f` vorbereitet. Kein signiertes Archiv und kein Upload. CodeQL 134 betraf die Prüfung einer Liste von URLs mit Array.includes. V378 prüft jede vollständige Adresse explizit auf Gleichheit.

Das [isolierte SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50093573740) mit SHA-256 `d05df3cd8e61e150f79f03b0b5711673cece1a4585b5a4dc4341ace3aaf73e06` wurde nach dem Download erneut gegen den Quellstand geprüft. Manifest, Installation und Rücknahme stimmen byteweise überein. Kein Zugriff auf Nutzerdaten und keine Ausführung auf RUNNIT-BETA.

## V378 · Trainingstage und Creator

**Archiv und Statistik.** Beim erneuten Anmelden mit dem synthetischen 951-Konto die 75-m-Zeit öffnen. Der Zeitbalken muss auch mit aktivierten Animationen direkt lesbar sein. Bei einem frischen Zieleinlauf bleibt die Animation. Unter Bestzeiten sind 1v1 und Training getrennt. Solo und Ghost liegen in derselben Tabelle ohne eindeutiges Feld für die damalige Wahl. Eine gespeicherte Trainingszeit belegt deshalb kein Rennen gegen einen Ghost.

Im geladenen Verlauf die beiden Trainings vom 10. und 11. September 2026 mit ihren gemessenen 75 und 60 Metern prüfen. Erwartet werden zwei Läufe, zwei Tage und gerundet 0,14 km. Mehrere Läufe am selben lokalen Kalendertag erhöhen nur die Laufzahl. Ungültige, abgebrochene und zukünftige Trainings sowie Duelle erhöhen die Zahl der Trainingstage nicht. Fehlende Streckenwerte bleiben bei der Entfernung unberücksichtigt.

**Creator.** Bei 320 × 568 und 390 × 844 mit Zak und Zoe die vollständige Farbpalette sowie den Abstand zum unteren Menü prüfen. Im kurzen Hochformat alle sechs Farben an festen Bildschirmkoordinaten antippen. Kein automatisches Scrollen durch die Testhilfe. Bei geringerer Höhe darf die Leiste weiter scrollen.

**60-m-Wiederholung.** Im isolierten PostgreSQL-Test die eigene und die fremde Spur aus beiden Perspektiven mit dem gespeicherten Ergebnis vergleichen. Ohne die 60-m-Kennung müssen Freigabe, Status und Abruf geschlossen bleiben. Der Widerruf muss beide Spuren und die zugehörigen Sitzungsmarkierungen entfernen. Auch ein erneuter Wechsel zum aktuellen Client darf den Zugriff nicht wiederherstellen. Der Test simuliert den fehlenden Header des 951-Clients mit Testkonten und setzt seinen Datenstand über einen Savepoint zurück.

Alle sechs Prüfungen auf `b5d715d9` bestanden. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50097141367) ließen sich alle sechs Farben bei 320 × 568 ohne Scrollen auswählen. [Creator vorher und nachher](review/v378-creator.webp) mit Zak links und Zoe rechts. In der unteren Reihe sind alle Farbfelder vollständig sichtbar. [Archiv und Statistik](review/v378-archiv.webp) vergleichen die erste Einblendung mit der direkt lesbaren Zeit und zeigen den neuen Trainingsblock. CodeQL 134 ist geschlossen. Der [isolierte SQL-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50097141170) prüfte die beiden Perspektiven und den Widerruf erfolgreich. Die drei Dateien im heruntergeladenen Testpaket stimmen mit V377 und der lokalen Neuerzeugung überein. Das [iOS-Projekt 1.1 (1160)](https://github.com/Tokioace/Runnit/actions/runs/50097141156) wurde aus dem temporären Merge `98eab8d0` vorbereitet. Kein signiertes Archiv und kein Upload.

## V379 · Profil auf kurzen Bildschirmen

Bei 320 × 568 und normaler Schrift ein Konto mit zwei letzten Läufen laden. Einmal dieselbe Distanz mit 23 ms Zeitunterschied und Formdiagramm prüfen, einmal unterschiedliche Distanzen ohne Diagramm. Vor jedem Scrollen müssen Rekord, Creator, letzte Rennen, Schnellzugriffe und die Profiloptionen mit Coach und Sound, Tutorial und Intro oberhalb der Navigation erreichbar sein. An beiden Rändern der mindestens 44 × 44 Pixel großen Tasten die Berührungsziele kontrollieren. Die Kontoeinstellungen darunter bleiben durch Scrollen erreichbar. Große Schrift und lange Namen dürfen den Inhalt weiterhin verlängern.

Alle sechs Prüfungen auf `adc3e1e2` bestanden. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50099326858) waren in beiden Varianten alle geprüften Touchflächen vor dem Scrollen erreichbar. Im [Profilvergleich](review/v379-profil.webp) zeigen die unteren Aufnahmen bei 320 × 568 den vollständigen Zugang zu Coach und Sound, Tutorial und Intro. Das [iOS-Projekt 1.1 (1161)](https://github.com/Tokioace/Runnit/actions/runs/50099326973) wurde aus dem temporären Merge `a98486bf` vorbereitet. Kein signiertes Archiv und kein Upload.

## V380 · Verbindung nach dem Zieleinlauf

Eine vorhandene eigene Duellzeit von 8,21 s bestätigen und die nächste Abfrage der Ergebnisse scheitern lassen. Die eigene Zeit muss lesbar bleiben. Jetzt ist unklar, ob die zweite Zeit inzwischen eingetroffen ist. Deshalb darf der Bildschirm den zuletzt bestätigten Stand zeigen, aber keine aktuelle Aussage über eine fehlende Gegenzeit treffen. Den nächsten Abruf ohne Antippen abwarten. Bei erneutem Fehler die manuelle Statusprüfung anbieten. Das automatische Aktualisieren bei sichtbarer Seite bleibt erhalten. Bei erfolgreichem Lesen muss die Warnung verschwinden. Solange das Paar und der Abschluss nicht bestätigt sind, darf keine Platzierung erscheinen.

Die [Wiederherstellungsprobe](fresh-database-rehearsal.md#v380--restoring-the-synthetic-951-account-history) und die [Auswertung der privaten Versuche](duel-two-device-recovery-matrix.md#v380--mehrfach-verwendete-berichte) decken unterschiedliche Risiken ab. Sie liefern keine echten Referenzläufe.

[Gerenderte 1v1-Zielansichten](review/v380-zielstatus.webp) aus [Chromium V380](https://github.com/Tokioace/Runnit/actions/runs/50103700072). Links steht die Gegenzeit aus, in der Mitte scheitert die Abfrage. Rechts sind beide Zeiten gespeichert, die Entscheidung ist noch offen. Bei 320 × 568 sind im Fehlerfall eigener Wert, Status, Prüfen und Abbrechen vollständig sichtbar.

## V381 · Speicherstatus nach dem Sprint

Im [Kontotest](../scripts/qa-account-street.mjs) den 100-m-Sprint im Testdienst speichern und die Antwort mit HTTP 503 unterbrechen. Ein leeres Ergebnis und selbst eine Abweichung von einer Millisekunde dürfen den Lauf weder als bestätigt anzeigen noch für die Wiederholung oder den Ghost freigeben. Mit „Speicherstatus prüfen“ den passenden Datensatz lesen. Distanz und Zeit erscheinen am Platz der Taste. Dieselbe Stelle sofort nochmals antippen. Die Zielansicht muss geöffnet bleiben und es darf weiterhin nur einen Schreibversuch geben. Den nächsten Ghost separat abschließen.

Die Browserbilder heißen `ghost-save-unknown.webp` und `ghost-save-confirmed.webp`. Im Gerätetest zusätzlich eine Verbindungsunterbrechung am Ziel und eine Kontorückkehr prüfen. Automatisches Nachlesen und die manuelle Abfrage dürfen sich nicht überholen.

[Die beiden Aufnahmen](review/v381-speicherstatus.webp) aus [Chromium V381](https://github.com/Tokioace/Runnit/actions/runs/50105954778/job/154489817302) zeigen den unklaren Status und die Bestätigung desselben 100-m-Tests mit 12,44 s. Auch nach zwei Tipps an dieselbe Stelle bleibt das Ziel offen. Das gespeicherte Replay erscheint unter dem Profilknopf.

## V382 · 1v1 nach unterbrochener Bestätigung

Beim regulären [60-m-Duell](../scripts/qa-account-duel.mjs) den ersten Lesezugriff vor der Speicherung leer beantworten. Den Lauf im Testdienst speichern und die Antwort mit HTTP 502 verwerfen. Vor der ersten Folgeantwort die Oberfläche prüfen. Auch ohne einen Lesefehler darf die frühere leere Liste keinen neuen Schreibversuch erlauben. Die nächste Abfrage scheitern lassen. „Speicherung noch nicht bestätigt“ und „Status prüfen“ müssen weiterhin sichtbar sein. Die Antwort auf die manuelle Abfrage kurz verzögern. Mit der eigenen Zeit zum Wartezustand wechseln und erst nach vollständiger Bestätigung beider Teilnehmer werten. Im Test bleibt es bei einem Aufruf von `submit_duel_result` pro Person.

Zusätzlich für 50, 60 und 100 m zwei verschiedene unbestätigte Versuche in [finishRefresh.test.mjs](../tests/finishRefresh.test.mjs) prüfen. Eine erneute Übermittlung desselben lokalen Datensatzes darf nur manuell erfolgen, wenn ein seit dem jeweiligen Fehler begonnener gültiger Abruf für das aktive Duell weiterhin keine eigene Zeit enthält. Die Datenbank schützt weiterhin gegen doppelte Ergebnisse. Die Zeit beider Teilnehmer und das Wiederanlaufen nach Funkverlust bleiben am realen Gerätepaar zu prüfen.

## V382 · Standfläche im Runner Creator

Bei 320 × 568 stand die Figur bei geöffneten Farbtasten oberhalb der leuchtenden Plattform. Die Höhe der Raumgrafik folgt jetzt im kompakten Hochformat dem Ganzkörperausschnitt. [Browserprobe](../scripts/qa-account-studio.mjs) für Zak und Zoe jeweils bei 320 × 568 und 390 × 844. Die Mitte des projizierten Schattens soll höchstens acht CSS-Pixel vom Zentrum der Standfläche abweichen. Den Schatten über den Farbtasten halten und alle Farben erreichbar lassen. Die Messung bezieht sich auf die Raumgrafik und das Schattenelement. Zusätzlich den tatsächlichen Schuhkontakt im Rendering ansehen.

[Vorher und nachher bei 320 × 568](review/v382-creator.webp). Links ist der Ausschnitt aus der V379-Übersicht, rechts die [Chromium-Aufnahme aus V382](https://github.com/Tokioace/Runnit/actions/runs/50108516153/job/154498886387). Oben Zak, unten Zoe. Die leuchtende Fläche liegt rechts sichtbar unter den Schuhen. Bei 390 × 844 blieb die Anordnung auf der Plattform erhalten. Die 1v1-Probe hat im selben Lauf bestanden. Ihr separates Browserarchiv lag mit 33.558.598 Bytes über dem lokalen Transferlimit von 32 MiB. Der visuelle Abgleich dieses Zwischenstands ist noch offen.

## V384 · Überholen in Zeitlupe

Im großen 1v1- oder Ghost-Replay springt „Überholen“ 750 ms vor den ersten klar erkennbaren Führungswechsel und spielt mit Vierteltempo ab. Bei erneutem Tippen soll der Ausschnitt von vorne beginnen. Die angezeigte Zeit bleibt die gemeinsame Rennuhr. Der geschätzte Übergang ist keine offizielle Zwischenzeit. Er wird beim Öffnen aus den beiden vorliegenden Spuren berechnet und weder gespeichert noch gesendet.

Die [Auswertung](../src/street/motion/replayComparison.ts) beginnt frühestens bei 2,5 s. Startanker und Zielanker zählen nicht als Belege. Beide Spuren müssen im betrachteten Abschnitt vorwärts verlaufen und dürfen keine Lücke über 600 ms oder einen Sprung über 12 m/s aufweisen. Vor und nach dem Wechsel muss jeweils mindestens 1 m Vorsprung über mindestens 500 ms erkennbar sein. Die geschätzte Gleichaufposition zwischen den Messpunkten setzt einen Wechsel innerhalb von zwei Sekunden voraus. Ein kurzes Hin und Her blendet die Taste aus. Die Toleranzen dienen nur der Auswahl eines Replay-Ausschnitts.

Im [60-m-Testduell](../scripts/qa-account-duel.mjs) den Sprung von beiden Konten aus prüfen. Auf dem kleinen Bildschirm während laufender Zeitlupe wiederholen und die Szenen bis zum Führungswechsel weiterspielen lassen. Im [100-m-Ghost-Test](../scripts/qa-account-street.mjs) bleibt der neue Lauf durchgehend vorn. Hier darf die Taste nicht auftauchen. Screenshots aus `screens/duel` liegen ab diesem Stand im kleineren Artefakt `street-design-review`. Die gepaarten WebP-Bilder bleiben bei `street-browser-review`.

## V385 · Beide Zieleinläufe direkt ansehen

[Ausgangslage in V384](review/v384-replay.webp) aus der [Browserprobe](https://github.com/Tokioace/Runnit/actions/runs/50113257362). Im Duell läuft Zoe nach 9,16 s ins Ziel, Zak nach 12,27 s. Die ersten beiden Aufnahmen zeigen dieselbe Sekunde aus beiden Konten. Der Abstand von 5,1 m und die Zuordnung von „Holst auf“ müssen beim Perspektivwechsel erhalten bleiben. Das dritte Bild zeigt den 100-m-Ghost mit eigener Bahn. Die Positionsangaben zwischen gespeicherten Punkten sind interpoliert.

- Im großen Replay auf die Flagge bei „Du“, „Rivale“ oder „Ghost“ tippen. Die Wiedergabe pausiert zum gespeicherten Zielzeitpunkt der gewählten Bahn. Beim ersten Zieleinlauf prüfen, dass der andere Runner noch unterwegs ist. Beim zweiten müssen beide das Ziel erreicht haben.
- Bei 320 × 568 und 390 × 844 die gesamte Anzeige links als Taste prüfen. Mindestens 44 × 44 CSS-Pixel, freie Strecke rechts zum Ziehen und sichtbarer Fokus. Die kleine Vorschau bleibt unverändert. Die [Duellprobe](../scripts/qa-account-duel.mjs) und die [Ghost-Probe](../scripts/qa-account-street.mjs) bedienen die Tasten während laufender Wiedergabe. Die isolierte Prüfung im Browser beinhaltet keine Freigabe privater 1v1-Spuren im Beta-Backend.

## V385 · Duellabbruch nach Verbindungsverlust

[Zielzustände aus V384](review/v384-duel.webp). Die drei Bilder zeigen eine unbestätigte Speicherung sowie den eigenen Zieleinlauf mit und ohne aktuelle Gegnerabfrage. Aus keiner dieser Ansichten ist erkennbar, wer ein Duell beendet hat. Auch der serverseitige Status `abandoned` enthält keine Angabe zum Verursacher.

Die [Realtime-Probe](../scripts/qa-account-realtime.mjs) prüft den verpassten Abbruch auf der Gegenseite und einen eigenen Abbruch mit verlorener Antwort. Nach dem eigenen Zieleinlauf den bestätigten Abbruch einmal serverseitig anwenden, eine 502-Antwort simulieren und den erneuten Statusabruf mit 503 beantworten. Nach dem Neuladen die Antwort für genau dieses Duell zurückhalten. Lokaler Zielbeleg und Duell-ID müssen bis zur Bestätigung erhalten bleiben. Erst danach die Meldung „Duell abgebrochen“ zeigen und beide lokalen Einträge entfernen. Die Zahl der Abbruchaufrufe muss bei eins bleiben.

## V386 · Zielzeit im schmalen Replay

Im [Vergleich der Vollbild-Replays](review/v385-replay.webp) stehen je zwei Browserbilder nebeneinander, zuerst das 60-m-Duell bei 320 × 568, dann der 100-m-Ghost bei 390 × 844. Innerhalb jedes Paars steht links V384 und rechts V385. Die synthetischen Testläufe können unterschiedliche Zeiten und Positionen haben. Im zweiten Bild rutschte die Einheit der Zielzeit „12,085 s“ auf eine eigene Zeile.

Nur das letzte Zeitfeld im gemeinsamen Replay richtet seine Schriftgröße jetzt nach dem Platz in der Taste. Die [Browserprüfung](../scripts/qa-account-duel.mjs) misst den Text der echten Zielzeit sowie den festen Grenzfall „12,085 s“ in einer unsichtbaren Kopie derselben Zeile. Beides muss einzeilig bleiben und in der mindestens 44 Pixel hohen Taste Platz haben. Die gemessenen Zeiten und ihre Rundung bleiben unverändert.

Der [Abbruchvergleich](review/v385-abort.webp) zeigt die Meldung vor und nach V385. Die [Chromium-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50117089425/job/154529090642) bestätigt beim simulierten eigenen Abbruch genau einen Schreibaufruf und den Erhalt des lokalen Belegs bis zur Bestätigung nach dem Neustart.

## V387 · Gerätezeit und Wiederanmeldung

- Reguläres 1v1 mit zwei simulierten Teilnehmern. Auf 100 m fehlt beim Gastgeber der Zeitdienst, beim Gegenüber steht die Antwort noch aus. Beide müssen „Gerätezeit · Start kann abweichen“ sehen. Auf 60 m muss der vor dem Bereitmelden wiederhergestellte Abgleich den Hinweis auf beiden Seiten vermeiden. Bei 320 Pixeln auch Lesbarkeit und Abbruchtaste kontrollieren. Die Anzeige folgt der Uhr, mit der der Countdown begonnen hat. Spätere Antworten dürfen den Start nicht nachträglich verlegen.
- Zwei Kopien einer synthetischen 951-Sitzung nach Ablauf öffnen. Bei erfolgreicher Erneuerung genau einen Tokenwechsel und Wiederverwendung beim zweiten Start prüfen, einschließlich 75-m-Archiv und aktuellem 60-m-Lauf. Bei Ablehnung müssen beide Starts ohne private Abfragen im Gastprofil bleiben. Tests nur am isolierten Adapter mit simuliertem Tresor. Der signierte Updateversuch auf dem Gerät bleibt erforderlich.

## V388 · 60 m auf dem bisherigen Server

Der reine Katalogabgleich vom 17.12. ergab für RUNNIT-BETA weiterhin das bisherige Distanzfeld der Ghost-Sitzungen (50, 75 und 100 m), die alte Rekordfunktion und keinen aktualisierten Sprintvertrag. Das 75-m-Archiv bleibt lesbar. Neue Trainingseinheiten über 60 m dürfen dort keinen Kontoeintrag anfordern. Bei 50 und 100 m bleibt die normale Kontowahl erhalten.

- Nur für dieses bekannte Ziel wird beim Build ein Kompatibilitätsschalter gesetzt. Keine Projekterkennung durch Schreibversuche oder Laufzeitabfragen. Ein neues Ziel benötigt die gesonderte Prüfung des Vertrags. Vor dem Abschalten des Schalters für RUNNIT-BETA das echte Upgrade, die Sichtbarkeit aus beiden Clientversionen und die Abnahme auf den Geräten nachweisen. Der Schalter ersetzt keine dieser Prüfungen.
- Regulärer 60-m-Solo-/Ghost-Lauf mit vollständiger Spur. Die Wiederholung bleibt im aktuellen Ergebnis zugänglich. Nur die eigene, für jeden neuen Lauf zurückgesetzte Checkbox erlaubt einen lokalen Bestghost. Die bisherige Kontoeinstellung darf keine lokale Zustimmung ersetzen. Ausschließlich relative Zeiten und Streckenwerte im bestehenden nutzergebundenen Speicher. Bei Unterbrechung, unvollständiger Spur oder Kontowechsel keine neue lokale Referenz.
- Keine 60-m-Einladung, Zusage, Teilnahme, Bereitschaft oder automatischer Start. Absagen und Wiederherstellung ausstehender Zielmeldungen erhalten. Die unveränderte App mit aktualisiertem Vertrag und der isolierte Street-Testclient behalten 50, 60 und 100 m.
- Browserprobe des regulären Bundles nur mit fiktiver URL und Testschlüssel. `RUNNIT_QA_951_CONTRACT=true node scripts/build-native-preview-web.mjs`, dann `node scripts/qa-legacy-sprint.mjs dist /tmp/legacy-screens` mit Playwright und Chromium wie im Workflow. Der Test blockiert externe Übertragungen und meldet jede unerwartete Anfrage. Menüs, Distanzwechsel, Start, GPS-Simulation, Replay bis zur Ziellinie und Wiederaufruf des lokalen Ghosts bei 320 und 390 Pixeln prüfen.

[Kontrolle der Startuhr aus V387](review/v387-clock.webp) · [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50124980225/job/154556807794). Die ersten beiden Aufnahmen zeigen die Gerätezeit bei fehlender und noch ausstehender Antwort. Die letzten beiden zeigen den wiederhergestellten Abgleich. Bei 320 × 568 und 390 × 844 bleiben Warnung, Countdown und beide Tasten sichtbar. Die Aufnahmen beider Browser wurden nacheinander gemacht. Sie messen keinen Zeitversatz zwischen Geräten.

## V389 · Lokales Training und Distanzwahl

- Bei der ersten 951-Probe nach dem Tippen war der neue Zustand noch nicht sichtbar. Die Probe wartet begrenzt auf genau die gewählte Taste mit `aria-pressed=true`. Kein zweites Tippen. Link, Hinweis und Checkbox danach unabhängig prüfen.
- Vor und nach einem freiwillig gespeicherten Trainingslauf Home mit 60 m öffnen. Nur beim aktuellen Konto dessen validierte Ghost-Zeit anzeigen. Die drei Startlampen und das Training bei 320 × 568 sowie 390 × 844 auf Überlappungen und Berührungsflächen prüfen. Bei 50 und 100 m und auf dem aktualisierten Vertrag bleibt die globale Rangliste.
- Beide Ansichten der Rangliste bei 60 m auf dem bisherigen Server ohne Rekordabfrage prüfen. Keine ersatzweise 50-m-Zeit unter einer 60-m-Überschrift. Die normale Sprintauswahl bleibt erreichbar. Die Historie zeigt weiterhin die originale Distanz.
- `RUNNIT_QA_951_CONTRACT=true node scripts/qa-account-map.mjs dist /tmp/legacy-screens` am isolierten Build prüft den gesperrten 60-m-Start, die bewusste Auswahl der beiden verfügbaren Distanzen und ein veraltetes Angebot in der Liste. Keine Einladung oder Teilnahme auslösen.

## V390 · Getrennte Distanzwahl im gemeinsamen Replay

Im vergrößerten 1v1- und Ghost-Replay die obere und die untere Bahn jeweils bei einem Viertel, der Hälfte und drei Vierteln antippen. Beide Athleten pausieren auf derselben Uhr. Die angewählte Bahn bestimmt den Zeitpunkt der ersten Überquerung. Eine Pause oder eine rückläufige GPS-Spur darf keinen späteren Durchgang auswählen. Der Beginn der Illustration verwendet dieselbe Startkurve in beiden Richtungen. Der normale Zeitregler bleibt für die exakte Auswahl späterer Zeitpunkte verfügbar. Die kompakte Ergebnisansicht verwendet weiterhin die eigene Distanz.

Mit der Tastatur auf jeder Bahn Ende und Pos1 prüfen. Auch nach dem späteren Zieleinlauf muss Ende beim schnelleren Läufer zu dessen eigener Zeit zurückkehren. Die linke Beschriftung mit der Flagge bleibt eine separate Zieltaste. Die Browserprobe testet beide Varianten bei 320 und 390 Pixeln. Eine interpolierte Position ist keine zusätzliche Messung.

### Sichtprüfung V389

[Chromium](https://github.com/Tokioace/Runnit/actions/runs/50128287841/job/154568386944) bestand den kompletten simulierten 60-m-Ablauf mit der zusätzlichen Wartebedingung. [390 Pixel](review/v389-training.webp) oben V386 mit allgemeinem Vertrag, unten V389 mit expliziter 951-Simulation. Die getesteten Zustände wechseln zwischen Startseite mit lokalem Ghost, leerem Ghost-Menü und Kartendialog. [320 Pixel](review/v389-small.webp) mit Speicherwahl und erneutem Aufruf. Der Ghost bleibt auf dem Gerät. Auf dem kleinen Bildschirm steht das „m“ der zweiten Home-Aktion allein in der letzten Zeile. Im nächsten Durchgang kürzen. Getrennte Kontoverträge und synthetische Laufdaten, keine echte GPS- oder Geräteabnahme.

## V391 · Kontowechsel und Duellwahl

Die reguläre Offline-Probe in `scripts/qa-account-login.mjs` erhält in Chromium einen eigenen Auftrag. Bei Web- und simuliertem iOS-Einstieg mit erfundener Sitzung den sechsstelligen E-Mail-Code mit Trennzeichen einfügen. Überlange Codes dürfen keine gekürzte Anfrage auslösen. Im Profil die abweichende Wiederholung des neuen Passworts abweisen, danach genau eine Änderung und die erneute Anmeldung mit neuem Passwort prüfen. Der Anbieter ist simuliert. Kein E-Mail-Versand, keine echten Kennwörter, keine Veröffentlichung der Kontoaufnahmen.

In der 951-Simulation bei 320 und 390 Pixeln die 60-m-Rangliste mit angemeldetem Konto öffnen. Direkte 1v1-Wahl für 50 m und 100 m prüfen, auf Home die Einheit am Zahlenwert halten. Keine automatische Änderung der 60-m-Wahl. Für die spätere Freigabe zählen die Daten beider Geräte, die serverseitige Speicherung, Wiederanmeldung und freiwillige Ranglistenfreigabe einschließlich Widerruf. Das bisherige Ziel scheitert noch an der serverseitigen Distanzprüfung.

## V392 · Zwei Clients und ein Ergebnis

[V390 im Browser mit zwei synthetischen Konten](review/v390-pair.webp). Links bei 5,25 s holt der Rivale auf. Mitte beim ersten Zieleinlauf um 9,02 s steht die eigene Bahn noch bei 45,4 m. Rechts bei 12,18 s ist der Rückstand in Sekunden angegeben. Die beiden Bahnen bleiben bei 320 × 568 bedienbar. Die einzeln gerundeten laufenden Distanzwerte können in der Differenz um 0,1 m von der separat gerundeten Führung abweichen. Die Rennzeit kommt aus den gespeicherten Millisekunden. Das Bild gehört zur Browserprobe. Es zeigt andere Läufe als die folgende SQL-Probe.

Die [SQL- und Clientprobe](fresh-database-rehearsal.md#v392--from-the-old-single-result-read-to-the-paired-replay) verwendet die beiden Ergebnisse desselben 60-m-Duells für Uhr, Einzelabfragen, Sammelabfrage, Replay-Freigaben und Auswertung mit den Originalmodulen von 951. Im Browser getrennt den E-Mail-Code, abweichende Passwortwiederholung und anschließende Anmeldung mit dem geänderten Passwort prüfen. Der [V391-Durchlauf](https://github.com/Tokioace/Runnit/actions/runs/50133284988/job/154586041214) bestand beide simulierten Wege. Kein echter E-Mail-Dienst und kein echter Schlüsselbund.

### Zieleinlauf während der Wiedergabe

[V391 in Chromium](https://github.com/Tokioace/Runnit/actions/runs/50133284988/job/154586041779) erreichte beim 60-m-Duell beide Zielabgaben. Beim Test der beiden Bahntasten erschien nach einer Betätigung im laufenden Replay innerhalb von neun Sekunden kein pausierter Zustand. Das Protokoll belegte weder Eingabetyp noch Ursache. Die wechselnden Texte und Symbole sollen während des ganzen Kontakts dasselbe Bedienelement treffen. Der Folgetest kontrolliert die Mitte der Schaltfläche, die Flagge und den Distanzwert. Druck, Loslassen und Klick müssen auf dem Button selbst eintreffen. Danach die exakte Millisekunde auf derselben Zeitachse und auf beiden Bahnen prüfen. Kein automatischer zweiter Versuch und kein längeres Zeitlimit.

[V392 in Chromium](https://github.com/Tokioace/Runnit/actions/runs/50136032248/job/154595692199) verlor den offenen Dialog beim Sprung auf die zweite Zielzeit bei 320 Pixeln. Das Protokoll am entfernten Element konnte Zeigerereignisse nicht mehr nachweisen. V393 bewahrt die Folge getrennt vom Dialog auf. Der Auslöser ist offen. Ab V393 prüft der Browser zuerst das 60-m-Duell. Beide Sitzungen müssen gleichzeitig die Doppelspur anzeigen. Die Vollbildgesten mit jeweils zwei 3D-Modellen laufen nacheinander auf derselben CI-Maschine. Beide Statusabfragen, Widerruf während der Wiedergabe, Unterbrechungen und Fristen bleiben aktiv. Bei erneutem Fehler auch Sichtbarkeit, Netz, Ergebnis, Vergleich und Freigabestatus aus der Simulation festhalten.

## V394 · Vorsprung im Vollbild

Auf [dem 320-Pixel-Bild vor der Änderung](review/v390-pair.webp) erbt der kleinere Vorsprung den engen Buchstabenabstand der großen Uhr. Eigene Laufweite für Name, Abstand und Einheit verwenden. Die längste Zeit beider Läufe bestimmt die Schriftgröße bis zum Ende. Beim Wechsel von 9,999 auf 10,000 Sekunden darf die Bahn nicht springen.

Bei 320 und 390 Pixeln je einen Zieleinlauf beider Bahnen aufrufen. Zusätzlich in einer unsichtbaren Kopie der echten Uhr 12,08 s mit 14,6 m Vorsprung, 12,085 s mit 1 ms Vorsprung und 120,085 s mit 110,081 s Vorsprung einsetzen. Beide Texte müssen einzeilig mit Abstand innerhalb des Felds bleiben. Die Zeitwerte der echten Wiedergabe nicht verändern. Den [Widerruf ohne erste Bestätigung](duel-replay.md#v394--widerruf-bei-ausbleibender-antwort) mit beiden Konten im selben Test prüfen.

[V393 im Browser](https://github.com/Tokioace/Runnit/actions/runs/50139969930/job/154609508833) bestand den 60-m-Test einschließlich der beiden Zielknöpfe, Verbindungsverlust, Wiederaufnahme und Widerruf. Die Simulation der bisherigen Schnittstellen zeigt bei 320 und 390 Pixeln zwei vollständig sichtbare Tasten für 50 und 100 m. Im Vergleich zu V389 bleibt der kurze 1v1-Link auf Home bei 320 Pixeln in einer Zeile. Die genaue Ursache der früheren Abbrüche ist offen.

## V395 · Wiederaufnahme des 60-m-Duells

[V394 in Chromium](https://github.com/Tokioace/Runnit/actions/runs/50142530634/job/154618396697) erreichte die beiden Vollbildprüfungen und die Wiederaufnahme. Beim Pausieren nach dem Überholen fehlte die erste Bahn. Der anschließende Widerruf wurde in diesem Browserlauf nicht erreicht. Die [SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50142530608/job/154618395931) einschließlich der zwölf Änderungen am Replay-Katalog bestand.

Die Farbmessung der Einzelwiedergabe las Shader-Werte noch bei jedem weiteren Bild aus. Ab V395 die Messung nach den nötigen Bildern beenden. Bei zwei Läufern beide Modelle und ihre Farben direkt an den aktiven Zeichenflächen prüfen. Bei Ausfällen nur den Zustand des künstlichen Vergleichs, Dokumentsichtbarkeit und Laufzeiten der letzten Anfragen erfassen. Keine Tokens, Benutzerkennungen, Positionsdaten oder Antwortinhalte. Ursache des Ausfalls weiter prüfen. Der Schutz der Anzeige bei Verlust einer Freigabe bleibt aktiv.

## V396

- Mit dem echten Supabase-SDK und lokalem Transport zwischen letzter Prüfung und Versand zu einem anderen Teilnehmer wechseln. Das Ziel-RPC muss die geprüfte Anmeldung behalten. Ein Sitzungswechsel bricht die Anfrage ab. Ein Tokenwechsel in derselben Sitzung bleibt möglich. Kein Token in der Zielzeit oder in späteren Anfragen anderer Konten.
- Auf derselben Origin 951 → Kandidat → 951 → Kandidat testen. Nur 60 m verwenden v2, ältere v1-60 erst nach validierter Kopie und exaktem Wiederlesen entfernen. Bei Schreibfehler oder belegtem Ziel bleibt v1 bestehen und kann beim Rückwechsel noch von 951 gelöscht werden. Als Gegenprobe eine synthetische v1-60 vor dem alten Start anlegen. 75 m und die zugehörige aktive ID erhalten. Die Browserbrücke simuliert die Keychain.
- Rangliste am 951-Server bei 320 und 390 CSS-Pixeln auch mit 125 % Schrift kontrollieren. 60 m erklären, 50 und 100 m erreichbar halten. Die Geräteprüfung bleibt separat.

## V397

[V396 im Browser](https://github.com/Tokioace/Runnit/actions/runs/50148981203/job/154641193577) bestand den Rückwechsel. Die 320er Aufnahme aus V395 zeigt einen großen Zwischenraum unter dem Distanzhinweis. V396 nennt dort den Serverstand. Bei 125 % Schrift sitzt das Tastenpaar untereinander auf 320 und nebeneinander auf 390, jeweils oberhalb der Navigation. Der Bildkontrast am Gesicht ist bei 320 und großer Schrift schwächer, die Erklärung bleibt gut lesbar. Das ist eine Chromium-Sichtung ohne iPhone-Abnahme.

- Im regulären Konto den SDK-Sitzungswechsel für neues Angebot, Absage, Beitritt, Ready und Abbruch wie beim Ziel wiederholen. Bei abgelöster Anmeldung darf kein weiterer Schreibvorgang beginnen. Beim Erstellen den letzten GPS-Punkt nach der Sitzungsprüfung nochmals kontrollieren.
- Im angemeldeten Chromium mit gleichbleibender Position und laufenden GPS-Proben ein 60-m-Angebot ohne Realtime-Ereignis bereitstellen. Die geöffnete Liste muss es per Nahsuche mit gültiger Sitzung und passendem Header finden. Die Auswahl darf keinen automatischen Beitritt auslösen. Als Außenstehender auch beim Rückzug keine Live-Meldung erhalten. Das Angebot muss beim nächsten bestätigten leeren Abruf verschwinden.
- Nur die sichtbare reguläre Liste mit aktuellem GPS und unterstütztem Server sucht bei Stille alle 15 Sekunden. Beim Wechsel von der Karte mindestens 6,5 Sekunden Abstand zum letzten Abruf halten. Offline, Hintergrund, Dialoge, aktives Rennen, Anmeldewechsel und laufende Anfragen prüfen. Keine zusätzlichen GPS-Anfragen. Sowohl den Nahsuchaufruf mit Koordinaten als auch die optionale Namensabfrage an die Anmeldung der Karte binden. Keine Koordinaten protokollieren. Reale Verzögerungen und Gerätekosten separat messen.

## V398

Die bisherige Hinweiskarte „Nur Solo und Ghost“ entfällt in der 60-m-Rangliste. Der Build für den gemeinsamen Server fragt beim Start einmal die Fähigkeit ab. Nur die richtige Antwort mit HTTP 200 erlaubt in diesem Dokument die Wettkampfstrecke. Bei fehlender Antwort nach zwei Sekunden bleibt der sichere Modus für das laufende Dokument bestehen. Über „Server erneut prüfen“ auf der Rangliste neu laden. Keine Freischaltung aus lokalem Speicher, URL-Parametern oder einem beliebigen leeren Ergebnis.

Im selben Browser und mit demselben Build einen fehlenden Endpunkt, einen Wiederholungsversuch, den bestätigten neuen Server und die Rückkehr zum alten Server prüfen. Die gewählte Distanz bleibt 60 m. Mit bestätigtem Server führen beide Duelllinks auch bei leerer Liste auf die 60-m-Karte. Separat beide Ready-Antworten verlieren. Sobald der Läufer in einer bestätigten Lobby Ready drückt, den Status über die bekannte ID nachlesen. Jeder Abruf dieser Lobby hat drei Sekunden Zeit, die bisherige periodische Prüfung bleibt bei vier Sekunden. Das Rennen darf erst nach einem gemeinsamen Startzeitstempel starten. Keine automatische Wiederholung der Schreibzugriffe.

## V399

Im regulären Build mit 951-Vertrag zuerst den Übergang von fehlender zu bestätigter Serverunterstützung und zurück durchlaufen. Die Aufnahmen unter `street-activation-review` stammen ausschließlich aus dem Browser mit synthetischen Antworten. Beide 60-m-Links müssen in Standardbreite und schmaler Ansicht erreichbar sein. Die gemischte Beta wird dabei weder kontaktiert noch verändert.

Beide Konten starten genau diese Version mit aktivierter Serverprüfung und prüfen die Kennung je einmal vor der Lobby und beim neuen Aufruf der Rangliste. Im Zweikontofall bleibt die Liste bis zum direkt nachgelesenen Start unerreichbar. Vor Freigabe der zweiten Zeit auf den tatsächlichen zweiten Zielaufruf warten. Geht eine Statusabfrage noch mit `matched` aus und die zweite Zeit trifft vor der Antwort auf die Ergebnisabfrage ein, darf der Test diese Antwort nicht blockieren. Erst nach dem eigenen `completed` der Zielansicht die Ergebnisse kurz zurückhalten, den Ladezustand ohne vorzeitige Platzierung, Replay-Fokus und Zeit prüfen und dann beide Zeiten vergleichen. Die Fehlerausgabe enthält Status und Zähler ohne Kontokennung oder Position.

In der isolierten Neuinstallation vor der ersten Zielzeit das Duell sperren, Teilnahme, Profil, Sitzung, aktuelle Zeit und bei 60 m die Clientversion prüfen. Ein erneuter Aufruf für eine schon gespeicherte Zeit liefert trotz Versionswechsel den ursprünglichen Beleg. Der Nachweis auf dem gemeinsamen Server bleibt offen.

## V400

Nach Start ohne bestätigten 60-m-Vertrag über Home, Rennmenü und Rekorde die Serverprüfung mit derselben Distanz erreichen. Keine alternative Distanz vorwählen und keine Aufgabe eines gemeinsamen Laufs vorschlagen. Keine private Einladung, GPS-Auswahl oder lokale Zielzeit beim Prüfen überschreiben. Im Kartenlauf dasselbe offene Angebot zunächst ohne Beitrittsrecht laden, dann im selben Build mit bestätigtem Vertrag erneut aufrufen. Bei 320 und 390 Pixeln auf die aktive 60-m-Auswahl, funktionierende Trefferflächen für Erstellen und Beitreten und ausbleibende unbeabsichtigte Schreibzugriffe prüfen. Die Konfiguration des echten Servers bleibt gesondert nachzuweisen.

## V401

Zwei individuelle Team-Looks mit unterschiedlicher Brille, Haut, Haaren und Kleidung über die ausdrückliche Freigabe austauschen. Pro Kamera dieselben Shaderwerte für dieselbe Figur in kleiner Ansicht und Vollbild verlangen. Der Spurwechsel darf weder die Identität noch die Farben tauschen. Auch zwei identische Profile zulassen. Bei fehlendem Look die Kennzeichnung der Silhouette prüfen. Für den Ghost dieselbe Profilfigur und identische Brille auf beiden Bahnen prüfen. Bei reduzierter Bewegung bleibt das Profil erhalten, während die zusätzliche Startanimation entfällt. Startzeiten, Abstände und Zielwertung bleiben von den grafischen Einstellungen unabhängig. Bei Offline-Wechsel, Kontowechsel oder Widerruf die fremde Figur zusammen mit der Spur ausblenden.

## V402

Bei zwei getrennten Konten vor dem 60-m-Lauf im echten Creator speichern. Für die Einzelansicht zuerst ein abweichendes modulares Outfit laden. Dessen Ergebnis darf das frühere Porträt nicht anzeigen. Danach zum gespeicherten Team-Look zurückkehren. Das Brustbild im eigenen Zielbild muss exakt der lokalen Aufnahme entsprechen. Im gemeinsamen Replay bei beiden Teilnehmern die beiden Laufbahnen mit dem jeweiligen Profil vergleichen. Nach dem Widerruf ohne erneutes Speichern die ursprüngliche Ganzkörperansicht öffnen. Der Bildcache bleibt lokal. Kein Bild gelangt in eine Freigabe oder auf eine geteilte Karte.

Für das Training Solo und Ghost auf 320 und 390 Pixeln prüfen. Auf ausreichenden Platz zwischen Visier, Zeit und Jubelknopf achten. Bei ausbleibendem WebGL oder fehlenden Ressourcen ist eine vereinfachte Laufdarstellung möglich. Der 60-m-Test mit isoliertem Server ersetzt keine Freigabe auf dem echten Projekt.

## V403

Beide WebGL-Kontexte nach dem Zeichnen der Paardarstellung ohne blockierende Wartezeit prüfen. Wenn eine Bahn noch rechnet, beide auf dem letzten gemeinsamen Bild halten. Spätestens nach 150 ms einen neuen Versuch mit der aktuellen Rennzeit machen. Die Ausnahmen für Start, Tempowechsel und Ziel erhalten. Im 320-Pixel-Test den Pauseknopf nach dem Überholen im Browser direkt beim ersten passenden Zeitstand auslösen. Den tatsächlichen Vorsprung nach kontinuierlicher Wiedergabe prüfen. Keine Änderung an den acht Sekunden für eine Freigabeprüfung oder am Ablauf der Einwilligung.

Im Gast-Tutorial bei „Ranglisten“ die öffentliche 60-m-Antwort im Hintergrund abwarten, bevor die nächste Seite öffnet. Unerwartete Anfragen weiterhin ablehnen. Für die Fehlersuche nur feste Kategorien protokollieren, keine URLs mit Parametern, Inhalte oder Zugangsdaten.

## V404

- Die offene 60-m-Rangliste darf nach Verbindungsrückkehr, erneuter Sichtbarkeit oder bewusstem Tippen den Versionsmarker erneut lesen. Offline keine Anfrage, bei laufender Prüfung keine doppelte, bei Navigation keine späte Umschaltung. Nur HTTP 200 ohne Fehler und der exakte Marker schalten um. Kein Neustart, kein dauerhafter Schalter und kein Verlust des lokalen Ghosts.
- Beim 60-m-Duell das erste lokale Schreiben und die erste Serverantwort ausfallen lassen. Die unbestätigte Zeit bleibt sichtbar. „Lokal erneut sichern“ muss denselben Datensatz wiederherstellen und darf keinen weiteren Versand auslösen. Abweichende offene Zeiten erhalten. Die [Geräteprobe](duel-two-device-recovery-matrix.md) bleibt erforderlich.
- Nach Grafikverlust für beide modularen Profile die Farbe von Glas und Bügel mit dem Creator abgleichen. Das Ersatzbild bleibt eine Vektorgrafik. Für Teammodelle bleibt das Originalglas erhalten.
- Feldberichte mit unbekannten Feldern in Geschwindigkeits- oder Beschleunigungsintervallen zurückweisen. Zwei ansonsten identische Berichte mit und ohne optionale Nachweise reichen nicht als zwei unabhängige Aufzeichnungen. Dies ändert keine Messung.

Lokal sind nach Eingrenzen des Testausschnitts für den Rennabbruch 2.638 Fälle aus 411 Dateien bestanden. Beide Builds, TypeScript, 67 iOS-Projektprüfungen, zehn API-Fälle im Prozess und 52 Python-Fälle liefen erfolgreich. Die API-Prüfung im Prozess deckt den HTTP-Transport nicht ab.

## V405

[Chromium V404](https://github.com/Tokioace/Runnit/actions/runs/50168601505) erreichte die Offline- und Ladebilder. Beim Freigeben der verzögerten Versionsantwort behandelten zwei Playwright-Routen dieselbe Anfrage. Der vorhandene Handler wartet jetzt erst nach Prüfung von Konto, URL, Methode und Inhalt. Alle Aufrufzähler, das Zeitlimit und die Anforderungen an Freischaltung und Neustart bleiben erhalten. Keine Änderung am App-Code.

## V406

- V405 zeigte in Chrome ein fremdes Zielfoto während der ungeklärten Speicherung. Der endgültige Vergleich beider Teamprofile war korrekt. Bei der erneuten Probe die ausstehende 60-m-Zeit mit absichtlich unpassendem Porträt bei 320 und 390 Pixeln prüfen.
- Die beiden modularen Figuren zuerst in der ungespeicherten Vorschau aufnehmen. Dadurch bleibt das gespeicherte Teamporträt für den anschließenden Vergleich erhalten. Capri und Cargo im geladenen 3D-Puffer auf **beiden** Beinen prüfen. Das untere Muster, die Schuhe und den Kopf in der kleinen und großen Ansicht vergleichen. Bei Grafikverlust denselben Streckenpunkt wie zuvor anwählen.
- Für je zwei Modelle, drei Körperformen und acht Schnitte im Netztest die Knieübergänge und gültige Dreiecksindizes verlangen. Die unabhängige Prüfung fand einen seitlichen Überstand am Capri-Saum. Ein Regressionstest vergleicht die 16 Punkte beider Seiten mit dem versetzten Rand der Wade.

Der lokale Stand einschließlich Saumkorrektur besteht 2.640 Tests in 411 Dateien, beide Web-Builds und die Typprüfung, 67 iOS-Projektprüfungen, zehn API-Fälle im Prozess und 52 Python-Tests. Es fehlen physische iPhones und der 60-m-Nachweis auf dem umgestellten Beta-Server. Bei der erneuten Katalogabfrage am 17.12.2026 waren dort weder die Versionsfunktion noch die Funktion für geteilte Replays vorhanden.

## V408

Für das modulare Profil den Lauf mit dem originalen Creator vergleichen. Je ein Konto mit Court Jersey bzw. Speed Suit speichern. Den sichtbaren 3D-Draw mit Geometrie, Indexdaten und allen vier Materialkacheln prüfen. Start und 30 m, reduzierte Bewegung, 320 und 390 Pixel sowie Unterbrechung und Wiederherstellung von WebGL beachten. Während der Unterbrechung bleiben Position und Zeit erkennbar. Die private zweite Spur bekommt nur einen Positionspunkt. Ein Ghost gehört zum eigenen Profil.

Unter /demo das Profil während der Pause über ein zweites Fenster wechseln und zurückwechseln. Die Uhr bleibt stehen. Bei fehlender Teamdatei ist eine Aufnahme desselben Modells nur mit vollständiger Übereinstimmung des Looks zulässig. Ohne passenden Frame bleibt der Positionspunkt. Die Darstellung im Creator bei einer unterbrochenen Anfrage, fehlendem Kopf und verlorenem Grafikkontext prüfen. Keine automatisch gespeicherten Ersatzbilder.

Der CPU-Vergleich prüft Vertex- und Indexdaten vor der Bewegung. Die Kontaktproben berücksichtigen Schuhe und die Stofftiefe an den Knien. Keine dieser Prüfungen ersetzt die visuelle Abnahme oder die Probe auf physischen Geräten.

## V409

[Browser V408](https://github.com/Tokioace/Runnit/actions/runs/50174910148) hat die beiden modularen 60-m-Profile im Creator, bei 30 m sowie nach Wiederherstellung der Grafik verglichen. In den Bildern sind Haare, Visier, Schuhe, Court Jersey und Speed Suit zu erkennen. Die hinteren Ellenbogen wirken in der Seitenansicht kantig. Das Einzelbild belegt keine durchgehend natürliche Bewegung. Deshalb die Startposition zusätzlich aufnehmen. Die Zeit bleibt eine synthetische Testuhr.

In der laufenden Stadionvorschau nach dem Wechsel von Zak zu Zoe ein individuelles Outfit auswählen und auf unveränderte Pausenzeit prüfen. Die WebGL-Oberfläche muss die vollständige modulare Figur zeichnen. Die Kamera darf auch bei fehlenden Materialien keinen alten Körper verwenden. Die Modellprüfung kontrolliert zusätzlich, dass die Geometrie der Umgebung keinen eigenen Figurenbereich mehr enthält.

Im Profil ohne gespeichertes Vorschaubild zwei individuelle Outfits nacheinander öffnen. Den sichtbaren Bildinhalt und den unveränderten lokalen Speicher prüfen. Ein fehlendes Bild darf im Speicher des geöffneten Fensters neu gerendert werden. Speichern bleibt eine ausdrückliche Aktion. Bei Lesefehlern oder ungültigen Feldern weder den Standardläufer einblenden noch stellvertretend freigeben. Ein neu eingerichtetes Profil ohne Datensatz behält die ursprüngliche Startauswahl.

V408 bestand alle sechs ausgeführten Workflows. Die acht Hinweise aus der statischen Analyse betrafen die Exportreihenfolge in teamStride und die doppelte Bedingung in RacePreview. V409 ordnet die Exporte nach den Deklarationen an und entfernt die redundante Verzweigung. Lokal 2.650 Tests in 413 Dateien, 67 iOS-Projektprüfungen, zehn paketierte API-Tests und 52 Python-Prüfungen bestanden. Nach dem Verschieben der Exporte nochmals 51 gezielte Tests bestanden. Die GitHub-Prüfung muss den neuen Commit bestätigen.

## V410

V408 und V409 erlaubten den alten Körper für angepasste Outfits. Ein Vergleich allein zwischen zwei Bildschirmen konnte diesen Fehler übersehen. Für beide Profile jetzt zusätzlich die tatsächlichen Vertex- und Indexdaten sowie die beim Zeichnen aktiven Parameter gegen die RCB2-Dateien und die Profilauswahl prüfen. Im Creator, im kleinen Replay, bei Start und 30 m sowie nach WebGL-Verlust auf Körper, Haare, Visier, Trikot und Schuhe achten. Bei Ausfall nur eine Positionsmarke anzeigen.

Lokal bestanden 2.661 Tests in 416 Dateien, 67 iOS-Projektprüfungen, 52 Python-Tests, zehn paketierte API-Tests, Typprüfung sowie beide Web-Builds. Die 1.008 Kombinationen in `profileBody.test.mjs` prüfen die Modellwahl beim Wiederherstellen. Sichtproben mit Mesa GLES3 für beide Figuren und die 24 Bekleidungsoptionen ergänzen den Test. Die Geräteabnahme auf iPhones und der TestFlight-Upload stehen aus.

## V411

Beide Creator-Aufnahmen aus [V410](https://github.com/Tokioace/Runnit/actions/runs/50179445635) zeigten die neuen Körper. Die 60-m-Probe stoppte beim Gast in der Lobby an der Zahl fehlgeschlagener Zeitabfragen. Das Replay war noch nicht geprüft. Vor der Navigation nun auf die sichtbaren 3D-Katalogbilder warten und die Abfragezahlen bei einem Fehler ausgeben. Die Anforderungen an Warnung und Zeitsynchronisation bleiben bestehen. Die Stadionprobe wählt die erwarteten High-Tops ausdrücklich.

## V413

Im regulären Einstieg die Wiederherstellung aus dem Seiten-Cache mit zwei synthetischen Kontozuständen prüfen. Die Probe im 951-Upgrade hält die Antwort von `RunnitSessionVault` an. Beim Wechsel in den Cache deckt die App den Inhalt ab. Bei der Rückkehr bleibt ein modaler Hinweis bis zur Klärung sichtbar. Escape darf ihn nicht schließen. Bei identischer Anmeldung soll dieselbe Profilansicht bestehen bleiben. Fehlt die Sitzung ohne vorheriges Abmeldeereignis, müssen privates Profil, Archivzeiten und Name verschwinden. Der zweite simulierte Speichereintrag muss unverändert bleiben.

Die Browserprobe löst die beiden Seitenereignisse ausdrücklich aus. Eine tatsächliche Wiederherstellung durch Safari oder WKWebView samt echter Keychain muss weiterhin auf dem Gerät geprüft werden. Dasselbe gilt für den Wechsel zu einem anderen Konto und die Rückkehr aus einer gesperrten Bildschirmanzeige. Nur synthetische Belege archivieren.

## V414

In [V413](https://github.com/Tokioace/Runnit/actions/runs/50183818688) stoppte die Browserprobe vor der Sitzungsprüfung. Beim 60-m-Gast kamen zwei von drei fehlgeschlagenen Zeitabfragen am synthetischen Dienst an. Die Ursache ist damit nicht bewiesen. Lobby und Countdown verwenden jetzt nur passende fertige Porträts. Fehlen sie, erscheint dort das RUNNIT-Zeichen. Die App startet dafür in diesen zeitkritischen Ansichten keine neue 3D-Aufnahme. Der Test beobachtet die Übertragung der Körperdaten an unsichtbare Zeichenflächen. Die Anforderungen an die drei Zeitabfragen, die Warnung und die Wiederaufnahme bleiben unverändert.

Eine verspätete positive Anmeldemeldung darf die Verdeckung bei der Rückkehr nicht aufheben. Der Client liest nach Ende des laufenden SDK-Aufrufs ein weiteres Mal innerhalb derselben Frist. Erneute Änderungen während der zweiten Abfrage führen zur Wiederholungsansicht. Eine Abmeldung gewinnt sofort. Der Test berücksichtigt auch die Ortssuche, deren Dialog außerhalb der React-Wurzel liegen kann.

## V415

Nach einer verpassten Abmeldung leitet die App auf die Startseite weiter. Im neuen Browserfenster ohne vorherige Streckenwahl lädt die Gastansicht die öffentliche Top 3 über 100 m. Die Offline-Probe erwartet diese einzelne Anfrage nach Entfernung des synthetischen Sitzungsschlüssels und wartet auf die fertige leere Liste. Alter Zugang, zusätzliche Argumente, private Lesezugriffe und Wiederholungen müssen fehlschlagen. Das Kontoprofil und die Zeiten müssen schon bei der Freigabe der Oberfläche verschwunden sein. Keine tatsächliche Abmeldung oder Netzwerkverbindung.

## V416

Nach einer Abmeldung oder Rückkehr aus dem Seiten-Cache kann noch eine positive Meldung der vorigen Sitzung eintreffen. Der Zugang wird dann mit einer neuen SDK-Abfrage geprüft, auch wenn der Hinweis bereits verschwunden ist. Abmeldung und erneuter Seitenwechsel verwerfen geplante und laufende Prüfungen. Die Abfrage wartet nicht innerhalb der Supabase-Benachrichtigung auf das SDK. Überlappende Meldungen bleiben an dieselbe Frist gebunden.

Die Regression mit echtem Supabase-JavaScript-SDK und lokaler Testantwort entfernt die erste Sitzung während der Pause. Eine verspätete Aktualisierung darf weder den leeren Zustand noch die anschließende Passwortanmeldung des zweiten Kontos überschreiben. Nur der simulierte Passwortaufruf darf den Testtransport erreichen. Keine echten Zugangsdaten, keine Freigabe für Geräte.

Der [V415-Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50186333667) bestätigte den anonymen Abruf nach der Abmeldung und die Rückkehr zum eigenen Profil. Beim Austausch der lokalen Ghost-Spur blieb der Auslöser während des Sitzungsdialogs ohne Fokus. Die App merkt sich jetzt das Ziel bis zum Ende der Prüfung. Nur ein noch verbundener Knopf derselben Anmeldung darf den Fokus zurückbekommen. Die bestehende Prüfung im 60-m-Menü bleibt unverändert.

## V418

Im 60-m-Kontentest mit beiden Profilen aus dem laufenden Start in Zeitlupe auf 30 m springen. Die Anzeige muss dort pausieren, die korrekte Zwischenzeit und wieder 1× zeigen. Die zweite Person prüft zusätzlich den Sprung zum Start und die Zielzeitlupe. Das Klicklimit bleibt unverändert.

Für jede aktive WebGL-Bahn den Abschluss des vorherigen Bildes ohne Wartezeit abfragen. Die Uhr läuft weiter, Zwischenbilder dürfen entfallen. GO, das Ende der ersten 1,5 s, das Ziel und manuelle Sprünge bleiben unmittelbar. Spätestens nach 150 ms wieder zeichnen. Beim Schließen oder Verlust des Kontexts die zugehörige Synchronisation freigeben. Auf beiden iPhones beim Sprung, Pausieren und Wiederöffnen prüfen, dass das Profil und die Zeit erhalten bleiben.

## V419

1. Gespeicherten Look ohne gültige Bilder auf Home oder im Profil darstellen. Das dort bereits gerenderte Porträt darf in Lobby, Countdown und Ergebnis erscheinen. Der flüchtige Speicher hält höchstens ein Bild für dieselbe Sitzung und alle zwölf Profilmerkmale. Weder in der Messvorbereitung noch beim Countdown eine Aufnahme anfordern. Bei direktem Einstieg ohne passendes Bild bleibt die neutrale Ansicht.
2. Profil ändern, Konto wechseln, Sitzung abbrechen und Seite über den Cache verlassen. Bei jedem Übergang das Bild verwerfen und verspätete Rückgaben ignorieren. Nach der Rückkehr nur neue passende Aufnahmen akzeptieren. Keine Vorschauen aus dem Creator übernehmen und keinen Datensatz schreiben.
3. Das große 60-m-Einzelreplay bei 30 m anhalten und WebGL gezielt unterbrechen. Die Zeitspur zeigt den Ausfall und nur den Zeiger auf der Zeitleiste. Beim zweiten Versuch die Startposition pausieren, WebGL verlieren, ohne Vorlauf bei 0 starten und den Kontext wiederherstellen. Der Hinweis verschwindet mit der Rückkehr des Profilmodells. Zwischenzeiten und gespeicherter Look bleiben unverändert. Die zwei Vergleichsbahnen bleiben separat gekennzeichnet.

Im [V418-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50189473549) erreichte der Browser die 30-m-Taste erneut nicht rechtzeitig. Im zweiten Durchgang betraf das den anderen Teilnehmer. Der Test kontrolliert jetzt die freie Tastenmitte und schickt den Mausklick an genau diese Stelle. Ein Listener verlangt ein echtes Browserereignis bei laufender Wiedergabe. Die 9-s-Grenze, exakte Zwischenzeit, Pause und Rückkehr zu 1× bleiben Pflicht.

## V421

Beide individuellen 60-m-Profile haben im [V420-Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50191382535) die Prüfung am Start, bei 30 m und nach Ausfall der Grafik erreicht und die Einzelprüfung bestanden. Beim ersten gemeinsamen Zielsprung bei 320 Pixel Breite registrierte die App Touch-Beginn, Touch-Ende und Klick und war danach pausiert. Der Test erreichte vor Ablauf des Zeitlimits die Prüfung der exakten Endzeit nicht.

Für Ghost und Duell die Zielbeschriftung jeder Bahn bei laufender Uhr mit echter Berührung oder Maus an der gemessenen und vorab geprüften Bildschirmposition auslösen. Alle drei Ereignisse müssen während der Wiedergabe am richtigen Knopf ankommen. Das Aktionslimit von neun Sekunden bleibt bestehen. Auf die exakte Zielzeit, den Zustand der anderen Bahn und die stabile Pause nach zwei weiteren Bildern prüfen.

## V422

Wenn WebGL das vorherige Bild noch zeichnet, kann die Uhr bereits weitergelaufen sein. Bei manueller Pause genau wie beim Verlassen der Seite die Uhr anhalten, den ausstehenden Stand anzeigen und noch wartende Rückrufe aus dem alten Lauf verwerfen. Der nächste Start muss vom selben Zeitpunkt ausgehen.

Die unabhängige Prüfung fand einen Sonderfall beim Tempowechsel. Im synthetischen Test stehen 1.640 ms im Bild und 1.810 ms auf der Uhr. Sofort von 2× auf 0,5× schalten und vor dem nächsten Bild pausieren. Beide Bahnen müssen bei 1.810 ms stehen. Außerdem nach der Pause eine Zwischenzeit antippen und den bereits eingeplanten alten Rückruf ausführen. Er darf die gewählte Zeit nicht überschreiben. Die Zeitangaben sind Testwerte.

Im gebauten Webclient unter `/city/runner` Zoe wählen, speichern und im selben Tab über das Profil „Meine Rennen“ aufrufen. In den 60-m-Einträgen für 1v1 und den benannten Ghost gehören die eigenen Daten zu Zoe und die zweite Spur zu JonasM. Das Zielporträt und beide Bahnen bei 30 m mit doppelter Pixeldichte aufnehmen. Jeder der vier fiktiven 1v1-Einträge und der eine Ghost besitzt eigene, von Hand gesetzte Zwischenpunkte. Der normale persönliche Ghost trägt weiterhin das eigene Outfit. Bei einer fremden Spur ohne freigegebenen Look bleibt es beim Positionshinweis. Aus einer echten Zielzeit allein entsteht keine zweite Spur.

Der reguläre Verlauf zeigt bei aktiven Distanzen das private Porträt über den gemessenen Werten. Historische 75 m bleiben im Archiv. Öffentliche Routenkarten dürfen die lokale Kleidung des Streckenrekordhalters auch bei unvollständigem Kartenpfad nicht abfragen. Geteilte Karten enthalten weiterhin kein privates Profilbild.

Der [V421-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50192607818) bestand die Prüfung beider 60-m-Profile, der beiden Zielzeiten, des Überholens, des Ghost-Fokus und der Kontotrennung. Nach der Kartenprüfung endete das Gesamtzeitlimit von 18 Minuten. Das Zeitfenster für den gesamten öffentlichen Linux-Job beträgt jetzt 26 Minuten. Die Einzelprüfungen bleiben bestehen.

## V423

Im isolierten Webclient einen persönlichen Ghost gegen die beim Countdown geladene Referenz laufen lassen. Bei einer neuen Bestzeit muss das Replay noch bis zum alten Zieleinlauf reichen. Beide Bahnen gehören zum aktuellen Profil. Eine Einladung aus der Community, eine andere Sitzung oder ein historischer Lauf ohne eigene Vergleichsspur darf keinen solchen lokalen Gegner erzeugen.

Nach `npm run build:street` läuft `node scripts/qa-personal-ghost.mjs` mit Chromium und Playwright auf der Loopback-Adresse. Zwei synthetische Konten, temporäre SQLite-Datenbank im Arbeitsspeicher, simulierte Positionsmeldungen. Beim 30-m-Sprung und bei den Zielen die Reihenfolge beider Läufer prüfen. Für die private Web-Historie nur die Laufkennung, den Modus, die Distanz, die Zeit und die Paare aus Millisekunden und Metern anhängen. Der Test kontrolliert die tatsächlichen Anfragen. Als Aufnahme nur das Replay der Testkonten behalten.

## V424

Im regulären Browserlauf von `qa-account-login.mjs` als Gast Zoe auswählen und speichern. Neu laden, über das Profil die weiteren Einstellungen öffnen. Körper und Porträt müssen mit den eigenen gespeicherten Bildern übereinstimmen. Fehlt die Aufnahme des unveränderten Team-Looks, sind ausschließlich die zugehörigen Zoe-Standbilder gültig. Den gleichen Ablauf mit abgeschaltetem WebGL im simulierten nativen Einstieg prüfen. Die App muss oben öffnen, der Anmeldelink im Identitätsbereich mindestens 44 Pixel hoch sein. Im Bereich Style zum Creator gelangen, ohne zur Anmeldung aufgefordert zu werden.

Nach Anmeldung mit dem synthetischen Einmalcode hat das Testkonto noch keinen gespeicherten Look. In den Kontoeinstellungen müssen beide Bilder zum anfänglichen Zak dieses Kontos gehören. Die private Profilbildauswahl bleibt im Dialog erhalten und verändert den Runner nicht. Nur die acht Gastaufnahmen vor der Anmeldung für die Sichtprüfung exportieren. Keine Anmelde- oder Kontodialoge in diesem Bildpaket.

Der [V423-Vergleich](https://github.com/Tokioace/Runnit/actions/runs/50212945270/job/154861661120) zeigte im Webclient beide eigenen 60-m-Bahnen mit demselben Profil. Im synthetischen Replay erreichte der aktuelle Lauf bei 4,35 s die 30-m-Marke. Die persönliche Vergleichsspur lag zu diesem Zeitpunkt bei 23,5 m. Diese Werte stammen aus der Testspur und belegen keine GPS-Genauigkeit.

Im kleinen und im großen Replay mit zwei Bahnen beide Namen antippen. Die gemeinsame Uhr muss bei der jeweiligen Zielzeit stehen, auch bei nur einer Millisekunde Abstand. Im Test mit neuem persönlichem Rekord das Vollbild am späteren Ghost-Ziel schließen. Der eigene Distanzregler steht bereits am Anschlag. Die Ende-Taste muss trotzdem auf die frühere eigene Zielzeit zurückspringen. Pos1 muss beide Bahnen auf den Start setzen. In der kompakten 1v1-Ansicht beide Zielflächen nach dem Schließen des Vollbilds auf mindestens 44 × 44 Pixel prüfen.

## V425

Der [V424-Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50215467611/job/154870008692) zeigte Zoe nach dem Speichern im Gastprofil. Beim Kontowechsel erschienen Körper und Porträt von Zak. Im kleinen Replay ließ sich nach dem späteren Zieleinlauf die eigene frühere Zielzeit anwählen. In der 320 × 568 großen Gastansicht war der Creator im Bereich Style teilweise verdeckt. Alle sechs Felder neben der Figur zeigten leere Messwerte.

Im regulären Browser und im simulierten nativen Einstieg vor der Anmeldung das Gastprofil nach dem Neuladen öffnen. Die sechs Felder aus derselben Quelle wie das Modell lesen. Für den im Test gewählten Team-Look von Zoe sind das High Braids, Team Shirt, Sprint, Visier, Athletisch und Race Split. Beim Öffnen des Kontos müssen die bisherigen Laufwerte statt der Gastangaben erscheinen. Im Gastprofil auf 320 × 568, 390 × 844, 440 × 956, 844 × 390 und 667 × 375 die gesamte Creator-Schaltfläche oberhalb der Navigation prüfen. Unteren Rand durch einen Treffertest absichern. Bei größerer Schrift weiterhin Scrollen erlauben.

Der [Vercel-Stand V424](https://runnit-street-rivals-preview-k4wted7fx-tokioaces-projects.vercel.app/city/runner) ist eine geschützte Testumgebung mit fiktiven Daten. Für den Vergleich im gleichen Tab bleiben, den Look speichern und über Profil und Meine Rennen die beiden 60-m-Einträge wählen. Die Routen für Creator, Profil und Verlauf lieferten dieselbe geprüfte JavaScript-Datei. Die elf Quelldateien der Bereitstellung stimmen mit den hochgeladenen Prüfsummen überein. Die Kontoprüfung und der reale iOS-Einstieg laufen separat.

## V426

Der [erste V425-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50217966969/job/154878284342) registrierte den Fingertipp im 60-m-Duell. Anschließend war die Gegenspur nach einer fehlgeschlagenen Freigabeprüfung ausgeblendet. Die Browserdiagnose enthielt nur einen früheren Anmeldeabruf. Die Ursache ist offen. Während der Vollbildprüfung verfolgt das Testskript jetzt bis zu acht Anmelde- und Freigabeabrufe, auch noch ausstehende. Nur Typ, Zustand, HTTP-Status und relative Zeiten im Fehlerfall ausgeben. Keine Pfade, Schlüssel, Spuren oder Look-Daten.

Im synthetischen 1v1 nach beiden Vollbildprüfungen genau einen Statusabruf des Hosts mit HTTP 502 beantworten. Der Dialog und die fremde Bahn müssen verschwinden. Den Fokus auf der Vergleichsschaltfläche, den eigenen Lauf bis zur ursprünglichen Zielzeit, die Widerrufsmöglichkeit und den ununterbrochenen Vergleich beim zweiten Konto prüfen. Über „Erneut prüfen“ erst den Status und dann beide Spuren mit Look abrufen. Keine zweite Übermittlung der eigenen Spur. Beide Profilmodelle samt Farbwerten im kompakten WebGL-Bild prüfen. Danach wie bisher Offline-Wechsel, Seiten-Cache, ausstehenden und bestätigten Widerruf testen. Dieser Fehler wird gezielt erzeugt und erklärt den früheren Ausfall nicht.

Die Ergebnisabfrage läuft alle drei Sekunden bei sichtbarer Seite weiter. Erst im letzten Anzeigeschritt dürfen zwei identische Zeilenlisten dasselbe Objekt behalten. Zugangsentzug, geänderte Felder, eine weitere Zielzeit und korrigierte Belege müssen die Anzeige weiterhin ersetzen.

## V427

Beim zweiten, ungeplanten Ausfall im V426-Vergleich meldete Chromium für Anmeldung und Freigabe jeweils HTTP 200. Die Abrufe begannen 5.976 ms nacheinander. Das belegt weder eine rechtzeitige Verarbeitung in JavaScript noch die Ursache des Fehlers. Die Prüfung bleibt auf acht Sekunden begrenzt. Bei fehlender Bestätigung die Gegenbahn weiterhin sofort entfernen.

Bisher entfiel die Abfrage der GPU bei jedem Abstand ab 150 ms. V427 prüft ausstehende Arbeit auch bei verspäteten Bildern und beim ersten Takt. Bei wiederholt ausstehender Verarbeitung die Abstände der erzwungenen Zeichenversuche von 150 auf 300, 600 und höchstens 1.200 ms erhöhen. Sobald der Treiber fertig ist, zum normalen Takt zurückkehren. Nach einem verspäteten, inzwischen abgeschlossenen Zeichenauftrag einen Bildwechsel für Bedienung und Netzwerkverarbeitung lassen. Beide Bahnen bleiben auf derselben laufenden Uhr. Startsignal, Ende der Startzeitlupe, Ziel, Pause und direkte Sprünge haben Vorrang. Die längeren Abstände ersetzen bei anhaltender Überlast die feste Wiederholung aus V403 und V418.

## V430

Im bestätigten 1v1-Ergebnis mit 50, 60 oder 100 m ein zur aktuellen Anmeldung gehörendes Profil verwenden. Liegt für die eigene Kopfkachel kein passendes Bild vor, genügt ein Porträt mit 160 × 160 Pixeln. Der Renderer zeichnet es bei doppelter Auflösung. Oben im Stadion steht das Porträt, unten zeigt die Kachel einen engeren Ausschnitt. Der Abruf erzeugt kein zusätzliches Ganzkörperbild und ändert den lokalen Bildspeicher nicht. Bei fehlender Freigabe des Gegners bleibt sein Kürzel sichtbar.

Im regulären 60-m-Test für beide Konten zuerst das Team-Outfit mit Bild speichern. Dann ohne neues Bild zu Court Jersey beziehungsweise Speed Suit wechseln. Beim Start darf kein nachträglicher Porträtaufbau beginnen. Bei vollständigem Ergebnis Titel und Zeit im selben DOM-Zustand lesen. Auf beide eigenen Bilder warten. Ihre Quellen müssen miteinander übereinstimmen und sich vom alten Porträt unterscheiden. Den einzelnen Zeichenaufruf mit 320 × 320 Pixeln, Geometrie und Material mit dem Creator vergleichen. Die Bilder `duel-inline-finish-zoe.webp` und `duel-inline-finish-zak.webp` im Artefakt `street-runners-review` prüfen. Nach dem Einzelreplay den gespeicherten Team-Look wieder auswählen und seine unveränderten Bilder im freigegebenen gemeinsamen Replay und im Profil prüfen.

Die frühere Zeitüberschreitung beim Zugriff auf die sichtbare Zielzeit belegt keine bestimmte Ursache. Der neue Vergleich misst weder die Dauer des Grafikaufbaus noch die Reaktionszeit auf einem iPhone.

## V431

Auf V430 bestanden die beiden Porträtprüfungen. Beim [ersten Durchgang](https://github.com/Tokioace/Runnit/actions/runs/50234785588/job/154933058910) kam der Touch für den eigenen Zieleinlauf bei 320 Pixeln an. Bis zum Auslesen des Ziels war das gemeinsame Replay wegen einer fehlgeschlagenen Freigabeprüfung geschlossen. Diese Prüfung bleibt verpflichtend. Die Ursache für die Unterbrechung ließ sich aus dem Protokoll nicht bestimmen.

Der [zweite Durchgang](https://github.com/Tokioace/Runnit/actions/runs/50234785588/job/154936190147) und der [dritte Durchgang](https://github.com/Tokioace/Runnit/actions/runs/50234785588/job/154947424617) bestanden den gesamten 60-m-Vergleich. GitHub beendete beide Aufträge nach 26 Minuten während der Bildaufbereitung beziehungsweise der Karte. Das erste 60-m-Modellpaar auf V429 benötigte im erfolgreichen Lauf rund 309 Sekunden, der zweite Durchgang auf V430 rund 500 Sekunden. Die Laufzeiten schließen die Browsersteuerung und Softwaregrafik ein.

Das Zeitbudget des gesamten öffentlichen Linux-Auftrags beträgt nun 35 Minuten. Die bestehenden Befehle für Konten, Verlauf, Studio, Ranglisten und Bildübersichten laufen in derselben Reihenfolge mit gesonderten Zeiten. Keine zusätzliche Maschine. Die Zeitlimits der Anwendung und der einzelnen Browseraktionen bleiben unverändert. Bei einem weiteren Abbruch den jeweiligen Schritt, die letzte abgeschlossene Aktion und die Prüfung der Freigabe getrennt beurteilen.

## V432

Im 60-m-Vergleich einen Fehler der Freigabeprüfung bei pausierten 5,250 s auslösen. Vollbild, fremde Spur und Modell müssen verschwinden. Die eigene Uhr bleibt bei 5,250 s, der Fokus geht auf die Vergleichstaste. In der eigenen Spur auf 6,000 s spulen. Erst nach „Erneut prüfen“, aktueller Freigabe und frischem Abruf beider Spuren samt Looks darf die zweite Bahn zurückkehren. Die Uhr bleibt bis zum manuellen Start stehen. Beide Positionen anhand der Zeitpunkte der Testläufe getrennt nachrechnen. Nach dem Start muss die Wiedergabe von dort aus fortschreiten.

Die flüchtige Position gehört zur laufenden Ansicht, Anmeldung und Begegnung. Sie umfasst höchstens die eigene Zielzeit. Die Vorbereitung vor dem Start zählt als null. Schließen, Widerruf, Ablauf und Wechsel in den Hintergrund verwerfen die gemeinsame Position. Keine neue Speicherung oder Übertragung. Die bestehenden Fristen und der Zugriffsschutz bleiben unverändert. Ein Abbruch während aktiv laufender Wiedergabe und die Reaktionszeit auf echten Geräten sind zusätzlich zu prüfen.

## V433

Die [erste Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50246171737/job/154970239461) zeigte die Warnung bei fehlendem Zeitdienst. Der Testserver registrierte eine abgewiesene Anfrage und keine erfolgreiche Probe. In der [zweiten Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50246171737/job/154971754841) erreichten beide Läufer das Ergebnis. Beim Auslesen der zweiten Zeitkarte verstrichen neun Sekunden. Die nach dem Fehler aufgenommene Ansicht enthielt das Bild bereits.

Im isolierten 60-m-Duell die regulären Lobbys erst aufrufen, nachdem beide eigenen Creator-Aufnahmen abgeschlossen sind. Die Kartenexporte teilen sich die Warteschlange mit den grafischen Einzelprüfungen. Der Export jeder Karte muss nach wie vor die sichtbare Vorschau, Beschriftung und den lokalen PNG-Download mit 1080 × 1080 Pixeln nachweisen. Weiterhin mindestens drei fehlgeschlagene Zeitproben, danach mindestens drei erfolgreiche Anfragen je Konto erwarten. Keine geänderten Fristen, keine vorgezogene Freigabe und keine Änderung am Messcode.

## V434

Nach der Prüfung der pausierten Wiederholung in der kompakten Ansicht auf 500 ms springen. Vierteltempo auswählen und beim nächsten regulären Statusabruf während der Wiedergabe einen Serverfehler simulieren. Beim Entfernen des Vergleichs muss noch die Pausentaste sichtbar gewesen sein. Der letzte am Regler gesetzte Zeitwert muss zwischen dem Startwert und dem eigenen Zieleinlauf liegen. Nur diese Zahl für den Vergleich verwenden.

Die verbleibende Einzelspur muss unmittelbar und nach der Bildschirmaufnahme dieselbe Millisekunde anzeigen. Nach „Erneut prüfen“ erneut Status und beide Spuren mit Looks anfordern. Beide Profilmodelle und dieselbe pausierte Abspielzeit prüfen. Die Bilder `duel-inline-motion-lost.webp` und `duel-inline-motion-restored.webp` liegen im Artefakt `street-runners-review`. Der Vergleich der DOM-Werte belegt keine Bildrate, GPS-Genauigkeit oder Ausgabezeit des Grafikprozessors.

## V435

Im 60-m-Test nach erfolgreicher Wiederaufnahme die nächste reguläre Statusprüfung mit HTTP 502 beantworten. Die Verbindung trennen und wiederherstellen. Den Hinweis zur fehlgeschlagenen Prüfung, die eigene Laufspur und die Möglichkeit zum Widerruf prüfen. Bis zur manuellen Wiederaufnahme dürfen weder der Vergleich noch ein neuer Abruf erfolgen. Die Aufnahme `duel-inline-reconnected.webp` zeigt den Zustand nach der Rückkehr ins Netz. Nach „Erneut prüfen“ müssen eine neue Statusantwort und ein neuer Abruf der freigegebenen Spur mit Look vorliegen. Beide Modelle gegen die Profile prüfen.

Im Controller zusätzlich Seitenwechsel, Sichtbarkeit, überlappende Ereignisse, fehlenden Dienst, Widerruf in einer zweiten Ansicht und Schließen im Offlinezustand prüfen. Die Pause verwirft weiterhin die gemeinsame Abspielposition. Lediglich die Art des Hinweises bleibt erhalten. Bei zuvor funktionierendem Vergleich die Freigabe nach einer Pause weiterhin automatisch neu prüfen. Auf echten iPhones sind Hintergrundwechsel, Sperrbildschirm und Wechsel zwischen WLAN und Mobilfunk offen.

## V436

Bei bestätigtem Kontakt muss die Revanche nach der Rückkehr ins Netz wieder möglich sein, während der Vergleich noch auf „Erneut prüfen“ wartet. Vor dem Wechsel zur Planung genau drei authentifizierte Kontaktabfragen beim Gastgeber und zwei beim zweiten Konto erwarten. Die weiteren Duelltests ohne gemeinsamen Vergleich erwarten weiterhin genau eine. Die Zahl der Schreibzugriffe auf das Rennen bleibt unverändert. Im Artefakt `street-runners-review` die Aufnahmen `duel-inline-reconnected.webp` und `duel-inline-reconnected-approved.webp` vor und nach der manuellen Prüfung vergleichen.

## V437

Im Profil ein individuelles Outfit aus den zwölf Einstellungen zeichnen. Anschließend für genau diesen Look eine gekürzte WebP-Datei mit aktueller Modell- und Materialversion hinterlegen. Das zweite Testkonto mit eigenem Profil öffnen. Dort müssen der Erstbesuch und leere Speicherplätze für Look und Aufnahme erhalten bleiben. Beim erneuten Öffnen des ersten Profils dieselbe Ganzkörperaufnahme wie vor dem Fehler erwarten. Das Testverfahren vergleicht die Bilddaten innerhalb desselben Browserlaufs. Die Aufnahmen `profile-cache-original.webp` und `profile-cache-recovered.webp` im Artefakt `street-browser-review` zusätzlich visuell prüfen.

Der Dekodierfehler gilt nur für den aktuellen Leseversuch. Ein anderes Profil, ein anderer Bildausschnitt und ein neuer Speichervorgang erhalten eine eigene Prüfung. Der automatische Neuaufbau schreibt keine Daten. Bei nicht verfügbarem 3D und fehlender passender Aufnahme bleibt der neutrale Hinweis. Der Countdown erzeugt keine neuen Aufnahmen.

Die Offline-Upgradeprobe kontrolliert bei den im laufenden Test frisch gespeicherten Bildern Modell- und Materialversion, Maße und sichtbare Pixel. Für bestehende Konten gilt weiterhin die bisherige Kompatibilitätsprüfung. Die Kontrolle auf einem signierten iPhone steht aus.

## V438

Im kleinen Replay entfallen die bisher verdeckten SVG-Markierungen und Schattenelemente. Das große Duell zeichnet weiterhin die Schatten beider Füße und des Körpers je Bahn. Im großen Einzelreplay bleiben auch die Bahnmarkierungen sichtbar. Die CPU-Prüfung vergleicht die gesamte Gelenkpalette und Kamera für Zak und Zoe bei Start, Antritt, halber Strecke und Zieleinlauf auf allen drei Distanzen. Einen WebGL-Kontext erst nach dem Entfernen des Canvas freigeben. Ein Wechsel des Looks kann dasselbe Canvas weiterverwenden.

Im isolierten Browserlauf je Vollbildvergleich die letzten acht langen Aufgaben und Animationsbilder mit relativen Zeitangaben getrennt von den Anmelde- und Freigabeanfragen erfassen. Für jede Anfrage Beginn, Empfang der Antwortköpfe und Abschluss zeitlich unterscheiden. Keine Inhalte, Adressen, Skriptpfade oder Benutzerkennungen übernehmen. Fehlende Unterstützung als null behandeln. Die beiden Uhren werden separat abgelesen. Keine genaue Ursachen- oder GPU-Zuordnung aus der zeitlichen Nähe ableiten. Der erste [V437-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50259732410/job/155015113932) verlor während des Überholens den Vergleich, obwohl die letzte beobachtete Anmeldung HTTP 200 lieferte. Die Fristen der App bleiben unverändert.

Am 18.12.2026 auf RUNNIT-BETA ausschließlich den Datenbankkatalog gelesen. Alle 18 Bedingungen des Sprint-Eingangstests treffen auf den alten Stand zu. Bei der separaten Street-Vertragsprüfung fehlen 16 von 16 erwarteten Signaturen. In public fehlen auch runnit_sprint_capability und duel_replay. Die Prüfung der Definitionen umfasst weder Wiederherstellbarkeit noch Geräte- oder Verteilungsnachweise. Keine Benutzerzeilen gelesen oder geändert.

## V439

### Gemeinsame Rennansicht

Im Vollbild von Ghost und 1v1 liegt hinter den beiden Profilen ein durchgehender Stadionboden. Die Entfernungsschieber bleiben in ihren jeweiligen Hälften bedienbar, ihre sichtbaren Leisten liegen am oberen und unteren Rand. Die Abstände in X, die gemeinsame Uhr und die Messwerte sind unverändert. Bei Gleichstand, ab dem ersten Zieleinlauf und bei reduzierter Bewegung gilt der Maßstab 1. Dazwischen können die zwei Profile mit wachsendem Abstand auf bis zu 117 % heranrücken. Es gibt keinen zusätzlichen Renderer. Die kompakte Anzeige bleibt unverändert.

[Lokaler Bildvergleich](review/v439-stadium.webp) der React-Komponente in Chromium mit zwei Testprofilen, gleichem Zeitverlauf und gleichen Bildgrößen vor und nach dem Umbau. Bei 5,25 s betrug der Rückstand 4,8 m. Bei 6,36 s zeigten beide Spuren 33,4 m. Bei 9,20 s war die erste Spur im Ziel. An der ersten Variante berührten sich optisch Schuh und Kopf. Den Zoom reduziert. Die Ansichten bei 320, 390 und 440 px Breite sowie 568 × 320 gerendert. [Bei 568 × 320](review/v439-landscape.webp) war die unterste Zeile nach einem Titelumbruch angeschnitten. Nach Korrektur lagen die 44 px hohen Zwischenzeitentasten im Test bei 568 × 320, 667 × 375 und 844 × 390 vollständig im Bild. Die gezielte Probe mit offenem Dialog ersetzt weder die App-Navigation noch eine iPhone-Prüfung.

### Kontodaten und Wiederaufnahme

- Bei privaten Kontostrecken vor und nach der Reservierung Eigentümer, Kennung, Name, Ursprung und vollständige Punktfolge prüfen. Bei abweichender Strecke keinen GPS-Start auslösen. Lokale Entwürfe behalten ihren eigenen Weg. Der lokale Chromium-Lauf mit dem regulären Offline-Build bestand einschließlich Löschung vor dem Start, Löschung nach der Platzvergabe und umgekehrter Laufrichtung bei gleicher Länge.
- Offline und bei Seitenwechsel private Kontakte und Bestätigungen verwerfen. Nach der Rückkehr nur lesen. Keine automatisch wiederholten Kontaktänderungen.
- Bei Rückkehr zur 60-m-Rangliste die Prüfung erst nach pageshow und mit sichtbarem Dokument fortsetzen. Eine ausstehende Bestätigung hält den Zugriff weiter geschlossen.
- Beim Vergleich des Datenbankbestands auch Sichtdefinitionen, Sichtoptionen, Rechte für Sichten und Spalten sowie globale und schemabezogene Standardrechte erfassen. Elf zusätzliche Gegenproben auf der isolierten Testkopie. Keine Änderungen an RUNNIT-BETA.

## V440

### Duellsuche und Creator

[Die Duellsuche](review/v440-search.webp) unterscheidet beim Wechsel zur Liste laufende Abfragen, leere Trefferlisten und Verbindungsfehler. Links ist jeweils der bisherige Zustand zu sehen. Bei aktivierter Bewegungsreduktion bleibt der Ring stehen. Die eigene Liste und die Umgebung können in unterschiedlicher Reihenfolge eintreffen. Der reguläre Browserlauf mit synthetischem GPS verzögerte beide Antworten einzeln, unterbrach die Abfragen und prüfte den gesperrten Knopf beim erneuten Laden der eigenen Rennen. Kein Schreibzugriff und keine externe Standortsuche im Test. Bereits angezeigte Rennen bleiben bei Fehlern als möglicherweise veraltet gekennzeichnet.

[Der Creator](review/v440-creator.webp) reserviert zwei Zeilen für Vorschau, Speicherfehler und Erfolg. Oben ist der simulierte Fehler zu sehen, unten der anschließende Erfolg. Die lokale Komponentenprobe in Chromium ergab nach Korrektur bei 320 × 504, 320 × 568, 320 × 591, 375 × 667, 390 × 844, 440 × 956, 568 × 320 und 667 × 375 keinen zusätzlichen vertikalen Seitenscroll. Die Farbauswahl scrollt bei Platzmangel separat. Die Kontosicherung bleibt eine eigene Aktion.

### Beschädigte Profilvorschau

Beim Wechsel zurück zum ersten Testkonto blieb nach 15 Sekunden eine absichtlich abgeschnittene WebP-Adresse mit 27 Zeichen in der SVG-Ansicht stehen. Der erwartete Ganzkörperausschnitt hatte im selben Durchlauf 25.463 Zeichen. Die lokale Diagnose beobachtete die Adresse direkt. Sie belegt keine bestimmte Reihenfolge der Browserereignisse. Der Renderer prüft für eine passende private Vorschau zusätzlich die Dekodierung. Ein Fehler gilt nur für den aktuellen Leseversuch. Der Wiederaufbau aus den eigenen Einstellungen bleibt schreibfrei. Die Browserprobe unterdrückt gezielt die Weitergabe des SVG-Fehlers für dieses Testbild und verlangt nach dem Kontowechsel weiterhin die vollständige ursprüngliche Adresse. Auf iPhones bleiben Dekodierung, Speicher und Laufzeit zu messen.

Der reguläre lokale Chromium-Lauf von `qa-account-studio.mjs` mit Testkonten bestand nach der Korrektur einschließlich Wiederherstellung, simuliertem Speicherfehler, anschließendem Speichern, privater Sicherung und Kontotrennung. Die Adresse des wiederhergestellten Ausschnitts war identisch. Die beiden vollständigen Profil-Screenshots sind nicht bytegleich. Die Prüfung der Duellsuche lief vor der letzten Änderung am Bilddecoder. Für V440 bestanden 2.717 Tests in 421 Dateien, beide Typprüfungen und Builds, 71 iOS-Projektprüfungen und zehn paketierte API-Tests im selben Prozess. GitHub-Prüfungen und Geräteabnahme separat verfolgen.

## V441

### 1v1-Freigabe im Ergebnis

[Vergleich im verbundenen Zustand und nach einem Fehler](review/v441-compare.webp), links jeweils die ältere Darstellung. In der Chromium-Komponentenprobe bei 320 × 568 sank die Höhe des Blocks mit aktiver Freigabe von 200,6 auf 109,5 px. Bei 390 × 844 sank sie von 181 auf 104 px. Die runde Schließen-Taste beendet die Ansicht. Zum Entziehen der Freigabe gibt es eine eigene Taste. [Vor der Zustimmung](review/v441-consent.webp) bleiben Datenumfang, Frist, Kopien und Profilfoto erläutert. Beide Freigabetasten verweisen auf die Bedingungen, die zusätzliche Freigabe des Looks auch auf die Erklärung der zwölf Einstellungen.

In einer separaten Testkopie lieferte ein lokaler Ersatz für den Freigabecontroller acht Ansichten an die echte Komponente. Bei 320 × 568, 375 × 667, 390 × 844, 440 × 956 und 568 × 320 wurden keine Überschneidungen zwischen Texten und Tasten, Tasten unter 44 × 44 px oder horizontalen Überläufe im Block festgestellt. Das ist eine Layoutprüfung ohne Netzwerk. Der integrierte Ablauf mit Testkonten muss die Einwilligung, den Fehlerfall und den Entzug erneut prüfen.

### Sichtbarkeit der beiden Profile

Der zusätzliche Browsertest liest unmittelbar nach dem WebGL-Zeichenaufruf den Alphakanal des jeweiligen Testprofils und überträgt die Pixelpositionen in die Bahn. Er prüft Sichtbarkeit, Bildränder, Abstand zu den Streckenleisten und gemeinsame Pixel der Silhouetten. Der Test setzt den Zoom einmal auf den Höchstwert von 117 % und stellt die aktuelle Einstellung anschließend wieder her. Diese Prüfungen befinden sich ausschließlich im Testskript. Es werden keine Bilder aus Nutzerkonten ausgelesen.

Die lokale Komponentenprobe mit zwei synthetischen Zeitreihen bestand bei 3.500, 5.250, 6.360 und 9.200 ms auf 320 × 568, 390 × 844, 440 × 956 und 568 × 320 für Ghost und 1v1. Die 32 Stichproben umfassen das Überholen und den ersten Zieleinlauf. Das ist kein durchgehender Bewegungs-, Bildraten- oder Gerätenachweis.

## V442

[Form im Profil bei 320 × 568](review/v442-form.webp). Links die bisherige Ansicht mit vier offenen Werten, in der Mitte das gleiche Archivprofil mit direktem Einstieg in die gewählte Distanz, rechts ein älterer 60-m-Lauf mit Bestzeit und gemessener Geschwindigkeit. Die 28 Tage gelten für das Diagramm. Verfügbare ältere Werte und Duellsiege bleiben getrennt. Bei aktuellen Läufen bleibt das Diagramm mit den ausgewählten Zwischenwerten erhalten.

Der lokale reguläre Chromium-Lauf mit simulierten Konten bestand einschließlich Archiv, 35 Tage altem Lauf, Auswahl von 50, 60 und 100 m sowie dem 23-ms-Unterschied der beiden aktuellen Zeiten. Bei 320 × 568 und 390 × 844 blieb die Solo-Taste ohne Scrollen erreichbar. Historische 75 m erhielten keinen Startlink. Der [Prüfplan für Realtime](fresh-database-rehearsal.md#v442) ergänzt acht Ablehnungsfälle und zwei Vergleiche der Ereignisarten auf Wegwerfdaten. Keine Änderung an der gehosteten Datenbank.

Lokal bestanden für das gemeinsame Paket V441–442 beide Builds, beide Typprüfungen, 71 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess und 2.718 Tests in 421 Dateien. Im ersten Durchlauf erwartete ein älterer Test noch den alten Leertext. Der Test prüft jetzt die explizite und die gemerkte Distanz mit dem jeweils passenden Link. Eine zusätzliche Gegenprobe erhält die Messwerte eines älteren Laufs und die Duellbilanz. Die unabhängige Prüfung identifizierte einen mehrdeutigen Tabellenalias in der Inventur. Nach dessen Korrektur bestanden sechs Offline-Prüfungen des Wiederherstellungsskripts. Die Ausführung mit PostgreSQL 17 und der vollständige Browserablauf des neuen Vergleichs stehen getrennt aus.

Am 18.12.2026 um 11:10 UTC erfüllte RUNNIT-BETA bei einer lesenden Abfrage der PostgreSQL-Kataloge beide neuen Bedingungen. Die vollständige Duelltabelle war für INSERT und UPDATE mit dem erwarteten Primärschlüssel registriert. Weitere Tabellen aus den vier geprüften Schemas standen nicht in dieser Publikation. Die Abfrage las keine Konten oder Läufe und prüfte keine WebSocket-Zustellung. Sowohl `public.runnit_sprint_capability()` als auch `public.duel_replay` fehlten weiterhin. In der synthetischen 60-m-Aufnahme von V440 zeigten beide Testkonten nach 5,25 s denselben Abstand von 3,8 m.

## V443

Regulärer Offline-Einstieg in Chromium mit synthetischen Konten, Zeit und Positionsdaten. Alle 15 Szenarien in `scripts/qa-route-training.mjs` und die getrennte Speicherwiederholung bestanden. Der neue Versuch ignoriert die abgebrochenen GPS-Rückmeldungen trotz wiederverwendeter Watch-ID 0. Die aktuelle Verweigerung stoppt das Training und gibt den Platz frei. Das gilt auch nach der 15,5-s-Frist bei weiter eintreffenden gültigen Watch-Daten. Ein gewöhnlicher One-Shot-Timeout nach dem Start stoppt den Lauf nicht. Im Terminplan prüft die Zusage die aktuelle Uhrzeit auch bei verzögerter Anzeige. Der reservierte Check-in behält sein eigenes Zeitfenster.

[Start und GPS-Hinweis](review/v443-start.webp) bei 390 px, [Ziel und Vergleich](review/v443-training.webp) bei 320 px. Links jeweils vorher, rechts nachher. Bei 0:10,80 gegen 0:18,00 steht im Ziel „7,20 s schneller als dein Ghost“. Verglichen werden die beiden angezeigten Zeiten bis zum jeweiligen letzten Fix. Bei gleicher Anzeige trotz unterschiedlicher Millisekunden wird nur die gleiche Anzeige gemeldet. Die GPS-Schätzung bleibt ohne Wertung. Live bleibt die gemeinsame Genauigkeitsschwelle maßgeblich.

Die Starttaste und der Streckenverlauf wurden bei 320, 375, 390 und 440 px geprüft. Das Ziel zusätzlich bei 360 px und im Querformat mit 844 × 390 px sowie mit vergrößerter Schrift und simulierten Sicherheitsabständen. Zwei lokale Builds und beide Typprüfungen, 2.721 Tests in 421 Dateien, 71 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Die neue Bildreihe 11 nutzt die erzeugten Dateien. Die vollständige Montage läuft auf GitHub. Kein Feldtest oder TestFlight-Upload.

## V444

Die [Profilkarte](review/v444-profil.webp) behält den ausgewählten Coach auch mit „Letzte Rennen“. Die [Trikotauswahl](review/v444-trikots.webp) misst den freien Platz zwischen Zoom und Rotation. Die lokale Browserprüfung in der regulären App prüfte vollständige Kacheln und die gewählte Variante bei 390 × 844, 320 × 568, 125 % Schriftgröße und 568 × 320. In einer separaten Kopie endete der 60-m-Test nach der Aufnahme der zwei Creator-Ansichten. Diese Einzelprüfung belegt die Darstellung vor dem Betreten der Lobby.

GPS-Verweigerungen werden in Solo und Ghost auch beim Übergang von der Vorbereitung über den Countdown zum Start beachtet. Ein abgebrochener Countdown verwirft ausstehende Abfragen. Auf der Karte darf ein verspäteter Standort die bisherige Position nicht ersetzen. Eine Verweigerung für die aktuelle Überwachung bleibt nach sieben Sekunden und einem neueren Fix wirksam. Abmeldung und Wechsel der Überwachung begrenzen die Lebensdauer der Rückmeldungen. Abgedeckt durch simulierte Uhren und Rückrufe, der iOS-Berechtigungsdialog bleibt am Gerät zu prüfen.

## V445

[Kalender](review/v445-kalender.webp) mit fester Spalte für „1v1 planen“ und für die Aktualisierung. In Chromium bei 320, 390 und 844 px die Fehlerbehandlung, eine ausstehende Antwort, die leere Ansicht und den Kontowechsel geprüft. Beim Doppeltipp blieb die zweite Aktion gesperrt. Die Abfrage wurde einmal gesendet und das Ziel blieb nach erfolgreicher Antwort an derselben Stelle. Die Bildreihen 11 und 12 wurden lokal mit den Ausgaben beider Hochformate erzeugt.

[Wiederholtes Speichern](street-studio.md#v445--mehrfaches-speichern) in Chromium mit lokalem Testkonto. Beim ersten Klick drei Bildexporte, nach dem zweiten Klick weiterhin drei bei zwei geschriebenen Looks. Sicherung, Wiederladen und Kontentrennung bestanden. In einem ersten Durchgang von V444 lief beim Speichern die 15-s-Frist ab, parallel zur lokalen Testsuite. Der separate Studiolauf bestand danach mit demselben Zeitlimit. Ein paralleler Einzelvergleich der Trikots überschritt ebenfalls das Zeitlimit und bestand einzeln. Ursache und Gerätelaufzeit sind nicht belegt.

Der erweiterte lokale Studiolauf mit `STREET_QA_STUDIO_FACE=1` bestand ebenfalls. Geprüft wurden unter anderem die Vorschauen beider Modelle, Drehung, Visier und Ohrringe, der Erhalt eines gespeicherten Bildsatzes bei einem Ladefehler, die erneute Anzeige nach dem Laden sowie zwei Speicheraktionen mit insgesamt drei Bildexporten.

## V446

Die [Signaturprüfung](ios-native-preview.md#v446--profilgültigkeit-beim-export) prüft nun auch die Grenzen der Profilgültigkeit in UTC. Alle 74 synthetischen iOS-Projektprüfungen bestanden sowohl in der Standardzeitzone als auch mit `TZ=Pacific/Honolulu`. Die Tests prüfen binäre und XML-Profile, fehlende und ungültige Datumsangaben, die Zeitgrenzen und den historischen Nachweis. Die echte Signaturkette und die unabhängige App-ID von 951 bleiben zu bestätigen.

Für V444–446 bestanden lokal 2.726 Tests in 421 Dateien, beide Typprüfungen, beide Webbuilds und zehn paketierte API-Tests. Kein Zugriff auf produktive Konten, keine Änderung der Wertung und kein Apple-Upload.

## V447

[Verlauf](review/v447-verlauf.webp) und [Rangliste](review/v447-rangliste.webp) lokal in Chromium mit synthetischen Konten geprüft. Beim kurzen Verlauf ist das Wochenziel auf 390 px ohne Scrollen zu sehen. Bei 320 px und 125 % Schriftgröße sind die letzte Zeile und beide Ränder des Links nach normalem Scrollen erreichbar. In der Rangliste die eigene Zeile auch bei zwei identischen Anzeigenamen, Kontowechsel per Seitenaufruf und anschließend als Gast geprüft. Fremde Zeilen erhalten keine lokalen Profilbilder. Die Ranglistenfreigabe bleibt unabhängig vom gewählten Look.

Beim [Creator](review/v447-creator.webp) verwarf der ursprüngliche Testfall eine fertige Kachel bei verspätetem Frame. Die fünf Tests des Auslesepuffers prüfen jetzt auch die fertige und die blockierte Übertragung nach 1,6 s. Im Browser wird ein fehlgeschlagener Abruf simuliert. Vor dem Vergleich mit Visier müssen auf beiden Modellen alle drei Gesichtskacheln vollständig geladen sein. Siehe [Vorschaukacheln](street-studio.md#v447--vorschaukacheln).

## V448

[Zielkarte](review/v448-duell.webp) vor und nach der Änderung am regulären Einstieg mit lokal beantworteten HTTP- und WebSocket-Anfragen geprüft. Bei 320, 390, 440 und 844 px sowie 393 px mit simulierten sicheren Rändern werden das Porträt dekodiert, der Abschluss der Maske, die Zentrierung und der Platz der Bedienelemente geprüft. Der Test umfasst auch den Neustart nach einem abgebrochenen Duell.

Bei verweigertem Standortzugriff nennt die gebündelte App die iPhone-Einstellungen. Safari und andere Websitzungen behalten den Website-Hinweis. Getestet mit der simulierten Capacitor-Adresse und drei anderen Adressen, auch einem abweichenden Hostnamen. Das private Training mit Rennvorschau bestand den Browserlauf einschließlich später Ablehnung. Das belegt keine Standortmessung auf einem Gerät.

## V449

[Swift-Paket und Xcode-Referenz](ios-native-preview.md#v449--capacitor-im-xcode-projekt) am lokal erzeugten Projekt überprüft. Das ursprüngliche iOS-Artefakt von V446 überschritt die Grenze von 32 MiB für eine lokale Übertragung. Die lokale Prüfung nutzte die festgelegten Capacitor-Pakete und den aktuellen regulären Offline-Webbuild. Das GitHub-Protokoll von V446 bestätigt die Vorbereitung von 1.1 (1223). Es lag keine signierte App vor.

Für V447–449 bestanden lokal 2.728 Tests in 421 Dateien, 75 synthetische iOS-Projektprüfungen, zehn API-Tests im selben Prozess, beide Typprüfungen und beide Webbuilds.

Der erweiterte Creator-Lauf mit absichtlich unterbrochener Kachel, der Streckentrainingslauf, Ranglisten, Verlauf und der Realtime-Test bestanden in Chromium. Auch die separate Streckensuche im Webexperiment bestand mit verweigertem und erneut erlaubtem Standort. Der zusätzliche Lauf `street-qa-gps.mjs` erreichte die korrekte Meldung im Sprint, scheiterte später beim Laden der Teststrecke mit der alten Kennung `local-silent`. Die Teststrecke erhält nun die gleiche UUID-Struktur wie eine regulär erstellte Strecke. Der Kursleser akzeptiert die neue Kennung und verwirft die alte und fremde Eigentümer. Der komplette Zusatzlauf ist noch zu wiederholen.

## V450

Im regulären Offline-Build beide Körper im Creator öffnen und die drei Kacheln abwarten. Die Browserprüfung zählt die deckenden Pixel für Schlank, Athletisch und Kräftig bei gleicher Kamera, prüft die Trefferflächen und wählt alle Varianten nacheinander. Rückgängig, absichtlich unterbrochene Vorschau, erneutes Laden der richtigen Figur und unveränderte gespeicherte Bilder wurden in Chromium geprüft. Die Ergebnisse sind für diese Outfits und diesen Renderer belegt.

Die Rangliste zeigt im Test einen öffentlichen Sieg, obwohl im geladenen Verlauf kein abgeschlossenes Duell vorkommt. Abmeldung aus der geöffneten Rekordliste führt im selben Dokument nach Home. Beim erneuten Öffnen als Gast haben alle drei Zeilen ein Wappen und keine ein privates Porträt. Die Kartenansichten vom fehlenden Standort bis zum Erstellen eines Duells bestanden mit Testdaten. Die Bildreihen 13 und 14 in `qa-street-sheets.mjs` ergänzen Standort, Realtime, Profil und Freigabe. Die großen Realtime-Aufnahmen liegen in einem eigenen Artefakt, damit sie den Abruf des Browserarchivs nicht verhindern.

Die ergänzenden Loopback-Prüfungen im Webexperiment nutzen lokale Strecken mit gültiger UUID. Geprüft wurden Wegplanung, Gast-Ghost, verweigertes und ausfallendes GPS, blockierte Bewegungsfreigabe, Laufabbruch, aktives Duell und abgelaufene Sitzung. Bei der Rennvorschau lief auf dem Software-Renderer die Zeit während der Tastenprüfung ab. Die Testuhr hält nun vor dem Pausieren und beim Spulen. Im erneuten Durchlauf bestanden Kamerawechsel, Grafikverlust und Wiederherstellung, 8,090 s bei 60 m, ein Schritt zurück auf 8,089 s bei 59 m und die Rückkehr zur Auswahl ohne GPS-Abruf. Die Zeiten sind Demo-Werte.

## V451

Im Terminkalender gehen beim Wechsel zu offline sowohl Namen als auch Zeiten aus der Übersicht. Bei zunächst sichtbarer, aber im Seiten-Cache abgelegter Seite dürfen Fokus und neue Verbindung keine privaten Einträge zurückbringen. Nach Wiederherstellung wurde genau eine Abfragefolge für Sitzung, Kontakte, Sitzung und Kalender beobachtet. Den Fall mit verzögerter Antwort, das Umschalten zwischen Konten und die Darstellung verweigerter Zugriffe im regulären Offline-Build geprüft.

Für Rivalen ohne abgeschlossene Duelle ist der Verlauf direkt erreichbar. Die Duellbilanz mit zwei vorhandenen Zeiten bleibt beim Testpaar erhalten.

Die drei Schaltflächen unter der Laufbahn wurden bei 320 und 390 Pixeln mit 100 und 125 Prozent Schriftgröße auf Zielgröße, Überlauf und tatsächlichen Treffer geprüft. Im ersten Durchlauf kam eine weitere Kartenkachel während des letzten Größenwechsels an. Den Fokus vor die Messung gezogen und den fertig gezeichneten Zustand abgewartet. Die Anforderungen bleiben unverändert. Nach Rückkehr aus dem Seiten-Cache dürfen weder GPS noch Kartenzugriff erneut beginnen.

## V452

Die leere Woche zeigt einen direkten Einstieg in den Sprint. Beide Aktionen bei 320 und 390 px auf Verdeckung geprüft. Das Wochenziel ließ sich öffnen, zeigte die zuvor gewählten 5 km und ließ sich ohne zusätzliche Speicherung schließen. Nach einem Lauf sind wieder sieben Tageswerte vorhanden. Testfälle mit 75 m betreffen weiterhin nur Archivdaten.

Beide Typprüfungen, beide Webbuilds, 2.728 Tests in 421 Dateien, 75 iOS-Projektprüfungen und 10 API-Tests im selben Prozess bestanden lokal. In Chromium bestanden Kalender, Rangliste, Verlauf und die zusätzliche Rennvorschau. Der umfassende Sprintlauf erreichte nach dem Kartenvergleich auch den 100-m-Ghost mit beiden korrekten Profilen. In der Prüfung des Zielsprungs bei 320 px war die Wiedergabe beim Eintreffen des ersten echten Touch-Ereignisses bereits beendet. Die Trefferprüfung wird nun im Browser mit dem ersten fortgeschrittenen Bild ausgeführt. Die Prüfung aller drei Eingabeereignisse bei laufender Uhr bleibt erhalten. Der erneute Gesamtdurchlauf und die GitHub-Prüfung sind für die Abnahme noch auszuwerten.

## V454

Das [Zielbild](review/v454-ziel.webp) zeigt von links nach rechts die 60-m-Vorschau, den 100-m-Sieg gegen den Ghost im regulären Einstieg und die 60-m-Niederlage im City-Test. Die Motive bleiben bei Kontowechsel, fehlendem Porträt und Wechsel des Outfits erhalten. Die Zeitvergleiche führen Namen, Zeiten und Krone. Die Warteansicht zeigt die Bahn, ohne dem Serverurteil vorzugreifen. Auf der Strecke erscheint im Ziel eine Flagge. Die bereits vorhandene Wiederholung unter dem Ergebnis darf weiterhin den eigenen Runner und den zugelassenen Vergleich zeigen.

Die offene Prüfung aus V452 ist abgeschlossen. Nach Anpassung des Zeitpunkts der Trefferprüfung liefen das vollständige Sprintmenü lokal und die [Browserprüfung auf GitHub](https://github.com/Tokioace/Runnit/actions/runs/50318501989) erfolgreich. Der [Vergleich gegen den eigenen Ghost](review/v452-ghost.webp) zeigt denselben Look und einen Abstand von 6,3 m bei 5,61 s. Das sind Testdaten mit interpolierten Zwischenwerten.

[Freigabe vorher und nachher, Postfach](review/v454-freigabe.webp). Eine unbestätigte Änderung zeigt einen gelben Strich und bietet einen erneuten Abruf. Bei 320 und 390 px bleiben Rückweg und erneutes Laden bedienbar. Im Postfach gibt es Filter für ungelesene Chats, Termine und Anfragen. Der Browser prüft, dass beim Filtern nach Terminen, Anfragen und ungelesenen Chats keine Nachricht quittiert wird. Die Lesebestätigung folgt im geöffneten Chat. Der reguläre Browserworkflow führt die Postfachprüfung mit aus.

Beide Typprüfungen, beide Webbuilds, 2.729 Tests in 421 Dateien, 75 iOS-Projektprüfungen und 10 paketierte API-Tests im selben Prozess bestanden lokal. In Chromium bestanden die Sprintvorschau, die Reaktionsrunde mit allen drei Ausgängen, die Revanche, die Streckenvorschau und das Streckenduell mit zwei lokalen Konten. Auch der isolierte 60-m-Zweikontolauf im regulären Einstieg bestand mit 7,64 und 12,14 Sekunden. Kein Testkontakt und keine Zeit wurden an RUNNIT-BETA gesendet. Diese Ergebnisse belegen keine Freischaltung auf dem echten Server.

## V455

[Zugesagte Termine mit und ohne 60-m-Freigabe](review/v455-kalender.webp). Der reguläre Offline-Einstieg nutzt drei lokale Kontakte über 50, 60 und 100 m. Die ersten beiden Aufnahmen zeigen die fehlende Serverbestätigung, die nächsten beiden die simulierte Bestätigung nach erneutem Start. Der Versuch öffnet in beiden Fällen den gebuchten 60-m-Termin, prüft die erneute Abfrage mit Kontaktversion und vergleicht den angebotenen nächsten Schritt. Keine Standortanfrage und keine private Termin-ID in URL, Sitzungsspeicher, lokalem Speicher oder Navigationszustand. Beim Start und am Ende des Check-in-Fensters gelten die gleichen strengen Zeitgrenzen wie in der Termindetailansicht.

Der [Apple-Workflow](ios-native-preview.md#phase-6--signed-testflight-candidate-evidence-open) darf einen Export mit synthetischem Backend nicht hochladen. Der bestehende Pfad über RUNNIT-BETA verlangt weiterhin ein manuell ausgewähltes develop, identische Commit-IDs, einen signierten Export und für den Upload den ersten Versuch und die unabhängige Kennung von 951. Die Änderungen an der Eingabeprüfung und der Bedingung für den Archivauftrag wurden mit Testwerten geprüft. Kein Signierlauf oder Upload.

## V456

**Persönlicher Webzugang.** Die geprüfte Webfassung V454 (`ba75557c`) wurde aus dem regulären Einstieg mit dem veröffentlichten Client-Schlüssel für RUNNIT-BETA gebaut. Die Paketprüfung erfasst das Ziel, unerwartete Schlüssel und die Street-Assets. Der geschützte Vercel-Aufruf von `/login` lieferte HTTP 200 mit dem erwarteten Einstiegsskript. Die Vorschau verwendet die bestehende Projektanmeldung bei Vercel. Die RUNNIT-Sitzung liegt getrennt davon im jeweiligen Browserprofil am gleichen Ursprung.

Lokaler Versuch mit genau diesem Webpaket in Chromium bei 390 × 844. Sämtliche Serverzugriffe wurden abgefangen. Ein temporäres Browserprofil wurde zwischen vier Browserstarts beibehalten. Nach einer simulierten Passwortanmeldung erschien beim zweiten Start direkt das angemeldete Profil. Nach Ablauf der künstlich vorgezogenen Gültigkeitsfrist erneuerte der dritte Start die Sitzung einmalig. Nach Abmeldung verlangte der vierte Start wieder Zugangsdaten. Kein Zugriff mit einem echten Konto, keine Garantie über das Löschen der Websitedaten oder eine serverseitige Abmeldung hinaus.

**Bahnsuche.** Im ersten Durchlauf zählte die Prüfung nach der letzten Größenänderung neun statt acht Kartenanfragen. Wann die zusätzliche Anfrage ausgelöst wurde, ließ sich nicht belegen. Jetzt beginnt der Vergleich nach 200 ms ohne weitere Kachelanfrage bei sichtbarer Karte. Die Karte muss bei `pagehide` schon vor dem direkt folgenden `pageshow` aus dem Dokument entfernt sein. Im wiederholten Browserlauf bestand diese Prüfung.

**Zeitkarte.** Beide Ghost-Bahnen müssen vor dem Teilen nachweislich zeichnen. Die Zeitkarte soll Uhr und WebGL-Zeichenaufrufe bis zum manuellen Fortsetzen anhalten. Der erste Test überschritt beim Antippen der Freigabe die Vorgabe von 7,5 s. Der Wiederholungstest nutzt das reguläre Vierteltempo und erlaubt der Eingabe unter Software-WebGL bis zu 20 s. Die Wiedergabe muss vor dem Zieleinlauf pausieren.

Der erneute Kontolauf in Chromium bestand einschließlich Bahnsuche und Teilen beim Ghost mit zwei laufenden Spuren. Die Zeitkarte hielt die Wiedergabe bis zur erneuten Eingabe an. Auch der neue eigenständige Test `node scripts/qa-browser-session.mjs dist` bestand in allen vier Phasen mit der regulären Offline-Fassung. Im Browserworkflow läuft er zusätzlich zur Prüfung des simulierten iOS-Tresors. Sein kurzlebiges Chromium-Profil wird nach dem Versuch entfernt.

Die lokale Testsuite bestand vor und nach der Ergänzung des separaten Browseraufrufs mit 2.732 Fällen in 421 Dateien. Beide Typprüfungen, beide Webpakete, 75 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Die sechs gesichteten GitHub-Aufnahmen von V454 zeigen feste Zielmotive sowie die getrennten Laufbahnen in der Wiederholung. Geräteabnahme, Upload und externer Zugriff bleiben offen.

## V457

[Profil und Abmeldung](review/v457-profil.webp). Links das bisherige Profil bei 390 px, daneben die neue Bestätigung bei 390, 320 und 440 px. Der erste Tipp auf „Abmelden“ öffnete bisher im regulären Profil sofort die globale Abmeldung. Jetzt liegt der Fokus auf „Angemeldet bleiben“. Bei 320 px stapeln sich die Aktionen, bei 390 und 440 px stehen sie nebeneinander. Beide sind über mindestens 46 px Höhe erreichbar. Der Hinweis nennt den Verlust von Entwürfen, Zeiten und Ghosts, die nur für die Sitzung gelten.

Im lokalen Chromium-Versuch mit einem Testkonto bewahrten der Abbruch per Schaltfläche und Escape die gespeicherte Sitzung und stellten den Fokus wieder her. Beim Bestätigen wurde der Dialog vor der absichtlich verzögerten Serverantwort geschlossen. Der Auslöser blieb währenddessen gesperrt. Genau eine Abmeldung mit globaler Reichweite, anschließend neuer Browserstart ohne Sitzung. Die Prüfung umfasst die reguläre Weboberfläche mit simuliertem Server. Keine Aussage über die Keychain auf einem iPhone.

[60-m-Anfragen im Kalender und im Termin](review/v457-termine.webp). Die ersten beiden Aufnahmen zeigen das Verhalten ohne bestätigte Serverfähigkeit, die letzten beiden nach simulierter Freigabe. Zusagen ist nur nach Freigabe möglich. Vorher öffnet „Termin ansehen“ die Details. Bei bereits zugesagten Terminen gelten weiterhin die Zeitgrenzen für den Check-in. Der Browserlauf prüft beide Zustände, die parallelen 50- und 100-m-Termine und das Ausbleiben von GPS-Anfragen. Kein 60-m-Duell auf dem tatsächlichen Beta-Server.

Beide Typprüfungen, beide Webpakete, 2.736 lokale Tests aus 422 Dateien, 75 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Für die iOS-Übergabe wurden die tatsächlichen Shell-Befehle aus beiden nachgelagerten Aufträgen mit lokalen Beispieldateien geprüft. Ein ausgetauschtes Archiv oder ein symbolischer Link wurde vor dem Entpacken abgewiesen. Keine Ausführung der macOS-Aufträge.

Am 18.12.2026 um 18:37 UTC zeigte der Katalog von RUNNIT-BETA weiterhin die begrenzte Realtime-Publikation für Duelle. Die Serverfunktionen `runnit_sprint_capability()` und `duel_replay` fehlten. Keine personenbezogenen Daten gelesen oder Änderungen ausgeführt.

## V458

[60-m-Anfrage und gebuchter Termin](review/v458-termine.webp). Oben links die frühere Ansicht von V457. Daneben die neue Fassung bei 390, 320 und 440 px. Die zweite Reihe zeigt zuerst die Einladung, danach den bereits vereinbarten Termin, jeweils vor und nach simulierter Serverbestätigung. Bei 320 px war „Zusagen“ zunächst mitten im Wort getrennt. Die Schaltfläche behält jetzt ihre Breite und der Browser prüft die tatsächliche Zeilenzahl und Erreichbarkeit.

Die Prüfung läuft in der bestehenden Terminansicht. Im Test führte eine verspätete positive Antwort nach Rückkehr zum Kalender zu keiner Freigabe. Bei fehlender Bestätigung blieben die Aktionen gesperrt. Beim nächsten Versuch verschob die Testantwort den Termin um 15 Minuten. Der Browser hielt die neue Terminantwort zurück und prüfte, dass weder Zusage noch Check-in aktiv waren. Erst nach dem authentifizierten Lesen erschien die neue Zeit mit passender Aktion. URL und Dokument blieben erhalten. Keine GPS-Anfrage, Speicherung privater Termindaten oder schreibende Anfrage.

[PostgreSQL-Prüfung](fresh-database-rehearsal.md#v458) mit leerem, isoliertem Testbestand. 30 Python-Tests für Eingabestand, Umstellung und Wiederherstellung bestanden. Die Prüfung der vorhandenen Beta-Rolle war auf Katalogmetadaten beschränkt. Keine Migration und keine Freigabe für echte 60-m-Duelle.

Beide Typprüfungen, die reguläre und isolierte Webfassung, 75 iOS-Projektprüfungen, 10 paketierte API-Tests und 2.736 lokale Tests in 422 Dateien bestanden. Nach dem CSS-Fix wurden der reguläre und der simulierte 951-Einstieg neu gebaut und der 951-Browserlauf wiederholt. Keine Geräteabnahme.

## V459

[Widersprüchliche Testanmeldung](review/v459-sitzung.webp). Links öffnete V458 bei `/login?next=/profile` das unter einer anderen ID gespeicherte Testprofil. Daneben zeigt V459 beim gleichen Aufruf das Anmeldeformular mit Hinweis. Rechts ist der direkte App-Start bei 390 und 320 px zu sehen. Bei 320, 390 und 440 px lagen beide Aktionen vollständig im Bild und waren in der Mitte antippbar.

Die reguläre App gleicht die lokale Konto-ID mit dem JWT-Feld `sub` ab und prüft das Format der Sitzungskennung und die Gültigkeitsdauer laut SDK. Signatur und Zugriffsrechte prüft der Server. Ein fehlerhaftes erstes Ereignis lässt das laufende Lesen zu Ende gehen. Spätere widersprüchliche Ereignisse führen erst nach Verlassen des SDK-Callbacks zur Nachprüfung. Auch danach muss eine verspätete Meldung zum aktuellen Speicherstand passen. Abmeldung bleibt sofort wirksam.

`node scripts/qa-browser-session.mjs dist` verwendet ein temporäres Chromium-Profil und simulierte Antworten. Bei abweichender ID erschienen weder Profilname noch private REST-Abfragen. Der gespeicherte Eintrag blieb unverändert. „Zur Anmeldung“ öffnete das Passwortformular. Nach Wiederherstellung des ursprünglichen Testeintrags durch das Prüfskript funktionierte „Erneut versuchen“. Über vier Browserstarts hinweg gab es eine Passwortanmeldung, eine Token-Erneuerung und eine bestätigte Abmeldung. Die separate iOS-Simulation mit `STREET_QA_LOGIN_RETRY=1` erhielt den Eintrag bei HTTP 503 und erneuerte ihn nach erneutem Versuch.

2.749 lokale Tests in 422 Dateien, beide Typprüfungen, beide Webfassungen, 75 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Keine echte Keychain, keine Prüfung einer laufenden Vercel-Sitzung, keine Änderung der Serverlaufzeit und keine Geräteabnahme.

## V460

[Direkter Profilaufruf und Passwortanmeldung](review/v460-profil.webp) jeweils vor und nach der Änderung. Bei derselben widersprüchlichen Testanmeldung erschien zuvor auf `/profile` ein Gastprofil. Jetzt bietet die reguläre App dort einen erneuten Versuch an. „Zur Anmeldung“ behält das Profil als erlaubtes Ziel. Der bestehende Pfad für Rückrufe, Wiederherstellungslinks und ältere Profile bleibt unverändert.

Der Chromium-Test mit lokalem SDK-Speicher prüfte die neue Taste „Sitzung erneut prüfen“ bei 320, 390 und 440 px Breite. Die Taste verschwand bei Eingabe in eines der beiden Felder sowie auf der Registrierungsseite. Beim Fehlversuch blieb die Zieladresse erhalten. Nachdem das Prüfskript den ursprünglichen Sitzungseintrag wiederhergestellt hatte, führte der nächste Versuch im selben Dokument zum angemeldeten Profil. Die abschließende Browserprobe prüfte den Profilnamen „AeroPilot“ und schloss „OtherPilot“ aus. Beim erneuten Start mit widersprüchlichem Eintrag erfasste sie keine REST-Anfrage. Eine weitere Passwortanmeldung war dafür nicht nötig. Nach bestätigter Abmeldung und Neustart erschien wie vorgesehen das Gastprofil.

Regulärer und isolierter Webbuild, beide Typprüfungen, 2.749 lokale Tests in 422 Dateien, 75 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Auch die separate 503-Probe mit simulierter iOS-Speicherung bestand. Die Tests verwenden synthetische Konten. Reale Geräte, Anmeldung auf Vercel und Verfügbarkeit auf TestFlight sind damit nicht geprüft.

## V461

[1v1 über 60 m im regulären Rennmenü](review/v461-duell.webp). Von links nach rechts zeigt die Chromium-Reihe den bisherigen Umweg zur Rangliste aus V458, die direkte Prüfung in V461, die fehlende Bestätigung bei 320 px, die laufende Prüfung bei 440 px und den Kartenzugang nach simulierter Bestätigung bei 390 px.

Bei ausbleibender Freigabe blieb die Taste bei 320, 390 und 440 px erreichbar. Die Probe hielt eine positive Antwort zurück und wechselte die Auswahl auf 50 m. Zurück bei 60 m blieb die Karte gesperrt. Erst eine neue bestätigte Abfrage zeigte den Link zur Karte mit 60 m. URL und Dokument blieben erhalten. Keine Ranglistenabfrage, GPS-Anfrage oder Rennspeicherung durch diese Aktion. Auch der lokale Ghost nach Neustart sowie die Kalenderprobe für Anfragen und vereinbarte Termine bestanden. Die Abnahme auf RUNNIT-BETA bleibt offen.

Regulärer Webbuild, Variante für den bisherigen 951-Server und isolierte Street-Vorschau, beide Typprüfungen, 2.749 lokale Tests in 422 Dateien, 75 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Keine Änderungen am Datenbankbestand oder an TestFlight.

## V462

[Anmeldung zum 1v1](review/v462-einstieg.webp). Die leere 60-m-Rangliste öffnet über „Zum 1v1 anmelden“ das reguläre Passwortformular. Die gefüllte Rangliste verwendet den oberen 1v1-Link. Beide Wege führen nach der Anmeldung auf die Karte mit 60 m. Die Probe kontrolliert die erlaubte Rückkehradresse einschließlich Entfernung des Testeinladungsparameters, die ausgewählte Taste im Startdialog und dessen Abbruch ohne Duellanlage. Für 50, 60 und 100 m unterscheiden die Rendertests Gast und angemeldetes Konto ohne öffentliche Zeit.

[Ergebnis und Replay in der City-Demo](review/v462-city.webp). Links der 1v1-Bildbeleg des V461-Workflows, daneben die lokal gerenderten Ansichten aus V462 für 1v1 und Ghost und beide vergrößerten Replays. Die ursprüngliche Prüfung konnte während des asynchronen Wechsels noch die vorige Niederlage auswählen. Der Fehler trat in der lokalen Diagnose nicht erneut auf. Die korrigierte Probe wartet auf die ausgewählte Lauf-ID und die zugehörige Spur. Nach dem Dekodieren prüft sie das Hintergrundbild am aktuell verbundenen Element. Die Kontrollen von Niederlage, Bildmotiv, fehlendem 3D-Modell im Titelbild, Profilmodellen im Replay und beiden Endzeiten bleiben erhalten.

Beide Chromium-Proben bestanden lokal. Vor der Passworteingabe gab es weder GPS-Einzelanfragen noch Standortabos. Die Karte verwendete ausschließlich Testkoordinaten und synthetische Kartenkacheln. Regulärer und isolierter Webbuild, beide Typprüfungen, 2.750 lokale Tests in 422 Dateien, 75 iOS-Projektprüfungen und 10 paketierte API-Tests bestanden. Kein TestFlight-Upload und kein Nachweis einer 60-m-Freigabe auf RUNNIT-BETA.

## V463

Im [GitHub-Test zu V462](https://github.com/Tokioace/Runnit/actions/runs/50394327318/job/155480255176) fand die Probe nach dem URL-Wechsel noch eine Taste zur Sitzungsprüfung. Der Router kann die Adresse vor dem Wechsel des Formulars ändern. Die Probe wartet nun auf das sichtbare Feld „Anzeigename“ und die Taste „Konto erstellen“ im Registrierungsbereich. Sie prüft die Passwortart und verlangt weiterhin genau null Tasten „Sitzung erneut prüfen“. Beim Rückweg müssen Anmeldeformular, bisheriges Profilziel und erneute Sitzungsprüfung zurückkehren. Es wird keine Registrierung abgeschickt.

Drei lokale Chromium-Durchläufe gegen denselben regulären V462-Build bestanden, zweimal ohne Bildschirmaufnahmen wie in der CI und einmal mit Aufnahmen bei 390 px für beide Formulare. Jeder Durchlauf umfasste vier Browserstarts, verweigerte die fehlerhafte Profilzuordnung, stellte das Testkonto wieder her, erneuerte die Sitzung und bestätigte die Abmeldung. Kein neuer App-Build und keine Aussage zur Verfügbarkeit auf TestFlight.

## V464

[Vergleich im regulären Chromium-Build](review/v464-termin.webp). Links die Anmeldung in der Rangliste vor und nach der Änderung bei 320 px. „Ranglisten-Login“ kehrt zur gewählten Rangliste zurück. Die 1v1-Anmeldung führt zur Karte. Der Test prüft beide Linkziele und die gemeinsame Zeile bei 320 und 390 px. Er durchläuft die beiden Duellwege über eine leere und eine belegte Rangliste bis zum 60-m-Entwurf. Vor der Anmeldung keine Standortabfrage, kein Standortabo und beim Öffnen kein Schreibzugriff auf Duelle.

Rechts der private Termin bei 390 px mit simulierter Serverantwort. Der beim Öffnen verschwundene Kalendereintrag führt in einen leeren Entwurf. Nach Eingabe einer Uhrzeit über 50 m lässt sich 60 m wieder auswählen. Bei fehlender Funktion und während des verzögerten Terminabrufs bleibt der Versand gesperrt. Nach Bestätigung, Kontoprüfung und aktueller Kontaktabfrage zeigt der Entwurf die gleiche Uhrzeit. Der Browser prüft beide Zustände auch bei 320 px. Beim Verlassen oder Ausblenden werden Eingaben verworfen. Die Zeitdarstellung im Eingabefeld folgt dem Testbrowser.

Vor einer Umstellung von 951 müssen beide Datenbanken den [Eingangstest](fresh-database-rehearsal.md#v400) bestehen. Die lokale Prüfung mit simuliertem psql verweigert jetzt auch den Vergleich bei falschen Werten im ersten oder letzten Quellabruf sowie bei fehlerhafter, doppelter oder unvollständiger Antwort der Kopie. Nur die isolierte PostgreSQL-Probe entzieht einer dritten Testkopie das Ausführungsrecht der Sitzungsfunktion und erwartet einen Fehler im zehnten Feld.

Lokal bestanden TypeScript, beide Webbuilds für die Browserproben, 2.750 Tests in 422 Dateien, 75 iOS-Projektprüfungen, zehn API-Tests über die lokale HTTP-Schnittstelle, 32 Sprint- und 16 weitere SQL-Paketprüfungen. Kein Test mit echten Konten, kein realer Restore, kein signiertes Paket und keine Geräteabnahme.

## V465

Öffentlicher 1v1-Entwurf auf der Karte. Nach dem Wechsel zu 50 oder 100 m lässt sich 60 m für die manuelle Serverprüfung erneut wählen. Die blaue Taste fragt nur die Fähigkeit des Servers ab. Nach Bestätigung wird die Veröffentlichung 420 ms lang gesperrt. Ein Kontowechsel, ein laufendes Duell, das Schließen oder ein Distanzwechsel verwerfen verspätete Antworten. Bei schlechtem oder altem GPS betont Lime die Aktualisierung, Silber die weiterhin mögliche Planung.

Die Detailrangliste übernimmt beim Wechsel der Reiter und beim Neuladen die aktive Distanz aus einer neu aufgebauten Adresse. Über die Anmeldung sind nur die sechs vollständigen Ziele für Wertung und Rivalen mit 50, 60 oder 100 m erlaubt. Keine Einladung oder Koordinate gelangt in den Rückweg. Der Archivaufruf öffnet keine neue 75-m-Challenge.

Beim Wiederöffnen des Profils nach einem Lesefehler hält die App die Daten verdeckt. Die Prüfung mit dem echten Supabase-SDK und einem simulierten 951-Tresor lehnt einen Lesezugriff nach dem zweiten Start ab. Der erneute Zugriff liefert dieselbe erneuerte Sitzung ohne weiteren Netzaufruf oder Änderung des gespeicherten Werts. Die Chromium-Probe verlangt zusätzlich die wiederhergestellte 60-m-Bestzeit und den getrennten Archivlauf, danach eine vollständig abgemeldete Ansicht.

Lokal bestanden TypeScript, beide regulären Testkonfigurationen, der Street-Build, 2.760 Tests aus 424 Dateien, 75 iOS-Projektprüfungen, zehn API-Tests im Prozess ohne HTTP sowie 33 Sprint-, 16 Release- und elf weitere Prüfungen für das Rivalen-Upgrade. Die Browserproben für die Karte, die Wiederaufnahme des Profils und die Rangliste sowie die isolierte PostgreSQL-Gegenprobe stehen beim Speichern noch aus. Keine reale Messung und kein Apple-Upload.

## V466

[Creator und Wiederaufnahme](street-studio.md#v466). Die neue Probe schlug beim raschen Wechsel der Oberteile im alten Hook fehl. Nach der Korrektur bestanden alle vier Fälle. Bei einem zweiten Prüflauf mit absichtlich nicht verfügbarer Vorschau fiel der fehlende Wiederholungsversuch für eine neue Auswahl auf. Die Wiederholung ist jetzt pro Auswahl begrenzt.

Lokal bestanden 2.764 Tests aus 425 Dateien, TypeScript, beide regulären Testkonfigurationen, der Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Für Chromium verlangt die reguläre 100-m-Probe beim Wiederöffnen des angehaltenen Ghost-Replays genau einen Abruf des Zoe-Modells und bei erneutem Speichern desselben Looks dasselbe WebGL-Programm. Nach einem echten Wechsel im zweiten Testfenster muss Zak an derselben Zielzeit erscheinen. Der Browsernachweis steht beim Speichern noch aus. Keine gemessene Zeitersparnis auf einem iPhone.

## V467

Im Anmeldeformular steht ein angeforderter Code nach einer Korrektur der Adresse sofort wieder zur Eingabe bereit, sobald die ursprüngliche Empfängeradresse wieder stimmt. Ein Adresswechsel oder das Öffnen des Passwortformulars leert auch sechs bereits eingetragene Ziffern. Empfänger und 60-Sekunden-Sperre bleiben währenddessen im selben Formular erhalten. Die Browserprobe verlangt eine einzige Versandanforderung, ein leeres Eingabefeld nach der Rückkehr und anschließend die erfolgreiche Anmeldung mit dem ursprünglichen Testcode.

Im 1v1-Verlauf wurden bei 8.004 und 8.015 gespeicherten Millisekunden bisher 8,00 und 8,02 Sekunden neben einem Vorsprung von 11 ms angezeigt. Liste, schnellster Lauf, Zielansicht und eigener Kartentext zeigen bei diesem Paar 8,004 s für die eigene Zeit. Die Zielansicht zeigt außerdem 8,015 s für das Gegenüber. Unveränderte Messung und Speicherung. Die Browserprobe umfasst 1 und 11 ms Vorsprung sowie 1,011 s Rückstand.

[Die Duellkarte](street-art-review.md#v467) behält beim Auswählen der noch unbestätigten Distanz das Schloss. Bei 320 und 390 px prüft Chromium, ob der aktive Schalter beim erneuten Prüfen gleich aussieht und sich nach der Freigabe unterscheidet.

Lokal bestanden 2.764 Tests aus 425 Dateien, TypeScript, beide regulären Testkonfigurationen, der Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests im Prozess ohne HTTP. Die neue Browserprobe und das neue Vergleichsbild sind noch offen.

## V468

[Offline-Bau für die Kontoprüfung](ios-native-preview.md#v468). Der neue Vite-Test reproduzierte den enthaltenen Testtext trotz ausgeschalteter Seiten. Mit der Korrektur bleibt der Text bei fehlendem und ausgeschaltetem Schalter aus dem kompilierten Modul entfernt und bei eingeschalteten Testseiten enthalten. Die drei nativen Vorschauvarianten leeren mitgegebene Textdaten. Die Offline-Kontoprobe bleibt ein eigener temporärer Build ohne Zugang zu einem echten Projekt.

Lokal bestanden 2.766 Tests aus 425 Dateien, TypeScript, beide regulären Testkonfigurationen, Street-Build, die temporäre Paketprüfung mit synthetischen Seiten, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Der Browserlauf für V467 und V468 steht aus.

## V469

Bei 8.004 gegen 8.015 ms muss das eigene Replay auch ohne geteilte Spur 8,004 s anzeigen. Nur die erforderliche Genauigkeit geht an die Einzelansicht. Die Dauer endet bei der eigenen Ankunft. Die isolierten Tests umfassen auch einen Abstand von 1.011 ms. Die vorhandenen Zielbilder und gespeicherten Profil-Looks bleiben erhalten.

Der Browserfall prüft nach Widerruf zusätzlich den letzten Zeitknopf. Bei gemeinsamer Freigabe werden beide Flaggen bei 5,25 s im Verfolgungsabschnitt mit 320 und 390 px Breite auf Platz, Trefferfläche und Zielsprung geprüft. Das ist noch kein Browserergebnis für V469.

Lokal bestanden 2.768 Tests aus 425 Dateien, TypeScript, beide regulären Testkonfigurationen, Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Die nachgeschärfte Browserprüfung wurde syntaktisch geprüft.

## V470

Die isolierten SQL-Proben verlangen bei Weitergabe der Ausführung, zusätzlichen Lesern oder Dienstzugriff auf die Duelluhr `unexpected-grants`. Die Prüfsummen der Funktionskörper bleiben unverändert. Die zusätzliche Rolle in der kleinen Duellumgebung hat kein Login. Die Testvorgabe für Standardrechte bleibt außerhalb der Installationsskripte.

Lokal bestanden 20 Prüfungen zum 951-Eingang, sechs zum Upgrade, neun zur Wiederherstellung, 16 zur Schemavorbereitung und elf zur Kontaktprobe. Außerdem bestanden TypeScript, beide regulären Testkonfigurationen, der Street-Build, 2.768 Tests aus 425 Dateien, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Die isolierte Ausführung dieser SQL-Änderungen unter PostgreSQL 17 in GitHub steht aus.

## V471

Im zweiten Start des 951-Testkontos verzögert der Browsertest die iOS-Brücke. Vor deren Bereitstellung müssen der Anmeldehinweis und ein erfolgloser Wiederholungsversuch ohne Kontoabrufe und ohne sichtbares Profil möglich sein. Danach dieselbe Sitzung mit den privaten 60-m- und archivierten 75-m-Zeiten prüfen. Die zuvor vorhandene Probe für einen Lesefehler nach dem Seitenwechsel bleibt bestehen.

Das kleine Replay bezeichnet den Sprung zu den letzten 1,5 Sekunden vor dem ersten Zieleinlauf mit „Ziel 0,25×“. Denselben Hinweis erhält die zugängliche Beschreibung. Im Browser bei 320 und 390 px auf getrennte Bedienflächen, sichtbare Beschriftung und Platz für die Zeitleiste prüfen. Die Spielgeschwindigkeit im übrigen Rennen ändert sich dadurch nicht.

Lokal bestanden 2.770 Tests aus 425 Dateien, TypeScript, beide regulären Testkonfigurationen, Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Die Anmeldesimulation findet auch im neuen regulären Paket alle vier erwarteten Stellen für den simulierten lokalen Ursprung. Der ergänzte Browserfall wurde syntaktisch geprüft. Browserausführung, VoiceOver und Geräteabnahme bleiben gesonderte Schritte.

## V472

Im regulären 1v1 hat die Ansicht bei ungeklärter Speicherung bisher einen Ersatznamen und zwei Striche angezeigt. Die eigenen Angaben bleiben bis zur Bestätigung offen. Die fehlende Gegenzeit ist nur nach erfolgreichem Lesen der eigenen Zeit bei laufendem Duell als „Zeit steht aus“ gekennzeichnet. Bei Lesefehlern erscheint „Status unbekannt“. Bereits bestätigte Zeiten, die Freigabe des Replays und die Prüfung auf ein vollständiges Ergebnis bleiben unverändert.

Der Browsertest deckt verlorene Speicherantworten, wiederholte Abruffehler, Erholung und zwei um eine Millisekunde versetzte Zieleinläufe ab. Er hält den simulierten Abruffehler bis zum Ende der Aufnahme aufrecht, damit das reguläre Aktualisierungsintervall die Meldung während des Tests nicht ersetzen kann. Die Hinweise werden im Hoch- und Querformat auf Überlauf und abgeschnittenen Text geprüft.

Lokal bestanden 26 gezielte Prüfungen der Aktualisierung und insgesamt 2.771 Tests aus 425 Dateien, TypeScript, beide regulären Testkonfigurationen, Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Die beiden Browserskripte wurden syntaktisch geprüft. Der Browserlauf für V469 bis V472 steht aus.

## V473

Der Kalender unterscheidet automatisches Laden, eine unterbrochene Verbindung und einen fehlgeschlagenen Abruf mit manuellem Wiederholen. Im zweiten Fall ist die Taste deaktiviert. Die Karte und die Liste der offenen Duelle übernehmen die Distanz als Vorgabe zum Erstellen. Die Liste zeigt weiterhin alle zulässigen Sprintdistanzen. Die Browserprobe wartet zusätzlich auf die 100-m-Antwort und deren Anzeige.

Lokal bestanden 2.772 Tests, TypeScript, die beiden regulären Webkonfigurationen, Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Für V472 bei `28ad4890` stimmen [iOS-Eingaben 1.1 (1238)](https://github.com/Tokioace/Runnit/actions/runs/50413921948) und [SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50413921975) mit dem jeweiligen Prüfpaket überein. Fünf der sechs GitHub-Prüfungen waren erfolgreich. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50413921993) beobachtete 174 statt 166 ms nach dem Pausieren. Kein Upload oder Datenbankwechsel.

## V474

Unter dem installierten Supabase-SDK führte eine unvollständige erste Antwort mit leerem Nutzerobjekt zu Löschaufrufen für Sitzung, PKCE und Nutzer. Der Adapter weist ungültige Antworten zurück, bevor sie die automatische Bereinigung auslösen. Die Formatsperre gilt nur für die Sitzung. Sie verändert weder den Speicherschlüssel noch den Zeitstempel. Gleichzeitige Aufrufer teilen eine zeitlich begrenzte Vorprüfung. Ein verspäteter Abschluss nach Ablauf darf keinen Client erstellen. Ein echtes Fehlen und eine echte Ablehnung der Erneuerung durch Auth bleiben gesonderte Fälle.

Die SDK-Proben decken die erste abgewiesene und eine unvollständige Leseantwort ab. Die Prüfung zur Schlüsselspeicherung auf einem gesperrten iPhone und das Verhalten bei einem erst nach der Vorprüfung dauerhaft ausfallenden Gerät bleiben offen. Lokal bestanden 2.774 Tests, TypeScript, beide regulären Testkonfigurationen, Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP.

## V475

In der simulierten Aufnahme nach 8,1 s steht der Läufer bei rund 83 m und sein Ghost bei 50 m. Die Anzeige nennt jetzt den Ghost als etwa 33 m hinter dem Läufer. Innerhalb der bisherigen Unsicherheit bleibt der Abstand offen. Karte, Vergleich und Ansage nutzen dieselbe Differenz. Für die projizierte Zielmarke zählen die freie Fläche zwischen den Start- und Zielbeschriftungen, der Auslauf und der Platz neben den Kartenwerkzeugen. Die Browserprobe misst bei 320 und 390 Pixeln die gerenderten Abstände inklusive des CSS-Pseudoelements.

Lokal bestanden 2.778 Tests, TypeScript, beide regulären Testkonfigurationen, Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Die Nachher-Aufnahmen fehlen noch.

## V476

Seit dem 19.12. sieht der Eigentümer für Sprints ausschließlich 50, 60 und 100 m vor. Selbst private 75-m-Ergebnisse dürfen nicht als Archiv angeboten werden. Historische Nachweise in V475 und früher dokumentieren den alten Stand. Der Import prüft weiterhin Eigentümer, Messwerte, Rennpaar und offene Speicherbestätigung. Vor der Anzeige und Auswertung werden ausgemusterte Ziele ausgeschlossen. Die Messdistanz eines gültigen Laufs und die Länge einer frei erstellten Route bleiben unverändert. Konten mit ausschließlich alten Sprints erhalten den Ersteinstieg. Eine alte Einladung oder ein offenes Duell darf die Abmeldung oder einen neuen Lauf nicht dauerhaft blockieren. Keine Wertung in einer Ersatzdistanz und kein automatisches Löschen.

Die Regressionen betreffen Verlauf und Direktlinks, Ghost und Replay, Profil und DNA, Wochenkilometer, Rivalen, Medaillen, Karte, Rangliste, getrennte Konten und das Upgrade von 951. Die frühere 951-App liefert ausschließlich den Ausgangsbestand. Die aktuelle Oberfläche muss auch nach dem Neustart ohne alte Distanz, Zeiten und Archivwahl auskommen. Neue 60-m-Zeiten separat prüfen. Auch der isolierte Street-Dienst muss alte Sprint-IDs aus der Wiederholung und den Rekorden ausschließen. Zusätzlich setzt die Replay-Uhr den letzten Stand beim Öffnen der Zeitkarte synchron mit der Pause. Ein Test bildet die in V472 beobachteten 166 und 174 ms nach. Die Browserprüfung verlangt unverändert stillstehende Zeit und beide Bahnen.

Lokal bestanden 2.794 Tests aus 426 Dateien, TypeScript, beide regulären Testkonfigurationen, der Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP. Der Paketschutz hat eine erste Variante des Duellziels wegen des isolierten Webtransports zurückgewiesen. Mit der direkten Prüfung des Build-Modus entfernt der Compiler diesen Zweig wieder. Die Schutzprüfung wurde nicht gelockert. GitHub-Prüfung, iPhone-Update und externe Verteilung stehen aus.

## V477

Die Web- und iOS-Freigabelisten enthalten jeweils sechs Kombinationen aus Ghost oder Duell und den drei Sprintzielen. Ein alter Zielwert darf auch bei passendem Dateinamen keinen Export auslösen. Die gemischte Browserprobe legt den ausgemusterten Lauf vor die aktuellen Läufe, damit er keinen der ersten beiden Profilplätze belegen kann.

Die ursprüngliche 951-Bibliothek und die aktuelle App müssen die beiden gespeicherten Paare weiterhin korrekt lesen. Aus zwei Testduellen wertet nur die aktuelle App ausschließlich das aktive Duell. Die eigene Rohzeit des zweiten Rennens bleibt unverändert. Lokal bestand der Vergleich beider Bibliotheken mit vier synthetischen Eingaben. Der erneute PostgreSQL-Lauf bleibt erforderlich. 2.795 Tests, TypeScript, beide regulären Testkonfigurationen, der Street-Build, 75 iOS-Projektprüfungen und zehn API-Tests ohne HTTP bestanden lokal. Swift ist hier nicht installiert.

## V478

Die Abfragen für die Ranglisten nehmen nur 50, 60 und 100 m an. Die Filter liegen vor der Berechnung sämtlicher Kennzahlen. Gleiche Regeln gelten für das frische Schema und die fünf geprüften Lesefunktionen des 951-Upgrades. Originale, Signaturen, Rohdaten und Bestätigungen laufender Übertragungen bleiben erhalten.

Die isolierte SQL-Probe erwartet pro Konto zwei gespeicherte Ergebnisse und genau ein gewertetes Duell. Höhere Messspitzen des ausgemusterten Rennens werden nur innerhalb der zurückgerollten Testtransaktion gesetzt. Die Probe prüft fünf Phasen vom ersten Opt-in bis zum letzten Widerruf aus Sicht beider Konten und eines Gasts, sechs Kennzahlen, regionale und globale Wertung, Elo sowie abgelehnte alte Abfragen. Für den Lasttest bleiben 10.620 Ergebniszeilen bestehen, davon 7.120 aus 3.560 gültigen Duellen.

Lokal bestanden 63 Python-Tests zu Eingaben, Upgrade, Wiederherstellung, Freigabeprobe und Rivalen. Die PostgreSQL-Prüfung in GitHub steht beim Erstellen des Commits aus. Die Datenbank der Beta bleibt unverändert.

## V479

Bei Duellen entscheidet die Zieldistanz des verknüpften Duells. Bei Trainings, der Abfrage ohne optionale Beschleunigung, früheren eigenen Duellzeiten und den sechs letzten Ghost-Läufen gilt derselbe Filter vor dem Limit. Das bisherige Prüfen der einzelnen Antworten bleibt aktiv. Eine simulierte Abfrage mit 150 neueren ausgemusterten Sprints und einem gültigen Ergebnis prüft die tatsächliche Ladelogik und die Auswahl der angeforderten Duell-IDs.

Die Testkopie für iOS akzeptiert die neuen Projektionen und prüft getrennt den Zugriff des Eigentümers auf die unveränderten 951-Rohdaten. Nach der Wiederanmeldung und nach einer Token-Erneuerung müssen die neuen Filter gesetzt sein. Lokal bestanden 2.797 Tests in 426 Dateien, TypeScript, beide regulären Testkonfigurationen, Street-Build, zehn API-Tests ohne HTTP und 75 iOS-Projektprüfungen. Keine Aussage zu TestFlight oder zur Freigabe auf RUNNIT-BETA.

## V480

Um 00:22 UTC bestätigte die lesende Prüfung alle 18 Eingangsbedingungen für das bisherige 951-Schema auf RUNNIT-BETA. Die neue App ruft dort keine übergreifende öffentliche Wertung ab. Der Tab Bilanz zeigt den eigenen Verlauf. Die beiden bisherigen Bestzeitlisten zeigen keine gemischte Anzahl an Duellen. Die Rangfolge bei identischen Zeiten bestimmt weiterhin der Server, dessen bisheriges zweites Sortierkriterium die Anzahl aller Rennen ist. Erst das geprüfte Einspielen der überarbeiteten SQL-Funktionen beseitigt auch diesen Einfluss. Die App berechnet keinen eigenen öffentlichen Rang.

Lokal bestanden 2.798 Tests in 426 Dateien, TypeScript, beide regulären Testkonfigurationen, Street-Build, zehn API-Tests ohne HTTP und 75 iOS-Projektprüfungen. Der Vergleich mit vier synthetischen Kontoeingaben in der ursprünglichen und der aktuellen Bibliothek bestand ebenfalls. Der neue Browserfall wechselt vor einer Freigabe zwischen Rekorden und Bilanz und verbietet Aufrufe der alten Gesamtwertung. GitHub-Prüfung bei Erstellung ausstehend. Kein Serverwechsel oder Apple-Upload.

## V481

Für [V480](https://github.com/Tokioace/Runnit/commit/909b6d63a62d96c4c30bd8a1457c006ce3395040) bestanden [beide SQL-Jobs](https://github.com/Tokioace/Runnit/actions/runs/50419428657). Das gemischte Konto behält beide ursprünglichen Duelle. Die aktuelle Wertung enthält nur das 60-m-Duell mit einer Elo-Änderung um 16 Punkte je Richtung. Der Lasttest bestätigt 3.560 gewertete Duelle mit 123 Teilnehmern, davon 122 mit Freigabe. Die drei Dateien des GitHub-Prüfpakets stimmen byteweise mit dem lokalen Paket überein. Das [iOS-Prüfprojekt 1.1 (1240)](https://github.com/Tokioace/Runnit/actions/runs/50419428538) bezieht sich auf den synthetischen PR-Stand defd410b. Apple-Signierung und Upload wurden übersprungen.

Die beiden CodeQL-Hinweise zum automatischen Einfügen von Semikolons betreffen nur die neuen Diagnosetests. Nach expliziten Anweisungsenden bestanden die 35 betroffenen Fälle sowie die gesamte lokale Suite mit 2.798 Tests in 426 Dateien. Keine Änderung der laufenden Beta.

Alle sechs GitHub-Prüfungen von V480 waren erfolgreich. Im [Chromium-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50419428636) bestanden die Wechsel zwischen persönlicher Bilanz und beiden Bestzeitlisten auf dem simulierten 951-Server sowie die Prüfungen von Anmeldung, Upgrade, Verlauf, Statistik und Profil. Sichtprüfung der gerenderten Ansichten auf 390 Pixel Breite gegen V468 und V476 ergab drei Sprintfilter und die separate Streckenauswahl. Der frühere Archivfilter und der zusätzliche Rekord im Verlauf fehlen. Keine Abnahme am iPhone.

## V482

V481 bestand alle sechs Prüfungen in GitHub. Für V482 bestanden lokal 2.809 Tests in 428 Dateien, 75 iOS-Projektprüfungen und 10 paketierte API-Tests im Prozess. TypeScript für iOS, regulärer Build, 951-Probe und Street-Build liefen durch. Ein separater, danach entfernter Build mit fiktivem Schlüssel und Testtexten enthielt die drei Seiten und den Antrag ohne Freigabenachweis im JavaScript. Keine Serververbindung in diesem Probelauf. Eine unabhängige Prüfung fand die Gefahr einer Protokollausgabe. Erst der ausgewählte Build liest jetzt maskierte Werte. Zusätzliche Felder, falsche Projektreferenz, abweichende Dokumente, ungeprüfter Commit und ausbleibende Sprint-Bestätigung brechen die jeweilige Prüfung ab.

Die neuen Browserfälle prüfen die Überschrift von Street Routes bei 402 und 320 Pixeln, einen unterbrochenen Replay-Download sowie das Lesen nach Wiederverbindung, offene Entwürfe und entzogene Mitgliedschaft im Crew-Chat. Die lokalen Creator-Tests verwenden nachgebildete Grafikobjekte. Browser, GPU am Gerät, Freigabe der Texte, Bearbeitung echter Anträge, gehostete Sprint-Kennung, 951-Signatur und TestFlight sind damit nicht nachgewiesen.

## V483

Bei [V482](https://github.com/Tokioace/Runnit/actions/runs/50426151432) wartete der Crew-Test nach dem Zurückblättern auf die neueste Seite. Er scrollt dafür jetzt ausdrücklich ans Ende. Der gesperrte Download des Replay-Players verhinderte bereits den Lobby-Aufbau. Im gebauten JavaScript importierte RaceCountdown den Player über die geteilte Ergebnisansicht statisch. Im neuen Paket gibt es nur noch dynamische Zugriffe. Der Test blockiert weiterhin die echte JavaScript-Datei. Neu ist die Rückkehr zur Karte bei einem blockierenden Altduell. Auf der Karte darf dabei kein Startangebot erscheinen. Die Aufnahme ins reguläre Testprogramm setzt kein altes Rennen frei.

Lokal bestanden 2.809 Tests in 428 Dateien, 76 iOS-Projektprüfungen, 10 API-Tests im Prozess, iOS-TypeScript, regulärer Build, 951-Probe und Street-Build. Der signierte Kandidat muss das TestFlight-Merkmal selbst führen. Die alte App-ID darf nicht im Protokoll stehen. Am 19. Dezember um 01:35 UTC trafen alle 18 Eingangsbedingungen für den alten Server zu. Die lesende Katalogprüfung um 01:40 UTC fand die Tabelle für Löschanträge mit Zeilenschutz. Die Sprint-Kennung, gemeinsame Replays, Kontakte, Duellpläne, Eingang und Crew-Chat fehlten. Keine Installation oder Änderung auf RUNNIT-BETA. Die neue Browserprüfung, visuelle Abnahme, reale Löschbearbeitung, Signatur und Auslieferung bleiben offen.

## V484

In der isolierten Probe dieselben zwei Konten zunächst nur über die frühere Distanz verbinden. Die App darf daraus weder einen privaten Rivalen noch eine Anfrage, eine Sperre oder einen neuen Zieleinlauf ableiten. Im gemischten Verlauf zählt das jüngste gültige Duell. Die bereits gespeicherte Antwort auf einen wiederholten Zielaufruf bleibt dieselbe. Nach dem Wechsel auf 60 m die Bestätigung und die Historie beider Teilnehmer prüfen. Die Vorprüfung vergleicht auch die private Hilfsfunktion und ihre Rechte.

Lokal bestanden 2.809 Tests in 428 Dateien, 64 Python-Prüfungen der Skripte und die Shell-Syntaxprüfung. V483 hat den unterbrochenen Replay-Download und die Rückkehr aus einem blockierenden Altduell in den Chromium-Proben bestanden. PostgreSQL für V484 und die unabhängige Wiederherstellungsprobe auf Basis der echten 951-Installation stehen zum Zeitpunkt des Commits noch aus. Keine Änderung der gehosteten Datenbank oder der Apple-Verteilung.

## V485

V484 hat beide [isolierten PostgreSQL-Prüfungen](https://github.com/Tokioace/Runnit/actions/runs/50429049941) bestanden. Das zugehörige Installations- und Rücksetzpaket stimmt mit dem Quellcode überein. Nach dem Wechsel in der isolierten Kopie lagen für beide Konten die ursprünglichen Belege und genau eine aktive Duellwertung vor. Der Prüfstand umfasste auch Freigabe und Widerruf der beiden 60-m-Spuren. RUNNIT-BETA blieb unverändert.

Die vorherigen Browserprüfungen in [V483](https://github.com/Tokioace/Runnit/actions/runs/50426850472) bestanden. Im Bildvergleich mit V480 ist der Titel Street Routes beim ersten Bild in voller Helligkeit sichtbar. Beide 60-m-Einzelläufe zeigen in Start und Bewegung dieselben Looks wie die jeweiligen Creator. Die beiden Bahnen der zweiten Probe verwendeten andere, dort separat festgelegte Profil-Looks. Auf den statischen Zielbildern erscheinen keine neuen Modelle.

Für V485 lokal 2.814 Tests in 428 Dateien, 76 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und die drei Web-Builds geprüft. Die neuen Chromium-Fälle betreffen den ausbleibenden und verspäteten 951-Beleg ohne erneutes Senden, zwei identische Zeiten neben einer um eine Millisekunde langsameren Zeit, die Abschnittsmarkierung und den Widerruf nach Schließen des Zielbilds. Ausführung im PR und visuelle Gegenprobe stehen beim Commit noch aus. Keine signierte Geräteprüfung.

## V486

Auf der Karte nur 50, 60 und 100 m als Sprintziele annehmen. Im simulierten 951-Abruf ein gültiges 60-m-Angebot mit einer alten, einer leeren, einer fehlenden, einer als Text gelieferten und einer Nulldistanz mischen. Die Suchradien enthalten absichtlich vermeintlich passende Meterwerte. Vor und nach der Vertragsbestätigung genau ein Angebot und ausschließlich dessen Gastgeber abfragen. Die lokale Realtime-Probe prüft das Entfernen, das spätere Wiedererscheinen und die Ersatzabfrage. Keine Änderung der Streckenerzeugung.

Die [Browserprüfung für V485](https://github.com/Tokioace/Runnit/actions/runs/50429636087) bestand die gesperrte Wiederholung eines alten Zieleinlaufs, meldete aber einen Überstand im 60-m-Vergleich. Die Markierung hatte rechts drei Pixel negativen Abstand. Sie endet nun innerhalb der Zeile. Breitenprüfung für den aktuellen Abschnitt auch im zweiten Replay beibehalten.

[Widerruf](duel-replay.md#v486--widerruf-bei-unvollständigem-verlauf) nach verlorener Antwort beim Schließen und Wiederöffnen des Ergebnisses prüfen. Das optionale signierte Paket benötigt seine eigene Freigabe am geprüften Commit. Lokal wurden beide Schalterstellungen mit synthetischen Eingaben gebaut und auf die gemeinsamen Bestandteile geprüft. Kein Konto, keine Apple-Signatur und keine Änderung einer gehosteten Instanz.

Lokal bestanden 2.822 Tests in 428 Dateien, 76 iOS-Projektprüfungen, 10 API-Tests im Prozess, die Typprüfung und die Builds für die beiden regulären Testkonfigurationen und Street. Chromium, isolierte Datenbank und iOS-Vorbereitung für diesen Commit separat nachprüfen. Die reale 60-m-Freigabe, der Probelauf mit wiederhergestelltem Server, die Kontoprüfung, Geräte und TestFlight bleiben offen.

## V487

Der [V486-Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50431025037) bestätigte die gemischte Kartenabfrage und den korrigierten Abschnitt im 60-m-Replay. Bei 5,25 s zeigten beide Testkonten denselben Vorsprung von 8,7 m aus ihrer jeweiligen Perspektive und die gespeicherten Looks. Simulierte Zeiten und Browservorschau. Im [iOS-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50431024927) für 1.1 (1246) waren nur die Eingaben geprüft. Kein Simulatorstart und kein Upload.

Öffentliche alte Sprintlinks mit Klartext, Prozentkodierung und Doppelangaben prüfen. Es darf kein 50-m-Ersatzrennen starten. Über den regulären Einstieg bei einer Einladung aus dem isolierten Street-Client keine öffentliche Challenge anbieten. Das Wiederöffnen einer alten Geräteanmeldung mit vorhandenem Duell über die normale Karte gesondert prüfen. Bei Änderung von Ziel, Gastgeber, Verfügbarkeit oder Ablauf während der Autorisierung darf selbst eine nachgeschobene gültige Meldung keinen Beitritt auslösen. Andere Angebote dürfen einen laufenden Beitritt nicht stören.

Ein eigener PostgreSQL-17-Cluster im netzlosen CI-Container erhält eine direkte Kopie der synthetischen 951-Daten. Unterschiedliche Systemkennungen, unveränderte Quelle, identisches Inventar und Kontoschutz vor dem Upgrade prüfen. Danach alle 16 Vertragsprüfungen und sieben Tabellen mit Vorher-Nachher-Vergleich verlangen. [Verfahren und Grenzen](fresh-database-rehearsal.md#v487--independent-postgresql-cluster-in-ci).

Lokal bestanden 2.825 Fälle in 428 Dateien, 76 iOS-Projektprüfungen, 10 API-Tests im Prozess, 65 Prüfungen der Datenbankschritte einschließlich simulierter Übertragungsfehler, Typprüfung und drei Webbuilds. Der getrennte Cluster und die neuen Browserpfade sind erst durch die folgenden CI-Ergebnisse belegbar. Am 19. Dezember um 02:36 UTC waren auf RUNNIT-BETA alle 18 Prüfungen für die 951-Ausgangslage erfüllt. Die 60-m-Schnittstelle und die gemeinsame Wiederholung waren dort nicht installiert. Rein lesende Abfrage ohne Nutzerdaten. Die unabhängige Wiederherstellung des echten Backups, 60 m auf dem Server, Gerätetests und TestFlight bleiben offen.

## V488

Im vorherigen Stand konnte die Freigabeprüfung des internen Builds ohne aktivierte Kontofunktionen nach der Prüfung der Anmeldekonfiguration enden. [V488](ios-native-preview.md#v488--serverbestätigung-vor-dem-upload) prüft für Uploads auch ohne diese Option den vorhandenen anonymen Abruf. Die Tests decken die exakte Bestätigung, falsche Typen, alte Version, fehlende Funktion und ungültiges JSON ab. Kein Versuch zur Anmeldung oder zum Upload auf einem realen Gerät.

In den beiden Ansichten für identische 1v1-Zeiten die sichtbare Ergänzung unter dem Namen prüfen. Bei vergrößerter Schrift dürfen sich „Zeitgleich“ und Zeitspalte nicht überdecken. Das Gleichheitszeichen bleibt mit der vorhandenen Vorlesebeschriftung zugänglich. 7,110 s und 7,111 s dürfen nicht als gleich gelten.

Lokal bestanden 2.826 Tests in 428 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess, Typprüfung und drei Webbuilds. V487 und V488 gemeinsam auf dem PR-Zweig prüfen. Die Abnahme der gerenderten Ranglisten und die unabhängige Clusterprobe folgen im GitHub-Lauf. Kein neuer TestFlight-Build verfügbar.

## V489

Die unabhängige Prüfung reproduzierte mit dem installierten Supabase-SDK und synthetischem Speicher zwei Zeitfenster. Vor dem Versand konnte die Anmeldung eines anderen Tabs als Ziel der globalen Abmeldung dienen. Bei einem Austausch nach Versand und vor der Auth-Benachrichtigung konnten eine späte Abmeldung und eine Profiländerung die neue Anmeldung entfernen oder überschreiben. Beide neuen Tests für verspätete Antworten scheiterten vor der letzten Korrektur. Alle 16 Tests der Transportdatei bestanden danach. Die Standardkennung bleibt gleich. Der Webclient prüft das vorhandene Speicherelement beim Versand und bei der Antwort. Eine Token-Erneuerung innerhalb derselben Sitzung bleibt erlaubt. Die lokale Abmeldung in der isolierten iOS-Probe verlangt eine eigene Bestätigung für genau diesen Umfang. Keine produktive Ausnahme.

Im regulären Chrome-Test die Bestätigung vor und nach einem Kontowechsel sowie bei einer zweiten Anmeldung desselben Kontos prüfen. Erwartet werden ein geschütztes neues Speicherelement, kein alter Profilname und erneutes Lesen nach „Konto prüfen“. Beim anschließenden normalen Neustart den erneuerten Zugang und die ausdrückliche Abmeldung prüfen. In der Laufhistorie 8,123 und 8,124 s vergleichen. Ein Einzellauf mit Niederlage darf kein Siegessymbol bekommen. Beide Listen mit Zeitgleichheit bei 320 und 390 px sowie 125 % Schrift prüfen.

[Die SQL-Probe von V488](https://github.com/Tokioace/Runnit/actions/runs/50433816524) bestand auch auf einem zweiten, leeren PostgreSQL-17-Cluster. [Die iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50433816593) erzeugte die Eingabe für 1.1 (1247). Das bestätigt weder eine Wiederherstellung der echten Daten noch eine Signierung oder einen Upload.

## V490

Zwei Fälle scheiterten vor der Korrektur. Bei einer Schleife lag die erste Passage vier Meter neben einem Zwischenziel, die zweite direkt darauf, aber bereits hinter dem nächsten Ziel. Ein anderer Vorschlag mit mehr als 2048 erforderlichen Punkten brach die gesamte Suche ab. Jetzt minimiert der Planer den größten Abstand über alle geordneten Zuordnungen zu verschiedenen Stützpunkten. Start und Ziel sind fest. Erst danach wird die Geometrie vereinfacht. Kein Ausweichen auf Luftlinien. Keine Änderung an der Messung.

Alle 14 Planertests bestanden einschließlich beider Reihenfolgen der zu komplexen Alternative, der Kreuzung und der zusammenfallenden Zwischenziele. Im regulären Editor zusätzlich eine simulierte Antwort mit um rund 4,38 m verschobenem Zwischenpunkt prüfen. Beim Wechsel auf die Alternative muss der Hinweis verschwinden. Nach erneutem Prüfen des Speichers muss genau die ausgewählte Geometrie erhalten bleiben.

Im [Browserlauf von V488](https://github.com/Tokioace/Runnit/actions/runs/50433816502/job/155613476398) bestanden der reguläre Einstieg mit veralteten Links, das Upgrade, der Verlauf und die Terminprüfung. Der Creator erreichte nach einem simulierten Transferfehler die drei geladenen Gesichter nicht in 15 Sekunden. Im separaten Hook-Test mit kurzen Leerlaufzeiten startete vor der Korrektur kein einziger Transfer. Mit einer gemeinsamen Frist von 480 ms für jeden Versuch entstanden alle drei Bilder einschließlich der einmaligen Wiederholung. Das isoliert eine mögliche Ursache. Die erneute Browserprüfung verlangt alle drei Bilder vor der ersten Aufnahme und nach dem Wechsel der Ansicht weiterhin innerhalb von jeweils 15 Sekunden.

Lokal auf dem gemeinsamen Stand V489 und V490 bestanden die Typprüfung des iOS-Projekts, beide regulären Webvarianten, der Street-Build, 76 iOS-Projektprüfungen, 10 paketierte API-Tests und 2840 Testfälle in 428 Dateien. Die vier ergänzenden Gegenproben für verspätete Antworten beim Kontowechsel lieferten den erwarteten lokalen Konflikt und behielten die neuere Sitzung. Die Browserprüfung dieser Änderungen folgt im PR. Keine echten Laufzeiten, kein TestFlight-Upload und keine Änderung an RUNNIT-BETA.

## V491

[Chromium auf V490](https://github.com/Tokioace/Runnit/actions/runs/50436095449/job/155620985060) bestätigte die erneute Anmeldung nach dem Upgrade und die drei Wechsel vor und während einer Abmeldung. Nach Erneuerung der Sitzung blieb das Testkonto bei der normalen Abmeldung im Speicher. Der Lauf endete vor der erneuten Creator-Prüfung. Im isolierten SDK-Test führten die beiden synthetischen leeren Antworten mit HTTP 204 und 205 zum Fehler beim Erstellen einer neuen Antwort. Nach der Korrektur bestanden alle 18 Transporttests. Die Browserprüfung verlangt weiterhin die ausdrückliche Bestätigung, die normale Serveranfrage, einen leeren Sitzungseintrag und einen abgemeldeten Neustart. Der CodeQL-Hinweis zur automatischen Ergänzung von Semikolons im Test wurde im Quelltext bearbeitet.

Der [Datenbanktest auf V490](https://github.com/Tokioace/Runnit/actions/runs/50436095435) bestand. Das heruntergeladene Paket entsprach dem im Commit erzeugten Inhalt. [iOS 1.1 (1248)](https://github.com/Tokioace/Runnit/actions/runs/50436095441) wurde vorbereitet, Simulator und Upload wurden übersprungen. Weder Projektvorbereitung noch eine Webvorschau belegen die Ablösung der TestFlight-Version.

Lokal bestanden 2842 Testfälle in 428 Dateien, 76 iOS-Projektprüfungen, zehn API-Tests, die iOS-Typprüfung und die Web-Builds. Die Tests liefen mit synthetischen Konten. Browserlauf und unabhängige Kontrolle der Korrektur folgen im PR.

## V492

[Alle sechs Workflows auf V491](https://github.com/Tokioace/Runnit/commit/da9e8c829a5b21abd9a8c0a96ca0f76b58e30a2d/checks) bestanden, keine offenen Prüfkommentare. [Der reguläre Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50437116307) bestätigte Upgrade und erneute Anmeldung mit verborgenem Altbestand, den Wechsel vor und während einer Abmeldung, Neustart, Erneuerung und reguläre Abmeldung. Auch die Wegpunktauswahl mit dem erneuten Speicherversuch und die drei Gesichtsvorschauen beider Runner bestanden. Die gerenderten Aufnahmen bei 320, 390 und 440 px zeigten im Kontokonflikt keinen Profilnamen und eine erreichbare Aktion. Beim Vergleich des verlorenen Duells aus V486 und V491 verschwand die Krone neben der eigenen langsameren Zeit. Keine Änderung am Zielbild. Die geschützte Vercel-Vorschau lieferte für Anmeldung, Rennen und den alten Ranglistenlink die HTML-Datei mit dem geprüften Einstieg von V491. [iOS 1.1 (1249)](https://github.com/Tokioace/Runnit/actions/runs/50437116283) ist für die spätere Prüfung vorbereitet. Keine Signierung und kein Upload.

[Unabhängiger Neustart](fresh-database-rehearsal.md#v492--reopen-the-recovered-cluster-after-a-committed-run) ausschließlich im netzlosen Testcontainer. Beide Datenbanken verwenden dieselbe 60-m-Testzeit. Auf dem zweiten System müssen sich Startzeit und Datensatz nach dem Einfügen wie erwartet ändern. Der Neustart muss den festgeschriebenen Stand erhalten. Neue 75-m-Versuche in Training, Lobby sowie den drei Ranglisten müssen scheitern, bevor eine gültige 60-m-Lobby angelegt wird. Die Probe muss auch nach dem Zurückrollen aller Teständerungen sämtliche 16 Vertragsbedingungen erfüllen. Lokal bestanden beide Shell-Syntaxprüfungen und 65 Python-Tests. Die Kontrollfälle umfassen fehlenden Neustart, Datenverlust, Verbindungsfehler, zurückgebliebene Änderungen und geänderte Rechte. Echte PostgreSQL-Ausführung folgt in GitHub CI.

## V493

Der Editor zeigt „Nur im Tab behalten“ oder nach ausdrücklicher Wahl „Privat speichern“. Die Erläuterung gehört zur jeweiligen Taste. Ein neuer Dialog schützt den Zurück-Pfeil und die Hauptnavigation schon beim ersten Wegpunkt. Beim Weitermachen bleiben Name, Alternative und Speicherort erhalten. Vor dem Öffnen erhält das auslösende Element den Fokus. Das unterstützt auch die Rückgabe des Fokus nach dem Schließen. Während einer Speicherung warten diese beiden Ausgänge auf die Bestätigung. Anmeldung, Kontowechsel, Neuladen und die browserseitige Zurück-Geste werden nicht abgefangen. Kein zusätzlicher Speicher für Namen oder Koordinaten.

Nur die vollständige Fehlermeldung zur fehlenden Funktion bei der ersten Prüfung mit bestätigter Sitzung führt zur Vorschau ohne GPS. Eine unbekannte 404-Antwort, verweigerte Reservierung, abgebrochene Sitzung und verspätete Antwort bleiben gesperrt. Die zusätzliche Browserprobe umfasst die Ausgänge, einen Speicherfehler mit Wiederholung, private Zustimmung, den Kontowechsel und den fehlenden Trainingszugang bei 320 und 390 Pixeln. Der separate Test qa-account-routes.mjs ergänzt Namensänderung und Warten auf die Rücklesung.

Lokal erfolgreich waren die Typprüfung, beide Kontobuilds und der Street-Build, 2.846 Tests in 428 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess. Die Browserprobe und Sichtprüfung dieses Stands stehen beim Einchecken noch aus. V492 hatte sechs erfolgreiche PR-Prüfungen. Der [Neustarttest](https://github.com/Tokioace/Runnit/actions/runs/50439772933/job/155632982628) lief ausschließlich auf einem isolierten zweiten PostgreSQL-Cluster. Er ersetzt keine Wiederherstellungsprüfung der echten Beta. Kein Geräte- oder Verteilungsnachweis.

## V494

Der Bahnvorschlag benennt die gewählte Sprintdistanz und den zusätzlichen Auslauf getrennt. Die Mindestlänge der Geraden ist keine weitere Renndistanz. Bei knappem Platz steht der Auslauf im Titel. Der gerundete Standort und OSM Overpass werden auch über die Beschreibung der Suchtaste angekündigt. Bestehende Kartenprüfungen vor Ort bleiben nötig. Freie Strecken sind davon unabhängig. Die Browserprobe kontrolliert alle drei Tasten im regulären Menü mit dem 951-Vertrag. Die Kartenfunktion weist alte Ziele, unplausible Längen und zu kurze Geraden ab. Der Entwurf endet an der Ziellinie.

Die Replay-Bestätigung verwendet eine eigene Warnfarbe und ein Schild. Abbrechen ist die erste Taste. Sowohl Abbrechen als auch Escape sollen den Fokus zurückgeben, ohne die Freigabe zu ändern. Die Browserprobe kontrolliert 44 Pixel Mindesthöhe, Erreichbarkeit und den ersten bestätigten Aufruf.

Im [Datenbankentwurf](fresh-database-rehearsal.md#v494) bleibt der Speicherzeitpunkt eines privaten Trainingslaufs beim Server. Die 18 Eingangsprüfungen allein reichen dafür nicht. Die frische Installation und die Umstellung prüfen dieselbe Spaltenliste. Keine Änderung auf RUNNIT-BETA.

Lokal bestanden Typprüfung, beide regulären Builds und Street-Build, 2.847 Tests in 428 Dateien, 76 iOS-Projektprüfungen, 10 API-Tests im Prozess und 38 separate Prüfungen des Upgrade- und Wiederherstellungscodes. PostgreSQL 17 und Browser für V494 stehen beim Einchecken noch aus.

V493 bei `d72b408c` bestand alle sechs PR-Prüfungen. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50443485417) zeigen die Aufnahmen bei 390 Pixeln die getrennten Speicherziele nach einer erneuten Prüfung, weiterhin die gewählte Alternative mit 441 m und einen lesbaren Dialog zum Verlassen. Bei 320 und 390 Pixeln bleibt die Vorschau ohne GPS bei fehlender Schnittstelle erreichbar. Die Sperre ist von der unklaren Serverantwort unterscheidbar. Nur synthetische Konten. iOS-Projekt 1.1 (1251) vorbereitet, kein Simulator, keine Signierung oder Verteilung.

## V495

Die Aufnahmen der [Aktivierungsprobe von V494](https://github.com/Tokioace/Runnit/actions/runs/50445970280) zeigten bei 320 × 568 Pixeln die letzte Zeile hinter der Navigation. Bei vorhandenem Ghost lag auch ein Teil der Suchtaste darunter. Der kompakte Satz für Kopfzeile, Tabs und Rennmotiv greift jetzt auch bei einem lokalen Sprint ohne gespeicherten Lauf. Die Kurzfassung für die Ghost-Wahl erklärt den ersten Solo-Lauf. Bei einer vorhandenen Spur nennt die Replay-Taste die lokale Speicherung. Der vollständige Status bleibt im zugänglichen Inhalt.

Der Browserlauf prüft die sichtbaren Kanten der Suchtaste, mindestens 44 Pixel Höhe und den gesamten Standorthinweis in Solo, Ghost, 1v1, nach unbestätigter Serverantwort und mit wiederhergestelltem Ghost. Beim gespeicherten Lauf liest er die Beschreibung des Startlinks über die Chromium-Schnittstelle für Barrierefreiheit aus. VoiceOver auf dem iPhone bleibt offen.

Eine erste lokale Prüfung scheiterte an fehlendem Platz für die Kopie der Street-Dateien. Nach Freigabe temporärer Build-Ausgaben bestanden die 36 Paketprüfungen. Der abschließende Gesamtlauf mit dem erweiterten Testentwurf bestand die Typprüfung, beide Kontobuilds und den Street-Build, 2.847 Tests in 428 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess. Die visuelle Prüfung von V495 steht beim Einchecken noch aus.

V494 bei `ab026e70` bestand alle sechs PR-Prüfungen. Im [isolierten Test mit PostgreSQL 17](https://github.com/Tokioace/Runnit/actions/runs/50445970278/job/155652985628) bestanden die Rechteprüfung für alte und aktuelle Trainingsanfragen, die Rücknahme der Änderung und der Neustart des zweiten Clusters. Im visuellen Vergleich mit V491 hebt sich der Widerruf der Replay-Freigabe bei 320 und 390 Pixeln durch Schild und bernsteinfarbenen Rand ab. Abbrechen ist zuerst fokussiert. iOS 1.1 (1252) nur vorbereitet, keine Verteilung.

## V496

V495 bei `baca890f` bestand fünf von sechs PR-Prüfungen. Die neue Prüfung im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50448041854/job/155659566301) bestand für 320 × 568 Pixel, einschließlich der zugänglichen Erklärung am Startlink. Bei 390 × 844 Pixeln überdeckte die Navigation mit gespeichertem Ghost den unteren Rand der Suchtaste. Der Fehler war im zugehörigen Bild sichtbar.

V496 belässt „Ghost · nur lokal“ auf der Replay-Taste und die vollständige Beschreibung am Startlink auch bei breiteren Ansichten. Das Rennmotiv berücksichtigt bei vorhandener Spur die oberen und unteren Sicherheitsabstände vollständig. Der Test behält die bisherigen Kriterien bei und prüft zusätzlich 375, 390, 393, 402 und 440 Pixel Breite mit simulierten Aussparungen. Kein zusätzlicher Standortabruf. Typprüfung, Kontobuilds, Street-Build, 2.847 Tests in 428 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess lokal erfolgreich. CI und visuelle Prüfung von V496 noch offen.

## V497

V496 bei `fb634b73` bestand alle sechs PR-Prüfungen. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50448512039) zeigt bei 320 und 390 Pixeln sowie fünf simulierten sicheren Bildschirmbereichen die vollständige Standortsuche bei gespeichertem Ghost. Der Vergleich mit V494 und V495 zeigt den zuvor verdeckten unteren Tastenrand. In den beiden freigegebenen synthetischen 60-m-Replays bleiben Profilfarben und Rollen bei 5,25 s und 4,3 m Abstand konsistent. Das Sieg- und Niederlagenmotiv bleibt illustriert. Das [SQL-Prüfpaket](https://github.com/Tokioace/Runnit/actions/runs/50448512015) stimmt mit den Quellen überein. Das [iOS-Projekt](https://github.com/Tokioace/Runnit/actions/runs/50448511993) wurde als 1.1 (1254) vorbereitet, ohne Apple-Upload.

V497 verwirft bei unzulässiger oder mehrfacher Distanz den zugehörigen Modus, auch im alten Sitzungswert. Home und Coach bereinigen solche Links vor dem Einhängen der Ansicht. Bei 60 m Ghost als letzter gültiger Auswahl müssen Taste, drei Distanzen und gespeicherter Wert nach einem alten Duelllink erhalten bleiben. In der kompakten Standortkarte steht das Suchziel auf der Taste.

Am 19. Dezember um 05:31 UTC bestanden die 18 erweiterten Eingangskriterien auf RUNNIT-BETA. Ausschließlich Katalogprüfung. Um 05:33 UTC fehlte die Sprintbestätigung weiter. [Zwölf Negativproben](fresh-database-rehearsal.md#v497) prüfen im isolierten Upgrade veränderte Rechte oder eine geänderte Speicherzeit vor dem Aktivieren der neuen Distanzen. Kein Eingriff in die laufende Beta. Lokal erfolgreich waren Typprüfung, beide Kontobuilds, Street-Build, 2.848 Tests aus 428 Dateien, 76 iOS-Projektprüfungen, 10 API-Tests im Prozess und 39 Python-Tests der Sprintumstellung. Neue Browser- und PostgreSQL-17-Prüfung in CI noch offen.

## V498

V497 bei `1a02fbe4` bestand alle sechs PR-Prüfungen. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50450494958/job/155667301086) behielt die gültige Auswahl auf Home und beim Coach. Ungültige Rennlinks öffneten das Menü mit den drei aktuellen Sprintzielen ohne automatischen Start. Im Vergleich mit V496 benennt die Taste die Bahnsuche auch bei 320 Pixeln. Standortinformation und Taste bleiben über dem Menü. Die [isolierte Datenbank](https://github.com/Tokioace/Runnit/actions/runs/50450494935/job/155667300422) hat alle zwölf Rechte- und Zeitabweichungen ohne bleibende Änderung abgewiesen. Das Prüfarchiv entspricht den Quellen. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50450494979) erzeugte das Projekt für 1.1 (1255). Kein signierter Upload und keine Umstellung des Beta-Servers.

V498 erlaubt nur das genaue Ziel `/routes?create=1` für den leeren Editor über die Anmeldung. Andere Verweise aus der Streckenansicht führen Gäste nach der Anmeldung zur Übersicht. Doppelte Rücksprungparameter sind ungültig. Der externe Auth-Callback bleibt unverändert. Die Browserprobe wechselt zwischen Anmeldung und Registrierung, meldet das synthetische Konto mit Passwort an und prüft den leeren Editor. Keine Streckenabfrage vor der Anmeldung.

Die manuelle Eingabe erwartet zuerst die Breite. Bei Dezimalkommas trennt ein Semikolon die Koordinaten. Dezimalpunkte und die bisherige Reihenfolge bleiben möglich. Ein mehrdeutiger Eintrag erhält einen Hinweis direkt am Feld. Der Test für eine frei geplante Strecke ergibt gerundet 441 m. Nur die ausdrückliche Wegsuche darf die Punkte an den Routingdienst senden. Typprüfung, Kontobuilds, Street-Build, 2.852 Tests aus 429 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess lokal erfolgreich. Browserprüfung und Sichtkontrolle von V498 noch offen.

## V499

V498 bei `668d5a44` bestand alle sechs PR-Prüfungen. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50452633862/job/155674033480) blieb die gültige Ghost-Auswahl nach alten Links erhalten. Der neue Planungsweg führt aus der Anmeldung in den leeren Editor. Im Rendering sind der Hinweis zur mehrdeutigen Eingabe und die Speicheroptionen für die 441 m lange Strecke lesbar. [PostgreSQL](https://github.com/Tokioace/Runnit/actions/runs/50452633898) lief isoliert. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50452633825) erzeugte das Projekt für 1.1 (1256). Kein Upload.

V499 hält einen Duellvermerk ohne Ablaufzeit von einer ausstehenden Messung getrennt. Zuerst alle eigenen offenen und zugeordneten Duelle prüfen, danach bei vorhandenem Vermerk zusätzlich die exakte ID in beiden Teilnehmerrollen. Nur HTTP 200 mit leerem Array und bestätigter Trefferzahl null genügt. Das SDK kann bei HTTP 404 mit Array den Status auf 200 setzen. Der Zähler fehlt dann. Eine leere Antwort löscht weder den Vermerk noch die Zeit. Erst die an die Anmeldung gebundene Reservierung und die erneute Streckenprüfung erlauben GPS. Ein zwischenzeitlich geänderter Vermerk oder eine neue Zielzeit beendet den Versuch und gibt eine erteilte Reservierung wieder frei.

Bei der Wiederaufnahme gültige Duell-UUIDs unabhängig von ihrer Schreibweise abgleichen. Konto, Start, Ziel und Frist bleiben verbindlich. Keine Umschreibung bestehender Vermerke durch den Vergleich. Neun zusätzliche Browserfälle für die Startprüfung und unterschiedliche Schreibweisen bei Abschluss und Abbruch vorbereitet. Lokal bestanden die Typprüfung, beide Kontobuilds, der Street-Build, 2.855 Tests aus 429 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess. Browser und CI von V499 stehen aus. Die rein lesende Prüfung des Beta-Servers am 19. Dezember ergab weiterhin keine Trainingsreservierung und keine neue Sprintfreigabe. Keine Datenbankänderung.

## V500

Bei V499 `8f45434d` bestanden fünf der sechs PR-Prüfungen. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50455847305/job/155684107279) bestätigte die Wiederanmeldung aus 951 mit sichtbarer 60-m-Bestzeit und ausgeblendetem altem Sprint. Auf den 60-m-Replaybildern stimmen Kleidung, Farben und Körpermodell mit dem jeweiligen Profil überein. Der Test des Streckeneditors erreichte nach der Anmeldung das Ziel nicht innerhalb von 7,5 Sekunden. Dadurch blieben die neuen Startfälle und die spätere Realtime-Prüfung offen. Die [isolierte SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50455847324) bestand, das Prüfarchiv stimmt mit den Quellen überein. [iOS](https://github.com/Tokioace/Runnit/actions/runs/50455847280) bereitete 1.1 (1257) vor. Kein Upload.

V500 trennt im Test nach dem Wechsel von der Registrierung zur Anmeldung die Formularbereitschaft, den einmaligen Passwortaustausch und den exakten Rückweg zum leeren Streckeneditor. Keine Erhöhung des Zeitlimits und kein zweiter Anmeldeversuch. Für das Streckentraining prüfen, dass nur die Sicherheitsbestätigung zwingend ist. Zusätzliche Ansichten mit und ohne Haken bei 320 und 390 Pixeln.

951 sortiert bei gleicher Zeit nach der gesamten Zahl der Duelle. Daher auf Home die vierte Zeit prüfen und eine angeschnittene Gruppe nur mit ihrer gemeinsamen Zeit zur vollständigen Liste verlinken. Gleiche Zeiten entscheiden keinen automatischen Vergleich zwischen mehreren möglichen Gegnern. An der regionalen Top 10 die elfte Zeit mitprüfen. An der Obergrenze von 100 ist die nächste Zeit unbekannt. Keine feste Platzierung für einen möglicherweise geteilten letzten Rang ausweisen. Diese Vorsicht betrifft die alte Serverversion. Keine Änderung von Messwerten oder ELO.

Zusätzliche isolierte PostgreSQL-Probe nach dem Neustart für beide Konten und beide Clientgenerationen. Die frühere Zielbestätigung muss trotz anderer Eingabe identisch bleiben. Fehlende Sitzungen müssen abgewiesen werden. Lokale Typprüfung, zwei Kontobuilds, Street-Build, 2.859 Tests aus 429 Dateien, 76 iOS-Projektprüfungen, 10 API-Tests im Prozess und 39 Prüfungen der SQL-Werkzeuge bestanden. Browser, Sichtvergleich und tatsächliche PostgreSQL-Probe von V500 noch offen.

## V501

Alle sechs PR-Prüfungen für V500 bei `99268f90` bestanden. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50456802170/job/155687093115) bestätigte die Rückkehr zum Editor, den erneuten Login aus 951 mit 60-m-Bestzeit ohne Anzeige des früheren Sprints, die Wiederherstellung bei einer unterbrochenen Duellmeldung und die gebundene Streckenreservierung. [Bildvergleich](street-art-review.md#v500--sprintauswahl-und-zeitgleichheit) mit synthetischen Konten. Der [getrennte PostgreSQL-Neustart](https://github.com/Tokioace/Runnit/actions/runs/50456802146/job/155687092752) erhielt die ursprünglichen Zielbestätigungen beider Konten. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50456802191/job/155687092935) erzeugte 1.1 (1258). Keine Signierung und kein Upload.

V501 prüft ungültige, kodierte und mehrfache Werte auch zusammen mit `run=track`, Wochenansicht und Routenverlauf. In Runner DNA bleiben nur bekannte Reiter erhalten. Im Browser zusätzlich nach dem Reiterwechsel die bereinigte Adresse sowie den zugänglichen Text der Ergebnisansichten prüfen. Die frühere Distanz und ihre Testzeit dürfen dort nicht auftauchen. Der eigentliche Streckeneditor bleibt frei. Lokale Typprüfung, beide Kontobuilds und Street-Build, 2.860 Tests in 429 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess bestanden. CI von V501 steht aus.

## V502

Alle sechs Prüfungen von V501 bei `65763b5b` bestanden. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50458822062/job/155693427837) hat nach alten und doppelten Parametern die Adresse, den sichtbaren Inhalt und die zugänglichen Beschriftungen geprüft. Die Testzeit des früheren Ziels erschien nicht. Beim Vergleich der beiden Creator-Ansichten mit Start und Lauf über 60 m stimmen Modell, Frisur, Visier und Kleidung überein. [PostgreSQL](https://github.com/Tokioace/Runnit/actions/runs/50458822065) bestand isoliert, das Prüfpaket entspricht den Quellen. [iOS](https://github.com/Tokioace/Runnit/actions/runs/50458822064) bereitete 1.1 (1259) vor. Keine Signierung. Den [CodeQL-Hinweis zur Schreibweise im Routingtest](https://github.com/Tokioace/Runnit/security/code-scanning/157) hat V502 nachbearbeitet. Neue Analyse abwarten.

V502 trennt die Lesefehler bei aktiver ID und beiden Zielbelegen vom freien Check-in. Vor dem Absenden auch nach der Identitätsprüfung kontrollieren. Keine neue Ankunft nach Fehler und kein Ersetzen eines unlesbaren Hinweises durch eine Lobby. Die exakte eigene Ankunft darf nach verlorener Antwort und abgewiesener Nachfrage auf ausdrückliche Aktion zurückgezogen werden. Versuch, Generation, Kontakt, Revision und Sitzung müssen übereinstimmen. Keine automatische Wiederholung.

Im regulären Offline-Build bei 320 und 390 Pixeln die Kachel ohne Zeit, die Rücknahme und den Wiederanlauf prüfen. Die erste Sprintansicht bei leeren Konten mit der Ansicht nach Übernahme ausschließlich früherer Ergebnisse vergleichen, einschließlich Vorlesetexten und Linkzielen. Für freie Strecken zwei verschiedene Wege und eine dichter abgetastete Kopie anbieten. Nur identische vereinfachte Linien mit gleicher Richtung zusammenfassen. Gegenrichtung, weitere Runden und abweichende Kurven bleiben selbstständig. Im isolierten Aufbau bleiben 579 m und 441 m mit geschätzten Gehzeiten von sechs und sieben Minuten.

Lokale Typprüfung, zwei reguläre Kontobuilds und Street-Build, 2.870 Tests in 429 Dateien, 76 iOS-Projektprüfungen und 10 API-Tests im Prozess bestanden. CI und Sichtprüfung von V502 stehen aus. Der am 19. Dezember lesend geprüfte Server erfüllt die 18 Voraussetzungen für die alte Ausgangsversion. Die neue 60-m-Freigabe, private Termine und die Trainingsreservierung fehlen dort weiterhin. Keine Änderungen am Dienst.

## V503

- Die gemeinsame Uhr veröffentlicht GO auch beim Ablauf der Modellwartezeit. Bei übersprungenen Frames gilt beim ersten Zieleinlauf der aktuelle Zeitpunkt beider Bahnen. Keine Rückspulung und keine erfundene Zwischenzeit. Bei einem Tick nach beiden Zielen erscheint der Endstand.
- Im privaten Chat bei Seitenwechsel und Netzverlust Inhalte ausblenden und laufende Anfragen abbrechen. Erst nach Rückkehr und Verbindung die Berechtigung neu lesen. Keine automatische Wiederholung einer Nachricht oder Meldung.
- Aufeinanderfolgende identische Koordinaten eines Fußwegs zählen nur einmal. Die spätere Rückkehr über eine Kreuzung bleibt möglich. Bei Zeitgleichheit auf Home die alleinige 100-m-Zeile bei 320 × 568 sowie die Mehrfachzeile und die reguläre Größe prüfen.
- Vier Schnittstellen mit optionalen Parametern müssen auch bei fehlenden Werten ihren Funktionskörper ausführen. Die SQL-Probe variiert dafür das STRICT-Attribut. Zusätzlich Rollenwechsel, Vererbung und Verwaltungsrecht auf dem isolierten Testcluster prüfen. Vor einem Apple-Upload die erneute Bestätigung durch genau das im IPA verwendete Projekt verlangen.
- Lokale Einzelprüfungen bestanden für Replay (103), Wege (28), Chat (46), Wiederherstellung (10), SQL-Generator und Eingangsprüfung (30), native Projektprüfung (76) und iOS-Vorbereitung (23). Der erste Gesamtlauf im isolierten Ordner hatte 428 von 430 Testdateien erfolgreich. Die fehlende Beispieldatei wurde ergänzt und die äußere Prozessfrist der simulierten Kontotests erweitert. Beide betroffenen Dateien bestanden im Nachlauf. TypeScript, die beiden Web-Builds und das Offline-Paket mit 951-Prüfung bestanden vor der abschließenden Home-CSS-Änderung.
- Lokale Chromium- und API-Prüfung durch gesperrte Sockets blockiert. Neue Bildabnahme, vollständige CI und PostgreSQL-Ausführung separat prüfen. Keine echten Kontodaten gelesen, keine Live-Schreibvorgänge, keine Signierung und kein Apple-Upload.

## V504

Alle sechs Workflows von V503 bestanden. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50877024135) prüfte die Rückkehr von 951, den Kontowechsel, die privaten Laufzeiten und das Wiederöffnen von Duellen. Leere Statistik und Statistik mit ausschließlich zurückgezogenem Sprintziel lieferten bei 320 und 390 Pixeln jeweils bytegleiche Aufnahmen. Auf beiden Seiten desselben synthetischen Duells betrug der Abstand nach 5,25 s genau 4,5 m. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50877024105) erzeugte ein unsigniertes Projekt. Keine Geräteabnahme.

V504 prüft die horizontalen Grenzen der Distanzwahl bei leerer 60-m-Liste, ladender 50-m-Liste und fehlgeschlagener 100-m-Abfrage. Bei 320, 390, 440 und 844 Pixeln müssen die drei Tasten gleich breit, mindestens 44 Pixel hoch und an beiden Kanten erreichbar bleiben. Die aktive Schrift darf weiter wachsen. Den Ablauf auf einem iPhone separat prüfen.

Die [Wiederherstellungsprobe](fresh-database-rehearsal.md#v504) kombiniert private Strecken, die 16 Street-Signaturen und das vollständige Duell nach dem Neustart. Die lokalen Tests für Ablauf und Fehlerpfade (10), Eingangsbedingungen (22) und Upgrade-Generator (8) bestanden. PostgreSQL und Chromium separat in der CI auswerten.

## V505

In [V504](https://github.com/Tokioace/Runnit/actions/runs/50883889979) zeigten die Profil-Replays beider Konten bei 5,250 s die Bahnen mit 28,4 m und 23,7 m, aber einen separat gerundeten Abstand von 4,6 m. V505 zeigt in diesem Beispiel 4,7 m. Bis zum ersten Zieleinlauf werden dafür die sichtbaren Zehntelmeter verglichen. Die Interpolation, das Fenster für Gleichauf, die Verfolgung, das Überholen und die Zielzeiten bleiben unverändert. Nach dem ersten Zieleinlauf wechselt die betreffende Bahn zur Zeit. Erst wenn beide im Ziel sind, gilt die Zeitdifferenz.

Lokal bestanden TypeScript und 94 Tests zu Wiedergabe, Uhr und Vergleich. Die neue Prüfung rendert zwei unterschiedliche Rundungsfälle je Richtung, Modus (1v1 und Ghost) und Distanz (50, 60 und 100 m). Der Browser prüft zusätzlich die beiden sichtbaren Bahnwerte und die führende Person vor und nach dem Überholen sowie beim persönlichen Ghost. Die V505-CI separat auswerten.

Die [SQL-Probe von V504](https://github.com/Tokioace/Runnit/actions/runs/50883889940/job/157062301955) bestätigte im isolierten PostgreSQL 17 beide 60-m-Ergebnisse über die Neustarts, 16 Schnittstellen und den gesamten Weg der privaten Strecke bis zum Löschen. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50883889952) erzeugte das unsignierte Projekt 1.1 (1262). Beides gilt nur für die Testumgebung.

Die [iOS-Prüfung V505](ios-native-preview.md#v505--integrität-der-serverprüfung) umfasst lokal 77 bestandene Python-Tests, 30 Prüfungen der iOS-Vorbereitung und des Uploadablaufs sowie drei gezielte Backendtests mit simulierten Antworten. Die lokale Probe enthält keinen signierten Export und keinen echten Upload.

## V506

Im [V505-Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50890579630) zeigten beide Konten nach 5,250 s dieselben 29,1 m und 20,4 m und aus beiden Perspektiven den Vorsprung von 8,7 m. Beim persönlichen Ghost ergaben 30,0 m und 20,5 m korrekt 9,5 m. Im Bild `duel/60-peer-replay-320.png` stand das „s“ von 12,021 s dagegen allein in der nächsten Zeile. Auch nach einem Widerruf bleibt die bestätigte Zielzeit präzise. Deshalb richtet sich die Schriftgröße im letzten Feld jetzt nach der Breite der Taste, unabhängig von der Freigabe einer zweiten Spur.

Bei 320 und 390 Pixeln misst Chromium die tatsächliche Zielzeit und zusätzlich 12,021 s sowie 120,085 s an einer Kopie desselben Rasters. Text und Einheit müssen vollständig in einer Zeile liegen und die Taste mindestens 44 Pixel hoch bleiben. Lokal bestanden die Syntaxprüfung und 94 Replay-Tests. Die Bildschirmprüfung separat auswerten.

Das [Prüfpaket von V505](https://github.com/Tokioace/Runnit/actions/runs/50890579632) für Installation und Rücknahme stimmte beim lokalen Nachbau einschließlich Manifest bytegenau überein. Dieser Vergleich betrifft ausschließlich das synthetische Paket. Es gab keine Änderung am echten Server.

## V507

Alle sechs [Prüfabläufe von V506](https://github.com/Tokioace/Runnit/commit/ab4acc7edf465c22decf5ba2c711af9c5f211eac/checks) bestanden. 2.882 Tests, beide Web-Builds und die schmale Zielzeile mit Millisekunden wurden geprüft. Die beiden 60-m-Perspektiven zeigten bei 5,25 s dieselben 28,3 m und 23,4 m mit 4,9 m Abstand. Das iOS-Projekt 1.1 (1264) war unsigniert.

V507 simuliert eine Zusage über 60 m und die Absage durch den Gastgeber, während der Gast den Termin geöffnet hat. Nach dem abgelehnten Check-in darf „Zurück zum Termin“ keine alte Zusage mehr anzeigen. Solange die neue Abfrage läuft oder die Verbindung ausfällt, dürfen weder Check-in noch Absage auf der alten Revision angeboten werden. Bei erfolgreicher Abfrage ohne Termin ist ein neuer Vorschlag möglich. Kein automatisches Einchecken, Absagen oder Wiederholen der letzten Änderung. Die neue Browserprobe erfasst beide Zustände bei 320 und 390 Pixeln.

## V508

In V507 meldete der native Audit [GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) für die transitive Abhängigkeit `plist`. Die drei Verbraucher in der iOS-Vorbereitung verwenden jetzt einheitlich 5.0.1. Capacitor bleibt auf 8.6.2. Das Lockfile muss unverändert installierbar sein, sämtliche Vorkommen müssen den Mindeststand erfüllen und der Audit bleibt verpflichtend. Unter Node 22 muss das ausgelieferte `PrivacyInfo.xcprivacy` über `plist` und `simple-plist` in beide Richtungen einschließlich der Liste der API-Zugriffe inhaltsgleich lesbar bleiben. Erst danach folgt die Projektvorbereitung.

Im [Browserlauf von V507](https://github.com/Tokioace/Runnit/actions/runs/50898662438) trennte der Offline-Zustand auf 320 × 568 Pixeln das letzte „n“ von „Termin“. Nach erfolgreichem Nachladen berührte die Duellsuche die Navigation. Bei fehlender Antwort und nach abgelehntem Check-in die Textzeile auf 320 und 390 Pixeln messen. Nach der Rückkehr ins leere Formular mindestens 8 Pixel Platz zwischen Duellsuche und Navigation verlangen. Die 44 Pixel hohen Touchflächen bleiben erhalten.

## V509

Im [Browserlauf von V508](https://github.com/Tokioace/Runnit/actions/runs/50903373042/job/157129459607) bestanden beide schmalen Terminprüfungen. Im Vergleich zu V507 steht „Termin“ auf 320 Pixeln in einer Zeile, die Duellsuche liegt vollständig oberhalb der Navigation. Der separate [Projektlauf](https://github.com/Tokioace/Runnit/actions/runs/50903372927) bestand mit 2.882 Tests.

Bei abgelaufener 951-Sitzung konnte Auth 2.71.1 nach HTTP 429, 500 oder einer unvollständigen Erfolgsmeldung den Schlüsselbundeintrag löschen. Nur die Sitzungserneuerung am konfigurierten Auth-Endpunkt behandelt HTTP 408, 429, Serverfehler und unbrauchbare Erfolgsmeldungen als vorübergehend. Das SDK behält seine eigene Wiederholungslogik. Bei 429 und 503 berücksichtigt der Client die angegebene Wartezeit bis fünf Minuten. Weder Anmeldung noch Abmeldung dürfen über diesen Pfad laufen.

Mit dem echten SDK und simuliertem Tresor erst einen Fehlschlag ohne Kontoanzeige, Schreibvorgang oder Löschung verlangen. Beim Neustart dasselbe Konto mit neuer Sitzungserneuerung wiederherstellen. Im Gegenversuch muss eine ausdrückliche Ablehnung des Refresh-Tokens auch nach Neustart abgemeldet bleiben. Die Browserprobe simuliert vor der erfolgreichen Erneuerung einmal HTTP 500 und prüft nach erneutem Öffnen das Profil samt 60-m-Zeit. Keine echten Anmeldedaten oder Netzwerkaufrufe.

## V510

Alle sechs [Prüfungen von V509](https://github.com/Tokioace/Runnit/commit/855a6163c4c4b87045def46cdf94498d4cc744c6/checks) bestanden mit 2.898 automatisierten Tests und beiden Web-Builds. Der Browser bestätigte nach HTTP 500 erneut das Profil und die 60-m-Historie. In den beiden 1v1-Perspektiven lagen die Läufer nach 5,25 s bei 27,7 m und 22,5 m. Die Anzeige des Vorsprungs von 5,2 m wechselte korrekt mit der Perspektive. Im persönlichen Ghost-Vergleich stimmten 30,0 m zu 20,4 m mit 9,6 m Vorsprung überein. Das iOS-Projekt 1.1 (1267) war unsigniert.

Nach der Rückkehr zur leeren Terminplanung verdeckte die untere Navigation in V509 auf 320 × 568 Pixeln den Hinweis zur Standortweitergabe. Im leeren Formular und nach abgesagtem Check-in die ganze Mitteilung einschließlich der Frist mit acht Pixeln Abstand über der Navigation prüfen. Bei mehreren Zeiten auch das Scrollziel kontrollieren. Für Eingaben, Tasten und Links mindestens 44 Pixel in beiden Richtungen verlangen. Die Prüfung umfasst 320 und 390 Pixel Breite.

Auf der isolierten Testkopie muss der Gast bei 50 m trotz später eingehender Meldung gewinnen. Bei 100 m gewinnt der Gastgeber. Nach dem Neustart beide Konten, die 60-m-Ergebnisse und die gemeinsame Rangliste prüfen. Keine echten Standorte oder Konten verwenden.

## V511

In „Meine Looks“ die 3D-Galerie öffnen, von Zak zu Zoe wechseln und während des Ladens zurückkehren. Die sichtbare Fläche muss bei der Modellauswahl erhalten bleiben. Beim Verlassen auch dann den letzten Grafikkontext freigeben, wenn das folgende Modell noch fehlt. Im Creator dieselbe Reihenfolge prüfen. Ein schon verlorener Kontext darf nicht erneut verworfen werden.

Vor der Korrektur scheiterten fünf der zwölf Fälle in `tests/creatorContext.test.mjs`, danach bestanden alle zwölf mit simuliertem Grafikgerät. Im Chromium-Lauf den Kontextverlust in der Galerie auslösen, erneut laden und den neuen Kontext vor und nach „Zurück zu Meine Looks“ prüfen. Erst nach dem Entfernen des Canvas muss er freigegeben sein. Der Wechsel darf keine gespeicherten Looks ändern. Die Messung des Speicherverbrauchs und wiederholte Wechsel auf einem signierten iPhone bleiben separat erforderlich.

## V512

Bei gesperrtem Standort aus der 60-m-Liste zur Karte wechseln, die ungewertete Vorschau öffnen und schließen. Zurück muss die Karte mit 60 m erscheinen, ohne einen Start oder ein Ergebnis zu schreiben. Bei 320 und 390 Pixeln die Vorschau sowie die Kartensteuerung unter ihr und die Quellenangabe prüfen. Die synthetische Küste dient nur dem Kontrastvergleich. Sie ersetzt keine echte Kartensichtung.

Während einer laufenden Abfrage ein privates Duell melden. Auch ein noch sichtbarer alter Link muss sofort gesperrt sein. Die verspätete leere Antwort darf die Vorschau nicht freigeben. Erst die anschließende neue, leere Abfrage darf das. Im Test außerdem fremde Ereignisse und den Beitritt auf demselben Gerät prüfen. Beide Konten und der Wechsel vom Hintergrund zurück ins laufende Duell bleiben signiert zu prüfen.

Für das [iOS-Paket](ios-native-preview.md#v512) nur Testdokumente verwenden.

Der [Browserlauf für V512](https://github.com/Tokioace/Runnit/actions/runs/50917832990) bestand einschließlich der Rückkehr zur 60-m-Karte. Die Karte erhielt beim Wechsel keine Schreibanfrage. In den Vergleichsbildern für 320 und 390 Pixel bleiben die Quellenangabe und die verschiebbare Kartenfläche unter der Vorschau frei. Das Profil und die 60-m-Historie blieben in der 951-Simulation nach HTTP 500 und Neustart erhalten. Die [Testsuite](https://github.com/Tokioace/Runnit/actions/runs/50917832926) meldete 2.909 bestandene Tests. Die iOS-Vorbereitung erzeugte ein unsigniertes Projekt 1.1 (1270).

## V513

Mit dem installierten Auth-SDK und simuliertem Schlüsselbund eine bestehende 951-Sitzung im Hintergrund ablaufen lassen. Beim ersten Wechsel zurück HTTP 425 simulieren. Der Schlüsselbund muss unverändert bleiben, ohne Abmeldung oder Erfolgsmeldung. Beim zweiten Wechsel muss das SDK die Anmeldung in derselben App-Instanz erneuern. Zusätzlich einen Neustart nach 425 und die ausdrückliche Ablehnung eines ungültigen Tokens getrennt prüfen.

Bei unbestätigter 60-m-Freigabe einen geplanten Start mit zwei Bereitschaftsmeldungen laden. Bei 9.999 ms Verspätung darf die Lobby noch keinen verpassten Start anzeigen. Ab 10.000 ms gilt der Start beim nächsten Kartentakt als verpasst, auch ohne weitere Antwort. Eine alte Antwort darf das Fenster nicht verlängern. Bei ausstehender Zielzeit hat die Wiederaufnahme des Ergebnisses Vorrang.

[Zugriff des Anmeldediensts prüfen](fresh-database-rehearsal.md#v513). Die Proben ersetzen kein signiertes Upgrade mit echter Keychain und kein Duell mit zwei iPhones.

## V514

Im isolierten Browserlauf mit `STREET_QA_DUEL_RECOVERY=1` zusätzlich einen bestätigten 60-m-Start von vor 20 Sekunden zurückgeben. Die Seite in den Hintergrund versetzen, nur die Geräteuhr auf zwei Sekunden vor den Start zurückstellen und die Seite wieder einblenden. Auf eine neue erfolgreiche Abfrage und die Verarbeitung derselben Duell-ID durch die App warten. Der verpasste Start bleibt gesperrt. Weder Countdown noch Live-Rennen oder Ergebnis dürfen erscheinen. Keine Bereitschaft, Zeit oder Absage schreiben.

Im Zeitmodell die erste Kalibrierung über einen Wechsel zur Rangliste behalten. Bei 9.999 ms Verspätung bleibt der Start möglich, bei 10.000 ms ist er verpasst. Ein Sprung der Gerätezeit um mehr als 250 ms gegenüber der monotonen Uhr schließt das Fenster dauerhaft für diesen Start. Neue Duelle und neue Anmeldungen getrennt prüfen. Ein offener Zielbeleg behält Vorrang.

Die Startzeit bleibt im Arbeitsspeicher der laufenden WebView. Nach einem vollständigen Neustart braucht die App eine neue Prüfung des Serverstands. Gesperrtes Display, echter Uhrenwechsel und paralleler Start auf zwei iPhones sind separat zu prüfen.

## V515

Nach lokal gesichertem 60-m-Zieleinlauf eine veraltete Duellkennung hinterlegen und mit zwei Minuten zurückgestellter Uhr neu laden. Die Karte muss auf die Gerätezeit hinweisen. Weder die falsche noch die vorläufig gesperrte Kennung einzeln abfragen. Keine Zeit einreichen und kein Rennen starten. Bei korrigierter Uhr und erneuter Verbindung muss derselbe unveränderte Beleg wieder zur Prüfung erscheinen. Die Bestätigung des Servers bleibt erforderlich.

Im Speichertest beide Speicherplätze und die alte 60-m-Ablage prüfen. Bis einschließlich zwei Sekunden Vorlauf bleibt die bestehende Toleranz. Darüber bis einschließlich vier Stunden nur sonst gültige Einträge behalten. Den Platz gegen Überschreiben schützen und das Streckentraining sowie den nächsten Duellstart sperren. Ein anderer gültiger Beleg bleibt lesbar. Größere Abweichungen, beschädigte Einträge und fremde Konten dürfen keine solche Sperre erzeugen. Auf einem echten iPhone die Rückkehr nach Offline-Betrieb und Zeitkorrektur separat prüfen.

## V516

Den Rücksprung der Uhr zwischen der Duellliste und der Antwort auf die Einzelabfrage auslösen. Trotz leerer Antwort und startbereitem 50-m-Duell müssen die 60-m-Kennung und der unveränderte Beleg erhalten bleiben. Nach der Korrektur den Beleg erneut lesen. Vor der Startbereinigung einen 50-m-Beleg im ausschließlich für 60 m vorgesehenen Platz simulieren. Er darf die Sicherung einer gültigen 60-m-Zeit weder bei korrekter noch bei zurückgestellter Uhr verhindern.

Den Hinweis zur Uhrzeit bei 320, 390 und 440 Pixel Breite sowie in 844 × 390 und 393 × 852 mit Sicherheitsabständen prüfen. Er muss frei sichtbar sein, ohne die Duellliste zu überdecken.

## V517

Mit `node --test tests/testflightAvailability.test.mjs` die [Abfrage der externen Gruppen](ios-native-preview.md#v517--externe-testflight-gruppen-nach-dem-upload) gegen simulierte Apple-Antworten prüfen. Vertauschte IDs, falsche Bundle-ID, abweichende Plattform, mehrdeutige Builds, interne oder leere Gruppen, abgelaufene Tests, fehlende Exportfreigabe und Entzug während der Prüfung müssen scheitern. Auch ein genehmigter Review ohne aktiven externen Test reicht nicht. Keine personenbezogenen Angaben, Token oder fremden Fehlermeldungen ausgeben.

## V518

In der 951-Probe mit dem festgelegten Supabase-SDK zwischen dem Versand einer Erneuerungsanfrage und der Antwort eine neue Anmeldung desselben Kontos in den simulierten Schlüsselbund setzen. Bei Erfolg der alten Anfrage und bei einem abgewiesenen alten Token müssen die neue Anmeldung und ihr Speicherwert unverändert bleiben. Keine alte Erneuerung und keine Abmeldung melden. Antworten mit abweichender Nutzerkennung oder neuer Sitzungskennung dürfen den ursprünglichen Beleg nicht überschreiben. Nach einem Neustart muss die normale Erneuerung wieder möglich sein.

Im Browser denselben Wechsel erst während der Übertragung des Antwortinhalts auslösen. Zusätzlich das Entfernen der Anmeldung, eine inzwischen erfolgte Tokenrotation und eine späte Drosselung prüfen. Die ungültige alte Anfrage darf die neue Anmeldung nicht sperren. Eine ausdrückliche Ablehnung der noch aktuellen Sitzung muss dagegen weiterhin zur Abmeldung führen. Im Schlüsselbund bleibt eine gesperrte oder unlesbare Sitzung unangetastet.

Auf dem Gerät die bestehende 951-Anmeldung ohne Abmeldung überinstallieren, während der Erneuerung das Display sperren, entsperren und Profil und Verlauf prüfen. Den Kontowechsel sowie eine reguläre Abmeldung wiederholen. Keine echten Anmeldedaten oder Speicherwerte protokollieren.

Bei vollem, gesperrtem und normalem Browser-Speicher mit demselben SDK anmelden und die Sitzung erneuern. Eine später aufgehobene Speicherbegrenzung darf den Anmeldezustand während der laufenden Seite nicht auswechseln. Nur bei regulär beschreibbarem Speicher bleibt die Anmeldung über das Schließen hinaus bestehen.

## V519

Die 951-Bestandsprüfung liest die ID-Vergabe für Sitzungserneuerungen, ohne eine Nummer anzufordern. Auf der isolierten Fehlerkopie nacheinander den Standardwert ersetzen, die Zuordnung der Sequenz lösen, den Zähler hinter die vorhandenen IDs setzen, die letzte vergebene ID erneut anbieten und den Wertebereich ausschöpfen. Jeder Fall muss mit `RNAUT` abbrechen. Nach jeder Korrektur muss der vorherige Prüfwert wieder stimmen.

Nur auf der unabhängigen synthetischen PG17-Kopie nach den drei Duellen als Auth-Rolle den ersten Eintrag widerrufen und einen neuen für dieselbe Sitzung anlegen. Ein zweiter Widerruf des alten aktiven Eintrags muss null Zeilen treffen. Der zweite Zugang und die acht übrigen Tabellen müssen unverändert bleiben. Nach dem Neustart die Sequenz, beide Verknüpfungen, alle neun Tabellen, die privaten Voreinstellungen, Zeiten und Wertungen für 50, 60 und 100 m erneut prüfen. Die Quelle bleibt unverändert. Der Test enthält keine Token und deckt weder den echten Supabase-Login noch den iOS-Schlüsselbund ab.

## V520

In der normalen App den 60-m-Zieleinlauf mit zurückgestellter Geräteuhr wieder öffnen. In der leeren Liste die Anweisung zur automatischen Uhrzeit und die lokale Sicherung kontrollieren. Nach Korrektur die noch ausstehende Bestätigung und genau eine Aktion zum Prüfen erwarten. Auf 320, 390, 393 und 440 Pixel Breite sowie im Querformat mit 844 Pixeln kontrollieren, dass die Hinweise sichtbar bleiben. Kartenwechsel und Navigation müssen erreichbar bleiben.

Eine fremde 100-m-Ausschreibung über Realtime einblenden, solange die 60-m-Zeit ungeklärt ist. Ohne bekannten Namen muss „Ein Platz frei“ erscheinen. Weder Beitritt noch neuer Start dürfen angeboten werden. Nach Rücknahme der Ausschreibung das ursprüngliche Rennen prüfen. Nur dessen Status nachlesen, keine neue Zeit senden. Der Workflow stellt unter `street-finish-recovery-review` fünf synthetische Ansichten für den Vergleich bereit. Das echte Update mit Uhrkorrektur, Netzwechsel, zwei Geräten und einer privaten Einladung separat prüfen.

## V521

In der regulären App bei der lokal gesicherten 60-m-Zeit die 100-m-Ausschreibung über Realtime empfangen. Die Bahn soll sichtbar sein, die Ursache der Sperre direkt unter der Karte stehen und die Aktion „Zielzeit lokal · Prüfen“ erreichbar bleiben. Bei 320 und 390 Pixeln Breite die Hinweisfläche auf Überdeckung durch Status und Dock prüfen. Eine Ladefehlermeldung oder ein Abgleichhinweis hat Vorrang.

Beim Tippen den Abruf des exakten Duells anhalten. Die Gerätezeit zwei Minuten zurückstellen und die Antwort freigeben. Die App soll die Uhrkorrektur erklären und den unveränderten Zielbeleg behalten. Keine Meldung über eine verlorene Zeit. Nach der Korrektur denselben Status erneut nachlesen. Der lokale Regressionstest unterscheidet außerdem einen anderen gültigen Zieleinlauf, eine entfernte Zeit, eine unveränderte Zeit und einen Kontowechsel. Die sieben synthetischen Ansichten in `street-finish-recovery-review` getrennt von der Prüfung mit zwei echten iPhones beurteilen.

## V522

Die abgelaufene synthetische 951-Anmeldung im regulären Einstieg zuerst mit HTTP 500 und danach mit einer HTML-Fehlerseite mit HTTP 403 konfrontieren. Nach der ersten erfolgreichen Erneuerung und erneutem Öffnen müssen dasselbe Profil und die 60-m-Zeit vorliegen. Im SDK-Test zusätzlich abgebrochene Antworten und unbekannte Fehler prüfen. Kein Zugriff aus der abgelaufenen Sitzung, keine Löschung und kein Ersatz der späteren Anmeldung. Bei eindeutigem Widerruf bleibt das Profil auch nach dem Neustart verborgen. Den echten Schlüsselbund und den verbundenen Auth-Dienst separat prüfen.

Nur auf der synthetischen dritten PG17-Kopie die internen Trigger von auth.refresh_tokens und auth.sessions einzeln deaktivieren. Danach mit ausgesetzter Prüfung einen verwaisten Verweis anlegen und die Prüfung vor dem Lesen wieder aktivieren. In allen drei Fällen muss der Abgleich mit RNAUT stoppen und nach Rücknahme wieder exakt den vorherigen Bestand erkennen. Keine Testschreibvorgänge am echten Server oder dessen Sicherung.

## V523

Beim simulierten TestFlight-Upload nach erfolgreicher Anmelde- und Sprintprüfung eine fehlende oder fehlerhafte Street-Antwort einspeisen. Auch nach einer erfolgreichen Vorbereitung muss der zweite Abruf mit den Daten des signierten Pakets einen zwischenzeitlichen Ausfall erkennen. Bei einem Fehler keine Serverantwort protokollieren.

Nur auf der isolierten 951-Kopie den [SQL-Kandidaten](ios-native-preview.md#v523) nach den Strecken- und Community-Diensten einspielen. Vorübergehend die Speicherfunktion für private Strecken umbenennen und separat ein unzulässiges Leserecht für den Kalender erteilen. Die anonyme Katalogprüfung muss jeweils NULL liefern. Nach Rücknahme beider Änderungen und Neustart in einer neuen Verbindung die Versionskennung erneut prüfen. Keine dieser Änderungen auf einem verbundenen Projekt ausführen.

## V524

Eine private Variante A speichern, die Bestätigung und das erste Nachlesen unterbrechen. Eine Variante B versuchen und dann zu A zurückkehren. Der Editor muss die erste Kennung wiederfinden. Eine exakt passende eigene Strecke öffnet sich ohne zweiten Upload. Nur HTTP 200 mit einer leeren Liste und bestätigter Trefferzahl null erlaubt nach erneutem Tippen einen weiteren Versuch mit derselben Kennung. Bei leerem Antworttext, JSON null, mehreren Zeilen, fremdem Konto, geänderter Richtung oder abgelöster Sitzung darf kein weiterer Schreibzugriff erfolgen.

Im Browser mit Testkonto die erste Speicherung der gewählten Alternative auf dem simulierten Server behalten. Beide ersten Antworten scheitern lassen. Namen, Auswahl, privaten Speicherort und die erreichbare Aktion bei 320 und 390 Pixeln prüfen. Beim zweiten Tippen muss sich die richtige Detailansicht nach insgesamt einem Upload öffnen. Die Aufnahmen für diesen Ablauf liegen im CI-Artefakt `street-route-save-review`. Nach einem Kontowechsel darf der andere Läufer keinen Entwurf übernehmen. Die Wiederholung gilt nur im geöffneten Editor.

## V525

Den Upload mit gültiger E-Mail- und Sprintantwort, aber der alten Street-Kennung simulieren. Die Vorbereitung muss abbrechen. Die zweite Abfrage vor dem Upload muss ebenfalls die neue Kennung verlangen. Mit `python3 -B scripts/test_rival_upgrade_probe.py` die geprüften Funktionskörper in der tatsächlichen Installationsreihenfolge mit dem Katalogabgleich vergleichen.

Nur in der isolierten Wiederherstellung von 951 zuerst die öffentliche Speicherfunktion und nach dem Zurücksetzen die private Nachrichtenfunktion durch wirkungslose Testkörper ersetzen. Parameter, Rechte und Sprache unverändert lassen. Unter der anonymen Rolle darf die Street-Prüfung in beiden Fällen keine Bestätigung liefern. Nach Rücknahme der Änderungen und erneut nach dem Neustart muss die zweite Kennung wieder vorliegen. Keine Ersatzfunktion aufrufen.

## V526

Den Zugriff auf den lokalen Platz für 60 m im Testkonto sperren. Beim Versuch, 100 m solo zu starten, muss eine erneute Prüfung möglich sein. Auch nach erfolgreicher Prüfung dürfen die Sensoren erst auf ausdrücklichen Wunsch starten. In einem zweiten Fenster eine unbestätigte Zeit mit einem Messende vor der Korrektur der Geräteuhr hinterlegen. Die Zeit muss unverändert bleiben. „Zielzeit prüfen“ führt zur Kartenliste. Die Prüfung gilt auch beim erneuten GPS-Start, beim Countdown und bei GO.

Beim ersten privaten Lauf im Browsertest den Messwert behalten und auf den Schreibversuch mit HTTP 404 und einer leeren JSON-Liste antworten. Das SDK liefert dafür HTTP 200. Weder eine leere Abfrage noch eine abweichende Zeit darf den Lauf bestätigen. Erst nach der passenden eigenen Zeile darf der Ghost verfügbar werden. Genau ein Schreibzugriff für diesen Lauf. Der nächste Lauf nutzt die reguläre Bestätigung mit HTTP 201. Die Aufnahmen liegen im CI-Artefakt `street-sprint-save-review`. Die SDK-Tests prüfen zusätzlich eine 404-Antwort ohne Inhalt und eine vorläufige Annahme mit HTTP 202.

## V527

Mit dem installierten SDK die 60-m-Zeit absenden sowie Ergebnisse, aktive Duelle und eigene Löschanträge lesen. Für jede Anfrage HTTP 404 mit leerem Text, JSON-Liste, null, false oder HTML simulieren. Alle müssen als unbestätigt gelten. Auch ein 404-Hinweis mit „0 rows“ darf bei einer Einzelabfrage keinen Erfolg melden. Als Gegenprobe eine erfolgreiche leere Liste und eine strukturierte Meldung für eine fehlende Serverfunktion prüfen. Die Regel gilt nur für den eigenen Datenbankpfad. Sitzungen, Abmeldung und Dateispeicher getrennt prüfen.

Im 60-m-Browsertest die erste Zielzeit auf dem simulierten Server behalten und zunächst ohne Inhalt mit 404 antworten. Danach die Ergebnisabfrage mit 404 und einer leeren Liste beantworten. Bis zur erfolgreichen Statusprüfung muss die Zeit unbestätigt bleiben. Die App darf währenddessen weder eine erneute Übermittlung anbieten noch selbstständig senden. Im Artefakt `street-sprint-save-review` die Aufnahme `duel/60-save-unknown.png` sowie beide Profilansichten und Replay-Perspektiven prüfen.

## V528

`node --test --test-isolation=none tests/duelReplayDiagnostics.test.mjs` muss bei erfolgreicher und bei fehlgeschlagener Diagnoseaufnahme denselben ursprünglichen Fehler weitergeben. Der erste Eintrag nennt die betroffene Seite und den Stand der letzten Aufnahme. Die optionale Diagnoseaufnahme hat drei Sekunden Zeit. Die regulären Aufnahmen und Aktionen behalten ihre Grenzen.

Im Browserlauf mit `STREET_QA_REPLAY_GAP=both` müssen beide Testkonten trotz GPS-Unterbrechung die bestätigten Zeiten des 100-m-Duells erhalten. Die beiden PNG-Exporte mit 1080 × 1080 Pixeln laufen auf der gemeinsamen Grafikausgabe nacheinander. Rennen und Ergebniskontrolle bleiben parallel. Für beide Konten die Zeitkarte, den Hinweis auf die unterbrochene Ortung, die gesperrte Wiedergabe und die Revanche prüfen.

## V529

In `tests/duelReplayView.test.mjs` die nächste Statusabfrage nach fünf Sekunden offen halten. Acht Sekunden später müssen die Gegenspur und der Look verschwinden. Die verspätete Bestätigung darf sie nicht erneut einblenden. Erst nach „Erneut prüfen“ müssen ein neuer Status und eine neue Spur angefordert werden. Bei einer kürzeren Serverfreigabe muss der Vergleich schon zu deren Ende schließen. Beide Zeitgrenzen auch mit einer verspäteten Antwort vor der Ausführung des Zeitgebers prüfen.

Beim Verbindungswechsel während der Abfrage zunächst nur das Online-Merkmal ändern. Auch ohne Offline-Ereignis darf keine verwaiste Gegenspur stehen bleiben. Beim Wiederverbinden eine neue Freigabe abfragen. Im 60-m-Browserlauf die Meldung „Replay interruption“ für den simulierten Ausfall während der Wiedergabe prüfen. Sie enthält die Dauer vom Aktivieren des Testfehlers bis zur Prüfung der eigenen Spur sowie die letzten Aufrufzeiten und Antwortstatus. Das 15-Sekunden-Limit für die Meldung bleibt unverändert. Auf echten iPhones getrennt prüfen, wie schnell die App bei ausgelasteter Grafikausgabe oder nach dem Entsperren reagiert.

## V530

Nur in einer privaten Sitzung aus einem geprüften Checkout ausführen. Die Sicherung und die Zugangsdaten bleiben außerhalb des Projekts. Der lokale Docker-Daemon muss über den Unix-Socket erreichbar sein. Die wiederhergestellte Kopie in `supabase_db_runnit-check` muss laufen und vom Netzwerk getrennt bleiben. Das Skript prüft den Container vor und nach dem Lesen. Es startet keine Dienste, importiert keine Daten und ändert keine Berechtigungen.

1. `bash scripts/verify-sprint-restore.sh --local-copy` prüft ausschließlich die Kopie. `LOKAL_OK` bestätigt 18 bestandene Bedingungen und eine lesbare Inventur. Ein Vergleich mit der Quelle steht dann noch aus.
2. Für den Vergleich die Schreibzugriffe während Sicherung, Wiederherstellung und Prüfung durchgehend pausieren. Die Pause wird organisatorisch sichergestellt. Auf dem Prüfgerät muss der private libpq-Dienst `runnit_beta_source` mit geprüfter TLS-Verbindung eingerichtet sein. `bash scripts/verify-sprint-restore.sh --compare-local` liest die Quelle, die Kopie und nochmals die Quelle. Die beiden Lesungen der Quelle müssen übereinstimmen, die Cluster verschieden und die Inventare gleich sein. Ohne Argumente verwendet das Skript wie bisher zwei private libpq-Dienste.
3. Bei einem Stopp die Kopie isoliert lassen. `STOP_CONTAINER` und `STOP_NETZ` betreffen die Testumgebung. Bei `STOP_951` die Voraussetzungen der alten Beta prüfen. `STOP_AUTH`, `STOP_POSTGREST` und `STOP_REALTIME` grenzen Fehler auf Anmeldung, Datenbankzugang und Veröffentlichung der Duelle ein. Keine ungeprüfte Rechtekorrektur ausführen. Nur den Status weitergeben. Auch bei Übereinstimmung bleiben Anmeldung, Wiederaufnahme, Neustart und Freigabe gesondert zu prüfen.

`python3 -B scripts/test_sprint_restore.py` prüft mit synthetischen Ausgaben unter anderem die Reihenfolge, die Sperre in CI, abweichende Inventare, eine erneute Netzverbindung sowie das Unterdrücken von Prüfsummen und Fehlermeldungen. In CI niemals eine echte Sicherung oder Verbindung bereitstellen.

## V531

Die [Aufrufe für die Wiederherstellung](#v530) bleiben gleich. `--local-copy` prüft an der lokalen Docker-Schnittstelle den laufenden Container vor und nach dem Lesen. Zulässig sind ein vom Netzwerk getrennter Container oder Docker mit `--network=none` und ausschließlich dem zugehörigen Nullnetz. Der Test lehnt weitere Netze, den Host und den Netzwerkzugriff über einen anderen Container ab.

Bei `STOP_951` enthält die Ausgabe nur dann die fehlgeschlagenen Prüfungen, wenn alle 18 Wahrheitswerte lesbar sind. Für den Test mit zu weit reichenden Duellrechten die vier Namen `session_schema_acl`, `join_duel`, `ready_for_duel` und `submit_duel_result` erwarten. Die Namen grenzen die Ursache ein. Sie erteilen keine Freigabe für Änderungen an der Quelle.

Der isolierte SQL-Lauf prüft in `test_sprint_transition_preflight.sh` nach dem Wiederherstellungsversuch die unveränderte synthetische Datenbank `runnit_951_source`. Die gemeinsame Docker-Funktion muss dieselben 18 positiven Ergebnisse und beide Inventarwerte liefern wie der direkte Aufruf von `sprint_restore_951.sql` im Container. Im Protokoll nur die Bestätigung `[sprint-docker]` ausgeben. Die private Verbindung und das Skript für den Betreiber bleiben außerhalb dieses Tests.

## V532

Nur privat und nach Kontrolle der Projektverknüpfung in `~/runnit-check` den Befehl `bash scripts/verify-sprint-restore.sh --probe-linked` ausführen. Die Kopie bleibt vom Netzwerk getrennt. Benötigt werden Bash, Python 3, Docker, npx und die Anmeldung beim Standardprofil von Supabase. npx kann die CLI 3.7.0 herunterladen. Die Zugangsdaten bleiben in der lokalen CLI. Keine Sicherung, Anmeldedaten oder Inventarwerte in Chat, CI oder Repository übernehmen.

Der Leser akzeptiert nur die festgelegten SQL-Dateien nach Prüfung ihrer SHA-256-Werte. Beide Transaktionen sind explizit lesend und enden mit ROLLBACK. Der CLI-Filter für einfache SELECT-Anweisungen akzeptiert die Transaktionsgrenzen und den DO-Block nicht. Deshalb bestätigt das Skript ausschließlich die festgelegten Abfragen selbst. Der private libpq-Prüfweg bleibt unverändert verfügbar.

Bei `STOP_ANMELDUNG` zuerst die CLI-Anmeldung prüfen. Bei `STOP_SERVER_GEAENDERT` war die Quelle instabil. `INVENTAR_ABWEICHEND` bedeutet, dass die beiden Lesungen der Quelle übereinstimmten und die Kopie abwich. `MOMENTAUFNAHME_OK` belegt die Übereinstimmung zum Prüfzeitpunkt. Für die Freigabe bleiben ein unabhängiger Vergleich unter Schreibpause, Anmelde- und Wiederanlauftests sowie die gesonderte Serverfreigabe erforderlich.

## V533

Wenn die Momentaufnahme von V532 abweicht, in derselben privaten Umgebung `bash scripts/verify-sprint-restore.sh --diagnose-linked` starten. Der Vergleich prüft weiterhin alle 18 Bedingungen und den vollständigen Inventarwert. Beide Lesungen der Quelle müssen auch in den Teilwerten übereinstimmen. Bei gleicher Clusterkennung, unvollständiger Antwort oder Netzwerkanschluss der Kopie abbrechen. Keine Werte der Datenbank oder Prüfsummen ausgeben.

Die zusätzliche Zeile `ABWEICHUNG` nennt nur feste Bereiche. Die ersten acht Bereiche vergleichen Tabelleninhalte samt Tabellennamen. Leere oder fehlende Tabellen und eine andere Spaltenfolge können deshalb ebenfalls einen Unterschied auslösen. TABELLEN erfasst Eigentümer und RLS-Merkmale, SEQUENZEN die Zuordnung und den Zählerstand. Die restlichen Kategorien unterscheiden Definitionen und Rechte. Bei NICHT_ZUGEORDNET bleibt der Gesamtvergleich gesperrt. Keine Rechte automatisch ergänzen, Daten überspringen oder eine Abweichung als Freigabe behandeln.

Im 60-m-Duell bei Vierteltempo vor dem Start eine echte erfolgreiche Statusantwort abwarten. Die Uhr muss laufen, bevor die nächste Statusabfrage fehlschlägt. Innerhalb von 15 Sekunden die Fehlermeldung und das Entfernen der Gegenspur prüfen. Nach manueller Freigabe muss der eigene Lauf am gehaltenen Zeitpunkt pausiert bleiben.

## V534

Die private Abfrage aus V533 bleibt unverändert aufzurufen. Nach der Übersichtszeile erscheint jeder Bereich einzeln. Für Katalogunterschiede folgen feste Kürzel. FEHLT bedeutet, dass die Gruppe nur in der Quelle vorkommt. ZUSAETZLICH gilt im umgekehrten Fall. WENIGER und MEHR beziehen sich auf die Anzahl der Einträge in der Kopie. ANDERS bedeutet gleiche Anzahl bei abweichendem Inhalt. Die Anzahl allein belegt keine Teilmengenbeziehung.

TRG_KONTO bezeichnet den Trigger für die Profilanlage auf auth.users. TRG_PROFIL und TRG_DUELL betreffen public.users und public.duels. IDX unterscheidet Indizes der Authentifizierung und der App. STD steht für Standardrechte, TAB für Rechte an Tabellen und anderen Relationen, FN für Funktionsrechte. Die Rechte werden sowohl nach Objekten als auch nach Empfängergruppen verglichen. Beide Meldungen können dieselbe Abweichung beschreiben.

Nur die vorgegebenen Kürzel ausgeben. Mit synthetischen Antworten fehlende, zusätzliche, anders definierte und unvollständige Gruppen prüfen. Bei instabiler Quelle und unvollständiger Ausgabe keine Gruppen zuordnen. Auch bei übereinstimmenden Nutzdaten niemals Rechte aus der Anzahl ableiten oder einzelne Prüfteile ignorieren. Vor Freigabe einen vollständigen Abgleich in bestätigter Schreibpause und eine isolierte Prüfung der Profilanlage durchführen.

## V535

Nur auf der für die Probe eingerichteten, vom Netzwerk getrennten Kopie und mit erhaltener privater Sicherung verwenden. Die reine Diagnose aus V534 bleibt unverändert. Der ausdrückliche Aufruf `bash scripts/verify-sprint-restore.sh --align-local-copy` kann die lokale Datenbank verändern. Er liest die Quelle über die bisherige CLI-Anmeldung. Die beschreibbare Sitzung verwendet ausschließlich den Unix-Socket im fest identifizierten lokalen Docker-Container. Sie erfordert dort den lokalen Datenbankadministrator. Bei fehlendem Zugang abbrechen, keine Kennwörter zurücksetzen.

Voraussetzung sind zwei übereinstimmende Lesungen der Quelle, verschiedene Cluster, dieselben Tabelleninhalte und ausschließlich die fünf bekannten abweichenden Kategorien. Vor den Änderungen den lokalen Stand erneut prüfen. In einer Transaktion die fehlenden Indizes und den Trigger ergänzen und ausschließlich überzählige Clientrechte entfernen. Bei abweichendem vollständigem Inventar, instabiler Quelle oder fehlender Isolation die Transaktion ohne Speichern beenden. Im wegwerfbaren PostgreSQL-Test die Rücknahme bei falschem Sollwert und geänderter Quelle durch erneutes Auslesen belegen. Danach eine vollständige Übereinstimmung vor und nach dem Speichern verlangen.

KOPIE_OK beschreibt nur den erneuten Vergleich der lokalen Wiederherstellung mit der Quelle. Bei einer unterbrochenen Bestätigung oder fehlender Nachkontrolle zuerst die lesende Diagnose wiederholen. Keine Änderungen an der Quelle oder Veröffentlichung ableiten. Die Speicherung belegt weder eine durchgängige Schreibpause noch die Funktionsfähigkeit des Auth-Dienstes oder der Profilanlage auf einem Gerät.

## V536

Nur im isolierten PostgreSQL-Test auf der wegwerfbaren Datenbank runnit_catalog_fixture ausführen. Die Anmeldung wird auf Datenbankebene durch Einträge mit der Rolle supabase_auth_admin simuliert. Vor dem Abgleich dürfen beide Einträge ohne Trigger kein Profil erzeugen. Danach müssen die beiden IDs genau den bereinigten Anzeigenamen und den Ersatznamen Runnit-Läufer erhalten. Auch eine mitgelieferte Zustimmung in den Metadaten darf die Rangliste nicht aktivieren. Direkte Funktionsaufrufe durch anon oder authenticated dürfen nicht freigeschaltet werden.

Beide Versuche zurückrollen und jedes Mal das komplette Inventar mit dem Zustand vor dem Versuch vergleichen. Für die private Kopie bleibt der Aufruf aus V535 unverändert. Aus diesen Tests folgt keine Freigabe für echte Registrierung, Zustellung von E-Mails, Sitzungswechsel, Serverinstallation oder ein Update auf dem iPhone.

## V537

In der separaten Probe aus V536 Tabellenrechte und explizite Spaltenrechte gleichzeitig setzen. In einer eigenen Transaktion das Leserecht für die Profiltabelle entfernen. Der Zugriff auf den Anzeigenamen muss dabei ebenfalls verloren gehen. Nach der Rücknahme die vollständige Liste der direkten Spaltenrechte mit dem Ausgangszustand vergleichen. Den Abgleich der Kopie ausführen. Die direkten Spaltenrechte müssen erhalten bleiben, die überzähligen Tabellenrechte müssen entfallen. Statusänderungen dürfen nicht zum Schreiben der Startzeit berechtigen.

Auf der isolierten Kopie ausschließlich mit dem aktuellen Stand der Skripte und dem Aufruf aus V535 arbeiten. Die Korrektur stellt nur vorher explizit vom Eigentümer vergebene, nicht delegierbare Spaltenrechte für die fest begrenzten Felder wieder her. Kein pauschales GRANT. Bei einer erneuten Abweichung vor dem Speichern geben REST-Zeilen die verbliebenen Gruppen an. Bei SQL-Fehlern nur die festen Stoppmeldungen auswerten. Vor einer erneuten Ausführung bei unklarem Speicherstatus immer erst lesend prüfen.

## V538

Mit `node --test tests/testflightAvailability.test.mjs` die Gruppenliste ohne Apple-Zugang prüfen. Eine vertauschte Reihenfolge und eine zusätzliche interne Gruppe müssen zulässig bleiben. Für interne Gruppen dürfen keine Mitgliedschaften gelesen werden. Zusätzliche externe Gruppen auch dann ablehnen, wenn sie erst bei der Schlussabfrage auftauchen. Fehlende Gruppendetails, doppelte Verknüpfungen, Folgeseiten, widersprüchliche Gesamtzahlen und eine volle Seite ohne Gesamtzahl dürfen keinen positiven Nachweis liefern. In der Fehlermeldung dürfen keine Gruppenkennungen stehen.

Die [private Prüfung](ios-native-preview.md#v538) erst nach dem signierten Upload für den richtigen Build vornehmen. Die Tests verwenden ausschließlich simulierte Antworten und stellen keine Einladung oder Geräteabnahme dar.

## V539

Mit `node --experimental-strip-types --test tests/gpsFieldTrialSummary.test.mjs` die [Referenzprüfung](gps-field-validation.md#v539) ausführen. Für 50, 60 und 100 m jeweils denselben synthetischen Browserbericht mit und ohne Spitzenbeschleunigung eintragen. Erwartet werden sechs begonnene Versuche, sechs mehrdeutige Berichte und kein Zeitvergleich. Bei zwei unterschiedlichen gemessenen Beschleunigungen pro Distanz müssen alle sechs Vergleiche möglich bleiben. Ein dritter verkürzter Bericht für 60 m kann zu beiden Varianten passen. Dann bleiben alle drei 60-m-Berichte unabhängig von der Reihenfolge ausgeschlossen. Ungültige Referenzen und unerlaubte Felder müssen weiterhin einen Fehler auslösen.

## V540

`node --test tests/hostedAuthSmoke.test.mjs` verwendet nur simulierte Antworten. Für 50 und 100 m jeweils einen fehlenden Eintrag in jedem der sechs Lesevorgänge nachstellen. Vertauschte Distanzen und eine sichtbare Zeile im Zweitkonto, im Gastmodus oder unter einem der beiden abgemeldeten Zugangsnachweise müssen zum Fehlschlag führen. In jedem Fehlerfall die Abmeldung aller drei Testsitzungen prüfen. Die 60-m-Regel für alte Clients bleibt unverändert.

Der [reale Test](hosted-auth-smoke.md#v540) erfordert weiterhin ein gesondert genehmigtes Projekt mit ausschließlich synthetischen Konten und Läufen. In dieser Prüfung keine Anmeldung bei RUNNIT-BETA oder Runnit vornehmen.

## V541

Im GitHub-Job „Fresh schema and combined release candidates“ startet `scripts/test-sprint-http.sh` nach der getrennten Wiederherstellungsprobe einen über den Image-Digest festgelegten PostgREST-Container. Er nutzt den abgeschotteten Netzwerkbereich der PostGIS-Testdatenbank und einen privaten Unix-Socket. Die neue Testdatenbank ist ein Klon der aktualisierten 951-Kopie mit zwei künstlichen Konten. Der Test erzeugt für diesen Lauf eine eigene Datenbankrolle und einen eigenen Schlüssel.

`scripts/qa-sprint-http.mjs` verlangt beide öffentlichen Versionsantworten und je HTTP 201 für den 50-m-Lauf des älteren und den 100-m-Lauf des aktuellen Clients. Der Besitzer muss beide Läufe mit und ohne Versionsangabe sehen, den wiederhergestellten 60-m-Lauf ausschließlich mit der aktuellen Angabe. Gast, zweites Konto und eine im Sitzungsbestand fehlende Sitzung dürfen auf keiner der drei Distanzen einen Eintrag lesen. Abschließend muss die gültige Sitzung des Besitzers den 60-m-Lauf wieder sehen.

Der Test protokolliert nur Prüfschritte, HTTP-Status und gegebenenfalls Fehlercodes. Für Supabase Auth, die tatsächliche Weiterleitung der Header im gehosteten Projekt und das Update auf dem iPhone sind eigene Nachweise erforderlich.

## V542

Das PostgREST-Image startet das Programm über den Docker-Standardbefehl. Ein angehängtes `--version` ersetzt ihn und verhinderte den Test. Den Dienst direkt starten und die beiden Versionsabfragen der App über den privaten Socket abwarten. Bei Fehlern nur den Containerstatus und vorab festgelegte Fehlerklassen ausgeben. Weder rohe Protokolle noch Zugangsdaten protokollieren.

## V543

Im selben privaten PostgREST-Test wie [V541](#v541) prüft `scripts/qa-course-http.mjs` die frei geplante Strecke „Aero Park“ aus `scripts/qa-shared-courses.mjs`. Die drei Punkte ergeben mit `lengthOf` aus `src/street/geometry.ts` rund 441,40 m. Bei der Wiederholung des Speicherns muss dieselbe ID zurückkommen. Die Abfrage der privaten Version muss Punkte, Länge, Besitzer und Erstellungszeit liefern. Fremdkonto und fehlende Sitzung dürfen die private Zeile nicht sehen.

Vor Veröffentlichung sind die Liste leer und der Einzelabruf gesperrt. Während der Freigabe müssen Liste und Einzelabruf ausschließlich Link-ID, Name, Punkte und Länge liefern. Das zweite Konto darf die Freigabe nicht widerrufen. Nach Widerruf durch den Besitzer müssen beide Abrufe gesperrt oder leer sein, die Wiederverwendung des Links scheitern und die private Zeile unverändert bleiben. Die Geometrie ist synthetisch und belegt keine GPS-Genauigkeit.

## V544

Die isolierte HTTP-Probe ruft zusätzlich `scripts/qa-replay-http.mjs` auf. Sie verwendet `duelReplay` und die Sitzungsprüfung aus der App. Die Auskünfte zu Anmeldung und Benutzer kommen aus dem synthetischen Test. Ein kleiner Adapter übergibt die tatsächlichen RPC-Parameter mit der jeweiligen Testanmeldung über den privaten Socket an PostgREST. Die Probe nutzt die gespeicherten Ergebnisse aus dem konkurrierenden 60-m-Zieleinlauf mit 9.001 und 9.002 Millisekunden. Den Bereinigungslauf ausschließlich auf dem separaten Testklon ausführen.

Vor der zweiten Einwilligung darf keine Spur sichtbar sein. Beide Perspektiven müssen die eigene und die gegnerische Spur korrekt zuordnen. Beim einfachen Abruf darf kein Outfit erscheinen. Beim erweiterten Abruf erhält nur das erste Konto den vom zweiten Konto freigegebenen Look. Nach Widerruf sind Zugriff und erneute Freigabe gesperrt. Zum Schluss direkt in PostgreSQL prüfen, dass nur ein geleerter Replay-Beleg bleibt und beide Profile sowie alle vier Ergebnisse unverändert sind. Das produktive Ausführen und Überwachen der regelmäßigen Bereinigung bleibt eine eigene Anforderung.

## V545

In der lokalen V544-Bildprüfung blieben die nummerierten Schaltflächen für Oberteile auch nach 60 Sekunden sichtbar. Der bisherige Ablauf konnte nach zwei Fehlschlägen am selben Bild die restliche Leiste unbearbeitet lassen. Die neue Auswahl in `catalogueAttempts.ts` verschiebt ein zweimal fehlgeschlagenes Bild hinter die anderen sichtbaren Varianten. Pro Bild sind höchstens drei Versuche vorgesehen. Drei aufeinanderfolgende Fehlschläge beenden die automatische Folge. Neue Auswahl, Scrollen und Rückkehr zur sichtbaren Leiste erlauben einen neuen Versuch. Die App übernimmt weiterhin nur passende gerenderte Bilder in den Cache.

`tests/catalogueAttempts.test.mjs` prüft zwei Ausfälle, ein dauerhaft defektes Bild, ein stehen gebliebenes Grafiksystem und die geänderte Auswahl. `scripts/qa-account-studio.mjs` simuliert bei der Gesichtsauswahl zweimal hintereinander einen fehlgeschlagenen WebGL-Transfer. Alle drei Varianten müssen anschließend ohne Neuladen als dekodierte Bilder vorliegen. Zusätzlich die Oberteilvorschau und die bedienbaren Nummern auf echten Geräten prüfen.

## V546

In `tests/catalogueSelection.test.mjs` die bisherige Einzelprüfung jeweils mit nur einer sichtbaren Variante durchführen. Bei zwei sichtbaren Oberteilen und zwei Ausfällen am ersten Bild muss die zweite Variante vor dem letzten Versuch am ersten Bild erscheinen. Nach drei aufeinanderfolgenden Ausfällen darf kein Timer aktiv sein. Nach Scrollen die ausgewählte und dann die neue sichtbare Variante prüfen. Die vorherige unsichtbare Nachbarkachel bleibt ausgelassen.

In einer Simulation mit sieben sichtbaren Oberteilen und zwei aufeinanderfolgenden Fehlschlägen am ausgewählten Bild lieferte V544 kein Bild und V546 alle sieben. Bei einer dauerhaft defekten Kachel waren es sechs. Der Versuch mit künstlichen Übertragungsfehlern ersetzt keine Prüfung des Grafiktreibers auf dem Gerät.

## V547

Im 60-m-Duell bei 500 ms und Vierteltempo eine erfolgreiche Statusantwort abwarten. Die nächste reguläre Statusanfrage des ersten Kontos muss beim Testserver eintreffen. Erst dann dort die Antwort kurz zurückhalten und im Browser die Wiedergabe starten. Sobald die Uhr weiterläuft und beide Bahnen angezeigt werden, liefert der Testserver HTTP 502. Kein Anhalten der Systemzeit und keine Verlängerung der Freigabe.

In „Replay interruption“ müssen `moving` und `failureDelivered` wahr sein. Letzteres erfordert eine im Browser beobachtete 502 auf die Statusabfrage. Die Fehlermeldung allein genügt nicht. Innerhalb des bisherigen 15-Sekunden-Limits müssen Antwort und Meldung vorliegen. Die Gegenspur und das fremde Modell müssen verschwinden, die eigene Uhr muss am Unterbrechungspunkt stehen bleiben. Zur Wiederaufnahme erneut Status und Spuren abrufen. Auf echten Geräten das Verhalten unter Grafiklast separat prüfen.

## V548

Der [manuelle Auth-Test](hosted-auth-smoke.md#v548) fragt die beiden öffentlichen Versionsfunktionen über denselben REST-Zugang wie die anschließenden Profil- und Verlaufstests ab. Der simulierte Transport verlangt die richtigen Pfade, den aktuellen Client-Header und einen leeren JSON-Parameter ohne Sitzung. Beide Antworten müssen vor der ersten Passwortanfrage vorliegen.

Je Funktion prüfen die Tests elf Fehlerfälle einschließlich fehlender Funktion, unvollständiger Antwort, falscher Version, ungültigem JSON und Verbindungsfehler. In jedem Fall muss die Aufrufliste an der betroffenen Funktion enden und die Zahl der Testsitzungen bei null bleiben. Der Test verwendet lokale Antwortattrappen. Für den gehosteten Lauf die Voraussetzungen aus [R03](https://github.com/Tokioace/Runnit/issues/399) beachten.

## V549

Im gerenderten 60-m-Duell mit den synthetischen Zeiten 9,001 und 9,002 s fehlte für die erste Spur ein Messpunkt ab 45 m. Der letzte echte Punkt lag bei 44,5 m. Die Ziellinie allein reicht nicht aus. Auf der zweiten Bahn stützt ein Punkt bei genau 45 m die letzte Abschnittszeit von 2.252 ms. Als Anzeige ergeben sich 2,25 s.

Im Zweiervergleich zeigt die betroffene Zelle „Lücke“. Die zugängliche Beschriftung nennt „Zu wenige Messpunkte“. Der Sprung zum Abschnitt bleibt verfügbar. Keine Fahne für einen unvollständigen Vergleich. Die Zielzeiten und die Wertung bleiben unverändert.

`tests/sprintReplay.test.mjs` rendert die React-Komponente aus beiden Blickrichtungen und bei einer Lücke auf beiden Bahnen. Auch den Ghost mit lückenhaften Abschnitten prüfen. `scripts/qa-replay-http.mjs` kontrolliert die Berechnung nach dem Abruf über PostgREST aus beiden Sitzungen mit und ohne Profil-Look. Beide Nachweise sind synthetisch. Auf iPhones die letzte Zeile in Hoch- und Querformat mit großer Schrift und VoiceOver kontrollieren.

## V550

Die frühere Intervallsuche mit 32 Schritten liefert bei einem synthetischen Wechsel nach genau 6.241,5 ms den Näherungswert 6.241,499999846565 ms. Das ergibt abgerundet 6.241 ms. Der Browserlauf V549 protokollierte die beiden Startwerte, aber keine Rohspuren. Damit lässt sich der Rundungsfall im Test reproduzieren, die genaue Stelle des damaligen Spurwechsels bleibt offen.

Die Browserprüfung ermittelt die zwei benachbarten ganzzahligen Zeitpunkte aus den übermittelten relativen Positionen. Direkt in der Mitte entscheidet der Abstand der Bahnen über den näheren Zeitpunkt. Nur bei Gleichstand innerhalb von 10⁻¹² m und einem echten Seitenwechsel kommen beide Nachbarn infrage. Die erste Ansicht legt die Auswahl für die weiteren Ansichten fest. Auch beim erneuten Sprung in laufender Wiedergabe muss die Zeitlupe genau 750 ms vor diesem Zeitpunkt einsetzen.

`tests/duelReplayDiagnostics.test.mjs` prüft den Halbwert und beide Seiten im Abstand von 0,000001 ms, eine ganze Millisekunde, fehlenden Wechsel und die falsche Richtung.

## V552

Die 951-Inventur prüft die Umkreissuche in Quelle und Kopie anhand des PostgreSQL-Katalogs. Sie ruft keine Standortsuche auf. Die beiden erwarteten SQL-Rümpfe stammen aus `db/one_active_event_60min_lifecycle.sql` und der Variante mit drei expliziten `extensions`-Verweisen. Die Prüfung ist auf diese 951-Varianten begrenzt. Bei einer abweichenden Definition vor der Freigabe den tatsächlichen Funktionsrumpf und den Suchpfad untersuchen.

Im isolierten PostgreSQL-17-Test müssen neun einzelne Eingriffe jeweils mit `RNGEO` scheitern. Dazu zählen Schreibrechte auf eine einzelne Spalte, TRUNCATE, CREATE, drei entzogene PostGIS-Aufrufrechte und drei Änderungen an der Umkreissuche. Nach den automatischen Rollbacks muss die Prüfsumme wieder mit der unveränderten Kopie übereinstimmen. Beide privaten Aufrufwege prüfen die neue SHA-256-Summe der Inventur.

Lokal liefen 20 Wiederherstellungs-, 23 Eingabe- und 8 Upgrade-Tests erfolgreich. In einer zusätzlichen wegwerfbaren Datenbank mit PostGIS 3.5.2 unter `extensions` lieferte die Suche als angemeldete Rolle die erwarteten synthetischen Duelle in der richtigen Reihenfolge. Ohne Schemazugriff lehnte die Prüfung die Kopie ab. Auf der wiederhergestellten Testdatenbank bestanden die 18 Eingangs- und 16 Übergangsbedingungen sowie die Prüfungen für 50, 60 und 100 m einschließlich zweier gleichzeitiger 60-m-Zieleinläufe. Das ist kein gehosteter Konten- oder Feldtest.

## V551

Am 22. Dezember endete die Ausgabe des ersten Browserlaufs von V550 um 19:19:31 UTC nach „Checking saved 100 m Solo → Ghost menu“. GitHub beendete den Auftrag um 19:41:20 UTC. In diesem Zeitraum lagen mehrere Testabschnitte ohne weitere Ausgaben. Die letzte Meldung belegt keinen Fehler beim Start eines 100-m-Laufs.

`scripts/qa-account-street.mjs` meldet feste Prüfschritte für Solo, Nachlesen der Zielzeit, Replay, Ghost-Wechsel, Ziel, Zeitkarte, Rückkehr zum Menü, Profil und Abschluss. Der Timer in `scripts/qa-training-progress.mjs` läuft in Node und beginnt nur an diesen Stellen neu. Bleibt die nächste Bestätigung drei Minuten lang aus, schlägt der Test fehl. Der bestehende Aufräumpfad schließt den Browser. Die kürzeren Zeitgrenzen für Browseraktionen und das Zeitbudget des Auftrags bleiben bestehen.

`tests/trainingProgress.test.mjs` simuliert ausbleibende Antworten, einen Fortschritt unmittelbar vor Ablauf sowie Erfolg und Fehler. Die Überwachung betrifft nur die isolierte Browserprüfung. Die unabhängige Feldmessung bleibt erforderlich.

## V553

In Chromium lokal das Kontoprofil mit synthetischen Läufen und zwei individuellen Looks ohne gespeicherte Bilder öffnen. Zoe bei 390 × 844 und Zak bei 320 × 640 vor und nach der Änderung vergleichen. Auf beiden Breiten passen Figur, Podest, Bestzeit und Einstieg in den Creator ohne horizontales Scrollen. Das glänzende Logo, die spiegelnde Bahn und die transparenten blauen Flächen ergeben ein konsistentes Frutiger-Aero-Bild. Im größeren Profil sind die Kanten von Visier, Haaren und Schuhen mit dem höher aufgelösten Bild klarer. Am kleinen Profil fällt der Unterschied geringer aus. Diese Sichtprüfung gilt nur für die gerenderten Komponenten.

Der Renderer zeichnet das Ganzkörperbild bereits mit 352 × 752 Pixeln. Bei einem fehlenden lokalen Bild übernimmt das Profil diese Auflösung direkt. Kopf, Porträt und die dauerhaft gespeicherten Creator-Bilder behalten ihre Größen. Bei einem zu großen oder fehlgeschlagenen Export nutzt die App denselben Bildpuffer für den zweiten Versuch mit 176 × 376 Pixeln. Die fünf Tests in `tests/duelPortrait.test.mjs` prüfen beide Modelle, die getrennte Porträtanforderung, den Abbruch beim Kontowechsel und beide Fehlerfälle.

Beim gemeinsamen Replay mit 5.250 ms zeigt die eigene Bahn bei 320 Pixeln 34,2 m und bei umgekehrter Perspektive auf 390 Pixeln 33,7 m. Die fehlende Teilzeit von 45 bis 60 m wechselt zusammen mit Zoe die Spalte. Zak behält 2,25 s. Keine der beiden Zellen bekommt eine Siegerflagge. In der Browserprüfung sind die Vergleiche der beiden Puffertypen für CodeQL eindeutiger formatiert.

## V554

Der bisherige Test verglich 176 × 60 Quellpixel ab Zeile 220. Bei einem Bild mit 352 × 752 Pixeln erfasste er damit die linke Hälfte auf halber relativer Höhe. Die in V553 gezählten 3.504 blauen Pixel belegen daher den Stoffwechsel an der Hose nicht zuverlässig.

`scripts/qa-account-studio.mjs` zeichnet beide vollständigen Bilder auf dieselbe logische Größe von 176 × 376 Pixeln und verschiebt sie um 220 Pixel nach oben. Der sichtbare Ausschnitt umfasst jeweils die Zeilen 220 bis 279. Beim ersten Zoe-Look scheitert der Export mit 352 × 752 Pixeln absichtlich einmal. Das Profil muss die kleinere Aufnahme zeigen. Nach dem Stoffwechsel und für Zak muss das Bild in voller Größe dekodieren. Gespeicherte Einstellungen und Bilddaten nach jedem Schritt vergleichen. Den Wechsel zu einem anderen Konto und die Rückkehr mit beschädigtem Bild weiterhin prüfen.

## V555

`tests/hostedAuthSmoke.test.mjs` prüft den vorbereiteten [gehosteten Kontentest](hosted-auth-smoke.md#v555) mit simulierten HTTP-Antworten. Für Konto A eine einzelne private Strecke anhand ihrer Kennung auswählen. Einen anderen Datensatz nach Erneuerung der Sitzung ablehnen. Keine Namen, Geometrien oder GPS-Punkte anfordern. Der Test für die zweite Anmeldung muss dieselbe Kennung prüfen wie der erste Abruf.

Bei Konto B, beim Gast und bei beiden abgemeldeten Zugangsdaten darf keine Zeile sichtbar sein. Eine unvollständige Antwort, ein Serverfehler oder eine fremde Fehlerkennung belegen keine Zugriffssperre. Auch bei fehlgeschlagenen Prüfungen müssen die Testsitzungen abgemeldet werden. Der echte Durchlauf bleibt bis zur separaten Freigabe eines synthetischen Testprojekts und der Übernahme nach develop offen.

## V556

In `qa-account-studio.mjs` nach dem Wiederherstellen eines eigenen Looks ohne passendes Bild drei Speicherereignisse auslösen. Ein fremder Schlüssel und die beiden Outfit-Schlüssel des anderen Kontos müssen das geladene Bild im DOM erhalten. Es darf kein weiterer großer Körperexport folgen. Echte Änderungen des eigenen Looks müssen weiterhin Stoff und Modell wechseln. Der Test scheiterte am unveränderten V555-Build und bestand diese Stelle nach der Korrektur. Das ist eine Chromium-Probe mit Testkonten.

In der isolierten 951-Kopie schreibt `qa-sprint-http.mjs` über PostgREST 50, 60 und 100 m mit eigenen Kennungen. Die Antwort auf einen neuen 75-m-Lauf muss HTTP 403 und SQLSTATE 42501 enthalten. Beim erneuten Lesen müssen die Zeiten je Kennung stimmen, auch die alten 75 m mit 12.340 ms und die vorbereiteten 60 m mit 9.001 ms. Die neue 60-m-Zeit beträgt 9.700 ms. Der aktuelle Client sieht fünf Läufe, der ältere und der ohne Kennung je drei. Fremde Konten, Gäste und eine unbekannte Sitzung dürfen keinen davon lesen. Diese Schreibprobe bleibt auf die wegwerfbare Kopie beschränkt.

Der [gehostete Test](hosted-auth-smoke.md#v556) nutzt weiter ausschließlich Lesezugriffe auf den Laufverlauf. Die lokalen Tests simulieren für jede der zwölf Zugriffskombinationen eine unerwartet sichtbare Zeile pro aktiver Distanz und prüfen die Abmeldung aller drei Testsitzungen.

## V557

Mit `node tests/hostedAuthSmoke.test.mjs` den [Kontentest](hosted-auth-smoke.md#v557) offline prüfen. Im bisherigen Test genügte ein beliebiger Lauf derselben Distanz. Eine andere Kennung oder eine um 1 ms veränderte Zielzeit muss jetzt für jede der drei Distanzen zum Fehler führen. Beide Zugangsdaten der ersten Sitzung und die erneuerte unabhängige Anmeldung prüfen. Abgebrochene Läufe, doppelte Kennungen und ungültige Zeiten dürfen die Ausgangsprobe nicht erfüllen.

Für negative Leseproben weder auf die Kennung noch auf abgeschlossene Läufe einschränken. Alle drei Testsitzungen auch nach einem Vergleichsfehler abmelden. Die lokale Probe verwendet simulierte HTTP-Antworten und verändert keine Daten in Supabase.
