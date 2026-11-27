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

## Zusätzlich umgesetzt (zweite Ausbaustufe)

| Element | Umsetzung | Quelle (819.9002) |
|---|---|---|
| Bogenweiche | Kreis am WA, kein WM-Strich, gekrümmtes Zweiggleis, Nummer am Weichenanfang (Inspector: Weichenart) | S. 3–4 |
| Flachkreuzung | EKW-Symbol ohne Abzweiglinie, nur Kreuzungsfahrwege | S. 6 |
| Gleisabschlüsse | Festprellbock/Kopframpe, Bremsprellbock, Schwellenkreuz, beweglicher Prellbock, Sonstige mit Art-Text | S. 19 |
| Zusatzanzeiger | Ersatzsignal, Vorsichtsignal, Gegengleisanzeiger, Richtungsanzeiger (mit Kennbuchstaben), Geschwindigkeitsanzeiger (mit Kennzahl), Stumpfgleis-/Frühhaltanzeiger | S. 12–13 |
| Nebensignale / Tafeln | Trapeztafel, Vorsignaltafel, ETCS-Halt-Tafel (Ne 14), Blockkennzeichen | S. 15–16 |
| Langsamfahrsignale | Anfangs-/Endscheibe, Langsamfahr(beginn)scheibe, Geschwindigkeits-Ankündesignal, Geschwindigkeitstafel (mit Zahl) | S. 14 |
| Orientierungszeichen | LZB-, ZBS-Bereichskennzeichen, PZB-BÜ, Ortsstellbereich | S. 16 |
| Rangier-/Zugpersonalsignale | Rangierhalttafel, Wartezeichen, Abfahrsignal | S. 17 |
| Radsensoren | Achszähl-, Schalt-, BÜ-Schaltkontakt (ein/zwei) | S. 20 |
| Streckengleis | Nummer in Klammern | S. 18; 819.9001 Abschn. 2 (9) |
| Überdecktes Gleis, nicht elektrifiziertes Gleis | gestrichelt bzw. Raute-Symbol | S. 18 |
| Schlüsselsperre | außen (schwarz) / innen (weiß) mit Bezeichnung | S. 2 |
| Folgeabhängigkeit | Verbindungslinie zwischen zwei Elementen (Werkzeug „Abhängigkeit“), fällt mit dem Element weg | S. 8 |
| Gebäude | allgemein, ESTW-A, ESTW-Z, ESTW-UZ (Größe einstellbar) | S. 2 |
| Textelement | Betriebsstelle mit Kennzahl (2. Zeile) | 819.9001 Abschn. 1 (6), (9) |
| Linien | Stellbereichsgrenze (Strichpunkt), Nahstellbereichsgrenze (Strichzweipunkt), LST-/Fernmeldekabeltrasse | S. 15, 21–22 |

Zusätzliche Bezeichnungsregeln: Blockkennzeichen wie Blocksignale (ungerade/gerade), Ne 14 wie Hauptsignal, Vorsignalwiederholer `VW…`, Zugdeckungssignal wie Sperrsignal (Gleisnummer + X/Y) – 819.9001 Abschn. 4 (7), (13), (15).

## Dritte Ausbaustufe: Anhang A01 und restliche Tabellen der 819.9002

Umgesetzt ist die Darstellung für den **Sicherungstechnischen Lageplan** (Slxx). Die Zeichen sind in `src/symbols.js` als Daten (Primitive) beschrieben; neue Zeichen sind dadurch Tabellenzeilen.

