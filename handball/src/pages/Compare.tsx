import { useMemo, useState } from 'react';
import { X, Plus } from 'lucide-react';
import { useData, useSeason, gamesOfSeason, jerseyIn } from '../lib/data';
import { computePlayerStats, perGame, type PlayerStats } from '../../shared/stats';
import { fmtDate, fmtNum, fmtPctOf, playerName } from '../../shared/format';
import { POSITIONS } from '../../shared/types';
import { Card, Empty, PageHeader } from '../components/ui';
import { SeasonSelect } from '../components/SeasonSelect';
import { Chart, ChartCard, HBars, useChartColors } from '../components/charts';

const COLORS_KEY = ['brand', 'brand2', 'blue'] as const;

export function ComparePage() {
  const data = useData();
  const c = useChartColors();
  const { seasonId } = useSeason(data);
  const [ids, setIds] = useState<string[]>([]);
  const games = useMemo(() => gamesOfSeason(data.finishedGames, seasonId), [data, seasonId]);
  const stats = useMemo(() => computePlayerStats(games, data.idx), [games, data.idx]);
  const candidates = [...stats.keys()].map((id) => data.playerById.get(id)!).filter(Boolean).sort((a, b) => a.last_name.localeCompare(b.last_name));
  const chosen = ids.map((id) => ({ id, p: data.playerById.get(id), s: stats.get(id) })).filter((x) => x.p && x.s) as { id: string; p: NonNullable<ReturnType<typeof data.playerById.get>>; s: PlayerStats }[];
  const colors = COLORS_KEY.map((k) => c[k]);
  const mixed = new Set(chosen.map((x) => (x.p.position === 'TW' ? 'TW' : 'F'))).size > 1;
  const anyGk = chosen.some((x) => x.p.position === 'TW');
  const anyField = chosen.some((x) => x.p.position !== 'TW');

  const rows: { label: string; get: (s: PlayerStats) => string; num?: (s: PlayerStats) => number | null; show: boolean }[] = [
    { label: 'Kaderspiele', get: (s) => String(s.roster_games), show: true },
    { label: 'Tore', get: (s) => String(s.line.goals), show: anyField },
    { label: 'Tore pro Spiel', get: (s) => fmtNum(perGame(s.line.goals, s.roster_games), 2), num: (s) => perGame(s.line.goals, s.roster_games), show: anyField },
    { label: 'Wurfversuche', get: (s) => String(s.d.shots), show: anyField },
    { label: 'Wurfquote', get: (s) => fmtPctOf(s.d.goals_shot, s.d.shots), num: (s) => s.d.shot_pct, show: anyField },
    { label: 'Feldwurfquote', get: (s) => fmtPctOf(s.d.goals_field_shot, s.d.shots_field), num: (s) => s.d.field_pct, show: anyField },
    { label: '7m-Quote', get: (s) => fmtPctOf(s.line.goals_7m, s.d.shots_7m), num: (s) => s.d.sevenm_pct, show: anyField },
    { label: 'Tempogegenstoßquote', get: (s) => fmtPctOf(s.line.goals_fb, s.d.shots_fb), num: (s) => s.d.fb_pct, show: anyField },
    { label: 'Assists', get: (s) => String(s.line.assists), show: true },
    { label: 'Assists pro Spiel', get: (s) => fmtNum(perGame(s.line.assists, s.roster_games), 2), num: (s) => perGame(s.line.assists, s.roster_games), show: true },
    { label: 'Torbeteiligungen', get: (s) => String(s.d.goal_involvements), show: anyField },
    { label: 'Technische Fehler pro Spiel', get: (s) => fmtNum(perGame(s.d.tech_faults, s.roster_games), 2), show: true },
    { label: 'Ballverluste pro Spiel', get: (s) => fmtNum(perGame(s.line.turnovers, s.roster_games), 2), show: true },
    { label: 'Ballgewinne pro Spiel', get: (s) => fmtNum(perGame(s.line.steals, s.roster_games), 2), show: anyField },
    { label: 'Blocks', get: (s) => String(s.line.blocks), show: anyField },
    { label: 'Strafminuten pro Spiel', get: (s) => fmtNum(perGame(s.d.penalty_min, s.roster_games), 2), show: true },
    { label: 'Paraden', get: (s) => String(s.line.gk_saves), show: anyGk },
    { label: 'Paraden pro Spiel', get: (s) => fmtNum(perGame(s.line.gk_saves, s.roster_games), 2), show: anyGk },
    { label: 'Paradequote', get: (s) => fmtPctOf(s.line.gk_saves, s.d.gk_faced), num: (s) => s.d.save_pct, show: anyGk },
    { label: '7m-Paradequote', get: (s) => fmtPctOf(s.line.gk_saves_7m, s.d.gk_faced_7m), show: anyGk },
  ];

  const bars = anyField
    ? [
        { label: 'Tore', ...Object.fromEntries(chosen.map((x, i) => [`p${i}`, x.s.line.goals])) },
        { label: 'Assists', ...Object.fromEntries(chosen.map((x, i) => [`p${i}`, x.s.line.assists])) },
        { label: 'Ballverluste', ...Object.fromEntries(chosen.map((x, i) => [`p${i}`, x.s.line.turnovers])) },
        { label: 'Ballgewinne', ...Object.fromEntries(chosen.map((x, i) => [`p${i}`, x.s.line.steals])) },
        { label: 'Techn. Fehler', ...Object.fromEntries(chosen.map((x, i) => [`p${i}`, x.s.d.tech_faults])) },
      ]
    : [
        { label: 'Paraden', ...Object.fromEntries(chosen.map((x, i) => [`p${i}`, x.s.line.gk_saves])) },
        { label: 'Gegentore', ...Object.fromEntries(chosen.map((x, i) => [`p${i}`, x.s.line.gk_conceded])) },
      ];

  // Saisonverlauf: kumulierte Quote je Spiel (über alle Spiele der Auswahl)
  const trend = games
    .slice()
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
    .map((g) => ({ g, label: fmtDate(g.kickoff).slice(0, 6) }));
  const cum = chosen.map(() => ({ n: 0, d: 0 }));
  const trendData = trend.map(({ g, label }) => {
    const row: Record<string, unknown> = { label };
    chosen.forEach((x, i) => {
      const pg = x.s.perGame.find((p) => p.game.id === g.id);
      if (pg) {
        const gk = x.p.position === 'TW';
        cum[i].n += gk ? pg.line.gk_saves : pg.line.goals;
        cum[i].d += gk ? pg.d.gk_faced : pg.d.shots;
      }
      row[`p${i}`] = cum[i].d ? Math.round((cum[i].n / cum[i].d) * 1000) / 10 : null;
    });
    return row;
  });

  return (
    <>
      <PageHeader title="Spielervergleich" subtitle="Bis zu drei Spieler direkt vergleichen" actions={<SeasonSelect data={data} />} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          {chosen.map((x, i) => (
            <span key={x.id} className="chip gap-2 py-1.5 pl-1.5 pr-2 text-sm text-white" style={{ background: colors[i] }}>
              <span className="grid h-6 min-w-6 place-items-center rounded-full bg-white/25 px-1 text-xs font-extrabold">{jerseyIn(data, x.id, seasonId) ?? '–'}</span>
              {playerName(x.p)}
              <button onClick={() => setIds(ids.filter((v) => v !== x.id))} aria-label={`${playerName(x.p)} entfernen`}>
                <X className="h-4 w-4" />
              </button>
            </span>
          ))}
          {ids.length < 3 && (
            <label className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-slate-400" />
              <select className="input w-auto py-1.5" value="" onChange={(e) => e.target.value && setIds([...ids, e.target.value])} aria-label="Spieler hinzufügen">
                <option value="">Spieler hinzufügen…</option>
                {candidates
                  .filter((p) => !ids.includes(p.id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      #{jerseyIn(data, p.id, seasonId) ?? '–'} {playerName(p)} ({p.position})
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
        {mixed && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">Achtung: Torhüter und Feldspieler haben unterschiedliche Aufgaben – Kennzahlen sind nur eingeschränkt vergleichbar.</p>}
        {chosen.length > 1 && new Set(chosen.map((x) => x.p.position)).size > 1 && !mixed && (
          <p className="mt-2 text-xs text-slate-500">Unterschiedliche Positionen ({chosen.map((x) => POSITIONS.find((p) => p.key === x.p.position)?.label).join(', ')}): z. B. haben Außen meist höhere Wurfquoten, Rückraumspieler mehr Würfe.</p>
        )}
        <p className="mt-2 text-xs text-slate-500">Da keine Einsatzzeiten erfasst werden, gibt es keine Werte pro Minute. „Pro Spiel“ bezieht sich auf Spiele im Kader – das ist kein Nachweis eines Einsatzes.</p>
      </Card>

      {chosen.length === 0 ? (
        <Empty>Wähle Spieler für den Vergleich aus.</Empty>
      ) : (
        <>
          <Card title="Kennzahlen">
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Kennzahl</th>
                    {chosen.map((x, i) => (
                      <th key={x.id} className="text-right" style={{ color: colors[i] }}>
                        {playerName(x.p, true)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((r) => r.show)
                    .map((r) => {
                      const nums = r.num ? chosen.map((x) => r.num!(x.s)) : [];
                      const best = nums.length ? Math.max(...nums.filter((v): v is number => v !== null)) : null;
                      return (
                        <tr key={r.label}>
                          <td className="font-medium">{r.label}</td>
                          {chosen.map((x, i) => (
                            <td key={x.id} className={`text-right ${best !== null && nums[i] === best && chosen.length > 1 ? 'font-bold' : ''}`}>
                              {r.get(x.s)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <ChartCard title="Gesamtwerte">
              <HBars data={bars} series={chosen.map((x, i) => ({ key: `p${i}`, label: playerName(x.p, true), color: colors[i] }))} />
            </ChartCard>
            <ChartCard title={anyField && !anyGk ? 'Entwicklung der Wurfquote (kumuliert)' : 'Entwicklung der Quote (kumuliert)'} subtitle="Feldspieler: Wurfquote · Torhüter: Paradequote">
              <Chart data={trendData} series={chosen.map((x, i) => ({ key: `p${i}`, label: playerName(x.p, true), color: colors[i], yAxis: 'right' as const, unit: '%' }))} />
            </ChartCard>
          </div>
        </>
      )}
    </>
  );
}
