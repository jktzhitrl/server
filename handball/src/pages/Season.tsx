import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Filter, RotateCcw, FileSpreadsheet, FileDown, FileText } from 'lucide-react';
import { useData, useSeason, jerseyIn, type Data } from '../lib/data';
import { computePlayerStats, computeTeamStats, derive, perGame, gameScore, resultOf, sortGames, sumLines, type StatLine } from '../../shared/stats';
import { fmtDate, fmtDiff, fmtNum, fmtPct, fmtPctOf, playerName } from '../../shared/format';
import { COMPETITIONS, POSITIONS, type Game, type GameEvent } from '../../shared/types';
import { Card, Empty, Field, Kpi, PageHeader, ResultBadge, Segmented, SortTable, Avatar } from '../components/ui';
import { Chart, ChartCard, useChartColors } from '../components/charts';
import { exportCsv, exportPdf, exportXlsx, gamesTable, playerStatsTable, rawEventTable, teamStatsTable } from '../lib/export';

export interface GameFilter {
  seasonId: string;
  from: string;
  to: string;
  opponent: string;
  competition: string;
  venue: '' | 'home' | 'away';
  lastN: '' | '5' | '10';
  result: '' | 'S' | 'N' | 'U';
}

export const emptyFilter = (seasonId: string): GameFilter => ({ seasonId, from: '', to: '', opponent: '', competition: '', venue: '', lastN: '', result: '' });

export function applyGameFilter(data: Data, f: GameFilter): Game[] {
  let g = data.finishedGames.filter((x) => (f.seasonId === 'all' || x.season_id === f.seasonId) && (!f.from || x.kickoff.slice(0, 10) >= f.from) && (!f.to || x.kickoff.slice(0, 10) <= f.to));
  if (f.opponent) g = g.filter((x) => x.opponent_id === f.opponent);
  if (f.competition) g = g.filter((x) => x.competition === f.competition);
  if (f.venue) g = g.filter((x) => (f.venue === 'home' ? x.home === 1 : x.home === 0));
  if (f.result) g = g.filter((x) => resultOf(gameScore(x, data.idx.eventsByGame.get(x.id) ?? [])) === f.result);
  g = sortGames(g);
  if (f.lastN) g = g.slice(-Number(f.lastN));
  return g;
}

type CompareKind = 'halves' | 'venue' | 'rounds' | 'seasons' | 'last5' | 'results' | 'opponents';

