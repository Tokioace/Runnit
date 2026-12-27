# RUNNIT · Technische Charakterregie

## Aktueller Einsatz

Creator, Profil und Replay verwenden die gespeicherten Merkmale desselben RCB2-Modells. Für den aktuellen Renderer siehe [TeamStudio](../src/street/motion/studio/TeamStudio.tsx), für den Materialstand V416 und für die Entfernung der früheren Körper V420–421. Die älteren Abschnitte halten die Entstehung fest.

## V466

Die Vorschauleiste behält einen laufenden Grafiktransfer, solange alle sichtbaren Merkmale des jeweiligen Vorschlags gleich bleiben. Beim Wechsel der Oberteile bestimmt das zuletzt gewählte Teil, welches Bild als Nächstes geladen wird. Ein anderer Stoff oder ein anderes Modell macht den alten Auftrag ungültig. Auch ein Kategorienwechsel, eine verdeckte Leiste und der Verlust des Grafikkontexts verwerfen verspätete Ergebnisse.

Das Replay prüft beim Wiederöffnen, bei Änderungen in anderen Fenstern und beim Vergrößern weiterhin die Profilwerte. Bei einem identischen Look bleibt der Verweis auf dieselben zwölf Merkmale erhalten. Die Wiederherstellung des Canvas nach einem Seitenwechsel läuft einmal. Weder Ersatzfigur noch neue Sieges- oder Niederlagenszene.

## V454 · Szenenwahl

Die festen Zielmotive gelten für das Ergebnis, unabhängig von Outfit und Verfügbarkeit eines lokalen Porträts. Die Darstellung der Zeit und die Tasten bleiben vom Renderer unabhängig. Der Wunsch, den eigenen Runner in allen 3D-Ansichten wiederzuerkennen, gilt für die bisherigen 3D-Szenen. Keine neue Modellansicht dafür einfügen. Beim Wechsel in die Wiedergabe müssen wieder die geprüften Merkmale des eigenen Profils gelten. Bei 1v1 braucht die zweite Spur die freigegebenen Daten des Gegenübers.

## V450 · Körperbau

Die drei Frontansichten in der rechten Leiste stammen aus dem aktiven RCB2-Modell. Die Kamera bleibt pro Modell für alle drei Varianten gleich. Der Ausschnitt umfasst Schultern, Taille und Hüfte. Die Auswahl verändert beim Erstellen des Vorschaubildes ausschließlich den Körperbau der Kopie. Bis zur Aufnahme bleiben die nummerierten Tasten benutzbar. Der frühere Renderer erhält keinen neuen Pfad.

[Vorher und nachher](review/v450-koerper.webp) bei 390 × 844. Die kleine Darstellung bei 320 × 568 braucht weiterhin die ausgeschriebene Auswahl unter der Bühne. Bilder und Alpha-Flächen sind keine Messung der Leistung auf iPhones.

## V447 · Vorschaukacheln

Bei einem verspäteten Animationsframe fragt der Creator zuerst ohne Wartezeit ab, ob die GPU die Kachel schon fertiggestellt hat. Die Grenze von 1,5 s beendet weitere Abfragen eines noch ausstehenden Transfers. Scheitert die Aufnahme, ist bei unveränderter Auswahl ein erneuter Versuch im Leerlauf möglich. Zwei aufeinanderfolgende Fehlschläge lösen ohne weiteres Ereignis keine neue Aufnahme aus. Wechsel des Looks, Verlassen der Ansicht und ausgeschaltete Vorschau verwerfen die laufende Arbeit wie bisher. Die Kacheln verwenden weiterhin denselben Runner mit genau den ausgewählten Merkmalen.

Die 360°-Taste hat einen dunklen Untergrund, damit die weiße Beschriftung auch über den hellen Ärmeln lesbar bleibt. Nach dem Anprobieren zeigt der Creator „Vorschau“. Ein bereits gespeicherter Look kann erneut anprobiert werden.

## V445 · Mehrfaches Speichern

Nach dem ersten erfolgreichen Export merkt sich ausschließlich die aktive Studio-Instanz das Konto, eine Kopie der zwölf Look-Werte und den geschriebenen Bildsatz. Vor einer Wiederverwendung müssen die gespeicherten Einstellungen und der komplette Bildsatz unverändert sein. Ein Kontext- oder Kontowechsel verwirft den Nachweis. Das erste Speichern bleibt synchron. Beim erneuten Speichern desselben Looks entfällt die erneute Berechnung von Körper, Porträt und Kopf. Der Browserfall zählt die drei WebP-Exporte und die lokalen Schreibvorgänge über zwei Klicks.

## Historischer Aufbau

Im Street-Experiment lädt ausschließlich der Creator den WebGL-2-Renderer. Die Figur wird in Zentimetern aus Querschnitten, gebogenen Strähnen und körperbezogenen Schnittflächen in `src/street/motion/studio/mesh.ts` aufgebaut. Kopf, Hände und Füße besitzen gemeinsame Ankerpunkte. Schulterbreite und Körperbau verformen die Kleidung mit. Beim Wechsel wird die Geometrie aus derselben parametrischen Vorlage neu aufgebaut. Oberteil, Hose, Schuhe, Haar und Accessoires sind Volumen. Die vier UV-Felder in `garments.ts` liefern Gesichtszüge und die grafischen Stoffdetails. Das Spiegelvisier, Kantenlicht und die Atmung berechnet der Shader in `renderer.ts`. Horizontales Wischen, die Drehtaste und die Pfeiltasten ändern die Ansicht. Die Taste Pos1 zentriert die Figur wieder. Die Lupe und die Auswahl bestimmter Kategorien bewegen die Kamera.

Die direkte Auswahl **Mann / Frau** verändert die Modellgeometrie auf dem gemeinsamen Grundschnitt. Schultergürtel, Armbreite, Taille, Rippenbogen und Kiefer verändern sich dabei. Der Kopf hat eine modellierte Nasenpartie und ein engeres Kinn. Die Finger haben eine Beugung mit modellierten Fingerknöcheln. Der hohe Zopf besteht aus 13 Paaren ineinander gewundener Strähnen. Die Visierspiegelung übernimmt den pinken Akzent. Der Wechsel zwischen beiden Startlooks wechselt auch Frisur und Kleidung. Sobald ein eigener Look von den Vorgaben abweicht, übernimmt der Modellwechsel alle selbst gewählten Teile.

Die Stirn-, Schläfen- und Kieferkonturen folgen einer monotonen kubischen Interpolation der Querschnitte mit 72 Segmenten. Das Kopffeld erhält ein begrenztes Aufhelllicht unter der Nasenspitze. Der schmale Kopf hat eine eigene Kieferkurve. Seine seitliche Verjüngung nutzt 65 % des regulären Einflusses, da bereits der Schädel schmaler ist. An Schläfen und Stirn sind die gebundenen Haare an die jeweilige Breite gekoppelt. Die einzelnen Strähnen verlaufen reproduzierbar vom seitlichen Scheitel weg. Mund und Augen sind im Oberflächenbild gezeichnet. Das männliche Modell hebt einen Mundwinkel bei geschlossenen Lippen, das weibliche lächelt mit leicht geöffnetem Mund. Eine animierte Gesichtsmuskulatur fehlt.

Die Standpose verteilt das Gewicht asymmetrisch. Ein Knie tritt leicht nach vorn, Schulterlinie und Blick sind geneigt. Der Schnitt folgt den Schultern, den Muskelkonturen und dem Hosenbund. An Taille und Ellenbogen entstehen Falten aus der Geometrie. Hände, Handschuhe und Fingerknöchel folgen derselben Bewegung. Unter der Kapuze liegen Futter und Ösen mit Kordeln.

Der Materialatlas betont Nasenrücken, Wangen und Lippen. Spiegelvisiere nehmen die Linien einer stilisierten Glasfassade auf. Licht und Reflexe drehen sich beim Wischen auf den Oberflächen. Die Fassade wird direkt im Fragmentshader berechnet. Dafür gibt es keinen weiteren Netzwerkabruf und keinen eigenen Renderdurchgang. Schatten unter den Ärmeln und im Gesicht sind angenähert.

Die zwölf Felder umfassen den Modelltyp, drei Gesichter, sechs Hauttöne, sieben Frisuren, sechs Haarfarben, drei Körperformen, neun Oberteile, acht Hosen, sieben Schuhe, sechs Accessoire-Varianten einschließlich „Ohne“, sechs Akzentfarben und sechs Stofffarben. Die elf bisherigen Felder behalten ihre Indizes. Bei früheren Looks ergänzt der Parser den bisherigen Körper mit Modell 0. Die rechten Produktbilder lassen sich im eigenen Bereich verschieben. Die Pfeile zentrieren die aktive Variante ausschließlich in dieser Leiste.

Die Gesichtsauswahl rendert drei Ansichten im bestehenden WebGL-Kontext mit der gewählten Frisur und Hautfarbe. Seit V16 werden auch die neun Oberteile, acht Hosen und sieben Schuhe im gewählten Stoff und Akzent gerendert. Ein 112 × 140 Pixel großes Ziel im selben WebGL-Kontext liefert die Vorschauen nach GPU-Freigabe. Der sichtbare Bereich hat Vorrang. Bis zu 40 Bilder verbleiben im Speicher des Editors. Nach 1,5 s Wartezeit endet die Abfrage. Bis zur Aufnahme, im 2D-Modus und bei Fehlern stehen weiterhin feste Musterfarben zur Verfügung. Lokal neu erzeugen mit `node scripts/street-studio-gallery.mjs`, Playwright und einem WebGL-fähigen Chromium. Der Renderer verwendet für die Produktbilder dieselben Quellen und braucht keinen laufenden Server.

Vor der ersten eigenen Gestaltung zeigt die App außerhalb des Editors das neue Standardmotiv. Die Inszenierung unterscheidet sich sichtbar vom regulären drehbaren Modell. Nach dem Speichern liefert der Creator drei lokal zwischengespeicherte Ausschnitte seiner tatsächlichen 3D-Ansicht. Sie sind an die Outfitwerte und das lokale Konto gebunden. Die Kontosicherung überträgt weiterhin nur die Optionen. Ohne WebGL 2, bei Kontextverlust oder fehlendem Cache bleibt eine vereinfachte 2D-Zeichnung mit ähnlichen Kleidungsformen verfügbar. Nach erneutem Speichern mit WebGL 2 entsteht die Vorschau neu. Kernlogik, UI der Rennen und Messung benötigen keinen eigenen 3D-Kontext.

## V32 · Gesichtsansicht

Bei Gesicht und Hautton bleiben Augen und Brauen in der Nahaufnahme frei. Die Brille lässt sich in dieser Ansicht zuschalten. Beim Wechsel aus der Nahaufnahme erscheint die tatsächliche Ausstattung. Die Wahl der Vorschau ist keine Änderung des Looks. Speichern, Kleiderschrank und Profil verwenden die vollständige Ausrüstung. Ein bereits lokal gespeichertes Porträt bleibt bis zum erneuten Speichern erhalten.

Der erste Indexbereich enthält für die beiden Brillen die optischen Teile inklusive Bügel. Die Gesichtsansicht lässt nur diesen Bereich im vorhandenen Draw-Aufruf aus. Ohrringe, Schuhe und restliche Geometrie bleiben gleich. Bei Verlust des Kontexts greift die entsprechende 2D-Variante. Der Test `scripts/street-qa-eyewear.mjs` vergleicht alle drei gespeicherten Ansichten mit ein- und ausgeblendeter Brille. Den neutralen Katalog und die City-Porträts nach Änderungen mit `node scripts/street-studio-gallery.mjs` und `node scripts/street-studio-gallery.mjs --city` erzeugen.

## V22 · Anprobe und Licht

Die Schuhkamera verwendet den Indexbereich des rechten Schuhs und dreht diesen um die Mitte seiner Sohle. Der Bodenfleck bleibt im Raum. Der reguläre Bildspeicher für das Profil zeichnet unabhängig davon immer das gesamte gewählte Modell. Keine zweite Szene oder zusätzliche WebGL-Instanz. Bei ruhender Schuhkamera endet die Bildschleife. Die digitalen Schnittmuster liegen in einem Atlas. Die unteren 128 Pixel der Hosenfläche ergeben die umlaufende 512 × 128 px Schuhgrafik. Der Renderer liest die angepassten UV-Bereiche für Hose und Schuh getrennt. Auch der Generator für die sieben neutralen Produktbilder nutzt die Produktkamera.

Die Haut erhält einen schmaleren blauen Reflex und einen nach Höhe des Saums berechneten Kontaktschatten. Es gibt keine dynamische Schattenkarte. Die Kopfkontur, Augenhöhlen, Nase, Lippen und die Kinnunterseite wurden in der Geometrie geändert. Gesichtsvorschau und Vollmodell teilen dieselben Landmarken. Das Lockenmuster besteht aus 57 gewellten Paaren. Tests prüfen endliche Koordinaten, 16-Bit-Indizes, die Gesichtsnaht, die Unabhängigkeit des Hosenbilds vom gewählten Schuh und alle sieben Indexbereiche.

## Aufwand und Grenzen

- Ein WebGL-Kontext, ein Zeichenaufruf pro regulärem Bild, 1024 × 1024 Pixel Materialatlas inklusive Mipmaps, geräteabhängige Pixeldichte bis Faktor zwei. Im Ruhezustand wird bei aktivierter Bewegung höchstens ungefähr 30-mal pro Sekunde neu gezeichnet. Reduzierte Bewegung deaktiviert die fortlaufende Animation. Sichtbarkeitswechsel und Verlassen des Editors beenden die Darstellung. GPU-Speicher, Framezeiten und thermische Stabilität auf einem physischen iPhone bleiben separat zu prüfen.
- Der gemessene isolierte Street-Build enthält in V22 27,56 kB komprimiertes Creator-JavaScript und 5,16 kB CSS (gzip). Die 43 WebP-Katalogbilder werden pro sichtbarer Kategorie abgerufen. Es gibt keine zusätzliche Runtime-Bibliothek und keinen Modell-API-Aufruf.
- Die aktuelle Stilisierung hat sichtbare Grenzen an Haarwurzeln, Händen, Gelenken, Stofffalten und Übergängen. Bei einer Prüfung der 43 Katalogvarianten auf aufeinander aufbauenden Kombinationen blieben die Zahlen endlich und die Dreiecksindizes innerhalb der erzeugten Geometrie. Die größte dieser früheren Stichprobe hatte 53.353 Vertices. In V22 waren es bei der separaten Prüfung aller sieben Frisuren mit Hoodie, Tights, Air Glide und Visier bis zu 57.353 Vertices. Diese Stichprobe belegt keine vollständige Kollisionsprüfung sämtlicher Kombinationen. Die Pose nutzt Gewichte für Atmung, leichte Verlagerung, Blick und Armschwung. Ein vollständiges Animationsskelett, Lippenanimation, genähte physikalische Kleidung und filmreife Figuren fehlen. Für eine durchgehende hochwertige Figurenproduktion sind diese Schritte erforderlich.

## Konkreter 3D-Ausbau

