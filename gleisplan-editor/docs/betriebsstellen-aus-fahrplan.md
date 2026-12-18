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

## Zusatzanzeiger, Blocksignale, Abzweigstellen

- **Zusatzanzeiger (`src/zusatz.js`, Regel R10):** Führt der Fahrweg eines Hauptsignals über eine abzweigende Weiche mit Zweiggeschwindigkeit unter `zsRef` (Einstellung, Standard 100 km/h – Platzhalter, keine Normaussage), setzt der Editor Zs 3 mit der Kennzahl (v/10). Bei ≥ 3 Zielen Zs 2 (Kennbuchstabe von Hand eintragen). Das Vorsignal davor erhält Zs 3v / Zs 2v – nur, wenn im Plan ein Vorsignal existiert. Zwei Anzeiger pro Signal (Platz 1 und 2). „Fehler beheben“ ergänzt sie; beim Bauen/Baustein per Option. DKW-Geschwindigkeit nur, wenn `vBranch` bekannt.
- **Gleisnummern:** Nur in Betriebsstellen, je Betriebsstelle ab 1. Die freie Strecke bleibt unbeschriftet.
- **Blocksignale (Selbstblock):** Beim Bauen optional alle ca. 2 km (`BLOCK_M`, Platzhalter) auf der freien Strecke: zweigleisig je Gleis eine Richtung (Linksfahren), eingleisig beide. Benennung ungerade/gerade nach 819.9001. Im Bildfahrplan gestrichelt als „Bk …“ (Einstellung „Blockstellen zeigen“).
- **Abzweigstellen:** In der Betriebsstellen-Tabelle des Fahrplans „Abzw. nach“ (z. B. Güterbahnhof, Chemiewerk) eintragen; gilt für Stellen ohne Halt und mit gleich vielen Streckengleisen beidseitig. Gebaut wird eine Weiche im Hauptgleis, Anschluss als Streckenanschluss, Deckungs- und Ausfahrsignal (mit Zs 3). Der Anschluss selbst wird nicht ausgezeichnet.
- **Vorsignale (Regel R11):** Jedes Einfahrsignal braucht im Bremsweg (ca. 1000 m, Platzhalter) ein Vorsignal. Beim Bauen setzt der Editor es auf die freie Strecke; steht dort ein Selbstblocksignal, wird es zum Mehrabschnittssignal (Ms) und wirkt als Vorsignal. „Fehler beheben“ ergänzt fehlende. Endet die Strecke davor, entfällt es.
- **Endbahnhöfe** erhalten Ein- und Ausfahrsignal zur Strecke hin. Blocksignale stehen außen neben dem Gleis. Ausfahrsignale vor Weichen (auch gegen die Zungenspitze, Zweiggleis) erhalten Zs 3.
- **Haltepunkte und Durchfahrten** auf der Strecke bekommen keine Ein-/Ausfahrsignale (damit auch keine Vorsignale), nur Haltepunkttafeln (Ne 6) als Ankündigung ca. 400 m (Platzhalter) vor dem Bahnsteig auf der freien Strecke, je Fahrtrichtung rechts neben dem Gleis (Rechtsfahren: zweigleisig fährt das untere Gleis nach rechts). **Zwischensignale** (ZR/ZU + Gleisnummer) stehen ab 3 Gleisen je Gleis und Richtung zwischen Einfahrbereich und Bahnsteig.
- **Ausfahrsignale** stehen an jedem Bahnhofsgleis in beide Richtungen, auch zur zweigleisigen Strecke hin.
- **Ne 2 / Ne 3 (Regel R12, Bremsweg einstellbar, 0 = aus):** Laut Ril 819.9002 Abschn. 7 gehören Vorsignaltafel Ne 2 und Vorsignalbaken Ne 3 zum *verkürzten* Regelvorsignalabstand (im Übersichtsplan keine Darstellung). Der Editor setzt Vorsignale im Regelabstand und braucht sie dann nicht; steht ein Vorsignal näher als 90 % des Bremswegs vor seinem Hauptsignal, meldet R12 den verkürzten Abstand. Ne 2/Ne 3 werden nicht automatisch gesetzt (Lage und Anzahl nicht aus den vorliegenden Blättern ableitbar).
- **Signalbezeichnungen (Ril 819.9001 Abschn. 1 (6), 4):** Jede Betriebsstelle hat eine Kennzahl (01–99, im Plan unter dem Namen als „Kz 03“; den Elementnamen wird sie im Plan vorangestellt gedacht). Die Signalnamen werden je Betriebsstelle neu vergeben: Einfahrsignale A–E (mit Kilometrierung) bzw. F–K (dagegen), am Gleis für Fahrten entgegen der gewöhnlichen Fahrtrichtung doppelt (AA, FF); Ausfahrsignale N/P + Gleisnummer; Zwischensignale ZR/ZU + Gleisnummer; Vorsignale V + kleiner Buchstabe des Hauptsignals (Va, Vn2). Blocksignale der freien Strecke sind fortlaufend ungerade (mit km) bzw. gerade (gegen km) und gehören zu keiner Betriebsstelle. Die Prüfung R08 verlangt Eindeutigkeit je Kennzahl.
- **Bahnsteige:** Bei Betriebsstellen mit Halt bekommt jedes Gleis eine Bahnsteigkante: Hausbahnsteig unten am Gleis 1, Inselbahnsteige je zwei Gleise (2/3, 4/5 …), ein übrig bleibendes Gleis erhält einen Außenbahnsteig oben.
- **Knotenbahnhof:** In der Betriebsstellen-Tabelle des Fahrplans gibt „Str.“ die Zahl der zusammenlaufenden Strecken an (Standard 2). Jede weitere Strecke bekommt vor dem Gleisharfenkopf eine Abzweigweiche mit Streckenanschluss, Ein- und Ausfahrsignal am Zweig (abwechselnd links/rechts). Der Fahrplan selbst bleibt linear; die Zusatzstrecken sind Anschlüsse ohne eigenen Streckenverlauf.
- **Gleisanordnung im Bahnhof:** Ab zwei Gleisen hat jeder Bahnhof immer zwei durchgehende Hauptgleise in der Mitte (auf der Höhe der Strecke). Die weiteren Gleise werden beidseitig verteilt – abwechselnd oben und unten (bei ungerader Zahl eines mehr oben) – und zweigen über Weichenketten von den Hauptgleisen ab. Bei eingleisiger Strecke werden die beiden Hauptgleise über eine Weiche zusammengeführt, bei zweigleisiger laufen sie gerade durch. Gleisnummern: von unten nach oben ab 1 (dadurch tragen die Hauptgleise bei vielen Gleisen mittlere Nummern; ggf. von Hand ändern). Bahnsteige: Hausbahnsteig unten, dann Inselbahnsteige je zwei benachbarte Gleise, ein übrig bleibendes Gleis außen oben.
