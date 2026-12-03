import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LogIn, KeyRound, Link2 } from 'lucide-react';
import { login, setupFirst, applyShareToken, useAuth, isCoach } from '../lib/auth';
import { ApiError } from '../lib/api';
import { Field, Spinner } from '../components/ui';

function Shell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand/20 via-transparent to-brand2/10 p-4">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <img src="/icon.svg" alt="" className="h-12 w-12 rounded-xl" />
          <div>
            <h1 className="text-xl font-extrabold">{title}</h1>
            {subtitle && <p className="text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (isCoach(auth.role) && !auth.offline) nav('/', { replace: true });
  }, [auth.role, auth.offline, nav]);
  return (
    <Shell title="Trainer-Anmeldung" subtitle="Verwaltung & Live-Erfassung">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await login(email, password);
            nav('/', { replace: true });
          } catch (err) {
            setError((err as ApiError).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="E-Mail">
          <input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Passwort">
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <button className="btn-primary w-full py-3" disabled={busy}>
          {busy ? <Spinner /> : <LogIn className="h-4 w-4" />} Anmelden
        </button>
        <p className="text-center text-xs text-slate-500">Die Sitzung bleibt auf diesem Gerät bis zu 180 Tage gespeichert.</p>
        <p className="text-center text-xs">
          <Link to="/" className="text-brand hover:underline">
            Zurück
          </Link>
        </p>
      </form>
    </Shell>
  );
}

export function SetupPage() {
  const nav = useNavigate();
  const auth = useAuth();
  const [f, setF] = useState({ code: '', teamName: '', name: '', email: '', password: '', password2: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!auth.needsSetup)
    return (
      <Shell title="Einrichtung abgeschlossen">
        <p className="text-sm">Diese Installation ist bereits eingerichtet.</p>
        <Link to="/login" className="btn-primary mt-4 w-full">
          Zur Anmeldung
        </Link>
      </Shell>
    );
  const up = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Shell title="Ersteinrichtung" subtitle="Ersten Administrator anlegen">
      {!auth.setupEnabled && <p className="mb-4 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">Auf dem Server ist noch kein SETUP_CODE hinterlegt (siehe Dokumentation).</p>}
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (f.password !== f.password2) return setError('Die Passwörter stimmen nicht überein.');
          setBusy(true);
          setError('');
          try {
            await setupFirst({ code: f.code, teamName: f.teamName, name: f.name, email: f.email, password: f.password });
            nav('/einstellungen', { replace: true });
          } catch (err) {
            setError((err as ApiError).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Einrichtungscode" hint="Der beim Deployment gesetzte SETUP_CODE.">
          <input className="input" required value={f.code} onChange={up('code')} autoComplete="off" />
        </Field>
        <Field label="Mannschaftsname">
          <input className="input" required value={f.teamName} onChange={up('teamName')} placeholder="z. B. HSG Musterstadt 1. Herren" />
        </Field>
        <Field label="Ihr Name">
          <input className="input" required value={f.name} onChange={up('name')} />
        </Field>
        <Field label="E-Mail">
          <input className="input" type="email" required value={f.email} onChange={up('email')} autoComplete="username" />
        </Field>
        <Field label="Passwort (mind. 10 Zeichen)">
          <input className="input" type="password" required minLength={10} value={f.password} onChange={up('password')} autoComplete="new-password" />
        </Field>
        <Field label="Passwort wiederholen">
          <input className="input" type="password" required minLength={10} value={f.password2} onChange={up('password2')} autoComplete="new-password" />
        </Field>
        {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <button className="btn-primary w-full py-3" disabled={busy}>
          <KeyRound className="h-4 w-4" /> Einrichten
        </button>
      </form>
    </Shell>
  );
}

export function SharePage() {
  const { token } = useParams();
  const nav = useNavigate();
  const auth = useAuth();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!token) return;
    if (isCoach(auth.role)) {
      nav('/', { replace: true });
      return;
    }
    void applyShareToken(token).then(() => {
      if (!localStorage.getItem('hb_share_token')) setError('Dieser Mannschaftslink ist ungültig, abgelaufen oder wurde widerrufen.');
      else nav('/', { replace: true });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  return (
    <Shell title="Mannschaftszugang">
      {error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error} Bitte beim Trainer einen aktuellen Link anfordern.</p>
      ) : (
        <div className="flex items-center gap-3 text-sm">
          <Spinner /> Zugang wird geprüft…
        </div>
      )}
    </Shell>
  );
}

export function LandingPage() {
  return (
    <Shell title="Handball Analytics" subtitle="Statistik & Leistungsanalyse">
      <div className="space-y-4 text-sm">
        <div className="flex gap-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
          <Link2 className="h-5 w-5 shrink-0 text-brand" />
          <p>
            <b>Spieler:</b> Öffne den Mannschaftslink oder scanne den QR-Code, den du von deinem Trainer erhalten hast. Eine Anmeldung ist nicht nötig.
          </p>
        </div>
        <Link to="/login" className="btn-primary w-full py-3">
          <LogIn className="h-4 w-4" /> Trainer-Anmeldung
        </Link>
        <p className="text-center text-xs">
          <Link to="/datenschutz" className="text-slate-500 hover:underline">
            Datenschutzhinweise
          </Link>
        </p>
      </div>
    </Shell>
  );
}
