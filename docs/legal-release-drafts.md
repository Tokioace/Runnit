# RUNNIT — rechtliche Dokumente, Arbeitsentwurf (nicht veröffentlichen)

Die folgenden Texte sind eine redaktionelle Grundlage, keine bestätigte Datenschutzerklärung und keine Rechtsberatung. Die Betreiberidentität, Verträge, tatsächlichen Produktionsprozesse und Speicherfristen fehlen. Änderungen aus db/release-candidates sind ausdrücklich nicht als bereits aktiv beschrieben.

## Datenschutzerklärung (Entwurf)

### Verantwortlicher und Kontakt
[OFFEN: vollständiger Name/Firma, ladungsfähige Anschrift, E-Mail, gegebenenfalls Datenschutzbeauftragter und Vertreter]. Diese Angaben müssen vor Veröffentlichung ergänzt werden.

### Konto und Anmeldung
RUNNIT bietet einen Gastzugang und kontogebundene Funktionen an. Bei Registrierung/Anmeldung werden E-Mail-Adresse, Auth-Kennung, Anmeldedaten, Sitzungsinformationen und Anzeigename verarbeitet. Supabase Auth übernimmt die technische Anmeldung. Der Web-Code bietet Apple, Google und Facebook über Supabase OAuth an; tatsächlich aktivierte Anbieter und deren Konfiguration sind separat zu prüfen. Auf iOS erfolgt die Anmeldung mit E-Mail-Adresse und Passwort oder für bestehende Konten mit einem sechsstelligen E-Mail-Code. Die App unterstützt derzeit keine externen OAuth-Rücksprünge. Die Abmeldung über Supabase Auth ist nicht gleichbedeutend mit Widerruf von Anbieterberechtigungen oder Löschung von beim Anbieter gespeicherten Daten. [OFFEN: tatsächlich freigegebene Anbieter, Empfänger, Rechtsgrundlagen, Aufbewahrung, Übermittlungsbedingungen und anbieterspezifischer Widerruf].

### Profil, Training und Laufmessung
Optionale Profilinformationen (z. B. Körpermaße, Bio, Ausrüstung, Ziele), Trainingspräferenzen und Kalibrierungsinformationen können kontogebunden gespeichert werden. Bei Rennen werden GPS- und Bewegungssensordaten zur Messung von Zeit, Distanz, Schritten, Geschwindigkeit und weiteren Messwerten verwendet, abhängig von Berechtigungen und Gerät. Private Ghost-Run-Zusammenfassungen können im Konto gespeichert werden; Diagnoseexporte für Ghost/Solo und 1v1 werden nur auf Nutzeraktion lokal erzeugt. Die native Teilfunktion legt geschützte temporäre Dateien in einem eigenen App-Verzeichnis an, entfernt sie bei Abschluss/Fehler und bereinigt dort zurückgebliebene Dateien beim nächsten Prozessstart mit geladenem Sensor-Plugin. Dies gilt für den neuen Verzeichnispfad; alte temporäre Dateien aus früheren Builds, vom Nutzer gespeicherte/geteilte Kopien und Betriebssystem-Backups sind davon nicht erfasst. Browser-Downloads und vom Nutzer gewählte Share-Ziele haben eigene Aufbewahrung. Die Messung ist experimentell. [OFFEN: Rechtsgrundlage je Verarbeitung, Bewertung möglicher Gesundheitsdaten nach Art. 9 DSGVO, Datenminimierung, Aufbewahrung, Löschkonzept und tatsächliche Sensoren der nativen Version].

Wenn du ein abgeschlossenes Solo- oder Ghost-Training im Konto speicherst, merkt sich die App auf diesem Gerät für bis zu drei Speicheranfragen pro Konto die Konto- und Laufkennung, den Zeitpunkt, einen Prüfwert und ob ein Beschleunigungswert enthalten war. Dieser Vermerk enthält keine GPS-Spur und keine einzelnen Messwerte. Damit kann die App nach einem Neustart prüfen, ob der Lauf angekommen ist. Sie entfernt den Vermerk bei eindeutiger Antwort oder nach 24 Stunden beim nächsten Zugriff im selben Konto.

