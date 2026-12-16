# RUNNIT · Runner-Grafik für iOS und Unreal Engine 5

## Stand V285

Zwei statische Referenzmodelle aus dem tatsächlichen Creator lassen sich als glTF 2.0 mit eingebetteter Textur erzeugen. Das dient dem Vergleich von Silhouette, Proportionen, Materialien und Licht. Die App rendert weiterhin in WebGL 2 und SVG. Es gibt bisher keinen geprüften UE5-Import, kein Unreal-Projekt und keinen UE5-Build für iOS.

### Referenzdateien erzeugen

Vom Projektstamm mit Node 24, Playwright und Chromium ausführen. `STREET_QA_PLAYWRIGHT` und `STREET_QA_BROWSER` können auf die lokalen Installationen zeigen. Ein frisches Verzeichnis außerhalb des App-Pakets verwenden.

```sh
node scripts/ue5/export.mjs /tmp/runnit-creator-glb
```

Der Export ruft das originale Schnittmuster und die vier 512-Pixel-Kacheln der Creator-Bemalung auf. Chromium lädt ausschließlich die zwei abgefangenen lokalen Module. Keine Anmeldung, keine gespeicherten Nutzerlooks, kein Abruf von Assets und kein zusätzlicher Download in der App. Die beiden GLB-Dateien enthalten je eine 1024 × 1024 PNG, eine UV-Ebene und lineare Vertexfarben. Untexturierte Flächen verwenden die Vertexfarbe. Glanz und Rauheit sind Annäherungen. Die Lichtberechnung des WebGL-Shaders ist nicht in der Datei enthalten.

| Modell | Vertices | Dreiecke | Materialgruppen | Höhe beim Blender-Import |
| --- | ---: | ---: | ---: | ---: |
| SM_Runnit_Track | 49.312 | 85.350 | 11 | 1,851 m |
| SM_Runnit_Split | 49.370 | 85.270 | 10 | 1,872 m |

Beide Geometrien wurden mit Blender 4.3.2 im Hintergrund eingelesen. Die Werte beschreiben die Ausgangsmodelle einschließlich Haaren und Schuhen. Die statischen Modelle haben keine Animation, kein Skelett, keine LOD-Stufen und keinen Studio-Boden. Die Materialgruppen sind für die Inspektion getrennt. Anzahl der Draw Calls, Auflösung und Materialkosten vor Einsatz auf Mobilgeräten mit echten Bildern prüfen.

## Nächster Vergleich mit der Bildvorlage

1. Im UE5-Editor mit glTF-Import die beiden Modelle als statische Meshes einlesen. Quelle in Metern, Y nach oben, Z nach vorn. Nach Achsenumrechnung erwartet werden rund 185 und 187 cm Höhe in der Szene. Normalen und Vertexfarben erhalten. Für eingefärbte Flächen im Unreal-Material Vertex Color mit Base Color multiplizieren. Schrift auf Brust und Schuhen, Augen, Nähte, Spiegelvisier und Haarspitzen beidseitig prüfen.
2. Dieselbe Kamerahöhe und dieselben Richtungen wie im Creator aufnehmen. Warmes seitliches Sonnenlicht, kühler Rückreflex, dunkler Stoff, klar getrennte Haarsträhnen. Gegen die vorhandenen RUNNIT-Motive `zak-welcome.webp`, `zoe-welcome.webp` und `skyline-sprint.webp` in voller Größe und auf dem iPhone vergleichen. Identitäten der beiden Coaches und individuell gewählte Merkmale erhalten.
3. Separat ein echtes Skelett mit Gewichten, Fußkontakt, Sprintzyklus und Aufsetzphase aufbauen. Das heutige Replay verwendet ein eigenes Bewegungsmodell mit 14 Gelenkplätzen. Eine Änderung der Bildrate darf das bestätigte Rennergebnis, die Zwischenzeiten oder eine Pause nicht verschieben. Ausschließlich kosmetische Optionen und relative Laufpunkte in Metern und Millisekunden weitergeben. Roh-GPS, Kontodaten und Schlüssel verbleiben in der App.

## Grenze zum iOS-Build

Die bestehende Capacitor-Shell erzeugt ihr Xcode-Projekt in CI neu. UIKit, Metal, App-Lebenszyklus und Speicherfreigabe beim Schließen müssen für die gewählte Unreal-Version gemeinsam nachgewiesen werden. Zuerst eine einzelne Replay-Szene nach dem Ende der Messung prüfen. Kein Start einer zweiten Anwendung. Die Kartenansicht mit MapLibre und die Sensorlogik bleiben unabhängig.

Vor einem Wechsel des Renderers die geschützte App-Identität `app.runnit.ios`, Web-Origin, Keychain und Upgrade von 951 mit derselben Signing-Konfiguration verifizieren. Bei reduzierter Bewegung oder unzureichendem Speicher muss die bedienbare Rückfallebene funktionieren. Auf physischen Geräten Kaltstart, Szenenwechsel, Bildzeiten, Speicher nach wiederholtem Öffnen, thermische Belastung, Energie, Audio, Haptik und Rückkehr nach Sperre vergleichen. Bis zum Nachweis bleibt der bestehende Produktionspfad aktiv.
