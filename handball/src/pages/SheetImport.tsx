import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Data } from '../lib/data';
import { useAuth } from '../lib/auth';
import { saveMany } from '../lib/sync';
import { deviceId, uuid } from '../lib/db';
import { playerName } from '../../shared/format';
import type { Game } from '../../shared/types';
import { applySheet, currentSheet, missed7m, sheetNote, type SheetGkRow } from '../../shared/sheet-import';
import { Modal, toast } from '../components/ui';

interface FieldInput {
  misses: string;
  steals: string;
  turnovers: string;
}

const num = (s: string) => (s.trim() === '' ? 0 : Number(s));

/** Statistikbogen (Papier) für ein aus dem Spielbericht übernommenes Spiel nachtragen. */
export function SheetImportModal({ data, game, onClose }: { data: Data; game: Game; onClose: () => void }) {
  const auth = useAuth();
  const events = useMemo(() => data.idx.eventsByGame.get(game.id) ?? [], [data, game.id]);
  const roster = useMemo(
    () =>
      (data.idx.rosterByGame.get(game.id) ?? [])
        .filter((r) => !r.deleted)
        .map((r) => ({ r, p: data.playerById.get(r.player_id) }))
        .sort((a, b) => (a.r.jersey_number ?? 999) - (b.r.jersey_number ?? 999)),
    [data, game.id],
  );
  const stats = useMemo(() => {
    const m = new Map<string, { goals: number; goals7: number; att7: number }>();
    for (const e of events) {
      if (e.deleted || !e.player_id) continue;
      const s = m.get(e.player_id) ?? { goals: 0, goals7: 0, att7: 0 };
      if (e.type === 'goal') {
        s.goals++;
        if (e.situation === '7m') (s.goals7++, s.att7++);
      } else if (e.type === 'miss' && e.situation === '7m') s.att7++;
      m.set(e.player_id, s);
    }
    return m;
  }, [events]);
  const conceded = events.filter((e) => !e.deleted && e.type === 'gk_conceded').length;

  const initial = useMemo(() => currentSheet(events), [events]);
  const m7 = useMemo(() => missed7m(events), [events]);
  const [field, setField] = useState<Record<string, FieldInput>>(() => {
    const o: Record<string, FieldInput> = {};
    for (const { r } of roster) {
      const cur = initial.field.find((f) => f.player_id === r.player_id);
      const m7own = m7.get(r.player_id) ?? 0;
      o[r.player_id] = { misses: cur?.misses ? String(cur.misses) : m7own ? String(m7own) : '', steals: cur?.steals ? String(cur.steals) : '', turnovers: cur?.turnovers ? String(cur.turnovers) : '' };
    }
    return o;
  });
  const [gk, setGk] = useState<{ player_id: string; saves: string; faced: string }[]>(() => {
    const rows = initial.gk.map((g: SheetGkRow) => ({ player_id: g.player_id, saves: String(g.saves), faced: String(g.faced) }));
    if (rows.length) return rows;
    const keepers = roster.filter((x) => x.p?.position === 'TW' || x.r.position === 'TW');
    return (keepers.length ? keepers : [{ r: { player_id: '' } }]).map((x) => ({ player_id: x.r.player_id, saves: '', faced: '' }));
  });
  const [busy, setBusy] = useState(false);

  const setF = (id: string, k: keyof FieldInput, v: string) => setField((f) => ({ ...f, [id]: { ...f[id], [k]: v.replace(/\D/g, '').slice(0, 3) } }));
  const nameOf = (id: string) => playerName(data.playerById.get(id));

  const values = {
    field: Object.entries(field).map(([player_id, v]) => ({ player_id, misses: num(v.misses), steals: num(v.steals), turnovers: num(v.turnovers) })),
    gk: gk.filter((g) => g.player_id).map((g) => ({ player_id: g.player_id, saves: num(g.saves), faced: num(g.faced) })),
  };
  const preview = applySheet(game.id, events, values, { newId: uuid, now: new Date().toISOString(), createdBy: auth.user?.id ?? null, deviceId: deviceId() }, nameOf);
  const sumGoals = roster.reduce((a, { r }) => a + (stats.get(r.player_id)?.goals ?? 0), 0);
  const sumMisses = values.field.reduce((a, f) => a + f.misses, 0);
  const sumSaves = values.gk.reduce((a, g) => a + g.saves, 0);
  const sumFaced = values.gk.reduce((a, g) => a + g.faced, 0);

  const submit = async () => {
    if (preview.errors.length) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const res = applySheet(game.id, events, values, { newId: uuid, now, createdBy: auth.user?.id ?? null, deviceId: deviceId() }, nameOf);
      await saveMany([...res.rows.map((row) => ({ entity: 'event' as const, row })), { entity: 'game' as const, row: { ...game, notes: sheetNote(game.notes) } as Game }]);
      toast('Statistikbogen übernommen');
      onClose();
    } catch {
      toast('Speichern fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  };

  const small = 'input w-16 px-2 py-1 text-center tabular-nums';
  return (
    <Modal
      open
      wide
      onClose={() => !busy && onClose()}
      title="Statistikbogen nachtragen"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose} disabled={busy}>
            Abbrechen
          </button>
          <button className="btn-primary" disabled={busy || preview.errors.length > 0} onClick={() => void submit()}>
            Übernehmen
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Tore, 7m und Strafen stammen aus dem Spielbericht. Trage hier die <b>Fehlwürfe</b> wie auf dem Bogen ein (inklusive vergebener 7m), dazu Ballgewinne, technische Fehler und die Torhüterwerte. Danach zählt das Spiel in der Wurfquote.
        </p>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="table-base">
            <thead>
              <tr>
                <th>Nr</th>
                <th>Spieler</th>
                <th className="text-center">Tore</th>
                <th className="text-center">Fehlwürfe</th>
                <th className="text-center">Wurfquote</th>
                <th className="text-center">Ballgewinne</th>
                <th className="text-center">Techn. Fehler</th>
              </tr>
            </thead>
            <tbody>
              {roster.map(({ r, p }) => {
                const s = stats.get(r.player_id) ?? { goals: 0, goals7: 0, att7: 0 };
                const v = field[r.player_id];
                const misses = num(v.misses);
                const bad = misses < (m7.get(r.player_id) ?? 0);
                return (
                  <tr key={r.player_id}>
                    <td className="tabular-nums text-slate-500">{r.jersey_number ?? ''}</td>
                    <td className="font-semibold">{playerName(p)}</td>
                    <td className="text-center tabular-nums">
                      {s.goals}
                      {s.att7 > 0 && <span className="ml-1 text-xs text-slate-500">({s.goals7}/{s.att7} 7m)</span>}
                    </td>
                    <td className="text-center">
                      <input className={small + (bad ? ' border-red-500' : '')} inputMode="numeric" value={v.misses} onChange={(e) => setF(r.player_id, 'misses', e.target.value)} aria-label={`Fehlwürfe ${playerName(p)}`} />
                    </td>
                    <td className="text-center tabular-nums text-slate-500">{s.goals + misses > 0 ? `${s.goals}/${s.goals + misses}` : '–'}</td>
                    <td className="text-center">
                      <input className={small} inputMode="numeric" value={v.steals} onChange={(e) => setF(r.player_id, 'steals', e.target.value)} aria-label={`Ballgewinne ${playerName(p)}`} />
                    </td>
                    <td className="text-center">
                      <input className={small} inputMode="numeric" value={v.turnovers} onChange={(e) => setF(r.player_id, 'turnovers', e.target.value)} aria-label={`Technische Fehler ${playerName(p)}`} />
                    </td>
                  </tr>
                );
              })}
              <tr className="font-semibold">
                <td />
                <td>Summe</td>
                <td className="text-center tabular-nums">{sumGoals}</td>
                <td className="text-center tabular-nums">{sumMisses}</td>
                <td className="text-center tabular-nums text-slate-500">{sumGoals + sumMisses > 0 ? `${sumGoals}/${sumGoals + sumMisses}` : '–'}</td>
                <td className="text-center tabular-nums">{values.field.reduce((a, f) => a + f.steals, 0)}</td>
                <td className="text-center tabular-nums">{values.field.reduce((a, f) => a + f.turnovers, 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <div className="label mb-1">Torhüter</div>
          <div className="space-y-2">
            {gk.map((g, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select className="input w-56" value={g.player_id} onChange={(e) => setGk((x) => x.map((y, j) => (j === i ? { ...y, player_id: e.target.value } : y)))} aria-label="Torhüter">
                  <option value="">Torhüter wählen …</option>
                  {roster.map(({ r, p }) => (
                    <option key={r.player_id} value={r.player_id}>
                      {r.jersey_number ?? ''} {playerName(p)}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1 text-sm">
                  Paraden
                  <input className={small} inputMode="numeric" value={g.saves} onChange={(e) => setGk((x) => x.map((y, j) => (j === i ? { ...y, saves: e.target.value.replace(/\D/g, '').slice(0, 3) } : y)))} aria-label="Paraden" />
                </label>
                <span className="text-slate-400">/</span>
                <label className="flex items-center gap-1 text-sm">
                  Würfe aufs Tor
                  <input className={small} inputMode="numeric" value={g.faced} onChange={(e) => setGk((x) => x.map((y, j) => (j === i ? { ...y, faced: e.target.value.replace(/\D/g, '').slice(0, 3) } : y)))} aria-label="Würfe aufs Tor" />
                </label>
                <span className="text-sm tabular-nums text-slate-500">{num(g.faced) > 0 ? `${((num(g.saves) / num(g.faced)) * 100).toFixed(1).replace('.', ',')} %` : ''}</span>
                {gk.length > 1 && (
                  <button className="btn-ghost px-2 py-1" onClick={() => setGk((x) => x.filter((_, j) => j !== i))} aria-label="Torhüter entfernen">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            {gk.length < 3 && (
              <button className="btn-ghost px-2 py-1 text-sm" onClick={() => setGk((x) => [...x, { player_id: '', saves: '', faced: '' }])}>
                <Plus className="h-4 w-4" /> Torhüter
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Wie auf dem Bogen, z. B. „17/48“ = 17 Paraden bei 48 Würfen aufs Tor. Gegentore im Spiel: {conceded}, den Torhütern zugeordnet: {Math.max(0, sumFaced - sumSaves)}.
          </p>
        </div>

        {preview.errors.length > 0 && (
          <ul className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-300">
            {preview.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <p className="text-xs text-slate-500">Der Zeitpunkt der nachgetragenen Werte ist nicht bekannt: Sie zählen in allen Summen und Quoten, aber nicht in Halbzeit- und Abschnittsvergleichen. Erneutes Nachtragen ersetzt die bisherigen Werte.</p>
      </div>
    </Modal>
  );
}
