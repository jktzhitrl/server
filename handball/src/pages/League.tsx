import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ListPlus, Shield } from 'lucide-react';
import { useData, useSeason, settingValue, type Data } from '../lib/data';
import { useAuth, isCoach } from '../lib/auth';
import { save } from '../lib/sync';
import { uuid } from '../lib/db';
import { gameScore, indexData, resultOf, sortGames, type Result } from '../../shared/stats';
import { fmtDate } from '../../shared/format';
import { DEFAULT_LEAGUE, OWN, isOwnTeam, matchTeam, parseTeamList, type LeagueSetting } from '../../shared/league';
import type { Game } from '../../shared/types';
import { Card, Empty, Modal, PageHeader, ResultBadge, cx, toast } from '../components/ui';
import { SeasonSelect } from '../components/SeasonSelect';

interface Row {
  id: string;
  name: string;
  own: boolean;
  games: { game: Game; own: number; opp: number; result: Result }[];
  planned: Game[];
}

export function LeaguePage() {
  const data = useData();
  const auth = useAuth();
  const coach = isCoach(auth.role);
  const { seasonId, season } = useSeason(data);
  const [editing, setEditing] = useState(false);
  const league = settingValue<LeagueSetting>(data.setting, 'league', DEFAULT_LEAGUE).bySeason?.[seasonId];
  const team = data.team[0];

  const rows = useMemo(() => {
    const idx = indexData(data.event, data.roster);
    const games = sortGames(data.game.filter((g) => !g.deleted && (seasonId === 'all' || g.season_id === seasonId)));
    const byOpp = new Map<string, Row>();
    const row = (id: string, name: string, own = false) => {
      let r = byOpp.get(id);
      if (!r) byOpp.set(id, (r = { id, name, own, games: [], planned: [] }));
      return r;
    };
    for (const id of league?.teams ?? []) {
      if (id === OWN) row(OWN, team?.name || 'Eigene Mannschaft', true);
      else if (data.opponent.some((o) => o.id === id && !o.deleted)) row(id, data.opponentName(id));
    }
    for (const g of games) {
      const r = row(g.opponent_id, data.opponentName(g.opponent_id));
      if (g.status === 'finished') {
        const s = gameScore(g, idx.eventsByGame.get(g.id) ?? []);
        r.games.push({ game: g, ...s, result: resultOf(s) });
      } else r.planned.push(g);
    }
    return [...byOpp.values()];
  }, [data, seasonId, league, team]);

  const inLeague = new Set(league?.teams ?? []);
  const leagueRows = rows.filter((r) => inLeague.has(r.id));
  const others = rows.filter((r) => !inLeague.has(r.id) && !r.own);

  return (
    <>
      <PageHeader
        title="Liga"
        subtitle={league?.name || season?.name || 'Mannschaften und Bilanz gegen jeden Gegner'}
        actions={
          <>
            <SeasonSelect data={data} allowAll={false} />
            {coach && seasonId !== 'all' && (
              <button className="btn-secondary" onClick={() => setEditing(true)}>
                <ListPlus className="h-4 w-4" /> Mannschaften eintragen
              </button>
            )}
          </>
        }
      />
      {!league && (
        <Empty icon={<Shield className="h-8 w-8" />}>
          {coach ? (
            <>
              Noch keine Liga eingetragen. Über <b>Mannschaften eintragen</b> die Teams der Spielklasse einfügen (z. B. von der Tabelle auf der Verbandsseite kopieren).
            </>
          ) : (
            'Für diese Saison wurde noch keine Liga eingetragen.'
          )}
        </Empty>
      )}
      {leagueRows.length > 0 && <TeamTable title={`${league?.name || 'Liga'} · ${leagueRows.filter((r) => !r.own).length} Gegner`} rows={leagueRows} data={data} />}
      {others.length > 0 && <TeamTable title={league ? 'Weitere Gegner (nicht in der Liga)' : 'Gegner dieser Saison'} rows={others} data={data} />}
      <p className="mt-3 text-xs text-slate-500">Die Bilanz bezieht sich auf eure eigenen Spiele gegen die jeweilige Mannschaft (keine Ligatabelle).</p>
      {editing && seasonId !== 'all' && <LeagueModal data={data} seasonId={seasonId} onClose={() => setEditing(false)} />}
    </>
  );
}

