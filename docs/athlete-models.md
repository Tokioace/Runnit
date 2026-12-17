# Anatomiestudie für Zak und Zoe

## V317 · Paketumfang und Handhaltung

Die historischen Komplettmodelle liegen unter `scripts/athletes/fixtures`. Die Tests für den bisherigen Creator und die Extraktion der Köpfe verwenden weiterhin dieselben Dateien. In `public/street/athletes` bleiben ausschließlich die beiden neuen Comicmodelle und die beiden separaten Kopfdateien. In den lokalen Builds von V316 und V317 wurden alle Dateinamen und SHA-256-Werte verglichen. In beiden Ausgaben entfielen nur die zwei früheren Körper mit zusammen 2.063.492 Byte. Die verbleibenden 374 Dateien der iOS-Webvorbereitung und 324 Dateien des Street-Builds waren jeweils bytegleich.

Der Geometrietest prüft beide Seiten der festen Haltung. Er vergleicht die Dreiecke im äußeren Handbereich mit den seitlichen Flächen der Shorts. Überlappen sich die um zwei Modellmillimeter erweiterten Begrenzungen, muss eine trennende Ebene mit entsprechendem Abstand existieren. In einer lokalen Fehlerprobe mit um 30 Modellmillimeter nach außen verschobenen Shorts meldete der Test bei Zoe einen Kontaktbereich. Die Probe ändert die ausgelieferten Daten nicht. Eine Prüfung von Laufposen steht separat aus.

## V316 · Sportbrillen und Silhouetten

[Original, Sprint und Alpine](review/v316-Visors.webp) sowie [V315 und V316 aus gleicher Perspektive](review/v316-Body.webp). Lokale Renderings mit Mesa. Die erste Spalte der Körperstudie zeigt V315. Die Ansichten daneben zeigen V316. Grundlage bleiben ausschließlich die neuen Körper von Blender Studio. Zum Vergleich dienen die Illustrationen `zak-welcome.webp`, `zoe-welcome.webp` und `face-off.webp`.

- In **Meine Looks → Athleten in 3D** zwischen drei gewölbten Gläsern umschalten. Original hat eine dunkle, schmale Fassung. Sprint verläuft außen höher und hat eine helle Oberkante. Alpine hat die größte Glasfläche und einen stärkeren Rahmen. Die Brillen haben eine Nasenauflage und hinter dem Ohr abfallende Bügel. Die Spiegelung ist stilisiert und reagiert auf die Drehung.
- Die Positionen für Augen, Steg und Ohren sind je Figur auf das Modell abgestimmt. Das letzte Byte des RCB2-Punkts wählt das Design. Alle drei Varianten sind lokal in derselben Datei. Die Auswahl verändert den gespeicherten Look nicht. Beim Abnehmen der Brille entfallen alle drei Varianten aus dem Zeichenbereich.
- Zak hat kräftigere Oberarme, ausgeprägtere Schultern und einen V-förmigen Oberkörper. Bei Zoe sind Taille, Hüften und Beine stärker ausgeformt. [Feinkorrektur innerhalb von V316](review/v316-zoe.webp) mit vorherigem Entwurf oben und aktueller Fassung unten. Die Finger enden am 3D-Modell rund 35 mm höher. Die Unterarme hängen näher am Körper. Die Schulterkappen sind etwas runder, die Beine und die Gesäßpartie gegenüber dem Zwischenstand etwas schlanker. Gesicht, Visier und Brustform blieben bei dieser Korrektur gleich. Körper und Kleidung folgen denselben Verformungen. Die Übergänge an Ellbogen und Handgelenken werden geglättet. Die Figuren stehen weiterhin in einer festen Haltung.
- Die Tests prüfen unter anderem die getrennten Glasflächen, den Abstand am Nasensteg im Modell, die beidseitigen Bügel und die Sichtbarkeit beim Drehen. Das belegt keine Passform einer realen Sportbrille und keine Leistung auf iPhones.

## V315 · Neue Körper für die Galerie

