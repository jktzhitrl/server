# Kosten und Limits

**Ergebnis: Die App lässt sich dauerhaft ohne laufende Kosten betreiben.** Es werden keine kostenpflichtigen APIs, keine KI-Dienste, keine Werbung und kein Tracking verwendet. Optionale Kosten entstehen nur, wenn man selbst eine eigene Domain registriert oder einen eigenen Server mietet.

## Geprüfte Free-Tier-Bedingungen (Stand: Dezember 2026)

Vor der Umsetzung wurden die aktuellen Bedingungen der Anbieter geprüft. Bitte vor dem Deployment erneut prüfen – Anbieter ändern ihre Konditionen gelegentlich.

### Cloudflare Workers + D1 (gewählt)

| Ressource | Free-Kontingent | Quelle |
|---|---|---|
| Worker-Anfragen | 100 000 pro Tag | [Workers Limits](https://developers.cloudflare.com/workers/platform/limits/) |
| CPU-Zeit je Anfrage | 10 ms | [Workers Limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Statische Assets | kostenlos und unbegrenzt (zählen nicht als Worker-Anfrage) | [Static Assets – Billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) |
| D1 gelesene Zeilen | 5 Mio. pro Tag | [D1 Pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| D1 geschriebene Zeilen | 100 000 pro Tag | [D1 Pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| D1 Speicher | 500 MB je Datenbank, 5 GB je Konto | [D1 Limits](https://developers.cloudflare.com/d1/platform/limits/) |
| D1 Abfragen je Worker-Aufruf | 50 (Free) | [D1 Limits](https://developers.cloudflare.com/d1/platform/limits/) |
| Verhalten bei Überschreitung | Seit 01.09.2026 werden Abfragen über dem Tageslimit abgelehnt; ohne bezahlten Plan entstehen keine Kosten. Zurücksetzung täglich 00:00 UTC. | [Changelog D1 Free-Tier-Durchsetzung](https://developers.cloudflare.com/changelog/2026-09-01-d1-free-tier-limit-enforcement/) |

Kein Pausieren bei Inaktivität, keine Kreditkarte erforderlich.

### Verglichene Alternative: Supabase Free

- Projekte werden nach **7 Tagen ohne Aktivität pausiert** und müssen manuell reaktiviert werden ([Supabase Docs](https://supabase.com/docs/guides/platform/free-project-pausing)) – in Sommer- und Winterpausen ein echtes Risiko, dass Spieler-Links plötzlich nicht funktionieren.
- 500 MB Datenbank, 2 aktive Free-Projekte ([Supabase Pricing](https://supabase.com/pricing)).

Deshalb wurde Cloudflare gewählt; als anbieterunabhängige Alternative liegt das Node/SQLite-Self-Hosting bei.

## Kapazitätsabschätzung für eine Mannschaft

Annahmen: 30 Spiele pro Saison, ca. 150 Aktionen pro Spiel, 2 Erfassungsgeräte, 20 Spieler mit Link.

| Vorgang | Verbrauch (geschätzt) | Anteil am Tageslimit |
|---|---|---|
| Live-Erfassung eines Spiels (2 Geräte, 2 Stunden, Abgleich alle 5 s) | ≈ 3 000–4 000 Anfragen; ≈ 2 000 geschriebene Zeilen (Aktion, Idempotenzeintrag, Zähler, Indizes, Uhr); ≈ 20 000 gelesene Zeilen | Anfragen ≈ 4 %, Schreiben ≈ 2 %, Lesen < 1 % |
| 20 Spieler laden nach dem Spiel die komplette Saison (≈ 5 000 Aktionen) | ≈ 20 Anfragen, ≈ 120 000 gelesene Zeilen | Lesen ≈ 2,5 % |
| Normaler Trainerbetrieb (Abgleich alle 30 s ohne Änderungen) | ≈ 120 Anfragen/Stunde, ohne Tabellenzugriffe (Antwort „unverändert“) | vernachlässigbar |
| Speicher pro Saison | ≈ 1–2 MB Aktionen + Fotos (max. 150 KB je Spieler, verkleinert) | < 2 % von 500 MB |

Damit bleibt selbst an einem Spieltag mit mehreren Geräten und vielen Spielern ein Puffer von über 90 %. Maßnahmen, die dafür sorgen:
- Statistikberechnung auf dem Gerät statt auf dem Server.
- Delta-Synchronisierung über indizierte Revisionsnummern; „unverändert“-Antwort ohne Tabellenzugriff.
- Gebündelte Schreibvorgänge (10 Operationen je Anfrage, ein Datenbank-Batch).
- Spieler-Geräte gleichen nur alle 2 Minuten ab.

### CPU-Limit und Passwort-Hashing

PBKDF2 mit 60 000 Iterationen bleibt bei Cloudflare im Rahmen. Falls die Anmeldung auf Cloudflare mit einem Fehler wegen Ressourcenlimit abbricht, `PBKDF2_ITERATIONS` in `wrangler.toml` reduzieren (z. B. 30 000) und neu deployen; vorhandene Passwörter bleiben gültig, da die Iterationszahl im Hash gespeichert ist.

## Was passiert, wenn ein Limit erreicht wird?

- Die App funktioniert lokal weiter (offline-first). Erfasste Aktionen bleiben in der Outbox und werden automatisch übertragen, sobald der Server wieder annimmt (spätestens nach dem täglichen Reset um 00:00 UTC).
- Es entstehen **keine Kosten**, solange kein bezahlter Plan aktiviert wird.

## Self-Hosting

Auf einem vorhandenen Rechner (Vereins-PC, Raspberry Pi) fallen keine Lizenz- oder API-Kosten an, nur Strom. Für Erreichbarkeit aus dem Internet werden HTTPS und eine (Sub-)Domain benötigt; kostenlose Optionen sind z. B. ein Cloudflare Tunnel oder DynDNS-Dienste mit Let's Encrypt.
