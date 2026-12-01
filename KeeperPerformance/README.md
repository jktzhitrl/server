# Keeper Performance – Fitness-App für Handballtorhüter

Native iPhone-App (Swift/SwiftUI, iOS 17+) als persönliches Trainingszentrum für Handballtorhüter. Sie verbindet
Trainingsplanung, Krafttraining, Mobility, Regeneration, Gesundheitsdaten, Ernährung und Fortschrittskontrolle.

| Heute | Training | Kalender | Fortschritt | Profil |
|---|---|---|---|---|
| ![](docs/screenshots/dark-heute.png) | ![](docs/screenshots/dark-training.png) | ![](docs/screenshots/dark-kalender.png) | ![](docs/screenshots/dark-fortschritt.png) | ![](docs/screenshots/dark-profil.png) |

*Screenshots aus dem iPhone-Simulator im Demo-Modus (Beispieldaten), automatisch bei jedem Push erzeugt.*

## Funktionen

- **Sportlerprofil:** Onboarding mit Körperdaten, Niveau, Spielklasse, Zielen (priorisiert), Trainings- und Spieltagen,
  Zeitbudget, Geräten, Studio-/Hallenzugang, Beweglichkeit, Einschränkungen und Garmin-Modell. Alles jederzeit änderbar.
- **Heute:** Tagesplan mit Startknopf, Empfehlung, Regenerationsampel mit Begründung, Body Battery, HRV, Schlaf,
  Ruhepuls, Belastung, Gewicht. Jeder Wert zeigt seine Quelle; fehlende Werte stehen als „nicht verfügbar“ da.
  Dazu anstehende Trainings und Spiele, Tages- und Wochenfortschritt, Schnellstart.
- **Training:** 70+ Übungen mit Anleitung, Muskeln, Geräten, Fehlern, Sicherheit, Varianten, Alternativen und
  Torhüter-Nutzen. 23 bearbeitbare Einheiten von Ganzkörper bis Spielaktivierung, mit Filtern nach Dauer,
  Intensität, Ziel, Muskelgruppe, Ort und Geräten. Eigene Einheiten, Duplizieren, Favoriten.
- **Trainingsmodus:** Schritt-für-Schritt-Führung, Gewicht/Wdh. mit großen Tasten, Aufwärmsätze, automatischer
  Pausentimer, Supersätze/Zirkel, RPE/RIR, Progressionsvorschläge, Vergleich zur letzten Einheit, Alternativübungen,
  Pause/Fortsetzen, persönliche Rekorde, Live Activity.
- **Mobility:** 11 geführte Routinen (5/10/15/20/30 min) für Hüfte, Adduktoren, Leiste, Beinrückseite,
  Sprunggelenke, BWS, Schulter und Rücken. Mit Timer, Seiten- und Übungswechsel-Hinweisen.
- **Kalender:** Tag/Woche/Monat. Automatischer Wochenplan nach Saisonphase und Spielen (kein Krafttraining an MD-1,
  MD und MD+1), Anpassung an Erholung und Beschwerden. Jede Änderung ist begründet, fixierbar und rückgängig machbar.
- **Coach:** regelbasiert und offline. Optional KI-Coach (Claude) mit eigenem API-Schlüssel und ausdrücklicher
  Zustimmung. Antworten sind als KI- bzw. regelbasierte Empfehlung gekennzeichnet, ohne Diagnosen.
- **Körper & Ernährung:** Gewicht (Ø 7/30 Tage, Trend, Ziel), Körperfett, Maße, Fortschrittsfotos.
  Ernährung im einfachen oder detaillierten Modus, Wasser, Mahlzeitenplan, Spieltag-Ratgeber.
- **Fortschritt:** Kraftkurven (1RM), Volumen, Häufigkeit, Belastung, Mobility, Schlaf/HRV/Ruhepuls, Rekorde,
  Zielerreichung, Torhüter-Leistungstests (inkl. Reaktionstest in der App) und Spieldokumentation (Paraden, Quote, 7 m).
- **Daten:** lokale Speicherung, Export als JSON und CSV, Import, vollständige Löschung, Demo-Modus mit eindeutig
  gekennzeichneten Beispieldaten.

## Gesundheitsdaten

- **Apple Health** (sofort nutzbar): Garmin Connect kann Schritte, Herzfrequenz, Ruhepuls, Schlaf, Gewicht u. a. nach
  Apple Health schreiben, Keeper liest sie von dort.
- **Garmin Connect direkt:** über das offizielle Garmin Connect Developer Program und einen kleinen, selbst
  betriebenen Relay (Cloudflare-Gratis-Tarif). Body Battery, Stress und Sleep Score gibt es nur auf diesem Weg.
  Dafür ist eine **Freischaltung durch Garmin** nötig. Details, Einschränkungen und Prüfhinweise stehen in
  [docs/GARMIN.md](docs/GARMIN.md).

## Schnellstart

```bash
brew install xcodegen
cd KeeperPerformance
xcodegen generate
open KeeperPerformance.xcodeproj      # Team wählen, iPhone anschließen, Run
```

**Ohne Mac:** [Installation über TestFlight](docs/TESTFLIGHT.md) (GitHub baut und lädt hoch).

**Kostenlos, ohne Apple-Konto:** die [Web-App (PWA)](../KeeperWeb/README.md) mit denselben Funktionen. Garmin-Werte trägt man dort im Check-in von Hand ein.

Ausführlich, mit allen Installationswegen und Kosten: [docs/INSTALLATION.md](docs/INSTALLATION.md)

## Dokumentation

- [Architektur & Umsetzungsstand](docs/ARCHITEKTUR.md)
- [Installation (Xcode, TestFlight, App Store, PWA)](docs/INSTALLATION.md)
- [Garmin-Integration](docs/GARMIN.md)
- [Übungsmedien](docs/MEDIEN.md)

## Tests

```bash
swift test --package-path Packages/KeeperCore
```

Die Tests decken Bibliotheksintegrität, Satzlogik, Progression, Rekorde, Erholungsbewertung (inkl. fehlender
Daten und Schmerzen), Wochenplaner (Spieltagsregeln, Stabilität, Undo), Garmin-Mapping, Export/Import, Demo-Daten,
Gewichtsstatistik, Coach und Ernährungsziele ab. GitHub Actions führt sie bei jedem Push aus, baut die iOS-App und
startet sie im Simulator.

## Hinweis

Keeper gibt Trainingsempfehlungen und ersetzt keine ärztliche oder physiotherapeutische Beratung.
