# RUNNIT · Entwicklungsnachweise V173 bis V259

Aus der Übergabe zu V259. Die Einträge beschreiben ihre jeweiligen Zwischenstände. Aktuelle Entscheidungen und noch offene Abnahmen stehen in [AGENTS.md](../../AGENTS.md) und im [Integrationsstand](../street-rivals-status.md).

## Regulärer Einstieg und Upgrade

V173 (`7f3442b2`) enthält den [Upgrade-Test](../street-qa.md#regulärer-einstieg-ab-v173) und den ersten regulären Weg für angemeldete Konten von Home über Solo/Ghost ins Profil. Nur synthetisch geprüft. Der lokale Ghost ist nach Konto, Dienst und Distanz getrennt. Klassischer Einstieg über `/home?classic=1` und `/ghost-run?classic=1`.

V174 (`271ed5c4`) ergänzt den Distanztest, isoliertes PostgreSQL, den Clientabgleich für den Mischbetrieb mit 951 und 1v1 von der wiederhergestellten Lobby bis zum Abbruch. [Risiko bei Realtime ohne Clientmerkmal](../street-qa.md#gemischte-geräte-und-wiederaufnahme-ab-v174) vor Rollout nachweisen.

V175 (`cda0ce2a`) enthält [Konkurrenzprüfung und 1v1-Ergebnis](../street-qa.md#duellabschluss-ab-v175) für den regulären Einstieg.

V176 (`40055e45`) ergänzt [lokale Streckenentwürfe](../street-qa.md#streckenplanung-ab-v176) mit Kontotrennung, manueller Skizze und optionaler Fußwegsuche.

V177 löst die V176-Speicherregel nach dem CodeQL-Hinweis #88 ab. Lokale Entwürfe bestehen ausschließlich innerhalb der aktiven Anmeldung im Arbeitsspeicher. [Prüfung](../street-qa.md#streckenschutz-ab-v177).

V172 dokumentiert den damaligen Entwicklungsstand.

V178 integriert das reguläre Home, die Modusauswahl und die persönliche Bilanz mit dem V172-Design. [Vergleich und aktueller Schemazustand](../street-qa.md#bildvergleich-ab-v178). Der private Streckenvertrag ist nur isoliert geprüft.

V179 verbindet [Profil, Runner DNA, Intro, Creator und private Streckenversionen](../street-qa.md#profil-und-studio-ab-v179) mit dem regulären Einstieg.

V180 ergänzt [Anmeldung und ungewertetes GPS-Streckentraining](../street-qa.md#anmeldung-und-streckentraining-ab-v180).

V181 übernimmt [Gastansicht und Duellkarte](../street-qa.md#gast-und-duellkarte-ab-v181).

V182 ergänzt [Wiederholungen für bestätigte Sprints und Duelle](../street-qa.md#rennwiederholung-ab-v182).

V183 integriert [Kontosperre im Streckentraining und V172-Rangliste](../street-qa.md#streckentraining-und-rangliste-ab-v183). Beide Browserprüfungen sowie den GPS-Ausfall beim Duell wiederholen. Die neuen RPCs sind nur Kandidaten.

V184 integriert [Kontakte nach bestätigten Duellen](../street-qa.md#kontakte-ab-v184).

V185 ergänzt [private Textnachrichten](../street-qa.md#privater-textchat-ab-v185). SQL- und Browserabnahmen sowie Meldefunktion und Moderation vor Aktivierung prüfen.

V186 übernimmt [das V172-Intro beim Gaststart](../street-qa.md#gaststart-ab-v186).

V187 verlangt [beide Simulatorbilder](../street-qa.md#simulatorstart-ab-v187). Der [manuelle Simulatorlauf](../street-qa.md#simulator-und-replay-ab-v195) für V192 bestand. Die visuelle Geräteprüfung bleibt separat.

V188 ergänzt [Meldeschutz](../street-qa.md#meldeschutz-ab-v188) mit gesperrter Voreinstellung. Zuständigkeit, Löschlauf und Abnahme bleiben offen.

V189 nutzt die [gemeinsame Zielansicht](../street-qa.md#sprintziel-ab-v189) für Solo und Ghost.

V190 ergänzt [iOS-Teilen der Zeitkarte](../street-qa.md#zeitkarte-ab-v190).

V191 sichert den [Duellnachweis und Bildvergleich](../street-qa.md#duellnachweis-ab-v191).

V192 übernimmt [1v1-Ziel und Zeitkarte](../street-qa.md#1v1-ziel-ab-v192). Chat-Nachtest bestanden.

V193 schützt die [Wiederaufnahme](../street-qa.md#wiederaufnahme-ab-v193) vor fehlerhaften Distanzen und geänderten Teilnehmern.

V194 ergänzt [private Terminabstimmung](../street-qa.md#private-termine-ab-v194) als Kandidat. Kein Start durch eine Zusage. Keine private Einladung als offenes Event anlegen.

V195 zeigt das direkte Replay.

V196 korrigiert den [Platz für Home](../street-qa.md#platz-für-home-ab-v196). Der zweite Offline-Simulatorlauf bestätigt die Korrektur.

V197 schützt offene Zielmeldungen vor Solo/Ghost.

V198 ergänzt den [privaten Check-in](../street-qa.md#privater-check-in-ab-v198) als Kandidat. Zwei Ankünfte eröffnen nur die Lobby.

V199 prüft parallele Zugriffe in PostGIS sowie die echte Standortverweigerung im [Offline-Simulator](../street-qa.md#gesperrter-standort-im-offline-simulator).

V200 [Revanche und Realtime](../street-qa.md#revanche-und-realtime-ab-v200) am regulären Einstieg. Immer nur das bestätigte Kontaktpaar und dessen aktive Distanz in den Planer übernehmen. Keine Anfrage beim Öffnen.

V201 prüft die [unterbrochene Zielbestätigung aus 951](../street-qa.md#unterbrochene-zielbestätigung-beim-update-ab-v201) über den Webbuild-Wechsel. Der [V201-Simulatorlauf](https://github.com/Tokioace/Runnit/actions/runs/49253632794) bestätigt die korrigierte Sensor-Diagnose bei verweigertem Standort.

V203 ergänzt einen [Offline-Wechsel von 951](../street-qa.md#simulator-und-speicherwechsel-ab-v203). [Wechsel ohne Deinstallation bestanden](https://github.com/Tokioace/Runnit/actions/runs/49256528817), synthetischer Schlüssel, Webspeicher und Gastansicht. Authentifizierte Sitzung und signierte Installation offen.

V204 [Streckensuche](../street-qa.md#streckensuche-ab-v204) für private Versionen und Entwürfe.

V205 [Ghost im Streckentraining](../street-qa.md#ghost-im-streckentraining-ab-v205) nur nach Einwilligung, nur für die Sitzung und ohne Wertung.

V206 [Höhenprofil](../street-qa.md#höhenprofil-ab-v206) nur nach explizitem Abruf.

V207 trennt [Simulatorprüfcode](../street-qa.md#paketgrenze-ab-v207) schon beim Webbuild ab.

V208 [60-m-1v1](../street-qa.md#zwei-konten-ab-v208) nur synthetisch bestätigt.

V209 [isolierte Revancheprobe](../street-qa.md#revancheprobe-ab-v209) in CI bestanden.

## Spätere Nachweise in der Reihenfolge der Übergabe

V259 [Öffentliche Zeiten und Vergleiche](../street-qa.md#öffentliche-zeiten-und-vergleiche-ab-v259)

V258 [Streckenvorschau](../street-qa.md#streckenvorschau-ab-v258)

V257 [Coach nach dem Laden](../street-qa.md#coach-nach-dem-laden-ab-v257)

V256 [Private Auswahl im Zeitvergleich](../street-qa.md#private-auswahl-im-zeitvergleich-ab-v256)

V255 [Profil bis zum Dock](../street-qa.md#profil-bis-zum-dock-ab-v255)

V254 [Navigation beim Laden](../street-qa.md#navigation-beim-laden-ab-v254)

V253 [Stabile Sprint- und DNA-Auswahl](../street-qa.md#stabile-sprint--und-dna-auswahl-ab-v253)

V252 [Zielansicht und Zeitkarte](../street-qa.md#zielansicht-und-zeitkarte-ab-v252)

V251 [Creator nach dem iOS-Upgrade](../street-qa.md#creator-nach-dem-ios-upgrade-ab-v251)

V250 [Zeitkarte für Street Routes](../street-qa.md#zeitkarte-für-street-routes-ab-v250)

V249 [Trainingsziel in Street Routes](../street-qa.md#trainingsziel-in-street-routes-ab-v249)

V248 [Streckenfreigaben im gemeinsamen Upgrade-Test](../street-qa.md#streckenfreigaben-im-gemeinsamen-upgrade-test-ab-v248)

V247 [Ranglistenfreigabe aus der Runner DNA](../street-qa.md#ranglistenfreigabe-aus-der-runner-dna-ab-v247)

V246 [Gastprofil und lokaler Creator](../street-qa.md#gastprofil-und-lokaler-creator-ab-v246)

V245 [Private Strecken nach dem iOS-Upgrade](../street-qa.md#private-strecken-nach-dem-ios-upgrade-ab-v245)

V244 [Streckencodes und Trainingszugriff](../street-qa.md#streckencodes-und-trainingszugriff-ab-v244)

V243 [Widerruf beim Trainingsstart](../street-qa.md#widerruf-beim-trainingsstart-ab-v243)

V242 [Freigaben für Street Routes](../street-qa.md#freigaben-für-street-routes-ab-v242)

V241 [Zielzeit und Streckenende](../street-qa.md#zielzeit-und-streckenende-ab-v241)

V240 [Bestätigung beim Duellabschluss](../street-qa.md#bestätigung-beim-duellabschluss-ab-v240)

V239 [Vom Sprint zu Street Routes](../street-qa.md#vom-sprint-zu-street-routes-ab-v239)

V238 [Sitzungswechsel im Rennen](../street-qa.md#sitzungswechsel-im-rennen-ab-v238)

V237 [Verbindliche Duellzuordnung](../street-qa.md#verbindliche-duellzuordnung-ab-v237)

V236 [Zielzeit bei Netzwechsel](../street-qa.md#zielzeit-bei-netzwechsel-ab-v236)

V235 [Widerruf beim privaten Check-in](../street-qa.md#widerruf-beim-privaten-check-in-ab-v235)

V234 [Knappe Zeiten im Profil](../street-qa.md#knappe-zeiten-im-profil-ab-v234)

V233 [Von Runner DNA zum Lauf](../street-qa.md#von-runner-dna-zum-lauf-ab-v233)

V232 [Profil nach dem Zieleinlauf](../street-qa.md#profil-nach-dem-zieleinlauf-ab-v232)

V231 [Sichtprüfung beim Konto-Upgrade](../street-qa.md#sichtprüfung-beim-konto-upgrade-ab-v231)

V230 [Standortsuche im Sprint](../street-qa.md#standortsuche-im-sprint-ab-v230)

V229 [60 m im bestehenden Ranglistensystem](../street-qa.md#60-m-im-bestehenden-ranglistensystem-ab-v229)

V228 [Rollen und Standardrechte](../street-qa.md#rollen-und-standardrechte-ab-v228)

V227 [Private Schnittstellen und Simulatornachweis](../street-qa.md#private-schnittstellen-und-simulatornachweis-ab-v227)

V226 [Aktive Sprintdistanzen](../street-qa.md#aktive-sprintdistanzen-ab-v226)

V225 [Ranglistenfreigabe](../street-qa.md#ranglistenfreigabe-ab-v225) direkt erreichbar. [V221-Simulator](../street-qa.md#ios-upgrade-auf-v221) mit synthetischer SDK-Anmeldung aus 951 und sechs sichtbaren Aufnahmen bestanden.

V224 [Bestandsdaten vor dem 60-m-Upgrade](../street-qa.md#bestandsdaten-vor-dem-60-m-upgrade-ab-v224) im isolierten PostGIS geprüft.

V223 [Optionale iOS-Haptik](../street-qa.md#optionale-ios-haptik-ab-v223) außerhalb der laufenden Messung.

V222 [Gemeinsame Rivalenprobe](../street-qa.md#gemeinsame-rivalenprobe-ab-v222) nur in isoliertem PostGIS mit Rollback.

V221 [Simulatorbilder](../street-qa.md#simulatorbilder-ab-v221) vor Bestätigung auf Ladezustände prüfen.

V220 [Meine Rennen](../street-qa.md#meine-rennen-ab-v220) im regulären Konto.

V219 [Anmeldung aus 951](../street-qa.md#anmeldung-aus-951-ab-v219) isoliert vor dem Austausch der App. Im Kandidaten keine Anmeldung nachsetzen.

V218 [Sitzungswechsel und iOS-Nachweis](../street-qa.md#sitzungswechsel-ab-v218). Auch die begrenzte Laufhistorie ist an die Sitzung gebunden.

V214 hat das 951-Upgrade und die Kontostartseite erreicht, die Bestätigung für Sprint fehlt.

V217 [Crew-Chat](../street-qa.md#crew-chat-ab-v217) im regulären Einstieg. Separater SQL-Kandidat mit standardmäßig gesperrter Moderationsfreigabe.

V216 [Crew-Namen melden](../street-qa.md#crew-namen-melden-ab-v216) schließt die Titelanzeige für Mitglieder ohne separat freigegebenen Meldebetrieb.

V215 [EXPLORER](../street-qa.md#explorer-ab-v215) nur bei gemerktem Training in der laufenden Sitzung.

V214 [Kaltstartdiagnose](../street-qa.md#kaltstart-von-951-ab-v214) für den fehlenden Vorgängernachweis im Offline-Simulator.

V213 [Startseite und Bildvergleich](../street-qa.md#startseite-und-bildvergleich-ab-v213) mit pixelidentischer Home- und Sprintansicht in zwei Browsergrößen beim leeren Testkonto.

V212 [Crew-Mitgliedschaft](../street-qa.md#private-crews-ab-v212) als isolierter Kandidat ohne Gruppenchat oder Teamwertung. Meldeweg für Crew-Namen und Sichtbarkeit gegenseitiger Beziehungen vor echter Freigabe klären.

V211 [private Termine](../street-qa.md#privater-kalender-ab-v211) nutzt die reguläre Sitzung und liest jede Auswahl vor Aktionen neu ein. SQL nur isoliert prüfen.

V210 [Kontostart im Simulator](../street-qa.md#kontostart-ab-v210) vorbereitet. Der 951-Wechsel und die spätere SDK-Sitzung sind getrennte Nachweise.

V202 [Postfach](../street-qa.md#privates-postfach-ab-v202) als Kandidat. Home erhält nur Summen, keine privaten Nachrichten oder fremden Lesestände. Signierung und echte Gerätebedienung bleiben offen.
