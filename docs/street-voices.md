# RUNNIT · Stimmen und Sprechblasen

Zak hat eine feste deutschsprachige männliche Stimme. Zoe hat eine hellere, jünger klingende weibliche Stimme. Die Sprecherzuordnung folgt dem gewählten Coach auf diesem Gerät. Sie bleibt unabhängig von installierten Systemstimmen und deren Reihenfolge. Die Figuren und Dialoge sind RUNNIT-Originale.

Die Ansagen sind synthetisch und wurden lokal gerendert. Auf die zehn Tutorialseiten und sieben kurzen Hinweise entfallen pro Coach 17 MP3-Dateien. Die App ruft nur die gerade benötigte Ansage ab. Die Schaltfläche „Stimme an“ aktiviert die Sprachausgabe, „Nochmal“ startet die aktuelle Passage erneut. Der Lautsprecher schaltet sie aus. Bei einem Wechsel des Coaches, der Seite oder der Sichtbarkeit wird die alte Passage abgebrochen. Auf iPhones kann zunächst eine Berührung nötig sein. Die Effekte-Lautstärke und Stummschaltung bleiben maßgeblich.

Bei Street Routes lädt die App mit aktivem Audio-Coach eine zusammenhängende Datei mit 75 kurzen Sprachbausteinen für den gewählten Coach. Die zeitlichen Grenzen stehen in `src/street/motion/voiceRanges.json`. Die vorhandene Streckenlogik bestimmt Zeitpunkt und Inhalt. Die App setzt die Ansage direkt im Audiopuffer zusammen. Weder Positionen noch Zahlen, Zeitabstände oder Text werden an einen Sprachdienst gesendet. Eine verpasste Ansage wird bei verspätetem Download nicht nachgeholt. Im Sprint bleiben die kurzen Signaltöne erhalten.

## Quellen und Nachproduktion

Die Datenquellen beider Piper-Stimmen sind laut beiliegender MODEL_CARD unter CC0 veröffentlicht. Die App verteilt nur die erstellten Äußerungen. Modelle und Synthesesoftware sind keine App-Abhängigkeiten.

- Zak nutzt [Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice) mit [Thorsten medium int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-thorsten-medium-int8.tar.bz2).
- Zoe nutzt [Kerstin](https://github.com/rhasspy/dataset-voice-kerstin) mit [Kerstin low int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-kerstin-low-int8.tar.bz2).
- Lokale Werkzeuge sind Python 3.12 mit NumPy und sherpa-onnx 1.12.40 sowie FFmpeg mit libmp3lame. Der Erzeuger benötigt weder Zugangsdaten noch eine Netzwerkverbindung.

Beide Archive in einen temporären Ordner entpacken. Dort `python /Pfad/zu/Runnit/scripts/street-coach-voices.py tour race` aufrufen. Das optionale Werkzeug ersetzt die Audiodateien im Repository und erzeugt die Zeitmarken neu. Für Änderungen an den Tutorialtexten genügt `tour`. Einzelne Varianten können zeitlich abweichen. Bei Änderungen des Streckentextes die Zuordnung in `voice.ts` und die Audiodaten gemeinsam prüfen.

## Abnahme

Mit isoliertem lokalem Street-Build `node scripts/street-qa-voices.mjs` ausführen. STREET_QA_ORIGIN kann auf den lokalen Port eingestellt werden. Mit STREET_QA_OUTPUT werden zusätzlich Ansichten der Begrüßung und des Sprint-Tutorials gespeichert. Der Test prüft Auswahl, Wiedergabe, Wiederholung, Stummschaltung, 36 decodierbare MP3-Dateien und die Zeitgrenzen beider Streckenpakete. Er bewertet keine menschliche Aussprache. Natürlichkeit, zusammengesetzte Zahlen, Kopfhörer und Audiounterbrechungen auf echten Geräten bleiben separat zu prüfen.

## Englischer Arcade-Sprecher

Die Street-Webversion hat einen eigenen Sprecher für die Wortmarke, den bewussten Einstieg über „Rennen“, den Start und das Ergebnis. Unter „Profil → Coach und Sound → Arcade-Stimme“ ist er auf diesem Gerät separat abschaltbar. Der Soundcheck bietet sechs Hörproben. Die Lautstärke folgt den Rennsignalen. Im Intro gilt zusätzlich der Musikschalter. Auf Street Routes gelten die bisherigen Audioeinstellungen. Browser können die erste Wiedergabe bis zur Berührung sperren.

Das US-englische Ausgangsmaterial wurde lokal mit [Piper Joe medium int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-joe-medium-int8.tar.bz2) über sherpa-onnx 2.0.4 und phonetisch gesetzten Texten synthetisiert. Die mitgelieferte Modellkarte nennt [CC0 für den Datensatz](https://github.com/NabuCasa/voice-datasets). Jede Zeile hat eine eigene Tonhöhenkurve und Dauer über Praat/Parselmouth. Kompression, leicht verstimmte Doppelungen, kurze Echos und gefilterter Nachhall prägen den Klang. Es sind keine Aufnahmen aus fremden Spielen enthalten. Nur die fertigen zehn Clips als ein Mono-MP3 mit 22,05 kHz und 80 kbit/s liegen in der App. Beim Austausch von `public/street/voice/arcade-en.mp3` auch die Zeitmarken in `src/street/motion/announcer.ts` und die Browserprüfungen abgleichen.

Der Startton gibt die Zeit vor. „Ready“ liegt zwei Sekunden davor, „Set“ eine Sekunde davor, „Go“ auf demselben Web-Audio-Zeitpunkt. Die Ansage erhält keine Sensorwerte und hat keinen Einfluss auf Startfreigabe oder Wertung. Bei Abbruch, Tabwechsel oder Audiounterbrechung verfallen die Aufträge. Bei regulärer Übergabe darf „Go“ ausklingen. Fehlende Clips blockieren weder Start noch Signaltöne. Die Demo mit `/demo?distance=60&view=stadium&start=1` beginnt per Tastendruck und verwendet ihre eigene Vorschauzeit.

`scripts/street-qa-announcer.mjs` prüft den geladenen Ton, Startabstände, Pause, Stummschalten, Ergebnis, Titel, Menü und Einstellung. `scripts/street-qa-browser.mjs` vergleicht unter Chromium die geplanten Startzeiten von Stimme und Signal mit synthetischen Testläufen. Geräteausgabe und Bluetooth-Latenz sind damit nicht gemessen.