Beim Sprint ist die Speicherung im Konto anfangs ausgewählt. Nach bestätigter Kontospeicherung kann der beste geeignete Ghost pro Konto und Distanz auf diesem Gerät verbleiben. Er enthält die Laufzeit und eine Folge von Zeit- und Distanzwerten ohne GPS-Koordinaten. Du kannst ihn im Sprintmenü separat entfernen. Die Abmeldung löscht ihn nicht. Auch das Aussehen deines Runners und die Vorschaubilder sind lokal dem Konto zugeordnet. Beim freiwilligen Sichern des Looks im Konto speichert Supabase die Auswahl in den Auth-Metadaten.

Bei der freiwilligen Freigabe einer Zeitkarte erzeugt die App ein Bild mit Disziplin, Zeit und gegebenenfalls Distanz. Sie zeichnet darauf keine Namen, Kontokennungen oder Standortspuren. Du wählst das Ziel der Weitergabe im Teilen-Menü. Empfänger können Kopien behalten. Die Zeitkarte ist vom ausführlicheren Diagnoseexport getrennt.

### Karte, Standort und Veranstaltungen

Wenn du bei einem Duell in deiner Nähe suchst, übermittelt RUNNIT die geografische Breite und Länge sowie den Suchradius an Supabase. Das kann auch in der Listenansicht geschehen. Beim Erstellen einer Herausforderung speichert RUNNIT den gewählten Veranstaltungsort. Andere angemeldete Runner können den Ort einer offenen Herausforderung sehen. Beim Laden der Karte erhält OpenFreeMap über tiles.openfreemap.org Anfragen für den dargestellten Kartenausschnitt. Dieser kann Rückschlüsse auf deinen Aufenthaltsort zulassen.

Weitere Standortfunktionen hängen von deiner Auswahl und den freigeschalteten Diensten ab. Die Anbieter erhalten bei einem Abruf auch technische Verbindungsdaten wie die IP-Adresse.

- Wenn du das Wetter einschaltest, ruft die App bei Open-Meteo Modellwerte für die auf 0,1° gerundete Kartenmitte ab. Das kann deinen ungefähren Standort oder eine andere betrachtete Gegend erkennen lassen. Die Anfrage enthält weder Konto noch Strecke. Die App hält nur die zuletzt abgerufene Rasterzelle mit Wetterwerten im Arbeitsspeicher. Sichtbare Karten können den Wert bei Gebietswechsel und nach 15 Minuten aktualisieren.
- Wenn du das Geländerelief einschaltest, lädt die App Höhenkacheln von Amazon Web Services. Die Kachelkennungen lassen auf den Kartenausschnitt und gegebenenfalls auf die ungefähre Lage privater Strecken schließen. Die App sendet dabei keine Wegpunktliste und keine Kontokennung. Das getrennte Höhenprofil im Editor bleibt eine eigene Abfrage.
- Wenn du Stadtdetails einschaltest, ruft die App ab Zoomstufe 16 zusätzliche Kartendaten bei Overpass (overpass-api.de) ab. Der Dienst erhält deine IP-Adresse und die Grenzen eines Ausschnitts um die auf 0,01° gerundete Kartenmitte. Daraus kann deine ungefähre Position oder eine andere betrachtete Gegend erkennbar sein. Die Stadt- und Streckenkarte fragen dafür zusammen höchstens einmal pro Minute an. Die App hält die zusätzlichen Kartendaten nur im Arbeitsspeicher. Bis zum Ende dieser Minute können beide Karten den zuletzt geladenen Ausschnitt innerhalb derselben Anmeldung erneut verwenden. Wenn du die Stadtdetails ausschaltest oder dich abmeldest, verwirft die App diesen Zwischenspeicher.
- Alle drei Einstellungen sind anfangs ausgeschaltet. Du kannst sie im Wettermenü der Stadtkarte für dein Konto auf diesem Gerät getrennt ein- und ausschalten.

