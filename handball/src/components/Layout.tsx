import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { LayoutDashboard, CalendarDays, Users, UserRound, BarChart3, Trophy, Columns3, Shield, Settings, Play, Moon, Sun, Menu, X, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth, isCoach, logout, leaveShare } from '../lib/auth';
import { appSubtitle, useData } from '../lib/data';
import { SyncBadge } from './SyncBadge';
import { cx } from './ui';

interface NavItem {
  to: string;
  label: string;
  short?: string; // Beschriftung in der unteren Leiste
  icon: typeof LayoutDashboard;
  end?: boolean;
  coachOnly?: boolean;
}

const N = {
  dashboard: { to: '/', label: 'Dashboard', short: 'Start', icon: LayoutDashboard, end: true },
  games: { to: '/spiele', label: 'Spiele', icon: CalendarDays },
  league: { to: '/liga', label: 'Liga', icon: Shield },
  season: { to: '/saison', label: 'Saisonstatistik', short: 'Statistik', icon: BarChart3 },
  players: { to: '/spieler', label: 'Spieler', icon: UserRound },
  ranks: { to: '/ranglisten', label: 'Ranglisten', icon: Trophy },
  compare: { to: '/vergleich', label: 'Spielervergleich', icon: Columns3 },
  team: { to: '/mannschaft', label: 'Mannschaft', icon: Users },
  settings: { to: '/einstellungen', label: 'Einstellungen', icon: Settings, coachOnly: true },
} satisfies Record<string, NavItem>;

/** Hauptmenü in drei Gruppen: Spielbetrieb, Auswertung, Verwaltung. */
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: 'Spielbetrieb', items: [N.dashboard, N.games, N.league] },
  { label: 'Auswertung', items: [N.season, N.players, N.ranks, N.compare] },
  { label: 'Verwaltung', items: [N.team, N.settings] },
];

function NavGroups({ coach, onNavigate, large }: { coach: boolean; onNavigate?: () => void; large?: boolean }) {
  return (
    <>
      {NAV_GROUPS.map((g) => {
        const items = g.items.filter((n) => !n.coachOnly || coach);
        if (!items.length) return null;
        return (
          <div key={g.label} className="mb-3">
            <div className="px-3 pb-1 font-display text-xs font-semibold uppercase tracking-widest text-gelb/90">{g.label}</div>
            <div className="flex flex-col gap-0.5">
              {items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  onClick={onNavigate}
                  className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 text-sm font-semibold', large ? 'py-3' : 'py-2', isActive ? 'bg-gelb text-navy' : 'text-slate-200 hover:bg-white/10 hover:text-white')}
                >
                  <n.icon className="h-5 w-5" /> {n.label}
                </NavLink>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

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
      className={cx('btn bg-gelb font-bold uppercase tracking-wide text-navy shadow-lg shadow-black/20 hover:bg-gelb-hell', className)}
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

  useEffect(() => {
    setMenu(false);
  }, [location.hash]);

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Seitenleiste (Desktop) */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r-[3px] border-gelb bg-navy p-4 text-white lg:flex">
        <TeamTitle />
        {coach && <StartGameButton className="mt-4 w-full py-3" />}
        <nav className="mt-5 flex-1 overflow-y-auto" aria-label="Hauptnavigation">
          <NavGroups coach={coach} />
        </nav>
        <FooterInfo />
      </aside>

      {/* Kopfzeile */}
      <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b-[3px] border-gelb bg-navy px-3 text-white sm:px-5">
        <button className="btn p-2 text-white hover:bg-white/10 lg:hidden" onClick={() => setMenu(true)} aria-label="Menü öffnen">
          <Menu className="h-5 w-5" />
        </button>
        <Link to="/" className="flex min-w-0 flex-1 items-center gap-2 lg:hidden">
          <img src={team?.logo || '/wappen.png'} alt="" className="h-8 w-8 shrink-0 object-contain" />
          <span className="truncate font-display text-lg font-bold uppercase tracking-wide">{team?.short_name || team?.name || 'Handball Analytics'}</span>
        </Link>
        <div className="hidden flex-1 lg:block" />
        <span className="hidden sm:block">
          <SyncBadge compact={false} />
        </span>
        <span className="sm:hidden">
          <SyncBadge compact />
        </span>
        <button className="btn p-2 text-white hover:bg-white/10" onClick={toggleTheme} aria-label={dark ? 'Heller Modus' : 'Dunkler Modus'} title={dark ? 'Heller Modus' : 'Dunkler Modus'}>
          {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
        {coach && <StartGameButton className="hidden px-3 py-2 sm:inline-flex lg:hidden" />}
      </header>

      {/* Mobiles Menü */}
      {menu && (
        <div className="no-print fixed inset-0 z-40 bg-slate-950/60 lg:hidden" onClick={() => setMenu(false)}>
          <div className="flex h-full w-72 flex-col border-r-[3px] border-gelb bg-navy p-4 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <TeamTitle />
              <button className="btn p-2 text-white hover:bg-white/10" onClick={() => setMenu(false)} aria-label="Menü schließen">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 flex-1 overflow-y-auto" aria-label="Hauptnavigation">
              <NavGroups coach={coach} large onNavigate={() => setMenu(false)} />
            </nav>
            <FooterInfo />
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl p-3 pb-28 sm:p-5 lg:pb-10">{children}</main>

      {/* Untere Navigation (Smartphone) */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t-[3px] border-gelb bg-navy pb-[env(safe-area-inset-bottom)] text-slate-300 lg:hidden" aria-label="Schnellnavigation">
        {((coach ? [N.dashboard, N.games, null, N.season] : [N.dashboard, N.games, N.league, N.season]) as (NavItem | null)[]).map((n) =>
          n ? (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold', isActive ? 'text-gelb' : 'text-slate-300')}>
              <n.icon className="h-5 w-5" />
              {n.short ?? n.label}
            </NavLink>
          ) : (
            <StartMini key="start" />
          ),
        )}
        <button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold text-slate-300" aria-label="Weitere Bereiche">
          <Menu className="h-5 w-5" /> Mehr
        </button>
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
    <Link to={t ? `/live/${t.id}` : '/spiele/neu?start=1'} className="flex flex-col items-center gap-0.5 py-1 text-[10px] font-bold text-gelb">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gelb text-navy shadow">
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
      <img src={team?.logo || '/wappen.png'} alt="" className="h-11 w-11 shrink-0 object-contain" />
      <div className="min-w-0">
        <div className="truncate font-display text-lg font-bold uppercase leading-tight tracking-wide text-white">{team?.name || 'Handball Analytics'}</div>
        <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-gelb">{appSubtitle(data)}</div>
      </div>
    </Link>
  );
}

function FooterInfo() {
  const auth = useAuth();
  const coach = isCoach(auth.role);
  return (
    <div className="mt-4 space-y-2 border-t border-white/15 pt-3 text-xs text-slate-300">
      {coach ? (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 truncate">
            <ShieldCheck className="h-4 w-4 text-gelb" /> {auth.user?.display_name}
          </span>
          <button className="btn px-2 py-1 text-xs text-slate-200 hover:bg-white/10" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" /> Abmelden
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span>Spieleransicht (nur Lesen)</span>
          <Link className="font-semibold text-gelb" to="/login" onClick={() => void leaveShare()}>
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
