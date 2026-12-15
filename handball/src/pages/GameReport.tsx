import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Play, Printer, FileDown, FileSpreadsheet, FileText, Eye, EyeOff, Sparkles } from 'lucide-react';
import { useData, gamesOfSeason } from '../lib/data';
import { useAuth, isCoach } from '../lib/auth';
import { save } from '../lib/sync';
import { buildGameReport } from '../../shared/report';
import { computeTeamStats, perGame, resultOf } from '../../shared/stats';
import { actionForEvent } from '../../shared/actions';
import { fmtDate, fmtPct, fmtTime, playerName, fmtPctOf } from '../../shared/format';
import { COMPETITIONS } from '../../shared/types';
import { Card, Empty, Kpi, PageHeader, ResultBadge, SortTable, toast, cx, Icon } from '../components/ui';
import { Chart, ChartCard, useChartColors } from '../components/charts';
import { exportCsv, exportPdf, exportXlsx, gameReportTables, gameTitle, rawEventTable } from '../lib/export';

type Tab = 'overview' | 'players' | 'phases' | 'log';
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Überblick' },
  { key: 'players', label: 'Spieler' },
  { key: 'phases', label: 'Abschnitte' },
  { key: 'log', label: 'Protokoll' },
];

export function GameReportPage() {
  const { id } = useParams();
  const data = useData();
  const auth = useAuth();
  const nav = useNavigate();
  const coach = isCoach(auth.role);
  const c = useChartColors();
  const [tab, setTab] = useState<Tab>('overview');
  // Nicht gewählte Reiter ausblenden – beim Drucken erscheint der ganze Bericht
  const pane = (t: Tab) => (tab === t ? '' : 'hidden print:block');
  const game = data.game.find((g) => g.id === id);

  const report = useMemo(() => {
    if (!game) return null;
    // Saisonvergleich für die Zusammenfassung (Durchschnitt Ballverluste der übrigen Spiele)
    const others = gamesOfSeason(data.finishedGames, game.season_id).filter((g) => g.id !== game.id);
    const ts = computeTeamStats(others, data.idx);
    return buildGameReport(game, data.idx.eventsByGame.get(game.id) ?? [], data.idx.rosterByGame.get(game.id) ?? [], data.player, { seasonAvgTurnovers: perGame(ts.line.turnovers, ts.games) });
  }, [game, data]);

  if (!data.loaded) return null;
  if (!game || !report) return <Empty>Spiel nicht gefunden oder nicht freigegeben.</Empty>;

  const title = gameTitle(data, game);
  const r = report;
  const res = resultOf(r.score);
  const progression = [{ t: 0, label: '0:00', eigene: 0, gegner: 0, diff: 0 }, ...r.progression.map((p) => ({ t: p.time_s, label: fmtTime(p.time_s), eigene: p.own, gegner: p.opp, diff: p.own - p.opp }))];
  const segChart = r.segments.map((s) => ({ label: s.label, tore: s.goals, gegentore: s.conceded, quote: s.d.shot_pct === null ? null : Math.round(s.d.shot_pct) }));
  const field = r.playerRows.filter((p) => p.d.gk_faced === 0 || p.d.shots > 0 || p.position !== 'TW');
  const gks = r.playerRows.filter((p) => p.d.gk_faced > 0 || p.position === 'TW');
  const fileBase = `Spielbericht_${game.kickoff.slice(0, 10)}_${data.opponentName(game.opponent_id)}`;
  const tables = () => gameReportTables(data, game, r);

  return (
    <>
      <PageHeader
        title={title}
        subtitle={`${fmtDate(game.kickoff, true)} · ${COMPETITIONS.find((x) => x.key === game.competition)?.label} · ${game.home ? 'Heimspiel' : 'Auswärtsspiel'}${game.venue ? ` · ${game.venue}` : ''}`}
        actions={
          <>
            {coach && game.status !== 'finished' && (
              <button className="btn-primary" onClick={() => nav(`/live/${game.id}`)}>
                <Play className="h-4 w-4" /> Live-Erfassung
              </button>
            )}
            {coach && game.status === 'finished' && (
              <button className="btn-secondary" onClick={() => nav(`/live/${game.id}`)} title="Aktionen korrigieren / nachtragen">
                <Pencil className="h-4 w-4" /> Aktionen korrigieren
              </button>
            )}
            {coach && (
              <Link className="btn-secondary" to={`/spiele/${game.id}/bearbeiten`}>
                <Pencil className="h-4 w-4" /> Spieldaten
              </Link>
            )}
            {coach && game.status === 'finished' && (
              <button
                className={cx('btn', game.released ? 'bg-emerald-600 text-white' : 'btn-secondary')}
                onClick={async () => {
                  await save('game', { ...game, released: game.released ? 0 : 1 });
                  toast(game.released ? 'Freigabe entfernt' : 'Für Spieler freigegeben');
                }}
              >
                {game.released ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />} {game.released ? 'Freigegeben' : 'Freigeben'}
              </button>
            )}
          </>
        }
      />

      {game.status !== 'finished' && (
        <div className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
          {game.status === 'live' ? 'Dieses Spiel läuft noch. Der Bericht zeigt den aktuellen Zwischenstand.' : 'Dieses Spiel ist geplant. Kader und Daten können über „Spieldaten“ bearbeitet werden.'}
        </div>
      )}

      {/* Ergebnis */}
      <div className="card mb-4 flex flex-wrap items-center justify-center gap-6 p-5 text-center">
        <div className="min-w-0 flex-1 text-right text-lg font-bold sm:text-xl">{game.home ? data.team[0]?.name : data.opponentName(game.opponent_id)}</div>
        <div>
          <div className="font-display text-6xl font-bold tabular-nums sm:text-7xl">{game.home ? `${r.score.own}:${r.score.opp}` : `${r.score.opp}:${r.score.own}`}</div>
          {r.halftime && <div className="text-sm text-slate-500">Halbzeit {game.home ? `${r.halftime.own}:${r.halftime.opp}` : `${r.halftime.opp}:${r.halftime.own}`}</div>}
          {game.status === 'finished' && (
            <div className="mt-1 flex justify-center">
              <ResultBadge r={res} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 text-left text-lg font-bold sm:text-xl">{game.home ? data.opponentName(game.opponent_id) : data.team[0]?.name}</div>
      </div>

      <div className="no-print mb-4 flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Drucken
        </button>
        <button className="btn-secondary" onClick={() => void exportPdf(fileBase, title, `${fmtDate(game.kickoff, true)} · Endstand ${r.score.own}:${r.score.opp}`, tables(), [{ title: 'Zusammenfassung', lines: r.summary }, ...(game.notes && (coach || game.notes_public) ? [{ title: 'Notizen des Trainers', lines: [game.notes] }] : [])])}>
          <FileText className="h-4 w-4" /> PDF
        </button>
        <button className="btn-secondary" onClick={() => void exportXlsx(fileBase, [...tables(), rawEventTable(data, data.idx.eventsByGame.get(game.id) ?? [], [game])])}>
          <FileSpreadsheet className="h-4 w-4" /> Excel
        </button>
        <button className="btn-secondary" onClick={() => exportCsv(fileBase, tables())}>
          <FileDown className="h-4 w-4" /> CSV
        </button>
        <button className="btn-secondary" onClick={() => exportCsv(`${fileBase}_Rohdaten`, [rawEventTable(data, data.idx.eventsByGame.get(game.id) ?? [], [game])])}>
          <FileDown className="h-4 w-4" /> Rohdaten (CSV)
        </button>
      </div>

      <div className="no-print sticky top-14 z-10 -mx-3 mb-4 overflow-x-auto bg-slate-50/95 px-3 py-2 backdrop-blur dark:bg-slate-950/95 sm:-mx-5 sm:px-5" role="tablist" aria-label="Bereiche des Spielberichts">
        <div className="inline-flex gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cx('whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition', tab === t.key ? 'bg-white text-slate-900 shadow dark:bg-slate-900 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white')}
            >
              {t.label}
              {t.key === 'log' && <span className="ml-1 text-xs text-slate-400">{(data.idx.eventsByGame.get(game.id) ?? []).length}</span>}
            </button>
          ))}
        </div>
      </div>

      <div className={cx('grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6', pane('overview'))}>
        <Kpi label="Wurfquote" value={fmtPct(r.d.shot_pct)} sub={`${r.d.goals_shot}/${r.d.shots} Würfe`} />
        <Kpi label="7m-Quote" value={fmtPct(r.d.sevenm_pct)} sub={`${r.line.goals_7m}/${r.d.shots_7m}`} />
        <Kpi label="Torhüterquote" value={fmtPct(r.d.save_pct)} sub={`${r.line.gk_saves}/${r.d.gk_faced} Würfe aufs Tor`} />
        <Kpi label="Techn. Fehler" value={r.d.tech_faults} sub={`${r.line.turnovers} Ballverluste gesamt`} />
        <Kpi label="Ballgewinne" value={r.line.steals} sub={`${r.line.blocks} Blocks`} />
        <Kpi label="Strafzeiten" value={`${r.line.two_min}× 2'`} sub={`${r.d.penalty_min} Min. · ${r.line.yellow} Gelb · ${r.line.red} Rot`} />
        <Kpi label="Größte Führung" value={r.biggestLead ? `+${r.biggestLead.diff}` : '–'} sub={r.biggestLead ? fmtTime(r.biggestLead.time_s) : undefined} />
        <Kpi label="Größter Rückstand" value={r.biggestDeficit ? `−${r.biggestDeficit.diff}` : '–'} sub={r.biggestDeficit ? fmtTime(r.biggestDeficit.time_s) : undefined} />
        <Kpi label="Längste Torserie" value={r.longestRunOwn?.count ?? '–'} sub={r.longestRunOpp ? `Gegner: ${r.longestRunOpp.count}` : undefined} />
        <Kpi label="Letzte 5 Minuten" value={`${r.last5.own}:${r.last5.opp}`} sub="Tore : Gegentore" />
        <Kpi label="Feldwurfquote" value={fmtPct(r.d.field_pct)} sub={`${r.d.goals_field_shot}/${r.d.shots_field}`} />
        <Kpi label="Tempogegenstöße" value={fmtPct(r.d.fb_pct)} sub={`${r.line.goals_fb}/${r.d.shots_fb}`} />
      </div>

      <div className={cx('mt-4 grid gap-4 lg:grid-cols-5', pane('overview'))}>
        <Card
          title={
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand" /> Automatische Spielzusammenfassung
            </span>
          }
          subtitle="Regelbasiert aus den erfassten Aktionen berechnet"
          className="lg:col-span-2"
        >
          <ul className="space-y-2 text-sm">
            {r.summary.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                {s}
              </li>
            ))}
          </ul>
          {game.notes && (coach || game.notes_public) ? (
            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <div className="label">Notizen des Trainers {coach && !game.notes_public && '(intern)'}</div>
              <p className="whitespace-pre-wrap">{game.notes}</p>
            </div>
          ) : null}
        </Card>
        <ChartCard title="Spielverlauf" subtitle="Torentwicklung über die Spielzeit" className="lg:col-span-3">
          <Chart
            data={progression}
            height={280}
            series={[
              { key: 'eigene', label: data.team[0]?.short_name || 'Eigene Tore', color: c.brand },
              { key: 'gegner', label: data.opponentName(game.opponent_id), color: c.bad },
              { key: 'diff', label: 'Tordifferenz', color: c.neutral, type: 'bar' },
            ]}
            refLine={0}
          />
        </ChartCard>
      </div>

      <div className={cx('grid gap-4 lg:grid-cols-2 print:mt-4', pane('phases'))}>
        <Card title="Spielabschnitte" subtitle="Tore, Gegentore und Quoten je Abschnitt">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Minuten</th>
                  <th className="text-right">Tore</th>
                  <th className="text-right">Gegent.</th>
                  <th className="text-right">Wurfquote</th>
                  <th className="text-right">TF</th>
                  <th className="text-right">Ballverl.</th>
                  <th className="text-right">Paraden</th>
                  <th className="text-right">2 Min</th>
                </tr>
              </thead>
              <tbody>
                {r.segments.map((s) => (
                  <tr key={s.label}>
                    <td className="font-semibold">{s.label}</td>
                    <td className="text-right">{s.goals}</td>
                    <td className="text-right">{s.conceded}</td>
                    <td className="text-right">{fmtPctOf(s.d.goals_shot, s.d.shots, 0)}</td>
                    <td className="text-right">{s.d.tech_faults}</td>
                    <td className="text-right">{s.line.turnovers}</td>
                    <td className="text-right">{s.line.gk_saves}</td>
                    <td className="text-right">{s.line.two_min}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <ChartCard title="Tore nach Spielabschnitten">
          <Chart
            data={segChart}
            series={[
              { key: 'tore', label: 'Tore', color: c.good, type: 'bar' },
              { key: 'gegentore', label: 'Gegentore', color: c.bad, type: 'bar' },
              { key: 'quote', label: 'Wurfquote', color: c.brand, yAxis: 'right', unit: '%' },
            ]}
          />
        </ChartCard>
      </div>

      {r.periods.length > 1 && (
        <Card title="Halbzeitvergleich" className={cx('mt-4', pane('phases'))}>
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Abschnitt</th>
                  <th className="text-right">Tore</th>
                  <th className="text-right">Gegentore</th>
                  <th className="text-right">Wurfquote</th>
                  <th className="text-right">7m</th>
                  <th className="text-right">Paradequote</th>
                  <th className="text-right">TF</th>
                  <th className="text-right">Ballverluste</th>
                  <th className="text-right">Ballgewinne</th>
                  <th className="text-right">2 Min</th>
                </tr>
              </thead>
              <tbody>
                {r.periods.map((p) => (
                  <tr key={p.period}>
                    <td className="font-semibold">{p.period <= game.periods ? `${p.period}. Halbzeit` : `${p.period - game.periods}. Verlängerung`}</td>
                    <td className="text-right">{p.own}</td>
                    <td className="text-right">{p.opp}</td>
                    <td className="text-right">{fmtPctOf(p.d.goals_shot, p.d.shots)}</td>
                    <td className="text-right">
                      {p.line.goals_7m}/{p.d.shots_7m}
                    </td>
                    <td className="text-right">{fmtPctOf(p.line.gk_saves, p.d.gk_faced)}</td>
                    <td className="text-right">{p.d.tech_faults}</td>
                    <td className="text-right">{p.line.turnovers}</td>
                    <td className="text-right">{p.line.steals}</td>
                    <td className="text-right">{p.line.two_min}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Feldspieler" className={cx('print-break print:mt-4', pane('players'))}>
        <SortTable
          rows={field}
          rowKey={(p) => p.player_id}
          initialSort={{ key: 'nr', dir: 'asc' }}
          onRowClick={(p) => nav(`/spieler/${p.player_id}`)}
          dense
          columns={[
            { key: 'nr', label: 'Nr.', value: (p) => p.jersey, align: 'right' },
            { key: 'name', label: 'Spieler', value: (p) => playerName(p.player), render: (p) => <span className="font-semibold">{playerName(p.player)}</span>, sticky: true },
            { key: 'pos', label: 'Pos.', value: (p) => p.position },
            { key: 'goals', label: 'Tore', value: (p) => p.line.goals, align: 'right' },
            { key: 'shots', label: 'Würfe', value: (p) => p.d.shots, align: 'right' },
            { key: 'pct', label: 'Quote', value: (p) => p.d.shot_pct, render: (p) => fmtPct(p.d.shot_pct, 0), align: 'right' },
            { key: '7m', label: '7m', value: (p) => p.line.goals_7m, render: (p) => `${p.line.goals_7m}/${p.d.shots_7m}`, align: 'right' },
            { key: 'fb', label: 'TG', value: (p) => p.line.goals_fb, render: (p) => `${p.line.goals_fb}/${p.d.shots_fb}`, align: 'right' },
            { key: 'ast', label: 'Ast', title: 'Assists', value: (p) => p.line.assists, align: 'right' },
            { key: 'inv', label: 'Bet.', title: 'Torbeteiligungen', value: (p) => p.d.goal_involvements, align: 'right' },
            { key: 'tf', label: 'TF', title: 'Technische Fehler', value: (p) => p.d.tech_faults, align: 'right' },
            { key: 'to', label: 'BV', title: 'Ballverluste gesamt', value: (p) => p.line.turnovers, align: 'right' },
            { key: 'st', label: 'BG', title: 'Ballgewinne', value: (p) => p.line.steals, align: 'right' },
            { key: 'bl', label: 'Bl', title: 'Blocks', value: (p) => p.line.blocks, align: 'right' },
            { key: 'd7', label: '7m+', title: '7m herausgeholt', value: (p) => p.line.drawn_7m, align: 'right' },
            { key: '2m', label: "2'", title: 'Zeitstrafen', value: (p) => p.line.two_min, align: 'right' },
            { key: 'cards', label: 'Karten', value: (p) => p.line.yellow + p.line.red * 10 + p.line.blue * 100, render: (p) => [p.line.yellow ? `${p.line.yellow}G` : '', p.line.red ? `${p.line.red}R` : '', p.line.blue ? `${p.line.blue}B` : ''].filter(Boolean).join(' ') || '–' },
          ]}
        />
        <p className="mt-2 text-xs text-slate-500">Kaderzugehörigkeit ist kein Einsatznachweis. Spieler ohne Aktionen standen im Kader.</p>
      </Card>

      <Card title="Torhüter" className={cx('mt-4', pane('players'))}>
        {gks.length === 0 ? (
          <p className="text-sm text-slate-500">Kein Torhüter im Kader.</p>
        ) : (
          <SortTable
            rows={gks}
            rowKey={(p) => p.player_id}
            initialSort={{ key: 'saves', dir: 'desc' }}
            dense
            columns={[
              { key: 'nr', label: 'Nr.', value: (p) => p.jersey, align: 'right' },
              { key: 'name', label: 'Torhüter', value: (p) => playerName(p.player), render: (p) => <span className="font-semibold">{playerName(p.player)}</span> },
              { key: 'saves', label: 'Paraden', value: (p) => p.line.gk_saves, align: 'right' },
              { key: 'conc', label: 'Gegentore', value: (p) => p.line.gk_conceded, align: 'right' },
              { key: 'pct', label: 'Quote', value: (p) => p.d.save_pct, render: (p) => fmtPctOf(p.line.gk_saves, p.d.gk_faced), align: 'right' },
              { key: '7m', label: '7m', value: (p) => p.line.gk_saves_7m, render: (p) => `${p.line.gk_saves_7m}/${p.d.gk_faced_7m}`, align: 'right' },
              { key: 'fb', label: 'TG', value: (p) => p.line.gk_saves_fb, render: (p) => `${p.line.gk_saves_fb}/${p.d.gk_faced_fb}`, align: 'right' },
              { key: 'ast', label: 'Assists', value: (p) => p.line.assists, align: 'right' },
              { key: 'goals', label: 'Tore', value: (p) => p.line.goals, align: 'right' },
            ]}
          />
        )}
        {r.line.conceded_unassigned > 0 && <p className="mt-2 text-xs text-slate-500">{r.line.conceded_unassigned} Gegentor(e) ohne zugeordneten Torhüter (nicht in der Paradequote enthalten).</p>}
      </Card>

      <Card title="Aktionsprotokoll" subtitle="Alle erfassten Aktionen in zeitlicher Reihenfolge" className={cx('no-print', tab !== 'log' && 'hidden')}>
        {(data.idx.eventsByGame.get(game.id) ?? []).length === 0 && <p className="text-sm text-slate-500">Keine Aktionen erfasst.</p>}
        {(
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {(data.idx.eventsByGame.get(game.id) ?? []).map((e) => {
              const p = e.player_id ? data.playerById.get(e.player_id) : undefined;
              const a = actionForEvent(e, p?.position === 'TW');
              return (
                <li key={e.id} className="flex items-center gap-2 py-1.5">
                  <span className="w-12 font-mono text-xs text-slate-500">{fmtTime(e.time_s)}</span>
                  <Icon name={a?.icon ?? 'Circle'} className="h-4 w-4 text-slate-400" />
                  <span className="font-semibold">{a?.label ?? e.type}</span>
                  <span className="text-slate-500">{e.player_id ? playerName(p) : e.type === 'gk_conceded' ? 'ohne Torhüter' : ''}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
