# Datenschutz (DSGVO) – Hinweise für Betreiber

> Dies ist keine Rechtsberatung. Die Hinweise beschreiben, wie die App datensparsam gebaut ist und was der Verein als Verantwortlicher regeln sollte.

## Verantwortlicher

Verantwortlich im Sinne der DSGVO ist der Verein bzw. die Person, die die Installation betreibt. Cloudflare ist bei der Cloud-Variante Auftragsverarbeiter (Data Processing Addendum im Cloudflare-Dashboard akzeptieren). Beim Self-Hosting gibt es keinen weiteren Dienstleister.

## Verarbeitete Daten

| Kategorie | Daten | Zweck |
|---|---|---|
| Spieler | Vor-/Nachname, optional Spitzname, Rückennummer, Position, optional Foto, Saisonzugehörigkeit | Zuordnung der Statistik |
| Leistungsdaten | Spielaktionen mit Halbzeit und Spielminute | Sportliche Leistungsanalyse |
| Trainer/Betreuer | Name, E-Mail, Passwort-Hash, Anmeldezeitpunkte, Sitzungen (Token-Hash, Browserkennung) | Zugangsschutz |
| Technisch | Sitzungs-Cookie (Trainer), Zugangsschlüssel im Browser (Spieler), lokale Zwischenspeicherung in IndexedDB | Betrieb, Offline-Nutzung |

**Nicht** verarbeitet werden: Gesundheitsdaten, Einsatz-/Spielzeiten, Wurfpositionen, Daten gegnerischer Spieler, Standort, Werbe- oder Tracking-Daten. Es werden keine externen Dienste (CDNs, Schriften, Analyse, KI) eingebunden.

## Rechtsgrundlage

Für die interne Leistungsanalyse im Mannschaftssport kommt in der Regel das **berechtigte Interesse** des Vereins (Art. 6 Abs. 1 lit. f DSGVO) oder die **Einwilligung** (Art. 6 Abs. 1 lit. a) in Betracht; für Fotos empfiehlt sich stets eine Einwilligung. Die gewählte Grundlage sollte schriftlich festgehalten werden (Verzeichnis von Verarbeitungstätigkeiten, Art. 30).

## Informationspflicht (Art. 13)

Die Spieler sind vor Beginn zu informieren. Die App enthält eine Seite **Datenschutz** (erreichbar ohne Anmeldung), die die Verarbeitung beschreibt. Ergänzt werden sollten: Name/Kontakt des Vereins, ggf. Datenschutzbeauftragter, Rechtsgrundlage, Speicherdauer. Bei Self-Hosting: Text in `src/pages/Privacy.tsx` anpassen.

## Datenminimierung und Zugriffsschutz (Art. 5, 25, 32)

- Spieler sehen nur abgeschlossene **und ausdrücklich freigegebene** Spiele; Trainernotizen nur, wenn sie als öffentlich markiert sind.
- Der Mannschaftslink ist nicht erratbar, befristbar und jederzeit widerrufbar; Inhalte sind für Suchmaschinen gesperrt.
- Passwörter als PBKDF2-Hash, Sitzungstoken nur als Hash, HttpOnly-/Secure-Cookies, Anmeldesperre, serverseitige Rechteprüfung (Details in ARCHITEKTUR.md).
- Fotos werden auf dem Gerät auf 256 px verkleinert, bevor sie gespeichert werden.

## Betroffenenrechte

| Recht | Umsetzung in der App |
|---|---|
| Auskunft / Datenübertragbarkeit | Mannschaft → Spieler → **Personenbezogene Daten exportieren** (JSON mit Stammdaten, Kader- und Aktionsdaten) |
| Berichtigung | Spielerdaten und einzelne Aktionen sind bearbeitbar |
| Einschränkung | Spieler **deaktivieren** („Deaktivieren (Austritt)“) (erscheint nicht mehr in Auswahllisten) |
| Löschung | **Endgültig löschen**: Name, Foto und Nummern werden entfernt (anonymisiert), Kader- und Saisonzuordnungen gelöscht, Aktionen vom Spieler gelöst. Mannschaftswerte (z. B. Endergebnis) bleiben korrekt. |

Hinweis: Bereits heruntergeladene Exporte und Sicherungen enthalten die Daten weiterhin; sie sind ggf. separat zu löschen. Nach einer Löschung sollte eine neue Sicherung erstellt und ältere Sicherungen nach der festgelegten Frist vernichtet werden.

## Speicherdauer

Empfehlung: Festlegen und dokumentieren, z. B. „Löschung bzw. Anonymisierung zwei Saisons nach Ausscheiden aus der Mannschaft“. Ausgeschiedene Spieler können über *Endgültig löschen* anonymisiert werden.

## Geräte der Trainer

Lokale Daten liegen in IndexedDB des Browsers. **Abmelden** löscht alle lokalen Daten auf dem Gerät. Geräte mit Trainerzugang sollten eine Bildschirmsperre haben.