export function SeasonPage() {
  const data = useData();
  const nav = useNavigate();
  const c = useChartColors();
  const { seasonId } = useSeason(data);
  const [f, setF] = useState<GameFilter>(() => emptyFilter(seasonId));
  const [playerFilter, setPlayerFilter] = useState('');
  const [posFilter, setPosFilter] = useState('');
  const [view, setView] = useState<'field' | 'gk'>('field');
  const [cmp, setCmp] = useState<CompareKind>('halves');
  const [seasonA, setSeasonA] = useState('');
  const [seasonB, setSeasonB] = useState('');

  const games = useMemo(() => applyGameFilter(data, f), [data, f]);
  const team = useMemo(() => computeTeamStats(games, data.idx), [games, data.idx]);
  const pstats = useMemo(() => computePlayerStats(games, data.idx), [games, data.idx]);

  const rows = [...pstats.values()].filter((s) => {
    const p = data.playerById.get(s.player_id);
    if (!p) return false;
    if (playerFilter && s.player_id !== playerFilter) return false;
    if (posFilter && p.position !== posFilter) return false;
    return view === 'gk' ? p.position === 'TW' : p.position !== 'TW' || s.d.shots > 0;
  });

  const set = <K extends keyof GameFilter>(k: K, v: GameFilter[K]) => setF({ ...f, [k]: v });
  const opponentsInSeason = data.opponent.filter((o) => data.finishedGames.some((g) => g.opponent_id === o.id && (f.seasonId === 'all' || g.season_id === f.seasonId)));
  const subjectLabel = playerFilter ? playerName(data.playerById.get(playerFilter)) : 'Mannschaft';
  const exportTables = () => [teamStatsTable(team), gamesTable(data, team), playerStatsTable(data, [...pstats.values()], 'Spieler', (pid) => jerseyIn(data, pid, f.seasonId))];
  const fileBase = `Saisonstatistik_${data.seasonById.get(f.seasonId)?.name ?? 'alle'}`;

  const chartData = team.perGame.map((p) => ({ label: fmtDate(p.game.kickoff).slice(0, 6), tore: p.own, gegentore: p.opp, quote: p.d.shot_pct === null ? null : Math.round(p.d.shot_pct), tf: p.d.tech_faults, bv: p.line.turnovers, bg: p.line.steals }));

  return (
    <>
      <PageHeader
        title="Saisonstatistik"
        subtitle={`${games.length} Spiele in der Auswahl`}
        actions={
          <>
            <button className="btn-secondary" onClick={() => void exportXlsx(fileBase, [...exportTables(), rawEventTable(data, games.flatMap((g) => data.idx.eventsByGame.get(g.id) ?? []), games)])}>
              <FileSpreadsheet className="h-4 w-4" /> Excel
            </button>
            <button className="btn-secondary" onClick={() => exportCsv(fileBase, exportTables())}>
              <FileDown className="h-4 w-4" /> CSV
            </button>
            <button className="btn-secondary" onClick={() => void exportPdf(fileBase, `Saisonstatistik ${data.team[0]?.name ?? ''}`, `${data.seasonById.get(f.seasonId)?.name ?? 'Alle Saisons'} · ${games.length} Spiele`, exportTables().map((t, i) => (i === 2 ? { ...t, head: t.head.slice(0, 22), body: t.body.map((r) => r.slice(0, 22)) } : t)))}>
              <FileText className="h-4 w-4" /> PDF
            </button>
          </>
        }
      />

      <Card
        title={
          <span className="flex items-center gap-2">
            <Filter className="h-4 w-4" /> Filter
          </span>
        }
        actions={
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { setF(emptyFilter(seasonId)); setPlayerFilter(''); setPosFilter(''); }}>
            <RotateCcw className="h-4 w-4" /> Zurücksetzen
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          <Field label="Saison">
            <select className="input" value={f.seasonId} onChange={(e) => set('seasonId', e.target.value)}>
              {data.season.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="all">Alle Saisons</option>
            </select>
          </Field>
          <Field label="Von">
            <input className="input" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} />
          </Field>
          <Field label="Bis">
            <input className="input" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} />
          </Field>
          <Field label="Gegner">
            <select className="input" value={f.opponent} onChange={(e) => set('opponent', e.target.value)}>
              <option value="">Alle</option>
              {opponentsInSeason.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Wettbewerb">
            <select className="input" value={f.competition} onChange={(e) => set('competition', e.target.value)}>
              <option value="">Alle</option>
              {COMPETITIONS.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Heim/Auswärts">
            <select className="input" value={f.venue} onChange={(e) => set('venue', e.target.value as GameFilter['venue'])}>
              <option value="">Alle</option>
              <option value="home">Heimspiele</option>
              <option value="away">Auswärtsspiele</option>
            </select>
          </Field>
          <Field label="Spiele">
            <select className="input" value={f.lastN} onChange={(e) => set('lastN', e.target.value as GameFilter['lastN'])}>
              <option value="">Alle</option>
              <option value="5">Letzte 5</option>
              <option value="10">Letzte 10</option>
            </select>
          </Field>
          <Field label="Ergebnis">
            <select className="input" value={f.result} onChange={(e) => set('result', e.target.value as GameFilter['result'])}>
              <option value="">Alle</option>
              <option value="S">Siege</option>
              <option value="U">Unentschieden</option>
              <option value="N">Niederlagen</option>
            </select>
          </Field>
          <Field label="Spieler">
            <select className="input" value={playerFilter} onChange={(e) => setPlayerFilter(e.target.value)}>
              <option value="">Alle</option>
              {[...pstats.keys()]
                .map((pid) => data.playerById.get(pid))
                .filter(Boolean)
                .sort((a, b) => a!.last_name.localeCompare(b!.last_name))
                .map((p) => (
                  <option key={p!.id} value={p!.id}>
                    {playerName(p)}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Position">
            <select className="input" value={posFilter} onChange={(e) => setPosFilter(e.target.value)}>
              <option value="">Alle</option>
              {POSITIONS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      {games.length === 0 ? (
        <div className="mt-4">
          <Empty>Keine abgeschlossenen Spiele für diese Filter.</Empty>
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi label="Bilanz" value={`${team.wins}-${team.draws}-${team.losses}`} sub={`Siegquote ${fmtPct(team.win_pct, 0)}`} />
            <Kpi label="Tore : Gegentore" value={`${team.goals_for}:${team.goals_against}`} sub={`Differenz ${fmtDiff(team.diff)}`} tone={team.diff > 0 ? 'good' : team.diff < 0 ? 'bad' : undefined} />
            <Kpi label="Ø Tore / Gegentore" value={`${fmtNum(team.avg_for)} : ${fmtNum(team.avg_against)}`} />
            <Kpi label="Wurfquote" value={fmtPct(team.d.shot_pct)} sub={`${team.d.goals_shot}/${team.d.shots}`} />
            <Kpi label="7m-Quote" value={fmtPct(team.d.sevenm_pct)} sub={`${team.line.goals_7m}/${team.d.shots_7m}`} />
            <Kpi label="Torhüterquote" value={fmtPct(team.d.save_pct)} sub={`${team.line.gk_saves}/${team.d.gk_faced}`} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <ChartCard title="Tore, Gegentore und Wurfquote">
              <Chart
                data={chartData}
                series={[
                  { key: 'tore', label: 'Tore', color: c.good, type: 'bar' },
                  { key: 'gegentore', label: 'Gegentore', color: c.bad, type: 'bar' },
                  { key: 'quote', label: 'Wurfquote', color: c.brand, yAxis: 'right', unit: '%' },
                ]}
              />
            </ChartCard>
            <ChartCard title="Ballverluste und Ballgewinne">
              <Chart
                data={chartData}
                series={[
                  { key: 'bv', label: 'Ballverluste', color: c.bad },
                  { key: 'tf', label: 'Techn. Fehler', color: c.orange, dashed: true },
                  { key: 'bg', label: 'Ballgewinne', color: c.teal },
                ]}
              />
            </ChartCard>
          </div>

          <ComparisonCard data={data} games={games} kind={cmp} setKind={setCmp} playerId={playerFilter} subjectLabel={subjectLabel} seasonA={seasonA} seasonB={seasonB} setSeasonA={setSeasonA} setSeasonB={setSeasonB} filter={f} />

          <Card title="Spielerstatistik" className="mt-4" actions={<Segmented size="sm" value={view} onChange={setView} options={[{ value: 'field', label: 'Feldspieler' }, { value: 'gk', label: 'Torhüter' }]} />}>
            {rows.length === 0 ? (
              <p className="text-sm text-slate-500">Keine Spieler für diese Auswahl.</p>
            ) : view === 'field' ? (
              <SortTable
                rows={rows}
                rowKey={(r) => r.player_id}
                initialSort={{ key: 'g', dir: 'desc' }}
                onRowClick={(r) => nav(`/spieler/${r.player_id}`)}
                dense
                columns={[
                  { key: 'n', label: 'Spieler', sticky: true, value: (r) => playerName(data.playerById.get(r.player_id)), render: (r) => <span className="flex items-center gap-2"><Avatar size={24} name={playerName(data.playerById.get(r.player_id))} photo={data.playerById.get(r.player_id)?.photo} number={jerseyIn(data, r.player_id, f.seasonId)} /><b>{playerName(data.playerById.get(r.player_id))}</b></span> },
                  { key: 'pos', label: 'Pos', value: (r) => data.playerById.get(r.player_id)?.position ?? '' },
                  { key: 'sp', label: 'Sp.', title: 'Kaderspiele', value: (r) => r.roster_games, align: 'right' },
                  { key: 'g', label: 'Tore', value: (r) => r.line.goals, align: 'right' },
                  { key: 'gpg', label: 'T/Sp', title: 'Tore pro Spiel', value: (r) => perGame(r.line.goals, r.roster_games), render: (r) => fmtNum(perGame(r.line.goals, r.roster_games)), align: 'right' },
                  { key: 'q', label: 'Quote', value: (r) => r.d.shot_pct, render: (r) => fmtPctOf(r.d.goals_shot, r.d.shots, 0), align: 'right' },
                  { key: 'fq', label: 'Feld', title: 'Feldwurfquote', value: (r) => r.d.field_pct, render: (r) => fmtPctOf(r.d.goals_field_shot, r.d.shots_field, 0), align: 'right' },
                  { key: '7', label: '7m', value: (r) => r.d.sevenm_pct, render: (r) => fmtPctOf(r.line.goals_7m, r.d.shots_7m, 0), align: 'right' },
                  { key: 'tg', label: 'TG', value: (r) => r.d.fb_pct, render: (r) => fmtPctOf(r.line.goals_fb, r.d.shots_fb, 0), align: 'right' },
                  { key: 'a', label: 'Ast', value: (r) => r.line.assists, align: 'right' },
                  { key: 'b', label: 'Bet.', value: (r) => r.d.goal_involvements, align: 'right' },
                  { key: 'tf', label: 'TF', value: (r) => r.d.tech_faults, align: 'right' },
                  { key: 'bv', label: 'BV', value: (r) => r.line.turnovers, align: 'right' },
                  { key: 'bvpg', label: 'BV/Sp', value: (r) => perGame(r.line.turnovers, r.roster_games), render: (r) => fmtNum(perGame(r.line.turnovers, r.roster_games)), align: 'right' },
                  { key: 'bg', label: 'BG', value: (r) => r.line.steals, align: 'right' },
                  { key: 'bl', label: 'Bl', value: (r) => r.line.blocks, align: 'right' },
                  { key: 'abw', label: 'Abw.', title: 'Erfolgreiche Abwehraktionen gesamt', value: (r) => r.d.def_total, align: 'right' },
                  { key: 'd7', label: '7m+', value: (r) => r.line.drawn_7m, align: 'right' },
                  { key: 'c7', label: '7m−', title: '7m verursacht', value: (r) => r.line.caused_7m, align: 'right' },
                  { key: 'sm', label: 'Strafmin', value: (r) => r.d.penalty_min, align: 'right' },
                  { key: 'k', label: 'G/R/B', value: (r) => r.line.yellow + r.line.red + r.line.blue, render: (r) => `${r.line.yellow}/${r.line.red}/${r.line.blue}` },
                ]}
              />
            ) : (
              <SortTable
                rows={rows}
                rowKey={(r) => r.player_id}
                initialSort={{ key: 'sv', dir: 'desc' }}
                onRowClick={(r) => nav(`/spieler/${r.player_id}`)}
                dense
                columns={[
                  { key: 'n', label: 'Torhüter', value: (r) => playerName(data.playerById.get(r.player_id)), render: (r) => <b>{playerName(data.playerById.get(r.player_id))}</b> },
                  { key: 'sp', label: 'Sp.', value: (r) => r.roster_games, align: 'right' },
                  { key: 'sv', label: 'Paraden', value: (r) => r.line.gk_saves, align: 'right' },
                  { key: 'gc', label: 'Gegentore', value: (r) => r.line.gk_conceded, align: 'right' },
                  { key: 'q', label: 'Quote', value: (r) => r.d.save_pct, render: (r) => fmtPctOf(r.line.gk_saves, r.d.gk_faced), align: 'right' },
                  { key: '7', label: '7m', value: (r) => r.d.save_pct_7m, render: (r) => fmtPctOf(r.line.gk_saves_7m, r.d.gk_faced_7m, 0), align: 'right' },
                  { key: 'tg', label: 'TG', value: (r) => r.d.save_pct_fb, render: (r) => fmtPctOf(r.line.gk_saves_fb, r.d.gk_faced_fb, 0), align: 'right' },
                  { key: 'svpg', label: 'Ø Paraden', value: (r) => perGame(r.line.gk_saves, r.roster_games), render: (r) => fmtNum(perGame(r.line.gk_saves, r.roster_games)), align: 'right' },
                  { key: 'gcpg', label: 'Ø Gegent.', value: (r) => perGame(r.line.gk_conceded, r.roster_games), render: (r) => fmtNum(perGame(r.line.gk_conceded, r.roster_games)), align: 'right' },
                  { key: 'a', label: 'Assists', value: (r) => r.line.assists, align: 'right' },
                ]}
              />
            )}
            <p className="mt-2 text-xs text-slate-500">Sp. = Spiele im Kader (kein Einsatznachweis). Werte pro Spiel beziehen sich auf Kaderspiele; Quoten werden aus der Summe aller Versuche berechnet.</p>
          </Card>

          <Card title="Spiele der Auswahl" className="mt-4">
            <SortTable
              rows={team.perGame}
              rowKey={(r) => r.game.id}
              initialSort={{ key: 'd', dir: 'desc' }}
              onRowClick={(r) => nav(`/spiele/${r.game.id}`)}
              dense
              columns={[
                { key: 'd', label: 'Datum', value: (r) => r.game.kickoff, render: (r) => fmtDate(r.game.kickoff) },
                { key: 'o', label: 'Gegner', value: (r) => data.opponentName(r.game.opponent_id), render: (r) => <b>{data.opponentName(r.game.opponent_id)}</b> },
                { key: 'h', label: 'H/A', value: (r) => (r.game.home ? 'H' : 'A') },
                { key: 's', label: 'Ergebnis', value: (r) => r.own - r.opp, render: (r) => <span className="flex items-center gap-2"><ResultBadge r={r.result} /> {r.own}:{r.opp}</span> },
                { key: 'q', label: 'Wurfquote', value: (r) => r.d.shot_pct, render: (r) => fmtPctOf(r.d.goals_shot, r.d.shots, 0), align: 'right' },
                { key: 'p', label: 'TW-Quote', value: (r) => r.d.save_pct, render: (r) => fmtPctOf(r.line.gk_saves, r.d.gk_faced, 0), align: 'right' },
                { key: 'tf', label: 'TF', value: (r) => r.d.tech_faults, align: 'right' },
                { key: 'bv', label: 'BV', value: (r) => r.line.turnovers, align: 'right' },
                { key: 'sm', label: 'Strafmin', value: (r) => r.d.penalty_min, align: 'right' },
              ]}
            />
          </Card>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Vergleiche
// ---------------------------------------------------------------------------

interface Side {
  label: string;
  games: Game[];
  filter?: (e: GameEvent, g: Game) => boolean;
}

interface Agg {
  games: number;
  line: StatLine;
  own: number;
  opp: number;
  wins: number;
  draws: number;
  losses: number;
}

function aggregate(data: Data, side: Side, playerId: string): Agg {
  if (playerId) {
    const ps = computePlayerStats(side.games, data.idx, side.filter).get(playerId);
    return { games: ps?.roster_games ?? 0, line: ps?.line ?? sumLines([]), own: 0, opp: 0, wins: 0, draws: 0, losses: 0 };
  }
  const t = computeTeamStats(side.games, data.idx, side.filter);
  return { games: t.games, line: t.line, own: t.goals_for, opp: t.goals_against, wins: t.wins, draws: t.draws, losses: t.losses };
}

function ComparisonCard({
  data,
  games,
  kind,
  setKind,
  playerId,
  subjectLabel,
  seasonA,
  seasonB,
  setSeasonA,
  setSeasonB,
  filter,
}: {
  data: Data;
  games: Game[];
  kind: CompareKind;
  setKind: (k: CompareKind) => void;
  playerId: string;
  subjectLabel: string;
  seasonA: string;
  seasonB: string;
  setSeasonA: (s: string) => void;
  setSeasonB: (s: string) => void;
  filter: GameFilter;
}) {
  const c = useChartColors();
  let sides: Side[] = [];
  let note = '';
  const sorted = sortGames(games);
  if (kind === 'halves') {
    sides = [
      { label: '1. Halbzeit', games, filter: (e) => e.period === 1 },
      { label: '2. Halbzeit', games, filter: (e, g) => e.period === 2 || (g.periods === 1 && false) },
    ];
    note = 'Ergebnisse je Halbzeit; Werte pro Spiel beziehen sich auf die Halbzeit.';
  } else if (kind === 'venue') {
    sides = [
      { label: 'Heimspiele', games: games.filter((g) => g.home) },
      { label: 'Auswärtsspiele', games: games.filter((g) => !g.home) },
    ];
  } else if (kind === 'rounds') {
    const season = data.seasonById.get(filter.seasonId);
    let split = season?.split_date ?? '';
    if (!split && sorted.length) split = sorted[Math.ceil(sorted.length / 2)]?.kickoff.slice(0, 10) ?? '';
    sides = [
      { label: 'Hinrunde', games: games.filter((g) => g.kickoff.slice(0, 10) < split) },
      { label: 'Rückrunde', games: games.filter((g) => g.kickoff.slice(0, 10) >= split) },
    ];
    note = season?.split_date ? `Rückrunde ab ${fmtDate(season.split_date)} (Saisoneinstellung).` : 'Kein Rückrundenbeginn in der Saison hinterlegt – Aufteilung nach Spielanzahl.';
  } else if (kind === 'seasons') {
    const a = seasonA || data.season[0]?.id || '';
    const b = seasonB || data.season[1]?.id || '';
    sides = [
      { label: data.seasonById.get(a)?.name ?? '–', games: data.finishedGames.filter((g) => g.season_id === a) },
      { label: data.seasonById.get(b)?.name ?? '–', games: data.finishedGames.filter((g) => g.season_id === b) },
    ];
    note = 'Saisonvergleich ignoriert die übrigen Filter.';
  } else if (kind === 'last5') {
    sides = [
      { label: 'Letzte 5 Spiele', games: sorted.slice(-5) },
      { label: 'Durchschnitt Auswahl', games: sorted },
    ];
  } else if (kind === 'results') {
    const res = (g: Game) => resultOf(gameScore(g, data.idx.eventsByGame.get(g.id) ?? []));
    sides = [
      { label: 'Siege', games: games.filter((g) => res(g) === 'S') },
      { label: 'Niederlagen', games: games.filter((g) => res(g) === 'N') },
    ];
  }

  const aggs = sides.map((s) => aggregate(data, s, playerId));
  const metrics: { label: string; get: (a: Agg) => string; val: (a: Agg) => number | null; better?: 'up' | 'down' }[] = [
    { label: 'Spiele', get: (a) => String(a.games), val: (a) => a.games },
    ...(!playerId
      ? [
          { label: 'Bilanz (S-U-N)', get: (a: Agg) => `${a.wins}-${a.draws}-${a.losses}`, val: () => null },
          { label: 'Tore pro Spiel', get: (a: Agg) => fmtNum(perGame(a.own, a.games)), val: (a: Agg) => perGame(a.own, a.games), better: 'up' as const },
          { label: 'Gegentore pro Spiel', get: (a: Agg) => fmtNum(perGame(a.opp, a.games)), val: (a: Agg) => perGame(a.opp, a.games), better: 'down' as const },
        ]
      : [{ label: 'Tore pro Spiel', get: (a: Agg) => fmtNum(perGame(a.line.goals, a.games)), val: (a: Agg) => perGame(a.line.goals, a.games), better: 'up' as const }]),
    { label: 'Wurfquote', get: (a) => fmtPctOf(derive(a.line).goals_shot, derive(a.line).shots), val: (a) => derive(a.line).shot_pct, better: 'up' },
    { label: 'Feldwurfquote', get: (a) => fmtPctOf(derive(a.line).goals_field_shot, derive(a.line).shots_field), val: (a) => derive(a.line).field_pct, better: 'up' },
    { label: '7m-Quote', get: (a) => fmtPctOf(a.line.goals_7m, derive(a.line).shots_7m), val: (a) => derive(a.line).sevenm_pct, better: 'up' },
    { label: 'Paradequote', get: (a) => fmtPctOf(a.line.gk_saves, derive(a.line).gk_faced), val: (a) => derive(a.line).save_pct, better: 'up' },
    { label: 'Assists pro Spiel', get: (a) => fmtNum(perGame(a.line.assists, a.games)), val: (a) => perGame(a.line.assists, a.games), better: 'up' },
    { label: 'Techn. Fehler pro Spiel', get: (a) => fmtNum(perGame(derive(a.line).tech_faults, a.games)), val: (a) => perGame(derive(a.line).tech_faults, a.games), better: 'down' },
    { label: 'Ballverluste pro Spiel', get: (a) => fmtNum(perGame(a.line.turnovers, a.games)), val: (a) => perGame(a.line.turnovers, a.games), better: 'down' },
    { label: 'Ballgewinne pro Spiel', get: (a) => fmtNum(perGame(a.line.steals, a.games)), val: (a) => perGame(a.line.steals, a.games), better: 'up' },
    { label: 'Strafminuten pro Spiel', get: (a) => fmtNum(perGame(derive(a.line).penalty_min, a.games)), val: (a) => perGame(derive(a.line).penalty_min, a.games), better: 'down' },
  ];

  // Gegnervergleich: eine Zeile je Gegner
  const byOpponent = kind === 'opponents'
    ? data.opponent
        .map((o) => {
          const gs = games.filter((g) => g.opponent_id === o.id);
          return { o, a: aggregate(data, { label: o.name, games: gs }, playerId) };
        })
        .filter((x) => x.a.games > 0)
    : [];

  const chartData = kind !== 'opponents' && aggs.length === 2
    ? [
        { label: 'Wurfquote %', A: derive(aggs[0].line).shot_pct, B: derive(aggs[1].line).shot_pct },
        { label: 'Paradequote %', A: derive(aggs[0].line).save_pct, B: derive(aggs[1].line).save_pct },
        { label: '7m-Quote %', A: derive(aggs[0].line).sevenm_pct, B: derive(aggs[1].line).sevenm_pct },
      ].map((r) => ({ ...r, A: r.A === null ? null : Math.round(r.A * 10) / 10, B: r.B === null ? null : Math.round(r.B * 10) / 10 }))
    : [];

  return (
    <Card title={`Vergleich – ${subjectLabel}`} subtitle="Alle Werte dynamisch aus den gefilterten Spielen berechnet" className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'halves', label: '1. vs. 2. HZ' },
            { value: 'venue', label: 'Heim vs. Auswärts' },
            { value: 'opponents', label: 'Gegner' },
            { value: 'rounds', label: 'Hin- vs. Rückrunde' },
            { value: 'seasons', label: 'Saisons' },
            { value: 'last5', label: 'Letzte 5 vs. Schnitt' },
            { value: 'results', label: 'Siege vs. Niederlagen' },
          ]}
        />
        {kind === 'seasons' && (
          <div className="flex gap-2">
            <select className="input w-auto py-1.5" value={seasonA || data.season[0]?.id} onChange={(e) => setSeasonA(e.target.value)}>
              {data.season.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select className="input w-auto py-1.5" value={seasonB || data.season[1]?.id || ''} onChange={(e) => setSeasonB(e.target.value)}>
              <option value="">–</option>
              {data.season.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {kind === 'opponents' ? (
        byOpponent.length === 0 ? (
          <p className="text-sm text-slate-500">Keine Daten.</p>
        ) : (
          <SortTable
            rows={byOpponent}
            rowKey={(r) => r.o.id}
            initialSort={{ key: 'g', dir: 'desc' }}
            dense
            columns={[
              { key: 'n', label: 'Gegner', value: (r) => r.o.name, render: (r) => <b>{r.o.name}</b> },
              { key: 'g', label: 'Spiele', value: (r) => r.a.games, align: 'right' },
              ...(!playerId ? [{ key: 'b', label: 'S-U-N', value: (r: (typeof byOpponent)[0]) => r.a.wins - r.a.losses, render: (r: (typeof byOpponent)[0]) => `${r.a.wins}-${r.a.draws}-${r.a.losses}` }, { key: 't', label: 'Tore', value: (r: (typeof byOpponent)[0]) => r.a.own - r.a.opp, render: (r: (typeof byOpponent)[0]) => `${r.a.own}:${r.a.opp}`, align: 'right' as const }] : [{ key: 't', label: 'Tore', value: (r: (typeof byOpponent)[0]) => r.a.line.goals, align: 'right' as const }]),
              { key: 'q', label: 'Wurfquote', value: (r) => derive(r.a.line).shot_pct, render: (r) => fmtPctOf(derive(r.a.line).goals_shot, derive(r.a.line).shots, 0), align: 'right' },
              { key: 'p', label: 'Paradequote', value: (r) => derive(r.a.line).save_pct, render: (r) => fmtPctOf(r.a.line.gk_saves, derive(r.a.line).gk_faced, 0), align: 'right' },
              { key: 'tf', label: 'TF/Sp', value: (r) => perGame(derive(r.a.line).tech_faults, r.a.games), render: (r) => fmtNum(perGame(derive(r.a.line).tech_faults, r.a.games)), align: 'right' },
            ]}
          />
        )
      ) : (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 lg:col-span-3">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Kennzahl</th>
                  {sides.map((s) => (
                    <th key={s.label} className="text-right">
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.map((m) => {
                  const [a, b] = aggs.map((x) => m.val(x));
                  const winner = m.better && a !== null && b !== null && a !== b ? ((m.better === 'up' ? a > b : a < b) ? 0 : 1) : -1;
                  return (
                    <tr key={m.label}>
                      <td className="font-medium">{m.label}</td>
                      {aggs.map((x, i) => (
                        <td key={i} className={`text-right ${winner === i ? 'font-bold text-emerald-600 dark:text-emerald-400' : ''}`}>
                          {m.get(x)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {note && <p className="mt-2 text-xs text-slate-500">{note}</p>}
          </div>
          <div className="lg:col-span-2">
            <Chart
              data={chartData}
              height={220}
              series={[
                { key: 'A', label: sides[0]?.label ?? 'A', color: c.brand, type: 'bar', unit: '%' },
                { key: 'B', label: sides[1]?.label ?? 'B', color: c.brand2, type: 'bar', unit: '%' },
              ]}
            />
          </div>
        </div>
      )}
      <p className="mt-2 text-xs">
        <Link to="/vergleich" className="text-brand hover:underline">
          Zum direkten Spielervergleich →
        </Link>
      </p>
    </Card>
  );
}
