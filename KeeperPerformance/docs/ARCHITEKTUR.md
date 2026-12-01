# Technische Architektur

## Grundsätze

- **Native iOS-App** (Swift 5.9, SwiftUI, iOS 17+, Observation-Framework), deutsche Oberfläche.
- **Offline first:** Alle Daten liegen lokal als JSON-Datei im Application-Support-Ordner (iOS-Dateischutz).
  Training, Mobility, Kalender, Check-in und regelbasierter Coach funktionieren ohne Internet.
- **Saubere Trennung:**
  - `Packages/KeeperCore`: Datenmodell, Trainingslogik, Bibliotheken, Speicherung und Export. Reines Swift ohne UI
    und HealthKit, deshalb mit `swift test` auch unter macOS/Linux testbar.
  - `App/Features`: Oberfläche (SwiftUI)
  - `App/Integrations`: externe Schnittstellen (HealthKit, Garmin-Relay, Claude API, Schlüsselbund, Live Activity)
  - `App/AppStore.swift`: App-Zustand, der UI, Logik und Schnittstellen verbindet
  - `Widgets`: WidgetKit-Erweiterung (Widget + Live Activity)
  - `relay`: optionaler, selbst betriebener Garmin-Relay (Cloudflare Worker)
- **Keine erfundenen Messdaten:** Jeder Messwert trägt seine Quelle (`DataSource`). Fehlende Werte werden als
  „nicht verfügbar“ angezeigt und in Berechnungen nicht geschätzt. Beispieldaten gibt es nur im Demo-Modus, sie
  sind als `DEMO` gekennzeichnet und liegen in einer getrennten Datei.
- **Kostengünstig:** keine Abos, kein eigener Server nötig. Optional: Cloudflare-Gratis-Tarif (Garmin-Relay) und
  nutzungsbasierte Claude API (KI-Coach).

## Projektstruktur

```
KeeperPerformance/
├── project.yml                     XcodeGen-Projekt (App + Widget)
├── project-ohne-widgets.yml        Variante für kostenlose Apple-ID
├── Packages/KeeperCore/
│   ├── Sources/KeeperCore/
│   │   ├── Models/                 Enums, Profil, Training, Session, Kalender, Gesundheit, AppData
│   │   ├── Library/                Übungen (70+), Einheiten (23), Mobility-Routinen (11), Catalog
│   │   ├── Logic/                  Readiness, Progression & Rekorde, Wochenplaner, Coach, Statistik
│   │   ├── Storage/                JSON-Speicher, CSV/JSON-Export, Demo-Daten
│   │   └── Integrations/           Garmin-Health-API-Mapping
│   └── Tests/KeeperCoreTests/      Unit-Tests der gesamten Logik
├── App/
│   ├── KeeperPerformanceApp.swift  Einstieg, Tab-Navigation (Heute, Training, Kalender, Fortschritt, Profil)
│   ├── AppStore.swift              Zustand & Aktionen
│   ├── Design/Theme.swift          Farben (Anthrazit/Neongrün), Karten, Kacheln, große Buttons
│   ├── Features/
│   │   ├── Onboarding/             Sportlerprofil (auch im Profil wiederverwendet)
│   │   ├── Today/                  Dashboard, Check-in, Coach, Ernährung
│   │   ├── Training/               Einheiten, Filter, Editor, Übungen, Trainingsmodus, Mobility-Player, Verlauf
│   │   ├── Calendar/               Tag/Woche/Monat, Editor, Änderungsprotokoll
│   │   ├── Progress/               Kraft, Volumen, Gewicht, Schlaf, Rekorde, Tests, Spiele, Körper
│   │   └── Profile/                Profil, Verbindungen, Darstellung, KI, Datenschutz
│   ├── Integrations/               HealthKitService, GarminService, KeychainStore, AICoachClient, LiveActivity
│   └── Resources/                  Assets (App-Icon), generierte Info.plist/Entitlements
├── Shared/                         Von App und Widget genutzt (Widget-Snapshot, Live-Activity-Attribute)
├── Widgets/                        Widget „Regeneration & Plan“, Live Activity für das Training
├── relay/                          Garmin-Relay (Cloudflare Worker)
└── docs/                           Diese Dokumentation
```

## Datenfluss

```
 Apple Health ──HealthKitService──┐
                                   ├─► MetricSample (mit Quelle) ─► MetricSelector (eine Quelle je Wert)
 Garmin → Relay ──GarminService ───┘                                   │
 Check-in, manuelle Eingaben ──────────────────────────────────────────┤
                                                                       ▼
                                  ReadinessEngine ──► Ampel + Begründung + Sperre bei Beschwerden
                                        │
           Profil + Kalender ──► PlanGenerator ──► Wochenplan (mit autoReason, PlanChange-Protokoll, Undo)
                                        │
            Vorlagen ──► WorkoutSession ──► ProgressionEngine / RecordTracker / Statistik
                                        │
                     AppStore ──► JSONFileStore (lokal) ──► Widget-Snapshot (App Group)
```

## Zentrale Logik (KeeperCore)

