import { useSyncExternalStore, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, CloudUpload, CheckCircle2, RefreshCw, AlertTriangle } from 'lucide-react';
import { syncStore, syncNow } from '../lib/sync';
import { db } from '../lib/db';
import { Modal, cx } from './ui';
import { useAuth, isCoach } from '../lib/auth';

export function useSync() {
  return useSyncExternalStore(syncStore.subscribe, syncStore.get);
}

/** Zeigt deutlich, ob Daten bereits auf dem Server gespeichert sind. */
export function SyncBadge({ compact }: { compact?: boolean }) {
  const s = useSync();
  const auth = useAuth();
  const notices = useLiveQuery(() => db.notices.reverse().limit(20).toArray(), []) ?? [];
  const [open, setOpen] = useState(false);
  const coach = isCoach(auth.role);
  let tone = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300';
  let icon = <CheckCircle2 className="h-4 w-4" />;
  let text = coach ? 'Gespeichert' : 'Aktuell';
  if (s.syncing) {
    icon = <RefreshCw className="h-4 w-4 animate-spin" />;
    text = 'Synchronisiere…';
  }
  if (!s.online) {
    tone = 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200';
    icon = <CloudOff className="h-4 w-4" />;
    text = 'Offline';
  }
  if (s.pending > 0) {
    tone = 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200';
    icon = s.online ? <CloudUpload className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />;
    text = `${s.pending} nicht auf Server`;
  }
  if (s.authLost || s.error) {
    tone = 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300';
    icon = <AlertTriangle className="h-4 w-4" />;
    text = s.authLost ? 'Anmeldung nötig' : 'Sync-Fehler';
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cx('chip h-8 shrink-0 gap-1.5 px-3 text-xs', tone)}
        title="Synchronisierungsstatus"
        aria-label={`Synchronisierungsstatus: ${text}`}
      >
        {icon}
        {!compact && <span>{text}</span>}
        {compact && s.pending > 0 && <span>{s.pending}</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Synchronisierung">
        <div className="space-y-3 text-sm">
          <p>
            <b>Verbindung:</b> {s.online ? 'online' : 'offline'}
            <br />
            <b>Nicht übertragene Änderungen:</b> {s.pending} {s.pending > 0 && '(sicher auf diesem Gerät gespeichert; Übertragung erfolgt automatisch)'}
            <br />
            <b>Letzter Abgleich:</b> {s.lastSync ? new Date(s.lastSync).toLocaleTimeString('de-DE') : '–'}
          </p>
          {s.error && <p className="rounded-lg bg-red-50 p-2 text-red-800 dark:bg-red-900/30 dark:text-red-200">{s.error}</p>}
          {s.authLost && coach && (
            <p className="rounded-lg bg-amber-50 p-2 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
              Bitte erneut anmelden. Lokale Änderungen bleiben erhalten und werden danach übertragen. <a className="font-semibold underline" href="#/login">Zur Anmeldung</a>
            </p>
          )}
          {s.remoteActivity && <p className="rounded-lg bg-sky-50 p-2 text-sky-900 dark:bg-sky-900/30 dark:text-sky-200">{s.remoteActivity}</p>}
          {notices.length > 0 && (
            <div>
              <div className="label">Hinweise / Konflikte</div>
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {notices.map((n) => (
                  <li key={n.id} className={cx('rounded-lg p-2 text-xs', n.kind === 'error' ? 'bg-red-50 dark:bg-red-900/30' : 'bg-amber-50 dark:bg-amber-900/30')}>
                    {new Date(n.at).toLocaleString('de-DE')}: {n.message}
                  </li>
                ))}
              </ul>
              <button className="btn-ghost mt-1 px-2 py-1 text-xs" onClick={() => db.notices.clear()}>
                Hinweise löschen
              </button>
            </div>
          )}
          <button className="btn-primary w-full" onClick={() => void syncNow()}>
            <RefreshCw className="h-4 w-4" /> Jetzt synchronisieren
          </button>
        </div>
      </Modal>
    </>
  );
}
