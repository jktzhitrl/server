# Fahrplan / Bildfahrplan

Der Fahrplan-Modus (Schalter „Fahrplan“ oben) arbeitet auf denselben Daten wie der Gleisplan und wird in derselben JSON-Datei gespeichert (`plan.fahrplan`).

## Darstellung
* **Zeit senkrecht** (Standard): Die Zeiten stehen an der Seite – links, rechts oder auf beiden Seiten –, oben im Kopf stehen die Orte mit Kilometer und Gleiszahl. Kopf und Zeitleiste bleiben beim Scrollen stehen.
* **Zeit waagerecht**: klassische Variante mit den Orten als Zeilen.
* Die Auswahl steht über dem Diagramm. Beim PDF-Export wählt der Editor Hoch- oder Querformat (A3) und skaliert die Zeitachse so, dass die Schrift lesbar bleibt.
* **Tabelle**: Orte oben im Kopf (je Zug eine Zeile) oder links (je Zug eine Spalte).

## Schnelleingabe
Unter „Schnelleingabe: Strecke und Linie“ trägst du die Orte mit Kilometer ein (eine Zeile je Ort: `Name; km; Halt ja/nein`), dazu die Streckengeschwindigkeit, Gleiszahl der Strecke, Name und Art der Linie, Takt, erste/letzte Abfahrt und den Mindesthalt. Ein Klick erzeugt Orte, Linie und alle Züge; die Fahrzeiten werden berechnet.

## Mindesthalt und Fahrzeiten
* **Mindesthalt** gilt je Halt (unter „Halte und Mindesthalt“), sonst die Haltezeit der Linie, sonst die der Zugart.
* **Fahrzeiten** werden automatisch berechnet und je Abschnitt in der Linie angezeigt. Trägst du dort eine Zeit ein, ersetzt sie die Rechnung (↺ stellt wieder auf automatisch).
* **Streckengeschwindigkeit** (ganze Strecke, 0 = unbegrenzt) begrenzt jede Fahrt zusätzlich zur Zugart, zum Abschnitt und zu den `v_max`-Werten des Gleisplans – es gilt der kleinste Wert.

## Arbeitsablauf
1. **Betriebsstellen** anlegen – von Hand oder per „Aus Gleisplan“: Jedes Textelement des Gleisplans wird zur Betriebsstelle (Name = 1. Zeile).
   Der Kilometer kommt aus dem Textelement („km (Betriebsstelle)“) oder wird aus der Kilometrierung des nächstgelegenen Gleisknotens berechnet; die Gleiszahl ergibt sich aus der Anzahl unterschiedlicher Gleisnummern im Bereich ±100 Einheiten.
2. **Streckenabschnitte**: Anzahl der Gleise (1 oder 2) und optional eine Höchstgeschwindigkeit je Abschnitt.
3. **Linien**: Zugart, Takt, erste/letzte Abfahrt, Richtung, Versatz der Gegenrichtung, Haltezeit und die Halte. Erster und letzter Halt legen die Strecke fest; Betriebsstellen dazwischen ohne Halt werden durchfahren.
4. **Bildfahrplan** entsteht automatisch (Zeit waagerecht, Kilometer senkrecht oder gleichmäßig). Zug anklicken = Zeiten ansehen, rote Markierung anklicken = Konflikt.
5. **Export**: SVG, PDF (A3 mit Plankopf), Fahrplantabelle als CSV.

## Fahrzeitberechnung
`Fahrzeit = Strecke / v × 60 × (1 + Regelzuschlag)`, dazu der halbe Zuschlag je Halt am Anfang und Ende eines Abschnitts, aufgerundet auf 0,5 min; danach die Haltezeit.
`v` ist das Minimum aus Zugart-Höchstgeschwindigkeit, Abschnitts-v_max und den `v_max`-Werten der Gleise im Gleisplan, die den Kilometerabschnitt überdecken (Kilometrierung des Gleisplans).
Das ist ein **vereinfachtes Modell** ohne Beschleunigungs-/Bremskurve, Neigung oder Fahrzeugdaten.

## Konfliktprüfung
| Art | Bedeutung |
|---|---|
| Gegenzug | Gegenläufige Züge befinden sich gleichzeitig auf einem **eingleisigen** Abschnitt |
| Überholung | Zwei Züge tauschen zwischen zwei Betriebsstellen die Reihenfolge (auf freier Strecke) |
| Zugfolge | Zwei Züge gleicher Richtung folgen einander in weniger als der Mindestzugfolge (Abfahrt oder Ankunft) |
| Belegung | Mehr Züge gleichzeitig in der Betriebsstelle (halten + durchfahren) als Gleise |

Nicht geprüft: Fahrstraßen-/Blockabschnitte, Sperrzeiten, Anschlüsse, Fahrzeugumläufe, Halt auf freier Strecke.
Die Mindestzugfolge ist ein einstellbarer Platzhalter.

## Datenmodell (`plan.fahrplan`)
`stations[{id,name,km,gleise}]`, `sections{"idA|idB":{gleise,vmax}}`, `lines[{id,name,typ,halte[],takt,erste,letzte,versatz,richtung,haltzeit,nummer}]`,
`trains[{id,name,typ,dir,lineId,times[{st,an,ab,halt}]}]`, `settings{von,bis,mindestFolge,zuschlagHalt,regelzuschlag,massstab,pxStunde,pxKm,typen}`.
Züge mit `lineId` werden bei jeder Änderung aus den Linien neu erzeugt; „In manuellen Zug umwandeln“ löst einen Zug von der Linie und macht die Zeiten editierbar. Zeiten sind Minuten seit 0:00.