- Die Bahnsuche sendet den auf zwei Nachkommastellen gerundeten Suchort an den OpenStreetMap-Dienst Overpass (overpass-api.de). Auch der gerundete Ort kann personenbezogen sein. Das Öffnen einer Bahnkarte lädt Kartendaten von OpenFreeMap.
- In Street Routes kannst du Start, Wegpunkte und Ziel selbst setzen. Wenn du einen Fußweg berechnen lässt, stehen die gewählten Koordinaten mit sechs Nachkommastellen in der Anfrage an FOSSGIS (routing.openstreetmap.de). Beim Abruf des Höhenprofils erhält Amazon Web Services bis zu acht Kennungen von Kartenkacheln (s3.amazonaws.com). Diese verraten die ungefähre Lage der Strecke.
- Bei einer privaten Streckenspeicherung im Konto verarbeitet Supabase unter anderem den Namen und die Punkte der Strecke sowie ihre Länge. Die App merkt sich lokale Trainingszeiten und gegebenenfalls die zugehörigen Fortschrittswerte im Arbeitsspeicher der laufenden Sitzung. Die Freigabe von Strecken für andere ist ein eigener, derzeit für die interne Geräte-Beta gesperrter Vorgang.
- Die optionale regionale Ranglistensuche nutzt Photon (photon.komoot.io). Sie sendet den Suchtext und gegebenenfalls das Länderkürzel oder auf drei Nachkommastellen gerundete Koordinaten. Im Profil wird die Suche bewusst ausgelöst. Die regionale Ansicht kann den Ort auch automatisch bestimmen, wenn du diese Funktion auf dem Gerät aktiviert und der Standortnutzung bereits zugestimmt hast. Du kannst die automatische Ortung deaktivieren. Die App kann bis zu 64 Suchergebnisse pro Suchinstanz für fünf Minuten wiederverwenden. Der Ablauf dieser Zeit garantiert keine sofortige Löschung im Arbeitsspeicher.

[OFFEN: aktivierte Dienste je Build einschließlich Kartenressourcen und regionaler Ranglisten, Betreiber, Auslöser bei Gast und Konto, Rechtsgrundlagen, IP- und Standortverarbeitung, Verträge, Länder, Speicherfristen und Vermeidung unnötiger Standortübermittlungen].

### Kontakte, Crews und Meldungen

Sofern diese Funktionen verfügbar sind, verarbeitet Supabase Kontaktanfragen, Einladungen, Mitgliedschaften, Nachrichteninhalte, Absender, Zeitangaben und bei Direktnachrichten den Lesestand. Neue Crew-Mitglieder können frühere Beiträge sehen. Wenn du eine Nachricht meldest, erhält die Moderation den gemeldeten Inhalt, den Grund und die betroffenen Kontokennungen. Gemeldete Inhalte können auch nach dem Ende eines Kontakts zur Prüfung aufbewahrt werden. Eine Kontaktsperre betrifft Anfragen und Nachrichten. Duelle und Ranglisten können weiterhin sichtbar bleiben.

[OFFEN: tatsächliche Freischaltung, Moderationszugriff und Zuständigkeit nachweisen. Die angekündigte Aufbewahrung gemeldeter Inhalte von bis zu 30 Tagen, die Löschung bei Kontaktende oder Crew-Austritt sowie Ausnahmen und Backups mit dem betriebenen System abgleichen. Vor der Aktivierung gemeinsamer Replays müssen Inhalt, Einwilligung beider Seiten, Widerruf, Aufbewahrung und tatsächliche Bereinigung separat geprüft und beschrieben werden.]

