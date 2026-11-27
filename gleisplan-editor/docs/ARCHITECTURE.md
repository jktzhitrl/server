# Gleisplan-Editor – Architektur & Datenmodell

Symbolik und Bezeichnungen folgen Ril 819.9001/819.9002 – Details und Abweichungen: [819-symbolik.md](819-symbolik.md).

Schematischer Spurplan (Topologie, Weichenverbindungen, Signale; **nicht maßstäblich**), angelehnt an Ril 819 / EBO.
Stand: MVP. Alle Prüfschwellen sind konfigurierbare **Platzhalter** und keine geprüfte Auslegung des Regelwerks.

## Schichten

```
 index.html / css
      │
  app.js ── UI-Controller: Zustand, Werkzeuge, Eingabe, Inspector, Tabs, Undo/Redo
      │        │
      │   renderer.js ── Plan → SVG-Markup (rein, ohne DOM; gleiche Funktion für UI und Export)
      │   export.js   ── SVG (A3 + Plankopf), PDF (Druckdialog), DXF, CSV
      │
   ops.js ── Bearbeitungsoperationen (addNode/addEdge, Weiche in Kante einfügen, Löschen …)
   validator.js ── Regelwerks-Prüfung: Liste unabhängiger Regeln (plan, ctx) → Issues
   model.js ── Datenmodell, Ports/Topologie, Index, Kilometrierung
   geometry.js ── reine Geometrie
   fahrplan.js ── Betriebsstellen, Linien, Zugerzeugung, Konfliktprüfung (siehe fahrplan.md)
   bildfahrplan.js ── Bildfahrplan als SVG, A3-Blatt, Fahrplantabelle
   fahrplan-ui.js ── Oberfläche des Fahrplan-Modus
```

Abhängigkeiten laufen nur nach unten; `model/ops/validator/geometry` kennen kein DOM und sind per `node --test` testbar.

## Graph-Modell

Der Plan ist ein **Port-Graph**:

| Element | Bedeutung | Ports |
|---|---|---|
| Knoten `point` | Gleispunkt / Gleisende | `a`, `b` (durchgehend verbunden) |
| Knoten `buffer` | Prellbock (Stumpfgleis) | `a` |
| Knoten `switch` | einfache Weiche (EW) | `stem` (Wurzel), `straight` (Stamm), `branch` (Zweig) |
| Knoten `crossing` | einfache Kreuzung (EKW) | `w1`–`e1`, `w2`–`e2` |
| Kante `edge` | Gleisabschnitt zwischen **genau zwei Ports** | `a`, `b` |
| Objekt `signal` / `platform` | hängt an einer Kante (Parameter `t` ∈ [0,1]) | – |

* Jeder Port trägt höchstens eine Kante. Geometrie folgt aus den Knoten: Verschiebt man eine Weiche, folgen die Kanten.
* Befahrbare Verbindungen *innerhalb* eines Knotens (`LINKS` in `model.js`): Weiche `stem↔straight`, `stem↔branch` (nicht `straight↔branch`), Kreuzung gerade durch.
  Daraus ergeben sich Wegesuche (D-Weg), Kilometrierung und später Fahrstraßen.
* **Kilometrierung**: Knoten mit `props.km` sind Anker. Die Werte werden über Kanten und Knoteninneres propagiert (Vorzeichen nach x-Richtung, `settings.kmUp`).
* Das Format ist in `docs/plan.schema.json` (JSON Schema) beschrieben, Kennung `gleisplan/1`.

## Validator

`RULES` in `validator.js` – jede Regel ist eine Funktion, neue Regeln = Funktion hinzufügen.

| ID | Regel | Stufe |
|---|---|---|
| R01 | Gleisende ohne Prellbock/Anschluss | Warnung |
| R02 | Weichen-/Kreuzungsschenkel nicht angeschlossen | Fehler |
| R03 | Gegenbogen (Zweig–Zweig) ohne Mindest-Zwischengerade | Warnung |
| R04 | Durchrutschweg hinter Hauptsignal < Soll (Wegesuche durch Weichen, endet an Prellbock/nächstem Signal) | Warnung |
| R05 | Einmündung eines Nebengleises in Hauptgleis ohne Flankenschutz (Hp/Ls/Sh 2/Gleissperre im Zweiggleis) | Warnung |
| R06 | Gleisabstand < Mindestabstand (Segmentabstand) | Warnung |
| R07 | Radius < Mindestradius | Fehler |
| R08 | doppelte Weichen-/Signalnamen | Warnung |
| R09 | Bezeichnung nicht regelkonform (Ril 819.9001: nur Ziffern, ≤ 3 Stellen, Elementname ≤ 6 Zeichen) | Warnung |

Die Prüfung läuft nach jeder Änderung vollständig (O(n²) nur für R06; für typische Pläne unkritisch).
Vereinfachungen: R05 kennt keine Schutzweichen als Flankenschutz-Variante; R04 nutzt einen festen Soll-D-Weg.

## Bedienung (MVP)

V Auswahl · T Gleis · W Weiche (Klick auf Gleis fügt ein, teilt die Kante) · X Kreuzung · B Prellbock · S Signal/LST · P Bahnsteig ·
R drehen / F spiegeln · Entf löschen · H einpassen · Strg+Z/Y · Leertaste/Mitteltaste = Schwenken · Mausrad = Zoom.

## Roadmap (noch nicht umgesetzt)

1. DKW, Bogenweichen (IBW/ABW), Schutzweichen als Flankenschutz, Hektometertafeln als eigene Objekte, Brücken-/Tunnelabschnitte mit Anfang/Ende.
2. Fahrstraßen-Simulation auf dem Port-Graphen (Wegesuche existiert bereits für R04).
3. Geometrischer Lageplan: Radien, Übergangsbögen, Neigungen (Kanten bekommen Bogengeometrie).
4. railML-Import/-Export (Mapping Knoten→`netElement`/`switch`, Kanten→`netRelation`).
5. DXF mit Blöcken/Layer-Tabelle, echtes PDF (z. B. jsPDF/svg2pdf) statt Druckdialog.
6. Ebene „Oberleitung“, Mehrfachauswahl-Rahmen, Bahnsteig-Ziehen, Touch-Gesten.
7. Wechsel auf TypeScript/Bundler, sobald die Codebasis wächst (aktuell bewusst ohne Build-Schritt).
