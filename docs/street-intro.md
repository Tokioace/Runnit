# RUNNIT · Intro und Startmotiv

## Regie und Technik

Das Intro folgt den Schnittpunkten der neun Storyboard-Einstellungen bei 0, 2, 4, 6, 8, 9, 11, 12 und 14 Sekunden. Die letzte Szene bleibt bedienbar stehen. Das Logo und die Tasten sind vom Bild getrennt. Musik, Überspringen und Wiederholen bleiben im Web bedienbar. Beim ersten Besuch mit reduzierter Bewegung entfällt das Intro. Beim direkten Aufruf mit reduzierter Bewegung erscheint nur das Startmotiv.

Die Nahaufnahmen sind eigens inszenierte Illustrationen nach den RUNNIT-Figuren, mit Kamerafahrten, bewegten Lichtern, Blenden und abreißendem Zielband. Die mittlere Figur in den Echtzeitaufnahmen übernimmt Details des gespeicherten Looks, etwa Akzentfarbe, Körperbreite, Modell und Frisur. Die Figur in der silbernen Jacke auf den illustrierten Motiven bleibt fest. Die Bilder enthalten keine Messwerte.

| Zeit im Intro | Bildregie mit WebGL 2 |
|---|---|
| 0–4 s | Zwei Lichtspuren umkreisen das R mit Stern über der dunklen Bahn. Beide Teile des Monogramms stammen direkt aus der RUNNIT-Wortmarke. Zak und Zoe folgen mit ihren Namenszügen. |
| 4–6 s | Startlicht über dem illustrierten Trio. Bei etwa 5,6 Sekunden schwingt die Kamera von der erhöhten Startansicht auf Bahnhöhe, während die Figuren abstoßen. |
| 6–8 s | Die Kamera schwenkt mit weicher Anfahrt von hinten in eine schräge Verfolgung. Die seitlichen LED-Banden ziehen an den drei Läufern vorbei. Wasserspritzer folgen den Schritten. |
| 8–9 s | Blickduell. Für die illustrierte Nahaufnahme pausiert die 3D-Szene. |
| 9–11 s | Die Kamera fährt aus einer steilen Diagonale in eine tiefe Frontansicht. Zak bleibt links und Zoe rechts. Der Mittelläufer schiebt die Brust vor. Das Band reißt rund 930 ms nach Schnittbeginn. Der Gegenschwung geht mit 51 ms Versatz zwischen beiden Armen in den Jubel über. Darauf folgt der illustrierte Zieleinlauf mit Konfetti. |
| 11–12 s | Drei Silhouetten schreiten im Gegenlicht mit eigenem langsamen Gangzyklus auf die Kamera zu. Zak führt die Faust vor die Brust, der eigene Runner reißt den Arm hoch und Zoe antwortet seitlich. Die Gelenkwinkel schwingen zeitversetzt zurück. |
| ab 12 s | Das Trio erscheint. Die Wortmarke kippt ins Bild und ein Reflex streift über das Chrom. Ab 14 Sekunden bleibt der Startknopf verfügbar. |

Die Bewegungen folgen zyklischen kubischen Kurven mit stetiger Winkelgeschwindigkeit an den Stützstellen. Schultergürtel und Hüfte rotieren gegeneinander. Die Arme nehmen seitlich Raum ein und die äußeren Figuren wenden den Kopf. Die Schatten unter den Schuhen sind an die Fußhöhe gebunden. Die Beschleunigungskurve steuert die Bahn beim Start. Bandriss und Wasser sind zeitgesteuerte Effekte ohne physikalische Kollisionserkennung. Es gibt keine durchgehende Charakteranimation in Filmqualität. Die vereinfachten Sportler aus der Totalen sind für Gegenlicht ausgelegt. Nahaufnahmen dieser Geometrie, insbesondere von Gesichtern, sind zu vermeiden.

Die Handschuhe der Filmfiguren sind im Raum modelliert. Beim Armheben die Oberkörperdrehung, den Anstieg der Schulter und die Verformung der Jacke zusammen im Gegenlicht prüfen. Der Ghost verwendet weiter die leichtere Form.

Die Frisuren von Zak, Zoe und dem Standard-Runner verwenden im Film eigene Strähnen entlang kubischer Kurven. Zoes Zopfenden folgen dem Gelenk am Scheitel und schwingen mit der Schrittphase. Bei Änderungen die Seite, den Hinterkopf und die Sichtbarkeit der Visiere mit intro sowie die Indexgrenzen mit streetIntroKit.test.mjs prüfen.

Trikots, Visiere und Mundbewegungen in der Frontfahrt sind in den lokalen Koordinaten der Körpersegmente gezeichnet. Sie benötigen keine zusätzlichen Texturen. Die Gesten und der Ausdruck folgen der gleichen Wegkurve wie das Band. Die Zielkamera der Rennvorschau bleibt separat. Im Browser die Einstellungen bei 245, 380, 460, 510, 550, 610, 820, 948, 1.010, 1.065 und 1.080 ms nach Schnittbeginn vergleichen.

Der Zielbogen liegt am Ursprung von Band und Ziellinie und wird zusammen mit der Bande gezeichnet. Der Schriftzug besteht aus gebogenen Segmenten. Den Bogen erst nach dem Abschwenken auf die Frontansicht einblenden, damit keine Gesichter überdeckt werden. Im Panorama bei 610, 948 und 1.158 ms die Einfahrt, den Bandriss und den Wechsel zum Jubelbild ohne stehenbleibende 3D-Pfosten prüfen.