| Bereich | Umgesetzt | Quelle (819.9002 / A01) |
|---|---|---|
| Zusatzanzeiger an allen Schirm-Signalen | Ersatzsignal (Zs 1), Gegengleisfahrt-Ersatzsignal (Zs 8), Vorsichtsignal (Zs 7), Geschwindigkeitsanzeiger/-voranzeiger (Zs 3/3v) und Richtungsanzeiger/-voranzeiger (Zs 2), Gegengleisanzeiger (Zs 6), M-Tafel, Stumpfgleis-/Frühhaltanzeiger (Zs 13); jeweils Licht (gefüllt) oder Form (Umriss); Kennlicht/Zusatzlicht | Abschn. 5; A01 Abschn. 5 |
| Zusatzsignale alleinstehend | Zs 2, Zs 3, Zs 3v, Zs 6 (Licht/Form, Kennzahl) | A01 Abschn. 5 |
| Signalbefestigungen | Mast, mehrere Masten, Pfosten, niedrig, Schienenfuß, Gleisabschluss, Decke, Wand, Kettenwerk, andere Konstruktion (OL-Mast), Ausleger (Stütze links/mittig), Signalbrücke | A01 Abschn. 5 |
| Nebensignale | Ne 3 Vorsignalbaken (1–5), Ne 4 Schachbretttafel, Ne 6 Haltepunkttafel, Ne 12 Ankündigungsbake und Ne 13 Überwachungssignal einer Rückfallweiche, So 1 Endtafel, So 19 Hauptsignalbaken, So 106 Kreuztafel; Ne 2 im verkürzten Regelvorsignalabstand | Abschn. 8; A01 Abschn. 7 |
| Blockkennzeichen / ETCS-Halt-Tafel | mit Pfeil nach unten/oben/links/rechts; altes Blockkennzeichen ohne Pfeil | Abschn. 9; A01 Abschn. 9 |
| Zuordnungstafeln | Pfeil links, rechts, beide Richtungen an Tafeln und Lf-Signalen | A01 Abschn. 9 |
| Lf-Signale | Lf 1 mit Nachtzeichen (zwei Kreise), Zuordnungstafeln | A01 Abschn. 6 |
| Schutz-/Rangiersignale | Sh 0/Sh 1 als Form- und Lichtsignal (mit Kennlicht), Wartezeichen mit Sh 1/Ra 12 | A01 Abschn. 8 |
| Weichensignale | Wn 1/2, Wn 3/4/5/6 | A01 Abschn. 9 |
| Zugpersonal / Orientierung | Bremsprobesignal, Signalhaltmelder, Fahrtanzeiger, Nachschieben einstellen | Abschn. 10/11; A01 Abschn. 9 |
| Bahnübergang | Überwachungssignal Bü 0/1 (Standard, So 16, verkürzter Abstand, Wiederholer), Rautentafel, Merk-/Warntafel, Merkpfahl, Bü-Kennzeichen-, Ankünde-, BüBü-Tafel, Ankündetafel-Wiederholer; BÜ-Anlage, Andreaskreuz, Straßensignal (auch mit Richtungspfeil), Schrankenantrieb, Fußgängerakustik, Ruf-/Lautsprechersäule, Betonschalthaus, Schaltschrank, Schutzgeländer | Abschn. 20/21; A01 Abschn. 12 |
| Weichen-Zustände | fern-/elektrisch ortsgestellt, mechanisch (Schraffur), EOW (Kreuzschraffur), Rückfallweiche (Pfeil), stillgelegt (××), sonstige (nicht stellbar); Weichenlage R/L, Nummer in Klammern, Zungenprüfkontakt (Zprk) | A01 Abschn. 10 |
| Gleissperren | aufliegend/abliegend, ferngestellt/ortsgestellt, mit Gleissperrensignal, „fest“ | A01 Abschn. 10 |
| Schlösser | Schlüsselsperre außen/innen, Schloss, gekuppeltes Riegelschloss (RHg); verschlossen (schwarz) oder aufgeschlossen (Umriss); Folgeabhängigkeit mit Schlüsselbezeichnung und dicker Linie (Schlosskombination) | A01 Abschn. 10 |
| Ortung / Zugeinwirkung | Schienenkontakt, isolierte Schiene, NF-/TF-Gleisstromkreis, Fahrzeugsensor/Schleife (1–3); PZB-Doppelmagnet (1/2), GÜ-Magnete GSE/GSA, „F“; Balise mit GNT-Rhombus (links/rechts/beide), ETCS Class B | A01 Abschn. 13; Abschn. 13 |
| Gebäude und Standorte | Elektrisches Stellwerk, Relaisstellwerk (fern-/nicht fernsteuerbar), ESTW-Zentraleinheit (Standard-/Not-BPS, ohne Bedienplatz), Technik-/Bedien-Standorte, Bedienplätze, BÜSA-/tReSi-Schalteinrichtung, Objektcontroller | A01 Abschn. 2 |
| Gleise | Gleisbaubereich (gesperrt/ausgebaut/Baugleis), Bahnsteig mit Haupt-/Nebenzugang und Dach; Linien: Infrastruktur-/sonstige Grenze, (Schutz-)Wand, sonstiger technischer Bereich, Gemeinschaftskabeltrasse | A01 Abschn. 4, 11 |
| Symbole (frei platzierbar) | Kabelschrank, Schalthaus, Kabelverteiler, Kabelschacht, Kabelmuffe, Weichensignal/-antrieb, Säule, Taster/Schalter/Melder, HOA/FBOA, Wind-/Luftströmungsmelde-/Flachstellenortung, Sendemast (GSM-R), Funkanrückmelder, technischer Punkt, LZB-Aus-/Einschaltsignal, Linienleiterschleife, Speisegerät, Verstärker, Trennkasten, Gleislängenausgleich, Zählpfeile, Bereichskennungswechsel, Schleifenübergang | Abschn. 15–17, 20–21; A01 Abschn. 2, 11, 12 |

