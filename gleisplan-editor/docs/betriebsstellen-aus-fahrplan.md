# Betriebsstellen aus dem Fahrplan erzeugen

Im Fahrplan-Modus: **⚙ Gleisplan erzeugen** (oder im Gleisplan: **Aus Fahrplan**). Das Programm liest Orte (km), Streckengleise (ein-/zweigleisig), Linien und die erzeugten Züge und schlägt je Betriebsstelle eine Anlage vor. Der Vorschlag lässt sich im Fenster prüfen und ändern (Gleiszahl), danach wird der Plan aufgebaut.

## Ableitungsregeln (`src/bauplan.js`, Funktion `analyse`)
| Beobachtung im Fahrplan | Ergebnis |
|---|---|
| Kein Zug hält | Durchfahrt/Blockstelle (nur Gleis) |
| Es halten Züge, kein Konflikt | Haltepunkt: ein Gleis mit Bahnsteig |
| ≥ 2 Züge halten gleichzeitig | Bahnhof mit so vielen Gleisen |
| Ein Zug fährt durch, während ein anderer hält | Überholmöglichkeit: ≥ 2 Gleise |
| Angrenzende Strecke eingleisig, Zug hält | Kreuzungsbahnhof (≥ 2 Gleise) |
| Linie endet/wendet mitten auf der Strecke | Wendebahnhof (≥ 2 Gleise) |
| Konflikt „Gegenzug/Überholung“ in der Prüfung | Ausweichgleis dort |
| Erste/letzte Betriebsstelle einer Linie am Streckenrand | Endbahnhof, Gleisende mit Prellbock |

| Angrenzende Strecke zweigleisig | beide Richtungsgleise führen durch die Betriebsstelle (mind. 2 Gleise, Außenbahnsteige) |
| Strecke wechselt zwischen ein- und zweigleisig | Übergangsbahnhof (Weiche fasst die zwei Gleise zusammen) |

Optional: die Gleiszahl aus der Orte-Eingabe als Mindestwert übernehmen.

## Ein- und zweigleisige Strecken (auch etappenweise)
Im Fahrplan unter **Streckenabschnitte → „Ein- oder zweigleisig“**: Bereich von/bis wählen und **zweigleisig** (Hauptbahn) oder **eingleisig** (Nebenbahn) festlegen, oder **Alles ein-/zweigleisig**. Je Abschnitt lässt sich die Gleiszahl auch einzeln einstellen. Die Einstellung wirkt auf die Konfliktprüfung (Gegenzüge nur auf eingleisigen Abschnitten), auf die Ableitung der Betriebsstellen und auf den erzeugten Gleisplan: zweigleisige Abschnitte werden mit zwei Streckengleisen gezeichnet, eingleisige mit einem.

## Aufbau
- Betriebsstellen liegen nach Kilometer von links nach rechts, verbunden durch Hauptgleise (Höchstgeschwindigkeit aus dem Fahrplan).
- Bahnhöfe nutzen den Baustein „Gleisharfe“ (Weichen an beiden Köpfen, Ein-/Ausfahrsignale, Flankenschutz); Bahnsteige am Hauptgleis (und am äußeren Gleis ab drei Gleisen).
- Jede Betriebsstelle bekommt ein Textelement mit Name, Art und **km-Anker**; die Kilometrierung des Plans stimmt dadurch mit dem Fahrplan überein. Beim Wiedereinlesen („Aus Gleisplan“) werden dieselben Orte erkannt.
- Der Plan ist **nicht maßstäblich** gezeichnet, wenn sehr nahe Betriebsstellen sonst überlappen würden.

## Grenzen
Schematischer Vorschlag aus Standardbausteinen. Gleislängen, Weichenformen, Abzweige und Anschlussgleise sind nicht abgeleitet und von Hand zu ergänzen bzw. zu prüfen.