Nur im WebGL-Zieleinlauf des Intros wird das Karomuster direkt auf das schwingende Band gezeichnet. Die beiden Reihen der blau-silbernen Karos und die schmale Limettenkante folgen der Geometrie bis zum Ausblenden. Bei 1.065 ms müssen beide losen Enden noch zu sehen sein und unter den Gesichtern vorbeifliegen. Die Variante ohne WebGL behält das eigene zweidimensionale Band.

Die Musikfreigabe erfolgt innerhalb der Berührung am gemeinsamen Audiokontext. Mit `node scripts/street-qa-intro-audio.mjs` lokal die gesperrte Wiedergabe simulieren. Musik muss auch bei stummen Rennsignalen starten. Der RUNNIT-Ruf hängt von Arcade-Stimme und Rennsignalen ab. Ohne Musik muss die Ansage einmal beim Logo einsetzen, ohne dass das Musikstück geladen wird. Sie darf beim Einschalten der Musik und beim Wechsel zur letzten Einstellung ausklingen. Bei gesperrtem Ton muss „Intro wiederholen“ die Audiofreigabe auch ohne Tastentöne versuchen. Den vollständig stummen Fall bis nach dem Startknopf prüfen.

## Kosten des aktuellen Bildaufbaus

- Sechs WebP-Dateien im Hochformat zusammen 1.325.616 Byte, davon 382.634 Byte für das finale Motiv. Das Intro lädt jeweils die nächste Einstellung vor. Der Auftakt verwendet den Bahnhintergrund ein zweites Mal. Im Querformat gibt es ein zusätzliches Panoramamotiv. Das Menü erzwingt beim regulären Wiedereinstieg keinen erneuten Abruf der Sequenz.
- Der isolierte Vite-Build lädt in V23 4,26 kB JavaScript für den Schnitt und 5,55 kB CSS nach gzip. Die 3D-Szene nutzt in V101 weitere 13,76 kB JavaScript, die sie mit dem Ghost der Rennvorschau teilt. Gemeinsame Ressourcen, HTTP-Overhead und bereits vorhandene Hintergrundmusik kommen hinzu.
- Ein WebGL2-Kontext zwischen Start und Lichtblende. Maximal 1.320 Pixel Breite, 940 Pixel Höhe, maximal 1,6-fache Pixeldichte, rund 30 Zielbilder pro Sekunde, höchstens sieben Draw Calls pro Bild, statische Puffer und eine Gelenkpalette. Ohne WebGL2 oder nach Kontextverlust übernimmt die artikulierte SVG-Laufbewegung die Verfolgung. Start und Ziel bleiben dann illustriert. Eine zweiteilige 2D-Animation aus kariertem Stoff ersetzt das 3D-Zielband.
- Die Sichtbarkeit steuert die Animation. Die Anzeige pausiert im Blickduell. Vor der finalen Wortmarke werden die Grafikpuffer freigegeben. Die Zeitsteuerung hat keinen Zugriff auf GPS, IMU, Rennmessung oder Ergebnisse.
- Dateigrößen sind keine Messung des RAM-Verbrauchs. Das Startbild allein benötigt als unkomprimiertes RGBA-Bild etwa 6 MiB. Bildcache, GPU-Speicher, Akkulast, Audiofreigabe und tatsächliche Bildrate auf dem iPhone bleiben separat zu prüfen.

## Weg zum vollständig animierten Film

1. Kanonische Modelle mit Skelett, Gesichtskontrollen, Haar- und Stoffsimulation in Blender aufbauen. Erst Gesichter und Materialproben unter identischem Tageslicht freigeben. Bewegungen mit selbst aufgenommenen oder nachweislich freigegebenen Laufzyklen und Kontaktprüfung auf der Bahn erstellen.
2. Die bestehende Bewegungsregie für das Aufrichten aus den Blöcken, die Blicke, die Armschwünge und das Durchbrechen des Bandes auf die Produktionsmodelle übertragen. Schnitte beim Rennstart und beim Übergang vom Gegenlicht zur Ziellinie überprüfen. Hero und Logo als separate Ebenen erhalten.
3. Für einen Vergleich einen stummen 720 × 1280 H.264-Testclip mit 30 fps, yuv420p und vorangestelltem MP4-Index rendern. Acht Sekunden mit 2 bis 3 Mbit/s ergeben rechnerisch 2 bis 3 MB ohne Container. Mit dem aktuellen Datenvolumen und einem echten Safari-Test abgleichen. Nur sichtbare Sequenzen nachladen und den Hero bei abgelehntem Autoplay oder schlechter Verbindung direkt verfügbar machen. Keine fremden Bezahldienste erforderlich.
4. Eine individuell veränderte Figur erfordert eine Echtzeit-Ebene oder eine separate Compositing-Maske. Ein fest gerenderter Film allein kann die freie Kleiderwahl nicht erhalten. Bei einem Vergleich die aktuellen Bedienelemente, reduzierte Bewegung und das Überspringen unangetastet lassen.

## Reproduzierbare Kontrolle

Im isolierten Street-Build den Vorschau-Server starten. Für den lokalen Test bei Bedarf STREET_QA_ORIGIN auf die eigene Loopback-Adresse und STREET_QA_PLAYWRIGHT sowie STREET_QA_BROWSER auf die lokalen Installationen setzen. Mit `node scripts/street-qa-intro.mjs` die neun Szenen einschließlich Abstoß, Verfolgung, Luftaufnahme, Bandriss und Gangzyklus, SVG-Rückfall, reduzierte Bewegung und Bedienelemente prüfen. Der Test hält die Browseruhr und die animierten Ebenen für Vergleichsbilder an. Zeitverhalten und Bildrate sind am realen Gerät zu prüfen.
