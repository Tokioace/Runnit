# RUNNIT Street Rivals · Integration in die reguläre App

Stand 30. Dezember 2026 · 1.1 (1500) intern auf einem iPhone geprüft · Design separat auf `experiment/runnit-personal-aero`

**Bewertbar sind die Bedienung und das Zusammenspiel der Funktionen mit Testkonten.** Für eine sportlich verbindliche oder öffentlich verfügbare App fehlen insbesondere die Messabnahme auf iPhones, die Integration mit dem echten Konten- und Wertungssystem und die finale Medienproduktion.

## Lokale Designabnahme

Ziel bleibt eine vollständig geprüfte App vor dem externen TestFlight. Die folgenden Änderungen sind lokale Entwürfe. Die Bildfreigabe des Eigentümers steht aus. Die [Offline-Prüfung](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) verwendet simulierte Konten und Positionen.

- Die Chat-Bubble ist in jedem angemeldeten Menü frei verschiebbar. Ihre relative Position bleibt pro Konto auf dem Gerät erhalten. Zahl und freiwillige Kurzvorschau stammen aus dem Postfach. Jeder Tipp öffnet zuerst die Chat-Lobby. Unter „Privat“ und „Crews“ lädt erst die Auswahl eines Gesprächs den Verlauf. Mit der lokalen Servererweiterung zählt die Bubble auch ungelesene Crew-Beiträge. Ohne passendes Porträt erscheint das Chatsymbol. Nach 450 ms Halten erscheint das ×. Erst das Loslassen auf dem × blendet die Bubble in der laufenden Anmeldung aus. Wer über das × hinaus bis zur Navigation zieht, behält die Bubble. In Ruhe weicht sie auch der Karten- und der 100-m-Taste aus. Im Creator hält sie „Sets“ und die rechte Auswahlleiste frei, ohne den gespeicherten Ablageort zu ändern. In der Rangliste kann die Standardposition neben „Routen“ ausweichen, damit Duell, Platzierung und Podest sichtbar bleiben. Beim nächsten erfolgreichen Abruf einer neueren ungelesenen Nachricht erscheint sie wieder rechts nahe der Bildschirmmitte. Der lokale SQL-Kandidat liefert dafür die jüngste Sendezeit des Servers. So erkennt die App auch bei gleicher Zahl und gleichem Vorschautext eine spätere Nachricht. Bei älteren Servern ohne diese Abfrage muss die Zahl steigen. Keine Push-Benachrichtigungen.
- Beim Antippen wächst die Seifenblase von ihrem Ort aus über das Menü. Der Übergang wartet auf die Lobby und respektiert reduzierte Bewegung. Drei kurze WebAudio-Effekte unterscheiden das Öffnen, den Nachrichteneingang und das absichtliche Ausblenden am ×. Das tiefe Blub beim Ausblenden dauert 150 ms. Abbrechen und Verschieben bleiben still. In Chromium fiel beim unmittelbar anschließenden Tipp auf „Profil“ gelegentlich der Klick aus. Dasselbe ließ sich auf einer separaten HTML-Testseite ohne App beobachten. Die iPhone-Prüfung steht aus. Das Postfach wird im Vordergrund 30 Sekunden nach Abschluss des letzten Abrufs erneut abgefragt. Ein bereits vorhandener Zähler beim Anmelden löst keinen Ton aus.
- Bei Rückkehr ins Netz behalten Profil und Home während des Nachladens die bestätigten Werte derselben Sitzung. Das gilt auch für ein leeres Profil. Bei einem Fehler, einer Abmeldung oder einem Kontowechsel verfallen diese Daten. Die Browserprüfung trennt den regelmäßigen Nachrichteneingang vom erneuten Verbindungsaufbau.
- Das Podest zeigt freigegebene Looks und den eigenen Runner. Platz 1 trägt Gold am Hals und hält in der Siegerpose den Pokal. Platz 2 grüßt in Silber, Platz 3 trägt Bronze und stützt die Hände in die Hüften. Die beleuchteten Stufen stehen vor dem Stadion ohne Konfetti. Die Posen entstehen als einzelne Bilder aus den 3D-Modellen des Creators. Fehlt die 3D-Darstellung, bleibt ein passendes vorhandenes Standbild oder das Monogramm sichtbar. Für den eigenen freigegebenen Look wird das gespeicherte Creator-Bild nur verwendet, wenn alle zwölf Merkmale übereinstimmen. Die drei Medaillen haben ein zweifarbiges Band, einen Metallrand und eine geprägte Ziffer. Bei einem Monogramm bleibt das Band verborgen. Die Podestmedaillen ändern weder Profilabzeichen noch XP. Der direkte Zeitvergleich öffnet sich erst nach Auswahl eines Gegners. Über „Vergleich schließen“ geht es zur Liste zurück. Die eigene Zeile bleibt auch auf Rang 280 erreichbar. Der Pfeil vergleicht bestätigte Abrufe derselben Liste in dieser Sitzung. Die mehrseitige Abfrage und die separate Look-Freigabe bleiben mit `VITE_RUNNIT_PODIUM_ENABLED` standardmäßig aus. Ältere Server liefern weiter ihre begrenzte Liste. Ab 301 Plätzen rendert die App vorrangig die sichtbaren Zeilen, die eigenen Nachbarplätze sowie Anfang und Ende der Liste. Ein lokaler Chromium-Vergleich mit 10.000 simulierten Plätzen, ohne 3D-Figuren und mit simulierten Antworten, ergab 1.717 statt 240.108 DOM-Elemente. Die Scrollhöhe blieb gleich. Der Client ruft weiterhin alle Seiten ab.
- Ab 301 Plätzen lädt die App nach der ersten geprüften Seite bis zu drei Seiten parallel. Die gemeinsame Frist von 15 Sekunden und der Abgleich des Datenstands bleiben bestehen. Mit `cd1f95aa` vergrößert der Client die Seiten nur nach ausdrücklicher Freigabe durch den Server auf 1.000 Plätze. Bei 10.000 simulierten Rängen und 500 ms Verzögerung je Anfrage erschien Platz 9.983 im lokalen Chromium mit WebGL nach 5,682 Sekunden und elf Anfragen. Ohne WebGL dauerte es bei zwei Durchläufen 4,279 und 6,139 Sekunden. Platz 9.982 und das Listenende waren erreichbar, das Podest blieb oben. Die alte Schnittstelle mit 100 Zeilen je Seite überschritt bei derselben Verzögerung die Frist. Die isolierte SQL-Probe mit 10.002 Testkonten und zwei ausgeschlossenen Konten prüfte alle 10.000 Positionen in elf aufeinanderfolgenden Abrufen und nahm die Änderungen zurück. Last auf dem echten Server und Scrollen mit VoiceOver bleiben offen.
- Im Creator sind für Mann fünf Gesichter, für Frau vier Gesichter und jeweils fünf getrennte Frisuren wählbar. Auch der Zufall verwendet diese Auswahl. Beim Wechsel bleibt der letzte Entwurf pro Modell bis zum Verlassen des Editors erhalten. Frühere Kombinationen behalten die ursprünglichen IDs, auch bei einer Änderung der Kleidung. Beim Speichern steht das neue Porträt bereits beim ersten Hinweis an die Menüs bereit, sofern der Export gelingt. Der eigene Look ist in der Bubble und auf dem eigenen Podestplatz auch ohne Veröffentlichung sichtbar. Die persönliche Darstellung in der 3D-Ansicht und im Replay verwendet dieselben Optionen. Die vereinfachte Darstellung ohne 3D nähert neue Gesichtsformen mit vorhandenen Vorlagen an.
- Offene einzelne Rennen haben auf Straßenebene eine leuchtende Zielflagge mit Ringen am Veranstaltungsort. In der 3D-Ansicht und auf der flachen Karte fliegt die Kamera zum Event. Der Runner bleibt an seinem Standort. Die Detailkarte öffnet sich erst nach Ankunft und erneuter Prüfung des Rennens. Das × führt zur vorherigen Ansicht zurück, sofern der Nutzer die Karte nicht inzwischen selbst bewegt hat. Im niedrigen Querformat stehen die Details links von der Flagge. Die Bubble weicht bei Bedarf aus. Andere Rennen können erscheinen oder ablaufen, während das ausgewählte Event offen bleibt. Neue GPS-Werte aktualisieren die Entfernung. Für den Rückflug hält die Karte die Gebäude des Ausgangsblicks im Arbeitsspeicher, bis die aktuellen Kartendaten sie ablösen. Bei reduzierter Bewegung erfolgt der Wechsel direkt. Gruppen, Demo-Markierungen und die Übersicht aus großer Höhe bleiben getrennt. Es erfolgt kein automatischer Beitritt.
- Die 3D-Karte ersetzt die bisherigen Gebäude auf den Grundrissen der Vektorkarte. Gemeinsame Grenzen und Innenhöfe bleiben erhalten. Die sichtbare Höhe der Glasfassaden ist an die Darstellungsgröße des Runners gebunden. In der Nähe der Füße senkt sich die Bebauung ab. Das schmalere durchscheinende Glas lässt die Hauskanten in der Gasse sichtbar. Der GPS-Punkt und die Strecken bleiben unverändert. Ohne gemeldete Richtung und Geschwindigkeit orientiert sich die Figur am jüngsten aussagekräftigen Abschnitt. Am wiederholt identischen Ort endet die abgeleitete Laufbewegung. Die Änderung betrifft nur die Kartenfigur. Die flache Ansicht zeigt die Grundrisse. Zur Abnahme stehen Richtung, Bewegung, Akkulast und Orientierung an Start A am echten Gerät aus.
- Zwölf Grundformen lassen sich je Grundstück mit variablen Fassaden, Rücksprüngen, Dachgärten, Glaskuppeln, Fächern und verdrehten Terrassen kombinieren. Auf vier Millionen synthetischen Grundstücken von je 20 × 20 m ergab `node scripts/qa-city-variety.mjs` 2.530.132 verschiedene Kombinationen aus Gebäudehöhe, Basishöhe und Form und Maßen des ersten Dachaufbaus bei 10 cm Auflösung. Der Test zählt vor der Begrenzung der Bildschirmhöhe. Wie deutlich sich reale Nachbarhäuser im Stadtbild unterscheiden, ist visuell zu prüfen.
- Das Kartenmodell nutzt dieselbe Sonnenrichtung wie die Fassaden. Himmelslicht und reflektiertes Licht hellen die Vorderseite auf. Die Figur wirft aus der aktuellen Pose einen Schatten auf den Boden. Der weiße Umriss und das leuchtende Podest entfallen. Die Beleuchtung gilt nur auf der Karte. Die gespeicherten Farben des Creators bleiben erhalten.
- Nach der Abmeldung lädt die öffentliche Rangliste unabhängig von der beendeten Sitzung. Bei unvollständigen Looks ergänzt der Creator fehlende Gesichter und Frisuren passend zum Modell. Explizit gespeicherte Kombinationen bleiben erhalten. Bei 60 synthetischen GPS-Meldungen am selben Punkt ohne Rennen aktualisierte die Karte die Datenquelle nur einmal. Die Akkulast auf dem iPhone ist offen.

- Die Karte behält die gewählte Veranstaltungsgruppe auch bei einem später eintreffenden GPS-Standort. Der Runner lädt sein Outfit nach Rückkehr in die App oder einer reinen Porträtänderung nicht erneut (`1367e8c4`, `eba5d7de`).

### Interner Update-Kandidat

Am 30.12.2026 hat der Eigentümer das interne Online-Update vor weiteren Entwürfen priorisiert. Ausgangspunkt ist `c6266bfd` mit Build 1500. Auf RUNNIT-BETA wurde nach erfolgreicher Probe mit Rücknahme die Migration `internal_personal_runner_rankings_and_chat` aus `scripts/build-personal-services.py` angewendet. Die fünf fehlenden internen Wertungsfunktionen, die geteilten Podestbilder nach Einwilligung, regionale Seiten, Postfach und Zustellbelege für neue private und Crew-Beiträge gehören zusammen. Keine Übernahme alter Lesebestätigungen. Der interne Upload aktiviert die Podest- und Ortsfunktionen nur mit der vorgesehenen Serverversion. Vor Erstellung und Upload wird `runnit/personal-v1` geprüft. Auf zwei Geräten nachtesten. Externe Tests sind weiterhin gesperrt.

`eb9fc6be` verarbeitet überlappende Ausschnitte desselben Gebäudes gemeinsam. Sofern vorhanden bestimmt die Gebäudekennung den Entwurf auch bei wechselnder Zoomstufe. Von 962 Hausumrissen in der historischen Monaco-Probe hatten 179 mehrere Teilstücke. Neun Kennungen blieben nach der Prüfung in beiden Reihenfolgen mehrteilig. `f7c76dd0` bevorzugt passende unverrundete Ecken bei Zusatzdaten, behält Sträucher neben Bäumen und explizit eingetragene Gartenzäune. Alle 76 Testobjekte im Streckeneditor stimmten vor der Kachelerstellung mit ihren simulierten Ausgangsdaten überein. Das belegt keine vollständige Abdeckung realer Orte.

`948eb1c6` prüft die absteigende ELO-Reihenfolge, `afc6da1e` und `359d724e` stellen im Creator ein unlesbares Vorschaubild aus dem gespeicherten Look wieder her. Typprüfung, Street- und Offline-Build gelangen lokal. 81 iOS-Paketprüfungen bestanden, zwei Swift-Prüfungen blieben lokal offen. Vor Geräteabnahme den tatsächlich signierten Stand mit der Vorgängerversion vergleichen.

### Ortsvergleich mit historischen Kartendaten

Die blauen Ovale an der Rue Basse waren automatisch gezeichnete Dachpools. `26ecbade` entfernte sie einschließlich der Nachtbeleuchtung. Kartierte Schwimmbäder bleiben eigene Modelle. Dem Eigentümer war das anschließende Raster aus Oberlichtern zu generisch.

`2f1b79b8` passt auf geeigneten langen Häusern fünf räumliche Formen ein. Es gibt gestufte Terrassen mit Kuppeln, gefaltete Segel, einen Wintergarten mit Bögen, versetzte Glasflügel und einen seitlichen Pavillon. Der Aufbau orientiert sich am nutzbaren Flügel und wahrt die Grenzen von Innenhöfen und Gassen. Die eigene Höhe bleibt an die Sichtbarkeit des Runners gekoppelt. Die Schatten auf dem Dach sind angenähert. Kleine oder ungeeignete Flächen behalten ihren bisherigen Entwurf. Die Dachgestaltung ist eine freie Interpretation. Die Bildabnahme der neuen Silhouetten ist offen.

`29c823c1` zeigt nach Zustimmung kartierte Bäume und Sträucher auch in 2D. In 3D fallen die zusätzlichen Kreise weg. Querstriche kennzeichnen Treppen ab Zoom 17, die Striche geben keine Stufenzahl an. Für eingeschränkt zugängliche Wege bleibt die eigene gestrichelte Markierung. `fb37c3be` findet Platz für Straßennamen entlang mehrerer kurzer Teilstücke, sofern sie zusammenhängend und im Bild nahezu gerade sind. Die Prüfung verändert keine Wegpunkte und überspringt keine Lücken.

`be5e5a1e` ermöglicht den [lokalen Vergleich](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) mit [© OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), Monaco im Juli 2012. Die Browserprüfung nutzt simuliertes GPS, lokal erzeugte Vektorkacheln und eine lokale Antwort auf die Detailabfrage. Sie vergleicht die Baumpositionen vor der Kachelerstellung mit dem historischen Ausschnitt. Die Auswahl enthält keine vollständige Küste und keine Auswertung von Relationen. Fehlende Objekte wie etwa ein privater Zaun bleiben offen. Eine aktuelle Prüfung der Anbieter und der Vergleich an einer bekannten Gasse auf dem iPhone stehen aus.

Im Creator lädt `767cbe0f` bei Modellwechsel und Rückkehr in die App ausstehende Vorschauen erneut. In der Rangliste weist `9d541098` widersprüchlich sortierte ältere Serverantworten vor der Medaillenvergabe zurück. `6ef25170` und `97d39e05` erlauben nach langem Halten auch einen sehr kurzen Zug der Blase auf das Kreuz. Ein Pixel Zittern genügt dafür nicht.

Bei `2f1b79b8` bestanden 3.684 Node-Tests, die Typprüfung, der Street-Build und die Prüfung des lokalen Offline-Pakets mit Podest und Ortswahl. 81 iOS-Paketprüfungen bestanden, zwei Swift-Prüfungen wurden mangels Compiler ausgelassen. In der Altstadt stimmten bei Tag und Nacht 45 Baumpositionen in beiden Ansichten vor der Kachelerstellung mit der Quelle überein. Am Boulevard du Jardin Exotique waren es auf dem vorherigen Stand `26ecbade` 162. Dort bestanden auch der Wechsel zwischen Stadt, Land und globaler Liste mit Testdaten sowie der Ablauf vom Creator über das Podest und die Chat-Lobby zur Karte. Der Test der kurzen Ziehgeste bestand bei 320 und 390 Pixel Breite. Die neuen Ansichten sind nicht Bestandteil des auf dem iPhone geprüften Builds 1500.

Im Streckeneditor von `2f1b79b8` bestanden der Tageslauf über die Rundungsgrenze und der Nachtlauf im schmalen Format. Die synthetische Gasse mit Garage, Garten, Zaun und Baum blieb beim Setzen von A und B und im flachen Plan geladen. Pro Lauf gab es eine einzige simulierte Detailabfrage. Der Entzug der Zustimmung leerte die Zusatzdaten.

### Streckeneditor und persönliche Ansichten

Im Streckeneditor verschwanden bereits geladene Gassen, Gärten und Garagen beim Zoomen. Mit `bfba0076` bleiben die Stadtdetails auf derselben Karte erhalten. Stadtkarte und Editor können den zuletzt geladenen Ausschnitt bis zum Ende der einminütigen Anfragesperre in derselben Anmeldung erneut verwenden. Der Widerruf, ein Kontowechsel oder eine abgelaufene Frist verhindern die Wiederverwendung. Im kompakten Editor passen Straßennamen auch oberhalb der Start- und Zielmarken.

Mit `47abd55c` bleiben Details beim Überqueren der Rundungsgrenze stehen, solange die bisherige Abdeckung noch über die Kartenmitte reicht und die nächste Antwort aussteht. Bei `4a02e206` reichen kartierte Wege und Zäune bis zum Rand des abgerufenen Ausschnitts, auch wenn ein Endpunkt außerhalb liegt. Getrennte Abschnitte werden getrennt gezeichnet. Die Wegeplanung und die Startfreigabe bleiben unverändert.

Beim Abbruch einer neuen Stadtsuche bleibt das zuletzt ausgewählte Land samt Rangliste sichtbar (`b60953be`). Ein entfallener Crew-Posteingang entfernt einen veralteten Zähler ohne Lesebestätigung (`626f393e`). Bei einem Lookwechsel zeigt das kleine Replay den aktuellen Runner auch dann, wenn mehrere Meldungen über die Sichtbarkeit gemeinsam eintreffen (`72c73a6b`).

Die [Prüfungen 74 bis 78](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) nutzen simulierte Daten. Bei einer Bewegung um rund 1,5 m über die Rundungsgrenze verschwanden in der Vorversion die Hofdetails. Mit der Korrektur blieben sie im Browser auf dem Hin- und Rückweg sichtbar. Bei 390 × 844 am Tag und 320 × 568 in der Nacht genügte jeweils eine simulierte Abfrage bis zur 2D-Ansicht und zum Abschalten. Im ersten Durchlauf parallel zum Build verfiel die einzelne GPS-Messung, bevor der Bildvergleich fertig war. Die getrennte Wiederholung mit gültigem Standort bestand. Die App verwendet weiterhin die Frist von 30 Sekunden.

Die Browserprüfung zeigte denselben privaten Look im Creator, auf Platz zwei, in der Chat-Lobby und auf der Karte. Zusätzlich geprüft wurden die Rückkehr vom Event, die Rangliste mit 1.000 Einträgen, zwei simulierte Crew-Verläufe und drei simulierte Läufe über 50, 100 und 60 m mit Sitzungswechsel. Am Stand `4a02e206` bestanden 3.673 Node-Tests, Typprüfung, Offline- und Street-Build. 81 von 83 lokalen iOS-Projektprüfungen liefen erfolgreich, zwei benötigten einen hier fehlenden Swift-Compiler. OpenFreeMap und Overpass antworteten in der Prüfumgebung mit HTTP 403. Die Bildfreigabe, der Abgleich der Kartendaten vor Ort und der iPhone-Test des Designzweigs stehen aus.

### Stadtdetails und Orientierung

Die aktuelle Bildabnahme auf `experiment/runnit-personal-aero` betrifft die Stadtkarte und den Streckeneditor. Bei `228ca732` und `d3b6ffdf` folgen Wohnhäuser, öffentliche Gebäude und Sportstätten den Vektorgrundrissen. Die Dachformen bleiben futuristisch. Bei Kirchen sind Glockenturm und Kirchenschiff erkennbar, bei Stadien Tribünen und Laufbahn. Die Modelle sind Interpretationen. Die Daten bestimmen Ort und Gebäudetyp, soweit die Kennzeichnung das zulässt. Aus einem nahe gelegenen Namen allein entsteht kein Wahrzeichen. `f4c870d0` korrigiert die Meldung über fehlende Gebäude am Bahnhof. Die Regeln zum Erstellen von Rennen bleiben bestehen.

Mit `b92404dd` zeigen beide Karten schmale Gassen und Fußwege aus den Vektordaten. Zufahrten und erfasste Zugangsbeschränkungen sind im Nahbereich grau gestrichelt. Die Darstellung vergibt keine Wegerechte und ändert weder Routenberechnung noch Messung. Bäume und Sträucher brauchen einzelne kartierte Punkte. Für Garten- und Waldflächen gilt ihr Umriss, für Zaun, Hecke und Mauer die erfasste Linie. Garagen folgen der Gebäudegeometrie, auch im Innenhof. Der Renderer begrenzt die Zahl der Modelle und verkleinert die Höhe nahe am Runner. Ein Waldumriss erzeugt keine erfundenen Baumstandorte.

Unter dem Wettersymbol der Hauptkarte lässt sich „Stadtdetails einschalten“ für ein Konto auf diesem Gerät aktivieren. Voreinstellung aus. Ab Zoom 16 erhält Overpass nach dem Anhalten der Kamera einen auf 0,01° gerundeten Ausschnitt und die IP-Adresse, höchstens einmal pro Minute in der laufenden App. Es werden keine Konto-ID und keine Laufspur übertragen. Die App hält nur die Geometrien und ausgewählte Merkmale des Ausschnitts im Arbeitsspeicher. Wenn der Dienst ausfällt, die Antwort zu groß oder die Erfassung lückenhaft ist, können Details fehlen. Vor öffentlichem Betrieb sind Belastbarkeit, Nutzungsbedingungen und der [Datenschutzhinweis](legal-release-drafts.md) zu prüfen.

Bei `a830da0a` behalten Rangliste und Creator den richtigen Runner bei der Rückkehr. Bei verdecktem Nachrichtentext wartet die Lesebestätigung. Mit `0e9d02fa` folgt der GPS-Ring dem Gelände auch nach dem Laden der Höhen. Die lokale Prüfung mit simulierten Höhen und die kompakte Navigation vom Creator ins Replay bestanden. Die iPhone-Prüfungen dieser Änderungen stehen aus.

**Prüfstand für `b92404dd` und `e7f78fe7`.** Alle 3.662 Node-Tests, TypeScript, Offline-Paket und Street-Build bestanden. Von 83 lokalen iOS-Paketprüfungen bestanden 81, zwei wurden mangels Swift übersprungen. [Prüfungen 71 bis 73](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) mit 13 synthetischen Stadtansichten bei Tag und je vier Ansichten des Testviertels bei Tag und Nacht. Bei unveränderter Kamera stieg die Zahl gezeichneter Pflanzen nach der simulierten Antwort von 0 auf 28 und fiel nach dem Abschalten wieder auf 0. Die dreidimensionalen Sondermodelle wechselten von 1.424 auf 2.834 und zurück auf 1.424 Dreiecke. Pro Durchlauf genau ein abgefangener Abruf. Keine Aussage über die Vollständigkeit echter Kartendaten. Der Proxy verweigerte den Zugriff auf OpenFreeMap und Overpass mit HTTP 403. Ausstehend sind der Abgleich mit einem bekannten öffentlichen Ort, die tatsächlichen Dienste und das iPhone einschließlich Streckeneditor, Bildfreigabe und Leistung. Keine Verteilung dieses Entwurfs.

### Startlobby und lebendige Stadtkarte

Auf dem lokalen Designzweig zeigt die private Streckensuche den eigenen Runner und Start A. Nach der Sicherheitsbestätigung folgt die Ansicht dem Weg zu A. Zunächst funktioniert eine lokale Skizze, die Straßenkarte lässt sich ausdrücklich laden. Bei ausreichender GPS-Qualität leuchtet A in Reichweite und dreht sich bei normaler Bewegung. Ein Tipp öffnet direkt die Lobby. Die Ankunft braucht keine zusätzliche Nachricht. Erst „Lauf starten“ und ein neuer gültiger Standort bei A übergeben an die bisherige Messung. Ohne frische, präzise Position kehrt die Ansicht zur Suche zurück. Nach 45 Sekunden ohne brauchbaren Kontakt oder 15 Minuten Annäherung endet die Suche. Der Weg zum Start zählt weder zur Zeit noch zur Wertung.

Die Stadtkarte folgt gültigen GPS-Bewegungen mit einer kleinen Toleranz gegen Zittern. Eine eigene Geste unterbricht das Folgen bis zum erneuten Zentrieren. Der Editor und die Streckenansicht zeigen die ausgewählte Strecke mit einer gerichteten Lichtspur und Glastoren. Die Stadt nutzt die vorhandenen Grundrisse, Wasser- und Parkflächen für verschiedene Fassaden an Ufern, im Grünen und im Zentrum. Die Straßen, Ufer und Fenster erhalten nachts eigene Lichtquellen. Der persönliche Runner trägt dasselbe Outfit wie tagsüber. Auf der Karte leuchten nachts die vorhandenen Farben des Stoffs, der Aufdrucke und der Schuhe. Es gibt keine zusätzlichen Reflektoren.

Sonnenstand, Dämmerung, Mondhöhe und Beleuchtungsanteil folgen näherungsweise Uhrzeit und Kartenmitte. Der Ausschnitt am Horizont und das Sternenmuster sind gestalterisch gesetzt. In der geneigten Detailansicht gleiten kleine Fahrzeuge entlang der sichtbaren Straßen über der Stadt. Ihre Bewegung folgt der Anzeigezeit des Browsers. Fußwege, Tunnel und Bahnlinien bleiben frei. Reduzierte Bewegung, Hintergrund und das Verlassen der Karte begrenzen Animationen. Die Blitze bleiben stumm.

Wetter und Relief sind getrennte, freiwillige Einstellungen im Wettermenü der Hauptkarte. Sie gelten für Stadt- und Streckenkarten des Kontos auf dem Gerät. Open-Meteo erhält erst nach Freigabe die auf 0,1° gerundete Kartenmitte und die IP-Adresse. Ab Zoom 11 aktualisieren sich die Modellwerte etwa alle 15 Minuten sowie bei einem Wechsel der Rasterzelle. Bei fehlenden Daten wird kein aktueller Messwert behauptet. Gewittereffekte stellen keine beobachteten Einschläge dar. Bei eingeschaltetem Gelände lädt die App ab Zoom 8 Mapzen-Terrarium-Kacheln von AWS bis Stufe 13. Die Kachel-IDs können die Gegend einer privaten Strecke erkennen lassen. Die Höhen werden im Maßstab 1 verwendet. Küsten, Flüsse und Seen folgen den vorhandenen OpenFreeMap-Vektoren. Auflösung und Aktualität der Quelldaten begrenzen die Genauigkeit. Geländemodell und Wetter ändern die Laufmessung nicht.

Die [lokalen Prüfungen 65 bis 70](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) verwenden ausschließlich synthetische Karten, Standorte, Höhen, Wetter und Konten. Der Verbindungsproxy der Entwicklungsumgebung verweigerte die öffentliche Gegenprobe bei AWS und Open-Meteo mit HTTP 403. Vor Freigabe echte Höhen und Wassergrenzen, aktuelles Wetter, Gerätebildrate, Energieverbrauch, Anbieterbedingungen einschließlich kommerzieller Open-Meteo-Nutzung und [Datenschutzhinweise](legal-release-drafts.md) prüfen.

**Lokaler Prüfstand für `422d2cdc` und `8fea2891`.** Alle 3.605 Node-Tests, Typprüfung, Offline-Paket und Street-Build bestanden. Von 83 Prüfungen der iOS-Ressourcen bestanden 81, zwei wurden übersprungen. In Chromium öffnete ein Tipp auf A nach der Annäherung von 40 auf 3 m bei 320 und 390 Pixeln Breite die Lobby. Die Messung wartete auf ein neues GPS-Signal. Beim Tag-Nacht-Vergleich blieben beide Creator-Outfits erhalten. Die sechs Sekunden lange stumme Aufnahme zeigt 360 einzeln gerenderte Fahrzeugpositionen. Die reale Bildrate auf dem iPhone ist offen. Diese Änderungen sind noch nicht in TestFlight enthalten.

### Orientierung auf der Karte

Mit `a0dd5e56` verwenden die Hauptkarte und „Neue Strecke“ dieselben Regeln für Standort und Straßennamen. Die Änderungen betreffen die lokale Darstellung und Bedienung. Messung, gespeicherte Route, Streckenlänge, Suchradius und Freigabe der Position bleiben unverändert.

- [MapLibre](https://github.com/maplibre/maplibre-gl-js/blob/7d2e7141006b69d527e5524beb9b77d709023d03/src/symbol/placement.ts#L616-L627) bevorzugt bei variablen Textpositionen einen zuvor nutzbaren Anker. RUNNIT hält den Schriftzug beim Verschieben bis insgesamt 48 Bildschirmpixel am selben geografischen Punkt, solange Abschnitt, Ansicht und Platz passen. Eine neue Kachel, Verdeckung, Drehung oder ein Zoom können eine Neuwahl auslösen. Zwischen den sichtbaren Kacheln gilt weiter höchstens ein Schriftzug je Name.
- [OsmAnd](https://github.com/osmandapp/OsmAnd/blob/1fcef0f7c09e9bb9fe72ee249bbda446334cbf4d/OsmAnd/src/net/osmand/plus/track/cards/DirectionArrowsCard.java#L18-L26) zeigt die Richtung eines Tracks mit [Pfeilen](https://github.com/osmandapp/OsmAnd/blob/1fcef0f7c09e9bb9fe72ee249bbda446334cbf4d/OsmAnd/src/net/osmand/plus/views/layers/geometry/RouteGeometryWay.java#L52-L91). RUNNIT setzt höchstens drei kleine Pfeile auf freie, eindeutige Abschnitte des gewählten Wegs. Bei sich überlagernden Wegen, engen Kurven und Platzmangel wird der betroffene Pfeil ausgelassen. Alternativen, ausstehende Berechnungen und Sprint-Auslauf erhalten keine Pfeile.
- [c:geo](https://github.com/cgeo/cgeo/blob/5a14b20f1771f77748b48f416284c77570dce7a5/main/src/main/java/cgeo/geocaching/unifiedmap/layers/PositionLayer.java#L38-L51) zeichnet die Positionsgenauigkeit getrennt vom Standortmarker. Der türkise Kreis bei den Füßen des Runners folgt dem gemeldeten Radius und der Kameraneigung. Er entfällt bei schwacher, ungültiger oder abgelaufener Position und bei weniger als acht Pixeln projiziertem Durchmesser. Der Editor nutzt die einmalige Standortabfrage. Für den Kreis gibt es keine eigene Ortung.
- [SuperTuxKart](https://github.com/supertuxkart/stk-code/blob/edc2278e2a02d5de7706a350239f95182783fce0/src/states_screens/race_gui.cpp#L652-L695) gibt dem eigenen Spieler auf der Minikarte Vorrang. Beim Planen haben Runner und anfassbare Wegpunkte Vorrang vor den Richtungspfeilen. Die Chatblase weicht an den Kartenrand aus, wenn sie einen Griff versperrt. Nach dem Ablegen werden die Namen und Pfeile erneut geprüft.

Als nächste Idee bietet sich eine freiwillige Verfolgung des Runners an. [Organic Maps](https://github.com/organicmaps/organicmaps/blob/31a915930a61efc597f71ba7f8a505baa66b7073/libs/drape_frontend/my_position_controller.cpp#L229-L242) löst die Verfolgung bei einer bewussten Verschiebung. [Mapbox für iOS](https://github.com/mapbox/mapbox-maps-ios/blob/c18786775fd3f26c2dba7dc395fc456c523ad53c/Sources/MapboxMaps/Viewport/States/FollowPuck/FollowPuckViewportStateOptions.swift#L4-L35) erlaubt, Zoom und Kamerawinkel beim Folgen dem Nutzer zu überlassen. In RUNNIT soll vor einem solchen Versuch geklärt werden, wie sich die Kamera bei geöffneten Rennen verhält. Die vorhandene Eventkamera und der Standortknopf bleiben in diesem Entwurf unverändert.

Im lokalen Chromium-Test versperrte die Chatblase zunächst Start A. Nach der Korrektur blieben beide Griffe der 119-m-Teststrecke in beiden Richtungen erreichbar. Nach schnellem Ziehen erhielt der 3D-Schalter gelegentlich nur die Berührung ohne Klick. Nur bei einer laufenden Ziehgeste unterbindet die Blase jetzt die Standardbewegung des Browsers mit einem Finger. Der erste Tipp auf den Schalter funktionierte in zwei Wiederholungen. Bei 320 und 390 Pixeln funktionierten auch Abbrechen, Ausblenden und Öffnen der Lobby. Offene Geräteprüfung siehe [Schritte 62 bis 64](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig).

Bei gesperrtem Standort soll die Nachrichtenvorschau den GPS-Hinweis und „Standort erneut prüfen“ freilassen. Die frühere Menüprüfung verlangte bei einer rechts oben gespeicherten Blase dieselbe Position mitten in der Kartenkopfzeile. Der neue Test prüft stattdessen den Abstand zur Meldung und die Erreichbarkeit der Schalter. In den Einstellungen gilt danach wieder die genaue gespeicherte Position.

Lokaler Prüfstand vom 30.12.2026 mit synthetischen Karten und Positionen. Beim Verschieben um 12 Pixel in 2D blieben alle vier sichtbaren Namen am jeweiligen Straßenabschnitt. Der simulierte Radius von 12 Metern ergab auf der Hauptkarte in 3D einen Durchmesser von rund 58 × 28 Pixeln, in 2D von 58 × 58 Pixeln. 3.528 Node-Tests, Typprüfung, Offline- und Street-Build bestanden. Von 83 Prüfungen der iOS-Paketdateien bestanden 81, zwei wurden mangels Swift-Compiler übersprungen. Der Stand ist nicht in TestFlight 1500 enthalten.

### Straßennamen und Streckenkarte

Der lokale Entwurf verwendet die [Namensebenen des Liberty-Stils](https://github.com/hyperknot/openfreemap-styles/blob/006ea5796803ba2df4330888836cb0a8f17473b4/styles/liberty/style.json) für Wege, Haupt- und Nebenstraßen. Die vorherige Farbregel erfasste diese Ebenen nicht. Bloß größere Abstände ließen dieselbe Straße auf mehreren Kacheln wiederholt erscheinen.

- `ade3e631` und `b5bcd348` wählen pro sichtbarem Namen höchstens einen freien Straßenabschnitt. Die ozeanblaue Schrift mit heller Kontur bleibt auch im Vordergrund 11,5 Pixel groß. Auf kleinen Karten kommt der Straßenrand als Ausweichplatz infrage. Die Beschriftung reagiert nicht auf Berührung.
- „Neue Strecke“ verwendet denselben Himmel, dieselben Gebäude und denselben persönlichen 3D-Runner wie die Hauptkarte. Für das Platzieren von A und B bleibt die Perspektive im kleineren Editor flacher. Die lokale Skizze funktioniert vor dem Laden der Karte. Die Figur braucht einen ausdrücklich angeforderten, frischen GPS-Standort. Die Griffe bleiben bei Ablauf erhalten.
- `bee6d24e` hält die Chatblase von den Werkzeugen der Planung fern. Beim Drehen der Rangliste bleibt der zuvor angetippte eigene Platz zwischen Podest und Fußleiste. Vorher lag der Testplatz 280 bei 844 × 390 unter der sichtbaren Liste.
- `ae5ef750` berechnet die Zielposition beim Drehen während des Eventanflugs neu. In Chromium landete die Flagge im Querformat bei x = 532 statt 422 und im Hochformat bei x = 195. Beide Rückflüge stellten die Ausgangsansicht wieder her. Ein später Ladefehler des alten Modells blendet den neuen Runner nicht mehr aus. Der Gebäudeschutz berücksichtigt wiederholte Weltkarten an der Datumsgrenze.

Die [Prüfungen 59 bis 61](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) liefen mit einer synthetischen Vektorkarte, simuliertem GPS und Testkonten. In 3D, nach Drehung, in 2D und im kompakten Ausschnitt gab es keine doppelten Namen. Der erste kleine Editor blendete alle Namen aus. Nach der Korrektur bei 320 × 568 erschienen zwei vor und drei nach Setzen von A und B. Die Prüfung mit 390 × 844 bestand ebenfalls. Der gespeicherte Look stimmte im Creator, auf dem Podest, in der Blase, in der Lobby und auf der Karte überein.

Vor der letzten Änderung für kleine Karten bestanden 3.515 Node-Tests. Danach bestanden alle 90 gezielt wiederholten Tests, TypeScript, beide Web-Builds, die Offline-Paketprüfung und 81 iOS-Paketprüfungen. Zwei Swift-Prüfungen wurden unter Linux übersprungen. Die Aufnahmen ersetzen weder die Bildabnahme noch den Test mit echten Straßen und einem iPhone. Der bestätigte TestFlight-Stand bleibt 1.1 (1500).

### Lesebestätigung und Runner in der Chat-Lobby

Vor `695a9391` konnte der private Ungelesen-Zähler bereits 533 ms nach dem Ende einer kurzen Überdeckung vorrücken. Einzelbestätigung und privater Lesestand prüfen jetzt beide die letzte Textzeile während der gesamten Wartezeit von 1,2 Sekunden. Nach HTTP 502, 503 oder 504 kann die App die Einzelbestätigung je Nachricht und geladener Seite einmal wiederholen, wenn der Text nochmals lange genug sichtbar bleibt. Nachrichten und Meldungen werden dabei nie erneut verschickt.

Beim Einstieg mit gespeichertem Look ohne Bild erzeugt die Lobby ein lokales Porträt. Beide Reiter und das Absenderbild im Chat können es für dasselbe Konto und denselben Look nutzen. Beim Kontowechsel bleibt das alte Bild für die neue Anmeldung gesperrt.

Die [Browserprüfungen](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) mit `36536559` verwenden ausschließlich Testkonten und simulierte Antworten.

- Im privaten Chat bei 328 Pixeln Breite löste der Zeitstempel allein keine Anfrage aus. Nach 350 ms Überdeckung folgten die Einzelbestätigung nach 1.242 ms und der private Lesestand nach 1.249 ms freier Sicht. Bei der automatischen Abfrage blieb der bestätigte Doppelhaken in 144 geprüften Bildern sichtbar.
- Im Crew-Chat blieben bei schnellem Verlassen beide Zähler erhalten. Bei einem simulierten HTTP 503 folgte die erfolgreiche Wiederholung bei 320 und 390 Pixeln nach insgesamt etwa 2,5 Sekunden. Nach dem Wechsel in eine andere Crew blieb deren Lesestand unabhängig.
- Zwei verspätete Antworten der zweiten Anmeldung von A änderten weder die Zähler von B noch dessen Porträt. Mit B wurde erst bei Auswahl ein Gespräch geladen. Die Abmeldung während der Lesefrist ließ es ungelesen. Beim Wiedereinstieg nach einem Netzwechsel erschien beim Öffnen der Lobby in 73 bzw. 69 geprüften Bildern keine Kontaktliste.
- Alle 3.500 Node-Tests, die Typprüfung, beide Web-Builds und die lokale Prüfung des Offline-Pakets bestanden. 81 iOS-Paketprüfungen bestanden, zwei Swift-Prüfungen waren in dieser Umgebung nicht ausführbar. Keine Änderung der Beta oder der Verteilung. Servernachweise, Bildabnahme und iPhone-Prüfungen des neuen Stands bleiben offen.

### Runner bei Rückkehr ins Replay

Wenn die App während der Pause eine Änderung am gespeicherten Runner verpasst, genügt seit `d662a0ab` auch ein einzelnes `resume` bei sichtbarer Ansicht. Profil, Karte, Podest und beide Replay-Ansichten lesen den Look des aktiven Kontos erneut. Bleiben die Merkmale gleich, läuft die Darstellung unverändert weiter. Öffentliche Ansichten ohne persönlichen Runner lesen keinen privaten Look.

[Prüfung 39](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) mit `cda47b4d` verwendet Chromium, simulierte Positionen und abgefangene Serveranfragen.

- Im 50-m-Ziel blieben beim Wechsel des Looks sowohl im kleinen als auch im vergrößerten Replay die Pause und derselbe Zeitpunkt erhalten. Geprüft wurden auch die vom Renderer verwendeten Farben.
- Nach erneuter Anmeldung bei 50 m, Kontowechsel bei 100 m und Abmeldung bei 60 m verschwanden das vorige Ergebnis, die Vergleichszeit und das Replay. Der Wechsel löste weder eine weitere GPS-Abfrage noch einen zweiten Speicherversuch aus. Konto B behielt bei 60 m seinen eigenen Ghost trotz der schnelleren Zeit von A auf demselben Gerät.
- Der separate Browserlauf prüfte den ungespeicherten Creator-Entwurf und das geöffnete Ghost-Replay bei denselben drei Sitzungswechseln. Die Prüfungen für App-Rückkehr und Messgenauigkeit auf echten iPhones sowie den Zielserver stehen aus. Build 1500 bleibt unverändert.

### Rückkehr und Änderungen in den vier Menüs

Die [lokalen Prüfungen 21 und 55 bis 58](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) verwenden den gerenderten Browserstand mit simulierten Konten, Platzierungen und Kartenpunkten. Die Abnahme auf iPhones bleibt offen.

- **Rivalen und Kontakte** (`160db385`). Bei einer gemischten Home-Meldung zeigt nur die Übersicht zusätzlich die Zahl der Kontaktanfragen und Terminanfragen an den jeweiligen Zielen. Die Blase zählt Nachrichten. Getestet mit einer Kontaktanfrage, drei Terminanfragen und zwei Nachrichten bei 320 und 390 Pixeln. Nach dem Netzwechsel blieben bei geänderten Testdaten nur die zwei Nachrichten übrig. Kein zusätzlicher Abruf von Verläufen, Kontakten oder Kalenderdaten. „Kontakte“ öffnet die bestätigten Personen.
- **Karte** (`160db385`). Eine im Creator hoch abgelegte Blase ragte anschließend in „Liste“. Die Kartenüberschrift mit Zurück, Karte und Liste bleibt jetzt frei. Die Blase passt sich nur für die Anzeige an. Bei gedrehtem Display gelang die Rückkehr aus dem geöffneten Event per Standorttaste mit unverändert gespeicherter Position.
- **Rangliste und Rekorde** (`b7fde870`). Beim simulierten App-Wechsel mit Vergleich gegen Platz 502 und eigener Platzierung 280 sprang die Liste beim Schließen in beiden Ansichten von 21.736 auf 0 Pixel. Mit der Änderung blieben Listenposition und Fokus bei 21.736 Pixeln erhalten. Die App merkt sich dafür nur den sichtbaren Ausschnitt zur laufenden Auswahl. Platz, Zeit und Freigabe müssen aus der neuen Antwort kommen.
- **Creator** (`cc348e17`). Nach einer Änderung des gespeicherten Looks aus einem zweiten Fenster erfordert das Ersetzen eine Bestätigung. „Abbrechen“ behält Entwurf und Speicherstand. Eine weitere Änderung während der Rückfrage verhindert die Übernahme der veralteten Bestätigung. Der Test deckt aufeinanderfolgende Änderungen am selben lokalen Speicher ab. Gleichzeitige Schreibzugriffe sind dadurch nicht atomar gesperrt.

### Kontaktverwaltung bei `1b9fab77`

Unter „Kontakte“ sind zunächst nur bestätigte Kontakte sichtbar. Eingehende und gesendete Kontaktanfragen stehen unter „Anfragen“. Das Plus öffnet mögliche Kontakte aus früheren Duellen. Über den Schild lassen sich gesperrte Personen verwalten. Die drei Punkte am Namen führen zum Entfernen oder Sperren. Die Bestätigung beschreibt auch die Folgen für Chats und Crews. Das Verzeichnis zeigt keine Termine, Postfachfilter, Chat-Einstiege pro Person oder zusätzlichen Navigationsleisten. Nur die globale Chatblase bleibt wie in den anderen Menüs erreichbar. Das Wechseln der Kontaktgruppen lädt keine Postfachliste.

„Rivalen → Termine → 1v1 planen“ öffnet eine eigene Auswahl bestätigter Runner. Die App prüft die Sitzung und den Kontakt vor der Auswahl. Die Revanche verwendet ebenfalls den Kalender. Von Home führt die Glocke bei ausschließlich neuen Nachrichten in die Chat-Lobby, bei Kontaktanfragen zur Anfragenliste, bei 1v1-Vorschlägen zum Kalender und bei gemischten Meldungen zur Rivalenübersicht. Für die Lobby haben die Glocke und die Rivalen-Kachel auf Home beide einen direkten Rückweg. Mit `a5524db2` stellen Vorwärtsnavigation und Neuladen ohne gültige Gesprächsauswahl die Kontaktliste mit Blase und ungelesener Zahl wieder her.

Mit `ffb41c82` nutzt die Blase auch beim Planen das freie Feld neben dem Titel. Im lokalen Browser scheiterte die Kontrollprüfung vor der Korrektur bei 440 Pixeln Breite und bei der ersten Anpassung noch bei 320 Pixeln. Danach blieb das gesamte Datumsfeld bei 320, 375, 390 und 440 Pixeln frei. Der isolierte 60-m-Lauf mit zwei simulierten Konten erreichte für beide Seiten die Revanche mit richtiger Distanz, eigener Zeit und anschließend die Rangliste. Die Simulation prüft die Anfragen der Blase und der Rangliste mit Testdaten. Die Bestätigung auf zwei iPhones steht weiterhin aus.

Seit `254bfc70` bleibt die private Podestpose bei einer reinen Änderung am gespeicherten Porträt sichtbar. Auf der Karte weicht die Chatblase den Bedienelementen nach einem Wechsel der Ausrichtung aus. Mit `e401effa` wurde derselbe private Look vom Speichern im Creator über Silberplatz, Blase und Lobby bis ins laufende WebGL-Programm der Karte geprüft. Die [lokalen Prüfungen 52 bis 56](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) verwenden synthetische Konten, Platzierungen und Kartenpunkte. Bildabnahme und Tests auf dem Gerät stehen aus.

### Rivalen und Chat-Zugang bei `61b9d73f`

„Rivalen“ zeigt die Duellbilanz und darüber vier gleichrangige Ziele. „Chat-Lobby“ öffnet die Auswahl zwischen privaten und Crew-Gesprächen. „Kontakte“ enthält Anfragen und die Kontaktliste. „Crews“ dient der Gruppenverwaltung. „Termine“ öffnet den Kalender. „Verlauf“ und „Rekorde“ stehen unter der Duellbilanz. Die getrennten Bereiche für Kontakte und Chats orientieren sich an [Telegram für iOS](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/TelegramUI/Sources/TelegramRootController.swift#L216-L241), der direkte Chat-Zugang an der [Werkzeugleiste von osu!](https://github.com/ppy/osu/blob/master/osu.Game/Overlays/Toolbar/Toolbar.cs#L162-L177).

Nach dem Ausblenden der Blase übernimmt der feste Zugang die Zahl ungelesener Nachrichten aus derselben laufenden Abfrage. Zurück aus der Lobby führt auch nach Wechsel des Reiters zum Ausgangsmenü. Die Kontaktschaltflächen für Entfernen und Sperren liegen hinter den drei Punkten und erfordern weiterhin eine Bestätigung. Im lokalen Browser bei 320 und 390 Pixeln blieben beide Wege ohne Lesequittung. Auch nach Drehung waren die vier Ziele erreichbar. Bildfreigabe und iPhone-Prüfung stehen aus.

### Chat-Lobby und Beta-Abgleich

- **Bedienung** (`0355fc38`, `0c24b680`). Die Bubble führt auch bei nur einer Nachricht zur Lobby. Alternativ direkt über „Rivalen → Chat-Lobby“ öffnen. „Privat“ bietet den Filter „Ungelesen“. „Crews“ zeigt die eigenen Gruppen mit mindestens zwei bestätigten Mitgliedern, Leitung und Mitgliederzahl. Einladungen und die Verwaltung bleiben unter „Rivalen → Crews“ und sind über „Crews verwalten“ erreichbar. Beide Wege führen zum selben Crew-Chat. Die Trennung orientiert sich an den Filtern von [Signal](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/database/ChatFolderQuery.kt#L14-L22) und [Element X](https://github.com/element-hq/element-x-ios/blob/develop/ElementX/Sources/Screens/HomeScreen/View/Filters/RoomListFilterModels.swift#L19-L25).
- **Lesestand**. Im lokalen Browser mit Testkonten blieb eine private Nachricht beim Wechsel zwischen Lobby und Crew-Chat ungelesen. Erst nach Auswahl des Kontakts und 1,2 Sekunden sichtbarer Nachricht änderte sich der eigene Lesestand. Die Crew-Liste lädt keine Beiträge. Mit der lokalen Erweiterung zeigt sie die Zahl ungelesener Nachrichten je Crew. Die Browserläufe bei 320 × 568 und 390 × 844 prüften zwei aktive Crews, die Rückkehr zur Lobby sowie Vorwärts, Zurück und Neuladen. Für die Wiederholung siehe [Prüfungen 41 bis 47](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig).
- Im lokalen Stand `66855e75` prüfen offene Privat- und Crew-Chats alle fünf Sekunden auf neue Nachrichten. In Lobby und Chat läuft das automatisch. Die lokale Uhrzeit steht immer unten rechts in der Sprechblase. Bei eigenen Nachrichten folgt das Statussymbol ohne weitere Aktion. Nur die erste Nachricht einer Folge desselben Crew-Mitglieds trägt dessen Namen. Nach einem Tageswechsel beginnt eine neue Folge.
- Über der ersten Nachricht eines Kalendertags steht mittig „Heute“, „Gestern“, für zwei bis sechs Tage der Wochentag und ab sieben Tagen das Datum mit Wochentag und Jahr. Orientierung gaben eine [öffentliche Chatansicht](https://github.com/Spidy20/ChatGPT_Whatsapp_Bot/blob/master/sc_1.jpg) und die [Datumslogik einer Drittanwendung](https://github.com/happygoldenbeetle/WAFluent/blob/416297401f43acfc5cda5cb3ac95b9a1f9e57089/src/Helpers/Format.cs#L66-L74). Ein direkter Vergleich mit der aktuellen iOS-Version von WhatsApp war nicht möglich. RUNNIT verwendet seine eigene Gestaltung.
- Ein langer Druck von 550 Millisekunden auf eine empfangene Nachricht oder ein Tipp auf den fremden Avatar oder Crew-Namen öffnet das Meldeformular. Erst nach Wahl eines Grundes und Bestätigung wird die Meldung verschickt. Im Verlauf ist keine Meldeflagge sichtbar.
- Die Uhr zeigt einen laufenden Versand. Der erste Haken folgt auf die Bestätigung des Servers. Zwei graue Haken stehen für den bestätigten Empfang durch alle ursprünglichen Empfänger, zwei blaue für deren Lesebestätigung. Die App bestätigt eine sichtbare Nachricht nach 1,2 Sekunden im geöffneten Chat. Die Gestaltung orientiert sich an öffentlich dokumentierten Drittimplementierungen der [Empfangsbestätigungen bei WhatsApp](https://github.com/tulir/whatsmeow/blob/main/receipt.go#L47-L72) und [Lesebestätigungen im Messenger](https://github.com/fbchat-dev/fbchat/blob/master/fbchat/_models/_message.py#L340-L345). Die direkten Hilfeseiten von Meta waren beim Abruf nicht zugänglich.
- [Die Servererweiterung](../db/release-candidates/rival_chat_receipts.sql) wurde lokal mit PostgreSQL 17 geprüft. Sie ordnet nur neuen Nachrichten ihre Empfänger zu. Die Lobby kann einen Empfang bestätigen, ohne Text oder Lesestatus zu übertragen. Die Statusabfrage eigener Beiträge liefert Summen ohne Namen. Auf dem bisherigen Server fehlen diese Funktionen. Dort bleibt es beim bestätigten Versand mit einem Haken. Keine Umstellung der Beta oder Veröffentlichung.
- Seit `33043ead` muss der Nachrichtentext selbst im sichtbaren Bereich liegen. Ein sichtbarer Zeitstempel allein löst keine Lesebestätigung aus. Die alten Postfachzähler fassen weiterhin alle Beiträge bis zu einem Stand zusammen. Einzelbelege stehen erst mit der Erweiterung zur Verfügung. Seit `37059e05` bleiben Crew-Zähler auch bei Ausfall der privaten Abfrage verfügbar. Mit `4f099761` wurde der gemeinsame Wechsel von der Postfachversion aus 1500 zu Ranglisten, Postfach und Zustellbelegen nur in einer isolierten Datenbank mit Rücknahme erprobt. Für frühere Beiträge wurden keine Lesebestätigungen erfunden.
- **Prüfstand**. Alle 3.500 Node-Tests, TypeScript, beide Web-Builds und die lokale Prüfung des Offline-Pakets bestanden. 81 iOS-Paketprüfungen bestanden, zwei mit Swift wurden ausgelassen. Vor der Übernahme die Bilder vom Eigentümer abnehmen lassen und den Ablauf mit zwei Konten auf dem iPhone nachprüfen. Die Lobby gehört noch nicht zu 1.1 (1500).
- **Postfach** (`17e5bda5`, `c775619f`). Beim rein lesenden Abgleich von RUNNIT-BETA entsprachen 16 von 16 geprüften Street-Funktionen dem Stand `c6266bfd` und 15 von 16 dem Designzweig. Die Abweichung ist `rival_inbox`. Allein dessen Austausch lässt die bestehende Versionsprüfung fehlschlagen. In der [isolierten Probe](street-qa.md#lokale-serverproben-für-lobby-und-rangliste) mit PostgreSQL 17 blieben bei gemeinsamer Umstellung mit `runnit_street_capability` die alten Abfragen, Lesestände und Rechte erhalten. Bei identischer Zahl und Vorschau war die neue Sendezeit erkennbar. Nach der Rücknahme meldete die Prüfung erneut `runnit/street-v8`.
- **Rangliste** (`d64fb277`). In RUNNIT-BETA fehlen `list_runnit_sprint_page`, `list_runnit_record_page`, `runnit_podium_look` und fünf interne Funktionen für Zeiten, Wertung und Gebiete. Die isolierte Podestprobe mit 283 Testkonten und 281 Plätzen prüfte auch Platz 280, Ortsfreigabe, Widerruf, Löschung und Rücknahme. Server und TestFlight blieben unverändert.

### Kontowechsel bei `061061cd`

Die [Prüfungen 37 bis 40](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) trennen lokale Browserbelege mit simulierten Konten, automatisierte Tests und ausstehende Geräteprüfungen. Der Stand ist lokal. In 1.1 (1500) war die optionale Ortswahl ausgeschaltet.

- **Rangliste** (`d9c1fdb8`). Im lokalen Browser übernahm B vor der Korrektur die automatische Standortsuche von A. Die Freigabe gehört jetzt nur zum angemeldeten Konto auf diesem Gerät. Eine alte geräteweite Freigabe wird ignoriert. In der Browserprüfung waren bei B und beim Gast keine automatischen Standortabfragen zu beobachten. Die verspätete Position von A erreichte nach dem Wechsel im offenen Menü auch die simulierte Ortssuche nicht. Die privaten Podestmodelle waren jeweils nur im eigenen Konto sichtbar.
- **Karte** (`760c4ed6`). Bei einem Netzwechsel während einer offenen Abfrage startete nach Abmeldung eine weitere Abfrage für das alte Konto. In den Tests der beiden Kartenmodi brechen laufende Anfragen für eigene und regionale Events sofort ab. Der vorgemerkte Abruf entfällt. Es gab keinen Beleg dafür, dass ein anderes Konto die Ergebnisse sehen konnte.
- **Chat** (`36278d81`). Die Sitzung beendet einen laufenden Ton und verhindert den Start nach einer verspäteten Audiofreigabe. Die automatisierten Tests prüfen auch den ersten Ton des nächsten Kontos. Der separate Browserlauf zur Netzrückkehr registrierte zwei Eingangstöne für zwei neue Nachrichten.
- **Creator und Ghost** (`061061cd`). Sechs Browserfälle bestätigten, dass offene Entwürfe und das Vollbild bei neuer Sitzung, Kontowechsel und Abmeldung verschwinden. Das sichtbare 3D-Modell entsprach dem jeweiligen gespeicherten Look. Die synthetischen Spuren und Looks blieben erhalten. Als Gast blieb die Auswahl „60 m · Ghost“ ohne persönliche Zeit oder Modell sichtbar.

3.437 Node-Tests, Typprüfung, beide Web-Builds und Offline-Paketprüfung bestanden. 81 iOS-Paketprüfungen bestanden, zwei benötigten Swift und wurden übersprungen. Die Abnahme der Bilder und der Nachweis auf echten Geräten mit zwei Konten stehen weiter aus.

### Stand bei `bd301fea`

Diese vier Änderungen liegen im lokalen Designzweig. [Die Browserprüfungen](street-qa.md#persönlicher-runner-und-chat-im-lokalen-designzweig) verwenden synthetische Konten, Platzierungen, Nachrichten und Kartendaten. Die Bildfreigabe und die Prüfung auf dem iPhone stehen aus. Die Bestätigung von 1.1 (1500) gilt weiterhin für die vier dort getesteten Korrekturen.

- **Rangliste** (`8126f3bb`). Die Pfeile vergleichen die letzten beiden erfolgreichen Abrufe derselben Wertung, Region und Sitzung. Für fünf weitere Rekordarten erscheinen sie auch in der eigenen Zeile und auf dem Podest. In der Browserprobe stieg AeroPilot bei Top Speed von 280 auf 278 und im 60-m-Sprint von Silber auf Gold. Die Geschwindigkeiten 18,14 und 18,07 km/h lassen sich jetzt unterscheiden. Die zweite Nachkommastelle erscheint nur, wenn sie einen sonst gleich aussehenden Wert unterscheidet. Die Wertung bleibt unverändert. Die Freigabe fremder Runner-Looks gilt weiterhin nur für das Sprintpodest. Die übrigen Rekordkategorien verwenden für andere Personen Kürzel.
- **Karte** (`ca7322e1`). Die Position des eigenen Rennens steht vor der Gruppierung fest. Dadurch kann das Verschieben einer Gruppe keine benachbarte Flagge überdecken. Im Test mit und ohne Kamerabewegung trennten sich drei Rennen in drei antippbare Flaggen. Auch bei einer sichtbaren Breite von rund 15 Pixeln war die Gruppe 21 Pixel neben ihrem Mittelpunkt in allen vier Richtungen erreichbar.
- **Creator** (`58a1d198`). Eine neu ausgeloste Identität blieb beim Mischen der Kleidung und bei drei Anproben gleich. Der Browser prüfte die Werte im gerenderten Modell und nach dem Speichern. Vor dem ausdrücklichen Speichern blieb die bisherige Kombination erhalten.
- **Chat** (`65c1636a`). Beim Wiederverbinden im geöffneten Direktchat startete für zwei neue Nachrichten mit gleichem Text jeweils ein Eingangston. Erstabruf, erneutes Laden ohne neue Nachricht und eigene Antwort lösten keinen Eingangston aus.

Lokal bestanden 3.431 Node-Tests, die Typprüfung, beide Web-Builds, die Offline-Paketprüfung und der Browserlauf mit 100 Standardplätzen. Von 83 Prüfungen des iOS-Pakets bestanden 81. Zwei wurden hier wegen fehlendem Swift übersprungen. Die Prüfung mit 1.000 Plätzen verwendete die optionale Rekordabfrage und simulierte Serverantworten. Der Zielserver und das signierte iPhone-Paket haben diesen Stand noch nicht bestätigt.

### Stand bei `b5b55e4d`

Lokal bestanden 3.420 Node-Tests, TypeScript, beide Web-Builds und die Prüfung des Offline-Pakets. Die Standardrangliste durchlief die Browserprüfung einschließlich Gastzugriff, Rückkehr zur Rangliste und Kontowechsel. Der erste Lauf war beim Laden der Seite nach 7,5 Sekunden abgebrochen. Der Wiederholungslauf ohne gleichzeitige Buildlast bestand mit unverändertem Zeitlimit. Von 83 Prüfungen für das iOS-Paket bestanden 81, zwei wurden mangels Swift ausgelassen. Die folgenden Browseraufnahmen für die Designabnahme entstanden vor der letzten Änderung für beschädigte Altbestände.

- In der erweiterten Rangliste laden Top Speed, Beschleunigung, Siege, Siegesserie und Anzahl der Duelle jetzt auch die Plätze nach den ersten 100 (`b706f8f0`, `64d70357`). Der Sprung von der Fußleiste zu Platz 280 zeigt den direkten Nachbarn auf Platz 279. In der Browserprobe mit 1.000 simulierten Einträgen blieben das Podest und der eigene Rang auch am Listenende sichtbar. Die neuen Seiten enthalten keine fremden Looks. Die Freigabe auf dem Sprintpodest bleibt davon unabhängig.
- Die Abfrage `list_runnit_record_page` ist Teil des optionalen [SQL-Entwurfs](../db/release-candidates/runner_podium.sql). Im isolierten PostgreSQL mit PostGIS bestanden die Prüfungen mit 283 Testkonten und 281 gewerteten Plätzen. Bei einem Wechsel des Datenstands, fehlenden Plätzen oder doppelten Konten verwirft die App die Liste. Das Standardpaket und die bisherige ELO-Abfrage behalten ihre Grenzen. Die neue Abfrage ist auf dem Zielserver ungeprüft.
- Die Kamera merkt sich die Position vor dem Event unabhängig vom Bildschirmformat (`17196df5`). Beim Drehen wartet die Karte auf die neue Projektion, bevor sie ein Event außerhalb des sichtbaren Bereichs schließt (`4a2f0d73`). Im lokalen Querformat mit 844 × 390 Pixeln lag der Standort nach dem Schließen wieder bei 422 × 167 Pixeln in der Kartenmitte oberhalb der Navigation.
- Der gespeicherte Look wird bei der Rückkehr zur App erneut abgeglichen (`4f4ab839`). Die Replay-Ansichten behalten bei unverändertem Look ihre laufende Darstellung. Der Browserlauf prüfte den gespeicherten Runner in der Chat-Blase, auf Platz 2 und als freigegebene Momentaufnahme ohne WebGL2. Beschädigte Daten aus der Zeit vor der Modellauswahl führen beim Porträtvergleich zu keiner Übereinstimmung (`b5b55e4d`).
- Am Ende einer auf 56 Zeichen begrenzten Chatvorschau konnte ein geschütztes Leerzeichen den Zähler verschwinden lassen. Die Vorschau entfernt dieses abschließende Leerzeichen. Die Prüfung der Datenbankfunktionen erkennt die aktuelle Postfachabfrage (`30a060ee`). Im Browser mit 320 und 390 Pixeln Breite blieb das Profil beim Netzwechsel stehen und die neue Nachricht öffnete direkt das Gespräch.

### Nächste Nachweise für die neun Bereiche

Die vier [iPhone-Bestätigungen für Build 1500](street-qa.md#iphone-test-von-11-1500) bleiben erhalten. Die Tabelle bündelt die nächsten Prüfungen für den neuen Stand. Eine erfolgreiche Einzelprüfung gibt keinen ganzen Bereich frei.

| Bereich | Nächster Nachweis |
|---|---|
| Sprint und Sensoren | [50, 60 und 100 m mit unabhängiger Referenz](ghost-native-acceptance.md) auf dem iPhone messen. Abbruch und Wiederholung prüfen. |
| 1v1 und Wertung | Zwei Konten auf zwei Geräten vom Check-in bis zum Ergebnis vergleichen. Eine unterbrochene Antwort darf keine doppelte Wertung erzeugen. |
| Runner und Replay | Beide Creator-Modelle abnehmen und den gespeicherten Look nach dem App-Wechsel auf Karte, Podest und in beiden Replay-Ansichten vergleichen. |
| Karte und Strecken | Flug zur Rennflagge, Rückkehr zum Standort und Start A im Freien prüfen. Die Kamera darf die Position des Runners nicht versetzen. |
| Rivalen und Community | Mit zwei Konten Ausblenden, Wiedererscheinen und Einstieg in die Lobby prüfen. Privaten Lesestand vor und nach einem Crew-Chat vergleichen. Blockierte Kontakte separat prüfen. |
| Design und Audio | Bildfreigabe für die vier Entwürfe einholen. Auf dem iPhone die drei Blasentöne, reduzierte Bewegung und die [Rennsignale](street-qa.md#ton-nach-dem-testflight-update) prüfen. |
| Konten und Fortschritt | Nach Update, Abmeldung und Kontowechsel eigene Historie, XP, gespeicherte Looks und Sichtbarkeit fremder Daten prüfen. |
| Integration und Betrieb | Optionale SQL-Abfragen am vorgesehenen Testsystem abgleichen. Seitengrößen, Freigaben, Widerruf, Postfach und Rücknahme mit Testkonten belegen. |
| iOS und TestFlight | Für den abgenommenen Stand Signatur, Upload und interne Installation belegen. Externe Verteilung bleibt bis zur ausdrücklichen Freigabe aus. |

### Früherer Stand bei `50922d0c`

- Unter „Rekorde“ und „Wertung“ blieben bisher bis zu 90 geladene Plätze verborgen. Bei den aktuellen Rekordlisten und Duellsiegen zeigt die App bis zu 100 gelieferte Plätze. Oben bleiben die ersten drei eindeutigen Plätze, unten der bestätigte eigene Rang. Die Darstellung nutzt den eigenen gespeicherten Runner und bei fehlender Freigabe fremder Looks die Initialen. Zeigt der Server zusätzlich Rang 280, bleibt dieser ohne Sprungtaste sichtbar. Die Zwischenplätze fehlen in dieser Antwort. Für ELO und die alte 951-Wertung bleibt die Grenze bei zehn. Die erweiterte Sprintliste lädt seitenweise.
- Die Ortswahl zeigt „Deutschland“ bei neun geprüften Bildschirmgrößen ausgeschrieben. Die drei Distanztasten bleiben je mindestens 44 × 44 CSS-Pixel groß. Bei sehr langen Ortsnamen gibt es weiterhin eine Kürzung mit Auslassungspunkten. Die Taste hat eine vollständige zugängliche Bezeichnung.
- Der Offline-Build trennt die Ortswahl und erweiterte Sprintabfrage vom regulären Paket (`bc84c16c`). Für die Prüfung mit Testdaten beide Schalter ausdrücklich setzen. Das aktiviert keine Funktionen auf dem Server oder in TestFlight. Für die spätere interne Übernahme noch die verfügbaren Abfragen, die Freigabe der Looks und die tatsächliche Seitengröße am Zielsystem prüfen.
- Die Kartenfigur stoppt auch bei zwei identischen Positionen im Abstand von 250 ms ohne gemeldete Geschwindigkeit (`d15c02b1`). Die Rennmessung bleibt unverändert. Im Creator schützt eine erneute Prüfung vor dem Löschen oder Überschreiben eines inzwischen geänderten Looks (`cf97e082`). Das ist keine Garantie für zeitgleiche Schreibzugriffe mehrerer Fenster.
- Nach einem Verbindungsverlust vor dem Offline-Signal startet der Postfachabruf wieder (`5075d68c`). Im simulierten Netzwechsel erschien die ausgeblendete Blase bei unveränderter „1“ erneut und öffnete das neue Gespräch. Dafür muss der Server die jüngste Sendezeit liefern. Diese Serverfunktion ist für 1500 nicht nachgewiesen.

Lokal bestanden 3.408 Node-Tests, TypeScript, beide Web-Builds und die Prüfung beider Offline-Pakete. Von 83 Prüfungen des iOS-Pakets bestanden 81, zwei wurden mangels Swift-Compiler ausgelassen. Der Browser prüfte den Sprung zu Platz 82 in fünf Bildschirmgrößen und den gelbgrünen Griff mit 16 und 1.000 Plätzen mit und ohne WebGL. Als Nächstes die Bilder aller vier Bereiche mit dem Eigentümer abnehmen. Die neue Gestaltung ist noch nicht auf dem iPhone geprüft.

Bei `70d2aa31` kehrt der Zeitvergleich in Street Rankings und Rekorden zum angetippten Platz zurück. Zuvor sprang die Liste nach dem Schließen von Platz 502 an den Anfang. Im Browser mit 1.000 simulierten Einträgen blieb die Scrollposition bei 21.736 Pixeln. Weitere Proben betrafen Platz 1, 279 und 1.000. Beide Zeiten blieben bei fünf Bildschirmgrößen mit Einheit in einer Zeile. Der Vorsprung in Sekunden zeigt bei Bedarf auch die Tausendstel.

Die Standorttaste schließt das Event und erlaubt der Karte, die nächste GPS-Position zu übernehmen (`05052954`). Ein normales GPS-Update lässt die Eventansicht geöffnet. Beim Fortsetzen der App endet eine abgebrochene Ziehgeste über dem ×, ohne die Blase auszublenden (`fc78d482`). Beim Speichern desselben Looks ohne neuen Grafikexport erhält der Creator ein vollständiges älteres Porträt, wenn Konto, Look und Grafikversionen übereinstimmen (`8ca71ba3`).

Lokal bestanden 3.396 von 3.396 Node-Tests, TypeScript, beide Web-Builds und die Offline-Paketprüfung. Von 83 iOS-Paketprüfungen bestanden 81, zwei wurden mangels Swift-Compiler ausgelassen. Die Browserproben verwendeten simulierte Konten und Positionen. Die Aufnahmen von Zeitvergleich, Creator, Blase, Podest und Karten-Event wurden im Chat gezeigt. Als Nächstes die Bildrückmeldung auswerten und die Bedienung auf einem iPhone mit dem neuen Stand prüfen. Die Freigabe des externen TestFlight bleibt eine gesonderte Entscheidung.

Seit `5a86b946` bleiben die Top 3 bei allen Scrollpositionen oben sichtbar. Die gelbgrüne Markierung rechts zeigt den sichtbaren Anteil und die Position der Liste. Die Höhe von Podest und eigener Zeile wird dabei abgezogen. Bei vollständiger Anzeige füllt die Markierung die Spur aus. Lange Listen behalten einen mindestens 22 Pixel hohen Griff. Auf einer 390 × 844 Pixel großen Browserfläche maß er bei 16 simulierten Platzierungen 212 Pixel und bei 1.000 Platzierungen 22 Pixel. Der Sprung zu Platz 280 ließ die beiden festen Bereiche auf fünf Bildschirmgrößen unverändert.

Weitere lokale Korrekturen betreffen den Abbruch der Kartenrückfahrt bei Pause und Listenwechsel (`2ec362dd`), abgebrochene Chat-Gesten beim Untermenüwechsel (`6b6b5cab`) und die Freigabe des Grafikkontexts, wenn ein Replay beim Laden geschlossen wird (`5222eea9`). Die Prüfung auf dem iPhone steht aus.

Bei `5a86b946` bestanden alle 3.393 Node-Tests und TypeScript. Die lokalen Browserprüfungen deckten die Standardrangliste, den Regionswechsel, das feste Podest, die persönliche Zeile, das Übernehmen des Creator-Looks in die Chat-Blase und das Öffnen und Schließen eines Events bei reduzierter Bewegung ab. Die Daten waren simuliert. Dieser Stand ist nicht in TestFlight 1500 enthalten.

Früherer Stand `117fec28` nach `f7a85d43`. Alle 3.387 Node-Tests, die Typprüfung, die lokalen Pakete sowie die Chromium-Läufe für Standardrangliste, Regionsfilter, Medaillen und persönliche Zeile bestanden. Der Sprung zu Platz 280 und der Wechsel zu einer Distanz ohne Wertung wurden bei simulierten Konten überprüft. Die iPhone-Abnahme steht aus.

In Street Rankings stehen Ort, 50/60/100 m und „…“ über dem Podest. Das Menü enthält Rekorde, Freigaben, 1v1 und Routen. Auf der Rekordseite öffnet eine Taste die verfügbaren Filter für Kategorie, Distanz und Region. Die eigene Zeile bleibt unten sichtbar, wenn eine bestätigte Platzierung vorliegt. Ein Tipp zeigt die Position in der Liste, sofern der Eintrag geladen ist. Bei einer reinen Top-10-Antwort mit separater eigener Platzierung zeigt die Zeile den bestätigten Wert ohne Sprungtaste. Für einen nicht gelisteten Runner oder einen unklaren Rang gibt es keine erfundene Platznummer. Im isolierten Chromium-Fenster mit 390 × 844 CSS-Pixeln und den gleichen 60-m-Testdaten waren vorher Platz 1 bis 4, jetzt Platz 1 bis 11 samt persönlicher Leiste ohne Scrollen zu sehen.

Die regionale Rangliste ist in der Konfiguration von 1500 ausgeschaltet. Die direkte Ortswahl erfordert sowohl die erweiterte Podestabfrage als auch den Regionsfilter und einen passenden Server. Im lokalen Browser wurden Berlin, Deutschland und Global mit simulierten Antworten geprüft. Die Region bleibt beim Wechsel zu Rekorde erhalten. Im Ranglistenmenü bleiben bis zu vier zuletzt gewählte Orte oder Länder im Arbeitsspeicher. Verlassen der Seite oder Kontowechsel verwirft diese Auswahl. Die direkte Ortserkennung sendet nach Antippen nur auf drei Nachkommastellen gerundete Koordinaten an Photon. Die Ortssuche per Tastatur braucht keine Standortberechtigung. Die Profilregion bleibt gleich.

Für Podest, Nachrichteneingang, Vorschautext und zusätzliche private Replay-Optionen liegen SQL-Kandidaten vor. Die lokalen Tests im isolierten Gesamtschema mit PostgreSQL 17.12 und PostGIS 3.5.2 bestanden einschließlich der Rechteprüfungen, des Widerrufs und der mehrseitigen Liste mit 281 Rängen. Keine Aktivierung und keine Änderung realer Konten.

## Internes Update nach 1490

[1499](https://github.com/Tokioace/Runnit/actions/runs/52743056993) erhielt keinen macOS-Runner. [1500](https://github.com/Tokioace/Runnit/actions/runs/52745893309) hat am 30.12.2026 um 12:13 UTC RUNNIT 1.1 (1500) für `app.runnit.ios` erfolgreich signiert und hochgeladen. Die einzige Apple-Warnung 90725 betrifft das ab April 2027 erforderliche iOS-27-SDK. Der Nutzer bestätigte am 30.12.2026 die Installation und den erfolgreichen [Test aller vier Korrekturen auf seinem iPhone](street-qa.md#iphone-test-von-11-1500). Der Diagnoseexport funktionierte ohne Absturz, Absagen gelangen auf Karte und Liste, Start A war auffindbar und Intro-Musik, Sprecher, Starttaste und Countdown waren hörbar. Daraus folgt keine Aussage über die Verfügbarkeit für weitere Tester, die Genauigkeit der Messungen oder die Freigabe für externe Tests.

[PR #917](https://github.com/Tokioace/Runnit/pull/917) enthält die Korrekturen für Start A, Diagnoseexport, Absage über Karte und Liste sowie Audio. [PR #918](https://github.com/Tokioace/Runnit/pull/918) aktualisiert die betroffenen iOS-Buildabhängigkeiten. Auf `develop` wurden beide bis `c6266bfd` integriert. Die vier Designbereiche sind separat.

In Build 1500 zeigt die App beim Warten auf Start A Entfernung und Richtung aus dem letzten gültigen GPS-Punkt. Die Darstellung ist zunächst nach Norden ausgerichtet. Erst nach Antippen und bei zuverlässiger absoluter Ausrichtung zeigt sie einen Drehhinweis. Die Startregel bleibt unverändert. Simulierte Tests ersetzen keine Kompassprüfung am Gerät.

Beim manuellen Diagnoseexport bleiben die Ergebnisaktionen bis zum Ende des Teilens gesperrt. Der Bericht mit 282 Schritten bei einem langsamen 100-m-Lauf lässt keinen festen Korrekturfaktor zu. Die Messdetails kennzeichnen die Schätzung. Vor einer Anpassung die gezählten Bodenkontakte mit einer unabhängigen Beobachtung vergleichen.

## Audio nach TestFlight 1.1 (1490)

Nach [PR #916](https://github.com/Tokioace/Runnit/pull/916) gelangen [Export 1489](https://github.com/Tokioace/Runnit/actions/runs/52230639066) und [Upload 1490](https://github.com/Tokioace/Runnit/actions/runs/52231558113) auf `bf4be25b`. Das Update auf einem iPhone erhielt laut Rückmeldung die Daten. Menümusik, Intro-Effekte und normale Klicks waren hörbar. Es fehlten Intro-Musik, Sprecher, Countdown-Ansagen und die Rückmeldung der Starttaste.

Der [lokale Dateidienst von Capacitor 8.6.2](https://github.com/ionic-team/capacitor/blob/8.6.2/ios/Capacitor/Capacitor/WebViewAssetHandler.swift) liefert Medien ohne Bereichsanfrage als einfache URLResponse. Der bisherige Decoder verwarf Antworten ohne erfolgreichen HTTP-Status. Die neue iOS-Anfrage fordert die gesamte Datei ab Byte null an und prüft Teillieferungen vor dem Dekodieren. Die Starttaste gibt bei aktivierten Tastentönen zusätzlich zum Stadionjubel einen Bestätigungston aus. Der Menüplayer und die Startzeit bleiben unverändert.

Beim Übergang vom stummen Solo zur Vorschau konnte der erste Renderdurchlauf die Stummschaltung des alten Bildschirms als eigene Wahl speichern. Die Vorschau und der Ghost-Start berücksichtigen die aktuelle Tonfreigabe getrennt von ihrer lokalen Einstellung. Die bestehende Entscheidung im Solo bleibt erhalten.

Der genaue Antwortstatus auf dem betroffenen Gerät wurde nicht aufgezeichnet. Der Nutzer bestätigte die [Hörprobe auf dem iPhone](street-qa.md#ton-nach-dem-testflight-update) für 1500.

## Signaturprüfung nach der Integration

[PR #914](https://github.com/Tokioace/Runnit/pull/914) wurde mit `3ff19894` in `develop` integriert. Der [Testlauf](https://github.com/Tokioace/Runnit/actions/runs/52189034454/job/161384106371) bestand mit 3.245 von 3.245 Tests. Beim [internen Export 1483](https://github.com/Tokioace/Runnit/actions/runs/52189551450/job/161397427643) erstellte Xcode das Archiv und die IPA. Beim Einlesen der Signaturdaten brach die Prüfung ab. Der Upload war deaktiviert.

Nach [PR #915](https://github.com/Tokioace/Runnit/pull/915) konnte [Export 1486](https://github.com/Tokioace/Runnit/actions/runs/52229436771/job/161513982581) die Berechtigungen als XML lesen. Die App-Kennung stimmte mit der hinterlegten Kennung von 951 überein. Die abschließende Prüfung von Signatur und Profil schlug fehl. Laut [Apples Grammatik](https://github.com/apple-oss-distributions/Security/blob/main/OSX/libsecurity_codesigning/requirements.grammar) benötigt der Schlüssel `application-identifier` wegen des Bindestrichs Anführungszeichen. Die Signaturregeln bleiben bestehen. Die nachfolgenden Nachweise stehen oben.

## Update von 951 mit offener Zielzeit

Der [iOS-Simulator](https://github.com/Tokioace/Runnit/actions/runs/52178903666/job/161351789690) übernahm auf `798b3ca4` die Testsitzung und das 75-m-Archiv. [Profil und Home](https://github.com/Tokioace/Runnit/actions/runs/52178903666/artifacts/18004112719) zeigten dieselbe 60-m-Zeit von 8,12 s. Im Sprintmenü blieb der lokale Ghost mit 8,00 s getrennt. Der [zweite Bildsatz](https://github.com/Tokioace/Runnit/actions/runs/52178903666/artifacts/18004771932) enthält unter anderem die Meldung bei verweigertem Standortzugriff.

Der [Browsertest](street-qa.md#anzeige-der-zielbestätigung-aus-951) wiederholt den Wechsel bei ausgebliebener Zielantwort jetzt auch ohne Simulatorfunktionen und ohne die optionalen Kontoaktionen. Dabei fehlt zunächst die Serverbestätigung für 60 m. Beim erneuten Start mit einem anderen Konto und bei der Rückkehr liegt sie vor. Weiter offen sind die Signaturprüfung und der Konten- und Laufvergleich beim Update auf dem iPhone.

## Diagnose nach einem langen Solo

Der gemeldete iPhone-Absturz trat beim Antippen von „Diagnose exportieren“ nach einem 100-m-Training auf. TestFlight-Feedback wurde laut Tester gesendet. Der Apple-Absturzbericht liegt hier noch nicht vor. Verlauf, Wochenansicht und lokaler Ghost zeigten den Lauf auch nach dem Neustart.

Der Änderungsvorschlag bereitet die lokale Datei außerhalb des iOS-Hauptthreads vor und prüft vor dem Öffnen des Teilen-Dialogs erneut den aktiven Bildschirm und den Lauf. Bei Fehlern bleibt der Hinweis auf dem Ergebnisbildschirm. Der [Regressionstest](street-qa.md#export-nach-langem-solo) deckt die Wiederholung im Webcode ab. Beim erneuten Test in 1500 auf dem iPhone des Nutzers gelang der Export ohne Absturz.

## Kontolöschung auf RUNNIT-TEST

Der [Serverversuch mit einer privaten Strecke](runnit-test-erasure-receipt.md) bestätigte das Entfernen eines eigens angelegten Testkontos. Die bisherige Sitzung konnte das Kontrollduell danach nicht mehr lesen. Der zweite Abschluss wurde abgewiesen. Die Bestätigung blieb im Testbetrieb simuliert. Beide bestehenden Testkonten, drei Sprintzeiten und die ursprüngliche Strecke blieben unverändert. Die Street-Prüfung ergab wieder 16 von 16. Die App bleibt für reguläre Löschanträge gesperrt.

## Persönlicher Ghost im Replay

Die [bisherigen Ansichten](https://github.com/Tokioace/Runnit/actions/runs/52082098319/artifacts/17964928102) zeigten zweimal das eigene Profil mit sehr ähnlicher Trikotfarbe. Im großen und kleinen Replay erhält die persönliche Vergleichsfigur jetzt dieselbe eisblaue Schattierung wie in der Stadion-Demo. Eine dunkle Kontur soll vor der hellen Bande helfen. Der Effekt greift direkt an der Figur. Laufdaten, Standpunkte, Schatten und gespeicherte Outfits bleiben unverändert. [Prüfung](street-qa.md#persönlicher-ghost-im-replay) mit dem eigenen Ghost, dem 1v1 und einem geteilten Look.

## Offener Vergleich im Solo

Im [100-m-Test mit unterbrochener Speicherbestätigung](https://github.com/Tokioace/Runnit/actions/runs/52082098319/artifacts/17966235901) zeigte die Uhr zunächst 12,45 s und nach der Bestätigung 12,453 s. Das Ziel von 15,001 s erschien erst nach der Bestätigung wieder. Im Ergebnis bleibt die Zeit jetzt mit derselben Genauigkeit wie im späteren Vergleich sichtbar. Solange die Antwort aussteht oder unklar ist, steht unter der Messzeit das gewählte Ziel mit „Vergleich offen“. Der Unterschied und die Wahl des nächsten Ziels folgen erst nach Bestätigung. Der freiwillige Verzicht auf Kontospeicherung mit vollständiger Spur bleibt ein eigenständiger lokaler Vergleich. [Bedienprobe](street-qa.md#offener-vergleich-im-solo)

## Gespeichertes Duell als Solo-Ziel

Die [erste Probe](https://github.com/Tokioace/Runnit/actions/runs/52081666208/job/161039691615) bestand über alle drei Distanzen. In den [Aufnahmen](https://github.com/Tokioace/Runnit/actions/runs/52081666208/artifacts/17965335261) blieben die eigenen 9,015 s statt der gegnerischen 8,004 s bis zur Vorbereitung erhalten. Bei 125 % Schrift braucht der Zurückpfeil seinen vollen Platz. Auf kurzen Hochformaten kann das Zielfoto jetzt etwas Höhe für die Distanzfilter freigeben.

Im angemeldeten Konto führt „Meine Rennen“ auch nach dem erneuten Öffnen eines vollständigen 1v1 über „Meine Zeit schlagen“ zum Solo. Die eigene Zeit bleibt auf die aktuelle Auswahl beschränkt. Die Taste braucht keine geteilte Laufspur. Bei einer archivierten Einzelzeit, während des Ladens, nach einem Lesefehler oder bei gesperrter Distanz fehlt sie. „Neues 1v1“ bleibt erreichbar. [Bedienprobe mit simuliertem Konto](street-qa.md#gespeichertes-duell-als-solo-ziel) und tatsächliche Wiederkehr an einem anderen Tag getrennt bewerten.

## Absage über Karte und Liste

Im regulären Build auf Basis von `bf4be25b` verdeckten Karte und Liste die Rückfrage beim Absagen eines offenen 1v1. Beide Ansichten öffnen jetzt denselben modalen Dialog. Die Regeln für Kontoinhaber, offene Rennen und Serverbestätigung bleiben erhalten.

Die [Touchprobe](street-qa.md#offenes-duell-absagen) mit einem synthetischen 100-m-Duell bestätigte die Erreichbarkeit beider Tasten bei 320 × 568, 390 × 844, 440 × 956, 568 × 320 und 844 × 390. Behalten, Absagen, abgelehnte Änderung und erneuter Versuch wurden in Chromium geprüft. Auf dem iPhone bestätigte der Nutzer das Absagen über Karte und Liste in 1500.

## Vom Duell zum eigenen Solo

Die [beiden bestätigten Duelle über 50 und 100 m](https://github.com/Tokioace/Runnit/actions/runs/52073536752/artifacts/17961792052) führten im Browser zur eigenen Vergleichszeit. Auf 320 × 568 blieben 15 Pixel zwischen den Gruppen. Die [getrennte Prüfung der Kartensuche](https://github.com/Tokioace/Runnit/actions/runs/52076955501/job/161024460757) einschließlich Fehler und Wiederholung im Querformat bestand auf `b3d4dc85`.

Bei der [Browserprobe mit zwei simulierten Konten](https://github.com/Tokioace/Runnit/actions/runs/52066038179/job/160989758759) sprang der Trainingsfokus bei 320 und 390 Pixeln zum Beginn des Abschnitts 30–45 m bei 5,487 s. Der Rivale war in diesem Abschnitt 1,77 s schneller. Die [100-m-Probe](https://github.com/Tokioace/Runnit/actions/runs/52066038179/job/160989759053) übernahm die eigene Zeit von 16,809 s. In der kompakten Vorbereitung trennt jetzt eine Linie die Distanz vom türkis markierten Sprintmodus. Den Wechsel zusätzlich über 50 m prüfen.

Nach einem bestätigten Duell kann die eigene Zeit als Ziel für ein Solo über dieselbe Distanz dienen. „Meine Zeit schlagen“ steht unter der Wiederholung oder bei fehlender Spur unter dem Hinweis. Der Weg führt über die Rennwahl zur Vorbereitung. Revanche und Karte bleiben erreichbar. Der Vergleich braucht keinen bestätigten Kontakt. Er verwendet die eigene gemessene Zeit in Millisekunden, bleibt in der aktuellen Sitzung und startet weder GPS noch eine Messung.

Im gemeinsam freigegebenen Replay zeigt „Trainingsfokus“ nach einer Niederlage den Abschnitt mit dem größten eindeutigen Zeitverlust. Die Taste springt auf der eigenen Uhr zum Abschnittsbeginn. Sie benennt keinen Grund für den Rückstand. Bei uneindeutigem Verlust kann der bisherige eigene Zeitgewinn erscheinen. Bei lückenhaften Daten entfällt die Taste. Die Überholszene berücksichtigt die Startanimation beider Spuren auch nach einem verzögerten Antritt. [Prüfung](street-qa.md#vom-duell-zum-eigenen-solo) und echte Trainingswirkung getrennt bewerten.

## Nach Mail zum gewählten Sprint zurückkehren

Die kompakte Ansicht zeigt das Logo neben der Rückkehrtaste. Die beiden Visiere bleiben darunter. Die Überschrift behält den programmatischen Fokus für die Sprachausgabe. Beim Wechsel mit der Tabulatortaste soll der sichtbare Fokusrahmen im Adressfeld erscheinen. Für eine Anmeldung ohne Code steht die Passworttaste unmittelbar unter dem Hinweis. Der Wechsel löscht den Entwurf.

Wenn iOS die App während des Wechsels zu Mail beendet, kann ein Start über das App-Symbol einmalig das leere Codeformular anzeigen. Dafür merkt sich die iOS-App nach erfolgreicher Anforderung bis zu zehn Minuten lang den Zeitpunkt, Anmeldung oder Registrierung, Solo oder Ghost und 50, 60 oder 100 m. Diese Frist betrifft nur die Wiederaufnahme. Für den Code gilt die Frist des Anbieters. Die Adresse und die Ziffern müssen erneut eingegeben werden.

Eine vorhandene Sitzung hat Vorrang. Bei einem Lesefehler bleibt die Sitzungsprüfung sichtbar. Wer als Gast abbricht, behält die Sprintauswahl auf Home. [Bedienprobe und offene Geräteprüfung](street-qa.md#anmeldung-nach-dem-wechsel-zu-mail) getrennt auswerten.

## Code eingeben und das Solo vorbereiten

Die [leeren Formulare auf 4d505ca0](https://github.com/Tokioace/Runnit/actions/runs/52058758248/artifacts/17955124690) zeigen die ganze Bestätigungstaste. Bei großer Schrift auf 320 × 568 fehlt im ersten Bild die Anweisung zur Rückkehr aus Mail. Deshalb folgt die Passwortanmeldung bei einer Registrierung jetzt unmittelbar auf den Hinweis für eine E-Mail ohne Code. Die App öffnet damit nur das passende Anmeldeformular. Eine Bestätigung oder Sitzung im Browser wird nicht als Anmeldung in der App gewertet.

Im [Browserlauf auf d06113d5](https://github.com/Tokioace/Runnit/actions/runs/52056048452/job/160957995875) erreichte die simulierte Passwortanmeldung 50, 60 und 100 m. In der App weicht die Anforderung nach dem Versand jetzt der Codeeingabe. Die Adresse bleibt korrigierbar. Das Feld für die sechs Ziffern und die primäre Taste stehen vor den Hilfetexten. Der [Weg mit einem abgelehnten Code und Neuladen](street-qa.md#anmeldung-nach-dem-wechsel-zu-mail) verwendet ein simuliertes Konto und dieselbe öffentliche Sprintadresse. Dieser frühere Lauf deckte den Start ohne die vorige Adresse noch nicht ab. Kontodaten und Ziffern werden dafür nicht zwischengespeichert.

## Rückkehr aus der Sprintanmeldung

Die [Bilder von 5dedfd26](https://github.com/Tokioace/Runnit/actions/runs/52050393586/artifacts/17953475009) zeigten die Solo-Distanz beim Anmelden nur klein über dem Titel. Die Zielflagge zeigt jetzt auch im Formular den gewählten Sprint. Der Wechsel zwischen Anmeldung und Registrierung ersetzt bei einem solchen Sprint das alte Formular im Verlauf. Beide Wege zu Home aus dem Formular und der Pfeil aus der inaktiven Vorbereitung übergeben nur Modus und Distanz. Einladungen, persönliche Zeiten und Messwerte bleiben außen vor. Die [Bedienprobe](street-qa.md#rückkehr-aus-der-sprintanmeldung) verwendet simulierte Konten.

## Vom Ziel zum nächsten Solo

Auf a4a683db blieben im [ersten Durchlauf](https://github.com/Tokioace/Runnit/actions/runs/52040079623/job/160906501788) bei 320 × 568 noch 14,3 CSS-Pixel unter beiden Zeitzielen. Nach einem simulierten zweiten 50-m-Lauf mit 6,432 s gelangte das ursprüngliche Ziel von 7,148 s ohne zusätzliche Speicherung und GPS-Anforderung in die Vorbereitung. Im [zweiten Durchlauf](https://github.com/Tokioace/Runnit/actions/runs/52040079623/job/160918721656) ergab dieselbe Prüfung 7,179 s als beibehaltenes Ziel nach 6,431 s. Die Gesamtprüfungen endeten nach 35 Minuten beim Kartenbild beziehungsweise im Duelltest. Für den gesamten Browserjob gelten jetzt 50 Minuten. Die einzelnen Prüfungen und ihre Abbruchbedingungen bleiben unverändert.

In den [Aufnahmen von f16e2c85](https://github.com/Tokioace/Runnit/actions/runs/52036745010/artifacts/17947865206) war nach der ersten bestätigten Solo-Zeit „Nochmal“ grün hervorgehoben. Diese Taste löschte den Vergleich. Sie heißt jetzt „Freies Solo“. „Zeit übernehmen“ wird als Hauptaktion hervorgehoben, wenn genau ein Ziel verfügbar ist. Bei zwei verschiedenen Zeiten bleiben beide gleichwertig. Im kurzen Hochformat steht die Überschrift beim vorhandenen Speicherbeleg. Der Beleg bleibt gegen Doppeltipps geschützt.

Beim Wechsel vom bestätigten privaten Ghost-Lauf zum Solo konnte die Zieltafel 8,01 s zeigen, obwohl der Vergleich 8,011 s übernahm. Die Zieltafel, die Zeitkarte und beide Zieleinläufe im Replay zeigen die gespeicherten Trainingszeiten jetzt mit den bedeutenden Nachkommastellen. Diese Anzeige sagt nichts über die Genauigkeit der Ortung aus. Die [Bedienprobe](street-qa.md#vom-ziel-zum-nächsten-solo) arbeitet mit simulierten Läufen. Ob sich die Nutzung dadurch ändert, bleibt offen.

## Von der Revanche zum Check-in

Die [Aufnahme der verschickten Anfrage auf 9356a67b](https://github.com/Tokioace/Runnit/actions/runs/52033056608/artifacts/17944299209) zeigte auf 320 × 568 nur den Anfang der Standortinformation. Einladung und Zusage nutzen auf niedrigen Bildschirmen jetzt den kompakten Kopf des Check-ins. Die Schrift der Startzeiten bleibt gleich groß. Die [Browserprobe](street-qa.md#von-der-revanche-zum-check-in) kontrolliert den Kalenderlink auch bei vier Vorschlägen.

Auf [32c2e47f](https://github.com/Tokioace/Runnit/actions/runs/52022802832/artifacts/17942305328) lag der Hinweis auf das Check-in-Fenster bei 320 × 568 unter der ersten Ansicht. Der Planer zeigt die eigene Zeit jetzt unter dem Rivalennamen. Die deutsche Anzeige für Datum und Ortszeit überlässt beim Bearbeiten dem System die Eingabe. Die Vorschau nennt die gewählten Termine chronologisch mit Zeitzone.

Bei eigener offener Anfrage oder früher Zusage führt „Zu meinen Terminen“ zur Übersicht. Innerhalb des Zeitfensters führt der Weg zum Check-in. Beim Öffnen der Details zählt die neu geladene Vereinbarung. Die [Bedienprobe](street-qa.md#von-der-revanche-zum-check-in) verwendet zwei simulierte Konten. Die native Datumswahl, VoiceOver und die tatsächliche Rückkehr zu einem Folgelauf sind separat zu prüfen.

Am 27.12.2026 um 00:55 UTC waren in RUNNIT-BETA laut lesender Katalogabfrage 0 der 16 erwarteten Street-Signaturen vorhanden. Auch die drei Versionsfunktionen für Sprint, Street und Replay fehlten. Der [isolierte Lauf auf 9356a67b](https://github.com/Tokioace/Runnit/actions/runs/52033056622/job/160883875271) prüfte die Umstellung von 0 auf 16, die Rücknahme und die Wiederaufnahme eines 60-m-Termins nach verlorener Antwort. Die gehostete Umstellung steht aus.

## Eigene Zeit bei der Revanche

Beim Wechsel vom bestätigten Duellergebnis in den privaten [Revanche-Planer](street-qa.md#eigene-zeit-bei-der-revanche) übernimmt der Entwurf die eigene angezeigte Zeit. Sie bleibt an die aktuelle Sitzung und Distanz gebunden und erscheint nur beim Planen eines neuen Termins. Die Einladung enthält den Vergleichswert nicht. Ob der persönliche Bezug zu mehr Folgeläufen führt, bleibt offen.

## Abschnittsvergleich im Replay

Bei zwei langen Teilzeiten richtet sich die Schrift in beiden Spalten nach der längeren Anzeige. Die kurzen Zeilen behalten ihre Größe. Das gilt auch für die Auswahl der Zwischenzeiten nach einem längeren Halt im Ghost-Lauf.

In der [Überholszene auf c1675378](https://github.com/Tokioace/Runnit/actions/runs/52020387097/artifacts/17939894350) wurde die Differenz bei 568 × 320 mit 125 % Schrift am rechten Rand abgeschnitten. Die Schrift der Vergleichszeile richtet sich jetzt nach dem verfügbaren Platz in der Spalte. Bei geringer Höhe werden die Zwischenräume kleiner. Die Tasten behalten ihre Mindesthöhe von 44 CSS-Pixeln.

Bei 5,25 s in der [bisherigen Browseraufnahme](https://github.com/Tokioace/Runnit/actions/runs/52013135010/artifacts/17938111468) lag Zak 4,7 m vorn. Für 15–30 m brauchte er 2,90 s und sein Rivale 1,58 s. Die Zeile über den Teilzeiten nennt jetzt den Abschnitt und den Zeitgewinn. Der Abstand in Metern bleibt bei der Uhr. Das schmale Hochformat ordnet die Namen jedem Spaltenpaar zu.

Der [Vergleich](street-qa.md#abschnittsvergleich-im-replay) verwendet die beiden sichtbaren Hundertstelwerte. Gleichstand und fehlende Messpunkte bleiben getrennt. Die Auswahl folgt dem eigenen Lauf. Das verändert weder die gespeicherten Zeiten noch die Wertung. Lesbarkeit und Bedienung auf echten Geräten sowie die Wirkung auf spätere Trainings sind offen.

## Vom Demo-Ziel zum ersten Solo

Der [Browserlauf auf d857ca90](https://github.com/Tokioace/Runnit/actions/runs/52013135010/job/160819939650) erreichte nach simulierter Anmeldung für 50, 60 und 100 m die passende Vorbereitung ohne GPS. Bei 60 m wurde von der Anmeldung zur Registrierung und zurück gewechselt. Die Hauptaktion und die drei Wiedergabetasten blieben auch nach der Drehung bei großer Schrift erreichbar.

In der [Einzelmessung auf bdb76121](https://github.com/Tokioace/Runnit/actions/runs/52011228050/job/160813853536) blieb die Haupttaste bei 48 Pixeln, alle drei weiteren Tasten bei 44 Pixeln. Bei 50 m auf 320 Pixeln mit beiden Schriftgrößen und bei 60 m auf 390 Pixeln gab es an den Tasten keinen Überlauf. Die 50-m-Vorbereitung wurde erreicht. Bei 60 m blieb die erwartete Weiterleitung nach dem Formularwechsel aus. Beide Formulare zeigen dieselbe Distanz. Die Probe wartet jetzt auf den jeweils benannten Bereich und prüft die Testantwort vor der Weiterleitung.

Auf [772b2806](https://github.com/Tokioace/Runnit/actions/runs/52009148304/job/160807165144) blieb die Demo beim Loslassen am Ziel offen. Die folgende Sammelprüfung für die vier Tasten bei 320 Pixeln schlug fehl. Welche Taste und welches Maß betroffen waren, ging aus dem Protokoll nicht hervor. Die Tasten ändern beim Drücken jetzt die Helligkeit und behalten ihre Größe. Die Browserprobe erfasst Platz und Treffer pro Taste nach dem Bildwechsel.

Im [Browserlauf auf 187084ce](https://github.com/Tokioace/Runnit/actions/runs/52005549194/job/160795570502) blieb die Demo bei beiden simulierten Unterbrechungen bei 0,34 s stehen. Zwischen Schuhschatten und Fortschrittsbalken lagen auf 320 × 568 bei 100 % Schrift 38,08 CSS-Pixel, bei 125 % noch 18,80. In den [Zielbildern](https://github.com/Tokioace/Runnit/actions/runs/52005549194/artifacts/17935425519) führte die leuchtende Taste erneut in eine Simulation.

Aus der Gastdemo führt jetzt die Haupttaste mit der gewählten Distanz zur Solo-Auswahl. Darunter bleiben Reaktion, Zeitlupe und Replay erreichbar. Wer kurz Ghost oder 1v1 anschaut und zum Solo zurückkehrt, behält den Einstieg. Die Anmeldung zeigt die Distanz. Ein Gast kann dort erkennbar zu Home zurückkehren. Die [Bedienprobe](street-qa.md#vom-demo-ziel-zum-ersten-solo) prüft den Weg mit einer simulierten Anmeldung. Ob dadurch mehr Menschen tatsächlich starten oder wiederkommen, ist offen.

## Gastdemo nach App-Wechsel

Im [Browserlauf auf 2cf41291](https://github.com/Tokioace/Runnit/actions/runs/52002609828/job/160786165884) betrug der Abstand vom Schuhschatten zum Balken bei 125 % Schrift 6,67 CSS-Pixel. Die Meterangaben reichten noch in den Bereich des Schuhs. Im separaten 50-m-Folgelauf mit 7,179 s Vergleichszeit blieben nach Abbruch der erste Ghost und die Anzahl der Schreibversuche erhalten. Die Ortung stoppte.

In der [Gastdemo auf 2cf41291](https://github.com/Tokioace/Runnit/actions/runs/52002609828/artifacts/17934217056) führten X und „Zurück zu Home“ zum selben Ziel. „Zum Solo“ öffnet jetzt auch beim Countdown, im Lauf und aus der Pause die Rennwahl mit der gewählten Distanz. Die simulierte Zeit bleibt in der Demo. Das X führt zum Startbildschirm. Die Unterbrechung der App hält die Vorschau bis zum bewussten Fortsetzen an und bricht einen laufenden Reaktionsstart ab.

Auf kleinen Hochformaten stehen Start und Ziel neben dem Balken. Im [60-m-Replay auf 2cf41291](https://github.com/Tokioace/Runnit/actions/runs/52002609828/artifacts/17933592088) passten Uhr und beide Positionen beim Wechsel auf 568 × 320 zusammen. Bei 125 % Schrift brachen „Rivale“ und „Abschnitt“ mitten im Wort um. Die [neue Prüfung](street-qa.md#gastdemo-nach-app-wechsel) berücksichtigt die tatsächliche Textbreite, die Flagge und den Platz für den Zeitregler. Auf dem iPhone bleiben die Wirkung bei großer Schrift, der Ton und der App-Wechsel zu prüfen.

## Überholszene im Replay

Im [60-m-Duell auf a3e5d94b](https://github.com/Tokioace/Runnit/actions/runs/51997870777/artifacts/17932565323) stand beim Zwischenstand „Du +4,9 m“ die Taste „Überholen“. Die neue Beschriftung „Überholszene“ mit Wiedergabesymbol und „0,25×“ erklärt, was der Tipp öffnet. Beide Perspektiven verwenden weiter denselben geschätzten Führungswechsel. Die [Bedienprüfung](street-qa.md#überholszene-im-replay) vergleicht Uhr, Laufpositionen und Tempo vor und nach dem Wechsel.

Bei 12,59 s im 12,65-s-Lauf hing der Saum des oberen Ghosts bei Zoe tiefer als bei Zak. Die Korrektur folgt der vorhandenen Hüftbeugung nach der Gelenkrotation. Im Modellvergleich liegt die Unterkante des geprüften Stoffabschnitts je nach Bein 18 oder 25 mm höher. Diese Werte betreffen ausschließlich die Geometrie der Illustration. Alle drei Shader-Varianten ließen sich lokal mit OpenGL ES 3.2 verbinden. Der iPhone-Test bleibt offen.

## Kniehub und Abstand zur Anzeige

Auf [ef72534a](https://github.com/Tokioace/Runnit/actions/runs/51994155045/job/160759028838) übernahm der simulierte Folgelauf 7,146 s. Bei Unterbrechung endete die Ortung, der erste Ghost blieb erhalten und es kam kein weiterer Schreibversuch hinzu. In der [50-m-Aufnahme](https://github.com/Tokioace/Runnit/actions/runs/51994155045/artifacts/17930636955) bei großer Schrift kam der untere Schuh dem Balken zu nahe. Bei kurzen, schmalen Hochformaten können beide festen Posen jetzt bis zu 1,75 % der Höhe nach oben rücken.

Im 100-m-Lauf wölbten sich die Shorts beim hohen Kniehub einseitig aus. Eine stärkere feste Bindung ans Becken erzeugte im lokalen 3D-Vergleich eine Spitze in der Startpose. Die gewählte Korrektur berücksichtigt Kniehub und Rumpfneigung. Sie nutzt einen freien Wert in den vorhandenen Gelenkdaten und greift auch im Team-Replay. Die [Modellprüfung](street-qa.md#kniehub-und-abstand-zur-anzeige) misst beide Seiten. Ob die Bewegung in Echtzeit auf dem iPhone überzeugt, bleibt zu prüfen.

## Demo-Uhr und Folgelauf

Auf den [Ausgangsbildern](https://github.com/Tokioace/Runnit/actions/runs/51989066804/artifacts/17928789279) nahm die Zeitanzeige im Hochformat auf 390 Pixeln eine eigene Zeile über den Messwerten ein. Jetzt teilen sich Distanz und Uhr die obere Zeile. Die beiden Läufer behalten ihre Simulationszeit und Position. In der 3D-Demo folgt das Sohlenprofil dem Gummi beider Schuhe. Die Kamera und die Spiegelung bleiben unverändert.

Nach bestätigtem Solo-Vergleich geben „Ziel behalten“ und „Letzte Zeit“ gleichwertige Ziele vor. Die Farbe bewertet keine der beiden Zeiten als Rekord. „Freies Solo“ bleibt am selben Ort. Der erste [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51989066804/job/160742930471) belegte bereits, dass die App bei Unterbrechung des simulierten zweiten 50-m-Laufs die Ortung beendet und den ersten Ghost behält. Die [neue Prüfung](street-qa.md#demo-uhr-und-folgelauf) erfasst auch die Bewegung vor dem Abbruch. Ob Nutzer öfter wiederkommen, muss separat gemessen werden.

## Start in der Seitenansicht

In der Vorschau mit reduzierter Bewegung hatten beide Läufer die gleichen Trikotfarben. Auf dem kleinen Display standen die Schuhe auf der weißen Markierung. Jetzt erhält der eigene simulierte Ghost eine blaue Tönung über den Helligkeitswerten der Figur. Das eigene Outfit, der Kontaktschatten und eigenständige Gegner bleiben davon ausgenommen. Die beiden festen Posen stehen im Hochformat etwas größer zwischen den Linien. Die simulierte Distanz bleibt dieselbe. Die [Startanzeige](street-qa.md#start-in-der-seitenansicht) zeigt bei den ersten Schritten Zehntelmeter und macht die Richtung des Zeitabstands lesbar.

## Fußaufsatz in der 3D-Demo

Vorher benutzte die Bahn für die Schatten die zeitgesteuerte Filmpose, während die beiden Läufer ihre Schritte aus der Distanz berechneten. Dadurch konnte der dunkle Fleck neben einem aufgesetzten Fuß stehen bleiben. In der 3D-Vorschau erhalten beide Bahnen jetzt aus derselben Pose wie der Schuh dessen Position und Bodenabstand. Der bestehende Zeichendurchgang bleibt erhalten. Das Intro, die Seitenansicht und das Konto-Replay verwenden weiter ihre eigenen Abläufe. Die [Prüfung](street-qa.md#fußaufsatz-in-der-3d-demo) trennt die Geometrie der Schuhe vom visuellen Eindruck und der Geräteleistung.

## Zielwahl nach einem Vergleich

„Nochmal“ setzte beim Solo mit Vergleich die gewählte Zeit zurück. Die Taste heißt dort jetzt „Freies Solo“. Nach bestätigter Speicherung stehen bei zwei unterschiedlichen Zeiten das bisherige Ziel und die neu gemessene Zeit für die nächste Vorbereitung zur Wahl. Bei gleicher Zeit bleibt eine einzige Übernahme. Der Vergleich gehört zur aktiven Sitzung. Die Wahl löst keine Ortung oder erneute Speicherung aus. Ob mehr Läufer wiederkommen, ist offen.

Der Ghost behält am Horizont seine blaue Kontur. An Waden und Schuhen wird der Rand zur Bahn hin heller. Die [Prüfung](street-qa.md#zielwahl-nach-einem-vergleich) vergleicht die gleichen beiden Positionen im 100-m-Lauf und den Hintergrundwechsel während eines zweiten 50-m-Laufs.

## Gegenlicht und Zeitkarte

Im simulierten 100-m-Sprint waren die hellen Ränder des Ghosts vor den Wolken kaum zu erkennen. Der aktive Stadion-Shader färbt den Rand in Kobaltblau und behält den hellen Cyan-Ton innen. Er nutzt die vorhandene Blickrichtung pro Fläche ohne einen weiteren Zeichendurchgang. Die [Bildprüfung](street-qa.md#gegenlicht-und-zeitkarte) umfasst die Verfolgung und den Zieleinlauf. Eine Aussage zur iPhone-Leistung ist daraus nicht möglich.

Im Querformat sitzt „Zeit übernehmen“ direkt unter der zugehörigen Trainingszeit. Karte und Taste teilen sich eine Spalte. Die Distanzfilter bleiben links. Auf [59896efd](https://github.com/Tokioace/Runnit/actions/runs/51974718554/job/160697443054) war die Zeit bei 50, 60 und 100 m bereits korrekt, die Zuordnung im Querformat war noch schwächer. Die Aktion bleibt auf die bestätigte Einzelzeit begrenzt.

## Einzelne Zeit im Distanzfilter

Die Bestzeit auf Home öffnet den Verlauf für diese Distanz. Bei genau einem geladenen Training mit gesichertem Unterbrechungsstatus führt „Zeit übernehmen“ direkt in die Solo-Auswahl. Die Ergebniskarte öffnet weiter die Details. Wird ein anderer Lauf geladen, wechselt auch das Bedienelement für die Übernahme. Das Konto und die Zeit bleiben außerhalb der URL. Die [Bedienprobe](street-qa.md#einzelne-zeit-im-distanzfilter) prüft andere Distanzen im selben Konto und einen fehlenden Unterbrechungsstatus. Eine höhere Wiederkehr ist nicht belegt.

Im 100-m-Lauf war in der Seitenansicht direkt hinter dem weißen Zielstrich noch eine helle Bodenmarkierung sichtbar. Die wiederkehrenden Markierungen enden jetzt vor der Linie. Die 3D-Ansicht hat eine eigene Kamera und eine eigene Ziellinie.

## Von der Stadion-Demo zum Solo

Im [Browserlauf auf 2cb15d47](https://github.com/Tokioace/Runnit/actions/runs/51968574744/job/160677968123) erschien beim Wechsel von 60 auf 100 m noch der alte Anmeldelink. Nach dem sichtbaren Wechsel des Distanzschalters müssen Tastenauswahl und Ziel übereinstimmen. Lokal erreichte eine simulierte Anmeldung über alle drei Distanzen die jeweilige Sprintvorbereitung ohne GPS-Abfrage. Für „Zum Solo“ steht bei vergrößerter Schrift etwas mehr Platz zur Verfügung.

Das X der Gastdemo führt zu Home. Auch nach einer vorherigen 1v1-Auswahl bleibt es beim Solo. Die Anmeldung ist eine eigene Entscheidung. Simulation und echte Laufzeiten bleiben getrennt. Die Auswahl überlebt eine erneute Vorschau und eine Änderung der Distanz im Solo-Menü. Die [Bedienprobe](street-qa.md#von-der-stadion-demo-zum-solo) prüft den Anmeldeweg bis zur Übergabe des Ziels.

In der Seitenansicht folgen Bodenmarkierungen und Ziellinie der simulierten Strecke. Die Ziellinie berücksichtigt den verkürzt dargestellten Abstand. Bei reduzierter Bewegung stehen die Markierungen still bzw. entfallen. Der Schuhschatten folgt den Stützphasen der beiden vorberechneten Modelle. Die separate 3D-Kamera behält die eigenen Schatten. Der lokale Vergleich umfasste für Zak und Zoe je 96 Phasen. Der Browser prüfte die beiden festen Posen auf vier Bildschirmgrößen. Echte Bildzeiten und Wiederkehr sind offen.

## Einstieg bei langsamer Verbindung

Der Solo-Einstieg bleibt bedienbar, während das Konto die Sprintzeiten lädt. Das Rivalenporträt ist von Anfang an sichtbar. Wenn die Zeit zwischen Drücken und Loslassen eintrifft, bleibt ein auf „Freies Solo“ begonnener Tipp ein freier Lauf. Erst die ausdrückliche Wahl von „Vergleichen“ übernimmt die gemerkte Zeit. Die [Bedienprobe](street-qa.md#einstieg-bei-langsamer-verbindung) prüft den Wechsel mit einer verzögerten Antwort.

Auch ein Wechsel zwischen zwei verschiedenen Vergleichszeiten während des Tippens führt ins freie Solo. Beim [60-m-Replay von b21d99bc](https://github.com/Tokioace/Runnit/actions/runs/51951805770/artifacts/17913742002) waren die Geschwindigkeiten auf 320 Pixeln sehr klein und der Fokusrahmen berührte die Nachbartasten. Die Geschwindigkeiten nutzen jetzt die Breite der jeweiligen Beschriftung. Der Fokusrahmen liegt innerhalb des Zeitreglers. [Sichtprüfung](street-qa.md#lesbarkeit-der-geschwindigkeiten).

## Zeitstempel privater Strecken

`save_private_course` überlässt den Erstellungszeitpunkt der Datenbank. Deshalb verlangt `runnit/street-v8` für `private_courses.created_at` zusätzlich eine reguläre Spalte mit `NOT NULL DEFAULT clock_timestamp()`. Die [vier Gegenproben](street-qa.md#zeitstempel-privater-strecken) laufen ausschließlich in der isolierten Datenbank. Lokal bestanden 573 ausgewählte Tests, 27 Prüfungen des SQL-Generators, TypeScript und beide Builds.

Die [isolierte Datenbankprobe von b21d99bc](https://github.com/Tokioace/Runnit/actions/runs/51951805787/job/160625160146) prüfte 16 Street-Aufrufe mit einem neuen privaten Testprofil und 13 unveränderte Relationen nach dem Zurückrollen. Auf RUNNIT-BETA ergab die lesende Katalogabfrage am 26.12.2026 um 13:09 UTC weiterhin 0 von 16 erwarteten Signaturen. Auch die private Streckentabelle und die drei Funktionen zur Bestätigung von Sprint, Street und Replay fehlten. Die Serverinstallation bleibt offen.

## Folgelauf auf eigener Strecke

Die [Aufnahmen von b21d99bc](https://github.com/Tokioace/Runnit/actions/runs/51951805770/artifacts/17914381772) zeigten die Ghost-Zeit auf 390 Pixeln allein in einer zweiten Zeile und auf 320 Pixeln eine dunkle Skizze vor dem Oberkörper des Läufers. Die Zeit steht jetzt neben der kürzeren Beschriftung, die Skizze auf kleinen Geräten links unter der Distanz.

„Ghost fordern“ bereitet einen Vergleich mit der in dieser Sitzung gemerkten Bestzeit derselben Streckenversion vor. Die Zielzeit steht direkt auf der Taste. „Ohne Ghost“ öffnet das freie Training. Beide Wege verlangen eine neue Sicherheitsbestätigung. Das Merken der Spur bleibt freiwillig.

Ist nur die Speicherfunktion eindeutig nicht verfügbar, bleiben Name und gewählter Weg im Editor. Der Nutzer kann die Strecke bewusst bis zum Neustart oder Abmelden behalten. Bei ungewisser Serverantwort bleibt der bestehende Abgleich mit der eigenen Version erhalten. Lokal bestanden TypeScript, 511 ausgewählte Tests und beide Builds. Die [Bedienprobe](street-qa.md#folgelauf-auf-eigener-strecke) verwendet synthetische Antworten. Die Anbindung an die Beta und die Wirkung auf spätere Läufe sind separat zu prüfen.

## Solo-Vergleich nach dem Ziel

Die [Aufnahmen nach der Umstellung](https://github.com/Tokioace/Runnit/actions/runs/51944734986/artifacts/17910878363) zeigen die Aktion vor dem Replay auf 320 und 390 Pixeln. Das erste 50-m-Solo zeigte oben 7,16 s, als nächste Vorgabe aber 7,159 s. Für bestätigte Solo-Läufe verwenden deshalb Zielkopf, Zeitkarte und Replay auch ohne vorherige Vergleichszeit die nötigen Nachkommastellen. Die Genauigkeit der GPS-Messung bleibt unverändert. Bei größerer Schrift bekommen die fünf Zwischenzeiten im eingebetteten Replay mehr Platz. Im Vollbild bleibt die vorhandene Anordnung erhalten.

Auf den [ersten Bildern des Ergebnisses](https://github.com/Tokioace/Runnit/actions/runs/51942373093/artifacts/17910118098) stand der nächste Vergleich unter dem Replay. Bei 390 × 844 war die Aktion erst nach dem Scrollen sichtbar. „Nächstes Solo“ mit „Zeit übernehmen“ steht jetzt direkt nach der Bestätigung. Profil und Karte teilen sich die letzte Zeile. Beim erneuten Speichern nach einer eindeutigen Ablehnung bleibt die Fläche für den Beleg reserviert. Bei unklarer Antwort bleibt es bei der Prüfung der vorhandenen Messung.

Nach der Bestätigung eines eigenen, ununterbrochenen Solo- oder Ghost-Trainings lässt sich dessen Zeit für einen Solo-Vergleich wählen. Der Weg führt über das Rennmenü. Die Zeit bleibt in der laufenden Sitzung und steht weder in der Adresse noch im Navigationsverlauf. Eine reine Zeit erzeugt keine zweite Bahn. Der Countdown und die Laufansicht trennen den Vergleich von der laufenden Uhr. „Nochmal“ bleibt ein Neustart ohne übernommene Solo-Zeit.

Bei einem lokalen Ghost steht die Zeit jetzt neben der Herkunft. Der bisherige Umbruch erschwerte bei 320 Pixeln den Vergleich von 8,123 und 8,124 s. Lokal bestanden 326 gezielte Tests, TypeScript und beide Builds. Die [Bedienprobe](street-qa.md#solo-vergleich-nach-dem-ziel) verwendet synthetische Daten. Die Wirkung auf spätere Besuche muss mit freiwilligen Nutzern geprüft werden.

## Kompaktes Replay mit Abschnittsgewinn

Die [Aufnahmen von 4fc24733](https://github.com/Tokioace/Runnit/actions/runs/51934492825/artifacts/17907247793) zeigen beim 60-m-Test auf 320 und 390 Pixeln einen gewonnenen ersten Abschnitt trotz Niederlage. Bei der Sichtprüfung fielen ein einzelner Schatten in der Bahnmitte und das unklare Ziel der Doppelpfeile auf. Das kompakte Replay verwendet jetzt bei zwei Bahnen für die 3D-Modelle die Projektion von Körper und Schuhen aus dem Vollbild. Die vorberechneten Posen behalten ihren einfachen Schatten. „Hinspringen“ weist auf die Aktion hin. Am pausierten Abschnittsanfang erscheint eine Markierung. Lokal bestanden TypeScript, beide Builds und 311 ausgewählte Tests. Die Wirkung auf dem Gerät ist offen.

Im [Ergebnis von e282db9a](https://github.com/Tokioace/Runnit/actions/runs/51931261524/artifacts/17906445372) teilten sich die beiden Läufer 141 Pixel Höhe. Im Hochformat erhalten sie jetzt je 84 bis 99 Pixel. Die kleinen Modelle verwenden weiterhin je 192 × 192 Bildpunkte. Beide Bahnen haben dieselbe Höhe und denselben horizontalen Bezug für Läufer und Ziellinie.

Ein Läufer kann ein Duell verlieren und im ersten Abschnitt schneller gewesen sein. Unter der Wiedergabe führt ein Knopf zum Anfang des Abschnitts mit dem größten eigenen Zeitgewinn. Grundlage sind die vier Paare angezeigter Teilzeiten. Bei Lücken, fehlendem Gewinn oder mehreren gleich hohen Gewinnen entfällt die Auswahl. Die Zeiten sind interpoliert. Wertung und Speicherung bleiben unverändert. Lokal bestanden 38 Replay-Tests, TypeScript und beide Builds. [Browser- und Geräteprüfung](street-qa.md#kompaktes-replay-mit-abschnittsgewinn) sowie die Wirkung auf Folgeläufe getrennt prüfen.

## Sprintvorbereitung

Das Rennmenü nennt die benötigte Gesamtlänge. Vor der Sensorfreigabe trennt eine Ziellinie die Sprintdistanz vom Auslauf. Die Anzeige und die Laufbahnsuche verwenden denselben Mindestwert von 20 m. Ob vor Ort mehr Platz zum Bremsen nötig ist, muss der Läufer selbst prüfen.

Die Hinweise von Zak und Zoe richten sich nach dem ausgewählten Modus und der tatsächlich verfügbaren Aufzeichnung. Bei Solo und vorhandenem Ghost geht es zuerst um die Strecke. Das Menü fordert keine Standortfreigabe an. Beim Speichern bleiben die private Zeit im Konto und der beste Ghost auf dem Gerät getrennt. Ohne 60-m-Freigabe gilt weiterhin die ausdrückliche lokale Wahl.

Der Hinweis belegt im Menü den Platz des Logos. Die Kopfzeile kann bei größerer Schrift mitwachsen. In den [Browseraufnahmen zu 88f3dbc0](https://github.com/Tokioace/Runnit/actions/runs/51920568947/artifacts/17900849070) stimmen die grünen und blauen Testoutfits mit dem beidseitig freigegebenen 60-m-Replay überein. Bei 5,250 s liegen aus beiden Perspektiven 5,6 m zwischen den Läufern. Der Test verwendet synthetische Spuren.

Bei 568 × 320 mit vergrößerter Schrift verdeckte die Navigation im [ersten Querbild mit Coach](https://github.com/Tokioace/Runnit/actions/runs/51925086871/artifacts/17903442940) fast die gesamte Vorbereitung. Bei gespeichertem Ghost rücken Reaktionstest und Vorschau auf kurzen Querbildschirmen unter die Distanzwahl. Die freie Bahnlänge steht neben ihnen. Der [Test](street-qa.md#sprintvorbereitung) prüft auch die Bedienflächen und den Umbruch der Ghost-Bezeichnung.

Auf den [kleinen und breiten Querbildern bei 11b5dfd1](https://github.com/Tokioace/Runnit/actions/runs/51928557607/artifacts/17904694888) bleiben die Vorbereitung und die Distanzwahl vollständig sichtbar. Das Blitzsymbol hatte im Querformat noch 15 statt 16 Pixel Breite. Die Größenprüfung gilt nun auch für die große Schrift. Beim Wechsel ins Querformat während des Ladens muss das längere „Abbrechen“ neben der lokalen Zeit Platz finden.

## Folgelauf auf Home

Home und „Meine Läufe“ fragen die 13 auf beiden Serverständen vorhandenen Trainingsfelder direkt ab. In der [simulierten Kontositzung](../tests/runnerHistoryScope.test.mjs) reicht dafür eine Trainingsabfrage. Die Ansicht mit Beschleunigung benötigt zwei, wenn das optionale Feld fehlt. Beide Wege liefern dieselben Zeiten und Unterbrechungsmerkmale. Ladezeiten auf iPhones sind offen.

An einem neuen Lauftag kann „Vergleichen“ die letzte gespeicherte Trainingszeit der gewählten Distanz ins Rennmenü übernehmen. Die karierte Fahne zeigt die Zeit, das X entfernt sie für den nächsten Start. Bestzeit, lokaler Ghost und 1v1-Wertung bleiben getrennt. Das Angebot nutzt ausschließlich den bereits geladenen Kontoverlauf. Es entfällt bei einem heutigen Versuch auf einer aktiven Sprintdistanz, auch bei gespeichertem Abbruch oder offener Duellwertung. Ungespeicherte Läufe sind in dieser Ansicht unbekannt. Die tatsächliche Wiederkehr ist noch nicht gemessen.

## Solo-Vergleich aus dem Verlauf

„Nochmal“ übernimmt die Zeit des gewählten, ohne Unterbrechung gespeicherten Trainings für einen Solo-Versuch derselben Distanz. Die Zielflagge trägt die Zeit über der Chromzahl. Ein vorhandener Ghost bleibt separat abrufbar. Die [Auswahl](../src/hooks/useSoloComparison.ts) gilt nur für den direkten Weg in der laufenden Anmeldung. Die Navigation enthält weder Lauf-ID noch Zeit.

Im Ziel zeigt der [GPS-Vergleich](../src/components/race/AccountSprintFinish.tsx) den Abstand zur gewählten Zeit nach bestätigtem Speichern. Wer die Speicherung ausschaltet, erhält den lokalen Vergleich bei vollständiger Spur. Ein abgebrochener Versuch, ein unklarer Schreibstatus oder ein Distanzwechsel erzeugen keinen Vergleich. Die Messwerte ändern weder Wertung noch Pokaltage. Tausendstel unterscheiden gespeicherte Werte und sagen nichts über die Genauigkeit des GPS aus.

Die [Qualitätsprüfung bei 83b19219](https://github.com/Tokioace/Runnit/actions/runs/51902426245/job/160468750244) bestand alle 3167 Tests. Die [synthetischen Ansichten](https://github.com/Tokioace/Runnit/actions/runs/51902426281/artifacts/17894424875) zeigten die 100-m-Zeit von 15,001 s bei 320 und 390 Pixeln neben dem Titel. In der Startansicht fehlte die visuelle Gewichtung der Vergleichszeit. Die letzten Messungen zeigten 14.73s für 14,727 s.

Die gewählte Zeit steht jetzt größer in Lime neben der Beschriftung. Letzte Messungen und wiedergefundene Speicherbelege verwenden dasselbe Format wie der Verlauf. Auf den [Aufnahmen bei 7a7a45b4](https://github.com/Tokioace/Runnit/actions/runs/51905154304/artifacts/17896311331) blieb die 50-m-Zeit bei 320 Pixeln mit 125 % Schrift lesbar. Im Querformat waren 14,727 und 14,726 s in der Liste unterscheidbar. Die [Qualitätsprüfung](https://github.com/Tokioace/Runnit/actions/runs/51905154325/job/160477440981) bestand 3168 Tests.

Beim Wechsel auf Ghost rundete die Startansicht den gespeicherten Wert noch auf 8,12 s. Die feste Zeit des Ghosts verwendet jetzt auch nach dem Wechsel, im Countdown, neben der laufenden Uhr und im lokalen Einzelreplay die gespeicherten Stellen. Die laufende Uhr, der GPS-Abstand und die Wettkampfwertung bleiben unverändert. TypeScript, 197 gezielte Tests und beide Vite-Builds im Arbeitsspeicher bestanden lokal. [Bild- und Geräteprüfung](street-qa.md#solo-vergleich-aus-dem-verlauf), echte Wiederkehr und sportlicher Fortschritt sind gesondert zu belegen.

## 100-m-Zeitlupe im Querformat

Die Aufnahme bei 11,350 s zeigte seitlich laufende Figuren auf einem nach hinten fluchtenden Weg. In der [neuen Seitenansicht](street-qa.md#100-m-zeitlupe-im-querformat) haben beide Formate waagerechte Bahnen, Kontaktschatten und farblich zugeordnete Beschriftungen. Für 200 gegen 420 ms liegt die untere Figur sichtbar vorn. Die Position folgt auch bei reduzierter Bewegung dem simulierten Abstand. Die Kamera mit aktivem 3D-Modell bleibt separat.

Die vier WebP-Dateien für die zwei Ruheposen pro Teamlook sind jeweils rund 34 bis 37 kB groß. Für Zak wurde die fehlende Datei im lokalen Browser nachgestellt. Beide Bahnen verwendeten die vorhandene Bildserie. Mit eigener Kleidung bleibt die Prüfung auf das genaue Outfit erhalten. Beim erneuten Sieg nach einer Niederlage zeigt die App den Abstand zur Sitzungsbestzeit, sofern die neue Reaktion langsamer war. Die drei Kronen zählen verschiedene besiegte Ghosts. Die lokalen Browserläufe mit und ohne reduzierte Bewegung nutzten simulierte Reaktionszeiten. Die Geräteabnahme und echte Wiederkehr sind offen.

## Privater Termin auf kleinen Bildschirmen

Der [Browserlauf für 5792fc41](https://github.com/Tokioace/Runnit/actions/runs/51871795651/job/160370497759) meldete bei 320 × 568 nur 5,34 Pixel zwischen der letzten Taste und der Navigation. Mit zweizeiligem Datum war der Wert lokal reproduzierbar. Weniger Innenabstand in den beiden Infozeilen lässt 17,34 Pixel frei. Die Tasten bleiben mindestens 44 Pixel hoch. Die [Probe](street-qa.md#check-in-mit-zweizeiligem-datum) deckt beide Zustände und das abgelehnte Einchecken ab.

## Stadion-Demo und Monatspokal

Der [Gastweg](street-qa.md#vom-demo-ziel-zum-ghost) verbindet das Demo-Ziel mit dem Reaktionsduell. In den früheren Aufnahmen bei 320 und 390 Pixeln stand das Sekundenzeichen allein in der nächsten Zeile. Jetzt trägt das Zielband die gewählte Distanz, die Vergleichstafel zeigt die simulierten Zeiten. Beim Reaktionstest wird nur auf Grün getippt. Der Lauf bleibt simuliert. Die Stummschaltung der Vorschau und die Distanz bleiben beim Wechsel erhalten. Der lokale Browsertest erreichte das Ziel und die Rückkehr über 50, 60 und 100 m.

„Meine Läufe“ führt vom Pokal in den nach Distanz gefilterten Kontoverlauf. In der Browserprobe blieb der letzte 50-m-Lauf nach acht neueren 100-m-Zeiten erreichbar. „Nochmal“ führte zur Solo-Auswahl über 50 m. Die isolierte Datenbankprobe prüft die gemeinsame Ansicht von bestätigten Trainings und Duellen nach dem Widerruf der Replay-Freigaben. Der Nachweis für echte Geräte und RUNNIT-BETA steht aus.

Bei reduzierter Bewegung zeigt die Demo im Hochformat zwei getrennte Bahnen vor der Stadionkulisse. Die [Bildkontrolle](street-qa.md#stadion-und-profilbilder) vergleicht bei beiden Testkonten das gespeicherte Bild mit der verkleinerten Profilansicht. Die Aufnahmen zur ersten Überarbeitung von Einstieg, Ziel und Pokal stammen aus [d178b310](https://github.com/Tokioace/Runnit/actions/runs/51866081813).

Gäste können über Home eine [Stadion-Demo](street-qa.md#stadion-demo-und-monatspokal) in der gewählten Distanz öffnen. Im Konto markieren Zielflaggen eigene Bestzeiten. Der private Monatspokal zählt pro Distanz bis zu drei verschiedene lokale Lauftage aus dem geladenen Verlauf. Wiederholungen am selben Tag ändern nur die mögliche Bestzeit. Der Pokal vergibt keine XP und ändert keine Rangliste. Die Darstellung auf echten Geräten und die langfristige Nutzung sind noch offen.

Der [Zieleinlauf](street-qa.md#monatspokal-nach-dem-solo-ziel) führt nach bestätigter privater Solo-Speicherung direkt zum Monatspokal in Runner DNA. Die Bestätigung zeigt einen Haken. Ein zusätzlicher Lauftag wird dort nicht vorweggenommen. Bei fehlender WebGL2-API lädt die Porträtansicht für einen eigenen Look ohne Bild kein 3D-Modell. Ein zeitlicher Vorteil auf dem iPhone wurde noch nicht gemessen.

## Neues Konto nach der Wiederherstellung

Die [isolierte Übernahme von 951](street-qa.md#neues-konto-nach-der-wiederherstellung) prüft jetzt auch ein neues Konto nach dem Neustart. Dazu gehören die Profilanlage, getrennte private Daten und das erwartete Verhalten aller 16 Street-Aufrufe bei einem Konto ohne Kontakte. Auf RUNNIT-BETA erfüllte der alte Stand am 25. Dezember alle 18 Katalogprüfungen. Keine der 16 neuen Signaturen war installiert. Die private Wiederherstellungsprobe, die Umstellung und die Prüfung durch die App stehen aus.

## Duellabbruch bei Netzverlust

Nach einer Unterbrechung oder einem Abruffehler bleibt der Abbruch gesperrt, bis der Server ein laufendes Duell mit höchstens einer Zielzeit bestätigt. Direkt vor dem Senden prüft die App nochmals, ob der Tastendruck nach der Anmeldung noch gilt. Bei wiederholten Abruffehlern kann ein gesicherter Versuch auf der Karte weiter geprüft werden. Der [Gerätetest](street-qa.md#duellabbruch-bei-netzverlust) steht aus.

## Zielzeit nach dem App-Wechsel

Wenn nach dem Absenden die Bestätigung fehlt, gilt eine leere Ergebnisliste nur bis zum nächsten App-Wechsel. Die App beendet ausstehende Leseanfragen, behält die lokale Zielzeit und prüft nach der Rückkehr erneut das Duell und die Ergebnisse. Bereits bestätigte Zeiten bleiben bei späteren widersprüchlichen Antworten erhalten. Die [Abnahme auf zwei iPhones](street-qa.md#zielzeit-nach-dem-app-wechsel) steht aus.

## Kontaktsperre und private Termine

Die öffentlichen Schnittstellen können auch nach einem teilweisen Zurücksetzen des Servers noch vorhanden sein. Die [Uploadprüfung](../db/release-candidates/street_contract_preflight.sql) prüft deshalb zusätzlich die fünf privaten Trigger für Direktnachrichten, Terminlöschung, Check-in, Crew-Austritt und die Aktualisierung der Mitgliederliste. Auch die Zugriffsrechte der sechs zugehörigen Tabellen zählen. Die Kennung `runnit/street-v7` ersetzt die bisherige Serverantwort. App-Identität und Buildnummer bleiben unverändert.

Die [isolierten Tests](street-qa.md#kontaktsperre-vor-dem-upload) ändern ausschließlich synthetische Datenbanken. Die Prüfung mit zwei angemeldeten Teilnehmern auf dem freigegebenen System steht aus.

## Sprint und Duell beim App-Wechsel

Die [Unterbrechung beim Streckentraining](https://github.com/Tokioace/Runnit/commit/afc1b1029c3b8590d1fd816fd95a48e7a0fb629a) und die Sprintmessung verwenden dieselben Signale von iOS und WebKit. Bei einer App-Pause verwirft der Solo- oder Ghost-Lauf die Startvorbereitung und stoppt eine laufende Messung. Im Duell bleibt die gemeinsame Uhr maßgeblich. Eine Pause trennt die GPS- und Bewegungsdaten vor und nach dem Wechsel. Eine einzelne Rückkehrmeldung schützt auch dann vor falscher Kontinuität, wenn die App keine Pause gemeldet hat.

Die [Prüfung auf zwei iPhones](street-qa.md#sprint-und-duell-beim-app-wechsel) bleibt offen. Simulierte Ereignisse prüfen die Verarbeitung in der App. Die Reihenfolge echter iOS-Ereignisse und die Messgenauigkeit auf der Strecke sind damit noch nicht belegt.

## GPS-Unterbrechung und bereits erreichte Zielzeit

Nach dem [Replay-Schutz](https://github.com/Tokioace/Runnit/commit/8a9ab8aa04a8ee3da57460dda76345348c19ac9c) berücksichtigt auch das [Streckentraining](street-qa.md#streckentraining-nach-dem-app-wechsel) den App-Wechsel unabhängig von der Sichtbarkeit der Seite. Das Streckenverzeichnis verwirft den Standort. Wer bei A wartet oder schon läuft, muss nach der Rückkehr neu starten. Ist das Ziel schon erreicht, bleibt die Zeit im Arbeitsspeicher. Bei privaten und geteilten Strecken erscheint sie erst nach einer erneuten Prüfung derselben Streckenversion. Die Freigabe für Community-Strecken im echten Betrieb, die tatsächliche GPS-Unterbrechung und die Abnahme auf zwei Geräten bleiben offen.

## Replay und Revanche nach der Rückkehr

Auf den [Sichtschutz im iOS-Fenster](https://github.com/Tokioace/Runnit/commit/4249d88b6220809405204761370e058cd10ba79d) folgt die [Prüfung der App-Rückkehr](street-qa.md#freigabe-nach-der-rückkehr). Das Replay reagiert jetzt auch auf die Szenenereignisse von Capacitor. Die Gegenspur und der fremde Look benötigen eine frische Bestätigung. Die eigene Wiedergabe bleibt pausiert. Kontaktabfrage, Revanche, Termine und Posteingang berücksichtigen die Pause auch bei sichtbarer Seite. Die Reihenfolge der iOS-Ereignisse, der erste sichtbare Frame und der Widerruf zwischen zwei echten Geräten bleiben zu prüfen.

## Privatsphäre beim Wechsel zwischen Apps

Der Stand [01107a82](https://github.com/Tokioace/Runnit/commit/01107a828d067b374ead73ddb065f5e8e46ba6f1) bestand die [isolierte Prüfung über 50, 60 und 100 m](https://github.com/Tokioace/Runnit/actions/runs/51795203987/job/160125506226). Für den Wechsel aus dem Replay gibt es jetzt einen [Sichtschutz im iOS-Fenster](street-qa.md#sichtschutz-beim-app-wechsel). Er deckt auch Profil und private Karte ab, während die Szene inaktiv ist. Die Webansicht verwaltet die Freigabe beider Laufspuren weiterhin separat. Die tatsächliche Systemvorschau und die Rückkehr aus Dialogen bleiben am Gerät zu prüfen.

## 1v1 über alle drei Sprintdistanzen

Die [isolierte Prüfung](street-qa.md#drei-distanzen-nach-dem-widerruf) verbindet die 50- und 100-m-Zieleinläufe aus dem Mischbetrieb der beiden App-Stände mit dem 60-m-Fotofinish. Beide Testkonten öffnen die Replays mit getrennter Zustimmung zum Profil-Look und lesen nach dem Widerruf die Ergebnisse, Siege und Bestzeiten erneut. Die Fortschrittsdaten im Replay sind simuliert. Die Prüfung umfasst weder Live-Konten noch eine Messung im Freien.

## TestFlight vor der Signierung

Die [Bestandsprüfung](ios-native-preview.md#bestand-vor-dem-upload) ist bereits vor dem ersten Upload von 1.1 möglich. Der Betreiber kann den iOS-Bestand am iPhone nachsehen oder zwei rein lesende Abfragen auswerten. Vor dem Nummernvergleich bleiben auch interne und abgelaufene Builds berücksichtigt. Die [Tests](street-qa.md#bestand-vor-dem-signieren) verwenden simulierte Antworten. Der tatsächliche Apple-Bestand, die Signierung und der externe Zugang bleiben offen.

## Check-in auf kleinen Displays

Auf der [Aufnahme vor der Anpassung](https://github.com/Tokioace/Runnit/actions/runs/51785639908/artifacts/17849325185) lag bei 320 × 568 Pixeln der Rückweg zum Termin unterhalb der sichtbaren Fläche. Die kompakte Ansicht nutzt jetzt weniger Platz für Überschrift und Abstände. Die [Bedienprüfung](street-qa.md#check-in-auf-kleinen-displays) unterscheidet den ersten Check-in von der Rückkehr nach einer Ablehnung.

## Revanche bis zum Countdown

Der Ergebnisbildschirm wartet wie der Terminplaner auf die Anmeldeprüfung, bevor er den früheren Gegner als Kontakt nachlädt. Eine zwischenzeitliche Sperre entfernt die Möglichkeit zur Revanche. Das Ergebnis selbst bleibt unabhängig von der Kontaktabfrage sichtbar.

Die [isolierte Prüfung](street-qa.md#revanche-bis-zum-countdown) verwendet beide App-Zugriffe auf den Check-in und simuliert einen leeren Gerätespeicher. Sie verbindet eine zweite ausdrückliche Einladung über 60 m mit der Wiederaufnahme der gemeinsamen Lobby, beiden Bereitschaftsmeldungen und einem Abbruch im Countdown. Die Geräteprüfung und die Umstellung des echten Servers stehen aus.

## Revanche mit Termin

Beim Wiederöffnen einer privaten Ansicht warten Kalender und Check-in auf die Anmeldeprüfung. Das gilt auch, wenn die Ansicht erst während der Prüfung erscheint. Offene Bestätigungen verfallen beim Verlassen.

Die [Prüfung der Revanche](street-qa.md#revanche-mit-termin) verknüpft das 60-m-Duell mit einer Einladung, zwei Kalendern und der Absage nach einem Check-in. Für den Nachweis auf echten Geräten fehlen die Tests mit zwei iPhones am vorgesehenen Server.

## Posteingang nach einem Duell

Home und Kontakte verwerfen die Meldungszahlen bei Netzverlust. Bei der Rückkehr aus einer zwischengespeicherten Ansicht wartet die Abfrage auf die Anmeldeprüfung. Eine Meldungszahl gehört zur aktuell geladenen Kontaktliste.

Die [isolierte Probe](street-qa.md#posteingang-nach-einem-duell) verbindet das abgeschlossene 60-m-Duell mit einer Kontaktanfrage, einer Nachricht mit verlorener Antwort, dem Lesestand und einer Sperre. Nur die beiden Testkonten verwenden das kurzzeitig aktivierte Meldeverfahren. Im echten Betrieb bleiben die Voraussetzungen für Moderation, regelmäßige Löschung und zwei angemeldete Geräte gesondert zu prüfen.

## Duellergebnisse vor dem Upload

Die App benötigt beim Zieleinlauf und im Verlauf die Funktion `get_duel_results(uuid)`. Die [Serverprüfung](street-qa.md#duellergebnisse-vor-dem-upload) erkennt auch geänderte Rechte und eine ausgetauschte Implementierung. Die Bestätigung gilt nur für die geprüfte Definition. Eine richtige Anzeige auf zwei iPhones steht weiterhin aus.

Am 25.12. um 10:47 UTC erfüllte RUNNIT-BETA die 18 geprüften Voraussetzungen des bisherigen Servers. Die Ergebnisfunktion entsprach dem erwarteten Stand. Alle 16 geprüften Street-Signaturen und die drei Serverbestätigungen fehlten. Es wurden nur Metadaten gelesen.

## Rückkehr zu Verlauf und Duell

Beim [Öffnen der zwischengespeicherten Ansicht](street-qa.md#rückkehr-zum-ausgewählten-lauf) wartet die Aktualisierung auf die Anmeldeprüfung. Eine frühe Netz- oder Fokusmeldung startete zuvor bereits zwei Verlaufsabfragen. Die regelmäßige Duell- und Ergebnisabfrage wartet jetzt ebenfalls. 164 lokale Tests und TypeScript bestanden. Echte Unterbrechungen auf iOS bleiben offen.

## Zuordnung der Duellzeiten

Der Vergleich vor der Umstellung [prüft die Teilnehmer](street-qa.md#ergebnisse-den-teilnehmern-zuordnen) zusätzlich zu den einzelnen Verweisen auf Konto und Duell. Er verlangt, dass die Datenbank doppelte Zeiten pro Teilnehmer und Duell verhindert. 56 lokale Prüfungen der Werkzeuge und 20 Zuordnungskombinationen im Speicher bestanden. Der reine Katalogabgleich auf RUNNIT-BETA bestätigte die Eindeutigkeit. Sicherung, Wiederherstellung und Abgleich echter Konten stehen aus.

## Rückkehr zur Streckenbestzeit

Die Taste „Replay der Bestzeit“ benennt den gespeicherten Lauf. [Regler und Streckenmarken](street-qa.md#rückkehr-zur-streckenbestzeit) nutzen beim Sprung auf denselben Zeitpunkt dieselbe Distanz. Die Anzeige unterscheidet den letzten Messpunkt vom gerundeten Wert kurz davor. Der Verlauf und die Vergleichszeiten bleiben unverändert. TypeScript und 211 lokale Tests bestanden. App-Wechsel auf dem iPhone, VoiceOver und die GPS-Messung im Freien sind offen.

## Replay im Hochformat

Die [Zeitlupentasten und Abschnittszeiten](street-qa.md#replay-im-hochformat) sind im großen Sprint-Replay auf kleinen Bildschirmen größer. Der Prüflauf vergleicht den pausierten Zeitpunkt und die Lage des Reglers bei fünf Geschwindigkeiten. 173 lokale Replay-Tests bestanden. Die Abnahme auf einem iPhone steht aus.

## Kontobindung der Sitzung

Der [private Vergleich](fresh-database-rehearsal.md#account-links-after-restore) gleicht bei der Sitzungserneuerung auch das Konto ab. Zwei gültige Verweise können verschiedenen Personen gehören. Die [Probe](street-qa.md#kontobindung-der-sitzung) verwendet zwei künstliche Konten. Bei RUNNIT-BETA wurden dafür nur Spaltentypen und die Zulässigkeit leerer Felder geprüft. Der echte Kontenerhalt bleibt offen.

## Aktive Builds beim TestFlight-Wechsel

Die beiden Einzelabfragen für 951 und 1.1 erkannten eine dritte aktive Beta im Test nicht. Die [Wechselprüfung](ios-native-preview.md#gemeinsame-testgruppen-während-des-updates) verlangt jetzt vor und nach dem Lesen der Einladungen die vollständige iOS-Liste mit genau diesen beiden aktiven Builds. Die [Abschlussprüfung](ios-native-preview.md#einzige-aktive-externe-ios-beta) verlangt anschließend nur noch den ausgewählten Build von 1.1. Die 25 lokalen Prüfungen verwendeten simulierte Antworten. Apple-Upload, echte Gruppenzuordnung und Installation über 951 bleiben offen.

## GPS-Ausfall vor dem Streckenstart

Bei einem kurzen GPS-Ausfall konnte eine alte Standortabfrage das Training am Startpunkt bis zum Ablauf ihrer Frist von 15,5 Sekunden blockieren. Im lokalen Versuch blieb der zweite Abruf aus. [Das Training](../src/screens/AccountRouteTraining.tsx) gibt jetzt beim Ausfall den nächsten regulären Abruf frei. Nur die zugehörige Antwort darf die Abfrage abschließen. Ein Zeitstempel aus der Zukunft darf die Sperre für Positionen von vor dem Ausfall nicht aufheben. Verweigert das Gerät den Standortzugriff, stoppt derselbe Versuch auch bei verspäteter Meldung.

Die lokale Wiederholung mit simulierten Standortdaten bestätigte den erneuten Abruf, das Ignorieren alter Antworten und den Abbruch bei Signalverlust nach dem Start. [Prüfung im App-Ablauf](street-qa.md#gps-ausfall-vor-dem-streckenstart). Der Praxistest steht aus.

## Kontenerhalt nach der Umstellung

Das Inventar vor der Umstellung berücksichtigte bereits vier weitere Tabellen, die beim späteren Vergleich fehlten. Der [Vergleich](../db/release-candidates/test_sprint_history_rows.sql) umfasst jetzt 13 Tabellen. Er prüft zusätzlich ältere Ghost-Läufe, archivierte persönliche Zeiten, Ranglistenregionen und Löschanfragen. [Zwei simulierte Konten](../db/release-candidates/test_sprint_profile_rows.sql) prüfen die Sichtbarkeit vor und nach der Umstellung. Es wird keine Löschung ausgeführt. Die echte Sicherung und die Abnahme von RUNNIT-BETA bleiben offen.

## Rückkehr zum gespeicherten Duell

Beim Öffnen der Karte konnte die Suche in der Duellliste den Abruf des gespeicherten Rennens um bis zu 15 Sekunden verzögern. Der [neue Test](street-qa.md#rückkehr-zum-gespeicherten-duell) zeigte zuerst diese Reihenfolge. Die reguläre App liest jetzt zuerst den Status der gespeicherten ID mit einem Zeitlimit von drei Sekunden. Bei einer leeren Antwort folgt die Suche samt erneuter Prüfung der ursprünglichen ID. Eine lokal gesicherte Zielzeit hat weiterhin Vorrang.

Der [Browserlauf für 31bb9ec1](https://github.com/Tokioace/Runnit/actions/runs/51728239348/job/159910903682) bestätigte das 60-m-Duell mit zwei simulierten Konten nach dem Neuladen. Die Bereitschaft blieb ohne zweiten Schreibversuch bestehen. Bei gesperrtem Speicher fehlte danach im separaten Realtime-Test eine der beiden erwarteten Listenabfragen. Der lokale Test reproduzierte den Fehler.

Die App zieht die gespeicherte ID nur noch dann vor, wenn sie die Zielzeitspeicher und die passende ID beim Abruf lesen kann. Bei einer Sperre oder einem Uhrkonflikt bleibt die Suche aktiv, während die Übernahme eines anderen Rennens gesperrt bleibt. 255 gezielte Tests aus 42 Dateien und die Typprüfung bestanden. Der echte Neustart mit iOS-Schlüsselbund, Netzwechsel und beiden Geräten bleibt offen.

## Wechsel von der Karte ins Rennmenü

Der Status einer offenen Bereitschaftsanfrage gehörte nur zur geöffneten Karte. Jetzt bleibt er während derselben Anmeldung im Speicher, auch wenn der Gastgeber das Rennmenü besucht. Nach dem Versand darf die alte Karte keinen Start auslösen. Bei der Rückkehr liest die App den aktuellen Status. Vor dem Versand abgebrochene Anfragen lösen keine neue Sperre aus. Bei der Abmeldung verwirft die App den Zustand.

253 gezielte Tests aus 42 Dateien und die Typprüfung bestanden. Die [Testfolge](street-qa.md#wechsel-von-der-karte-ins-rennmenü) enthält zusätzlich die Rückkehr über die App-Navigation. Ein Neustart des iPhones und der reale Netzwechsel stehen aus.

Beim [ersten Browserlauf von 9d4f51ef](https://github.com/Tokioace/Runnit/actions/runs/51717045925/job/159874499978) wartete die Prüfung der leeren Kartenliste bei 844 × 390 auf eine stabile Taste zum Scrollen. Der [zweite Lauf](https://github.com/Tokioace/Runnit/actions/runs/51717045925/job/159886135497) bestand unverändert. Die eigentliche Ursache blieb offen. Der Test scrollt nun nur bei Bedarf und vergleicht das sichtbare Ziel vor und nach der Aufnahme.

## Verlorene Bereitschaftsantwort

Nach einer verlorenen Antwort ließ die Lobby eine neue Eingabe zu, während der Status noch ungeklärt war. Jetzt wartet die reguläre App auf eine neue Abfrage genau dieses Duells. Bei bestätigter Bereitschaft bleibt die Taste gesperrt. Ist die eigene Bereitschaft ausdrücklich noch nicht gespeichert, bietet die App einen neuen Versuch an. Die Steuerung für Abbruch und Rückkehr zur Karte bleibt verfügbar.

Der [Eingabetest](../tests/duelReadyRequestScope.test.mjs) scheiterte zuerst an der fehlenden Sperre. Nach der Korrektur bestanden 251 gezielte Tests aus 42 Dateien und die Typprüfung. Der [Browserablauf](street-qa.md#verlorene-bereitschaftsantwort) führt das gemeinsame 60-m-Duell nach verspäteter Erstellung bis zum Start fort. Die Prüfung mit zwei echten iPhones bleibt offen.

## Beitritt vor der Erstellungsantwort

Bei verzögerter Bestätigung blieb der Erstellen-Dialog über der bereits geöffneten Lobby. Jetzt schließt er, sobald das bestätigte Duell, der Countdown, der Lauf oder das Ergebnis vorliegt. Die Anfrage bleibt bis zu ihrer Antwort gegen doppelten Versand gesperrt.

Der [Dialogtest](street-qa.md#beitritt-vor-der-erstellungsantwort) reproduzierte den Fehler zuerst bei ausstehender Antwort und sichtbarer Lobby. Danach bestanden alle 36 Kombinationen, insgesamt 195 gezielte Tests und die Typprüfung. Der Netzwechsel auf zwei echten iPhones steht aus.

Die [Browserprüfung mit zwei getrennten Konten](https://github.com/Tokioace/Runnit/actions/runs/51711985578/job/159858064495) erreichte in 76aa9507 beide Lobbys über dasselbe simulierte 60-m-Duell. Für den direkten Bildvergleich enthält die Designübersicht zusätzlich beide Rollen bei 320 und 390 Pixel Breite.

## Fehlende Bestätigung nach dem Erstellen

Der Dialog meldete nach einer verlorenen Antwort einen Fehlschlag und bot dieselbe Veröffentlichung erneut an. Jetzt kann der Gastgeber über „Offene Rennen prüfen“ zur Liste wechseln. Die App fragt die eigenen offenen und bereits besetzten Duelle ab. Erst der Serverstatus entscheidet, ob ein Duell angezeigt wird.

Der neue [Dialogtest](street-qa.md#fehlende-bestätigung-nach-dem-erstellen) scheiterte zunächst an der Zeitüberschreitung. Nach der Korrektur bestanden alle 24 Fälle über drei Distanzen, insgesamt 166 gezielte Tests und die Typprüfung. Der Netzwechsel auf zwei echten iPhones bleibt offen.

Die [Aufnahmen aus 06590d7e](https://github.com/Tokioace/Runnit/actions/runs/51706981041/artifacts/17817023309) zeigen nach der Prüfung genau ein eigenes 100-m-Duell mit „Absagen“ neben einem fremden 60-m-Angebot. Auf 320 und 390 Pixel Breite blieb die eigene Aktion erreichbar. Im zweiten [Browserjob](https://github.com/Tokioace/Runnit/actions/runs/51706981041/job/159841662927) brach die Aufnahme des simulierten Crew-Chats nach neun Sekunden ab. Der [erneute Aufnahmeversuch](street-qa.md#bildschirmaufnahme-im-crew-chat) prüft den Zustand vorab und wiederholt keine Nachrichten oder Meldungen.

## Vorübergehend gesperrte Duell-ID

Wenn beide Zielzeitspeicher leer waren, konnte die Karte eine unlesbare Duell-ID wie eine freie Auswahl behandeln. Die Karte hält Beitritt und Erstellung jetzt an, bis die ID wieder lesbar ist. Eine vollständig lesbare Zielzeit kann die App weiterhin anhand ihrer eigenen Duell-ID prüfen.

Vier [Tests](street-qa.md#vorübergehend-gesperrte-duell-id) reproduzierten das Problem vor der Korrektur. Danach bestanden 154 gezielte Tests und die Typprüfung. Der Test eines echten App-Neustarts auf einem iPhone steht aus.

## Zielzeit während des Beitritts

Eine beim Antippen noch nicht sichtbare Zielzeit konnte während der Anmeldeprüfung zurückkehren. Die Karte versuchte dann trotzdem, einem anderen Duell beizutreten. Auch eine verspätete Zusage konnte die neue Lobby vor der ursprünglichen Zeit öffnen. Der Beitritt prüft den Speicher nach der Anmeldung und bei Eintreffen der Antwort erneut. Eine ausstehende Zeit erhält Vorrang. Ein schon gesendeter Beitritt kann auf dem Server wirksam sein. Die App fragt den Status ab und sendet den Beitritt nicht erneut.

Drei [Tests](street-qa.md#zielzeit-während-des-beitritts) schlugen vor der Korrektur fehl. Danach bestanden alle 27 Kombinationen sowie insgesamt 152 gezielte Tests und die Typprüfung. Die Abnahme mit zwei iPhones steht aus.

## Kontoprüfung vor dem Trainingsstart

Auf der Aufnahme aus [397ac1f7](https://github.com/Tokioace/Runnit/commit/397ac1f7bbd8d501ff81def4e4b369fedb59889e) meldete die App „Lauf gestoppt“, obwohl die Prüfung bereits vor der GPS-Suche endete. Sie zeigt nun „Nicht gestartet“, bis der Läufer bei A gestartet ist. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51692018025/job/159792492624) bestätigte beim vorherigen Stand, dass die verspätete Ablehnung den zweiten Start nicht beendete und der Abbruch genau einen Platz freigab.

Eine blockierte Kontoabfrage konnte im Supabase-SDK die nächste Anmeldung oder den nächsten Start aufhalten. Außerdem konnte die Ablehnung eines überholten Zugangs eine neuere Anmeldung löschen. Drei Tests mit dem installierten SDK reproduzierten diese Fehler.

Die App begrenzt das Lesen der Kontoantwort auf zehn Sekunden und prüft bei einer als ungültig gemeldeten Sitzung, ob die Ablehnung noch zum gespeicherten Zugang gehört. Nach einer Zeitüberschreitung verlangt das Training eine erneute Startbestätigung. 256 gezielte lokale Tests und TypeScript bestanden. Die [Prüfung mit Netzwechsel](street-qa.md#kontoprüfung-vor-dem-trainingsstart) auf einem iPhone steht aus.

## Fehlende Bestätigung für Strecken

Nach einer unbeantworteten Löschung konnte die alte Streckenansicht weiterhin zum Bearbeiten und Training führen. Die App blendet den Weg ab der endgültigen Bestätigung aus. Bei unklarem Ausgang lässt sich die Version neu abrufen. Eine noch vorhandene Strecke erfordert für einen weiteren Löschversuch beide Bestätigungen. Eine fehlende Version beweist keine erfolgreiche Löschung. Die App entfernt die Trainingszeiten nur bei einer bestätigten Löschung oder auf eigenen Wunsch.

Für Meldungen im isolierten Test gilt derselbe Schutz vor einer veralteten Ansicht. Der [Streckentest](street-qa.md#fehlende-bestätigung-für-strecken) umfasst jetzt die bisher separate Prüfung mit zwei Konten. 159 gezielte lokale Tests und TypeScript bestanden. Die Freigabe für echte Konten bleibt aus. Praxistest und Serverumstellung stehen aus.

## Verzögerte Anmeldung nach dem Update

Bei einer blockierten Antwort auf die Erneuerung konnte die Anmeldesperre des SDK trotz einer sichtbaren Wiederholungsoption belegt bleiben. Jeder Erneuerungsversuch ist jetzt auf acht Sekunden begrenzt. Das umfasst die Sitzungsprüfung und den Empfang der ganzen Antwort. Eine Zeitüberschreitung lässt die gespeicherte Anmeldung bestehen. Über einen weiteren Versuch entscheidet das SDK.

In der [lokalen Prüfung](street-qa.md#verzögerte-anmeldung-nach-dem-update) erholte sich die Sitzung beim nächsten Wechsel in den Vordergrund. Eine verspätete Ablehnung änderte die erneuerte Sitzung nicht. 146 gezielte Tests und die TypeScript-Prüfung bestanden. Die iPhone-Prüfung mit dem echten Schlüsselbund und einem Netzwechsel bleibt offen.

## Trainingsplatz und Sitzungswechsel

Die Streckenprüfung verwendet dieselbe Prüfung der Sitzungsdauer wie die Duellanmeldung. Erneuert sich die Anmeldung während einer bestätigten Reservierung oder Verlängerung, bleibt die spätere Freigabe an den zuletzt geprüften Zugang derselben Sitzung gebunden. Ein Kontowechsel übernimmt den Trainingsplatz nicht. Die Freigabe bei Netzverlust bleibt ein Versuch. Der Server beendet eine unbestätigte Verlängerung spätestens 60 Sekunden nach der letzten erfolgreichen Reservierung oder Verlängerung.

Fünf [Tests](../tests/routeTrainingSlot.test.mjs) zeigten vor der Korrektur abgelaufene Anmeldungen und die Freigabe mit veraltetem Zugang. Anschließend bestanden alle 129 gezielten lokalen Tests und die TypeScript-Prüfung. Die [HTTP-Probe](street-qa.md#trainingsplatz-und-sitzungswechsel) verwendet künstliche Sitzungen und die isolierte 951-Wiederherstellung. Die Prüfung am Gerät und die Anbindung von RUNNIT-BETA stehen aus.

## Gemeinsamer Startschutz

Die bisherige Serverbestätigung konnte auch dann passen, wenn die Funktion für Streckentraining noch vorhanden war, aber ihre Reservierungstabelle oder der Schutz vor einem gleichzeitigen Duell fehlte. Der [Katalogabgleich](../db/release-candidates/street_contract_preflight.sql) prüft nun auch diese Abhängigkeiten. Die Upload-Prüfung und die Anmeldeprobe erwarten `runnit/street-v6`.

Am 24.12. um 21:54 UTC fand die rein lesende Prüfung auf RUNNIT-BETA keine der 16 erwarteten Street-Signaturen. Das ist eine genauere Aufschlüsselung des bisherigen Serverstands. Der [isolierte Test](street-qa.md#gemeinsamer-startschutz) ersetzt weder die Umstellung noch den gleichzeitigen Startversuch auf echten Geräten.

## Streckenfreigaben im iOS-Paket

Trotz deaktivierter Freigabe enthielt der Offline-Kontentest die ungenutzte JavaScript-Datei für geteilte Strecken. Der Schalter steuert jetzt schon den Import. Im lokalen Vergleich entfielen 14.378 Byte nachgeladenes JavaScript. Speichern, Löschen und die Trainingsreservierung blieben erhalten. Ein Zugriff auf echte Strecken lässt sich aus dem früher mitgelieferten Code nicht ableiten.

Vorbereitung und Upload prüfen das Paket zusätzlich auf bekannte Bestandteile der Freigabe. 144 lokale Tests, TypeScript und der isolierte App-Build bestanden. Der [Ablauf mit zwei Konten](street-qa.md#streckenfreigaben-im-ios-paket) prüft den App-Code auch bei verlorenen Antworten und beim erneuten Teilen einer gemeldeten Version. Die gehostete Beta bleibt unverändert.

## Streckendetails nach Netzverlust

Die Ansicht einer privaten oder geteilten Strecke blieb beim Netzverlust auch mit einer offenen Bestätigung sichtbar. Die App schließt jetzt die Ansicht, verwirft die Bestätigung und zeigt einen Weg zurück zu „Meine Strecken“. Erst nach der Rückkehr und bei bestehender Verbindung wird die Version erneut abgefragt. Laufendes Training, temporäre Entwürfe und Editor bleiben außerhalb dieser Änderung.

Im lokalen Test blieb die alte Ansicht vor der Änderung sichtbar. Nach der Änderung bestand der Test auch beim Start ohne Netz, bei schneller Wiederverbindung, Rückkehr aus dem Hintergrund und Abmeldung. 901 Tests aus 119 Dateien, TypeScript und der isolierte App-Build bestanden. [Praxisprüfung](street-qa.md#streckendetails-nach-netzverlust) offen. Community-Strecken bleiben im verbundenen iOS-Build deaktiviert.

## Meine Strecken nach Netzverlust

Die private Liste behielt beim Netzverlust die Namen und Skizzen vom Server. Eine verspätete Antwort konnte sie ergänzen. Eine Unterbrechung beendet jetzt den Zugriff auf die erste Seite, die zuletzt geöffnete Version und alle Folgeseiten gemeinsam. Nach der Rückkehr liest die App im selben Login die erste Seite erneut. Die Suche und lokale Entwürfe bleiben im Arbeitsspeicher. Editor und aktives Training behalten ihre eigene Behandlung von Unterbrechungen.

Im lokalen Test verschwand der private Treffer beim Verbindungsabbruch und der lokale Entwurf blieb sichtbar. Die verspätete Seite konnte die neue Liste nicht verändern. 901 Tests aus 119 Dateien, TypeScript und der isolierte App-Build bestanden. [Prüfung mit zwei Geräten](street-qa.md#meine-strecken-nach-netzverlust) und Abgleich mit RUNNIT-BETA stehen aus.

## Streckentraining bei Lesefehlern

Bei einem simulierten Sprung der Geräteuhr um fünf Stunden löschte die Startprüfung für Strecken eine vorübergehend als abgelaufen eingestufte Duellzeit. Bei unlesbarem Speicher verwies sie auf ein Duell. Startprüfung und GPS-Rückmeldungen lesen die beiden lokalen Speicherformate jetzt ohne Änderungen und unterscheiden Lesefehler, Uhrzeitkonflikt und offene Zielzeit. Die Gültigkeitsdauer und die getrennte Bereinigung beim App-Start bleiben gleich.

Die [lokalen Tests](../tests/pendingDuelFinishUpgrade.test.mjs) prüfen für 50, 60 und 100 m den bytegleichen Erhalt nach einer vor- und zurückgestellten Uhr sowie den Abbruch bei geändertem Duell. 784 Tests, TypeScript und der isolierte App-Build bestanden lokal. [Abnahme auf echten iPhones](street-qa.md#streckentraining-bei-lesefehlern) und Bestätigung des Trainingsplatzes am Beta-Server stehen aus.

## Privater Termin nach Netzverlust

Die Terminansicht blieb im lokalen Versuch nach Netzverlust sichtbar. Bei einem zu frühen Sichtbarkeitswechsel lud sie vor der vollständigen Rückkehr und blieb nach der Wiederverbindung ohne neue Abfrage. Jetzt verschwindet der private Termin sofort. Eine laufende Check-in-Abfrage wird abgebrochen. Erst bei sichtbarer Ansicht, verfügbarer Verbindung und fortbestehender Anmeldung folgt eine neue Terminabfrage. Ein ungesendeter Entwurf kann einen kurzen Netzausfall in der offenen Ansicht überstehen. Beim App-Wechsel wird er verworfen.

Lokal bestanden 352 Tests, TypeScript und der isolierte App-Build. Mit einer zurückgehaltenen Lobbyantwort übernahm die unverändert aktive Ansicht die Duell-ID. Nach Verbindungsausfall, App-Wechsel, Sitzungsende oder Verlassen der Ansicht blieb der Speicher leer. [Prüfung mit zwei Geräten](street-qa.md#privater-termin-nach-netzverlust) und Abgleich mit dem echten Beta-Server stehen aus.

## Duell bei gesperrtem Gerätespeicher

Der [Browserlauf für df4c202f](https://github.com/Tokioace/Runnit/actions/runs/51641200034/job/159624049689) bestätigte den Erhalt der 60-m-Zeit nach Neustart und während der manuellen Abfrage mit einem 100-m-Angebot. Später überschritt Chromium bei der Aufnahme der Kartenliste mit Ladefehler die Frist von 15 Sekunden. Nur bei einem Zeitablauf der Bildaufnahme einer statischen Liste prüft der Test jetzt Ansicht, Größe und Bedienbarkeit erneut und erlaubt eine weitere Aufnahme. Fehler in der Bedienprüfung bleiben unmittelbar sichtbar.

War die lokale Zielzeit während einer Statusabfrage nicht lesbar, meldete die App fälschlich „Keine lokale Zielzeit mehr verfügbar.“ Der Fehler wurde im lokalen Test reproduziert. RUNNIT prüft jetzt beide Speicherformate gemeinsam, hält das Duell bei einem Lesefehler reserviert und bietet „Speicher erneut prüfen“ an. Auch eine noch lesbare ältere Messung darf die Reservierung nicht übernehmen. Die erneute Prüfung übermittelt keine neue Zeit.

Lokal bestanden 406 Tests zu Duellen, Wiederaufnahme und Kartenbedienung sowie TypeScript und der isolierte App-Build. Der [Abnahmeablauf](street-qa.md#duell-bei-gesperrtem-gerätespeicher) beschreibt die simulierte Unterbrechung und die ausstehende Geräteprüfung. Die [Browserprüfung des Vorgängerstands](https://github.com/Tokioace/Runnit/actions/runs/51623125691/job/159563639785) deckte bereits die Wiederaufnahme nach einer Uhrzeitkorrektur ab.

## Private Zielzeit nach einem Verbindungsabbruch

Wenn beim privaten Solo- oder Ghost-Lauf die Speicherantwort ausblieb, konnte eine verspätete Statusabfrage im Hintergrund den lokalen Prüfbeleg entfernen. RUNNIT beobachtet den App-Wechsel bereits vor dem Speichern. Es bricht beim Verlassen oder Netzverlust nur die Statusabfrage ab. Der Schreibvorgang bleibt unangetastet. Nach der Rückkehr mit Verbindung prüft die App Konto, Laufkennung und Messwerte erneut. Offline ist der Prüfknopf deaktiviert.

Drei lokale Tests reproduzierten die verfrühte Bestätigung bei Seitenwechsel, ausgeblendeter App und Netzverlust. Alle drei bewahren jetzt den Beleg bis zur frischen Antwort. Eine weitere Prüfung deckt den App-Wechsel während des Speicherns und den Kontowechsel während des Lesens ab. Die [Abnahme auf dem iPhone](street-qa.md#private-zielzeit-nach-einem-verbindungsabbruch) steht aus.

## Duell-Replay nach einer Unterbrechung

Beim Netzverlust oder App-Wechsel sprang das gemeinsame Replay auf null. Die eigene Abspielzeit bleibt jetzt im geöffneten Lauf erhalten, höchstens bis zur eigenen Zielzeit. Die App entfernt die fremde Spur und das Vollbild sofort. Für die Rückkehr zum Vergleich braucht sie eine neue Freigabeprüfung und einen neuen Abruf. Bei abgewiesener Freigabe bleibt die eigene Bahn allein.

Im lokalen Chromium-Versuch mit simulierten Antworten blieben 5.250 ms bei 60 m und 6.400 ms bei 100 m erhalten. Bei 50 m wurde die spätere Position von 12.400 ms auf das eigene Ziel bei 12.000 ms begrenzt. Alle drei Versuche hatten zuvor null gezeigt. [Geräteprüfung](street-qa.md#duell-replay-nach-einer-unterbrechung) und Serverintegration sind offen.

## Übergang von 951 auf 1.1

Die optionale [Prüfung der externen Gruppen](ios-native-preview.md#gemeinsame-testgruppen-während-des-updates) vergleicht die Zuordnungen beider Builds vor und nach den Einladungsabfragen. Sie ändert keine Verteilung. Die bisherige Einzelprüfung lässt den Zugang zu 951 offen. Die Abschlussprüfung verlangt weiterhin genau eine aktive externe iOS-Beta. Die Tests verwenden simulierte Antworten. Ob Apple den bisherigen Build noch anbietet, bleibt ungeklärt.

Am 24.12.2026 um 14:30 UTC bestätigte RUNNIT-BETA auf PostgreSQL 17.12 alle 18 Merkmale des Ausgangsstands 951. Die Bestätigungsfunktionen für Sprint, Street und Replay, die Tabelle für private Strecken, die Trainingsreservierung und das gemeinsame Replay fehlten. Nur der Katalog wurde abgefragt. Für [ab8bf713](https://github.com/Tokioace/Runnit/actions/runs/51601415693/job/159490846635) bestanden alle sechs Workflows einschließlich der neuen Prüfung des Verlaufs beim Kontowechsel.

## Rückkehr zum geöffneten Lauf

Im Verlauf konnte der minütliche Abgleich der Uhr den Fokus und die Leseposition zurücksetzen. Die Ergebnisansicht folgt jetzt der gewählten Laufkennung und einer bewussten erneuten Auswahl. Löst eine neu geladene Zeit die geöffnete Bestzeit ab, führt „Zurück zum Verlauf“ zur Zeile des ursprünglichen Laufs. [Prüfung am iPhone](street-qa.md#position-im-rennverlauf) offen.

Für [a233ae5c](https://github.com/Tokioace/Runnit/actions/runs/51594967232/job/159469316685) bestanden alle sechs Workflows einschließlich der Replay-Prüfungen mit simulierten Konten. Der iOS-Lauf bereitete das Projekt vor. Signierung und Upload wurden übersprungen.

## Zielzeit im Sprint-Replay

Eine Millisekunde vor dem Ziel konnte der Distanzregler auf volle 50, 60 oder 100 m runden und den letzten Sprung verschlucken. Die Bedienung reserviert den letzten Schritt jetzt bis zur Zielzeit jeder Bahn. Messpunkte, Laufbewegung und Wertung bleiben unverändert. [Prüfung am iPhone](street-qa.md#letzter-schritt-im-sprint-replay) offen.

Beim vorigen Stand [a1e225f7](https://github.com/Tokioace/Runnit/actions/runs/51587614487/job/159444815540) bestanden alle sechs Workflows. Der Vergleich der beiden Bestände gelang mit synthetischen Daten. Ein Wiederherstellungsnachweis für echte Konten fehlt weiterhin.

## Projektzuordnung vor dem privaten Vergleich

Der Vergleich über die Supabase-CLI akzeptiert nur die für den iOS-Build hinterlegte Beta. Die [lokale Vorprüfung](street-qa.md#projektwahl-vor-der-wiederherstellungsprüfung) benötigt keinen Netzwerkzugriff. Am 24.12. stimmten die beiden hinterlegten Ziele mit RUNNIT-BETA und Runnit im Supabase-Projektverzeichnis überein. Das prüft weder eine private CLI-Verknüpfung noch den Inhalt einer Sicherung.

Auf RUNNIT-BETA fehlten am 24.12. um 12:19 UTC die Tabellen für private Strecken und Trainingsplätze sowie die Funktion für Reservierung und Freigabe. Die Strukturprüfung für 951 bestätigte alle 18 Merkmale. Für [7d12b401](https://github.com/Tokioace/Runnit/commit/7d12b4016711195678e6b90aebc46c81de2574bb) bestanden alle sechs Workflows. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51583536161/job/159431221957) bestätigte, dass der Entwurf den simulierten Wechsel überstand und die Zielzeit nach einem fehlgeschlagenen Abruf wieder erschien. Der [isolierte SQL-Lauf](https://github.com/Tokioace/Runnit/actions/runs/51583536242/job/159431221700) prüfte zehn Fälle konkurrierender Trainings- und Duellstarts.

## Privates Training nach einem App-Wechsel

Auch in der Trainingsansicht prüft RUNNIT beim Zurückkehren die Anmeldung und die genaue Version der Strecke. Währenddessen bleiben Weg, Start, Vorschau und Ergebnis ausgeblendet. Eine laufende Messung bleibt gestoppt. Vor dem nächsten Start muss der Läufer die Sicherheit erneut bestätigen. Die Zielzeit eines abgeschlossenen Trainings bleibt bei einem vorübergehenden Lesefehler im Arbeitsspeicher der Ansicht. Nach „Erneut prüfen“ und erfolgreichem Abgleich ist sie wieder sichtbar. [Geräteprüfung mit GPS, Netzwechsel und ungesichertem Entwurf](street-qa.md#streckentraining-und-entwurf-nach-einer-unterbrechung) offen.

Für [7db247c1](https://github.com/Tokioace/Runnit/commit/7db247c1a1c5126eef46441acdc005a4929f8bf0) bestanden alle sechs Workflows. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51579157420/job/159416580330) bestätigte das Ausblenden der privaten Detailansicht nach der Entfernung auf einem simulierten zweiten Gerät und den manuellen Replay-Start nach erfolgreicher Prüfung.

## Rückkehr zur privaten Streckenansicht

Beim Ausblenden der App schließt die private Detailansicht die Karte und das Replay. Bei der Rückkehr prüft sie Anmeldung und Streckenversion erneut. Erst nach Bestätigung ist der Weg wieder sichtbar. Die Trainingszeit bleibt an die laufende Sitzung gebunden. Das Replay startet nur auf Wunsch. [Prüfung mit zwei Geräten](street-qa.md#private-strecke-nach-einer-unterbrechung) offen.

Für [4c5e4fb9](https://github.com/Tokioace/Runnit/commit/4c5e4fb9f213c6c356e7ceee3640c7af08e573b5) waren alle sechs Workflows erfolgreich. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51574565809/job/159401259300) bestätigte den Rückweg zur Streckenliste nach dem Löschen des letzten gemerkten Trainings trotz ausgefallenem Sprintabruf. Beim simulierten Update von 951 waren Profil und 60-m-Verlauf nach dem Neustart vorhanden.

## Streckenliste bei fehlenden Sprintzeiten

Unter „Meine Rennen“ führt „Routen“ auch dann zur Streckenliste, wenn der Abruf der Sprintzeiten hängt oder scheitert und das letzte gemerkte Training gelöscht wurde. Bei vorhandenen Trainings steht die kürzere Fehlermeldung neben „Erneut laden“, soweit die Breite ausreicht. [Bedienung und erneute Kontoprüfung](street-qa.md#streckenliste-nach-dem-letzten-training) mit und ohne gemerkte Zeit prüfen.

Für [30391789](https://github.com/Tokioace/Runnit/commit/3039178966e03b21e3e7bc043aa0d8da36f1d8fc) bestanden alle sechs Workflows mit [3.057 Tests](https://github.com/Tokioace/Runnit/actions/runs/51565603113/job/159371345403). Die [Wiederherstellungsprobe](https://github.com/Tokioace/Runnit/actions/runs/51565603044/job/159371344653) wies alle 15 zusätzlichen Fehlerfälle mit künstlichen Daten zurück.

## Erhalt der Laufhistorie

Am 24.12. um 10:24 UTC waren auf RUNNIT-BETA alle vier Verknüpfungen für die Anmeldung und zehn für die App im Datenbankkatalog aktiv. Es wurden keine Nutzerzeilen gelesen. Die [Prüfung der Wiederherstellung](street-qa.md#verknüpfungen-der-laufhistorie) sucht auf beiden Seiten auch nach Ergebnissen ohne zugehöriges Duell und Läufen mit ungültiger Profilreferenz. Der Vergleich mit der echten Sicherung steht aus.

## Reihenfolge der Streckentrainings

Für [89306ae9](https://github.com/Tokioace/Runnit/commit/89306ae92e1ca5d2b4e8074edf7fd141eb36c744) waren alle sechs Workflows erfolgreich. [3.057 Tests](https://github.com/Tokioace/Runnit/actions/runs/51559374966/job/159350510534) und die [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/51559375002/job/159350511287) decken unter anderem den Routenfilter bei gestörtem Abruf ab.

„Meine Rennen“ sortiert gemerkte Strecken nach dem letzten abgeschlossenen Training. Das Öffnen eines älteren Replays beeinflusst nur, welche Strecken bei knappem Sitzungsspeicher erhalten bleiben. Während die Sprintzeiten laden und bei einem Fehler bleibt der Wechsel zu „Routen“ mit gemerkten Trainings möglich. [Prüfung der Reihenfolge und der Filter](street-qa.md#streckentraining-bei-verzögerten-sprintzeiten).

Für [0d5c9de2](https://github.com/Tokioace/Runnit/commit/0d5c9de2352f78df95bc8425a1aa8d9648e70afa) bestanden sechs Workflows mit [3.056 Einzeltests](https://github.com/Tokioace/Runnit/actions/runs/51555065724/job/159336131159). Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51555065767/job/159336132078) bestätigte den Erhalt der 60-m-Bestzeit und des lokalen Ghosts beim simulierten Wechsel von 951. Die reale Geräteabnahme bleibt offen.

## TestFlight-Einladungen beim Wechsel

Vor der Ablösung von 951 kann der Betreiber die [Einladungen prüfen](ios-native-preview.md#einladungen-vor-dem-wechsel-prüfen). Der abschließende Abgleich der einzigen aktiven externen Beta enthält dieselbe Prüfung. Die [lokale Probe](street-qa.md#testflight-einladungen) trennt offene, angenommene und widerrufene Einladungen. Signierter Upload, reale Apple-Antworten und das Update auf dem iPhone bleiben offen.

Für [2d5f0194](https://github.com/Tokioace/Runnit/commit/2d5f01941ec1ee5f21be37e8995d8da5f4e97cf9) bestanden sechs Workflows mit [3.052 Einzeltests](https://github.com/Tokioace/Runnit/actions/runs/51549392154/job/159317406368). In der [isolierten Datenbank](https://github.com/Tokioace/Runnit/actions/runs/51549392117/job/159317406482) entfernte die Löschung eines 60-m-Duells nur dessen Replay. Beide Profile, beide 50-m-Zeiten und vier weitere Replay-Einträge blieben erhalten.

## Löschung eines Duells und seines Replays

Für einen Upload mit gemeinsamem Replay verlangt der [Serverabgleich](ios-native-preview.md#serverprüfung-für-gemeinsames-replay) die automatische Löschung bei Wegfall des Duells oder eines der beiden Profile. Die [isolierte Probe](street-qa.md#löschung-eines-duells-und-seines-replays) enthält einen Löschtest mit fiktiven Konten und acht zusätzliche Gegenproben. Der lesende Katalogabgleich auf RUNNIT-BETA ergab am 24.12. um 08:49 UTC weiterhin vier fehlende Funktionen, zwei fehlende Tabellen und den fehlenden Sperrtrigger.

Für [7a6bbb5c](https://github.com/Tokioace/Runnit/commit/7a6bbb5c90bb18f2bf20d2d5714c84b28f7f4eed) bestanden sechs Workflows und [3.052 Einzeltests](https://github.com/Tokioace/Runnit/actions/runs/51543856265/job/159299059727). Die echte Wiederherstellung, Serverumstellung und Geräteabnahme bleiben offen.

## Streckenverlauf ohne Serverzugriff

Beim Öffnen aus „Meine Rennen“ führt der Pfeil wieder zum gewählten Filter. Fehlt der Zugriff auf die Version, bleiben die eigenen gemerkten Zeiten bis zur ausdrücklichen Löschung oder zum Ende der Sitzung erhalten. Die Ansicht zeigt keine alte Geometrie und bietet weder GPS-Start noch Replay an. [Prüfung mit fehlgeschlagener und leerer Antwort](street-qa.md#streckenverlauf-ohne-serverzugriff).

Bei [6ba0b919](https://github.com/Tokioace/Runnit/commit/6ba0b919b162a3534249107ab9556a1c8413ba57) bestanden alle sechs Workflows und [3.051 Tests](https://github.com/Tokioace/Runnit/actions/runs/51531106066/job/159257406733). Der signierte Gerätewechsel und die Live-Umstellung sind offen.

## Streckentraining in Meine Rennen

Über „Profil“ und „Meine Rennen“ lassen sich gemerkte Streckentrainings unter „Alle“ und „Routen“ wieder öffnen, auch ohne gespeicherten Sprint. Die Übersicht zeigt Distanz, Art der Strecke, letzte Zeit und Bestzeit aus der aktuellen Anmeldung. Beim Öffnen gelten die bisherigen Zugriffsprüfungen für die gewählte Version. Beim Abmelden oder App-Neustart verfallen diese Trainings wie bisher. Sprintwertung und Serverdaten bleiben unverändert. [Prüfung mit getrennten Sitzungen](street-qa.md#streckentraining-in-meine-rennen).

Für [5c3c1727](https://github.com/Tokioace/Runnit/commit/5c3c1727850bf33e06355969efa5c4a5074428b5) bestanden alle sechs Workflows und [3.050 Tests](https://github.com/Tokioace/Runnit/actions/runs/51525731042/job/159239891628). Die [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/51525730993/job/159239892521) bestätigte die Sprünge zu den Streckenvierteln auf 320 und 390 Pixel breiten Ansichten. Der signierte Test auf iPhones bleibt offen.

## Streckenviertel im Replay

Im Replay der persönlichen Streckenbestzeit kann man zu Start, 25 %, 50 %, 75 % und Ziel springen. Der Spieler hält an und zeigt den Zeitpunkt der ersten Passage. Die Zwischenwerte sind aus dem aufgezeichneten Fortschritt interpoliert. Die [Bedienprüfung](street-qa.md#streckenviertel-im-replay) umfasst die schmale Ansicht und einen Rückweg auf derselben Strecke. Der Umfang der Speicherung bleibt unverändert. Bedienung und VoiceOver auf einem iPhone stehen aus.

Für [11543db1](https://github.com/Tokioace/Runnit/commit/11543db193ec6161d3c49a9d18a909455d3c273e) bestanden alle sechs Workflows. Der [isolierte Serverlauf](https://github.com/Tokioace/Runnit/actions/runs/51512432933/job/159196793242) erkannte alle zwölf Abweichungen. Bei der lesenden Prüfung von RUNNIT-BETA am 24.12. um 04:50 UTC fehlten die 16 Street-Funktionen, die gemeinsame Startuhr und die sieben geprüften Replay-Bestandteile. Die Wiederherstellungsprobe, der Serverumbau und die Geräteabnahme bleiben offen.

## Gemeinsames Replay vor dem Upload

Der [Browserlauf für 7150642e](https://github.com/Tokioace/Runnit/actions/runs/51507034792/job/159179136349) bestätigte den Rückweg zur ausgewählten Strecke und das Entfernen eines inzwischen gelöschten Eintrags. Alle sechs Workflows bestanden. Beim nächsten Integrationsschritt prüft ein für gemeinsame Replays ausgewählter Upload vor dem Signieren und unmittelbar vor der Übertragung zusätzlich die [Replay-Schnittstelle, Tabellenrechte und Kontaktsperre](ios-native-preview.md#serverprüfung-für-gemeinsames-replay). Die Prüfung gehört zum SQL-Kandidaten. Eine Installation auf RUNNIT-BETA, ein betriebsbereiter Löschauftrag oder ein Apple-Upload sind damit nicht belegt.

## Rückkehr aus einer privaten Strecke

Der [Browserlauf für a90271bb](https://github.com/Tokioace/Runnit/actions/runs/51503147973/job/159166362190) bestätigte die Suche und das Öffnen der 101. Version nach einem Ladefehler. Bei der Rückkehr zur Liste gingen jedoch der Filter und der Bezug zur älteren Strecke verloren. Die App merkt sich die Auswahl jetzt nur für den direkten Rückweg innerhalb der Anmeldung. Sie lädt die erste Seite und bei Bedarf die einzelne gewählte Strecke neu. Bei einem weiteren Abruf älterer Seiten darf keine doppelte Karte erscheinen. [Prüfung des Rückwegs](street-qa.md#rückkehr-zur-streckenliste). Die Abnahme auf dem iPhone bleibt offen.

## Ältere private Strecken

„Meine Strecken“ konnte nur die jüngsten 100 privaten Versionen anzeigen. Weitere Seiten lassen sich jetzt bei Bedarf über Speicherzeit und Kennung laden. Die Suche und die bisherigen Karten bleiben bei einem Ladefehler erhalten. Zum Öffnen wird die ausgewählte Strecke im aktiven Konto neu abgerufen. [Prüfung der Seite ab Version 101](street-qa.md#ältere-private-strecken). Die Prüfung auf dem freigegebenen Server und die iPhone-Abnahme stehen aus.

Der [Browserlauf für 120f6589](https://github.com/Tokioace/Runnit/actions/runs/51490148631/job/159123698877) bestätigt den erneuten Widerruf nach Filterwechsel und Ladefehler. Alle sechs Workflows bestanden, ohne signierten Upload.

## Widerruf nach einem unterbrochenen Abruf

Der isolierte [HTTP-Test für 25c739dc](https://github.com/Tokioace/Runnit/actions/runs/51485027914/job/159106649839) bestätigte nach dem Widerruf beide Ergebnisse mit einer Millisekunde Abstand. Die Browserprobe erfasst die Zeilen erst nach sichtbarer Filterauswahl. Das [Backup von RUNNIT-BETA](fresh-database-rehearsal.md) ist im Dashboard gelistet. Der Wiederherstellungsnachweis steht aus.

Bei [578fb77b](https://github.com/Tokioace/Runnit/commit/578fb77b676063f5711bc88c7684acb659affb06) bestanden alle sechs Workflows. Der [isolierte Serverlauf](https://github.com/Tokioace/Runnit/actions/runs/51480465385/job/159091505369) bestätigte den Zeitabgleich beider Konten und das Entfernen beider Spuren bei unveränderten Ergebnissen. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/51480465372) hat nichts hochgeladen.

Der [erneute Versuch aus „Meine Rennen“](street-qa.md#widerruf-aus-dem-verlauf) bleibt nach einem fehlgeschlagenen Widerruf auch bei leerem Filter oder fehlerhafter Liste für dieselbe Anmeldung erreichbar. Beim Abruf werden Hinweise auf Aktionen vor mehr als zehn Minuten verworfen. Sie enthalten keine Laufspur. Die Sammelabfrage bleibt im iOS-Build deaktiviert. Die Prüfung am echten Dienst und die Geräteabnahme sind offen.

## Gemeinsame Startzeit im 1v1

Im [isolierten Datenbanktest für 468901f6](https://github.com/Tokioace/Runnit/actions/runs/51479135410/job/159087103966) bestanden die neun Gegenproben für private Strecken. Beim Speichern trotz fehlender Antwort entstand genau eine Strecke. Nach einem Neustart stimmten die 16 Street-Funktionen und die Sprintverläufe beider Testkonten.

Die lesende Prüfung von RUNNIT-BETA am 24. Dezember um 01:10 UTC meldete für die Ausgangsversion 951 alle 18 Voraussetzungen als erfüllt. Die Serveruhr, die gebündelte Abfrage früherer Duelle und das gemeinsame Replay fehlten. Die [Upload-Prüfung](ios-native-preview.md#serverzeit-für-das-1v1) berücksichtigt jetzt auch die Serveruhr. Tatsächliche Umstellung, Gerätevergleich und externe Freigabe sind offen.

## Private Strecken vor dem Upload

Für [396bc47f](https://github.com/Tokioace/Runnit/commit/396bc47f174e64a87a7698fcd37dafacf75f8419) bestanden alle sechs Workflows inklusive [3 041 Tests](https://github.com/Tokioace/Runnit/actions/runs/51473762575). Der [Browserlauf mit dem synthetischen 951-Konto](https://github.com/Tokioace/Runnit/actions/runs/51473762675/job/159069186152) zeigte nach dem erneuten Versuch und der verspäteten leeren Antwort wieder AeroPilot mit 8,12 s über 60 m. Die [iOS-Vorbereitung 1346](https://github.com/Tokioace/Runnit/actions/runs/51473762522) hat keinen Build hochgeladen.

Die [Serverprüfung für private Strecken](ios-native-preview.md#leserechte-für-private-strecken) umfasst jetzt auch den direkten Leseweg. Die lokalen Tests zur Anmeldung und zur iOS-Prüfung lehnen die alte Kennung ab. Die [neun isolierten Gegenproben](street-qa.md#zugriff-auf-private-strecken) gehören zur Datenbankprüfung. RUNNIT-BETA bleibt unverändert. Die Umstellung mit geprüftem Rückweg, echte Konten nach dem Update und externe Verfügbarkeit sind offen.

## Erneute Anmeldung nach ausbleibender Schlüsselbundantwort

Für [5d236d10](https://github.com/Tokioace/Runnit/commit/5d236d101e4d5923a3da266a1192b3295dea32b0) bestanden alle sechs Workflows einschließlich [3 039 Tests](https://github.com/Tokioace/Runnit/actions/runs/51468287993) und [Wiederherstellungsprüfung](https://github.com/Tokioace/Runnit/actions/runs/51468287945).

Eine ausbleibende Antwort des Schlüsselbunds hielt im SDK-Test die Sitzungssperre über die Wartezeit der Oberfläche hinaus. Jetzt endet der einzelne Leseversuch nach acht Sekunden. Im lokalen Test konnte das SDK dieselbe Sitzung erneut lesen und eine verspätete leere Antwort ignorieren. Schreiben und Löschen bleiben unverändert. Die [Abnahme](street-qa.md#ausbleibende-schlüsselbundantwort) mit dem echten iOS-Schlüsselbund nach dem Update von 951 steht aus.

## Kontoverknüpfungen nach Wiederherstellung

Für [25f3f613](https://github.com/Tokioace/Runnit/commit/25f3f613aebad7c2983b42d235eddac5472cce97) bestanden alle sechs Workflows einschließlich [3 039 Tests](https://github.com/Tokioace/Runnit/actions/runs/51463700115) und der [isolierten Datenbankprobe](https://github.com/Tokioace/Runnit/actions/runs/51463699960). Am 23.12.2026 um 23:54 UTC bestätigte die reine Katalogprüfung auf RUNNIT-BETA die vier Verknüpfungen zwischen Profil, Auth-Konto, Identitäten, Sitzungen und Sitzungsverlängerung. Die 18 Voraussetzungen der bisherigen Sprintversion waren erfüllt. Die 16 erwarteten Street-Signaturen fehlten. Keine Kontodaten gelesen oder geändert.

Der [Wiederherstellungsvergleich](fresh-database-rehearsal.md#account-links-after-restore) prüft nun alle vier Verknüpfungen auf ausgefallene Trigger und verwaiste Einträge. Nur die synthetische Probe verändert Testdaten. Die Bestätigung der Sicherung, ein freigegebener Wiederherstellungstest und das Update mit bestehender Anmeldung auf dem iPhone bleiben offen.

## Schneller Rückweg

Für [a94c15d9](https://github.com/Tokioace/Runnit/commit/a94c15d9eed18a0d64fad7b6266f7a4fba0df2d2) bestanden alle sechs Workflows einschließlich [3 037 Tests](https://github.com/Tokioace/Runnit/actions/runs/51458465282) und der [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/51458465279). Bei synthetischen 10 m/s konnte das Training nach einer Wende zwischen Messpunkten dennoch fälschlich abbrechen.

Der [Streckenrechner](street-qa.md#schneller-rückweg) prüft bei deckungsgleichen Positionen auf Hin- und Rückweg zusätzlich die Rückrichtung. Jeder Schritt dieser Alternative muss auf demselben Rücksegment mit höchstens 12 m/s möglich sein. Die Kurvenprüfung gilt für das Messintervall, in dem die Wende lag. Der Verlauf prüft die Entfernungsgrenzen erneut und behält die ursprünglichen Messzeiten und Fortschrittswerte.

In 12 960 lokalen Simulationen mit 10 m/s und 8 640 mit 5 m/s stimmten die relativen Punkte und die Zeiten mit dem SQLite-Testserver überein. Kein Wertungseintrag. Eine unklare Richtung kann die Anzeige weiterhin vorübergehend bis zu 20 m hinter den simulierten Lauf zurückfallen lassen. Bei zu großen Abständen zur Wende bricht der Versuch ab. Geräteprüfung mit Referenzlauf, echte Serverintegration und signiertes Update bleiben offen.

## Unklare Wende im Training

Für [14d43d5b](https://github.com/Tokioace/Runnit/commit/14d43d5b5c082c4dcfe3ff348ccca771d6f3497d) bestanden [3 033 Tests](https://github.com/Tokioace/Runnit/actions/runs/51451672704), [Datenbank](https://github.com/Tokioace/Runnit/actions/runs/51451672596), [Browser](https://github.com/Tokioace/Runnit/actions/runs/51451672628), [iOS-Vorbereitung 1342](https://github.com/Tokioace/Runnit/actions/runs/51451672622) und beide Sicherheitsprüfungen. Ohne Punkt an der Wende lag der Fortschritt in einer Simulation dennoch vorübergehend bis 20 m zurück.

Beim [Live-Vergleich](street-qa.md#unklare-wende-im-training) bleiben Uhr und letzte bestätigte Distanz sichtbar. Solange Hin- und Rückweg bei ausbleibendem Fortschritt nicht auseinanderzuhalten sind, pausieren Ghost-Abstand und Coach. Die gespeicherten Werte und die Regeln für das Ziel bleiben unverändert. In der lokalen Simulation mit 5 m/s, 50, 60 und 100 m je Richtung, 360 Richtungen und vier Genauigkeitsangaben erkannte die Berechnung die Unklarheit bei allen 4 320 um eine halbe Sekunde versetzten Läufen. Bei allen 4 320 Läufen mit erfasster Wende blieb der Vergleich aktiv. Die Geräteabnahme steht aus.

## Ghost auf dem Rückweg

Bei [b748a7d2](https://github.com/Tokioace/Runnit/commit/b748a7d2b2c4f667b7e75c1dc9fae21838d58440) bestanden alle sechs Workflows einschließlich [3 030 automatisierter Tests](https://github.com/Tokioace/Runnit/actions/runs/51441538204). Bei kürzeren Schritten blieb der Ghost dennoch an der Wende stehen, solange der Hinweg innerhalb der GPS-Genauigkeit lag. Die neuen Tests zeigten bei 51 m noch 50 m Fortschritt.

Für den [Rückweg](street-qa.md#ghost-auf-dem-rückweg) prüft der Streckenrechner jetzt bei deckungsgleichen Projektionen, ob dazwischen eine gerade, bereits erreichte Wende liegt. In 1 080 synthetischen Läufen mit zwei Metern pro Sekunde und 15 m gemeldeter Genauigkeit stimmten die relativen Aufzeichnungen von Training und lokalem SQLite-Testserver überein. Das prüft weder die GPS-Messung am Gerät noch den Betrieb auf RUNNIT-BETA.

## Strecken mit Wendepunkt

Vor der Korrektur wechselte der Streckenrechner in der [Wendeprobe](street-qa.md#strecken-mit-wendepunkt) bei 95 m auf 105 m und brach beim Erreichen der Wende ab. Die Distanzberechnung bevorzugt jetzt bei einem Unterschied von höchstens einem Mikrometer im seitlichen Abstand den früheren erreichbaren Abschnitt. Die bestehenden Grenzen für GPS, Abkürzungen und Tempo bleiben erhalten.

In der lokalen Simulation mit einem zusätzlichen Wegpunkt auf dem Hinweg brachen zuvor 23 von 1 080 Läufen ab. Nach der Korrektur bestanden alle 1 080 Richtungsfälle einschließlich Kontoverlauf und Ghost. 153 lokale Streckentests und TypeScript bestanden. Echte Wendemanöver auf dem iPhone bleiben offen.

## Externe Verteilung

Für [bc91f64f](https://github.com/Tokioace/Runnit/commit/bc91f64f3de5779ce5a1d8ac98ac9518666f6a50) bestanden alle sechs Workflows einschließlich [3 028 Tests](https://github.com/Tokioace/Runnit/actions/runs/51434784515), [isolierter Datenbankprüfung](https://github.com/Tokioace/Runnit/actions/runs/51434784604) und [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51434784608). In den 60-m-Aufnahmen zeigten beide Profile bei 5,25 s genau 4,2 m Abstand. [iOS-Vorbereitung 1340](https://github.com/Tokioace/Runnit/actions/runs/51434784863) übersprang Simulator, Signierung und Upload.

Die [Abschlussprüfung für TestFlight](ios-native-preview.md#einzige-aktive-externe-ios-beta) kann auch weitere aktive iOS-Versionen erkennen. Die vier ergänzten Tests schlugen vor der Änderung fehl. Danach bestanden alle 15 lokalen TestFlight-Prüfungen mit simulierten Antworten. Ein signierter Upload des neuen Stands und die externe Verfügbarkeit sind weiterhin offen.

## Kompaktes Replay unter Last

Der [erneute Browserlauf für eb042eff](https://github.com/Tokioace/Runnit/actions/runs/51429557559/job/158918601332) bestand einschließlich des kompakten Überholens. Die Bilder beider Konten zeigen beim selben Stand von 5,25 s einen Abstand von 5,3 m. Frisur, Visier und Trikot der Profil-Runner blieben in den jeweils zugehörigen Bahnen erkennbar. Die [Testsuite](https://github.com/Tokioace/Runnit/actions/runs/51429557601) bestand mit 3 024 Tests. Die Belastung auf iPhones bleibt separat zu prüfen.

Im [Browserlauf für 6cc6c9ac](https://github.com/Tokioace/Runnit/actions/runs/51426455306/job/158908118536) bestand die Zielbestätigung aus 951 in drei Breiten. Beim späteren Überholen in der kompakten Ansicht verschwand die Gegenspur wegen einer fehlenden Freigabebestätigung. Der Browser protokollierte mehrere Aufgaben von etwa 1,8 s. Die Ursache dieser langen Aufgaben ist offen.

Zwei [Zeitprüfungen](street-qa.md#überholen-bei-verzögerten-bildern) schlugen zunächst fehl. Mit der kurzen Unterbrechung weiterer Zeichnungen bestanden lokal 205 Tests und die TypeScript-Prüfung. Anmeldeprüfung, Freigabefrist und Zugriffsschutz bleiben unverändert.

## Rückmeldung nach einer verlorenen Antwort

Die Chromium-Aufnahme von `f353b212` zeigte nach Bestätigung der eigenen Zeit weiterhin „Duell prüfen“. Die [Anzeige der Zielbestätigung](street-qa.md#anzeige-der-zielbestätigung-aus-951) folgt jetzt den bestätigten Daten. Sie zeigt auch den Zwischenstand bei zwei Zeiten vor dem abschließenden Duellstatus. Lokal bestanden 146 gezielte Tests und die TypeScript-Prüfung mit den Abhängigkeiten aus dem Lockfile.

Der [isolierte PostgREST-Lauf](https://github.com/Tokioace/Runnit/actions/runs/51425014615/job/158903019755) für `f353b212` bestätigte beide Perspektiven beim alten Duell und beim 60-m-Zieleinlauf mit 1 ms Abstand. Gäste und inaktive Sitzungen erhielten keine Ergebnisse. Nach dem Widerruf waren die geteilten Spuren entfernt und beide Profile sowie alle vier Zielzeiten unverändert. Die [automatisierte Testsuite](https://github.com/Tokioace/Runnit/actions/runs/51425014632) bestand mit 3 022 Tests.

## Duellergebnisse nach dem Update

Der [Browserlauf für 566aee1b](https://github.com/Tokioace/Runnit/actions/runs/51419244435) bestand einschließlich der 100-m-Zielbilder für Solo und Ghost in beiden Größen. Die [Qualitätsprüfung](https://github.com/Tokioace/Runnit/actions/runs/51419244421) bestand mit 3 019 Tests.

Der isolierte Serverlauf prüft jetzt auch die [Zielzeiten über PostgREST](street-qa.md#zielzeiten-über-postgrest) mit den Abfragen der Karte und der Zielansicht. Alle 100 lokal ausgewählten Tests bestanden. Der Geräteversuch mit zwei Konten steht aus.

Die reine Katalogabfrage auf RUNNIT-BETA am 23.12.2026 um 19:52 UTC ergab für gespeicherte Trainings noch 50, 75 und 100 m. Beide Freigabefunktionen, die 16 erwarteten Street-Signaturen, die Replay-Funktion und die Tabelle für private Strecken fehlten. Vor der Umstellung Wiederherstellbarkeit und Rückweg klären. Anschließend beide Freigaben am Zielserver prüfen.

## Zielbilder im Training

Im [Browserlauf für a4df0eb5](https://github.com/Tokioace/Runnit/actions/runs/51415472756/job/158870258796) bestätigte der ursprüngliche 951-Client einen einzelnen Sendeversuch mit verlorener Antwort. Die neue App hielt Solo an, zeigte die eigene Zeit erst nach erfolgreicher Abfrage und hielt sie vom anderen Konto getrennt. Nach Abschluss und Neustart blieb das Ergebnis geschlossen. Die vier synthetischen Ansichten zeigen die Startsperre, die ausstehende Bestätigung, den erfolgreichen Abruf und den Abschluss. Die installierte iOS-App ist separat zu prüfen.

Später scheiterte derselbe Browserlauf nach der bestätigten Solo-Speicherung an der Aufnahme des 320-Pixel-Zielbilds. Der Browser meldete geladene Schriften, lieferte aber binnen 20 Sekunden kein Bild. Die genaue Ursache ist offen. Die [Bildprüfung](street-qa.md#zielbilder-im-training) wartet nun zwei Bilder ab und wiederholt bei einem Aufnahmezeitlimit nur den statischen Bildschritt einmal.

## Unterbrochener Zieleinlauf beim Update

Der Browserlauf baut den ursprünglichen Stand `42b5e79a` für die [Prüfung einer verlorenen Zielbestätigung](street-qa.md#unterbrochene-zielbestätigung-beim-update-ab-v201) vor der Anpassung für den Simulator. Die alte Messung stammt aus der GPS-Verarbeitung dieses Builds mit simulierten Positionen. Nur der alte Build startet den historischen Lauf. Der neue muss ihn lesen, bei einem Kontowechsel schützen und nach Abschluss aus der Wiederaufnahme entfernen.

Der [Browserlauf für ea78f651](https://github.com/Tokioace/Runnit/actions/runs/51408926574) bestätigte separat die direkte Prüfung der gespeicherten 60-m-Zeit nach zwei Neustarts ohne Abfrage der Duellliste. Die Kennung eines weiteren ungelesenen Ergebnisses blieb erhalten. Im Replay zeigten beide Perspektiven bei 5,25 s denselben Vorsprung von 5,2 m und die Outfits aus den Profilen. Der [Qualitätslauf](https://github.com/Tokioace/Runnit/actions/runs/51408926526) bestand mit 3.018 Tests. Die Geräteabnahme bleibt offen.

## Neustart mit Zielzeit

Nach einem Neustart oder bei „Zielzeit lokal · Prüfen“ fragt RUNNIT das reservierte Rennen direkt ab, wenn eine passende Messung des angemeldeten Kontos vorliegt. Damit entfällt das Warten auf die Duellliste. Nach drei Sekunden ohne Antwort bleibt der Status offen. Eine Kennung ohne Messung durchläuft weiterhin die normale Suche. Die [Geräteprüfung](street-qa.md#neustart-mit-zielzeit) steht aus.

Für `daae779a` bestätigte der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51401497982) beim simulierten 60-m-Duell den Abbruch trotz verlorener Antwort und ein neues Duell ohne zweiten Abbruch. Der [Qualitätslauf](https://github.com/Tokioace/Runnit/actions/runs/51401498095) bestand mit 3.017 Tests. In den Profilen und beiden Replay-Ansichten blieben die Outfits zugeordnet. Beide Perspektiven zeigten bei 5,25 s denselben Vorsprung von 5,5 m. Auf der simulierten Karte fehlten Straßenkacheln. Eine Abnahme am echten Ort ist offen.

## Abbruch ohne Empfangsbestätigung

Während des Countdowns und im aktiven 1v1 fragt RUNNIT den bestätigten Lauf direkt über seine Kennung ab. Der Umweg über die Liste entfällt. Geht die Abbruchantwort verloren, bleibt die Messung während einer begrenzten Rückfrage angehalten. Bei weiterhin unklarem Status bleibt der Abbruch unbestätigt. Ein zweiter Abbruch erfordert eine ausdrückliche Auswahl. [Prüfung mit simulierten Konten](street-qa.md#abbruch-ohne-empfangsbestätigung).

Der [Browserlauf für fc276c47](https://github.com/Tokioace/Runnit/actions/runs/51393290505) bestätigte den Stopp der 60-m-Messung bei entzogenem Standortzugriff. Es gab weder eine Zielmeldung noch einen automatischen Abbruch. Die Meldung und der Abbruchknopf waren bei 320 und 390 Pixeln sichtbar. Der [Qualitätslauf](https://github.com/Tokioace/Runnit/actions/runs/51393290523) bestand mit 3.016 Tests.

## Standortzugriff im 1v1

Wenn die laufende Ortung einen verweigerten Standortzugriff meldet, stoppt die Messung dieses Duells. Auch ein verspäteter GPS-Punkt kann danach keine Zielzeit mehr bestätigen. Das Duell bleibt offen, bis der Abbruch bestätigt ist oder der Server es beendet. Bei einem vorübergehenden GPS-Ausfall gelten weiterhin die bisherigen Regeln für neue Messpunkte. [Prüfung und Gerätetest](street-qa.md#standortzugriff-im-1v1).

Im [Browserlauf für 5c740833](https://github.com/Tokioace/Runnit/actions/runs/51387435744) kehrte nach dem simulierten Entsperren das ursprüngliche Profil mit seiner 60-m-Bestzeit von 8,12 s ohne erneute Anmeldung zurück. Der [Qualitätslauf](https://github.com/Tokioace/Runnit/actions/runs/51387435430) bestand mit 3.015 Tests. Die iOS-Pipeline übersprang Simulator und Upload.

## Anmeldung nach dem Entsperren

Wenn RUNNIT beim Start die gespeicherte Anmeldung noch nicht lesen kann, bleibt das Profil geschützt. Bei der Rückkehr zur App wird der Zugriff erneut geprüft. „Erneut versuchen“ bleibt verfügbar. Die Prüfung endet, sobald der Kontodienst bereit ist. Die Anmeldung und laufende Rennen werden danach wie bisher verwaltet. [Ablauf und offene Geräteprüfung](street-qa.md#anmeldung-nach-dem-entsperren).

Der [Browserlauf für fa3eed8d](https://github.com/Tokioace/Runnit/actions/runs/51380419947) bestätigte den Erhalt der privaten Strecke im Editor. Der [isolierte Serverlauf](https://github.com/Tokioace/Runnit/actions/runs/51380419912) fand die Strecke nach verlorener Antwort mit einem Schreibvorgang wieder. Die zwei Profilaufnahmen und beide Perspektiven des 60-m-Replays zeigten dieselben Outfits und Visiere. Bei 5,250 s lagen die Figuren bei 29,0 und 24,7 m. Die Anzeige des Vorsprungs von 4,3 m wechselte korrekt zwischen „Du“ und „Rivale“.

## Private Strecke nach einem Verbindungsabbruch

Bleibt nach „Privat speichern“ die Bestätigung aus, prüft der offene Editor die Version bei der Rückkehr in den Vordergrund oder ins Netz erneut. Erst nach Übereinstimmung von Konto, Kennung, Name, Ursprungsversion und geordneten Wegpunkten erscheint „Strecke öffnen“. Es gibt keinen automatischen Upload und keinen automatischen Seitenwechsel. Ungespeicherte Entwürfe bleiben auf die Sitzung beschränkt. Für die [Prüfung](street-qa.md#private-strecke-nach-einem-verbindungsabbruch) werden erfundene Strecken und Konten verwendet.

Die [isolierte Serverprüfung von 3de2e285](https://github.com/Tokioace/Runnit/actions/runs/51375116394/job/158729929643) bestätigte den vollständigen Abgleich der drei privaten Sprintdistanzen nach dem 951-Update. Beim lesenden Abgleich auf RUNNIT-BETA am 23. Dezember 2026 waren alle 18 Eingangsbedingungen für den Sprintumbau erfüllt. Die neue 60-m-Freigabe, die 16 Street-Schnittstellen und die private Streckentabelle fehlten noch.

## Private Trainings nach einem Neustart

Der [Browserlauf auf 474a066f](https://github.com/Tokioace/Runnit/actions/runs/51368386769/job/158706510505) bestand nach dem [Abbruch bei den Ghost-Aufnahmen](https://github.com/Tokioace/Runnit/actions/runs/51363571290/job/158689875702) beide Zielansichten in 320 und 390 Pixeln. Unter „Meine Rennen“ blieb die offene 60-m-Bestätigung beim richtigen Testkonto. Nach der simulierten Wiederverbindung genügte dort eine einzige Abfrage.

Die [isolierte Serverprüfung](street-qa.md#private-trainings-nach-einem-neustart) vergleicht jetzt zusätzlich alle Felder der drei privaten Trainings über PostgREST. Die neue Messung über 60 m muss trotz eines älteren 60-m-Eintrags anhand der eigenen Laufkennung bestätigt werden. Die echte Serverumstellung und die Anmeldung nach dem Geräteupdate stehen aus.

Wenn eine Speicherbestätigung ausbleibt, kann RUNNIT die Zusammenfassung im selben Konto erneut prüfen. Seit [98805f26](https://github.com/Tokioace/Runnit/actions/runs/51358121544) ist die manuelle Bestätigung nach einem simulierten Neustart für 100 m belegt. Bei Verbindungsverlust und im Hintergrund bricht RUNNIT die laufende Prüfung jetzt ab. Bei der Rückkehr liest die App im aktiven Konto automatisch nach. Der [Neustarttest](street-qa.md#private-trainings-nach-einem-neustart) simuliert eine abweichende und anschließend die passende Antwort. Das ist keine Offline-Warteschlange. Ohne Servereintrag kann die App den Lauf daraus nicht wiederherstellen. Der lokale Ghost und die Replay-Spur werden aus dem Prüfwert nicht rekonstruiert. Tests mit echter Gerätebeendigung und freigegebenen Serverkonten stehen aus.

## Profilbild und 60-m-Replay

Das lokal gespeicherte Ganzkörperbild verwendet beim nächsten bewussten Speichern die vorhandene höhere Auflösung des Creator-Bildes. Das Format der privaten Kontosicherung bleibt bei zwölf Einstellungen. Ein gescheiterter Bildexport oder eine abgewiesene Speicherung kann auf die kompakte Fassung zurückfallen. Der [Testablauf](street-qa.md#profilbild-bei-knappem-speicher) unterscheidet den sicheren Wechsel von der tatsächlichen Sichtprüfung am Gerät.

Die [Anmeldeprüfung von 72e3982e](https://github.com/Tokioace/Runnit/actions/runs/51349633164/job/158641801942) bestand den simulierten Neustart mit bereits vorhandenem E-Mail-Code sowie den ausdrücklich angeforderten erneuten Versand. Die [reguläre Testsuite](https://github.com/Tokioace/Runnit/actions/runs/51349633146) meldete 2.996 bestandene Tests. Der Browser ersetzt weder Mailversand noch iPhone-Abnahme.

## Registrierung auf dem iPhone

Nach einem Neustart ist „Ich habe schon einen E-Mail-Code“ über Anmeldung und Registrierung erreichbar. Adresse und Code bleiben beim Beenden ungespeichert. Nur die Schaltfläche für den erneuten Versand fordert eine weitere Bestätigung an. Die Wartezeit berücksichtigt die Zeit in der Mail-App. Die [Testanleitung](street-qa.md#anmeldung-nach-dem-wechsel-zu-mail) trennt simulierte Abläufe von der Prüfung am Gerät.

Die App nimmt den sechsstelligen Bestätigungscode direkt nach der Passwortregistrierung an. Sie fordert dafür keine zweite Mail an. Bei einer Mail mit ausschließlich einem Link bleibt nach der Bestätigung die Anmeldung mit Passwort möglich. Die Webregistrierung behält den bisherigen Rücksprung.

Der [Browserablauf](../scripts/qa-account-login.mjs) simuliert einen falschen Code, die Korrektur und das erneute Öffnen mit derselben Konto-ID. Für den echten Versand müssen „Confirm signup“ und „Magic Link“ den Code enthalten. Die [Vorlagen](ios-native-preview.md#native-email-authentication--stage-2), die Weiterleitungsziele und die Bestätigung auf einem iPhone sind noch separat zu prüfen.

## Replay und Kontenerhalt

Die [Chromium-Aufnahmen von 9a27eb20](https://github.com/Tokioace/Runnit/actions/runs/51347595772/artifacts/17670350788) zeigen die beiden gespeicherten Testprofile und ihr 60-m-Replay. Bei 5,250 s stimmen Trikots, Haare und Visiere in beiden Perspektiven mit dem jeweiligen Profil überein. Aus 25,0 m und 28,8 m ergibt sich der angezeigte Abstand von 3,8 m. Beim Perspektivwechsel wechselt auch die führende Bahn von „Rivale“ zu „Du“. Der kompakte Spieler bei 320 Pixeln zeigt alle fünf Zeitmarken. Die freistehenden Profile wirken weicher als die Schrift. Bewegungsqualität und Lesbarkeit auf realen Geräten bleiben offen.

Für [53aefa3f](https://github.com/Tokioace/Runnit/commit/53aefa3f) bestanden alle sechs PR-Prüfungen. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51300385105) prüfte die erneute Anmeldung, die 60-m-Bestzeit, den lokalen Ghost und die Profileinstellungen mit simulierten Konten. Der [PostGIS-Test](https://github.com/Tokioace/Runnit/actions/runs/51300384975) bestätigte die gespeicherten Zeiten über 50, 60 und 100 m sowie den Widerruf geteilter Spuren. Die iOS-Pipeline übersprang den Simulator und den signierten Upload.

Die anschließende [Prüfung der Replay-Bereinigung](duel-replay.md#ablauf-und-löschung) umfasst zwei gleichzeitige Verbindungen und einen simulierten Zeitplan. Vor dem Einrichten auf RUNNIT-BETA bleiben Wiederherstellung, Wartungsfenster, Löschfristen und Betriebsfreigabe offen.

## Strecken auf dem iPhone

„Diese Sitzung“ und „Nur vorübergehend behalten“ bezeichnen den Entwurf im Arbeitsspeicher. Ein App-Neustart oder Abmelden verwirft ihn. Die private Speicherung erfordert weiterhin eine ausdrückliche Auswahl und eine Bestätigung vom Server. Wenn die Verbindung zurückkehrt, bleibt der Entwurf vorübergehend, bis die Person selbst „Privat“ wählt und speichert.

Lokal bestanden 402 Node-Tests zu Strecken, GPS und verwandten Funktionen. Chromium bestätigte 17 Trainingsszenarien. Die Speicherprüfung mit simuliertem Server umfasst den Ausfall und die Rückkehr der Verbindung, die unbestätigte Speicherung und die Warnung beim Verlassen. Ein Test auf dem iPhone mit einem eigenen Testkonto steht aus.

## Kontenerhalt und Replay

Beim Update von 951 führt eine unlesbare oder beschädigte Installationsdatei zum Abbruch des Zugriffs. Der Schlüsselbund bleibt in diesem Fall erhalten. Der Replay-Client berücksichtigt bei unterbrochener WebView zusätzlich die verstrichene Systemzeit. Fünf neue Regressionstests scheiterten vor der Änderung. Danach bestanden alle 63 Replay-Tests.

Die lesende Prüfung von RUNNIT-BETA ergab 18 passende Voraussetzungen für den Sprintumbau. Die beiden Freigabefunktionen, alle 16 Street-Schnittstellen und die sieben geprüften Replay-Objekte fehlen. Der vorhandene Minutenjob für abgelaufene Duelle entsprach dem geprüften Funktionskörper und lief zehnmal erfolgreich. Der [Replay-Löschlauf](duel-replay.md#ablauf-und-löschung) ist separat vorbereitet. Es gab keine Installation. Kontenerhalt auf dem iPhone, echter Serverbetrieb, Feldläufe, gestalterische Abnahme und externe Verteilung sind offen.

## Prüfstand V557

Der [isolierte Serverlauf für V556](https://github.com/Tokioace/Runnit/actions/runs/51269244657/job/158369783751) bestätigte den neuen 60-m-Lauf mit 9.700 ms getrennt vom vorhandenen Lauf mit 9.001 ms sowie die neuen Läufe über 50 und 100 m. Die [2.987 Tests](https://github.com/Tokioace/Runnit/actions/runs/51269244765/job/158369783911) und der [Chromium-Lauf](https://github.com/Tokioace/Runnit/actions/runs/51269244827/job/158369784864) bestanden. Die iOS-Pipeline übersprang die Signierung und den Upload.

[V557](street-qa.md#v557) prüft in der vorbereiteten Kontenprobe für jede aktive Sprintdistanz die Laufkennung und Zielzeit. Lokal bestanden 20 Tests mit simulierten HTTP-Antworten und 92 weitere gezielte Prüfungen. Die gehostete Anmeldung mit getrennten Testkonten, die Wiederherstellung über Build 951, Feldtests und externe Verteilung bleiben offen.

## Prüfstand V556

[V556](street-qa.md#v556) erhält das wiederhergestellte Profilbild bei Speicherereignissen anderer Konten. Der neue Chromium-Test scheiterte auf V555 und bestand diese Prüfung nach der Änderung. Lokal bestanden 35 gezielte Tests, TypeScript und der Offline-Webbuild. Der letzte grüne [Serverlauf für V555](https://github.com/Tokioace/Runnit/actions/runs/51195241555) prüfte beim Lesen noch einen vorbereiteten 60-m-Lauf. Für V556 den eigenen HTTP-Schreibnachweis im neuen Lauf prüfen. Die gehostete Kontenprobe, echte Wiederherstellung, Feldmessungen und signierte Verteilung sind offen.

## Prüfstand V555

V554 bestand [2.985 Tests](https://github.com/Tokioace/Runnit/actions/runs/51190624703), die [isolierte Serverprüfung](https://github.com/Tokioace/Runnit/actions/runs/51190624904) und den [Browsertest](https://github.com/Tokioace/Runnit/actions/runs/51190624631/job/158108461893). Nach einem simulierten Fehler zeigte das Profil 176 × 376 Pixel und anschließend zweimal 352 × 752 Pixel. Der korrigierte Ausschnitt ergab 192 geänderte blaue Pixel.

[V555](street-qa.md#v555) erweitert den bestehenden manuellen Kontentest um eine private Strecke. Die getrennte Anmeldung von A muss nach dem Abmelden der ersten Sitzung dieselbe Strecke sehen. Das zweite Konto, Gäste und die abgemeldete Sitzung dürfen sie nicht lesen. Die gehostete Prüfung bleibt offen, ebenso Wiederherstellung, reale iPhone-Abnahme und signierte Verteilung.

## Prüfstand V554

V553 bestand [2.985 Tests](https://github.com/Tokioace/Runnit/actions/runs/51186781383/job/158095293386), die [isolierte Serverprüfung](https://github.com/Tokioace/Runnit/actions/runs/51186781512/job/158095294786) und den [Browsertest](https://github.com/Tokioace/Runnit/actions/runs/51186781427/job/158095457866). Die [Projektvorbereitung](https://github.com/Tokioace/Runnit/actions/runs/51186781464) erzeugte die Eingaben für 1.1 (1314). Signierung und Upload blieben aus.

[V554](street-qa.md#v554) korrigiert den Ausschnitt des Stoffvergleichs für die höhere Auflösung. Der Browsertest prüft auch den Rückfall auf die kleine Bildgröße. Gehostete Konten, Feldmessungen, native Sichtprüfung und externe Verteilung bleiben offen.

## Prüfstand V553

Für V552 sind [Serverprüfung](https://github.com/Tokioace/Runnit/actions/runs/51183576888), [Qualitätsprüfungen](https://github.com/Tokioace/Runnit/actions/runs/51183576863) und [iOS-Projektvorbereitung](https://github.com/Tokioace/Runnit/actions/runs/51183576885) erfolgreich. Der signierte Upload wurde übersprungen.

[V553](street-qa.md#v553) verbessert das Ganzkörperbild, wenn nach der Wiederherstellung nur die Einstellungen des Runners zur Verfügung stehen. Der lokale Bildvergleich umfasst beide Modelle und das gemeinsame 60-m-Replay aus beiden Perspektiven. Die Wiederherstellung mit echten Konten im dafür vorgesehenen Testprojekt, die Sichtprüfung auf iPhones, die Feldmessungen und die externe Verteilung bleiben offen.

## Prüfstand V552

V551 bestand den [Browsertest](https://github.com/Tokioace/Runnit/actions/runs/51158415259), die [Qualitätsprüfungen](https://github.com/Tokioace/Runnit/actions/runs/51158415434) und die [isolierte Serverprüfung](https://github.com/Tokioace/Runnit/actions/runs/51158415222).

[V552](street-qa.md#v552) prüft PostGIS vor der Wiederherstellung des 951-Stands und beim Vergleich mit der Kopie. Auch bei einer Installation unter `extensions` gehen Version und Schema in den Vergleich ein. Zwei identische Kopien mit defekter Umkreissuche dürfen die Prüfung nicht bestehen. Lokal blieben die synthetischen Konten und Zeiten beim Upgrade erhalten. Die gehostete Kontenprüfung, reale iPhone-Läufe, die visuelle Abnahme und der signierte externe Build bleiben offen.

## Prüfstand V551

V550 bestand [2.981 Tests](https://github.com/Tokioace/Runnit/actions/runs/51144391653/job/157948171867) und die [isolierte Serverprüfung](https://github.com/Tokioace/Runnit/actions/runs/51144392361/job/157948176703). Im [ersten Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/51144392328/job/157948175455) bestand der Überholtest. Nach der Ankündigung des 100-m-Tests blieb die Ausgabe bis zum Ablauf des Auftrags aus. Der [zweite Lauf](https://github.com/Tokioace/Runnit/actions/runs/51144392328/job/157975147684) bestand auf demselben Commit. Die genaue Ursache ist offen.

[V551](street-qa.md#v551) grenzt einen erneuten Stillstand im 100-m-Test, bei der anschließenden Profilprüfung oder beim Schließen des Testkontexts ein. Die Abnahme auf iPhones, der Bildvergleich der neuen Replay-Zellen, der gehostete Kontentest und die signierte Verteilung bleiben offen.

## Prüfstand V550

In V549 waren die [2.980 Tests](https://github.com/Tokioace/Runnit/actions/runs/51142837105/job/157942831623) und der [isolierte Serververgleich](https://github.com/Tokioace/Runnit/actions/runs/51142836935/job/157942827282) erfolgreich. Der [Browsertest](https://github.com/Tokioace/Runnit/actions/runs/51142836856/job/157942828326) stoppte beim Sprung zur Überholzeitlupe. Die Anzeige stand bei 5.492 ms, die Testrechnung erwartete 5.491 ms.

[V550](street-qa.md#v550) korrigiert die unabhängige Berechnung im Browsertest. Der Player, die Zielzeiten und die Wertung bleiben unverändert. Im erneuten Browserlauf auf beide Perspektiven und den Neustart bei 320 Pixeln achten. Echte Geräte, gehostete Konten, die visuelle Abnahme und TestFlight bleiben offen.

## Prüfstand V549

V548 bestand [2.979 Tests](https://github.com/Tokioace/Runnit/actions/runs/51138212032/job/157926590195) und die [isolierte Serverprüfung](https://github.com/Tokioace/Runnit/actions/runs/51138212031/job/157926591977). Im [Browsertest](https://github.com/Tokioace/Runnit/actions/runs/51138212086/job/157926592465) blieben bei der simulierten Wiederanmeldung von 951 der 60-m-Bestwert, der lokale Ghost und der Look erhalten. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/51138212096) lief ohne signiertes Archiv und ohne Upload.

[V549](street-qa.md#v549) erklärt fehlende Abschnittszeiten in den Zweiervergleichen. Im gerenderten 60-m-Beispiel zeigte die Ansicht für 45–60 m auf einer Bahn nur einen Strich. Jetzt nennt die Spalte die Lücke und die Vorlesefunktion erhält den Grund. Der Test mit zwei gehosteten Konten, die Geräteprüfung einschließlich VoiceOver, die visuelle Abnahme und der externe TestFlight-Nachweis bleiben offen.

## Prüfstand V548

Der [Browsertest in V547](https://github.com/Tokioace/Runnit/actions/runs/51133159917/job/157908964284) hat bei laufender Wiedergabe die unterbrochene Freigabe und den Rückwechsel zur eigenen Spur bestätigt. Alle sechs Prüfungen waren erfolgreich.

[V548](street-qa.md#v548) prüft vor der ersten Anmeldung im getrennten Testprojekt, ob der Server die erwarteten Sprint- und Street-Versionen meldet. Der gehostete Test mit zwei künstlichen Konten, die Serverumstellung mit Kontenerhalt, die Geräteabnahme und der signierte externe TestFlight-Build bleiben offen.

## Prüfstand V547

Beim [ersten V546-Lauf](https://github.com/Tokioace/Runnit/actions/runs/51122781636/job/157872757810) zeigte der Browser die Fehlermeldung, bevor die geplante Störung der Freigabeabfrage ankam. Die Diagnose erfasste nur den Login mit HTTP 200. Der [zweite Lauf](https://github.com/Tokioace/Runnit/actions/runs/51122781636/job/157881763085) erreichte die Statusabfrage mit HTTP 502 und bestätigte auch die Creator-Vorschauen nach zwei simulierten Grafikfehlern. Die Ursache des Zeitverzugs bleibt offen.

[V547](street-qa.md#v547) trennt im Browsertest die simulierte Unterbrechung von einem vorzeitigen Abbruch der Statusprüfung. Die Zeitgrenzen und die Datenfreigabe in der App bleiben unverändert.

## Prüfstand V546

Die [Tests in V545](https://github.com/Tokioace/Runnit/actions/runs/51121951244/job/157869623689) meldeten einen offenen Timer nach zwei Fehlversuchen. [V546](street-qa.md#v546) unterscheidet den Fall einer einzelnen Kachel von dem einer Leiste mit weiteren sichtbaren Varianten. Beim ersten Fall bleibt die bisherige Grenze von zwei Versuchen erhalten. Beim zweiten kann eine andere Variante den Ladevorgang wieder in Gang bringen.

Der lokale Zeitabgleich im Duell, die tatsächliche Leistung auf iPhones, der gehostete Kontotest und die externe TestFlight-Verfügbarkeit bleiben offen.

## Prüfstand V545

Die [sechs Prüfungen für V544](https://github.com/Tokioace/Runnit/commit/01e6e7d28a4315827ca5ec05bd435d06082a6896/checks) bestanden. In der separaten lokalen Bildprüfung zeigten beide Profile die jeweiligen Trikots, Frisuren und Visiere. Sechs Chromium-Aufnahmen der Replay-Komponente mit synthetischen Läufen zeigten die richtige Zuordnung der Bahnen und keine Überbreite bei 320, 390 und 440 Pixeln sowie 844 × 390. Die vollständige lokale Duellprobe blieb beim simulierten Zeitabgleich stehen. Die Creator-Leiste zeigte dort teilweise nur Nummern.

[V545](street-qa.md#v545) korrigiert einen möglichen Stillstand der sichtbaren Vorschauen nach zwei fehlgeschlagenen Übertragungen. Die genaue Ursache der lokalen Ausfälle und die Abnahme auf iPhones bleiben offen.

## Prüfstand V544

Die [isolierte Prüfung in V543](https://github.com/Tokioace/Runnit/actions/runs/51106406834/job/157814874400) bestätigte das Speichern, Teilen und Zurückziehen einer freien Strecke über PostgREST. Die berechnete Länge stimmte mit der App überein.

[V544](street-qa.md#v544) verwendet den Replay-Client der App für das 60-m-Duell aus der wiederhergestellten Testdatenbank. Nur der zweite Runner teilt sein Outfit. Nach Widerruf durch den ersten Runner muss die Wiedergabe für beide gesperrt bleiben. Die Auth-Auskünfte sind simuliert. Visuelle Abnahme, echter Kontowechsel, zwei iPhones und externe TestFlight-Verfügbarkeit bleiben gesondert nachzuweisen.

## Prüfstand V543

[V542 im isolierten SQL-Test](https://github.com/Tokioace/Runnit/actions/runs/51105389617/job/157811306007) bestätigte beide Versionsabfragen über HTTP, das Speichern von 50 und 100 m sowie die Sichtbarkeit über alle drei Distanzen nach dem Wechsel von Client und Konto. Gast, fremdes Konto und eine unbekannte Sitzung erhielten keinen privaten Lauf.

Der [Streckentest](street-qa.md#v543) verwendet in der isolierten Datenbank dieselbe geplante Strecke mit Zwischenpunkt wie die Browserprobe. Nach dem Speichern vergleicht er die Länge mit der Berechnung der App. Beim Teilen muss das zweite Konto genau die freigegebenen Felder sehen. Nach Widerruf muss die private Strecke unverändert erhalten bleiben.

Die Anmeldung ist simuliert. Die Prüfung mit echten Geräten, das gehostete Auth-System und eine Beurteilung der Strecke vor Ort bleiben offen.

## Prüfstand V542

Im [ersten Versuch](https://github.com/Tokioace/Runnit/actions/runs/51104502727/job/157808163025) endete die Versionsabfrage mit Docker-Code 127 vor dem HTTP-Test. [V542](street-qa.md#v542) behält den Startbefehl des Images bei. Der Prüfumfang für die drei Sprintdistanzen bleibt unverändert.

## Prüfstand V541

Der [isolierte SQL-Test](street-qa.md#v541) prüft nun auch echte HTTP-Anfragen an PostgREST. Er nutzt eine weitere Kopie der synthetischen 951-Wiederherstellung. Neben den beiden Versionsabfragen muss die API 50 und 100 m speichern und den vorhandenen 60-m-Lauf nur für den passenden Client anzeigen. Auch nach einem Wechsel von Konto und Sitzung muss der Verlauf privat bleiben.

Die Anmeldung wird dabei simuliert. Für die [gehostete Gegenprobe](hosted-auth-smoke.md#v541), die Geräteabnahme und die externe Verteilung fehlen weiterhin getrennte Nachweise.

## Prüfstand V540

Der [vorbereitete REST-Test](hosted-auth-smoke.md#v540) prüft nun den privaten Ghost-Verlauf über 50, 60 und 100 m. Die bisherige Simulation bestand auch bei fehlender 100-m-Zeit. Die neue Probe verlangt den passenden Eintrag bei der Anmeldung, vor der Abmeldung und nach Erneuerung der unabhängigen Sitzung. Sie prüft auch den Zugriffsschutz für alle drei Distanzen.

Die [Qualitätsprüfung zu V539](https://github.com/Tokioace/Runnit/actions/runs/51089987206/job/157757165763) bestand mit 2.970 Tests, darunter die verkürzten Browserberichte. Die [isolierte Datenbank](https://github.com/Tokioace/Runnit/actions/runs/51089987404/job/157757165935) erhielt alle drei Verläufe und private Strecken über Neustarts hinweg.

Nächster externer Nachweis ist der Test mit zwei synthetischen Konten auf einem getrennten, genehmigten Dienst. Die lokale Wiederherstellungsprobe, der tatsächlich ausgelieferte Datenbankzugriff und die Anmeldung beim iPhone-Update sind getrennt zu belegen. Visuelle Abnahme, Feldmessungen, Signierung und externe Verteilung bleiben offen.

## Prüfstand V539

[V539](gps-field-validation.md#v539) erkennt mehrdeutige Browserberichte mit unterschiedlichem Detailumfang. Im reproduzierten Beispiel ergaben drei simulierte Sprints mit je einem verkürzten zweiten Export sechs vermeintlich fehlerfreie Vergleiche. Jetzt bleiben sechs Versuche und kein belastbarer Referenzvergleich. Gleich schnelle Läufe mit unterschiedlichen gemeinsamen Messwerten bleiben auswertbar.

Alle sechs [Prüfungen von V538](https://github.com/Tokioace/Runnit/commit/d9470cacd9d38eddaba65f881793122f206821c3/checks) bestanden. Die [Tests der externen Gruppen](https://github.com/Tokioace/Runnit/actions/runs/51083654510/job/157735029534) verwendeten simulierte Antworten. Im [Browsertest](https://github.com/Tokioace/Runnit/actions/runs/51083654428) blieben Profil und 60-m-Historie nach erneuter Anmeldung erhalten.

Die [Gerätematrix](duel-two-device-recovery-matrix.md) und die unabhängigen Referenzläufe über 50, 60 und 100 m bleiben offen. 75 m sind historisch. Die visuelle Abnahme, getrennte Serverprobe, Wiederherstellung unter Schreibpause, signierte Installation und Verfügbarkeit in den vorgesehenen Gruppen sind gesondert nachzuweisen.

## Prüfstand V538

[V538](street-qa.md#v538) schließt eine Lücke im privaten TestFlight-Nachweis. Die bisherige Abfrage akzeptierte in der Simulation eine zusätzliche externe Gruppe und eine unvollständige Gruppenliste. Beide Abfragen müssen jetzt die gesamte vorgesehene externe Verteilung bestätigen. Das Skript liest nur und ändert keine Gruppen.

Alle sechs [Prüfungen von V537](https://github.com/Tokioace/Runnit/commit/27e0c579b36ada06dcff9d35cb1f0ee1fc98eac5/checks) bestanden. Die [Browserprobe](https://github.com/Tokioace/Runnit/actions/runs/51076881584) erhielt das synthetische Profil und die 60-m-Historie nach erneuter Anmeldung. Der [isolierte SQL-Test](https://github.com/Tokioace/Runnit/actions/runs/51076881630/job/157711513556) bestätigte die Profilanlage, private Strecken und die 16 Street-Schnittstellen nach Neustarts.

Vor der Umstellung bleiben die unabhängige Wiederherstellungsprüfung unter Schreibpause und die Abnahme auf der getrennten Testumgebung erforderlich. Ein privater Inventarvergleich zu einem Zeitpunkt reicht dafür nicht aus. Geräte-, Bild- und Feldabnahme, signierter Upload und tatsächliche externe Verfügbarkeit stehen aus.

## Prüfstand V537

[V537](street-qa.md#v537) sichert während des lokalen Abgleichs die expliziten Spaltenrechte an Profilen, Duellen und Löschanträgen. Der Entzug breiter Tabellenrechte kann diese Rechte ebenfalls entfernen. Eine verbliebene Differenz wird nach festen Kategorien gemeldet. Die vollständige Übereinstimmung vor dem Speichern bleibt Pflicht.

Die vorige Fassung meldete in der privaten Probe einen Stopp vor dem Speichern. Aus der alten Meldung allein lässt sich der genaue Grund nicht ableiten. Die echte Übereinstimmung, die Wiederherstellung unter Schreibpause und die Abnahme von Anmeldung und Update sind weiterhin offen.

Die [isolierte Prüfung in V536](https://github.com/Tokioace/Runnit/actions/runs/51076002163/job/157708515894) bestätigte den Unterschied bei der Profilanlage. Ohne Trigger entstanden keine Profile. Nach dem lokalen Abgleich erhielten beide synthetischen Konten private Profile. Nach der Rücknahme stimmte das Inventar wieder überein.

## Prüfstand V536

[V536](street-qa.md#v536) prüft in einer separaten Testdatenbank die Auswirkung des fehlenden Profiltriggers. Dieselben beiden künstlichen Konten müssen vor der Korrektur ohne Profil bleiben und danach zwei private Profile erhalten. Die Testkonten werden jeweils zurückgerollt. Der Bedienablauf der privaten Korrektur aus V535 bleibt unverändert.

Der [PostgreSQL-Test von V535](https://github.com/Tokioace/Runnit/actions/runs/51074345145/job/157702777577) bestätigte beide Rücknahmen und die Speicherung mit passendem Gesamtinventar. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/51074345171) erzeugte Eingaben für Version 1.1 (1296) und bestand die synthetischen Swift-Tests. Der signierte Upload wurde übersprungen.

## Prüfstand V535

[V535](street-qa.md#v535) bietet einen separaten lokalen Abgleich für die bei der Wiederherstellung beobachteten Katalogunterschiede. Er ergänzt in der isolierten Testkopie den Trigger für die Profilanlage und fehlende Suchindizes. Er entfernt überzählige Rechte der beiden Clientrollen an bekannten Objekten. Der Gesamtvergleich bleibt verbindlich. Die bestehende Diagnose arbeitet weiterhin nur lesend.

Der [Datenbanktest von V534](https://github.com/Tokioace/Runnit/actions/runs/51071463977) bestand nach Korrektur der simulierten Abweichung. Für die echte Umstellung fehlen weiterhin die unabhängige Wiederherstellung unter Schreibpause, die Prüfung der Anmeldung einschließlich neuer Profilanlage, die Serverfreigabe und das signierte Update mit Geräteabnahme.

## Prüfstand V534

[V534](street-qa.md#v534) gliedert Unterschiede bei Triggern, Indizes und Berechtigungen weiter auf. Die Diagnose unterscheidet fehlende und zusätzliche Gruppen von geänderten Definitionen. Eine abweichende Wiederherstellung sperrt die Umstellung weiterhin. Die Diagnose verändert weder die Kopie noch die Quelle.

Alle sechs [Workflows zu V533](https://github.com/Tokioace/Runnit/commit/82e2747dfd5e8a34937fcc418e28e2535c30185b/checks) bestanden. Im [60-m-Test](https://github.com/Tokioace/Runnit/actions/runs/51066228928/job/157674923168) wurde der simulierte Freigabefehler während der Wiedergabe ausgeliefert. Die Prüfung einschließlich lokaler Spur endete nach 6,834 Sekunden. Auch der Kontowechsel und die Wiederherstellung der privaten Strecke bestanden im isolierten Browser. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/51066230559) erzeugte Eingaben für 1.1 (1292). Signierung und Upload wurden übersprungen.

## Prüfstand V533

[V533](street-qa.md#v533) ergänzt bei abweichendem Inventar einen privaten, lesenden Vergleich nach 27 Bereichen. Er trennt zum Beispiel Änderungen an Anmeldesitzungen von Profilen, Duellen und Tabellenrechten. Die Ursache der gemeldeten Abweichung ist offen. Die Serverumstellung bleibt ausgesetzt.

In [V532](https://github.com/Tokioace/Runnit/actions/runs/51063383930/job/157665198203) erreichte der simulierte Ausfall die Freigabeabfrage während der Wiedergabe nicht innerhalb der 15 Sekunden. Die Ursache ist ungeklärt. Der Browsertest wartet nun nach der Tempowahl eine erfolgreiche Statusantwort ab, bevor er die Wiedergabe und die nächste Störung prüft. Die App und ihre Fristen bleiben unverändert. Die übrigen fünf Workflows von V532 bestanden, darunter 2.965 Tests und die isolierte SQL-Probe.

## Prüfstand V532

[V532](street-qa.md#v532) kann in einer privaten Sitzung die Datenbank eines verknüpften Supabase-Projekts vor und nach der isolierten Testkopie lesen. Auf dem Host genügt die CLI-Anmeldung auch ohne installierten PostgreSQL-Client. Der Vergleich prüft Cluster, Zugriffsregeln, Tabellen und Inventare. Die echte Übereinstimmung und eine durchgängige Schreibpause sind noch offen.

Alle sechs [Workflows zu V531](https://github.com/Tokioace/Runnit/commit/de3379f0e1c4ba336aba7c5d27cf53c298da58d1/checks) bestanden. Der [Docker-Test](https://github.com/Tokioace/Runnit/actions/runs/51050720108/job/157621855414) bestätigte beide Aufrufwege mit synthetischen Konten. Der signierte Upload wurde übersprungen.

## Prüfstand V531

[V531](street-qa.md#v531) nennt bei einer vollständigen lokalen Prüfreihe die fehlgeschlagenen Bedingungen direkt. So lässt sich zum Beispiel eine unerwartete Freigabe der Duellfunktionen ohne zweiten Diagnoseaufruf eingrenzen. Der SQL-Test vergleicht den über Docker eingelesenen Prüfauftrag mit der Ausführung der Dateien im isolierten PostGIS-Container. Er verwendet ausschließlich künstliche Daten.

Die [SQL-Prüfung von V530](https://github.com/Tokioace/Runnit/actions/runs/51048227724) bestätigte den Wiederherstellungsversuch auf zwei getrennten PostgreSQL-Instanzen einschließlich Neustart. Der private Vergleich mit der tatsächlichen Sicherung und die Freigabe für die Beta bleiben offen.

## Prüfstand V530

[V530](street-qa.md#v530) prüft eine vorhandene, vom Netzwerk getrennte Docker-Kopie mit den 18 Bedingungen für 951 und der vollständigen Inventur. Ein getrennter Aufruf vergleicht die Kopie mit zwei Lesungen der Quelle. Beide Wege lesen nur. Die Prüfung setzt keine Rechte und nimmt keine Serverumstellung vor.

Im synthetischen Test auf zwei PostgreSQL-17-Instanzen bestand der Vergleich vor und nach einer gezielten Abweichung. Während der Abweichung stoppte er. Der Test ersetzte den Docker-Aufruf durch einen lokalen Prozess. Für die tatsächliche Sicherung sind der Vergleich in einer Schreibpause und die gesonderte Abnahme der Wiederherstellung offen.

## Prüfstand V529

[V529](street-qa.md#v529) begrenzt die Anzeige der Gegenspur und des zugehörigen Looks auch dann, wenn eine Abfrage hängen bleibt oder ein Zeitgeber verspätet reagiert. Die App prüft vor einem neuen Abruf und bei der Antwort die verstrichene Zeit. Ein Verbindungswechsel während der Abfrage kann den Vergleich schon vor dem Offline-Ereignis pausieren. Der eigene Lauf bleibt verfügbar.

Die sechs [Prüfungen von V528](https://github.com/Tokioace/Runnit/commit/d9e767b0f214cb0e3870326bc3b547700bdc075d/checks) bestanden mit 2.961 Tests und der unsignierten iOS-Vorbereitung 1.1 (1287). Der erste Browserlauf überschritt beim simulierten Ausfall der 60-m-Replay-Freigabe das Zeitlimit. Der unveränderte [zweite Lauf](https://github.com/Tokioace/Runnit/actions/runs/50999682907/job/157455398674) bestätigte beide Konten über 60 m und beide unterbrochenen 100-m-Läufe. Die genaue Ursache des ersten Zeitlimits bleibt offen. Echte Wiederherstellung, Serverumstellung, signiertes Update, externe Gruppe und Gerätetests stehen aus.

## Prüfstand V528

Der [Browserlauf von V527](https://github.com/Tokioace/Runnit/actions/runs/50996462232/job/157439023771) bestätigte beide Seiten des 60-m-Duells und eine Seite beim unterbrochenen 100-m-Lauf. Die Diagnoseaufnahme der anderen Seite überschritt das Zeitlimit und verdeckte den ursprünglichen Fehler. Seine Ursache bleibt offen. [V528](street-qa.md#v528) sichert den ersten Fehler und prüft die beiden Zeitkarten nacheinander. Die Abläufe der App bleiben unverändert.

Die übrigen fünf Prüfungen von V527 bestanden, darunter 2.960 Tests und die unsignierte iOS-Vorbereitung 1.1 (1286). Die beiden Replay-Aufnahmen desselben Testduells zeigen nach 5,250 s übereinstimmend 29,1 m für Zak und 25,2 m für Zoe. Die Outfits und Brillen entsprechen beiden Profilen. Die echte Wiederherstellung der Konten, die Serverfreigabe für 60 m und Street, der signierte Upload, die externe Gruppe und Gerätetests sind offen.

## Prüfstand V527

Bei einem 1v1 konnte ein fehlgeschlagener Abruf wie eine leere Ergebnisliste aussehen. Damit konnte die App den Knopf zum erneuten Senden zu früh anzeigen. Umgekehrt konnte eine fehlende Bestätigung wie eine erfolgreiche Speicherung aussehen. [V527](street-qa.md#v527) fängt mehrdeutige 404-Antworten vor der Auswertung durch das SDK ab. Das schützt auch die Kontrolle aktiver Duelle und die Abfrage eigener Löschanträge. Eindeutige Meldungen zu fehlenden Schnittstellen bleiben erhalten.

Im [Browsertest von V526](https://github.com/Tokioace/Runnit/actions/runs/50991932073) blieb eine offene 60-m-Zeit beim Versuch, 100 m solo zu starten, unverändert. GPS blieb aus. Im zweiten Versuch wurde der simulierte Lauf über 100 m mit 12,44 Sekunden nur einmal gesendet. Der Vergleich mit dem persönlichen Ghost zeigte bei 30,0 m einen Vorsprung von 9,5 m. Die unsignierte iOS-Vorbereitung 1.1 (1285) und 2.959 Tests bestanden. Live-Umstellung des Servers, Apple-Verteilung und Gerätetests bleiben offen.

## Prüfstand V526

Die Bibliothek kann eine leere 404-Antwort als erfolgreichen Schreibzugriff melden. [V526](street-qa.md#v526) verlangt bei Solo und Ghost für die direkte Bestätigung HTTP 201 ohne Rückgabedaten und Fehler. Bei unklarem Ausgang prüft die App Kennung, Konto und Messwerte mit einer Leseanfrage. Eine unbestätigte Duellzeit bleibt auch bei verstellter Uhr geschützt. Sind die lokalen Daten nicht lesbar, prüft die App sie auf Wunsch erneut, ohne GPS einzuschalten.

Alle sechs [Prüfungen von V525](https://github.com/Tokioace/Runnit/commit/7dd80ccbe39568e22adbaa90c04600b1710b8876/checks) bestanden mit 2.957 Tests und der unsignierten Vorbereitung 1.1 (1284). Die Umstellung des echten Servers, die signierte Verteilung über Apple und die Messabnahme am Gerät stehen aus.

## Prüfstand V525

Die bisherige Upload-Prüfung konnte veraltete Serverfunktionen mit gleichen Parametern und Rechten akzeptieren. [V525](ios-native-preview.md#v525) gleicht den geprüften Code der 16 öffentlichen Street-Funktionen und der zwei internen Implementierungen für Nachrichten und Crews ab. Vorbereitung und Upload verlangen die neue Antwort `runnit/street-v2`. Der echte Beta-Server bestand am 22. Dezember die 18 Eingangsprüfungen für 951. Alle 16 Street-Signaturen, die Sprint- und Street-Kennungen und das gemeinsame Replay fehlten noch. Vor der Umstellung bleiben Schreibpause und unabhängige Wiederherstellung erforderlich.

Alle sechs [Prüfungen von V524](https://github.com/Tokioace/Runnit/commit/f01b2ac492787de9603e848e3da46dbd44089ad5/checks) bestanden mit 2.957 Tests und der unsignierten Vorbereitung 1.1 (1283). Chromium öffnete die 441-m-Alternative nach verlorener Bestätigung mit einem einzigen Upload. Die beiden 60-m-Perspektiven zeigten bei 5,250 Sekunden denselben Vorsprung von 4,1 Metern. Im Ghost-Vergleich betrug der Abstand am 30-m-Punkt 9,5 Meter. Das waren Testkonten mit simulierten Zeiten. Apple-Upload, externe Gruppen und reale Messabnahme bleiben offen.

## Prüfstand V524

Bei einer verlorenen Bestätigung konnte die Rückkehr zu einer früheren Variante im Editor dieselbe Strecke ein zweites Mal anlegen. [V524](street-qa.md#v524) behält die Kennung je Variante bis zum Verlassen des Editors im Arbeitsspeicher. Beim erneuten Speichern bestätigt eine identische eigene Strecke den ersten Versuch. Nur bei einer erfolgreichen Abfrage mit bestätigter Trefferzahl null darf die App dieselbe Kennung erneut senden. Die Prüfung umfasst Name, Ursprung und alle Punkte in Laufrichtung.

Die sechs [Prüfungen von V523](https://github.com/Tokioace/Runnit/commit/42d5489cef07c43468132d6bdb4112b73e03bce7/checks) bestanden mit 2.951 Tests und der unsignierten Vorbereitung 1.1 (1282). Die isolierte Datenbankprobe ersetzt weder die Wiederherstellung des echten Kontenbestands noch die Freigabe der Street-Dienste und der 60-m-Wertung. Signierter Apple-Upload, externe Verfügbarkeit und Gerätetests bleiben offen.

## Prüfstand V523

Der Upload konnte bei funktionierender E-Mail-Konfiguration und aktiver 60-m-Schnittstelle trotz fehlender Strecken- und Community-Dienste die Serverprüfung bestehen. [V523](ios-native-preview.md#v523) verlangt bei ausgewähltem Upload zusätzlich ein aktuelles Ergebnis der 16 Katalogprüfungen. Die Vorbereitung und die letzte Prüfung des signierten Pakets nutzen dieselbe Funktion. Eine Probe ohne Upload kann weiter mit dem 951-Stand arbeiten.

Die sechs [Prüfungen von V522](https://github.com/Tokioace/Runnit/commit/29972f46dd2defe410922f66079094903998b90f/checks) bestanden mit 2.950 Tests und der unsignierten Vorbereitung 1.1 (1281). Chromium bestätigte dasselbe Profil und den 60-m-Verlauf nach HTTP 500 und einer HTML-Antwort mit HTTP 403. Der isolierte Datenbanktest wies beide deaktivierten Verknüpfungsprüfungen und den verwaisten Sitzungsverweis zurück. Auf RUNNIT-BETA fehlten am 22. Dezember die 60-m-Funktion und alle 16 Street-Schnittstellen. Vor der echten Umstellung bleiben die unabhängige Wiederherstellung unter Schreibpause und die Abnahme der Dienste offen. Das iPhone-Upgrade, die Signatur und die externe Verfügbarkeit sind nicht belegt.

## Prüfstand V522

Eine HTML-Fehlerseite mit HTTP 403 oder eine unvollständige Antwort mit HTTP 400 konnte beim Erneuern einer abgelaufenen Sitzung die gespeicherte Anmeldung löschen. [V522](street-qa.md#v522) hält den Zugang bei unklarer Antwort gesperrt und bewahrt die Sitzung für den erneuten Versuch auf. Sechs eindeutige Ablehnungsgründe führen weiterhin zur Abmeldung. Die private Prüfung der 951-Kopie kontrolliert auch die Fremdschlüsselprüfung auf beiden Seiten und verwaiste Sitzungsverweise.

Alle sechs [Prüfungen von V521](https://github.com/Tokioace/Runnit/commit/4cbd9881a0155e248f555f73fd0f6715dface1c9/checks) bestanden mit 2.938 Tests und unsignierter Vorbereitung 1.1 (1280). Die sieben Browseransichten zeigten lesbare Hinweise bis 320 Pixel und im Querformat. Am 22. Dezember ist auf RUNNIT-BETA die Verknüpfung von Refresh-Token und Sitzung im Katalog aktiv. Die 60-m-Freigabefunktion fehlt. Wiederherstellung unter Schreibpause, Serverumstellung, iPhone-Abnahme, Signierung und externe Verteilung bleiben offen.

## Prüfstand V521

Beim manuellen Abgleich einer 60-m-Zeit konnte ein Uhrsprung die Meldung „Keine lokale Zielzeit mehr verfügbar“ auslösen, obwohl der Beleg vorhanden war. Der Test in [V521](street-qa.md#v521) reproduzierte den Fehler. Nach der Korrektur unterscheidet die App zwischen Uhrkonflikt, ersetztem und entferntem Beleg. Bei einer einzelnen fremden Ausschreibung zeigt die Liste, warum der nächste Start warten muss.

Alle sechs [Prüfungen von V520](https://github.com/Tokioace/Runnit/commit/4c5276a54c6c8f8e15f861682347148462617c24/checks) bestanden mit 2.937 Tests und unsignierter iOS-Vorbereitung 1.1 (1279). Die fünf Browserbilder zeigten lesbare Anweisungen bis 320 Pixel Breite und im Querformat. Unter dem einzelnen 100-m-Angebot blieb viel dunkle Fläche. V521 nutzt dort die helle Bahn der regulären Einzelansicht. Die echte 951-Wiederherstellung, Serverumstellung, iPhone-Abnahme, Signierung und externe Verteilung stehen aus.

## Prüfstand V520

[V520](street-qa.md#v520) ersetzt den Startaufruf bei einer noch ungeklärten Zielzeit durch den passenden nächsten Schritt. Die Karte bleibt verfügbar. Liste und Kartenmarker erklären die Sperre auch bei einem neu eintreffenden Duell. Fehlt ein bestätigter Name, zeigt die App den freien Platz.

Die [SQL-Prüfung von V519](https://github.com/Tokioace/Runnit/actions/runs/50960803617) bestätigte nach der synthetischen Sitzungserneuerung und einem weiteren Neustart beide Konten und alle drei Sprintverläufe. Die absichtlich beschädigte ID-Vergabe wurde abgewiesen. Die [Qualitätsprüfung](https://github.com/Tokioace/Runnit/actions/runs/50960803688) bestand mit 2.937 Tests. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50960803671) lieferte unsignierte Eingaben für 1.1 (1278). Die unabhängige echte 951-Wiederherstellung, Serverfreigabe, Abnahme auf iPhones und Verteilung bleiben offen.

## Prüfstand V519

[V519](street-qa.md#v519) prüft vor der Umstellung, ob die Datenbank der nächsten Sitzungserneuerung eine freie ID zuweisen kann. Auf der separaten synthetischen Kopie muss ein Konto seinen Eintrag erneuern können, ohne den zweiten Zugang oder die Sprintverläufe zu verändern. Nach einem weiteren Neustart werden beide Konten und alle drei Distanzen erneut geprüft.

Alle sechs [Prüfungen von V518](https://github.com/Tokioace/Runnit/commit/122b04d87659afb6938479943a6e6b4e38e79061/checks) bestanden mit 2.937 Tests und unsignierter Vorbereitung 1.1 (1277). Der Beta-Server hatte bei der lesenden Prüfung am 22.12. noch keine Funktion `public.runnit_sprint_capability()`. Die echte Wiederherstellung unter Schreibpause, die Serverumstellung, die signierte Aktualisierung und die externe TestFlight-Verfügbarkeit bleiben offen.

## Prüfstand V518

[V518](street-qa.md#v518) prüft beim Erneuern einer gespeicherten Anmeldung die Sitzung vor dem Senden und nach dem vollständigen Empfang der Antwort. In vier reproduzierten Fehlerfällen hatte das SDK die falsche Sitzung geschrieben oder die neue gelöscht. 171 gezielte Tests, elf weitere Prüfungen zu Start und Sprint-Kennung sowie die isolierte Typprüfung des Clients bestanden. Ist der Browser-Speicher schreibgeschützt oder voll, nutzen SDK und Erneuerung für die laufende Seite denselben Arbeitsspeicher. Die Überprüfung verwendet den bisherigen Browser-Speicher beziehungsweise die bestehende native Brücke. Sie ist kein atomarer Vergleich beim Schreiben und ersetzt den Test mit dem echten Schlüsselbund nicht.

Alle sechs [Prüfungen von V517](https://github.com/Tokioace/Runnit/commit/4de9ad952f65438de12ef8a6eb0a1eb38731c098/checks) bestanden mit 2.929 Tests und unsignierter Vorbereitung 1.1 (1276). Weiter offen sind die unabhängige Wiederherstellung der echten 951-Sicherung unter Schreibpause, die Umstellung des Beta-Servers, der signierte Upload und der Nachweis der externen Verteilung. Auf dem iPhone das Update mit einem bestehenden Konto, Sperren während der Erneuerung und den Wechsel zu einer zweiten Anmeldung prüfen.

## Prüfstand V517

[V517](ios-native-preview.md#v517--externe-testflight-gruppen-nach-dem-upload) ergänzt einen privaten, lesenden Abgleich nach dem Upload. Die sieben lokalen Tests mit simulierten Apple-Antworten bestanden. Ein Zugriff auf den echten Apple-Status war nicht möglich. Upload, externe Verfügbarkeit und Installation auf einem iPhone bleiben offen.

Alle sechs [Prüfungen von V516](https://github.com/Tokioace/Runnit/commit/6cdd8969c8558643148c70062fab49a3c99f64bd/checks) bestanden mit 2.922 Tests und unsignierter Vorbereitung 1.1 (1275). Die [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/50937754929) erhielt die 60-m-Zeit nach Uhrenwechsel und bestätigte fünf Größen des Hinweises. Am 22. Dezember fehlten auf RUNNIT-BETA weiterhin die Sprint-Kennung und alle 16 Street-Signaturen. Als Nächstes die echte 951-Sicherung unter Schreibpause unabhängig wiederherstellen und prüfen. Der [isolierte SQL-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50937754966) nutzte ausschließlich Testdaten.

## Prüfstand V516

[V516](street-qa.md#v516) erhält die ursprüngliche Zuordnung auch dann, wenn die Uhr erst während des einzelnen Statusabrufs zurückspringt. Der Schreibpfad akzeptiert im 60-m-Speicherplatz dieselben Belege wie der Lesepfad. Beide Fehler wurden vor der Korrektur reproduziert, danach bestanden 625 gezielte Tests. Die [Qualitätsprüfung V515](https://github.com/Tokioace/Runnit/actions/runs/50937144609) bestand mit 2.920 Tests. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50937144548) erzeugte unsignierte Eingaben für 1.1 (1274).

Am 22. Dezember erfüllte RUNNIT-BETA bei der lesenden Prüfung alle 18 Bedingungen in `sprint_slot_input_preflight.sql` für den bisherigen 951-Stand. Die Sprint-Kennung fehlte weiterhin. Vor einer Umstellung bleibt die Sicherung unter Schreibpause auf einem unabhängigen System wiederherzustellen und zu vergleichen. Reale 60-m-Wertung, Gerätemessung, signiertes Update und externe TestFlight-Gruppe sind separat nachzuweisen.

## Prüfstand V515

[V515](street-qa.md#v515) schützt eine noch unbestätigte Zielzeit vor dem Löschen nach einem Rücksprung der Geräteuhr. Die Karte und der Start eines Streckentrainings erklären, wie die Uhrzeit korrigiert werden kann. Erst danach darf die App den Beleg wieder für den Abgleich mit dem Server verwenden. 623 lokale Tests und die isolierte Typprüfung des Speichermoduls bestanden.

Alle sechs [Prüfungen von V514](https://github.com/Tokioace/Runnit/commit/5e84bd134272b9a96a244d1f80ce98a13c15bf58/checks) bestanden mit 2.915 Tests und unsignierter Vorbereitung 1.1 (1273). Nächster Nachweis ist die Rückkehr zur richtigen 60-m-Zielzeit im Browser. Für die externe Beta bleiben getrennt die Wiederherstellung der 951-Sicherung, die Serverintegration samt 60-m-Wertung, reale iPhone-Tests, Signierung und Verfügbarkeit in der Testergruppe offen.

## Prüfstand V514

[V514](street-qa.md#v514) hält die erste Startzeit des aktiven Duells auch bei einem Wechsel zur Rangliste und zurück fest. Eine verspätete Antwort darf ein abgelaufenes Zeitfenster nicht neu öffnen. Ein neuer Login bekommt eine eigene Zeitprüfung. Die reine Katalogabfrage auf RUNNIT-BETA am 22. Dezember zeigte weiterhin keine Sprint-Kennung und 16 fehlende Street-Signaturen.

Alle sechs [Prüfungen von V513](https://github.com/Tokioace/Runnit/commit/0b18c609bee7a769fff3f2f04031c274553edf27/checks) bestanden mit 2.912 Tests und unsignierter Vorbereitung 1.1 (1272). Die [isolierte Wiederherstellung](https://github.com/Tokioace/Runnit/actions/runs/50927931319) erkannte fehlende Auth-Rechte. Die [Browserbilder](https://github.com/Tokioace/Runnit/actions/runs/50927931292) zeigen die gewählten Outfits in Creator, Start und Sprint. Die beiden Testprofile sehen nach 5,250 Sekunden denselben Abstand von 4,3 m aus entgegengesetzten Perspektiven. Die echte Sicherung, Serverfreigabe, signierte Geräteabnahme und externe Verfügbarkeit bleiben offen.

## Prüfstand V513

[V513](street-qa.md#v513) erhält die gespeicherte Anmeldung bei einer verfrühten Erneuerungsanfrage (HTTP 425). Die Lobby unterscheidet auch ohne erneute Serverantwort zwischen einem bevorstehenden und einem verpassten 60-m-Start. Die [Wiederherstellungsprobe](fresh-database-rehearsal.md#v513) prüft den Datenbankzugang des Anmeldedienstes separat vom Zugang der API. Der isolierte Rechtevergleich im Katalog von RUNNIT-BETA war am 21. Dezember erfolgreich. Die Sprint-Kennung und die 16 Street-Signaturen fehlten weiterhin. Wiederherstellung unter Schreibpause, Serverfreigabe, Geräteabnahme, signierter Upload und Verfügbarkeit für externe Tester stehen aus.

Alle sechs [Prüfungen von V512](https://github.com/Tokioace/Runnit/commit/ef4e41d86e9605d164849122da1148c4e557848b/checks) bestanden, einschließlich 2.909 Tests und unsignierter Vorbereitung 1.1 (1271).

## Prüfstand V512

[V512](street-qa.md#v512) hält die Vorschau bei neu eingehenden privaten Duellen und eigenen offenen Angeboten bis zur erneuten Prüfung gesperrt. Beim Zurückkehren aus der Vorschau bleibt die gewählte Karte erhalten. Die Weltkarte verwendet hellere Küstenfarben. Die [Paketprüfung](ios-native-preview.md#v512) prüft nun auch die tatsächlich ausgelieferten Rechtstexte und die Bedienelemente für Löschanträge. Alle sechs [Prüfungen von V511](https://github.com/Tokioace/Runnit/commit/18c861c2bf7c86169eaa73a3071a3a94e33a2da3/checks) bestanden mit 2.905 Tests und unsignierter Vorbereitung 1.1 (1269).

Auf RUNNIT-BETA fehlten bei der Katalogprüfung am 21. Dezember weiterhin die Sprint-Kennung und die 16 Street-Signaturen. Die echte Sicherung unter Schreibpause auf einem unabhängigen System wiederherstellen und prüfen. Erst nach Freigabe den Server umstellen. Signiertes Upgrade, Geräteabnahme und externer Testerkreis bleiben offen.

## Prüfstand V511

[V511](street-qa.md#v511) gibt den WebGL-Kontext beim Verlassen der 3D-Galerie und des Creators auch während eines Modellwechsels frei. Die [Datenbankprobe von V510](https://github.com/Tokioace/Runnit/actions/runs/50912305960) bestätigte in der unabhängigen synthetischen Testkopie nach dem Neustart beide Konten, die drei Sprintdistanzen und die Gesamtwertung. Auf den [Chromium-Bildern](https://github.com/Tokioace/Runnit/actions/runs/50912306040) für 320 und 390 Pixel sind Standortschutz und Check-in-Frist vollständig über der Navigation zu sehen. Für RUNNIT-BETA fehlen weiterhin der Wiederherstellungsnachweis unter Schreibpause und die tatsächliche 60-m- und Street-Freigabe. Signiertes Upgrade, Geräteabnahme und externer Testerkreis bleiben offen.

## Prüfstand V510

[V510](street-qa.md#v510) ergänzt die [Wiederherstellungsprobe](fresh-database-rehearsal.md#v510) um gemischte 50- und 100-m-Zieleinläufe. Bei privaten Terminen bleiben Ortszeit, Standortschutz und Check-in-Frist im Blick. Die erneute reine Katalogabfrage am 21. Dezember zeigte auf RUNNIT-BETA weiterhin keine Sprint-Kennung und 16 fehlende Street-Signaturen. Kein Schreibzugriff auf das Ziel. Nächster Schritt am echten System bleibt die unabhängige Wiederherstellung der 951-Sicherung unter Schreibpause. Geräteabnahmen, Signierung, Upload und externer Testerkreis sind offen.

## Prüfstand V509

[V509](street-qa.md#v509) schützt vorhandene Anmeldungen vor dem Löschen bei vorübergehenden Fehlern der Sitzungserneuerung. Mit dem festgelegten SDK und einem simulierten Schlüsselbund sind die Wiederaufnahme nach Neustart und das Entfernen widerrufener Sitzungen geprüft. Die [iOS-Vorbereitung von V508](https://github.com/Tokioace/Runnit/actions/runs/50903373013) bestand einschließlich des nativen Audits und der Swift-Proben. Das Projekt 1.1 (1266) war unsigniert. Die echte Wiederherstellung der 951-Sicherung, die 60-m- und Street-Freigaben, das Upgrade auf dem iPhone und die externe TestFlight-Verfügbarkeit sind weiter gesondert zu belegen.

## Prüfstand V508

Die [iOS-Vorbereitung von V507](https://github.com/Tokioace/Runnit/actions/runs/50898662507/job/157113176521) stoppte beim Audit der nativen Werkzeuge. [V508](street-qa.md#v508) setzt die korrigierte Version von `plist` fest und prüft die Kompatibilität am echten Datenschutzmanifest. Die [isolierte SQL-Prüfung von V507](https://github.com/Tokioace/Runnit/actions/runs/50898662401) bestätigte den privaten 60-m-Termin nach einem Neustart samt Ablehnung nach Absage. Die Wiederherstellung der echten 951-Sicherung, die Serverfreigabe und die signierte Geräte- und TestFlight-Abnahme sind weiterhin offen.

## Prüfstand V507

[V507](street-qa.md#v507) prüft beim Verlassen des Check-ins die Verabredung erneut. Die [Wiederherstellungsprobe](fresh-database-rehearsal.md#v507) führt vom 60-m-Ergebnis über die Rivalenanfrage bis zur privaten Revanche. Die Katalogprüfung am 21. Dezember ergab für RUNNIT-BETA weiterhin keine Sprint-Freigabe und 16 fehlende Street-Signaturen. Keine echte Serverumstellung. Vor der Übernahme die Sicherung unter Schreibpause getrennt wiederherstellen, die Abnahmen mit beiden iPhones und den signierten Apple-Ablauf belegen.

## Prüfstand V506

[V506](street-qa.md#v506) hält die Zielzeit im Replay auch ohne geteilte Gegnerspur auf einer Zeile. Die bisherige Prüfung für zwei Bahnen gilt jetzt auch für die Einzelansicht. Die [iOS-Vorbereitung von V505](https://github.com/Tokioace/Runnit/actions/runs/50890579817) ist unsigniert. Der private Webzugang bleibt bei V503. Vor jeder Freigabe die Prüfungen zum tatsächlichen Kandidaten, die Wiederherstellung der echten Sicherung, die Serverumstellung und die Geräteabnahmen separat kontrollieren.

## Prüfstand V505

[V505](street-qa.md#v505) gleicht die Abstandsangabe in der laufenden Wiederholung mit den beiden sichtbaren Bahnen ab. Die Browserprüfung liest den Vorsprung aus beiden Perspektiven des 60-m-Duells und beim 100-m-Ghost. Die [beiden Skripte zur Serverprüfung](ios-native-preview.md#v505--integrität-der-serverprüfung) werden im iOS-Projekt bis nach dem Export auf Änderungen geprüft. Die signierte Installation über 951, Messungen auf echten iPhones und die externe TestFlight-Gruppe sind offen.

## Prüfstand V504

[V504](street-qa.md#v504) verbindet das 60-m-Duell mit der [Wiederherstellung auf einem zweiten PostgreSQL-System](fresh-database-rehearsal.md#v504). Beide Konten müssen auch nach erneutem Neustart die richtigen Ergebnisse erhalten. Die Probe prüft zusätzlich private Strecken, Widerruf und alle 16 Street-Schnittstellen. In der Rangliste bleiben die Tippflächen beim Distanzwechsel fest.

Alle sechs [Workflows von V504](https://github.com/Tokioace/Runnit/commit/ebf312768f04679785727f7abb2c1363a9b82adc/checks) bestanden. In den Chromium-Aufnahmen mit 320 und 390 Pixeln sind die drei Distanzflächen stabil und der Aufruf „60 m · Duell finden“ ist vollständig sichtbar. Der geschützte Webzugang bleibt auf V503. Die getrennte Wiederherstellung der echten Sicherung unter Schreibpause und die echte Serverumstellung sind weiter offen.

## Prüfstand V503

[V503](street-qa.md#v503) verbessert die Darstellung des ersten Zieleinlaufs, das Laden privater Chats nach Verbindungsabbruch und Fußwege an Kreuzungen. Bei nur einer gemeinsamen Zeit nutzt Home auf kurzen Displays die ganze Zeile. [Wiederherstellung](fresh-database-rehearsal.md#v503--gateway-role-recovery) und [Upload](ios-native-preview.md#v503--serverprüfung-vor-der-übertragung) prüfen zusätzliche Voraussetzungen.

Am 21. Dezember erfüllt RUNNIT-BETA lesend alle 18 Eingangsprüfungen für den Vorgänger und die Prüfung der Gateway-Rollen. Der 60-m-Nachweis und alle 16 geprüften Street-Schnittstellen fehlen. Keine Umstellung vorgenommen. Weiter offen bleiben die Wiederherstellung der echten Sicherung auf einem getrennten System unter Schreibpause, die kontrollierte Umstellung und die signierte externe Beta.

## Prüfstand V502

[V502](street-qa.md#v502) hält den Widerruf eines privaten Check-ins nach Verbindungsabbruch erreichbar. Auf Home steht ohne Messwert „Deine Läufe“. Gleiche Fußwege erscheinen nur einmal. Die Sprintauswahl bleibt auf 50, 60 und 100 m begrenzt.

## Prüfstand V501

[V501](street-qa.md#v501) bereinigt alte und mehrdeutige Sprintlinks im Verlauf und in Runner DNA. Die Ranglistenfreigabe kehrt bei fehlender eindeutiger Distanz zur neutralen Liste zurück. Der Browser prüft zusätzlich, was die Sprachbedienung aus dem Verlauf lesen kann.

## Prüfstand V500

[V500](street-qa.md#v500) zeigt auf Home bei einem Gleichstand zwischen Platz drei und vier die gemeinsame Sprintzeit mit Link zur Rangliste. Beim Start auf freien Strecken sind die Sicherheitsbestätigung und das freiwillige Speichern für die Sitzung klar getrennt. Die Änderungen betreffen den regulären Kontoeinstieg.

## Prüfstand V499

[V499](street-qa.md#v499) schützt noch unbestätigte Zieleinläufe beim Start auf freien Strecken. Wenn nur noch ein alter Duellvermerk vorliegt und beide Serverabfragen zuverlässig leer sind, lässt sich wieder ein Trainingsplatz anfordern. Das setzt einen Server mit Trainingsreservierung voraus. Die Sprintauswahl bleibt auf 50, 60 und 100 m begrenzt.

## Prüfstand V498

[V498](street-qa.md#v498) erhält den Einstieg aus der Bahnsuche beim Anmelden im selben Fenster. Bei manueller Eingabe lassen sich Breite und Länge mit deutschem Dezimalkomma und einem Semikolon zwischen den Werten eintragen. Freie Strecken behalten ihre tatsächliche Länge.

## Prüfstand V497

[V497](street-qa.md#v497) schützt die letzte Sprintwahl auch bei alten Home- und Coach-Links. Der Wechsel über ungültige Links darf keinen Modus auf eine andere Länge übertragen. Die Taste „Laufbahn suchen“ nennt das Ziel auch in der kompakten Ansicht. Die erweiterte Prüfung der bisherigen Datenbankrechte bestand auf RUNNIT-BETA rein lesend. Die 60-m-Bestätigung des Servers, die unabhängige Wiederherstellung und die Geräteabnahme stehen aus.

## Prüfstand V496

[V496](street-qa.md#v496) erweitert die Korrektur für das Sprintmenü mit gespeichertem Ghost. Bei 320 Pixeln war der Hinweis bereits vollständig lesbar. Die Browserprüfung von V495 hat bei 390 Pixeln einen verdeckten Rand der Suchtaste gefunden. Die neue Prüfung umfasst auch fünf Kombinationen mit simulierten iPhone-Bildschirmrändern.

## Prüfstand V495

[V495](street-qa.md#v495) korrigiert die Überdeckung der Standortinformation im 60-m-Menü auf kleinen Displays. Bei einem gespeicherten Ghost genügt in der sichtbaren Zeile „Ghost · nur lokal“. Der vollständige Hinweis zur Kontospeicherung bleibt der Starttaste für die Sprachbedienung zugeordnet. Die Ortung startet weiterhin erst nach einer eigenen Aktion.

## Prüfstand V494

[V494](street-qa.md#v494) trennt das Sprintziel vom Platz zum Auslaufen. Vor dem Zeichnen des Ziels und beim Anlegen des Streckenentwurfs gilt dieselbe Prüfung. Der Upgrade-Entwurf behält die Speicherzeit beim Server. Der Widerruf eines gemeinsamen Replays bekommt eine eigene Taste mit Schild und bernsteinfarbener Kante. Keine Serveränderung und kein Apple-Upload.

## Prüfstand V493

[V493](street-qa.md#v493) schützt Änderungen am Namen und Weg im regulären Editor. Die Sitzung und eine private Kontoversion haben getrennte, zugängliche Aktionen. Eine fehlende Trainingsschnittstelle lässt die Vorschau offen und löst keine Standortabfrage aus. Am 19. Dezember um 04:26 UTC fehlten auf RUNNIT-BETA laut Katalog der Streckenspeicher, die Trainingsreservierung und der Sprintvertrag für 60 m. Keine Änderung am Server oder der TestFlight-Version.

## Prüfstand V492

[V492](street-qa.md#v492) erweitert ausschließlich die Wiederherstellungsprobe. Auf der zweiten Datenbank wird nach dem Upgrade eine 60-m-Zeit festgeschrieben und nach einem Neustart wieder abgerufen. Die Tests verlangen weiterhin genau 50, 60 und 100 m als Sprintziele. Die geschützte Webvorschau bleibt auf dem geprüften App-Code von V491. Für den echten Server fehlen weiterhin eine nachgewiesene Wiederherstellung des genehmigten Backups und die geschützte Umstellung.

## Prüfstand V491

[V491](street-qa.md#v491) behebt einen Fehler bei der regulären Abmeldung nach Erneuerung der Sitzung. Die Schutzprüfung gegen einen zwischenzeitlichen Kontowechsel bleibt erhalten. Die Prüfung mit dem 951-Testkonto bestätigte, dass der alte Sprint unsichtbar bleibt und die 60-m-Bestzeit, der Ghost und der Look wiederhergestellt werden. Der echte Server bestätigte um 03:15 UTC weiterhin nur das bisherige Schema. Vor einer Freischaltung die getrennte Wiederherstellung des genehmigten Backups nachweisen.

## Prüfstand V490

[V490](street-qa.md#v490) verhindert, dass eine spätere Passage an einer Kreuzung einen früheren Wegpunkt verdrängt. Eine zu komplexe Route verwirft keine gültigen Alternativen mehr. Gezeigt wird der größte Versatz der Wegpunkte. Der Nutzer wählt weiterhin selbst, welche Strecke er speichert. Zusätzlich bekommt jeder Versuch für eine Creator-Vorschau eine feste Leerlauffrist. Der aktuelle Server mit dem 951-Schema braucht vor der Umstellung weiterhin eine nachgewiesene Wiederherstellung aus dem genehmigten Backup. Für neue Sprints gelten ausschließlich 50, 60 und 100 m.

## Prüfstand V489

[V489](street-qa.md#v489) prüft vor einer Abmeldung die vom SDK tatsächlich gewählte Sitzung. Eine verspätete Antwort darf die neue Anmeldung eines anderen Tabs weder löschen noch durch alte Profildaten überschreiben. Bei einem erkannten Konflikt verschwindet das vorherige Profil. „Konto prüfen“ liest die bestehende Anmeldung erneut. Im Verlauf bekommen gleich schnelle Läufe dieselbe Stoppuhr. Ein einzelnes verlorenes Duell trägt keine Siegerkrone mehr. Den privaten Webstand erst nach den neuen Browserprüfungen bereitstellen.

## Prüfstand V488

[V488](street-qa.md#v488) schließt eine Lücke bei der Uploadvorbereitung. Der Server muss die 60-m-Schnittstelle auch ohne aktivierte Kontofunktionen bestätigen. Die Aufnahmen der früheren Rangliste zeigten neben identischen Zeiten nur ein Gleichheitszeichen. Unter dem Namen erscheint jetzt zusätzlich „Zeitgleich“. Das Ergebnis und die Auswahl der Zeiten bleiben unverändert.

## Prüfstand V487

[V487](street-qa.md#v487) führt veraltete Links zur Sprintauswahl zurück, bevor die Karte, der Ghost oder eine Demo startet. Gültige Links mit einem Ziel von 50, 60 oder 100 m bleiben erhalten. Bei widersprüchlicher Einladung öffnet die App die Rivalen. Eine geänderte oder verschwundene Challenge braucht einen neuen bewussten Beitritt. Frei erstellte Strecken bleiben unverändert.

## Prüfstand V486

[V486](street-qa.md#v486) verlangt eine ausdrückliche Rennlänge beim Erstellen, Finden und Bestätigen eines Duells. Bei unvollständigen offenen Meldungen verschwindet die alte Markierung. Die App fragt weitere Angebote erneut ab und behandelt eine spätere gültige Meldung desselben Duells normal. Freie Strecken bleiben unabhängig vom Sprintfilter. Eine unterbrochene Verlaufsabfrage darf in der laufenden Sitzung keinen bereits zugänglichen Widerruf verhindern.

## Prüfstand V485

[V485](street-qa.md#v485) schließt die Wiederholung eines alten Schreibversuchs auch auf dem noch laufenden 951-Server im neuen Client aus. Ranglisten zeigen Zeitgleichheit bei identischen Millisekunden innerhalb der alten Serverantwort. Die Reihenfolge und der Listenausschnitt stammen weiter vom Server. Im Replay hebt eine blaue Markierung den aktuellen Abschnitt unabhängig von der schnellsten Teilzeit hervor.

## Prüfstand V484

[V484](street-qa.md#v484) begrenzt auch die erste Zielbestätigung und den Nachweis für private Rivalen auf 50, 60 und 100 m. Die lokale Prüfung betrifft den SQL-Kandidaten. Der bisherige Server wurde nicht umgestellt.

## Prüfstand V483

[V483](street-qa.md#v483) entfernt die falsche Bereitschaftsaufforderung beim Zurückkehren zur Karte. Der gemeinsame Player für Zielansicht, Konto und Streckenbestzeit ist vom Start der Lobby entkoppelt. Die bisher leere Fläche neben dem 1v1-Zeitvergleich führt erkennbar zu Runner DNA. V482 bestand fünf von sechs Prüfungen, der erneute Browsertest läuft mit den beiden Korrekturen. Der reale Server verwendet weiterhin die bisherige Fassung.

## Prüfstand V482

[V482](street-qa.md#v482) bereitet die beiden Kontofunktionen für denselben signierten Build vor. Der neue Schalter bleibt aus, bis die geprüften Texte und die Bearbeitung von Löschanträgen bestätigt sind. Im Crew-Chat soll die erneute Verbindung den Entwurf erhalten, der Replay-Player kann nach einem Ladefehler erneut angefordert werden. Die Streckenüberschrift ist sofort sichtbar. Im Creator wird der Grafikkontext nach dem Entfernen der Zeichenfläche freigegeben. GitHub-Prüfung und visueller Vergleich stehen aus.

## Prüfstand V481

[V481](street-qa.md#v481) dokumentiert die bestandene SQL-Prüfung für den Übergang von 951, die gemischte Ranglistenprobe und den Lasttest. In zwei Diagnosetests wurden nach der CodeQL-Prüfung explizite Anweisungsenden ergänzt. Der App-Code bleibt gegenüber V480 unverändert.

## Prüfstand V480

[V480](street-qa.md#v480) zeigt auf dem alten Server nur distanzbezogene Bestzeiten und die eigene gefilterte Bilanz. Die Gesamtzahlen des alten Servers können noch ausgemusterte Rennen beinhalten. Deshalb darf die App sie auch neben gültigen Bestzeiten nicht anzeigen.

## Prüfstand V479

[V479](street-qa.md#v479) verhindert, dass ältere Sprintarten die Plätze im Verlauf und in den letzten sechs Ghost-Läufen belegen. Die unveränderte 951-Originalabfrage bleibt ausschließlich in der abgetrennten Upgrade-Prüfung.

## Prüfstand V478

[V478](street-qa.md#v478) schließt ausgemusterte Duelle bereits vor dem Bilden von Serien, Siegen, Bestwerten und Elo aus. Der Vergleich gilt für alle Regionen und die Gesamtwertung. Die Änderung liegt als SQL-Kandidat vor. Auf RUNNIT-BETA wurde nichts ausgeführt.

## Prüfstand V477

[V477](street-qa.md#v477) schließt die frühere Distanz auch im Diagnoseexport aus. Der Clientvergleich in der [Datenbankprobe von V476](https://github.com/Tokioace/Runnit/actions/runs/50415999342) hatte weiterhin zwei gewertete Duelle erwartet. Die alte und neue Anwendung werden nun getrennt geprüft. Die [iOS-Eingaben 1.1 (1239)](https://github.com/Tokioace/Runnit/actions/runs/50415999353) gehören zum unsignierten PR-Stand von V476.

## Prüfstand V476

[V476](street-qa.md#v476) entfernt die alte Sprintdistanz auch aus gespeicherten Ansichten. Vorbereitete Terminalabfragen zu einer alten offenen Meldung bieten nur den neutralen Abschluss an. Die Speicherung und der Schutz vor doppelter Übermittlung bleiben erhalten. Den nächsten PR-Browserlauf auf das Upgrade von 951, gemischte Kontodaten und die pausierte Zeitkarte prüfen. Die bestehende Webvorschau und die bisherige TestFlight-Beta sind ältere Fassungen.

## Prüfstand V475

[V475](street-qa.md#v475) korrigiert zwei in V468 gesichtete Unklarheiten. Der Ghost lag hinter dem Läufer und wirkte laut Beschriftung wie der Führende. In der kleinen Bahnkarte überdeckte der Start die Zielbeschriftung.

## Prüfstand V474

[V474](street-qa.md#v474) wartet vor der iOS-Anmeldung auf einen lesbaren Keychain-Eintrag oder eine bestätigte Abwesenheit. Das echte SDK wurde mit simulierter Bridge getestet. Ein Gerätetest steht aus.

## Prüfstand V473

[V473](street-qa.md#v473) verbindet die Distanz der Duellbilanz mit Karte und Rekorden. Bei Netzverlust verbirgt der Kalender Kontakte und Termine, bis die Verbindung wieder verfügbar ist. Die Browserprüfung des Vorgängers V472 scheiterte beim Pausieren hinter der Zeitkarte. Die Korrektur folgt im selben Änderungssatz.

## Prüfstand V472

[V472](street-qa.md#v472) unterscheidet im regulären Duellziel die ausstehende Bestätigung der eigenen Zeit, eine noch fehlende Gegenzeit und einen nicht abrufbaren Stand. Die erneute Serverabfrage bleibt manuell erreichbar. Neue Browserbilder sind zur Beurteilung erforderlich. Das gilt auch für den [späten Zugriff auf die native Anmeldung](ios-native-preview.md#v471).

## Prüfstand V471

[V471](ios-native-preview.md#v471) schützt beim verspäteten Start der iOS-Verbindung die bestehende Anmeldung. Die Browserprobe für den neuen Zustand und die echte Keychain-Prüfung auf einem iPhone stehen aus. Im [Replay](street-qa.md#v471) kennzeichnet die kleine Ansicht jetzt wie das Vollbild das Ziel und das Vierteltempo. Die feste Illustration für Sieg und Niederlage bleibt erhalten.

## Prüfstand V470

[V470](duel-replay.md#v470) berücksichtigt die in RUNNIT-BETA beobachteten Standardrechte für neu angelegte öffentliche Funktionen. Die Vorbereitung entzieht der Dienstrolle das zusätzliche Ausführungsrecht für Duelluhr und Sammelabruf. Im realen Projekt wurden nur Katalogdaten gelesen. Es fehlen weiterhin die unabhängige Wiederherstellungsprobe, das kontrollierte Wartungsfenster, die Umstellung und der Nachweis mit getrennten Konten.

## Prüfstand V469

[V469](street-qa.md#v469) behält beim Wechsel vom geteilten zum eigenen Replay die Präzision des bestätigten Ergebnisses. Die beiden Zieleinläufe sind auch in der kleinen gemeinsamen Ansicht durch Flaggen gekennzeichnet. Die Browserprüfung dafür steht aus.

Für V466 bestanden alle sechs GitHub-Prüfungen einschließlich des [Browserlaufs](https://github.com/Tokioace/Runnit/actions/runs/50406716043). Für V468 bei `3326dd67` stimmen die [iOS-Eingaben 1.1 (1237)](https://github.com/Tokioace/Runnit/actions/runs/50409745417) und das [isolierte SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50409745381) mit dem geprüften Stand überein. Signatur und Upload wurden übersprungen. [GPS und Freigabe](street-art-review.md#v469) wurden an Browseraufnahmen verglichen.

Die lesende Katalogprüfung von RUNNIT-BETA am 18.12. um 23:20 UTC bestätigte die 18 Eingangswerte und den Duellkanal. 60-m-Freigabe, gemeinsames Replay und Sammelabruf für historische Duelle sind serverseitig offen. Die private Vorschau bleibt auf V454.

## Prüfstand V468

[V468](ios-native-preview.md#v468) verhindert, dass deaktivierte Dokumente im JavaScript verbleiben. Der Offline-Test für die spätere Geräteversion baut die Kontoseiten über denselben Paketweg wie die iOS-Vorbereitung. Nächster Schritt ist der gemeinsame Browserlauf für V467 und V468 mit Testkonten. Die ursprüngliche Eigenzeit über 75 m gehört ausschließlich ins Archiv.

Offen bleiben insbesondere die Wiederherstellung auf einem unabhängigen System, die echte Serverumstellung für 60 m und geteilte Replays, freigegebene Rechtstexte und Kontoprozesse, der historische Signaturnachweis, Geräteprüfung und Verteilung. Die private Vorschau bleibt auf V454.

## Prüfstand V467

[V467](street-qa.md#v467) hält die Codeeingabe nach einer Adresskorrektur erreichbar. Der 1v1-Verlauf verwendet für vollständige Paare die Präzision des Zieleinlaufs. In der Karte kennzeichnet kühles Glas die noch ausstehende Bestätigung für 60 m. Die Browserprüfung des neuen Standes ist offen.

## Prüfstand V466

[V466](street-qa.md#v466) erhält begonnene Vorschaubilder im Creator und vermeidet einen zusätzlichen Aufbau der 3D-Szene bei unverändertem Profil. Für V465 und V466 bei `31f47684` stimmen das [isolierte SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50406716100) und die [iOS-Eingaben 1.1 (1236)](https://github.com/Tokioace/Runnit/actions/runs/50406716055) mit den geprüften Ständen überein. Das iOS-Projekt bezieht sich auf den temporären PR-Merge `3e91062d`. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50406716043) hat das Öffnen, erneute Prüfen und Freigeben eines öffentlichen Duells am simulierten Server bestanden. Die unabhängige Wiederherstellung, die 60-m-Freigabe am bestehenden Server und die signierte iPhone-Abnahme bleiben offen. Private Vorschau weiterhin V454.

## Prüfstand V465

[V465](street-qa.md#v465) erhält den öffentlichen 60-m-Entwurf während einer manuellen Serverprüfung. Bei einem veralteten GPS-Punkt hat die Aktualisierung Vorrang. Die Anmeldung aus der ausführlichen Rangliste kehrt zu Wertung oder Rivalen mit der gewählten aktiven Distanz zurück. Bei unterbrochenem Lesen des Sitzungstresors bleibt der direkte Profilweg für einen erneuten Versuch erhalten.

Die erweiterte [Eingangsprüfung](fresh-database-rehearsal.md#v465) auf RUNNIT-BETA bestätigte am 18.12. um 22:45 UTC alle 18 Bedingungen für den bisherigen Stand. Die Wiederherstellung auf einem unabhängigen System und das Wartungsfenster sind weiterhin offen. 60-m-Wertung, geteilte Replays, signierter Gerätewechsel und externe TestFlight-Verfügbarkeit sind damit nicht nachgewiesen. Der private Link bleibt bei V454.

V464 (d731a95e) bestand alle sechs Prüfungen einschließlich [beider Chromium-Aufträge](https://github.com/Tokioace/Runnit/actions/runs/50402216555). Das [SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50402216521) und der [iOS-Eingabebeleg für 1.1 (1235)](https://github.com/Tokioace/Runnit/actions/runs/50402216606) sind geprüft. Signierung und Upload wurden übersprungen.

## Prüfstand V464

[V464](street-qa.md#v464) erhält die vorgeschlagenen Zeiten beim Wechsel zurück zu 60 m. Beim erneuten Prüfen eines leeren Termins muss der Server erst 60 m bestätigen und den aktuellen Stand des Kontakts liefern. [Bildvergleich](review/v464-termin.webp) mit der präzisierten Anmeldung zur Rangliste. Die private Vorschau bleibt V454.

Am 18. Dezember um 21:58 UTC waren alle 18 Eingangsbedingungen für den alten 951-Stand auf RUNNIT-BETA erfüllt. Um 22:15 UTC meldete die lesende Prüfung verfügbare PostgREST-Rechte, Inventur-Leserechte und keine offenen Duelle. Diese Momentaufnahme belegt keine Schreibpause. Der neue Vergleich verlangt die 18 Prüfungen auf der Quelle vor und nach der Kopie sowie auf der Wiederherstellung selbst. Unabhängige Wiederherstellung, Umstellung, echte 60-m-Freigabe und gemeinsame Replays bleiben offen.

V463 (`e3f73cf1`) bestand alle sechs Prüfungen einschließlich [beider Chromium-Aufträge](https://github.com/Tokioace/Runnit/actions/runs/50396443373). Das [SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50396443376) stimmt mit dem Quellstand überein. Der [iOS-Eingabebeleg 1.1 (1234)](https://github.com/Tokioace/Runnit/actions/runs/50396443385) ist geprüft. Signierung und Upload wurden übersprungen.

## Prüfstand V463

[V463](street-qa.md#v463) korrigiert die Prüfung des Formularwechsels im Browser. Der App-Code bleibt auf V462. Der private Vercel-Link bleibt auf V454.

V462 (`f6ee7b53`) bestand fünf GitHub-Prüfungen. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50394327318) bestand die City-Prüfung wieder. Nach dem erfolgreichen Test der 951-Kontoübernahme scheiterte die getrennte Sitzungsprobe beim Wechsel zur Registrierung. Das [SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50394327162) stimmt mit dem Quellstand überein. Für [1.1 (1233)](https://github.com/Tokioace/Runnit/actions/runs/50394327215) ist der Eingabebeleg geprüft. Simulator, Signierung und Upload wurden übersprungen.

## Prüfstand V462

[V462](street-qa.md#v462) erhält die Distanz beim Einstieg aus der Rangliste über die Anmeldung. Der lokale Browserlauf verwendet ein fiktives Konto, eine simulierte Stadt und ein Testsystem mit 60-m-Unterstützung. Auf dem bestehenden RUNNIT-BETA fehlen weiterhin die bestätigte Umstellung und der Test mit echten Geräten. Die persönliche Vorschau bleibt V454.

V461 (`f78aab61`) bestand fünf GitHub-Prüfungen. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50390215882) bestand der reguläre 951-Zweig, die isolierte City-Bildprüfung scheiterte beim Wechsel der Wiederholung. V462 prüft gezielt den geladenen Lauf. Das [SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50390215871) stimmt mit dem Quellstand überein. Der Eingabebeleg für [1.1 (1232)](https://github.com/Tokioace/Runnit/actions/runs/50390215752) ist geprüft. Simulator, Signierung und Upload wurden übersprungen.

## Prüfstand V461

[V461](street-qa.md#v461) prüft die 60-m-Freigabe im 1v1-Menü ohne Umweg über die Rangliste. Der Wechsel zur Duellkarte bleibt eine bewusste Auswahl. Die lesende Katalogprüfung von RUNNIT-BETA am 18. Dezember um 20:56 UTC zeigte weiterhin keine Funktionen `runnit_sprint_capability()` und `duel_replay`. Die Probe mit simulierter Bestätigung ist kein Nachweis für den echten Dienst. Die persönliche Vorschau bleibt V454.

Für V460 (`a9af4f0c`) bestanden alle sechs GitHub-Prüfungen einschließlich [Chromium und 951](https://github.com/Tokioace/Runnit/actions/runs/50385949480). Das [SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50385949173) stimmt mit dem Quellstand überein. Der Eingabebeleg für [1.1 (1231)](https://github.com/Tokioace/Runnit/actions/runs/50385949085) ist geprüft. Simulator, Signierung und Upload wurden übersprungen.

## Prüfstand V460

[V460](street-qa.md#v460) hält bei einer gestörten Sitzung die Rückkehr zum Profil offen. Auch vom Anmeldeformular aus kann die App die gespeicherte Sitzung erneut lesen. Die lokale Browserprobe umfasst Fehlversuch, Korrektur des Testeintrags und Rückkehr im selben Dokument. Die persönliche Vorschau bleibt V454.

Für V459 (`bf5125db`) bestanden alle sechs GitHub-Prüfungen einschließlich [Chromium und 951](https://github.com/Tokioace/Runnit/actions/runs/50371946567). Das [SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50371946433) stimmt mit dem Quellstand überein. Der Eingabebeleg für [1.1 (1230)](https://github.com/Tokioace/Runnit/actions/runs/50371946483) ist geprüft. Simulator, Signierung und Upload wurden übersprungen.

## Prüfstand V459

[V459](street-qa.md#v459) verhindert, dass ein gespeichertes Profil mit abweichender Konto-ID beim ersten Öffnen erscheint. Die ursprüngliche Sitzung lässt sich nach einer Korrektur ohne erneute Passworteingabe laden. Die persönliche Vorschau bleibt auf V454. Der Browser speichert Anmeldungen getrennt nach Webadresse.

Alle sechs GitHub-Prüfungen für V458 (`5c3664a9`) bestanden, einschließlich [Upgrade und Routes](https://github.com/Tokioace/Runnit/actions/runs/50367929248) und [isolierter SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50367929338). Für [1.1 (1229)](https://github.com/Tokioace/Runnit/actions/runs/50367929336) ist der Eingabebeleg geprüft. Simulator, Signierung und Upload wurden übersprungen.

## Prüfstand V458

[V458](street-qa.md#v458) prüft 60 m direkt in der Terminansicht. Eine geänderte Uhrzeit muss vor Zusage oder Check-in erneut vom Server gelesen werden. Die [Wiederherstellungsprüfung](fresh-database-rehearsal.md#v458) erkennt weitere Ausfälle des API-Zugangs. Die echte Sicherung und Wiederherstellungsprobe sowie die 60-m-Aktivierung auf RUNNIT-BETA stehen weiterhin aus.

Alle sechs GitHub-Prüfungen für V457 (`dfa04ac8`) bestanden, einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50362641989). Der Eingabebeleg für [1.1 (1228)](https://github.com/Tokioace/Runnit/actions/runs/50362641993) ist geprüft. Die macOS-Aufträge für Simulator und TestFlight wurden übersprungen. Das [SQL-Probenpaket](https://github.com/Tokioace/Runnit/actions/runs/50362642024) entspricht dem V457-Quellstand.

## Prüfstand V457

[V457](street-qa.md#v457) ergänzt die Bestätigung vor der globalen Abmeldung und prüft bei eingehenden 60-m-Anfragen die Verfügbarkeit, bevor der Kalender eine Zeitwahl anbietet. Die persönliche Webvorschau bleibt auf V454. Der [iOS-Workflow](ios-native-preview.md#phase-6--signed-testflight-candidate-evidence-open) vergleicht vor dem Entpacken die vom Vorbereitungsauftrag übergebene Prüfsumme.

V456 (`77bf3b86`) hat das [iOS-Projekt 1.1 (1227)](https://github.com/Tokioace/Runnit/actions/runs/50361031844) vorbereitet. Der Eingabebeleg wurde geprüft, Simulator und signierter Export übersprungen. Das [SQL-Probenpaket](https://github.com/Tokioace/Runnit/actions/runs/50361031815) stimmt mit dem Quellstand überein. Keine Änderung der vorhandenen Datenbank.

## Prüfstand V456

[V456](street-qa.md#v456) hält das laufende Replay beim Teilen an und entfernt die Karte der Bahnsuche vor der Rückkehr aus dem Seitencache. Die persönliche geschützte Vercel-Vorschau bleibt auf V454 (`ba75557c`) mit regulärer Anmeldung. Alle sechs GitHub-Prüfungen dieses Commits waren erfolgreich, darunter der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50341395416). Eine Anmeldung auf dem iPhone und das Verhalten von Safari sind weiter offen.

## Prüfstand V455

[V455](street-qa.md#v455) berücksichtigt bei gebuchten Terminen die Bestätigung des 60-m-Vertrags. Das TestFlight-Archiv mit einer synthetischen Supabase-Konfiguration ist ausschließlich für Exportproben vorgesehen. Eingabeprüfung und Archivauftrag sperren den Upload bereits vor der Signierung.

Für V454 stimmen der Eingabebeleg zu [1.1 (1226)](https://github.com/Tokioace/Runnit/actions/runs/50341395421) und die Prüfsumme überein. Simulator, Signierung und Upload wurden übersprungen. Die reine Metadatenabfrage auf RUNNIT-BETA am 18.12. um 16:45 UTC bestätigte die begrenzte Realtime-Publikation für Duelle. Die beiden Funktionen für 60-m-Verfügbarkeit und gemeinsame Replays fehlen dort weiterhin.

## Prüfstand V454

Alle sechs GitHub-Prüfungen von V452 (`450818b7`) bestanden, einschließlich [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50318501989) und [isolierter SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50318501772). Für [1.1 (1225)](https://github.com/Tokioace/Runnit/actions/runs/50318501810) stimmen Eingabebeleg und protokollierter SHA-256 überein. Kein signierter Upload. Apple-Verteilung, 951-Identität, Gerätetests und Aktivierung der 60-m-Duelle und geteilten Replays auf RUNNIT-BETA bleiben offen.

[V454](street-qa.md#v454) übernimmt das vom Eigentümer gewählte Siegesfoto. Die lokale Alternative mit Profilporträts aus V453 ist verworfen. Unbestätigte Freigaben haben einen eigenen Schalterzustand. Ungelesene Chats, Termine und eingehende Anfragen lassen sich im Postfach gezielt auswählen.

## Prüfstand V452

Alle sechs GitHub-Prüfungen von V449 (`e06eb9d3`) bestanden, einschließlich [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50308408511) und [isolierter SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50308408493). Die Installations- und Rücksetzdateien stimmten mit den geprüften Quellen überein. Für [1.1 (1224)](https://github.com/Tokioace/Runnit/actions/runs/50308408490) stimmen Eingabebeleg und protokollierter SHA-256 überein. Signatur und Upload wurden übersprungen.

[V450](street-qa.md#v450) ergänzt die Körperansichten im Creator und trennt die öffentliche Wertung vom geladenen privaten Verlauf. [V451](street-qa.md#v451) bündelt die Kartenaktionen, schützt private Termine beim Wiederverbinden und führt bei fehlenden Duellen zur eigenen Historie. [V452](street-qa.md#v452) gibt in einer leeren Woche dem nächsten Sprint Platz. Auf RUNNIT-BETA stehen 60-m-Aktivierung und gemeinsames Replay noch aus. Unverändert fehlen der unabhängige Identitätsnachweis für 951, Geräteabnahme und bestätigte Verteilung.

## Prüfstand V449

Alle sechs GitHub-Prüfungen von V446 (`16825997`) bestanden, einschließlich [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50290756161) und [isolierter Wiederherstellungsprobe](https://github.com/Tokioace/Runnit/actions/runs/50290756329). Das SQL-Paket stimmte mit den geprüften Quellen überein. Für [1.1 (1223)](https://github.com/Tokioace/Runnit/actions/runs/50290756197) stimmen Eingabebeleg und SHA-256 im Protokoll überein. Signatur und Upload wurden übersprungen.

[V447](street-qa.md#v447) macht das Wochenziel nach einem einzelnen Rennen erreichbar und zeigt das eigene Porträt in Rekorden und Wertung. [V448](street-qa.md#v448) verbindet die 1v1-Zielkarte mit dem Profilbild und erklärt die Standortfreigabe je nach Laufzeitumgebung. [V449](street-qa.md#v449) prüft die Swift-Abhängigkeit im erzeugten iOS-Projekt. Die 60-m-Aktivierung und das gemeinsame Replay auf RUNNIT-BETA, der unabhängige Identitätsnachweis für 951, die Geräteprüfungen und die Verteilung sind offen.

## Prüfstand V446

Alle sechs GitHub-Prüfungen von V443 bestanden, einschließlich [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50287225639) und [isolierter Wiederherstellungsprobe](https://github.com/Tokioace/Runnit/actions/runs/50287225440). Die Installations- und Rücksetzdateien stimmten mit dem geprüften Quellstand überein. Für [1.1 (1222)](https://github.com/Tokioace/Runnit/actions/runs/50287225706) ist die Vorbereitung belegt. Es gab keinen signierten Export und keinen Upload.

[V444](street-qa.md#v444) zeigt den gewählten Coach in der kompakten Profilkarte, passt die Trikotauswahl dem freien Platz an und behandelt verspätete GPS-Verweigerungen. [V445](street-qa.md#v445) hält die Kalenderaktionen in festen Spalten und vermeidet erneute Bildexporte beim Speichern desselben Looks. [V446](street-qa.md#v446) prüft die zeitliche Gültigkeit des eingebetteten Verteilungsprofils. Die 60-m-Aktivierung auf RUNNIT-BETA, die Bestätigung der ursprünglichen App-ID und die Abnahme auf den Geräten stehen weiter aus.

## Prüfstand V443

V442 bestand alle sechs GitHub-Prüfungen. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50283860113) zeigt bei 5,25 s im 60-m-Replay auf beiden Konten 5,0 m Abstand. Der jeweils eigene Runner steht unten. Die [isolierte SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50283860006) bestand auch für die Realtime-Publikation. [iOS 1.1 (1221)](https://github.com/Tokioace/Runnit/actions/runs/50283860086) wurde vorbereitet. Apple-Upload und Freigabe auf RUNNIT-BETA bleiben offen.

[V443](street-qa.md#v443) zeigt die Differenz zum Trainingsghost im Ziel und erklärt bei verweigertem Standort die Rennvorschau. Das Training stoppt auch nach verspäteter Ablehnung. Bei mehreren offenen 1v1-Terminen bleiben die späteren Vorschläge wählbar.

## Prüfstand V442

[V441](street-qa.md#v441) trennt Schließen und Widerruf im Replay und prüft die Silhouetten beider Runner. [V442](street-qa.md#v442) holt bei einer leeren Formkurve die Distanzwahl und den Solo-Start zusammen. Der Wiederherstellungsvergleich erkennt zusätzlich eine Publikation ohne Statusänderungen. Realtime-Zustellung und 60-m-Umstellung auf RUNNIT-BETA bleiben offen.

V440 bestand alle sechs Prüfungen einschließlich [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50279611864) und isolierter Wiederherstellungsprobe. [iOS 1.1 (1220)](https://github.com/Tokioace/Runnit/actions/runs/50279611999) wurde vorbereitet. Kein TestFlight-Upload. Die CodeQL-Anmerkung 153 zur Operatorformatierung im Test der Profilwiederherstellung wird im Folgepaket korrigiert.

## Prüfstand V440

V439 bestand alle sechs GitHub-Prüfungen. Der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50273215417) zeigt im Vollbild zwei Runner auf einer durchgehenden Bahn. Die Zeiten der synthetischen Läufe variieren zwischen Durchgängen. Die isolierte SQL-Prüfung bestand einschließlich der Rechtevergleiche. [iOS 1.1 (1219)](https://github.com/Tokioace/Runnit/actions/runs/50273215582) wurde vorbereitet, ohne Upload.

[V440](street-qa.md#v440) trennt offene, leere und fehlgeschlagene Abfragen in der Duellsuche und macht den Status des lokalen Looks deutlicher. Die [Bildprüfung](street-art-review.md#v440--bildprüfung-für-die-externe-beta) unterscheidet historische Gruppen und aktuelle Sichtungen. Für 60 m und das gemeinsame Replay auf RUNNIT-BETA fehlen weiterhin der kontrollierte Serverwechsel und die Geräteabnahme.

## Prüfstand V439

Alle sechs GitHub-Prüfungen von V438 bestanden. Die [synthetischen Vergleiche](https://github.com/Tokioace/Runnit/actions/runs/50266858314/job/155038967616) zeigten bei 5,250 s auf beiden Konten 5,4 m Abstand. Im kompakten Vergleich wurde eine lange Browseraufgabe von 3.480 ms beobachtet. Das erklärt den früheren sporadischen Verlust der Freigabe noch nicht. Die Fristen unverändert lassen. Das isolierte Wiederherstellungspaket stimmte mit den geprüften Quellen überein. Die iOS-Vorbereitung 1.1 (1218) enthielt keinen Upload.

[V439](street-qa.md#v439) zeigt den Zeitvergleich im Vollbild ohne mittleren Trennbalken. Die Schutzprüfungen für private Strecken, Kontakte, 60-m-Ranglisten und Wiederherstellung sind erweitert. Auf RUNNIT-BETA bleiben die fehlenden Funktionen und die kontrollierte Umstellung offen. Kein Fortschrittsaufschlag allein aufgrund bestandener lokaler Tests.

## Prüfstand V438

V437 bestand alle sechs Prüfungen nach [Wiederholung des Browserauftrags](https://github.com/Tokioace/Runnit/actions/runs/50259732410/job/155020710421). Die Ganzkörperaufnahme war nach Kontowechsel und simuliertem Dekodierfehler im selben Browserlauf bytegleich. iOS 1.1 (1217) wurde vorbereitet. Der erste Durchlauf verlor beim Überholen die Freigabe. Die Ursache bleibt offen.

[V438](street-qa.md#v438) reduziert die Arbeit an ausgeblendeten Elementen und prüft die Zeit für die Darstellung getrennt von den Zugriffen auf Anmeldung und Freigabe. Die neue lesende Abfrage auf RUNNIT-BETA bestätigt die Lücke zwischen isolierten Prüfungen und Betrieb. Keine der 16 Street-Signaturen ist vorhanden. Auch die Bestätigung der neuen Distanzen und der gemeinsame Replay-Dienst fehlen. Keine Datenbankänderung.

## Prüfstand V437

Alle sechs Prüfungen von V436 bestanden. Im [60-m-Browsertest](https://github.com/Tokioace/Runnit/actions/runs/50255902531/job/155002249443) war die Revanche nach dem Netzwechsel wieder verfügbar. Der Vergleich zeigte den zweiten Runner erst nach der manuellen Prüfung. Die iOS-Vorbereitung 1.1 (1216) enthielt keinen Upload.

[V437](street-qa.md#v437) behandelt beschädigte Bilder, deren Versionsangaben und Look zum Profil passen. Beim Laden im Profil kann der Browser die Aufnahme aus denselben zwölf Einstellungen neu zeichnen. Der gespeicherte Datensatz bleibt unberührt. Die Upgradeprobe prüft bei neu angelegten Aufnahmen zusätzlich beide Versionsangaben.

## Prüfstand V436

Im [Browserlauf V435](https://github.com/Tokioace/Runnit/actions/runs/50253934967/job/154995717936) blieb die Gegenspur nach dem Netzwechsel bis zur manuellen Prüfung ausgeblendet. Die spätere Kontrolle der Revanche erwartete noch zwei authentifizierte Kontaktabfragen für beide Konten. Das zusätzliche Trennen und Verbinden des Gastgebers führte dort zu einer dritten Abfrage. [V436](street-qa.md#v436) prüft beide Abläufe getrennt. Die App bleibt unverändert.

V435 bestand lokal 2.708 Tests in 420 Dateien, 71 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Builds. Auf GitHub bestanden fünf der sechs Prüfungen. iOS 1.1 (1215) wurde vorbereitet. Kein Upload.

## Prüfstand V435

Alle sechs Prüfungen von V434 bestanden. Im [60-m-Browsertest](https://github.com/Tokioace/Runnit/actions/runs/50250561730/job/154984639932) blieb die eigene Spur beim Ausfall bei 0,720 s und 0,8 m stehen. Nach dem Antippen erschien die Gegenspur bei derselben Zeit und 1,7 m. iOS 1.1 (1214) wurde vorbereitet. Es erfolgte kein Upload.

Ein anschließender Test mit simuliertem Seitenwechsel zeigte einen zweiten Weg zur Wiederaufnahme. Nach einer fehlgeschlagenen Prüfung löste die Rückkehr eine neue Serverabfrage aus. Bei bestätigter Freigabe erschien die Gegenspur ohne Antippen. [V435](street-qa.md#v435) erhält in diesem Fall die manuelle Prüfung. Offene Gerätenachweise, die reale Serverumstellung und die geschützte Integration bleiben erforderlich.

## Prüfstand V434

Alle sechs Prüfungen von V433 bestanden. Im [60-m-Duell mit zwei Testprofilen](https://github.com/Tokioace/Runnit/actions/runs/50247385573/job/154974173522) hielt die Einzelspur nach dem Fehler bei 5,250 s und 22,8 m. Nach manuellem Spulen auf 6,000 s und frischer Prüfung zeigten die beiden Bahnen 29,9 und 31,7 m. Die Wiederaufnahme erfolgte erst nach manueller Betätigung. Die Vorbereitung für iOS 1.1 (1213) umfasste keinen TestFlight-Upload.

[V434](street-qa.md#v434) ergänzt den Test für einen zweiten Ausfall während der Wiedergabe. Der Produktcode und die Serverfristen bleiben unverändert. Die Ursache der früheren sporadischen Ausfälle unter Last ist offen.

## Prüfstand V433

V432 erreichte im ersten Browserlauf bei fehlendem Zeitdienst nur eine von drei erwarteten Anfragen. Der zweite Lauf erreichte das Ergebnis, überschritt aber das Zeitlimit beim Anzeigen einer Zeitkarte. [V433](street-qa.md#v433) trennt die Anproben beider Testkonten von der Zeitmessung und den PNG-Export von den Einzelreplays. Die beiden Ursachen sind durch diese Beobachtungen allein nicht belegt. Die App blieb seit V432 unverändert.

## Prüfstand V432

Bei einer fehlgeschlagenen Freigabeprüfung sprang die eigene Wiederholung auf null. Im [isolierten 1v1-Vergleich](street-qa.md#v432) bleibt die eigene Zeit beim Wechsel zur Einzelspur erhalten. Nach manueller Prüfung öffnen sich die Bahnen pausiert an der zuletzt betrachteten Stelle. Der frühere sporadische Ausfall der Prüfung unter Last ist damit nicht geklärt.

Lokal bestanden 2.705 Tests in 420 Dateien, 71 iOS-Projektprüfungen, 54 Python-Tests, zehn API-Tests im Prozess, TypeScript und beide Builds.

Alle sechs Prüfungen von V431 bestanden, darunter der [vollständige Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50242928097/job/154959591405). Die iOS-Vorbereitung 1.1 (1211) enthielt keinen Upload. Für die echte Nutzung fehlen weiterhin die Wiederherstellung des Bestands auf einem getrennten System, die Serverfreigabe und die Abnahmen auf Geräten.

## Prüfstand V431

[Browserprüfung](street-qa.md#v431) nach zwei Abbrüchen des gesamten Auftrags bei 26 Minuten. Die Vergleiche beider Runner bestanden in diesen beiden Läufen. Im zweiten Lauf lag NeonRush nach 5,250 s aus beiden Perspektiven 4,5 m vorn. Die gemeinsame Sichtprüfung zeigte die gewählten Körper, Frisuren, Visiere und Outfits. Die feinen Gesichtsdetails im kleinen 1v1 bleiben auf dem Gerät zu beurteilen.

Der erste Durchgang verlor die Freigabe beim Sprung zum Zieleinlauf. Die Gegenspur verschwand wie vorgesehen. Die Ursache des Abbruchs unter Last ist offen. Alle Änderungen in V431 betreffen die Ablaufprüfung und Dokumentation. Der vorbereitete iOS-Stand 1.1 (1210) aus V430 war kein Upload.

## Prüfstand V430

Im [ersten Browserlauf V429](https://github.com/Tokioace/Runnit/actions/runs/50231933715/job/154923766237) blieb das Stadion über dem Sieg leer, obwohl die eigene Kopfkachel bereits sichtbar war. Der Testlauf mit absichtlich veraltetem Bildspeicher zeigte auch eine Zeitüberschreitung beim Auslesen der sichtbaren Zeit. Die Ursache der Verzögerung ist offen. [V430](street-qa.md#v430) zeichnet bei fehlendem Bild im aktiven 1v1-Ergebnis nur das benötigte Porträt und verwendet es auch für die Kachel.

Lokal bestanden 2.703 Tests in 420 Dateien, 71 iOS-Projektprüfungen, 54 Python-Tests, zehn paketierte API-Tests im Prozess, TypeScript und beide Builds. Die Bildschirmprüfung im Browser und die Leistung auf echten iPhones gesondert bewerten.

## Prüfstand V429

Im [zweiten Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50231933715/job/154925212605) auf demselben Commit bestanden der Upgrade-Test und der 60-m-Vergleich. Bei 5,25 s zeigten beide Testkonten 2,9 m Vorsprung für NeonRush. Auf derselben Zeitachse holte AeroPilot auf. Alle sechs GitHub-Prüfungen waren anschließend erfolgreich. Die iOS-Projektvorbereitung 1.1 (1209) umfasste keinen signierten Upload.

Die [Offline-Auswertung](gps-field-validation.md#v429) weist unmögliche GPS-Zielintervalle und Spitzengeschwindigkeiten vor dem Vergleich zurück. Ein verändertes Duplikat mit einem Zielintervall von 1 ms darf in keiner Reihenfolge als fehlerfreier Gleichstand zählen. Die signierten Geräteprüfungen und unabhängigen Referenzsprints bleiben offen.

Die [isolierte Wiederherstellung auf V428](https://github.com/Tokioace/Runnit/actions/runs/50229383327/job/154915525579) bestätigte die synthetischen 951-Daten. Der Vergleich erkannte Änderungen an Berechtigungen, Funktionen, Trigger, Index und Sequenz. Die Umstellung lehnte alle drei unvollständigen Duellsperren vor der Änderung ab. Der reale Datenbestand wurde weder gesichert noch verändert.

Lokal bestanden 2.700 Tests in 419 Dateien, darunter 55 Tests der Feldauswertung. Zusätzlich bestanden 71 iOS-Projektprüfungen, 54 Python-Tests, zehn paketierte API-Tests, TypeScript und beide Builds.

## Prüfstand V428

Am 18. Dezember erfüllte RUNNIT-BETA bei der rein lesenden Katalogprüfung alle 18 verschärften [Eingangskriterien](fresh-database-rehearsal.md#v428) des bisherigen 951-Standes. Es wurden keine Nutzerdaten abgefragt und keine Änderungen am Dienst ausgeführt. Der nächste Nachweis ist eine geprüfte Wiederherstellung des echten Bestands auf einem getrennten System unter Schreibpause. Die Freischaltung für 60 m und das gemeinsame Replay auf dem Dienst bleiben offen.

Der [Browserlauf V427](https://github.com/Tokioace/Runnit/actions/runs/50226135360/job/154904979819) bestand den 60-m-Vergleich einschließlich Unterbrechung, erneuter Freigabeprüfung, Überholen im engen Vollbild und Widerruf. Auf beiden Testprofilen war bei 5,25 s derselbe Vorsprung von 5,7 m sichtbar. Der [geschützte Webstand](https://runnit-street-rivals-preview-lq6w57lrn-tokioaces-projects.vercel.app/city/runner) verwendet fiktive Konten. Alle elf Quelldateien der Bereitstellung stimmen mit dem Paket überein. Die iOS-Vorbereitung V427 bestätigte lediglich die Eingabedaten für 1.1 (1207).

Lokal bestanden 2.696 Tests in 419 Dateien, 71 iOS-Projektprüfungen, 54 Python-Tests, zehn paketierte API-Tests, TypeScript und beide Builds. In der isolierten Datenbankprüfung auf die separaten Meldungen für die Inventur und die abgewiesenen Duellsperren achten.

## Prüfstand V427

Im [V426-Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50224784001/job/154900576202) waren die eigene Spur bei HTTP 502 und beide Profilmodelle nach erneuter Prüfung sichtbar. Später fiel beim Überholen auf 320 × 568 die Freigabeprüfung unerwartet aus. [V427](street-qa.md#v427) begrenzt die wiederholte Übergabe von Bildern an einen ausgelasteten Grafiktreiber. Das Verhalten beim Überholen, Pausieren und Widerrufen erneut im Browser und auf den Zielgeräten prüfen.

Lokal bestanden 2.696 Tests in 419 Dateien einschließlich 36 Prüfungen der Wiedergabezeit, 71 iOS-Projektprüfungen, 52 Python-Tests, zehn paketierte API-Tests, TypeScript und beide Builds. Die Projektvorbereitung auf V426 lieferte ausschließlich die Eingabedaten für 1.1 (1206). Kein Geräte- oder TestFlight-Nachweis.

## Prüfstand V426

Der [1v1-Test](street-qa.md#v426) unterbricht eine laufende Freigabeprüfung im Vollbild. Beide Konten behalten ihren eigenen Look. Der Test verlangt beim Wiederherstellen die tatsächlichen Modell- und Farbwerte beider Bahnen. Im Ergebnisbildschirm kann React bei identischen Serverdaten die bisherige Anzeige weiterverwenden. Sitzungs-, Freigabe- und Ergebnisprüfungen laufen unverändert.

Der [zweite Versuch auf V425](https://github.com/Tokioace/Runnit/actions/runs/50217966969/job/154892717507) bestand den isolierten 60-m-Vergleich. Lokal bestanden auf V426 2.694 Tests aus 419 Dateien, 71 iOS-Projektprüfungen, 52 Python-Tests, zehn paketierte API-Tests, TypeScript und beide Builds. Die beiden Unterbrechungsbilder im neuen Browserlauf prüfen.

Am 18. Dezember fehlen laut reiner Katalogabfrage auf RUNNIT-BETA weiterhin `runnit_sprint_capability()` und `duel_replay`. Das Projekt hat keinen separaten Datenbankbranch. Keine Serveränderung. Die geprüfte Wiederherstellung des gemischten Bestands, eine abgesicherte Schreibpause, signierte iPhone-Tests und die Verfügbarkeit für dieselben Tester bleiben offen.

## Prüfstand V425

[Im Gastprofil](street-qa.md#v425) die eigenen Ausstattungsdetails neben der Figur zeigen. Bei unbekanntem Look die Lesestörung melden. Den Wechsel zu privaten Kontowerten und den Platz bis zum Dock in fünf Bildschirmgrößen prüfen.

Lokal bestanden 2.691 Tests in 418 Dateien, 71 iOS-Projektprüfungen, 52 Python-Tests, zehn paketierte API-Tests, TypeScript und beide Builds.

## Prüfstand V424

[Alle sechs Prüfungen](https://github.com/Tokioace/Runnit/commit/a5ccbb535f67f7fd8d7a3f7c9b79fe676418f6e4) bestanden. Im synthetischen 60-m-Vergleich zeigte die [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/50215467611/job/154870008186) in beiden Perspektiven bei 5,250 s dieselbe Führung von 4,7 m für NeonRush. Das geprüfte SQL-Paket entspricht den versionierten Quellen und wurde nur isoliert getestet.

Die [geschützte Webvorschau](https://runnit-street-rivals-preview-k4wted7fx-tokioaces-projects.vercel.app/city/runner) verwendet V424. Der [Test mit persönlichem Ghost](https://github.com/Tokioace/Runnit/actions/runs/50215467611/job/154870008692) bestätigte beide Ziele im kleinen und großen Replay. Die [iOS-Vorbereitung 1.1 (1204)](https://github.com/Tokioace/Runnit/actions/runs/50215467619) hat die Projekteingabe geprüft. Es gab keine Signierung und keinen TestFlight-Upload.


[Profil und Zieleinlauf](street-qa.md#v424). Für Gast und Konto dieselbe Profilkomponente im Kopf und auf dem Podium verwenden. Das Kontobild bleibt im privaten Editor erhalten. Im direkten Vergleich von Ghost und 1v1 beide Ziele auch ohne Vollbild über die Namen ansteuern. Der gemeinsame Zeitregler reicht bis zum späteren Ziel.

Lokal bestanden 2.691 Tests aus 418 Dateien, 71 iOS-Projektprüfungen, 52 Python-Tests, zehn paketierte API-Tests, TypeScript und beide Builds. Die neuen Gastansichten auf vier Bildschirmgrößen und die beiden Ziele im kompakten Replay in Chromium prüfen. Für die externe Beta bleiben die reale Serverumstellung für 60 m, die signierte Geräteprüfung und die Verteilung offen.

## Prüfstand V423

Alle sechs Prüfungen des [V423-Commits](https://github.com/Tokioace/Runnit/commit/6b3bb4386652b7d628e5038fdf04e3775c3728c3) bestanden. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50212945270) prüfte den Übergang von 951, die zwei Profilmodelle und den persönlichen Ghost. [iOS 1.1 (1203)](https://github.com/Tokioace/Runnit/actions/runs/50212945408) hat eine geprüfte Projekteingabe, keine signierte Installation.

[Web-Ghost](street-qa.md#v423) mit der eigenen Spur vom Countdown vergleichen. Der lokale Test mit dem echten Web-Testdienst bestätigte den eingeschränkten Speicherinhalt auch nach einer zweiten Übertragung. Vor der zusätzlichen Browserprüfung bestanden 2.691 lokale Tests, 71 iOS-Projektprüfungen, 52 Python-Tests, zehn API-Tests, TypeScript und beide Builds.

Die [geschützte V422-Demo](https://runnit-street-rivals-preview-hb7f7c9e4-tokioaces-projects.vercel.app/city/runner) verwendet ausschließlich Testdaten. Im selben Tab speichern und über Profil und Meine Rennen einen 60-m-Lauf wählen. Alle sechs GitHub-Prüfungen von V422 bestanden. Die [City-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50202430132/job/154826760465) zeigte Zoe in beiden eigenen Bahnen und JonasM als 1v1-Gegner und benannten Ghost. Für [iOS 1.1 (1202)](https://github.com/Tokioace/Runnit/actions/runs/50202430158) wurde die Projekteingabe vorbereitet. Signierung, Installation auf iPhones und Apple-Verteilung sind offen.

## Prüfstand V422

[City und Kontoverlauf](street-qa.md#v422) nutzen das eigene Zielporträt bei aktuellen Sprints. In der fiktiven City gibt es fünf Vergleiche mit eigenen Spuren. Der [V421-Browsertest](https://github.com/Tokioace/Runnit/actions/runs/50192607818) prüfte das 60-m-Duell mit beiden Testkonten erfolgreich und wurde nach den Kartenprüfungen am Gesamtlimit abgebrochen. Fünf weitere GitHub-Prüfungen bestanden. Für V422 bestanden lokal 2.690 Tests aus 418 Dateien, 71 iOS-Projektprüfungen, 52 Python-Tests, zehn paketierte API-Tests, TypeScript und beide Builds.

[Manuelle Pause](street-qa.md#v422) synchronisiert den letzten Uhrstand vor dem Anhalten mit den sichtbaren Bahnen. Die [V421-Projektprüfung](https://github.com/Tokioace/Runnit/actions/runs/50192607796) bestätigte die Eingabe für 1.1 (1201). Die physische Prüfung auf zwei iPhones und der signierte Upload stehen aus.

[90 historische Grafikdateien](street-studio.md#v421) werden im Build ausgelassen. Die geschützte [Webdemo V420](https://runnit-street-rivals-preview-cv2ysw16y-tokioaces-projects.vercel.app/city/runner) zeigt bereits die aktuellen Profilmodelle. Sie verwendet flüchtige Demo-Einstellungen im selben Tab. Die native V420-Projektprüfung 1.1 (1200) erzeugte nur die Eingabe für den weiteren Build. Kein Apple-Upload.

[City und Grafikprüfung](street-studio.md#v420) verwenden dieselben Körper wie der Creator. Die reguläre App und die Webdemo prüfen beim Build die tatsächlich eingebundenen Module. [V419](https://github.com/Tokioace/Runnit/actions/runs/50190376174) stoppte bereits beim Speichern im Creator, bevor der Klick im Replay geprüft werden konnte. Die unabhängigen Grafikprüfungen der beiden Testkonten laufen nun nacheinander auf der geteilten Software-GPU. Der 1v1-Lauf und das gemeinsame Replay bleiben parallel.

[Profil und Zeitspur](street-qa.md#v419) mit einem wiederhergestellten Look ohne gültiges Bild prüfen. Für Lobby, Countdown und Ergebnis darf ein schon auf Home oder im Profil erzeugtes Porträt bis zum Ende dieser Anmeldung verwendet werden. Keine zusätzliche GPU-Arbeit beim Start. Im großen Einzelreplay bei Grafikausfall nur den Positionszeiger auf der Zeitleiste und einen kurzen Hinweis anzeigen.

Der [Browserlauf V417](https://github.com/Tokioace/Runnit/actions/runs/50188097589) lieferte beide neuen Profile und deren 60-m-Replays. Beim Sprung zur mittleren Zwischenzeit während der Wiedergabe lief das Klickzeitlimit ab. [V418](street-qa.md#v418) begrenzt ausstehende Zeichenaufträge auch beim Einzelmodell. Die Ursache des Timeouts ist damit noch nicht nachgewiesen.

Die [Offline-Auswertung](gps-field-validation.md#v417) zählt wiederholte identische Browseraufnahmen auch nach Korrektur der Referenzzeit als nicht auswertbar. [V416](https://github.com/Tokioace/Runnit/commit/4c006807fb2556dc284ea01a29b94dbbdc9d7968) und V417 waren gemeinsam im Browserlauf enthalten. Erneut auf beide Profilmodelle, die Rückkehr zur Gastansicht und den Ghost-Fokus achten. Die reale 60-m-Umstellung, die Abnahme auf iPhones, der signierte Build und der Nachweis für die externe Testgruppe stehen aus.

## V416

[Profilfarben](street-studio.md#v416) für Capri und weiße Akzente sowie [Anmeldung und Ghost-Fokus](street-qa.md#v416) in der regulären App prüfen. [V415](https://github.com/Tokioace/Runnit/commit/e45b344393f0f31da277e803bccd91ddf63d34c0) bestand 2.670 lokale Tests, 71 iOS-Projektprüfungen, 52 Python-Tests und zehn paketierte API-Tests. Der 60-m-Vergleich und die Kontoübernahme bestanden, der Browserlauf stoppte beim Ghost-Fokus. [iOS 1.1 (1196)](https://github.com/Tokioace/Runnit/actions/runs/50186333706) wurde nur vorbereitet.

## V415

Die [Gastansicht nach der Abmeldung](street-qa.md#v415) gehört zur Prüfung des Kontowechsels. [V414](https://github.com/Tokioace/Runnit/actions/runs/50184668394) bestand den 60-m-Vergleich beider Profilfiguren und die Kontrolle der verdeckten Profilansicht. Die nachfolgende Prüfung meldete eine unerwartete Anfrage. Lokal bestanden 2.670 Tests, 71 iOS-Projektprüfungen, 52 Python-Tests und zehn paketierte API-Tests. [iOS 1.1 (1195)](https://github.com/Tokioace/Runnit/actions/runs/50184668351) wurde vorbereitet. Die echte Datenbank und die TestFlight-Verteilung blieben unverändert.

## V414

Die [Start- und Sitzungsprüfung](street-qa.md#v414) ergänzt die Rückkehr aus dem Seiten-Cache. [V413](https://github.com/Tokioace/Runnit/commit/3430af7627f7ae85450256cd64c1387cdee7db31) bestand 2.667 lokale Tests, 71 iOS-Projektprüfungen, 52 Python-Tests und zehn paketierte API-Tests. Der Browserlauf scheiterte beim Zeitabgleich. [iOS 1.1 (1194)](https://github.com/Tokioace/Runnit/actions/runs/50183818790) wurde nur vorbereitet.

## V413

Die [erneute Sitzungsprüfung](street-qa.md#v413) schützt gespeicherte Profilbilder und Zeiten, wenn eine Seite im Cache die Abmeldung verpasst. Laufende Prüfungen aus der vorherigen Ansicht dürfen die Identität nicht wiederherstellen. Das GPS-Labor bezieht seine Gehkalibrierung direkt aus der zentralen Sitzung und verwirft den lokalen Bericht beim Kontowechsel.

[V412](https://github.com/Tokioace/Runnit/commit/1acdbeb224c2e71855ef421b9265b85727476890) bestand 71 iOS-Projektprüfungen, 52 Python-Tests und 2.661 lokale Tests. [iOS 1.1 (1193)](https://github.com/Tokioace/Runnit/actions/runs/50183073827) wurde vorbereitet. Ein signierter Build wurde nicht ausgelöst.

## V412

Der [Signaturabgleich](ios-native-preview.md#v412--signatur-des-testflight-exports) gilt auch für das neue IPA vor dem Upload. Die schreibgeschützte Katalogprüfung von RUNNIT-BETA am 17. Dezember fand weiterhin weder `runnit_sprint_capability()` noch `duel_replay`. Keine Änderung am Server.

[V411](https://github.com/Tokioace/Runnit/commit/2a7e662dc159d32c2821ccf32e22f77b96d50bcb) bestand alle sechs Prüfungen. Im [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50179989631) stimmten die RCB2-Körper und Looks von Zak und Zoe im Creator, beim Start, bei 30 m und nach Wiederherstellung des Grafikkontexts überein. Beide Perspektiven des synthetischen 1v1 zeigten bei 5,25 s denselben Vorsprung von 4,8 m. Beim Wechsel der Stadionfigur blieben 1,44 s erhalten. [iOS 1.1 (1192)](https://github.com/Tokioace/Runnit/actions/runs/50179989520) wurde ausschließlich vorbereitet.

## V410

Die [Körperwahl im Profil](street-studio.md#v410) gilt auch für individuelle Kleidung. V408 und V409 konnten denselben alten Körper an mehreren Stellen zeigen. Der [Vergleich](street-qa.md#v410) muss deshalb zusätzlich die tatsächlich gezeichneten Modelldaten verifizieren.

Alle sechs ausgeführten Prüfungen von [V409](https://github.com/Tokioace/Runnit/commit/5cf356a1c292d2b33897eae0a81d7bbb4b04acce) einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50176863591) bestanden. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/50176863725) erzeugte die Eingaben für 1.1 (1190). Zwei CodeQL-Hinweise zu Leerzeichen und automatischer Semikolonsetzung wurden in V410 bearbeitet. Kein Upload und keine Änderung an der Beta-Datenbank.

## V409

[Einheitliche Modellwahl](street-qa.md#v409) für Vorschaubilder und Stadion einschließlich der 3D-Einstellung im bisherigen Vorspann. Die redaktionellen Bilder von Zak und Zoe bleiben erhalten. Kein neuer Film. Keine neue Speicherung oder Änderung an Rennwerten.

[V408](https://github.com/Tokioace/Runnit/commit/396950d5a04b2ef9409d3aee75be56b137c7c050) bestand lokal 2.647 Tests, 67 iOS-Projektprüfungen, 52 Python-Tests und zehn paketierte API-Tests. Der [iOS-Lauf](https://github.com/Tokioace/Runnit/actions/runs/50174910122) bereitete 1.1 (1189) vor. Kein signierter Build. Das [SQL-Paket](https://github.com/Tokioace/Runnit/actions/runs/50174910565) stimmte mit dem geprüften Quellstand überein. Der Dienst für die echte Beta wurde nicht verändert.

## V408

[Profilmodell im Replay](street-studio.md#v408). Die eigene Figur und der Ghost verwenden dasselbe Profil. Ein fremder Look setzt die Freigabe des Gegners voraus. Der Vergleich umfasst den gezeichneten Körper und die Materialdaten. Zeitmessung, gespeicherte Resultate und die Vertragsprüfung für 60 m bleiben unverändert.

[V406](https://github.com/Tokioace/Runnit/commit/2dc93ff01b47a4f13b7a3ed2ee5372fe9ee02fd6) bestand alle sechs ausgeführten Prüfungen einschließlich [Browser](https://github.com/Tokioace/Runnit/actions/runs/50171287022), [SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50171286962) und [iOS-Vorbereitung 1.1 (1188)](https://github.com/Tokioace/Runnit/actions/runs/50171287145). Die visuelle Abweichung blieb dabei unentdeckt. Kein Apple-Upload und keine Änderung an der Live-Datenbank.

## V406

[Die modulare Laufkleidung](street-studio.md#v406) übernimmt für die Beine das Muster aus dem Creator. Auch der Zwischenstand nach dem Zieleinlauf soll keine fremde Person zeigen. Alle sechs Abläufe unter V405 bestanden. [V405 im Browser](https://github.com/Tokioace/Runnit/actions/runs/50169045141) erreichte in der regulären App mit synthetischem Dienst die Freischaltung in der Rangliste, die lokale Nachsicherung der Zielzeit und den Vergleich beider Teamprofile. [iOS 1187](https://github.com/Tokioace/Runnit/actions/runs/50169045102) ist ein geprüfter unsignierter Projekteingang. Die [SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50169045152) betrifft ein isoliertes System.

## V404

[Prüfablauf](street-qa.md#v404) für den Wechsel zur bestätigten 60-m-Wertung in derselben Rangliste, eine fehlgeschlagene lokale Sicherung und die Profilbrillen im Ersatzbild. Der [Widerruf](duel-replay.md#v404) erreicht weitere offene Ansichten derselben Sitzung. Für die reale Beta fehlen weiterhin der Wiederherstellungsnachweis und die kontrollierte Serverumstellung.

Bei [V403](https://github.com/Tokioace/Runnit/commit/2b8a8d1e936e71d2d2fe14fe1f804640231a3229) waren alle sechs Abläufe erfolgreich, darunter [Chrome](https://github.com/Tokioace/Runnit/actions/runs/50164399396) mit dem Überholen bei 320 Pixeln, die [isolierte SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50164399331) und die unsignierte [iOS-Vorbereitung 1185](https://github.com/Tokioace/Runnit/actions/runs/50164399335).

## V403

[Zwei 3D-Bahnen unter Last](street-qa.md#v403). In [V402](https://github.com/Tokioace/Runnit/actions/runs/50162878749) stimmten die neuen lokalen Porträts beider Konten mit den Replay-Figuren überein. Im kleinen Vollbild wurde die gegnerische Spur entfernt, als die Freigabeprüfung während der Wiedergabe scheiterte. Auch im Gast-Tutorial scheiterte die Browserprüfung an einem unerwarteten POST. Die bisherigen Protokolle belegen die Endpunkte und Ursachen nicht vollständig. Datenbankprobe und iOS-Vorbereitung 1.1 (1184) bestanden, keine offenen CodeQL-Kommentare.

## V402

[Lokales Zielbild](street-qa.md#v402). Im [60-m-Browservergleich V401](https://github.com/Tokioace/Runnit/actions/runs/50160836431) behielten beide Konten bei 5,250 s ihre Farben und Brillen in beiden Perspektiven. Die großen Ergebnisfotos darüber zeigten andere Personen. Nun stammen die Porträts aus dem eigenen Creator. Eine unpassende Aufnahme bleibt verborgen. Auch beim Laden der vier lokalen Laufbildfolgen soll keine Ersatzzeichnung aufblitzen.

## V401

[Profil und gemeinsame Wiederholung](duel-replay.md#v401). Bisher erhielt der Rivale im 1v1 einen lokal gewählten Ersatzlook. Individuelle Outfits ohne passende Bildfolge zeigten in der kleinen Ansicht eine vereinfachte Zeichnung. Beide Ansichten sollen dieselben Einstellungen für Zak, Zoe und modulare Runner verwenden. Nur die bestätigte Freigabe für dieses Rennen darf das gegnerische Aussehen liefern.

[V400](https://github.com/Tokioace/Runnit/commit/910481795f947d984b6ccf8cab43ef0d504cc0c8) bestand alle sechs Workflows einschließlich der [isolierten SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50157968815) mit Abweichungen bei Laufzeit, Berechtigung und Sitzung und der [unsignierten iOS-Vorbereitung 1.1 (1182)](https://github.com/Tokioace/Runnit/actions/runs/50157968829). Der reguläre Build zeigte in Chromium nach bestätigter Testantwort das Erstellen und Beitreten über 60 m bei 320 und 390 Pixeln. Live-Datenbank und TestFlight blieben unverändert.

## V400

[60-m-Wege](street-qa.md#v400) und [Abgleich einer getrennten Wiederherstellung](fresh-database-rehearsal.md#v400). Bei fehlender Bestätigung erhalten die Einstiege die Distanz. Für die Sicherungsprobe müssen auch Abweichungen bei gleicher Zahl von Läufen auffallen.

[V399](https://github.com/Tokioace/Runnit/commit/cdb49febae9efa13082ff8f38eeded7075178c89) bestand alle sechs Workflows. [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50155664003) bestätigte bei beiden Testkonten nach verlorener Ready-Antwort denselben Start und den Weg bis zur Rangliste. Der reguläre Build zeigte mit synthetischen Antworten auf 320 und 390 Pixeln die aktive 60-m-Rangliste und beide Duellzugänge. [Isolierte SQL-Prüfung](https://github.com/Tokioace/Runnit/actions/runs/50155664040) und [unsignierte iOS-Vorbereitung 1.1 (1181)](https://github.com/Tokioace/Runnit/actions/runs/50155663839) bestanden. Die gehostete Vorprüfung bestätigte weiterhin alle 18 Eingangsmerkmale des Altstands, keine offenen Duelle zum Prüfzeitpunkt und keinen Freigabeendpunkt. Eine verifizierte Sicherung, getrennte Wiederherstellung und Schreibpause fehlen weiterhin.

## V399

[60-m-Start und Ziel](street-qa.md#v399). [V398](https://github.com/Tokioace/Runnit/commit/189ffba90a061039f815f17a5196079111bbbb65) bestand fünf von sechs Workflows einschließlich [SQL](https://github.com/Tokioace/Runnit/actions/runs/50154241236) und [unsignierter iOS-Vorbereitung 1.1 (1180)](https://github.com/Tokioace/Runnit/actions/runs/50154240590). Im [Browser](https://github.com/Tokioace/Runnit/actions/runs/50154240921) fanden beide Konten den gemeinsamen Start nach verlorenen Ready-Antworten. Die Prüfung des Abschlusses lief in ein Zeitlimit. V399 trennt die Aufnahmen der Umschaltung von der Rennprüfung und beseitigt eine mögliche gegenseitige Blockade im Test. Die Einzelansicht eines offenen Duells zeigt mehr von der Bahn. Die gemeinsame Beta benötigt weiterhin die kontrollierte Umstellung des Servers.

## V398

[Umschaltung im vorhandenen Client](street-qa.md#v398) und [Kontrollen bei der Zielwertung](fresh-database-rehearsal.md#v398). Der Nutzer hat die Freischaltung ausdrücklich beauftragt. Die URL des gemeinsamen Servers wählt die Prüfung beim Start. Für ein 60-m-Duell gilt die erfolgreiche Antwort des umgestellten Servers. Keine gespeicherte Freigabe, keine Änderung der Distanz und keine neue App.

Am 17. Dezember ergaben sich auf RUNNIT-BETA bei der lesenden Kontrolle keine offenen oder gematchten Duelle. Alle 18 Merkmale des alten Eingangsstands einschließlich Sperrrechten und Volatilität stimmten, der neue Endpunkt fehlte. Diese Momentaufnahme sichert kein Wartungsfenster. Für die echte Umstellung fehlen der Wiederherstellungsnachweis für den gemischten Datenbestand und die abgesicherte Schreibpause.

Lokal bestanden TypeScript, beide Builds, 2.606 Tests in 410 Dateien, 49 Python-Tests, 67 iOS-Projektprüfungen und 10 paketierte API-Tests. Die reale Rollenprüfung zeigt noch das Tabellenrecht DELETE für angemeldete Konten auf public.duels. Das ist keine Aussage über löschbare Zeilen, da zusätzlich RLS gilt. Die Upgrade-Probe bildet den Altstand ab und entzieht genau dieses Recht ohne Datenlöschung.

[V397](https://github.com/Tokioace/Runnit/commit/72e11e3b4014acced9d059842504ba0053581226) bestand alle sechs ausgeführten GitHub-Workflows einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50151818869/job/154651210908), [SQL-Parallelprobe](https://github.com/Tokioace/Runnit/actions/runs/50151819369/job/154651214021) und [iOS-Vorbereitung 1.1 (1179)](https://github.com/Tokioace/Runnit/actions/runs/50151819109/job/154651212198). Die Sitzung wurde nach der Wartezeit erneut geprüft. Die zweite gültige Bestätigung ließ zehn Sekunden bis zum Start. Keine Aussage über Geräteverzögerungen oder Verteilung.

### V397

[Alle sechs Aktionen eines Kartenduells](street-qa.md#v397) verwenden bei Supabase die Anmeldung, aus der die Anfrage stammt. Auf dem vorbereiteten Server muss eine gültige zweite Bereitschaft nach Wartezeit weiterhin zehn Sekunden bis zum Start lassen. [Parallelprobe](fresh-database-rehearsal.md#v397) und stille Nahsuche bleiben von echten Geräteaufnahmen getrennt.

Lokal bestanden beide Builds, TypeScript, 2.600 Tests in 409 Dateien, 47 Python-Tests, 67 iOS-Projektprüfungen und 10 paketierte API-Tests. Auch die erweiterte rein lesende Prüfung des echten alten Eingangsstands ergab am 17. Dezember 18 von 18. Das umfasst die bereits vorhandenen Sperrrechte des Funktionsbesitzers. Die aktualisierten Funktionen sind dort noch nicht installiert.

[V396](https://github.com/Tokioace/Runnit/commit/37af7bf0549123148af13054e7ca10ea8eb7acda) bestand alle sechs GitHub-Workflows einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50148981203/job/154641193577), [isoliertem Mischbetrieb](https://github.com/Tokioace/Runnit/actions/runs/50148981448/job/154641193366) und [iOS-Projektvorbereitung 1.1 (1178)](https://github.com/Tokioace/Runnit/actions/runs/50148981283/job/154641209230). Keine Änderung des Beta-Servers und kein signierter Upload.

### V396

[Zielzeiten und Rückwechsel](street-qa.md#v396) sowie [gemischte Clients](fresh-database-rehearsal.md#v396). Wechselt das Konto zwischen Sitzungsprüfung und der internen Abfrage des SDK, darf der zweite Teilnehmer keine fremde Zeit erhalten. Die Rangliste erklärt bei altem Server die Einschränkung für 60 m. Solo und Ghost bleiben verfügbar.

Lokal bestanden TypeScript, beide Webbuilds, 2.591 Testfälle in 408 Dateien, 46 Python-Tests, 67 iOS-Projektprüfungen und 10 paketierte API-Tests. Die neue SQL- und Browserprobe läuft separat auf GitHub.

[V395](https://github.com/Tokioace/Runnit/commit/729c35e2ed3317727ff76e9874feed2910b898b2) bestand alle sechs ausgeführten GitHub-Workflows einschließlich [SQL](https://github.com/Tokioace/Runnit/actions/runs/50144068259/job/154623851568), [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50144068239/job/154623851319) und [unsignierter iOS-Vorbereitung 1.1 (1177)](https://github.com/Tokioace/Runnit/actions/runs/50144068468/job/154623852243). Die echte Datenbank entspricht weiter dem alten Eingangsstand. Geschützter Merge, Geräteprüfung und TestFlight bleiben offen.

### V395

[Globale und regionale Elo-Wertung](fresh-database-rehearsal.md#v395--global-and-regional-elo-for-the-60-m-transition). Die archivierten Elo-Funktionen enthalten zwei weitere Distanzfilter. Auf RUNNIT-BETA stimmten am 17. Dezember um 19:54 UTC alle 18 Merkmale der erweiterten Eingangsprüfung mit dem alten Kontenstand überein. Das Upgrade wurde dort nicht ausgeführt. Deshalb bleiben 60-m-Duelle und Ranglisten auf dem bisherigen Dienst gesperrt. Lokal 2.581 Tests in 406 Dateien, TypeScript, beide Builds, 67 iOS-Projektprüfungen, 46 Python-Tests und zehn paketierte API-Tests bestanden.

[V394](https://github.com/Tokioace/Runnit/commit/d7b270dfd9a1568b6c2a84b7bc404b05f7557c1b) bestand fünf GitHub-Prüfungen einschließlich der [unsignierten iOS-Vorbereitung 1.1 (1176)](https://github.com/Tokioace/Runnit/actions/runs/50142530538/job/154618395632). Im [Browser](street-qa.md#v395--wiederaufnahme-des-60-m-duells) war die eigene Bahn nach der Wiederaufnahme nicht mehr erreichbar.

### V394

[Unbestätigter Widerruf](duel-replay.md#v394--widerruf-bei-ausbleibender-antwort) und [Vorsprung im Vollbild](street-qa.md#v394--vorsprung-im-vollbild). Drei der neuen Regressionstests schlugen mit der früheren Logik fehl. Alle 14 Tests der Freigabeansicht bestehen nach der Änderung. Lokal 2.581 Tests in 406 Dateien, TypeScript, beide Builds, 67 iOS-Projektprüfungen, 44 Python-Tests und zehn paketierte API-Tests bestanden.

[Katalogprüfung der Replay-Rechte](duel-replay.md#installation-und-berechtigungen-prüfen) auf RUNNIT-BETA am 17. Dezember. Die vier erwarteten Funktionen, zwei Tabellen und der Sperrtrigger fehlen. Nur Metadaten gelesen. Keine Freigabe oder Installation.

[V393](https://github.com/Tokioace/Runnit/commit/abe0f42073fe1ab090ab831f358ed477fc900a73) hat das [unsignierte iOS-Projekt 1.1 (1175)](https://github.com/Tokioace/Runnit/actions/runs/50139969830/job/154609507154) und die [SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50139970223/job/154609509464) erfolgreich durchlaufen. 60 m bleiben auf dem bisherigen Kontendienst bis zum tatsächlichen Übergang für 1v1 und Ranglisten gesperrt.

### V393

[Status der gemeinsamen Wiedergabe](duel-replay.md#v393--fehlende-schnittstelle-bei-der-freigabe) bei fehlender Schnittstelle. Ohne Freigabe bleibt die eigene Spur direkt abspielbar. Eine ungeklärte Zustimmung bleibt widerrufbar. Die neue [60-m-Geräteprüfung](duel-two-device-recovery-matrix.md#60-m-im-1v1-auf-zwei-iphones) verbindet D04 bis D06 mit Replay, Wiederanmeldung und den fünf Zuständen der Ranglistenfreigabe. Lokal 2.576 Tests, TypeScript, beide Builds, 67 iOS-Projektprüfungen, 43 Python-Prüfungen und zehn paketierte API-Tests bestanden.

[V392](https://github.com/Tokioace/Runnit/commit/7148cc87e9852879904faaba9961b1129b893e42) bestand die [isolierte Übergangsprüfung](https://github.com/Tokioace/Runnit/actions/runs/50136032660/job/154595694259) einschließlich gemeinsamer Uhr, Einwilligung, Widerruf und beider TypeScript-Verläufe. Beim [60-m-Replay in Chromium](street-qa.md#zieleinlauf-während-der-wiedergabe) war der Dialog bei der Fehlerauswertung geschlossen. V393 trennt die Vollbildprüfungen der beiden angemeldeten Konten. Das [iOS-Prüfprojekt 1.1 (1174)](https://github.com/Tokioace/Runnit/actions/runs/50136032279/job/154595691982) ist unsigniert. Die Prüfung umfasst weder das Upgrade auf dem echten Ziel noch die Verfügbarkeit für TestFlight-Gruppen.

### V392

[Alte und neue Verlaufslogik](street-qa.md#v392--zwei-clients-und-ein-ergebnis) mit denselben SQL-Daten überprüfen. Der vorherige [PostGIS-Test](https://github.com/Tokioace/Runnit/actions/runs/50133284954/job/154586041269) hat den 60-m-Start, die überlappenden Zielmeldungen in 9,001 und 9,002 Sekunden, erneuten Abruf, Rekorde und Widerruf geprüft. Die Wiederherstellung muss jetzt auch ohne bereits installierte Sammelabfrage funktionieren. Der neue Test ergänzt den Serverzeitabgleich, die gemeinsamen Replays und die Auswertung durch den bestehenden und neuen TypeScript-Code.

Lokal 2.573 Tests in 406 Dateien, 67 iOS-Projektprüfungen, 43 Python-Prüfungen, 10 paketierte API-Tests, TypeScript und beide Builds bestanden. Die neue SQL-Aufgabe verwendet wie die übrigen verpflichtenden Workflows Node 22. Die Prüfung dafür erkannte zunächst einen abweichenden Workflow-Eintrag. Nach Korrektur den gesamten lokalen Testlauf wiederholt. Lokaler Modulvergleich mit erfundenen Testdaten, die Verknüpfung mit der Datenbank läuft getrennt in CI.

[V391](https://github.com/Tokioace/Runnit/commit/736a347b7a169d0513d1ab989288f05da7ba27be) erreichte fünf grüne Workflows einschließlich [iOS-Prüfprojekt 1.1 (1173)](https://github.com/Tokioace/Runnit/actions/runs/50133285108/job/154586041481). Die Kontoprobe war erfolgreich. Der Browserlauf für das [60-m-Replay](street-qa.md#zieleinlauf-während-der-wiedergabe) scheiterte beim Sprung zum Ziel. V392 stabilisiert die Trefferfläche und prüft die tatsächliche Ereignisfolge.

### V391

**60 m im 1v1 bleiben auf RUNNIT-BETA offen.** Am 17. Dezember entsprachen 16 von 16 Katalogmerkmalen dem alten Eingangszustand. Die Prüfung identifiziert die bisherige Logik. Deren Zielmeldung, Rangliste und Rekorde schließen 60 m aus. Die normale App schützt auf diesem Ziel vor einem Start ohne speicherbares Ergebnis. Die [Duellwahl und Kontoprobe](street-qa.md#v391--kontowechsel-und-duellwahl) ergänzen den alten Bildschirm. Die [neue isolierte Probe](fresh-database-rehearsal.md#v391--paired-60-m-finish-on-the-restored-copy) verwendet die vier historischen Funktionskörper aus Git und die unveränderten Prüfsummen. Eine Freigabe erfordert weiterhin gesicherte Wiederherstellung am Ziel, die genehmigte Umstellung, zwei Geräte und eine erneute Kontrolle im selben TestFlight-Kanal.

Lokal 2.573 Tests in 406 Dateien, 67 iOS-Projektprüfungen, 42 Python-Tests und zehn paketierte API-Tests bestanden. TypeScript sowie beide Builds erfolgreich. Die PostGIS-Ausführung und die Chromium-Probe laufen separat in CI.

[V390](https://github.com/Tokioace/Runnit/commit/f39d03d274c57b3484b4a9444d49a40d6bc4239d) bestand alle sechs Workflows einschließlich [Browser](https://github.com/Tokioace/Runnit/actions/runs/50130982215/job/154577913502) und [iOS-Prüfprojekt 1.1 (1172)](https://github.com/Tokioace/Runnit/actions/runs/50130981928/job/154577915800). Das [Paket der isolierten SQL-Probe](https://github.com/Tokioace/Runnit/actions/runs/50130982281) stimmt mit dem Quellstand überein. Kein TestFlight-Upload.

### V390

[Distanzwahl je Bahn](street-qa.md#v390--getrennte-distanzwahl-im-gemeinsamen-replay) im großen Ghost- und 1v1-Replay. Oben die Distanz des Vergleichslaufs wählen, unten die eigene. Beide Läufer bleiben auf einer gemeinsamen Zeitachse. [U09-Auswertung](ghost-native-acceptance.md#v390--plausibilität-der-web-bewegungsspur) schließt Widersprüche zwischen einer vorliegenden Bewegungsspur und dem gemeldeten Umfang aus beiden Schrittvergleichen aus. Lokal 2.570 Tests, 67 iOS-Projektprüfungen, 41 Python- und zehn paketierte API-Tests.

[V389](https://github.com/Tokioace/Runnit/commit/1b8ba44e852ea78c1cf97c61e004774bcfe7b33a) bestand alle sechs Workflows. [Vergleich](review/v389-training.webp) und [320-Pixel-Ansichten](review/v389-small.webp) aus der 951-Simulation mit [unsigniertem iOS-Prüfprojekt 1.1 (1171)](https://github.com/Tokioace/Runnit/actions/runs/50128287919/job/154568386908) und passendem [Paket der isolierten Datenbankprobe](https://github.com/Tokioace/Runnit/actions/runs/50128287854).

### V389

[Lokales Training und Distanzwahl](street-qa.md#v389--lokales-training-und-distanzwahl) für den bisherigen Dienst. Home zeigt für 60 m den örtlichen Ghost des angemeldeten Kontos oder den Solo-Einstieg. Beide Ranglisten lassen die gewählte Distanz stehen, ohne eine nicht unterstützte Abfrage zu senden. Kartendialog mit gesperrtem Start, lesbarem Hinweis und manueller Auswahl von 50 oder 100 m.

[V388](https://github.com/Tokioace/Runnit/commit/ace5a3811666eabbdd2d8455158e2aebe9700f9c) bestand die [unsignierte iOS-Vorbereitung 1.1 (1170)](https://github.com/Tokioace/Runnit/actions/runs/50127620126/job/154566037347). Die [erste Browserprobe](https://github.com/Tokioace/Runnit/actions/runs/50127620803/job/154566041521) brach beim sofortigen Auslesen von `aria-pressed` nach dem Tippen ab. Der erneute Test wartet auf die konkrete neue Auswahl und prüft anschließend auch die Verlinkung. Lokal 2.566 Tests in 405 Dateien, 67 iOS-Projektprüfungen, 41 Python- und zehn paketierte API-Tests.

### V388

[60 m auf dem bisherigen Server](street-qa.md#v388--60-m-auf-dem-bisherigen-server) bleiben für Solo und Ghost nutzbar. Es gibt keinen Kontoeintrag. Der beste Ghost bleibt auf Wunsch auf diesem Gerät. Die App verhindert hier neue 60-m-Duelle und unzulässige Schreibversuche. Für die vollständige externe Beta bleiben das nachgewiesene Server-Upgrade und die echten 60-m-Kontoläufe erforderlich. Lokale Prüfung mit 2.565 Tests, zwei regulären Buildvarianten, Street-Build, 67 iOS-Projektprüfungen, 41 Python-Tests und zehn paketierten API-Tests.

[V387](https://github.com/Tokioace/Runnit/commit/97cd25db3f66ae8d18aa8c45ac2b4353f64bcf98) bestand alle sechs Workflows einschließlich der abgelaufenen Testsitzung. [Sichtprüfung der Startuhr](review/v387-clock.webp). [iOS-Prüfprojekt 1.1 (1169)](https://github.com/Tokioace/Runnit/actions/runs/50124980375/job/154556807408) unsigniert. Das geprüfte Paket der [isolierten Datenbankprobe](https://github.com/Tokioace/Runnit/actions/runs/50124980384) stimmte mit den Quelldateien überein.

### V387

[Gerätezeit und Wiederanmeldung](street-qa.md#v387--gerätezeit-und-wiederanmeldung) ergänzen die regulären Abläufe für beide Läufer und für eine ältere, inzwischen abgelaufene Testsitzung. Der fehlende Zeitdienst auf der bisherigen Beta und die noch ausstehende Bestätigung der Keychain-Gruppe von 951 bleiben offen.

[V386](https://github.com/Tokioace/Runnit/commit/beaf21684ffbd1692ebe7bbc77de4e1c57f5cf12) bestand alle sechs ausgeführten Workflows. [Vergleich bei 320 Pixeln](review/v386-time.webp) und [Replay](review/v386-replay.webp) aus der [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/50119817985/job/154538688162). Das [iOS-Prüfprojekt 1.1 (1168)](https://github.com/Tokioace/Runnit/actions/runs/50119817956/job/154538687933) blieb unsigniert.

### V386

Die [Zielzeit im Replay](street-qa.md#v386--zielzeit-im-schmalen-replay) muss mit drei Nachkommastellen und Einheit auch bei 320 Pixel Breite in eine Zeile passen. Die [lokale U09-Auswertung](ghost-native-acceptance.md#v386--native-kurzversuche-mit-widersprüchlicher-spur) schließt widersprüchliche native Beobachtungen aus. Lokal bestanden 2.553 Tests in 403 Dateien, TypeScript, beide Builds, 67 iOS-Projektprüfungen, 41 Python-Tests und zehn API-Tests im Prozess. Keine neue Sensormessung und keine Änderung der Wertung.

[V385](https://github.com/Tokioace/Runnit/commit/dca454fec84cf6c76f12e26afe7bec7ff12b7223) bestand alle sechs Workflows. [Vergleich der Zielflaggen](review/v385-replay.webp) und [Abbruchmeldung](review/v385-abort.webp) aus der [Browserprobe](https://github.com/Tokioace/Runnit/actions/runs/50117089425/job/154529090642). [iOS 1.1 (1167)](https://github.com/Tokioace/Runnit/actions/runs/50117088923/job/154529088653) wurde ohne Signatur und Upload vorbereitet. Die historische App-ID und die Abnahmen auf iPhones stehen weiter aus.

### V385

Im großen Replay zeigen die [beiden Zielflaggen](street-qa.md#v385--beide-zieleinläufe-direkt-ansehen) jeden Zieleinlauf einzeln. Nach einem [Abbruch mit verlorener Antwort](street-qa.md#v385--duellabbruch-nach-verbindungsverlust) meldet die App den bestätigten Status ohne Schuldzuweisung. Die [lokale Prüfung für 951](ios-native-preview.md#historische-app-id-auf-dem-mac-prüfen) benötigt den signierten Originalexport. Lokal bestanden 2.549 Tests in 403 Dateien, TypeScript, beide Builds, 67 iOS-Projektprüfungen, 41 Python-Tests und zehn API-Tests im Prozess. Die Signaturtests simulieren die Apple-Werkzeuge. Gemeinsame 1v1-Spuren weiterhin nur in der isolierten Probe.

[V384](https://github.com/Tokioace/Runnit/commit/9db2b9740c0836270dd776a16c96c60d33ad29fa) bestand alle sechs Workflows. In der [Browserprobe](https://github.com/Tokioace/Runnit/actions/runs/50113257362) waren das Aufholen aus beiden Perspektiven und der Verbindungsverlust im Ziel nachvollziehbar. [iOS 1.1 (1166)](https://github.com/Tokioace/Runnit/actions/runs/50113257361/job/154515563863) wurde ohne Signatur und Upload vorbereitet. Auf iPhones bleiben die Kontinuität der Sitzung, Messabnahme und Duelle mit zwei Geräten offen.

### V384

[Überholen in Zeitlupe](street-qa.md#v384--überholen-in-zeitlupe) nutzt zwei ausreichend dichte Spuren im gemeinsamen Replay. [Neue Freigaben](duel-replay.md#v384--neue-freigaben-bei-unterbrochener-bereinigung) benötigen bereits für das Angebot einen aktuellen Bereinigungsnachweis. Das gemeinsame 1v1-Replay ist weiterhin nur in der isolierten Probe verfügbar. Lokal bestanden 2.548 Tests in 403 Dateien, TypeScript, beide Builds, 60 iOS-Projektprüfungen, 41 Python-Tests und zehn API-Tests im Prozess.

[V383](https://github.com/Tokioace/Runnit/commit/54f8e5a57a0bae172376953d11cdad2f9cdf2c5a) bestand alle sechs Workflows, einschließlich [PostGIS mit getrennten Verbindungen](https://github.com/Tokioace/Runnit/actions/runs/50111142296/job/154508121919). Das archivierte Paket stimmt mit dem Quellstand überein. 1.1 (1165) wurde ohne Signatur und Upload vorbereitet.

### V383

[Probe mit frischen Datenbankverbindungen](fresh-database-rehearsal.md#v383--reconnecting-after-upgrading-a-restored-copy). Die wiederhergestellte 951-Kopie erhält das Upgrade und einen neuen 60-m-Testlauf. Beide Clients sollen den historischen Lauf und beide Seiten des Duells weiter finden. Die generierte SQL-Prüfvorlage für den echten Bestand blieb bytegleich. Lokal bestanden 2.542 Tests in 403 Dateien, TypeScript, beide Builds, 60 iOS-Projektprüfungen, 41 Python-Tests und zehn API-Tests im Prozess.

[V382](https://github.com/Tokioace/Runnit/commit/4c9e5e74656e12fe86186ae8e9cdbe5bc3b08efd) bestand alle sechs Workflows. [Zak und Zoe im kleinen Creator](review/v382-creator.webp). Projektvorbereitung 1.1 (1164), kein Upload. Eine reale Wiederherstellung und ein Geräteupdate sind offen.

### V382

[1v1](street-qa.md#v382--1v1-nach-unterbrochener-bestätigung) unterscheidet einen verlorenen Speichernachweis von einer abgelehnten Messung. [Creator](street-qa.md#v382--standfläche-im-runner-creator) richtet das Podest auf kurzen Displays aus. Der [Signaturvergleich](ios-native-preview.md#v382--keychain-zugriff-beim-update-von-951) prüft vor einem Upload die historische Identität. Der unabhängige Beleg aus 951 steht aus. Lokal bestanden 2.542 Tests in 403 Dateien, TypeScript, beide Builds, 60 iOS-Projektprüfungen, 40 Python-Tests und zehn API-Tests im Prozess.

[V381](https://github.com/Tokioace/Runnit/commit/253857e2b5fcd7e5c180767ef27e94053332db15) bestand alle sechs Workflows. [Speicherstatus vor und nach dem Doppeltipp](review/v381-speicherstatus.webp). 1.1 (1163) wurde ohne Signatur und Upload vorbereitet.

### V381

[Speicherstatus nach dem Sprint](street-qa.md#v381--speicherstatus-nach-dem-sprint). Bei einer unterbrochenen Bestätigung kann der Läufer seinen gespeicherten Lauf gezielt prüfen. Ein passender Eintrag bestätigt Distanz und Zeit. Lokal bestanden 2.540 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, 40 Python-Tests und zehn API-Tests im Prozess. [V380](https://github.com/Tokioace/Runnit/commit/d0696462ecff3ae26999199010ee6b812b63aa02) bestand alle sechs Workflows. 1.1 (1162) wurde ohne Signatur und Upload vorbereitet. Der Datenbanktest nutzte synthetische Konten im isolierten Container. Der Nachweis einer Wiederherstellung auf dem Zielsystem steht aus.

### V380

[Verbindungsfehler am Ziel](street-qa.md#v380--verbindung-nach-dem-zieleinlauf). Bei Ausfall der Ergebnisabfrage bleibt der letzte bestätigte Stand sichtbar. Die private Auswertung trennt identische Berichte von vergleichbaren Versuchen. Die synthetische Datenbankprobe nutzt denselben 951-Ausgangsstand für Upgrade und Wiederherstellung. Lokal 2.539 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 40 Python-Tests zur Datenbankvorbereitung bestanden. Weiter offen sind insbesondere die Wiederherstellung des gehosteten Systems, die Umstellung und die signierten Geräteversuche.

### V379

[Profil auf kurzen Bildschirmen](street-qa.md#v379--profil-auf-kurzen-bildschirmen). Kompaktere Abstände bei zwei letzten Rennen. Lokal 2.536 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Der [Creator](review/v378-creator.webp) und das [Archiv](review/v378-archiv.webp) wurden in Chromium mit synthetischen Konten geprüft. Gerätemessungen, echte Umstellung und Freigabe der externen Beta bleiben offen.

### V378

[Trainingstage und Creator](street-qa.md#v378--trainingstage-und-creator). Archivzeiten sind sofort lesbar. Die Statistik trennt Trainingstage von Laufzahlen. Die Farbpalette im Creator nutzt den Platz über dem Menü auf kurzen Bildschirmen. Für 60-m-Replays prüft der isolierte SQL-Test beide Perspektiven und den Widerruf ohne 60-m-Kennung. Lokal 2.536 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Keine Umstellung der Beta-Datenbank oder der TestFlight-Gruppe.

### V377

[Duellliste und Bahnsuche](street-qa.md#v377--duellliste-und-bahnsuche). Die direkte Liste spart den ersten Kartenabruf. Bei Rückkehr zur Bahnsuche werden überholte Entfernungen und Bestätigungen verworfen. Der Fußwegdienst darf Anfragen mit Koordinaten nicht umleiten. Lokal 2.535 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Der [Datenschutzentwurf](legal-release-drafts.md) enthält offene Betreiberfragen. Weder Rechtsfreigabe noch Wechsel der bisherigen Beta.

### V376

[Statistik nach der Rückkehr und passende Coach-Ansagen](street-qa.md#v376--wochenziel-nach-der-rückkehr-und-coach-ansagen). Die lokale Auswertung von zwei Versuchsplänen trennt Reihenfolge, vertauschte Ergebnisse, Gleichstände und Fälle mit Messlücken. Keine echten Gerätemessungen. Lokal 2.535 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Die gemischte Beta-Datenbank und die bisherige Beta bleiben unverändert.

### V375

[Vergleich pro Abschnitt und Reaktionstest](street-qa.md#v375--reaktionstest-und-abschnittszeiten). Der native Build prüft zusätzlich die E-Mail-Einstellung und die Dateinamen der Coach-Ansagen. Der Generator erfasst wieder zehn Kapitel für beide Ansichten. Die bekannten Unterschiede zwischen gesprochenem und angezeigtem Text stehen im [Stimmenprotokoll](street-voices.md). Lokal 2.532 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Das gemeinsame 1v1-Replay bleibt im isolierten Versuch. Der reguläre Ghost-Vergleich arbeitet mit der vorhandenen lokalen Spur.

### V374

[Anmeldung nach dem Upgrade, wartendes 1v1 und Rangliste](street-qa.md#v374--erneut-anmelden-und-auf-den-gegner-warten). Ein bestätigter eigener Lauf ist während der Wartezeit lokal abspielbar. Der Vergleich bleibt bis zur endgültigen Bestätigung beider Zeiten gesperrt. Lokal 2.526 Tests in 403 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Der Browser prüft mit synthetischen Daten. Auf echten Geräten stehen die Anmeldung nach dem Upgrade sowie der Zwei-Geräte-Vergleich weiterhin aus.

### V373

[Feste Ziellinie für beide Bahnen](street-studio.md#v373--feste-ziellinie-für-beide-bahnen), [Coach und Sound sowie installierte Web-App](street-qa.md#v373--coach-und-sound-installierte-web-app). Lokal 2.523 Tests in 402 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Die neue Animationsprobe prüft auch einen rückläufigen GPS-Wert nach dem ersten Ziel. Die reale Zwei-Geräte-Abnahme steht aus.

### V372

[Streckendetails, Visier und Ghost-Verlauf](street-qa.md#v372--streckendetails-und-ghost-verlauf). 2.519 lokale Tests in 402 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Der [Replay-Test](duel-replay.md#v372--ausfall-der-bereinigung) bestand in der isolierten PostGIS-Prüfung. Alle sechs GitHub-Prüfungen bei `e2c94dc8` erfolgreich. Das bestehende TestFlight-Angebot bleibt unverändert.

### V371

[Gemeinsame Startpose und laufender Abstand](street-studio.md#v371--gemeinsame-startpose-und-laufender-abstand). 2.516 lokale Tests in 402 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Das [SQL-Testpaket aus V370](https://github.com/Tokioace/Runnit/actions/runs/50074658640) wurde zusätzlich heruntergeladen und byteweise gegen den unveränderten Quellstand geprüft. Keine Ausführung an einer gehosteten Datenbank.

### V370

[Gerät und Streckentraining](street-qa.md#v370--gerät-und-streckentraining). 2.512 lokale Tests in 402 Dateien, TypeScript, beide Builds, 53 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Versions- und Buildangaben sowie die Geräteprüfung mit den bestehenden Konten sind getrennt zu bewerten. Kein Upload und keine Änderung der bisherigen Beta.

### V369

[Knappe Zieleinläufe und Creator](street-studio.md#v369--haut-und-knappe-zieleinläufe), [Wochendiagramm und Ranglisten](street-qa.md#v369--wochenansicht-und-zielvergleich). 2.506 lokale Tests in 400 Dateien, TypeScript, beide Builds, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess und 39 Python-Tests zur Datenbankvorbereitung bestanden. Keine Änderungen an gehosteten Daten oder der TestFlight-Verteilung.

### V368

[Profil und private Strecken](street-qa.md#v368--profil-und-private-strecken). 2.504 lokale Tests in 400 Dateien, TypeScript, beide Builds, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Zusätzlich wurde der reguläre Webinhalt mit synthetischen Rechtsseiten und aktivierter Löschanfrage in einem temporären Verzeichnis gebaut und geprüft. Die iOS-Freigabeschalter sind unverändert.

### V367

[Standort und Beta-Probe](street-qa.md#v367--standort-und-beta-probe). 2.499 lokale Tests in 400 Dateien, TypeScript, beide Builds, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess und 38 Python-Prüfungen zur Datenbankvorbereitung bestanden. Der [Katalogabgleich für den Verlauf und das gemeinsame Replay](duel-replay.md#prüfung-vor-der-beta) zeigt zwei fehlende Funktionen. Keine Datenänderung und kein neuer TestFlight-Upload.

### V366

[Kontodialoge und Datenschutz](street-qa.md#v366--kontodialoge-und-datenschutz). 2.492 lokale Tests in 400 Dateien, TypeScript, beide Builds, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Die neue Browserprobe behält Passwortentwürfe bei einer Token-Erneuerung und erwartet bei Neuanmeldung ein leeres Formular. Keine Änderungen an der Beta-Verteilung.

### V365

[Beta und Sitzungswechsel](street-qa.md#v365--beta-und-sitzungswechsel). 2.479 lokale Tests, TypeScript, beide Builds, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Die neue Anmeldung desselben Kontos muss auch offene Kontodialoge zurücksetzen. Der Eigentümer übernimmt den Filmschnitt. Keine Änderung am Intro oder an der Verteilung.

### V364

Sechs erfolgreiche Prüfungen bei `47d2b58b`, darunter der [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50040725084).


[Stadion und kleine Replays](street-studio.md#v364--stadion-und-kleine-replays) und [Sitzungsschutz](street-qa.md#v364--sitzungsschutz-und-visuelle-proben). 2.464 lokale Tests, TypeScript, beide Builds, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Stadion, kleine 1v1-Ansicht und die Navigation von Duellen und Rivals im Browser prüfen. Danach die Filmsequenz mit denselben Team-Modellen ausstatten.

### V363

[Team-Runner ab Einstieg](street-studio.md#v363--team-runner-ab-einstieg). 2.460 lokale Tests, TypeScript, beide Builds, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. Sechs erfolgreiche Prüfungen. [Einstieg](review/v363-einstieg.webp) und [1v1 und Ghost](review/v363-duell-ghost.webp) im regulären Browserlauf überprüft. Keine Freigabe auf einem Gerät.

### V362

[Ghost-Hinweis und Serveruhr](street-qa.md#v362--ghost-hinweis-und-serveruhr). Lesende Katalogprüfung der Uhr in RUNNIT-BETA ergibt `missing`. 2.454 lokale Tests, TypeScript, beide Builds, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess und 37 Python-Tests bestanden. Sechs Prüfungen auf GitHub erfolgreich. Ghost-Hinweis und Standortsuche bei 320 Pixeln visuell geprüft.

### V361

Sechs erfolgreiche Prüfungen bei `92ea561b`. Die Browserprobe und die kombinierte SQL-Probe mit zwei Testlogins liefen durch.

[Bildvergleich und Mischbetrieb](street-qa.md#v361--bildvergleich-und-mischbetrieb). Neuer Hinweis bei fehlender Zeitkalibrierung im 1v1, getrennte Aktionen im Streckeneditor und ausgerichtete Plätze im Creator. Wiederholte TestFlight-Uploads mit derselben Workflow-Nummer gesperrt. Lokal 2.454 Tests, TypeScript, beide Web-Builds, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess und 37 Python-Tests bestanden. Der Serverabgleich auf zwei iPhones bleibt vor externer Freigabe offen.

### V360

[Home, Sprint und Profil](street-qa.md#v360--home-sprint-und-profil) mit gemeinsamer Bildsprache und neuer Prüfung der Standortsuche bei 320 px. Erstmals im selben SQL-Test von 951 über das Sprint-Upgrade zu allen 16 Street-Signaturen und wieder zurück. Lokal 2.452 Tests in 399 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, 36 Python-Tests, TypeScript und beide Web-Builds bestanden. Sechs PR-Prüfungen bei `d6cc5b9b` bestanden. [Sichtprüfung](review/v360-design.webp) mit synthetischem Konto.

### V359

Sechs GitHub-Prüfungen bei `36a2d156` bestanden. [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50029936135) mit synthetischen Konten, keine Gerätefreigabe.

[Geprüfter Bestand von RUNNIT-BETA](street-qa.md#v359--externe-beta-und-unterbrechungen). 16 von 16 Voraussetzungen für die Prüfung des alten Sprint-Schemas erfüllt. 0 von 16 Street-Schnittstellen installiert. 60-m-Speicherung, Übernahme von Strecken und Community in den bestehenden Dienst, Betrieb und echte Geräte bleiben vor einer externen Freigabe offen.

Revanche nach Netzwechsel, manueller Speichercheck im Streckeneditor, gezieltes Entfernen des eigenen Ghosts, direkte Team-Looks und Neustart der nativen Diagnose. 2.452 Tests in 399 Dateien, TypeScript, beide Web-Builds, 46 iOS-Projektprüfungen und zehn paketierte API-Tests im Prozess bestanden.

### V358

[Aufholen und Tempo](street-qa.md#v358--aufholen-und-tempo). 2.441 Tests in 398 Dateien, TypeScript, beide Web-Builds, 46 iOS-Projektprüfungen und zehn paketierte API-Tests im Prozess bestanden. Sechs erfolgreiche Prüfungen bei `ad345deb`, inklusive [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50028018013) mit [Aufholen und Führungswechsel](review/v358-aufholen.webp). Die externe Beta setzt die ausstehenden Geräte-, Betriebs- und Apple-Prüfungen voraus.

### V357

[Zwei Bahnen mit gemeinsam vorbereitetem Team-Modell](street-studio.md#v357--gemeinsame-modelldaten-auf-zwei-bahnen). Lokal 2.434 Tests in 398 Dateien, TypeScript, beide Web-Builds, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Sechs erfolgreiche Prüfungen, darunter [Browserprobe mit beiden Team-Modellen und getrennten Dialogen](review/v357-replay.webp). Die Messung unter Node belegt keine iPhone-Bildrate.

### V356

[1v1 nach Unterbrechungen](street-qa.md#v356--unterbrechungen-beim-1v1-vergleich). Die gegnerische Spur verschwindet nach Ablauf, beim Pausieren und bei einem Widerruf. Beim Wiederöffnen muss der Server die Freigabe bestätigen. Ein angeforderter Widerruf bleibt bis zum Ende der Anfrage an den Login gebunden. 2.428 lokale Tests in 397 Dateien, TypeScript, beide Web-Builds, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Sechs PR-Prüfungen bestanden, darunter [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50024060022) und [PostGIS](https://github.com/Tokioace/Runnit/actions/runs/50024059275). [Beide Perspektiven](review/v356-replay.webp).

### V355

Die sechs GitHub-Prüfungen bei `08322cf2` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50020982044) und [PostGIS](https://github.com/Tokioace/Runnit/actions/runs/50020982047) bestanden. Keine offenen Prüfdiskussionen beim Abgleich. Der [Vergleich der Bahnen](review/v355-pair.webp) zeigt die korrigierte Position der Laufbahn. Simulator und signiertes Archiv übersprungen.

[1v1 mit zwei unabhängigen Verläufen](street-qa.md#v355--gemeinsames-1v1-replay-im-isolierten-test) und gemeinsamer Boden unter beiden Läufern. Der [SQL-Kandidat](duel-replay.md) ist noch nicht installiert. 2.419 lokale Tests in 396 Dateien, beide Web-Builds, TypeScript, 46 iOS-Projektprüfungen und zehn paketierte API-Tests bestanden. Separat die Chromium-Probe und die SQL-Prüfung im frischen CI-Schema auswerten.

### V354

Sechs erfolgreiche Prüfungen bei `4de8c7f7` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50019069592), keine offenen Prüfdiskussionen beim Abgleich. [Zwei Ghost-Bahnen](review/v354-ghost.webp) nach der neuen Bestzeit geprüft.

[Offene Laufhände](street-studio.md#v354--offene-hände-im-armschwung) mit gerade geführten Zeigefingern und [Ghost-Replay auf zwei Bahnen](street-qa.md#v354--zwei-bahnen-im-ghost-replay) im regulären Konto. Die Dauer folgt der späteren Zielzeit. Der Browsernachweis beider Modelle im gemeinsamen Replay steht aus. Der 1v1-Abschluss bekommt noch keine gegnerische Spur.

2.414 lokale Tests in 395 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden.

### V353

Alle sechs GitHub-Prüfungen bei `9582e937` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50015469637) bestanden. Keine offenen Prüfdiskussionen zum Zeitpunkt der Prüfung. Beide Stützposen in der Browseraufnahme mit V352 verglichen. Simulator und signiertes Archiv wurden übersprungen.

[Handstütz](street-studio.md#v353--hände-beim-tiefstart) mit eigener Bewegung für die Finger und neuer lokaler Modellprobe in zwei Ansichten. 2.398 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Der Handgenerator erzeugt zwei bytegleiche Dateien. In Chromium sind das Laden beider Modelle und das Abheben zu prüfen. Die beidseitige Wiedergabe für Ghost und Duell ist noch offen.

### V352

Alle sechs GitHub-Prüfungen bei `2772508a` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50010698352) bestanden. [100 m mit unterbrochener Ortung](review/v352-duell.webp). Beide Seiten mit bestätigter Zeit, richtiger Reihenfolge und ohne falschen Hinweis zum Hintergrund.

[Unterbrochene Ortung](street-qa.md#v352--duell-bei-unterbrochener-ortung). Im Duell erklärt die App den ersten Ausfallgrund. Das lokale Replay bleibt bei einer Lücke gesperrt. Die Bestätigung der Zeiten läuft weiter. 2.394 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Browserprobe mit zwei 100-m-Läufern und die Geräteabnahme stehen noch aus.

### V351

Alle sechs GitHub-Prüfungen bei `bc8b8e48` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50008471469) bestanden. [Erster Schritt von Zoe](review/v351-replay.webp) mit tieferem Schuh bei gleichem Messpunkt.

[Erster Kniehub und Schuhkontakt](street-studio.md#v351--erster-kniehub-und-schuhkontakt). Die beiden neuen Modelltests erkennen die vorherigen Überschneidungen am ersten Schritt bei Zak und am Schuh in Zoes Startposition. 2.393 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Als Nächstes die neue Browseraufnahme bei 0,6 m prüfen. Verdeckte Kontakte zwischen vorderem Bein und Trikot, die Geräteprüfung und die signierte Freigabe bleiben offen.

### V350

Alle sechs GitHub-Prüfungen bei `44aed533` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50005372581) bestanden. [Zielbild vorher und nachher](review/v350-ziel.webp). Die erneut ausgelöste Feier blieb im Foto. Die Zeiten und Bedienelemente darunter blieben frei.

[Standfläche beim Tiefstart](street-studio.md#v350--standfläche-beim-tiefstart). Die Schuhe halten beim Antritt die Spur. Zak führt sein hinteres Knie am Standbein vorbei. [Zielbild und Jubel](street-qa.md#v350--zielbild-und-jubel). 2.391 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Im Browser das Foto beim Jubel und die Zeiten im Ergebnis kontrollieren. Kontakte mit dem Trikot bei starker Hüftbeugung, Geräteprüfung und signierte Freigabe bleiben offen.

### V349

Alle sechs GitHub-Prüfungen bei `297c602a` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50003567689) bestanden. [Erster Schritt und Ergebnis](review/v349-ghost.webp). Der gespeicherte Gegner blieb bis zur Auswertung erhalten. Das nächste Replay endete bei der neuen Bestzeit.

[Gleichmäßiger Antritt](street-studio.md#v349--gleichmäßiger-antritt-im-sprint-replay). Beide Modelle durchlaufen die ersten geeigneten Messpunkte mit stetiger Bewegung. Die Änderung wirkt ausschließlich auf die Darstellung im Replay. 2.385 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Als Nächstes [Bestzeit im Ghost-Lauf](street-qa.md#v349--bestzeit-beim-ghost-lauf) in Chromium prüfen. Reale Startmessung und signierte Freigabe bleiben offen.

### V348

Alle sechs GitHub-Prüfungen bei `46dfe739` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/50001824291) bestanden. [Start mit und ohne Spur](review/v348-ghost.webp). In der Ansicht ohne gespeicherten Ghost bleibt GPS inaktiv. Die Haupttaste führt zum Solo-Lauf.

[Ghost vor der Startfreigabe](street-qa.md#v348--ghost-vor-der-startfreigabe). Die Vorbereitung prüft vor dem GPS-Start und dem Countdown, ob die gewählte Spur noch verfügbar und unverändert ist. Vom Countdown bis zum Ergebnis bleibt derselbe Gegner erhalten. 2.381 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Geräteprüfung und die signierte Freigabe bleiben offen.

### V347

Alle sechs GitHub-Prüfungen bei `75d4e8a9` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49999351172) bestanden. [Sprintmenü nach dem simulierten Neustart](review/v347-restart.webp).

[Ghost nach Neustart und App-Wechsel](street-qa.md#v347--ghost-nach-neustart-und-app-wechsel). 2.380 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript mit und ohne Simulatorcode, beide Web-Builds und die isolierte iOS-Webprobe bestanden. Die vier im Testbuild verwendeten Quelldateien wurden bytegenau wiederhergestellt. Gerätemessungen und die signierte Freigabe bleiben offen.

### V346

Alle sechs GitHub-Prüfungen bei `440cc049` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49997113598) bestanden. Nach [CodeQL](https://github.com/Tokioace/Runnit/actions/runs/49997113482) waren alle 64 Review-Threads in PR #914 geschlossen. Kein manuelles Schließen. Die [iOS-Vorbereitung](https://github.com/Tokioace/Runnit/actions/runs/49997113579) prüfte das generierte Projekt. Die Jobs für Simulatorstart und signiertes Archiv waren übersprungen.

[Integrität der lokalen Testergebnisse](street-qa.md#v346--integrität-der-lokalen-testergebnisse). 2.376 lokale Tests in 394 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. GitHub-Workflows und CodeQL-Kommentare separat prüfen. Geräteabnahme und signierte Freigabe bleiben offen.

### V345

Alle sechs GitHub-Prüfungen für `d233d182` bestanden, einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49995935131). [Gespeicherter Ghost bei 0,9 und 49,1 m](review/v345-browser.webp). Der Vergleich mit V344 bei 49,1 m zeigt die neue Tempostufe an der bisherigen Stelle. Innerhalb des pausierten Replays blieben Zeit und Position beim Tempowechsel gleich. Der anschließende Sprung zu 50 m behielt Vierteltempo bei.

[Erste Flugphase und freies Vierteltempo](street-studio.md#v345--erste-flugphase-und-freies-vierteltempo). [Vorher und nachher mit Höhenverlauf](review/v345-flight.webp). Bei der Sprintwiedergabe ist 0,25× auch direkt über das Tempo erreichbar. 2.375 lokale Tests in 393 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Probe wechselt im pausierten Ghost das Tempo und springt mit 0,25× zur Streckenmitte. VoiceOver, Geräteleistung und signierte Freigabe bleiben offen.

### V344

Alle sechs GitHub-Prüfungen für `95fecb29` bestanden. [Offline-Upgrade in Chromium](https://github.com/Tokioace/Runnit/actions/runs/49994538216) einschließlich des erneuten Builds mit den wiederhergestellten Quellen. Die Browserbilder des gespeicherten 100-m-Ghosts bei 0,6 und 49,1 m wurden mit V343 verglichen.

[Quelldateien des iOS-Simulators](street-qa.md#v344--quelldateien-des-ios-simulators). Der lokale Testbuild hat nach der Wiederherstellung für alle vier Quellen dieselben SHA-256-Prüfsummen ergeben. 2.372 lokale Tests in 393 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Geräteprüfung und signierte Freigabe bleiben offen.

### V343

Sechs erfolgreiche Prüfungen für `254b0e82` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49993351040). [Zoe im Geräte-Ghost bei 0,6 und 49,1 m](review/v343-browser.webp) im regulären Einstieg mit synthetischem Lauf. Die erste Ansicht wurde mit V342 bei gleicher Distanz verglichen. Die angezeigten Zeiten stammen aus unabhängigen Testläufen.

[Fußführung im Sprint](street-studio.md#v343--fußführung-im-sprint). [Zak und Zoe im Vergleich](review/v343-stride.webp). 2.367 lokale Tests in 393 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Browserprobe springt im gespeicherten 100-m-Ghost nach dem Antritt bis 50 m und von dort zurück auf 49,1 m. Bildrate und Bedienung auf dem iPhone bleiben offen.

### V342

Bei `709389ac` bestanden alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49990655363). [Start und erster Abdruck im Browser](review/v342-browser.webp).

[Kniestreckung beim Antritt](street-studio.md#v342--kniestreckung-beim-antritt). [Modellvergleich bei 1,69 m](review/v342-stance.webp). 2.360 lokale Tests in 393 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Browserprobe enthält eine weitere Aufnahme bei 1,7 m. Die signierte Geräteprüfung steht aus.

Der [erste Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/49990014909) erreichte nach dem 100-m-Ghost die Verlaufsprüfung. Dort schlug der Vergleich der Scrollposition fehl. Der Filterwechsel in der regulären App setzt die Position im nächsten Bild nochmals zurück. Die Probe wartet dieses Bild ab und prüft vor dem Öffnen zusätzlich die Sichtbarkeit der Zeile. Nach der Rückkehr bleiben Fokus, Trefferfläche und die bisherige Toleranz unter drei Pixeln verbindlich. Die konkreten Positionen des ersten Fehlers wurden vom damaligen Test nicht protokolliert.

### V341

Alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49988797985) bestanden. Die Pause blieb beim Laden und nach Erscheinen der Startpose erhalten. Den Status für Screenreader im DOM geprüft. Das spätere Bild bei 0,6 m mit V340 verglichen. Die Zeiten der synthetischen Läufe variieren.

[Tiefstart beim ersten Laden](street-studio.md#v341--tiefstart-beim-ersten-laden). Die Darstellung wartet vor dem Abspielen des Tiefstarts bis zum ersten Bild der Teamfigur, höchstens 800 ms bei laufender Bildausgabe. 2.358 lokale Tests in 393 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die neue Browserprüfung hält die Modellantwort absichtlich zurück. Auf dem iPhone sind die Ladezeit und VoiceOver noch zu prüfen.

### V340

Alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49987362953) bestanden. [Zoe im 100-m-Ghost](review/v340-ghost-100m.webp) nach einem vollständigen synthetischen Solo-Lauf. Nach dem Neuladen stimmt die Zielzeit im Replay auf die Millisekunde mit der abgefangenen Zusammenfassung überein. Keine zusätzliche Standortanfrage beim Abspielen. Kein echter Kontoschreibzugriff.

[100-m-Probe mit simuliertem Standort](street-qa.md#v340--vom-solo-lauf-ins-ghost-replay). Der Browserablauf ergänzt die Prüfung des Sprintmenüs um den Weg vom ersten Solo-Lauf bis zur Wiederholung nach einem Neustart der Seite. Ohne Änderung an der App. Die lokale Vorprüfung umfasste die Skriptsyntax, 500 synthetische Startversätze und zwölf Prüfungen der übertragenen Felder. Der Browserlauf und die echte Geräteprüfung sind separat nachzuweisen.

### V339

Sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49986276253) bestanden. [Bei 0,3 m](review/v339-browser.webp) in den synthetischen Kontoläufen, oben V338c und unten V339. Die Schrittphase bleibt bei derselben Distanz erhalten. In der separaten festen Ghost-Spur erreichte der Regler bei 0,3 m die berechneten 115 ms und bei 15 m die unveränderten 2.000 ms.

[Beschleunigung beim ersten Abdruck](street-studio.md#v339--beschleunigung-beim-ersten-abdruck) für Sprints mit zeitlich weit auseinanderliegenden ersten Messpunkten. [Lokaler Modellvergleich](review/v339-launch.webp) mit synthetischen 100 m. Alle 2.353 lokalen Tests in 393 Dateien im erneuten Gesamtlauf bestanden. Zuvor blieb die Auswertung von iosPreviewBuild.test.mjs unvollständig. Alle 21 Fälle bestanden auch separat. 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Gerätebildrate, signierte Installation und reale Messabnahme bleiben offen.

### V338

Alle sechs GitHub-Prüfungen bei `6bfce479` einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49985065100) bestanden. [Sprintmenü ohne und mit lokalem Ghost](review/v338-ghost.webp). Der Test verwendete eine synthetische Spur im lokalen Speicher. Laden abbrechen, Ziel erreichen, Schließen, Fokus, Datenwechsel mit gleicher Endzeit und Entfernen der Spur geprüft. Keine zusätzliche Standortanfrage beim Ansehen.

[Eigenen Ghost erneut ansehen](street-studio.md#v338--eigenen-ghost-erneut-ansehen) in Solo und Ghost der regulären App. Die komplette Spur bleibt lokal und an das Konto und die Distanz gebunden. 2.347 lokale Tests in 392 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Der lokale Lauf enthält keine Browser- oder Geräteabnahme.

Der [erste Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/49983912857) brach nach dem Streckenentwurf bei einer doppelt behandelten Dateianfrage ab. Fünf weitere GitHub-Prüfungen erfolgreich. Die Korrektur prüft die Datei vor der einmaligen Antwort und erhält den ursprünglichen Fehler. Syntax und sechs lokale Testfälle für die Dateianfragen geprüft. Die Browserabnahme bleibt bis zum erfolgreichen vollständigen Lauf offen.

Im [zweiten Lauf](https://github.com/Tokioace/Runnit/actions/runs/49984455289) lag der Fehler bei der Antwort während des Ladeabbruchs in Solo bei 320 Pixeln. Der Test verzögert das Replay-Modul im vorhandenen Offline-Handler. Die zusätzliche Regel für die einzelne Seite entfällt. Das Warten, die Freigabe, eine andere Datei und den erneuten Abruf lokal geprüft.

### V337

Alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49982265937) bestanden. [Bildvergleich](review/v337-replay.webp) bei 30 m sowie separate Sichtung von Start, Ziel und Bedienung bei 320 und 390 Pixeln Breite. Die Streckensprünge mit Touch und Maus sowie die Pfeiltasten wurden mit synthetischen Konten geprüft.

[Streckenleiste im großen Replay](street-studio.md#v337--streckenleiste-im-großen-replay). Kamerarand und Bedienfläche sind getrennt. Die Zielfahne sitzt am Ende der Streckenleiste. 2.345 lokale Tests in 392 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Tests auf dem iPhone und der separate City-Browsertest stehen aus.

### V336

Alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49979725685) bestanden. [Vorher und nachher](review/v336-browser.webp) beim ersten Abdruck und auf halber Strecke in der regulären App mit synthetischen Daten verglichen.

[Armschwung beim Abdruck](street-studio.md#v336--armschwung-beim-abdruck). [Zwei Momente mit beiden Modellen](review/v336-arms.webp) in der lokalen Simulation. 2.345 lokale Tests in 392 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. In der App noch auf dem iPhone zu prüfen.

### V335

Alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49977707289) bestanden. Die reguläre Kontowiederholung mit synthetischem 60-m-Lauf überstand den simulierten Grafikverlust und die Wiederherstellung.

[Start bei Grafikausfall](street-studio.md#v335--start-bei-grafikausfall). Bei einer bestätigten Störung der 3D-Darstellung entfällt die verbleibende Wartezeit am Start. Der unabhängige Review hatte auch das erneute Anheben nach Rückkehr der Grafik bei pausiertem Start benannt. 2.341 lokale Tests in 392 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Offene Abnahme auf dem Gerät samt Rückkehr aus dem Hintergrund.

### V334

Alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49976534799) bestanden. [Vergleich der Startansicht](review/v334-replay.webp). Bei sichtbarer 3D-Figur zählte der Test keine Änderungen an den verdeckten SVG-Gelenken. Die Umschaltung nach der Startzeitlupe wurde im synthetischen Kontoreplay geprüft.

[Start in Zeitlupe](street-studio.md#v334--start-in-zeitlupe) und weniger verdeckte Animation im vergrößerten Sprint-Replay. 2.339 lokale Tests in 392 Dateien, 46 iOS-Projektprüfungen, zehn paketierte API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Reale Bildrate auf dem iPhone und signierte Geräteprüfungen bleiben offen.

### V333

Alle sechs GitHub-Prüfungen einschließlich [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49974649829) bestanden. Die Aufnahmen der beiden Team-Looks mit den neuen Brillen im Creator und bei Start, Abdruck, halber Strecke und Ziel wurden verglichen.

[Sportbrillen vom Creator bis ins Replay](street-studio.md#v333--sportbrillen-vom-creator-bis-ins-replay). Die Galerie übergibt die gewählte Brille. Die sechs bisherigen Optionen und zwölf Felder sind erhalten. Die beiden neuen Werte sind für ältere Apps unbekannt. [Lokaler Formvergleich](review/v333-visors.webp). 2.333 lokale Tests in 392 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Prüfung auf dem iPhone und die Wiederherstellung mit einem realen Konto stehen noch aus.

### V332

Alle sechs GitHub-Prüfungen inklusive [Chromium und vollständigem Galerieexport](https://github.com/Tokioace/Runnit/actions/runs/49972653260) bestanden. Die Auswahlbilder wurden mit V329 verglichen. Der simulierte Kontostart blieb gegenüber V330 pixelgleich.

Das lokale Galerieprogramm darf die neue Bildpufferlogik laden. Der Abgleich der vom Galerieprogramm genutzten TypeScript-Importe reproduzierte den Abbruch vor der Änderung. Mit dem ergänzten Eintrag sind alle zehn Module erreichbar. Die App und die gespeicherten Einstellungen bleiben gegenüber V331 unverändert.

### V331

Fünf GitHub-Prüfungen bestanden. Die [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/49971763447) lieferte die Aufnahmen der regulären App, brach aber beim folgenden Galerieexport ab. [Drei angepasste Kacheln](review/v331-extras.webp) gegen [dieselben Ansichten in V329](review/v329-extras.webp) geprüft. Die anderen drei Kacheln zeigen die vorhandenen modularen Accessoires.

[Porträts in der Auswahlleiste](street-studio.md#v331--porträts-in-der-auswahlleiste) nutzen den aktiven Teamkörper und dessen Farben für passende Gesichts-, Haar- und Accessoirevarianten. Lokal bestanden 2.329 Tests in 392 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds.

### V330

Alle sechs GitHub-Prüfungen inklusive [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49970699911) bestanden. [Start nach Fehler 503](review/v330-retry.webp) bei 320 und 390 Pixeln Breite gesichtet. Der Test prüfte die Schaltflächen zusätzlich bei 440 Pixeln und im Querformat. Nach dem erneuten Versuch wurde das ursprüngliche Testprofil im selben Dokument angezeigt.

Beim Start kann ein abgelaufener Zugang nach einem vorübergehenden Fehler [erneut geladen](ios-native-preview.md#v330--retry-after-session-restore-failure) werden. Die Prüfung mit dem installierten Supabase-SDK und einer synthetischen Sitzung bildet einen Fehler 503 beim Aktualisieren nach. 2.324 lokale Tests in 391 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Ausstehend ist der tatsächliche Netzwechsel am iPhone.

### V329

Alle sechs GitHub-Prüfungen inklusive [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49969631244) bestanden. [Kreolen und Ohne](review/v329-extras.webp) bei unveränderter Kameradrehung verglichen. Die erneute Auswahl im Replay überspringt auch die Kreolen. Die rechten Katalogkacheln verwenden noch die bisherigen Standardporträts.

[Zoe ohne Accessoires](street-studio.md#v329--zoe-ohne-accessoires) behält Gesicht, Körper und Sprintbewegung bei der Wahl zwischen Visier, Kreolen und „Ohne“. [Lokaler Vergleich](review/v329-zoe.webp). 2.322 Tests in 391 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Browserprüfung testet zusätzlich Rückgängig, erneutes Laden und den tatsächlich gezeichneten Ausschnitt im großen Replay.

### V328

Alle sechs GitHub-Prüfungen einschließlich der [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/49967495667) bestanden. [Start, Abdruck, halbe Distanz und Zieleinlauf](review/v328-browser.webp) für beide Figuren auf der 60-m-Bahn gesichtet.

[Zieleinlauf](street-studio.md#v328--zieleinlauf) mit sanftem Armschwung, Vorneigung und korrigierten Abständen an Shorts und Zopf. [Vergleich bei gleicher Distanz](review/v328-finish.webp). Die Anzeige bleibt an dieselbe Spur gebunden. Lokal sind 2.319 Tests in 391 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden.

### V327

Alle sechs GitHub-Prüfungen einschließlich der [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/49966182570) bestanden. [Creator und Replay](review/v327-browser.webp) in den synthetischen Konten verglichen. Das Speichern, erneute Laden und Rückgängigmachen der Farben wurde geprüft.

[Haut und Haare](street-studio.md#v327--haut-und-haare-im-team-look) beim Wechsel der Farbwahl auf den beiden Teamkörpern erhalten. [Alle 72 Kombinationen](review/v327-team-colors.webp) lokal gerendert. Bestehende Standardfarben und Kontofelder erhalten. Lokal sind 2.317 Tests in 391 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden.

### V326

Sechs GitHub-Prüfungen samt [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/49964329841) erfolgreich. Die Aufnahmen von Start, Abdruck und 30 m mit V324 verglichen.

[Vorlauf und reduzierte Bewegung](street-studio.md#v326--vorlauf-und-reduzierte-bewegung) für Zak und Zoe. Eine Pause beim Wechsel zu reduzierter Bewegung behält keine unsichtbare restliche Startanimation mehr. Der Wechsel über GO wird auch bei kurzen Bildabständen sofort angezeigt. Vier Fehlerproben vor der jeweiligen Änderung reproduziert. Lokal sind 2.315 Tests in 391 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden.

### V325

Alle sechs GitHub-Prüfungen einschließlich der [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/49963194789) bestanden.

[Widersprüchliche Referenzdaten](ghost-native-acceptance.md#v325--widersprüchliche-referenzdaten) bei unterbrochenen Ghost-Läufen und unvollständiger Bewegungserfassung in beiden Rennmodi geprüft. Die lokale Feldanalyse übernimmt nur belegte Schrittwerte und behält unabhängige GPS-Vergleiche bei. Die drei neuen Tests reproduzieren das bisherige Fehlverhalten. Die Live-Wertung ist unverändert. Lokal sind 2.311 Tests in 390 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die 377 Dateien des Street-Builds stimmen mit V324 überein.

### V324

Sechs GitHub-Prüfungen einschließlich der [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/49962141658) bestanden. [V323](review/v323-browser.webp) und [V324](review/v324-browser.webp) bei 0, 0,3 und 30 m verglichen. Die Linien liegen im vergrößerten Team-Replay perspektivisch unter der Figur. Rückwärtssuche und Wechsel zu reduzierter Bewegung bestanden.

[Bahn und Kamera](street-studio.md#v324--bahn-und-kamera) teilen die Projektion in den vergrößerten Team-Replays. Die vorherige feste Verschiebung der Bahneinteilung passte bei unterschiedlichen Bildschirmgrößen und Kamerawinkeln nicht zum Fußaufsatz. Lokal sind 2.308 Tests in 390 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden.

### V323

Alle sechs GitHub-Prüfungen einschließlich des [Kontoreplays](https://github.com/Tokioace/Runnit/actions/runs/49961123361) erfolgreich. [Browseransichten](review/v323-browser.webp) mit V321 verglichen. Die Laufzeiten der synthetischen Konten können sich zwischen den Durchgängen unterscheiden. Verglichen wurden dieselben Streckenpositionen.

[Abrollen im Sprint](street-studio.md#v323--abrollen-im-sprint) für Zak und Zoe. Beim vollständigen Bodenkontakt im simulierten Sprint verschiebt sich der jeweils belastete Sohlenpunkt jetzt über den Kontakt insgesamt um rund 4 mm. Die Bewegung in der Beschleunigung und in voller Fahrt ist unabhängig geprüft. [Vergleich bei gleicher Strecke](review/v323-stance.webp). Lokal sind 2.307 Tests in 390 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die Bildrate auf dem iPhone bleibt offen.

### V322

Alle sechs GitHub-Prüfungen einschließlich der [synthetischen Migration ab 951](https://github.com/Tokioace/Runnit/actions/runs/49959668150) erfolgreich.

Beim [nativen Kontostart](ios-native-preview.md#v322--legacy-session-cleanup) entfernt die App alte Supabase-Anmeldeschlüssel aus beiden Webspeichern. Vorher blieben die Schlüssel im Sitzungsspeicher erhalten. Bei einer Änderung der Schlüsselreihenfolge während des Löschens konnten auch Einträge im lokalen Speicher übrig bleiben. Die Tests reproduzieren beide Fehler. Der neue Ablauf sammelt ausschließlich die passenden Schlüsselnamen. Ein gesperrter Speicher blockiert den anderen nicht. Die vorhandene Sitzung kommt weiterhin aus dem Vault. Web-Anmeldung und Archivdaten bleiben unberührt. Lokal sind 2.305 Tests in 390 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden.

### V321

[Zwei 60-m-Replays in Chromium](review/v320-browser.webp) am Start und bei 30 m. [Kontakt beim Abdruck](street-studio.md#v321--kontakt-beim-abdruck) korrigiert. Das hintere Bein streckt sich vor dem ersten Kniehub, die Vorneigung hält länger an. Die [gerenderte Schrittfolge](review/v321-stride.webp) zeigt die Korrektur im Modell. Lokal sind 2.303 Tests in 390 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die zehn Tests zur Bewegung umfassen nun auch Längsverschiebung und Kniestreckung. Die Browserprüfung springt über den Streckenregler zusätzlich zum ersten Abdruck. Echte Bildrate und optische Beurteilung am Gerät bleiben offen.

### V320

[Zak und Zoe im regulären Creator](review/v319-team.webp) und [Tiefstart und Sprint](street-studio.md#v320--tiefstart-und-sprint) mit den gleichen Team-Modellen im vergrößerten Replay. Lokale [Bewegungsstudie](review/v320-stride.webp). Im Vorlauf hebt sich das Becken. Beim Abdruck lösen sich die Hände vom Boden und die Arme schwingen gegengleich zum Kniehub. Die Zeiten der aufgezeichneten Spur bleiben unverändert. Die modulare Garderobe wird weiterhin getrennt animiert.

2.299 lokale Tests in 390 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Die unabhängige Prüfung führte zur Freigabe der Vertex-Attribute beim Abbau und zu einem vom Ladezustand unabhängigen Vorlauf. Die Geräteabnahme einschließlich Bildzeiten bleibt offen.

### V319

Über **Meine Looks → Athleten in 3D → Team-Look anprobieren** die festen 3D-Körper mit dem Team Shirt im regulären Creator ausprobieren. [Farben](review/v319-colors.webp) sowie [Speicherregeln und Grenzen](street-studio.md#v319--team-look-im-regulären-creator). Die Originalbrille sowie die Variante ohne Visier nutzen bestehende Werte. Sprint und Alpine bleiben Vorschauvarianten. Weitere Kleidungsstücke, Körperformen und das animierte Replay verwenden weiterhin die modulare Darstellung.

2.293 lokale Tests in 389 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds bestanden. Lokale Renderings mit Mesa. Die unabhängige Prüfung fand eine zu niedrige Kamera, zu frühes Speichern und die Wiederverwendung einer ausgefallenen Zeichenfläche. Diese Stellen sind angepasst. Die Browserprüfung erfasst die Anprobe, Farbänderung, Rückgängig, lokale Plätze, das Speichern mit drei Bildgrößen und erneutes Öffnen. Keine Geräte- oder TestFlight-Abnahme.

### V318

[Fehlende IMU-Daten ab GO](ghost-native-acceptance.md) werden beim gestoppten Ghost auch im privaten Kurzversuch erkannt. Drei Fehlerproben vor der Änderung reproduziert. 2.289 Tests in 388 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript und beide Web-Builds lokal erfolgreich. [Creator-Galerie V315 und V317 in Chromium](review/v317-creator-gallery.webp) verglichen. In beiden Bildern dieselbe Kamera und Bildschirmgröße. Keine Gerätefreigabe.

### V317

[Zwei alte Körper aus den App-Paketen entfernt](athlete-models.md) und Abstand der Hände zu den Shorts in der Standpose geprüft. Die Entwicklungstests behalten ihre Vergleichsdaten. 2.286 lokale Tests in 388 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript, Street-Build und Offline-Webvorbereitung bestanden. In beiden lokalen Ausgaben sind alle verbliebenen Dateien bytegleich mit V316. Die zusätzlichen Aufnahmen von Sprint und Alpine liegen ab V317 als gallery-*-visor.png im Browserarchiv, da das Studioarchiv bei V316 die lokale Übertragungsgrenze von 32 MiB überschritt. Noch keine Geräte- oder TestFlight-Abnahme.

### V316

In der 3D-Galerie drei verschiedene [Sportbrillen](review/v316-Visors.webp) für Zak und Zoe anprobieren. [Körpervergleich V315 und V316](review/v316-Body.webp) und [Zoes korrigierte Haltung](review/v316-zoe.webp). Der Wechsel läuft lokal und ändert weder Kontodaten noch gespeicherte Looks. 2.283 lokale Tests in 388 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript, Street-Build und Offline-Webvorbereitung bestanden. Zwei bytegleich reproduzierte Modelle. Die Bilder zeigen lokale Renderings. Noch keine Geräte- oder TestFlight-Abnahme.

### V315

[Neue 3D-Galerie für Zak und Zoe](athlete-models.md) mit CC0-Körpern von Blender Studio und getrenntem Visier. Die aktive Figur, die gespeicherten Looks und das Replay sind noch nicht umgestellt. Lokal 2.280 Tests in 388 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript, Street-Build und Offline-Webvorbereitung bestanden. Zweiter Export beider Figuren bytegleich. Die unabhängige Prüfung und der Kameratest fanden dieselbe Beschneidung an Zoes Haaren. Die Porträtkamera wurde korrigiert. Geräteprüfung und TestFlight bleiben offen.

### V314

In der [lokalen Schrittanalyse](ghost-native-acceptance.md) konnte zuvor ein gestoppter Ghost-Lauf gleichzeitig Kalibrierung und Validierung füllen. Der Regressionstest reproduzierte das mit S01 und S09. Der Kurzplan prüft die Aufnahme jetzt nach der Validierung des Exports über beide Phasen hinweg. Die Kommandozeilenprobe hat die Wiederholung ohne Ergebnisdatei-Inhalt abgewiesen. Sie hat einen getrennten Versuch mit einer Millisekunde Abstand angenommen. Keine Änderung an Live-Messung, Wertung oder Figuren.

Lokal 2.274 Tests in 387 Dateien, 46 iOS-Projektprüfungen, zehn API-Tests im Prozess, TypeScript, Street-Build und Offline-Webvorbereitung erfolgreich. Sechs GitHub-Prüfungen für V313 `171ad9ae` bestanden, darunter [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49942102183). [Singlet im Creator](review/v313-studio.webp) und zehn GLB-Importe in Blender 4.3.2 geprüft. Die Körper sind gestalterisch nicht abgenommen. U09, U10 und die physischen Geräteprüfungen bleiben offen.

### V313

[Schulter und Unterarm](athlete-models.md#v313--schulter-und-freier-unterarm) für die frei kombinierbaren Figuren angepasst. 2.271 lokale Tests in 387 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess bestanden. TypeScript, Street-Build und Offline-Webvorbereitung erfolgreich. Die anschließend ergänzten Skripte für Browseraufnahmen und GLB-Export sind syntaktisch geprüft. Die Ausgabe im [Studio-Artefakt](runner-3d.md) prüfen.

V312 `4555af56` mit sechs grünen GitHub-Prüfungen einschließlich CodeQL und [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49940791633). [Oben V311, unten V312](review/v312-creator.webp) mit beiden Modellen in der normalen Ansicht und der Begrüßung. Die Füße stehen weiterhin auf der Plattform. Acht GLBs in Blender 4.3.2 importiert, die vier Laufzyklen mit je 31 Posen geprüft. Keine iPhone-Abnahme oder TestFlight-Bereitstellung.

### V312

[Arme, Rumpf und Beine](athlete-models.md#v312--körperproportionen) beider editierbarer Figuren folgen den jeweiligen synthetischen Vorlagen. [Laufset](review/v312-race.webp) und [Hoodie](review/v312-hoodie.webp) im Modellvergleich. 126 Kombinationen aus beiden Figuren, drei Körperformen, drei kurzen Hosen und sieben Paar Schuhen geprüft. Lokal bestanden 2.270 Tests in 387 Dateien, 46 iOS-Projektprüfungen und zehn API-Tests im Prozess. TypeScript, Street-Build und Offline-Webvorbereitung erfolgreich. Armansätze am ärmellosen Shirt und Ellenbogen im Browser nachprüfen. Die Messwerte belegen keine Fotorealistik.

Für V311 `f2d1bb54` waren alle sechs GitHub-Prüfungen einschließlich CodeQL und [Chromium](https://github.com/Tokioace/Runnit/actions/runs/49938603444) grün. [Defektes Porträt und Wiederherstellung](review/v311-recovery.webp) im Testkonto geprüft. Vier Studio- und vier Replay-Exporte wurden in Blender 4.3.2 erfolgreich importiert und geprüft.

### V311

[Die Kapuze sitzt an der Halsöffnung](street-studio.md#v311--kragen-und-hals). Zwei Stoffkanten teilen sich die Positionen mit der Einfassung. Beide Modelle wurden mit allen drei Körperformen geprüft. Lokal bestanden 2.269 Einzeltests in 387 Dateien, 46 iOS-Projektprüfungen und zehn API-Fälle im Prozess. TypeScript, Street-Build und reguläre Offline-Webvorbereitung erfolgreich. Im nächsten Schritt die Browserergebnisse einschließlich des Schattenverlaufs an der Halsöffnung prüfen.

[Chromium in V310](https://github.com/Tokioace/Runnit/actions/runs/49937314389) bestätigte die Wiederherstellung nach einer defekten Porträtdatei, die Wahl der richtigen Textur und des richtigen Kopfes sowie den unveränderten Bildsatz. Die beiden zusätzlichen Bilder wurden in V310 nicht vom Dateifilter erfasst. V311 verwendet die bestehenden Dateinamenmuster des Studio-Artefakts.

### V310

Das erneute Speichern desselben Looks bei fehlendem Kopf oder fehlender Textur erhält den vollständigen Bildsatz des aktiven Kontos. [Fehlerprobe und Voraussetzungen](street-qa.md#v310--porträt-bei-einem-ladefehler-erhalten). Lokal bestanden 2.268 Einzeltests in 387 Dateien, 46 iOS-Projektprüfungen und zehn API-Fälle im Prozess. TypeScript, der Street-Build und das reguläre Offline-Webpaket liefen durch. Auch in der separaten Webvorbereitung für den Offline-Simulator stimmten die beiden Kopfdateien und die Porträttexturen bytegenau mit den Quelldateien überein. Die vier vorübergehend geänderten Quelldateien des Testaufbaus waren nach der Vorbereitung wieder identisch. Keine Xcode-Ausführung oder Auslieferung in diesem Schritt.

### V309

[Chromium-Ausschnitte](review/v309-app.webp) mit V308 oben und V309 unten, [Modellvergleich](review/v309-portrait.webp) und [Prüfmethode](athlete-models.md#v309--ausdruck-und-ausfallsicherheit). Bei einem Fehler einer Porträtdatei behält die zweite Figur ihr vollständiges Gesicht. Der Creator berücksichtigt beim Zwischenspeichern der Kopfansichten auch die Halsbreite. Die stilisierte Mimik und die Übereinstimmung mit den Welcome-Bildern bleiben offen. V310 ergänzt eine Fehlerprobe beim Wechsel der Figur. Keine Änderung am Kontospeicher oder an der Wertung.

### V308

Die Galerie und der Creator teilen sich die Form der Gesichter, Haare, Visiere und Kreolen. Die [veränderte Lichtführung](review/v308-tones.webp) verbessert den Kontrast an den Augen bei dunkleren Hauttönen. Die Galerie zeichnet das Blinzeln nur im sichtbaren Porträt ohne Visier und bei erlaubter Bewegung. [Browserbilder aus V307](review/v307-app.webp). Alle acht V307-Modelle wurden mit ihren eingebetteten Texturen in Blender geprüft.

### V307

Schmalere Ärmelabschlüsse, veränderte Armmuskulatur und Waden im [Vergleich](review/v307-proportions.webp). Die [Modellübergabe](runner-3d.md) unterstützt die neuen Gesichter und Frisuren. Die [Browserbilder aus V306](review/v306-app.webp) dokumentieren den Ausgangspunkt der jüngsten Körperkorrekturen. 32 lokale Auswahlbilder und sieben Stadtprofile aus diesem Lauf ersetzen die veralteten Ersatzansichten. Keine Änderung der Laufdaten, Einstellungen, Signierung oder Veröffentlichung.

### V306

Im vergrößerten Replay und im Creator kommt die gleiche Kopfform zum Einsatz. [Haarstruktur und Blick im Studio](review/v306-studio.webp) sowie [zwei Momente im Lauf](review/v306-replay.webp). Die sportlichen Daten, die zeitliche Zuordnung und die Bewegungen des Laufkörpers bleiben unverändert. Der UE5-Export verwendet noch die bisherige Kopfform.

### V305

Im regulären Creator tragen die beiden Figuren die Köpfe aus der [Anatomiestudie](athlete-models.md). Drei Kieferformen, alle bisherigen Frisuren und die persönliche Farbwahl bleiben verfügbar. Die Körper folgen veränderten Querschnitten für Schultern, Oberarme, Taille und Beine. [Vergleich bei gleicher Kleidung und Kamera](review/v305-creator.webp). Die bisherigen Konten und gespeicherten Looks brauchen keine Migration. Der Lauf im Replay nutzt noch das bisherige Modell.

### V304

Der neue [Körpervergleich](review/v304-anatomy.webp) enthält die geschlossenen Beinabschlüsse. Die Studie lässt sich aus den dokumentierten Quellen wiederherstellen. [V303 im Browser](review/v303-app.webp) zeigt den Ausgangspunkt für die überarbeitete Podesthöhe und den engeren Porträtausschnitt.

### V303

Der reguläre Creator bietet unter **Meine Looks → Athleten in 3D** zwei drehbare, anatomisch modellierte Körper in festen Laufsets an. [Vergleich](review/v303-anatomy.webp) und [Herkunft der Modelle](athlete-models.md). Beide lassen sich ohne Speichern prüfen. Kleidungstausch und Laufanimation arbeiten weiterhin mit der bisherigen Figur. Die Änderung hat keine TestFlight-Freigabe.

### V302

Die bisherigen Figuren lassen sich mit dem detaillierten Studio-Kopf für die Laufprüfung exportieren. Der Eigentümer bewertet die menschlichen Proportionen weiterhin als unzureichend. Deshalb werden anatomische Referenzmodelle in neutraler Haltung geprüft. Keine visuelle Freigabe.

### V301

Unter „Meine Looks“ öffnen sich Zak und Zoe mit aktivem 3D direkt in ihrer Begrüßungshaltung. Speichern bleibt ein eigener Schritt. [Vier Ansichten je Gesicht](review/v301-portraits.webp) und [Browserbilder von V300](review/v300-app.webp). Form und Haltung weichen weiter von den Illustrationen ab.

### V300

[Vergleich der App-Ansichten](review/v299-app.webp), [neues Licht und Schultern](review/v300-welcome.webp) und [Shorts im Lauf](review/v300-shorts.webp). Der Modellaufbau benötigt in der lokalen Vergleichsprobe weniger CPU-Zeit und Speicher. Für Geräteleistung, visuelle Abnahme und TestFlight gelten weiter die getrennten Nachweise.

### V299

[Vorlagen und 3D-Pose](review/v299-welcome.webp), [Laufphasen](review/v299-replay.webp) und [Frisuren im Browser](review/v298-heads.webp). Der kurze und der lange Hoodie haben jetzt eigene Schnitte im Replay. Die Anprobe folgt der Hand, wenn der Runner seitlich gedreht wird. Noch zu prüfen sind die neuen Proportionen in der App und auf kleinen iPhones.

### V298

[Browseransichten V297](review/v297-pose.webp) und [Halskorrektur im vergrößerten Replay V298](review/v298-replay.webp). Nur das geöffnete Replay lädt das zusätzliche Kopfmodell. Der Körper im Replay benötigt noch speziell angepasste Schnitte. Die Begrüßung ist auch im kleinen Fenster sichtbar. Bei seitlicher Drehung reicht die Hand bis an die linke Leiste.

### V297

[Zak und Zoe in der Browser-App](review/v296-app.webp) und [Begrüßung im isolierten Renderer](review/v297-welcome.webp). V297 ergänzt die optionale offene Hand im Bereich Körper mit Street Hoodie. Der gespeicherte Look bleibt unabhängig von der Vorschauhaltung. Hände und Muskelverlauf müssen der Vorlage noch näherkommen. Die Prüfung im Browser für diese Pose steht aus.

### V296

[Creator und Referenzvergleich](street-studio.md#v296--zak-und-zoe-als-ganze-figuren). Die beiden Coach-Looks sind optional im Kleiderschrank verfügbar. Gesicht und Körper sind vollständig drehbar. Die neue Haltung und Kleidung, die Frisuren und die lokale Profilbindung sind getrennt von der Freigabe für Geräte zu prüfen. Der Sprint besitzt weiter einen einfacheren Kopf und Körper. Die offene Hand der Begrüßung fehlt noch.

[Browsernachweis für die Wiederherstellung](street-qa.md#gespeicherter-look-und-frisuren-ab-v296). Der synthetische Test von V295 lief erfolgreich einschließlich zweier Kontrollen des gespeicherten Porträts. Keine signierte Ausführung oder Bestätigung von TestFlight.

## V295

[Upgrade und Frisuren](street-qa.md#creator-nach-dem-neustart-ab-v295). Der Browserlauf von V294 zeigt im Replay dieselbe Geometrie für Kurz und Buzz Cut. V295 trennt diese Schnitte für beide Körpermodelle. Die Vorschau des Top Knot im Katalog folgt der seitlichen Kamera. Drei Miniaturen mit Kurz wurden aus dem geprüften Export übernommen. Für den 951-Test ist die Überprüfung des gespeicherten Looks samt Bildern beim nächsten Start ergänzt. Browser, Simulator und Gerät getrennt bewerten.

Nächster Schwerpunkt sind die kompletten Athleten nach den beiden RUNNIT-Originalen. Der 3D-Vergleich mit den Begrüßungsbildern zeigt deutliche Abweichungen bei Kiefer, Lächeln, Schultergürtel, Taille, Haar und Haltung. Visuelle Abnahme offen.

## V294

[Kurzer Schnitt und Kamerawinkel](street-studio.md#v294--kurzhaarschnitt-und-kamerawinkel). Der neue Kurzhaarschnitt soll aus allen Richtungen von Undercut und Buzz Cut unterscheidbar sein. Die Browserprüfung wechselt bei 320 × 568 Pixeln zwischen Top Knot, Kurz und High Braids, prüft die Drehung und kehrt zum Gesicht zurück. In der vergrößerten Wiederholung vor der nächsten Korrektur sind Kurz und Buzz Cut noch identisch. Der Katalogexport erfasst zusätzlich eine Reihe je Körpermodell mit den sieben Frisuren im selben Replay-Moment.

[Kontoprüfung](hosted-auth-smoke.md#own-ranking-consent) auf die eigene Ranglistenfreigabe beider synthetischer Konten erweitert. Fehlerseiten und unpassende API-Fehler gelten nicht mehr als Zugriffsverweigerung. Nur die Tests mit lokal nachgebildeten Antworten wurden ausgeführt. Der reale Test auf einem separaten synthetischen Ziel steht aus.

## V293

[Creator V291 und V292](review/v292-creator.webp) bei gleicher Breite in Chromium, jeweils links vor und rechts nach der Änderung. Der neue Ausschnitt nutzt mehr Raum, die drei Miniaturen je Modell tragen die zugehörigen Gesichter. [320 × 568 Pixel](review/v292-compact.webp) mit Brillenschalter, Zöpfen und Top Knot. Der Knoten verschwindet in der frontalen Ansicht hinter dem Kopf. Die [Browserprüfung](https://github.com/Tokioace/Runnit/actions/runs/49908650864) lief mit synthetischen Konten und reduzierter Bewegung. Die separate [Stirnkorrektur](street-studio.md#v293--stirn-und-haaransatz) wurde mit den Produktionsshadern kontrolliert.

## V292

[Creator in Chromium vor V292](review/v291-creator.webp) mit allen sechs Gesichtern. Die neutralen Miniaturen von Gesicht, Haar und Extras zeigten beim ersten Öffnen noch alte Gesichter. 32 Miniaturen und sieben Stadtporträts stammen jetzt aus dem [geprüften V291-Export](https://github.com/Tokioace/Runnit/actions/runs/49905511825). Beide SQL-Jobs liefen mit festen Image-Digests [erfolgreich](https://github.com/Tokioace/Runnit/actions/runs/49905511685). [Blinzeln, Brillenschalter und Kamera](street-studio.md#v292--augen-und-porträts) in normaler und kompakter Ansicht prüfen. Der Profiltest deckt auch gespeicherte Bilder vor Einführung des zweiten Modells ab.

## V291

[Sechs Gesichter im Creator](street-studio.md#v291--sechs-gesichter) mit individuellen Augen, Nase, Mund und Hautdetails in sechs Farbtönen. Dazu überarbeitete Haare und Schläfen. [Chromium-Vergleich V289 und V290](review/v290-creator.webp). Die Browserprüfung erzeugt zusätzlich Katalogbilder und GLB-Dateien außerhalb des App-Builds. Die Prüfung der Testdatenbank verwendet ab V291 festgelegte Images aus dem letzten erfolgreichen Lauf.

## V290

[Zwei 3D-Köpfe in vier Ansichten](review/v290-heads.webp) mit realistischeren Augen, Brauen und Lippen. Neu modellierte Kiefer, Lider, Nase und Ohrmuscheln. Die sechs Hauttöne und drei Kopfformen bleiben wählbar. Die Bilder stammen aus einem separaten OpenGL-ES-Test mit den Creator-Meshes und Shadern, engerer Kamera und einfachem Hintergrund. Die UI separat anhand der sieben Creator-Aufnahmen aus CI beurteilen.

## V289

Das vergrößerte Replay lädt für Augen, Brauen und Mund dieselbe Bemalung wie der Creator. Ein Ausfall beim Laden führt zur bisherigen Darstellung. Intro und Ghost behalten ihre bisherigen Texturen. [Creator vor und nach dem weicheren Wangenlicht](review/v289-portrait.webp). Der Zweikontentest gehört jetzt zur Browserprüfung im PR.

## V288

[Replay der Testkonten](review/v288-replay.webp) mit den Visierfarben des Creators. Der [animierte Export](runner-3d.md#animierte-replay-modelle) verwendet die tatsächliche Bewegung des Replays. [Vier Phasen in Blender](review/v288-stride.webp) zeigen die beiden synthetischen Standardmodelle mit versetzten Schritten. Sie haben eine einfachere Geometrie als die statischen Creator-Modelle. Die App rendert weiterhin in WebGL.

## V287

[Vergleich der Creator-Modelle](review/v287-faces.webp) mit dichterer Abbildung der Gesichtsmitte auf derselben Textur. Das Visier spiegelt das Studiolicht abhängig vom Blickwinkel. Beide statischen GLB-Modelle wurden erneut in Blender importiert. Das Replay nutzt weiterhin seine eigene Geometrie. Für den [Simulatorlauf V284](https://github.com/Tokioace/Runnit/actions/runs/49877888668) stand kein macOS-Runner bereit. Die Bestätigung des neuen Datenschutzschritts auf iOS steht aus.

## V286

[Gesichter und Spiegelvisiere](review/v286-faces.webp) mit wärmerem Seitenlicht und kühlem Reflex vom Glasdach. [Beim Replay](review/v286-contact.webp) liegen die beiden Schuhschatten am projizierten Aufsetzpunkt. Die Bewegung folgt weiter dem relativen Laufverlauf. Bei WebGL-Verlust bleibt die Vektoransicht mit derselben Zeit verfügbar. Beide Vergleiche zeigen links den vorherigen Renderer und rechts V286.

## V285

[Die beiden statischen Runner](runner-3d.md) werden mit Geometrie, Farben und Bekleidung aus dem Creator exportiert. Beide Dateien wurden in Blender 4.3.2 eingelesen. Für Unreal Engine 5 und iOS liegt noch kein Laufnachweis vor. Die Kontoprüfung nach dem Archivwechsel wartet auf die im Browser tatsächlich aktive Distanz.

## V284

[Nach dem historischen Ergebnis in Runner DNA](review/v284-archive.webp). Die aktive Auswahl bleibt bei 60 m. Mehrere lokale Exporte desselben Ghost-Laufs mit identischem Zeitstempel und identischen Web-Messdaten können die Referenzstichprobe nicht mehr vergrößern. Reale U09/U10-Messungen stehen aus.

## V283

[Replay bei 30 von 60 Metern](review/v283-replay.webp). Im vergrößerten WebGL-Replay trägt die eigene Figur das im Konto lokal ausgewählte Oberteil mit passender Ärmellänge, Kapuze und Stoffgrafik. Jeweils links V282 und rechts V283. Das simulierte Duell mit zwei Konten lief im regulären Offline-Build. Die Aufnahme illustriert die Bewegung. Sie ist keine Rekonstruktion einer gemessenen Körperhaltung.

## V282

[Jeweils links V281 und rechts V282](review/v282-compact.webp). Auf 320 × 568 sind drei Platzierungen samt Hinweis und auf der Wochenseite die Zielanpassung sichtbar. Bei 996 von 1.000 gemessenen Metern zeigen Instrument und Vorlesetext 99 Prozent. Die synthetische Wiederherstellung aus 951 prüft jetzt zusätzlich die private Voreinstellung des Testkontos und den Rückweg aus den Freigaben.

## V281

Wer während einer Änderung der Sichtbarkeit die Seite wechselt, kann die Freigabe erst nach einer neuen Abfrage wieder umschalten. Auch die öffentlichen Listen auf Home, bei Rekorden und in der Rangliste warten in derselben Sitzung auf das Ende des Schreibversuchs. Eine andere Sitzung und die Gastansicht bleiben unabhängig. [Reproduzierbarer Test](street-qa.md#freigabe-beim-seitenwechsel-ab-v281) mit verzögerter Antwort und synthetischen Konten.

## V280

[Creator im Vergleich](review/v280-creator.webp). Die Modellauswahl ist im Hochformat größer. Beide Hände haben einzeln gebeugte Finger und einen abgewinkelten Daumen. Beim Zurückwechseln zwischen zwei Outfits kann der Creator die zuletzt berechneten Modellflächen verwenden. Der zusätzliche Speicher ist begrenzt und wird beim Beenden freigegeben. Die Bewertung am realen iPhone steht aus.

## V279

[Neun Aufnahmen von V276](review/v276-simulator.webp) im unsignierten Simulator zeigen unter anderem die wiederhergestellte Sitzung aus 951 mit 60 m auf Home und 100 m als Vorschlag im Profil. In V279 übernimmt ein Profil ohne aktuellen Lauf die gewählte Distanz. Die Gesamtbilanz der Runner DNA behält frühere Duellsiege. Auf Home und im Profil zählen nur Duelle der jeweils angezeigten Distanz. Der native Diagnoseexport gibt die Sperre auch bei abgewiesener Präsentation wieder frei. UIKit auf dem Gerät bleibt zu prüfen.

## V278

[Duellsuche vorher und nachher](review/v278-map.webp). Die Karte unterscheidet fehlenden Standort, fehlgeschlagene Suche und bestätigte leere Liste. Die letzte bestätigte Liste bleibt bei Ausfall sichtbar und trägt einen Hinweis. Auch alte Direktlinks öffnen die reguläre Karte. Eine stadtbezogene Rangliste benötigt eine bestätigte Stadt. Derzeit liefert der Einstieg keine, daher führt der Link zur globalen Rangliste.

## V277

[Kontobereich vor und nach dem Upgrade der Oberfläche](review/v277-account.webp). Der Bereich zeigt das Outfit des aktiven Kontos von diesem Gerät. Profilbild und Schuhdaten bleiben getrennt. Das Querformat nutzt zwei Spalten. Die Freigabe zur Rangliste wird beim Öffnen geprüft. Das Duell zeigt zwei vorliegende Zeiten bereits während des Wartens in derselben Genauigkeit wie im bestätigten Vergleich. Die Platzierung erfordert weiterhin die Bestätigung.

## V276

[Home und Creator im Bild](review/v275-home-creator.webp). Die Streckenlisten laden den Kartencode erst bei Bedarf. Der simulierte Wechsel von 951 mit verzögerten Sensorantworten und der 60-m-Lauf mit unvollständiger Bewegungserfassung wurden im Browser geprüft. [V275](street-qa.md#home-creator-und-sensorwechsel-ab-v275) und [V276](street-qa.md#wochenwerte-und-coach-ab-v276) beschreiben die Grenzen dieser Nachweise. Sechs erfolgreiche PR-Prüfungen für V274 bei `908d5299`. Im PR-Browserlauf Wochenwerte, Ausfall der lokalen Speicherung und Sprachstart nach dem Laden prüfen. Simulatorbilder und Gerätefreigaben bleiben offen.

## V274

[GPS-Feldtest](street-qa.md#gps-feldtest-ab-v273) mit kompakter Vorbereitung und Hinweis vor Verlust lokaler Werte. [Rückweg und Fokus](street-qa.md#rückweg-und-fokus-ab-v274) mit expliziter Stoppbestätigung und Wiederholungsmöglichkeit. Der 1v1-Browsertest ist erfolgreich. Die letzten zwei Rückwegfälle und die große Schrift mit 100 m im PR-Browserlauf nachprüfen. Sechs erfolgreiche PR-Prüfungen bei `1822371a` für V272. Die letzte bestätigte unsignierte Simulatorprobe bleibt V268. Keine Geräte- oder TestFlight-Freigabe.

## V272

[Rekorde](street-qa.md#knappe-zeiten-ab-v272) unterscheiden knappe Zeiten und kennzeichnen den Umfang der persönlichen Bilanz. Sechs erfolgreiche PR-Prüfungen bei `dcb1a1ae` für V270.

## V271

[Sensoransicht](street-qa.md#sensoransicht-ab-v271) mit neuem Layout und unveränderter Messlogik im Browser geprüft. [Simulator V268](https://github.com/Tokioace/Runnit/actions/runs/49505929613) erfolgreich. Originalaufnahmen lokal noch nicht verifiziert. Künftig die Aufnahmen für Start und Konto getrennt abrufen.

## V270

[Rekorde und Wochenstatistik](street-qa.md#rekorde-und-woche-ab-v270) nutzen die Street-Oberfläche einschließlich bisheriger Direktlinks. Die Screens 067 und 111 im Designvergleich wurden durch neue Aufnahmen ersetzt. Der Test prüft auch das erneute Öffnen des Wochenziels und die Rücknavigation. Die anderen Werkzeuge für Profil und Sensordiagnose gesondert prüfen.

## V269

[Zielzeiten im 1v1](street-qa.md#zielzeiten-im-1v1-ab-v269). Sind beide Zeiten da, bleibt die Wertung bis zum bestätigten Abschluss offen. Der Abbruch für beide wird in diesem Zustand ausgeblendet. Sechs erfolgreiche PR-Prüfungen für V268 bei `50d71453`. [Simulatorlauf](https://github.com/Tokioace/Runnit/actions/runs/49505929613) ohne Signierung gestartet.

## V268

[Rangliste in der iOS-Probe](street-qa.md#rangliste-in-der-ios-probe-ab-v268). Der Browsertest mit der isolierten Simulatoranbindung erreicht über die normale Navigation die vollständige Rangliste bei 60 m. V267 ist in PR #914 bei `31ffda22` mit sechs grünen Prüfungen gesichert. Der letzte belegte iOS-Simulatorlauf betrifft V262.

## V267

[1v1-Ergebnis ohne Replay](street-qa.md#1v1-ergebnis-ohne-replay-ab-v267) nutzt den verfügbaren Platz für das Zielfoto, die beiden Zeiten und die Aktionen. Die sechs PR-Prüfungen für V266 bei `a991857a` einschließlich der [Wiederaufnahme im Browser](https://github.com/Tokioace/Runnit/actions/runs/49501751809) sind grün.

## V266

[Wiederaufnahme bei Listenfehlern](street-qa.md#wiederaufnahme-bei-listenfehlern-ab-v266). Bei einem Listenfehler oder Zeitablauf prüft die Karte den Status eines bekannten Duells. Die neue Browserprobe betrifft die reguläre App mit synthetischen Antworten. Reale WebSocket-Zustellung und Mischbetrieb mit 951 bleiben offen.

## V265

[Rangliste und iOS-Nachweis](street-qa.md#rangliste-und-ios-nachweis-ab-v265). Stabiler Wechsel von der Ladeanzeige zum Hinweis bei einem Fehler. V264 ist bei `6d52e05a` mit sechs erfolgreichen PR-Prüfungen gesichert. V262 ist bei `cf2717a2` im unsignierten iOS-Simulator mit der synthetischen Vorgängersitzung aus 951 geprüft.

## V264

[Distanz und Fokus](street-qa.md#distanz-und-fokus-ab-v264) korrigiert. Zwei zusätzliche Chromium-Szenarien prüfen die unabhängigen Befunde aus V263.

## V263

[Übergang ins Sprintmenü](street-qa.md#übergang-ins-sprintmenü-ab-v263) mit sofort sichtbarem Ziel und ruhigem Logo. Die unabhängige Prüfung hat bei verzögertem Laden zwei falsche Sprintziele und einen Fokusverlust gefunden. Reproduktion und Vergleichsbilder sind dokumentiert.

## V262

[Kompatibilität im regulären Client](street-qa.md#kompatibilität-im-regulären-client-ab-v262) prüft das tatsächlich vom Supabase-SDK gesendete 60-m-Merkmal. Der Simulatorlauf hat dieselbe Prüfung im gebauten Kandidaten ausgeführt. Keine Änderung an der aktiven Datenbank.

V259 bis V262 sind in PR #914 bei `cf2717a2` gesichert. Alle sechs PR-Prüfungen waren erfolgreich. [iOS-Simulatorlauf](https://github.com/Tokioace/Runnit/actions/runs/49496975337) ohne Live-Zugang und Upload bestanden.

## V261

[Auswahl ohne randomUUID](street-qa.md#auswahl-ohne-randomuuid-ab-v261) erhält die Navigation zu Läufen und Vergleichen über die sichere Zufallsquelle des Browsers. Ohne sicheren Zufall öffnet sich die Liste ohne Detailauswahl oder Ersatzgegner.

## V260

[Stabile Navigation](street-qa.md#stabile-navigation-ab-v260) hält die aktive Schaltfläche beim Laden an ihrem Platz. Das Symbol behält bei aktivierter Bewegung seine Rückmeldung. Die Sichtprüfung mit verzögertem Sprintmodul steht aus.

## V259

[Öffentliche Zeiten und Vergleiche](street-qa.md#öffentliche-zeiten-und-vergleiche-ab-v259) erklärt die leere 1v1-Liste und hält die Gegnerwahl beim Vor- und Zurückgehen an die aktuelle Sitzung gebunden.

## V258

[Streckenvorschau](street-qa.md#streckenvorschau-ab-v258) vergrößert den Verlauf eines einzelnen Treffers und trennt im Querformat den Coach von der Suche.

## V257

[Coach nach dem Laden](street-qa.md#coach-nach-dem-laden-ab-v257) startet Hinweise erst auf der sichtbaren Zielseite und erhält den kurzen Jubel beim Gaststart.

## V256

[Private Auswahl im Zeitvergleich](street-qa.md#private-auswahl-im-zeitvergleich-ab-v256) ersetzt die Konto-IDs im regulären Ranglistenverlauf durch ein zufälliges, an die Sitzung gebundenes Ticket. Die [Simulatorprüfung V252](https://github.com/Tokioace/Runnit/actions/runs/49437729710) ist abgeschlossen.

## V255

[Profil bis zum Dock](street-qa.md#profil-bis-zum-dock-ab-v255) gibt dem Gastprofil einen Bereich zur Anmeldung. Bei vorhandener Historie stehen die Profiloptionen und Kontozugänge kompakter zusammen.

## V254

[Navigation beim Laden](street-qa.md#navigation-beim-laden-ab-v254) behält das Dock während langsamer Menüwechsel und verwendet die RUNNIT-Wortmarke mit reduzierbarer Bewegung.

## V253

[Stabile Sprint- und DNA-Auswahl](street-qa.md#stabile-sprint--und-dna-auswahl-ab-v253) erhält Scrollposition und Tastaturfokus beim Wechsel der Distanz, des Rennmodus oder der persönlichen Ansicht.

## V252

[Zielansicht und Zeitkarte](street-qa.md#zielansicht-und-zeitkarte-ab-v252) nutzt die verfügbare Höhe im Hochformat bis zum sicheren unteren Rand. Die Zeitkarte zeigt beide Hände und hebt den Trainingshinweis hervor.

## V251

[Creator nach dem iOS-Upgrade](street-qa.md#creator-nach-dem-ios-upgrade-ab-v251) prüft die lokale Garderobe beim Wiederöffnen. Die Gestaltung folgt ab jetzt dem Masterplan. Offene Sichtprüfung im Apple-Simulator und auf dem Gerät.

## V250

[Zeitkarte für Street Routes](street-qa.md#zeitkarte-für-street-routes-ab-v250) zeigt vor einer freiwilligen Weitergabe die eigene ungeprüfte Trainingszeit ohne Namen, Streckendaten oder Angaben zum Ghost.

## V249

[Trainingsziel in Street Routes](street-qa.md#trainingsziel-in-street-routes-ab-v249) nutzt die V172-Zielgrafik für Solo- und Ghost-Training. Das Ergebnis bleibt eine GPS-Schätzung ohne Wertung.

## V248

[Streckenfreigaben im gemeinsamen Upgrade-Test](street-qa.md#streckenfreigaben-im-gemeinsamen-upgrade-test-ab-v248) ergänzt die isolierte Übung und die lesende Vertragsprüfung um die sechzehnte Funktion. RUNNIT-BETA meldete am 15.12.2026 für alle 16 Signaturen einen fehlenden Eintrag.

## V247

[Ranglistenfreigabe aus der Runner DNA](street-qa.md#ranglistenfreigabe-aus-der-runner-dna-ab-v247) verknüpft die persönliche Ansicht mit der bestehenden Ergebnisfreigabe. Sieben Aufnahmen aus dem unsignierten iOS-Upgrade V245 sind verifiziert.

## V246

[Gastprofil und lokaler Creator](street-qa.md#gastprofil-und-lokaler-creator-ab-v246) öffnet das gemeinsame V172-Profil, den lokalen Creator, Coach und Einstellungen für Gäste. Das bisherige Profil bleibt erreichbar.

## V245

[Private Strecken nach dem iOS-Upgrade](street-qa.md#private-strecken-nach-dem-ios-upgrade-ab-v245) erweitert den Offline-Test von Build 951 um den Weg aus dem Sprint in die Streckenübersicht und zurück ins Profil.

## V244

[Streckencodes und Trainingszugriff](street-qa.md#streckencodes-und-trainingszugriff-ab-v244) ermöglicht das gezielte Öffnen freigegebener Strecken über einen widerrufbaren Code im Testbetrieb. Der Zugriff wird nach der Reservierung erneut geprüft.

## V243

[Widerruf beim Trainingsstart](street-qa.md#widerruf-beim-trainingsstart-ab-v243) hält die Schaltfläche zur Freigabe über der Navigation. Bei fehlendem Zugriff vor der Reservierung schließt sich die Vorschau.

## V242

[Freigaben für Street Routes](street-qa.md#freigaben-für-street-routes-ab-v242) ergänzt die ausdrückliche Freigabe einer privaten Version, Suche, Meldung und Widerruf ausschließlich für den Testaufbau. Der interne Betabuild bleibt davon getrennt.

## V241

[Zielzeit und Streckenende](street-qa.md#zielzeit-und-streckenende-ab-v241) zeigt nach dem Neustart noch offene Zielzeiten und trennt im Streckeneditor nahe Start- und Zielpunkte. Alle fünf PR-Workflows für V240 waren erfolgreich.

## V240

[Bestätigung beim Duellabschluss](street-qa.md#bestätigung-beim-duellabschluss-ab-v240) schützt eine lokale Zielzeit bei widersprüchlichen Abschlussmeldungen. Der iOS-Simulator hat das Offline-Upgrade von 951 auf V238 bestanden.

## V239

[Vom Sprint zu Street Routes](street-qa.md#vom-sprint-zu-street-routes-ab-v239) öffnet eine vor Ort geprüfte Bahn als privaten Sitzungsentwurf. Die Rangliste übernimmt die auf Home angetippte Person, solange beide Zeiten weiter sichtbar sind.

## V238

[Sitzungswechsel im Rennen](street-qa.md#sitzungswechsel-im-rennen-ab-v238) trennt zwei Anmeldungen desselben Kontos und erhält den Lauf beim Tokenwechsel. Die Ergebnisprüfung auf der Karte ist bei vier Größen erreichbar. Offene nächste Prüfung ist der native Wiederanlauf im iOS-Simulator.

## V237

[Verbindliche Duellzuordnung](street-qa.md#verbindliche-duellzuordnung-ab-v237) vergleicht das Ergebnis mit der beim Start bestätigten Paarung, Distanz und Startzeit. Bei einem gemeldeten Abbruch muss die eigene Abfrage die Zuordnung bestätigen.

## V236

[Zielzeit bei Netzwechsel](street-qa.md#zielzeit-bei-netzwechsel-ab-v236) hält private Zeiten beim Wechsel zur Karte vor und prüft im Hintergrund weiter, solange die Karte geöffnet bleibt. Die Kontrolle auf widersprüchliche Endmeldungen folgt.

## V235

[Widerruf beim privaten Check-in](street-qa.md#widerruf-beim-privaten-check-in-ab-v235) ermöglicht das Zurückziehen nach einer unklaren Antwort und erneuter Statusprüfung. Ein zwischenzeitlicher Duellhinweis verhindert eine weitere Ankunft.

## V234

[Knappe Zeiten im Profil](street-qa.md#knappe-zeiten-im-profil-ab-v234) stimmt Bestzeit, letzte Trainings und den Text der Formkurve auf den gespeicherten Abstand ab. Die erneute Sichtprüfung ist offen.

## V233

[Von Runner DNA zum Lauf](street-qa.md#von-runner-dna-zum-lauf-ab-v233) öffnet aktive Bestzeiten in der passenden Liste und einzelne Läufe über eine sitzungsgebundene Auswahl. Die drei Upgrade-Wege über Solo und Ghost sind im Offline-Browser geprüft.

## V232

[Profil nach dem Zieleinlauf](street-qa.md#profil-nach-dem-zieleinlauf-ab-v232) zeigt die Bestzeit und die Form der zuletzt abgeschlossenen aktiven Sprintdistanz. Nur historische Zeiten lassen den bisherigen leeren 100-m-Einstieg unverändert.

## V231

[Sichtprüfung beim Konto-Upgrade](street-qa.md#sichtprüfung-beim-konto-upgrade-ab-v231) bindet die Standortsuche an den iOS-Simulatornachweis. Die isolierte SQL-Probe von V230 ist grün.

## V230

[Standortsuche im Sprint](street-qa.md#standortsuche-im-sprint-ab-v230) hält den Suchknopf in 15 Browserfällen über der Navigation. V225 im Simulator dient als Vorherbild. Die neue iOS-Aufnahme bleibt offen.

## V229

[60 m im bestehenden Ranglistensystem](street-qa.md#60-m-im-bestehenden-ranglistensystem-ab-v229) korrigiert die zweifache Ersetzung für beide Rekordfunktionen. Der Altbestand erfüllt die 16 Katalogbedingungen. Die 60-m-Freigabe und 15 private Schnittstellen fehlen weiterhin auf RUNNIT-BETA.

## V228

[Rollen und Standardrechte](street-qa.md#rollen-und-standardrechte-ab-v228) korrigiert den Fehler in der temporären Ansicht der isolierten PostgreSQL-Probe und prüft explizite Dienstrollenrechte.

## V227

[Private Schnittstellen und Simulatornachweis](street-qa.md#private-schnittstellen-und-simulatornachweis-ab-v227) verbindet eine rein lesende Bestandsprüfung mit der isolierten Upgrade-Probe. Der Simulatorlauf von V225 bestätigt die synthetische Übernahme von 951. Die Standortsuche im Sprint liegt auf iOS tiefer als in V172.

## V226

[Aktive Sprintdistanzen](street-qa.md#aktive-sprintdistanzen-ab-v226) in den Anleitungen für die Geräteabnahme korrigiert. Auswertungen kennzeichnen Altserien und führen fehlende Zeitvergleiche separat auf. Die reale Geräteabnahme bleibt offen.

## V225

[Freigaben](street-qa.md#ranglistenfreigabe-ab-v225) führt aus der Rangliste direkt zur Veröffentlichungseinstellung des eigenen Kontos. Der [iOS-Simulatorlauf für V221](street-qa.md#ios-upgrade-auf-v221) hat den Übergang der synthetischen SDK-Anmeldung aus dem instrumentierten 951-Build bestanden. Alle sechs Aufnahmen visuell geprüft. Neuere Änderungen wie die native Haptik benötigen einen eigenen Durchlauf.

## V224

[Upgradeprobe für vorhandene Konten](street-qa.md#bestandsdaten-vor-dem-60-m-upgrade-ab-v224) prüft nun auch bereits abgeschlossene Duelle vor der Einführung von 60 m. Getrennte Konten, Sitzungssperre, frühere Trainingszeit und unveränderte Millisekunden im isolierten Datenbanktest belegt. Der reale Beta-Stand bleibt unverändert.

## V223

[Haptik im iOS-Paket](street-qa.md#optionale-ios-haptik-ab-v223) über den bestehenden Schalter in Coach und Sound. Kontogebundene Vorschau, Reaktionstraining und Zielrückmeldung. Die Prüfung am Gerät und die Messabnahme stehen aus.

## V222

[Gemeinsame Rivalenprobe](street-qa.md#gemeinsame-rivalenprobe-ab-v222) mit historischen Ergebnissen, Trainingsplatz, Kontaktsperren und Löschpfaden im lokalen, netzwerkisolierten PostGIS bestanden. Die Erweiterungen bleiben in der Probe auf den Rollbackpfad begrenzt. Keine Änderung des Backend-Installationsstands.

## V221

[Kontobilder](street-qa.md#simulatorbilder-ab-v221) werden vor dem nächsten Schritt auf Ladezustände geprüft. Die lokale Browserprobe zeigt das wiederhergestellte Konto, den 60-m-Sprint und das Archiv. Die iOS-Aufnahmen des neuen Ablaufs stehen aus.

## V220

[Meine Rennen](street-qa.md#meine-rennen-ab-v220) zeigt persönliche Zeiten und abgeschlossene Duelle im regulären Konto. Der V218-Simulatorlauf hat den technischen Übergang bestanden. Zwei Aufnahmen zeigen den Ladezustand und bleiben zur visuellen Prüfung offen.

## V219

[Browserprobe mit alter Anmeldung](street-qa.md#anmeldung-aus-951-ab-v219). Der instrumentierte historische Webbuild setzt eine synthetische SDK-Sitzung. Der neue Build stellt sie aus dem simulierten Speicher wieder her. Die native Übernahme und das Update eines realen TestFlight-Kontos müssen separat nachgewiesen werden.

## V218

[Kontowechsel und Simulator](street-qa.md#sitzungswechsel-ab-v218). Begrenzte Laufhistorie auch bei erneuter Anmeldung desselben Kontos abgesichert. Der erneute Simulatorlauf muss den Übergang von Home zu Sprint, Profil und Abmeldung noch belegen. Keine Geräteabnahme.

## V217

[Gruppenunterhaltung](street-qa.md#crew-chat-ab-v217) mit bestätigter Mitgliedschaft, Verlauf und Meldung im regulären Einstieg. Offline mit synthetischen Konten geprüft. Lesezugriff, Versand und Meldung benötigen serverseitige Freigaben. Kein Livebetrieb.

## V216

[Geschützte Anzeige von Crew-Namen](street-qa.md#crew-namen-melden-ab-v216) im regulären Konto. Meldeweg und gemeinsame Sperre im isolierten Kandidaten. Das Freigabefenster für die Moderation bleibt geschlossen.

## Prüfstand V215

[EXPLORER](street-qa.md#explorer-ab-v215) ergänzt die siebte Medaille des V172-Profils. Nur freiwillig gemerkte Street Routes der aktuellen Sitzung tragen 50 XP bei. Die [erneute Simulatorprüfung](https://github.com/Tokioace/Runnit/actions/runs/49267069924) betrifft V214.

## Prüfstand V214

[Begrenzte Kaltstartdiagnose](street-qa.md#kaltstart-von-951-ab-v214) für die historische Offline-Kopie. Der erneute Simulatornachweis steht aus.

## Prüfstand V213

[Bildvergleich der Startseite und Sprintauswahl](street-qa.md#startseite-und-bildvergleich-ab-v213) im Browser. Crew-Zugang und Terminplanung direkt von Home. Im [Offline-Simulator für V210](https://github.com/Tokioace/Runnit/actions/runs/49261990821) war der alte Startbildschirm sichtbar. Der 951-Nachweis fehlte, das Update wurde nicht erreicht.

## Prüfstand V212

[Private Crews](street-qa.md#private-crews-ab-v212) unter Rivalen → Kontakte → Crew mit Rollen, persönlichen Einladungen und 24 Stunden Schutz vor Wiederholung. Die gemeinsame V172-Navigation führt zu Kontakten, Terminen, Crews und Bilanz. Der Serververtrag ist ausschließlich für die isolierte Prüfung vorgesehen. Gruppenchat, Crew-Termine, Teamwertung und Meldeweg für Crew-Namen bleiben offen.

## Prüfstand V211

[Isolierte Datenbankprobe](https://github.com/Tokioace/Runnit/actions/runs/49263710886) und alle vier weiteren automatischen Workflows für `c0055954` bestanden.

[Kalender](street-qa.md#privater-kalender-ab-v211) im regulären Einstieg unter Rivalen → Kontakte → Termine. Zugesagte Zeiten, Anfragen und eigene Vorschläge bleiben getrennt. Eine Auswahl lädt den aktuellen Kontakt und Plan neu. Die private Datenbankfunktion ist nur ein Kandidat für die isolierte Prüfung.

## Prüfstand V210

[Kontowiederherstellung](street-qa.md#kontostart-ab-v210) über das reguläre SDK in einer isolierten Quellkopie des Offline-Simulators. Lokaler Browserdurchlauf mit nachgebildeter Brücke bestanden. iOS-Lauf ausstehend. Keine echte Anmeldung oder Apple-Verteilung.

## Prüfstand V209

[Isolierte Bestandsprobe](street-qa.md#revancheprobe-ab-v209) für die Revanche mit vorherigem Trainingsplatz und historischer Ergebnispaarung. Die isolierte Datenbankausführung ist [bestanden](https://github.com/Tokioace/Runnit/actions/runs/49260744455).

## Prüfstand V208

[Zwei Konten, Wiederaufnahme und Rangliste](street-qa.md#zwei-konten-ab-v208) im Browser. Die lesende Katalogprüfung der Beta zeigt weiter fehlende Voraussetzungen. Keine Freigabe für echte 60-m-Duelle.

## Prüfstand V207

[Gerätepaket und Simulatorprüfung](street-qa.md#paketgrenze-ab-v207) beim Build getrennt. Vergleich lokal mit Testkonfiguration, ohne Apple-Signierung.

## Prüfstand V206

[Höhenprofil und Streckenansicht](street-qa.md#höhenprofil-ab-v206) mit synthetischen Geländedaten geprüft. Der [Offline-Wechsel von 951 auf V203](street-qa.md#simulator-und-speicherwechsel-ab-v203) bestand im selben iOS-Simulator. Die Home-Aufnahme zeigt den Gast. Echte Konten auf iPhones und TestFlight bleiben offen.

## Prüfstand V205

[Bestzeit, Replay und Training gegen den eigenen Ghost](street-qa.md#ghost-im-streckentraining-ab-v205) mit zwei GPS-Testläufen im regulären Einstieg geprüft. Das Speichern der relativen Spur ist freiwillig und gilt pro Versuch. Ein Ghost ist nur in derselben Sitzung und Streckenversion verfügbar. Die Freigabe für reale Trainings bleibt offen.

## Prüfstand V204

[Streckensuche und Bildvergleich](street-qa.md#streckensuche-ab-v204) mit der neu gerenderten Originalversion V172. Die Übersicht vereint Entwürfe und private Versionen. Standortabfrage nur auf Wunsch. Öffentliche Freigaben sind weiter offen.

## Prüfstand V203

Der [Simulatorlauf für V201 und der neue Upgrade-Test](street-qa.md#simulator-und-speicherwechsel-ab-v203) sind getrennt dokumentiert. Der erste Lauf bestätigt die Reaktion auf verweigerten Standort. Das Update im selben Simulator wurde anschließend auf GitHub bestätigt. Geräte-, Konto- und TestFlight-Abnahme bleiben offen.

## Prüfstand V202

[Postfach und Lesepositionen](street-qa.md#privates-postfach-ab-v202) im regulären Einstieg mit Testkonten geprüft. Die Glocke führt zum Kontaktbereich. Eine frühere Nachricht lässt sich auch nach 30 eigenen Antworten als gelesen erfassen. Der Serverkandidat ist auf der produktiven Datenbank nicht installiert.

## Prüfstand V201

[Unterbrochene Zielbestätigung aus 951](street-qa.md#unterbrochene-zielbestätigung-beim-update-ab-v201) im Browser geprüft. Kein zweites Senden nach dem Wechsel. Der offene Lauf bleibt kontogebunden, der abgeschlossene Archivlauf hat keine Revanche. Die alte TestFlight-Beta bleibt unverändert. Der Standorttest im iOS-Simulator muss nach dem Fehlversuch aus V199 erneut ausgeführt werden.

## Prüfstand V200

Die [private Revanche](street-qa.md#revanche-und-realtime-ab-v200) führt nach einer bestätigten Paarung mit freigegebenem Kontakt zur Terminauswahl. Beim Wiederverbinden prüft die App den Status einer privaten Lobby erneut. Die isolierten [vier konkurrierenden Datenbankverbindungen](https://github.com/Tokioace/Runnit/actions/runs/49250255695) aus V199 haben genau ein privates Duell erzeugt. Noch offen sind unter anderem ein Live-Test mit zwei Geräten und ein realer Upgrade-Nachweis über TestFlight.

## Prüfstand V198

Im [zweiten Simulatorlauf](street-qa.md#platz-für-home-ab-v196) sind beide unteren Aktionen auf Home sichtbar. V197 sichert unbestätigte Ziele vor dem nächsten Einzelstart. V198 bringt den [privaten Check-in](street-qa.md#privater-check-in-ab-v198) über den vereinbarten Termin in die reguläre Lobby. Der Serverteil ist ein separater Prüfkandidat. Ein Rennen zwischen zwei iPhones, die bestehende Beta-Datenbank und TestFlight sind noch offen.

## Prüfstand V196

[Simulator und Replay](street-qa.md#simulator-und-replay-ab-v195) sowie [Home](street-qa.md#platz-für-home-ab-v196). V192 startete auf dem iOS-Simulator mit Offline-Daten. V195 zeigt das pausierte Replay direkt. V196 korrigiert überdeckte Aktionen bei der Rangliste. Kein signiertes Archiv oder Apple-Upload.

## Prüfstand V194

[Private Termine](street-qa.md#private-termine-ab-v194). Die neue Ansicht vereinbart nur die Zeit. Einen privaten Rennstart, den regelmäßigen Bereinigungslauf und die Freigabe des Serverdienstes gesondert prüfen. Der isolierte Testdienst bleibt vom regulären Einstieg getrennt.

## Prüfstand V193

[Kontogebundene Wiederaufnahme](street-qa.md#wiederaufnahme-ab-v193). Widersprüche zwischen Lobby, Realtime, Ready-Antwort und lokalem Zieleinlauf dürfen keinen neuen Countdown auslösen.

## Prüfstand V192

[Zielvergleich und Prüfungen](street-qa.md#1v1-ziel-ab-v192). Beide Perspektiven nutzen die V172-Zielkomponenten im regulären Einstieg. Der Chat zeigt beim ersten Versand den laufenden Abgleich. Die synthetischen Browserläufe bestanden. Keine produktive Aktivierung und kein Apple-Upload.

## Prüfstand V191

[1v1 und Bilder](street-qa.md#duellnachweis-ab-v191). Bestätigte Zeiten überstehen fehlerhafte Folgeantworten. V190 bestand fünf GitHub-Workflows inklusive der isolierten SQL-Prüfung. Für die Chatprüfung steht nach vorzeitiger Wiederholungsanzeige ein neuer Lauf aus.

## Prüfstand V190

Auf dem regulären iOS-Trainingspfad öffnet die Karte zuerst eine Vorschau. Erst die zweite Aktion fordert den iOS-Teilen-Dialog an. [Prüfgrenzen](street-qa.md#zeitkarte-ab-v190). Der native Dialog und das finale Bild im Empfänger bleiben auf Geräten zu prüfen.

## Prüfstand V189

Die Zielansichten der V172-Vorschau und der regulären Solo- und Ghost-Läufe verwenden dieselben Komponenten für Zielfoto, Zeitvergleich und Runner DNA. [Prüfstand](street-qa.md#sprintziel-ab-v189). Die Trainingskarte bleibt ungeprüft und ohne Namen oder Position. Die Konto- und Speicherlogik ist weiterhin getrennt.

## Prüfstand V188

Der reguläre Chat wartet auf einen erreichbaren Meldedienst. Der [SQL-Kandidat und seine Abnahmen](street-qa.md#meldeschutz-ab-v188) bleiben vollständig lokal. Es gibt keine aktivierte Moderationsstelle und keine Freigabe für echte Nachrichten.

## Prüfstand V187

Der manuelle Simulatortest benötigt das sichtbare Intro, den Übergang per Starttaste und Home mit den drei aktiven Sprintdistanzen. [Prüfweg](street-qa.md#simulatorstart-ab-v187). Kein neuer macOS-Lauf, kein Gerätetest und kein Upload.

## Prüfstand V186

- Der erste Start an der App-Wurzel verwendet die V172-Eröffnung auch ohne Anmeldung. Bereits gesehenes Intro und reduzierte Bewegung führen zu Home. Die Anmeldung wird zuerst wiederhergestellt. Der bisherige Start ist mit /?classic=1 erreichbar.
- [Nachweise zum Gaststart](street-qa.md#gaststart-ab-v186) trennen den älteren Bildvergleich vom noch offenen Kaltstart auf dem Gerät.

## Prüfstand V185

- Beide Seiten eines bestätigten Kontakts können einen privaten Textchat öffnen. Auf dem Gerät verbleibt die aktuelle Ansicht im Arbeitsspeicher. Bei verlorener Versandantwort erfolgt zunächst eine Leseprüfung. Der Serverkandidat ordnet eine manuelle Wiederholung demselben Sendeauftrag zu.
- Zugriff und Nachrichten sind an die bestätigte Beziehung gebunden. Die Rückkehr aus dem Hintergrund erfordert einen neuen Lesezugriff. Die Bestätigung zum Entfernen und Sperren beschreibt den Verlust des Chats für beide Seiten. [Stand und offene Prüfungen](street-qa.md#privater-textchat-ab-v185).

## Prüfstand V184

- Unter Rivals → Kontakte kann ein Konto frühere Gegner anfragen und Anfragen annehmen, ablehnen oder zurückziehen. Entfernen und Sperren erfordern eine Bestätigung. Ohne Serverunterstützung wird die fehlende Verfügbarkeit ausgewiesen.
- Die Kontaktsperre verhindert Anfragen in beide Richtungen. Verlauf, öffentliche Ranglisten und die Teilnahme an Duellen sind davon unabhängig. [Prüfungen und Grenzen](street-qa.md#kontakte-ab-v184).

## Prüfstand V183

- Der reguläre Einstieg zeigt freigegebene globale Zeiten mit der V172-Rangliste. Der direkte Vergleich erfordert dieselbe aktuelle Liste. Die klassische Ansicht bleibt für Archiv, weitere Rekorde und frühere Einstellungen erhalten.
- Ein Training startet erst nach einer bestätigten Reservierung für Konto und Sitzung. Ohne Serverunterstützung bleibt die Ortung für diesen Lauf aus. Die Kandidaten für die Datenbank sind nicht ausgerollt. [Nachweise und offene Tests](street-qa.md#streckentraining-und-rangliste-ab-v183).

## Prüfstand V182

- Die V172-Wiedergabe ist in bestätigten Solo-, Ghost- und Duellergebnissen verfügbar. Sie zeigt die eigene Laufspur mit Zwischenzeiten, Tempoauswahl und Zeitlupe. Nur der relative Verlauf der aktuellen Messung wird verwendet. [Vergleich und Prüfumfang](street-qa.md#rennwiederholung-ab-v182).
- Der letzte GPS-Messpunkt kann hinter dem Ziel liegen. Die Abgleichdistanz stammt deshalb aus dem bestätigten Duell. Zeit und Platzierung bleiben unverändert.

## Prüfstand V181

- Die reguläre App verwendet auch für Gäste das Home von V172. Nach Anmeldung bleibt die gewählte Sprintdistanz erhalten. Die Duellkarte übernimmt Beleuchtung, Fassaden, Standortanzeige und Startpunktauswahl. [Vergleich beider Versionen](street-qa.md#gast-und-duellkarte-ab-v181).
- Die Planung ist mit ungenauem oder altem Standort möglich. Vor Veröffentlichung wird die Position erneut geprüft. Bei fehlendem Standort gibt es eine Rennvorschau ohne Wertung.
- Beim Streckentraining kann eine verspätete erste Positionsabfrage einen laufenden GPS-Watch nicht mehr unterbrechen. Die Zielprüfung berücksichtigt die Laufrichtung und das letzte Segment.

## Prüfstand V180

- Anmeldung und Registrierung übernehmen das Motiv und den Aufbau von V172. Der reguläre Zugang bleibt beim bisherigen Auth-Dienst. Die Browserprüfung deckt Passwort, OTP, Gast, sichere Rückkehr und Neustart ab. Die simulierte iOS-Umgebung verwendet einen flüchtigen Testspeicher.
- Private und lokale Strecken erhalten einen Zugang zum ungewerteten GPS-Training. Nach Prüfung des Weges, der Identität, der lokalen Wiederherstellung und aktiver Duelle beginnt die Ortung. Hintergrund, GPS-Ausfall beim Lauf oder Abbruch beenden den Versuch. Keine Speicherung der Trainingszeit. [Browserprüfung und Grenzen](street-qa.md#anmeldung-und-streckentraining-ab-v180).

## Prüfstand V179

- Der reguläre Einstieg zeigt Profil, Runner DNA, Medaillen, beide Creator-Modelle, Coach, Hintergrundmusik, Ansagen und Intro. Das bisherige Profil mit den Kontofunktionen bleibt über „Konto & Datenschutz“ erreichbar. Die private Outfit-Sicherung überträgt nur die ausgewählten Merkmale. Bei Wechsel der Sitzung vor der Übertragung bricht sie ab.
- Die eigene Auswahl „Privat“ setzt einen bestätigten Speicherdienst voraus. Sonst bleibt der Entwurf in der aktiven Sitzung. Der SQL-Kandidat ist ausschließlich isoliert erprobt. [Vergleich und Abnahmegrenzen](street-qa.md#profil-und-studio-ab-v179).
- Die bisherige Beta 951 kann noch alte Distanzen anbieten, während die geplanten Schreibregeln neue Sprints auf 50, 60 und 100 m begrenzen. Vor Umschaltung den Übergang einschließlich offener Rennen und unbestätigter Ergebnisse absichern. Bisher keine Änderung an der aktiven Installation.

## Prüfstand V178

- Angemeldete Konten sehen die V172-Komponenten für Home und Rennmenü mit echter Kontenanbindung. Die Bilanz bezieht sich auf eigene Duelle. Medaillen und Level werden privat aus geladenen Abschlüssen berechnet und sind keine serverseitigen Ranglistenwerte. Keine erfundenen Nachrichten oder Crew-Einladungen. Reaktionsspiel und Vorschau erzeugen keine bewerteten Läufe.
- [Browservergleich und Datenbankgrenzen](street-qa.md#bildvergleich-ab-v178). SQL für private Streckenversionen mit Besitzerprüfung, Sitzungsschutz und Löschpfad wurde in einer isolierten Datenbank geprüft. Der Dienst ist in der Beta noch nicht installiert. 60 m und die erweiterte Duellsperre sind vor dem Rollout ebenfalls abzugleichen.

## Prüfstand V177

- Der reguläre Streckeneditor hält lokale Skizzen nur im Arbeitsspeicher der aktiven Anmeldung. Er schreibt keine privaten Entwürfe in den Browser-Sitzungsspeicher. Bei einem normalen Tokenwechsel bleiben sie erhalten. Neuladen, Abmelden oder Wechsel der Sitzung beendet den Zugriff. Damit ist die V176-Angabe zur Speicherdauer überholt. Kein Eingriff in die iOS-Keychain oder in bestehende Läufe.
- [Prüfung zu CodeQL #88](street-qa.md#streckenschutz-ab-v177). 1.810 lokale Tests, 10 API-Tests, 42 iOS-Projektprüfungen, TypeScript und beide Builds erfolgreich. Status des GitHub-Befunds getrennt prüfen.

## V176

- Home → Routes → Fußweg oder manuelle Skizze → privater Entwurf → neue Version. [Editor und Detailansicht im Vergleich](review/account-routes.webp). Der reguläre App-Einstieg nutzt den vorhandenen Editor ohne Kopplung an den Web-Testdienst. Straßenkarte, Fußwegsuche und Höhenprofil erfordern jeweils einen bewussten Aufruf.
- Die Entwürfe im Sitzungsspeicher sind an Dienst und Konto gebunden. Sie können nach Abmeldung beim selben Konto wieder sichtbar sein und beim Schließen verloren gehen. Sie sind weder veröffentlicht noch im Profil synchronisiert. Die [synthetische Prüfung](street-qa.md#streckenplanung-ab-v176) deckt zwei Konten, eine Rundkursversion und deren getrennte Löschung ab.
- Offen bleiben private Kontospeicherung mit Prüfung der Eigentümerrechte, öffentliche Freigabe, Start und Zeitmessung auf der Strecke, reale Kartendienste im iOS-WebView und die Standortabnahme. Die reguläre App bietet diese Starts noch nicht an.

## V175

- [1v1-Ergebnis vorher und nachher](review/account-finish.webp) im regulären Offline-Paket. Zwei getrennte Browserkontexte mit synthetischen Konten, eine verlorene Schreibantwort, zwei bestätigte Zeiten und korrespondierender Abstand. Bestätigter Sieg mit Pokal und Jubel. Abbruch, Diagnose und Rückkehr bleiben verfügbar. Knappe Zieleinläufe unter 10 ms Abstand zeigen drei Nachkommastellen der gespeicherten Werte. Das belegt keine Sensorpräzision.
- [Acht gleichzeitige Datenbankfälle](street-qa.md#duellabschluss-ab-v175) in lokalem PostGIS. Der Installationskandidat schließt doppelte Rollen und die Nutzung einer während des Wartens widerrufenen Sitzung aus. Keine Änderung der laufenden Datenbank.
- 1.808 lokale Tests, 10 API-Tests und 42 iOS-Projektprüfungen erfolgreich. TypeScript, Street-Build und Offline-Paket gebaut. Echte Geräte, reales Realtime, Klangabnahme und verifizierte Zeitmessung bleiben offen.

## V174

- Regulärer Build mit Street-Lobby, Countdown und Live-Anzeige. [Vorher und nachher](review/account-duel.webp) bei 390 × 844 mit synthetischen Daten. Die simulierte Wiederaufnahme prüft serverbestätigten Abbruch, keine Bereitschaft bei verweigertem Standort und keinen Startknopf bei historischen Distanzen. Die Realtime-Behandlung verwirft zurückgezogene Duelle auch vor einer verspäteten Beitrittsantwort. Ein sichtbares eigenes Angebot sperrt den Beitritt.
- [Browser und SQL](street-qa.md#gemischte-geräte-und-wiederaufnahme-ab-v174) getrennt geprüft. Solo und Ghost für 50/60/100 m einschließlich Profil-Zeitabgleich. PostgreSQL 17 und PostGIS 17-3.5 in lokalen Einwegcontainern, darunter gemischte Clientfähigkeiten, Sitzungswechsel, Altzeiten, Starttermin, parallele Zieleinläufe, frisches und teilweise aktualisiertes Schema. Keine produktive Änderung. 1.801 lokale Tests, 42 iOS-Projektprüfungen, zehn API-Tests, TypeScript und beide Builds bestanden. npm-Audit des Zweigs ohne Befund. Warnungen auf dem Standardbranch separat verfolgen.
- Offen bleiben der Nachweis tatsächlicher Realtime-Zustellung und der Zugriff mit unterschiedlichen Versionen auf dasselbe Konto. 951 unterstützt keine 60-m-Messung. Fehlende Clientkennzeichnung sperrt aktive 60-m-Zeilen. Die neue App überprüft aktive Duelle auch per REST. Server muss konkurrierende Beitritte und eigenes Hosting kontoübergreifend konsistent verhindern. Ergebnisbestätigung mit zwei Clients und signierte Geräteprüfung stehen aus. Die restlichen Kernfunktionen aus V173 bleiben im Umfang.

## V173

- Der reguläre App-Einstieg nutzt für angemeldete Konten die Street-Startseite, 50/60/100 m, Solo und den besten eigenen Ghost pro Gerät und Distanz. Die bestätigte private Zusammenfassung kommt über den vorhandenen Supabase-Client. Der Live-Vergleich verwendet relative Wegpunkte der bestätigten Messung. Alte Zeiten bleiben Archivdaten. Kein Ready für alte 75-m-Lobbys. Ausstehende Zielmeldungen bleiben wiederherstellbar.
- [Browservergleich](review/account-upgrade.webp) bei 390 × 844 mit synthetischem Konto. Oben Home und Sprint vor der Integration und das bisherige Profil, unten die neuen Ansichten. [60-m-Test](review/account-sprint.webp) mit Solo-Ergebnis, Ghost, Ziel und Profil. Chromium mit reduzierter Bewegung, zusätzlich Home und Ghost-Auswahl 320 × 568, 440 × 956 und 568 × 320. Überlappung am kleinen Header und Tonknopf korrigiert. Keine visuelle Endabnahme.
- [Upgrade-Prüfung](street-qa.md#regulärer-einstieg-ab-v173) bestanden. 1.801 lokale Tests, 42 iOS-Projektprüfungen, zehn API-Tests, TypeScript, beide Builds und Offline-Webpaket. Neuer Build-Schutz gegen Testclient und Testtransport. Keine signierte Installation, keine echte Keychain oder Datenbank geprüft. Gerät und alte Beta unverändert.
- Offen bleiben unter anderem das Verhalten mit älteren Datenbankschemata, vollständige 50/100-m-Läufe im regulären Browser, durchgehendes 1v1, Routen, Creator, Realtime, Rivalitäten, Audio, Community und reale Geräteabnahmen. Die frühere 75-m-Auswahl darf nie wieder für Starts erscheinen. Vor produktiver Nutzung der 60 m insbesondere den installierten Stand der SQL-Kandidaten für Starts, private Speicherung und Ranglisten prüfen.

## V172

- Webcode V172 ab542e0b, Versionsvorbereitung d7d1773f, Abschlussprüfung b6be9a71 und cdd9649b im Entwurf [#914](https://github.com/Tokioace/Runnit/pull/914). Vor jeder Übernahme aktuellen PR-Head, Annotationen und die eigenständige CodeQL-Ergebnisprüfung abgleichen. Dieser Arbeitsstand ist noch kein TestFlight-Update.
- Die beiden Stadionbahnen teilen Kopfgeometrie, Material und Accessoires für identische Looks. Alle sieben Frisuren und sechs Accessoires verglichen, sechs Ansichten in Chromium vor und nach der Anpassung gerendert. Keine Änderung der Messung. Chronik bis V171 siehe unten.
- Am Zwischenstand b6be9a71 bestanden 1.786 Tests, TypeScript, beide Web-Builds, 42 iOS-Projektprüfungen und 10 paketierte API-Tests. cdd9649b ergänzt zwei Tests der gleichverteilten Zufallsauswahl. Lokale Simulationen mit Chromium für Creator, Reaktion, Rückkampf, Ghost, öffentliche und private 1v1-Angebote, gesperrte Kontakte, verlorene Schreibantworten und Audioworker. Auch bei einer verlorenen Schreibantwort nur eine Übermittlung des öffentlichen Angebots. Die Beobachtung gilt für die synthetischen Testfälle.
- Die GitHub-CI erzeugt das Capacitor-Projekt für die normale App. Version 1.1 ist vorbereitet. Der bisherige Upload 1.0 (951) bleibt unangetastet. Vor Freigabe müssen der Street-Einstieg und die echten Konten dieselben Abläufe unterstützen. Weder die Testdaten noch das lokale API als Apple-Update ausliefern.
- Nächster Schritt im isolierten Zweig ist ein automatisierter Upgrade-Test für eine bestehende Testsitzung mit historischem 75-m-Lauf. Anschließend Home, Sprint, Solo/Ghost, Ergebnis und Profil an den normalen App-Einstieg anbinden, siehe [AGENTS.md](../AGENTS.md).

## V171

- In der 3D-Demo folgen neun Creator-Oberteile dem bewegten Oberkörper. Einmalig je Outfit eine Ebene mit 128 × 128 Pixeln plus fünf kleineren Stufen. Kein zweiter Upload beim anonymen Ghost. Ärmel und Kapuzen unterscheiden die Schnitte. Zwei Drucke an der Rückennaht korrigiert.
- Fünf Oberteile in Chromium angesehen, vier davon vor und nach der Änderung. Kamerawechsel und Rotation ohne weiteren Upload, je ein neuer nach Bewegungsreduktion und simuliertem Grafikverlust. Der zuerst zu früh ausgeführte Zählertest ist korrigiert und erneut bestanden. Studio, Zeitlupe, Ghost, Intro, Replay, beide Builds, TypeScript, 1.785 lokale Tests und zehn API-Tests bestanden. Keine echte iPhone-Abnahme.

## V170

- In der Web-Beta teilen sich drei Dachbeläge und der neutrale Untergrund denselben Rohdatenumfang wie die frühere einfarbige Bodentextur. Alle acht Materialien zusammen 56 KiB. Keine zusätzliche Quelle, Ebene oder laufende Berechnung. Hauptstraßen klarer eingefasst.
- Zwei Entwurfsrunden und unabhängige Sichtprüfung bei identischen synthetischen Testkacheln. 3D und 2D bei 390 × 844 und 320 × 504, Kartenwiederherstellung, Privatsphäre, Streckenskizzen, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden. Reale Kacheln und iPhone-GPU bleiben getrennte Abnahmen.

## V169

- In der 3D-Zeitlupe endet die karierte Linie an den Banden. Seitlicher Belag, Glasstützen und Reflexionen sind in der vorhandenen Geometrie verankert. Kein zusätzlicher Zeichenaufruf. Die Änderung der Boden- und Bandenfarben ist auf die Zielkamera begrenzt.
- Vorher und nachher bei 6,590 s und 8,090 s, 390 × 844 und 568 × 320 verglichen. Separat Sieg, Niederlage mit großem Abstand, Remis, Vorschau, alle neun Intro-Einstellungen, Wiederherstellung, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden. Performance auf dem iPhone offen.

## V168

- In der Rennvorschau sitzt die deckende Startziffer über einer eigenen Pulslinie, die Beschriftung darunter. Reduzierte Bewegung deaktiviert die Ziffernanimation. Keine neue Uhr oder Sensorabfrage.
- Im Browser reproduziert, dass ein über den Zieleinlauf hinweg gehaltener Pause-Knopf beim Loslassen die Wiederholung startet. Die beiden Aktionen haben nun getrennte DOM-Elemente. Wiederholung desselben Tests bleibt im Zielbild.
- Vorschau, Auflösungswechsel, Ghost-Training mit Sieg, Remis und Niederlage, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden. Keine echte iPhone-Abnahme.

## V167

- Sichtbarkeit im 1v1-Entwurf vor der Freigabe mit Globus oder Schloss. Zak und Zoe im öffentlichen Hochformat. Bei Problemen hat die Wiederherstellung Vorrang. GPS-Genauigkeit bei aktueller Messung, manuelle Aktualisierung bei altem Punkt direkt im Dialog.
- Nach unabhängiger Kritik Fehler 3 reproduziert. Alter Punkt lässt sich nun nach Timeout und Fehler 2 erneuern. Im Querformat verdeckte der transparente Kopf den GPS-Knopf, nach Korrektur tatsächlichen Tap bei 568 × 320 geprüft. Teststandort und 100 m blieben erhalten, kein Schreibzugriff durch die Aktualisierung.
- Sechs lokale öffentliche Abläufe sowie privater Termin mit Drittkonto, fünf Formulargrößen, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden. Karten- und GPS-Daten simuliert. Physische Abnahme weiter offen.

## V166

- Der direkte Vergleich richtet sich nach der Breite der Ranglistenspalte. Dreistellige Ränge bleiben zusammen. Ausgewählte Zeile in Blau, eigener Platz in Lime. Beide Vergleichszeiten haben dieselbe Genauigkeit im Kopf und in der Liste. Auch bei einer von 100 Einträgen abgeschnittenen Ranggleichheit bleibt die eigene Zeit sichtbar.
- Lokale Browserprüfung mit 100 Testeinträgen über sieben Größen, Home über 15 Layouts, Rivalität, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden. Echte Geräte und Mehrgeräte-Rennen offen.

## V165

- Home zeigt außerhalb der ersten drei Zeilen die Führung, die nächstschnellere öffentliche Zeit und den eigenen Platz. Direkter Vergleich mit exakt demselben Ziel. Bei unvollständiger Liste kein erfundener Abstand. Die Kopf-an-Kopf-Zeiten erhalten bei Bedarf eine dritte Nachkommastelle.
- Browserprüfung über 15 Layouts mit gleicher Zeit auf Platz 99, Rang 100, nach Review auch 101 und außerhalb der Daten auf 128. Distanzwechsel, Rivalität, Ergebnispräzision, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden.

## V164

- Der Gesichtsschnitt bestimmt nun Lidöffnung, Augenwinkel und Brauen. Nach unabhängiger Kritik an der zu strengen Mimik wurden bei zwei Varianten die inneren Brauenenden angehoben. Sechs Köpfe frontal und halbseitlich mit und ohne Visier verglichen. Halsübergang ohne neue Lücke in diesen Ansichten.
- Vier Bildschirmgrößen, Zubehör und gespeicherte Porträts, WebGL-Wiederherstellung, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden. Browser mit Softwaregrafik, keine echte iPhone-Abnahme.

## V163

- Bei Undercut und Kurz verschwinden die geraden Ansatzkanten hinter fünf versetzten Strähnen. Beide Körpermodelle frontal und seitlich in zwei Entwurfsrunden im 3D-Creator überprüft. Gespeicherte lokale Porträtbilder werden beim nächsten Speichern erneuert.
- Wiederherstellung und Neuausrichtung, Größenlimit des 16-Bit-Indexpuffers, TypeScript, beide Builds, 1.784 lokale Tests und zehn paketierte API-Tests bestanden. Keine echte iPhone-Abnahme.

## V162

- Bei gleicher Pixelgröße bleibt der WebGL-Zeichenpuffer erhalten. Öffnen und zweimaliger simulierter Kontextverlust führten zuvor zu zwölf Größen-Zuweisungen, davon zehn mit unveränderten Werten. Danach zwei Zuweisungen und keine Wiederholungen. Geräteverbrauch nicht gemessen.
- restore, studio, creator mit echter Größenänderung, Drehwinkel, Schuhwahl, sechs Hochformatgrößen, vergrößertem Text und 2D-Ausweichansicht bestanden. TypeScript, beide Builds und 1.784 lokale Tests grün. Browserbilder vor und nach Wiederherstellung verglichen.

## V161

- In Rivals haben Startzeiten eine eigene Spalte. Offene Vorschläge, stummgeschaltete Einladungen und bestätigte Duelle sind unterscheidbar. Bei einem Wechsel des UTC-Offsets stehen die Zeitzonen an beiden Zeiten. In kurzem Querformat stehen Motiv und Navigation links vom Kalender.
- Erster Termin auf 320 × 504, 568 × 320 und 844 × 390 erreichbar. Separat geprüft mit langen Namen und vier synthetischen Terminen, korrektem Link zum Beitrag, Zeitumstellung, Ablauf offline und Crew-Chat. 1.784 lokale Tests, zehn paketierte API-Tests, TypeScript und beide Builds bestanden. Quer bei 844 × 390 noch sichtbarer Zwischenraum bei nur einem Termin.

## V160

- Zum Startzeitpunkt verschwand ein vereinbartes 1v1 aus Home und Terminen. Im bestehenden Zeitfenster bis eine Stunde nach dem gewählten Termin bleibt der Chat erreichbar. Künftige Zusagen haben auf Home Vorrang. Kein Nachweis eines laufenden Rennens. Zeitgrenze mit Chat und Startprüfung geteilt. Stummschaltung, Rückzug, Berechtigungen und tatsächliche Gültigkeit des Kartenpunkts bleiben getrennt.
- Chromium mit lokalen Konten vor und nach der Uhrzeit einschließlich Öffnen des ursprünglichen Beitrags. 15 Home-Layouts, privates Duell, synthetische Berliner Zeitumstellung und Ablauf ohne Netz geprüft. 1.784 lokale Tests, zehn paketierte API-Tests, TypeScript und beide Builds bestanden.

## V159

- Bei fehlender Standortfreigabe erlaubt die öffentliche Karte eine GPS-freie Rennvorschau mit der gewählten Distanz. Rückweg zur Karte. Link erst nach erfolgreicher Prüfung des Kontos auf offene und laufende Duelle. Kein Link aus privaten Plänen. Keine zusätzlichen Abfragen oder Änderungen an der Messung.
- Verspätete Antwort zuerst mit verfrühtem Link reproduziert. Der korrigierte Browserlauf mit künstlich angehaltener Abfrage zeigt keine vorzeitige Aktion. Kein Erstellen oder Übermitteln eines Laufes bei der Vorschau. Die isolierten Tests der Wiederherstellung benötigten die zusätzlichen Statusfelder. 24 gezielte und anschließend 1.781 lokale Tests, TypeScript, beide Builds, zehn paketierte API-Tests, gps und map-privacy bestanden.

## V158

- Bei schweigender Ortung wird der letzte Kartenpunkt orange. Schlechte Genauigkeit wird gesondert bezeichnet. Neue Taste „GPS aktualisieren“ löst nur auf Wunsch die vorhandene Ortung aus. Kameraführung und Messgrenzen bleiben erhalten. Nach Review bleibt die Statusregion beim Aktualisieren mit der Tastatur fokussiert.
- Browser-Simulation mit 320 × 504, 390 × 615 und 568 × 320. Taste 48 Pixel hoch. Alte Watch-Antwort abgewiesen, schwaches Signal und frischer Fix unterschieden. pin, map-privacy, host, beide Builds, TypeScript und 1.781 lokale Tests bestanden. VoiceOver auf dem iPhone offen.

## V157

- Bei POSITION_UNAVAILABLE vor der ersten Position erfolgt eine frische Einzelabfrage. Ein verspäteter Kartenpunkt darf die laufende Abfrage weder ersetzen noch für die Rennfreigabe zählen. Kein automatischer Neuversuch bei Verweigerung oder Zeitüberschreitung.
- Reproduziert mit simulierter Browserortung. Zuvor kein Abruf beim Kaltstart und bei der Zwischenversion zwei überlappende Abrufe. Jetzt ein Abruf in beiden Fällen. Chromium lieferte beim Austausch der Koordinaten im laufenden Watch in drei Proben Fehler und Position mit identischem Zeitstempel. Host-Test setzt die Position daher vor der Navigation. Zeitgrenzen im Produkt bleiben unverändert.
- TypeScript, beide Builds, 1.781 Tests, zehn paketierte API-Tests, pin, gps und alle sechs Host-Szenarien bestanden. Echte iPhone-Messung und öffentliches Duell auf zwei Geräten noch offen.

## V156

- Bei verlinkter Zusage oder Absage scrollt nur das Chatfenster so weit, dass die Entscheidung und ihre Aktionen sichtbar bleiben. Die Distanz steht auch im kompakten Hinweis.
- Lokale Chromium-Durchläufe mit Testkonten und simulierter Karte bestanden für private Reservierung und Rückzug. Verlinkte Kartenaktion bei 320 × 504, 390 × 615, 390 × 844 und 568 × 320 sichtbar und antippbar. Zusätzlich Crew-Verlauf geprüft.

## V155

- Bei abgelehnter privater Einladung führt „Termin prüfen“ zum ursprünglichen Beitrag und ersetzt die alte Kartenseite im Verlauf. Der öffentliche und der private Ablauf benutzen weiterhin ihre bisherigen Schreibwege.
- Mit STREET_QA_WITHDRAW=1 in reserved genau ein privater Versuch, keine Standorte bei drei Testkonten und kein Überlauf bei 320, 390 und 568 CSS-Pixeln. Normaler privater Ablauf, 1.781 Tests, zehn Paketprüfungen, beide Builds und TypeScript bestanden. Im öffentlichen host-Test fiel delayed-loss vor der Auswahl mit „Letzter Standort“ aus. Die übrigen fünf Fälle bestanden.

## V154

- Bei 568 × 320 blieben 20 Pixel der Audioreihe verdeckt. Die kleine Queransicht kombiniert die Coach- und Audioauswahl. Das Logo steht über dem Coach. Bei großer Schrift oder zusätzlicher Fehlermeldung bleibt der Inhalt scrollbar.
- Street-Build, coach-modes und welcome mit beiden Coaches, aktivierter und deaktivierter Stimme über 20 Kombinationen bestanden. Kein Versatz am Dialogrand, keine abgeschnittenen Inhalte und alle Tasten mindestens 44 CSS-Pixel groß. Simulierte Fensterhöhen. Die Browserleisten selbst liegen außerhalb der App.

## V153

- Der Creator merkt sich die angeforderte Drehung bis zur Wiederkehr des Grafikgeräts. Ausgemusterte Animations- und Größenänderungsrückrufe beenden sich sofort. Eine neue Kategorie hat Vorrang.
- Zweimal erzwungener WebGL-Kontextverlust in Chromium, keine Geräteabnahme. Nach zwei Drehungen vorher 1,021 auf −0,55 Radiant, jetzt 1,021 auf 1,021. Weiterdrehen funktionierte. Beim zweiten Ausfall die Schuhe gewählt, danach korrekte Schuhansicht mit Air Glide. restore, closet, shelf, TypeScript, Street-Build und 26 gezielte Tests bestanden.

## V152

- Bei simulierter Autoplay-Sperre im lokalen Chromium vor der ersten Berührung eine statt null Anfragen im alten Build, jetzt null und nach dem Tippen eine mit laufender Abspieluhr. Im separaten Aufruf der Demo-Stadt wurden 1.753.383 statt 2.714.348 Bytes dekodierter Ressourcen ermittelt. Das ist keine Messung über Mobilfunk. Autoplay-Versuch, gemeinsamer Audiokontext und Lautstärke bleiben erhalten.
- Beim Überspringen konnte ein bereits eingeplantes Intro-Bild auf eine entfernte Bühne zugreifen. Der gezielte Browsertest löste vor der Änderung denselben Fehler wie intro-audio aus. Jetzt enden beide ohne Fehler. City, Lobby-Musik, 1.781 Tests, TypeScript und beide Builds bestanden. Physische Safari-Wiedergabe bleibt offen.

## V151

- Bei privaten 1v1 erschien der zweite vorgeschlagene Termin nach Zusage beim Gastgeber nicht. Beide Seiten sehen nun dieselbe Uhrzeit und den Sprung zum Beitrag. Keine Terminkarte bei Ablehnung oder widersprüchlichen Stimmen. Stummschalten blendet die Erinnerung aus. Crew und Solo behalten die eigene Auswahl. Direkte Altbeiträge ohne Modus bleiben im Verlauf und erlauben keinen Start.
- Lokaler Browsertest inklusive älterem Nachrichtenformat und drei Testkonten mit simuliertem GPS bestanden. Im aktuellen Ablauf ein privater Schreibversuch, kein sichtbarer Pin beim dritten Konto. 29 gezielte Tests, Gesamtprüfung mit 1.781 Tests, zehn API-Tests am Paket, TypeScript und beide Builds bestanden. Die Erinnerung endet weiterhin zur Startzeit. Der Einstieg im Chat ist innerhalb des privaten Zeitfensters möglich.

## V150

- Sichtprüfung der Startseite von 320 × 504 bis 430 × 932 und im Querformat bei 568 × 320. Eine statische Lichtbahn rahmt die DNA-Silhouette. Der Druckimpuls respektiert reduzierte Bewegung. Beschriftung, Daten und Hitbox bleiben unverändert.
- Street-Build, city und home-distance bestanden. Keine App- oder Gerätetests auf physischer Hardware.

## V149

- Sechs Accessoire-Zustände in der WebGL-Verfolgung geprüft. Kopfhörer mit Polster und farbigem Rand, offene Kreolen, durchgängiges Stirnband und getrennte Brillengläser. Kein zusätzlicher Download. Für den Creator-Pfad STREET_QA_REPLAY_GL=1 STREET_QA_REPLAY_ACCESSORY=Headset mit street-qa-replay einsetzen.
- TypeScript, Street-Build, 23 gezielte Tests und Browserdurchlauf für 50 und 100 m mit simuliertem Grafikverlust bestanden. Die neue Prüfung nach unabhängiger Rückmeldung deckt zwei gleich ausgestattete Ghost-Runner und alle sechs Varianten ab. Die vereinfachte Darstellung ist stilisiert.

## V148

- High Braids und Ponytail unterscheiden sich auch im bewegten Replay. Das vereinfachte Ghost-Modell bleibt leichtgewichtig. Neuer Prüflauf mit STREET_QA_REPLAY_GL=1 und STREET_QA_REPLAY_KIT=1 in street-qa-replay. Der Seitentest mit gespeichertem Look wird über den Creator und das Profil aufgerufen.
- 1.775 Tests, zehn API-Tests am Paket, TypeScript und beide Builds bestanden. Neun Intro-Einstellungen, Vorschau ohne GPS, WebGL-Kamera für 50 und 100 m, Kontextverlust und reduzierte Bewegung im lokalen Chromium geprüft. Keine reale Messung.

## V147

- Bei abgelaufener Sitzung aus einer privaten Einladung führt die Anmeldung zurück zu Rivalen. Die Adresse enthält nur private=1 als Kennzeichen, keine Beitrags- oder Gesprächsnummer. Regionalabfragen pausieren in der privaten Karte.
- Geprüft mit Node 24, TypeScript, beiden Builds, 1.774 Tests ohne Fehler oder Auslassungen und zehn API-Tests am gepackten Server. Lokale Browsertests für Anmeldung, Sitzungswechsel und private Einladungen bestanden. Drei isolierte Konten, eine reservierte Anfrage, kein Eintrag für das dritte Konto. Testkarte und kontinuierliche GPS-Fixes simuliert. Der sporadische GPS-Browserbefund aus V146 bleibt für Geräte offen.

## V146

- Bei echtem Fix und anschließendem POSITION_UNAVAILABLE blieb die Kamera beim letzten Punkt stehen. Der kontrollierte Test zählt jetzt eine statt null frischer Abfragen. Kein zusätzlicher Watch, keine Lücke bei Widerruf, Hintergrund oder laufendem Startsampler. Alte Erfassungszeiten bleiben alt.
- Zurück zur gemeinsamen createDuel-Funktion mit einmaligem Schreibversuch nach Standort- und Kontoprüfung. Bei privater Einladung ausschließlich reservierter Test-RPC. Bestehende Prüfungen für Radius, Frist und Wiederanmeldung bleiben aktiv.
- Lokale Pins, GPS-Szenarien, 36 Schutz- und Fachtests, privater Ablauf und alle sechs Host-Varianten bestanden. Vorher zweimal sporadischer Ausfall der Langdruckauswahl bei Signalverlust, einmal auch nach Einbau der einzelnen Nachforderung. Die separat untersuchte Browseremulation hielt den Messzeitpunkt trotz unveränderter Position fest. Der erfolgreiche Wiederholungslauf ersetzt weder ein reales iPhone noch den Feldtest an Punkt A.

## V145

- Direktchat mit 1v1-Sprint. Nach Zusage setzt nur der Autor den Startpunkt für das Paar. Karte ab 60 Min. vorher bis 60 Min. danach, Pin höchstens 60 Min. ab Erstellung. Beide müssen noch Ready bestätigen. Crew-Plan verweist ausdrücklich auf die offene Karte. Die bestehenden öffentlichen Angebote bleiben verfügbar.
- Separater RPC im isolierten SQLite-Dienst. Prüft beide Konten, Mitgliedschaften, Blockierung, Slot, Zustimmung, Distanz und Absender. Absage, Austritt, Blockieren und Terminwechsel löschen die offene Position. Bei Beitritt erlöschen Pin und Einladungsdaten. Kein Eingriff in produktive Tabellen oder GPS-Messlogik.
- Drei Browserkonten mit synthetischer Position und Testkarte. Vorher öffentlicher POST und fremdes Konto sah den Punkt. Danach eine private Erstellung, kein fremder Zugriff, zweites Konto mit anderem öffentlichen Rennen separat gekennzeichnet, anschließend beide in der Ready-Lobby. 44 lokale Tests bestanden. Öffentliche Hostprüfung nach zwei bestandenen Fällen bei GPS-Signalverlust unterbrochen. Separater Test reproduziert die Lücke nach einem korrekten Fix mit anschließendem POSITION_UNAVAILABLE.

## V144

- Kompakte Ansicht im Sprint-Ergebnis füllt die Bahn ohne verzerrte Arena. Eine mitfahrende Kamera hält den Kopf frei. Die Zielfahne nähert sich auf den letzten sieben Metern. Der Balken und alle fünf Sprungmarken bleiben an der gespeicherten Strecke ausgerichtet.
- Vorher/Nachher in 390 × 844. Erste Fassung bei 25 und 75 m hinter dem Text. Finale Kopfposition bei fünf Marken in 320 und 390 Pixeln geprüft. Chromium lokal mit Demo-Solo, Sieg, Niederlage, Replay, 1.762 Regressionstests, TypeScript, beiden Builds und 10 API-Prüfungen am gepackten Dienst bestanden. Vercel Staging dpl_2PQsVVgZMyNwxQo9nrdjcuzaFx6j, fünf Einstiegspfade mit HTTP 200 und passender Revision. Keine Geräteabnahme.

## V143

- Großes Sprint-Replay lädt einen einzelnen Läufer aus der Intro-Geometrie. Modell, Farben und ausgewählte Kleidungsdetails sind vereinfacht. Keine abgeleiteten Messdaten oder zweite Uhr. Die kleine Ansicht bleibt ohne WebGL. Bei reduzierter Bewegung und Kontextverlust bleibt die SVG-Figur aktiv.
- Lokales Chromium mit Software-WebGL und zusätzlicher Lauf bei reduzierter Bewegung, 50/100 m, Vierteltempo, fünf Marken, Touch/Fokus, 7 Formate, erzwungener Kontextverlust und Wiederherstellung. Unveränderte Zeit und Distanz. Bei Schließen wartet der Test auf die tatsächliche Entfernung nach dem nativen close-Ereignis. Intro, Demo, Ziel und 7 Geometrietests bestanden. Keine echte iPhone-GPU geprüft.

## V142

- Bei abgelehnter Displaysperren-Anfrage in Chromium zuvor iOS als Ursache genannt. Kürzerer plattformneutraler Hinweis. Unveränderte Wake-Lock-Verarbeitung. Sechs Tests und zusätzlicher Chromium-Lauf mit gezielter Ablehnung, Start und Abbruch bestanden.
- Solo und Ghost-Sieg mit simuliertem GPS und fünf Größen, Randabdeckung, Aktionshöhe und Navigation sowie 50/100-m-Replays geprüft. Keine Hardwareabnahme.

## V141

- Zielfoto im Hochformat bis zu den Bildschirmrändern und hinter das Logo gezogen. In 390 × 844 wächst es im Solo von 366 × 219 auf 390 × 280. Die Aktionszeile endet wie zuvor bei 384 Pixeln. Nach der ersten Bildprüfung den Ghost-Ausschnitt abgesenkt, damit das Moduszeichen vom Gesicht abrückt.
- Querformat und Archiv teilen die Anordnung mit zwei Spalten. Nach einer Ghost-Niederlage in 568 × 320 endeten die Aktionen vorher bei 335 und jetzt bei 246 Pixeln. Mit Sieg und persönlichem Rekord bei 296 Pixeln. Browser-Simulation, je fünf Größen für Solo, Ghost-Niederlage und Ghost-Sieg, Jubel, PNG-Export, Navigation, result und precision bestanden.

## V140

- Bei unklarer Sendebestätigung einmalig mit Raum und Anfragekennung nachfragen. Server liefert ausschließlich die eigene aktive Beitrags-ID bei fortbestehender Mitgliedschaft. Bei erneutem Fehler bleibt der manuelle Weg über den unveränderten Entwurf. Keine automatische Wiederholung der Freigabe.
- Zwei lokale Konten und simulierter Sprint. Bestätigung des Ghosts verworfen, erfolgreicher Nachweis ohne zweiten Versand. Beim Termin zusätzlich Nachweis unterbrochen, manuell wiederholt, eine Abstimmung. Wiederentzug, Leserechte, Mikrofon, Dialog, 13 Social-Tests und TypeScript bestanden. V139 bleibt der letzte Vercel-Stand.

## V139

- Vercel-Staging dpl_7NHakHecTHeMw4L8K6MUNxT52tpX mit City, Rivalen, Intro, Karte und Stadiondemo, alle fünf Startdokumente HTTP 200 und index-ByplR_dc.js geprüft. Lokal TypeScript, beide Builds, 1.760 Tests und 10 Pakettests bestanden. Zwei lokale Konten und simulierter Sprint mit erneutem Teilen und Widerruf geprüft. Keine echten Konten verändert.
- Neuer gezielter Abruf der jüngsten teilbaren Karte anstelle der letzten acht Profileinträge oder 200 Archivzeilen. Sendung prüft dieselben Regeln nochmals. Im Test mit 201 neueren privaten Strecken ältere gültige Laufspur gefunden, bei einem Wechsel der Strecke auf privat Versand verweigert. Nur ID, Modus, Strecke in Metern, Zeit und Wertungsstatus in der Antwort. Lokaler SQLite-Index für den Verlauf, keine produktive Migration.

## V138

- In Chromium drei schnelle Aktionen bei verzögerten Antworten. Zuvor drei Abfragen und zwei falsche Dialoge auf dem Info-Tab, jetzt ein Abruf, kein verspäteter Dialog und kein Versand. Zusätzlich Browser-Zurück bei offener Anfrage, pagehide, Abbruch, Doppeltipp und Versand mit zwei lokalen Testkonten samt Ghost-Widerruf geprüft.
- In der Zeitkarte ist die Crew benannt. Beim Ghost erklärt die Vorschau die Freigabe des Distanzverlaufs. Nach Bestätigung klappt die Werkzeugleiste zu, damit die Karte lesbar bleibt. Bei verlorener Antwort steht bislang ein Verbindungshinweis trotz sichtbarer Nachricht.

## V137

- In drei Ausschnitten den Horizont, die Lichtkante und die Lesbarkeit der Zeitstempel geprüft. Die letzte Variante zeigt die Läufer unter den beiden Ergebnissen in 390 × 844. Auch die einzelne Terminabstimmung und die Leseposition mit neuen Nachrichten sind geprüft. Unabhängige Sichtkontrolle bevorzugt den letzten Ausschnitt.
- TypeScript, beide Builds, 1.759 Tests und 10 Tests des API-Pakets bestanden. Bei konkurrierender Browserlast blieben drei Rufe eines Ghost-Starts aus. Separater Test clock-audio und vollständiger Browserablauf mit 60 m Solo, Ghost, Chat und Widerruf danach bestanden. Keine reale Messung von iPhone-Latenz oder GPS. Externe Kartendienste in diesen Tests blockiert.

## V136

- Zwei lokale Testkonten, Antwortverlust nach erfolgter Speicherung simuliert. Vorher zweimal dieselbe Abstimmung, jetzt eine bei zwei Versuchen. Inhalt geändert und denselben Text nach Bestätigung erneut versandt, jeweils eigene ID. Unbestätigte Entwürfe bleiben im aktuellen Chat im Arbeitsspeicher. Ein Neuladen oder Verlassen des Chats beendet den Schutz.
- Nach Widerruf eines unbestätigten Ghosts liefert nur die eigene Chatseite die Kennung des widerrufenen Beitrags. Damit wird ein erneutes Teilen möglich, der alte Link bleibt gesperrt. Vorher und nachher in Chromium mit synthetischem Sprint nachvollzogen. Zwölf Social-Tests und Browserprüfungen für Chat, Mikrofon und Strecken bestanden.

## V135

- In der Crew-Einwilligung und der Nachricht stand 621,42 s über 2840 m. Beides zeigt jetzt 10:21,42 über 2,84 km. Zeitkarten mit Modus und Link zum Runner-Profil, Sekundendarstellung im Sprint, keine zusätzliche Standortübertragung.
- Chromium mit synthetischen Ergebnissen in vier Größen, Abbruch des Freigabedialogs ohne Sendung, Chat mit zwei lokalen Testkonten, Leseposition und Empfängersuche. TypeScript, beide Builds, 1.759 Tests und 10 API-Pakettests bestanden.

## V134

- Bei der Abfrage einer Seite mit 50 Streckenplänen 105 vorbereitete SQL-Anweisungen gezählt, nun 7 mit demselben lokalen Testbestand. Stimmen und öffentliche Streckentitel werden pro sichtbarer Seite gebündelt. Bei jedem Abruf aktive Mitgliedschaft, Blockierungen und öffentlichen Status beachten.
- 12 Social-Tests einschließlich Seitengrenze, ausstehender Einladung, Blockierung und privatisierter Strecke, 10 Tests des API-Pakets sowie vollständiger Chatablauf mit zwei lokalen Testkonten bestanden. Die Anzahl ist keine Latenzmessung.

## V133

- In Chat und Crew konnte eine alte Suche nach einer Namensänderung die falsche Person zur Einladung anbieten. Beide Oberflächen verwenden nun dieselbe Empfängersuche. Änderungen verwerfen die laufende Antwort, einschließlich bereits empfangener Rohdaten. Treffer zeigen das Profil vor der Einladung.
- Lokal mit abgefangenen Anfragen zweimal vor und keinmal nach der Änderung reproduziert, beide Empfänger-IDs geprüft. Zwei lokale Testkonten für echte Chatannahme, Termin, Abstimmung, Absage und Crew-Einladung. Weitere Prüfungen zu Crew-Mikrofon, Leseposition, Strecken und Rivalität bestanden. TypeScript, beide Builds, 1.758 Tests und 10 API-Pakettests bestanden.

## V132

- Bei der Zielaufnahme war am Knie eine Querlinie zwischen zwei getrennten Körperteilen sichtbar. Durchgehendes Netz über alle sechs Knie mit weicher Winkelinterpolation um den existierenden Drehpunkt. Laufphase, Sprunggelenk und Zeitnahme unverändert.
- Neu geprüfte Netzverbindungen und Normalen. 10 Introtests, TypeScript, Street-Build, WebGL-Kamerafahrt und Rennvorschau bestanden. Vergleich bei Kniehub und Öffnung der Arme, keine echte iPhone-Abnahme.

## V131

- Bei simulierter Rückkehr 20 ms nach Ready bzw. Set startete das gerade abgelaufene Wort erneut. Die Stimme übernimmt die Grenze der Warnsignale. Ein einziger Bezugspunkt für die gesamte Tonfolge vermeidet zusätzliche Verzögerung von GO durch den Aufbau der einzelnen Oszillatoren. Messung und Startfreigabe unverändert.
- Vor der Korrektur im Modell mit 12 ms Aufbauzeit je Warnton 36 ms Versatz, danach 0 ms in diesem Modell. Chromium mit warmem Sprachpuffer und kontrollierter Zeit, nach Ready nur Set und Go, nach Set nur Go. 19 fokussierte Tests, TypeScript, Street-Build, announcer und clock-audio separat bestanden. Unter paralleler Rechenlast kam es auch zu starker Zeitabweichung mit verworfenem Tonsignal. Echte Lautsprecherlatenz bleibt offen.

## V130

- Im Intro folgt die Beleuchtung elliptischen Querschnitten samt seitlichem Versatz. Im Ziel weiche Abschattung zwischen benachbarten Körperteilen aus den vorhandenen Gelenkpositionen. Hosenbund schließt näher an den Oberschenkeln. Kein zusätzlicher Renderdurchlauf.
- Zunächst fehlschlagende Normalenprüfung, dann 9 Introtests, TypeScript und Street-Build bestanden. Chromium mit WebGL 2, Vergleich in neun Positionen, inkl. Querformat. Auch Fallback, reduzierte Bewegung und Vorschau bestanden. Keine GPU-Messung am iPhone.

## V129

- Bei ausbleibender Bestätigung lässt sich der Verlauf beim Solo- oder Ghost-Ziel erneut speichern. Nur bei vorübergehendem Fehler und passender Sitzung. Bestätigte Uploads bei Fehler der anschließenden Auswertung behalten, dann ausschließlich den Vergleich nachladen. Der lokale Server bestätigt bei Wiederholung nur die tatsächlich gespeicherte Spur mit passendem Modus und Eigentümer.
- Zwei neue Tests schlugen zuvor fehl, jetzt 1.755 bestanden. TypeScript und beide Builds bestanden. Lokaler Chromium mit synthetischem 50-m-Lauf, erst verlorene Schreibantwort, dann gestörter Vergleich, zwei identische Sendungen und zwei Leseversuche, genau ein Archiveintrag. Beim Verlassen während des Speicherns blieb der Eintrag, beim Sitzungswechsel wurde der Transfer verworfen. Unabhängige Prüfung und Textkorrektur.
- Unter paralleler Rechenlast zählte die Audioprüfung auch vor Start verworfene Quellen, bei einem weiteren Versuch wurde nach Ready wegen Zeitversatz abgebrochen. Prüfung zählt weiterhin jede möglicherweise gespielte Quelle. Einzeln bestanden einschließlich clock-audio, keine Aussage über Lautsprecher oder iOS.

## V128

- Vercel-Staging dpl_AKmdMEymce7UAcqAzrnQu6SpcmVJ. Startdokumente für City, Street Routes, Intro, Karte und Stadiondemo mit Status 200 und index-BEduLoAG.js geprüft. Keine Live-Konten verändert.

- Bei 64 Zeichen lagen in drei von fünf Größen Teile der Startaktion hinter der Navigation. Aufklappbarer Streckenname auf Detailseite und am Start. In der anschließenden GPS-Suche lag Abbrechen in drei Größen um 105 bis 180 Pixel außerhalb des Fensters. Die ausgewählte Strecke bleibt jetzt sichtbar, die gesperrten Einstellungen werden zur Freigabezeile. Der automatische Start bei A bleibt unverändert.
- Lokales Chromium mit Testkonto und Teststrecken. Titel auf- und einklappen ohne Standortanfrage, fünf Fenster für Start und Warten, zwei zusätzliche Prüfungen nach sieben Sekunden ohne Signal, 30 Fehlerlayouts, route-ghost, precision und route-history bestanden. TypeScript, beide Builds, 1.753 Tests und 10 Tests des API-Pakets bestanden. Keine reale GPS-Messung.

## V127

- Bei öffentlichen Routen verdeckte das Dock nach einer Unterbrechung in fünf von acht Fenstern Teile der Meldung oder des Neustarts. Abbruchgrund ins bestehende Streckenbild integriert. Nach Ablehnung der Standortfreigabe stellten zwei zusätzliche Zwischenhöhen noch immer die Aktion zu tief dar. Höhe der Skizze an die verfügbare Fläche angepasst.
- Chromium briefing und route-ghost, öffentliche Teststrecke bei 15 Größen mit je zwei simulierten Ursachen, Bedienelemente per Treffertest und Sichtprüfung. TypeScript und Street-Build bestanden. Die Bedingungen zum Start und Einwilligung in die öffentliche Freigabe bleiben unverändert.

## V126

- Bei simulierter Rückkehr nach pagehide ohne visibilitychange startete die wartende Street Route beim verspäteten GPS-Punkt, eine laufende zählte weiter. Nun endet die Erfassung bei pagehide oder verdecktem Dokument ab Anmeldung der Suche bis zum Zieleinlauf. Für einen Neustart ist eine neue Streckenbestätigung erforderlich. Beim Ziel den Schutz entfernen, damit die Übermittlung weiterlaufen kann.
- Chromium route-ghost mit eingefrorener Browseruhr und synthetischen Koordinaten vor und nach der Korrektur. Alte Positionen nach Wiederherstellung sowie nach Neustart verworfen. route-duel mit zwei lokalen Testkonten und Seitenwechsel während der Speicherung. Je eine Zielübermittlung, kein Abbruch. route-ready, TypeScript und Street-Build bestanden. Safari mit echtem GPS noch offen.

## V125

- In der Frontalen wirkten die Knie zugespitzt. Die Außenkontur von Wade und Oberschenkel runder modelliert und die Ferse in der Flugphase leicht nach außen geführt. Nach zweiter Sichtprobe bei maximaler Beugung reduziert. Keine Änderung der Messung.
- Acht Bewegungs- und Geometrietests, darunter 200 Abtastungen beider Beine auf Länge, Symmetrie und Bodenfreiheit. Chromium intro für alle neun Schnitte inklusive Drehung, Ersatzdarstellung und reduzierter Bewegung, TypeScript und Street-Build bestanden. Kein Gerätetest.

## V124

- Bei genau einem Lauf unter Alle eigenes Foto je Modus, vergrößerte Zeit, Datum, Status und Einstieg in die passende Distanz. Keine automatische Bestzeit, keine neue Anfrage für die Vorschau. Auf 568 × 320 war vorher der Eintrag unter dem Dock. Kurze Fenster zeigen Filter neben der Zeit.
- Chromium mit synthetischen Läufen. ledger mit sechs Größen und vier weiteren Modi, Linkzielen, Spur fehlt, Fokus und Position bei 200 Einträgen. history und precision bestanden. Der Exporttest begann beim Aufbau der Karte zu früh auf den Download zu warten und lief einmal ins Zeitlimit. Ab dem tatsächlichen Auslöser vier PNG-Downloads, Dialoggrößen und simulierte Freigabefehler separat bestanden. 1.752 Tests, TypeScript, beide Builds und 10 Tests am Paket bestanden. Isolierte Staging-Vorschau dpl_GCVrTWdyQeXbaYxQ57NWURBYmMge. Fünf Einstiegsseiten auf den passenden JS-Einstieg geprüft.

## V123

- Bei bereits gespeicherter privater Zusammenfassung und verzögertem run.save brach „Nochmal“ die Übertragung ab. Gleiche ID im Verlauf vor dem Fix nullmal, nach dem Fix genau einmal. Eine Anfrage je Ergebnis, kein nachträglicher Vergleich bei bereits verlassener Ansicht. Nicht auf Schließen des gesamten Browsers übertragbar.
- Chromium mit zwei Testkonten, 50 m synthetisch und künstlich verzögertem Versand. STREET_QA_SAVE_EXIT=1 ergab 200, null Folgeabrufe, ein Eintrag. Mit retire und simulierter abgelaufener Sitzung nach echter Benachrichtigungslogik erwarteter Abbruch, keine Folgeabrufe, kein Eintrag. TypeScript und Street-Build bestanden.

## V122

- Bei Sieg und Rekord acht gewundene Folienbänder in vier versetzten Paaren, 160 statt 200 einzelne Partikel. Das vorhandene Canvas und das Bewegungslimit bleiben erhalten. Keine zusätzlichen Assets.
- Demo im Browser mit fest gesetztem Zufallsstart für die Sichtprobe in sieben Zeitstufen und separat mit laufendem Ton. Ende bei 1 × 1 Pixel, anschließend erneuter Jubel auf demselben Canvas, Ton aus, Zeitlupe ohne Wiederholung, reduzierte Bewegung, TypeScript und Street-Build geprüft. Keine Aussage zu GPU-Zeit oder Akku auf echten Geräten.

## V121

- V120 ist auf der isolierten Vercel-Vorschau dpl_CvwJoDbhDrGUCJgpdHvPib1LfJHC verfügbar. Fünf Einstiegsseiten auf den passenden Build geprüft. V121 lokal. Erste Zeit nur bei bestätigter leerer Historie. Bisherige Bestzeit, Gleichstand und Verbesserung ohne fiktiven öffentlichen Rang. Beim Ghost mit derselben Zeit wie der persönlichen Marke den Vergleich einmal zeigen.
- Chromium mit lokalen Konten und simulierter Bewegung über 60 m, beide Ergebnisse und Testspuren. Nach unabhängiger Prüfung und Korrektur des Wortumbruchs nochmals precision und result in Hoch- und Querformat, außerdem TypeScript und Street-Build bestanden.

## V120

- Bei einem stummen Solo-Lauf zeigte die Rennvorschau nach Navigation im selben Tab aktivierten Stadionton. Im WebAudio-Protokoll fehlten alle vier Ansagen. Den lokalen Stummschalter beim Verlassen von Sprint oder 1v1 vor dem nächsten Bildschirm freigeben. Die Einstellung im zurückliegenden Sprint bleibt erhalten. Der globale Lautstärkeregler bleibt unverändert.
- Chromium mit Testkonto und WebAudio. Im ersten Test nach der Korrektur waren alle Ansagen vorhanden, der Test suchte jedoch den Startjubel (2,84 s) statt des Siegesjubels (2,9 s). Nach Anpassung alle vier Sprachabschnitte und Stereojubel bei laufendem Kontext sowie Stummschaltung beim Zurückgehen bestätigt. announcer, celebration, preview und separat clock-audio, 1.752 Tests, TypeScript, beide Builds und 10 Tests des gepackten Dienstes bestanden. Keine Aufnahme am Gerätelautsprecher.

## V119

- Zwei Fehler mit zwei lokalen Testkonten und kontrollierter Antwortreihenfolge reproduziert. (1) Bei Beitritt und sofortigem Abbruch vor dem ersten Abruf blieb die eigene Challenge offen. Der bestehende Abruf erhält jetzt die lokal bestätigte ID bei noch unbekanntem Match. (2) Eine verspätete ältere Zusage öffnete anschließend die abgebrochene Lobby erneut. Für die eigenen bestätigten Abbrüche die ID auch ohne sichtbare Lobby als beendet merken. Keine neuen Abrufe, Ortsdaten oder Änderungen an der Zeitmessung.
- host mit sechs Fällen, feed, offer und map-recovery bestanden. Nach der zweiten Korrektur early-abort mit verspäteter Antwort nochmals separat sowie sprint-duel über 60 m mit zwei Testkonten, synthetischen Messdaten, beiden Ergebnissen und gespeicherten Testspuren bestanden. 1.752 Tests, TypeScript und beide Builds bestanden. Die abschließenden Creator-Tests portraits, studio, hair und catalogue ebenfalls bestanden.

## V118

- Bei Markant einen tieferen Winkel des Kiefers mit breiterem Kinn geformt. Erste Fassung zu flach, zweite am Modell differenziert abgeschwächt. Bei geringer Höhe steht das Kinn frei über der Optik-Taste. Katalog und Porträts erneut aus dem Modell erzeugt.
- Chromium mit STREET_QA_JAW=1 in eyewear. Beide Modelle in je drei Varianten, mit und ohne Visier und nach 45° Drehung aufgenommen, zusätzlich vier Größen und Kontextverlust geprüft. Der erste Entwurf bestand sieben Geometrietests. Finale Fassung im Street-Build und Browser geprüft.
- Vercel hat den Stand V116 als isolierte Vorschau dpl_4zQahNpryRiFk56FRTp9An4dmKJv ausgeliefert. Fünf Einstiege lieferten HTTP 200 und das passende Skript. V117 und V118 lokal.

## V117

- Zwei dezente Muskelzüge zwischen Ohr und Brustbein am gemeinsamen Modell. Gleiches Netzbudget. Die Galerie erzeugt 36 zusätzliche Ersatzbilder für das zweite Modell. Isolierte Schuhe bleiben gemeinsam. Hintergrundaufnahmen der eigenen Figur behalten Vorrang. Die 2D-Ausweichansicht bleibt eine eigene, einfachere Zeichnung.
- Chromium mit simulierter GPU-Zeitüberschreitung und Kontextverlust, sieben Kategorien pro Modell. Die erste Erweiterung von catalogue wählte zwei gleichnamige Schaltflächen aus, jetzt auf die Kategorien begrenzt und bestanden. eyewear, hair, sieben Tests für die Geometrie, TypeScript und Street-Build bestanden.

## V116

- Fingerlose Handschuhe mit vier Knöcheln und gegenüberliegendem Daumen für alle drei Filmfiguren. Die Jubelpose dreht den Oberkörper und führt den Ärmel mit dem Schlüsselbein nach oben. Nach Sichtung die zu hellen Bündchen verjüngt. Im Standardlook 17.046 statt 15.078 Vertices, die zusätzliche Geometrie entfällt beim Ghost.
- Chromium intro mit neun Schnitten, Gegenlicht, Band, Rückfallansicht und reduzierter Bewegung bestanden. 1.751 Tests inkl. der sechs Handschuhe, TypeScript, beide Builds und 10 Tests des gepackten Dienstes bestanden. Keine reale Messung der Bildrate auf dem iPhone.

## V115

- Kleine Coach-Hinweise ersetzen bei Platzmangel vorübergehend den Titel. Die Auswahl der Filter bleibt frei. 14 Ansichten von 320 × 504 bis 844 × 390, 7 öffentliche Ranglisten und 54 Picker-Fälle im lokalen Browser geprüft. Erste Korrektur bei 320 × 504 noch 21 px zu breit, erneut korrigiert.
- Der Timer wartet auf das Ende des gesprochenen Tipps (4,5 bis 9 s), X, Scrollen und Seitenwechsel brechen sofort ab. Ein Distanzwechsel im gleichen Modus behält den Sprecher. In Chromium mit künstlich 2 s verzögertem Download liefen bei Rivalen 3,11 statt 2,35 s eines 3,10-s-Clips und bei 60 → 100 m 3,50 statt 2,65 s eines 3,50-s-Clips. Lokale WebAudio-Zeit, keine iPhone-Messung.
- hint-audio, hints, voices (36 MP3, 150 Bereiche), coach-modes, tour-social, beide Builds, TypeScript und 1.750 Tests bestanden.

## V114

- Bei Streckenrekorden in Home und Rivals die bestehende Minutenuhr und die Distanz der Strecke verwenden. Sprintzeiten bleiben in Sekunden. Das Profil, die Rangliste bzw. Strecke und das Bestätigen der Nachricht haben eigene Berührungsflächen.
- Chromium mit lokalen Eingaben. home-distance inklusive 3,42 km in 10:21,04, Streckenlink und Bestätigung in einem simulierten Postfach bestanden. crew-route und rivalry bestanden. Bei der Aufnahme fiel ein oben abgeschnittener Coach auf.

## V113

- Bei einem Rekordwechsel zeigt Home das vorhandene Wappen aus dem öffentlichen Namen des Rivalen. Ohne Meldung erhält Zoe einen freien Bildbereich. Beim Crew-Termin bleibt der direkte Link zur Abstimmung erhalten.
- Vorher 7 px Überhöhe bei Rekordwechsel und 320 × 504. Erste Korrektur ließ bei vier Querformaten zu wenig Platz für den Namen. home-distance prüft jetzt auch die Abstände von Zeit und Name zum Wappen. Nachher 15 Größen im Chromium mit lokalen Daten bestanden, crew-link ebenfalls. Lange Namen werden auf Home gekürzt.

## V112

- Bei zwei Abläufen trotz vorübergehendem Ausfall die frische Einzelmessung der laufenden Ortung annehmen. Fehler 2 während der ersten Suche und ein zweiter Verlust nach dem vorläufigen Kartenpunkt. Der Messzeitpunkt muss nach dem Fehler liegen. Ablauf, neuer Versuch, Sperrung, Startabtastung und Verlassen der Sitzung beenden die Gültigkeit. Keine Änderung der Startbedingungen oder GPS-Grenzen.
- Vorher zweimal reproduziert. Chromium pin, gps und map-privacy mit synthetischen Koordinaten und Testkonten bestanden. Genau eine Umgebungssuche nach frischer Messung. Eine alte, widerrufene, verspätete oder ersetzte Messung löst keine aus. Der Test blockiert externe Kartenkacheln. Kein iPhone-Feldversuch.
- Drei Tests scheiterten zunächst beim Einlesen der TypeScript-Syntax. Gemeinsamen Testaufbau auf die Node-Typentfernung umgestellt, alle acht zugehörigen Prüfungen und danach die gesamte Suite mit 1.750 Tests bestanden. Beide Builds, TypeScript und zehn Prüfungen des gepackten Dienstes bestanden.

## V111

- Bei Rückkehr vor dem ersten neuen Frame ging die Benachrichtigung zum Fortsetzen eines ausstehenden Vorschaubilds verloren. Der Creator merkt sich jetzt diese Rückkehr nur für die gerade laufende Aufnahme. Ohne weiteren Tabwechsel bleibt das Zeitlimit wirksam.
- Lokaler Street-Build. Chromium mit simulierter Sichtbarkeit und künstlich überschrittener GPU-Frist. Vorher kein eigenes Produktbild nach 8,5 s. Nachher zweimal sechs eigene Bilder. catalogue bestätigt bei dauerhaft blockierter GPU weiterhin das Ende der Abfragen.

## V110

- Sechs Accessoire-Bilder am eigenen 3D-Kopf mit Front- und Seitenansicht. Die Vorschau wechselt beim Haarfarbenwechsel, der erneute Wechsel zwischen bereits fotografierten Accessoires löst keinen neuen Lesevorgang aus.
- Lokaler Street-Build. Chromium mit WebGL über SwiftShader. Aufnahmen bei 320 × 568, 390 × 844 und 844 × 390. catalogue, hair und eyewear bestanden, einschließlich gespeichertem Porträt, Kontextverlust und blockierter GPU. Rückkehr aus dem Hintergrund noch separat prüfen.

## V109

- Bei der Frisurenauswahl stimmten Modell, Farbe und Visier der Produktbilder nicht mit dem Runner überein. Alle sieben Schnitte nutzen nun die vorhandene 3D-Kamera mit getrennter Perspektive für lange Zöpfe und Dutt. Die neutralen Muster bleiben für Geräte ohne WebGL und bis zum Laden erhalten.
- Lokaler Street-Build. Chromium mit WebGL über SwiftShader. hair mit sieben unterschiedlichen Bildern, zwei Drehungen und Pixelvergleich Braun zu Silber für High Braids und Top Knot, catalogue und palette bestanden. Keine Messung am iPhone.

## V108

- Bei eigenen Strecken verkleinerte das Stiftsymbol den Platz für den Namen. Bei 64 Zeichen belegte der Titel bis zu sechs Zeilen. Nur wenn der Platz fehlt, lässt sich die Anzeige ein- und ausklappen.
- Lokaler Browser mit Teststrecke ohne Kartenserver. Start und erneuter Abruf bei 320, 390, 568 und 844 px Breite erreichbar. Vollständigen Titel und Rückkehr ins kompakte Layout geprüft. precision und route-history bestanden. Keine reale Messung.

## V107

- Die drei Startaktionen bleiben auf kurzen Displays vor den Rekorden. Bei Querformat stehen Karte und Bedienelemente nebeneinander. In der ersten Variante drückte der Titel bei 568 × 320 die Wiederholung der Kartensuche nach unten. Titelbreite und Anordnung korrigiert.
- Lokaler Street-Build. Chromium mit simulierten Streckendaten und blockierten externen Kacheln. Bei vier von sieben Größen lagen vor der Korrektur Tasten unter der Navigation. Nachher neun Größen von 320 × 504 bis 844 × 390 mit mindestens 44 px großen Bedienelementen. precision, route-history, route-ghost bestanden. Extralange Streckennamen und reale iPhone-Einzüge separat prüfen.

## V106

- Ergebnis, bisherige Bestzeit und der zugehörige Eintrag im Verlauf verwenden bei 1 bis 9 ms Unterschied dieselbe Präzision. Dasselbe gilt für Zeiten in der Streckenübersicht. Weder GPS-Genauigkeit noch Platzierung aus der Anzeige ableiten.
- Bei 102 gleich schnellen Testkonten verdrängte die eigene Historie in der Vorschau einen Eintrag am Ende der Top 100. Vor der Begrenzung nun dieselbe Sortierung wie in der Anzeige. Eigene Historie und gewählter Ghost bleiben verfügbar. Keine Schemaänderung und keine produktiven Zugriffe.
- Chromium mit lokalen Daten für precision, result, ledger, route-history, route-ghost. TypeScript, beide Builds, 1.750 Tests einschließlich der Audio-Korrekturen und 10 Tests am gebündelten Dienst bestanden. Die neue Grenzfallprüfung der Top 100 scheiterte vor der Änderung und bestand danach. Kein realer Sensor- oder iOS-Test.

## V105

- Bei aktivem Ton zeigt der Countdown die tatsächliche Planung. Späte Freigaben können die Tonfolge bis zum Start neu planen. Nach GO keine Wiederaufnahme. Bei einer Abweichung zur Rennuhr einmalige Korrektur vor der Schlusssequenz. Bei weiterem Versatz nur sichtbares Signal. Kein Eingriff in Startzeit, Anker oder Wertung.
- Beim Lasttest liefen die Audiouhren zweimal so weit nach, dass die Übergabe beide Pläne verwarf. Im letzten seriellen Test mit Chromium zweimal eine gültige GO-Übergabe, davor eine verworfene Planung nach simulierter Unterbrechung. Zusätzlich kontrollierte Drift, ausgeschaltete Effekte und späte Freigabe. Solo, Ghost, Lobby, Hintergrund, stille Rückkehr, verzögerte Sitzung und Sprintvorbereitung geprüft. TypeScript bestanden. Im Gesamtlauf war eine Textprüfung zur 80-ms-Grenze rot. Nach Aufteilung der Bedingung 30 gezielte Tests grün. Gesamtlauf für den Folgestand wiederholen.

## V104

- 1v1 übernimmt den sichtbaren Namen des Gegenübers aus der Lobby. Im Ghost-Modus steht die vorhandene Zielzeit im Startbild. Solo bleibt ohne Vergleich. Kein zusätzlicher Profilabruf.
- Standorttaste während der Suche behält den aktiven GPS-Abruf und seine Frist. Bei aktuellem Standort nur Kamera zentrieren. Zwei Tipps bei ausbleibendem Signal erzeugten vor der Korrektur drei Watches, danach einen mit erfolgreichem Rückfall auf die Einzelmessung. Erneute Ortung bei Fehler bleibt verfügbar.
- Chromium mit lokalen Konten und simulierten Daten für Solo, Ghost, 60-m-Duell, ungenaues GPS, Rückkehr, stille Ortung, Standortwechsel und Abmeldung. 320 × 504 bis 844 × 390. Parallel zur Testsuite verfehlten zwei zeitabhängige Tests einen Schritt und die frühe Umkreisanfrage. Beide isoliert unverändert bestanden. TypeScript, beide Builds und 1.745 Tests bestanden. Keine reale Messung.

## V103

- In der 3D-Zielsequenz geformte Ärmel und Schultern, korrigierte Kieferlinie. Nach sichtbaren Durchdringungen unter den Jacken überdeckte Haut entfernt. Armbewegung des mittleren Läufers zur Kamera geführt und Zoes Schritt versetzt. Kein Eingriff in die reale Rennmessung.
- Beim Bandriss zusätzlich 1.010 und 1.080 ms geprüft. Intro, Intro-Audio, Rennvorschau, TypeScript, beide Builds und 1.745 Tests bestanden. Keine reale Messung auf dem iPhone.

## V102

- Bei der Rückkehr drei Sekunden vor GO blieb der erste GPS-Abruf stumm. Der bisherige Ablauf ließ die frische Einzelmessung aus. Nach der ersten Korrektur gab es bei früherer Rückkehr und verzögerter Antwort zwei parallele Anfragen. Beide Fehler reproduziert. Nur der sichtbare Countdown übernimmt nach bestätigter Sitzung die einmalige Nachmessung. Anforderungen an Alter und Genauigkeit bleiben gleich.
- Chromium mit lokalen Konten und simuliertem GPS für sechs Fälle. Bei Rückkehr bei drei und acht Sekunden mit stummem Watch je ein neuer Watch und eine ungecachte Einzelabfrage, null im Hintergrund. Beide Konten mit Startpunkt und gespeicherter Spur. Weitere Kontrollen für verpassten Start im Hintergrund, verzögerte Sitzung, stationären Start und ungenauen Standort bestanden. Ohne ausreichenden Beleg entfällt der Vergleich weiterhin. TypeScript, beide Builds und 1.745 Tests bestanden. Keine reale Messung.

## V101

- Haarbüschel liegen auf gebogenen Strähnen am Kopf. Zak trägt markante Spitzen. Der Gast hat eine lockere Tolle und Zoe neun geflochtene Zöpfe. Nach Kontrolle der Rückansicht Hinterkopf und Fall der Zöpfe korrigiert, zuletzt den Ansatz am Visier. Die Zusatzgeometrie wird für die Rennvorschau nicht aufgebaut.
- Lokale Browserläufe intro, intro-audio und preview, TypeScript, beide Builds und 1.745 Tests bestanden. Zwei neue Tests decken die Sieben-Frisuren-Auswahl, Gelenkgrenzen, gültige Indizes und die Trennung von Film und Ghost ab. Das Standardmodell des gesamten Intros hat 15.126 Vertices. Keine gemessene Framerate auf einem Mobilgerät.

## V100

- Fehler vor der Korrektur im Browser reproduziert. Das eigene Duell war in der Gastgeberliste bestätigt, während die Schreibantwort noch ausstand. Ein folgender Antwortverlust ließ das Formular stehen, weil ein erneuter identischer Abruf den Vergleich nicht mehr auslöste. Der Abgleich läuft nun auch nach dem fehlgeschlagenen Versuch. Kein automatischer zweiter Schreibversuch. Ohne bestätigte Challenge keine Erfolgsmeldung.
- Lokal mit synthetischen Karten, GPS und Testkonten. Host-Test für 50 m mit vorübergehendem Ausfall, 60 m mit frühem und spätem Antwortverlust, 100 m regulär und mit abgelaufener Sitzung. Bei fehlender Sitzung null Schreibversuche, sonst genau einer. Beim gemeinsamen Testlauf war der simulierte GPS-Punkt vor der Kartenanzeige veraltet. Der Test sendet deshalb nach dem Laden eine frische Position. Alle fünf Fälle sowie die Lobby mit zwei Browserkonten bestanden. Beide Builds, TypeScript, 1.743 Tests und 10 Tests der gepackten API bestanden. Ein echter Funkabbruch auf iOS bleibt offen.

## V99

- In der 3D-Zielszene steht jetzt ein gewölbter, karierter Bogen an derselben Stelle wie das Band. Schrift, Pfosten und Lichtlauf folgen der Perspektive. Im ersten Entwurf verdeckte die Blende Gesichter beim Anflug. Die Einblendung beginnt jetzt nach der Kamerasenkung und endet mit dem Jubelbild.
- Chromium mit Software-GPU für intro, intro-audio, preview und 14 simulierte runout-Ansichten bestanden. Abstoß, Verfolgung und Gegenlicht bei drei Stichproben pixelgleich zum vorherigen Stand. Beide Builds, TypeScript und 1.743 Tests bestanden. Keine Messung am iPhone.

## V98

- Licht folgt dem Strähnenverlauf, geglättete Zopfbögen, modellierte Ansätze an Stirn, Schläfe und Nacken. Katalog und City-Bilder mit dem WebGL-Renderer neu berechnet. Bereits lokal gespeicherte Vorschaubilder ändern sich beim nächsten Speichern.
- Echte WebGL-Ansichten in Chromium mit Software-GPU für sieben Frisuren sowie je drei weitere Drehwinkel für Undercut und High Braids. hair, studio, portraits und catalogue bestanden. Zwei Modelle und zwei Brillen zusätzlich am Zwischenstand mit eyewear geprüft. Beide Builds, TypeScript und 1.743 Tests mit erweitertem 16-Bit-Test bestanden. Keine GPU- oder thermische Messung auf dem iPhone.

## V97

- Bei 320 × 504 standen in der ersten Fassung für Gäste bis zu 61 Pixel und für angemeldete Konten bis zu 76 Pixel unter dem Dock. Kompakte Regeln vereinheitlicht. Im Querformat bekommt der Name mehr Platz. Der Test prüft nun neben City auch Gast, privates Profil und Podiumsvergleich in jeweils 15 Größen. Modusfläche bis zum unteren Rand kontrolliert.
- home-distance und city bestanden. Der alte City-Test erkannte den Verlauf nach Einführung mehrerer Profilverweise nicht mehr eindeutig und adressiert nun „Meine Rennen“. TypeScript, beide Builds, public-board, 1.743 Tests sowie 10 API-Tests am Paket bestanden. Abschließende CSS-Abstände im Street-Build geprüft. Vercel Staging dpl_94xxcG7MvnS5KdFUBbk5C7RrqpHY mit fünf erfolgreichen Einstiegen und Skriptvergleich. Keine Geräteabnahme oder persistente Serverdaten.

## V96

- Podiumsabstand auf der Startseite aus der aktuellen öffentlichen Distanzwertung. Bei geteilter Spitze Gleichstand. Ein Tipp auf die Überschrift vergleicht den führenden Runner bzw. den schnellsten Verfolger. Keine neue Abfrage im Menü. Veraltete Auswahl nicht still durch andere Person ersetzen. Bei unter 10 ms Differenz zeigen betroffene Zeilen und Vergleich die gespeicherten Millisekunden. Das belegt keine Sensorgenauigkeit.
- 15 City-Layouts, Testkonto mit 1 ms Abstand, Führung, Gleichstand und Rückzug aus der Wertung. home-distance, rivalry, public-board, TypeScript und Street-Build bestanden. Standard-Build und 1.743 Tests am Zwischenstand bestanden. Im kurzen 320er-Kontofenster steht die Tabelle noch teilweise unter der Leiste.

## V95

- Nach einem Ergebnis zurück zur gewählten Zeile einschließlich Fokus. Die Auswahl ist kontogebunden und kehrt nach Revanche oder Reload als Listeneintrag zurück. Ein Lesefehler steht direkt am betroffenen Lauf. Ergebnis, Replay und Liste nutzen für Strecken dieselbe Uhr.
- Lokale Sammlung mit 200 Läufen. Lauf 83 kehrte in vier Größen auf y 352, 182, 125 bzw. 90 zurück. Auch nach Rückkehr des Diagramms, Reload und Fehler beim nächsten Abruf getestet. Der erste Stand öffnete bei Rückkehr aus einer Revanche ungefragt die alte Detailansicht. Korrektur mit ledger, rematch und history geprüft. Zusätzlich Ergebnis, Replay, Zeitkarten und Sprintwahl sowie TypeScript, 1.743 Tests und beide Builds am Zwischenstand bestanden.

## V94

- Persönliche 1080er-PNG zuerst prüfen, dann per eigenem Tipp freigeben oder herunterladen. Namen, Konto, Datum, GPS-Spur und Ortsangaben bleiben lokal. Motiv je Modus, Streckenuhr auch bei Vergleichen über die Minutengrenze. Eine späte Gegnerzeit lässt die Vorschau unverändert.
- Lokaler Chromium-Test mit vier echten PNG-Downloads und vier Fenstergrößen. Freigabe mit Abbruch, Ablehnung, Wiederholung und Erfolg simuliert. Browserablauf mit zwei Testkonten und synthetischen Läufen bestanden, auch der Fall 59.999 gegen 60.001 ms. TypeScript, 1.743 Tests sowie Street- und Standard-Build bestanden. Nativer iOS-Dialog und Bildspeicherung auf dem Gerät offen.

## V93

- Zweispaltige historische Ergebnisse im Querformat mit separater vorheriger Solo-Bestzeit. Bei 844 × 390 endet der Revancheknopf bei y 309 statt y 441. Die Navigation beginnt bei y 334. Der geteilte Bildschirm gilt für den Verlauf, der Live-Zieleinlauf bleibt eigenständig.
- Nach dem ersten Entwurf auch im Vollbild-Replay 5 Pixel Überlauf. Korrektur am eingebetteten Replay und Anpassung der Vollbildansicht für 568, 667 und 740 px. Test prüft fünf Querformate, Zeit, Fokus, Tempo, Wechsel, Sprünge und Steuerflächen. Verlauf, Ergebnis, Replay, TypeScript, 1.743 Tests, Standard- und Street-Build und 10 API-Tests bestanden. Abschließende CSS-Änderungen in Street und mit den drei Browserprüfungen kontrolliert.

## V92

- Im Zeitvergleich stehen das eigene Bild und bei Freigabe das Monogramm des Rivalen. Die lokale Demo ordnet den fünf fiktiven Vergleichsläufen eine bekannte Person zu. Die Revanche verwendet die ursprüngliche Demozeit und dasselbe Outfit. Alte Verlaufseinträge werden nur bei exakt passender Zeitpaarung und Distanz erkannt.
- Fiktive 60- und 100-m-Revanche bei 320 × 504, Gleichstand, Sieg und Niederlage ohne API oder Sensoren. Zeitvergleich in zehn Größen, Verlauf, Ghost-Start, City-Ghost, TypeScript, beide Builds, 1.743 Tests und 10 API-Tests am Paket bestanden.

## V91

- Dialoge stoppen neue Animationsbilder und die Katalogaufbereitung im Creator. Die bewusst angeforderte Aufnahme eines Looks bleibt möglich. Alle drei Plätze, Aktionen und Rückmeldung passen ab 320 × 504 und in den getesteten Querformaten.
- Bei 568 × 320 vormals 168 Pixel Überlauf, jetzt 0. Lokale Softwaregrafik während einer Sekunde bei offenem Kleiderschrank zwei drawElements-Aufrufe, danach null. Kein Rückschluss auf die Akkulaufzeit. Der Review fand eine eingefrorene Kamera nach Zufallsauswahl. Reproduziert und durch explizite Rückkehr vor dem Abbau behoben. Erneuter lokaler Wechsel zur Schuhansicht bestanden.
- Studiotest, Katalog, TypeScript, 1.742 Tests und beide Builds bestanden. Die abschließende Korrektur des Zufallswechsels wurde separat im Street-Build geprüft.

## V90

- Vier Ansichten für die Anprobe. Die Ansicht überdauert den Wechsel zwischen Sets und eigenem Entwurf. Die Schulter erhält einen weichen Übergang. Der lokale Katalog und die City-Porträts wurden mit dem Shader neu erzeugt.
- Lokale Browserläufe mit WebGL 2 per Software. Styling in sechs Größen, Studiotest mit Kontextverlust, Editor mit zwölf Optionen und vergrößertem Text, TypeScript, 1.742 Tests und beide Builds bestanden. Die neue Kamera ist eine Vorschau und schreibt nichts ins Profil.

## V89

- Start und Ziel der Streckenskizze sind jetzt auch bei einer Runde sichtbar. Aufbereitung einmal pro Antwort. Die Vorschau quantisiert nur die SVG-Koordinaten und verwirft benachbarte Duplikate.
- Lokale Stichprobe mit 200 synthetischen Strecken à 512 Punkten, vier Filtern und zwei Tabwechseln. 200 statt 1.001 Dekodierungen und 984.202 statt 3.767.084 Zeichen für die SVG-Punktlisten. Kein Messwert für die Laufzeit am Handy. Lokale Prüfungen course-sketch, directory und walk, TypeScript, 1.742 Tests und beide Builds bestanden.

## V88

- Chat lädt maximal 200 öffentliche Kurzangaben ohne Wegpunkte und eigene private Strecken. Ältere verlinkte Strecken bleiben bei bestehender Freigabe sichtbar. Die Auswahl wird beim Linkwechsel verworfen. Teilen und Termin für eine unbekannte Strecke sind gesperrt. Den Katalog nach einem Fehler neu zu laden behält die Startzeit.
- Vorher war Teilen beim Laden und bei fehlendem Eintrag aktiv. Jetzt beide gesperrt. Lokaler Chat mit abgefangenen Anfragen inklusive Linkwechsel, Netzfehler und Formularprüfung, Crew-Chat, Rivalen, Streckenliste, TypeScript, 1.740 Tests, beide Builds und 10 API-Tests am Paket bestanden. Keine echte Nachricht versandt oder Produktionsdaten verändert.

## V87

- Nach dem Ausschalten konnte eine verspätete Antwort die GPS-Sortierung wieder aktivieren. Jetzt höchstens eine aktive Anfrage, abbrechbar. Prüft Zeit, Koordinaten und Genauigkeit. Nach 30 Sekunden, Ausblenden oder Kontowechsel verschwindet der Standort. Kein Upload zur Sortierung.
- Lokale Browserläufe mit simuliertem Doppeltipp, verweigerter Freigabe, ungültigen Werten, abgelaufenen und vor der Rückkehr erzeugten Messungen. Auch Zeitablauf, Editor-Datenschutz, Gastplanung bis zum Lauf, zwei Builds, TypeScript und 1.740 Tests bestanden. 25 JS- und CSS-Dateien mit 794.961 Byte entpackt, ohne Kartenmodul in der Liste.

## V86

- Eigene Teilpakete für Streckendetails, Editor und Lauf. Im lokalen Build sank die Summe der entpackten JS- und CSS-Ressourcen auf /routes von 2.294.687 auf 790.488 Byte (50 auf 23 Dateien). Kein Zeitversprechen und keine Messung mobiler Datenübertragung.
- Listenbilder bei 320 × 504, 390 × 844 und 844 × 390 bytegleich. Lokaler Kaltstart mit Testdaten, Filter, Editor öffnen und zurück, Editor in acht Größen, Verlauf, Ghost, 1v1-Bereitschaft, TypeScript, beide Builds und 1.740 Tests bestanden.

## V85

- Gemeinsames Erkennungszeichen in Lobby, Chat, Rangliste und öffentlichen Profilen ohne Anforderung von Kontodaten. Nur der sichtbare Spitzname liefert Kürzel und Farbe. Die Demo behält ihre illustrierten Porträts. Gleiche Kürzel sind möglich und kein Identitätsnachweis.
- Die zweite Sichtprüfung fand ungleichmäßige Umbrüche. Jetzt bleiben Namensbestandteile lesbarer und beide Bereitschaftsanzeigen auf gleicher Höhe. 19 Ansichten der lokalen Zweikonto-Lobby, zusätzlich neun Fälle mit kurzen, langen und sehr breiten Zeichenfolgen, Crew-Chat, TypeScript, beide Builds und 1.740 Tests bestanden.

## V84

- 1v1 meldet keine Bereitschaft bei verweigertem, nicht unterstütztem oder gerade angefragtem Standort. Manuelles erneutes Prüfen bleibt möglich. Warnung bei schlechter Qualität und beim Entzug während des Countdowns, eigener Status getrennt von der Sekundenanzeige. Keine Änderung der Startzeit oder Messgrenzen.
- Vorher ein Ready-Aufruf trotz Sperre, jetzt null. Simulierte Verweigerung, Wiederfreigabe, Kontowechsel durch Abmeldung, 19 Lobbyansichten, vollständiges lokales 60-m-Duell mit und ohne brauchbaren Startpunkt. TypeScript, 1.740 Tests, beide Builds und neun API-Tests am Paket bestanden. Keine echte iPhone- oder VoiceOver-Abnahme.

## V83

- In breiten Fenstern kommen die ersten sechs Einstellungen ohne seitliche Abdunklung eines schmalen Hochformats aus. Die Verfolgung nutzt eine engere Linse. Die Kamera im Stadion-Testlauf bleibt unverändert. Ohne WebGL kreuzt das Band im Jubelbild kein zweites Mal den Bildschirm.
- Lokale Bilder aus 844 × 390, 568 × 320 und 760 × 760, zusätzlich der 2D-Ersatz in 700 × 375. Bei 844 × 390 füllt die Bühne in allen neun Einstellungen das Fenster. Schriftzug, Seitenwechsel, Zielband, reduzierte Bewegung, Stadionvorschau, TypeScript, 1.740 Tests und beide Builds bestanden. Die Nahaufnahmen bleiben illustriert.

## V82

- Lichtblende bei Sekunde elf mit drei versetzten Armbewegungen, körpernaher Gegenbewegung und Perspektivwechsel. Der Canvas wechselt seine Größe erst beim Zeichnen. Eine überflüssige Neuzuweisung löschte zuvor kurzzeitig die Gruppe nach einer Drehung.
- Lokal mit Chromium und Software-WebGL, simulierter Uhr und fünf Abtastungen des Schnitts geprüft. Neun Szenen, Querformatwechsel, 2D-Pfad und reduzierte Bewegung. 1.740 Tests und beide Builds bestanden. Nach den letzten Korrekturen an Handabstand und Größenbeobachtung zusätzlich TypeScript, vier Bewegungsprüfungen, Street-Build und Intro erneut bestanden. Keine echte iPhone-Leistungsmessung. Vercel V81 enthält diesen Abschnitt noch nicht.

## V81

- Das Podest hat im Querformat eine eigene Spalte. Zwei letzte Rennen öffnen direkt ihren persönlichen Lauf nach Abgleich mit der eigenen Historie. Die Form bezieht sich auf dieselbe Sprintdistanz. Die Stadt-Demo leitet sie aus den sechs Beispielrennen ab. Bei zehn Werten wird der Ausschnitt benannt.
- Lokale Browsertests mit Touch und sechs Profilgrößen, Gastzugang, langem Namen und angehefteter Medaille, zwei Ergebnislinks, 32 Touch-Auswahlen im Diagramm, 1 ms und leeren Reihen, crew-mic, TypeScript, 1.738 Tests, beide Builds und neun API-Tests bestanden. Nach der letzten CSS-Anpassung für den Gast die Web-Beta, history und badges erneut geprüft. Vercel-Staging dpl_LTC6SPvJBxrEtbfsXcmqys7d8DUV lieferte vier Einstiege mit passender Skriptversion. Keine iPhone-Messung.

## V80

- Die Crew nimmt nur nach bewusster Freigabe im offenen Bereich auf. Schließen oder Ausblenden beendet die Spur, verwirft laufende Aufnahmen und entwertet späte Berechtigungen. Die lokale Vorschau muss abspielbar sein, bevor das Senden möglich wird. Bei nicht unterstützter Wiedergabe erscheint ein Hinweis.
- Lokaler Chromium-Test mit simulierten Berechtigungen, Stop-Fehler, ungültigem Clip und einem synthetischen Testton über zehn Sekunden mit echtem Browser-Encoder und Wiedergabe. Kein Mikrofon, kein Nachrichtenversand im Audiotest. Übertragung zwischen iOS und Android bleibt offen. crew-link, revocation, TypeScript, 1.738 Tests und beide Builds bestanden. Die 11 Browserabläufe liefen vor der letzten Verschärfung der Audioprüfung.

## V79

- Im Konten-Chat bleibt die gerade gelesene Nachricht beim Wechsel des 50er-Fensters und bei wachsenden Abstimmungen verankert. Ein lokaler Sichtstand ist vom Serverbeleg getrennt. „Neu“ führt zur Antwort und erst dann wird sie als gelesen gemeldet. Die Crew nutzt im Querformat zwei Spalten. Vercel V78 enthält diesen Schritt noch nicht.
- Lokale simulierte Chatdaten in Chromium. Vorher wechselte die y-Position von 288,53 auf −1.252,27 px, jetzt auf 288,55 px. Fünf Layouts, Deep Link, Abstimmung, Zugriffsverlust, TypeScript, 1.738 Tests und beide Builds bestanden. Ebenfalls 11 Browserabläufe mit zwei lokalen Testkonten und synthetischen Sensoren, darunter Nachricht, Abstimmung, Ghost-Freigabe und Widerruf. Danach wurde der kurze Eingabehinweis im schmalen Layout angepasst und nochmals mit crew-link und revocation geprüft.

## V78

- Eine Zeile für Home, Karte, Rennen, Rangliste, Rivalen und Profil. City zeigt zusätzlich einen festen Demo-Schalter für Intro, Sound und Ausstieg. Der direkte Kartenaufruf übernimmt die zuletzt gewählte Sprintdistanz. Im Hochformat ohne unteren Sicherheitsabstand 65 statt 106 px. Mehr Platz für Zeiten und Streckendetails. In der zweiten Fassung wurde die Karte aus dem Menü ins Dock geholt.
- Chromium mit Touch. Dock in acht Größen inklusive Escape, Fokus und Schließen per Tipp, Home in 15 Größen mit je drei Distanzen, City mit Audio, Crew, Pins, Intro und Profilabzeichen, Ergebnisansichten, TypeScript, 1.738 Tests, 9 API-Tests und beide Builds bestanden. Die Nutzeroberfläche läuft weiterhin nur als Web-Beta.

## V77

- Der Start im Hintergrund ist mit simulierten Standortdaten bei zwei lokalen Konten reproduziert und behoben. Die Rückkehr prüft Tab, Sitzung und die ursprüngliche Frist. Die sichtbare Gegenseite startet regulär. Keine automatische Stornierung und keine künstliche Verlängerung. Bei kurzer Verzögerung zeigt die Rennansicht einen fehlenden Startpunkt an.
- Chromium mit verborgenem Tab ab zwei Sekunden vor dem Start. Vorher ein neuer GPS-Watch und Live-Ansicht. Danach null neue Standortzugriffe im Hintergrund und gesperrter Start bei Rückkehr nach 10,5 s. Gesonderte verzögerte Kontoprüfung, normale 60 m quer mit zwei Spuren, Karten-Datenschutz, vier Host-Szenarien im Einzellauf, Vorbereitung, beide Builds, TypeScript und 9 API-Tests bestanden. Der isolierte Uhrentest benötigte den neuen Sitzungsparameter und prüft beide Zustände. Danach alle 1.738 Tests bestanden. Keine echte iOS-Sperre geprüft.

## V76

- Die Murr Crew verwaltet drei fiktive Stimmen plus die eigene. Die gewählte Person und die Rekorde der drei Kartenpunkte führen in den passenden Arcade-Lauf und zurück. Beide Links im Direktchat öffnen die angekündigten 60 m. Keine Änderungen an echten Chats oder Konten.
- Chromium mit Touch in sechs Größen. Abstimmen, Wechsel, Rücknahme, drei Direktchats und alle Rekordpunkte bestanden. Ebenso City, City-Pins und City-Ghost mit WebGL, beide Builds, TypeScript und 1.738 Tests. Die Chatbilder zeigen weiterhin gerenderte Creator-Porträts, keine eigens inszenierten Szenen.

## V75

- Reproduzierter Fehler beim Wechsel von der Streckenrangliste zum Ghost. Die Metadaten ohne Spur wurden schon vor der neuen Anfrage ausgewertet. Jetzt ist die Auswahl an den Aufruf und das Konto gebunden. Die Startaktion bleibt bei fehlendem Verlauf gesperrt. Beide Gastaktionen öffnen privates Training direkt oder behalten die öffentliche Auswahl über die Anmeldung.
- Chromium mit simulierter Anmeldung, langsamer und fehlender Spur. Privater Gastlauf mit simulierten Fixes, Drehung, Signalausfall und Rückkehr. Beide lokalen Testkonten öffneten nach dem Duell ihren tatsächlich gespeicherten Testlauf als Ghost ohne automatische GPS-Freigabe. Auch Vorbereitung, Fußwege, TypeScript, beide Builds und 1.738 Tests bestanden. Vercel V74 enthält diese Korrektur noch nicht.

## V74

- Bei 568 × 320 war der Abbruch im Duell im Countdown abgeschnitten und im Lauf 24 px unter dem Rand. Countdown, Uhr und Skizze nutzen jetzt das Querformat. Bei einem alternden GPS-Punkt zählt für die Anzeige die Erfassungszeit. Nach Ablauf der Frist werden die Skizze abgedunkelt und ein Ghost-Abstand unterdrückt. Die bestehende Entscheidung über einen Laufabbruch bleibt unverändert.
- Lokaler Zwei-Konten-Test mit synthetischen Koordinaten, 568 × 320 und 844 × 390. Ein 2,15 s vor Empfang erfasster Startpunkt alterte über die Grenze, der nächste Punkt stellte die Anzeige wieder her. Zwei getrennte Einreichungen, Sieg und Niederlage, keine ungewollte Stornierung. Auch Drehung in Hochformat, Fußwege, Lobby, 1.738 Tests, 9 API-Tests, TypeScript und beide Builds bestanden. Die GPS-Frist bleibt ein Browser-Test ohne iPhone-Messung.

## V73

- Die pausierte Stadion-Zeitlupe reicht exakt bis zur Ziellinie. Uhr, Distanz, Fortschritt, gerundetes Unentschieden und räumlicher Vorsprung folgen demselben Ablauf. Eigene Reaktionszeit je Spur, durchgehender Asphalt und Kameraschwenk bei großem Abstand. Die Simulation bleibt von Messungen getrennt.
- Chromium mit lokalem WebGL. Bei 8,089 s wurden 59 m und 99 % geprüft, bei 8,090 s 60 m und 100 %. Zeitlupe vor und zurück, Pausieren, Drehung, Kontextverlust, Revanche, City und 1.321 ms gegen Elite bestanden. 1.738 Tests und beide Builds bestanden vor der letzten Kamerakorrektur, danach 12 gezielte Tests, TypeScript, Street-Build, drei Browserläufe und 9 API-Prüfungen. Kein Test auf Hardware.

## V72

- Nach einem Sprint-Abbruch bleiben Grund, erfasste Distanz ab zwei GPS-Fixes, Werte und Neustart im Bild. Kein Zeitplatzhalter, kein Sieg. Die Option zur Kontospeicherung erklärt zusätzlich die lokale Ghost-Ablage. Abbruch und erfolgreiches Ziel haben getrennte Aktionsreihenfolgen.
- Chromium mit lokalen Konten und simulierten Sensoren. Solo mit und ohne Kontospeicherung, Ghost bei 15 von 50 m gestoppt, JSON ohne Rohposition laut Kennzeichnung heruntergeladen, Neustart im Ghost-Modus. Bedienelemente bei 320 × 504, 390 × 844, 568 × 320 und 844 × 390 geprüft. Live, GPS und Vorbereitung bestanden, ebenso TypeScript, beide Builds und 1.736 Tests. Kein Feldtest.

## V71

- Im 568 × 320 Test lagen Countdown-Abbruch und Laufabbruch außerhalb der Ansicht, beim ersten Umbau noch die Bestätigung für beide Duellpartner. Jetzt sitzt der Countdown rechts, während des Laufs bleibt die Zeit links über der Bahn, die Abbruchbestätigung liegt unter der Uhr. Bei Solo und Ghost weist ein Stoppsymbol auf das sofortige Laufende hin.
- Browserprüfung mit synthetischem GPS und IMU, simulierten Solo- und Ghostläufen, Countdown-Bestätigung und Weiterlaufen. Zwei Konten im 60-m-Duell bei 568 × 320 und 844 × 390. Beide prüften den Abbruchdialog und liefen weiter, mit entgegengesetzten Ergebnissen und zwei gespeicherten Spuren. 1.736 Tests, TypeScript und beide Builds bestanden. Keine Änderung der Startzeit, Sensorverarbeitung oder Wertung.

## V70

- Vorher aus der Vorschau zurückgekehrt und aus 50 m ohne Ton und Kontospeicherung wurden 100 m mit Ton und Speicherung. Jetzt behält derselbe Browser-Verlaufseintrag Distanz und Modus beim Öffnen der Vorschau sowie die zwei Schalter beim Ändern. Beim Test mit verweigerter Verlaufsschreibberechtigung bleibt die Auswahl im Formular. Ein frischer Seitenaufruf hat weiterhin die ursprünglichen Standards.
- Vor der Vorschau eine aktive synthetische GPS-Überwachung, während und nachher null. Keine frühere Startfreigabe wird übernommen. Geprüft mit Schließen, Zurück, Neuladen und erneutem Abwählen der Speicherung nach Rückkehr. Ohne Ghost führt die Aktion zur Solo-Vorbereitung ohne Sensorzugriff.
- 18 lokale Ansichten, GPS-Fehler, Duellsperre, Countdown, Live-Solo und Ghost mit simulierten Sensoren, TypeScript, 1.736 Tests, neun gebündelte API-Tests und beide Builds bestanden. Die Sensoren echter iPhones bleiben ungeprüft.

## V69

- Fehler reproduziert und behoben. Bei 568 × 320 und 844 × 390 blieb die 3D-Kamera unsichtbar und zeichnete dennoch weiter. Im Querformat zeigt sie jetzt beide Läufer mit 640 × 690 Pixeln bei gleicher Pixelzahl wie bisher im Hochformat. Nach einem simulierten Grafikverlust und Wiederherstellung bleibt die pausierte Szene bei derselben Zeit und denselben Zwischenwerten.
- Tests in Chromium mit Software-WebGL. Kamerawechsel, Zeitlupe mit Tastatur, Ergebnisse, Stadt-Ghosts und Reaktionsduell einschließlich Gleichstand, Sieg und Niederlage geprüft. Auch TypeScript, 1.736 Tests und beide Builds bestanden. Die GPU-Leistung auf dem iPhone ist offen.

## V68

- Die Vorschau zeigt den gespeicherten Streckenverlauf ohne neue Karten- oder GPS-Anfragen. Gemeinsamer Pin nur bei identischen Endpunkten. Bei engen Abständen eigene Pins und versetzte Buchstaben. Der Live-Verlauf bleibt unverändert.
- Zwei Modi in sechs Größen geprüft, einschließlich berührbarer Vorschau und sicher gesperrtem Start bis zur Bestätigung. Zusätzlich privater Rundkurs und offene Strecke mit nahem Ziel. Keine Freigabe vorausgewählt. Wegesuche, Startbereitschaft, Duell mit zwei lokalen Testkonten und synthetischen Koordinaten, TypeScript, 1.736 Tests, neun gebündelte API-Tests und beide Builds bestanden.

## V67

- Die Streckenplanung verwendet die freie Breite im Querformat für das Eingabefeld und die Speichertasten. Bei 375 × 667 sind die beiden Aktionen direkt zugänglich. Bei 320 × 504 scrollt „Prüfen“ gezielt zu den Tasten. Die Auswahl der Speicherart ist silbern. Für längere Warnungen, Fußwegoptionen und große Schrift bleibt Scrollen möglich.
- Bei einer bereits gespeicherten Strecke hat der Kartenrenderer die aktive Einpassung beim Laden als manuelle Bearbeitung verworfen. Nach dem Drehen wurde A abgeschnitten. Das Öffnen lässt die automatische Kamera jetzt aktiv. Zur Gegenprobe den echten Editor mit acht Größen, fünf Wegpunkten und synthetischer Bezirkskarte geöffnet. Start, Ziel, Werkzeugleiste und Speichern durchgehend erreichbar. Nach einem Testabbruch bei gleichzeitigem Neubau den Test auf stabilem Build wiederholt. Kamera, Privatsphäre, Wiederholung, Fußwegsuche, TypeScript, 1.736 Tests und beide Builds bestanden.

## V66

- B sitzt als weißer Punkt exakt auf dem Ziel. Die Beschriftung weicht der gelb gestrichelten Auslaufzone aus. Der Endpunkt kennzeichnet das Ende der kartierten Geraden. Kein Nachweis der realen Sicherheit. Die Bestätigung schaltet den grünen Knopf frei. Bei einem Treffer entfällt die Auswahlliste.
- Vierzehn Perspektiven mit synthetischen WebGL-Daten, sechs Richtungen, Hoch- und Querformat. Nach unabhängiger Kritik an der 320-px-Ansicht die Marker verkleinert und den Kamerarand angepasst. Auch Bahnsuche mit Antwortverlust und GPS-Abbruch, Gastregistrierung, Wegewahl, Editor-GPS, TypeScript, 1.736 Tests und beide Builds bestanden. Die Laufbahn und der Testbezirk sind unabhängige Testdaten.

## V65

- Nach verlorener Speicherantwort erzeugten Editor und Bahnsuche im lokalen Test jeweils eine Dublette. Beide nutzen jetzt einen zufälligen Schlüssel pro unverändertem Entwurf. Die Test-API vergleicht bei Wiederholung Besitzer und Inhalt unter der abgeleiteten Strecken-ID. Es gibt keine Änderung der Tabellen und kein Überschreiben bereits privatisierter Strecken.
- Vergleich vor und nach dem Fix mit lokaler SQLite-Datenbank. Vier POSTs für zwei Speichervorgänge ergaben zuvor fünf Strecken inklusive Testvorlage, danach drei. Fortsetzung zum Start mit der richtigen ID geprüft. Der Schutz endet beim Schließen oder Neuladen des Editors und benötigt denselben Datenbestand. Die Vercel-Vorschau speichert Testdaten nicht instanzübergreifend.
- TypeScript, beide Builds, 1.736 Tests, neun gebündelte API-Tests, Abbruch der Bahnsuche, Editor-GPS und ein lokales Streckenduell mit zwei Konten und synthetischen Koordinaten bestanden.

## V64

- Der lokale Ghost-Reaktionstest öffnet das Zeitfenster beim DOM-Commit von Grün. Ab mehr als 50 ms Verspätung pausiert der Versuch ohne Abzug. Eingaben zwischen geplantem und übergebenem Grün setzen auch bei späterer Verarbeitung die Serie nicht zurück. Das ist keine Messung der tatsächlichen Bildschirmlatenz. Kein Eingriff in die Rennengine.
- Mit angehaltener Browseruhr 300 ms Verspätung nachgestellt. Vorher verlor ein Tipp nach weiteren 180 ms mit 480 ms. Jetzt kein Ergebnis für diesen Start, beim Neustart 180 ms. Zweiter Test mit 20 ms Anzeigeversatz, rückdatiertem Tipp und erhaltener Serie. Start, Pause, Sieg, Remis und Niederlage in fünf Größen gerendert. Revanche, Rivalenprofil, vier WebGL-Gegner, TypeScript, beide Builds und 1.732 Tests bestanden. Rivalitätstest auf den tatsächlich nächsten öffentlichen Rekord umgestellt und den schnelleren Gegner separat geprüft.

## V63

- Der Suchdialog bricht eine laufende Bahnsuche bei verborgenem Dokument, pagehide, Kontowechselsignal oder Schließen ab. Bei der Rückkehr fordert erst ein erneuter Tipp einen frischen Messwert an. Keine Übertragung verspäteter Rückläufer. Bereits gesendete Standortinformationen kann ein Abbruch nicht zurückholen.
- Lokaler Browser mit sieben simulierten GPS-Anforderungen, davon zwei abgefangene gerundete Overpass-Anfragen und eine im Flug abgebrochen. Keine externe Übertragung. Die 54 Auswahlfälle, Registrierung, Ablehnung und Wiederholung der Suche, TypeScript, beide Builds und 1.732 Tests bestanden.

## V62

- Bei 568 × 320 verdeckte das Dock die Moduswahl. In der neuen Zweispaltenansicht bleiben Distanz, Modus und Startaktionen gleichzeitig erreichbar. Der Trainer ersetzt kurz das Logo. Die Gästeaktion markiert den gewählten Modus. Ein eigener Rekord wird Gästen im Ghost-Modus nicht mehr suggeriert.
- 54 Kombinationen in Chromium über Tipp, Mittelpunkt, Mindestgröße und stabile Distanzleiste geprüft. Authentifizierung im Picker-Test simuliert. Vorschau, Registrierung am lokalen Server, TypeScript, beide Builds und 1.732 Tests bestanden. Nach dem unabhängigen Review die Blase bei 320 px und den Gasttext korrigiert und den Picker-Test wiederholt. Kein physischer Gerätetest.

## V61

- Der Startbildschirm blendet das Hauptmotiv im Tabletformat in die Arena ein. Die vier Wege unter dem Startknopf bleiben bei 320 × 504 getrennt. Die Querformat-Ansicht verlegt den Lichtbogen nach rechts. Kein zusätzliches Bild und kein weiterer Decoder.
- Zehn reduzierte Größen, alle neun Einstellungen, normaler Ablauf, Sprung, Replay, WebGL sowie 2D-Pfad lokal gerendert. Bedienelemente per Mittelpunkt, Mindesthöhe und Zeilenanzahl geprüft. TypeScript, beide Builds, 1.732 Tests und neun Tests am gebündelten Server bestanden. Die neue Komposition ersetzt keine vollständige Figurensimulation für alle Intro-Einstellungen.

## V60

- Ohne Position bot der offene Dialog weiter „Challenge erstellen“ an. Im lokalen Browser nach Tabwechsel und simulierter 503-Antwort reproduziert. Jetzt kann derselbe Runner die Sitzung und dann GPS im Dialog prüfen. Auswahl, Startpunkt und Entfernung bleiben nach Freigabe erhalten. Kein Standortzugriff vor der Bestätigung, kein automatisches Erstellen, Schutz vor schnellem Doppeltipp. Querformat 568 × 320 zeigt beide Aktionen.
- Im Test für abgelaufene Konten konnte die regelmäßige Abfrage den Dialog vor dem Tipp schließen. Die Prüfung entzieht das Sitzungscookie jetzt beim Vorababruf. Mit vier lokalen Testkonten je ein Schreibzugriff bei vorübergehendem Ausfall, verloren gegangener Antwort und normaler Erstellung. Bei 401 null. Keine Diagnosesicherheit für die ursprüngliche iPhone-Meldung.
- TypeScript, beide Builds und 1.732 Tests bestanden. Standort- und Sitzungswechsel, synthetische Kacheln, 500-m-Grenze, fehlende Kacheln, Grafikverlust und Wiederherstellung im lokalen Chromium. Keine produktiven Daten geändert. Praxistest nach iPhone-Sperre mit zwei echten Geräten offen.

## V59

- Jogger und Cargo nutzen pro Bein eine Hälfte der gemeinsamen Bundform, gezielte Falten sowie eine Aufteilung der Textur in Außen- und Innenseite. Die Paspel am Knie der Cargo bleibt durchgehend. Katalogexport inklusive der fünf Set-Bilder änderte nur zwei Hosenbilder.
- Chromium mit lokaler Softwaregrafik zeigte die Hosen in sechs Varianten aus drei Blickwinkeln. Erneute Anprobe und Katalog, sieben Mesh-Tests, TypeScript, beide Builds und 1.732 Tests bestanden. Keine echte Stoffsimulation, kein physischer iPhone-Test.

## V58

- Intro und Anfeuerung reagieren unabhängig von der Musik. Das Freigeben und die Lautstärke für die Stimme bleiben an Arcade-Stimme und Rennsignale gebunden. Null beendet auch ausstehende Ansagen. Die reguläre App verwendet die neue Benachrichtigung nur bei registriertem Listener. Kein Eingriff in Zeitmessung und Startfreigabe.
- Review und lokaler Nachtest fanden beim Wiederholen mit gesperrtem Ton einen ausbleibenden Neustart sowie einmal einen verfrühten Abbruch des Titelrufs unter Last. Der Replay-Tipp gibt jetzt selbst den Ton frei. Die letzte Silbe darf in die Startansicht reichen.
- TypeScript, beide Builds, 1.731 Tests sowie neun Tests des gebündelten Servers bestanden. Chromium prüfte mit suspendierter Web-Audio-Uhr den Titel ohne Song-Download, Wiederholung, Musikwechsel und vollständig stumme Varianten. Soundcheck mit 100, 25 und 0 Prozent und Eintritt ins Hauptmenü geprüft. Lautsprecher, Lautstärkeeindruck, iOS-Stummschalter und physische Geräte offen.

## V57

- Die „Street Collection“ bietet fünf abgestimmte Outfits auf dem eigenen Runner. „Mix“ tauscht nur Kleidung und Accessoires aus, der vollständige Wechsel ist unter „Looks“ separat erreichbar. Zurück und Escape verwerfen die Anprobe. Übernahme ist als ein Schritt rückgängig zu machen. Die fünf aus dem Modell gerenderten Katalogbilder belegen zusammen 22.436 Byte.
- TypeScript, beide Builds und 1.730 Tests bestanden. Chromium mit lokaler Softwaregrafik prüfte sechs Größen von 320 × 504 bis 844 × 390, Vergleich am selben Canvas, Erhalt einer ungespeicherten Haarfarbe, Abbruch, Doppeltipp, Undo und erneutes Laden. Creator mit zwölf Optionen und vergrößerter Schrift sowie Drehung auf Gast- und Demoseiten bestanden. Physische Geräte offen.

## V56

- Haaransatz, Deckhaar und Schläfen am bestehenden 3D-Kopf ausgearbeitet. Eigenes Material für Kurzhaar, 26 der 50 Katalogbilder neu. Der vollständige wiederholte Export ist bytegleich mit den eingecheckten WebP-Dateien.
- TypeScript, beide Builds, 1.730 Tests und sechs gezielte Mesh-Tests bestanden. Lokal mit Chromium und Software-WebGL fünf Frisuren, Farbwechsel, Porträts, Visier, Grafikverlust, Katalog, Hoch-/Querformat und Speichern geprüft. Nach letzter Korrektur am Scheitel die fünf Frisuren und den Katalog erneut geprüft. Kein Gerätetest.

## V55

- Die Freigabe auf der Rangliste bezieht sich nur auf das eigene Testkonto. Der Link öffnet die bestehenden Einstellungen ohne Speicherung. Gleiche Team- und Städtezeiten haben gleiche Ränge. Die Abfrage nutzt eine ID-Zuordnung für Teams und ermittelt die nächste Vergleichszeit ohne zweite Sortierung. Keine Datenbankmigration.
- In der lokalen Demo waren Monatszeiten vom Index nach der Regionsauswahl abhängig. Sie bleiben jetzt über alle Regionen gleich und fließen auch in die Durchschnittswerte ein. Vergleichspartner werden nach Zeitabstand gewählt.
- Lokale Rangliste in sieben Größen mit öffentlichen und privaten Testkonten sowie Gleichstand geprüft. Demo-Welt, DNA und Ghost-Browserlauf bestanden. 1.730 Tests, beide Builds, TypeScript und neun API-Tests bestanden. Keine reale Messung der Serverlast.

## V54

- „Meine Rennen“ führt leere Testkonten mit gemeinsamer Distanzwahl zur Solo-Lobby oder zur ausdrücklich getrennten Stadion-Demo. Die Routenansicht und das 75-m-Archiv bleiben separat. Beim automatischen Willkommen bleibt die vorhandene Startseite montiert, damit das Profil nur einmal geladen wird. Das Überspringen funktioniert in derselben Sitzung auch bei gesperrtem lokalem Speicher.
- 24 Distanzwechsel auf acht Größen ohne Scrollsprung und mit erreichbaren Tasten. Testkonto mit leeren Antworten, kein GPS oder Testeintrag. Verlauf, 13 Home-Layouts, Gastbeispiele, Kapitelwechsel, Anmeldung und Distanzübergabe bestanden. TypeScript, 1.728 Tests, beide Builds und neun API-Tests bestanden.

## V53

- Langer Druck und Starttaste benötigen auf der Street-Karte sichtbare Basisgeometrie in der Zielkachel. Ein fehlendes Symbolpaket sperrt eine sonst intakte Karte nicht. Bei einer leeren Karte bleibt GPS sichtbar, ein direktes Platzieren ist gesperrt. Flächen ohne erkennbare Kartendetails können daher auch bei intakter Verbindung einen Ausschnittwechsel verlangen. Die Prüfung trifft keine Aussage über die Sicherheit eines Ortes.
- Neue lokale WebGL-Prüfung mit fehlenden Kacheln einschließlich Grenzfall, Symbolfehler, Kontextverlust und automatischem sowie manuellem Wiederaufbau. Manuelle Rückkehr auch in 2D wiederholt. Kamera, Privatsphäre, Standort und Challenge mit simulierten Standorten und lokalen Testkonten geprüft. 1.728 Tests nach Ergänzung der beiden isolierten Kartenprüfungen, TypeScript und beide Builds bestanden. Die abschließende Kamerakorrektur mit Street-Build und Wiederherstellungstest geprüft. Die Kachelprüfung nutzt die in MapLibre 6 typisierten Felder _x, _y und _z und muss beim nächsten Bibliothekswechsel geprüft werden.

## V52

- Die Lektionen für Gäste zeigen eine interaktive, lokale Beispielabstimmung und die ersten drei Plätze aus der Stadt-Demo je Sprintdistanz. Gastbesuche starten ohne Abfrage der öffentlichen Bestzeiten unter dem Willkommensdialog. Für angemeldete Konten bleiben die bisherigen Lektionen erhalten.
- 12 Ansichten für die beiden Beispiele, alle neun Beispielzeiten, Zurücksetzen und Ausfall des optionalen Moduls geprüft. Der große Browserlauf mit zwei lokalen Testkonten bestand nach Anpassung zweier veralteter Erwartungen (erster Solo-Lauf für Ghost, Wahlknopf der Crew). 11 Abläufe inklusive Teilen und Widerrufen, 117 Größen- und Seitenkombinationen. Simulierte Bewegung. 1.728 Tests, TypeScript und beide Builds bestanden. Die abschließende CSS-Korrektur separat im Browser geprüft.

## V51

- In der 1v1-Karte kann man einen Startpunkt in der Kartenmitte wählen. Die Kamera lässt sich mit Touch oder Pfeiltasten verschieben. Ein Tap öffnet das bestehende Formular mit denselben Radius- und Kontoprüfungen. Gedrückthalten bleibt außerhalb des Wahlmodus möglich. Der Dialog weist auf die Sichtbarkeit des gewählten Ortes und auf einen gegebenenfalls alten GPS-Punkt hin. Die Erstellung eines Angebots anhand der letzten Position bleibt möglich. Für Rennstart und Zeitmessung gelten die bisherigen Bedingungen.
- Geprüft mit lokaler Vektorkarte und simuliertem GPS bei 320 × 504, 390 × 844, 568 × 320 und 844 × 390. Während der Auswahl sind eine zweite Geste und Übernahme außerhalb von 500 m blockiert. Ein lokales 100-m-Duell über die neue Wahl wurde genau einmal angelegt und danach abgesagt. Weitere Prüfungen zu GPS, Tabwechsel, Lobby, vorübergehendem Fehler, verlorener Antwort und abgelaufener Sitzung bestanden. 1.728 Tests, TypeScript, beide Builds und neun API-Tests bestanden. Nach Kürzung der Kartenüberschrift die 18 betroffenen Tests und beide Builds erneut geprüft.

## V50

- Street nutzt fünf lokal erzeugte Oberflächen für Wohngebiete, Wasser, Parks und zwei Fassadenvarianten. Alle verwenden die bereits geladenen Vektorgeometrien. Die Rohbilder umfassen zusammen maximal 56 KiB. Der tatsächliche Speicherverbrauch einschließlich WebGL-Atlas und Multisampling ist höher. Kantenglättung für die Duellkarte nur bei Pixeldichte unter 2 angefordert.
- Im lokalen Browser echte 2D- und 3D-Kamera mit fiktivem Vektorviertel und simuliertem GPS bei 390 × 844 und 320 × 504, jeweils mit einfacher und doppelter Pixeldichte geprüft. Zwei visuelle Korrekturen nach unabhängiger Kritik. GPS-Ersatzanzeige, Fußwege, Speichern, falscher Startpunkt, Testlauf und Abbruch bestanden. TypeScript, 1.728 Tests und beide Builds grün. Die Renderzeit auf dem iPhone und reale Kartenkacheln sind offen.

## V49

- Nach einem vorübergehenden Positionsfehler kann eine höchstens eine Sekunde alte erste Messung aus der laufenden Anfrage als gelber Kartenpunkt erscheinen. Nach 20 Sekunden verschwindet er. Eine einzelne zusätzliche Abfrage ohne Cache kann die Position bestätigen. Die Kamera folgt ihr einmal, außer nach manuellem Verschieben. Die Kartendarstellung kann dabei wie bei jedem Schwenk entsprechende Kartenkacheln nachladen.
- Unabhängige Prüfung und Bildvergleich bei 320 × 504. Im lokalen Browser über 1 km versetzter Folgepunkt, abgelaufene Messung, ausbleibende Daten, Berechtigungswechsel, Tabwechsel, Lobby, Countdown, Abbruch, Sessionverlust und vier 1v1-Angebotsszenarien geprüft. 1.727 Tests, neun gebündelte API-Tests, TypeScript und beide Builds bestanden. Die Sensorwerte wurden simuliert. Der Fehler auf einem echten iPhone bleibt zu prüfen.

## V48

- Bei Abmeldung während eines 1v1-Countdowns über einen anderen Tab verwenden die Zustände für unterbrochene und fehlende Sitzungen dieselbe Ansicht. Der öffentliche Rennmodus und die Distanz bleiben erhalten, zusätzlich führt eine Aktion zur Startseite. Kontrolliert bei 320 × 504, 390 × 844, 568 × 320, 667 × 375 und 844 × 390. Authentifizierung, Browserabmeldung bei Countdown, TypeScript, 1.726 Tests und beide Builds bestanden.
- Separater Browser-GPS-Lauf nach Berechtigungswechsel fehlgeschlagen. Chromium meldete zunächst einen Positionsfehler und lieferte vier Millisekunden später eine Messung mit einem eine Millisekunde älteren Zeitstempel. Sie geht nicht in die Rennvorbereitung ein. Die Karte blieb deshalb trotz Freigabe auf „Standort nicht verfügbar“. Dies ist ein reproduzierter Browserfall, keine Diagnose eines echten iPhone.

## V47

- Der Creator interpoliert das Kopfprofil zwischen vorhandenen Querschnitten mit stetiger Steigung und beibehaltener Zahl an Vertices. Überarbeitet sind Wangenform, Nasenflügel, Lichtreflexe, Brauen und Lächeln. Alle 50 WebP-Ansichten erneut aus dem Renderer exportiert, davon 35 geändert.
- Drei gestalterische Durchgänge mit unabhängiger Kritik. Beide Modelle mit und ohne Visier in vier Bildschirmgrößen sowie Kontextverlust, identische gespeicherte Porträts, Katalog, sechs Farbwechsel, TypeScript, beide Builds und 1.726 Tests bestanden. Vorhandene lokale Vorschaubilder werden erst beim erneuten Speichern des Looks aktualisiert. Der stilisierte Kopf hat keine animierte Gesichtsmuskulatur.

## V46

- Laufender Abruf im isolierten Testdienst auf eigene aktive Duelle, den beobachteten Abschluss, zurückgezogene bekannte Marker und einen SHA-256-Vergleichswert über sichtbare offene Fremdangebote beschränkt. Reguläre Duellabfrage nur für Beteiligte, Regionalansicht nur ID, Punkt und Frist. Die 5-km-Abfrage mit gültigem Mittelpunkt bleibt die Quelle für fremde Duelle und ihre Namen. Das ist Datenminimierung. Ein angegebener Mittelpunkt ist kein Aufenthaltsnachweis.
- Die erste Kennung dient als Vergleichsbasis. Folgeänderungen können auch bei entfernten Rennen eintreffen. Der Client bündelt sie mit 6,5 s Mindestabstand, lässt laufende Abrufe einschließlich Namensauflösung abschließen und entfernt zurückgezogene Einträge sofort. Bei unbestätigter Sitzung, pausierter Ortung oder fehlendem Standort gehen keine alten Marker-IDs in den Abruf. Bei Abfragefehler bleiben neue Angebote bis zur Erholung ggf. unsichtbar.
- Lokale Browserläufe mit blockierter Namensauflösung, entferntem Duell, Blockierung, Freigabe, Rücknahme trotz unterbrochener Umkreissuche und mehreren Angeboten bestanden. Nach Hintergrundwechsel offline keine alten IDs. Zusätzlich Host anlegen, Sitzung verlieren, Absagen, Lobby-GPS und ein 100-m-Duell mit zwei Testkonten und synthetischen Koordinaten bis zu beiden Laufspuren. TypeScript, 1.726 Tests, neun gebündelte API-Prüfungen und beide Builds bestanden. Die Testkonten der Vorschau sind weiterhin instanzgebunden.

## V45

- Die Live-Textur des Creators wird in vier Felder unterteilt. Sechs Farbwechsel übertragen über WebGL für die RGBA8-Basisebene 3, 3, 3, 4, 1 und 1 MiB. Zuvor waren es pro Wechsel 4 MiB. Kein Transfer der Geometrie bei diesen Farbwechseln. Mipmaps weiterhin neu erzeugt. Die Messung betrifft weder Treiberaufwand noch Bildrate.
- Von sechs gemeinsamen Browseraufnahmen fünf bytegleich, beim Wechsel zu Silber Unterschiede nur in der linken Auswahlliste. Im separaten Rendervergleich 50 exportierte WebPs unverändert. An verdeckten UV-Kanten des rohen Atlas geringe Unterschiede der Kantenglättung möglich. Katalog, gespeicherte Porträts, beide Visiere und Modelle, Kontextverlust, vier Größen, TypeScript, beide Builds und 1.725 Tests bestanden. Keine echte iOS-Messung.

## V44

- Nach einem bestätigten Einsatz oder Wiederfinden nach Antwortverlust öffnet sich die eigene Challenge in der Liste. Timer aus der bestätigten Ablaufzeit, Hinweis zum Lobbywechsel, kein fremder Beitritt bei eigenem offenem Duell. Absage mit nativem Dialog, erster Fokus auf Behalten.
- Lokale Browserläufe mit synthetischem GPS für 50 m bei gestörter Vorabfrage, 60 m mit verlorener Antwort und 100 m mit oder ohne gültige Sitzung. Pro Bestätigung genau ein Eintrag, bei verlorener Sitzung null. Zusätzlich Touch und Escape bei 320 × 504, 568 × 320, Absage und erneute Abfrage bei 390 × 844. Drei Konten mit Blockieren, Wiederfreigeben, Fremdbeitritt und eigenem Angebot. Der Browser bietet nach Absage den Beitritt wieder an. Vier fehlerhafte Quelltextprüfungen und Testumgebungen an den gemeinsamen Dialog und beide Betriebsarten angepasst und Prüfung des Zielwechsels ergänzt. 1.725 Tests, TypeScript, beide Builds und neun gebündelte API-Prüfungen bestanden.

## V43

- Nach erfolgreicher Anmeldung oder Registrierung wird der erste reguläre Sitzungsabruf mit der erwarteten Konto-ID abgeglichen. Der lokale Vergleichswert im aktuellen Verlaufseintrag ist mit einer zufälligen Einmalkennung gebildet. Keine Anmeldedaten oder Klartext-ID im Verlauf. Fehlende Sitzung und Netzfehler sind getrennt erkennbar. „Sitzung erneut prüfen“ führt nur die Prüfung erneut aus. „Anders anmelden“ verwirft private Zielparameter.
- Neuer lokaler Chromium-Test für fehlende Sitzung nach Anmeldung und Registrierung, Netzfehler, abweichendes Konto, gesperrte Verlaufsspeicherung und privaten Link. Ein einziger Schreibversuch je Bestätigung. Erfolgreicher Gastübergang zum 100-m-Ghost, Abmeldung während Countdown und 100-m-Duell mit zwei Testkonten und synthetischen Koordinaten bis zu beiden Spuren. Erstellfälle 50, 60 und 100 m sowie Karten- und GPS-Fehlerpfade geprüft. Beide Builds, TypeScript und 1.725 Tests bestanden. Ohne gemeinsamen Speicher bleiben die Testdaten an die jeweilige Serverinstanz gebunden.

## V42

- Änderungen an Akzent, Stoff, Haar- oder Hautfarbe nutzen die bestehende Geometrie im 3D-Studio. Das Materialbild wird neu gezeichnet. Vorher 2.834.172 Byte Geometriedaten je Farbwechsel des zweiten Startlooks, danach null für diese fünf Wechsel. Kontrollwechsel des Oberteils mit neuem Upload. Kein Wert für den gesamten Grafiktransfer oder eine Gerätebildrate.
- Alle 50 WebP-Ansichten der Galerie und Stadtrunner bytegleich. Sechs Browseraufnahmen verglichen. Bei zwei Aufnahmen gab es Unterschiede ausschließlich in den Bedienleisten. Zusätzlich anderer Farbwert im Katalog, erneute Profilaufnahme, Wiederherstellung der Brille, Verlust des Grafikkontexts, Rückdrehung, TypeScript, beide Builds, 1.725 Tests und neun gebündelte API-Prüfungen bestanden.

## V41

- Im Smartphone-Querformat ab 550 px Breite bis 590 px Höhe stehen die Modellsteuerung, die Variantenwahl und die Speichertaste neben der 3D-Bühne. Die Kategorie bleibt sichtbar, der Katalog folgt der aktuellen Auswahl, beide bleiben unabhängig wischbar. Der Titel räumt auf sehr niedrigen Bildschirmen Platz für die Modellwahl ein.
- Neuer lokaler Chromium-Test mit Koordinateneingaben für 568 × 320, 667 × 375 und 844 × 390, je mit und ohne Demo-Leiste. Sechs Drehungen hin und zurück, Auswahl, Brille und Speichern, sowie sechs Hochformate, Katalog, TypeScript, beide Builds und 1.724 Tests bestanden. Bei noch geringerer Höhe oder sehr großer Schrift kann Scrollen erforderlich bleiben. Die Bildschirmränder auf physischen Geräten sind offen.

## V40

- Zwei unterschiedliche Gesichtsausdrücke, weichere Kieferkurve bei „Schmal“ und neue Strähnenführung. 35 neu gerenderte WebPs einschließlich der sieben Demo-Profile. Die Ansicht eines alten lokal gespeicherten Looks aktualisiert sich beim erneuten Speichern.
- Echte WebGL-Ansichten in lokalem Chromium mit Software-Rendering. Vorher, erster Entwurf und zweiter Entwurf geprüft. Beide Modelle mit und ohne Visier oder Pulse Shades, sechs Größen, Farbwechsel, Speichern, Profil, Kontextverlust und 2D-Ausweichansicht bestanden. 24 unterschiedliche Produktbilder und neun Formate der Gesichtsauswahl. TypeScript, beide Builds und 1.724 Tests bestanden. Keine Aussage zu Bildrate oder Akkulaufzeit auf iOS.

## V39

- Startseite, Posteingang und Termine öffnen bei einem gespeicherten Plan genau dessen Beitrag. Gelöschte oder unzugängliche Beiträge führen zu einem Hinweis. Der ausgewählte Zeitpunkt ist hervorgehoben. Der Wechsel zum aktuellen Chat bleibt explizit. Bei einer anstehenden Abstimmung lädt der Startbildschirm direkt das Crew-Bild. Im lokalen Kaltstart mit der Demo entfiel eine Bildantwort über 154.196 Byte.
- Die Demo öffnet Sunset Cup und Night Dash im jeweiligen Chat. Die Illustration für Treffpunkt und Runde verwendet dieselbe Karte wie bei der Entdeckung. Die Teilnahme und der Testlauf bleiben Simulationen. Keine Übernahme ins Konto.
- Lokale Browsertests mit 123 Testnachrichten, Ziel an Position 62, Lesebestätigung erst auf Anforderung, fehlendem Beitrag, Zugriffsentzug, Übergang zum nächsten Termin mit simulierter Uhr. 13 Home-Formate, Demo, zehn Kartenformate und Profile, TypeScript, beide Builds, 1.724 Tests und neun gebündelte API-Prüfungen bestanden. Nach Austausch eines defekten Pfeilzeichens nochmals Street-Build, TypeScript, beide Crew-Fälle und neun gebündelte API-Prüfungen.

## V38

- Kleine Demo-Startseiten lassen die Überschrift „Nächstes Rennen“ zugunsten der vollständigen Auswahl und aller drei Plätze weg. Die Navigation bleibt unverändert. Zwischen 620 px Breite und 540 px Höhe im Querformat teilen sich Läufer und Sprint links, die Vergleiche und Rangliste rechts den sichtbaren Bereich. Abgesenkte Reflexe an den Glaskanten.
- Lokales Chromium mit dreizehn Formaten und drei Distanzen. Getestet wurden die Mittelpunkte der Bedienelemente, die Unterkante zur Navigation und stabile Positionen. Drei Gestaltungsdurchgänge, beide Coaches und erneuter Aufruf nach dem Wechsel zum 50-m-Duell bestanden. Reine CSS- und Browserprüfungsänderung. Bei größerer Systemschrift, sehr kurzen Viewports oder langen Namen ist Scrollen weiter möglich.

## V37

- Nach einem GPS-Fehler, einer verweigerten Berechtigung und bei veralteten Abtastungen gibt es die erneute Prüfung im offenen Dialog. Während des Countdowns bleibt die Anzeige passiv. Für eine manuelle Abfrage nach dem Offline-Neuladen einer Karte gilt jetzt ebenfalls maximumAge 0. Die Karte unterscheidet die letzte Position von einer aktuell nutzbaren. Keine Änderungen an der Messung oder Serverbereitschaft.
- Zwei lokale Browser mit Testkonten und synthetischer Position. 60 m mit zunächst ruhendem GPS, Wechsel in den Hintergrund vor dem Start, Messung im Test, beide Zeiten und Spuren bestätigt. GPS-Zeitlimit, Ausfall, Ablehnung, Stille nach einer Position, Sitzungswechsel, veraltete Antworten und erneute Freigabe im lokalen Browser nachgestellt. 14 Lobbyformate mit langen Namen und mindestens 44 px hohen Tasten, Bestätigung und Abbruch, verlorene Erstellantwort, 50/60/100 m, Beitritt und Rücknahme. TypeScript, beide Builds, 1.724 Tests und neun gebündelte API-Prüfungen bestanden. Kein Test mit realen iPhones oder produktiven Daten.

## V36

- Das WebGL-Band im Intro trägt zwei Reihen in Silberblau mit einer Limettenkante, gibt die Gesichter frei und flattert nach dem Durchbruch nach außen. Es nutzt den bestehenden Zeichenaufruf. Kein Eingriff in die Rennvorschau oder in die Messung.
- Drei Durchgänge in Chromium, pro Durchgang neun Schnitte, Ton, Überspringen, Wiederholen, Bewegungsreduktion und Start sowie fünf Zeitpunkte im Ziel. Unabhängige Sichtprüfung der korrigierten Frontfahrt. Audiogesten, vier City-Ghosts in zwei Kameras, TypeScript, beide Builds, 1.723 Tests und neun gebündelte API-Prüfungen bestanden. Bildrate auf dem iPhone und Filmproduktion bleiben offen.

## V35

- Nach der Begrüßung erscheint die Modusübersicht mit einem Sprint und vier direkten Kapitelsprüngen. „Zurück“ führt vom gewählten Kapitel wieder zur Auswahl. Die normale Reihenfolge der zehn Lektionen bleibt verfügbar. Die Tour bewahrt die eigene Auswahl in diesem Tab. X und Escape beenden die Erklärung mit dem zuvor gewählten Sprint.
- Beide Coaches in sieben Formaten mit 14 Browserbildern, acht Kapitelsprünge und danach ein neuer Sprint. Lokale Audiotests mit 36 decodierten deutschen Clips, 150 geprüften Zeitbereichen, Wechsel, Wiederholung, Stummschalten und fünf Formaten. Bestehende Navigation und Home in neun Größen, TypeScript, beide Builds und 1.723 Tests bestanden. Keine Beurteilung über echte iPhone-Lautsprecher.

## V34

- Nach einem bestätigten Duell sitzt der Rückweg oben. „Neues 1v1“ schließt das Ergebnis auch bei identischer Kartenadresse. Eine Revanche erfordert weiterhin die Freigabe des Gegenübers. Duellplatz und Distanzrangliste sind getrennt. Bei weniger als 10 ms Abstand erscheinen die gespeicherten Millisekunden. Das ist keine Aussage zur Sensorgenauigkeit.
- Vorher blockierte das Ergebnis nach „Neues 1v1“ die Karte. Nachher beide Rückwege mit zwei lokalen Testkonten und synthetischem GPS über 100 m, auch in Verbindung mit verzögerter Abfrage, gesperrtem Speicher oder manuellem Wiederholen. Vier Formate je Ausgang, zehn beim Demo-Verlauf. Zusätzlich 1 ms Abstand, Revanche, Gleichstand, Replay, Rivalen und Ghost-Ziele geprüft. TypeScript, beide Builds, 1.723 Tests und neun gebündelte API-Prüfungen. Kein Gerätetest.

## V33

- Nach einem internen Seitenwechsel lässt sich eine unbestätigte 1v1-Spur in demselben Dokument bis zu fünf Minuten lang wieder zuordnen. Das funktioniert auch bei gesperrten lokalen Schreibzugriffen auf die Duellschlüssel. Nur die geprüften Aggregate, verstrichene Zeit und Meter bleiben dafür im Arbeitsspeicher. Kontowechsel, Abbruch, Schließen oder bestätigter Empfang beenden die Übergabe. Ein laufender Versand wird gemeinsam genutzt. Vor dem Verlassen kann der Browser warnen. Neuladen und Beenden des iOS-Prozesses bleiben Grenzen.
- Vor der Korrektur lokal reproduziert. Zwei Chromium-Konten mit simuliertem GPS über 100 m, verkürzter Lebensdauer der Ansicht, verzögertem Ergebnis, verlorener Empfangsbestätigung und verweigerten Speicherzugriffen. Genau eine Zeit und eine Spur je Konto, beide Ergebnisse bestätigt. 50 m ohne Startbeleg weiterhin ohne Vergleich. TypeScript, beide Builds und 1.723 Tests bestanden. Keine echte Geräteprüfung.

## V32

- Im Creator legt die Nahaufnahme bei Gesicht und Hautton die Augen frei. Die Brille bleibt am gespeicherten Modell. Kopf, Porträt und Körper sind nach dem Speichern mit beiden Vorschauvarianten bytegleich. Schattierung, Brauen und Augen korrigiert, 35 Katalogbilder und City-Porträts aus demselben Modell aktualisiert. Eine ältere lokale Aufnahme bleibt bis zum erneuten Speichern erhalten.
- Beide Builds, TypeScript, 1.718 Tests und neun gebündelte API-Prüfungen. Lokales Chromium mit WebGL 2 und simulierter Kontextunterbrechung, vier Formate für den Brillenwechsel, sechs Creator- und neun Porträtformate. Katalog mit 24 Produkten, gespeichertes Profil und 2D-Ausweichansicht geprüft. Vier Vercel-Einstiege mit aktuellem Skript. Keine Geräteabnahme.

## V31

- Die Formansicht zeigt die ausgewählte Zeit und den Abstand zum unmittelbar vorherigen Lauf. Punkte, Pfeile und Tastatur verwenden die gleiche Auswahl. Bei geänderter Messreihe oder Distanz beginnt sie am jüngsten Lauf. Bei weniger als zwei Zeiten entfällt der Regler. Profil und Verlauf bleiben kompakte Ansichten ohne verschachtelte Bedienelemente.
- Detailzeiten zeigen bei Bedarf die gespeicherten Millisekunden. Das Diagramm hat eine Mindestspanne von einem Prozent der schnellsten Zeit gegen visuell überzogene Ausschläge. Keine Änderung der Daten, Wertung oder Zeitmessung.
- TypeScript, beide Builds und 1.717 Tests. Chromium mit 32 Berührungen in vier Formaten, Tastatur, Gleichstand, 1 ms Unterschied und Einzelwert. Anschließend Stadtprofil, Rangziel, Medaillen, Radar, Verlauf und 3D-Studio inklusive Kontextverlust. Keine Geräteabnahme.

## V30

- Die City-Rennwahl zeigt auf jeder Distanz das nächstschnellere öffentliche Ergebnis. Ein Tipp auf den Rivalen öffnet den Vergleich. „Fordern“ startet das zugehörige lokale Ghost-Duell. Auf dem Gerät vorhandene Ghosts dienen ausschließlich dem jeweiligen Testkonto auf der passenden Distanz. Ohne solche Spur führt der klar benannte Start zum Solo-Lauf. Änderungen durch ein zweites Fenster werden ohne Netzwerkabruf übernommen.
- Im eigenen Profil führt das Leistungsfeld zur Detailansicht mit bis zu zehn Läufen über 28 Tage. Es verwendet die vorhandene Antwort und zeigt bei unvollständigen Messungen offene Werte. Ohne Lauf ist der erste Sprint direkt erreichbar. Die Kurve im Profil erscheint erst ab zwei Zeiten.
- Beide Builds, 1.717 Tests, anschließend nach Korrektur der Array-Kompatibilität und des Tabwechsels Street-Build, TypeScript, 88 gezielte Tests, neun gebündelte API-Prüfungen. Lokales Chromium mit City-Zielen, Ghost-WebGL, Formularen, Medaillen, Sprintauswahl, Verlauf, Revanche und Testprofilen. Zehn Formate × fünf Profilfälle. In 320 × 504 bleiben einzelne Nebenaktionen unterhalb der sichtbaren Fläche. Speichern und Löschen in zweitem Browser-Tab mit synthetischer Spur getestet. Safari und reale GPS-/IMU-Messungen weiterhin offen.

## V29

- Nach Bestätigung von Teilnehmer, Strecke und Zeit übermittelt die erste Person die eigene Folge aus verstrichener Zeit und Metern. Die Serverantwort verrät nur den Status der eigenen Spur. Eine neue Statusabfrage wartet auch bei laufendem Poll auf eine frische Antwort. Nur die Spur kann nach einem Fehler separat erneut gesendet werden. Vor unbestätigtem Ausstieg erfolgt eine Warnung. Keine GPS-Grenzen, Produktionsdaten oder Regeln der Zeitmessung geändert.
- Zwei lokale Chromium-Konten mit simuliertem GPS. 100 m mit verloren gegangener Antwort nach Speicherung und mit Ausfall vor Speicherung, 60 m mit Wiederaufnahme nach unterbrochenem Countdown, 50 m ohne gültige Startposition. Der letzte Fall erhielt keine Vergleichswertung. Im Review zusätzlich eine verzögerte Ergebnisabfrage beim zweiten Finisher nachgestellt. Der frühere 100-m-Ausfall ist damit nicht abschließend erklärt. Vor der Bestätigung im Browser erzwungenes Neuladen oder Schließen kann die Spur weiterhin verlieren.
- TypeScript, beide Builds, 1.717 Tests, neun gebündelte API-Prüfungen. Nach der letzten Korrektur der Warteansicht erneut Street-Build, TypeScript, 57 gezielte Tests, Verlauf und 100-m-Browsertest. Kein Praxistest. Geräteprüfung mit Funkloch und getrennten iPhones bleibt offen.

## V28

- Ein Demo-Ghost behält den im Profil oder in der Rangliste gewählten City-Runner inklusive Reaktion und Zielzeit. Die Rangliste liefert je nach Filter Monatszeit oder Gesamtzeit. Beide simulierten Bahnen folgen nach dem Start der gleichen Kurve. Keine Übernahme ins Konto oder in die Rangliste.
- Porträts und beide WebGL-Kameras nutzen die gleichen sieben Outfit-Definitionen. Das Sprintmodell ist gegenüber dem Creator vereinfacht. Der Wechsel zwischen beiden Perspektiven übernimmt die Zeit und nutzt denselben Kontext. Ohne WebGL oder bei reduzierter Bewegung bleibt die allgemeine Illustration.
- TypeScript, beide Builds, 1.715 Tests, neun gebündelte API-Prüfungen. Nach der letzten Korrektur an Haaren und Nähten zusätzlich Street-Build, TypeScript, vier City-Gegner in beiden Kameras und neun Introeinstellungen. Profil, Monatsliste, Rückkehr, ein echtes Anfrageformular mit Testdaten ohne Versand sowie anonyme Ghosts und Revanchen getrennt in Chromium geprüft. Die Fingerzeiten im Bildvergleich sind Testeingaben. Keine Geräte- oder Leistungsfreigabe.

## V27

- Unter „Runner DNA“ schaltet „Mit mir“ zwischen dem bisherigen Zeitvergleich und einem Vergleich zweier Profile über die letzten 28 Tage um. Gleiche Evidenzregeln für beide Seiten. Kein Zugriff auf blockierte Profile, keine persönlichen Strecken im Vergleich. Nur ein zusätzlicher Abruf der Belege für beide Seiten. Ein Einzelwert bleibt als Zahl sichtbar und ergibt keine belegte Führung.
- Die sieben City-Porträts sind aus dem Creator mit neuer Perspektive und Kleidung gerendert. Das Kompaktlayout hält bei 320 × 504 px das Radar über der Navigation. Chat und Duell folgen bei dieser Höhe darunter.
- TypeScript, beide Builds, 1.714 Tests und neun API-Tests des gepackten Servers bestanden. Chromium mit lokalem City-Szenario, Widerruf, Rangliste, Kontaktvorschlag, Abzeichen, Verlauf und zehn Kartenformaten. Nach Review weitere Prüfung des Radars, der Sichtbarkeit, der Kontaktfreigabe und City sowie Street-Build und TypeScript. Keine Abnahme auf iOS.

## V26

- Sprintwiederholung mit identischer Uhr, Distanz, Steuerung und eigenem Runner in Klein- und Großansicht. Ein Tipp auf einen Abschnitt springt an dessen Beginn. Die Zeitwerte an den Viertelmarken sind interpoliert. Die Silhouette illustriert den Lauf mit dem aktuellen Creator-Look. Keine Messung der tatsächlichen Pose oder der getragenen Kleidung.
- TypeScript, beide Builds, 1.712 Tests und 9 API-Prüfungen des gepackten Servers bestanden. Chromium mit Demodaten für Ergebnis, Jubel, Revanche, Verlauf und Replay. Bei 50 und 100 m Touch, Escape, Fokus und Tempo in drei Formaten geprüft. Standortschutz und Lauf auf Teststrecke mit simuliertem GPS bestanden. Einstieg der Vorschau per HTTP geprüft. Safari und echte Sensoren bleiben offen.

## V25

- Street Routes verwirft ausstehende GPS-Antworten nach Tabwechsel, Seitenwechsel oder Anmeldesignal. Ein unbestätigter Standort verschwindet. Bestätigte Wegpunkte bleiben stehen. Im Test mit synthetischen Eingaben keine Kartenanfragen zur verspäteten Position.
- Der Editor vergleicht zurückgegebene Fußwege in einem gemeinsamen Ausschnitt. Die App wählt die kleinste geschätzte Gehzeit aus den gelieferten Varianten. Keine Aussage über die beste Laufzeit oder sämtliche Wege vor Ort. Die Auswahl allein bestimmt die gespeicherte Strecke. „Ganze Strecke zeigen“ lässt den Standortknopf und die Zielfahne sichtbar.
- Das Kartensignal richtet sich nach den sichtbaren Verkehrslinien im aktuellen Ausschnitt. Die erste langsame Kachel darf den Kartenstil nicht ersetzen. Eine Teilladung gibt die Kartenvorschau für die Sprintprüfung nicht frei. Kein Ersatz für die Kontrolle vor Ort.
- TypeScript, beide Builds und 1.712 Tests bestanden. Chromium mit lokalen Kacheln, Testdienst und simulierten Messwerten. Acht Formate je Vorschau, Streckenauswahl, Start, GPS, Registrierung der Wegpunkte, 1v1-Streckenlobby. Nach Korrektur des Größenwechsels bei langsamen Kacheln Street-Build, TypeScript, Standorttest zweimal, Fußwegtest und Bilder wiederholt. Echter Kartenanbieter und Safari noch offen.

## V24

- Die 1v1-Karte hält GPS und die Umgebungssuche beim Ausblenden, Verlassen der Seite und beim Kontowechsel im zweiten Fenster an. Sie bestätigt vor der Rückkehr zur Standortsuche das Konto. Gleichzeitige Rückkehrprüfungen teilen sich einen Aufruf. Ausstehende Messungen, ungültige Zeitstempel und alte Antworten dürfen die Suche nicht wieder aktivieren. Nach HTTP 503 wird die Sitzung auch bei einem erneuten Kartenaufruf geprüft.
- Bei fehlenden Kartendaten und verweigertem GPS sind beide Aktionen auf 320 × 504 px erreichbar. Die Ladeoption weicht bei der Startpunktwahl vorübergehend dem markierten Ort. Die Demokarte verankert fünf Orte und drei gezeichnete Wege am Luftbild. Diese Wege sind keine GPS-Tracks.
- TypeScript, beide Builds, 1.712 Tests und neun Tests am gepackten Server bestanden. Der isolierte Hook-Test führt den normalen und den Street-Zweig getrennt aus. Chromium lokal mit synthetischen Konten, Geopositionen und Netzfehlern. Kartenwechsel, Abmeldung, Lobby, GPS, Feed, Erstellen eines Duells und Demo geprüft. Nach der letzten Korrektur des Startpunktfensters wurden Street-Build, 1v1-Erstellung, GPS und Standortschutz erneut geprüft. Zehn mobile Demo-Größen, keine iPhone-Abnahme. Vercel-Staging liefert das gebaute Einstiegsskript an allen vier geprüften Einstiegen.

## V23

- Das Intro zeigt die Zielgerade aus der Luft und fährt vor die drei Figuren. Der führende Runner drückt die Brust vor, öffnet beim Bandriss versetzt die Arme und jubelt. Trikotmuster, Visierspiegelung und Ausdruck folgen der Bewegung. Der Anschluss an die Illustration bleibt als Stilwechsel erkennbar.
- Musik lässt sich auch bei stummen Rennsignalen durch eine Berührung freigeben. Die simulierte Audiosperre in Chromium prüft den ersten Start, erneutes Aktivieren und das Ausbleiben stummer Effektquellen. Bei deaktivierter Musik und stummen Rennsignalen kein Audiokontext und kein MP3-Abruf bis zum Start. Die iOS-Unterbrechung durch Telefonate und realer Ton bleiben offen.
- Neun Schnitte, Rückfall, reduzierte Bewegung, Vorschau, Stimmen und Streckenablauf lokal geprüft. TypeScript, beide Builds und 1.711 Tests bestanden. Nach dem letzten Wegfall der stummen Effektquellen wurden Street-Build, TypeScript, Intro, Musik und Vorschau wiederholt. Neun Tests am gepackten Server. Vercel-Staging liefert das gebaute Einstiegsskript für /intro, /runner, /city/ und /routes. Die Vorschau enthält auch V22. Temporäre Testkonten haben keine zugesicherte Dauerhaftigkeit.

## V22

- Creator mit überarbeiteten Gesichtsprofilen, Haaransatz, Locken, Brillenbügeln, Saumschatten und Schuhmustern. Die Detailansicht dreht den tatsächlichen Schuh. „Am Runner“ zeigt das Outfit. Speichern aus dieser Ansicht erzeugt weiterhin die Figur für das Profil. Kurze Displays behalten Platz für die Speicheraktion.
- Beide Builds, TypeScript und 1.711 Tests bestanden. Lokale Chromium-Prüfungen mit WebGL 2 per Software, Kontextverlust und 2D-Rückfall. Creator auf sechs Größen von 320 × 504 bis 440 × 956. Synthetische Touch-Gesten in 320 × 504, 559, 568, 590 und 591 px Höhe erreichen den letzten Artikel und die letzte Kategorie ohne Verschiebung der Seite. Das kürzeste Display braucht teils zwei Wischgesten.
- Stilisierte WebGL-Figur mit sichtbaren Grenzen bei Ohren, Haaren, Händen und Mimik. Keine reale Messung von Bildrate, Speicher, Laufzeit oder Wärme auf iPhones. Technische Entscheidungen und Produktionsbedarf im [3D-Studio](street-studio.md).

## V21

- Das 1v1 auf Street Routes prüft nach „Bereit“ eine frische Position bei A. Der separate GPS-Beleg bei GO bleibt erforderlich. Die Live-Ansicht gruppiert Genauigkeit, Zeit und die beiden Distanzen. Die gemeinsame Uhr rundet vor dem Minutenwechsel auf Hundertstel.
- Bei unklarer Zielantwort einmal per Ticket den eigenen gespeicherten Lauf lesen. Keine automatische zweite Einsendung. Hat ein Läufer gespeichert, kann er das Ticket seines Gegners nicht mehr entwerten. Nur der jeweilige Teilnehmer sieht den eigenen Zielstatus vor dem Vergleich. Beim Seitenwechsel innerhalb der App darf der begonnene Upload bis zur Sitzungsgrenze oder zum Zeitlimit weiterlaufen. Schließen des Tabs und Systemabbruch bleiben ungesichert.
- Lokale Chromium-Tests mit zwei Konten, simulierter Strecke und GPS. In street-qa-route-duel.mjs jeweils mit STREET_QA_DROP_FINISH=1 und separat STREET_QA_RETURN=1 pro Läufer genau ein Upload, kein Abbruch. Nur bei verlorener Antwort ein Nachlesen. Beide Ergebnisse gegensätzlich. street-qa-route-ready.mjs prüft u. a. verweigerte, verspätete und zu weit entfernte Positionen. Walk, GPS, Ergebnisse und Verlauf bestanden.
- Beide Builds, TypeScript, 1.707 Regressionstests und neun API-Tests am gepackten Server bestanden. Vercel-Staging liefert das gebaute Einstiegsskript auf /routes, /map?distance=60 und /city/. Keine Abnahme von GPS, Display-Wachhalten oder Netzunterbrechung auf Geräten.

## V20

- Solo, Ghost und 1v1 unterscheiden fehlende Bewegungssignale von einem Schrittzähler auf null. Die GPS-Spitze ist erst nach einem messbaren Intervall sichtbar. Der Ghost vergleicht beide Balken am letzten GPS-Zeitpunkt. Die Rennzeit läuft weiter. Messverfahren und Schwellen sind unverändert.
- Unvollständige Verläufe fallen aus dem Bestzeitvergleich. Für öffentliche Sprints mit Duell-ID muss das Paar belegt sein. Ältere öffentliche Einträge ohne Duell-ID behalten mit Spur ihren bisherigen Status. Die Demo trennt private Zeiten und öffentliche Duelle. Die frühere Bestzeit stammt jeweils aus der Zeit vor dem gewählten Lauf.
- Der partielle Index der isolierten SQLite-Vorschau prüft die Spur beim Schreiben. Bei 100 synthetischen Strecken mit je 10.000 Punkten dauerte die Abfrage der Streckendetails mit vollständiger Prüfung im lokalen Median rund 1 ms statt 58 ms ohne Materialisierung. Zusätzliche Arbeit beim Schreiben und beim ersten Indexaufbau. Kein Leistungsnachweis für Produktionsdienste.
- Beide Builds, TypeScript, 1.699 Tests und neun API-Tests am gebündelten Server bestanden. Chromium prüfte live, result, history, home-distance, rematch, city, preview, gps und route-duel. Lokal simulierte 60- und 100-m-Duelle lieferten gegensätzliche Ergebnisse. Bei 50 m ohne Startbeleg wurde der Vergleich unterdrückt. Die drei Vercel-Einstiege lieferten das erwartete Skript. Vercel-Konten bleiben instanzgebunden und flüchtig.

## Vorheriger Prüfstand V19

- Die lokale 1v1-Karte fragt aktive Duelle ab und beobachtet den eigenen Schlussstatus. Ein Wechsel in den Hintergrund oder aus der Karte bricht die offene Abfrage ab. Der simulierte Wechsel mit absichtlich verzögerter Antwort erzeugte bei Rückkehr genau eine frische Anfrage. Das ist eine lokale Abfrage, keine WebSocket-Verbindung. Eine echte Geräteprüfung der Safari-Wiederaufnahme steht aus.
- Mit 5.000 abgeschlossenen Rennen und fünf Angeboten gingen fünf statt 5.005 Spielstände zur Verarbeitung an JavaScript. Der lokale SQLite-Index beschränkt die aktive Suche. Bei unbekannten oder früheren Gegnern muss die Namensabfrage intern weiter das Archiv prüfen. Die Beobachtung umfasst zwei Seiten zu je 500 Markern im Wechsel. Keine Aussage über die Skalierung produktiver Systeme.
- Drei Testkonten prüften Ausblenden, Entblocken, Beitritt eines Dritten und Absage. Die Beobachteransicht entfernt ein vergebenes Angebot anhand der bekannten ID. Die neue Lobby und ihre Bildgrenzen stehen im [Bildprotokoll](street-art-review.md).
- Beide Builds, TypeScript, 1.692 Tests und neun API-Tests am gebündelten Server bestanden. Lokale Chromium-Tests umfassten lobby, feed, offer, host, session, gps und sprint-duel. Bei 60 m mit frühem Standort und bei 100 m wurden zwei simulierte Läufe gespeichert. Keine tatsächliche Lauf- oder IMU-Messung, keine Änderungen an der Zeitmessung.

## Vorheriger Prüfstand V18

- Bei Entzug des Chat-Zugriffs verwirft der Client die zuletzt angezeigten Daten und den Entwurf nach bestätigter Ablehnung. Kurze Netzausfälle behalten den Entwurf. Die Inbox blendet blockierte Autoren bei Plänen, Erinnerungen, ungelesenen Beiträgen und der letzten Aktivität aus. Bereits geöffnete Ansichten erfahren von Änderungen durch Aktualisierung, nicht in Echtzeit.
- Eigene Profilzeilen öffnen die gespeicherten Läufe. Der Rückweg führt zur ursprünglichen Distanz. Zurückgezogene fremde Strecken behalten die eigene Zeit ohne Kartenlink und fremde Profile haben keine Links auf Laufspuren. Der Server liefert zu den letzten 200 Laufzeilen die persönliche Bestzeit jeder Distanz separat, mit dem 75-m-Archiv. Ungepaarte Duelle fallen aus dem persönlichen Vergleich. Legacy-Duelle mit zwei belegten Spuren behalten ihre persönliche Wertung ohne Kontaktfreigabe.
- TypeScript, beide Builds, 1.686 Tests und neun API-Tests am ausgelieferten Servermodul bestanden. Nach Abgleich der lokalen HTML-Einstiegsdatei mit dem Build bestanden in Chromium radar (dreimal), revocation, history, badges, selection, rivalry, city, rematch, home-distance und result. Ein lokaler 60-m-Lauf mit zwei simulierten Geräten speicherte beide Spuren. Ein Lauf gegen eine ältere Vorschau auf einem belegten Port ist verworfen. Vercel Staging lieferte auf vier Einstiegsadressen HTTP 200 und das aktuelle Skript. Kein Geräte- oder Multiplayernachweis für Vercel.

## Vorheriger Prüfstand V17

- Home übergibt die gewählte Sprintdistanz an den Verlauf. Dort sind 50, 60 und 100 Meter, das 75-m-Archiv und Strecken getrennt. Die beste Zeit der Liste und die letzten zehn vergleichbaren Zeiten schließen fehlende Spuren und offene Duelle aus. Aus dem Archiv führt die Aktion zur Distanzwahl.
- Beim Test mit 96 abgeschlossenen Duellen sank die Zahl der mit SQLite vorbereiteten Anweisungen pro Profil von 100 auf 5. Keine Aussage über die Netzlaufzeit. Der Gastzugriff auf Platzierungen beachtet die öffentliche Freigabe.
- TypeScript, beide Builds, 1.682 Tests und neun API-Tests am gebündelten Server bestanden. Chromium prüfte history, home-distance, selection, badges, rivalry, result, rematch und city. Zwei lokale Konten beendeten ein simuliertes 100-m-Duell mit gespeicherten Spuren. Geräteabnahme bleibt offen.

## Vorheriger Prüfstand V16

- Der eigene Verlauf liest Zeitvergleich, Rang und Kontaktfreigabe in einer Antwort. Bei abgeschlossenen, beidseitig belegten 1v1 erhalten Teilnehmer die bekannte Gegenzeit. Eine Blockierung unterdrückt den Vergleich. Nur ein sichtbarer Gegner mit aktivierten Anfragen bietet eine direkte Revanche an. Die Auswahl öffnet einen Vorschlag ohne automatischen Versand. „Neues 1v1“ führt zur Karte. SQLite nutzt für die Suche nach Duellen einen Teilindex statt eines vollständigen Tabellendurchlaufs.
- Die Demo übernimmt für einen Rücklauf die fiktiven Zeiten des gewählten Duells. Ein Tipp bei 300 ms reproduziert die Ausgangszeit, jede Millisekunde Differenz verändert die simulierte Zielzeit entsprechend. Kein GPS, keine Übermittlung und keine Wertung. Auf der Demo-Karte behalten Profil und Rückweg den gewählten Marker.
- 24 Kleidungsartikel im Creator zeigen die gewählte Palette. Bei fehlender WebGL-Unterstützung oder verzögerter GPU-Antwort bleiben Standardbilder. Der Software-Renderer zeigte unter Last einzelne Spitzen bis 107 ms pro Muster. Keine Zusage für flüssige Animation auf iPhones.
- Geprüft mit TypeScript, beiden Builds und 1.680 bestandenen Tests der GPS-Suite. Alle neun API-Tests bestanden auch gegen das gebündelte Servermodul. Das lokale 60-m-Duell prüfte fehlende und erneuerte Freigabe am selben Lauf. Ein negativer 50-m-Test lieferte keinen Sieger. Gezielte Chromium-Tests umfassten zusätzlich Profil, Revanche, Karte, Katalog, Gesichtsauswahl, Ghost, Sitzungswechsel und Ergebnis. Die Prüfschritte erfolgten über mehrere Zwischenstände. Externe Freigabe nur auf Vercel Staging, drei Einstiegsadressen mit aktueller Skriptdatei geprüft.

## Vorheriger Prüfstand V15

- Bei Abmeldung oder Kontowechsel in einem zweiten Tab beendet Street die bisherige Ansicht und gibt die Sensoren frei. Beim erneuten Anmelden bleiben Modus und Distanz erhalten. Der Wechsel überträgt keine privaten Objektkennungen.
- Wenn der letzte Standort bis Go zu alt wäre, fordert das 1v1 kurz vor dem Start eine aktuelle Position an. Die Bereitschaft zeigt Alter und Genauigkeit. Die bestehende Bewertung der Messdaten bleibt unverändert. Ohne ausreichenden Beleg gibt es keinen Sieger.
- Beim Wechsel vom Fußweg zur manuellen Bearbeitung bleibt die Geometrie bis zur ersten echten Änderung erhalten. Der Testweg bleibt bei 339 m statt auf 251 m Luftlinie zu schrumpfen. Auch der Rundkurs mit 25 Punkten bleibt erhalten. Lokale Routing-Antworten, kein Nachweis zur Qualität des Live-Routings.
- Rang und Vergleich behalten den gewählten Zeitraum und die Distanz. Das Profil zeigt auf Wunsch eine bereits verdiente Medaille. Die Gerätewahl vergibt keine XP und ändert kein öffentliches Profil. Unter `/city` endet die Auswahl beim Neuladen.
- Creator, Home und Ziellinie siehe [Bildprüfung](street-art-review.md). Die erste Weiterleitung zum Intro fordert die Menümusik nicht mehr an. Das Gastprofil lud im lokalen Chromium-Vergleich rund 442 statt 465 KiB entpacktes JavaScript. Keine Aussage zur Ladezeit auf iOS.
- Lokal bestanden TypeScript, beide Builds, 1.680 Tests mit `npm run test:gps` und acht isolierte API-Prüfungen. Gezielte Chromium-Läufe über mehrere Zwischenstände umfassen u. a. session, host, gps, sprint-duel, walk, result, selection, rivalry, portraits, badges, opening, city, entry und preview. Im 60-m-Test mit einem frühen GPS-Punkt und zeitweise verdecktem Tab sowie im 100-m-Test kamen beide simulierten Läufe an. Im negativen 50-m-Test fehlte der Startbeleg absichtlich. Die Vercel-Staging-Prüfung bestätigte nur HTTP 200 und das passende Einstiegsskript für drei Adressen.
- Offen bleiben der ursprüngliche iPhone-Fehler, dynamische Safari-Leisten, reale Positionsqualität und der Abgleich auf zwei Geräten. Der Vorschau-Server speichert lokal und flüchtig. Getrennte Instanzen können unterschiedliche Sitzungen sehen.

## In fünf Minuten ausprobieren

1. In der privaten Vorschau das Intro unter `/intro` ansehen. Unter `/login?register=1` einen erfundenen Runner-Namen und ein eigenes Testpasswort mit mindestens acht Zeichen benutzen. Keine echten Zugangsdaten, privaten Strecken oder vertraulichen Nachrichten verwenden.
2. Zak oder Zoe wählen, das Tutorial durchgehen und im Creator ein Outfit speichern. Das Aussehen bleibt lokal erhalten. Eine private Sicherung im Testkonto ist optional.
3. Unter Rennen zwischen Sprint und Street Routes wechseln. Erst eine kurze private Strecke mit mehreren Wegpunkten zeichnen und nach dem Speichern wieder öffnen. Die Karten- und Höhenansichten sind von externen Diensten abhängig. Vor Ort Strecke, Auslauf und Verkehr selbst prüfen.
4. Über zwei getrennte Browsersitzungen mit zwei Testkonten Einladungen, Crew, Terminwahl oder ein Duell ausprobieren. Die Vorschau startet leer. Ohne passende echte Läufe bleiben Bestzeiten, Rang und manche DNA-Werte offen.
5. Die Screenshots im Abnahmepaket zeigen auch die Rennergebnisse mit simulierten Bewegungen. Für Tests am Schreibtisch ist kein echter Lauf nötig.

Der Vorschau-Server erstellt bei jedem Start eine neue temporäre SQLite-Datenbank. Auf dem Gerät gespeicherte Einstellungen können den Serverneustart überdauern. Nur in einer isolierten Umgebung betreiben. Der Vorschau-Server lauscht auf allen Netzwerkschnittstellen.

## Stand pro Bereich

| Bereich | In der Web-Beta umgesetzt | Offen bis zur Abnahme |
| --- | --- | --- |
| Home und Navigation | Glaskarten, Stadt- und Sportmotive, nächste Rennen, Rivalen, Bestzeiten, Sprint-Orte und Ranglisten. Hochformat mit variablen Bildschirmbreiten. | Referenzvergleich auf iPhone, VoiceOver, echte Tastatur und Safe Areas, noch feinere Übergänge und Lesbarkeit bei Bewegung. |
| Zak, Zoe und eigener Runner | Originalfiguren aus `public/runnit-legends-hero.webp`, Brillen auf den Augen, Projektlogo aus `public/runnit-metal-logo.svg`. Überspringbares animiertes Intro mit neun Abschnitten, Tutorial, Coach-Wahl, Signale, lokale deutsche Stimmen, Haptik und reduzierte Bewegung. Creator für Gesicht, Haare, Körperbau, Kleidung, Schuhe, Farben und Accessoires. | Die Laufanimation ist stilisiert. Filmreife Rennen, Blicke, Mimik, durchgängige individuelle Posen, finale Musik und zwei freigegebene Markenstimmen fehlen. Dafür werden passende Originalposen bzw. animierbare Figuren und Nutzungsrechte benötigt. |
| Sprint | Neue Sprints über 50, 60 und 100 m, getrennte historische 75-m-Daten. Solo, gespeicherter Ghost, 1v1, Bereitschaft, Countdown, Live-Anzeige und Ziel. Optionale Suche nach geeigneten Geraden mit Sicherheitsfiltern. | Wiederholbare Messgenauigkeit, Freigabe der Streckenvorschläge im Feld, vollständige Migration und Prüfung alter Clients. Ein nicht reproduzierter 100-m-Ausfall bleibt offen. |
| Street Routes | A–B und Rundkurse mit Wegpunkten, Distanz, optionalem Höhenprofil, privater oder öffentlicher Sichtbarkeit, Versionierung, Suche, GPS-Prüfung, Rekorden, Ghost und zeitlich koordiniertem Duell. | Straßenschluchten, Abkürzungen, Netzverlust und Laufstrecken unter realen Bedingungen erproben. Öffentliche Routen können sensible Orte offenlegen. Externe Daten sind keine Sicherheitsfreigabe. |
| Ergebnisse, Rivalen und DNA | Zeitvergleich, Revanche, relative Messpunkte als Replay, teilbare Bildkarte, Historie, Rang, Form, Radar und Profilzugriff. Testwertungen werden gekennzeichnet. Keine künstliche Reaktionszeit bei fehlenden Sensordaten. | Echte ELO- und Rekordübernahmen mit den bestehenden Konten abgleichen, Reaktions- und Bewegungsdaten gegen Referenzmessungen prüfen, Vergleichsgruppen und Mehrfachvergabe unter Last testen. |
| Chat und Crew | Direkte Anfragen, Gruppen, Einladungen, Sprachnachrichten, freigegebene Strecken und Ghosts, Terminabstimmung, Rennanfragen, Lobby, Sperren, Meldungen, Zugriffskontrolle und Limits. | Mehrere Personen können planen. Ein Rennen trägt zwei Teilnehmende. Live-Telefonie und Video haben keinen eingerichteten Medien- und Signalisierungsdienst. Geräte-Push, Moderationsbetrieb und Hintergrundzustellung sind offen. |
| Technik und Datenschutz | Getrennter Street-Build, lokale Sitzungen, Testserver mit serverseitigen Prüfungen, vorbereitete SQL-Änderungen und native Distanzänderungen im Experiment. | Produktionsfähige Sitzungen und Speicherung, Rechteprüfung einschließlich RLS, Löschfristen, Last- und Missbrauchstests, Abnahme der alten und neuen Rennpfade. |

Die zusätzlichen Sport- und Landschaftsmotive liegen unter `public/street/`. Die im Chat und in der Vorlage gezeigten Beispielzeiten und Personen haben keine Testkonten oder Ranglisteneinträge erzeugt.

## Frühere Prüfungen vor V15

- TypeScript, normaler Build und Street-Build erfolgreich. Die GPS-Testsuite meldete 1.666 bestandene Tests ohne Überspringen. Daneben bestanden 13 lokale API- und Lobbytests. Im Projekt existiert kein eigenes Lint-Skript. Das Paket-Audit meldete im geprüften Stand keine bekannten Schwachstellen.
- Der Karten-Worker umfasst minifiziert etwa 1.085 kB und komprimiert etwa 294 kB. Die Build-Warnung zu großen Dateien bleibt relevant. Bildrate, Akku, Speicher und Ladezeit auf älteren iPhones sind offen.
- Chromium mit erfundenen Testkonten und synthetischen Koordinaten. 13 Seiten auf neun Hochformatgrößen von 320 × 568 bis 440 × 956, insgesamt 117 Aufrufe ohne horizontales Überlaufen der Seite. Das ist keine Garantie gegen verdeckte Bedienelemente. Der Chat wurde zusätzlich auf 320 × 568 geprüft und korrigiert.
- Zwei-Konten-Duelle über 50, 60 und 100 m sowie zwei erfolgreiche Street-Route-Duelle. Die Sprint-Paarung erfolgte im Test per lokaler API, Bereitschaft und Rennen im Browser. Das Streckenduell wurde auch mit einseitiger Verzögerung geprüft. Externe Kartenaufrufe waren in der Browsermatrix gesperrt.
- **Offener Fehler** Beim ersten regulären 100-m-Duell fehlten auf beiden Geräten vollständige Replay-Spuren. Die App zeigte keinen Sieger. Ein Wiederholungslauf, drei weitere reguläre Durchläufe und der Abschlusstest gelangen. Die Ursache bleibt unbekannt. Absichtlich ungenaues Start-GPS verhinderte separat die Wertung und zeigte jetzt den Grund an. Dieser Gegenversuch beweist keine Ursache des ersten Ausfalls.
- Lokale PostgreSQL-Prüfungen mit isoliertem Schema erfolgreich. 40 Python-Tests zur iOS-Projektvorbereitung bestanden. Kein signierter iOS-Build, kein echter iPhone-Lauf und kein TestFlight-Test. WebKit-Download blockiert mit HTTP 403, lokaler Ersatz nicht lauffähig. Gerätemikrofon, Kopfhörer, Stummschalter, Sperrbildschirm, Audio-Unterbrechungen, GPS und IMU bleiben offen.
- Die Testberichte und Bilder stammen aus mehreren Integrationsständen. Die Protokolle enthalten auch den fehlgeschlagenen 100-m-Versuch. Technische Details stehen in `docs/street-qa.md`.

## Sicherer Weg zur Integration

1. Vor dem nächsten Abgleich mit dem aktuellen Entwicklungsstand den zugrunde liegenden Commit und CI prüfen. Eine getrennte Staging-Umgebung mit synthetischen oder anonymisierten Daten und getesteter Wiederherstellung einrichten. Keine produktiven Schlüssel in der Beta.
2. Die Kandidaten unter `db/release-candidates/` separat prüfen. Neue Distanzen in API, Constraints, Validierung und regionalen Wertungen gemeinsam unterstützen. Historische 75-m-Werte behalten und separat lesen. Bestehende Datensätze weder umbenennen noch löschen. Altclients gezielt testen.
3. Testserver-Funktionen auf die vorhandene Authentifizierung und persistente Datenbank übertragen. Zugriffe pro Mitglied und Objekt mit RLS absichern. Widerruf, Blockierung, Zweitkonto, Wiederholung, veraltete Streckenversionen und parallele Zieleinläufe prüfen. SQLite-Testdaten nicht übernehmen.
4. Mit zwei physischen Geräten und unabhängiger Zeitreferenz je Distanz und Untergrund wiederholt messen. Bei fehlendem Replay die lokale Ursache, Startqualität und Unterbrechungen festhalten. Das bestehende Messverfahren und die Sperre unvollständiger Vergleiche beibehalten. Offene Sensor- und Releaseprüfungen im Tracker #399 einzeln abnehmen.
5. Erst nach bestandener Staging-, Design-, Sicherheits- und Geräteprüfung über eine getrennt freizugebende Übernahme entscheiden. Bei Regressionen die neue Oberfläche deaktivieren und die unabhängigen alten Lesepfade erhalten. Keine automatische Veröffentlichung.

## Frühere Planung zu Aufwand und Budget vor V15

**Planungsschätzung ab diesem Stand.** Fünf Arbeitsstränge können Teile parallel entwickeln. Geräteversuche, Vergleichsmessungen, Freigaben, Integration und erneute Tests bauen aufeinander auf. Die Wochen sind Kalenderzeit bei fortlaufender Bearbeitung mit zeitnahem Zugang zu Staging, Geräten, Testpersonen und Medien. Eine Wartezeit auf externe Store-Prüfung ist nicht enthalten.

| Szenario | Restzeit | Annahmen |
| --- | --- | --- |
| Optimistisch | 4–6 Wochen | Geräte und Medien sofort verfügbar, keine neue Messregression, geringe Nacharbeit am Backend. |
| Realistisch | 8–14 Wochen | Mehrere iPhone-Messreihen, Backend- und Medienarbeit parallel, mindestens zwei Integrations- und Korrekturrunden. |
| Pessimistisch | 16–24 Wochen oder länger | Reproduzierbare Sensorprobleme, Überarbeitung der Hintergrundmessung, Verzögerungen bei Medien oder Zugängen. |

Als Planungsgrundlage veranschlage ich überlappend etwa 2–4 Wochen für Backend und Migration, 3–6 für Geräte- und Renntechnik, 3–6 für Figuren, Bewegung, Audio und Design sowie anschließend 2–4 für gemeinsame Abnahme, Fehlerbehebung und Optimierung. Das sind Erfahrungswerte mit großer Unsicherheit. Bestandene Tests und geänderte Dateien ergeben keinen belastbaren Fertigstellungsprozentsatz.

Die fünf Arbeitsstränge wurden integriert. Für den Kontostand gibt es hier keinen Zugriff auf die Pro-Wochenanzeige, den Gesamtverbrauch pro Agent oder eine verlässliche Umrechnung in Credits. Daher sind weder das Erreichen von 10 % noch eine Reichweite von 2.500 Credits belegbar. Eine beobachtete Differenz vor und nach einem Zeitfenster kann den Gesamtverbrauch bei vergleichbarer Arbeit grob einordnen, sofern keine anderen Sitzungen oder Rücksetzungen einfließen. Sie trennt die einzelnen Agenten nicht auf.

## Lokal nachvollziehen

Für die historischen inkrementellen Bundles auf Basis V14 ist der lokale V14-Commit `12bd16b6f1a46ccf107d9f8dfe08e2704b25a9eb` Voraussetzung. In den Befehlen den tatsächlichen Dateinamen einsetzen. Basis des ursprünglichen Git-Bundles ist `e9da9682030051a2d1bd31ba4f3fe7c1fad80f94` aus PR #913. Der bestehende Experiment-Commit `d5493deb` ist enthalten. In einer separaten Kopie des Repositories mit vorhandener Basis ausführen. Die Installation und Builds gehören in ein frisches Arbeitsverzeichnis, da im Repository auch ältere generierte Dateien liegen.

```bash
git bundle verify /pfad/RUNNIT-Street-Rivals.bundle
git fetch /pfad/RUNNIT-Street-Rivals.bundle refs/heads/experiment/runnit-next-gen-street-rivals
git worktree add --detach ../runnit-webtest FETCH_HEAD
cd ../runnit-webtest
npm ci
npm run build:street
npm run preview:street
```

Geprüft mit Node 24.22.3. Die lokale Vorschau läuft standardmäßig auf Port 5173. Entwicklungs- und Hauptbranch blieben unberührt. Es gab keinen Push, keine Produktionsmigration und keine Veröffentlichung.