### Ranglisten und Gegner
Freiwillig freigegebene Beta-Ranglisten zeigen Anzeigenamen und sportliche Ergebnisse. Duellteilnehmer können die hierfür vorgesehenen Ergebnisdaten des Gegners sehen. Die Freigabe kann im Profil geändert werden. Der öffentliche Ghost-Ranking-Code muss separat auf seine tatsächliche Datenfreigabe geprüft werden; nicht pauschal behaupten, alle Ergebnisse seien nur opt-in. Die Beta-Messung ist keine unabhängige Leistungszertifizierung.

### Hosting, technische Daten und lokale Speicherung
Vercel hostet die Webanwendung, Supabase verarbeitet Auth- und App-Daten. Technische Verbindungsinformationen können bei Nutzung der Dienste anfallen. Web/PWA speichert die Supabase-Anmeldesitzung im Browser; die native iOS-App nutzt den gerätegebundenen, nicht synchronisierten Keychain-Speicher (Zugriff bei entsperrtem Gerät). Bei fehlender nativer Bridge wird nur flüchtiger Arbeitsspeicher verwendet; alte native WebView-Auth-Einträge werden bestmöglich einzeln entfernt, nicht übernommen. Gastmodus und gegebenenfalls ausstehende Rennergebnisse werden lokal gespeichert. Die Wiederherstellung ausstehender 1v1-Ergebnisse ist auf vier Stunden ab lokalem Messstart begrenzt. Ungültige oder abgelaufene accountgebundene Finish-Einträge werden bestmöglich beim nächsten Dokumentstart oder beim Lesen entfernt; gültige Einträge anderer Konten bleiben unverändert. Ohne erneuten Start oder Zugriff, bei gesperrtem Speicher oder konkurrierenden Browserzugriffen ist dies keine garantierte physische Löschung zum Fristablauf. Die separat gespeicherte accountgebundene aktive Duell-ID hat keine eigene Zeitfrist: ungültige Werte werden beim nächsten Dokumentstart bestmöglich entfernt, gültige Hinweise nach bestätigtem Abbruch, Schließen des bestätigten Ergebnisses oder dem ausdrücklich abgesicherten Ersatz durch ein anderes bestätigtes Duell. Ein fehlender oder durch Zugriffsschutz unsichtbarer Datensatz allein führt nicht zur Entfernung. [OFFEN: tatsächliche technische Logs, SMTP-Dienst, Cookies/Endgerätezugriff, Fristen, Empfänger, Drittlandübermittlungen, Verträge und weitere eingebundene Dienste].

### Rechtsgrundlagen, Aufbewahrung, Datenübermittlungen
[OFFEN: zweckbezogene Rechtsgrundlagen nach Art. 6 DSGVO, ggf. Art. 9, berechtigte Interessen, Pflicht/Freiwilligkeit der Bereitstellung und Folgen, konkrete Fristen oder Kriterien, Empfänger, Drittlandübermittlungen und Garantien]. Keine pauschale Einwilligungsbehauptung aus der Browser-Berechtigung ableiten.

### Rechte und Löschung
Betroffene können nach Maßgabe der DSGVO Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch verlangen; eine auf Einwilligung gestützte Verarbeitung kann für die Zukunft widerrufen werden. Ein Beschwerderecht besteht bei einer Datenschutzaufsichtsbehörde. [OFFEN: erreichbarer Kontakt, zuständige Behörde, tatsächliche Lösch- und Auskunftsprozesse, Umgang mit Backups und gemeinsamem Rennverlauf]. Die in der Entwicklung befindliche Kontolöschung ist noch nicht freigeschaltet. [OFFEN: automatisierte Entscheidungen, Altersgruppe und tatsächlich geltende Regeln].

## Nutzungsbedingungen (Entwurf)

### Angebot
RUNNIT ist eine digitale Lauf- und Sprint-Challenge-Anwendung. Beta-Messungen können ungenau sein und ersetzen keine amtliche oder medizinische Messung. Es wird keine bestimmte Messgenauigkeit oder Wettkampfzulassung zugesichert.

