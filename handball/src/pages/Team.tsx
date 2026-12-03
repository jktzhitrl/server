import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UserPlus, Save, Camera, Trash2, Download, UserX, UserCheck, ListPlus } from 'lucide-react';
import { RosterImportModal } from './RosterImport';
import { useData, useSeason, jerseyIn } from '../lib/data';
import { useAuth, isCoach } from '../lib/auth';
import { save, remove, pull } from '../lib/sync';
import { uuid } from '../lib/db';
import { api } from '../lib/api';
import { personalDataExport } from '../lib/export';
import { POSITIONS, type Player, type Position } from '../../shared/types';
import { playerName } from '../../shared/format';
import { Avatar, Card, Empty, Field, Modal, PageHeader, Segmented, Toggle, toast } from '../components/ui';
import { SeasonSelect } from '../components/SeasonSelect';

export function TeamPage() {
  const data = useData();
  const auth = useAuth();
  const nav = useNavigate();
  const coach = isCoach(auth.role);
  const { seasonId, season } = useSeason(data);
  const [filter, setFilter] = useState<'season' | 'active' | 'all'>('season');
  const [importing, setImporting] = useState(false);

  const inSeason = useMemo(() => new Set(data.season_player.filter((s) => s.season_id === seasonId).map((s) => s.player_id)), [data, seasonId]);
  const list = data.player
    .filter((p) => !p.deleted)
    .filter((p) => (filter === 'season' ? seasonId === 'all' || inSeason.has(p.id) : filter === 'active' ? p.active : true))
    .sort((a, b) => POSITIONS.findIndex((x) => x.key === a.position) - POSITIONS.findIndex((x) => x.key === b.position) || (jerseyIn(data, a.id, seasonId) ?? 999) - (jerseyIn(data, b.id, seasonId) ?? 999));

  return (
    <>
      <PageHeader
        title="Mannschaft"
        subtitle={`${data.team[0]?.name ?? ''}${season ? ` · ${season.name}` : ''}`}
        actions={
          <>
            <SeasonSelect data={data} />
            {coach && (
              <>
                <button className="btn-secondary" onClick={() => setImporting(true)}>
                  <ListPlus className="h-4 w-4" /> Spieler importieren
                </button>
                <Link className="btn-primary" to="/mannschaft/spieler/neu">
                  <UserPlus className="h-4 w-4" /> Spieler anlegen
                </Link>
              </>
            )}
          </>
        }
      />
      <div className="mb-3">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'season', label: 'Saisonkader' },
            { value: 'active', label: 'Aktive' },
            { value: 'all', label: 'Alle' },
          ]}
        />
      </div>
      {list.length === 0 ? (
        <Empty>
          {coach ? (
            <>
              Keine Spieler in dieser Auswahl. Spieler anlegen, einer Saison zuordnen oder{' '}
              <button className="font-semibold text-brand hover:underline" onClick={() => setImporting(true)}>
                Kader aus Spielbericht/Liste importieren
              </button>
              .
            </>
          ) : (
            'Keine Spieler vorhanden.'
          )}
        </Empty>
      ) : (
        POSITIONS.map((pos) => {
          const group = list.filter((p) => p.position === pos.key);
          if (!group.length) return null;
          return (
            <section key={pos.key} className="mb-5">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                {pos.label} ({pos.key})
              </h2>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {group.map((p) => (
                  <button key={p.id} className="card flex items-center gap-3 p-3 text-left hover:border-brand" onClick={() => nav(coach ? `/mannschaft/spieler/${p.id}` : `/spieler/${p.id}`)}>
                    <Avatar photo={p.photo} name={playerName(p)} number={jerseyIn(data, p.id, seasonId)} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{playerName(p)}</div>
                      <div className="text-xs text-slate-500">
                        #{jerseyIn(data, p.id, seasonId) ?? '–'} · {pos.label}
                        {p.nickname ? ` · „${p.nickname}“` : ''}
                      </div>
                    </div>
                    {!p.active && <span className="chip bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400">inaktiv</span>}
                    {seasonId !== 'all' && !inSeason.has(p.id) && <span className="chip bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">nicht in Saison</span>}
                  </button>
                ))}
              </div>
            </section>
          );
        })
      )}
      {importing && <RosterImportModal data={data} defaultSeason={seasonId} onClose={() => setImporting(false)} />}
    </>
  );
}

