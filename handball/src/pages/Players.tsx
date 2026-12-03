import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Medal, Search } from 'lucide-react';
import { useData, useSeason, gamesOfSeason, jerseyIn } from '../lib/data';
import { useAuth, isCoach } from '../lib/auth';
import { computePlayerStats, derive, perGame, personalBests, positionAverage, sumLines, type PlayerStats, type StatLine, type Derived } from '../../shared/stats';
import { fmtDate, fmtNum, fmtPct, fmtPctOf, playerName } from '../../shared/format';
import { POSITIONS } from '../../shared/types';
import { Avatar, Card, Empty, Kpi, PageHeader, SortTable } from '../components/ui';
import { SeasonSelect } from '../components/SeasonSelect';
import { Chart, ChartCard, useChartColors } from '../components/charts';
import { exportCsv, exportXlsx, playerStatsTable } from '../lib/export';

export function PlayersPage() {
  const data = useData();
  const nav = useNavigate();
  const { seasonId } = useSeason(data);
  const [q, setQ] = useState('');
  const games = useMemo(() => gamesOfSeason(data.finishedGames, seasonId), [data, seasonId]);
  const stats = useMemo(() => computePlayerStats(games, data.idx), [games, data.idx]);
  const inSeason = new Set(data.season_player.filter((s) => s.season_id === seasonId).map((s) => s.player_id));
  const list = data.player
    .filter((p) => !p.deleted && (seasonId === 'all' || inSeason.has(p.id) || stats.has(p.id)))
    .filter((p) => !q || `${p.first_name} ${p.last_name} ${p.nickname ?? ''} ${jerseyIn(data, p.id, seasonId) ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (jerseyIn(data, a.id, seasonId) ?? 999) - (jerseyIn(data, b.id, seasonId) ?? 999));

  return (
    <>
      <PageHeader title="Spieler" subtitle="Individuelle Statistikprofile" actions={<SeasonSelect data={data} />} />
      <div className="relative mb-3 max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input className="input pl-9" placeholder="Name oder Nummer suchen" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.length === 0 ? (
        <Empty>Keine Spieler gefunden.</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const s = stats.get(p.id);
            const gk = p.position === 'TW';
            return (
              <button key={p.id} className="card flex items-center gap-3 p-3 text-left hover:border-brand" onClick={() => nav(`/spieler/${p.id}`)}>
                <Avatar photo={p.photo} name={playerName(p)} number={jerseyIn(data, p.id, seasonId)} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{playerName(p)}</div>
                  <div className="text-xs text-slate-500">
                    #{jerseyIn(data, p.id, seasonId) ?? '–'} · {POSITIONS.find((x) => x.key === p.position)?.label} · {s?.roster_games ?? 0} Spiele
                  </div>
                </div>
                <div className="text-right">
                  {gk ? (
                    <>
                      <div className="text-xl font-extrabold tabular-nums">{fmtPct(s?.d.save_pct ?? null, 0)}</div>
                      <div className="text-[10px] uppercase text-slate-500">Paraden {s?.line.gk_saves ?? 0}</div>
                    </>
                  ) : (
                    <>
                      <div className="text-xl font-extrabold tabular-nums">{s?.line.goals ?? 0}</div>
                      <div className="text-[10px] uppercase text-slate-500">Tore · {fmtPct(s?.d.shot_pct ?? null, 0)}</div>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

interface MetricDef {
  label: string;
  kind: 'pg' | 'pct';
  get: (l: StatLine, d: Derived) => number | null;
  num?: (l: StatLine, d: Derived) => number;
  den?: (l: StatLine, d: Derived) => number;
  higherIsBetter?: boolean;
}

const FIELD_METRICS: MetricDef[] = [
  { label: 'Tore pro Spiel', kind: 'pg', get: (l) => l.goals, higherIsBetter: true },
  { label: 'Wurfquote', kind: 'pct', get: (_l, d) => d.shot_pct, num: (_l, d) => d.goals_shot, den: (_l, d) => d.shots, higherIsBetter: true },
  { label: 'Feldwurfquote', kind: 'pct', get: (_l, d) => d.field_pct, num: (_l, d) => d.goals_field_shot, den: (_l, d) => d.shots_field, higherIsBetter: true },
  { label: '7m-Quote', kind: 'pct', get: (_l, d) => d.sevenm_pct, num: (l) => l.goals_7m, den: (_l, d) => d.shots_7m, higherIsBetter: true },
  { label: 'Assists pro Spiel', kind: 'pg', get: (l) => l.assists, higherIsBetter: true },
  { label: 'Torbeteiligungen pro Spiel', kind: 'pg', get: (_l, d) => d.goal_involvements, higherIsBetter: true },
  { label: 'Techn. Fehler pro Spiel', kind: 'pg', get: (_l, d) => d.tech_faults, higherIsBetter: false },
  { label: 'Ballverluste pro Spiel', kind: 'pg', get: (l) => l.turnovers, higherIsBetter: false },
  { label: 'Ballgewinne pro Spiel', kind: 'pg', get: (l) => l.steals, higherIsBetter: true },
  { label: 'Blocks pro Spiel', kind: 'pg', get: (l) => l.blocks, higherIsBetter: true },
  { label: 'Strafminuten pro Spiel', kind: 'pg', get: (_l, d) => d.penalty_min, higherIsBetter: false },
];
const GK_METRICS: MetricDef[] = [
  { label: 'Paradequote', kind: 'pct', get: (_l, d) => d.save_pct, num: (l) => l.gk_saves, den: (_l, d) => d.gk_faced, higherIsBetter: true },
  { label: '7m-Paradequote', kind: 'pct', get: (_l, d) => d.save_pct_7m, num: (l) => l.gk_saves_7m, den: (_l, d) => d.gk_faced_7m, higherIsBetter: true },
  { label: 'TG-Paradequote', kind: 'pct', get: (_l, d) => d.save_pct_fb, num: (l) => l.gk_saves_fb, den: (_l, d) => d.gk_faced_fb, higherIsBetter: true },
  { label: 'Paraden pro Spiel', kind: 'pg', get: (l) => l.gk_saves, higherIsBetter: true },
  { label: 'Zugeordnete Gegentore pro Spiel', kind: 'pg', get: (l) => l.gk_conceded, higherIsBetter: false },
  { label: 'Assists pro Spiel', kind: 'pg', get: (l) => l.assists, higherIsBetter: true },
  { label: 'Strafminuten pro Spiel', kind: 'pg', get: (_l, d) => d.penalty_min, higherIsBetter: false },
];

function metricCell(m: MetricDef, line: StatLine, games: number): { text: string; value: number | null } {
  const d = derive(line);
  if (m.kind === 'pct') return { text: fmtPctOf(m.num!(line, d), m.den!(line, d)), value: m.get(line, d) };
  const v = perGame(m.get(line, d) ?? 0, games);
  return { text: fmtNum(v, 2), value: v };
}

export function PlayerProfilePage() {
  const { id = '' } = useParams();
  const data = useData();
  const auth = useAuth();
  const coach = isCoach(auth.role);
  const c = useChartColors();
  const { seasonId, season } = useSeason(data);
  const player = data.playerById.get(id);

  const games = useMemo(() => gamesOfSeason(data.finishedGames, seasonId), [data, seasonId]);
  const all = useMemo(() => computePlayerStats(games, data.idx), [games, data.idx]);
  const allTime = useMemo(() => computePlayerStats(data.finishedGames, data.idx).get(id), [data, id]);

  if (!data.loaded) return null;
  if (!player) return <Empty>Spieler nicht gefunden.</Empty>;

  const gk = player.position === 'TW';
  const s: PlayerStats = all.get(id) ?? { player_id: id, roster_games: 0, line: sumLines([]), d: derive(sumLines([])), perGame: [] };
  const l = s.line;
  const d = s.d;
  const n = s.roster_games;
  const last5 = s.perGame.slice(-5);
  const last5Line = sumLines(last5.map((x) => x.line));
  const posAvg = positionAverage(all, data.player, player.position);
  // Positionsdurchschnitt ohne den Spieler selbst
  const others = new Map([...all].filter(([pid]) => pid !== id));
  const posOthers = positionAverage(others, data.player, player.position);
  const bests = personalBests(allTime ?? s);
  const metrics = gk ? GK_METRICS : FIELD_METRICS;

  // Kumulierte Saisonquote für den Verlauf
  let cg = 0, cs = 0, csv = 0, cf = 0;
  const chart = s.perGame.map((pg) => {
    cg += pg.line.goals;
    cs += pg.d.shots;
    csv += pg.line.gk_saves;
    cf += pg.d.gk_faced;
    return {
      label: `${fmtDate(pg.game.kickoff).slice(0, 6)} ${data.opponentName(pg.game.opponent_id).split(' ').slice(-1)[0]}`,
      tore: pg.line.goals,
      assists: pg.line.assists,
      quote: pg.d.shot_pct === null ? null : Math.round(pg.d.shot_pct),
      quoteKum: cs ? Math.round((cg / cs) * 1000) / 10 : null,
      tf: pg.d.tech_faults,
      bv: pg.line.turnovers,
      bg: pg.line.steals,
      zwei: pg.line.two_min,
      gelb: pg.line.yellow,
      parade: pg.d.save_pct === null ? null : Math.round(pg.d.save_pct),
      paradeKum: cf ? Math.round((csv / cf) * 1000) / 10 : null,
      paraden: pg.line.gk_saves,
    };
  });

  // Statistik je Saison (Gesamtübersicht)
  const perSeason = data.season
    .map((se) => ({ se, st: computePlayerStats(gamesOfSeason(data.finishedGames, se.id), data.idx).get(id) }))
    .filter((x) => x.st);

  const fileBase = `Spieler_${playerName(player)}_${season?.name ?? 'alle'}`;

  return (
    <>
      <div className="card mb-4 flex flex-wrap items-center gap-4 p-4">
        <Avatar photo={player.photo} name={playerName(player)} number={jerseyIn(data, id, seasonId)} size={88} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold sm:text-3xl">{playerName(player)}</h1>
          <div className="mt-1 flex flex-wrap gap-2 text-sm text-slate-500">
            <span className="chip bg-brand/10 text-brand">#{jerseyIn(data, id, seasonId) ?? '–'}</span>
            <span className="chip bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">{POSITIONS.find((x) => x.key === player.position)?.label}</span>
            {player.nickname && <span>„{player.nickname}“</span>}
            {!player.active && <span className="chip bg-slate-200 text-slate-600 dark:bg-slate-800">inaktiv</span>}
            <span>
              Saisons:{' '}
              {data.season
                .filter((se) => data.season_player.some((sp) => sp.season_id === se.id && sp.player_id === id))
                .map((se) => se.name)
                .join(', ') || '–'}
            </span>
          </div>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <SeasonSelect data={data} />
          {coach && (
            <Link className="btn-secondary" to={`/mannschaft/spieler/${id}`}>
              <Pencil className="h-4 w-4" /> Bearbeiten
            </Link>
          )}
          <button className="btn-secondary" onClick={() => void exportXlsx(fileBase, [playerStatsTable(data, [s], 'Gesamt'), gameLogTable()])}>
            Excel
          </button>
          <button className="btn-secondary" onClick={() => exportCsv(fileBase, [playerStatsTable(data, [s], 'Gesamt'), gameLogTable()])}>
            CSV
          </button>
        </div>
      </div>

      {n === 0 ? (
        <Empty>Keine abgeschlossenen Spiele in dieser Auswahl.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi label="Kaderspiele" value={n} sub="kein Einsatznachweis" />
            {gk ? (
              <>
                <Kpi label="Paraden" value={l.gk_saves} sub={`Ø ${fmtNum(perGame(l.gk_saves, n))} pro Spiel`} />
                <Kpi label="Gegentore" value={l.gk_conceded} sub={`Ø ${fmtNum(perGame(l.gk_conceded, n))} pro Spiel (zugeordnet)`} />
                <Kpi label="Paradequote" value={fmtPct(d.save_pct)} sub={`${l.gk_saves}/${d.gk_faced} Würfe aufs Tor`} />
                <Kpi label="7m-Paradequote" value={fmtPct(d.save_pct_7m)} sub={`${l.gk_saves_7m}/${d.gk_faced_7m}`} />
                <Kpi label="TG-Paradequote" value={fmtPct(d.save_pct_fb)} sub={`${l.gk_saves_fb}/${d.gk_faced_fb}`} />
              </>
            ) : (
              <>
                <Kpi label="Tore" value={l.goals} sub={`Ø ${fmtNum(perGame(l.goals, n))} pro Spiel`} />
                <Kpi label="Wurfquote" value={fmtPct(d.shot_pct)} sub={`${d.goals_shot}/${d.shots} Würfe`} />
                <Kpi label="Feldwurfquote" value={fmtPct(d.field_pct)} sub={`${d.goals_field_shot}/${d.shots_field}`} />
                <Kpi label="7m-Quote" value={fmtPct(d.sevenm_pct)} sub={`${l.goals_7m}/${d.shots_7m}`} />
                <Kpi label="TG-Quote" value={fmtPct(d.fb_pct)} sub={`${l.goals_fb}/${d.shots_fb}`} />
                <Kpi label="Assists" value={l.assists} sub={`Ø ${fmtNum(perGame(l.assists, n))} pro Spiel`} />
                <Kpi label="Torbeteiligungen" value={d.goal_involvements} sub={`Ø ${fmtNum(perGame(d.goal_involvements, n))}`} />
                <Kpi label="Techn. Fehler" value={d.tech_faults} sub={`Ø ${fmtNum(perGame(d.tech_faults, n))} pro Spiel`} />
                <Kpi label="Ballverluste" value={l.turnovers} sub={`Ø ${fmtNum(perGame(l.turnovers, n))} pro Spiel`} />
                <Kpi label="Ballgewinne" value={l.steals} sub={`Ø ${fmtNum(perGame(l.steals, n))} · ${l.blocks} Blocks`} />
              </>
            )}
            <Kpi label="Strafminuten" value={d.penalty_min} sub={`Ø ${fmtNum(perGame(d.penalty_min, n))} · ${l.yellow} Gelb · ${l.red} Rot · ${l.blue} Blau`} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card title="Vergleich" subtitle="Saison vs. letzte 5 Spiele vs. Positionsdurchschnitt (andere Spieler derselben Position)" className="lg:col-span-2">
              <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Kennzahl</th>
                      <th className="text-right">Auswahl ({n} Sp.)</th>
                      <th className="text-right">Letzte 5 ({last5.length} Sp.)</th>
                      <th className="text-right">Position {player.position} ({posOthers.players} Sp.)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.map((m) => {
                      const a = metricCell(m, l, n);
                      const b = metricCell(m, last5Line, last5.length);
                      const p = metricCell(m, posOthers.line, posOthers.roster_games);
                      const trend = a.value !== null && b.value !== null && Math.abs(b.value - a.value) > (m.kind === 'pct' ? 3 : 0.3) ? (b.value > a.value) === !!m.higherIsBetter : null;
                      return (
                        <tr key={m.label}>
                          <td className="font-medium">{m.label}</td>
                          <td className="text-right font-semibold">{a.text}</td>
                          <td className={`text-right ${trend === true ? 'text-emerald-600' : trend === false ? 'text-red-600' : ''}`}>{b.text}</td>
                          <td className="text-right text-slate-500">{p.text}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-500">Grün/Rot: Abweichung der letzten 5 Spiele vom Saisondurchschnitt (Verbesserung/Verschlechterung). Quoten aus Summen, Werte pro Kaderspiel. Positionsdurchschnitt gesamt inkl. Spieler: {fmtPct(gk ? posAvg.d.save_pct : posAvg.d.shot_pct)}.</p>
            </Card>
            <Card
              title={
                <span className="flex items-center gap-2">
                  <Medal className="h-4 w-4 text-brand2" /> Persönliche Bestleistungen
                </span>
              }
              subtitle="Über alle Saisons"
            >
              <ul className="space-y-2 text-sm">
                {(gk
                  ? [
                      ['Meiste Paraden', bests.saves.value, bests.saves.game],
                      ['Beste Paradequote (≥ 10 Würfe)', bests.save_pct.value === null ? '–' : `${fmtPct(bests.save_pct.value)} (${bests.save_pct.faced})`, bests.save_pct.game],
                      ['Meiste Assists', bests.assists.value, bests.assists.game],
                    ]
                  : [
                      ['Meiste Tore', bests.goals.value, bests.goals.game],
                      ['Meiste Assists', bests.assists.value, bests.assists.game],
                      ['Meiste Torbeteiligungen', bests.involvements.value, bests.involvements.game],
                      ['Beste Wurfquote (≥ 5 Würfe)', bests.shot_pct.value === null ? '–' : `${fmtPct(bests.shot_pct.value)} (${bests.shot_pct.shots} W.)`, bests.shot_pct.game],
                      ['Meiste Ballgewinne', bests.steals.value, bests.steals.game],
                    ]
                ).map(([label, v, g]) => (
                  <li key={label as string} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span>
                      {label as string}
                      {g ? <span className="block text-xs text-slate-500">{`${fmtDate((g as { kickoff: string }).kickoff)} vs. ${data.opponentName((g as { opponent_id: string }).opponent_id)}`}</span> : null}
                    </span>
                    <span className="text-lg font-extrabold tabular-nums">{String(v || '–')}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {gk ? (
              <>
                <ChartCard title="Entwicklung der Torhüterquote" subtitle="Je Spiel und kumuliert">
                  <Chart
                    data={chart}
                    series={[
                      { key: 'parade', label: 'Paradequote im Spiel', color: c.teal, yAxis: 'right', unit: '%' },
                      { key: 'paradeKum', label: 'Kumuliert', color: c.brand, yAxis: 'right', unit: '%', dashed: true },
                    ]}
                  />
                </ChartCard>
                <ChartCard title="Paraden pro Spiel">
                  <Chart data={chart} series={[{ key: 'paraden', label: 'Paraden', color: c.teal, type: 'bar' }]} />
                </ChartCard>
              </>
            ) : (
              <>
                <ChartCard title="Tore und Assists pro Spiel">
                  <Chart
                    data={chart}
                    series={[
                      { key: 'tore', label: 'Tore', color: c.good, type: 'bar' },
                      { key: 'assists', label: 'Assists', color: c.blue, type: 'bar' },
                    ]}
                  />
                </ChartCard>
                <ChartCard title="Entwicklung der Wurfquote" subtitle="Je Spiel und kumuliert über die Auswahl">
                  <Chart
                    data={chart}
                    series={[
                      { key: 'quote', label: 'Wurfquote im Spiel', color: c.brand, yAxis: 'right', unit: '%' },
                      { key: 'quoteKum', label: 'Kumuliert', color: c.neutral, yAxis: 'right', unit: '%', dashed: true },
                    ]}
                  />
                </ChartCard>
                <ChartCard title="Ballverluste und Ballgewinne">
                  <Chart
                    data={chart}
                    series={[
                      { key: 'bv', label: 'Ballverluste', color: c.bad, type: 'bar' },
                      { key: 'bg', label: 'Ballgewinne', color: c.teal, type: 'bar' },
                      { key: 'tf', label: 'davon techn. Fehler', color: c.orange },
                    ]}
                  />
                </ChartCard>
              </>
            )}
            <ChartCard title="Disziplinarstatistik">
              <Chart
                data={chart}
                stacked
                series={[
                  { key: 'zwei', label: '2-Minuten', color: c.orange, type: 'bar' },
                  { key: 'gelb', label: 'Gelbe Karten', color: '#eab308', type: 'bar' },
                ]}
              />
            </ChartCard>
          </div>

          <Card title="Einzelspielstatistiken" className="mt-4">
            <SortTable
              rows={s.perGame}
              rowKey={(r) => r.game.id}
              initialSort={{ key: 'date', dir: 'desc' }}
              dense
              columns={[
                { key: 'date', label: 'Datum', value: (r) => r.game.kickoff, render: (r) => <Link className="font-semibold text-brand" to={`/spiele/${r.game.id}`}>{fmtDate(r.game.kickoff)}</Link> },
                { key: 'opp', label: 'Gegner', value: (r) => data.opponentName(r.game.opponent_id) },
                ...(gk
                  ? [
                      { key: 'sv', label: 'Paraden', value: (r: PlayerStats['perGame'][0]) => r.line.gk_saves, align: 'right' as const },
                      { key: 'gc', label: 'Gegentore', value: (r: PlayerStats['perGame'][0]) => r.line.gk_conceded, align: 'right' as const },
                      { key: 'sp', label: 'Quote', value: (r: PlayerStats['perGame'][0]) => r.d.save_pct, render: (r: PlayerStats['perGame'][0]) => fmtPctOf(r.line.gk_saves, r.d.gk_faced), align: 'right' as const },
                    ]
                  : [
                      { key: 'g', label: 'Tore', value: (r: PlayerStats['perGame'][0]) => r.line.goals, align: 'right' as const },
                      { key: 'p', label: 'Quote', value: (r: PlayerStats['perGame'][0]) => r.d.shot_pct, render: (r: PlayerStats['perGame'][0]) => fmtPctOf(r.d.goals_shot, r.d.shots, 0), align: 'right' as const },
                      { key: '7', label: '7m', value: (r: PlayerStats['perGame'][0]) => r.line.goals_7m, render: (r: PlayerStats['perGame'][0]) => `${r.line.goals_7m}/${r.d.shots_7m}`, align: 'right' as const },
                    ]),
                { key: 'a', label: 'Assists', value: (r) => r.line.assists, align: 'right' },
                { key: 'tf', label: 'TF', value: (r) => r.d.tech_faults, align: 'right' },
                { key: 'bv', label: 'BV', title: 'Ballverluste', value: (r) => r.line.turnovers, align: 'right' },
                { key: 'bg', label: 'BG', title: 'Ballgewinne', value: (r) => r.line.steals, align: 'right' },
                { key: '2m', label: "2'", value: (r) => r.line.two_min, align: 'right' },
                { key: 'k', label: 'Kader', value: (r) => (r.inRoster ? 1 : 0), render: (r) => (r.inRoster ? '✓' : 'nachträgl.') },
              ]}
            />
          </Card>

          {perSeason.length > 1 && (
            <Card title="Gesamtstatistik nach Saisons" className="mt-4">
              <SortTable
                rows={perSeason}
                rowKey={(r) => r.se.id}
                initialSort={{ key: 's', dir: 'desc' }}
                dense
                columns={[
                  { key: 's', label: 'Saison', value: (r) => r.se.start_date, render: (r) => r.se.name },
                  { key: 'n', label: 'Spiele', value: (r) => r.st!.roster_games, align: 'right' },
                  ...(gk
                    ? [
                        { key: 'sv', label: 'Paraden', value: (r: (typeof perSeason)[0]) => r.st!.line.gk_saves, align: 'right' as const },
                        { key: 'q', label: 'Paradequote', value: (r: (typeof perSeason)[0]) => r.st!.d.save_pct, render: (r: (typeof perSeason)[0]) => fmtPctOf(r.st!.line.gk_saves, r.st!.d.gk_faced), align: 'right' as const },
                      ]
                    : [
                        { key: 'g', label: 'Tore', value: (r: (typeof perSeason)[0]) => r.st!.line.goals, align: 'right' as const },
                        { key: 'q', label: 'Wurfquote', value: (r: (typeof perSeason)[0]) => r.st!.d.shot_pct, render: (r: (typeof perSeason)[0]) => fmtPctOf(r.st!.d.goals_shot, r.st!.d.shots), align: 'right' as const },
                        { key: 'a', label: 'Assists', value: (r: (typeof perSeason)[0]) => r.st!.line.assists, align: 'right' as const },
                      ]),
                ]}
              />
            </Card>
          )}
        </>
      )}
    </>
  );

  function gameLogTable() {
    const t = playerStatsTable(
      data,
      s.perGame.map((pg) => ({ player_id: id, roster_games: 1, line: pg.line, d: pg.d, perGame: [] })),
      'Einzelspiele',
    );
    t.head = ['Datum', 'Gegner', ...t.head.slice(3)];
    t.body = t.body.map((row, i) => [fmtDate(s.perGame[i].game.kickoff), data.opponentName(s.perGame[i].game.opponent_id), ...row.slice(3)]);
    return t;
  }
}
