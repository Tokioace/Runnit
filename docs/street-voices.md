# RUNNIT · Stimmen und Sprechblasen

Zak hat eine feste deutschsprachige männliche Stimme. Zoe hat eine hellere, jünger klingende weibliche Stimme. Die Sprecherzuordnung folgt dem gewählten Coach auf diesem Gerät. Sie bleibt unabhängig von installierten Systemstimmen und deren Reihenfolge. Die Figuren und Dialoge sind RUNNIT-Originale.

Die Ansagen sind synthetisch und wurden lokal gerendert. Auf die zehn Tutorialseiten und sieben kurzen Hinweise entfallen pro Coach 17 MP3-Dateien. Die App ruft nur die gerade benötigte Ansage ab. Die Schaltfläche „Stimme an“ aktiviert die Sprachausgabe, „Nochmal“ startet die aktuelle Passage erneut. Der Lautsprecher schaltet sie aus. Bei einem Wechsel des Coaches, der Seite oder der Sichtbarkeit wird die alte Passage abgebrochen. Auf iPhones kann zunächst eine Berührung nötig sein. Die Effekte-Lautstärke und Stummschaltung bleiben maßgeblich.

Bei Street Routes lädt die App mit aktivem Audio-Coach eine zusammenhängende Datei mit 75 kurzen Sprachbausteinen für den gewählten Coach. Die zeitlichen Grenzen stehen in `src/street/motion/voiceRanges.json`. Die vorhandene Streckenlogik bestimmt Zeitpunkt und Inhalt. Die App setzt die Ansage direkt im Audiopuffer zusammen. Weder Positionen noch Zahlen, Zeitabstände oder Text werden an einen Sprachdienst gesendet. Eine verpasste Ansage wird bei verspätetem Download nicht nachgeholt. Im Sprint bleiben die kurzen Signaltöne erhalten.

## Quellen und Nachproduktion

Die Datenquellen beider Piper-Stimmen sind laut beiliegender MODEL_CARD unter CC0 veröffentlicht. Die App verteilt nur die erstellten Äußerungen. Modelle und Synthesesoftware sind keine App-Abhängigkeiten.

