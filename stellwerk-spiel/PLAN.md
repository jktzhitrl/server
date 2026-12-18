# Stellwerk Roßlau – Plan

Eigenes Stellwerksspiel im Browser, für PC (Maus, Tastatur) und Tablet (Touch).
Kein Nachbau von StellwerkSim: eigene Gleisbilder nach echten, öffentlich beschriebenen Bahnhöfen.

## Entscheidungen

- Zwei Modi: **Einfach** (Start antippen, dann Gleis oder Ausfahrt; Fahrstraßen werden auch über mehrere Signale gestellt) und **Bahnnah** (Signal zu Signal, Durchrutschweg, längere Weichenumstellzeit, verzögerte Fahrstraßenauflösung bei nahendem Zug).
- Echte Bahnhöfe, Gleisbild selbst gezeichnet. Fahrpläne frei erfunden, mit echten Zugarten und Richtungen.
- Web-App mit HTML, JavaScript und Canvas, ohne Engine und ohne Build-Schritt. Veröffentlichung über GitHub Pages, installierbar als App (PWA), offline spielbar.
- Erst Einzelspieler.

## Ausbaustufen

1. **Prototyp Roßlau (Elbe)** – erledigt
   Gleisbild mit Gleis 1 und 2, je zwei Gleisverbindungen an beiden Bahnhofsköpfen, Abzweig Richtung Wittenberg / Wiesenburg.
   Fahrstraßen stellen und auflösen, Weichen einzeln umstellen, Züge mit Beschleunigung, Bremsweg und Gleisbelegung, Halt am Bahnsteig, Zeitraffer, Wertung, Zugliste, Meldungen.
2. **Fahrplanbetrieb ausbauen**
   Spielstand speichern, Zugnummern-Meldungen von den Nachbarbahnhöfen, Verspätungen von außen, Ankündigung „Zug in 2 min“, Tutorial-Schicht.
3. **Störungen und Ersatzsignal**
   Weichen- und Signalstörung, Ersatzsignal Zs 1, Befehle, Gleissperrung.
4. **Mehr Bahnhöfe**
   Gleisdaten aus OpenStreetMap (Overpass) einlesen, Gleisbild-Editor, Auswahl mehrerer Bahnhöfe, z. B. Dessau Hbf, Köthen, Lutherstadt Wittenberg.
5. **Optional: Mehrspieler** mit benachbarten Stellwerken.

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html` | Oberfläche: Kopfleiste, Gleisbild, Zugliste, Start-, Hilfe- und Endbildschirm |
| `js/game.js` | Spiellogik ohne Bildschirm: Gleisnetz, Fahrwegsuche, Fahrstraßen, Züge, Wertung |
| `js/render.js` | Zeichnen des Gleisbilds auf dem Canvas, Trefferprüfung |
| `js/main.js` | Spielschleife, Maus und Touch (Ziehen, zwei Finger zoomen), Seitenleiste |
| `data/rosslau.json` | Gleisbild (Knoten im Raster, Kanten, Signale, Grenzen, Bahnsteige) und Fahrplan |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installation als App und Offline-Betrieb |

### Datenformat eines Bahnhofs

- `nodes`: Rasterpunkte `[x, y]`; x wächst Richtung Norden (rechts), y nach unten.
- `edges`: Gleisstücke zwischen zwei Knoten. Schräge Stücke sind Weichenverbindungen (60 km/h). Eine dritte Zahl gibt die Länge in Metern für Streckengleise an (gestrichelt gezeichnet).
- Weichen ergeben sich von selbst: jeder Knoten mit drei Gleisstücken.
- `signals`: Signal an einem Knoten mit Fahrtrichtung `dir` (1 = nach rechts, −1 = nach links) und Art `ein` oder `aus`.
- `grenzen`: Ein- und Ausfahrten an den Rändern.
- `fahrplan`: Züge mit Herkunft, Ziel, Plangleis und Zeiten (`an`/`ab` oder `durch`).

Fahrstraßen werden nicht von Hand eingetragen: Das Spiel sucht sie selbst von jedem Signal bis zum nächsten gleichgerichteten Signal oder zur Ausfahrt.

## Lokal starten

```
cd stellwerk-spiel
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen. Direkt als Datei geöffnet funktioniert es nicht, weil die Daten per `fetch` geladen werden.
