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
