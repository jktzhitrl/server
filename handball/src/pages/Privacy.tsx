import { Link } from 'react-router-dom';
import { useData } from '../lib/data';

export function PrivacyPage() {
  const data = useData();
  const team = data.team[0]?.name || 'die Mannschaft';
  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <div className="card space-y-4 p-6 text-sm leading-relaxed">
        <h1 className="text-2xl font-extrabold">Datenschutzhinweise</h1>
        <p>
          Diese Anwendung dient ausschließlich der internen sportlichen Leistungsanalyse für {team}. Verantwortlich ist der Verein bzw. die Person, die diese Installation betreibt (siehe Impressum/Kontakt des
          Vereins).
        </p>
        <h2 className="text-lg font-bold">Welche Daten werden verarbeitet?</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Spielerdaten: Vor- und Nachname, optional Spitzname, Trikotnummer, Position, optional Profilbild, Saisonzugehörigkeit.</li>
          <li>Leistungsdaten: während Spielen erfasste Aktionen (z. B. Tore, Fehlwürfe, Paraden, Zeitstrafen) mit Halbzeit und Spielminute.</li>
          <li>Trainer/Betreuer: Name, E-Mail-Adresse, Passwort (nur als sicherer Hash), Anmeldezeitpunkte.</li>
          <li>Technisch: ein Sitzungs-Cookie für angemeldete Trainer; für Spieler ein im Browser gespeicherter Zugangsschlüssel. Keine Werbung, kein Tracking, keine Analysedienste.</li>
        </ul>
        <h2 className="text-lg font-bold">Wer hat Zugriff?</h2>
        <p>
          Trainer und Betreuer mit Zugangsdaten können Daten bearbeiten. Spieler erhalten über einen nicht erratbaren, widerrufbaren Mannschaftslink Lesezugriff auf abgeschlossene und freigegebene Spiele. Die
          Inhalte sind für Suchmaschinen gesperrt.
        </p>
        <h2 className="text-lg font-bold">Speicherung</h2>
        <p>Die Daten werden in der Datenbank des Betreibers (z. B. Cloudflare D1 in der EU/weltweit, je nach Konfiguration) sowie zwischengespeichert auf den Geräten der Nutzer gespeichert.</p>
        <h2 className="text-lg font-bold">Deine Rechte</h2>
        <p>
          Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Wende dich dazu an das Trainerteam bzw. den Verein. Trainer können
          personenbezogene Daten eines Spielers exportieren und endgültig löschen.
        </p>
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
          Hinweis für Betreiber: Vor der Nutzung müssen die Spieler über die Verarbeitung und die Freigabe ihrer Leistungsdaten informiert werden; eine geeignete Rechtsgrundlage (z. B. Einwilligung oder
          berechtigtes Interesse des Vereins) ist festzulegen und zu dokumentieren. Siehe docs/DATENSCHUTZ.md.
        </p>
        <Link to="/" className="btn-secondary">
          Zurück
        </Link>
      </div>
    </div>
  );
}
