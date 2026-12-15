import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, CircleMinus, CircleX, ExternalLink } from 'lucide-react';
import { buildGameReport } from '../../shared/report';
import { halftimeNotes, type NoteTone } from '../../shared/halftime';
import { fmtPct, playerName } from '../../shared/format';
import type { Game, GameEvent, Player, RosterEntry } from '../../shared/types';
import { Modal, cx } from '../components/ui';

const TONE: Record<NoteTone, { icon: typeof CircleCheck; cls: string }> = {
  good: { icon: CircleCheck, cls: 'text-emerald-600 dark:text-emerald-400' },
  bad: { icon: CircleX, cls: 'text-red-600 dark:text-red-400' },
  warn: { icon: CircleAlert, cls: 'text-amber-600 dark:text-amber-400' },
  info: { icon: CircleMinus, cls: 'text-slate-400' },
};

/** Auswertung bis zum Ende einer Halbzeit (oder bis jetzt) – für die Kabinenansprache. */
export function HalftimeReport({ game, events, roster, players, currentPeriod, onClose }: { game: Game; events: GameEvent[]; roster: RosterEntry[]; players: Player[]; currentPeriod: number; onClose: () => void }) {
  const [scope, setScope] = useState<'half' | 'all'>(currentPeriod > 1 ? 'half' : 'all');
  const upTo = scope === 'all' ? Infinity : currentPeriod;
  const from = scope === 'half' ? currentPeriod : 1;
  const r = useMemo(() => {
    const ev = events.filter((e) => !e.deleted && e.period >= from && e.period <= upTo);
    return buildGameReport(scope === 'half' ? { ...game, score_adj_own: 0, score_adj_opp: 0 } : game, ev, roster, players);
  }, [game, events, roster, players, from, upTo, scope]);
  const notes = halftimeNotes(r);
  const field = r.playerRows.filter((p) => p.position !== 'TW' && (p.d.shots > 0 || p.line.turnovers > 0 || p.line.two_min > 0 || p.line.assists > 0 || p.d.def_total > 0));
  const gks = r.playerRows.filter((p) => p.d.gk_faced > 0);
  const title = scope === 'all' ? (currentPeriod === 1 ? '1. Halbzeit' : 'Spiel bis jetzt') : `${currentPeriod <= game.periods ? `${currentPeriod}. Halbzeit` : 'Verlängerung'}`;

  return (
    <Modal open wide onClose={onClose} title={`Auswertung – ${title}`}>
      <div className="space-y-4">
        {currentPeriod > 1 && (
          <div className="flex gap-2">
            <button className={cx('btn px-3 py-1.5 text-sm', scope === 'half' ? 'bg-brand text-white' : 'btn-secondary')} onClick={() => setScope('half')}>
              Nur {currentPeriod <= game.periods ? `${currentPeriod}. Halbzeit` : 'Verlängerung'}
            </button>
            <button className={cx('btn px-3 py-1.5 text-sm', scope === 'all' ? 'bg-brand text-white' : 'btn-secondary')} onClick={() => setScope('all')}>
              Ganzes Spiel bis jetzt
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Box label="Tore" value={`${r.score.own}:${r.score.opp}`} />
          <Box label="Wurfquote" value={fmtPct(r.d.shot_pct)} sub={`${r.d.goals_shot}/${r.d.shots}`} />
          <Box label="Paradequote" value={fmtPct(r.d.save_pct)} sub={`${r.line.gk_saves}/${r.d.gk_faced}`} />
          <Box label="Ballverluste" value={String(r.line.turnovers)} sub={`${r.d.tech_faults} techn. Fehler`} />
        </div>

        <ul className="space-y-1.5">
          {notes.map((n, i) => {
            const T = TONE[n.tone];
            return (
              <li key={i} className="flex items-start gap-2 text-sm">
                <T.icon className={cx('mt-0.5 h-4 w-4 shrink-0', T.cls)} />
                <span>{n.text}</span>
              </li>
            );
          })}
        </ul>

        {field.length > 0 && (
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="table-base text-sm">
              <thead>
                <tr>
                  <th>Spieler</th>
                  <th className="text-center">Tore</th>
                  <th className="text-center">Würfe</th>
                  <th className="text-center">Quote</th>
                  <th className="text-center">7m</th>
                  <th className="text-center">Assists</th>
                  <th className="text-center">BV</th>
                  <th className="text-center">2'</th>
                </tr>
              </thead>
              <tbody>
                {[...field]
                  .sort((a, b) => b.line.goals - a.line.goals || b.d.shots - a.d.shots)
                  .map((p) => (
                    <tr key={p.player_id}>
                      <td className="font-semibold">
                        {p.jersey != null && <span className="mr-1 text-slate-400">{p.jersey}</span>}
                        {playerName(p.player)}
                      </td>
                      <td className="text-center tabular-nums">{p.line.goals}</td>
                      <td className="text-center tabular-nums">{p.d.shots}</td>
                      <td className={cx('text-center tabular-nums', p.d.shots >= 3 && (p.d.shot_pct ?? 0) < 40 && 'text-red-600 dark:text-red-400')}>{fmtPct(p.d.shot_pct)}</td>
                      <td className="text-center tabular-nums">{p.d.shots_7m ? `${p.line.goals_7m}/${p.d.shots_7m}` : ''}</td>
                      <td className="text-center tabular-nums">{p.line.assists || ''}</td>
                      <td className={cx('text-center tabular-nums', p.line.turnovers >= 3 && 'text-red-600 dark:text-red-400')}>{p.line.turnovers || ''}</td>
                      <td className={cx('text-center tabular-nums', p.line.two_min >= 2 && 'font-bold text-amber-600 dark:text-amber-400')}>{p.line.two_min || ''}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {gks.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {gks.map((p) => (
              <div key={p.player_id} className="rounded-xl bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800">
                <span className="font-semibold">{playerName(p.player)}</span>: {p.line.gk_saves}/{p.d.gk_faced} Paraden ({fmtPct(p.d.save_pct)})
              </div>
            ))}
          </div>
        )}

        <Link to={`/spiele/${game.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand">
          Vollständiger Spielbericht <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>
    </Modal>
  );
}

function Box({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="font-display text-3xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
