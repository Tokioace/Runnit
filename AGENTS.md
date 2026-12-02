# RUNNIT — verbindlicher Masterplan
Stand: 2026-12-02. Ein aktiver Entwicklungsplan; historische Übergaben sind Nachweise, keine parallelen Arbeitsaufträge. Neuere ausdrückliche Nutzerentscheidungen haben Vorrang. Vollständiger unveränderter Altstand: [Archiv](docs/archive/agents-2026-12-02.md).

## 1. Produkt und unveränderliche Grenzen
Internationale iOS-Wettbewerbs-App für reale 1v1-Sprints, Ghost/Solo 50/75/100 m, standortbasierte Events, GPS/IMU, Schritte, Geschwindigkeit, Beschleunigung, FairPlay, ELO, Legends, Stats, Historie, Medaillen und Profile. Bestehendes Y2K-Design, Zak/Zoe, Cyan/Gelbgrün, Hintergründe, Animationen, kompakte Navigation und Rennmechanik erhalten. Keine ungefragten Features, Designänderungen oder Schwellenänderungen. Keine verifizierten Wettkampfergebnisse ohne Mess- und Fairnessnachweis.
GitHub Tokioace/Runnit: develop für Tests, main kontrollierte Produktion; Vercel Web/Preview, Supabase Auth/DB/Realtime, getrennte RUNNIT-BETA, Capacitor/iOS, Bundle-ID app.runnit.ios. Keine Produktionsdaten für Experimente. TestFlight First; Web/PWA bleibt Testbasis. Keine Neuentwicklung der App.

