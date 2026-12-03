import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { Save, Trash2, Play, CheckSquare, Square } from 'lucide-react';
import { useData, jerseyIn } from '../lib/data';
import { save, remove } from '../lib/sync';
import { uuid } from '../lib/db';
import { COMPETITIONS, POSITIONS, type Competition, type Game, type Position } from '../../shared/types';
import { playerName } from '../../shared/format';
import { Card, Field, PageHeader, Toggle, toast, Modal, Empty } from '../components/ui';

interface RosterSel {
  selected: boolean;
  jersey: number | null;
  position: Position;
}

export function GameEditPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const data = useData();
  const existing = id ? data.game.find((g) => g.id === id) : undefined;
  const isNew = !id;

  const defaultSeason = data.season.find((s) => s.start_date <= new Date().toISOString().slice(0, 10) && s.end_date >= new Date().toISOString().slice(0, 10))?.id ?? data.season[0]?.id ?? '';
  const [f, setF] = useState(() => ({
    season_id: defaultSeason,
    opponent: '',
    kickoff: `${new Date().toISOString().slice(0, 10)}T18:00`,
    home: 1 as 0 | 1,
    competition: 'liga' as Competition,
    venue: '',
    notes: '',
    notes_public: 0 as 0 | 1,
    periods: 2,
    period_minutes: 30,
    extra_minutes: 5,
    released: 0 as 0 | 1,
    score_adj_own: 0,
    score_adj_opp: 0,
  }));
  const [roster, setRoster] = useState<Record<string, RosterSel>>({});
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Formular mit vorhandenem Spiel füllen
  useEffect(() => {
    if (!data.loaded) return;
    const key = existing?.id ?? 'new';
    if (loadedFor === key) return;
    if (existing) {
      setF({
        season_id: existing.season_id,
        opponent: data.opponentName(existing.opponent_id),
        kickoff: existing.kickoff,
        home: existing.home,
        competition: existing.competition,
        venue: existing.venue ?? '',
        notes: existing.notes ?? '',
        notes_public: existing.notes_public,
        periods: existing.periods,
        period_minutes: existing.period_minutes,
        extra_minutes: existing.extra_minutes,
        released: existing.released,
        score_adj_own: existing.score_adj_own,
        score_adj_opp: existing.score_adj_opp,
      });
      const r: Record<string, RosterSel> = {};
      for (const e of data.roster.filter((x) => x.game_id === existing.id)) r[e.player_id] = { selected: true, jersey: e.jersey_number, position: e.position };
      setRoster(r);
    } else if (!f.season_id && defaultSeason) {
      setF((x) => ({ ...x, season_id: defaultSeason }));
    }
    setLoadedFor(key);
  }, [data.loaded, existing, loadedFor, data, defaultSeason, f.season_id]);

  // Spielerauswahl: Saisonkader zuerst, dann übrige aktive Spieler
  const candidates = useMemo(() => {
    const inSeason = new Set(data.season_player.filter((s) => s.season_id === f.season_id).map((s) => s.player_id));
    return data.player
      .filter((p) => !p.deleted && (p.active || roster[p.id]?.selected))
      .map((p) => ({ p, inSeason: inSeason.has(p.id), jersey: jerseyIn(data, p.id, f.season_id) }))
      .sort((a, b) => Number(b.inSeason) - Number(a.inSeason) || (a.p.position === 'TW' ? -1 : 0) - (b.p.position === 'TW' ? -1 : 0) || (a.jersey ?? 999) - (b.jersey ?? 999));
  }, [data, f.season_id, roster]);

  const sel = (pid: string): RosterSel => roster[pid] ?? { selected: false, jersey: candidates.find((c) => c.p.id === pid)?.jersey ?? null, position: data.playerById.get(pid)?.position ?? 'RM' };
  const toggle = (pid: string) => setRoster({ ...roster, [pid]: { ...sel(pid), selected: !sel(pid).selected } });
  const selectedCount = Object.values(roster).filter((r) => r.selected).length;

  async function submit(start: boolean) {
    if (!f.season_id) return toast('Bitte zuerst eine Saison anlegen (Einstellungen).', 'error');
    const oppName = f.opponent.trim();
    if (!oppName) return toast('Bitte Gegner angeben.', 'error');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(f.kickoff)) return toast('Bitte Datum und Uhrzeit angeben.', 'error');
    let opp = data.opponent.find((o) => o.name.toLowerCase() === oppName.toLowerCase());
    if (!opp) opp = await save('opponent', { id: uuid(), name: oppName });
    const gameId = existing?.id ?? uuid();
    const game: Game = {
      ...(existing ?? { status: 'planned', clock: null }),
      id: gameId,
      season_id: f.season_id,
      opponent_id: opp.id,
      kickoff: f.kickoff,
      home: f.home,
      competition: f.competition,
      venue: f.venue.trim() || null,
      notes: f.notes.trim() || null,
      notes_public: f.notes_public,
      periods: Number(f.periods) || 2,
      period_minutes: Number(f.period_minutes) || 30,
      extra_minutes: Number(f.extra_minutes) || 5,
      released: f.released,
      score_adj_own: Number(f.score_adj_own) || 0,
      score_adj_opp: Number(f.score_adj_opp) || 0,
    } as Game;
    await save('game', game);
    // Spielkader speichern (abgewählte Spieler werden entfernt, historische Nummer bleibt im Kader-Eintrag)
    const existingRoster = data.roster.filter((r) => r.game_id === gameId);
    for (const [pid, r] of Object.entries(roster)) {
      const rid = `${gameId}:${pid}`;
      const prev = existingRoster.find((x) => x.id === rid);
      if (r.selected && (!prev || prev.jersey_number !== r.jersey || prev.position !== r.position))
        await save('roster', { id: rid, game_id: gameId, player_id: pid, jersey_number: r.jersey, position: r.position, deleted: 0 });
      if (!r.selected && prev) await remove('roster', rid);
    }
    toast('Spiel gespeichert');
    nav(start ? `/live/${gameId}` : `/spiele/${gameId}`, { replace: true });
  }

  if (data.loaded && data.season.length === 0)
    return (
      <Empty>
        Bitte zuerst eine Saison anlegen.{' '}
        <Link className="font-semibold text-brand" to="/einstellungen">
          Zu den Einstellungen
        </Link>
      </Empty>
    );

  return (
    <>
      <PageHeader title={isNew ? 'Neues Spiel' : 'Spiel bearbeiten'} subtitle={existing ? `${data.opponentName(existing.opponent_id)}` : undefined} />
      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Spieldaten" className="lg:col-span-2">
          <div className="space-y-3">
            <Field label="Gegner">
              <input className="input" list="opponents" value={f.opponent} onChange={(e) => setF({ ...f, opponent: e.target.value })} placeholder="Name des Gegners" required />
              <datalist id="opponents">
                {data.opponent.map((o) => (
                  <option key={o.id} value={o.name} />
                ))}
              </datalist>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Datum & Uhrzeit">
                <input className="input" type="datetime-local" value={f.kickoff} onChange={(e) => setF({ ...f, kickoff: e.target.value.slice(0, 16) })} />
              </Field>
              <Field label="Saison">
                <select className="input" value={f.season_id} onChange={(e) => setF({ ...f, season_id: e.target.value })}>
                  {data.season.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Heim/Auswärts">
                <select className="input" value={f.home} onChange={(e) => setF({ ...f, home: Number(e.target.value) as 0 | 1 })}>
                  <option value={1}>Heimspiel</option>
                  <option value={0}>Auswärtsspiel</option>
                </select>
              </Field>
              <Field label="Wettbewerb">
                <select className="input" value={f.competition} onChange={(e) => setF({ ...f, competition: e.target.value as Competition })}>
                  {COMPETITIONS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Spielort (optional)">
              <input className="input" value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Halbzeiten">
                <input className="input" type="number" min={1} max={4} value={f.periods} onChange={(e) => setF({ ...f, periods: Number(e.target.value) })} />
              </Field>
              <Field label="Min./Halbzeit">
                <input className="input" type="number" min={1} max={60} value={f.period_minutes} onChange={(e) => setF({ ...f, period_minutes: Number(e.target.value) })} />
              </Field>
              <Field label="Min./Verl.">
                <input className="input" type="number" min={1} max={20} value={f.extra_minutes} onChange={(e) => setF({ ...f, extra_minutes: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label="Spielnotizen (optional)">
              <textarea className="input min-h-24" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            </Field>
            <Toggle checked={!!f.notes_public} onChange={(v) => setF({ ...f, notes_public: v ? 1 : 0 })} label="Notizen im Spielbericht für Spieler sichtbar" />
            {existing?.status === 'finished' && <Toggle checked={!!f.released} onChange={(v) => setF({ ...f, released: v ? 1 : 0 })} label="Statistiken für Spieler freigegeben" />}
            {existing && existing.status !== 'planned' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
                <Field label="Korrektur eigene Tore" hint="Nur falls Spielstand ohne Aktionen korrigiert werden muss">
                  <input className="input" type="number" min={-99} max={99} value={f.score_adj_own} onChange={(e) => setF({ ...f, score_adj_own: Number(e.target.value) })} />
                </Field>
                <Field label="Korrektur Gegentore">
                  <input className="input" type="number" min={-99} max={99} value={f.score_adj_opp} onChange={(e) => setF({ ...f, score_adj_opp: Number(e.target.value) })} />
                </Field>
              </div>
            )}
          </div>
        </Card>

        <Card
          title={`Spielerkader (${selectedCount})`}
          subtitle="Antippen zum Auswählen. Trikotnummer und Position gelten für dieses Spiel."
          className="lg:col-span-3"
          actions={
            <button
              className="btn-ghost px-2 py-1 text-xs"
              onClick={() => {
                const r = { ...roster };
                for (const c of candidates.filter((x) => x.inSeason)) r[c.p.id] = { ...sel(c.p.id), selected: true };
                setRoster(r);
              }}
            >
              <CheckSquare className="h-4 w-4" /> Saisonkader übernehmen
            </button>
          }
        >
          {candidates.length === 0 ? (
            <Empty>
              Noch keine Spieler angelegt.{' '}
              <Link className="font-semibold text-brand" to="/mannschaft">
                Zur Mannschaft
              </Link>
            </Empty>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {candidates.map(({ p, inSeason }) => {
                const s = sel(p.id);
                return (
                  <div key={p.id} className={`flex items-center gap-2 rounded-xl border p-2 ${s.selected ? 'border-brand bg-brand/5' : 'border-slate-200 dark:border-slate-800'}`}>
                    <button type="button" onClick={() => toggle(p.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-pressed={s.selected}>
                      {s.selected ? <CheckSquare className="h-5 w-5 shrink-0 text-brand" /> : <Square className="h-5 w-5 shrink-0 text-slate-400" />}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{playerName(p)}</span>
                        {!inSeason && <span className="text-[10px] text-amber-600">nicht im Saisonkader</span>}
                      </span>
                    </button>
                    <input
                      className="input w-14 px-2 py-1 text-center"
                      type="number"
                      min={0}
                      max={999}
                      aria-label="Trikotnummer"
                      value={s.jersey ?? ''}
                      onChange={(e) => setRoster({ ...roster, [p.id]: { ...s, jersey: e.target.value === '' ? null : Number(e.target.value) } })}
                    />
                    <select className="input w-16 px-1 py-1" value={s.position} aria-label="Position" onChange={(e) => setRoster({ ...roster, [p.id]: { ...s, position: e.target.value as Position } })}>
                      {POSITIONS.map((x) => (
                        <option key={x.key} value={x.key}>
                          {x.key}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
      <div className="no-print sticky bottom-20 z-10 mt-4 flex flex-wrap justify-end gap-2 rounded-2xl bg-white/90 p-3 shadow-lg backdrop-blur dark:bg-slate-900/90 lg:bottom-4">
        {existing && (
          <button className="btn-ghost mr-auto text-red-600" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-4 w-4" /> Löschen
          </button>
        )}
        <button className="btn-secondary" onClick={() => void submit(false)}>
          <Save className="h-4 w-4" /> Speichern
        </button>
        {(!existing || existing.status !== 'finished') && (
          <button className="btn-primary" onClick={() => void submit(true)} autoFocus={sp.get('start') === '1'}>
            <Play className="h-4 w-4" /> Speichern & Live-Erfassung
          </button>
        )}
      </div>
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Spiel löschen?"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setConfirmDelete(false)}>
              Abbrechen
            </button>
            <button
              className="btn-danger"
              onClick={async () => {
                await remove('game', existing!.id);
                toast('Spiel gelöscht');
                nav('/spiele', { replace: true });
              }}
            >
              Endgültig löschen
            </button>
          </>
        }
      >
        <p className="text-sm">Das Spiel und alle zugehörigen Aktionen fließen danach nicht mehr in Statistiken ein.</p>
      </Modal>
    </>
  );
}
