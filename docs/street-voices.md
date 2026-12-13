# RUNNIT · Stimmen und Sprechblasen

Zak hat eine feste deutschsprachige männliche Stimme. Zoe hat eine hellere, jünger klingende weibliche Stimme. Die Sprecherzuordnung folgt dem gewählten Coach auf diesem Gerät. Sie bleibt unabhängig von installierten Systemstimmen und deren Reihenfolge. Die Figuren und Dialoge sind RUNNIT-Originale.

Die Ansagen sind synthetisch und wurden lokal gerendert. Auf die zehn Tutorialseiten und sieben kurzen Hinweise entfallen pro Coach 17 MP3-Dateien. Die App ruft nur die gerade benötigte Ansage ab. Die Schaltfläche „Stimme an“ aktiviert die Sprachausgabe, „Wiederholen“ startet die aktuelle Passage erneut. Der Lautsprecher schaltet sie aus. Bei einem Wechsel des Coaches, der Seite oder der Sichtbarkeit wird die alte Passage abgebrochen. Auf iPhones kann zunächst eine Berührung nötig sein. Die Effekte-Lautstärke und Stummschaltung bleiben maßgeblich.

Bei Street Routes lädt die App mit aktivem Audio-Coach eine zusammenhängende Datei mit 75 kurzen Sprachbausteinen für den gewählten Coach. Die zeitlichen Grenzen stehen in `src/street/motion/voiceRanges.json`. Die vorhandene Streckenlogik bestimmt Zeitpunkt und Inhalt. Die App setzt die Ansage direkt im Audiopuffer zusammen. Weder Positionen noch Zahlen, Zeitabstände oder Text werden an einen Sprachdienst gesendet. Eine verpasste Ansage wird bei verspätetem Download nicht nachgeholt. Im Sprint bleiben die kurzen Signaltöne erhalten.

## Quellen und Nachproduktion

Die Datenquellen beider Piper-Stimmen sind laut beiliegender MODEL_CARD unter CC0 veröffentlicht. Die App verteilt nur die erstellten Äußerungen. Modelle und Synthesesoftware sind keine App-Abhängigkeiten.

- Zak nutzt [Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice) mit [Thorsten medium int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-thorsten-medium-int8.tar.bz2).
- Zoe nutzt [Kerstin](https://github.com/rhasspy/dataset-voice-kerstin) mit [Kerstin low int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-kerstin-low-int8.tar.bz2).
- Lokale Werkzeuge sind Python 3.12 mit NumPy und sherpa-onnx 1.12.40 sowie FFmpeg mit libmp3lame. Der Erzeuger benötigt weder Zugangsdaten noch eine Netzwerkverbindung.

Beide Archive in einen temporären Ordner entpacken. Dort `python /Pfad/zu/Runnit/scripts/street-coach-voices.py tour race` aufrufen. Das optionale Werkzeug ersetzt die Audiodateien im Repository und erzeugt die Zeitmarken neu. Für Änderungen an den Tutorialtexten genügt `tour`. Einzelne Varianten können zeitlich abweichen. Bei Änderungen des Streckentextes die Zuordnung in `voice.ts` und die Audiodaten gemeinsam prüfen.

## Abnahme

Mit isoliertem lokalem Street-Build `node scripts/street-qa-voices.mjs` ausführen. STREET_QA_ORIGIN kann auf den lokalen Port eingestellt werden. Mit STREET_QA_OUTPUT werden zusätzlich Ansichten der Begrüßung und des Sprint-Tutorials gespeichert. Der Test prüft Auswahl, Wiedergabe, Wiederholung, Stummschaltung, 36 decodierbare MP3-Dateien und die Zeitgrenzen beider Streckenpakete. Er bewertet keine menschliche Aussprache. Natürlichkeit, zusammengesetzte Zahlen, Kopfhörer und Audiounterbrechungen auf echten Geräten bleiben separat zu prüfen.
