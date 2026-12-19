# RUNNIT · Art Direction für Street Rivals

Verbindlich im isolierten Webexperiment. Die freigegebenen Referenzen A–L sind in der [visuellen Bestandsaufnahme](street-art-review.md) zugeordnet. Die neueste ausdrückliche Entscheidung des Eigentümers hat Vorrang. Bestehende Wartungs- und Freigabewege bleiben eigenständig.

## Bildregie

Eine sportliche Perspektive pro Bildschirm. Das Motiv setzt den Blickpunkt. Die Aufgabe bleibt auch bei ausgeschaltetem Bild verständlich. Zahlen, Berührungsflächen und Zustände sind HTML, SVG oder echte Bedienelemente. Figuren, Schrift und Aktionen dürfen sich räumlich staffeln. Nie Augen, Finger einer Zeigegeste, Ziellinie oder einen Livewert hinter Bedienelementen verstecken.

- **Home A** zeigt Himmel und Läufer aus der Untersicht. Oben liegen Wortmarke, persönliche Identität und Karte, darunter die nächste Startmöglichkeit mit der größten Zahl. Rivalen, persönliche Zeit, DNA, Strecken und Rangliste bleiben nachgeordnet. Gefüllte Zustände nutzen nur das angemeldete Profil und reale freigegebene Zeiten.
- **Sprint und Rennen B/C** wechseln von einem schrägen Wettkampfmotiv in die Bahn hinter dem Läufer und die Sicht nach vorn. Countdown und Zeit bleiben das größte Element. Während des Laufs keine dekorativen Loops, unnötigen Nachladevorgänge oder Berührungsziele in der Mitte. Ergebnisse mit Zieleinlauf, klarer Entscheidung, Einheiten, Vergleich und Hauptaktion. Interpolierte Rekonstruktion explizit beschriften.
- **Strecken D** führen vom Panoramabild zur interaktiven Geometrie und den zugehörigen Daten. Ein Vorschaumotiv illustriert den Menüpunkt. Eine reale Strecke oder eigene Position darf ausschließlich aus Karten- und Standortdaten stammen. Ausfall deutlich kenntlich machen.
- **Profil E/F, Crew G** geben der Figur einen sichtbaren Standpunkt, dem Radar Platz vor erläuternden Details und dem Chat ein gemeinsames Uferpanorama. Ohne Freigabe bleiben fremde Looks lokal, Monogramme ersetzen sie in Listen. Keine künstlich erzeugten Rivalen oder Leistungswerte zum Füllen eines leeren Zustands.
- **Einstieg H/I/J und Tutorial K** zeigen Zak und Zoe in direkter Beziehung zum Betrachter oder zueinander. Bewegung aus der Aktion und aus der Perspektive entwickeln. Das Startmotiv bleibt stehen, bis der Nutzer fortfährt. Begrüßung mit offener Hand, danach zeigende Geste an echter Oberfläche. [Schnittfolge und Produktionsweg](street-intro.md).

## Figuren und Marke

Der Bogen L definiert **Zak** mit kantigem, dunklem Stachelhaar, blauem Spiegelvisier, schwarzem Sporthoodie mit Cyanbesatz und Trainingshandschuhen. **Zoe** trägt hohe lange braune Flechtzöpfe, goldene Kreolen, magentafarbenes Spiegelvisier und schwarze Sportkleidung mit Pinkbesatz. Beide Visiere sitzen über den Augen. Mimik, Hauttöne, Haaransatz und Silhouette bei jeder neuen Pose gegen die Originale prüfen. Kein Turnaround als Titelmotiv. Das alte Namenspaar aus dem Bogen entfällt. Der mittlere Runner bleibt eigenständig. Nur für die zugewiesene Rolle erzeugte Darstellungen nutzen. Bereits gespeicherte Looks respektieren.

Die Masterdatei der neuen Wortmarke liegt unter `public/street/wordmark.svg`. Der Schriftzug ist als Pfade gezeichnet. Seitenverhältnis 840 zu 216 erhalten. Eine sichtbare Marke pro Bühne genügt. Die Start- und Menüzeile dürfen eigene Unterzeilen tragen. Als Standard gilt „Run · Race · Compete“. Der separate [Creator-Vertrag](street-studio.md) beschreibt Geometrie, Materialatlas, Laufzeitabbilder und Grenzen.

## Gemeinsame Bedienelemente

`src/street/ui/aero.css` ist die Quelle für Grundwerte. `Nav`, `Wordmark`, `SprintNumber`, `Runner`, `Mascot`, die vorhandenen Social-Tabs und `RouteTrace` wiederverwenden. Vor einer Variante vorhandene Aufrufer prüfen. Komponentenbezogene CSS-Dateien bestimmen Komposition, Ausschnitt und Zustände.