## Weiterhin nicht umgesetzt
* **Sicherungstechnischer Übersichtsplan (Suxx)** mit eigener, schematischer Darstellung (45°-Weichen mit Geschwindigkeiten, Fahrstraßen-/Zielgleis-Symbole, Zuordnungstafeln „wie Slxx“ ausgenommen) – der Editor erzeugt den Lageplan (Slxx).
* **Andere Signalsysteme** (H/V-, Hl-Signale, Formsignale) und **Fiktive/adaptierte Signale** – die Dokumente zeigen sie nur im Anhang für den Übersichtsplan; hier sind nur Ks-Signale und die Neben-/Zusatzzeichen gebaut.
* **Planungsbereich in Grautönen** (Elemente anderer Stellbereiche, Betrachtungsbereich, Änderungsfarben nach Ril 819.0103), **Kilometerangabe nach TOP-Kante/Streckennummer**, **GPE-Maßlinien** der GÜ, **Durchrutschweg-Symbol**, **Streckenwechsel/Streckenende/Kilometrierungssprung** als eigene Zeichen (mit „Text“ und „Linie“ nachbildbar), **Bahnsteigkante mit Kilometerangaben**, **Eisenbahnüberführung/-kreuzungsbauwerk**.
* **Einige BÜ-Straßensignale** (Lz 1 mit Warntafel/Fußgängermaske, Peitschenmast, Seitenlichtzeichen) und die **LZB-Streckenübersicht** als Ganzes (Kilometerband, Zentrale mit Kanal, Streckenabschnitte mit/ohne LZB).
* Die Formen sind nach den Abbildungen nachgebaut; die Proportionen sind geschätzt (Planeinheiten, keine Regelzeichnung).

## Bewusste Vereinfachungen / offen

* Die Einordnung Einfahr-/Ausfahr-/Zwischen-/Blocksignal ist eine **Heuristik** aus der Topologie (liegt eine Weiche vor/hinter dem Signal?). Bei Abweichung Name manuell setzen.
* Bei Kreuzungsweichen läuft die Gleisnummer reihenweise durch (w1↔e1, w2↔e2); Gleise sind dort nicht über die Kreuzungsfahrwege zusammengefasst.
* Pläne mit Kreuzungen aus einer früheren Version (Port-Geometrie geändert) müssen die Kreuzung neu setzen.
* Die Gleisnummer wird in jedem Gleisabschnitt eingetragen, der lang genug für die Lücke ist.
* Das Regelwerk fordert für Neuanlagen CAD-Symbolbibliotheken; die Maße hier sind Planeinheiten des Editors, nicht die maßstäbliche Regelzeichnung.
* Die Schwellen der übrigen Prüfregeln (D-Weg, Gleisabstand, Zwischengerade, Radien) stammen nicht aus diesen beiden Richtlinien und bleiben Platzhalter.
