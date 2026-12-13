# RUNNIT · Intro und Startmotiv

## Regie und Technik

Das Intro folgt den Schnittpunkten der neun Storyboard-Einstellungen bei 0, 2, 4, 6, 8, 9, 11, 12 und 14 Sekunden. Die letzte Szene bleibt bedienbar stehen. Das Logo und die Tasten sind vom Bild getrennt. Musik, Überspringen und Wiederholen bleiben im Web bedienbar. Beim ersten Besuch mit reduzierter Bewegung entfällt das Intro. Beim direkten Aufruf mit reduzierter Bewegung erscheint nur das Startmotiv.

Die Nahaufnahmen sind eigens inszenierte Illustrationen nach den RUNNIT-Figuren, mit Kamerafahrten, bewegten Lichtern, Blenden und abreißendem Zielband. Die mittlere Figur in den Echtzeitaufnahmen übernimmt Details des gespeicherten Looks, etwa Akzentfarbe, Körperbreite, Modell und Frisur. Die Figur in der silbernen Jacke auf den illustrierten Motiven bleibt fest. Die Bilder enthalten keine Messwerte.

| Zeit im Intro | Bildregie mit WebGL 2 |
|---|---|
| 0–4 s | Eine Leuchtspur umkreist die Wortmarke über der dunklen Bahn. Zak und Zoe folgen mit ihren Namenszügen. |
| 4–6 s | Startlicht über dem illustrierten Trio. Bei etwa 5,6 Sekunden schwingt die Kamera von der erhöhten Startansicht auf Bahnhöhe, während die Figuren abstoßen. |
| 6–8 s | Die Kamera schwenkt von hinten in eine schräge Verfolgung. Lichtspuren und aufspritzendes Wasser folgen den drei Läufern auf der spiegelnden Bahn. |
| 8–9 s | Blickduell. Für die illustrierte Nahaufnahme pausiert die 3D-Szene. |
| 9–11 s | Luftperspektive über der karierten Ziellinie. Nach knapp einer Sekunde schneidet die Kamera zum illustrierten Zieleinlauf mit Zielband und Konfetti. |
| 11–12 s | Drei Silhouetten schreiten im Gegenlicht mit eigenem langsamen Gangzyklus auf die Kamera zu. |
| ab 12 s | Das Trio erscheint mit der Wortmarke. Ab 14 Sekunden bleibt der Startknopf verfügbar. |

Es gibt keine durchgehende Charakteranimation in Filmqualität. Die vereinfachten Sportler aus der Totalen sind für Gegenlicht ausgelegt. Nahaufnahmen dieser Geometrie, insbesondere von Gesichtern, sind zu vermeiden.

## Kosten des aktuellen Bildaufbaus

- Sechs WebP-Dateien im Hochformat zusammen 1.325.616 Byte, davon 382.634 Byte für das finale Motiv. Das Intro lädt jeweils die nächste Einstellung vor. Der Auftakt verwendet den Bahnhintergrund ein zweites Mal. Im Querformat gibt es ein zusätzliches Panoramamotiv. Das Menü erzwingt beim regulären Wiedereinstieg keinen erneuten Abruf der Sequenz.
- Separat geladenes Intro-Modul im isolierten Vite-Build mit rund 10,9 kB JS und 4,3 kB CSS nach gzip. Gemeinsame Ressourcen, HTTP-Overhead und bereits vorhandene Hintergrundmusik kommen hinzu.
- Ein WebGL2-Kontext zwischen Start und Lichtblende. Maximal 940 Pixel Höhe, maximal 1,6-fache Pixeldichte, rund 30 Zielbilder pro Sekunde, höchstens fünf Draw Calls pro Bild, statische Puffer und eine Gelenkpalette. Ohne WebGL2 oder nach Kontextverlust übernimmt die artikulierte SVG-Laufbewegung die Verfolgung. Start und Ziel bleiben dann illustriert.
- Die Sichtbarkeit steuert die Animation. Die Anzeige pausiert im Blickduell. Vor der finalen Wortmarke werden die Grafikpuffer freigegeben. Die Zeitsteuerung hat keinen Zugriff auf GPS, IMU, Rennmessung oder Ergebnisse.
- Dateigrößen sind keine Messung des RAM-Verbrauchs. Das Startbild allein benötigt als unkomprimiertes RGBA-Bild etwa 6 MiB. Bildcache, GPU-Speicher, Akkulast, Audiofreigabe und tatsächliche Bildrate auf dem iPhone bleiben separat zu prüfen.

## Weg zum vollständig animierten Film

1. Kanonische Modelle mit Skelett, Gesichtskontrollen, Haar- und Stoffsimulation in Blender aufbauen. Erst Gesichter und Materialproben unter identischem Tageslicht freigeben. Bewegungen mit selbst aufgenommenen oder nachweislich freigegebenen Laufzyklen und Kontaktprüfung auf der Bahn erstellen.
2. Insbesondere das Aufrichten aus den Blöcken, die Blicke, die Armschwünge und das Durchbrechen des Bandes in 3D fertig animieren. Schnitte beim Rennstart und beim Übergang vom Gegenlicht zur Ziellinie überprüfen. Hero und Logo als separate Ebenen erhalten.
3. Für einen Vergleich einen stummen 720 × 1280 H.264-Testclip mit 30 fps, yuv420p und vorangestelltem MP4-Index rendern. Acht Sekunden mit 2 bis 3 Mbit/s ergeben rechnerisch 2 bis 3 MB ohne Container. Mit dem aktuellen Datenvolumen und einem echten Safari-Test abgleichen. Nur sichtbare Sequenzen nachladen und den Hero bei abgelehntem Autoplay oder schlechter Verbindung direkt verfügbar machen. Keine fremden Bezahldienste erforderlich.
4. Eine individuell veränderte Figur erfordert eine Echtzeit-Ebene oder eine separate Compositing-Maske. Ein fest gerenderter Film allein kann die freie Kleiderwahl nicht erhalten. Bei einem Vergleich die aktuellen Bedienelemente, reduzierte Bewegung und das Überspringen unangetastet lassen.

## Reproduzierbare Kontrolle

Im isolierten Street-Build den Vorschau-Server starten. Für den lokalen Test bei Bedarf STREET_QA_ORIGIN auf die eigene Loopback-Adresse und STREET_QA_PLAYWRIGHT sowie STREET_QA_BROWSER auf die lokalen Installationen setzen. Mit `node scripts/street-qa-intro.mjs` die neun Szenen einschließlich Abstoß, Verfolgung, Luftaufnahme und Gangzyklus, SVG-Rückfall, reduzierte Bewegung und Bedienelemente prüfen. Der Test hält die Browseruhr und die animierten Ebenen für Vergleichsbilder an. Zeitverhalten und Bildrate sind am realen Gerät zu prüfen.
