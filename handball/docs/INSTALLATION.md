# Installation, Konfiguration und Deployment

Es gibt zwei gleichwertige Betriebsarten mit **demselben Code und demselben Datenbankschema**:

1. **Cloudflare (empfohlen, kostenlos, kein eigener Server):** Worker + D1-Datenbank + statische Assets.
2. **Self-Hosting unter Node.js:** ein Prozess mit eingebautem SQLite – z. B. auf einem Vereins-PC, Raspberry Pi oder kleinen VPS.

Ein Wechsel zwischen beiden ist jederzeit über **Sicherung → Wiederherstellung** möglich (keine Anbieterbindung).

## Voraussetzungen

- Node.js ≥ 22.13 (für Build und Self-Hosting; nutzt `node:sqlite` und TypeScript-Type-Stripping)
- Für Cloudflare: kostenloses Cloudflare-Konto (keine Zahlungsdaten nötig)

## Konfiguration

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `SETUP_CODE` | ja (für Ersteinrichtung) | Geheimer Code, ohne den niemand das erste Trainerkonto anlegen kann. Nach der Einrichtung ist `/api/auth/setup` dauerhaft gesperrt (sobald ein Konto existiert). Als **Secret** setzen, nie in den Quellcode schreiben. |
| `PBKDF2_ITERATIONS` | nein | Iterationen für das Passwort-Hashing (Standard 60 000, erlaubt 10 000–100 000). Auf Cloudflare Free auf ≤ 60 000 lassen (CPU-Limit 10 ms). |
| `DB_PATH` | nein (Node) | Pfad der SQLite-Datei (Standard `data/handball.sqlite`). |
| `PORT` | nein (Node) | HTTP-Port (Standard 8787). |
| `COOKIE_INSECURE` | nein (Node) | `1` erlaubt das Sitzungscookie ohne HTTPS (nur für Tests im lokalen Netz; für `localhost` automatisch). Im Echtbetrieb immer HTTPS verwenden. |

Im Repository stehen **keine Zugangsdaten**. Passwörter werden nur als PBKDF2-Hash gespeichert, Sitzungstoken nur als SHA-256-Hash.

## Variante 1a: Cloudflare direkt aus GitHub (ohne Terminal)

Cloudflare baut und veröffentlicht die App selbst aus dem GitHub-Repository – bei jeder Änderung automatisch.

1. **D1-Datenbank anlegen:** Dashboard → *Storage & databases → D1 SQLite Database → Create*, Name `handball`, *Specify jurisdiction: EU*. Die angezeigte *Database ID* in `handball/wrangler.toml` bei `database_id` eintragen (für diese Installation bereits geschehen).
2. **Worker aus GitHub importieren:** *Compute → Workers & Pages → Create → Import a repository*, GitHub verbinden und das Repository auswählen. Einstellungen:
   - **Project name:** `maenner1-statistik` (muss dem `name` in `wrangler.toml` entsprechen)
   - **Root directory / Pfad:** `handball`
   - **Build command:** `npm run build`
   - **Deploy command:** `npm run cf:deploy:ci` (legt fehlende Tabellen an und veröffentlicht)
   - **Branch:** der Branch, auf dem die App liegt (nach dem Merge der Standard-Branch)
3. **Ersten Build abwarten** (Reiter *Deployments*). Die Datenbank ist dank `wrangler.toml` automatisch verbunden.
4. **Einrichtungscode setzen:** Worker → *Settings → Variables and Secrets → Add*, Typ **Secret**, Name `SETUP_CODE`, Wert: ein selbst gewähltes geheimes Wort → *Deploy*.
5. Die angezeigte Adresse (`https://maenner1-statistik.<konto>.workers.dev`) mit `/#/setup` öffnen und die Ersteinrichtung durchführen.

Schlägt der Build beim Anlegen der Tabellen mit einem Berechtigungsfehler fehl, im Dashboard unter *D1 → handball → Console* den Inhalt von `migrations/0001_init.sql` und danach `migrations/0002_rev_indexes.sql` ausführen und als Deploy command `npx wrangler deploy` eintragen.

## Variante 1: Cloudflare Workers + D1 (kostenlos)

```bash
cd handball
npm install
npx wrangler login                        # öffnet den Browser zur Anmeldung
npx wrangler d1 create handball           # gibt eine database_id aus
```

Datenschutz-Tipp: Mit `npx wrangler d1 create handball --jurisdiction eu` (Datenhaltung innerhalb der EU) bzw. mindestens `--location weur` (Standorthinweis Westeuropa) anlegen. Die verfügbaren Optionen zeigt `npx wrangler d1 create --help`.

Die ausgegebene `database_id` in `wrangler.toml` eintragen (ersetzt die vorhandene ID). Dann:

```bash
npx wrangler d1 migrations apply handball --remote   # Tabellen anlegen
npx wrangler secret put SETUP_CODE                    # geheimen Einrichtungscode eingeben
npm run cf:deploy                                     # baut die App und veröffentlicht sie
```

Wrangler zeigt die Adresse an, z. B. `https://maenner1-statistik.<konto>.workers.dev`. Dort `/#/setup` aufrufen und die Ersteinrichtung durchführen.

Hinweise:
- Die App ist ein einziger Worker; statische Dateien werden kostenlos ausgeliefert, nur `/api/*` zählt als Worker-Anfrage.
- Eine eigene Domain kann im Cloudflare-Dashboard unter *Workers → Einstellungen → Domains* verbunden werden (optional; Domainkosten fallen nur beim Registrar an).
- Neue Versionen: `git pull && npm install && npx wrangler d1 migrations apply handball --remote && npm run cf:deploy`.
- Lokal mit echter Worker-Laufzeit testen: `npm run build && npx wrangler d1 migrations apply handball --local && npm run cf:dev`.

## Variante 2: Self-Hosting mit Node.js

```bash
cd handball
npm install
npm run build
SETUP_CODE=mein-geheimer-code PORT=8787 npm start
```

Die Datenbank wird beim Start automatisch angelegt bzw. migriert. Für den Dauerbetrieb einen Prozessmanager verwenden, z. B. systemd:

```ini
# /etc/systemd/system/handball.service
[Unit]
Description=Handball Analytics
After=network.target

[Service]
WorkingDirectory=/opt/handball
Environment=SETUP_CODE=mein-geheimer-code
Environment=DB_PATH=/var/lib/handball/handball.sqlite
ExecStart=/usr/bin/node --experimental-strip-types server/node.ts
Restart=always
User=handball

[Install]
WantedBy=multi-user.target
```

**HTTPS ist Pflicht**, sobald die App über das Internet erreichbar ist (Sitzungscookie mit `Secure`, Service Worker/PWA). Einfach umsetzbar mit einem Reverse-Proxy wie Caddy (`handball.example.de { reverse_proxy localhost:8787 }`) – Caddy holt kostenlose Let's-Encrypt-Zertifikate automatisch.

## Als App installieren (PWA)

- **Android/Chrome:** Menü → *App installieren* bzw. *Zum Startbildschirm hinzufügen*.
- **iPhone/iPad (Safari):** Teilen-Symbol → *Zum Home-Bildschirm*.
- **PC (Chrome/Edge):** Installationssymbol in der Adressleiste.

Nach dem ersten Laden funktioniert die App auch ohne Netz; Änderungen werden später automatisch übertragen.
