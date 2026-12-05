import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Link2, LogOut, Moon, Plus, QrCode, Sun, Trash2, Upload, Ban, KeyRound, UserPlus, Database, FlaskConical, Palette, CalendarRange, ListChecks, Users, ShieldCheck } from 'lucide-react';
import { useData, settingValue, appSubtitle, DEFAULT_UI, type UiSettings, DEFAULT_LIVE, DEFAULT_LEADERBOARD, type LiveSettings, type LeaderboardSettings } from '../lib/data';
import { useAuth, logout } from '../lib/auth';
import { api, ApiError } from '../lib/api';
import { save, remove, pull } from '../lib/sync';
import { uuid } from '../lib/db';
import { downloadBackup, parseBackup, restoreBackup, bulkUpload, exportCsv, exportXlsx, rawEventTable, playerStatsTable, teamStatsTable, gamesTable, type Table } from '../lib/export';
import { resizeImage } from './Team';
import { useTheme } from '../components/Layout';
import { Card, Field, Modal, PageHeader, Toggle, toast, Spinner, cx, Icon } from '../components/ui';
import { ACTIONS, GROUP_LABELS } from '../../shared/actions';
import { generateDemoData } from '../../shared/demo';
import { computePlayerStats, computeTeamStats } from '../../shared/stats';
import { fmtDate } from '../../shared/format';
import type { Coach, Season, ShareLink, Team } from '../../shared/types';

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Unbekannter Fehler');

const SECTIONS = [
  { id: 'mannschaft', label: 'Mannschaft', icon: Palette },
  { id: 'saisons', label: 'Saisons', icon: CalendarRange },
  { id: 'aktionen', label: 'Aktionen & Live', icon: ListChecks },
  { id: 'freigabe', label: 'Spielerzugang', icon: Link2 },
  { id: 'konten', label: 'Konten', icon: Users },
  { id: 'daten', label: 'Export & Sicherung', icon: Database },
  { id: 'demo', label: 'Beispieldaten', icon: FlaskConical },
] as const;

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Einstellungen" subtitle="Nur für Trainer und Betreuer sichtbar" />
      <nav className="no-print mb-4 flex gap-2 overflow-x-auto pb-1">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#/einstellungen`} onClick={(e) => { e.preventDefault(); document.getElementById(`set-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="chip whitespace-nowrap py-1.5">
            <s.icon className="h-3.5 w-3.5" /> {s.label}
          </a>
        ))}
      </nav>
      <div className="space-y-4">
        <Section id="mannschaft"><TeamSettings /></Section>
        <Section id="saisons"><SeasonSettings /></Section>
        <Section id="aktionen"><ActionSettings /></Section>
        <Section id="freigabe"><ShareSettings /></Section>
        <Section id="konten"><AccountSettings /></Section>
        <Section id="daten"><DataSettings /></Section>
        <Section id="demo"><DemoSettings /></Section>
      </div>
    </>
  );
}

const Section = ({ id, children }: { id: string; children: ReactNode }) => (
  <section id={`set-${id}`} className="scroll-mt-20">
    {children}
  </section>
);