| Element | Regel |
|---|---|
| Schrift | Lokale Exo 2, normal und kursiv, Systemschrift als Rückfall. Titel kursiv 850–900, etwa 24–36 px, Handlungszeilen 16–18 px, Lesetext 15–17 px, kurze Zusatzwerte möglichst ab 13 px. Ziffern mit konstanten Breiten. Versalien für kurze Sporttitel. |
| Grundfläche | Tiefblau #031e3f. Cyan #7bfaff für reflektiertes Licht, Details und Nebensignale. Weiß für Information. Lime #caff17 für Auswahl, Rekord und Hauptaktion mit dunkler Schrift. Magenta gehört zu Zoe oder einem Duell. |
| Material | `--aero-glass`, `--aero-rim`, `--aero-press`, `--aero-silver`. Dünne helle Oberkante, dunkle Unterkante, ein Lichtreflex. Glas erhält lokale Abschattung über hellen Motiven. Verläufe in Fluchtrichtung des Bildes. Keine Kaskade von Leuchträndern. |
| Bedienung | `.aero-cta` für die nächste Aktion, `.aero-button` für Alternativen. Klare gedrückte, inaktive und fokussierte Zustände, verständliche Namen. Lucide mit konsistenten Strichstärken, eigene Zielflagge. Status nie allein über Farbe. Native Bestätigungen bleiben bei kritischen Aktionen zulässig. |
| Raster | Sichere Bildschirmränder plus 8–16 px Rand, 8–14 px Abstand, Flächen mit 16–26 px Radius. Berührung etwa 44 × 44 CSS-Pixel. Menüinhalt vertikal scrollbar, letzter Inhalt oberhalb des Docks erreichbar. Eingabeschrift ab 16 px. HUD ohne Scrollzwang. |
| Bewegung | Kurze Reaktionen um 150 ms, Eintritte mit `--aero-motion` um 260 ms, bevorzugt Transform und Deckkraft. Reduzierte Bewegung, Hintergrundwechsel und Abbruch berücksichtigen. Keine dekorative Animationsuhr bestimmt Start, Messung oder Ergebnis. |
| Lade- und Fehlerzustände | Auf fehlende Daten, Netzwerk oder Standort konkret eingehen. Einen sicheren Rückweg, eine Wiederholung oder die nächste sinnvolle Aktion anbieten. Kein unendlicher Zwang zum Intro. |

## Freigabe einer Änderung

1. Referenzkennung, aktive Ansicht, Bestandsbild und konkrete Schwäche erfassen. Für Dialoge, Settings und Fehler ohne eigene Vorlage die passende Elternansicht benennen.
2. Komposition, Körperproportionen, Licht, Lesbarkeit, Bedienung und Datentreue am tatsächlichen Render prüfen. Nach Korrekturen erneut fotografieren. Unabhängig vom CI-Ergebnis bleiben sichtbare Mängel offen.
3. 320, 375 mit beiden Höhen, 390, 393, 402, 414, 430 und 440 CSS-Pixel prüfen. Lange Namen, leere und gefüllte Zustände, größere Schrift, Tastatur, WebGL-Verlust und reduzierte Bewegung einbeziehen. Ein Desktop-WebKit-Lauf belegt keine iPhone-Performance.
4. Zum Vergleich native Screenshots des Browserinhalts mit gleichem Zustand, Breite, Datenart und aktiviertem Bewegungsmodus gegenüberstellen. Abweichungen nennen. Szenen mit simulierten Sensoren oder lokalen Kacheln markieren. Konzeptbilder sind kein Abnahmebeleg.
5. Regelmäßig Bildgrößen und tatsächlich abgerufene Dateien prüfen. Die Seite lädt ein Motiv pro Einsatzort, neue 3D-Kontexte nur für aktive Szenen. Bei echten Geräten Speicher, Temperatur, Eingabelatenz und Bildabstände separat messen. Keine Zusatzkäufe oder produktiven Änderungen für eine Vorschau.

## Regeln für kompakte Ansichten und den Coach

- Die Menüleiste liegt auf einer durchgehend deckenden Grundfläche einschließlich der unteren iOS-Sicherheitszone. Freiraum über `--aero-bottom` reservieren. Hauptaktionen in den sichtbaren Bereich setzen. Längere Ergebnislisten und Werkzeugleisten dürfen selbst scrollen. Keine Inhalte durch fest vorgegebene Texthöhen abschneiden.
- Für die Distanzwahl im selben Menü müssen Position der Auswahl, Seitenhöhe und Navigation stabil bleiben. Der Wechsel zwischen Sprintmodi in `/races` ersetzt den URL-Parameter ohne den allgemeinen Sprung zum Seitenanfang. Neue Seiten öffnen weiterhin oben. Bei aktiver Messung, Start und unbestätigter Speicherung gilt der geschützte Ausstieg der jeweiligen Rennansicht.
- Der Coach steht links, rechts vom Gesicht liegt die schimmernde Sprechblase mit allen Antworten und Steuerelementen. Deutsche Originalaufnahmen der synthetischen Stimmen verwenden. Eine falsche Systemstimme ist kein Ersatz. [Sprecher, Dateien und Tests](street-voices.md).
- Die Rennvorschau ist eine ausdrücklich beschriftete lokale Inszenierung in `ui/RacePreview.tsx`. Ihre Zeit und ihr Fortschritt dürfen weder in Rennen noch in Statistiken, Replays, GPS, Ghosts oder Konten gelangen. Die Vorschau auf einem geplanten Weg übernimmt den Verlauf aus der geöffneten Ansicht, ohne Koordinaten in die URL zu schreiben. Der echte Start verlangt weiterhin die reguläre Freigabe und bei Street Routes die Position an Punkt A.
- Prüfen mit `scripts/street-qa-preview.mjs`, `scripts/street-qa-walk.mjs`, `scripts/street-qa-gps.mjs` und `scripts/street-qa-voices.mjs`. Bilder bei 320 × 568, 375 × 667, 390 × 844 und 440 × 956 zusätzlich mit den vorherigen Ansichten vergleichen. Zwischen fehlender Positionsantwort, geringer Genauigkeit und einem entfernten Startpunkt unterscheiden.