function TeamTable({ title, rows, data }: { title: string; rows: Row[]; data: Data }) {
  return (
    <Card title={title} className="mb-4">
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="table-base">
          <thead>
            <tr>
              <th>Mannschaft</th>
              <th className="text-center">Spiele</th>
              <th className="text-center">S-U-N</th>
              <th className="text-center">Tore</th>
              <th>Ergebnisse</th>
              <th>Nächstes Spiel</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              if (r.own)
                return (
                  <tr key={r.id} className="bg-brand/5">
                    <td className="font-bold">{r.name}</td>
                    <td colSpan={5} className="text-xs text-slate-500">
                      eigene Mannschaft
                    </td>
                  </tr>
                );
              const w = r.games.filter((x) => x.result === 'S').length;
              const d = r.games.filter((x) => x.result === 'U').length;
              const l = r.games.filter((x) => x.result === 'N').length;
              const gf = r.games.reduce((a, x) => a + x.own, 0);
              const ga = r.games.reduce((a, x) => a + x.opp, 0);
              const next = r.planned[0];
              return (
                <tr key={r.id}>
                  <td className="font-semibold">{r.name}</td>
                  <td className="text-center tabular-nums">{r.games.length}</td>
                  <td className="text-center tabular-nums">{r.games.length ? `${w}-${d}-${l}` : '–'}</td>
                  <td className={cx('text-center tabular-nums', gf > ga ? 'text-emerald-700 dark:text-emerald-400' : gf < ga ? 'text-red-700 dark:text-red-400' : '')}>{r.games.length ? `${gf}:${ga}` : '–'}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      {r.games.map((x) => (
                        <Link key={x.game.id} to={`/spiele/${x.game.id}`} className="flex items-center gap-1.5 rounded-lg px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800" title={`${fmtDate(x.game.kickoff)} · ${x.game.home ? 'Heim' : 'Auswärts'}`}>
                          <ResultBadge r={x.result} />
                          <span className="text-sm tabular-nums">
                            {x.own}:{x.opp}
                          </span>
                          <span className="text-xs text-slate-500">{x.game.home ? 'H' : 'A'}</span>
                        </Link>
                      ))}
                      {!r.games.length && <span className="text-sm text-slate-400">noch kein Spiel</span>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-sm">{next ? `${fmtDate(next.kickoff)} · ${next.home ? 'Heim' : 'Auswärts'}` : <span className="text-slate-400">–</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.some((r) => !r.own && r.games.length === 0 && r.planned.length === 0) && data.game.length > 0 && <p className="mt-2 text-xs text-slate-500">Spiele lassen sich unter „Spiele“ anlegen oder aus Spielberichten importieren.</p>}
    </Card>
  );
}

function LeagueModal({ data, seasonId, onClose }: { data: Data; seasonId: string; onClose: () => void }) {
  const setting = settingValue<LeagueSetting>(data.setting, 'league', DEFAULT_LEAGUE);
  const current = setting.bySeason?.[seasonId];
  const team = data.team[0];
  const opponents = data.opponent.filter((o) => !o.deleted);
  const [name, setName] = useState(current?.name ?? '');
  const [text, setText] = useState(() => (current?.teams ?? []).map((id) => (id === OWN ? team?.name ?? '' : data.opponentName(id))).join('\n'));
  const [busy, setBusy] = useState(false);

  const names = parseTeamList(text);
  const preview = names.map((n) => {
    if (isOwnTeam(n, [team?.name, team?.short_name])) return { name: n, kind: 'own' as const };
    const m = matchTeam(n, opponents);
    return m ? { name: n, kind: 'match' as const, opp: m } : { name: n, kind: 'new' as const };
  });

  const submit = async () => {
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const p of preview) {
        if (p.kind === 'own') ids.push(OWN);
        else if (p.kind === 'match') ids.push(p.opp.id);
        else {
          const id = uuid();
          await save('opponent', { id, name: p.name });
          ids.push(id);
        }
      }
      const next: LeagueSetting = { bySeason: { ...(setting.bySeason ?? {}), [seasonId]: { name: name.trim().slice(0, 80), teams: [...new Set(ids)] } } };
      await save('setting', { id: 'league', value: JSON.stringify(next) });
      toast(`${preview.filter((p) => p.kind !== 'own').length} Mannschaften gespeichert`);
      onClose();
    } catch {
      toast('Speichern fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={() => !busy && onClose()}
      title="Mannschaften der Liga"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose} disabled={busy}>
            Abbrechen
          </button>
          <button className="btn-primary" disabled={busy || preview.length === 0} onClick={() => void submit()}>
            Speichern
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block">
          <span className="label">Spielklasse</span>
          <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="z. B. Männer Oberliga Sachsen-Anhalt" />
        </label>
        <label className="block">
          <span className="label">Mannschaften (eine pro Zeile – z. B. die Tabelle von der Verbandsseite kopieren)</span>
          <textarea className="input min-h-[180px] text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={'SV Musterstadt\nTSV Beispiel II\n…'} aria-label="Mannschaften einfügen" />
        </label>
        {preview.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {preview.map((p) => (
              <span
                key={p.name}
                className={cx('chip px-2.5 py-1', p.kind === 'own' ? 'bg-brand text-white' : p.kind === 'match' ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300')}
                title={p.kind === 'match' && p.opp.name !== p.name ? `vorhanden als „${p.opp.name}“` : undefined}
              >
                {p.name}
                {p.kind === 'own' ? ' · wir' : p.kind === 'new' ? ' · neu' : p.opp.name !== p.name ? ` → ${p.opp.name}` : ''}
              </span>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500">Vorhandene Gegner werden am Namen erkannt (grau), neue werden angelegt (grün). Die eigene Mannschaft wird am Mannschaftsnamen erkannt. Platzierungen und Tabellenwerte werden beim Einfügen entfernt.</p>
      </div>
    </Modal>
  );
}