// ---------------------------------------------------------------------------
function TeamSettings() {
  const data = useData();
  const team = data.team[0];
  const [f, setF] = useState<Team | null>(null);
  const savedSubtitle = appSubtitle(data);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const sub = subtitle ?? savedSubtitle;
  const [dark, toggleTheme] = useTheme();
  useEffect(() => {
    if (team && !f) setF(team);
  }, [team, f]);
  if (!f) return <Card title="Mannschaft"><Spinner /></Card>;
  const subDirty = sub.trim() !== savedSubtitle;
  const dirty = JSON.stringify(f) !== JSON.stringify(team) || subDirty;
  return (
    <Card title="Mannschaft & Darstellung">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mannschaftsname">
          <input className="input" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Kurzname" hint="Für Diagramme und kleine Bildschirme">
          <input className="input" value={f.short_name} maxLength={20} onChange={(e) => setF({ ...f, short_name: e.target.value })} />
        </Field>
        <Field label="Untertitel" hint={`Steht unter dem Mannschaftsnamen, z. B. „1. Männer Statistik“ (Standard: ${DEFAULT_UI.subtitle})`}>
          <input className="input" value={sub} maxLength={40} onChange={(e) => setSubtitle(e.target.value)} placeholder={DEFAULT_UI.subtitle} />
        </Field>
        <Field label="Vereinsfarbe 1">
          <div className="flex items-center gap-2">
            <input type="color" className="h-10 w-14 cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700" value={f.primary_color} onChange={(e) => setF({ ...f, primary_color: e.target.value })} />
            <input className="input" value={f.primary_color} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && setF({ ...f, primary_color: e.target.value })} />
          </div>
        </Field>
        <Field label="Vereinsfarbe 2">
          <div className="flex items-center gap-2">
            <input type="color" className="h-10 w-14 cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700" value={f.secondary_color} onChange={(e) => setF({ ...f, secondary_color: e.target.value })} />
            <input className="input" value={f.secondary_color} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && setF({ ...f, secondary_color: e.target.value })} />
          </div>
        </Field>
        <Field label="Vereinslogo" hint="Wird verkleinert gespeichert (max. 256 px)">
          <div className="flex items-center gap-3">
            {f.logo ? <img src={f.logo} alt="Logo" className="h-12 w-12 rounded-lg object-contain" /> : <div className="grid h-12 w-12 place-items-center rounded-lg bg-slate-100 text-xs text-slate-400 dark:bg-slate-800">kein</div>}
            <label className="btn-secondary cursor-pointer">
              <Upload className="h-4 w-4" /> Hochladen
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    setF({ ...f, logo: await resizeImage(file, 256, 0.85) });
                  } catch {
                    toast('Bild konnte nicht gelesen werden', 'error');
                  }
                  e.target.value = '';
                }}
              />
            </label>
            {f.logo && (
              <button className="btn-ghost" onClick={() => setF({ ...f, logo: null })}>
                Entfernen
              </button>
            )}
          </div>
        </Field>
        <Field label="Darstellung" hint="Gilt nur für dieses Gerät">
          <button className="btn-secondary" onClick={toggleTheme}>
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {dark ? 'Hellen Modus verwenden' : 'Dunklen Modus verwenden'}
          </button>
        </Field>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          className="btn-primary"
          disabled={!dirty || !f.name.trim() || !/^#[0-9a-fA-F]{6}$/.test(f.primary_color) || !/^#[0-9a-fA-F]{6}$/.test(f.secondary_color)}
          onClick={async () => {
            if (JSON.stringify(f) !== JSON.stringify(team)) await save('team', { ...f, name: f.name.trim(), short_name: f.short_name.trim() });
            if (subDirty) {
              const ui: UiSettings = { ...settingValue<UiSettings>(data.setting, 'ui', DEFAULT_UI), subtitle: sub.trim() || DEFAULT_UI.subtitle };
              await save('setting', { id: 'ui', value: JSON.stringify(ui) });
              setSubtitle(null);
            }
            toast('Mannschaft gespeichert');
          }}
        >
          Speichern
        </button>
        {dirty && (
          <button className="btn-ghost" onClick={() => (setF(team), setSubtitle(null))}>
            Verwerfen
          </button>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
function SeasonSettings() {
  const data = useData();
  const [edit, setEdit] = useState<Season | null>(null);
  const gamesPer = (id: string) => data.game.filter((g) => g.season_id === id).length;
  const newSeason = (): Season => {
    const now = new Date();
    const y = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    return { id: uuid(), name: `${y}/${String(y + 1).slice(2)}`, start_date: `${y}-07-01`, end_date: `${y + 1}-06-30`, split_date: null };
  };
  return (
    <Card
      title="Saisons"
      subtitle="Spieler können mehreren Saisons zugeordnet werden; historische Daten bleiben erhalten."
      actions={
        <button className="btn-secondary" onClick={() => setEdit(newSeason())}>
          <Plus className="h-4 w-4" /> Saison
        </button>
      }
    >
      {data.season.length === 0 ? (
        <p className="text-sm text-slate-500">Noch keine Saison angelegt. Lege zuerst eine Saison an, bevor du Spiele erfasst.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.season.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{s.name}</div>
                <div className="text-xs text-slate-500">
                  {fmtDate(s.start_date)} – {fmtDate(s.end_date)}
                  {s.split_date ? ` · Rückrunde ab ${fmtDate(s.split_date)}` : ''} · {gamesPer(s.id)} Spiele · {data.season_player.filter((sp) => sp.season_id === s.id).length} Spieler
                </div>
              </div>
              <button className="btn-ghost" onClick={() => setEdit(s)}>
                Bearbeiten
              </button>
            </li>
          ))}
        </ul>
      )}
      {edit && <SeasonModal season={edit} games={gamesPer(edit.id)} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function SeasonModal({ season, games, onClose }: { season: Season; games: number; onClose: () => void }) {
  const [f, setF] = useState(season);
  const valid = f.name.trim() && f.start_date && f.end_date && f.start_date <= f.end_date && (!f.split_date || (f.split_date >= f.start_date && f.split_date <= f.end_date));
  return (
    <Modal
      open
      onClose={onClose}
      title="Saison"
      footer={
        <>
          {games === 0 && season.rev !== undefined && (
            <button
              className="btn-danger mr-auto"
              onClick={async () => {
                await remove('season', f.id);
                toast('Saison gelöscht');
                onClose();
              }}
            >
              <Trash2 className="h-4 w-4" /> Löschen
            </button>
          )}
          <button className="btn-ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button
            className="btn-primary"
            disabled={!valid}
            onClick={async () => {
              await save('season', { ...f, name: f.name.trim(), split_date: f.split_date || null });
              toast('Saison gespeichert');
              onClose();
            }}
          >
            Speichern
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Bezeichnung">
          <input className="input" value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <div />
        <Field label="Beginn">
          <input className="input" type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} />
        </Field>
        <Field label="Ende">
          <input className="input" type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} />
        </Field>
        <Field label="Beginn der Rückrunde (optional)" hint="Für den Vergleich Hin- vs. Rückrunde. Ohne Angabe wird die Saison nach Spielanzahl geteilt.">
          <input className="input" type="date" value={f.split_date ?? ''} onChange={(e) => setF({ ...f, split_date: e.target.value || null })} />
        </Field>
      </div>
      {games > 0 && <p className="mt-3 text-xs text-slate-500">Diese Saison enthält {games} Spiele und kann daher nicht gelöscht werden.</p>}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
function ActionSettings() {
  const data = useData();
  const live = settingValue<LiveSettings>(data.setting, 'live', DEFAULT_LIVE);
  const lb = settingValue<LeaderboardSettings>(data.setting, 'leaderboard', DEFAULT_LEADERBOARD);
  const byId = new Map(data.action_type.map((a) => [a.id, a]));
  const enabled = (key: string) => {
    const t = byId.get(key);
    return t ? t.enabled === 1 : !!ACTIONS.find((a) => a.key === key)?.defaultEnabled;
  };
  const saveLive = (patch: Partial<LiveSettings>) => save('setting', { id: 'live', value: JSON.stringify({ ...live, ...patch }) });
  const groups = [...new Set(ACTIONS.map((a) => a.group))];

  return (
    <Card title="Erfasste Aktionen & Live-Erfassung" subtitle="Deaktivierte Aktionen erscheinen nicht in der Live-Erfassung. Bereits erfasste Daten bleiben erhalten.">
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Toggle checked={live.haptic} onChange={(v) => saveLive({ haptic: v })} label="Vibration" description="Haptische Rückmeldung (falls unterstützt)" />
        <Toggle checked={live.wakeLock} onChange={(v) => saveLive({ wakeLock: v })} label="Bildschirm anlassen" description="Verhindert Standby während der Erfassung" />
        <Toggle checked={live.keepSelection} onChange={(v) => saveLive({ keepSelection: v })} label="Spieler bleibt ausgewählt" description="Nach einer Aktion nicht zurücksetzen" />
      </div>
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g}>
            <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{GROUP_LABELS[g]}</h3>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Aktion</th>
                    <th className="text-center">Erfassen</th>
                    <th className="text-center" title="Direkt sichtbar (ohne „Details“)">Direkt</th>
                  </tr>
                </thead>
                <tbody>
                  {ACTIONS.filter((a) => a.group === g).map((a) => {
                    const on = enabled(a.key);
                    const direct = live.direct[a.key] ?? a.primary;
                    return (
                      <tr key={a.key}>
                        <td>
                          <span className="flex items-center gap-2">
                            <Icon name={a.icon} className="h-4 w-4" /> {a.label}
                            {a.forGoalkeeper && !a.forField && <span className="chip text-[10px]">TW</span>}
                          </span>
                        </td>
                        <td className="text-center">
                          <input
                            type="checkbox"
                            className="h-5 w-5 accent-[rgb(var(--brand))]"
                            checked={on}
                            aria-label={`${a.label} erfassen`}
                            onChange={(e) => save('action_type', { id: a.key, label: a.label, enabled: e.target.checked ? 1 : 0, sort: byId.get(a.key)?.sort ?? ACTIONS.indexOf(a) * 10 })}
                          />
                        </td>
                        <td className="text-center">
                          <input
                            type="checkbox"
                            className="h-5 w-5 accent-[rgb(var(--brand))]"
                            checked={direct}
                            disabled={!on || a.forGoalkeeper}
                            aria-label={`${a.label} direkt sichtbar`}
                            onChange={(e) => saveLive({ direct: { ...live.direct, [a.key]: e.target.checked } })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
        <h3 className="mb-2 font-semibold">Standard-Mindestversuche für Ranglisten</h3>
        <MinAttempts value={lb} />
      </div>
    </Card>
  );
}

function MinAttempts({ value }: { value: LeaderboardSettings }) {
  const [f, setF] = useState(value);
  useEffect(() => {
    setF(value);
  }, [value]);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="Würfe">
        <input className="input w-24" type="number" min={1} value={f.minShots} onChange={(e) => setF({ ...f, minShots: Math.max(1, Number(e.target.value)) })} />
      </Field>
      <Field label="7m-Versuche">
        <input className="input w-24" type="number" min={1} value={f.min7m} onChange={(e) => setF({ ...f, min7m: Math.max(1, Number(e.target.value)) })} />
      </Field>
      <Field label="Würfe aufs Tor (TW)">
        <input className="input w-24" type="number" min={1} value={f.minFaced} onChange={(e) => setF({ ...f, minFaced: Math.max(1, Number(e.target.value)) })} />
      </Field>
      <button
        className="btn-secondary"
        disabled={JSON.stringify(f) === JSON.stringify(value)}
        onClick={async () => {
          await save('setting', { id: 'leaderboard', value: JSON.stringify(f) });
          toast('Gespeichert');
        }}
      >
        Speichern
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
const shareUrl = (token: string) => `${location.origin}${location.pathname}#/zugang/${token}`;

function ShareSettings() {
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState('Mannschaft');
  const [expires, setExpires] = useState('');
  const [qr, setQr] = useState<{ link: ShareLink; img: string } | null>(null);
  const load = async () => {
    try {
      setLinks(await api<ShareLink[]>('/api/shares'));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 0 ? 'Freigabelinks können nur online verwaltet werden.' : errMsg(e));
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const copy = async (l: ShareLink) => {
    try {
      await navigator.clipboard.writeText(shareUrl(l.token));
      toast('Link kopiert');
    } catch {
      window.prompt('Link kopieren:', shareUrl(l.token));
    }
  };
  const showQr = async (l: ShareLink) => setQr({ link: l, img: await QRCode.toDataURL(shareUrl(l.token), { width: 512, margin: 2, errorCorrectionLevel: 'M' }) });
  const now = new Date().toISOString();
  const status = (l: ShareLink) => (l.revoked_at ? 'widerrufen' : l.expires_at && l.expires_at < now ? 'abgelaufen' : 'aktiv');

  return (
    <Card title="Spielerzugang (Freigabelinks)" subtitle="Spieler sehen ohne Anmeldung nur freigegebene, abgeschlossene Spiele – nur lesend. Links sind nicht erratbar (192 Bit) und jederzeit widerrufbar.">
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <Field label="Bezeichnung">
          <input className="input w-48" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="Gültig bis (optional)">
          <input className="input w-44" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </Field>
        <button
          className="btn-primary"
          onClick={async () => {
            try {
              await api('/api/shares', { method: 'POST', body: { label, expires_at: expires ? `${expires}T23:59:59` : null } });
              toast('Freigabelink erstellt');
              await load();
            } catch (e) {
              toast(errMsg(e), 'error');
            }
          }}
        >
          <Plus className="h-4 w-4" /> Link erstellen
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {links && links.length === 0 && <p className="text-sm text-slate-500">Noch keine Freigabelinks.</p>}
      {links && links.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {links.map((l) => {
            const st = status(l);
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-semibold">
                    {l.label}
                    <span className={cx('chip text-[10px]', st === 'aktiv' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300')}>{st}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    erstellt {fmtDate(l.created_at)}
                    {l.expires_at ? ` · gültig bis ${fmtDate(l.expires_at)}` : ''}
                    {l.last_used_at ? ` · zuletzt genutzt ${fmtDate(l.last_used_at)}` : ' · noch nicht genutzt'}
                  </div>
                </div>
                {st === 'aktiv' && (
                  <>
                    <button className="btn-ghost" onClick={() => copy(l)} title="Link kopieren">
                      <Copy className="h-4 w-4" /> <span className="hidden sm:inline">Kopieren</span>
                    </button>
                    <button className="btn-ghost" onClick={() => showQr(l)} title="QR-Code anzeigen">
                      <QrCode className="h-4 w-4" /> <span className="hidden sm:inline">QR-Code</span>
                    </button>
                    <button
                      className="btn-ghost text-amber-700 dark:text-amber-400"
                      onClick={async () => {
                        if (!confirm(`„${l.label}“ widerrufen? Geräte mit diesem Link verlieren sofort den Zugriff.`)) return;
                        await api(`/api/shares/${l.id}/revoke`, { method: 'POST' });
                        toast('Link widerrufen');
                        await load();
                      }}
                    >
                      <Ban className="h-4 w-4" /> <span className="hidden sm:inline">Widerrufen</span>
                    </button>
                  </>
                )}
                {st !== 'aktiv' && (
                  <button
                    className="btn-ghost text-red-600"
                    onClick={async () => {
                      await api(`/api/shares/${l.id}`, { method: 'DELETE' });
                      await load();
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Löschen
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {qr && (
        <Modal open onClose={() => setQr(null)} title={`QR-Code: ${qr.link.label}`}>
          <div className="flex flex-col items-center gap-3">
            <img src={qr.img} alt="QR-Code des Freigabelinks" className="w-64 rounded-lg bg-white p-2" />
            <p className="break-all text-center text-xs text-slate-500">{shareUrl(qr.link.token)}</p>
            <div className="flex gap-2">
              <a className="btn-secondary" href={qr.img} download={`zugang-${qr.link.label}.png`}>
                <Download className="h-4 w-4" /> PNG speichern
              </a>
              <button className="btn-secondary" onClick={() => copy(qr.link)}>
                <Copy className="h-4 w-4" /> Link kopieren
              </button>
            </div>
            <p className="text-xs text-slate-500">Teile den Link nur in der Mannschaftsgruppe. Wer den Link hat, kann die freigegebenen Statistiken lesen.</p>
          </div>
        </Modal>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
function AccountSettings() {
  const auth = useAuth();
  const admin = auth.role === 'admin';
  const [coaches, setCoaches] = useState<Coach[] | null>(null);
  const [pw, setPw] = useState({ current: '', next: '', repeat: '' });
  const [newC, setNewC] = useState<{ email: string; name: string; password: string; role: 'coach' | 'admin' } | null>(null);
  const [resetFor, setResetFor] = useState<Coach | null>(null);
  const [resetPw, setResetPw] = useState('');
  const load = async () => {
    try {
      setCoaches(await api<Coach[]>('/api/coaches'));
    } catch {
      setCoaches(null);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  return (
    <Card title="Konten" subtitle={auth.user ? `Angemeldet als ${auth.user.display_name} (${auth.user.role === 'admin' ? 'Administrator' : 'Trainer/Betreuer'})` : undefined}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4" /> Eigenes Passwort ändern</h3>
          <div className="space-y-2">
            <input className="input" type="password" autoComplete="current-password" placeholder="Aktuelles Passwort" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            <input className="input" type="password" autoComplete="new-password" placeholder="Neues Passwort (mind. 10 Zeichen)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <input className="input" type="password" autoComplete="new-password" placeholder="Neues Passwort wiederholen" value={pw.repeat} onChange={(e) => setPw({ ...pw, repeat: e.target.value })} />
            {pw.repeat && pw.next !== pw.repeat && <p className="text-xs text-red-600">Die Passwörter stimmen nicht überein.</p>}
            <button
              className="btn-secondary"
              disabled={!pw.current || pw.next.length < 10 || pw.next !== pw.repeat}
              onClick={async () => {
                try {
                  await api('/api/auth/password', { method: 'POST', body: { current: pw.current, next: pw.next } });
                  setPw({ current: '', next: '', repeat: '' });
                  toast('Passwort geändert. Andere Geräte wurden abgemeldet.');
                } catch (e) {
                  toast(errMsg(e), 'error');
                }
              }}
            >
              Passwort ändern
            </button>
          </div>
          <button className="btn-ghost mt-4 text-red-600" onClick={() => confirm('Auf diesem Gerät abmelden? Nicht übertragene Änderungen gehen verloren.') && logout()}>
            <LogOut className="h-4 w-4" /> Abmelden
          </button>
        </div>
        <div>
          <h3 className="mb-2 flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" /> Trainer & Betreuer</h3>
          {!coaches && <p className="text-sm text-slate-500">Kontenliste nur online verfügbar.</p>}
          {coaches && (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {coaches.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      {c.display_name} {c.id === auth.user?.id && <span className="text-xs font-normal text-slate-500">(du)</span>}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {c.email} · {c.role === 'admin' ? 'Administrator' : 'Trainer/Betreuer'} · {c.last_login_at ? `zuletzt ${fmtDate(c.last_login_at)}` : 'noch nie angemeldet'}
                    </div>
                  </div>
                  {admin && c.id !== auth.user?.id && (
                    <>
                      <button className="btn-ghost" onClick={() => { setResetFor(c); setResetPw(''); }}>
                        <KeyRound className="h-4 w-4" />
                        <span className="sr-only">Passwort zurücksetzen</span>
                      </button>
                      <button
                        className="btn-ghost text-red-600"
                        onClick={async () => {
                          if (!confirm(`Konto ${c.display_name} löschen?`)) return;
                          try {
                            await api(`/api/coaches/${c.id}`, { method: 'DELETE' });
                            await load();
                          } catch (e) {
                            toast(errMsg(e), 'error');
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">Konto löschen</span>
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {admin && coaches && (
            <button className="btn-secondary mt-2" onClick={() => setNewC({ email: '', name: '', password: '', role: 'coach' })}>
              <UserPlus className="h-4 w-4" /> Konto anlegen
            </button>
          )}
          {!admin && <p className="mt-2 text-xs text-slate-500">Konten verwaltet der Administrator.</p>}
        </div>
      </div>
      {newC && (
        <Modal
          open
          onClose={() => setNewC(null)}
          title="Konto anlegen"
          footer={
            <>
              <button className="btn-ghost" onClick={() => setNewC(null)}>Abbrechen</button>
              <button
                className="btn-primary"
                disabled={!newC.email.includes('@') || newC.password.length < 10}
                onClick={async () => {
                  try {
                    await api('/api/coaches', { method: 'POST', body: newC });
                    toast('Konto angelegt – teile das Startpasswort persönlich mit.');
                    setNewC(null);
                    await load();
                  } catch (e) {
                    toast(errMsg(e), 'error');
                  }
                }}
              >
                Anlegen
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Name"><input className="input" value={newC.name} maxLength={60} onChange={(e) => setNewC({ ...newC, name: e.target.value })} /></Field>
            <Field label="E-Mail"><input className="input" type="email" value={newC.email} onChange={(e) => setNewC({ ...newC, email: e.target.value })} /></Field>
            <Field label="Startpasswort (mind. 10 Zeichen)"><input className="input" type="text" autoComplete="off" value={newC.password} onChange={(e) => setNewC({ ...newC, password: e.target.value })} /></Field>
            <Field label="Rolle">
              <select className="input" value={newC.role} onChange={(e) => setNewC({ ...newC, role: e.target.value as 'coach' | 'admin' })}>
                <option value="coach">Trainer/Betreuer (Daten erfassen und bearbeiten)</option>
                <option value="admin">Administrator (zusätzlich Konten, Wiederherstellung, Beispieldaten)</option>
              </select>
            </Field>
          </div>
        </Modal>
      )}
      {resetFor && (
        <Modal
          open
          onClose={() => setResetFor(null)}
          title={`Passwort zurücksetzen: ${resetFor.display_name}`}
          footer={
            <>
              <button className="btn-ghost" onClick={() => setResetFor(null)}>Abbrechen</button>
              <button
                className="btn-primary"
                disabled={resetPw.length < 10}
                onClick={async () => {
                  try {
                    await api(`/api/coaches/${resetFor.id}/password`, { method: 'POST', body: { password: resetPw } });
                    toast('Passwort gesetzt, alle Sitzungen des Kontos beendet.');
                    setResetFor(null);
                  } catch (e) {
                    toast(errMsg(e), 'error');
                  }
                }}
              >
                Setzen
              </button>
            </>
          }
        >
          <Field label="Neues Passwort (mind. 10 Zeichen)"><input className="input" type="text" autoComplete="off" value={resetPw} onChange={(e) => setResetPw(e.target.value)} /></Field>
        </Modal>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
function DataSettings() {
  const data = useData();
  const auth = useAuth();
  const admin = auth.role === 'admin';
  const [busy, setBusy] = useState<string | null>(null);
  const [restore, setRestore] = useState<{ name: string; file: ReturnType<typeof parseBackup> } | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const allTables = useMemo((): Table[] => {
    const games = data.finishedGames;
    const ts = computeTeamStats(games, data.idx);
    const ps = [...computePlayerStats(games, data.idx).values()];
    return [teamStatsTable(ts, 'Mannschaft (alle Spiele)'), gamesTable(data, ts), playerStatsTable(data, ps, 'Spieler (alle Spiele)')];
  }, [data]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast(errMsg(e), 'error', undefined, 6000);
    } finally {
      setBusy(null);
    }
  };
  const raw = () => rawEventTable(data, data.event, data.game);
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <Card title="Export & Datensicherung">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 font-semibold">Exporte</h3>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => run('raw-csv', async () => exportCsv(`rohdaten-${stamp}`, [raw()]))}>
              <Download className="h-4 w-4" /> Rohdaten (CSV)
            </button>
            <button className="btn-secondary" onClick={() => run('raw-xlsx', () => exportXlsx(`rohdaten-${stamp}`, [raw()]))}>
              <Download className="h-4 w-4" /> Rohdaten (Excel)
            </button>
            <button className="btn-secondary" onClick={() => run('stats-xlsx', () => exportXlsx(`statistik-${stamp}`, allTables))}>
              <Download className="h-4 w-4" /> Gesamtstatistik (Excel)
            </button>
            <button className="btn-secondary" onClick={() => run('stats-csv', async () => exportCsv(`statistik-${stamp}`, allTables))}>
              <Download className="h-4 w-4" /> Gesamtstatistik (CSV)
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Rohdaten enthalten jede einzelne erfasste Spielaktion ({data.event.length}). Exporte einzelner Spiele, Spieler und Filter findest du direkt in Spielbericht, Spielerprofil und Saisonanalyse.</p>
        </div>
        <div>
          <h3 className="mb-2 font-semibold">Sicherung (JSON)</h3>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={!!busy} onClick={() => run('backup', async () => { await downloadBackup(); toast('Sicherung heruntergeladen'); })}>
              {busy === 'backup' ? <Spinner /> : <Download className="h-4 w-4" />} Vollständige Sicherung
            </button>
            {admin && (
              <>
                <button className="btn-secondary" disabled={!!busy} onClick={() => fileRef.current?.click()}>
                  <Upload className="h-4 w-4" /> Wiederherstellen…
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      setRestore({ name: file.name, file: parseBackup(await file.text()) });
                      setConfirmText('');
                    } catch (err) {
                      toast(errMsg(err), 'error');
                    }
                  }}
                />
              </>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">Die Sicherung enthält alle Fachdaten (ohne Passwörter und Sitzungen). Empfehlung: nach jedem Spieltag sichern und die Datei an einem zweiten Ort ablegen.</p>
          {busy && busy !== 'backup' && <p className="mt-2 flex items-center gap-2 text-sm"><Spinner /> {busy}</p>}
        </div>
      </div>
      {restore && (
        <Modal
          open
          onClose={() => !busy && setRestore(null)}
          title="Sicherung wiederherstellen"
          footer={
            <>
              <button className="btn-ghost" disabled={!!busy} onClick={() => setRestore(null)}>Abbrechen</button>
              <button
                className="btn-danger"
                disabled={confirmText !== 'WIEDERHERSTELLEN' || !!busy}
                onClick={() =>
                  run('Wiederherstellung läuft …', async () => {
                    await restoreBackup(restore.file, (m) => setBusy(`Wiederherstellung: ${m}`));
                    await pull(true);
                    toast('Sicherung wiederhergestellt');
                    setRestore(null);
                  })
                }
              >
                Jetzt wiederherstellen
              </button>
            </>
          }
        >
          <p className="text-sm">
            Datei <b>{restore.name}</b> vom {fmtDate(restore.file.created_at)} mit{' '}
            {Object.entries(restore.file.data).map(([k, v]) => `${v.length} ${k}`).join(', ')}.
          </p>
          <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200">
            Alle aktuellen Daten (Spieler, Spiele, Aktionen, Einstellungen) werden auf <b>allen Geräten</b> durch den Stand der Sicherung ersetzt. Konten und Freigabelinks bleiben bestehen. Lade vorher eine aktuelle Sicherung herunter.
          </p>
          <Field label="Zur Bestätigung WIEDERHERSTELLEN eingeben">
            <input className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          </Field>
          {busy && <p className="mt-2 flex items-center gap-2 text-sm"><Spinner /> {busy}</p>}
        </Modal>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
function DemoSettings() {
  const data = useData();
  const auth = useAuth();
  const admin = auth.role === 'admin';
  const [busy, setBusy] = useState<string | null>(null);
  const demoCount = data.player.filter((p) => p.id.startsWith('demo-')).length + data.game.filter((g) => g.id.startsWith('demo-')).length;

  return (
    <Card title="Beispieldaten" subtitle="Nur zum Ausprobieren. Alle Beispieldaten sind gekennzeichnet (Kennung „demo-“) und lassen sich vollständig entfernen – echte Daten bleiben unberührt.">
      {!admin ? (
        <p className="text-sm text-slate-500">Beispieldaten kann nur ein Administrator laden oder entfernen.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="btn-secondary"
            disabled={!!busy || demoCount > 0}
            onClick={async () => {
              setBusy('Lade Beispieldaten …');
              try {
                await bulkUpload(generateDemoData() as unknown as Record<string, Record<string, unknown>[]>, (m) => setBusy(`Lade: ${m}`));
                await pull(true);
                toast('Beispieldaten geladen');
              } catch (e) {
                toast(errMsg(e), 'error');
              } finally {
                setBusy(null);
              }
            }}
          >
            <FlaskConical className="h-4 w-4" /> Beispieldaten laden
          </button>
          <button
            className="btn-danger"
            disabled={!!busy || demoCount === 0}
            onClick={async () => {
              if (!confirm('Alle Beispieldaten auf allen Geräten entfernen?')) return;
              setBusy('Entferne Beispieldaten …');
              try {
                await api('/api/demo/remove', { method: 'POST' });
                await pull(true);
                toast('Beispieldaten entfernt');
              } catch (e) {
                toast(errMsg(e), 'error');
              } finally {
                setBusy(null);
              }
            }}
          >
            <Trash2 className="h-4 w-4" /> Beispieldaten entfernen
          </button>
          <span className="text-sm text-slate-500">{demoCount > 0 ? `${demoCount} Beispiel-Datensätze (Spieler/Spiele) vorhanden` : 'Keine Beispieldaten vorhanden'}</span>
          {busy && <span className="flex items-center gap-2 text-sm"><Spinner /> {busy}</span>}
        </div>
      )}
    </Card>
  );
}
