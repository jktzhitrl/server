# Architektur, Datenbank, Synchronisierung und Sicherheit

## Überblick

```
 Gerät (Browser/PWA)                                   Server (Cloudflare Worker oder Node)
┌──────────────────────────────┐   HTTPS /api/*   ┌──────────────────────────────────────┐
│ React-Oberfläche             │ ───────────────▶ │ Hono-API  (server/app.ts)            │
│ Statistik-Engine (shared/)   │                  │  • Rechteprüfung je Endpunkt         │
│ IndexedDB (Dexie): Daten +   │ ◀─────────────── │  • Validierung (server/entities.ts)  │
│   Outbox ungesendeter Ops    │   Delta (rev)    │  • Idempotente Sync (sync_op)        │
│ Service Worker (offline)     │                  │ SQLite: Cloudflare D1 / node:sqlite  │
└──────────────────────────────┘                  └──────────────────────────────────────┘
```

- **Offline-first:** Jede Änderung wird zuerst lokal in IndexedDB gespeichert und in eine Outbox gestellt. Die Oberfläche liest ausschließlich lokal – deshalb ist die Live-Erfassung auch ohne Netz sofort.
- **Statistik im Client:** Alle Kennzahlen werden aus den Rohaktionen auf dem Gerät berechnet (`shared/stats.ts`). Der Server speichert nur Rohdaten. Das hält die Serverlast minimal (wichtig für die Free-Tier-Grenzen) und macht Auswertungen offline verfügbar.
- **Eine Codebasis für zwei Hosting-Varianten:** `server/worker.ts` (Cloudflare) und `server/node.ts` (Node + `node:sqlite`) nutzen dieselbe App und dieselben SQL-Migrationen.

### Warum diese Plattform?

Geprüft wurden u. a. Cloudflare (Workers + D1), Supabase und Self-Hosting (Details in KOSTEN-UND-LIMITS.md). Entscheidend:
- Cloudflare Free **pausiert nicht** bei Inaktivität (Supabase Free pausiert Projekte nach 7 Tagen ohne Aktivität – in der Sommerpause problematisch).
- Bei Überschreiten der Free-Limits schlagen Anfragen fehl, es entstehen **keine Kosten** (kein Zahlungsmittel hinterlegt).
- Statische Dateien sind unbegrenzt kostenlos; nur API-Anfragen zählen.
- Die Node-Variante verhindert Anbieterbindung.

## Datenbankstruktur

Schema: `migrations/0001_init.sql`, Indizes: `migrations/0002_rev_indexes.sql`.

Alle **synchronisierten Tabellen** besitzen: `id` (Text/UUID, auf dem Gerät erzeugt), `rev` (globale Revisionsnummer vom Server), `updated_at`, `deleted` (Soft-Delete, damit Löschungen auf alle Geräte gelangen), `last_device`.

| Tabelle | Inhalt |
|---|---|
| `team` | Eine Zeile (`id = 'team'`): Name, Kurzname, Vereinsfarben, Logo (verkleinertes Bild als Data-URL) |
| `season` | Saisons mit Beginn, Ende, optionalem Beginn der Rückrunde |
| `player` | Stammdaten: Vor-/Nachname, Spitzname, Standard-Rückennummer, Position (TW, LA, RL, RM, RR, RA, KM), aktiv, Foto |
| `season_player` | Zuordnung Spieler ↔ Saison (`id = saison:spieler`) mit Rückennummer/Position der Saison – mehrere Saisons je Spieler, Historie bleibt erhalten |
| `opponent` | Gegnernamen (keine gegnerischen Spieler) |
| `game` | Spiel: Gegner, Saison, Anstoß, Heim/Auswärts, Wettbewerb, Ort, Status (`planned`/`live`/`finished`), Halbzeiten, Minuten je Halbzeit/Verlängerung, Spieluhr (JSON), Spielstandkorrektur, Notizen (+ Sichtbarkeit), Freigabe |
| `roster` | Spielkader (`id = spiel:spieler`) mit Rückennummer und Position im Spiel |
| `event` | **Atomare Spielaktion:** Spiel, Spieler (leer = ohne Torhüter), Typ, Situation, Detail, Halbzeit, Spielzeit in Sekunden, Erfassungszeitpunkt, erfassendes Gerät |
| `action_type` | Aktionskatalog-Schalter (aktiv/inaktiv, Sortierung) |
| `setting` | Einstellungen als JSON (`live`, `leaderboard`, `ui`) |
| `counters` | `rev` (letzte vergebene Revision) und `epoch` (steigt bei Wiederherstellung/Demo-Entfernung → Geräte laden komplett neu) |
| `coach` | Trainer-/Betreuerkonten: E-Mail, Name, PBKDF2-Hash, Rolle (`admin`/`coach`) |
| `session` | Sitzungen: SHA-256 des Tokens, Ablauf, User-Agent |
| `login_attempt` | Fehlversuche für die Anmeldesperre |
| `share_link` | Freigabelinks: Token (192 Bit), Bezeichnung, Ablauf, Widerruf, letzte Nutzung |
| `sync_op` | Bereits verarbeitete Operationen (Idempotenz), werden nach 60 Tagen bereinigt |

