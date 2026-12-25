# Website der HSG Wolfen 2000

| Datei / Ordner | Inhalt |
|---|---|
| `index.html` | Die komplette Website (alle Seiten, Bilder und PDFs stecken in dieser einen Datei) |
| `instagram-daten/` | Instagram-Beiträge – `beitraege.json` füllt der Abruf automatisch, `manuell.json` die Redaktionsseite; nicht von Hand ändern |
| `redaktion/` | Redaktionsseite (`www.hsgwolfen2000.de/redaktion/`): Instagram-Beiträge eintragen und Mannschaften pflegen |
| `inhalte/` | Mannschaftsdaten der Teamseiten (`mannschaften.json`) und ihre Fotos – über die Redaktionsseite bearbeiten |
| `instagram/` | Programm, das Instagram abruft und den Teams zuordnet |
| `../.github/workflows/hsg-website.yml` | GitHub-Ablauf: alle 3 Stunden abrufen und zu IONOS hochladen |

## So funktioniert Instagram auf der Website

1. GitHub holt alle 3 Stunden **alle** Beiträge von @hsgwolfen2000e.v über die offizielle Instagram-Schnittstelle – auch alte.
2. Jeder Beitrag wird anhand seines Textes einer oder mehreren Mannschaften zugeordnet.
3. Texte und Bilder werden in `instagram-daten/` gespeichert und zusammen mit `index.html` per SFTP zu IONOS hochgeladen.
4. Die Website zeigt die Beiträge unter **News** (alle, mit „Ältere Beiträge laden“), auf jeder **Teamseite** (nur die des Teams) und die zwei neuesten auf der **Startseite**. Besucher laden dabei nichts von Instagram.

### Damit die Zuordnung klappt: Hashtags

Die Automatik erkennt ausgeschriebene Namen („1. Männer“, „weibliche D-Jugend“, „wJD“, „D-Mädels“ …). Am sichersten ist ein Kurz-Hashtag im Beitrag:

| Team | Hashtag | Team | Hashtag |
|---|---|---|---|
| 1. Männer | `#1maenner` | männl. E-Jugend | `#mje` |
| 2. Männer | `#2maenner` | weibl. C-Jugend | `#wjc` |
| Frauen | `#frauen` | weibl. D-Jugend | `#wjd` |
| männl. A-Jugend | `#mja` | weibl. E-Jugend | `#wje` |
| männl. C-Jugend | `#mjc` | F-Jugend | `#fjugend` |
| männl. C-Jugend II | `#mjc2` | Bambinis | `#bambinis` |

Mehrere Hashtags = mehrere Teams (z. B. Heimspieltag-Plakat). Beiträge ohne erkennbares Team erscheinen nur unter News.

### Falsch zugeordnet? Von Hand korrigieren

In `instagram/src/zuordnung.js` ganz unten in `MANUELL` eintragen. Das Kürzel steht im Link des Beitrags: `instagram.com/p/`**`C1a2B3c4D5e`**`/`

```js
export const MANUELL = {
  'C1a2B3c4D5e': ['frauen'],          // nur Frauen
  'DAbCdEfGhIj': [],                  // keinem Team, nur News
  'Cxyz0987654': 'ausblenden',        // gar nicht auf der Website
};
```

Nach dem Speichern auf GitHub läuft der Ablauf automatisch und die Website ist ein paar Minuten später aktuell.

## Beiträge von Hand eintragen (ohne Instagram-Zugang)

Solange kein Instagram-Schlüssel eingerichtet ist (oder für einzelne Beiträge zusätzlich), gibt es die **Redaktionsseite**: `https://www.hsgwolfen2000.de/redaktion/` (lokal: `http://localhost:8000/redaktion/`).

1. **Einmalig:** Einen GitHub-Zugangsschlüssel anlegen – <https://github.com/settings/personal-access-tokens/new>, *Only select repositories* → `jktzhitrl/server`, *Permissions → Contents: Read and write*. Auf der Redaktionsseite einfügen und „Verbinden“. Der Schlüssel bleibt nur im eigenen Browser gespeichert.
2. Pro Beitrag: Link des Instagram-Beitrags (Teilen → „Link kopieren“), Datum, Text vom Beitrag hineinkopieren, Bilder auswählen (vom Handy oder gespeichert; bei Videos ein Standbild). Die Mannschaften werden aus dem Text vorgeschlagen und können angepasst werden.
3. **Speichern & veröffentlichen** – der Beitrag landet in `instagram-daten/manuell.json`, die Bilder (auf 1080 px verkleinert) in `instagram-daten/bilder-manuell/`. GitHub lädt das automatisch zu IONOS hoch, nach ein paar Minuten ist er auf der Website.
4. In der Liste darunter lassen sich Beiträge bearbeiten oder löschen.