| Baustein | Funktion |
|---|---|
| `ReadinessEngine` | Kombiniert Check-in (Gewicht 2,0), HRV und Ruhepuls relativ zur 28-Tage-Basislinie, Schlaf, Body Battery, Garmin-Trainingsbereitschaft und das Belastungsverhältnis (akut/chronisch). Nur vorhandene Werte zählen. Schmerzen ≥ 3/10 oder starker Muskelkater → `blockProgression`. Schmerzen ≥ 6/10 → Hinweis auf ärztliche Abklärung. |
| `LoadCalculator` | Session-RPE × Minuten (Foster), ACWR erst ab 3 Wochen Historie |
| `ProgressionEngine` | Doppelte Progression (erst Wiederholungen, dann Gewicht) mit RPE/RIR. Reduktion bei Überlastung. **Keine Steigerung bei Beschwerden.** |
| `RecordTracker` | Schwerstes Gewicht, geschätztes 1RM (Epley), Wiederholungen, Volumen, Zeit |
| `PlanGenerator` | Legt wiederkehrende Trainings und Spiele an. Plant Krafteinheiten je Saisonphase, ohne Krafttraining an MD, MD-1 und MD+1. MD-2 nur kurz (Wettkampfphase). Keine aufeinanderfolgenden Krafttage. Regeneration nach Spielen, Mobility an freien Tagen. Manuelle und fixierte Einträge bleiben unberührt. Jede Änderung wird begründet und ist rückgängig machbar. |
| `RuleBasedCoach` | Offline-Antworten auf typische Fragen auf Basis der echten Daten, gekennzeichnet als „Regelbasierte Empfehlung“ |
| `CoachContext.summary()` | Datensparsame Zusammenfassung für den optionalen KI-Coach |
| `WeightStats` | 7-/30-Tage-Durchschnitt, Wochentrend (Regression), Einordnung zum Ziel |
| `MetricSelector` | Eine Quelle pro Messwert (Garmin > Apple Health > manuell), vermeidet z. B. die Vermischung von RMSSD und SDNN |
| `DataExporter` | Vollständiger JSON-Export/Import und CSV je Bereich |

## Sicherheit & Datenschutz

- Lokale Speicherung mit `completeFileProtectionUntilFirstUserAuthentication`, Medien mit `completeFileProtection`
- API-Schlüssel und Relay-Token nur im **iOS-Schlüsselbund** (`AfterFirstUnlockThisDeviceOnly`), nicht im Export
- Garmin-Client-Secret ausschließlich im Relay (Cloudflare Secret)
- KI: nur mit ausdrücklicher Zustimmung, nur eine Zusammenfassung, Name wird nicht gesendet
- Vollständige Löschung: *Profil → Daten & Datenschutz*. Löscht Daten, Medien, Schlüsselbund-Einträge und Widget-Daten.
- Kein Tracking, keine Analyse-SDKs, keine Werbung

## Umsetzungsstand

| Bereich | Stand |
|---|---|
| Sportlerprofil & Onboarding (alle Angaben änderbar) | ✓ |
| Dashboard (Plan, Empfehlung, Regeneration, Messwerte mit Quelle, Termine, Fortschritt, Schnellstart) | ✓ |
| Kalender Tag/Woche/Monat, automatische und manuelle Planung, Protokoll mit Rückgängig | ✓ |
| Übungsbibliothek (70+ Übungen mit Anleitung, Fehlern, Sicherheit, Varianten, Torhüter-Nutzen) | ✓ |
| Einheiten-Bibliothek (23), Filter, eigene Einheiten, Bearbeiten, Duplizieren, Favoriten | ✓ |
| Krafttrainings-Tracker (Sätze, Gewichte, Aufwärmsätze, Pausentimer, Supersätze/Zirkel, RPE/RIR, Rekorde, Progression, Vergleich, Alternativen, Pause/Fortsetzen) | ✓ |
| Mobility-Routinen 5–30 min mit Timer und Seiten-/Übungswechsel | ✓ |
| Gewicht & Körper (Ø 7/30 Tage, Ziel, Körperfett, Maße, Fotos) | ✓ |
| Apple Health (lesen; optional Workouts/Gewicht schreiben) | ✓ |
| Garmin über offizielle API (Relay-Vorlage, Mapping, Training-API-Weiterleitung) | ✓ implementiert, **benötigt Garmin-Freischaltung** |
| Regenerationsanalyse & tägliche Planänderung | ✓ |
| Coach regelbasiert + optional KI (Claude) | ✓ |
| Ernährung (einfach/detailliert, Wasser, Ziele, Planung, Spieltag) | ✓ |
| Statistiken, Leistungstests (inkl. App-Reaktionstest), Spieldokumentation | ✓ |
| Widget, Live Activity, Dark/Light, Akzentfarben | ✓ |
| Export CSV/JSON, Import, vollständige Löschung | ✓ |
| Cloud-Backup | über JSON-Export in iCloud Drive/Dateien. Automatisches iCloud-Sync (CloudKit) ist als nächster Schritt vorgesehen und benötigt das Developer Program. |
| Übungsmedien | neutrale SF-Symbole + eigene Fotos/Videos je Übung. Es werden bewusst keine fremden Medien mitgeliefert. |

## Mögliche nächste Schritte

1. Eigene Illustrationen bzw. selbst gedrehte Videos für alle Übungen (siehe `docs/MEDIEN.md`)
2. CloudKit-Synchronisierung (privat, ohne eigenen Server)
3. Lokale Erinnerungen (Check-in am Morgen, Mobility am Abend)
4. Apple-Watch-Begleit-App für Satz-Erfassung am Handgelenk
5. HealthKit-Hintergrundaktualisierung (`HKObserverQuery`)
