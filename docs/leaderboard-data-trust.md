# Runnit – Herkunft und Vertrauensstatus von Ranglisteneinträgen

## Aktuelle Regeln
Die Oberfläche unterscheidet drei Herkunftsarten:

| Quelle | Anzeige | Bedeutung |
| --- | --- | --- |
| `demo` | Demo · erfunden | Synthetisch erzeugte Namen und Zeiten, keine realen Nutzerleistungen |
| `server-unverified` | Gespeichert · ungeprüft | Daten aus der aktuellen Supabase-RPC, deren sportliche Echtheit **nicht** nachgewiesen ist |
| `local-unverified` | Lokal · ungeprüft | Nur im offenen Browser angezeigte Laufzeiten, **nicht** offiziell geprüft |

**Keine** der drei Kategorien verleiht einen offiziellen Ranglistenstatus. Die Darstellung trennt die Quellen in
verschiedenen Abschnitten und vergibt keine Medaillen für unbestätigte Resultate.

## Transparenz in der UI
- `/leaderboard`: vorherige Beispielzeiten sind als fiktiv gekennzeichnet. National und Welt zeigen keinen
  falschen Ranglistenausschnitt mehr; bis zu echten verifizierten Daten wird dort der leere Zustand gezeigt.
- Karten-Leaderboard: Die RPC-Daten, lokalen Ergebnisse und Ersatz-Demos haben einen eigenen Bereich.
- Auf der Karte macht ein Hinweis darauf aufmerksam, wenn Beispielspieler oder Demo-Herausforderungen angezeigt werden.
- `/profile`: Das Profil zeigt nach Anmeldung echte Auth-Kontodaten; sportliche Bestzeiten, Platzierungen und Medaillen bleiben bis zu einer überprüften Datenquelle bewusst leer.
- Abschlussdialog nach einem Rennen verspricht **nicht** länger, dass eine Zeit in Deutschland- oder Weltlisten
  übernommen wurde.

## Was diese Änderung ausdrücklich NICHT absichert
- Der bestehende RPC `submit_duel_result` und die Supabase-RLS/Validierung bleiben unverändert.
- Ein im Backend gespeicherter Datensatz ist NICHT automatisch echt, GPS-verifiziert oder Anti-Cheat-geprüft.
- Eine reine Client-Kennzeichnung verhindert **keine** gefälschten API-Requests oder unechte Ranglistenwerte.
- Auch die aktuelle GPS-Messung der regulären Rennansicht ist noch nicht unabhängig gegen Referenzzeitmessungen validiert.

## Voraussetzungen für offizielle Ranglisten
Bevor die App echte Ranglisten, Siege oder Medaillen ausgibt, sind mindestens eine belastbare serverseitige
Ergebnisfreigabe, RLS-/RPC-Prüfungen, Missbrauchs- und Replay-Schutz sowie ein praktisches GPS-Testprotokoll
erforderlich. Die Einführung von `verified` darf **erst** nach einem gesonderten Backend-Review mit
nachvollziehbaren Tests und ausdrücklicher Nutzerfreigabe erfolgen.

## Staged legacy Ghost write boundary (Phase 4 F03)
The existing `ghost_runs` table backs the signed-in map's legacy scoreboard. Historical rows remain unverified, not official records; the staged session guard makes this table read-only to browser/app roles. Existing owner reads and limited legacy RPC (no user ID/coordinates) remain. Current Ghost/Solo inserts only into owner-scoped `ghost_run_sessions`; that diagnostic table remains deliberately client-reported and is not sport attestation. Its rows cannot enter the legacy scoreboard, beta duel records, Elo or regional rankings. The combined SQL fixture checks denial of direct legacy writes even with a valid session, preservation of historical reads, private insert/delete and ranking separation with an intentionally impossible diagnostic. No production migration or verification status change. Hosted R03 and real-device U09/U10 remain required. Older clients that still attempt legacy writes will be rejected after candidate activation; checked current Ghost/Solo and map paths do not use that write contract.