1. Im verfügbaren Blender mit freigegebenen Front-, Seiten- und Rückenansichten eine gemeinsame neutrale T-Pose und separate Gesichtsskulpturen herstellen. Vor dem Skinning auf natürliche Knie, Knöchel, Hände und Kiefer kontrollieren. Zak und Zoe bleiben separate Coaches.
2. Gemeinsames deformierbares Skelett mit Gewichtsübertragung für Jacken, Oberteile, Hosen und Schuhe anlegen. Körperformen und Korrekturen für Gelenke über Shape Keys führen. Unterschnitte über verdeckte Körperflächen maskieren. Blick, Atmung, Standwechsel, Sprint und Ziel auf dasselbe Skelett backen.
3. Blender-Export als glTF 2.0 mit fest vereinbarten Slot- und Knochennamen, Metallic/Roughness-, Normal- und Stoffmaskentexturen. Einen GLB-Loader mit Skinning evaluieren, beispielsweise Three.js mit GLTFLoader im separaten Creator-Chunk. Für diesen Weg wäre die jetzige Modellquelle zu ersetzen. Der aktuelle Renderer kann keine beliebigen GLB-Modelle importieren. CDN, Abos oder externe Generierungsdienste sind dafür nicht erforderlich.
4. Vor Übernahme je Kleidungsstück Vorder-, Dreiviertel-, Seiten- und Rückenansicht in allen Körperformen prüfen. Kamerawechsel, Finger und Schuhe in Bewegung, Durchdringung der Geometrie, Wärmeentwicklung und Rückkehr nach Hintergrundbetrieb in Safari und der nativen WebView auf Geräten messen. Einen filmischen Einsatz erst nach Bewegungsabnahme bewerten.

## Prüfungen

`scripts/street-qa-creator.mjs` prüft die vorhandene Optionswahl inklusive Speichern und Wiederladen. `scripts/street-qa-studio.mjs` deckt zusätzlich Rotation, Nahaufnahmen, den Profilcache, erzwungenen Kontextverlust und den 2D-Ersatzpfad in lokalem Chromium ab. Die Ergebnisse sind Browserprüfungen mit synthetischen Testdaten.

## Farben und Speicher

Das WebGL-Modell verwendet fünf Farbplätze für Stoff, Akzent, Haut, Haare und das Visier. Ein negativer Rotkanal im Vertexpuffer verweist auf den betreffenden Platz im Vertex-Shader. Fest eingefärbte Flächen haben drei nichtnegative Komponenten. Bei reinen Farbwechseln bleiben alle Geometriepuffer der Live-Figur gültig. Eine Änderung am Schnitt lädt sie neu. Das Oberflächenbild und seine verkleinerten Auflösungen werden weiterhin aktualisiert. Der Katalog stellt nach jeder Aufnahme die Farbwerte der Live-Ansicht wieder her.

Mit `scripts/street-qa-palette.mjs` gegen die lokale Vorschau die übertragenen Geometriebytes und die Porträts nach dem Neuladen prüfen. Bei `scripts/street-studio-gallery.mjs` wird vor dem Export zusätzlich ein anders eingefärbtes Gesicht in den Katalog gerendert. Das Live-Porträt davor und danach muss identisch sein.

Die Live-Textur bleibt 1024 × 1024 Pixel groß. Eine Zeichenfläche mit 512 × 512 Pixeln befüllt nur geänderte Felder über WebGL 2. Die Auswahl von Haarfarbe oder Hautton aktualisiert das Kopffeld. Die Stoffwahl kann auch dessen Rand betreffen, weil das Rückensignet über die Texturgrenze läuft. Alle betroffenen Bereiche werden vor dem gemeinsamen Aufbau der Mipmaps übertragen. Prüfen mit `scripts/street-qa-palette.mjs`, insbesondere bei einem Wechsel von oder zu Eisweiß. Die erfassten Bytewerte gelten für das Basisbild und erlauben keine Aussage über Treiberkopien oder Zeitgewinn.

## Haaransatz und Kurzhaar

Die Kappe folgt den Querschnitten des Kopfes. An den Schläfen und im Nacken läuft sie schmal aus. Material 11 verbindet Haarfarbe und Hautton über die Seitenhöhe. Für den Buzz Cut wird das Stoppelmuster im Fragment-Shader für die Entfernung gefiltert. Bei jeder Änderung auch mit gedrehter Figur den Übergang von der Kappe zu den Strähnen prüfen. Mit `scripts/street-qa-hair.mjs` die fünf Ansichten im Creator aufnehmen und nach der Freigabe den Katalog über `scripts/street-studio-gallery.mjs` aus demselben Modell erzeugen.

## Street Collection

„Sets“ öffnet die Anprobe im vorhandenen Studio. Die fünf Kombinationen liegen in `src/street/motion/studio/collection.ts`. Die Oberteile kommen über `node scripts/street-studio-gallery.mjs --sets` aus demselben Modell mit der jeweiligen Stoff- und Akzentfarbe. Bei neuen Sets auf eindeutige Oberteile achten, da sie die Bildnamen bestimmen.

„Mein Look“ zeigt den letzten Entwurf einschließlich ungespeicherter Änderungen. „Mix“ kombiniert nur Kleidung und Accessoires. Der vollständige Zufalls-Runner ist separat unter „Looks“ verfügbar. Die Anprobe schreibt weder ins Konto noch in den Speicher. Übernehmen erzeugt einen gemeinsamen Schritt für Rückgängig. „Look speichern“ aktualisiert wie bisher den lokalen Runner. Die Demo hält den Look nur im Speicher des offenen Tabs.

Mit `scripts/street-qa-styling.mjs` die Kleidungswahl, Abbruch, Doppeltipp, Vergleich und Übernahme in sechs Formaten prüfen. Ein erneuter Aufruf des Editors darf erst nach explizitem Speichern ein anderes Outfit zeigen.

## V98 · Strähnen und Kammrichtung

Für das Haar wird die Tangente aus den Ableitungen der bereits vorhandenen Augenraumposition und der U-Koordinate bestimmt. Das benötigt weder eine zusätzliche Textur noch einen weiteren Renderdurchgang. Unterhalb eines Pixels blendet die feine Struktur aus. Die gedrehten Strähnenpaare folgen der Tangente der Zopfkurve. Im Ausschnitt am Ohr sind die 22 schmalen Partien zwischen Nacken und Zopfband zu prüfen. Beim Undercut von hinten auf die Überlappung am Hinterkopf achten. Die umfangreichste stichprobenartig schichtweise aufgebaute Variante hatte 58.605 Vertices. Das ist keine obere Schranke für alle Outfits. Nach Änderungen Galerie, --city und --sets erzeugen und mit hair, studio, portraits, eyewear und catalogue prüfen.

## V117 und V118 · Galerie und Kiefer

Die neutralen Bilder von Körper, Gesicht, Frisur, Oberteil, Hose und Zubehör folgen dem gewählten Modell. Schuhe ohne Figur bleiben gemeinsam. Die Live-Aufnahme ersetzt das neutrale Bild, sobald sie fertig ist. Für das zweite Modell erzeugt der reguläre Galerieaufruf die 36 Dateien mit dem Präfix `f-`. Mit `STREET_QA_JAW=1` in eyewear beide Grundmodelle bei gleicher Kamera in drei Kopfformen mit und ohne Visier und nach 45° Drehung prüfen. Zusätzlich bei 320 × 504 die freie Kinnkante über dem Umschalter kontrollieren.

## V280 · Hände und Outfitvergleich

Die Handschuhe enden am Fingeransatz. Gedrehte Querschnitte mit unterschiedlichen Längen und Beugewinkeln bilden die einzelnen Finger. Der Daumen liegt seitlich vor der Handfläche. Das schmale zweite Modell erhält unterhalb des Bündchens etwas mehr Abstand zum Oberschenkel.

Die aktive Vorschau hält bis zu zwei Schnitte im Arbeitsspeicher, ab V300 zusammen höchstens 7 MiB für Vertex- und Indexdaten. Die Zuordnung läuft über `sameCut`. Farben und Stoffe wechseln unabhängig davon. Es gibt keinen zusätzlichen Satz WebGL-Puffer. Der Katalog behält seine eigenen verkleinerten Modelle. `dispose()` entfernt die Referenzen.

Für den lokalen Vergleich denselben V280-Test auch in eine isolierte V279-Kopie legen. Mit Node 24 den Befehl `STREET_QA_FIT=1 node --expose-gc --test --test-isolation=none --test-name-pattern='local Creator comparison' tests/streetStudioGeometry.test.mjs` verwenden. Vier Wechsel zum Aufwärmen, danach 30 Wechsel zwischen Locken mit Street Hoodie, Cargo und Air Glide sowie Polar Drift. Bei einer Messung sank der Median der CPU-Zeit für `fit()` von 39,78 auf 0,14 ms und das 90. Perzentil von 82,47 auf 0,24 ms. Zusätzlich belegte ArrayBuffer nach Speicherbereinigung 6.435.984 Byte, nach Abbau 0 Byte gegenüber dem Startwert. Die Grafikaufrufe sind simuliert. Die Werte hängen vom Rechner ab und sagen nichts über die Bildrate, die tatsächliche GPU-Zeit oder den gesamten Speicherverbrauch auf iOS aus.

## V290 · Gesicht und Haut

[Track und Split ohne und mit Visier](review/v290-heads.webp). Zwei KI-generierte, fiktive erwachsene Sportler bilden die Grundlage der Farbtexturen. Es wurden keine Nutzerfotos, Kontobilder oder biometrischen Eingaben verwendet. Die beiden Creator-Modelle sind unabhängig von den Coach-Illustrationen Zak und Zoe. Das Originalbild dient nur als Ausgangsmaterial und wird nicht in der App ausgeliefert.

Die lokalen Dateien `athlete-track.webp` und `athlete-split.webp` belegen zusammen 207.330 Byte im Paket. Jede enthält sechs Felder zu 384 × 384 Pixeln in der Reihenfolge von `choices.skin`, drei Spalten und zwei Reihen. Das aktive Feld beginnt im bisherigen Kopfbereich bei (64, 128). Beide Augen liegen auf Höhe V = 0,49 bei U = 0,38 und 0,62. Nasenflügel, Lidbogen und Lippen folgen den modellierten Oberflächen. Augen und Mund sind texturiert und bewegen sich mit dem Kopf. Blinzeln, eigenständige Blickbewegungen und Gesichtsmuskeln sind noch offen.

Nur beim Öffnen des Creators oder eines vergrößerten Replays wird die lokale Texturierung vorbereitet. Parallele Aufrufe teilen die Dekodierung. Bei fehlender WebP-Unterstützung, falscher Bildgröße oder mehr als 1,8 Sekunden Wartezeit bleibt die gezeichnete Fassung verfügbar. Die beiden dekodierten Bilder benötigen rechnerisch 6,75 MiB bei vier Byte pro Pixel. Reale Speicherhaltung, Wärme und Bildzeiten auf dem iPhone bleiben zu messen. Die Grafik wird weiterhin im vorhandenen Atlas ausgegeben. Bestehende Look-Einstellungen und gespeicherte Vorschaubilder bleiben erhalten. Den eigenen Bildcache erneuert das nächste Speichern im Creator.

Die Gesichtsform beeinflusst auch die Breite des Replay-Kiefers, unabhängig von der Textur. Der Shader berücksichtigt den Hautton bei seitlichem Licht. Die beiden 3D-Köpfe, der Materialatlas und die sechs Farbtöne wurden mit OpenGL ES separat geprüft. Der Test isoliert den Kopf und verwendet keine App-Navigation. Für die Bedienansicht liefert die Browserprüfung beide Gesichter von vorne und schräg, beide Visiere und den dunkelsten Hautton.

## V291 · Sechs Gesichter

[Sechs Gesichtszüge in allen Hauttönen](review/v291-faces.webp). Die drei Zeilen pro Körpermodell zeigen Markant, Oval und Schmal. OpenGL ES mit den Creator-Geometrien und beiden Produktionsshadern, neutraler Hintergrund und vereinfachte Bekleidung. Der Zeitvergleich erfolgt gesondert im App-Bild. Die zwei Startgesichter aus V290 bleiben erkennbar. Vier weitere fiktive erwachsene Sportler aus KI-generierten Vorlagen liefern unterschiedliche Brauen, Augen, Lippen, Nasen und Hautdetails. Es gibt keine Fotoeingabe. Die Augen bewegen sich noch nicht unabhängig vom Kopf.

Die zwei lokalen WebPs belegen zusammen 485.560 Byte. Bei vier Bytes pro Pixel entsprechen beide vollständig dekodierten Bilder zusammen rund 14,1 MiB vor weiteren Kopien des Browsers. Im Paket liegt je Modell ein Bild mit 960 × 1920 Pixeln. Zwei Zeilen pro Gesicht, darin sechs Hauttöne von links nach rechts. Die neutralen Außenränder wurden beschnitten. Die 320 × 320 Pixel landen bei (96, 160) im 512er Kopffeld. Der GPU-Atlas bleibt bei 1024 × 1024. Bei Größenfehlern greift die bisherige gezeichnete Darstellung. Die Bilddekodierung und der Speicherbedarf auf realen iPhones bleiben zu messen.

Schmalere Strähnen, weichere Lichtreflexe, neu modellierte Schläfen, Nacken, Locken und Zopfansätze. Der aufwendigste im Geometrietest geprüfte Look bleibt unter der Grenze von 65.535 Vertices. Die Stadtporträts und die Kacheln für Gesicht, Haare und Extras lassen sich mit `node scripts/street-studio-gallery.mjs --heads` separat neu erzeugen. Das geschieht nach der regulären Browserprüfung außerhalb des ausgelieferten Builds. Die erzeugten Dateien erst nach Sichtprüfung übernehmen.

## V292 · Augen und Porträts

[Augen in vier Phasen im isolierten Shader](review/v292-blink.webp). Die Lider schließen sich in 78 ms und öffnen sich nach einer kurzen Pause in 132 ms. Das vorhandene Studio-Zeitsignal steuert den Verlauf ohne weiteren Timer, Geometrie-Upload oder eigene Render-Schleife. Eine Reflexion wandert mit der Kopfhaltung. Katalog, gespeicherte Bilder, der gezeichnete Ersatz bei fehlender Textur und reduzierte Bewegung behalten offene Augen. Der Schatten unter dem Kinn geht weicher in den Hals über.

Die Kamera der Live-Porträtansicht zeigt weniger freie Decke. In kurzen Ansichten begrenzt die Höhe der Frisuren die Annäherung. Die gespeicherten Ausschnitte bleiben unverändert. Der Schalter „Brille“ blendet das Visier nur zur Inspektion aus. Die synthetische Browserprüfung erfasst zusätzlich 320 × 568 Pixel und den Top Knot.

Die 39 ausgetauschten Vorschaubilder belegen 343.572 statt 610.256 Byte. Persönliche Bilder bleiben im jeweiligen lokalen Konto. Bei der alten Fassung ohne Modellnummer müssen alle elf Merkmale des Looks und des zugehörigen Bildes übereinstimmen. Die App übernimmt bei diesem Vergleich Modell 0. Erst eine bewusste Speicherung des Looks erneuert das Bild.

## V293 · Stirn und Haaransatz