## Synchronisierung

1. **Push:** Die Outbox wird in Paketen zu höchstens 10 Operationen an `POST /api/sync` gesendet. Jede Operation hat eine eindeutige `op_id`. Der Server prüft per `sync_op`, ob sie schon verarbeitet wurde, und liefert dann dasselbe Ergebnis erneut – **Wiederholungen nach Verbindungsabbrüchen erzeugen keine Duplikate**. Zusätzlich verhindert die clientseitige UUID jeder Zeile doppelte Datensätze.
2. **Konflikte:** Jede Operation trägt die Revision, auf der die Änderung beruht (`base_rev`). Hat ein anderes Gerät die Zeile inzwischen geändert, gewinnt die zeitlich neuere Änderung (Last-Writer-Wins nach Client-Zeitstempel); das unterlegene Gerät erhält einen Hinweis im Sync-Status.
3. **Pull:** `GET /api/data?since=<rev>&epoch=<epoch>` liefert nur seither geänderte Zeilen (inkl. gelöschter). Hat sich nichts geändert, antwortet der Server ohne Tabellenzugriff mit `unchanged`. Lokal noch nicht übertragene Zeilen werden beim Pull nicht überschrieben.
4. **Intervalle:** Trainer alle 30 s, während der Live-Erfassung alle 5 s, Spieler alle 120 s, jeweils zusätzlich beim Wiederherstellen der Verbindung und beim Zurückkehren in die App.
5. **Batching:** Ein Sync-Paket wird serverseitig mit wenigen gebündelten Abfragen (IN-Listen) und einem Batch geschrieben – passend zur D1-Grenze von 50 Abfragen je Aufruf im Free-Plan.

## Sicherheit

| Maßnahme | Umsetzung |
|---|---|
| Rechte serverseitig | Jeder Endpunkt prüft die Rolle (`requireAny`, `requireCoach`, `requireAdmin`). Spieler-Token können nur `GET /api/data` nutzen. Ausgeblendete Schaltflächen sind nur Komfort. |
| Spieleransicht | Server liefert nur Spiele mit Status `finished` **und** `released = 1` sowie die zugehörigen Kader/Aktionen; Trainernotizen nur bei `notes_public`, keine Spieluhr, nur öffentliche Einstellungen. |
| Freigabelinks | 192 Bit Zufall (nicht erratbar), optional befristet, sofort widerrufbar. Übertragung im Header `X-Share-Token` (nicht in Server-Logs als Query). |
| Passwörter | PBKDF2-SHA-256 mit Salt, mind. 10 Zeichen, Vergleich in konstanter Zeit |
| Sitzungen | Zufälliges Token in **HttpOnly-, Secure-, SameSite=Strict-Cookie** (Pfad `/api`), in der DB nur als SHA-256. Gleitende Verlängerung auf 180 Tage. Passwortänderung beendet andere Sitzungen. |
| CSRF | SameSite=Strict und zusätzlich Pflicht-Header `X-HB: 1` für alle API-Aufrufe |
| Brute Force | Sperre nach 8 Fehlversuchen in 15 Minuten je E-Mail und je IP |
| Ersteinrichtung | Nur mit geheimem `SETUP_CODE` und nur solange kein Konto existiert |
| Eingaben | Strikte Validierung aller Felder (Typen, Längen, Aufzählungen, Bildgrößen), parametrisierte SQL-Abfragen |
| Suchmaschinen | `X-Robots-Tag: noindex`, Meta-Tag und `robots.txt` (Disallow) |
| Header | `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy` |
| Keine Drittanbieter | Keine Werbung, kein Tracking, keine externen Schriften/CDNs, keine KI-API |

## Rollen

| Aktion | Spieler (Link) | Trainer/Betreuer | Administrator |
|---|---|---|---|
| Freigegebene Spiele/Statistiken lesen | ✓ | ✓ | ✓ |
| Alle Spiele, Entwürfe, Notizen lesen | – | ✓ | ✓ |
| Erfassen, bearbeiten, Kader, Einstellungen | – | ✓ | ✓ |
| Freigabelinks verwalten, Sicherung herunterladen | – | ✓ | ✓ |
| Konten verwalten, Wiederherstellung, Beispieldaten | – | – | ✓ |