/** Bild im Browser auf max. 256 px verkleinern und als JPEG (Data-URL) speichern. */
async function resizeImage(file: File, max = 256, quality = 0.8): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
export { resizeImage };

export function PlayerEditPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const data = useData();
  const auth = useAuth();
  const isNew = id === 'neu';
  const existing = !isNew ? data.playerById.get(id!) : undefined;
  const [f, setF] = useState({ first_name: '', last_name: '', nickname: '', jersey_number: '' as string, position: 'RM' as Position, photo: null as string | null, active: 1 as 0 | 1 });
  const [seasons, setSeasons] = useState<Record<string, { member: boolean; jersey: string }>>({});
  const [loaded, setLoaded] = useState<string | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const { seasonId } = useSeason(data);

  useEffect(() => {
    if (!data.loaded) return;
    const key = existing?.id ?? 'neu';
    if (loaded === key) return;
    if (existing) {
      setF({ first_name: existing.first_name, last_name: existing.last_name, nickname: existing.nickname ?? '', jersey_number: existing.jersey_number?.toString() ?? '', position: existing.position, photo: existing.photo, active: existing.active });
    }
    const s: Record<string, { member: boolean; jersey: string }> = {};
    for (const se of data.season) {
      const sp = existing ? data.season_player.find((x) => x.season_id === se.id && x.player_id === existing.id) : undefined;
      s[se.id] = { member: existing ? !!sp : se.id === seasonId, jersey: sp?.jersey_number?.toString() ?? '' };
    }
    setSeasons(s);
    setLoaded(key);
  }, [data, existing, loaded, seasonId]);

  if (!isNew && data.loaded && !existing) return <Empty>Spieler nicht gefunden.</Empty>;

  async function submit() {
    if (!f.first_name.trim() || !f.last_name.trim()) return toast('Vor- und Nachname sind Pflichtfelder.', 'error');
    const pid = existing?.id ?? uuid();
    const jersey = f.jersey_number === '' ? null : Number(f.jersey_number);
    const player: Player = { ...(existing ?? {}), id: pid, first_name: f.first_name.trim(), last_name: f.last_name.trim(), nickname: f.nickname.trim() || null, jersey_number: jersey, position: f.position, photo: f.photo, active: f.active } as Player;
    await save('player', player);
    for (const [sid, s] of Object.entries(seasons)) {
      const rid = `${sid}:${pid}`;
      const prev = data.season_player.find((x) => x.id === rid);
      const sj = s.jersey === '' ? jersey : Number(s.jersey);
      if (s.member && (!prev || prev.jersey_number !== sj || prev.position !== f.position)) await save('season_player', { id: rid, season_id: sid, player_id: pid, jersey_number: sj, position: f.position, deleted: 0 });
      if (!s.member && prev) await remove('season_player', rid);
    }
    toast('Spieler gespeichert');
    nav('/mannschaft');
  }

  return (
    <>
      <PageHeader title={isNew ? 'Spieler anlegen' : playerName(existing)} subtitle="Nur notwendige Daten erfassen (Datensparsamkeit)" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Stammdaten" className="lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Vorname">
              <input className="input" value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} required />
            </Field>
            <Field label="Nachname">
              <input className="input" value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} required />
            </Field>
            <Field label="Spitzname (optional)">
              <input className="input" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} />
            </Field>
            <Field label="Standard-Trikotnummer">
              <input className="input" type="number" min={0} max={999} value={f.jersey_number} onChange={(e) => setF({ ...f, jersey_number: e.target.value })} />
            </Field>
            <Field label="Position">
              <select className="input" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value as Position })}>
                {POSITIONS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label} ({p.key})
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-end">
              <Toggle checked={!!f.active} onChange={(v) => setF({ ...f, active: v ? 1 : 0 })} label="Aktiv" description="Inaktive Spieler bleiben mit allen Statistiken erhalten." />
            </div>
          </div>
          <div className="mt-4">
            <div className="label">Saisonzugehörigkeit</div>
            {data.season.length === 0 ? (
              <p className="text-sm text-slate-500">Noch keine Saison angelegt.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {data.season.map((s) => {
                  const v = seasons[s.id] ?? { member: false, jersey: '' };
                  return (
                    <div key={s.id} className="flex items-center gap-2 rounded-xl border border-slate-200 p-2 dark:border-slate-800">
                      <label className="flex flex-1 items-center gap-2 text-sm font-medium">
                        <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={v.member} onChange={(e) => setSeasons({ ...seasons, [s.id]: { ...v, member: e.target.checked } })} />
                        {s.name}
                      </label>
                      <input
                        className="input w-20 px-2 py-1 text-center"
                        type="number"
                        placeholder={f.jersey_number || 'Nr.'}
                        title="Trikotnummer in dieser Saison (leer = Standardnummer)"
                        value={v.jersey}
                        disabled={!v.member}
                        onChange={(e) => setSeasons({ ...seasons, [s.id]: { ...v, jersey: e.target.value } })}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-1 text-xs text-slate-500">Nummernwechsel ändern keine historischen Spiele – im Spielkader wird die Nummer am Spieltag gespeichert.</p>
          </div>
        </Card>
        <Card title="Profilbild (optional)">
          <div className="flex flex-col items-center gap-3">
            <Avatar photo={f.photo} name={f.first_name || '?'} number={f.jersey_number ? Number(f.jersey_number) : null} size={120} />
            <label className="btn-secondary cursor-pointer">
              <Camera className="h-4 w-4" /> Bild wählen
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const url = await resizeImage(file);
                  if (url.length > 200_000) return toast('Bild ist zu groß.', 'error');
                  setF({ ...f, photo: url });
                }}
              />
            </label>
            {f.photo && (
              <button className="btn-ghost text-xs" onClick={() => setF({ ...f, photo: null })}>
                Bild entfernen
              </button>
            )}
            <p className="text-center text-xs text-slate-500">Wird auf 256 px verkleinert. Nur mit Einverständnis des Spielers hochladen.</p>
          </div>
        </Card>
      </div>

      {existing && (
        <Card title="Datenschutz" className="mt-4" subtitle="Rechte der betroffenen Person (DSGVO)">
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => personalDataExport(data, existing.id)}>
              <Download className="h-4 w-4" /> Personenbezogene Daten exportieren
            </button>
            <button className="btn-secondary" onClick={async () => { await save('player', { ...existing, active: existing.active ? 0 : 1 }); toast(existing.active ? 'Spieler deaktiviert' : 'Spieler aktiviert'); }}>
              {existing.active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />} {existing.active ? 'Deaktivieren (Austritt)' : 'Reaktivieren'}
            </button>
            <button className="btn-ghost text-red-600" onClick={() => setPurgeOpen(true)}>
              <Trash2 className="h-4 w-4" /> Endgültig löschen
            </button>
          </div>
        </Card>
      )}

      <div className="no-print sticky bottom-20 z-10 mt-4 flex justify-end gap-2 rounded-2xl bg-white/90 p-3 shadow-lg backdrop-blur dark:bg-slate-900/90 lg:bottom-4">
        <button className="btn-secondary" onClick={() => nav(-1)}>
          Abbrechen
        </button>
        <button className="btn-primary" onClick={() => void submit()}>
          <Save className="h-4 w-4" /> Speichern
        </button>
      </div>

      <Modal
        open={purgeOpen}
        onClose={() => setPurgeOpen(false)}
        title="Spieler endgültig löschen?"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPurgeOpen(false)}>
              Abbrechen
            </button>
            <button
              className="btn-danger"
              onClick={async () => {
                try {
                  await api(`/api/players/${existing!.id}/purge`, { method: 'POST' });
                  await pull();
                  toast('Personenbezogene Daten gelöscht');
                  nav('/mannschaft');
                } catch (e) {
                  toast((e as Error).message + ' (Löschen ist nur online möglich)', 'error');
                }
              }}
            >
              Endgültig löschen
            </button>
          </>
        }
      >
        <p className="text-sm">
          Name, Spitzname, Trikotnummer und Bild werden unwiderruflich gelöscht. Die erfassten Aktionen bleiben <b>anonym</b> erhalten, damit Spielstände und Mannschaftsstatistiken korrekt bleiben. Für einen
          normalen Mannschaftsaustritt genügt „Deaktivieren“ – dann bleiben die historischen Statistiken des Spielers erhalten.
        </p>
        {auth.role !== 'admin' && <p className="mt-2 text-xs text-slate-500">Hinweis: Vorher personenbezogene Daten exportieren, falls angefordert.</p>}
      </Modal>
    </>
  );
}