[Vorher und nachher](review/v293-hairline.webp), links V292 und rechts V293. Beide Vergleichsseiten im separaten OpenGL-ES-Renderer mit demselben Winkel aufgenommen. Die Augenpartie bleibt erhalten, der Rand oberhalb der Brauen geht bogenförmig in die Haut über. Die beiden lokalen Gesichtstexturen belegen zusammen 472.452 Byte bei unveränderter Auflösung. Im Creator berechnet das Modell den Abstand zur Haarlinie einmal je Spalte und legt ihn in einem freien Farbkanal ab. Dadurch kann der Shader die Wurzeln an der Stirn und den Schläfen abdunkeln, ohne eine weitere Textur zu laden. Die feinen Strukturen verblassen in der verkleinerten Darstellung. Die Geometrieprüfung vergleicht Stirn und Nacken, die hintere Naht und die freie Augenpartie im Katalog und im großen Modell.

Der GLB-Export der kurz geschorenen Seiten übernimmt wieder die aktuellen Mischwerte zwischen Haar- und Hautfarbe. Beim Export bleibt die Hauttextur selbst ungetönt. Der lokale Lichtübergang des Creator-Shaders ist weiterhin nur im Studio sichtbar.

## V294 · Kurzhaarschnitt und Kamerawinkel

[Kurz vor und nach der Überarbeitung](review/v294-short.webp). Oben V293, unten V294 je Modell aus vier Winkeln im separaten OpenGL-ES-Renderer. Die neue Frisur liegt am Kopf an. Feinere Spitzen an Stirn, Nacken und Schläfen ersetzen die hohen Zacken. Der Vergleich der Vertex- und Indexdaten bestätigte die sechs übrigen Schnitte auf beiden Startmodellen in voller Größe und in der Kataloggeometrie unverändert. Die größte geprüfte Kombination mit Kurz hatte 60.670 Vertices. Das ist keine mobile Leistungsmessung.

Nur beim Inspizieren der Haare oder ihrer Farbe dreht sich die Vorschau zur Seite. Bei Top Knot dreht sie sich am weitesten, damit der Knoten neben dem Hinterkopf zu sehen ist. Eine manuell eingestellte Ansicht bleibt beim Vergleich von Haarschnitten bestehen. Pos1 stellt den zur Frisur passenden Blickwinkel wieder her. Das Gesicht erscheint nach dem Kategorienwechsel wieder von vorn. Das gespeicherte Profilbild hat seine eigene Kamera.

## V296 · Zak und Zoe als ganze Figuren

Im Creator unter **Looks** die ganze Figur von Zak oder Zoe auswählen. Die drei persönlichen Plätze bleiben erhalten. Die Figur lässt sich drehen und weiter anpassen. Erst „Look speichern“ übernimmt sie lokal. „Sets“ wechselt weiterhin nur die Kleidung. Das Coaching im Tutorial und im Profil ist eine separate Entscheidung. Vorhandene Looks behalten ihre zwölf Werte, die frühere Modellwahl bleibt verfügbar. Die 3D-Darstellung der ausgewählten Teile hat sich geändert. Lokale frühere Profilbilder bleiben bis zum nächsten Speichern erhalten.

[Original, bisheriges Modell und neuer Stand](review/v296-coaches.webp), je Zeile von links nach rechts. Links das jeweilige RUNNIT-Begrüßungsbild. Die zwei Renderings rechts verwenden den gleichen Kamerastand, dieselbe Ausrüstung und das jeweilige 3D-Modell. Für diesen Vergleich wurden die Canvas-Zeichenbefehle der Kleidung außerhalb des Browsers nachgebildet und mit den Modellpuffern und GLSL-Programmen in Mesa gerendert. [Köpfe mit und ohne Brille](review/v296-faces.webp). Die beiden neuen frontalen Texturvorlagen entstanden per Bildgenerierung aus den eigenen Motiven `zak-welcome.webp` und `zoe-welcome.webp`. Die Augen unter den Visieren sind interpretiert. Die Gesichter Markant des ersten und Oval des zweiten Modells tragen das Lächeln in allen sechs Hauttönen. Mund und Wangen folgen der Textur. Die Zähne sind Teil des Oberflächenbilds. Ein animierter Mund fehlt.

Der breitere Unterkiefer schließt am Hals, die seitlichen Haarspitzen folgen dem Schädel. Die langen Doppelflechten und die Strähne vor dem Ohr tragen goldene Manschetten. Schultergürtel, Oberarme, Hüfte und Beine haben überarbeitete Konturen. Der Street Hoodie hat zwei eigene Schnitte mit R auf dem Ärmel. Ein Modell trägt kurze Ärmel und Taschenbesatz, das andere einen kürzeren Bund. Die Hand an der Hüfte gehört zum Hoodie. Die Begrüßung mit offener Hand, Details der Anatomie und das Licht der Illustration sind weiter offen. Der Sprint verwendet noch sein eigenes einfacheres Laufmodell.

Bei der lokalen Geometrieprobe erreichte das zweite Modell mit High Braids, Visier, Hoodie, Cargo und Air Glide 63.937 Vertices. Die 16-Bit-Grenze liegt bei 65.535. Nach dem Wechsel des Modells bei gleichem Hoodie werden Kopf, Brust und Ärmel neu gezeichnet. Der Browserlauf im PR prüft die Anprobe bei belegtem Speicherplatz, beide Testkonten und den Gast. Nach Sichtprüfung die Katalogbilder aus diesem Lauf übernehmen. Die statischen älteren Bilder und die vereinfachte 2D-Alternative erreichen noch nicht dieselbe Darstellung.

## V297 · Begrüßungspose

