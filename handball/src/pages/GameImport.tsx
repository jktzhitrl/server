import { useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, CalendarPlus, CheckCircle2, FileUp, TriangleAlert } from 'lucide-react';
import type { Data } from '../lib/data';
import { saveMany } from '../lib/sync';
import { deviceId, uuid } from '../lib/db';
import { useAuth } from '../lib/auth';
import { nameKey } from '../../shared/roster-import';
import { eventsConsistent, guessSide, parseGameReport, reportToRows, type ParsedReport, type ReportPlayer, type Side } from '../../shared/game-report-import';
import { fmtDate } from '../../shared/format';
import type { EntityName, Position } from '../../shared/types';
import { Modal, Spinner, Toggle, cx, toast } from '../components/ui';
import { pdfToText } from './RosterImport';

interface Item {
  key: string;
  file: string;
  report: ParsedReport;
  side: Side;
  sideGuessed: boolean;
  include: boolean;
  seasonId: string;
}

const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');

/** Spiele aus Spielberichten (nuLiga-PDF) übernehmen: Spiel, Kader, Tore, 7m und Strafen. */
export function GameImportModal({ data, onClose }: { data: Data; onClose: () => void }) {
  const auth = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [released, setReleased] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const team = data.team[0];

  const existingPlayers = useMemo(() => {
    const m = new Map<string, (typeof data.player)[number]>();
    for (const p of data.player) if (!p.deleted) m.set(nameKey(p.first_name, p.last_name), p);
    return m;
  }, [data.player]);

  const seasonFor = (date: string) => data.season.find((s) => s.start_date <= date && date <= s.end_date)?.id ?? data.season[0]?.id ?? '';

  /** Bereits vorhandenes Spiel: gleiche Spielnummer oder gleicher Tag gegen denselben Gegner. */
  const duplicateOf = (it: Item) => {
    const r = it.report;
    const oppName = r[other(it.side)].toLowerCase();
    return data.game.find((g) => {
      if (g.deleted) return false;
      if (r.number && g.notes?.includes(`(Spielnummer ${r.number})`)) return true;
      return g.kickoff.slice(0, 10) === r.date && data.opponentName(g.opponent_id).toLowerCase() === oppName;
    });
  };

  /** Geplantes Spiel ohne Aktionen (z. B. aus dem Spielplan): wird mit dem Bericht ergänzt statt doppelt angelegt. */
  const plannedOf = (it: Item) => {
    const d = duplicateOf(it);
    return d && d.status === 'planned' && !(data.idx.eventsByGame.get(d.id) ?? []).some((e) => !e.deleted) ? d : undefined;
  };

  const onFiles = async (files: File[]) => {
    setBusy(`${files.length} Datei${files.length === 1 ? '' : 'en'} werden gelesen …`);
    const next: Item[] = [...items];
    const bad: string[] = [];
    const unreadable: string[] = [];
    for (const f of files) {
      let text: string;
      try {
        text = await pdfToText(f);
      } catch (err) {
        console.error('PDF konnte nicht gelesen werden', f.name, err);
        unreadable.push(f.name);
        continue;
      }
      try {
        const report = parseGameReport(text);
        if (!report) {
          bad.push(f.name);
          continue;
        }
        if (next.some((x) => x.report.number && x.report.number === report.number && x.report.date === report.date)) continue; // doppelt gewählt
        let side = guessSide(report, [team?.name, team?.short_name]);
        const sideGuessed = !side;
        if (!side) {
          const known = (s: Side) => report.players[s].filter((p) => existingPlayers.has(nameKey(p.first_name, p.last_name))).length;
          side = known('away') > known('home') ? 'away' : 'home';
        }
        next.push({ key: uuid(), file: f.name, report, side, sideGuessed, include: true, seasonId: seasonFor(report.date) });
      } catch {
        bad.push(f.name);
      }
    }
    next.sort((a, b) => a.report.date.localeCompare(b.report.date));
    setItems(next.map((it) => ({ ...it, include: it.include && (!duplicateOf(it) || !!plannedOf(it)) })));
    setFailed(bad);
    setUnreadable(unreadable);
    setBusy(null);
  };

  const update = (key: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const chosen = items.filter((it) => it.include && it.seasonId);

  // Spieler über alle gewählten Berichte zusammenführen (Name als Schlüssel, letzte Rückennummer gewinnt)
  const plan = useMemo(() => {
    const people = new Map<string, { p: ReportPlayer; id: string; isNew: boolean; position: Position; seasons: Map<string, number | null> }>();
    for (const it of [...chosen].sort((a, b) => a.report.date.localeCompare(b.report.date))) {
      for (const p of it.report.players[it.side]) {
        const k = nameKey(p.first_name, p.last_name);
        const ex = existingPlayers.get(k);
        const cur = people.get(k) ?? { p, id: ex?.id ?? uuid(), isNew: !ex, position: (ex?.position ?? 'RM') as Position, seasons: new Map() };
        cur.p = p;
        cur.seasons.set(it.seasonId, p.jersey);
        people.set(k, cur);
      }
    }
    return people;
  }, [items, existingPlayers]);
  const newPlayers = [...plan.values()].filter((x) => x.isNew);

  const submit = async () => {
    setBusy('Spiele werden gespeichert …');
    try {
      const rows: { entity: EntityName; row: { id: string } & Record<string, unknown> }[] = [];
      const inSeason = new Set(data.season_player.filter((s) => !s.deleted).map((s) => s.id));
      for (const x of plan.values()) {
        if (x.isNew) rows.push({ entity: 'player', row: { id: x.id, first_name: x.p.first_name, last_name: x.p.last_name, nickname: null, jersey_number: x.p.jersey, position: x.position, photo: null, active: 1 } });
        for (const [sid, jersey] of x.seasons) {
          const id = `${sid}:${x.id}`;
          if (!inSeason.has(id)) rows.push({ entity: 'season_player', row: { id, season_id: sid, player_id: x.id, jersey_number: jersey, position: x.position, deleted: 0 } });
        }
      }
      const opponents = new Map(data.opponent.filter((o) => !o.deleted).map((o) => [o.name.toLowerCase(), o.id]));
      const now = new Date().toISOString();
      for (const it of chosen) {
        const oppName = it.report[other(it.side)];
        const target = plannedOf(it);
        let oppId = target?.opponent_id ?? opponents.get(oppName.toLowerCase());
        if (!oppId) {
          oppId = uuid();
          opponents.set(oppName.toLowerCase(), oppId);
          rows.push({ entity: 'opponent', row: { id: oppId, name: oppName.slice(0, 80), deleted: 0 } });
        }
        const person = (p: ReportPlayer) => plan.get(nameKey(p.first_name, p.last_name))!;
        const res = reportToRows(it.report, it.side, {
          gameId: target?.id ?? uuid(),
          seasonId: it.seasonId,
          opponentId: oppId,
          playerId: (p) => person(p).id,
          position: (p) => person(p).position,
          released: released ? 1 : 0,
          newId: uuid,
          now,
          createdBy: auth.user?.id ?? null,
          deviceId: deviceId(),
        });
        rows.push({ entity: 'game', row: res.game });
        for (const r of res.roster) rows.push({ entity: 'roster', row: r });
        for (const e of res.events) rows.push({ entity: 'event', row: e as { id: string } });
      }
      await saveMany(rows);
      toast(`${chosen.length} Spiel${chosen.length === 1 ? '' : 'e'} übernommen${newPlayers.length ? `, ${newPlayers.length} Spieler angelegt` : ''}`);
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
      title="Spielberichte importieren"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose} disabled={!!busy}>
            Abbrechen
          </button>
          <button className="btn-primary" disabled={!!busy || chosen.length === 0} onClick={() => void submit()}>
            <CalendarPlus className="h-4 w-4" />
            {chosen.length} Spiel{chosen.length === 1 ? '' : 'e'} übernehmen
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Spielberichte als PDF wählen (z. B. von nuLiga, mehrere auf einmal möglich). Übernommen werden Ergebnis, Kader, Tore mit Spielzeit, 7m und Strafen. Fehlwürfe aus dem Feld stehen nicht im Spielbericht – diese Tore zählen deshalb nicht in die Wurfquoten. Die Dateien werden nur auf diesem Gerät gelesen.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            <FileUp className="h-4 w-4" /> Spielberichte (PDF) wählen
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const fs = [...(e.target.files ?? [])];
              e.target.value = '';
              if (fs.length) void onFiles(fs);
            }}
          />
          {busy && (
            <span className="flex items-center gap-2 text-sm">
              <Spinner /> {busy}
            </span>
          )}
        </div>
        {!data.season.length && <p className="text-sm text-amber-700 dark:text-amber-300">Bitte zuerst unter Einstellungen eine Saison anlegen.</p>}
        {unreadable.length > 0 && <p className="text-sm text-red-700 dark:text-red-300">Diese Dateien konnten auf diesem Gerät nicht gelesen werden: {unreadable.join(', ')}. Bitte den Browser aktualisieren oder ein anderes Gerät verwenden.</p>}
        {failed.length > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">Kein Spielbericht erkannt in: {failed.join(', ')}</p>}

        {items.map((it) => {
          const r = it.report;
          const planned = plannedOf(it);
          const dup = planned ? undefined : duplicateOf(it);
          const own = r.players[it.side];
          const oppName = r[other(it.side)];
          const score = r.result ? `${r.result[it.side]}:${r.result[other(it.side)]}` : '–';
          const timed = eventsConsistent(r, 'home') && eventsConsistent(r, 'away') && r.events.length > 0;
          const fresh = own.filter((p) => plan.get(nameKey(p.first_name, p.last_name))?.isNew).length;
          return (
            <div key={it.key} className={cx('rounded-xl border border-slate-200 p-3 dark:border-slate-800', !it.include && 'opacity-60')}>
              <div className="flex flex-wrap items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--brand))]" checked={it.include} onChange={(e) => update(it.key, { include: e.target.checked })} aria-label={`Spiel gegen ${oppName} übernehmen`} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {fmtDate(r.date)} · {it.side === 'home' ? 'vs.' : '@'} {oppName} <span className="ml-1 tabular-nums">{score}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {r.group ?? 'Spielbericht'}
                    {r.number ? ` · Spielnummer ${r.number}` : ''} · {own.length} Spieler{fresh ? ` (${fresh} neu)` : ''}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {timed ? (
                      <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Spielverlauf vollständig, passt zum Ergebnis
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
                        <TriangleAlert className="h-3.5 w-3.5" /> Spielverlauf nicht lesbar – Tore ohne Spielzeit
                      </span>
                    )}
                    {planned && <span className="text-emerald-700 dark:text-emerald-400">Ergänzt das geplante Spiel vom {fmtDate(planned.kickoff.slice(0, 10))}</span>}
                    {dup && <span className="text-amber-700 dark:text-amber-300">Bereits vorhanden ({fmtDate(dup.kickoff.slice(0, 10))}) – wird sonst doppelt angelegt</span>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className={cx('btn-ghost px-2 py-1 text-xs', it.sideGuessed && 'text-amber-700 dark:text-amber-300')}
                    title="Eigene Mannschaft tauschen"
                    onClick={() => update(it.key, { side: other(it.side), sideGuessed: false })}
                  >
                    <ArrowLeftRight className="h-4 w-4" /> Wir: {r[it.side]}
                  </button>
                  <select className="input w-auto px-2 py-1 text-sm" value={it.seasonId} onChange={(e) => update(it.key, { seasonId: e.target.value })} aria-label="Saison">
                    {data.season.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          );
        })}

        {items.length > 0 && (
          <>
            <Toggle checked={released} onChange={setReleased} label="Für Spieler freigeben" description="Die Spiele erscheinen in der Spieleransicht (Link/QR-Code)." />
            {newPlayers.length > 0 && (
              <p className="text-sm">
                <b>{newPlayers.length} neue Spieler</b> werden angelegt: {newPlayers.map((x) => `${x.p.first_name} ${x.p.last_name}`).join(', ')}. Die Position steht nicht im Spielbericht (Vorgabe „RM“) – bitte im Spielerprofil prüfen, besonders bei Torhütern.
              </p>
            )}
            <p className="text-xs text-slate-500">Vorhandene Spieler werden am Namen erkannt. Offizielle (A–E) werden nicht als Spieler übernommen. Gegentore werden keinem Torhüter zugeordnet und fließen nicht in die Paradequote ein.</p>
          </>
        )}
      </div>
    </Modal>
  );
}
