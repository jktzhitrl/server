# Gleisplan-Editor (MVP)

Interaktiver Editor für schematische Gleispläne mit Echtzeit-Regelprüfung. Keine Abhängigkeiten, kein Build.

**Am einfachsten:** die Datei [`gleisplan-editor.html`](gleisplan-editor.html) herunterladen und per Doppelklick im Browser öffnen (alles in einer Datei, kein Server nötig; Chrome, Edge, Firefox).
Sie wird mit `node build-single.mjs` aus `src/` neu erzeugt – nach Änderungen am Code bitte neu bauen.

Entwicklung mit einzelnen Modulen:

```bash
cd gleisplan-editor
node serve.mjs        # http://localhost:8080  (ES-Module brauchen einen HTTP-Server)
node --test           # Tests für Modell/Validator/Ops
```

Architektur, Datenmodell und Roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Dateiformat: [docs/plan.schema.json](docs/plan.schema.json).

**Hinweis:** Die Prüfschwellen (D-Weg, Gleisabstand, Zwischengerade, Radien) sind Platzhalter und müssen vor fachlicher Nutzung gegen das aktuelle Regelwerk (Ril 800/819, EBO) verifiziert werden.

## Bedienung auf einen Blick

* **Palette links** mit Miniaturen aller Symbole (nach Gruppen, mit Suchfeld). Ein Klick wählt das Symbol, danach im Plan klicken.
* **Schnellaktionen** über dem ausgewählten Element: drehen, spiegeln, Richtung/Seite wechseln, duplizieren, Name bearbeiten, löschen.
* **Hover**: Elemente hellen auf und zeigen einen Tooltip (Art, Name, Kilometer). Prüf-Markierungen zeigen beim Darüberfahren die Meldung, ein Klick springt zum Element.
* **Hinweiszeile** oben im Plan erklärt den nächsten Schritt des gewählten Werkzeugs.
* **Hilfe** (`? Hilfe`): Kurzanleitung und Tastenkürzel; beim ersten Start erscheint sie automatisch.

## Fahrplan / Bildfahrplan

Im Kopf zwischen **Gleisplan** und **Fahrplan** umschalten. Betriebsstellen und Kilometer kommen aus dem Gleisplan, Linien erzeugen die Zugfahrten, der Bildfahrplan entsteht automatisch mit Konfliktprüfung und Export. Details: [docs/fahrplan.md](docs/fahrplan.md).

## Bausteine, Fehler beheben, Prüfbericht

Fertige Anlagenteile einfügen, Prüfmeldungen per Knopf beheben und einen Prüfbericht ausgeben: [docs/bausteine-und-pruefung.md](docs/bausteine-und-pruefung.md).


## Tablet-App und PC-Installer
Der Editor ist als **installierbare Tablet-App (PWA, offlinefähig, Touch-Bedienung)** und als **PC-Programm (Electron-Installer für Windows/macOS/Linux)** verfügbar. Anleitung, Bedienung per Finger und Build-Schritte: [docs/installation.md](docs/installation.md). Quellen: `manifest.webmanifest`, `sw.js`, `icons/`, `desktop/`; CI: `.github/workflows/gleisplan-desktop.yml` und `gleisplan-pages.yml`.

## Betriebsstellen aus dem Fahrplan
Aus Orten, Strecken und Linien schlägt das Programm Betriebsstellen vor und baut den Gleisplan (Haltepunkte, Kreuzungs-/Überholbahnhöfe, Endbahnhöfe): [docs/betriebsstellen-aus-fahrplan.md](docs/betriebsstellen-aus-fahrplan.md).
