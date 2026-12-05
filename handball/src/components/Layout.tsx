import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { LayoutDashboard, CalendarDays, Users, UserRound, BarChart3, Trophy, Columns3, Shield, Settings, Play, Moon, Sun, Menu, X, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth, isCoach, logout, leaveShare } from '../lib/auth';
import { appSubtitle, useData } from '../lib/data';
import { SyncBadge } from './SyncBadge';
import { cx } from './ui';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/spiele', label: 'Spiele', icon: CalendarDays },
  { to: '/mannschaft', label: 'Mannschaft', icon: Users },
  { to: '/spieler', label: 'Spieler', icon: UserRound },
  { to: '/saison', label: 'Saisonstatistik', icon: BarChart3 },
  { to: '/liga', label: 'Liga', icon: Shield },
  { to: '/ranglisten', label: 'Ranglisten', icon: Trophy },
  { to: '/vergleich', label: 'Spielervergleich', icon: Columns3 },
  { to: '/einstellungen', label: 'Einstellungen', icon: Settings, coachOnly: true },
];

export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    const d = !dark;
    setDark(d);
    document.documentElement.classList.toggle('dark', d);
    localStorage.setItem('hb_theme', d ? 'dark' : 'light');
  };
  return [dark, toggle];
}

/** Schaltfläche "Spiel starten": öffnet das laufende bzw. nächste geplante Spiel oder legt ein neues an. */
export function StartGameButton({ className }: { className?: string }) {
  const data = useData();
  const nav = useNavigate();
  const live = data.game.find((g) => g.status === 'live');
  const today = new Date().toISOString().slice(0, 10);
  const next = [...data.game].filter((g) => g.status === 'planned').sort((a, b) => a.kickoff.localeCompare(b.kickoff)).find((g) => g.kickoff.slice(0, 10) >= today) ?? data.game.find((g) => g.status === 'planned');
  const target = live ?? next;
  return (
    <button
      className={cx('btn bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg shadow-red-600/30 hover:brightness-110', className)}
      onClick={() => nav(target ? `/live/${target.id}` : '/spiele/neu?start=1')}
      title={target ? `${live ? 'Laufendes Spiel' : 'Nächstes Spiel'}: ${data.opponentName(target.opponent_id)}` : 'Neues Spiel anlegen'}
    >
      <Play className="h-4 w-4 fill-current" /> {live ? 'Live fortsetzen' : 'Spiel starten'}
    </button>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const data = useData();
  const coach = isCoach(auth.role);
  const [dark, toggleTheme] = useTheme();
  const [menu, setMenu] = useState(false);
  const team = data.team[0];
  const items = NAV.filter((n) => !n.coachOnly || coach);

  useEffect(() => {
    setMenu(false);
  }, [location.hash]);

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Seitenleiste (Desktop) */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <TeamTitle />
        {coach && <StartGameButton className="mt-4 w-full py-3" />}
        <nav className="mt-4 flex flex-1 flex-col gap-1" aria-label="Hauptnavigation">
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold', isActive ? 'bg-brand text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
              <n.icon className="h-5 w-5" /> {n.label}
            </NavLink>
          ))}
        </nav>
        <FooterInfo />
      </aside>

      {/* Kopfzeile */}
      <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 sm:px-5">
        <button className="btn-ghost p-2 lg:hidden" onClick={() => setMenu(true)} aria-label="Menü öffnen">
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 truncate font-bold lg:hidden">{team?.short_name || team?.name || 'Handball Analytics'}</div>
        <div className="hidden flex-1 lg:block" />
        <SyncBadge compact={false} />
        <button className="btn-ghost p-2" onClick={toggleTheme} aria-label={dark ? 'Heller Modus' : 'Dunkler Modus'} title={dark ? 'Heller Modus' : 'Dunkler Modus'}>
          {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
        {coach && <StartGameButton className="hidden px-3 py-2 sm:inline-flex lg:hidden" />}
      </header>

      {/* Mobiles Menü */}
      {menu && (
        <div className="no-print fixed inset-0 z-40 bg-slate-950/60 lg:hidden" onClick={() => setMenu(false)}>
          <div className="flex h-full w-72 flex-col bg-white p-4 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <TeamTitle />
              <button className="btn-ghost p-2" onClick={() => setMenu(false)} aria-label="Menü schließen">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 flex flex-1 flex-col gap-1">
              {items.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setMenu(false)} className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold', isActive ? 'bg-brand text-white' : 'text-slate-700 dark:text-slate-200')}>
                  <n.icon className="h-5 w-5" /> {n.label}
                </NavLink>
              ))}
            </nav>
            <FooterInfo />
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl p-3 pb-28 sm:p-5 lg:pb-10">{children}</main>

      {/* Untere Navigation (Smartphone) */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900 lg:hidden" aria-label="Schnellnavigation">
        {[NAV[0], NAV[1], NAV[3], NAV[4]].map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold', isActive ? 'text-brand' : 'text-slate-500')}>
            <n.icon className="h-5 w-5" />
            {n.label === 'Saisonstatistik' ? 'Statistik' : n.label}
          </NavLink>
        ))}
        {coach ? (
          <StartMini />
        ) : (
          <button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold text-slate-500">
            <Menu className="h-5 w-5" /> Mehr
          </button>
        )}
      </nav>
    </div>
  );
}

function StartMini() {
  const data = useData();
  const live = data.game.find((g) => g.status === 'live');
  const next = [...data.game].filter((g) => g.status === 'planned').sort((a, b) => a.kickoff.localeCompare(b.kickoff))[0];
  const t = live ?? next;
  return (
    <Link to={t ? `/live/${t.id}` : '/spiele/neu?start=1'} className="flex flex-col items-center gap-0.5 py-1 text-[10px] font-bold text-red-600">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-red-600 text-white shadow">
        <Play className="h-4 w-4 fill-current" />
      </span>
      {live ? 'Live' : 'Start'}
    </Link>
  );
}

function TeamTitle() {
  const data = useData();
  const team = data.team[0];
  return (
    <Link to="/" className="flex min-w-0 items-center gap-3">
      {team?.logo ? <img src={team.logo} alt="" className="h-10 w-10 rounded-xl object-contain" /> : <img src="/icon.svg" alt="" className="h-10 w-10 rounded-xl" />}
      <div className="min-w-0">
        <div className="truncate font-extrabold leading-tight">{team?.name || 'Handball Analytics'}</div>
        <div className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">{appSubtitle(data)}</div>
      </div>
    </Link>
  );
}

function FooterInfo() {
  const auth = useAuth();
  const coach = isCoach(auth.role);
  return (
    <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-800">
      {coach ? (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 truncate">
            <ShieldCheck className="h-4 w-4 text-brand" /> {auth.user?.display_name}
          </span>
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" /> Abmelden
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span>Spieleransicht (nur Lesen)</span>
          <Link className="font-semibold text-brand" to="/login" onClick={() => void leaveShare()}>
            Trainer-Login
          </Link>
        </div>
      )}
      <Link to="/datenschutz" className="block hover:underline">
        Datenschutz
      </Link>
    </div>
  );
}