Im Creator **Meine Looks → Athleten in 3D** öffnen. [Lokale Ansichten](review/v315-athletes.webp) aus Mesa mit den WebGL-Shadern, engerer Porträtkamera und neutralem Hintergrund. Finger, Schulterstellung, Sportset, Schuhe, Frisuren, Gesichtszüge und Visier wurden für diese Körper ausgearbeitet. Die Galerie verwendet zwei feste, bekleidete Modelle. Sie ändert keine gespeicherten Looks. Für frei kombinierbare Körper und das Replay steht der Austausch noch aus. Die alten Modellquellen darunter sind historisch dokumentiert.

Quelle der Körper ist [Blender Studio Human Base Meshes 1.4.1](https://download.blender.org/demo/asset-bundles/human-base-meshes/) von Dan Ulrich und weiteren Mitwirkenden, CC0 1.0, Body Male und Body Female jeweils Realistic. Die verwendeten GLB-Exporte und [Quellennachweis](https://github.com/GilHyeonSoo/HealthAPP/blob/09b0e4af53d3e9436be5e37d9aefa3c5e882b272/assets/models/BLENDER_HUMAN_BASE_MESHES_LICENSE.md) liegen bei GilHyeonSoo/HealthAPP im selben Ordner. Nur die beiden Exporte verwenden, keinen fremden Programmcode. Die App liefert ausschließlich die verarbeiteten Modelle.

Zum Nachbau die beiden Dateien aus diesem Stand extern als male.glb und female.glb ablegen. Mit Python und NumPy 2.3.5 im Repository ausführen.

```sh
python3 -B scripts/comic-athletes/make.py INPUT NEW_OUTPUT
```

Der Import vergleicht zuerst die Git-Blob-IDs. Beide erzeugten RCB2-Dateien wurden byteweise mit den gelieferten Dateien verglichen. 14 Byte pro Punkt, 32-Bit-Indizes aus vorzeichenbehafteten Differenzen, separates Visier am Anfang. Die Laufzeit prüft Größen, Prüfsummen, Indexgrenzen und die Zuordnung zur Figur. Der Kameratest deckt auch die Kopfoberkante bei vollständiger Drehung ab.

## Früherer Stand bis V314

[Vergleich vorher und nachher](review/v304-anatomy.webp) und [Porträts ohne Visier](review/v303-faces.webp). Lokale Aufnahmen des WebGL-Modells über Mesa mit neutralem Hintergrund. Die frühere Figur trägt einen Hoodie, die neue ein anliegendes Laufset. Kleidung und Haltung sind deshalb kein kontrollierter Vergleich. Für beide wurde dieselbe Kameraperspektive genutzt.

## In der App

Im regulären Creator **Meine Looks → Athleten in 3D** öffnen. Modell und Ausschnitt wählen, Visier ein- oder ausblenden und horizontal ziehen. Bei Tastaturfokus bewegen die Pfeiltasten die Kamera. Pos1 führt nach vorn. Die Ansicht liest nur öffentliche, lokal paketierte Dateien. Sie verändert weder persönliche Körperdaten noch den aktiven Look, die Galerieplätze oder das Kontobild.

Die Studie prüft, ob die Körper in der vorhandenen Grafiktechnik glaubwürdiger wirken. Zak und Zoe bestehen aus zwei festen, bekleideten Oberflächen. Die Gliedmaßen wurden über die Gelenke des Ausgangsmodells in eine neutrale Haltung gebracht. Die neue Oberfläche hat noch keine Laufanimation und keine frei kombinierbaren Kleidungsschichten. Das vergrößerte Replay und der Creator verwenden modulare Körper mit dem jeweiligen Kopf der Studie. Augen, Lider und Zähne beziehen sichtbare Details aus der Gesichtsprojektion. Haare und Brillen bleiben stilisiert. Kein gescannter Athlet und keine Unreal-Laufzeit.

## Quellen und Nutzungsrechte

Grundlage sind die Dateien des [MakeHuman-Projekts](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data) aus dem Verzeichnis `makehuman/data`. Jede der folgenden sieben Dateien enthält die ausdrückliche [CC0-Freigabe](https://creativecommons.org/publicdomain/zero/1.0/) vom September 2020. Genannt sind Data Collection AB, Joel Palmius, Jonas Hauquier und für die Formdaten ursprünglich Manuel Bastioni. Aus dem Projekt wurden ausschließlich die angegebenen Geometrie- und Formdaten verarbeitet. Die App enthält keinen MakeHuman-Programmcode. Die Bezeichnungen in der Tabelle sind die ursprünglichen Dateinamen.

| Datei | Git-Blob |
| --- | --- |
| 3dobjs/base.obj | d26635e9326e3cca30778fd7b9c00062b03cce09 |
| targets/macrodetails/african-female-young.target | a7d2b130667cc81ecd1ca0598da9be27bec1864a |
| targets/macrodetails/african-male-young.target | dd5743e48700267d76596f575bf17b4b5cc3b3e0 |
| targets/macrodetails/caucasian-female-young.target | 9d1f0cbeedc9a6a51abe33f1ebb5fa7c5a7edbf1 |
| targets/macrodetails/caucasian-male-young.target | c3b82f92c5ced85599199cd184b0faf3b3fc6881 |
| targets/macrodetails/universal-female-young-maxmuscle-averageweight.target | 91ca14d335389e4e4a964132fc6580ada688cb64 |
| targets/macrodetails/universal-male-young-maxmuscle-averageweight.target | b7c039c7f463fe1f1721b9ab269c7248d9c4f2f7 |

Die beiden Basisformen pro Modell wurden mit Gewichten 0,27/0,73 für Zak bzw. 0,61/0,39 für Zoe in der Reihenfolge der Tabelle gemischt. Dazu kommt der jeweilige Muskelanteil von 0,78 bzw. 0,68. Die Skalierung auf 180 und 170 cm vor Schuhen und Haaren ist eine gestalterische Annahme. Die Markierungen an Augen, Nase und Mund dienen der Projektion der vorhandenen RUNNIT-Texturen aus dem Studio. Zöpfe, Undercut, Schmuck, Visier und Schuhe basieren auf den vorhandenen Creator-Teilen. Die Laufsets folgen der angepassten Kleidungsoberfläche `helper-tights` mit neu geschnittenen Kanten. Verdeckte Körperflächen sind aus dem Paket entfernt.

## Daten und Prüfung

Pro Modell eine Vergleichsdatei in `scripts/athletes/fixtures` außerhalb des App-Pakets. RNH1 hat einen 16-Byte-Kopf mit ASCII-Kennung und drei vorzeichenlosen 32-Bit-Werten in Little Endian für Punktzahl, Indexzahl und die Länge des vorderen Visierbereichs. Je Punkt folgen zwölf vorzeichenbehaftete 16-Bit-Werte, abschließend 16-Bit-Indizes ohne Vorzeichen. Die Entpackung in `athleteModel.ts` erhält die Studio-Reihenfolge. Material 12 enthält die Koordinaten des Stoffs vor der Gelenktransformation. Material 13 enthält die Kennung der Figur und die Deckkraft der Gesichtsprojektion. Der Creator nutzt Material 13 auch für den beweglichen Kopf.

| Modell | Punkte | Dreiecke | Bytes |
| --- | ---: | ---: | ---: |
| Zak | 28.619 | 48.556 | 978.208 |
| Zoe | 31.647 | 54.290 | 1.085.284 |

`node tests/athleteModel.test.mjs` prüft u. a. beschädigte Dateien, Dreiecke, Visierbereich und 48 Winkel in beiden Ausschnitten und zwei Bildschirmformaten. Die separate Browserprüfung wechselt die Modelle, entfernt das Visier im Porträt, prüft Bedienelemente, unterbricht den Galerie-Kontext und vergleicht die gespeicherten Daten. Sichtprüfung und iPhone-Prüfung bleiben eigenständige Schritte.

## Reproduktion ab V304

Das [Offline-Werkzeug](../scripts/athletes/README.md) baut beide bekleideten Oberflächen aus den angegebenen Ausgangsdateien und den vorhandenen Studio-Teilen. Die sieben Eingaben werden vorab anhand ihrer SHA-256-Werte geprüft. Für eine unveränderte Wiederholung die zur jeweiligen Revision gehörenden Studio-Teile verwenden.

[Seitennähte vor und nach der Korrektur](review/v304-shorts.webp). Der Ärmelschnitt wirkte zuvor auf die seitlich breitesten Stellen der Shorts. Die begrenzenden Kanten an den Beinen müssen jetzt genau zwei geschlossene Ringe im Stoffkoordinatensystem bilden. Die Positionsprüfung erfolgt vor der Anpassung an die jeweilige Körpergröße.

## Bearbeitbare Figuren ab V305

`node scripts/athletes/heads.mjs /tmp/runnit-heads` erzeugt aus den beiden paketierten RNH1-Dateien zwei RHF1-Dateien. Ein leeres Zielverzeichnis verwenden. Die Indexliste enthält ausschließlich vollständige Dreiecke der Haut ab 148 cm bei Zak und 138 cm bei Zoe. Die ursprünglichen Punktdaten bleiben bitgenau erhalten. Die Visierlänge ist null. Zak benötigt 165.916 Byte, Zoe 167.116 Byte. Neue Modelle erfordern passende Revisionswerte in `athleteModel.ts` und eine erneute Sichtprüfung.

Beim Betreten des Creators laden beide lokalen Kopfausschnitte parallel zu den Porträttexturen. Die großen Ganzkörperdateien bleiben der separaten Ansicht vorbehalten. Bei falscher Revision, fehlerhaftem Abruf oder Zeitüberschreitung nach 1,8 Sekunden bleibt der bisherige Kopf für das betroffene Modell aktiv. Bei fehlenden Porträts oder gescheitertem Shader-Link ist der bisherige Renderer für beide verfügbar. Beim Schließen und bei Kontextverlust werden laufende Abrufe abgebrochen.


## Galerie und Creator

Die Galerie verwendet dieselben Vorlagen für Frisuren, Schmuck und Visier wie der Creator. Für die kompakte Datei haben die Strähnen weniger Punkte im Querschnitt. Die Kreuzungen der langen Zöpfe bleiben erhalten. Das Körpermodell behält seine durchgehende Halsoberfläche. Die Haut im RNH1 bleibt neutral, damit die entnommenen RHF1-Köpfe weiter bitgenau passen. Beim Öffnen berechnet die Galerie einmalig die Kieferform und den Gesichtsausdruck mit derselben Funktion wie der Creator. Dafür ist kein weiterer Modellabruf nötig.

`node tests/streetStudioGeometry.test.mjs` vergleicht die Mundpunkte von Galerie und Replay im lokalen Koordinatensystem, die Anzahl der Haarpunkte sowie unveränderte Körper- und Kleidungsdaten.

## V309 · Ausdruck und Ausfallsicherheit

[Direkter Modellvergleich](review/v309-portrait.webp) mit identischer Kamera vor und nach der Änderung. Oben V308, unten V309. Links je Figur die Vorderansicht ohne Visier, rechts eine Drehung mit Visier. Lokale Mesa-Ausgabe der echten Geometrie und Shader mit vereinfachtem Stoffatlas. Zum Vergleich die [Creator-Aufnahmen aus Chromium](review/v308-app.webp) in V304 und V308 sowie die [Galerie in Chromium](review/v308-app-gallery.webp) in V307 und V308.

Die beiden lächelnden Schnitte bekommen eine schmalere Kieferkontur und leicht unterschiedliche Mundwinkel. Bei Zak ist die innere Braue weiter vom Auge entfernt. Das Seitenprofil behält den Übergang zwischen Nase, Lippen und Kinn. Der Hals im bearbeitbaren Creator verjüngt sich unter den Ohren. Die neutrale Grundgeometrie, die UV-Punkte und die Auswahl eines gespeicherten Looks bleiben erhalten.

Im ungedrehten Kopf aus `tailor(look,'face','sprint',head)` misst der Abstand zwischen den Oberflächenpunkten bei (92,222) und (228,222) im 320er Porträt entlang der X-Achse bei Zak jetzt 6,34 statt 6,07 Modellzentimeter, bei Zoe 5,90 statt 5,54. Die Höhenunterschiede zwischen diesen Punkten betragen jetzt 2,13 bzw. 1,59 Modellmillimeter, vorher jeweils null. Das sind Modellmaße für die Regression, keine Vermessung realer Personen oder Abnahme der Ähnlichkeit. Das Lächeln ist statisch. Zähne und Lippenfarbe stammen aus der Textur.

Jede Figur lädt ihre Porträtdatei separat. Der Creator kann bei einem Ausfall die andere Figur vollständig darstellen. Für die aktuelle Sitzung stimmen Kopfgeometrie, Textur und Blinzeln überein, selbst wenn später ein weiterer Ladevorgang gelingt. Galerie und vergrößertes Replay benötigen nur die ausgewählte Datei. Der Katalogexport und der glTF-Export setzen weiterhin beide Dateien voraus. Nach Änderung des Körperbaus erhält auch die Miniatur des Kopfes die passende Halsbreite. Die Grenze von 40 zwischengespeicherten Miniaturen bleibt bestehen.

## V312 · Körperproportionen

[Hoodie](review/v312-hoodie.webp) und [Laufset](review/v312-race.webp). Je Paar links V311, rechts V312. Lokale Mesa-Renderings der editierbaren Modelle mit gleicher Kamera, gleichem Licht und gleicher Pose, vereinfachtem Stoffatlas und neutralem Hintergrund. Die Galerie liefert die Vergleichsgeometrie. Sie wurde für diese Änderung ebenso wenig verändert wie die Bewegungsdaten der Rennen.

### Gelenke und Silhouette

Der Creator passt die Länge der Oberarme, die Höhe der Handgelenke und die Form von Rumpf und Becken an beide Ausgangsmodelle an. Die Knie sitzen höher. Der Wadenmuskel geht in eine verjüngte Achillessehne über. Die Strümpfe der kurzen Hosen schließen innerhalb der Wade ab. An der Seite des Hosenbunds ist die Tiefenänderung gleichmäßiger verteilt. Die Kleidung bleibt anpassbar.

| Vergleich bei gleicher Körperhöhe | Zak V311 | Zak V312 | Vorlage Zak | Zoe V311 | Zoe V312 | Vorlage Zoe |
|---|---:|---:|---:|---:|---:|---:|
| Schultermitte bis Ellenbogen | 31,15 | 26,69 | 26,18 | 31,15 | 26,62 | 26,27 |
| Ellenbogen bis Handgelenk | 27,94 | 27,36 | 27,61 | 28,33 | 24,21 | 23,86 |
| Abstand der Schultergelenke | 40,74 | 39,17 | 38,75 | 35,87 | 35,02 | 34,80 |
| Höhe des Knies | 48,34 | 53,08 | 53,08 | 47,82 | 50,51 | 50,53 |

Alle Werte sind gerundete Modellzentimeter, auf 180 cm barfuß normiert. Das sind Vergleichspunkte zweier synthetischer Körper, keine allgemeinen Idealmaße oder Messungen echter Sportler. Die Vorlage stammt aus den geprüften MakeHuman-Dateien. Der Körper in der App hat keine getrackten anatomischen Gelenke. Für das Laufset verwendet der Test die Mittellinie des entspannten Arms bei 143, 117 und 92 sowie die Beinachse bei 49 vor der Anpassung. Gemittelt wird über beide Arme. Der Maßstab ergibt sich aus dem höchsten Schädelpunkt ohne Haare und dem Fußbett der gewählten Schuhe. Die Zielkoordinaten stammen aus den Gelenkmarken von `source.load` nach den Rotationen aus `arms.py` und `legs.stance`. Der freie Unterarm von Zoe bleibt im Modell etwa 0,35 Modellzentimeter länger als in der Vorlage.

### Nachprüfung

`node tests/streetStudioGeometry.test.mjs` prüft die Bezugspunkte und den Übergang am Ellenbogen. `node scripts/athletes/sections.mjs` vergleicht zusätzlich die bekleideten Oberflächen der Standardfigur mit 30 Querschnitten am Arm und 42 am Bein. Für diese zweite Prüfung bleibt die feste Studioskala aus V307 erhalten. Die mittlere absolute Differenz von Breite und Tiefe am Arm sinkt bei Zak von 0,823 auf 0,372 und bei Zoe von 0,508 auf 0,413 Modellzentimeter. Am Bein sinkt sie von 0,523 auf 0,151 und von 0,424 auf 0,204. Abweichungen enthalten auch den Stoff und den Handschuh. Die beweglichen Replay-Körper und die Hautmaterialien sind weiterhin separat zu prüfen. Aus den Zahlen ergibt sich keine Fotorealismus-Abnahme.

## V313 · Schulter und freier Unterarm

[Gesamte Figur ab V311](review/v313-body.webp) · [Schulter im Vergleich zu V312](review/v313-shoulder.webp). Die Ansichten verwenden dieselbe Kamera und dieselbe Beleuchtung bei ruhender Figur. Der lokale Modellvergleich verwendet die Studio-Geometrie und Shader mit vereinfachter Nachbildung des Stoffatlas. Für die tatsächliche Oberfläche in der App zusätzlich die Chromium-Bilder heranziehen.

Im Singlet und Court Jersey folgt die Oberseite des Deltamuskels einem gerundeten Bogen. Die oberen zwei Modellzentimeter enthalten vier Querschnitte pro Schulter. Die Tiefe des frei hängenden Arms rechts im Bild war unterhalb des Ellenbogens gegenüber dem anderen Arm stark versetzt. Der neue Verlauf gilt beim freien Arm auch unter den Ärmeln. Der aufgestützte Arm und die Begrüßungsgeste behalten ihre eigenen Bewegungsachsen.

- Der Geometrietest schneidet beide Unterarme bei 103 bis 108 im lokalen Koordinatensystem. Die größte Tiefendifferenz der Querschnittsmitten sinkt für Zak von 4,60 auf 0,50, für Zoe von 5,41 auf 0,61 Modellzentimeter. Der Test umfasst beide ärmellosen Oberteile und alle drei Körperformen. Das ist der Unterschied zwischen den Armen derselben Figur.
- Im Vergleich mit den Ausgangskörpern bei 180 cm liegen die mittleren Längen für Oberarm und Unterarm nun bei 26,75 und 27,21 für Zak sowie 26,55 und 23,92 für Zoe. Der Vergleich der Querschnittsgrößen des linken Bildarms mit der Vorlage in `node scripts/athletes/sections.mjs` verschlechtert sich geringfügig auf 0,386 und 0,424. Die Beine bleiben unverändert.
- In einer separaten lokalen Geometrieprüfung blieben Hand und Hose rechts im Bild im Höhenbereich 55 bis 108 für die gesamte Ruhebewegung getrennt. Untersucht wurden zwei Modelle, zwei ärmellose Oberteile, drei Körperformen und acht Hosen. Andere Bewegungen und Schnitte müssen gesondert geprüft werden.
- Die Browserprüfung probiert das Singlet im regulären Creator an, öffnet die Nahaufnahme und macht die Auswahl rückgängig. Sie behält die bisherigen Prüfungen des gespeicherten Looks bei. Die Bilder heißen `coach-{Zak,Zoe}-{singlet,shoulders}.png`.

Die Lichtreflexe auf Schulter und Ellenbogen, die Handschuhe und die Hosenfalten bleiben sichtbar stilisiert. Diese Arbeit betrifft die anpassbaren Körper im Creator. Die fest gebackenen Laufmodelle im Replay haben eigene Oberflächen.
