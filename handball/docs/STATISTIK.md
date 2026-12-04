# Kennzahlen und Rechenregeln

Die gesamte Statistik wird aus **atomaren Spielaktionen** berechnet (Tabelle `event`). Jede Aktion ist genau **ein** Ereignis mit Typ, Situation (Feld, 7m, Tempogegenstoß) und optionalem Detail (z. B. Fehlwurf „gehalten“, „Pfosten“). Ein 7m-Tor ist z. B. *ein* Ereignis `goal` mit Situation `7m` – es wird nicht zusätzlich als normales Tor gespeichert. Dadurch ist **Doppelzählung ausgeschlossen**. Der Code steht in `shared/stats.ts`, die Tests in `tests/stats.test.ts`.

## Grundregeln

- **Quoten werden immer aus Summen berechnet**, nie als Durchschnitt von Einzelquoten. Beispiel: Spiel 1 mit 1/1 und Spiel 2 mit 1/9 ergibt 2/10 = 20 % (nicht 55 %).
- **Null Versuche → „–“** statt 0 % oder einer Division durch null. Quoten werden mit Zähler/Nenner angezeigt, z. B. „62,5 % (5/8)“.
- **Keine Werte pro Minute oder pro 60 Minuten**, da keine individuellen Einsatzzeiten erfasst werden.
- **„Pro Spiel“ = pro Kaderspiel.** Kaderzugehörigkeit ist **kein Einsatznachweis**; das wird an allen relevanten Stellen angezeigt.
- Kein Gesamt-Leistungsscore.
- Gelöschte (rückgängig gemachte) Aktionen werden nirgends gezählt.
- **Spiele aus Spielberichten:** Tore zählen als Tore, aber das Spiel fließt nicht in Wurf- und Feldwurfquote ein (Fehlwürfe aus dem Feld sind im Spielbericht nicht enthalten). Diese Quoten beruhen nur auf live erfassten Spielen. 7m-Tore und vergebene 7m sind im Spielbericht vollständig und zählen in die 7m-Quote.
- **Statistikbogen nachgetragen:** Mit Fehlwürfen und Paraden vom Bogen zählt ein importiertes Spiel in Wurf-, Feldwurf- und Paradequote. Fehlwürfe aus dem Feld = Fehlwürfe laut Bogen − vergebene 7m laut Spielbericht. Gegentore = Würfe aufs Tor − Paraden, zugeordnet den Gegentoren des Spiels. Diese Werte haben keinen Zeitpunkt: In Halbzeiten und Spielabschnitten zählt das Spiel weiter wie ein reiner Spielbericht (keine Wurf- und Paradequote).

## Feldspieler

| Kennzahl | Definition |
|---|---|
| Tore | Alle Tore (Feld + 7m + Tempogegenstoß) |
| Wurfversuche | Tore + Fehlwürfe (alle Situationen) |
| Fehlwürfe | Feld- und Tempogegenstoß-Fehlwürfe (Details: gehalten, geblockt, Pfosten/Latte, vorbei). Vergebene 7m werden separat geführt. |
| Wurfquote | Tore / Wurfversuche |
| Feldwurfquote | (Feldtore + TG-Tore) / (Feld- + TG-Würfe) – ohne 7m |
| 7m-Quote | 7m-Tore / (7m-Tore + vergebene 7m) |
| Tempogegenstoßquote | TG-Tore / TG-Würfe |
| Assists | Torvorlagen |
| Torbeteiligungen | Tore + Assists |
| Technische Fehler | Technischer Fehler + Schritte + Stürmerfoul + Doppeldribbling |
| Ballverluste | Alle Ballverluste: technische Fehler (s. o.) + Fehlpass + Fangfehler + sonstige |
| Ballgewinne | Ballgewinn + abgefangener Pass |
| Erfolgreiche Abwehraktionen gesamt | Ballgewinne + Blocks + sonstige erfolgreiche Abwehraktionen |
| Herausgeholte 7m / 2 Minuten | gezählt beim Spieler, der sie herausholt |
| Verursachte 7m | gezählt beim verursachenden Spieler |
| Strafminuten | 2 × Anzahl der 2-Minuten-Strafen |
| Gelb / Rot / Blau | Anzahl Karten |

## Torhüter

| Kennzahl | Definition |
|---|---|
| Paraden | Gehaltene Würfe (gesamt, 7m, Tempogegenstoß getrennt auswertbar) |
| Gegentore | Dem Torhüter zugeordnete Gegentore |
| Würfe aufs Tor | Paraden + zugeordnete Gegentore |
| Paradequote | Paraden / (Paraden + zugeordnete Gegentore) |
| 7m-Paradequote / TG-Paradequote | analog nur für 7m bzw. Tempogegenstöße |

- **Gegentore ohne Torhüter** („ohne TW“, z. B. leeres Tor bei 7 gegen 6) zählen für den Spielstand, aber **nicht** in eine Paradequote. Im Spielbericht wird ihre Anzahl ausgewiesen.
- **Gegnerische Fehlwürfe** (vorbei, Pfosten) werden bewusst **nicht** erfasst und verfälschen die Paradequote daher nicht – nur echte Paraden zählen.
- Optional (in den Einstellungen einschaltbar): Tore, Assists und technische Fehler des Torhüters.

## Mannschaft und Spiel

- **Spielstand** = eigene Tore + Gegentore (mit und ohne Torhüter) + manuelle Korrektur (Spieldaten → „Korrektur eigene Tore / Gegentore“). Die Korrektur ist für Fälle gedacht, in denen Aktionen fehlen; sie fließt nicht in Spielerwerte ein.
- **Bilanz** S/U/N, Siegquote = Siege / Spiele.
- **Spielabschnitte:** Jede reguläre Halbzeit wird in drei gleich lange Abschnitte geteilt (bei 2×30: 0–10, 10–20, 20–30, 30–40, 40–50, 50–60; bei 2×25: 0–8:20 …). Verlängerungen bilden je einen eigenen Abschnitt.
- **Größte Führung / größter Rückstand, längste Torserie, letzte 5 Minuten** werden aus der zeitlichen Abfolge der Tore berechnet.
- **Automatische Zusammenfassung:** regelbasierte Sätze aus festen Schwellenwerten (`shared/report.ts`) – keine KI, keine externen Dienste.

## Ranglisten

- Quotenranglisten berücksichtigen eine einstellbare **Mindestanzahl an Versuchen** (Standard: 20 Würfe, 5 Siebenmeter, 50 Würfe aufs Tor). Spieler darunter werden nicht gewertet; ihre Anzahl wird angezeigt.
- Torhüter (Position TW) und Feldspieler werden getrennt gewertet.
- Bei Gleichstand entscheidet die Zahl der Versuche.

## Zeitangaben

Jede Aktion speichert Halbzeit (`period`) und Spielzeit in Sekunden (`game_time_s`, ab Spielbeginn). Die Spieluhr läuft auch bei gesperrtem Bildschirm korrekt weiter (Zeitstempel statt Zähler) und begrenzt die Zeit auf das Ende der laufenden Halbzeit.
