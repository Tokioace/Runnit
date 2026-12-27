# Historische Vergleichsmodelle für Tests

Die beiden RNH1-Dateien unter `fixtures` dienen nur den bisherigen Geometrieprüfungen und dem Nachbau der Kopfdateien. Für die aktuellen Galeriemodelle gelten die [Anweisungen für RCB2](../../docs/athlete-models.md).

Das Werkzeug erstellt die beiden bekleideten 3D-Modelle im Format RNH1.
Es nutzt die lokalen Studio-Schnittmuster und benötigt keine Netzwerkverbindung.
Die [Quellen und Nutzungsrechte](../../docs/athlete-models.md) enthalten
die Pfade und Git-Blob-Kennungen der sieben CC0-Dateien.

## Voraussetzungen

- Python 3.10 oder neuer mit NumPy 2.x und Node.js 24 auf Little Endian.
  Geprüft mit Python 3.12.14, NumPy 2.3.5 und Node.js 24.22.3 unter Linux.
- In einem separaten Quellordner liegen direkt `base.obj` und die sechs
  `.target`-Dateien unter den ursprünglichen Dateinamen. Auch versteckte
  Zusatzdateien, Unterordner und symbolische Links führen zum Abbruch.
  `source.py` prüft vor der Verarbeitung die SHA-256-Werte.
- Der Zielordner muss neu sein und außerhalb der App und des Quellordners
  liegen. Sein übergeordneter Ordner muss bereits existieren.

## Aufruf im Stammverzeichnis der App

```sh
python3 -B scripts/athletes/bake.py ../athlete-input ../athlete-review
cmp scripts/athletes/fixtures/zak.bin ../athlete-review/zak.bin
cmp scripts/athletes/fixtures/zoe.bin ../athlete-review/zoe.bin
```

Bei identischen Dateien geben beide Vergleiche den Status 0 zurück.
Die Ausgabe umfasst nur `zak.bin` und `zoe.bin`. Die Laufzeitdaten in
`public` bleiben unverändert.

## Änderungen prüfen

`arms.py` und `legs.py` positionieren die Gliedmaßen. `face.py` berechnet
die Koordinaten für die vorhandenen Gesichtstexturen. `studio.mjs` liest
die zum Checkout gehörenden Teile über `tailor` und `palette` aus.
Der Schnitt `gallery` liefert nur Haare und Zubehör in den Koordinaten
der neutralen Figur. Keine eingebundene Modelldatei dient als Eingabe.
`head.py` setzt die Farben und passt die langen Zöpfe an das Trikot an. `kit.py` schneidet die Kleidung und
setzt die Schuhe auf. `bake.py` packt die Oberflächen in RNH1.

Änderungen an Studio-Geometrie, Palette oder Formeln können die Ausgabe
verändern. Vor dem Ersetzen der eingebundenen Modelle beide Figuren mit
und ohne Visier sowie in Seitenansicht prüfen. Den eingebundenen Stand
mit `node tests/athleteModel.test.mjs` testen.
