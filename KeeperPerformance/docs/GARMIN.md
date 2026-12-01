# Garmin-Connect-Integration

## Wichtiger Hinweis zur Prüfung

Die offizielle Seite **https://developer.garmin.com/gc-developer-program/** war aus der Entwicklungsumgebung
**nicht erreichbar** (Netzwerksperre). Die folgenden Angaben beruhen auf meinem Kenntnisstand zum Garmin
Connect Developer Program. **Bitte vor der Beantragung auf der Garmin-Seite gegenprüfen**, da Garmin
Bedingungen und Endpunkte ändern kann. Alle Garmin-URLs sind im Relay deshalb konfigurierbar.

## Was Garmin offiziell anbietet

| Schnittstelle | Inhalt | Relevanz für Keeper |
|---|---|---|
| **Health API** | Tageszusammenfassungen (Schritte, Kalorien, Ruhepuls, Stress), Schlaf (Dauer, Phasen, Sleep Score), HRV-Zusammenfassung, Body Battery (über Stress-Details), Körperzusammensetzung (Gewicht, Körperfett), User Metrics (VO2max), Pulsoximetrie, Atmung | Kern der Synchronisierung |
| **Activity API** | Aktivitäten mit Zusammenfassung und Details (Dauer, Herzfrequenz, Kalorien) | Garmin-Trainings im Verlauf |
| **Training API** | Eigene Workouts und Trainingspläne nach Garmin Connect übertragen; sie synchronisieren sich auf kompatible Uhren | Übertragung von Keeper-Einheiten an die Uhr |
| Courses API, Women's Health API | Strecken bzw. Zyklusdaten | nicht benötigt |

**Datenfluss:** Garmin sendet Daten per **Push** (Daten im Request) oder **Ping** (Benachrichtigung mit
Callback-URL zum Abholen) an einen **registrierten HTTPS-Endpunkt des Entwicklers**. Eine iPhone-App kann diese
Daten also nicht direkt bei Garmin abholen. Deshalb gibt es den kleinen **Keeper-Relay** (`relay/`).

**Anmeldung:** OAuth 2.0 mit PKCE (Garmin hat die Partner-APIs von OAuth 1.0a umgestellt). Das Client-Secret darf
nicht in die App, es bleibt im Relay.

## Zugang und Kosten

- Der Zugang muss bei Garmin **beantragt** werden und wird von Garmin **geprüft**. Das Programm richtet sich
  laut Garmin vorrangig an **Unternehmen und Organisationen**. Anfragen von Privatpersonen für eine
  reine Eigennutzung werden nach meinem Kenntnisstand häufig nicht freigeschaltet.
- Eine „**Garmin Connect Personal API**“ als eigenes, offizielles Angebot für Privatpersonen konnte ich **nicht
  verifizieren**. Falls Garmin inzwischen einen solchen persönlichen Zugang anbietet, passt die Architektur
  trotzdem: Relay-URLs und Token-Endpunkte sind konfigurierbar.
- Für freigeschaltete Entwickler ist die Nutzung nach meinem Kenntnisstand **ohne Lizenzgebühr**. Bitte in den
  Programmbedingungen prüfen.
- **Inoffizielle Wege** (Login-Nachbau, private Endpunkte, Bibliotheken wie „garminconnect“/„garth“) verstoßen
  gegen Garmins Nutzungsbedingungen und werden in Keeper bewusst **nicht** verwendet.

## Empfohlener Weg heute: Garmin → Apple Health → Keeper

Ohne Developer-Zugang funktioniert sofort und kostenlos:

1. Garmin-Connect-App → *Mehr* → *Einstellungen* → *Verbundene Apps* → *Apple Health* → Freigaben aktivieren.
2. In Keeper: *Profil → Verbindungen → Apple Health verwenden* und den Zugriff erlauben.

| Messwert | über Apple Health | nur Garmin-API |
|---|---|---|
| Schritte, aktive Kalorien | ✓ | |
| Herzfrequenz, Ruhepuls | ✓ | |
| Schlafdauer | ✓ | |
| Gewicht/Körperfett (Index-Waage) | ✓ | |
| HRV | teilweise¹ | ✓ (RMSSD) |
| VO2max | teilweise¹ | ✓ |
| **Body Battery** | ✗ | ✓ |
| **Stresslevel** | ✗ | ✓ |
| **Trainingsbereitschaft, Erholungszeit, Trainingsbelastung** | ✗ | nur teilweise über API² |
| Sleep Score | ✗ | ✓ |

¹ Was Garmin nach Apple Health schreibt, hängt von Uhr und App-Version ab. Keeper zeigt in
*Profil → Verbindungen* genau an, welche Werte tatsächlich geliefert wurden.
² Trainingsbereitschaft und Erholungszeit sind nach meinem Kenntnisstand nicht vollständig in der Health API enthalten.
Keeper berechnet die Trainingsbelastung deshalb selbst (Session-RPE × Minuten) und kennzeichnet sie als „Berechnet“.

**Hinweis HRV:** Apple Health speichert SDNN, Garmin misst RMSSD. Die Werte sind nicht vergleichbar. Keeper nutzt pro
Messwert immer nur eine Quelle (Garmin vor Apple Health) und vergleicht HRV nur mit der eigenen Basislinie.

Nicht verfügbare Werte zeigt Keeper als **„nicht verfügbar“** an, sie werden nie geschätzt.

## Optional: Direktanbindung über den Keeper-Relay

Voraussetzung: von Garmin freigeschalteter Developer-Zugang (Client-ID/Secret).

1. Kostenloses Cloudflare-Konto anlegen, Node.js installieren.
2. Im Ordner `relay/`:
   ```bash
   npx wrangler login
   npx wrangler kv namespace create KEEPER_KV      # ID in wrangler.toml eintragen
   npx wrangler secret put GARMIN_CLIENT_ID
   npx wrangler secret put GARMIN_CLIENT_SECRET
   npx wrangler secret put PUSH_SECRET              # beliebige lange Zufallszeichenkette
   npx wrangler deploy
   ```
3. `PUBLIC_URL` in `wrangler.toml` auf die Worker-Adresse setzen und erneut deployen.
4. Im Garmin-Developer-Portal:
   - Redirect-URL: `https://<worker>/garmin/callback`
   - Push-Endpunkte je Datentyp: `https://<worker>/garmin/push/dailies?key=<PUSH_SECRET>`, ebenso `sleeps`, `hrv`,
     `bodyComps`, `userMetrics`, `stressDetails`, `activities`.
5. In Keeper: *Profil → Verbindungen → Garmin Connect* die Worker-Adresse eintragen → *Mit Garmin Connect verbinden*.
   Das App-Token wird im iOS-Schlüsselbund gespeichert.

Kosten: Der kostenlose Cloudflare-Tarif (Worker + KV) reicht für eine Person.

### Trainings an Garmin Connect / die Uhr übertragen

Mit freigeschalteter **Training API** überträgt *Einheit → „An Garmin Connect senden“* die Einheit über den Relay.
Nach der nächsten Synchronisierung erscheint sie auf kompatiblen Uhren unter *Training → Workouts*.
Der Relay übersetzt Keepers Format in eine vereinfachte Garmin-Workout-Struktur (`relay/src/index.js`, Funktion
`workouts`). Die genaue Feldstruktur bitte nach der Freischaltung mit der Training-API-Dokumentation abgleichen.

Ohne Training API gibt es diese Alternativen:
- die Einheit in der Garmin-Connect-App manuell als Krafttraining-Workout anlegen,
- auf der Uhr *Krafttraining* starten. Keeper zeigt parallel die Sätze und den Pausentimer an.
