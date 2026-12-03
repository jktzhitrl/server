import { useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, FileUp, Users } from 'lucide-react';
import type { Data } from '../lib/data';
import { saveMany } from '../lib/sync';
import { uuid } from '../lib/db';
import { POSITIONS, type Position } from '../../shared/types';
import { joinPdfItems, nameKey, parseRosterText, rosterLines, type ParsedPlayer } from '../../shared/roster-import';
import { Modal, Spinner, cx, toast } from '../components/ui';

interface Row extends ParsedPlayer {
  key: string;
  include: boolean;
  pos: Position;
  posGuessed: boolean;
}

/** Liest den Text eines PDFs (z. B. Spielbericht) im Browser aus – ohne externe Dienste. */
export async function pdfToText(file: File): Promise<string> {
  // "legacy"-Build: enthält Polyfills für Safari/iPadOS (der Standard-Build nutzt sehr neue JS-Funktionen)
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { default: workerUrl } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const items = content.items
      .filter((it): it is Extract<typeof it, { str: string }> => 'str' in it)
      .map((it) => ({ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number, w: it.width }));
    pages.push(joinPdfItems(items));
  }
  await doc.cleanup();
  return pages.join('\n\n\n');
}

export function RosterImportModal({ data, defaultSeason, onClose }: { data: Data; defaultSeason: string; onClose: () => void }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [blocks, setBlocks] = useState<Set<number>>(new Set([0]));
  const [seasonId, setSeasonId] = useState(defaultSeason !== 'all' ? defaultSeason : data.season[0]?.id ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const existing = useMemo(() => {
    const m = new Map<string, (typeof data.player)[number]>();
    for (const p of data.player) if (!p.deleted) m.set(nameKey(p.first_name, p.last_name), p);
    return m;
  }, [data.player]);
  const inSeason = useMemo(() => new Map(data.season_player.filter((s) => s.season_id === seasonId).map((s) => [s.player_id, s])), [data.season_player, seasonId]);

  const analyse = (t: string) => {
    setText(t);
    const parsed = parseRosterText(t);
    const lines = rosterLines(t);
    const team = data.team[0];
    const teamWords = [team?.name, team?.short_name].filter(Boolean).map((s) => s!.toLowerCase());
    const blockIds = [...new Set(parsed.map((p) => p.block))];
    // Eigene Mannschaft erraten: Mannschaftsname direkt vor der Liste, sonst die Liste mit den meisten bekannten Spielern
    let ownBlock = blockIds[0] ?? 0;
    let best = -1;
    blockIds.forEach((b, idx) => {
      const first = parsed.find((p) => p.block === b)!;
      const prevEnd = idx > 0 ? parsed.filter((p) => p.block === blockIds[idx - 1]).at(-1)!.line : 0;
      const header = lines.slice(prevEnd, first.line - 1).join(' ').toLowerCase();
      const known = parsed.filter((p) => p.block === b && existing.has(nameKey(p.first_name, p.last_name))).length;
      const score = (teamWords.some((w) => w.length > 2 && header.includes(w)) ? 1000 : 0) + known;
      if (score > best) {
        best = score;
        ownBlock = b;
      }
    });
    setBlocks(new Set([ownBlock]));
    setRows(
      parsed.map((p, i) => {
        const ex = existing.get(nameKey(p.first_name, p.last_name));
        return { ...p, key: `${i}`, include: true, pos: p.position ?? ex?.position ?? 'RM', posGuessed: !p.position && !ex };
      }),
    );
  };

  const onFile = async (file: File) => {
    setBusy('PDF wird gelesen …');
    try {
      const t = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') ? await pdfToText(file) : await file.text();
      analyse(t);
      if (!parseRosterText(t).length) toast('In der Datei wurden keine Spieler erkannt. Du kannst den Text auch kopieren und einfügen.', 'info', undefined, 6000);
    } catch {
      toast('Die Datei konnte nicht gelesen werden.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const visible = rows.filter((r) => blocks.has(r.block));
  const blockIds = [...new Set(rows.map((r) => r.block))];
  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const status = (r: Row) => {
    const ex = existing.get(nameKey(r.first_name, r.last_name));
    if (!ex) return { kind: 'new' as const, label: 'neu' };
    if (seasonId && !inSeason.has(ex.id)) return { kind: 'assign' as const, label: 'vorhanden → Saison zuordnen', player: ex };
    return { kind: 'exists' as const, label: 'bereits im Kader', player: ex };
  };
  const chosen = visible.filter((r) => r.include && r.first_name.trim() && r.last_name.trim());
  const toCreate = chosen.filter((r) => status(r).kind === 'new');
  const toAssign = chosen.filter((r) => status(r).kind === 'assign');
  const jerseyCount = new Map<number, number>();
  for (const r of chosen) if (r.jersey) jerseyCount.set(r.jersey, (jerseyCount.get(r.jersey) ?? 0) + 1);

  const submit = async () => {
    setBusy('Speichere …');
    try {
      const items: { entity: 'player' | 'season_player'; row: { id: string } & Record<string, unknown> }[] = [];
      for (const r of toCreate) {
        const id = uuid();
        items.push({ entity: 'player', row: { id, first_name: r.first_name.trim(), last_name: r.last_name.trim(), nickname: null, jersey_number: r.jersey, position: r.pos, photo: null, active: 1 } });
        if (seasonId) items.push({ entity: 'season_player', row: { id: `${seasonId}:${id}`, season_id: seasonId, player_id: id, jersey_number: r.jersey, position: r.pos, deleted: 0 } });
      }
      for (const r of toAssign) {
        const p = status(r).player!;
        items.push({ entity: 'season_player', row: { id: `${seasonId}:${p.id}`, season_id: seasonId, player_id: p.id, jersey_number: r.jersey ?? p.jersey_number, position: p.position, deleted: 0 } });
      }
      await saveMany(items);
      toast(`${toCreate.length} Spieler angelegt${toAssign.length ? `, ${toAssign.length} der Saison zugeordnet` : ''}`);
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
      title="Spieler importieren"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose} disabled={!!busy}>
            Abbrechen
          </button>
          <button className="btn-primary" disabled={!!busy || toCreate.length + toAssign.length === 0} onClick={() => void submit()}>
            <Users className="h-4 w-4" />
            {toCreate.length} anlegen{toAssign.length ? ` · ${toAssign.length} zuordnen` : ''}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Kader aus dem Spielbericht, von der Liga-Seite oder aus einer Excel-Liste kopieren und einfügen – oder den Spielbericht als PDF wählen. Erkannt werden Zeilen wie „7 Mustermann, Max“, „#7 Max Mustermann (RL)“ oder „7;Max;Mustermann;TW“. Die Datei wird nur auf diesem Gerät gelesen.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            <FileUp className="h-4 w-4" /> Spielbericht (PDF) oder Textdatei wählen
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf,.txt,.csv,text/plain,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void onFile(f);
            }}
          />
          {busy && (
            <span className="flex items-center gap-2 text-sm">
              <Spinner /> {busy}
            </span>
          )}
        </div>
        <textarea className="input min-h-[120px] font-mono text-xs" placeholder={'Hier einfügen, z. B.\n1 Becker, Jonas TW\n7 Schulz, Felix\n10 Braun, Niklas'} value={text} onChange={(e) => analyse(e.target.value)} aria-label="Spielerliste einfügen" />

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="label">Saison zuordnen</span>
                <select className="input w-auto" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
                  {data.season.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="">keiner Saison zuordnen</option>
                </select>
              </label>
              {blockIds.length > 1 && (
                <div>
                  <span className="label">Erkannte Listen (eigene Mannschaft wählen)</span>
                  <div className="flex flex-wrap gap-2">
                    {blockIds.map((b) => {
                      const list = rows.filter((r) => r.block === b);
                      const on = blocks.has(b);
                      return (
                        <button
                          key={b}
                          className={cx('chip px-3 py-1.5', on ? 'bg-brand text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}
                          aria-pressed={on}
                          onClick={() => {
                            const n = new Set(blocks);
                            if (on) n.delete(b);
                            else n.add(b);
                            setBlocks(n);
                          }}
                        >
                          Liste {b + 1}: {list.slice(0, 2).map((r) => r.last_name).join(', ')}
                          {list.length > 2 ? ' …' : ''} ({list.length})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            {!data.season.length && <p className="text-xs text-amber-700 dark:text-amber-300">Noch keine Saison angelegt – die Spieler werden ohne Saisonzuordnung gespeichert.</p>}

            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="table-base">
                <thead>
                  <tr>
                    <th className="w-8" aria-label="Übernehmen" />
                    <th>Nr.</th>
                    <th>Vorname</th>
                    <th aria-label="Tauschen" />
                    <th>Nachname</th>
                    <th>Position</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => {
                    const st = status(r);
                    const dupJersey = r.include && r.jersey !== null && (jerseyCount.get(r.jersey) ?? 0) > 1;
                    return (
                      <tr key={r.key} className={cx(!r.include && 'opacity-50')} title={`Erkannt aus: ${r.raw}`}>
                        <td>
                          <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--brand))]" checked={r.include} disabled={st.kind === 'exists'} onChange={(e) => update(r.key, { include: e.target.checked })} aria-label={`${r.first_name} ${r.last_name} übernehmen`} />
                        </td>
                        <td>
                          <input className={cx('input w-16 px-2 py-1', dupJersey && 'border-amber-500')} type="number" min={1} max={99} value={r.jersey ?? ''} onChange={(e) => update(r.key, { jersey: e.target.value ? Math.min(99, Math.max(1, Number(e.target.value))) : null })} aria-label="Rückennummer" />
                        </td>
                        <td>
                          <input className="input min-w-[7rem] px-2 py-1" value={r.first_name} maxLength={60} onChange={(e) => update(r.key, { first_name: e.target.value })} aria-label="Vorname" />
                        </td>
                        <td>
                          <button className="btn-ghost p-1" title="Vor- und Nachname tauschen" aria-label="Vor- und Nachname tauschen" onClick={() => update(r.key, { first_name: r.last_name, last_name: r.first_name })}>
                            <ArrowLeftRight className="h-4 w-4" />
                          </button>
                        </td>
                        <td>
                          <input className="input min-w-[7rem] px-2 py-1" value={r.last_name} maxLength={60} onChange={(e) => update(r.key, { last_name: e.target.value })} aria-label="Nachname" />
                        </td>
                        <td>
                          <select className={cx('input w-auto px-2 py-1', r.posGuessed && 'border-amber-500')} value={r.pos} disabled={st.kind !== 'new'} onChange={(e) => update(r.key, { pos: e.target.value as Position, posGuessed: false })} aria-label="Position" title={r.posGuessed ? 'Position nicht erkannt – bitte prüfen' : undefined}>
                            {POSITIONS.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.key} – {p.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="whitespace-nowrap text-xs">
                          <span className={cx('chip', st.kind === 'new' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : st.kind === 'assign' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400')}>{st.label}</span>
                          {dupJersey && <span className="ml-1 text-amber-700 dark:text-amber-300">Nr. doppelt</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {visible.some((r) => r.posGuessed && r.include) && <p className="text-xs text-amber-700 dark:text-amber-300">Orange markierte Positionen wurden nicht erkannt (Vorgabe „RM“) – bitte prüfen. Sie lassen sich auch später im Spielerprofil ändern.</p>}
            <p className="text-xs text-slate-500">Vorhandene Spieler werden am Namen erkannt und nicht doppelt angelegt. Fährst du mit der Maus über eine Zeile, siehst du den erkannten Originaltext.</p>
          </>
        )}
        {text.trim() && rows.length === 0 && !busy && <p className="text-sm text-amber-700 dark:text-amber-300">Keine Spieler erkannt. Jede Zeile sollte einen Namen enthalten, idealerweise mit Rückennummer davor.</p>}
      </div>
    </Modal>
  );
}
