# Bausteine, Fehler beheben, Prüfbericht

## Bausteine (Knopf „Bausteine“ im Kopf)
Fertige Anlagenteile, die in die Mitte der Zeichenfläche eingefügt werden. Das Fenster zeigt eine Vorschau und die Parameter.

| Baustein | Inhalt | Parameter |
|---|---|---|
| Bahnhof (Gleisharfe) | Hauptgleis plus 1–7 Nebengleise, Weichen an beiden Köpfen | Anzahl Gleise, Länge, mit Signalen |
| Ausweichstelle | zwei Gleise mit Weichen an beiden Enden | Länge, mit Signalen |
| Gleisverbindung | zwischen zwei parallelen Gleisen: zwei Weichen (mit Sperrsignalen) oder eine DKW | Bauart, Länge, mit Sperrsignalen |
| Abzweig | Weiche im Hauptgleis; Abzweig als Stumpfgleis mit Prellbock oder als Streckenanschluss | Abzweig endet als, Länge, mit Signalen |

* „Mit Signalen“ setzt Einfahr- und Ausfahrsignale (Hp) sowie den Flankenschutz (Ls) im Zweiggleis, sodass der Baustein die aktiven Regeln erfüllt. Ohne Signale meldet die Prüfung zu Recht R05.
* Alle neuen Elemente werden automatisch nach Ril 819.9001 benannt und sind danach markiert (zusammen verschiebbar). Strg+Z macht das Einfügen rückgängig.
* Paralleler Gleisabstand ist 16 Planeinheiten (Abstand von Stamm- zu Zweiggleis); bei der Gleisverbindung mit Weichen 32.

## Fehler beheben (Reiter „Prüfung“)
Jede Meldung bietet Behebungsvorschläge als Knöpfe. **Grüne Knöpfe ergänzen nur** neue Elemente, **graue verändern** Vorhandenes.

| Regel | Vorschläge |
|---|---|
| R01 Gleisende | Prellbock setzen (grün) · als Streckenanschluss markieren |
| R02 Weichenschenkel | Stumpfgleis mit Prellbock anfügen (grün) · Streckenanschluss anfügen |
| R03 Gegenbogen | zweite Weiche verschieben, bis die Zwischengerade reicht |
| R04 Durchrutschweg | Signal um den Fehlbetrag zurücksetzen (nur wenn das Gleis lang genug ist) |
| R05 Flankenschutz | Sperrsignal im Zweiggleis setzen (grün) · Gleissperre setzen |
| R06 Gleisabstand | kein Vorschlag (Gleise sind bewusst zu verschieben) |
| R07 Mindestradius | Radius auf Mindestradius setzen |
| R08 / R09 Namen | Namen nach Ril 819.9001 neu vergeben (grün) |

„Sichere Behebungen anwenden“ wendet alle grünen Vorschläge an, prüft nach jedem Schritt neu und bricht ab, wenn nichts Sicheres mehr übrig ist.

## Prüfbericht
Aus dem Reiter „Prüfung“ als HTML-Datei oder PDF (Druckdialog). Inhalt: Plankopf-Daten, Ergebnis, Umfang (Stückliste), jede Regel mit Beschreibung, Herkunft und Ergebnis, alle Meldungen mit Elementnamen, verwendete Prüfparameter, Fahrplan-Konflikte (falls vorhanden) und ein Hinweis zu den Grenzen der Prüfung.
Die Herkunft jeder Regel steht im Bericht: Platzhalter-Schwellen und vereinfachte Prüfungen sind als solche gekennzeichnet; nur R08/R09 beruhen auf Ril 819.9001.
