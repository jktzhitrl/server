import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Trophy, UserPlus, Database } from 'lucide-react';
import { useData, useSeason, gamesOfSeason, jerseyIn } from '../lib/data';
import { useAuth, isCoach } from '../lib/auth';
import { computePlayerStats, computeTeamStats, perGame } from '../../shared/stats';
import { fmtDate, fmtDiff, fmtNum, fmtPct, playerName } from '../../shared/format';
import { Card, Empty, Kpi, PageHeader, ResultBadge, SortTable, Avatar } from '../components/ui';
import { SeasonSelect } from '../components/SeasonSelect';
import { Chart, ChartCard, useChartColors } from '../components/charts';
import { COMPETITIONS } from '../../shared/types';

export function Dashboard() {
  const data = useData();
  const auth = useAuth();
  const nav = useNavigate();
  const coach = isCoach(auth.role);
  const { seasonId, season } = useSeason(data);
  const c = useChartColors();

  const games = useMemo(() => gamesOfSeason(data.finishedGames, seasonId), [data, seasonId]);
  const team = useMemo(() => computeTeamStats(games, data.idx), [games, data.idx]);
  const players = useMemo(() => computePlayerStats(games, data.idx), [games, data.idx]);

  const upcoming = [...gamesOfSeason(data.game, seasonId)].filter((g) => g.status !== 'finished').sort((a, b) => a.kickoff.localeCompare(b.kickoff))[0];
  const lastGame = team.perGame[team.perGame.length - 1];

  if (data.loaded && data.player.length === 0 && data.game.length === 0) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Empty icon={<Database className="h-8 w-8 text-brand" />}>
          {coach ? (
            <div className="space-y-3">
              <p>Noch keine Daten vorhanden. Lege zuerst eine Saison, Spieler und ein Spiel an – oder lade Beispieldaten zum Ausprobieren.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Link className="btn-primary" to="/einstellungen">
                  Saison anlegen / Beispieldaten
                </Link>
                <Link className="btn-secondary" to="/mannschaft">
                  <UserPlus className="h-4 w-4" /> Spieler anlegen
                </Link>
              </div>
            </div>
          ) : (
            'Es wurden noch keine Spiele freigegeben.'
          )}
        </Empty>
      </>
    );
  }

  const d = team.d;
  const chartData = team.perGame.map((p) => ({
    label: `${fmtDate(p.game.kickoff).slice(0, 6)} ${data.opponentName(p.game.opponent_id).split(' ').slice(-1)[0]}`,
    tore: p.own,
    gegentore: p.opp,
    wurfquote: p.d.shot_pct === null ? null : Math.round(p.d.shot_pct * 10) / 10,
    paradequote: p.d.save_pct === null ? null : Math.round(p.d.save_pct * 10) / 10,
  }));

  const rows = [...players.values()];
  const top = rows.filter((r) => data.playerById.get(r.player_id)?.position !== 'TW');
  const gks = rows.filter((r) => data.playerById.get(r.player_id)?.position === 'TW' && r.d.gk_faced > 0);

  return (
    <>
      <PageHeader title="Dashboard" subtitle={season ? season.name : 'Alle Saisons'} actions={<SeasonSelect data={data} />} />

      <div className="grid gap-4 lg:grid-cols-3">
        {upcoming && (
          <Card title="Nächstes Spiel" className="lg:col-span-1">
            <div className="flex items-center gap-3">
              <CalendarDays className="h-10 w-10 shrink-0 text-brand" />
              <div className="min-w-0">
                <div className="truncate text-lg font-bold">{data.opponentName(upcoming.opponent_id)}</div>
                <div className="text-sm text-slate-500">
                  {fmtDate(upcoming.kickoff, true)} · {upcoming.home ? 'Heim' : 'Auswärts'} · {COMPETITIONS.find((x) => x.key === upcoming.competition)?.label}
                </div>
              </div>
            </div>
            {coach && (
              <button className="btn-primary mt-3 w-full" onClick={() => nav(`/live/${upcoming.id}`)}>
                {upcoming.status === 'live' ? 'Live-Erfassung fortsetzen' : 'Live-Erfassung öffnen'}
              </button>
            )}
          </Card>
        )}
        {lastGame && (
          <Card title="Letztes Spiel" className={upcoming ? 'lg:col-span-1' : 'lg:col-span-2'}>
            <Link to={`/spiele/${lastGame.game.id}`} className="flex items-center gap-3">
              <ResultBadge r={lastGame.result} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-lg font-bold">{data.opponentName(lastGame.game.opponent_id)}</div>
                <div className="text-sm text-slate-500">{fmtDate(lastGame.game.kickoff)}</div>
              </div>
              <div className="font-display text-4xl font-bold tabular-nums">
                {lastGame.own}:{lastGame.opp}
              </div>
            </Link>
          </Card>
        )}
        <Card title="Formkurve" subtitle="Letzte fünf Spiele" className="lg:col-span-1">
          {team.form.length === 0 ? (
            <p className="text-sm text-slate-500">Noch keine abgeschlossenen Spiele.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {team.form.map((f) => (
                <Link key={f.game.id} to={`/spiele/${f.game.id}`} className="flex flex-col items-center gap-1 rounded-xl bg-slate-50 p-2 text-xs dark:bg-slate-800" title={data.opponentName(f.game.opponent_id)}>
                  <ResultBadge r={f.result} />
                  <span className="font-semibold tabular-nums">
                    {f.own}:{f.opp}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Spiele" value={team.games} sub={`${team.wins} S · ${team.draws} U · ${team.losses} N`} />
        <Kpi label="Siegquote" value={fmtPct(team.win_pct, 0)} sub={`${team.wins} von ${team.games}`} />
        <Kpi label="Tore" value={team.goals_for} sub={`Ø ${fmtNum(team.avg_for)} pro Spiel`} />
        <Kpi label="Gegentore" value={team.goals_against} sub={`Ø ${fmtNum(team.avg_against)} pro Spiel`} />
        <Kpi label="Tordifferenz" value={fmtDiff(team.diff)} tone={team.diff > 0 ? 'good' : team.diff < 0 ? 'bad' : 'neutral'} sub={`Ø ${fmtNum(perGame(team.diff, team.games))}`} />
        <Kpi label="Wurfquote" value={fmtPct(d.shot_pct)} sub={`${d.goals_shot}/${d.shots} Würfe`} />
        <Kpi label="7m-Quote" value={fmtPct(d.sevenm_pct)} sub={`${team.line.goals_7m}/${d.shots_7m} Versuche`} />
        <Kpi label="Torhüterquote" value={fmtPct(d.save_pct)} sub={`${team.line.gk_saves} Paraden / ${d.gk_faced} Würfe`} />
        <Kpi label="Techn. Fehler" value={d.tech_faults} sub={`Ø ${fmtNum(perGame(d.tech_faults, team.games))} pro Spiel`} />
        <Kpi label="Ballverluste" value={team.line.turnovers} sub={`Ø ${fmtNum(perGame(team.line.turnovers, team.games))} pro Spiel`} />
        <Kpi label="Ballgewinne" value={team.line.steals} sub={`Ø ${fmtNum(perGame(team.line.steals, team.games))} pro Spiel`} />
        <Kpi label="Strafminuten" value={d.penalty_min} sub={`${team.line.two_min}× 2 Min · Ø ${fmtNum(perGame(d.penalty_min, team.games))}`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Tore und Gegentore pro Spiel">
          <Chart
            data={chartData}
            series={[
              { key: 'tore', label: 'Tore', color: c.good, type: 'bar' },
              { key: 'gegentore', label: 'Gegentore', color: c.bad, type: 'bar' },
            ]}
          />
        </ChartCard>
        <ChartCard title="Wurf- und Torhüterquote" subtitle="Quoten je Spiel in %">
          <Chart
            data={chartData}
            series={[
              { key: 'wurfquote', label: 'Wurfquote', color: c.brand, yAxis: 'right', unit: '%' },
              { key: 'paradequote', label: 'Paradequote', color: c.brand2, yAxis: 'right', unit: '%', dashed: true },
            ]}
          />
        </ChartCard>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Torschützen" className="lg:col-span-2" actions={<Link to="/ranglisten" className="btn-ghost px-2 py-1 text-xs"><Trophy className="h-4 w-4" /> Alle Ranglisten</Link>}>
          {top.length === 0 ? (
            <p className="text-sm text-slate-500">Noch keine Daten.</p>
          ) : (
            <SortTable
              rows={top}
              rowKey={(r) => r.player_id}
              initialSort={{ key: 'goals', dir: 'desc' }}
              onRowClick={(r) => nav(`/spieler/${r.player_id}`)}
              dense
              columns={[
                {
                  key: 'name',
                  label: 'Spieler',
                  value: (r) => playerName(data.playerById.get(r.player_id)),
                  render: (r) => {
                    const p = data.playerById.get(r.player_id);
                    return (
                      <span className="flex items-center gap-2">
                        <Avatar photo={p?.photo} name={playerName(p)} number={jerseyIn(data, r.player_id, seasonId)} size={28} />
                        <span className="font-semibold">{playerName(p)}</span>
                      </span>
                    );
                  },
                },
                { key: 'games', label: 'Sp.', title: 'Spiele im Kader', value: (r) => r.roster_games, align: 'right' },
                { key: 'goals', label: 'Tore', value: (r) => r.line.goals, align: 'right' },
                { key: 'pct', label: 'Quote', value: (r) => r.d.shot_pct, render: (r) => `${fmtPct(r.d.shot_pct)} (${r.d.shots})`, align: 'right' },
                { key: 'ast', label: 'Assists', value: (r) => r.line.assists, align: 'right' },
                { key: 'inv', label: 'Beteil.', title: 'Torbeteiligungen', value: (r) => r.d.goal_involvements, align: 'right' },
              ]}
            />
          )}
        </Card>
        <Card title="Torhüter">
          {gks.length === 0 ? (
            <p className="text-sm text-slate-500">Noch keine Torhüterdaten.</p>
          ) : (
            <ul className="space-y-3">
              {gks
                .sort((a, b) => b.line.gk_saves - a.line.gk_saves)
                .map((g) => {
                  const p = data.playerById.get(g.player_id);
                  return (
                    <li key={g.player_id}>
                      <Link to={`/spieler/${g.player_id}`} className="flex items-center gap-3">
                        <Avatar photo={p?.photo} name={playerName(p)} number={jerseyIn(data, g.player_id, seasonId)} size={36} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold">{playerName(p)}</div>
                          <div className="text-xs text-slate-500">
                            {g.line.gk_saves} Paraden · {g.d.gk_faced} Würfe aufs Tor
                          </div>
                        </div>
                        <div className="text-right text-lg font-extrabold tabular-nums">{fmtPct(g.d.save_pct)}</div>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