### Sichere Nutzung
Nur an geeigneten, sicheren Orten laufen und Verkehrsregeln sowie Rechte anderer beachten. Nicht während des Laufens auf das Display schauen oder Rennen in gefährlichen Bereichen veranstalten. Keine Manipulation von Messungen, kein Missbrauch fremder Konten und keine Belästigung anderer Nutzer.

### Konto und Ranglisten
Zugangsdaten schützen. Ergebnisse können nach den tatsächlich freigegebenen Regeln öffentlich erscheinen; Manipulationsverdacht darf nicht als sicherer Betrugsnachweis behandelt werden. [OFFEN: faire Sanktionen, Einspruch, Moderationsverfahren, altersbezogene Regeln und Löschprozess].

### Vertrag und Verfügbarkeit
[OFFEN: Vertragspartner, Vertragsabschluss, Laufzeit/Kündigung, kostenlose oder kostenpflichtige Funktionen, Verbraucherinformationen, Haftung unter Beachtung zwingender gesetzlicher Rechte, ggf. Widerruf, anwendbares Recht, Support und Änderungen]. Keine pauschalen Haftungsausschlüsse oder Verzichtserklärungen.

## Impressum (Entwurf)
[OFFEN: Name/Firma, Anschrift, elektronische Kontaktmöglichkeit und weitere tatsächlich einschlägige Pflichtangaben nach § 5 DDG; prüfen, ob weitere Vorschriften anwendbar sind].

## Quellen zur Prüfung (25.11.2026)
- DSGVO insbesondere Art. 5, 6, 9, 12–22: https://eur-lex.europa.eu/eli/reg/2016/679/oj
- DDG § 5: https://www.gesetze-im-internet.de/ddg/__5.html
- Apple Review Guidelines 5.1.1: https://developer.apple.com/app-store/review/guidelines/
- Apple Privacy Details: https://developer.apple.com/app-store/app-privacy-details/

## Freigabe und App-Store-Einreichung
1. Verantwortlichen und Supportkontakt bestätigen, reale Produktionsdatenflüsse einschließlich Kartenanbieter/SMTP/Logs prüfen, Rechtsgrundlagen und Fristen festlegen und rechtlich prüfen lassen.
2. Drei freigegebene Texte in VITE_APPROVED_LEGAL_PAGES_JSON als JSON mit version, privacy, terms, imprint hinterlegen; jede Seite hat title und sections mit heading/body. Keine Zugangsdaten oder nicht öffentliche Informationen in VITE_ Variablen. VITE_LEGAL_PAGES_ENABLED=true erst nach expliziter Inhaltsfreigabe setzen. Der Parser prüft nur Struktur und typische Platzhalter, nicht Rechtmäßigkeit. Der Vite-Build bricht bei explizit aktivierten, aber fehlenden oder strukturell ungültigen Rechtsseiten ab; bei deaktivierter Funktion bleiben reguläre Beta-/Native-Preview-Builds möglich. Die Build-Sperre ist kein Ersatz für die tatsächliche rechtliche Freigabe.
3. /privacy, /terms und /imprint in einem öffentlichen Build ohne Login und auf iPhone testen; öffentliche Privacy- und Support-URL in App Store Connect hinterlegen. Die Links erscheinen in Anmeldung/Registrierung und Profil-Datenschutz, nicht im bestehenden Startbild. Ggf. später Nutzungsbedingungen-Zustimmung vor Vertragsabschluss gesondert umsetzen.
4. Apple Privacy Labels gegen tatsächliche native Binärdatei, SDKs und Backend abgleichen. Insbesondere Kontaktinfos, Nutzer-ID, präziser/ungefährer Standort, Fitness-/Bewegungsdaten, Nutzerinhalte und Diagnostik prüfen; nicht ungeprüft Tracking- oder Nicht-Tracking-Angaben behaupten.
5. Löschung und E-Mail-Bestätigung separat fertigstellen; die Veröffentlichung der Rechtsseiten allein erfüllt keine Löschpflicht.
