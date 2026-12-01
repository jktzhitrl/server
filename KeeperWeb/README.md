# Keeper Performance – Web-App (PWA)

Die Web-Version von Keeper Performance. Sie läuft im Browser und lässt sich auf dem iPhone wie eine App auf den Home-Bildschirm legen. Einen Mac oder ein Apple-Entwicklerkonto braucht man dafür nicht.

## Auf dem iPhone installieren

1. Die Web-App-Adresse in **Safari** öffnen.
2. Unten auf **Teilen** tippen (das Quadrat mit dem Pfeil).
3. **„Zum Home-Bildschirm“** wählen und „Hinzufügen“ tippen.
4. Die App startet im Vollbild und funktioniert nach dem ersten Laden auch offline.

Die installierte App und ein normaler Safari-Tab speichern ihre Daten getrennt. Nutze am besten nur die installierte App.

## Unterschiede zur nativen iPhone-App

| Funktion | Web-App | Native App (TestFlight) |
|---|---|---|
| Training, Planer, Kalender, Mobility, Statistik, Ernährung, Tests, Spiele | ✅ | ✅ |
| Garmin- und Apple-Health-Werte | im Check-in **manuell** eintragen (ca. 30 s) | automatisch über Apple Health |
| Widgets, Live Activity, Siri | – | ✅ |
| Vibration im Pausentimer | nicht in iPhone-Safari | ✅ |
| Daten | lokal im Browser (IndexedDB) | lokal auf dem iPhone |

Das JSON-Backup hat in beiden Versionen dasselbe Format und lässt sich gegenseitig importieren.

## Daten und Datenschutz

- Es gibt kein Konto, keinen Server und keine Cloud. Alles liegt im Speicher des Browsers.
- Wer in Safari die Website-Daten löscht, löscht damit auch die App-Daten. Deshalb regelmäßig unter **Profil → Datenschutz & Daten** ein Backup exportieren.
- Der KI-Coach ist optional und standardmäßig aus. Er braucht deine Zustimmung und einen eigenen Anthropic-API-Schlüssel. Der Schlüssel bleibt auf dem Gerät und ist nicht im Export enthalten.
- Demo-Daten gibt es nur im gekennzeichneten Demo-Modus. Sie werden getrennt von den echten Daten gespeichert.

## Veröffentlichen (GitHub Pages)

Der Workflow `.github/workflows/keeper-web.yml` baut und testet die App bei jedem Push. Veröffentlicht wird nur, wenn man den Workflow manuell startet.

Einmalig in den Repository-Einstellungen:

1. **Settings → Pages → Build and deployment → Source:** „GitHub Actions“.
2. **Settings → Environments → github-pages → Deployment branches:** den Branch `claude/keeper-performance-app-wasmqc` erlauben (oder alle Branches).

Danach **Actions → „Keeper Web (PWA)“ → Run workflow** auf diesem Branch starten. Die App ist dann unter `https://<github-name>.github.io/<repo>/` erreichbar.

> Achtung: Das ersetzt eine eventuell schon vorhandene GitHub-Pages-Seite dieses Repositorys.

## Entwicklung

```bash
npm install
npm run dev        # Entwicklungsserver
npm test           # Logik-Tests (vitest)
npm run build      # Typprüfung + Produktions-Build nach dist/
```

Praktische URL-Parameter:
- `?demo=1` startet mit Demo-Daten.
- `?tab=training` (auch `kalender`, `fortschritt`, `profil`) öffnet direkt einen Tab.

Die Übungs-, Einheiten- und Mobility-Bibliothek (`src/data/library.json`) wird aus dem Swift-Code der nativen App erzeugt (Workflow `keeper-web-data.yml`). So bleiben beide Versionen gleich.
