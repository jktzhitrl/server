# Installation über TestFlight – ohne Mac

GitHub baut die App auf einem Mac in der Cloud, signiert sie und lädt sie zu TestFlight hoch. Du brauchst nur
dein iPhone (oder einen beliebigen Computer) mit Browser. Alle Funktionen sind enthalten: Apple Health, Widgets und
Live Activity.

**Kosten:** Apple Developer Program 99 €/Jahr. GitHub ist für diesen Umfang kostenlos.
**Zeitbedarf:** einmalig etwa 30 Minuten, dazu die Wartezeit auf die Freischaltung durch Apple.

> Tipp: Die GitHub-Einstellungen gehen auf dem iPhone am besten in Safari mit *„aA“ → „Desktop-Website anfordern“*.

---

## 1. Apple Developer Program beitreten

1. Lade die App **„Apple Developer“** aus dem App Store und melde dich mit deiner Apple-ID an.
   Die Zwei-Faktor-Authentifizierung muss aktiv sein.
2. Tippe auf *Account → Jetzt registrieren* (Enroll) und wähle **Einzelperson**. Zahle die 99 €.
3. Warte auf die Bestätigungs-Mail. Das dauert meist wenige Stunden, selten 1–2 Tage.
4. Öffne danach **developer.apple.com/account** im Browser und bestätige alle angezeigten Vereinbarungen.
   Solange eine Vereinbarung offen ist, schlägt der Upload fehl.
5. Notiere dir unter *Membership details* die **Team ID**: 10 Zeichen, z. B. `A1B2C3D4E5`.

## 2. API-Schlüssel erstellen (damit GitHub für dich signieren darf)

1. Öffne **appstoreconnect.apple.com** → *Benutzer und Zugriff* → Reiter **Integrationen** →
   *App Store Connect API* → **Team-Schlüssel**. Beim ersten Mal musst du den Zugriff anfordern und bestätigen.
2. Tippe auf **„+“** (Schlüssel generieren), gib als Name `GitHub Keeper` ein und wähle den **Zugriff „Admin“**.
   Diese Rolle ist nötig, damit das Signier-Zertifikat automatisch erstellt werden kann.
3. Notiere dir die **Issuer-ID** (steht oben über der Liste) und die **Schlüssel-ID** des neuen Schlüssels.
4. Lade den Schlüssel herunter (**.p8-Datei**). Das geht **nur ein einziges Mal**. Öffne die Datei, z. B. in der
   Dateien-App mit *Teilen → In Notizen kopieren* oder in einem Texteditor. Du brauchst den gesamten Text inklusive
   der Zeilen `-----BEGIN PRIVATE KEY-----` und `-----END PRIVATE KEY-----`.

## 3. Schlüssel in GitHub hinterlegen

Öffne das Repository auf github.com → **Settings** → *Secrets and variables* → **Actions** →
**New repository secret** und lege diese vier Secrets an:

| Name | Inhalt |
|---|---|
| `ASC_KEY_ID` | Schlüssel-ID aus Schritt 2 |
| `ASC_ISSUER_ID` | Issuer-ID aus Schritt 2 |
| `ASC_PRIVATE_KEY` | kompletter Text der .p8-Datei |
| `APPLE_TEAM_ID` | Team ID aus Schritt 1 |

Secrets sind verschlüsselt. Niemand kann sie wieder auslesen, auch nicht Claude. Lösche die .p8-Datei danach
aus deinen Downloads und Notizen.

## 4. Ersten Build starten (registriert die App bei Apple)

1. Öffne im Repository den Reiter **Actions** → links **„Keeper Performance (TestFlight)“** → **Run workflow**
   → Branch `claude/keeper-performance-app-wasmqc` → *Run workflow*.
2. Der Lauf dauert etwa 10–15 Minuten. Dabei wird die Kennung `de.keeperperformance.app` (Bundle-ID) bei Apple
   registriert. **Der Upload am Ende schlägt beim ersten Mal wahrscheinlich fehl**, weil es die App in
   App Store Connect noch nicht gibt. Das ist normal.

## 5. App in App Store Connect anlegen

1. Öffne **appstoreconnect.apple.com → Apps → „+“ → Neue App**.
2. Fülle die Felder so aus:
   - Plattform: **iOS**
   - Name: z. B. `Keeper Performance HB`. Der Name muss im ganzen App Store einzigartig sein. Er ist nur intern
     sichtbar, auf dem Home-Bildschirm steht trotzdem „Keeper“.
   - Primäre Sprache: **Deutsch**
   - Bundle-ID: **de.keeperperformance.app** aus der Liste wählen
   - SKU: beliebig, z. B. `keeper1`
   - Benutzerzugriff: Vollständiger Zugriff
3. Starte den Workflow aus Schritt 4 **noch einmal**. Jetzt sollte der Upload klappen.

## 6. Auf dem iPhone installieren

1. In App Store Connect: deine App → Reiter **TestFlight**. Warte, bis der Build verarbeitet ist (5–30 Minuten).
2. Lege links unter *Interne Tests* mit **„+“** eine Gruppe an, z. B. „Ich“, und füge dich selbst als Tester hinzu.
3. Installiere die App **TestFlight** aus dem App Store. Öffne sie oder die Einladungs-Mail und tippe auf
   **Installieren**.
4. Starte Keeper, fülle das Onboarding aus und tippe dann auf *Profil → Verbindungen → Apple Health verwenden*.
   Damit Garmin-Daten ankommen, aktiviere in der **Garmin-Connect-App** unter *Einstellungen →
   Verbundene Apps → Apple Health* das Teilen.

## Updates

Jede Änderung an der App, die in den Branch gepusht wird, löst automatisch einen neuen Build aus. Er erscheint
nach der Verarbeitung in TestFlight. Ein Build ist **90 Tage** gültig. Kommt in der Zeit kein Update, startest du
den Workflow einfach manuell (Schritt 4). Deine Daten bleiben bei Updates erhalten.

## Fehlerbehebung

| Meldung im Workflow | Lösung |
|---|---|
| „No suitable application records were found“ / App nicht gefunden | Schritt 5 erledigen, dann Workflow erneut starten |
| Bundle-ID „is not available“ / bereits vergeben | Unter *Settings → Secrets and variables → Actions → Variables* die Variable `KEEPER_BUNDLE_ID` mit z. B. `de.deinname.keeper` anlegen. Diese ID dann in Schritt 5 verwenden. |
| „Cloud signing permission error“ / Zertifikat kann nicht erstellt werden | Der API-Schlüssel braucht die Rolle **Admin** (Schritt 2) |
| „A required agreement is missing or has expired“ | Auf developer.apple.com und in App Store Connect unter *Geschäftliches* alle Vereinbarungen bestätigen |
| Bundle-ID taucht in Schritt 5 nicht in der Liste auf | Auf developer.apple.com → *Certificates, IDs & Profiles → Identifiers → „+“ → App IDs* von Hand anlegen: Bundle-ID wie oben, Capabilities **HealthKit** und **App Groups** |
| Testbau statt Upload („Keine App-Store-Connect-Secrets hinterlegt“) | Die Secrets-Namen in Schritt 3 genau prüfen (Großschreibung) |

Kommst du nicht weiter, kopiere die rote Fehlermeldung aus dem Workflow-Protokoll in den Chat.
