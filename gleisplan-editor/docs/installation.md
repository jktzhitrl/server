# Installation: Tablet und PC

Es gibt drei Wege. Alle verwenden denselben Code und dieselben Plan-Dateien (JSON).

| Weg | Für | Internet nötig? |
|---|---|---|
| **Einzeldatei** `gleisplan-editor.html` | schnell ausprobieren, jeder Rechner/Tablet-Browser | nein |
| **Tablet-App (PWA)** | iPad/Android-Tablet, wie eine App auf dem Startbildschirm | nur beim ersten Öffnen |
| **PC-Installer** | Windows (`.exe`), macOS (`.dmg`), Linux (`.AppImage`/`.deb`) | nein |

## 1. Tablet-App (PWA)
1. Die Seite einmal über **https** öffnen (Adresse siehe unten, „Veröffentlichen“).
2. **Android/Chrome:** Knopf „⤓ Installieren“ in der Kopfzeile (oder Menü ⋮ → *App installieren*).
   **iPad/Safari:** Teilen-Symbol → *Zum Home-Bildschirm*.
3. Danach startet sie wie eine App, im Vollbild, auch ohne Netz.

Bedienung per Finger:
- **Einen Finger** auf freier Fläche = Plan verschieben; **zwei Finger** = zoomen/schwenken.
- Mit gewähltem Werkzeug (Gleis, Weiche, Signal …) wird erst beim **Antippen/Loslassen** platziert; ein Wischen verschiebt nur den Plan.
- Rechts unten: ✕ (Werkzeug beenden), ↶ ↷, − + und Einpassen.
- Palette („☰ Symbole“) und Eigenschaften/Prüfung („Eigenschaften“) sind Schubladen; Antippen des Plans schließt sie.
- Trefferflächen sind mit Finger doppelt so groß wie mit der Maus.

### Veröffentlichen (einmalig)
Der Workflow `.github/workflows/gleisplan-pages.yml` stellt die App auf GitHub Pages bereit. Voraussetzung: im Repository *Settings → Pages → Source: GitHub Actions*; er läuft bei Änderungen auf `main` oder manuell (*Actions → Run workflow*). Jede andere https-Webseite genügt auch: den Inhalt von `index.html`, `sw.js`, `manifest.webmanifest`, `css/`, `src/`, `icons/` hochladen.
Bei Änderungen an der App in `sw.js` die `VERSION` erhöhen, damit Tablets die neue Fassung laden.

## 2. PC-Installer
Die Installer werden von GitHub gebaut (Windows-Installer lassen sich nicht auf Linux bauen):
*Actions → „Gleisplan-Editor – Installer“ → Run workflow*, danach unter *Artifacts* herunterladen
(oder ein Tag `gleisplan-v0.1.0` pushen → Download unter *Releases*).

Lokal (auf dem jeweiligen Betriebssystem, Node.js 20+):
```
cd gleisplan-editor/desktop
npm install
npm start          # Programm direkt starten
npm run dist       # Installer für das aktuelle System -> desktop/dist/
```
Hinweis: Die Installer sind **nicht signiert**. Windows SmartScreen zeigt beim ersten Start „Weitere Informationen → Trotzdem ausführen“, macOS verlangt Rechtsklick → *Öffnen*.
Doppelklick auf eine `.json`-Plandatei öffnet sie im Programm (Dateizuordnung).
