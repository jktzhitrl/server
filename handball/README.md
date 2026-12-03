# Handball Performance Analytics

Statistik-App für **eine** Handball-Herrenmannschaft: Live-Erfassung am Spielfeldrand, Spielberichte, Saisonanalyse, Ranglisten und Spielervergleich. Installierbar als PWA, offline nutzbar, auf Smartphone, Tablet und PC – ohne laufende Kosten.

| | |
|---|---|
| **Trainer/Betreuer** | Anmeldung mit E-Mail und Passwort, dauerhafte Sitzung (180 Tage, gleitend). Volle Erfassung und Bearbeitung. |
| **Spieler** | Kein Login. Zugang über einen nicht erratbaren, widerrufbaren Link oder QR-Code. Nur lesend, nur abgeschlossene und freigegebene Spiele. |
| **Daten** | Zentral in einer SQLite-Datenbank (Cloudflare D1 oder eigener Server), lokal in IndexedDB zwischengespeichert, automatischer Abgleich zwischen Geräten. |

## Schnellstart (lokal)

Voraussetzung: Node.js ≥ 22.13.

```bash
cd handball
npm install
npm run build
SETUP_CODE=mein-geheimer-code npm start      # http://localhost:8787
```

Im Browser `http://localhost:8787/#/setup` öffnen, den Einrichtungscode eingeben, Mannschaft und erstes Trainerkonto anlegen. Danach unter **Einstellungen → Saisons** eine Saison anlegen, Spieler unter **Mannschaft** erfassen und mit **Spiel starten** loslegen. Zum Ausprobieren lassen sich unter **Einstellungen → Beispieldaten** realistische Demodaten laden und später rückstandslos entfernen.

Entwicklung mit Hot Reload: `npm run dev:api` (API auf Port 8787) und parallel `npm run dev` (Vite auf Port 5173, leitet `/api` weiter).

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [docs/INSTALLATION.md](docs/INSTALLATION.md) | Installation, Konfiguration, kostenloses Deployment (Cloudflare) und Self-Hosting |
| [docs/BEDIENUNG.md](docs/BEDIENUNG.md) | Bedienungsanleitung für Trainer und Spieler, Live-Erfassung |
| [docs/STATISTIK.md](docs/STATISTIK.md) | Definition aller Kennzahlen und Rechenregeln |
| [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) | Architektur, Datenbankstruktur, Synchronisierung, Sicherheit |
| [docs/KOSTEN-UND-LIMITS.md](docs/KOSTEN-UND-LIMITS.md) | Geprüfte Free-Tier-Bedingungen mit Quellen, Kapazitätsabschätzung |
| [docs/BETRIEB.md](docs/BETRIEB.md) | Datensicherung, Wiederherstellung, Wartung, Updates, Fehlerbehebung |
| [docs/DATENSCHUTZ.md](docs/DATENSCHUTZ.md) | DSGVO-Hinweise für Betreiber |

## Tests

```bash
npm test          # Statistik-Engine und API (Rechte, Sync, Duplikate, Wiederherstellung …)
npm run typecheck
```

## Projektstruktur

```
handball/
├── shared/        Gemeinsamer Code: Typen, Aktionskatalog, Statistik-Engine, Spielbericht, Demodaten
├── server/        API (Hono) – läuft als Cloudflare Worker (worker.ts) oder unter Node (node.ts)
├── migrations/    SQL-Schema (D1 und SQLite)
├── src/           PWA-Oberfläche (React, Dexie/IndexedDB, Tailwind)
│   ├── live/      Live-Erfassung
│   ├── pages/     Bereiche der App
│   └── lib/       API, lokale Datenbank, Synchronisierung, Export
├── tests/         Vitest-Tests
└── docs/          Dokumentation
```
