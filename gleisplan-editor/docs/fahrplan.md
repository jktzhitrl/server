# Fahrplan / Bildfahrplan

Der Fahrplan-Modus (Schalter „Fahrplan“ oben) arbeitet auf denselben Daten wie der Gleisplan und wird in derselben JSON-Datei gespeichert (`plan.fahrplan`).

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