Die Seite ist ohne Schlüssel nutzlos (sie kann ohne ihn nichts speichern) und für Suchmaschinen gesperrt. Wird später der automatische Abruf eingerichtet, zeigt die Website bei doppelten Beiträgen die automatische Fassung.

## Mannschaften pflegen (Redaktionsseite, Reiter „Mannschaften“)

Auf der Redaktionsseite unter **Mannschaften** eine Mannschaft auswählen und bearbeiten:

- **Kopf:** Name, Liga/Untertitel, Kurztext, Hinweis-Kasten, großes Foto
- **Trainingszeiten** (Tag, Uhrzeit, Halle) und **Trainerteam** (Rolle, Name) – Zeilen hinzufügen, verschieben (↑ ↓), löschen (✕)
- **Die Mannschaft:** Mannschaftsfoto, Fotonachweis, Aufstellung nach Reihen
- **Kader:** Gruppen (z. B. Torhüter) mit Personen – Foto, Name, Rückennummer, Position, Größe, im Verein seit

**Speichern & veröffentlichen** schreibt `inhalte/mannschaften.json` (und neue Fotos nach `inhalte/bilder/`) in einem Commit, GitHub lädt es zu IONOS hoch. Fotos, die nicht mehr gebraucht werden, werden gelöscht. Spiele und Tabelle kommen weiterhin aus nuLiga.

Die Website liest `inhalte/mannschaften.json` beim Aufruf einer Teamseite. Fehlt die Datei (z. B. wenn `index.html` per Doppelklick geöffnet wird), zeigt sie die Teamseiten so, wie sie in `index.html` stehen.

## Einrichtung (einmalig)

### 1. Instagram-Zugangsschlüssel

1. Das Instagram-Konto muss ein **professionelles Konto** sein (Business oder Creator): in der Instagram-App unter Einstellungen → Kontotyp.
2. Auf <https://developers.facebook.com> eine App anlegen, Anwendungsfall **„Instagram API mit Instagram-Login“** (Instagram API with Instagram Login).
3. In der App unter *API-Einrichtung mit Instagram-Login* → *Zugriffsschlüssel generieren* das Vereinskonto hinzufügen und anmelden. Benötigt wird nur die Berechtigung `instagram_business_basic`.
4. Den angezeigten **Langzeit-Zugriffsschlüssel** (gilt 60 Tage) kopieren.

Eine App-Prüfung durch Meta ist nicht nötig, solange nur das eigene Konto abgerufen wird.

### 2. Secrets in GitHub eintragen

Repository → *Settings* → *Secrets and variables* → *Actions* → *New repository secret*:

| Name | Wert |
|---|---|
| `IG_TOKEN` | der Instagram-Zugriffsschlüssel |
| `IONOS_SFTP_HOST` | SFTP-Server aus dem IONOS-Kundenbereich (Hosting → SFTP & SSH), z. B. `access-123456.webspace-host.com` |
| `IONOS_SFTP_USER` | SFTP-Benutzername |
| `IONOS_SFTP_PASSWORD` | SFTP-Passwort |
| `GH_PAT` *(empfohlen)* | Fine-grained Personal Access Token nur für dieses Repository mit der Berechtigung **Secrets: Read and write**. Damit speichert der Ablauf den verlängerten Instagram-Schlüssel selbst – ohne ihn läuft der Schlüssel nach 60 Tagen ab. |

Liegt die Website auf dem Webspace nicht im Hauptordner: unter *Variables* die Variable `IONOS_SFTP_PFAD` anlegen (z. B. `/hsgwolfen2000`). Die Domain muss bei IONOS auf diesen Ordner zeigen.

**Wichtig:** Hochgeladen werden nur `index.html`, `instagram-daten/`, `inhalte/`, `redaktion/` und die zwei Dateien `instagram/src/zuordnung.js` und `instagram/src/beitrag.js` (die braucht die Redaktionsseite). Andere Dateien auf dem Webspace bleiben, wie sie sind.

### 3. Starten

- GitHub → *Actions* → *HSG-Website – Instagram abrufen & zu IONOS hochladen* → **Run workflow**.
- Der erste Lauf holt alle alten Beiträge, das kann ein paar Minuten dauern. Im Protokoll steht am Ende, wie viele Beiträge welchem Team zugeordnet wurden.
- Der automatische 3-Stunden-Rhythmus läuft nur auf dem **Standard-Branch** des Repositorys – der Ablauf muss also dorthin gemergt sein.

## Prüfen auf dem eigenen Rechner

```bash
cd hsg-wolfen-website/instagram
npm test                                   # Zuordnung und Abruf testen (ohne Internet)
IG_TOKEN=... node scripts/abrufen.js       # echter Abruf nach ../instagram-daten
cd .. && python3 -m http.server 8000       # dann http://localhost:8000 öffnen
```

Die Instagram-Beiträge erscheinen nur, wenn die Seite über einen Webserver geöffnet wird (nicht per Doppelklick auf die Datei).
