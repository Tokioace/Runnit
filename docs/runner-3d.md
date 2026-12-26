# RUNNIT · Runner-Grafik für iOS und Unreal Engine 5

## V313 · Laufset aus dem Creator

`node scripts/ue5/export.mjs /tmp/runnit-v313 --coaches --studio-head` erzeugt im leeren Zielordner sechs statische Modelle und vier animierte Replays. Die zwei neuen Dateien `SM_Runnit_Zak_Singlet.glb` und `SM_Runnit_Zoe_Singlet.glb` zeigen die editierbaren Figuren in neutraler Haltung mit eigenem Stoffatlas. Im Browser-Artefakt die zugehörigen Aufnahmen `coach-*-singlet.png` und `coach-*-shoulders.png` vergleichen. Die Exporte werden außerhalb des App-Pakets erzeugt.

## V307 · Anatomie im externen Vergleich

`node scripts/ue5/export.mjs /tmp/runnit-v307 --coaches --studio-head` verwendet die beiden [Kopfausschnitte des Creators](athlete-models.md#bearbeitbare-figuren-ab-v305) für alle acht statischen und animierten Modelle. Das umfasst die neuen Strähnen, die Zöpfe und die angepasste Mimik. Ohne `--studio-head` bleibt der bisherige Vergleich mit der kompakten Wiedergabe verfügbar.

Die Übergänge von den Porträts zur gewählten Hautfarbe werden im 320 × 320 Pixel großen Gesichtsfeld der bestehenden Textur berechnet. Vollständig unbemalte Dreiecke auf dem Hinterkopf verwenden den einfarbigen Rand. Dadurch bleiben die ursprünglichen Materialnamen, die einzelne UV-Ebene, die linearen Vertexfarben und die bestehende Skelettanimation erhalten. Bei überlappenden Projektionen erhält die stärkste Deckkraft Vorrang. Das ist eine Annäherung an den WebGL-Shader. Blinzeln, Reflexe und weiche Haarbewegung an den Spitzen müssen im Zielrenderer gesondert geprüft werden.

Die Node-Prüfungen vergleichen die Porträtkoordinaten von Creator und Replay sowie die Gelenkzuordnung beider Figuren. Der GLB-Strukturtest verwendet einen PNG-Prüfkopf. Einlesen der fertigen Browserdateien in Blender, Prüfung im Unreal Editor und Messungen auf iPhones sind gesonderte Schritte. Die iOS-App enthält keine Unreal-Laufzeit.

Zur Kontrolle der tatsächlich eingebetteten Textur verwendet der statische Importtest die von Blender gelesenen Augenbereiche. Die Höhenprüfung umfasst Frisur und Schuhe. Die vier animierten Modelle müssen die getrennten Fußkontakte, eine gemeinsame Flugphase und einen geschlossenen Zyklus über 31 Stützstellen bestehen.

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python scripts/ue5/check-creator.py -- /tmp/runnit-v307/SM_Runnit_*.glb
blender --background --factory-startup --python-exit-code 1 \
  --python scripts/ue5/check-replay.py -- /tmp/runnit-v307/SK_Runnit_*.glb
```

Der [Browserlauf von V307](https://github.com/Tokioace/Runnit/actions/runs/49932768599) lieferte vier statische und vier animierte GLBs. Nach Prüfung der SHA-256-Prüfsumme des Archivs bestanden alle acht den jeweiligen Importtest in Blender 4.3.2. Die beiden Begrüßungsmodelle zählen 52.555 bzw. 55.380 Punkte. Der Sprint von Zak zählt 21.040 Punkte und 96 Knochen, der von Zoe 22.037 Punkte und 106 Knochen. Alle vier Laufmodelle schlossen den Zyklus bei 31 geprüften Posen innerhalb der Toleranz von 0,1 mm. Das belegt den Datentransfer, keine sportliche Messgenauigkeit.

## Stand V302

`node scripts/ue5/export.mjs /tmp/runnit-8 --coaches --studio-head` erzeugt zusätzlich zu den bisherigen sechs Dateien die beweglichen `SK_Runnit_Zak_Sprint.glb` und `SK_Runnit_Zoe_Sprint.glb`. Beide verwenden die Studio-Köpfe der großen Wiedergabe mit ursprünglichen Porträtkoordinaten. Die vier Standarddateien bleiben kompakt. Die Browserprüfung fordert beide neuen Dateien an. Es sind externe Prüfmodelle.

Zoes Zopfgelenk ist animiert. Die zusätzliche seitliche Bewegung der Spitzen um bis zu 4,5 cm im WebGL-Shader fehlt in glTF. Die Echtzeitreflexionen und die grafischen Details auf der Shorts sind ebenfalls nicht direkt übertragbar. Der Import in Unreal ist offen.

## Stand V292

Zwei statische Referenzmodelle aus dem Creator und zwei animierte Modelle aus dem Replay lassen sich als glTF 2.0 mit eingebetteter Textur erzeugen. Das dient dem Vergleich von Silhouette, Proportionen, Materialien und Licht. Die App rendert weiterhin in WebGL 2 und SVG. Es gibt bisher keinen geprüften UE5-Import, kein Unreal-Projekt und keinen UE5-Build für iOS.

### Referenzdateien erzeugen

Optional erzeugt `node scripts/ue5/export.mjs /tmp/runnit-welcome --coaches` in einem frischen Ausgabeordner zusätzlich die beiden statischen Modelle `SM_Runnit_Zak_Welcome.glb` und `SM_Runnit_Zoe_Welcome.glb`. Der Browserlauf legt sie im Artefakt `street-studio-review` ab. Die App lädt diese Vergleichsdateien nicht.

Vom Projektstamm mit Node 24, Playwright und Chromium ausführen. `STREET_QA_PLAYWRIGHT` und `STREET_QA_BROWSER` können auf die lokalen Installationen zeigen. Ein frisches Verzeichnis außerhalb des App-Pakets verwenden.

```sh
node scripts/ue5/export.mjs /tmp/runnit-creator-glb
```

Der Export ruft das originale Schnittmuster und die vier 512-Pixel-Kacheln der Creator-Bemalung auf. Chromium lädt ausschließlich die beiden lokalen Module und die zwei lokalen Gesichtstexturen. Keine Anmeldung, keine gespeicherten Nutzerlooks, kein Abruf von Assets und kein zusätzlicher Download in der App. Alle vier GLB-Dateien enthalten je eine 1024 × 1024 PNG, eine UV-Ebene und lineare Vertexfarben. Untexturierte Flächen verwenden die Vertexfarbe. Glanz und Rauheit sind Annäherungen. Die Lichtberechnung des WebGL-Shaders ist nicht in der Datei enthalten.

Die Browserprüfung exportiert die Modelle unter `street-studio-review/models`. Der [V291-Lauf](https://github.com/Tokioace/Runnit/actions/runs/49905511825) lieferte die vier GLBs. Nach Prüfung der Archiv-Prüfsumme wurden alle vier in Blender 4.3.2 importiert. Beide animierten Modelle bestanden die Prüfung der 31 Posen und des Schleifenschlusses mit 64 Knochen. Das Blinzeln aus V292 ist ein visueller Effekt des Creator-Shaders und keine Animation im GLB.

| Modell | Vertices | Dreiecke | Materialgruppen | Höhe beim Blender-Import |
| --- | ---: | ---: | ---: | ---: |
| SM_Runnit_Track | 53.827 | 92.866 | 11 | 1,832 m |
| SM_Runnit_Split | 53.866 | 93.256 | 10 | 1,869 m |

Beide Geometrien wurden mit Blender 4.3.2 im Hintergrund eingelesen. Die Werte beschreiben die Ausgangsmodelle einschließlich Haaren und Schuhen. Die statischen Modelle haben keine Animation, kein Skelett, keine LOD-Stufen und keinen Studio-Boden. Die Materialgruppen sind für die Inspektion getrennt. Anzahl der Draw Calls, Auflösung und Materialkosten vor Einsatz auf Mobilgeräten mit echten Bildern prüfen.

## Animierte Replay-Modelle

Die beiden Dateien mit Präfix `SK_` verwenden die Geometrie des vergrößerten Replays. Sie haben andere Proportionen und geringere Detaildichte als die statischen Dateien mit Präfix `SM_`. Y zeigt nach oben, die Laufrichtung ist hier +X. Pro Einheit der Replay-Geometrie werden 0,005 m angesetzt. Gesicht und Trikot nutzen die entsprechenden Kacheln aus dem Creator. Ihre Projektion und die Materialreflexe sind Annäherungen.

`SprintCycle` enthält genau einen Zyklus auf der Stelle. Die 31 Stützstellen stammen aus der gemeinsamen Funktion `replayPose` für einen synthetischen Abschnitt von 19 bis 22,8 m, abgetastet über 0,5 s. Diese Zeit dient ausschließlich dem Modellvergleich. Der Export liest weder ein Konto noch eine Laufaufzeichnung. Eine gemeinsame Wurzel trägt 13 bewegte Gelenke und 50 Hilfsknochen. Die Hilfsknochen bilden die unterschiedlichen Biegewinkel der Knie im Shader nach. Jeder Punkt folgt einem Knochen mit vollem Gewicht. Diese Anordnung dient der Kontrolle des bestehenden Bewegungsmodells. Ein auf andere Figuren übertragbares anatomisches Skelett für den Creator steht noch aus.

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python scripts/ue5/check-replay.py -- /tmp/runnit-creator-glb/SK_Runnit_*.glb
```

V299 aus dem Browserlauf 49918958395 in Blender 4.3.2. Alle vier statischen Dateien enthielten UVs und endliche Koordinaten. Die kompakten Replay-Modelle bestanden 31 Posen mit 96 Knochen und 5.628 Punkten bei Track sowie 106 Knochen und 9.658 Punkten bei Split. V300 überträgt zusätzlich die Finger- und Ärmelverschattung auf den statischen Export. Die Prüfung im UE5-Editor und auf dem Gerät bleibt offen.

Im früheren Vergleich importierte Blender 4.3.2 4.579 Punkte für Track und 7.303 für Split. An allen 31 Stützstellen wurden die verformten Punkte im Weltkoordinatensystem überprüft. Beide Füße haben jeweils eine eigene Stützphase, es gibt eine gemeinsame Flugphase und die Schleife schließt mit weniger als 0,1 mm Abweichung. Bei einer zusätzlichen rechnerischen Stichprobe mit 16 Unterteilungen je Intervall sank die Track-Sohle zwischen den Stützstellen 3 und 4 um bis zu rund 0,9 mm unter die Ebene. Nach einer Umrechnung auf andere Bildraten oder Kompression erneut messen. [Kontrollbilder aus Blender](review/v288-stride.webp).

## Nächster Vergleich mit der Bildvorlage

1. Im UE5-Editor mit glTF-Import die beiden Modelle als statische Meshes einlesen. Quelle in Metern, Y nach oben, Z nach vorn. Nach Achsenumrechnung erwartet werden rund 185 und 187 cm Höhe in der Szene. Normalen und Vertexfarben erhalten. Für eingefärbte Flächen im Unreal-Material Vertex Color mit Base Color multiplizieren. Schrift auf Brust und Schuhen, Augen, Nähte, Spiegelvisier und Haarspitzen beidseitig prüfen.
2. Dieselbe Kamerahöhe und dieselben Richtungen wie im Creator aufnehmen. Warmes seitliches Sonnenlicht, kühler Rückreflex, dunkler Stoff, klar getrennte Haarsträhnen. Gegen die vorhandenen RUNNIT-Motive `zak-welcome.webp`, `zoe-welcome.webp` und `skyline-sprint.webp` in voller Größe und auf dem iPhone vergleichen. Identitäten der beiden Coaches und individuell gewählte Merkmale erhalten.
3. Die beiden SK-Dateien separat als Skeletal Mesh mit Animation einlesen. Zeitachse, Orientierung, getrennte Fußkontakte, Knie und Zöpfe mit Blender vergleichen. Import der Hilfsknochen und Materialgruppen sowie Umrechnung der Einheiten prüfen. Eine Änderung der Bildrate darf das bestätigte Rennergebnis, die Zwischenzeiten oder eine Pause nicht verschieben. Ausschließlich kosmetische Optionen und relative Laufpunkte in Metern und Millisekunden weitergeben. Roh-GPS, Kontodaten und Schlüssel verbleiben in der App.

## Grenze zum iOS-Build

Die bestehende Capacitor-Shell erzeugt ihr Xcode-Projekt in CI neu. UIKit, Metal, App-Lebenszyklus und Speicherfreigabe beim Schließen müssen für die gewählte Unreal-Version gemeinsam nachgewiesen werden. Zuerst eine einzelne Replay-Szene nach dem Ende der Messung prüfen. Kein Start einer zweiten Anwendung. Die Kartenansicht mit MapLibre und die Sensorlogik bleiben unabhängig.

Vor einem Wechsel des Renderers die geschützte App-Identität `app.runnit.ios`, Web-Origin, Keychain und Upgrade von 951 mit derselben Signing-Konfiguration verifizieren. Bei reduzierter Bewegung oder unzureichendem Speicher muss die bedienbare Rückfallebene funktionieren. Auf physischen Geräten Kaltstart, Szenenwechsel, Bildzeiten, Speicher nach wiederholtem Öffnen, thermische Belastung, Energie, Audio, Haptik und Rückkehr nach Sperre vergleichen. Bis zum Nachweis bleibt der bestehende Produktionspfad aktiv.