[Anprobe V296](review/v296-app.webp) aus [Browserlauf 49914128971](https://github.com/Tokioace/Runnit/actions/runs/49914128971). Beide Looks sind bei Körper, Oberteil und Gesicht sichtbar. Das Fach für Looks ist bei 320 und 390 Pixeln Breite und im Querformat erreichbar. Die 39 Miniaturen für Kopf, Haare, Extras und Stadt kommen aus diesem Lauf. Die höher aufgelösten Bekleidungskacheln bleiben bis zur Neuberechnung in gleicher Auflösung erhalten.

[Original links, Modell rechts](review/v297-welcome.webp). Isolierter Vergleich in Mesa mit den Shadern des Creators, kein iPhone-Bild. Körper → Pose bei Street Hoodie streckt die rechte Hand aus, legt die linke an die Hüfte und kippt den Kopf wie in der Begrüßung. Beim Drehen weicht die Kamera für die Hand zurück. Die Haltung bleibt lokal in der Anprobe. Gespeicherte Bilder, Miniaturen und andere Trikots benutzen die Ruhehaltung. Keine neuen Look-Felder. Die Vorlage besitzt noch deutlichere Muskelkonturen, gebogene Finger und weichere Übergänge von der Schulter zum Ärmel.

## V298 · Creator-Kopf im Replay

Die vergrößerte Wiederholung übernimmt Gesichtsform, UVs, Farbwahl, Haare und Accessoires aus dem Creator. Sie löst dafür die Kopfneigung der Anprobe und schwingt die frei hängenden Längen hinter die Kapuze. Ein gemeinsamer Puffer mit dem Körper wird nur beim Öffnen, Lookwechsel oder Wiederaufbau befüllt. Das sichtbare Replay bleibt bei einem Zeichenaufruf. Live-Rennen, Ghost und Intro laden das neue Modul nicht. Fehlen Texturen oder Grafikspeicher, bleiben das kompakte Modell und danach die Vektordarstellung verfügbar.

[Hals und Ohren vor und nach der Anpassung](review/v298-replay.webp). Isolierte Mesa-Bilder mit WebGL-Shadern, nachgebildetem Canvas und Laufpose bei 18 m. Der Nacken reicht in den Hinterkopf, der harte Abschluss unter dem Ohr entfällt. Die metallische Spiegelung ist auf Brille und Schmuck beschränkt. Der Creator trägt einen durchgehenden Kapuzenumschlag mit zwei Falten und Kordelösen. Der Offline-Katalog rendert nun 192 × 240, das Gerät behält 112 × 140.

## V299 · Haltung und Proportionen

[Links Begrüßungsbild, rechts 3D-Modell](review/v299-welcome.webp). Der Nacken folgt der Kopfneigung. Der Mund der zwei lächelnden Gesichter hat mehr Volumen und Licht. Schulter, Ellenbogen, Handballen und die drei Fingerglieder sind separat geformt. Die linke Hand greift schräg über den Bund. Die Kamera verschiebt sich bei der Drehung mit der rechten Hand. Die Ärmel und die Finger wirken in der Beleuchtung noch glatter als auf den Bildern.

[Laufphasen](review/v299-replay.webp) mit unterschiedlichen Proportionen, stärkerem Knieprofil, wärmerer Haut und zwei Hoodie-Schnitten. Die volle Druckfläche reicht jeweils bis zum Saum. Die beiden Vergleiche verwenden die Geometrie und Shader in Mesa mit nachgebildetem Canvas. [Browser-Vergleich der Frisuren](review/v298-heads.webp) oben V297, unten V298. Die einfache Form bleibt als Rückfall verfügbar. Die Aufnahmen sind keine Messung des realen Laufstils.

## V300 · Licht und Modellwechsel

[Browservergleich](review/v299-app.webp) mit gleicher Drehung in V297 oben und V299 unten. Die offene Hand ist im kleinen Fenster besser erkennbar. [Original und isolierte 3D-Pose](review/v300-welcome.webp) mit warmer Gegenlichtkante und einer nach außen gedrehten Schultermarke je Ärmel. [Laufshorts im Vergleich](review/v300-shorts.webp). Race Split mit seitlichem Schlitz, Shorts und Basketball mit eigenem Saum und Bund. Signet und Farbstreifen im Replay sind Shaderdetails. Im GLB bleiben sie eine Annäherung.

Der Schnitt schreibt direkt in begrenzte, pro Aufruf getrennte TypedArrays. Kleinere Katalogmodelle starten mit weniger Platz. Bei Bedarf wachsen die Puffer bis 65.535 Punkte. Die Rückgabe enthält genau die verwendeten Bytes. Die Brille wird beim abschließenden Kopieren vorgezogen, der Schuh bleibt der letzte Block. Ausgefallene Shader-Allokation gibt nur das bis dahin erzeugte Programm frei. Bei zwei verschieden großen Schnitten gilt das gemeinsame Limit, die ältere Geometrie weicht zuerst.

## V301 · Hals und Kiefer

[Jeweils V300 über V301](review/v301-portraits.webp), lokale Mesa-Probe mit nachgebildeter Canvas-Textur. Der Schädel wird am selben Gelenk wie Ohren, Haare und Visier verschmälert. Die Halskontur geht seitlich in den Kiefer über. Kleine Lichtreflexe folgen den Augen. Die Strähnen von Zoes Zöpfen liegen enger aneinander. Die Farbe folgt auch in der großen Laufansicht und beim statischen Export der Haarwahl.

Die Auswahl von Zak oder Zoe öffnet im aktiven Studio die Begrüßungshaltung. „Pose“ führt zur neutralen Ansicht zurück. Weder die Kamerawahl noch die Vorschau speichern ein Outfit. [Chromium aus V300](review/v300-app.webp) dient als Ausgangspunkt. Handgelenk, Haaransatz, Schatten am Hals und Fall des Stoffs weichen noch von der Illustration ab.

## V302 · Bisherige Modelle

Der bisherige Schnitt schließt den Bund an der Hüfte. Weniger Punkte an den Händen, angepasste Spitzen des Undercuts, Neigung am Ohr und Kameraführung beim Drehen. Diese Arbeiten schließen die laufende Runde ab. Das neue visuelle Ziel verlangt eine andere anatomische Grundlage. Nächster Vergleich mit neutraler Vorder- und Seitenansicht der bekleideten Körper.

## V303 · Athleten in 3D

Die [neue Anatomie](athlete-models.md) ist im vorhandenen Studio-Renderer über „Meine Looks“ erreichbar. Der Abruf ist auf die ausgewählte Figur begrenzt und wird beim Wechsel abgebrochen. Ein gemeinsamer Canvas bleibt bis zum Schließen oder bis zu einem erneuten Versuch erhalten. Bei Ausfall des Grafik-Kontexts oder der Texturen steht die Rückkehr in den Creator zur Verfügung. Kamera und Materialwahl werden unabhängig von der eigenen Figur gehalten.

Zu prüfen bleiben die Tiefe der Mundwinkel, die Textur an den Augen, der Übergang vom Nacken in die Schulter, die Distanz der Zöpfe zum Rücken und das Gewicht der Silhouette in Bewegung.

## V304 · Geschlossene Beinabschlüsse

[Vorher und nachher](review/v304-shorts.webp) aus vier Blickrichtungen. Die Ärmelgrenze wird im Hüftbereich ausgeblendet. Die Höhe der Hosenbeine wird ausschließlich am Saum geschnitten. Der [Vergleich der Körper](review/v304-anatomy.webp) verwendet die korrigierten Oberflächen. Der [Offline-Bau](../scripts/athletes/README.md) liefert mit den dokumentierten Quellen die gleichen Bytes wie die Dateien in der App.

## V305 · Anatomie im Creator

[Zak und Zoe im gleichen Outfit vor und nach der Umstellung](review/v305-creator.webp). Lokale Mesa-Aufnahmen der Studio-Geometrie mit den Projektionsbildern und vereinfachter Stoffzeichnung. Der Kopf einschließlich Ohren, Schläfen und Kinn folgt dem Kopfgelenk. Die Breite an Kiefer und Schläfe hängt von der Gesichtsauswahl ab. Haare, Kreolen, Kopfhörer und Visiere liegen wieder im lokalen Koordinatensystem des Kopfes. Die Augenlider überdecken beim Blinzeln auch das Glanzlicht. Die Zahnreihe bleibt Teil der Porträttextur.

Die vorhandenen Kleidungsstücke und Gliedmaßen werden nach dem Zusammenbau über Höhenprofile aufeinander abgestimmt. Die Normalen folgen der lokalen Streckung. Die Füße und der Kopf werden von dieser Anpassung ausgenommen. Der angewinkelte Arm und der Gruß erhalten eigene Profile, damit die Hände ihre Tiefe behalten. Das Modell bleibt stilisiert. Besonders die Kontur der Strähnen und der Übergang vom Gesicht zur Mundöffnung brauchen eine weitere Sichtprüfung.

## V306 · Ausdruck und Strähnen

[Lokaler Studiovergleich](review/v306-studio.webp) oben V305 und unten V306. Nur die beiden Gesichtsvarianten mit lächelnder Vorlage heben Mundwinkel und Wangen an. Zwei lokale Tangenten folgen dem Gesichtsausdruck für die Lichtberechnung. Bei Zak sind die Spitzen kompakter, bei Zoe laufen zehn geflochtene Zöpfe mit jeweils drei sich überkreuzenden Strängen über die Schultern. Gefilterte Reflexe folgen der Faserrichtung.

[Replay mit bisherigem und neuem Kopf](review/v306-replay.webp) jeweils bei 18 und 27 Metern im gleichen synthetischen Sprint. Zur Prüfung des Gesichts ist die Brille ausgeblendet. Beim Öffnen der vergrößerten Ansicht wird nur der zum Look gehörende RHF1-Ausschnitt angefordert. Die Gelenkkennung 15 mit Materialanteil 0,8125 kennzeichnet die Projektion mit Deckkraft. Die Textur liegt im bisherigen Atlas. Die Halsposition und die Aufhängung der Haare werden auf den Laufkörper übertragen. Zeit und Position der Wiedergabe stammen weiter aus dem vorhandenen Verlauf. Lokale Mesa-Renderings mit vereinfachter Stoffzeichnung und neutralem Hintergrund.

## V307 · Arme, Ärmel und Beine

[Oben V306 und unten V307](review/v307-proportions.webp) in identischer Kleidung im lokalen Mesa-Vergleich. Die Muskulatur folgt dem lokalen Koordinatensystem des Arms vor der Drehung. Am Hoodie führt eine zusätzliche Stoffkante vom Ärmelrand nach innen. Die Knieposition bleibt erhalten.

`node scripts/athletes/sections.mjs` schneidet den Standardkörper in Singlet und Race Split auf der im Frontbild linken Seite. Die bekleidete Referenz wird auf die gemeinsame Modellgröße von 180 cm skaliert. Verglichen werden die mittleren absoluten Abweichungen der jeweiligen Breite und Tiefe an 30 Ebenen des Arms und 42 Ebenen des Beins. Einheit sind Zentimeter im Modell. Die Werte beschreiben die Annäherung an die gewählte Formvorlage in diesem Outfit.

| Figur | Abschnitt | V306 | V307 |
| --- | --- | ---: | ---: |
| Zak | Arm | 1,575 | 0,823 |
| Zak | Bein | 1,066 | 0,523 |
| Zoe | Arm | 0,913 | 0,508 |
| Zoe | Bein | 0,781 | 0,424 |

## V308 · Augen und Galerie

Der [Augenvergleich](review/v308-eyes.webp) zeigt oben die bisherige Beleuchtung und unten die neue. Die Reflexionen folgen den Normalen der vorhandenen Augäpfel. Eine zusätzliche Halbkuppel brachte im Versuch keinen sichtbaren Vorteil. Die Lidkante erhält keine direkten Reflexe der Fenster mehr. Eine weiche Lichtquelle von vorn hebt in den dunkleren [Hauttonvarianten](review/v308-tones.webp) verschattete Bereiche an.

Die [Galerie](review/v308-gallery.webp) nutzt die gleiche Gesichtsverformung, Frisur und Brillenform wie der Creator. Sie behält ihren durchgängigen Hals und das anliegende Laufset. Die Figur lässt sich weiterhin durch Wischen drehen. Im sichtbaren Porträt ohne Visier ruht die Wiedergabe zwischen den Blinzlern. Bei reduzierter Bewegung bleibt der Blick offen. Alle drei Vergleichsbilder stammen aus lokalen Mesa-Renderings mit neutralem Hintergrund.

## V311 · Kragen und Hals

[Vergleich der beiden Hoodies](review/v311-collar.webp) oben vor und unten nach der Änderung. Beide Ansichten stammen aus lokalen Mesa-Renderings mit den App-Modellen und den Studio-Shadern. Der neutrale Hintergrund und der vereinfachte Stoffatlas dienen dem Vergleich der Geometrie. Die Aufnahmen sind keine Gerätebilder.

Die innere Falte der Kapuze folgt dem Hals. Eine schmale Paspel verbindet Futter und Außenkante mit geteilten Positionen und separaten Normalen. So kann das Licht an der Kante brechen. Bei Zoe lag vorher ein Stück des Oberteils vor der Kapuze. Die vordere Falte verdeckt diesen Bereich nun in der Frontalansicht. Die Schatten am Hals sind an die Vertices gebunden und folgen dem Oberkörper auch bei einer Drehung. Die reine Kopfminiatur behält bei jedem Oberteil das gleiche Licht.

Die Einfassung kostet 171 zusätzliche Vertices und 112 Dreiecke pro vollständigem Hoodie. Der Renderer zeichnet weiter in einem Aufruf. Der statische glTF-Export verwendet dieselbe Schattierung. Der Test in `tests/streetStudioGeometry.test.mjs` prüft beide Nähte, die Begrenzung des Schattens und den Wechsel des Oberteils für beide Modelle in allen drei Körperformen. Offen bleiben die Kantenqualität auf dem iPhone und die Bewegung der Kleidung im Replay.

## V319 · Team-Look im regulären Creator

**Meine Looks → Athleten in 3D → Zak oder Zoe → Team-Look anprobieren** öffnet die Farbauswahl im regulären Creator. Die Anprobe zeigt den gesamten Körper. Unter **Farben** sind Akzente und Stoff getrennt wählbar. [Beispiele aus der lokalen 3D-Ansicht](review/v319-colors.webp). Die hellste Stofffarbe erhält ein dunkles Abzeichen. Die linke Reihe der Kategorien bleibt benutzbar. Erst **Look speichern** ändert das lokale Profil. Die Rückgängig-Taste stellt die vorherige Auswahl wieder her. Die drei lokalen Plätze und die private Kontosicherung bleiben eigene Aktionen.

Die 3D-Modelle passen zu Team Shirt, Race Split, Sprint und der jeweils passenden Coach-Identität. Es gelten weiterhin die zwölf vorhandenen Kleidungs- und Körpermerkmale. Exakte Übereinstimmungen werden auch nach erneutem Öffnen anhand dieser Merkmale erkannt. Weder ein neuer Kontoschlüssel noch ein neues Netzformat ist nötig. Vorhandene Hoodie-Vorlagen behalten ihre Begrüßungspose. Änderungen an nicht unterstützten Körpermerkmalen oder Kleidungsstücken führen in die bestehende modulare Darstellung. Die Körperanpassung der gesamten Garderobe und das animierte Replay sind offen.

Die feste Originalbrille und die Ansicht ohne Visier sind darstellbar. Bei Sprint und Alpine weist die Schaltfläche vor der Übernahme auf das Originalvisier hin. Der bisherige Datensatz kann diese beiden Varianten nicht eindeutig abbilden. Bei Zoe bleiben ohne Visier die goldenen Kreolen erhalten.

Der Creator lädt nur das ausgewählte Modell für die Team-Ansicht. Er zeichnet beim Wechsel von Farbe, Kamera, Größe oder Blickwinkel. Ein eigener Zeichenkontext verhindert Konflikte mit den Pufferformaten des modularen Creators. Der erste Bildaufbau sperrt kurz das lokale Speichern. Bei Kontextverlust erlaubt ein neuer Canvas die Wiederholung. Bei fehlender Grafikunterstützung bleibt die zweidimensionale Vorschau nutzbar. Vorgemerkte Kontobilder werden nur passend zum gespeicherten Look ersetzt. Speicheraktionen nutzen dieselbe stehende Pose unabhängig von der letzten Kameradrehung.

## V320 · Tiefstart und Sprint

[Regulärer Creator im Chromium-Lauf V319](review/v319-team.webp) und [Bewegungsstudie V320](review/v320-stride.webp). Für die zweite Tafel sind beide Modelle mit dem Replay-Shader, einer synthetischen Distanzkurve und vereinfachter Bahn in Mesa gerendert. Die Körper, Kleidung und Bewegungen sind die der Team-Ansicht. Das ist keine Aufnahme eines Gerätebildschirms.

Im Creator den Team-Look speichern und ein vorhandenes Sprint-Replay vergrößern. Bei null starten. Während des 780 ms langen Vorlaufs bei einfachem Tempo ruhen Rennuhr und Zeitregler. Auf das Abstützen folgt das Anheben des Beckens. Mit Beginn der Spur öffnen die Hände den Weg, Knie und gegenüberliegender Arm treiben nach vorn. Die Vorneigung nimmt über die Beschleunigungsphase ab. Verkürzte erste Schritte gehen in den zyklisch interpolierten Sprint über. Bei einer stehenden Distanzprobe nach dem Start ruht auch die Figur. Halten, Zurückspringen, Zeitlupe und Zielzeiten nutzen den bestehenden Zeitgeber. Ein Schließen im Vorlauf kehrt zu null zurück.

Die Posen sind eine eigenständige Illustration der Sprinttechnik. Weder olympische Filmframes noch gemessene Gelenkwinkel liegen zugrunde. Die Applikation bestimmt aus der gespeicherten Spur ausschließlich die Wiedergabeposition. Die Startanimation erzeugt keine Messwerte. Die Modellabstände und Zeitschritte sind keine Aussage zur Genauigkeit der Rennmessung.

Der vergrößerte Sprint kann bis zu 60 Aktualisierungen pro Sekunde anfordern. Die kleine Vorschau, die Streckenansicht und reduzierte Bewegung behalten ihre bisherige Begrenzung. Nur der genaue Team-Look lädt beim Vergrößern den vollständigen zugehörigen RCB2-Körper. Zwei Gelenknummern und ein Gewicht je Punkt werden einmalig aus den Bindeposen berechnet. Pro Bild überträgt der Renderer 13 duale Quaternionen und die Kamerawerte. Die Sohle folgt der gerundeten Schuhform. Die Schatten werden mit derselben Perspektive projiziert. Der Team-Pfad lädt keinen separaten Kopf. Ohne WebGL 2, bei Kontextverlust oder bei reduzierter Bewegung bleibt die Vektordarstellung erhalten. Andere Looks nutzen weiterhin das modulare Replay.

Die automatischen Proben prüfen Knie, Hände, Sohlen, alternierenden Bodenkontakt, Flugphase, reproduzierbare Positionen und durchgängige Gelenkrotationen. Die synthetische Browserprüfung öffnet pro Konto zuerst das bisherige und anschließend das neue Replay. Sie kontrolliert die tatsächlich gebundenen Farben, den Modellabruf, Zwischenzeiten und den Vorlauf. Auf iPhones noch echte Bildzeiten, Wärme, Speicher, Unterbrechungen sowie Start, Haare, Hände, Textilfalten und Abrollen in Zeitlupe prüfen.

## V321 · Kontakt beim Abdruck

[Chromium vor der Korrektur](review/v320-browser.webp) zeigt die vergrößerten Replays der beiden synthetischen Konten am Start sowie auf Höhe der halben Distanz. Die Aufnahmen stammen aus denselben 60-m-Läufen wie die weiterhin geprüften modularen Varianten. Der Vergleich der beiden Looks bei jeweils gleicher Zwischenzeit wurde gesichtet.

Die erste Prüfung in V320 erfasste die Höhe der Kontaktpunkte. Beim Anheben verschoben sie sich dennoch längs zur Bahn. Beim ersten Abdruck bewegte sich die vordere Zehe im Modell um rund 10,6 cm nach vorn und wieder zurück. Die unabhängige Prüfung identifizierte diesen zweiten Fall anhand der Modellkoordinate entlang der Bahn zuzüglich der zurückgelegten Distanz.

Die neue Bewegung berechnet die Gelenkwinkel in der Startposition aus den Längen der Gliedmaßen und den Kontaktpunkten der Schuhe und Finger. Die Entlastung beginnt hinten. Die Hände führen die Bewegung an. Die Vorneigung bleibt während der Beschleunigung länger erhalten. Eine weiche Begrenzung kurz vor voller Kniestreckung verhindert einen abrupten Winkelwechsel. Die zusätzlichen Berechnungen enden nach dem Übergang in den normalen Schritt.

Vier zusätzliche Tests schlagen gegen die jeweilige Vorstufe fehl. Die Prüfung umfasst 49 Positionen beim Anheben, die Auflage des hinteren Fußes bis 0,10 m und des vorderen bis 0,50 m, den Ablauf der Entlastung sowie die Winkeländerung in den ersten 0,80 m. Die Toleranz von 3 mm für die Längsbewegung gilt ausschließlich für die untersuchten Punkte der virtuellen Modelle. Sie beschreibt weder GPS noch IMU oder die echte Fußbewegung der laufenden Person. Im Browserarchiv ergänzt replay-drive den überprüfbaren Moment beim ersten Abdruck. Die Startanimation ist eine illustrative Choreografie. Die weiteren Schritte sind weiterhin zyklisch interpoliert.

## V323 · Abrollen im Sprint

[Start, Abdruck und halbe Distanz in Chromium](review/v321-browser.webp) und [Seitenvergleich der bisherigen und neuen Bewegung](review/v323-stance.webp). Die obere und untere Serie zeigen dieselben zwölf Positionen ab 40,50 m, jeweils zwei Zeilen für Zak und zwei für Zoe. Die lokale Seitenansicht verwendet die geriggten Modelle und den Replay-Shader mit fester Kamera. Der Browser zeigt die perspektivische Ansicht im regulären Konto.

Während die Sohle belastet wird, ergeben sich Hüft- und Kniewinkel aus der Position beim Aufsetzen, der Vorwärtsbewegung und dem aktuellen Winkel des Schuhs. Die Projektion der Beinlängen berücksichtigt die seitliche Stellung der Gelenke. Die Ferse hebt sich beim Abdruck. Die Hüfte erreicht den tiefsten Punkt in der Stützphase. Die Berechnung verwendet die aktuelle Distanz und braucht weder vorhergehende Bilder noch eine eigene Uhr. Sprünge über die Zwischenzeiten und Rückwärtsziehen bleiben reproduzierbar.

Bei einem rollenden Schuh wechselt der tiefste Punkt. Für die Messung der Gleitbewegung wird an jedem Messpunkt derselbe aktuell tiefste Netzpunkt einen halben Millimeter vor und nach der Position in Bahnkoordinaten verglichen. Die Beträge der lokalen Bewegungen werden über den Kontakt aufsummiert. Bei 2 mm Abtastabstand und unter 2 mm Bodenabstand ergaben sich bei vollständigen Kontakten zwischen 40 und 47,6 m zuvor rund 26 cm, jetzt rund 4,25 mm für Zak und 4,31 mm für Zoe. Die unabhängige Prüfung beobachtete beim ersten Aufsetzen rund 3,4 mm. Die Tests sichern die Größenordnung mit 8 mm Abtastabstand über 1–5 und 41–45 m ab.

Die Werte beschreiben ausschließlich das virtuelle Modell im Bahnsystem. Sie enthalten weder die perspektivische Verschiebung des Bildschirmhintergrunds noch eine Messung des tatsächlichen Laufstils. Die Bewegung ist eigenständig animiert. GPS, IMU, Ergebnis und Zeiten bleiben unverändert.

## V324 · Bahn und Kamera

Das Raster wanderte in allen Ansichten um 31 CSS-Pixel pro Meter. Beim vergrößerten Team-Replay stimmte die Bewegung deshalb weder mit der Größe der Schuhe noch mit der drehenden Kamera überein. Das fiel besonders beim Abrollen nach dem Start auf.

Die neue Darstellung projiziert die Quermarkierungen der Bahn mit derselben Perspektive wie die beiden Schuhe. Alle Striche liegen in einem gemeinsamen SVG-Pfad. Pro Bild wird eine Matrix gesetzt. Die Position wird aus der aktuellen Strecke berechnet und hängt weder von früheren Bildern noch von einer Messung der Bildschirmbreite ab. Die Kamera kann sich drehen, ohne dass der Bodenkontakt allein wegen der Drehung verrutscht. Die Markierungen sind dekorativ. Abstände und Zeitangaben im Bedienfeld stammen weiterhin aus dem Replay. Die Markierungen bilden keine zusätzliche Messung.

Der Geometrietest vergleicht die Projektion an beiden Fußpositionen auf drei benachbarten Linien einschließlich Meterwechsel, Ziel und Rückwärtssuche. Er enthält 50, 60 und 100 m sowie 75 m ausschließlich für historische Daten. Der Browsertest prüft beide Team-Looks im Kontoreplay, die Deckung von SVG und Canvas, die Rückkehr zur selben Zwischenzeit und den Wechsel zu reduzierter Bewegung. Beim Wechsel verschwindet die perspektivische Ebene wieder. Die kompakte Anzeige und die übrigen Looks behalten das bisherige Raster.

## V326 · Vorlauf und reduzierte Bewegung

Während der 780 ms bis zum illustrierten GO konnte ein Wechsel zu reduzierter Bewegung den 3D-Tiefstart ausblenden und dessen verbleibende Zeit stehen lassen. Bei einer Pause erschien nach dem Fortsetzen zunächst weiter die Startposition. Die Wiedergabe verwirft bei dieser Änderung jetzt nur einen negativen Zeitwert. Sie startet die Zeitbasis am Nullpunkt neu. Die Pause bleibt bestehen, die Anzeige eines schon laufenden Rennens läuft an der bisherigen Stelle weiter.

Die nächste Prüfung betraf den Nulldurchgang auf einem Display mit hoher Aktualisierungsrate. Das erste Bild nach GO konnte in den regulären Abstand zwischen zwei gezeichneten Bildern fallen. Eine Pause genau dort ließ die letzte Beschriftung vor GO stehen. Die Wiedergabe übermittelt den Wechsel jetzt sofort.

Vier deterministische Tests decken den Wechsel in der laufenden Animation bei halbem Tempo, eine unterbrochene Startphase, das Aufräumen der Listener und zwei zeitlich simulierte 8-ms-Schritte über GO ab. Die Prüfung im regulären Browserkonto pausiert eine der beiden Figuren unmittelbar in der Startposition. Nach Änderung der Systemeinstellung müssen der Startknopf, 0,00 s sowie 0,0 m im statischen Bild erhalten bleiben. Das zweite Konto kontrolliert die Änderung bei halber Streckenlänge. Der Versuch mit den kurzen Zeitschritten ist keine Bildratenmessung am iPhone.

## V327 · Haut und Haare im Team-Look

[36 Farbpaare pro Modell](review/v327-team-colors.webp), jeweils sechs Hauttöne zeilenweise und sechs Haartöne spaltenweise. Dieselben Ankerpunkte, dieselbe Kamera und dieselbe Beleuchtung in allen Aufnahmen. Gezeigt wird der lokale Shadervergleich ohne Visier. Die ursprünglichen Teamfarben ergeben bei diesem Vergleich in beiden Ausschnitten pixelgleich die Ansicht vor der Änderung. Nur bei explizit abweichender Auswahl wird eine Farbkorrektur zugeschaltet. Helle Haut behält die beiden beleuchteten Flächen, das Silber gleicht den warmen Lichtanteil aus. Die Schattierung der einzelnen Strähnen und die beiden Goldtöne an Zoes Zopf bleiben erhalten.

Bis V326 konnte das Ändern einer einzigen Farbe zum Wechsel auf einen anderen Körper führen. Nun teilen TeamStudio, gespeicherte Bilder und vergrößertes Team-Replay die Palette des gewählten Outfits. Der Körper hängt weiterhin vom Modell, den Schnitten und den unterstützten Accessoires ab. Unveränderte zwölf Felder, keine geänderten Kontorechte, keine zusätzlichen Modelldateien. Bereits gespeicherte Looks mit genau dieser Kombination von Schnitten verwenden ebenfalls den neuen Renderer. Bereits abgelegte Bilder bleiben bis zum ausdrücklichen erneuten Speichern erhalten.

Die beiden synthetischen Konten prüfen Dunkelbraun und Silber bei Zak sowie Goldbraun und Petrol bei Zoe. In der Creator-Prüfung gehören Kamerawinkel, unveränderte Zeichenfläche, Rückgängigmachen, Slot und erneutes Laden zu den Prüfpunkten. Die 1v1-Prüfung setzt die beiden Looks getrennt auf den synthetischen Konten und liest die Farben am tatsächlichen WebGL-Zeichenaufruf. Die beiden Skripte ersetzen keine Prüfung der Sicherung im echten Konto.

## V328 · Zieleinlauf

[Vergleich mit V327](review/v328-finish.webp) bei gleicher Distanz, Figur und Kamera. Die Spalten zeigen die drei aktiven Distanzen sowie einen gesondert bezeichneten historischen Archivfall. Die lokalen Renderings verwenden die verpackten Modelle und die Replay-Shader. [Die Kontoprüfung von V327](review/v327-browser.webp) zeigt die ursprünglichen Teamkörper, die neuen Farben im Creator und die entsprechenden Läufe im Browser.

Bisher blieb der Schritt im letzten Bild wie im übrigen Sprint. Ein erster Versuch ließ beide Arme gleichzeitig mit dem Oberkörper nach hinten schwingen. Dabei erreichte die Winkeländerung eines Unterarms im Vergleich bei 10 m/s rund 28 Grad pro simuliertem 60-Hz-Bild. Jetzt öffnen sich die Arme über die letzten 2,6 m, die Brust neigt sich ab 1,58 m vor dem Ziel vor. Beim selben Vergleich liegen die untersuchten Armbewegungen bei höchstens rund 21 Grad pro Bild. Vorwärtsbewegung und Neigung der Schultern sind unabhängig von der Kontaktberechnung der Schuhe. Die Lage der Hüfte sowie die Transformationen beider Beine und Schuhe sind in den Tests unverändert. Die Bewegung der Brust hat keinen Einfluss auf das gemessene Ergebnis.

Bei der unabhängigen Prüfung der Netzflächen traten in der bisherigen Bewegung Überschneidungen von Hand und Shorts sowie von Zoes Zopf und Arm auf. Der Abstand der Hände zum Körper nimmt jetzt nach dem Lösen aus der Startstellung etwas zu. Der Zopf wird beim Vorlehnen mitgeführt. Die ergänzende lokale Dreiecksprüfung in 2-cm-Schritten über die ersten 8 m, einen Abschnitt bei 42–47 m sowie die letzten 2,6 m fand in den untersuchten Flächen keine Schnitte mehr. Geprüft wurden Hände gegen die seitliche Kleidung und bei Zoe zusätzlich Zopf gegen Arm und Hand. Das ist eine Stichprobe der Modellbewegung ohne Aussage zur tatsächlichen Lauftechnik.

## V329 · Zoe ohne Accessoires

[Die drei Zustände](review/v329-zoe.webp) von links nach rechts sind Visier, Kreolen und „Ohne“. Oben sind die Originalfarben, unten die synthetischen Farben der Kontoprüfung mit seitlicher Kamera zu sehen. Die Aufnahmen stammen aus dem lokalen GLES-Renderer mit den ausgelieferten Modelldaten und Shadern.

Bisher bewirkte „Ohne“ bei Zoe einen Wechsel zum modularen Modell. Das exportierte Modell enthält die Kreolen unmittelbar hinter den drei Visieren. Der Decoder bestimmt einmalig, wo die 4.032 Indizes der Kreolen enden. Creator, Bildspeicherung und großes Replay überspringen mit „Ohne“ beide Abschnitte in einem Zeichenaufruf. Zaks Modell enthält keine Kreolen. Die vorübergehende Ansicht des Gesichts blendet weiterhin nur die Brille aus.

Alle zwölf Felder bleiben erhalten. Die vorhandene Auswahl 1 gilt auch für ältere gespeicherte Teamkombinationen. Bereits gespeicherte lokale Vorschaubilder bleiben bis zum nächsten Speichern erhalten. Andere Kleidungsstücke und nicht unterstützte Accessoires verwenden weiterhin die modulare Darstellung. Das Verhalten der echten Kontosicherung und des iPhones ist separat zu prüfen.

## V331 · Porträts in der Auswahlleiste

In der [bisherigen Seitenleiste](review/v329-extras.webp) war Zoes Haar auch bei der Farbe Petrol noch braun. Der Creator zeichnet nun die mit der aktuellen Teamfigur verfügbaren Gesichts-, Haar- und Accessoirekacheln mit den gewählten Farben. Zak unterstützt Visier und „Ohne“, Zoe zusätzlich Kreolen. Die Gesichtsansicht zeigt die Augen. Die Haaransicht dreht die Figur etwas weiter zur Seite. Nicht verfügbare Schnitte und Accessoires behalten ihre mitgelieferten Katalogbilder.

Beide Renderer teilen sich die Logik für die asynchrone Übertragung. Der Team-Creator verwendet die bereits geladenen Geometriedaten und einen eigenen Bildpuffer für 112 × 140 Pixel im vorhandenen WebGL-Kontext. Das Scrollen löst weiter höchstens eine Übertragung pro Ruheintervall aus. Der Ausschnitt der Hauptansicht bleibt unverändert. Gespeicherte Looks, Galerie und Laufdaten erhalten keine neuen Felder.

Die lokale Prüfung deckt den Wechsel zwischen modularen und Team-Porträts, die vier Farben, die größere Exportauflösung, verzögerte Übertragung, Kontextverlust, Abbruch und einen fehlgeschlagenen Kopiervorgang ab. Bei fehlgeschlagener Übertragung darf das letzte Porträt im Puffer nicht als Bild für den nächsten Gegenstand veröffentlicht werden. Speicher und Bildrate auf dem iPhone bleiben zu messen.

## V333 · Sportbrillen vom Creator bis ins Replay

[Original, Sprint und Alpine](review/v333-visors.webp) von links nach rechts, jeweils zwei Kamerawinkel mit den regulären Teammodellen und Shadern im lokalen GLES-Renderer. Sprint hat eine helle Oberkante und läuft seitlich schmal aus. Alpine hat einen tieferen Rahmen und eine breitere Scheibe. Die in der 3D-Galerie gewählte Form bleibt beim Anprobieren erhalten. „Aus“ behält das bisherige Verhalten mit Kreolen bei Zoe und ohne Accessoires bei Zak. Die Freistellung des Gesichts während der Bearbeitung verändert das gespeicherte Visier nicht.

Unter Extras heißen die neuen Einträge „Sprint Shield“ und „Alpine“. Die bisherigen sechs Werte sind unverändert. Auf die neuen Werte 6 und 7 bilden die Team-Renderer die Glasvarianten 1 und 2 ab. Die vier neuen verpackten Kacheln sind transparente Aufnahmen der Teammodelle. Die modulare Kleidung verwendet weiter die vorhandene Kopfgeometrie mit eigenen passenden Brillen. Für die beiden SVG-Ansichten und den kleinen Läufer beim Replay gibt es entsprechende Formen.

Die zwölf Werte im Look, die Kontosicherung und die drei Plätze verwenden dasselbe Format. Eine ältere App kann eine neu erstellte Sicherung mit einem ihr unbekannten Wert nicht einlesen. Beim lokalen Laden in alten Versionen fällt der unbekannte Wert auf 0 zurück. Die aktuellen Prüfungen verwenden synthetische Kontodaten, einschließlich der Ablehnung einer Speicherantwort mit einer abweichenden Brille. Prüfungen mit bestehenden iPhone-Konten und der echten iOS-Schlüsselbundverwaltung bleiben offen.

Die unabhängige lokale Gegenprüfung verglich 36 bisherige Geometriedatensätze und 24 SVG-Ausgaben für die alten Werte mit V332. Alle verglichenen Ausgaben waren bytegleich. Die Geometrietests der modularen Köpfe prüfen die Lage der Scheiben vor beiden Augen an sechs Kopfformen. Die Browserprüfung verwendet Zak mit Sprint und Zoe mit Alpine und kontrolliert die gebundene Variante im Creator und im großen Replay, die temporäre Gesichtsansicht, den Wechsel der Farbe, die lokale Ablage und das erneute Laden.

## V334 · Start in Zeitlupe

Im vergrößerten Sprint-Replay spielt **Start** die ersten 1,5 Rennsekunden mit Vierteltempo. Bei Zak und Zoe im Team-Look kommt der Tiefstart hinzu. Die 780 ms vom Abstützen bis zur angehobenen Hüfte dauern dabei 3,12 Sekunden. Uhr, Split und Streckenposition bleiben bis zum Start auf null. Bei reduzierter Bewegung entfällt dieser Vorlauf. Nach der Startzeitlupe läuft der restliche Sprint automatisch in Echtzeit. „Ziel“ zeigt weiterhin die letzten 1,5 Sekunden in Vierteltempo.

Die Wiedergabe rechnet einen verspäteten Bildwechsel über die Tempogrenze hinweg mit derselben Zeitbasis weiter. Pausieren hält die Position. Ein Sprung über Strecke, Zeit oder Abschnitt beendet die Startzeitlupe. Das manuell gewählte Wiedergabetempo und die Zielzeitlupe bleiben beim Spulen wie bisher erhalten. Die kompakte Ergebnisanzeige und Street Routes behalten ihre bisherigen Tasten. Die Animationsdaten sind eine Illustration auf Grundlage der Strecke und enthalten keine Erfassung der Körperhaltung.

Sobald der 3D-Renderer sichtbar ist, entfallen die laufenden Gelenktransformationen des verdeckten SVG. Verliert WebGL den Kontext oder schaltet das System auf reduzierte Bewegung, übernimmt die Ersatzfigur synchron die aktuelle Streckenposition, auch bei Pause. Die Chromium-Prüfung zählt Änderungen der verdeckten Gelenke und vergleicht die sichtbare Pose mit der kompakten Ansicht. Diese Prüfung liefert keine Bildratenmessung auf einem iPhone.

## V335 · Start bei Grafikausfall

[Startansicht im regulären Kontoreplay](review/v334-replay.webp) im Chromium-Test mit synthetischen 60-m-Läufen. Oben V333, unten V334. Die neue Starttaste und die Zieltaste liegen in der vorhandenen Bedienleiste. Zusätzliche Kontrolle der kompakten Ansicht bei 320 und 390 Pixeln Breite. Die Zeiten der synthetischen Läufe variieren zwischen den Prüfungen.

Bei verlorenem WebGL-Kontext, einem fehlgeschlagenen Ladevorgang oder einem Zeichenfehler konnte die Vektorfigur bis zu 3,12 Sekunden vor dem Start warten. Die Ersatzfigur kann diesen Tiefstart nicht zeigen. Bei bestätigtem Ausfall überspringt die Wiedergabe jetzt den verbleibenden Vorlauf. Eine Pause bleibt bestehen. Das Rennen bleibt bei null oder an der bereits erreichten positiven Zeit. Der laufende Ladevorgang allein gilt weiterhin nicht als Fehler.

Bei Rückkehr der 3D-Grafik bleibt die Wiedergabe an der aktuellen Position. Fortsetzen nach einem übersprungenen Tiefstart beginnt direkt am Startsignal. Ein bewusster Sprung auf 0 m ermöglicht erneut den Tiefstart. Die Browserprüfung unterbricht das pausierte Replay von Zoe bei Vierteltempo und normalem Tempo und prüft nach dem Wiederherstellen die Fortsetzung. Auf dem iPhone stehen dieser Wechsel und Hintergrundunterbrechungen noch aus.

## V336 · Armschwung beim Abdruck

[Links V335, rechts V336](review/v336-arms.webp). Zak und Zoe mit gleicher Kameraposition, Kleidung und Schrittphase bei 0,60 und 3,40 m im simulierten 100-m-Sprint. Die lokale Studie verwendet die Teammodelle und Replay-Shader in Mesa mit vereinfachter Bahn.

In der vorherigen Bewegung blieb der Unterarm beim ersten Rückschwung nahezu senkrecht. Die hintere Hand endete neben der Hüfte. Nun öffnet sich der Ellbogen, die vordere Hand kommt höher und die Schultern führen die Arme in den Zieleinlauf. Die Drehung beim Ablösen der Finger gleicht einen Teil der Vorwärtsbewegung aus. Der Wechsel aus dem Tiefstart bleibt an die Position im Replay gekoppelt. Aufgezeichnete Zeiten, Schrittlänge der Illustration, Fußauflage und Kamera bleiben erhalten.

Im ersten Entwurf schnitt Zoes Hand beim Vorbeischwingen durch die Shorts. Die seitliche Armführung weitet sich jetzt nach dem Abheben der Hände. Vier neue Tests erkennen den Unterschied zur Vorstufe an Fingerkontakt und Armbewegung. Sie prüfen zusätzlich die Position des Handgelenks an drei engen Stellen. Die unabhängige Dreiecksprüfung fand bei je 1.105 Stichproben keine Überschneidung der Hände oder Unterarme mit den untersuchten Teilen von Kopf, Beinen, Rumpf, Kleidung oder Zopf. Dazu gehören je 131 Zielposen über 50, 60 und 100 m sowie für historische 75 m.

Bei der Messung am Modell wanderte die anfangs tiefste Fingerspitze je Hand bis zur letzten Probe mit höchstens 1 mm Abstand zur Bahn um etwa 0,3 bis 1,2 mm in Laufrichtung. Zuvor waren es rund 13 bis 16 mm. Die lokale Prüfung mit der Fingerbeugung des Shaders zeigt noch eine vertikale Abweichung bis etwa 0,5 mm unter die virtuelle Oberfläche. Die Werte beschreiben die Geometrie der Figuren. Sie erlauben keine Rückschlüsse auf die Körperbewegungen oder Messgenauigkeit eines realen Sprints.

Die ergänzende lokale Abstandsprüfung nutzte elf Posen vor GO und Abstände von 5 mm in den vier Bereichen 0–4, 10–14, 42–46 und 96–100 m. In den 3.215 Stichproben je Figur betrug der geringste Abstand der geprüften Handdreiecke zu den Shorts bei Zoe 6,89 mm und bei Zak 35,76 mm. Die Stichprobe deckt die untersuchten Bereiche ab. Die übrigen Distanzen und alle dazwischenliegenden Positionen wurden nicht lückenlos vermessen.

## V337 · Streckenleiste im großen Replay

[Chromium-Vergleich der Armbewegung](review/v336-browser.webp) im synthetischen 60-m-Kontoreplay. In den beiden Bildpaaren bei 0,3 und 30 m jeweils V335 oben und V336 unten. Die alte Zielfahne steht bei jeder Aufnahme an derselben Stelle im Stadion. Die beiden äußeren Bereiche der Bahn reagieren noch nicht auf einen Sprung zu einer anderen Distanz.

Ab V337 bleibt die Kamera im großen Replay weiterhin um 41 % der Bildhöhe eingerückt, damit die Figuren an beiden Enden im Bild bleiben. Der Distanzregler verwendet unabhängig davon die Breite zwischen den 16 Pixel eingerückten Endpunkten. Der sichtbare Positionspunkt bewegt sich auf der Leiste mit den vier Teilstrecken. Am Ende übernimmt die karierte Zielmarke die Hervorhebung. Die kompakte Ergebnisansicht, die Zeitsteuerung und die erste Überquerung beim Sprung zu einer Distanz behalten ihre bisherige Funktion.

Der Kontotest prüft bei 320 und 390 Pixeln Breite beide Enden, Zwischenmarkierungen, aktive Teilstrecke, Position, Füllstand sowie Pfeiltasten in 0,1-m-Schritten. Die zwei simulierten Konten verwenden Maus und Touch in Chromium. Ein zusätzlicher lokaler Test in scripts/street-qa-replay.mjs prüft Berührungen im City-Verlauf für 50 und 100 m. Die Geräteabnahme in der iOS-Webansicht bleibt separat erforderlich.

## V338 · Eigenen Ghost erneut ansehen

[Streckenleiste bei Zak und Zoe](review/v337-replay.webp) in den Chromium-Aufnahmen der regulären App. Oben V336, unten V337 bei 30 m. Die synthetischen Endzeiten unterscheiden sich. Auch Start und Ziel sowie die Ansichten bei 320 und 390 Pixeln Breite verglichen. In V337 steht die Zielfahne am Ende der Strecke. Die Kameraperspektive blieb erhalten.

Im Sprintmenü führt die Zeile „Lokaler Ghost“ aus Solo und Ghost direkt in die große Wiederholung. Sie zeigt die schnellste auf diesem Gerät gespeicherte vollständige Spur des angemeldeten Kontos für die gewählte Distanz. Die Daten enthalten Zeit und Entfernung. Der aktuelle Look illustriert die Bewegung. Die Wiedergabe startet pausiert und lädt erst auf Anforderung. Die Auswahl einer Disziplin, der Rennstart und die Gerätefreigaben sind davon unabhängig.

Der Spieler prüft die Spur beim Öffnen erneut. Der Austausch einer Spur im zweiten Tab beendet auch bei identischer Endzeit die bisherige Ansicht. Ein unveränderter Stand bei der Rückkehr behält die Position. Der Verlust der Sitzung entfernt den Zugang. Die lokale Kontoprüfung weist einen Zieleinlauf vor dem letzten Punkt ab. Sie löscht keine Daten. Haltephasen und Rückwärtsbewegungen vor dem Ziel bleiben erhalten. Weder eine persönliche Rekordzeit auf dem Server noch ein Eintrag in der Laufhistorie belegt für sich eine verfügbare lokale Spur.

Die Chromium-Probe verwendet zwei synthetische Kontoschlüssel, eine 60-m-Spur und eine zweite Registerkarte. Prüfpunkte sind der fehlende Zugriff auf einen fremden Ghost, der Ladestopp, der Sprung ins Ziel, die Rückkehr zum Auslöser, Datenwechsel und fehlende Standortaufrufe. Noch ausstehend sind die Prüfung auf iOS mit echtem Konto und das Verhalten bei Systemunterbrechungen.

## V339 · Beschleunigung beim ersten Abdruck

[Bildvergleich bei etwa 0,19 Sekunden](review/v339-launch.webp) der lokalen 100-m-Simulation. Links V338, rechts V339. Die Szene verwendet die Modelle, Gelenke, Kamera und Shader der App mit einer vereinfachten Bahn in Mesa. Der erste synthetische Zwischenwert liegt bei 4 m nach 1 s, der zweite bei 11 m nach 2 s. Das Bild zeigt einen Moment der Startzeitlupe. Die Körperbewegung ist eine Illustration. Eine Messung der Körperhaltung oder Reaktionszeit findet nicht statt.

Bei weit auseinanderliegenden Messpunkten begann die Figur direkt mit der mittleren Geschwindigkeit des ersten Intervalls. Nun beschleunigt sie im Replay nach dem letzten anfänglichen Stillstand aus der Ruhe. Die Kurve läuft höchstens 800 ms und 4,5 m und endet spätestens am ersten positiven Punkt. Bleiben dafür weniger als 250 ms oder fehlt ein positiver Punkt vor dem Ziel, bleibt die lineare Darstellung. Ein späterer Richtungswechsel oder ein erneuter Stillstand löst keinen zweiten Start aus.

Für den relativen Zeitanteil u im Startabschnitt gilt u²(2 − u) als Streckenanteil. Das ergibt am Ende wieder die Steigung der bisherigen Geraden. Die Figur liegt dadurch rechnerisch höchstens 0,67 m hinter der linearen Darstellung und erreicht im Abschnitt höchstens das 4/3-Fache der mittleren Geschwindigkeit. Beide Regler, beide Figurentypen und die Anzeige verwenden dieselbe Position. Die Umkehrung für manuelle Streckensprünge rundet erst zum Schluss auf Millisekunden. Fixes, Abschnittszeiten, Live-Ghost, GPS- und IMU-Verarbeitung, Ergebnis und Street Routes bleiben unverändert.

Zusätzliche Stichprobe bei normalem Tempo in Schritten von 1/60 s einschließlich Startpose. Bis 0,50 m umfasst die Darstellung in diesem Beispiel 15 statt 8 Posen. In den ersten 800 ms sinkt die größte Drehung eines Gelenks zwischen zwei Stichproben bei Zak von 25,4° auf 20,1° und bei Zoe von 25,2° auf 19,9°. Die Tests vergleichen die größten Drehungen und die identische Endpose des Abschnitts. Das ist ein Modellvergleich. Bildrate und Bedienung auf dem iPhone sind separat zu prüfen.

## V341 · Tiefstart beim ersten Laden

[Zoe im zuvor gespeicherten 100-m-Ghost](review/v340-ghost-100m.webp). Im Chromium-Lauf V340 zeigt die App den ersten Abdruck bei 0,6 m mit dem nachträglich gewählten Alpine-Visier. Alle Angaben stammen aus derselben synthetischen Spur. Die Uhr zählt ab dem Startsignal, einschließlich einer möglichen Standzeit bis zum ersten Bewegungspunkt.

Wer sofort auf Play oder Start tippt, konnte einen Teil des Tiefstarts verpassen, während das Teammodell geladen wurde. In der großen Wiederholung wartet die Uhr jetzt am Anfang der Startsequenz auf das erste gezeichnete Bild. Die Anzeige „3D lädt …“ hat eine getrennte Statusmeldung für Screenreader. Die laufende Zeitanzeige löst keine fortlaufenden Ansagen aus.

Die Frist beginnt mit dem Abspielwunsch und beträgt 800 ms. Ein Tempowechsel verlängert sie nicht. Beim ersten Bild nach Ablauf der Frist startet die Ersatzfigur direkt bei null, sofern die Teamfigur immer noch fehlt. Späteres Laden dreht die Uhr nicht zurück. Ein bestätigter Grafikverlust oder reduzierte Bewegung überspringt den verbleibenden Vorlauf weiterhin unmittelbar. Sprünge in den laufenden Sprint warten nicht. Eine Pause bleibt auch dann bestehen, wenn die Teamfigur inzwischen eintrifft.

Die Uhrentests decken den verzögerten ersten Bildaufbau, Zeitüberschreitung, späte Rückkehr, Hintergrundwechsel, Unterbrechungen und direkte Sprünge ab. In der Browserprobe wird der Abruf des Zoe-Modells verzögert und beim Laden pausiert. Die Abnahme mit schwankender Geräteauslastung und VoiceOver bleibt offen.

## V342 · Kniestreckung beim Antritt

[Abdruck bei 1,69 m](review/v342-stance.webp). Links V341, rechts V342 mit identischer Perspektive, Strecke und Kleidung. Lokale Darstellung der App-Modelle mit dem Replay-Shader auf einer vereinfachten Bahn. Die erste Landung und der zweite Abdruck wurden ebenfalls verglichen.

Der Vorfuß setzte zu weit vor der Hüfte auf. Beim ersten Abheben blieb das Knie gebeugt und streckte sich erst deutlich in der Luft. Die ersten Schritte haben nun weniger Vorgriff und mehr Zeit für das Abrollen. Die Berechnung verwendet für die gesamte Stützphase den zugehörigen Landepunkt. Ab einer Landung bei 14 m ist die Korrektur ausgeblendet. Das Startsignal, die Zeitachse und die gemessenen Strecken bleiben erhalten.

In der Modellprobe in 2-mm-Schritten lag der letzte Kontakt der ersten Stützphase bei rund 1,71 m. Der Winkel zwischen Oberschenkel und Unterschenkel stieg dort von rund 120° auf 156° bei Zak und Zoe. Zwei zusätzliche Tests beobachten die ersten beiden Stützphasen beider Figuren anhand der tatsächlichen Sohle und der Gelenkpositionen. Beide Tests schlugen in V341 fehl. In V342 bestanden alle 21 Prüfungen in teamStride.test.mjs einschließlich der bisherigen Grenzen für das Rutschen der Sohle.

Die separate Prüfung von je 3.215 Posen fand keine Überschneidung der Hand- und Unterarmflächen mit Trikot oder Shorts. Die Stichprobe umfasst die Startpositionen und Abschnitte bei 0–4, 10–14, 42–46 und 96–100 m. Diese Modellwerte liefern keine Aussage über die Lauftechnik einer Person.

## V343 · Fußführung im Sprint

[Vergleich V342 und V343](review/v343-stride.webp) bei 43,417 m für Zak und 43,90 m für Zoe. Lokale Modellprobe mit dem Replay-Shader auf vereinfachter Bahn. [Chromium bei 0,6 und 1,7 m vor der Änderung](review/v342-browser.webp).

Im Rücklauf knickte der Fuß zu weit zum Schienbein ab. Der Schuh folgt jetzt dem angehobenen Unterschenkel. Bei Zoe öffnet sich das stark gebeugte Knie im Lauf um bis zu sechs Grad. Die Stützphase und der Tiefstart behalten ihre eigenen Winkel. Die kleinsten projizierten Winkel zwischen Unterschenkel und Sohle in der untersuchten hohen Rückführung lagen zuvor bei rund 48° für Zak und 50° für Zoe, danach bei 71° und 73°.

Im separaten Dreiecksvergleich zwischen Ferse und Shorts je 36 Stichproben pro Seite in Beschleunigung und Sprint. Bei Zoe gab es vorher in 34 von 144 Posen Überschneidungen, danach in keiner dieser Posen. Bei Zak blieben alle 144 Proben frei. Die vier neuen automatisierten Modelltests prüfen Winkel und punktuelle Abstände beider Seiten. Sie decken keine beliebigen Kamerawinkel oder Körpermodelle ab.

Die Uhr des vergrößerten Replays toleriert eine Abweichung von einem Viertel des 60-Hz-Intervalls. Bei zehn simulierten Sekunden mit periodisch um ±1 ms versetzten Zeitstempeln stieg die Zahl der Aktualisierungen bei 60 Hz von 564 auf 600. Bei 120 Hz lagen nun gleichmäßig zwei Takte zwischen den Aktualisierungen. Bei 90 Hz wechselten sich ein und zwei Takte ab. Größere Schwankungen können weiterhin zu unregelmäßigen Abständen führen. Die Tests zählen Aufrufe der Wiedergabe, die Bildrate auf dem iPhone bleibt zu messen. Die sportlichen Daten bleiben unverändert.

## V345 · Erste Flugphase und freies Vierteltempo

[Beckenhöhe beider Figuren und Vergleich bei 0,87 m](review/v345-flight.webp). Lokale Darstellung der Replay-Modelle auf vereinfachter Bahn. Die Kurven zeigen die Höhenänderung relativ zum Stand bei 0,54 m. Bisher blieben beide Becken von 0,54 bis 0,90 m auf einer konstanten Höhe, obwohl die Schuhe die Bahn verlassen hatten. Die neue Überblendung führt bis 1,08 m stetig in den normalen Schritt. Die Hände lösen sich weiter nach der ursprünglichen Stützhöhe.

Im Modell liegt der erste Scheitelpunkt für Zak bei 0,886 m und rund 21,4 mm Anhebung, für Zoe bei 0,878 m und 18,5 mm. Die Landung ab 1,14 m blieb im Vergleich mit V344 unverändert. Die beiden neuen Tests prüfen freie Sohlen, einen einzelnen Scheitel, einen sanften Übergang zur Landung und den anschließenden Kontakt. Die unabhängige Gegenprobe hat die Höhe in Schritten von 0,1 mm ausgewertet. Das sind Animationswerte.

Die Tempo-Taste ist jetzt auch zwischen Start und Ziel für Vierteltempo verfügbar. Im Sprint durchläuft sie 1×, 2×, 5×, 0,5×, 0,25× und wieder 1×. Ein Sprung behält manuell gewähltes Vierteltempo bei. Nach dem Zieleinlauf schaltet dieses zurück auf 1×. Die Starttaste bleibt auf die Vorbereitung und die ersten 1,5 Sekunden in Zeitlupe begrenzt. Das Tempo der Routen bleibt unverändert. Die Beschreibung der Taste nennt das aktuelle und das nächste Tempo.

Die Browserprobe prüft im gespeicherten 100-m-Ghost den Zeitstand bei jedem Tempowechsel auf 49,1 m, den Sprung zu 50 m bei Vierteltempo und die Rückkehr zu Normaltempo. Die Aufnahmen zeigen die erste Flugphase bei 0,9 m und den Rücklauf bei 49,1 m. VoiceOver und die Bildrate auf dem Gerät bleiben offen.

## V349 · Gleichmäßiger Antritt im Sprint-Replay

[Vergleich bei Vierteltempo](review/v349-antritt.webp). Jeweils links V348, rechts V349. Oben im Bildpaar Zak, darunter Zoe. Lokale Modellprobe mit den App-Shadern auf vereinfachter Bahn. Die synthetische GPS-Spur beginnt bei 0 m und enthält nach 250 ms noch einen Stillstand. Bei 750 ms sind beide Versionen am selben Punkt bei rund 0,71 m. Die Figuren bewegen sich nun über diesen Punkt hinweg, ohne dort plötzlich schneller zu werden.

Die erste Kurve aus V339 bleibt bei einem einzelnen geeigneten Abschnitt erhalten. Nur wenn sie genau bis zum ersten bewegten Messpunkt reicht, können sich weitere kurze Abschnitte anschließen. Die Darstellung verwendet an jedem inneren Messpunkt dieselbe Geschwindigkeit für Ankunft und Abgang. Die kubischen Hermite-Kurven verbinden die aufgezeichneten Punkte ohne Richtungswechsel. Beide Randsteigungen sind auf das Doppelte der mittleren Geschwindigkeit des Abschnitts begrenzt. Die engeren V339-Grenzen beziehen sich auf den Einzelabschnitt.

Die Verbindung endet spätestens 2,5 s nach Bewegungsbeginn oder bei 12 m, vor dem ersten Viertel aller Sprintstrecken. Sie endet auch vor Stillstand, Umkehr, einem Schritt über 4,5 m, einem Messabstand außerhalb von 250 bis 800 ms oder einem Verhältnis der benachbarten Geschwindigkeiten über 3 zu 1. Gespeicherte GPS-Punkte, Live-Vergleich, Zwischenzeiten und Ziel bleiben unverändert. Der Distanzregler verwendet die Umkehrfunktion der Darstellung.

Über die Millisekunde vor und nach dem ersten bewegten Punkt der Modellprobe lag die angezeigte Bewegung zuvor bei 1,424 und 3,711 m/s, jetzt bei 2,564 und 2,569 m/s. Die größte Positionsänderung zwischen den Versionen in 480 Bildern der Startzeitlupe betrug rund 0,124 m. Die Tests prüfen auch die Änderung der Armrotation zwischen benachbarten Bildern bei beiden Figuren. Das ist eine Animation der Spur. Körperhaltung und Geschwindigkeit einer realen Person lassen sich aus dieser Probe nicht ableiten.

## V350 · Standfläche beim Tiefstart

[Vergleich bei 0,50 m](review/v350-abdruck.webp). V349 und V350 jeweils nebeneinander. Die beiden linken Bilder zeigen die Beine aus einer frontalen Prüfkamera. Die grüne Linie markiert die ursprüngliche Querposition des vorderen Kontaktpunkts. Rechts die Replay-Kamera auf einer vereinfachten Bahn. Oben Zak, unten Zoe. Die Proben verwenden die Modelle und Shader der App.

Beim Antritt bewegten sich die Schuhe mit der Hüfte zur Bahnmitte. Nun gleicht das Standbein die seitliche Bewegung der Hüfte aus, bis die Zehen frei sind. Die gemessene seitliche Bewegung des vorderen Kontaktpunkts sank in der Modellprobe von rund 35 mm bei Zak und 34 mm bei Zoe auf jeweils unter 0,1 mm. Bei einer Kontaktschwelle von 2 mm und 1-mm-Stichproben lag der letzte Kontakt des vorderen Schuhs weiterhin bei 0,518 und 0,530 m. Der hintere Schuh hob zuerst ab. Zusätzlich laufen die Höhenänderung beim Übergang vom Abdruck zum ersten Flug und das Einrollen der Finger weicher aus.

Zak benötigt mehr seitlichen Platz, wenn das hintere Knie nach vorn schwingt. In 476 Posen von 0 bis 0,95 m lag der geringste Abstand zwischen den geprüften Beinflächen bei rund 4,08 mm. Die zuvor beobachtete Überschneidung zwischen den Oberschenkeln blieb aus. Kontakte zwischen oberem Bein und Trikot bestehen bei starker Hüftbeugung weiter. Eine lokale Sichtprüfung bei 0,75 m zeigt die eng anliegende Naht im Replay. Vollständige Kollisionsfreiheit und die Darstellung auf dem Gerät bleiben offen.

## V351 · Erster Kniehub und Schuhkontakt

[Vorher und nachher bei 0,75 m](review/v351-kniehub.webp). Oben Zak, unten Zoe. Lokale Modellprobe mit der Replay-Kamera und vereinfachter Bahn. Beim ersten Schwung zog der Sprinter das hintere Knie bereits so hoch wie im aufrechten Lauf, obwohl der Oberkörper noch deutlich vorgeneigt war. Das Knie geht nun flacher nach vorne. Die Hände, der Rumpf und der spätere Sprint behalten ihre Bewegung.

In der tiefen Startposition steht das vordere Knie etwas weiter außen. Die Berechnung berücksichtigt den seitlichen Abstand beim Beugen der beiden Beinsegmente. Der vordere Fuß rollt erst beim Antritt vollständig auf den Vorfuß. Zoe beginnt mit flacherem Schuh, damit der Schuhkragen die Shorts nicht schneidet.

Die Modellprüfung untersuchte je Figur 51 Posen vor dem Start und 476 Posen auf den ersten 0,95 m. Am hinteren Oberschenkel betrug der kleinste gemessene Abstand zum Trikot rund 10,8 mm bei Zak und 7,2 mm bei Zoe. Der vordere Schuh hatte vor dem Start mindestens 5,9 und 5,3 mm Abstand zur Shorts. In der tiefen Haltung überschneiden sich vorderer Oberschenkel und Trikot weiterhin. Die Sichtlinienprobe aus der Replay-Kamera fand in den 51 Vorstartposen und in 161 Stichproben von 0 bis 0,32 m keine sichtbaren Schnittpunkte. Andere Blickwinkel sind damit nicht abgenommen.

Beim Anheben der Hüfte wechselt Zoes vordere Schuhsohle zwischen zwei benachbarten Stützpunkten im Abstand von etwa 9 mm. Für jedes der 48 Testintervalle wird deshalb derselbe Materialpunkt zu Beginn und Ende verfolgt. Die Summe seiner Bewegungen in Längs- und Querrichtung muss je Schuh unter 3 mm bleiben. Eine separate Probe mit 960 Intervallen ergab bei allen vier Schuhen weniger als 0,08 mm Gleiten. Sämtliche Werte beschreiben das Modell.

## V353 · Hände beim Tiefstart

[Hand von vorn und von der Seite](review/v353-hands.webp). Oben Zak, unten Zoe. Neue lokale GL-Prüfkameras, Referenzlinie auf Bodenhöhe. Beim vorherigen Start berührte pro Hand nur ein Finger die Bahn. Die neue Stützpose bildet auf jeder Seite einen Bogen zwischen Daumen und vier Fingern. Die Handfläche bleibt in der Aufrichtung waagerecht ausgerichtet, die Finger liegen schräg auf. Erst beim Abheben gehen Handgelenk, Unterarmdrehung und Finger in den laufenden Armschwung über.

Die 13 Körpergelenke erhalten beidseitig je sechs Gelenke für Handfläche und Finger. Der Offline-Generator `python3 -B scripts/comic-athletes/support.py NEUER_ORDNER` verwendet die vorhandenen RCB2-Modelle und die Startpose des Replays. Er glättet die Handoberfläche mit einer lokalen Rotationsanpassung (ARAP), verankert Knöchel und Kuppen und berechnet die Normalen neu. Keine Kamerabilder oder personenbezogenen Daten. Die zwei Dateien in `src/street/motion/studio` nach Änderungen an der Stützpose neu erzeugen und prüfen. Die Werte gelten nur für die zugehörige Geometrie und Gewichte. Beide Builds enthalten die 38.688 und 38.220 Bytes im nachgeladenen Replay-Modul. Der Creator verwendet weiterhin seine unveränderte Grundpose.

Die Tests verfolgen alle 20 Kuppen über 25 Stellungen von der Vorbereitung bis Fertig. Jeder Kontakt bleibt zwischen −1 und +2 mm zur Ebene. Beim Lösen der Hände auf den ersten 100 mm werden auch die Rotation der Finger und der Höhenverlauf geprüft. Die Korrektur der Oberfläche blendet nach dem Abheben aus. Die Modellprüfung ersetzt keine iPhone-Messung. Sichtbar bleibt eine Falte am Handgelenk. Die verdeckten Kontakte zwischen Trikot und vorderem Bein in der tiefen Haltung sind weiterhin offen.

## V354 · Offene Hände im Armschwung

[Zeigefinger vor und nach der Korrektur](review/v354-arme.webp). Lokale GL-Prüfkameras mit den Replay-Modellen. Links die erste offene Laufhand, mittig der korrigierte Vorschwung und rechts die Ansicht auf den Handrücken. Die Stützhand am Boden bleibt gewölbt. Nach dem Lösen strecken sich die vier Finger locker nebeneinander. Der Daumen bleibt abgesetzt. Der frühere Knick am Zeigefinger entstand am Übergang zur Haut zwischen Daumen und Zeigefinger. Die Ausrichtung umfasst nun beide Seiten und das Höhenprofil bis zur Kuppe.

Der Generator aus V353 erzeugt jetzt vier Dateien. Die Stützkorrektur verwendet 0,2 mm, die Laufkorrektur 0,25 mm je Schritt. Beide erhalten eigene Normalen. Drei lokale Rundungskorrekturen an Zoes Handflächen verhindern kleine Falten. Bei einem Modellwechsel die Bindepunkte und Konturen neu bestimmen. Die zwei zusätzlichen Attribute des Replay-Shaders belasten weder das Standmodell noch den Creator. Die zwei neuen Dateien sind zusammen 76.908 Bytes vor der Paketierung.

Der Regressionstest misst die Außenkante aller vier Zeigefinger an sechs Stellen zwischen 9 und 59 mm hinter der Spitze. Die seitliche Spannweite im Unterarmkoordinatensystem sank von 9,8–10,8 mm auf 1,1–1,8 mm. Alle vier Vorgängerhände scheitern am Grenzwert 2,5 mm. Unabhängige Stichprobe von 2.435 Stellungen je Modell ohne Handkontakt mit Kopf, Kleidung oder Oberschenkeln. Beim vollen Schwung blieben zwischen den freien Fingerflächen mindestens 1,9 mm. Zusätzliche Prüfung der Korrektur an Zoes Handfläche von 0 bis 790 mm in 5-mm-Schritten. Diese Angaben beschreiben die Meshes, keine GPS- oder Gerätegenauigkeit.

## V357 · Gemeinsame Modelldaten auf zwei Bahnen

Beim vergrößerten Vergleich mit zwei gleichen Team-Modellen hat bisher jede Bahn die Modelldatei geladen, die Prüfsumme geprüft, die Dreiecke dekodiert und die Gelenkgewichte samt Handkorrekturen erstellt. Die beiden parallelen Anfragen eines Replays bereiten dieses Modell nun gemeinsam vor. Farben, Visierauswahl, Gelenkbewegung, GL-Kontext und GPU-Upload bleiben unabhängig. Die gemeinsame Anfrage endet beim Abbruch der letzten Bahn. Ein Fehler oder eine verspätete Antwort blockiert keine neue Öffnung. Nach der Vorbereitung wird der Eintrag sofort entfernt. Für die spätere Zeichnung wird die Zahl der Indizes benötigt. Keine Speicherung von Benutzerdaten oder Laufspuren in der gemeinsamen Anfrage.

Die lokalen Tests prüfen beide echten RCB2-Dateien, einzelne und gemeinsame Abbrüche, ein vertauschtes Modell, getrennte Dialoge und erneutes Öffnen. Die zusätzliche Vorbereitung eines Satzes aus Quelldatei, dekodierten Indizes und Bindungsdaten entfällt. Diese Arrays umfassen bei Zak 4.304.558 Bytes und bei Zoe 5.190.257 Bytes. Das ist keine Messung des Gesamtspeichers, der Netzübertragung oder der GPU.

Zeitprobe unter Node 24.22.3 auf der Cloud-CPU mit den gebündelten Dateien im Arbeitsspeicher. Je fünf Aufwärmrunden und 21 abwechselnde Paarmessungen, jeweils zwei Aufrufe von `athleteSource` mit separaten Signalen und `teamBindings`. Einmal ohne und einmal mit gemeinsamer Map. Median vom Kopieren der Bytes bis zu den fertigen Bindungen für beide Figuren. Zak 28,68 auf 12,41 ms, Zoe 22,49 auf 11,38 ms. Keine Netzlaufzeit, Shaderkompilierung oder Zeichnung enthalten. Auf dem iPhone sind Zeit bis zum ersten Bild, Bildrate, Wärme und Kontextverluste weiterhin zu messen.

## V363 · Team-Runner ab Einstieg

![Zak und Zoe in Körper- und Porträtansicht](review/v363-team.webp)

Ohne verwendbaren gespeicherten Look erscheint Zak mit blauem Visier. Der Modellwechsel im Creator öffnet Zoe mit pinkem Visier. Die Akzentfarbe ist zuerst ausgewählt. Wer einen anderen Schnitt wählt, gelangt zum modularen Modell. Die originalen modularen Vorlagen und alle zwölf Felder der bestehenden Looks bleiben lesbar. Ein Trainerwechsel verändert das eigene Outfit nicht. Vorschauen legen keinen Datensatz an.

Home und Profil verwenden lokale, transparente Renderings derselben Geometrie, wenn der Team-Look exakt passt. Die Körperansicht hat 464 × 1000 Pixel, das Porträt 360 × 360 Pixel. Bei gespeicherten Outfits hat eine passende persönliche Aufnahme Vorrang. Individuelle Looks ohne passende Aufnahme behalten die Vektordarstellung. Die Abbildung hier zeigt die vier gerenderten Vorlagen, keine iPhone-Aufnahme.

Im vergrößerten 1v1-Replay trägt die zweite Figur den jeweils anderen Team-Look mit kontrastierendem Trikot. Das ist eine lokale Stellvertretung. Der geteilte Rennverlauf enthält kein Outfit. Der Ghost behält den eigenen Look. Kompakte Wiedergabe und Rückfall bei fehlendem WebGL bleiben leichtgewichtig. Die Übernahme ins Stadion und danach ins Intro wird getrennt geprüft.

## V364 · Stadion und kleine Replays

Die GPS-freie Rennvorschau zeichnet den gewählten Team-Runner und sein cyanfarbenes Abbild im WebGL2-Kontext des Stadions. Beide haben einen eigenen Fortschritt, eine eigene Pose und einen gemeinsamen Geometriepuffer. Für die Reflexion ab 1,5 m werden nur untere Dreiecke gezeichnet. Dieser Ausschnitt verändert weder die vollständige Figur noch den Puffer des geteilten Replays. Der Startwinkel hebt sich aus dem Tiefstart in die Verfolgung. Beim Umschalten der Kamera bleibt der Bewegungsstand erhalten. Die Vorschau erzeugt keine Messung.

Während des ersten Ladens bleibt das Ghost-Motiv sichtbar. Kommt das Modell nach 900 ms noch nicht an oder schlägt die Anfrage fehl, kann die bisherige Stadionfigur übernehmen. Bei reduzierter Bewegung bleibt die Vorschau ohne WebGL. Die fiktive City-Besetzung und andere Kleidungsschnitte behalten ihre eigene Darstellung.

Die kleinen Ergebnisansichten haben je zwei transparente Bildfolgen für Zak und Zoe in dunklem und hellem Teamtrikot. Jedes Bild stammt aus der Bewegung des 3D-Replays bei einem seitlichen Kamerawinkel von 1,28 rad. Pro Variante 12 × 8 Zellen zu 128 Pixeln, dreifach gerendert und als WebP verkleinert. Die ersten 16 Posen folgen 0,125-m-Schritten ab null, die nächsten 48 folgen 0,25-m-Schritten ab 2 m. Ab 14 m wird ein Zyklus von 32 Posen über 3,8 m verwendet, aufgenommen ab 21,6 m. Die Bildauswahl folgt dem Weg der jeweiligen Spur, auch beim Zurückspulen. Der Abstand stammt unverändert aus beiden Zeitreihen. Die Schritte bleiben eine Illustration. Keine neue Uhr und kein weiterer WebGL-Kontext.

Nur ein exakt passendes Outfit darf die Bildfolge verwenden. Sonst und bei Bildfehlern bleibt der Vektor-Runner sichtbar. Im großen Replay bleibt die vollständige 3D-Pose mit individuellen Farben und Visieren verfügbar.

## V369 · Haut und knappe Zieleinläufe

Auf den 390-Pixel-Aufnahmen mit Zak und Zoe lag dasselbe kontrastreiche Punktraster über beleuchteter Haut und Trikot. Der gemeinsame Shader für Creator und Stadion lässt es nun auf der Haut zum Licht hin auslaufen. Im Schatten beträgt der maximale Mischanteil der Druckfarbe auf der Haut 16 Prozent. Der bisherige Wert von 43 Prozent bleibt für den Stoff erhalten. Die Kontur, die Visiere und die Geometrie bleiben unverändert.

Ein synthetischer Zieleinlauf nach 7,501 und 7,504 Sekunden konnte auf der gemeinsamen Uhr wie ein Gleichstand bei 7,50 Sekunden aussehen. Für Ghost und 1v1 übernehmen die laufende Uhr und der eigene Zielsplitt die Anzeigepräzision der beiden Ergebniszeiten. Vor der Ziellinie steht bei einer aufgerundeten Distanz beispielsweise „<60 m“. Die Vorlesefassung lautet „unter 60 m“. Beide Blickrichtungen werden geprüft. Die zugrunde liegenden Zeitpunkte, die Rekonstruktion zwischen Messpunkten und die Wertung bleiben gleich. Die Nachkommastellen sind kein Nachweis der Messgenauigkeit auf dem iPhone.

## V371 · Gemeinsame Startpose und laufender Abstand

Das [V369-Bild](review/v369-ziel.webp) zeigte bei 9,14 Sekunden bereits den späteren Endabstand von 3,13 Sekunden. Die zweite Bahn stand zu diesem Zeitpunkt erst bei 45,5 von 60 Metern. Zwischen den beiden Ankünften bleibt jetzt der aktuelle Meterabstand sichtbar. Bei weniger als einem Zehntelmeter und bereits überquerter Ziellinie nennt die Uhr die erste Bahn im Ziel. Erst nach der letzten Ankunft wechselt sie auf die Zeitdifferenz. Beim Zurückspulen gilt wieder der gewählte Zeitpunkt.

Beide WebGL-Flächen melden ihre Bereitschaft getrennt an dieselbe Wiedergabeuhr. Die erste fertige Bahn kann die andere nicht vorzeitig freigeben. Die bisherige Wartezeit von höchstens 800 ms gilt einmal für den gemeinsamen Start. Bei ausbleibendem Modell oder Fehler startet die Illustration mit der Ersatzdarstellung ohne zusätzliche Vorlaufzeit. Ein späteres Laden setzt die Uhr nicht zurück. An den gespeicherten Zeiten und der Wertung ändert sich nichts.

Die Unit-Tests spielen beide Ladereihenfolgen, Fehler und Zeitüberschreitung durch. Die Chromium-Probe verzögert gezielt den zweiten Runner im 320-Pixel-Duell, pausiert bei null und prüft nach dem Laden den gemeinsamen Übergang in die Startposition. Der einmalige Wechsel bei laufender Uhr ist gesondert auf dem iPhone zu überprüfen.

Alle sechs Prüfungen bei `6d99a96ceee323dde65b1146b2da46b2b106ba86` bestanden. Im [Chromium-Vergleich](review/v371-ziel.webp) beim ersten Zieleinlauf zeigt V370 links schon die spätere Zeitdifferenz. Rechts weist V371 die aktuellen 14,3 m Abstand aus, wenn die hintere Bahn bei 45,7 m ist. Zwei getrennte synthetische Rennen mit abweichenden Zeiten, jeweils 320 × 568. [Browserlauf](https://github.com/Tokioace/Runnit/actions/runs/50077039626).

## V373 · Feste Ziellinie für beide Bahnen

Bei einem deutlichen Vorsprung wanderte der erste Runner nach seiner Zielzeit im Bild zurück, während die zweite Bahn aufholte. Die Kamera hielt beide Figuren bis zuletzt in der Bildmitte. Jetzt bleibt das Stadion ab dem ersten Zieleinlauf stehen. Ein kariertes Zielband steht auf beiden Bahnen an der Position des ersten Runners. Die zweite Figur legt den restlichen Weg im Verhältnis zur verbleibenden Strecke zurück.

Bei einem rückläufigen GPS-Wert hält die Illustration nach dem ersten Zieleinlauf kurz die weiteste erreichte Position. Meteranzeige, Fortschrittsbalken, Uhr, Rohwerte und Ergebnis bleiben unverändert. Ein Sprung zu einer anderen Zeit berechnet dieselbe Position wie die fortlaufende Wiedergabe. Die Tests umfassen beide Perspektiven, Ghost, 1v1, Gleichstand und zwei Millisekunden Abstand. Der geteilte 1v1-Vergleich bleibt in der isolierten Probe, bis Einwilligung, Datenbank, Bereinigung und Geräteverhalten nachgewiesen sind.

## V406

Die Teamfiguren behalten ihren eigenen gemeinsamen Modellsatz für Profil und Lauf. Bei den modularen Outfits waren Tights, Jogger, Cargo, Compression und Capri im 3D-Replay unterhalb der Hüfte identisch. Der bewegliche Schnitt unterscheidet nun alle acht Varianten. Die vorhandene dritte Texturebene enthält oberhalb des Schuhs bereits das untere Creator-Muster. Die Abbildung folgt der gestreckten Beinachse über das Knie. Es gibt keine zusätzliche Textur oder Übertragung pro Bild.

Bei fehlender Texturebene bleiben Schnitt und Grundfarbe erhalten. Die vereinfachte Vektorgrafik unterscheidet die acht Varianten bei Verlust des Grafikkontexts. Beide Stufen bleiben eigenständige Darstellungen. Insbesondere der modulare Körper ist weiter an das Laufskelett angepasst. Die Pose im Stand und die Geometrie im Sprint sind nicht deckungsgleich.

In der regulären 1v1-Warteansicht dasselbe gespeicherte Porträt wie im Ergebnis verwenden. Ohne passendes Bild die Arena mit Zielflagge zeigen. Der lokale Zwischenspeicher darf kein altes Outfit in eine neue Anprobe oder einen anderen Account übertragen.

## V408

Die Darstellung aus V406 enthielt trotz gleicher Kleidungswahl noch zwei abweichende Körper. Die modulare Wiederholung verwendet jetzt die vollständige Geometrie aus dem Creator mit demselben angepassten Kopf, denselben Texturen und demselben Materialshader. Die Bindung an die Sprintbewegung erfolgt über zusätzliche Gelenkgewichte. Die Handschuhe bewegen sich als Einheit. Die Teammodelle verwenden weiterhin ihre gemeinsamen Originaldaten. Es gibt im Replay keinen Wechsel auf die frühere Zeichnung.

[Prüfablauf für Creator und Replay](street-qa.md#v408). Die 1.008 lokal verglichenen Kombinationen umfassen beide Modelle, neun Oberteile, acht Hosen und sieben Schuhe. Das ist ein Geometrievergleich vor der Bewegung. Die Pose im Sprint und die Kamerawirkung erfordern gerenderte Ansichten.

## V410

Die zwölf Felder des gespeicherten Looks bleiben erhalten. Allein das Feld `model` wählt über `profileBody` die RCB2-Datei für Zak oder Zoe aus. `teamModel` erkennt nur die Originalausstattung für die Farbgebung. Auch mit Court Jersey und Speed Suit übernimmt der Creator dieselben Körperdaten wie Profil, Stadion, Ghost und Replay. Die zweite Bahn zeigt nur einen freigegebenen Rivalen oder eine neutrale Positionsmarke. Ein Grafikfehler darf keine andere Person zeigen.

Die Formänderungen für Gesicht, Haare, Körper und Extras entstehen im gemeinsamen Vertex-Shader. Die 9 Oberteile, 8 Hosen und 7 Paar Schuhe verwenden die vorhandenen Oberflächen. Weite Stoffteile und Kapuzen haben keine eigenständige Geometrie. Alte lokale Bilder ohne `rig: "rcb2"` werden übergangen. Vorschaubilder lassen sich aus den Einstellungen neu zeichnen, ohne das Konto oder dessen Werte zu überschreiben. Reine Bildfelder können bis zur nächsten Aufnahme leer bleiben.

## V416

Die Capri behält den dunklen Grund und die weiße Kniekante. Ein Seitenstreifen verwendet den gewählten Stoff. Bei weißen Details auf hellem Stoff bleibt die Mitte weiß, der dunkle Saum folgt der geglätteten Kante. Das gemeinsame Material gilt im Creator, im Profil, im Stadion und bei der Wiederholung.

Die zwölf gespeicherten Werte und das Modellformat bleiben gleich. Lokale Aufnahmen erhalten zusätzlich zur Körperkennung eine Materialversion. Ältere RCB2-Ansichten der Capri bleiben für Kopf und Porträt verwendbar. Bei Weiß auf hellem Stoff die Aufnahme neu zeichnen. Die Korrektur berührt weder die Slot-Auswahl noch das Konto. Der Browsertest wechselt ausschließlich den Stoff einer Capri und vergleicht den gerenderten Ausschnitt zwischen Trikot und Schuhen.

## V420

Im 60-m-Replay werden beide RCB2-Körper mit den gespeicherten Merkmalen verglichen. Separat fanden sich noch Bilder des früheren Körpers im Gastpodium, in sieben fiktiven City-Porträts und im Offline-Export für die Designprüfung. Die Gastansicht rendert Luca über die Profilkomponente. Die sieben Porträts aus `cityLooks` wurden mit Mesa GLES, denselben Körperdateien, Shadern und der Kopfkamera bei 640 × 640 gerendert und als transparente WebP-Dateien bei 320 × 320 geprüft. Fiktive Gegner bleiben ihren eigenen Looks zugeordnet.

Für die Galerie verwendet `node scripts/street-studio-gallery.mjs --check-bundle` die gleichen Vite-Importe für Shader und Bindungsdaten wie die App. Ohne Browser nur den Modulgraphen prüfen. Für die vollständige Ausgabe in einer separaten Arbeitskopie mit Chromium `--heads --replay-sheet <freie PNG-Datei>` verwenden. Der Export schreibt die Prüfbilder nach `public/street/kit` dieser Kopie. Beide Körper bei allen Frisuren, Gesichtsausschnitten, Kleidung und Accessoires kontrollieren. Der separate historische GLB-Export ist kein Nachweis für das Laufzeitmodell.

Die reguläre App und die Webdemo müssen die aktiven Creator- und Replay-Module enthalten. Alte Programme für Sprinter und die früheren Profilkörper dürfen auch in nachgeladenen Ansichten und Workern keinen ausführbaren Code beisteuern. Das ersetzt keine Sichtprüfung des gerenderten Ergebnisses.

## V421

Die Vite-Ausgaben für die reguläre App und den isolierten Webtest lassen 88 ungenutzte Katalogbilder und zwei frühere Kopfmodelle in den Quellen. Zusammen sind das 1.444.578 Byte vor Kompression. Die alten Dateien bleiben für die Offline-Geometrieprüfungen und Exporte verfügbar. Beide aktiven Comic-Modelle, die vier exakt passenden kompakten Replay-Serien und die sieben City-Porträts bleiben im Paket.

Beim lokalen Vergleich stimmten 148 statische Dateien der regulären App und 147 der Webdemo bytegenau mit den Quellen überein. In der Demo entfällt weiterhin die native Tonspur `system-rock.mp3`. Die Prüfung für Capacitor filtert nur die Quellliste. Eine alte Datei, die erneut im ausgelieferten Ordner landet, muss die Prüfung fehlschlagen lassen. Ein fehlendes City-Porträt muss selbst dann auffallen, wenn es sowohl in der Quelle als auch im Build fehlt. Diese Größen betreffen die Webdateien vor dem Signieren.
