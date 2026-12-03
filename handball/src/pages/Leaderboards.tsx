import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Save } from 'lucide-react';
import { useData, useSeason, gamesOfSeason, jerseyIn, settingValue, DEFAULT_LEADERBOARD, type LeaderboardSettings } from '../lib/data';
import { useAuth, isCoach } from '../lib/auth';
import { save } from '../lib/sync';
import { computePlayerStats, perGame, type PlayerStats } from '../../shared/stats';
import { fmtNum, fmtPct, playerName } from '../../shared/format';
import { Card, Field, PageHeader, Avatar, toast, Segmented, cx } from '../components/ui';
import { SeasonSelect } from '../components/SeasonSelect';

interface Board {
  key: string;
  title: string;
  group: 'field' | 'gk';
  value: (s: PlayerStats) => number | null;
  display: (s: PlayerStats) => string;
  attempts?: (s: PlayerStats) => number;
  min?: keyof LeaderboardSettings;
  perGameable?: boolean;
}

const BOARDS: Board[] = [
  { key: 'goals', title: 'Meiste Tore', group: 'field', value: (s) => s.line.goals, display: (s) => String(s.line.goals), perGameable: true },
  { key: 'shot', title: 'Beste Wurfquote', group: 'field', value: (s) => s.d.shot_pct, display: (s) => fmtPct(s.d.shot_pct), attempts: (s) => s.d.shots, min: 'minShots' },
  { key: '7m', title: 'Beste Siebenmeterquote', group: 'field', value: (s) => s.d.sevenm_pct, display: (s) => fmtPct(s.d.sevenm_pct), attempts: (s) => s.d.shots_7m, min: 'min7m' },
  { key: 'ast', title: 'Meiste Assists', group: 'field', value: (s) => s.line.assists, display: (s) => String(s.line.assists), perGameable: true },
  { key: 'inv', title: 'Meiste Torbeteiligungen', group: 'field', value: (s) => s.d.goal_involvements, display: (s) => `${s.d.goal_involvements} (${s.line.goals}+${s.line.assists})`, perGameable: true },
  { key: 'steal', title: 'Meiste Ballgewinne', group: 'field', value: (s) => s.line.steals, display: (s) => String(s.line.steals), perGameable: true },
  { key: 'save', title: 'Beste Torhüterquote', group: 'gk', value: (s) => s.d.save_pct, display: (s) => fmtPct(s.d.save_pct), attempts: (s) => s.d.gk_faced, min: 'minFaced' },
  { key: 'saves', title: 'Meiste Paraden', group: 'gk', value: (s) => s.line.gk_saves, display: (s) => String(s.line.gk_saves), perGameable: true },
];

export function LeaderboardPage() {
  const data = useData();
  const auth = useAuth();
  const coach = isCoach(auth.role);
  const { seasonId } = useSeason(data);
  const stored = settingValue(data.setting, 'leaderboard', DEFAULT_LEADERBOARD);
  const [mins, setMins] = useState<LeaderboardSettings | null>(null);
  const m = mins ?? stored;
  const [mode, setMode] = useState<'total' | 'pg'>('total');
  const games = useMemo(() => gamesOfSeason(data.finishedGames, seasonId), [data, seasonId]);
  const stats = useMemo(() => [...computePlayerStats(games, data.idx).values()], [games, data.idx]);

  const isGk = (s: PlayerStats) => data.playerById.get(s.player_id)?.position === 'TW';

  return (
    <>
      <PageHeader title="Ranglisten" subtitle="Transparente Einzelwertungen – bewusst ohne Gesamt-Leistungsscore" actions={<SeasonSelect data={data} />} />
      <Card title="Mindestanzahl an Versuchen für Quotenranglisten" className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Würfe (Wurfquote)">
            <input className="input w-28" type="number" min={1} value={m.minShots} onChange={(e) => setMins({ ...m, minShots: Math.max(1, Number(e.target.value)) })} />
          </Field>
          <Field label="7m-Versuche">
            <input className="input w-28" type="number" min={1} value={m.min7m} onChange={(e) => setMins({ ...m, min7m: Math.max(1, Number(e.target.value)) })} />
          </Field>
          <Field label="Würfe aufs Tor (TW)">
            <input className="input w-28" type="number" min={1} value={m.minFaced} onChange={(e) => setMins({ ...m, minFaced: Math.max(1, Number(e.target.value)) })} />
          </Field>
          {coach && mins && (
            <button
              className="btn-secondary"
              onClick={async () => {
                await save('setting', { id: 'leaderboard', value: JSON.stringify(m) });
                setMins(null);
                toast('Als Standard gespeichert');
              }}
            >
              <Save className="h-4 w-4" /> Als Standard speichern
            </button>
          )}
          <div className="ml-auto">
            <Segmented value={mode} onChange={setMode} options={[{ value: 'total', label: 'Gesamt' }, { value: 'pg', label: 'Pro Spiel' }]} />
          </div>
        </div>
      </Card>

      {(['field', 'gk'] as const).map((group) => (
        <section key={group} className="mb-6">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{group === 'field' ? 'Feldspieler' : 'Torhüter'}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {BOARDS.filter((b) => b.group === group).map((b) => {
              const pool = stats.filter((s) => (group === 'gk' ? isGk(s) : !isGk(s)));
              const min = b.min ? m[b.min] : 0;
              const usePg = mode === 'pg' && b.perGameable;
              const val = (s: PlayerStats) => (usePg ? perGame(b.value(s) ?? 0, s.roster_games) : b.value(s));
              const qualified = pool.filter((s) => (b.attempts ? b.attempts(s) >= min : true) && val(s) !== null && (val(s) as number) > 0);
              const notQ = b.attempts ? pool.filter((s) => b.attempts!(s) > 0 && b.attempts!(s) < min).length : 0;
              const list = qualified.sort((a, c) => (val(c) as number) - (val(a) as number) || (b.attempts ? b.attempts(c) - b.attempts(a) : 0)).slice(0, 10);
              return (
                <Card key={b.key} title={<span className="flex items-center gap-2"><Trophy className="h-4 w-4 text-brand2" /> {b.title}{usePg ? ' (pro Spiel)' : ''}</span>} subtitle={b.attempts ? `mind. ${min} Versuche · ${notQ} Spieler darunter nicht gewertet` : undefined}>
                  {list.length === 0 ? (
                    <p className="text-sm text-slate-500">Keine qualifizierten Spieler.</p>
                  ) : (
                    <ol className="space-y-1.5">
                      {list.map((s, i) => {
                        const p = data.playerById.get(s.player_id);
                        return (
                          <li key={s.player_id}>
                            <Link to={`/spieler/${s.player_id}`} className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                              <span className={cx('w-6 text-center text-sm font-extrabold', i === 0 ? 'text-amber-500' : i === 1 ? 'text-slate-400' : i === 2 ? 'text-orange-700' : 'text-slate-500')}>{i + 1}</span>
                              <Avatar size={28} photo={p?.photo} name={playerName(p)} number={jerseyIn(data, s.player_id, seasonId)} />
                              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{playerName(p)}</span>
                              <span className="text-right">
                                <span className="block text-sm font-extrabold tabular-nums">{usePg ? fmtNum(val(s), 2) : b.display(s)}</span>
                                <span className="block text-[10px] text-slate-500">{b.attempts ? `${b.attempts(s)} Versuche · ` : ''}{s.roster_games} Sp.</span>
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
