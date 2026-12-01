# Installation auf dem iPhone

Keeper ist eine native iOS-App (Swift/SwiftUI, ab iOS 17). Für jede Installationsart wird einmal ein **Mac mit Xcode**
gebraucht, weil Apple native Apps nur so signieren lässt. Ausnahme ist Weg 2b: Ohne Mac baut GitHub Actions die App und lädt sie zu TestFlight hoch, siehe [TESTFLIGHT.md](TESTFLIGHT.md).

## Übersicht der Möglichkeiten

| Weg | Voraussetzungen | Laufende Kosten | Einschränkungen |
|---|---|---|---|
| **1. Direkt über Xcode (kostenlose Apple-ID)** | Mac, Xcode, USB-Kabel | **0 €** | App läuft **7 Tage**, danach erneut aus Xcode installieren (Daten bleiben erhalten). Widgets/App Groups können mit dem kostenlosen Team eingeschränkt sein, dann `project-ohne-widgets.yml` verwenden (siehe unten). |
| **1b. Direkt über Xcode (Apple Developer Program)** | wie 1 + Mitgliedschaft | **99 €/Jahr** | Signatur 1 Jahr gültig, alle Funktionen (Widgets, Live Activities, HealthKit). |
| **2. TestFlight** | Apple Developer Program, App Store Connect | 99 €/Jahr | Jeder Build ist **90 Tage** gültig. Interne Tester (du selbst) ohne Apple-Prüfung. Updates bequem über die TestFlight-App. |
| **2b. TestFlight per GitHub Actions (ohne Mac)** | Apple Developer Program, API-Schlüssel als GitHub-Secret | 99 €/Jahr | **Kein Mac nötig**, alles im Browser. Jede Änderung wird automatisch zu TestFlight hochgeladen. Anleitung: [TESTFLIGHT.md](TESTFLIGHT.md) |
| **3. App Store** | Apple Developer Program, Datenschutzerklärung (URL), App-Prüfung | 99 €/Jahr | Prüfung durch Apple, strenge Regeln für Gesundheitsdaten. Für reine Eigennutzung nicht nötig. |
| **4. Web-App (PWA)** | Webhosting | 0–5 €/Monat | **Kein HealthKit-Zugriff**, kein Zugriff auf Apple-Health-Daten der Garmin-Uhr, eingeschränkte Hintergrundfunktionen, keine Widgets/Live Activities. Wird deshalb **nicht empfohlen**. |

**Empfehlung:** Zum Ausprobieren Weg 1 (kostenlos). Für die dauerhafte tägliche Nutzung Weg 1b oder 2
(99 €/Jahr), weil die 7-Tage-Grenze sonst nervt. Abos für die App selbst gibt es nicht. Der KI-Coach ist optional
und kostet nur pro Anfrage über deinen eigenen API-Schlüssel.

## Schritt für Schritt (Weg 1/1b)

1. **Xcode** (ab 16) aus dem Mac App Store installieren und einmal starten.
2. **XcodeGen** installieren (erzeugt das Xcode-Projekt aus `project.yml`):
   ```bash
   brew install xcodegen
   ```
3. Repository klonen und Projekt erzeugen:
   ```bash
   git clone <repo-url>
   cd server/KeeperPerformance
   xcodegen generate
   open KeeperPerformance.xcodeproj
   ```
4. In Xcode: Projekt *KeeperPerformance* → Target **KeeperPerformance** → *Signing & Capabilities*:
   - *Team*: deine Apple-ID auswählen (Xcode → Settings → Accounts → „+“ falls noch nicht angemeldet).
   - Falls Xcode meldet, dass die Bundle-ID vergeben ist: in `project.yml` den Wert `KEEPER_BUNDLE_ID` ändern
     (z. B. `de.<deinname>.keeper`) und `xcodegen generate` erneut ausführen. Widget und App Group werden davon
     abgeleitet.
5. iPhone per Kabel verbinden, auf dem iPhone **Entwicklermodus** aktivieren:
   *Einstellungen → Datenschutz & Sicherheit → Entwicklermodus* (Neustart nötig).
6. In Xcode oben das iPhone als Ziel wählen und **▶︎ (Run)** drücken.
7. Beim ersten Mal auf dem iPhone: *Einstellungen → Allgemein → VPN & Geräteverwaltung → Entwickler-App vertrauen*.
8. In der App das Onboarding ausfüllen, dann *Profil → Verbindungen → Apple Health verwenden*.

### Falls das Signieren mit kostenlosem Konto an App Groups/Widgets scheitert

```bash
xcodegen generate --spec project-ohne-widgets.yml
```
Diese Variante enthält kein Widget und keine App Group. Alle anderen Funktionen bleiben erhalten.

## TestFlight (Weg 2)

1. Apple Developer Program beitreten (developer.apple.com, 99 €/Jahr).
2. In App Store Connect eine neue App mit deinem Bundle Identifier anlegen.
3. In Xcode: *Product → Archive* → *Distribute App* → *TestFlight & App Store* → hochladen.
4. In App Store Connect unter *TestFlight* dich selbst als internen Tester hinzufügen, auf dem iPhone die
   **TestFlight**-App installieren und Keeper installieren.

## Tests ausführen

```bash
cd KeeperPerformance
swift test --package-path Packages/KeeperCore     # Logik-Tests (macOS oder Linux mit Swift 5.9+)
```
Bei jedem Push baut GitHub Actions (`.github/workflows/keeper-performance.yml`) zusätzlich die iOS-App, startet sie
im Simulator und erstellt Screenshots (Artefakt `keeper-screenshots`).

## Updates

Neue Version holen (`git pull`), `xcodegen generate`, in Xcode erneut **Run**. Die Daten bleiben auf dem iPhone
erhalten. Vor größeren Updates empfiehlt sich trotzdem ein Backup über *Profil → Daten & Datenschutz → Export*.
