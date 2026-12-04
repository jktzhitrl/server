import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Radio, Eye, EyeOff, MapPin, FileUp, CalendarPlus } from 'lucide-react';
import { ScheduleImportModal } from './ScheduleImport';
import { GameImportModal } from './GameImport';
import { useData, useSeason, gamesOfSeason } from '../lib/data';
import { useAuth, isCoach } from '../lib/auth';
import { gameScore, resultOf } from '../../shared/stats';
import { fmtDate } from '../../shared/format';
import { COMPETITIONS, type Game } from '../../shared/types';
import { Empty, PageHeader, ResultBadge, cx } from '../components/ui';
import { SeasonSelect } from '../components/SeasonSelect';

export function GamesPage() {
  const data = useData();
  const auth = useAuth();
  const coach = isCoach(auth.role);
  const { seasonId } = useSeason(data);
  const games = gamesOfSeason(data.game, seasonId);
  const live = games.filter((g) => g.status === 'live');
  const planned = games.filter((g) => g.status === 'planned').sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  const finished = games.filter((g) => g.status === 'finished');
  const [importing, setImporting] = useState(false);
  const [scheduling, setScheduling] = useState(false);

  return (
    <>
      <PageHeader
        title="Spiele"
        subtitle={coach ? `${finished.length} abgeschlossen · ${planned.length} geplant` : `${finished.length} freigegebene Spiele`}
        actions={
          <>
            <SeasonSelect data={data} />
            {coach && data.season.length > 0 && (
              <button className="btn-secondary" onClick={() => setScheduling(true)}>
                <CalendarPlus className="h-4 w-4" /> Spielplan importieren
              </button>
            )}
            {coach && (
              <button className="btn-secondary" onClick={() => setImporting(true)}>
                <FileUp className="h-4 w-4" /> Spielberichte importieren
              </button>
            )}
            {coach && (
              <Link to="/spiele/neu" className="btn-primary">
                <Plus className="h-4 w-4" /> Neues Spiel
              </Link>
            )}
          </>
        }
      />
      {importing && <GameImportModal data={data} onClose={() => setImporting(false)} />}
      {scheduling && <ScheduleImportModal data={data} onClose={() => setScheduling(false)} />}
      {games.length === 0 && <Empty>{coach ? 'Noch keine Spiele angelegt.' : 'Es wurden noch keine Spiele freigegeben.'}</Empty>}
      {live.length > 0 && <GameGroup title="Läuft gerade" games={live} />}
      {coach && planned.length > 0 && <GameGroup title="Geplant" games={planned} />}
      {finished.length > 0 && <GameGroup title="Abgeschlossen" games={finished} />}
    </>
  );
}

function GameGroup({ title, games }: { title: string; games: Game[] }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</h2>
      <div className="card divide-y divide-slate-100 dark:divide-slate-800">
        {games.map((g) => (
          <GameRow key={g.id} g={g} />
        ))}
      </div>
    </section>
  );
}

function GameRow({ g }: { g: Game }) {
  const data = useData();
  const auth = useAuth();
  const coach = isCoach(auth.role);
  const evs = data.idx.eventsByGame.get(g.id) ?? [];
  const s = gameScore(g, evs);
  const team = data.team[0]?.short_name || data.team[0]?.name || 'Wir';
  const opp = data.opponentName(g.opponent_id);
  return (
    <Link to={g.status === 'live' && coach ? `/live/${g.id}` : `/spiele/${g.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <div className="w-16 shrink-0 text-xs text-slate-500">
        <div className="font-semibold text-slate-700 dark:text-slate-300">{fmtDate(g.kickoff).slice(0, 6)}</div>
        <div>{g.kickoff.slice(11, 16)} Uhr</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">
          <span className="sm:hidden">{g.home ? "vs." : "@"} {opp}</span>
          <span className="hidden sm:inline">{g.home ? `${team} – ${opp}` : `${opp} – ${team}`}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span>{COMPETITIONS.find((c) => c.key === g.competition)?.label}</span>
          <span>· {g.home ? 'Heim' : 'Auswärts'}</span>
          {g.venue && (
            <span className="hidden items-center gap-0.5 sm:inline-flex">
              · <MapPin className="h-3 w-3" /> {g.venue}
            </span>
          )}
        </div>
      </div>
      {coach && g.status === 'finished' && (
        <span className={cx('hidden sm:inline-flex', g.released ? 'text-emerald-600' : 'text-slate-400')} title={g.released ? 'Für Spieler freigegeben' : 'Nicht freigegeben'}>
          {g.released ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </span>
      )}
      {g.status === 'live' && (
        <span className="chip bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
          <Radio className="h-3 w-3 animate-pulse" /> Live
        </span>
      )}
      {g.status !== 'planned' && (
        <div className="flex items-center gap-2">
          <span className="text-lg font-extrabold tabular-nums">
            {s.own}:{s.opp}
          </span>
          {g.status === 'finished' && <ResultBadge r={resultOf(s)} />}
        </div>
      )}
    </Link>
  );
}