## 2. Arbeitsvertrag — vor JEDEM PR
1. Aktuellen develop-Commit, offene PRs (auch autonome), CI, [Release-Tracker #399](https://github.com/Tokioace/Runnit/issues/399) und diese Checkliste prüfen. Historische SHAs niemals als aktuellen Stand ausgeben. Bei Zugriffsausfall keine Änderungen auf Verdacht.
2. Genau einen zusammenhängenden nächsten Arbeitspunkt auswählen. Bei reproduziertem P0/P1 oder Datenverlust/Sicherheitsrisiko den betroffenen Punkt zuerst stabilisieren; Abweichung und Rückkehrpunkt dokumentieren. Keine neuen parallelen Schlachtpläne.
3. Vor Implementierung Aufrufer, bestehende Funktionen/Hooks/SQL/RPC/native Bridge, Tests, Einheiten, Zeitdomänen, Lifecycle, Berechtigungen und offene PR-Diffs inventarisieren. Bestehende Logik wiederverwenden. Keine zweite Implementierung desselben Algorithmus, keine blinde Zusammenlegung unterschiedlicher Guards oder unabhängiger Testebenen. Wenn ein gemeinsamer Helfer nötig ist, Verhalten und Migration aller Aufrufer prüfen; alten Pfad erst nach belegter Gleichwertigkeit entfernen.
4. Kleine kohärente Änderung gegen develop; Regressionstest für konkreten Fehler und relevante Nachbarfunktionen. Keine künstlichen PRs. Keine ungefragte Änderung an Design, Navigation, Rennmechanik, Schwellen, Sensorfrequenz, Datenschutz oder Auth. Bei Messänderungen keine höhere Genauigkeit ohne unabhängige Referenzdaten behaupten.
5. Exakten PR-Head, TypeScript, Suite, Build, Audit, CodeQL, SQL/Fresh Schema und bei nativen Änderungen iOS-Checks prüfen, soweit anwendbar. Bei fehlgeschlagener CI denselben PR reparieren, nicht neue Baustelle eröffnen. Automatisierte Tests sind keine Geräteabnahme. Bei fehlender Evidenz offen lassen. Vor Merge Konflikte, Wechselwirkungen und aktualisierte Basis prüfen. Keine ungeprüfte Löschung von Code oder Abhängigkeiten.
6. Nutzer mergt selbst. Keine automatischen Merges, main-Releases, Produktionsmigrationen, Uploads oder kostenpflichtigen Aktionen ohne ausdrückliche Freigabe. Fünf Pflichtchecks auf main respektieren. Keine Roh-GPS-Daten, Schlüssel, Tokens, private Adressen oder personenbezogene Apple-Daten in GitHub.
7. Bei „Weitergehts“ nächsten belegten Punkt tatsächlich bearbeiten; bei „Fehlgeschlagen“ exakte Logs des betroffenen PRs prüfen. Nach jeder Runde PR-Link, tatsächlichen CI-Stand, Blocker, nächsten Punkt und Fortschrittswerte melden. Checkliste bei belegtem Abschluss aktualisieren, nicht neue Übergabeabschnitte anhängen.

### Autonome Fehleroptimierung
Fortlaufender Wartungsprozess, kein separater Release-Plan. Maximal drei offene autonome PRs, ausschließlich konkrete Bugfixes und Regressionstests. Vor Arbeit aktive Phase, offene PRs und betroffene Dateien prüfen. Bei Überschneidung mit aktiver Aufgabe oder offenem PR nicht parallel ändern; Befund dokumentieren. Keine Design-/Funktionsänderungen oder automatischen Merges. Bei unklarer Abgrenzung nur Analyse. Diese Regeln gelten auch für manuelle Arbeit.

## 3. Fortschritt — drei getrennte Ebenen
- **Release:** ausschließlich #399, zuletzt 8/20 = 40 %. Technische Basis 8/8; Integrations-/Freigabekriterien 0/12. Nur dokumentiertes Bestehen zählt je 5 Prozentpunkte; bei Regression oder veralteter Evidenz wieder öffnen. Kein automatischer Fortschritt pro PR, keine Mittelung der Phasen.
- **Aktive Phase:** erledigte/definierte Checklistenpunkte; begonnen ist nicht erledigt. Neue Punkte nur bei belegtem Bedarf mit transparentem Nenner. Teilfortschritt beschreiben.
- **Praktische Validierung:** separat nach konkreter Testmatrix und exakt identifiziertem Build. Zwei-Geräte-Matrix zuletzt 0/12 dokumentiert. Keine fiktiven Prozentwerte für unquantifizierte Arbeit.
Historische Arbeitslisten: Redundanz 14/14 und Bereinigung 28/28 abgeschlossen; Performance 11/12; Multiplayer D01–D03 bearbeitet, D04 begonnen (historisch 4/12 begonnen, nicht 4/12 abgeschlossen). Keine Garantie absoluter Redundanzfreiheit.

## 4. Einziger Masterplan — Reihenfolge und Abnahme
### Phase 1 — Technische Basis und Bereinigung (historisch abgeschlossen)
- [x] Technische Freigabebasis 8/8 gemäß #399, vor finalem Kandidaten erneut prüfen.
- [x] Redundanzprüfung 14/14 und Bereinigung 28/28 gemäß Archiv; ELO, Hooks, Tests, Abhängigkeiten und Animationen berücksichtigt.
- [x] Erster interner TestFlight-Build laut Nutzer installiert und gestartet. Kein Nachweis vollständiger nativer Abnahme, Signing-Reproduzierbarkeit oder externer Beta.
Keine Wiederholung ohne neuen konkreten Befund.

### Phase 2 — Unified Race Engine (AKTIV)
Native GPS-/IMU- und FairPlay-Vorarbeit wird hier integriert, nicht als zweiter Messplan geführt. Bestehende offizielle Messung bleibt erhalten, native Fusion bleibt diagnostisch bis zur Abnahme. Ziel: bestmögliche belegte Genauigkeit und Effizienz für Solo, Ghost und 1v1, gemeinsame monotone Zeitbasis, serverkoordinierter Start, lokale Sensorverarbeitung ohne Serververkehr pro Sample. Zehn Schritte, zuletzt 0/10 vollständig abgenommen, Vorarbeiten vorhanden.
- [ ] U01 Vollständiges Inventar der aktuellen Web-/Native-Zeit-, GPS-, IMU-, Fusion-, Finish- und Ergebniswege inkl. Solo-Routing, Tests und offener PRs. Historisch begonnen: MapScreen/GhostRunScreen; Module duelClock, duelGpsMeasurement, sprintGps, gpsField, ghostStartAnchor, ghostRunSummary, nativeSensorProbe, ghostNativeDiagnostic, motionEventSample, LiveStepPeakCounter, DuelMotionCapture, RaceCountdown und native Swift-Pfade prüfen. Aktuellen Code statt historischer Imports als Beleg verwenden.
- [ ] U02 Gemeinsame monotone Zeitbasis aus vorhandenen Helfern; kanonischen Serverstart, lokale Deadline, GO-Handoff und Pending-Finish-Identität erhalten. gpsFieldClockChanged vs duelClockDiscontinuous semantisch prüfen. staged duel_server_clock nicht als produktiv installiert behandeln.
- [ ] U03 GPS-Erfassungszeit korrekt auf feste Zeitbasis abbilden; nicht durch Empfangszeit ersetzen. Fix-Frische, verzögerte Fixes, Zeitsprünge, Resume, Abbruch, Sessionwechsel, fehlende Kalibrierung testen. Bestehende Schutzmechanismen nicht schwächen.
- [ ] U04 IMU/Schritte zeitlich zuordnen; vorhandene Helfer wiederverwenden. Beschleunigung, Schrittmesswerte und Einheiten über Ergebnis-/Stats-Pfade verfolgen.
- [ ] U05 Vorhandene Fusion und Qualitätsgrenzen prüfen; keine parallelen Kalman-Filter oder spekulative Kalibrierung. iOS liefert verarbeitete Fixes, keine frei nutzbaren Rohsatellitenmessungen. Keine Genauigkeitsgarantie.
- [ ] U06 Zielinterpolation, offizielle Ergebniszeit, Peak-Speed und Ergebnisdiagnostik konsistent halten; auffällige 35 km/h mit Referenzdaten untersuchen, nicht blind begrenzen.
- [ ] U07 Gemeinsame Messarchitektur in Multiplayer integrieren; serverseitige Start-/Finish-Verträge und RaceOverlay-Lifecycle erhalten. Native offizielle Integration erst nach Ghost-Abnahme.
- [ ] U08 Ghost/Solo integrieren, 50/75/100 m, Start-Rücksprung nach Countdown, Abbruch, Finish, Kontoisolation, Speicherung, Diagnoseexport (JSON, einschließlich TestFlight) und terminale Antwort prüfen. Vorhandene Fix-PRs zuerst suchen.
- [ ] U09 Native Ghost-Diagnose auf signiertem iPhone gemäß docs/ghost-native-acceptance.md abnehmen; Vorbereitung vor Countdown, GO/Arm, Run-ID, Berechtigungen, ausstehende/verspätete Bridge-Antworten, Lifecycle. Erst danach native 1v1-Integration; keine unvalidierte Fusion als offizielle Zeit oder FairPlay-Sanktion.
- [ ] U10 Referenzprotokoll definieren und 30–50 unabhängige Sprints über alle Distanzen durchführen; Fehler-/Ausfallgrenzen vor Auswertung festlegen, Geräte/Empfang, CPU/RAM/Akku dokumentieren. Praktische Tests in Phase 6 wiederverwenden statt doppelt durchführen. Ohne Gerätedaten nicht abschließen; falls blockiert, nächsten unabhängigen Punkt mit dokumentiertem Rückkehrpunkt bearbeiten.

Historische Vorarbeit: #470–521 native Diagnostik (RunnitSprintEstimator.swift, RunnitSensorProbe.swift und Bridge); #523–536 Ghost-Diagnose, Export und Lifecycle; #588–602 server-/monotone Zeitkalibrierung, Countdown/GO, IMU-Epoch, Live-Timer, GPS-Zeitsprung-Sperre. Grenzen und exakte Historie im Archiv. Vorläufige Schwellen (u.a. 2 s RTT, 60 s Kalibrierung, 250 ms Zeitsprung) nicht ohne Evidenz ändern. Experimentelles FairPlay liefert keine automatischen Sanktionen oder offiziellen Ranglisteneinfluss.

### Phase 3 — Funktionsstabilität (nach Phase 2, Blocker-Ausnahme gemäß Abschnitt 2)
- Multiplayer: D01 Event-Erstellung, D02 Join/Doppeljoin, D03 Ready technisch bearbeitet; D04 Countdown begonnen. D04 abschließen, D05 Ergebnis/Sieger, D06 Kartenrückkehr, D07 Event-Abbruch, D08 Lobby-Abbruch, D09 Rennabbruch, D10 Reconnect/Recovery, D11 Hintergrund, D12 Session-/Ergebniskonsistenz gemäß docs/duel-two-device-recovery-matrix.md. Client und Server gemeinsam prüfen, keine Messlogik duplizieren.
- TestFlight-Fehler aus Nutzerberichten: fehlende Beschleunigungs-/weitere Stats (Messung in Phase 2, hier Übernahme/Anzeige), intermittierendes Audio nach Rennen und Wechsel des iPhone-Stummschalters, Soundeinstellungen/Volume und Lifecycle. Bestehende Audio-Implementierung, native Session und Regressionen prüfen.
- Ghost-Ergebnisüberlauf auf schmalen iPhones: historisch offener #465, aktuellen Status prüfen; separat verifizieren, keine Designänderung.
- Auth/Kernfunktionen: Registrierung, Reset, Wiederanmeldung, Logout/Kontowechsel, Gastmodus, Karte, Profil, Stats, Legends, Berechtigungsverweigerung, regionale Ranglisten/Opt-in und Animationen. Fehler-/Recovery-Meldungen erhalten. Keine Auth-Umstellung ohne Freigabe.
- Abschluss: dokumentierte Regressionstests, keine bekannten kritischen Funktionsfehler; physische Abnahme Phase 6.

### Phase 4 — Sicherheit und FairPlay
Systematisches Audit von manipulierten Clients, Siege/Rekorde/ELO, RLS/RPC/Auth, Kontoisolation, Account-Erasure/Session-Entzug, Security-Findings und SQL-Installationsreihenfolge. Interne Helper nicht für anon/authenticated ausführbar; bestehende Signaturen, Guards, Opt-in, Rankings und staged Migrationen erhalten. FairPlay-Evidenz praktisch validieren; fehlende Evidenz nicht als Cheat werten. Keine automatischen Sanktionen ohne Freigabe. Beta-Backend und Rollback getrennt prüfen; keine Produktionsmigration. Fortschritt erst nach Inventar mit definierter Checkliste.

### Phase 5 — Performance und Skalierbarkeit
Performance 11/12 historisch bearbeitet (#539–549); offener Punkt: physische CPU/RAM/Akku/Ladezeitmessung älterer iPhones unter vergleichbaren Bedingungen. Bundle-Warnung prüfen, keine unbewiesene Beschleunigung behaupten. Events/Karte, Realtime, Rankings/ELO-Replay, DB-Indizes/Abfragen, Pagination und Lastgrenzen prüfen. Isolierte Lasttests ohne ungenehmigte Kosten. GPS-/IMU-Frequenzen nicht blind reduzieren. Messdaten aus U10 wiederverwenden. Skalierbarkeit noch ohne quantifizierte Liste.

### Phase 6 — Praktische Abnahme und TestFlight-Beta
Reproduzierbarer signierter iOS-Build, gleiche Kandidaten auf beiden Geräten, vollständige D01–D12-Matrix, Ghost 50/75/100, Referenzläufe U10, Auth/Keychain, Berechtigungen, Karte, Audio, Lifecycle, Ergebnisexport, Kontoisolation und FairPlay. Web-Evidenz von nativer Evidenz trennen. Praktische Tests aus früheren Phasen bei identischem Kandidaten anerkennen, Regressionen erneut prüfen. Erst 5–10 interne/geeignete freiwillige Tester, externe Beta nach Apple-Prüfung, danach 50/250/1000 nur nach Stabilität und Kapazität. Keine P0/P1 offen. TestFlight-Installation ist keine vollständige Abnahme.

### Phase 7 — App-Store-Release
Alle #399-Kriterien, Preview/Backend-Identität, Produktionsmigration und Rollback separat genehmigen, Accountlöschung inkl. Session-Entzug, Datenschutz, Nutzungsbedingungen, Support/Impressum, Store-Metadaten/Datenschutzangaben, Sicherheit, Moderation und finale Kandidatenchecks. Erst ausdrückliche Nutzerfreigabe zur Veröffentlichung. Keine ungeprüfte Monetarisierung.

## 5. Betriebs- und Kostenregeln
Separate Beta/Produktion, synthetische Testkonten. Vercel/Supabase Kosten und Limits vor Erweiterung prüfen; keine kostenpflichtigen Runner ohne Freigabe. Brevo gelöscht, Resend nicht eingerichtet; Domain optional für TestFlight, öffentlich erreichbare Datenschutz-/Supportseiten vor Release. .app bevorzugt, Verfügbarkeit/Markenrecht/Verlängerung/WHOIS prüfen; keine private Adresse veröffentlichen, rechtlich korrekte Kontaktanschrift/Impressum/Apple-Trader-Anforderungen klären. Gewerbe/Steuern vor kommerziellem Betrieb. Sign in with Apple optional prüfen, keine Bestätigungspflicht umgehen. Keine erneute Apple-Zahlung ohne Bedarf. Keine Geheimnisse im Repository.

## 6. Nächster konkreter Schritt
U01: develop, offene PRs und CI aktuell prüfen, vorhandene Mess-/Ergebnis-/Exportpfade vollständig inventarisieren und neuere TestFlight-Bugfixes abgleichen. Nur belegte Lücke in einem kohärenten PR beheben. Kritische Gerätefehler bei Bedarf vorziehen, danach zu U01 zurück. Historische Daten nicht als aktuellen Codezustand behandeln.

## 7. Referenzen
[Release-Tracker #399](https://github.com/Tokioace/Runnit/issues/399), [historische Übergaben](docs/archive/agents-2026-12-02.md), docs/ios-native-preview.md, docs/ghost-native-acceptance.md, docs/duel-two-device-recovery-matrix.md, docs/gps-field-validation.md, docs/hosted-auth-smoke.md, docs/account-deletion-release-gate.md, docs/legal-release-drafts.md.