- Zak nutzt [Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice) mit [Thorsten medium int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-thorsten-medium-int8.tar.bz2).
- Zoe nutzt [Kerstin](https://github.com/rhasspy/dataset-voice-kerstin) mit [Kerstin low int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-kerstin-low-int8.tar.bz2).
- Lokale Werkzeuge sind Python 3.12 mit NumPy und sherpa-onnx 1.12.40 sowie FFmpeg mit libmp3lame. Der Erzeuger benötigt weder Zugangsdaten noch eine Netzwerkverbindung.

Vor der Aufnahme zeigt `python3 scripts/street-coach-voices.py --plan tour race` Dateinamen und Textvorlagen als JSON. Dafür genügt die Python-Standardbibliothek. Die Vorschau schreibt keine Dateien. `--mode street` prüft die Variante für die isolierte Webansicht. Seit V376 nutzen beide Varianten dieselbe Ansage für das Rivalen-Kapitel.

Zur Erzeugung beide Archive in einen temporären Ordner entpacken. Dort `python /Pfad/zu/Runnit/scripts/street-coach-voices.py tour race` aufrufen. Das optionale Werkzeug ersetzt die Audiodateien im Repository und erzeugt die Zeitmarken neu. Für Tutorial und Tipps genügt `tour`. `race` allein erzeugt die beiden Streckenpakete unabhängig vom Tutorial. Einzelne Varianten können zeitlich abweichen. Bei Änderungen des Streckentextes die Zuordnung in `voice.ts` und die Audiodaten gemeinsam prüfen.

### Abgleich der vorhandenen Aufnahmen

V376 verwendet für Solo und den Ghost mit gespeicherter Spur nur den zweiten Satz der vorhandenen Aufnahme. Aus `480d0198` wurden die Originaldateien vor dem GPS-Hinweis in der Sprechpause geschnitten, bei Zak nach 0,914 s und bei Zoe nach 1,154 s. Beide Ausschnitte wurden mit FFmpeg und libmp3lame bei 64 kbit/s exportiert und angehört. Der gesprochene Satz „Warte vor dem Start auf guten GPS-Empfang“ und der kürzere Bildschirmtext meinen dasselbe. Die Angabe „Du läufst allein“ entfällt. Die übrigen 34 deutschen MP3s sind unverändert.

Schritt 6 zeigt jetzt den gesprochenen Hinweis zum Crew-Chat. Die reguläre App ergänzt den Weg über Home oder den Hinweis zur Anmeldung. Die Namenssuche gibt es nur im separaten Street-Verzeichnis. Die reguläre Duellbilanz verwendet für den kurzen Hinweis stattdessen den vorhandenen Vergleich nach Distanz aus `-leaderboard.mp3`. Der Merker bleibt an die besuchte Seite gebunden.

`node --experimental-strip-types --test tests/streetCoachMute.test.mjs` prüft offline die Textvorlagen beider Modi, die von der Audiowiedergabe angefragten Pfade, die MP3-Dateiköpfe und die Zuordnung aller 150 Streckenbausteine.

## Abnahme

Mit isoliertem lokalem Street-Build `node scripts/street-qa-voices.mjs` ausführen. STREET_QA_ORIGIN kann auf den lokalen Port eingestellt werden. Mit STREET_QA_OUTPUT werden zusätzlich Ansichten der Begrüßung und des Sprint-Tutorials gespeichert. Der Test prüft Auswahl, Wiedergabe, Wiederholung, Stummschaltung, 36 decodierbare MP3-Dateien und die Zeitgrenzen beider Streckenpakete. Er bewertet keine menschliche Aussprache. Natürlichkeit, zusammengesetzte Zahlen, Kopfhörer und Audiounterbrechungen auf echten Geräten bleiben separat zu prüfen.

## Englischer Arcade-Sprecher

Die Street-Webversion hat einen eigenen Sprecher für die Wortmarke, den bewussten Einstieg über „Rennen“, den Start und das Ergebnis. Unter „Profil → Coach und Sound → Arcade-Stimme“ ist er auf diesem Gerät separat abschaltbar. Der Soundcheck bietet acht Hörproben einschließlich der Fankurve. Die Lautstärke folgt den Rennsignalen. Im Intro gilt zusätzlich der Musikschalter. Auf Street Routes gelten die bisherigen Audioeinstellungen. Browser können die erste Wiedergabe bis zur Berührung sperren.

Das US-englische Ausgangsmaterial wurde lokal mit [Piper Joe medium int8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-joe-medium-int8.tar.bz2) über sherpa-onnx 2.0.4 und phonetisch gesetzten Texten synthetisiert. Die mitgelieferte Modellkarte nennt [CC0 für den Datensatz](https://github.com/NabuCasa/voice-datasets). Die Zeilen haben jeweils eine eigene Tonhöhenkurve und Dauer. Für die ersten Fassungen kam Praat/Parselmouth zum Einsatz. Kompression, leicht verstimmte Doppelungen, kurze Echos und gefilterter Nachhall prägen den Klang. Es sind keine Aufnahmen aus fremden Spielen enthalten. Nur die fertigen zehn Clips als ein Mono-MP3 mit 22,05 kHz und 80 kbit/s liegen in der App. Beim Austausch von `public/street/voice/arcade-en.mp3` auch die Zeitmarken in `src/street/motion/announcer.ts` und die Browserprüfungen abgleichen.

Der Startton gibt die Zeit vor. „Ready“ liegt zwei Sekunden davor, „Set“ eine Sekunde davor, „Go“ auf demselben Web-Audio-Zeitpunkt. Die Ansage erhält keine Sensorwerte und hat keinen Einfluss auf Startfreigabe oder Wertung. Bei Abbruch, Tabwechsel oder Audiounterbrechung verfallen die Aufträge. Bei regulärer Übergabe darf „Go“ ausklingen. Fehlende Clips blockieren weder Start noch Signaltöne. Die Demo mit `/demo?distance=60&view=stadium&start=1` beginnt per Tastendruck und verwendet ihre eigene Vorschauzeit.

`scripts/street-qa-announcer.mjs` prüft den geladenen Ton, Startabstände, Pause, Stummschalten, Ergebnis, Titel, Menü und Einstellung. `scripts/street-qa-browser.mjs` vergleicht unter Chromium die geplanten Startzeiten von Stimme und Signal mit synthetischen Testläufen. Geräteausgabe und Bluetooth-Latenz sind damit nicht gemessen.

### Produktion der Titelansage und des Startjubels ab V13

Die vier trockenen WAV-Dateien in `scripts/street-vocals` stammen aus der oben genannten lokalen Joe-Synthese. Sie dienen nur der Offline-Produktion. `python3 scripts/street-shout.py /tmp/runnit.wav` rendert die Titelstimme mit den in Praat gemessenen Stimmimpulsen, eigener Tonhöhenkurve, kurzer Doppelung und Raumantwort. Das Skript setzt Impulse beider Silben zu einem durchgehenden Wort zusammen. Die Datei enthält ausschließlich den Ruf. Beim Mastering beginnt er im vorhandenen Sprachpaket bei 0,0400 s. Das Zeitfenster endet nach 1,2932 s einschließlich Stille. Die restlichen neun Ansagen wurden aus V12 beibehalten und nach dem Dekodieren ab 1,402 s auf identische Samplewerte geprüft.

`python3 scripts/street-opening.py /tmp` erzeugt die Fankurve aus den drei übrigen Vokalvorlagen, generierten Stimmen und Applaus. Das Intro-Instrumental bleibt unabhängig. Beide Skripte benötigen NumPy und SciPy, das zweite zusätzlich FFmpeg. Im Browser werden nur die fertigen MP3-Dateien geladen.

## Regler und laufende Ansagen

Die Ansagen und die kurze Fankurve beim Start folgen dem Regler „Rennsignale“ während der Wiedergabe. Bei Null werden auch geplante Wörter und noch ladende Audiodateien für diesen Aufruf verworfen. Wiederaufdrehen startet keine alte Ansage. `scripts/street-qa-announcer.mjs` prüft den Wechsel von 100 auf 25 und 0 Prozent in der Countdown- und der Fanvorschau. Der Browser prüft die Verstärkung der Audiosignale, nicht den Schalldruck am Lautsprecher. Für die Logo-Ansage siehe [Intro](street-intro.md).
