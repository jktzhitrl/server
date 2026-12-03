# Betrieb: Sicherung, Wiederherstellung, Wartung

## Datensicherung

**Einstellungen → Export & Sicherung → Vollständige Sicherung** lädt eine JSON-Datei mit allen Fachdaten herunter (Mannschaft, Saisons, Spieler, Gegner, Spiele, Kader, Aktionen, Einstellungen). Nicht enthalten: Passwörter, Sitzungen, Freigabelinks.

Empfehlung:
- Nach jedem Spieltag sichern und die Datei an einem zweiten Ort ablegen (z. B. Vereins-Cloud).
- Vor Updates und vor einer Wiederherstellung zusätzlich sichern.

Zusätzlich auf Datenbankebene:
- **Cloudflare:** D1 bietet „Time Travel“ (Wiederherstellung auf einen früheren Zeitpunkt, im Free-Plan begrenzt auf die letzten Tage): `npx wrangler d1 time-travel info handball` bzw. `restore`. Export als SQL: `npx wrangler d1 export handball --remote --output=handball.sql`.
- **Node:** Die SQLite-Datei (`DB_PATH`) regelmäßig kopieren, z. B. per Cron: `sqlite3 /var/lib/handball/handball.sqlite ".backup '/backup/handball-$(date +%F).sqlite'"`.

## Wiederherstellung

**Einstellungen → Export & Sicherung → Wiederherstellen…** (nur Administrator):
1. Sicherungsdatei auswählen – Inhalt und Umfang werden angezeigt.
2. Zur Bestätigung `WIEDERHERSTELLEN` eingeben.
3. Der Server leert die Fachtabellen und spielt die Sicherung paketweise ein (D1-freundlich). Die Epoche wird erhöht: **alle Geräte laden automatisch den neuen Stand**. Konten und Freigabelinks bleiben bestehen.

Umzug zwischen Cloudflare und Self-Hosting: Sicherung auf dem alten System herunterladen, neues System einrichten (Ersteinrichtung), Sicherung einspielen, Freigabelinks neu erstellen.

## Beispieldaten

**Einstellungen → Beispieldaten laden** erzeugt 16 Spieler, 8 Gegner, 10 abgeschlossene und ein geplantes Spiel mit realistischen Aktionen. Alle Datensätze tragen die Kennung `demo-`. **Beispieldaten entfernen** löscht ausschließlich diese Datensätze vollständig (keine Soft-Deletes) und lädt alle Geräte neu; echte Daten bleiben unberührt.

## Updates

```bash
git pull
cd handball && npm install
npm test                 # optional
# Cloudflare:
npx wrangler d1 migrations apply handball --remote && npm run cf:deploy
# Node:
npm run build && systemctl restart handball   # Migrationen laufen beim Start automatisch
```

Installierte PWAs aktualisieren sich beim nächsten Öffnen selbstständig.

## Wartung

- **Freigabelinks** gelegentlich prüfen (Einstellungen → Spielerzugang: „zuletzt genutzt“) und zum Saisonwechsel neu ausstellen und alte widerrufen.
- **Konten** ausgeschiedener Betreuer löschen (Administrator).
- **Saisonwechsel:** neue Saison anlegen, Spieler der neuen Saison zuordnen (Rückennummern pro Saison), ausgeschiedene Spieler deaktivieren – ihre historischen Daten bleiben erhalten.
- Technische Bereinigung erfolgt automatisch (alte Idempotenzeinträge nach 60 Tagen).

## Fehlerbehebung

| Symptom | Ursache / Lösung |
|---|---|
| Sync-Symbol orange mit Zahl | Aktionen noch nicht übertragen (offline). Wird automatisch übertragen; Antippen zeigt Details und „Jetzt synchronisieren“. |
| Hinweis „Konflikt“ im Sync-Status | Zwei Geräte haben denselben Datensatz geändert; die neuere Änderung wurde übernommen. Ggf. im Spielbericht kontrollieren. |
| „Sitzung abgelaufen“ | Neu anmelden. Nicht übertragene Änderungen bleiben auf dem Gerät erhalten und werden danach übertragen. |
| Spieler sehen ein Spiel nicht | Spiel muss abgeschlossen **und** freigegeben sein (Spielbericht → „Freigeben“). Spieler-Geräte aktualisieren alle 2 Minuten. |
| Spieler-Link funktioniert nicht mehr | Link wurde widerrufen oder ist abgelaufen – neuen Link erstellen. |
| Anmeldung gesperrt | 8 Fehlversuche in 15 Minuten; 15 Minuten warten. Administrator kann das Passwort zurücksetzen. |
| Passwort des einzigen Administrators vergessen | Node: `sqlite3 handball.sqlite "DELETE FROM session; DELETE FROM coach;"` und anschließend Ersteinrichtung mit `SETUP_CODE` erneut durchführen (Fachdaten bleiben erhalten). Cloudflare: dieselben Befehle mit `npx wrangler d1 execute handball --remote --command "…"`. |
| Ersteinrichtung meldet „kein SETUP_CODE“ | Secret setzen (`npx wrangler secret put SETUP_CODE`) bzw. Umgebungsvariable beim Start angeben. |
