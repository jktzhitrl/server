# Umsetzung Ril 819.9001 / 819.9002 (Stand 01.03.2025)

Quellen: **DB InfraGO Ril 819.9001** „Symbolbezeichnung sicherungstechnischer Pläne“ (V 6.0) und **Ril 819.9002** „Symbole für sicherungstechnische Pläne“ (V 4.0).
Beide Dokumente sind DB-intern; sie liegen nicht im Repo. Die Seitenangaben beziehen sich auf die Seitenzählung der Richtlinien.

## Symbole (819.9002)

| Element | Umsetzung | Quelle |
|---|---|---|
| Einfache Weiche | Weichenanfang (WA) und Weichenmitte (WM) als senkrechte Striche, Stamm- und Zweiggleis, Keil im Zweiggleis (schwarz = fern-/elektrisch ortsgestellt, schraffiert = mechanisch), weißes Feld, Grenzzeichen | S. 3–4, 6 |
| Weichennummer | auf der Zweigseite an der Weichenmitte | S. 3 |
| Zusätze am WA | Pr, RH, RHH, RHg, H, HH als Text am Weichenanfang | S. 5 |
| Einfache Kreuzungsweiche (EKW) | flaches X, Kreuzungsmitte (Strich), schwarze/schraffierte Keile mit Spitze zur Mitte + Grenzzeichen beidseitig, Abzweiglinie unter der Mitte, Zungenpaare A/B | S. 4, 6 |
| Doppelte Kreuzungsweiche (DKW) | wie EKW, Abzweiglinien oberhalb und unterhalb der Mitte, Zungenpaare A–D (A/D oben, B/C unten); alle vier Fahrwege befahrbar | S. 4, 6; 819.9001 Abschn. 3 (3) |
| Gleissperre | Sperrschuh quer zum Gleis (schwarz/schraffiert) + Pfeil in Auswurfrichtung | S. 6–7 |
| Ks-Haupt-, Vor-, Mehrabschnittssignal | D-Form / Form mit einer runden Ecke / Langloch; weiß = zugbedient, schwarz = wärterbedient, halb = zug- oder wärterbedient; Symbol neben dem Gleis, in Fahrtrichtung abgeklappt: Fuß (Querstrich) – Mast – Schirm | S. 9–10 |
| Sperrsignal, Schutzhalt, Zugdeckungssignal, Haltetafel | Symbolformen nach Tabellen | S. 15 |
| Kilometerangabe am Signal | dünne Linie vom Signalfuß weg, Text von rechts lesbar | S. 9 (1) |
| Hauptgleis / Nebengleis | dicke / dünne Volllinie | S. 18 |
| Gleisnummer | in unterbrochener Gleislinie | S. 18 |
| Festprellbock / Kopframpe | Klammer am Gleisende | S. 19 |
| Km-/Hektometerangabe | Doppelring (volle km) / Ring (Hektometer) mit Wert | S. 19 |
| Radsensor (Achszähler), Gleismagnet (PZB) | Strich mit zwei Punkten; Box (weiß = schaltbar, schwarz = ständig wirksam) mit Frequenz | S. 20 |
| Datenpunkt (Balise) | Rechteck auf der Gleislinie (schwarz = gesteuert), Spitze bei mehreren Balisen | S. 25 |

## Bezeichnungen (819.9001)

| Regel | Umsetzung (`autolabel.js`, Validator R09) | Quelle |
|---|---|---|
| Weichen, Kreuzungen, Gleissperren: arabische Ziffern, ≤ 3 Stellen, fortlaufend in km-Richtung, gemeinsam nummeriert; ohne Kennbuchstaben im Plan | ja | Abschn. 3 (1), (5) |
| Gleise: nur Ziffern, ≤ 3 Stellen, keine Zusätze; Bahnhofsgleise aufsteigend vom Hauptzugang, sonst „rechts nach links“ in km-Richtung (= unten Gleis 1) | ja, über die Lage (unten = 1) | Abschn. 2 (1), (3), (4) |
| Einfahrsignale A–E (mit km) / F–K (gegen km) | ja | Abschn. 4 (2) |
| Ausfahrsignale N bzw. P + Gleisnummer | ja | Abschn. 4 (3) |
| Zwischensignale ZR… bzw. ZU… + Gleisnummer | nur erste Signalgruppe | Abschn. 4 (3) |
| Blocksignale: ungerade (mit km) / gerade (gegen km) | ja | Abschn. 4 (4) |
| Vorsignale: „V“ + kleiner Buchstabe des Hauptsignals (Vn2) | ja | Abschn. 4 (6)a |
| Sperrsignal (Rangier): Gleisnummer + X / Y | ja | Abschn. 4 (8) |
| Elementname ≤ 6 Zeichen | Prüfung R09 | Abschn. 1 (4) |

## Bewusste Vereinfachungen / offen

* Die Einordnung Einfahr-/Ausfahr-/Zwischen-/Blocksignal ist eine **Heuristik** aus der Topologie (liegt eine Weiche vor/hinter dem Signal?). Bei Abweichung Name manuell setzen.
* Streckengleise (Nummer in Klammern, Gleis 1/2 nach km-Richtung), Bogenweichen (Kreis am WA), Flachkreuzung mit beweglichen Herzstücken, Zusatzanzeiger (Zs), Vorsignalwiederholer (W), Langsamfahrsignale (Lf), Schlüsselsperren, Folgeabhängigkeiten, „überdeckte“ Gleise, Kennzahl/Ortsbezeichner: **nicht umgesetzt**.
* Bei Kreuzungsweichen läuft die Gleisnummer reihenweise durch (w1↔e1, w2↔e2); Gleise sind dort nicht über die Kreuzungsfahrwege zusammengefasst.
* Pläne mit Kreuzungen aus einer früheren Version (Port-Geometrie geändert) müssen die Kreuzung neu setzen.
* Die Gleisnummer wird in jedem Gleisabschnitt eingetragen, der lang genug für die Lücke ist.
* Das Regelwerk fordert für Neuanlagen CAD-Symbolbibliotheken; die Maße hier sind Planeinheiten des Editors, nicht die maßstäbliche Regelzeichnung.
* Die Schwellen der übrigen Prüfregeln (D-Weg, Gleisabstand, Zwischengerade, Radien) stammen nicht aus diesen beiden Richtlinien und bleiben Platzhalter.
