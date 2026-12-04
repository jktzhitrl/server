import { useMemo, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { settingValue, useSeason, type Data } from '../lib/data';
import { saveMany } from '../lib/sync';
import { uuid } from '../lib/db';
import { fmtDate } from '../../shared/format';
import { COMPETITIONS, type Competition, type Game } from '../../shared/types';
import { DEFAULT_LEAGUE, OWN, matchTeam, type LeagueSetting } from '../../shared/league';
import { parseSchedule, type ScheduleEntry } from '../../shared/schedule-import';
import { Modal, cx, toast } from '../components/ui';
import { pdfToText } from './RosterImport';

type Status = 'new' | 'update' | 'exists' | 'played';

interface Row {
  e: ScheduleEntry;
  kickoff: string;
  oppId: string | null; // vorhandener Gegner
  existing: Game | undefined;
  status: Status;
}

const STATUS_LABEL: Record<Status, string> = {
  new: 'neu',
  update: 'wird aktualisiert',
  exists: 'schon vorhanden',
  played: 'bereits gespielt',
};

/** Spielplan einfügen (nuLiga-Tabelle kopieren oder PDF) und ausstehende Spiele als geplante Spiele anlegen. */
export function ScheduleImportModal({ data, onClose }: { data: Data; onClose: () => void }) {
  const { seasonId: current } = useSeason(data);
  const [seasonId, setSeasonId] = useState(current !== 'all' ? current : (data.season[0]?.id ?? ''));
  const [competition, setCompetition] = useState<Competition>('liga');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const team = data.team[0];
  const season = data.seasonById.get(seasonId);
  const opponents = useMemo(() => data.opponent.filter((o) => !o.deleted), [data.opponent]);

  const rows = useMemo<Row[]>(() => {
    if (!text.trim()) return [];
    const league = settingValue<LeagueSetting>(data.setting, 'league', DEFAULT_LEAGUE).bySeason?.[seasonId];
    const leagueNames = (league?.teams ?? []).filter((id) => id !== OWN).map((id) => data.opponentName(id));
    const startY = season ? +season.start_date.slice(0, 4) : new Date().getFullYear();
    const startM = season ? +season.start_date.slice(5, 7) : 7;
    const endY = season ? +season.end_date.slice(0, 4) : startY + 1;
    const entries = parseSchedule(text, {
      ownNames: [team?.name, team?.short_name],
      knownTeams: [...leagueNames, ...opponents.map((o) => o.name)],
      yearFor: (m) => (m >= startM ? startY : endY),
    });
    const today = new Date().toISOString().slice(0, 10);
    return entries.map((e) => {
      const opp = matchTeam(e.opponent, opponents);
      const kickoff = `${e.date}T${e.time ?? '00:00'}`;
      const existing = data.game.find(
        (g) => !g.deleted && ((e.number && g.notes?.includes(`(Spielnummer ${e.number})`)) || (opp && g.opponent_id === opp.id && g.kickoff.slice(0, 10) === e.date)),
      );
      let status: Status = 'new';
      if (existing) status = existing.status === 'planned' && (existing.kickoff !== kickoff || existing.home !== (e.ownHome ? 1 : 0)) ? 'update' : 'exists';
      else if (e.result || e.date < today) status = 'played';
      return { e, kickoff, oppId: opp?.id ?? null, existing, status };
    });
  }, [text, data, seasonId, season, team, opponents]);

  const keyOf = (r: Row) => r.e.number ?? `${r.e.date}|${r.e.opponent}`;
  const chosen = rows.filter((r) => (r.status === 'new' || r.status === 'update') && !off.has(keyOf(r)));
  const outside = season ? chosen.filter((r) => r.e.date < season.start_date || r.e.date > season.end_date).length : 0;

  const onFile = async (f: File) => {
    setBusy('PDF wird gelesen …');
    try {
      setText(await pdfToText(f));
    } catch {
      toast('Die PDF-Datei konnte auf diesem Gerät nicht gelesen werden.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    setBusy('Wird gespeichert …');
    try {
      const items: { entity: 'opponent' | 'game'; row: { id: string } }[] = [];
      const created = new Map<string, string>();
      for (const r of chosen) {
        let oppId = r.oppId ?? created.get(r.e.opponent.toLowerCase());
        if (!oppId) {
          oppId = uuid();
          created.set(r.e.opponent.toLowerCase(), oppId);
          items.push({ entity: 'opponent', row: { id: oppId, name: r.e.opponent.slice(0, 80), deleted: 0 } as { id: string } });
        }
        const note = r.e.number ? `Aus dem Spielplan übernommen (Spielnummer ${r.e.number}).` : 'Aus dem Spielplan übernommen.';
        if (r.existing) {
          items.push({ entity: 'game', row: { ...r.existing, kickoff: r.kickoff, home: r.e.ownHome ? 1 : 0 } as Game });
          continue;
        }
        const game: Game = {
          id: uuid(),
          season_id: seasonId,
          opponent_id: oppId,
          kickoff: r.kickoff,
          home: r.e.ownHome ? 1 : 0,
          competition,
          venue: null,
          notes: note,
          notes_public: 0,
          periods: 2,
          period_minutes: 30,
          extra_minutes: 5,
          status: 'planned',
          released: 0,
          clock: null,
          score_adj_own: 0,
          score_adj_opp: 0,
          deleted: 0,
        } as Game;
        items.push({ entity: 'game', row: game });
      }
      await saveMany(items);
      const n = chosen.filter((r) => !r.existing).length;
      const u = chosen.length - n;
      toast([n && `${n} Spiel${n === 1 ? '' : 'e'} angelegt`, u && `${u} aktualisiert`].filter(Boolean).join(', '));
      onClose();
    } catch {
      toast('Speichern fehlgeschlagen', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={() => !busy && onClose()}
      title="Spielplan importieren"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose} disabled={!!busy}>
            Abbrechen
          </button>
          <button className="btn-primary" disabled={!!busy || chosen.length === 0} onClick={() => void submit()}>
            {chosen.length ? `${chosen.length} Spiel${chosen.length === 1 ? '' : 'e'} übernehmen` : 'Übernehmen'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Auf nuLiga den Spielplan eurer Mannschaft öffnen, die Tabelle markieren, kopieren und hier einfügen – oder den Spielplan als PDF wählen. Übernommen werden nur Spiele von <b>{team?.name || 'eurer Mannschaft'}</b>, die noch ausstehen.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Saison</span>
            <select className="input" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
              {data.season.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Wettbewerb</span>
            <select className="input" value={competition} onChange={(e) => setCompetition(e.target.value as Competition)}>
              {COMPETITIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="label">Spielplan</span>
            <button className="btn-ghost px-2 py-1 text-sm" onClick={() => fileRef.current?.click()} disabled={!!busy}>
              <FileUp className="h-4 w-4" /> PDF wählen
            </button>
            <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
          </div>
          <textarea className="input min-h-[140px] font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} aria-label="Spielplan einfügen" placeholder={'Sa. 16.01.2027 19:30 … 1078 HSG Wolfen 2000 SV Eintracht Gommern\n…'} />
          {busy && <p className="mt-1 text-sm text-slate-500">{busy}</p>}
        </div>

        {text.trim() && rows.length === 0 && !busy && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">Keine Spiele von {team?.name || 'eurer Mannschaft'} erkannt. Steht der Mannschaftsname genauso im Spielplan wie in den Einstellungen?</p>}

        {rows.length > 0 && (
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="table-base">
              <thead>
                <tr>
                  <th />
                  <th>Datum</th>
                  <th>Gegner</th>
                  <th className="text-center">H/A</th>
                  <th>Nr.</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const selectable = r.status === 'new' || r.status === 'update';
                  const on = selectable && !off.has(keyOf(r));
                  return (
                    <tr key={keyOf(r)} className={cx(!on && 'opacity-60')}>
                      <td>
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={!selectable}
                          aria-label={`${r.e.opponent} übernehmen`}
                          onChange={() =>
                            setOff((s) => {
                              const n = new Set(s);
                              if (n.has(keyOf(r))) n.delete(keyOf(r));
                              else n.add(keyOf(r));
                              return n;
                            })
                          }
                        />
                      </td>
                      <td className="whitespace-nowrap tabular-nums">
                        {fmtDate(r.e.date)} {r.e.time ?? <span className="text-amber-700">Uhrzeit offen</span>}
                      </td>
                      <td className="font-semibold">
                        {r.oppId ? data.opponentName(r.oppId) : r.e.opponent}
                        {!r.oppId && <span className="ml-1 text-xs font-normal text-emerald-700 dark:text-emerald-400">neuer Gegner</span>}
                      </td>
                      <td className="text-center">{r.e.ownHome ? 'H' : 'A'}</td>
                      <td className="tabular-nums text-slate-500">{r.e.number ?? ''}</td>
                      <td className="text-sm">
                        <span className={cx(r.status === 'new' && 'text-emerald-700 dark:text-emerald-400', r.status === 'update' && 'text-amber-700 dark:text-amber-300', (r.status === 'exists' || r.status === 'played') && 'text-slate-500')}>
                          {STATUS_LABEL[r.status]}
                          {r.status === 'played' && r.e.result && ` (${r.e.result.home}:${r.e.result.away})`}
                          {r.status === 'update' && r.existing && ` (bisher ${fmtDate(r.existing.kickoff.slice(0, 10))} ${r.existing.kickoff.slice(11, 16)})`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {outside > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">{outside} Spiel(e) liegen außerhalb der gewählten Saison.</p>}
        {rows.some((r) => r.status === 'played') && <p className="text-xs text-slate-500">Bereits gespielte Spiele werden nicht angelegt – dafür den Spielbericht importieren oder das Spiel live erfassen.</p>}
      </div>
    </Modal>
  );
}
