# RUNNIT · Technische Charakterregie

## Verbindlicher Einsatz

Im Street-Experiment lädt ausschließlich der Creator den WebGL-2-Renderer. Die Figur wird in Zentimetern aus Querschnitten, gebogenen Strähnen und körperbezogenen Schnittflächen in `src/street/motion/studio/mesh.ts` aufgebaut. Kopf, Hände und Füße besitzen gemeinsame Ankerpunkte. Schulterbreite und Körperbau verformen die Kleidung mit. Beim Wechsel wird die Geometrie aus derselben parametrischen Vorlage neu aufgebaut. Oberteil, Hose, Schuhe, Haar und Accessoires sind Volumen. Die vier UV-Felder in `garments.ts` liefern Gesichtszüge und die grafischen Stoffdetails. Das Spiegelvisier, Kantenlicht und die Atmung berechnet der Shader in `renderer.ts`. Horizontales Wischen, die Drehtaste und die Pfeiltasten ändern die Ansicht. Die Taste Pos1 zentriert die Figur wieder. Die Lupe und die Auswahl bestimmter Kategorien bewegen die Kamera.

Die elf vorhandenen Optionen und der Vertrag mit der Kontosicherung bleiben erhalten. Die Bilder am rechten Rand zeigen echte Renderings dieser Geometrie in einer festen Musterfarbe. Lokal neu erzeugen mit `node scripts/street-studio-gallery.mjs`, Playwright und einem WebGL-fähigen Chromium. Der Renderer verwendet für die Produktbilder dieselben Quellen und braucht keinen laufenden Server.

Vor der ersten eigenen Gestaltung zeigt die App außerhalb des Editors das neue Standardmotiv. Die Inszenierung unterscheidet sich sichtbar vom regulären drehbaren Modell. Nach dem Speichern liefert der Creator drei lokal zwischengespeicherte Ausschnitte seiner tatsächlichen 3D-Ansicht. Sie sind an die Outfitwerte und das lokale Konto gebunden. Die Kontosicherung überträgt weiterhin nur die Optionen. Ohne WebGL 2, bei Kontextverlust oder fehlendem Cache bleibt die bisherige parametrisierte 2D-Zeichnung verfügbar. Nach erneutem Speichern mit WebGL 2 entsteht die Vorschau neu. Kernlogik, UI der Rennen und Messung benötigen keinen eigenen 3D-Kontext.

## Aufwand und Grenzen

- Ein WebGL-Kontext, ein Zeichenaufruf pro regulärem Bild, 1024 × 1024 Pixel Materialatlas inklusive Mipmaps, geräteabhängige Pixeldichte bis Faktor zwei. Im Ruhezustand wird bei aktivierter Bewegung höchstens ungefähr 30-mal pro Sekunde neu gezeichnet. Reduzierte Bewegung deaktiviert die fortlaufende Animation. Sichtbarkeitswechsel und Verlassen des Editors beenden die Darstellung. GPU-Speicher, Framezeiten und thermische Stabilität auf einem physischen iPhone bleiben separat zu prüfen.
- Der gemessene isolierte Street-Build enthält rund 15,2 kB komprimiertes Creator-JavaScript plus CSS. Die 24 WebP-Katalogbilder werden pro sichtbarer Kategorie abgerufen. Es gibt keine zusätzliche Runtime-Bibliothek und keinen Modell-API-Aufruf.
- Die aktuelle Stilisierung hat sichtbare Grenzen an Haarwurzeln, Händen, Gelenken, Stofffalten und Übergängen. Die Pose nutzt Gewichte für Atmung, leichte Verlagerung, Blick und Armschwung. Ein vollständiges Animationsskelett, Lippenanimation, genähte physikalische Kleidung und filmreife Figuren fehlen. Für eine durchgehende hochwertige Figurenproduktion sind diese Schritte erforderlich.

## Konkreter 3D-Ausbau

1. Im verfügbaren Blender mit freigegebenen Front-, Seiten- und Rückenansichten eine gemeinsame neutrale T-Pose und separate Gesichtsskulpturen herstellen. Vor dem Skinning auf natürliche Knie, Knöchel, Hände und Kiefer kontrollieren. Zak und Zoe bleiben separate Coaches.
2. Gemeinsames deformierbares Skelett mit Gewichtsübertragung für Jacken, Oberteile, Hosen und Schuhe anlegen. Körperformen und Korrekturen für Gelenke über Shape Keys führen. Unterschnitte über verdeckte Körperflächen maskieren. Blick, Atmung, Standwechsel, Sprint und Ziel auf dasselbe Skelett backen.
3. Blender-Export als glTF 2.0 mit fest vereinbarten Slot- und Knochennamen, Metallic/Roughness-, Normal- und Stoffmaskentexturen. Einen GLB-Loader mit Skinning evaluieren, beispielsweise Three.js mit GLTFLoader im separaten Creator-Chunk. Für diesen Weg wäre die jetzige Modellquelle zu ersetzen. Der aktuelle Renderer kann keine beliebigen GLB-Modelle importieren. CDN, Abos oder externe Generierungsdienste sind dafür nicht erforderlich.
4. Vor Übernahme je Kleidungsstück Vorder-, Dreiviertel-, Seiten- und Rückenansicht in allen Körperformen prüfen. Kamerawechsel, Finger und Schuhe in Bewegung, Durchdringung der Geometrie, Wärmeentwicklung und Rückkehr nach Hintergrundbetrieb in Safari und der nativen WebView auf Geräten messen. Einen filmischen Einsatz erst nach Bewegungsabnahme bewerten.

## Prüfungen

`scripts/street-qa-creator.mjs` prüft die vorhandene Optionswahl inklusive Speichern und Wiederladen. `scripts/street-qa-studio.mjs` deckt zusätzlich Rotation, Nahaufnahmen, den Profilcache, erzwungenen Kontextverlust und den 2D-Ersatzpfad in lokalem Chromium ab. Die Ergebnisse sind Browserprüfungen mit synthetischen Testdaten.
