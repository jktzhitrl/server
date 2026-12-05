// Live-Erfassung: für schnelle Bedienung während des Spiels optimiert.
// Bedienkonzept: (1) Spieler antippen → (2) Aktion antippen → sofort gespeichert.
// Torhüteraktionen mit dem aktiven Torwart benötigen nur einen Klick.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Undo2, Play, Pause, Flag, Timer, ListPlus, Pencil, ChevronDown, ChevronUp, CheckCircle2, AlarmClockOff, Plus, ClipboardList } from 'lucide-react';
import { HalftimeReport } from './HalftimeReport';
import { db, deviceId, uuid } from '../lib/db';
import { save, setFastSync } from '../lib/sync';
import { useAuth } from '../lib/auth';
import { DEFAULT_LIVE, enabledActions, settingValue, type LiveSettings } from '../lib/data';
import { GROUP_LABELS, actionForEvent, type ActionDef, type ActionColor, type ActionGroup } from '../../shared/actions';
import { clockElapsedMs, gameScore, parseClock, periodLengthS, periodStartS, lineFromEvents } from '../../shared/stats';
import { fmtTime, playerName } from '../../shared/format';
import type { ClockState, Game, GameEvent } from '../../shared/types';
import { SyncBadge } from '../components/SyncBadge';
import { Icon, Spinner, cx, toast, Toasts } from '../components/ui';
import { ClockEditor, EventEditor, FinishDialog, ScoreEditor, type RosterPlayer } from './LiveModals';

const COLOR: Record<ActionColor, string> = {
  green: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  red: 'bg-red-600 hover:bg-red-500 text-white',
  blue: 'bg-blue-600 hover:bg-blue-500 text-white',
  teal: 'bg-teal-600 hover:bg-teal-500 text-white',
  orange: 'bg-orange-500 hover:bg-orange-400 text-white',
  gray: 'bg-slate-500 hover:bg-slate-400 text-white',
};
const TEXT: Record<ActionColor, string> = {
  green: 'text-emerald-600 dark:text-emerald-400',
  red: 'text-red-600 dark:text-red-400',
  blue: 'text-blue-600 dark:text-blue-400',
  teal: 'text-teal-600 dark:text-teal-400',
  orange: 'text-orange-500',
  gray: 'text-slate-500',
};

export default function LivePage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const auth = useAuth();
  const me = deviceId();

  const game = useLiveQuery(() => db.game.get(id), [id]);
  const rosterRows = useLiveQuery(() => db.roster.where('game_id').equals(id).toArray(), [id]) ?? [];
  const events = useLiveQuery(() => db.event.where('game_id').equals(id).toArray(), [id]) ?? [];
  const players = useLiveQuery(() => db.player.toArray(), []) ?? [];
  const actionTypes = useLiveQuery(() => db.action_type.toArray(), []) ?? [];
  const settings = useLiveQuery(() => db.setting.toArray(), []) ?? [];
  const opponent = useLiveQuery(async () => (game ? db.opponent.get(game.opponent_id) : undefined), [game?.opponent_id]);
  const team = useLiveQuery(() => db.team.get('team'), []);

  const live: LiveSettings = settingValue(settings, 'live', DEFAULT_LIVE);
  const actions = useMemo(() => enabledActions(actionTypes, live), [actionTypes, live]);

  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const roster: RosterPlayer[] = useMemo(
    () =>
      rosterRows
        .filter((r) => !r.deleted)
        .map((r) => ({ r, p: playerById.get(r.player_id) }))
        .sort((a, b) => (a.r.jersey_number ?? 999) - (b.r.jersey_number ?? 999)),
    [rosterRows, playerById],
  );
  const goalkeepers = roster.filter((x) => x.r.position === 'TW');
  const fieldPlayers = roster.filter((x) => x.r.position !== 'TW');
  const activeEvents = useMemo(() => events.filter((e) => !e.deleted).sort((a, b) => a.time_s - b.time_s || a.created_at.localeCompare(b.created_at)), [events]);

  const [selected, setSelected] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [gk, setGkState] = useState<string | null>(() => localStorage.getItem(`hb_gk_${id}`));
  const [now, setNow] = useState(Date.now());
  const [flash, setFlash] = useState<{ text: string; color: ActionColor; key: number } | null>(null);
  const [editing, setEditing] = useState<GameEvent | null>(null);
  const [adding, setAdding] = useState(false);
  const [clockEdit, setClockEdit] = useState(false);
  const [scoreEdit, setScoreEdit] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [halftime, setHalftime] = useState(false);
  const lastTap = useRef<{ key: string; pid: string | null; at: number } | null>(null);

  const setGk = (v: string | null) => {
    setGkState(v);
    localStorage.setItem(`hb_gk_${id}`, v ?? 'none');
  };
  // Standard: erster Torhüter im Kader
  const activeGk = gk === 'none' ? null : gk && goalkeepers.some((g) => g.r.player_id === gk) ? gk : (goalkeepers[0]?.r.player_id ?? null);

  // Schneller Abgleich für Mehrgeräte-Betrieb, Bildschirm aktiv halten
  useEffect(() => {
    setFastSync(true);
    return () => setFastSync(false);
  }, []);
  useEffect(() => {
    if (!live.wakeLock || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const req = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* nicht unterstützt / verweigert */
      }
    };
    void req();
    const onVis = () => document.visibilityState === 'visible' && void req();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, [live.wakeLock]);

  const clock: ClockState = game ? parseClock(game) : { period: 1, phase: 'pre', elapsed_ms: 0, running_since: null };
  useEffect(() => {
    if (clock.phase !== 'running') return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [clock.phase]);

  const score = useMemo(() => (game ? gameScore(game, activeEvents) : { own: 0, opp: 0 }), [game, activeEvents]);
  const perPlayer = useMemo(() => {
    const m = new Map<string, ReturnType<typeof lineFromEvents>>();
    for (const r of roster) m.set(r.r.player_id, lineFromEvents(activeEvents.filter((e) => e.player_id === r.r.player_id)));
    return m;
  }, [roster, activeEvents]);

  const haptic = useCallback(() => {
    if (live.haptic && 'vibrate' in navigator) navigator.vibrate(18);
  }, [live.haptic]);
  useEffectFlash(flash, setFlash);

  if (game === undefined) return <FullCenter><Spinner /></FullCenter>;
  if (!game || game.deleted)
    return (
      <FullCenter>
        <p>Spiel nicht gefunden.</p>
        <Link className="btn-primary mt-3" to="/spiele">
          Zu den Spielen
        </Link>
      </FullCenter>
    );

  const g: Game = game;
  const plen = periodLengthS(g, clock.period);
  const inPeriodS = Math.min(Math.floor(clockElapsedMs(clock, now) / 1000), plen);
  const gameTimeS = periodStartS(g, clock.period) + inPeriodS;
  const periodLabel = clock.period <= g.periods ? `${clock.period}. HZ` : `${clock.period - g.periods}. Verl.`;
  const finished = g.status === 'finished';

  // --- Uhr ---
  const saveClock = async (c: ClockState, extra: Partial<Game> = {}) => {
    await save('game', { ...g, clock: JSON.stringify(c), status: g.status === 'planned' ? 'live' : g.status, ...extra });
  };
  const startClock = () => {
    haptic();
    const t = Date.now();
    if (clock.phase === 'break') return saveClock({ period: clock.period + 1, phase: 'running', elapsed_ms: 0, running_since: t });
    return saveClock({ ...clock, phase: 'running', running_since: t });
  };
  const pauseClock = () => {
    haptic();
    return saveClock({ ...clock, phase: 'paused', elapsed_ms: clockElapsedMs(clock), running_since: null });
  };
  const endPeriod = () => {
    haptic();
    const elapsed = Math.min(clockElapsedMs(clock), plen * 1000);
    const last = clock.period >= g.periods;
    if (!last) setHalftime(true); // Halbzeit-Auswertung direkt anzeigen
    return saveClock({ ...clock, phase: last ? 'ended' : 'break', elapsed_ms: elapsed, running_since: null });
  };
  const startExtra = () => saveClock({ ...clock, phase: 'break' });

  const finishGame = async (release: boolean) => {
    await saveClock({ ...clock, phase: 'ended', elapsed_ms: Math.min(clockElapsedMs(clock), plen * 1000), running_since: null }, { status: 'finished', released: release ? 1 : 0 });
    setFinishOpen(false);
    toast('Spiel abgeschlossen');
    nav(`/spiele/${g.id}`);
  };

  // --- Aktionen ---
  const record = async (a: ActionDef, playerId: string | null) => {
    const t = Date.now();
    const lt = lastTap.current;
    if (lt && lt.key === a.key && lt.pid === playerId && t - lt.at < 700) {
      toast('Doppelte Eingabe ignoriert', 'info', undefined, 1500);
      return;
    }
    lastTap.current = { key: a.key, pid: playerId, at: t };
    const ev: GameEvent = {
      id: uuid(),
      game_id: g.id,
      player_id: playerId,
      type: a.type,
      situation: a.situation,
      detail: a.detail,
      period: clock.period,
      time_s: gameTimeS,
      created_at: new Date().toISOString(),
      created_by: auth.user?.id ?? null,
      device_id: me,
      deleted: 0,
    };
    haptic();
    const p = playerId ? playerById.get(playerId) : undefined;
    const nr = roster.find((x) => x.r.player_id === playerId)?.r.jersey_number;
    setFlash({ text: `${a.label}${playerId ? ` · #${nr ?? '–'} ${playerName(p, true)}` : ''}`, color: a.color, key: t });
    if (!live.keepSelection && playerId === selected) setSelected(null);
    await save('event', ev);
    if (g.status === 'planned') await save('game', { ...g, status: 'live' });
  };

  const undo = async () => {
    const mine = [...events].filter((e) => !e.deleted && e.device_id === me).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const target = mine ?? [...activeEvents].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!target) return toast('Keine Aktion zum Rückgängigmachen', 'info');
    haptic();
    await save('event', { ...target, deleted: 1 });
    const a = actionForEvent(target);
    toast(`Rückgängig: ${a?.label ?? target.type}`, 'info', { label: 'Wiederherstellen', run: () => void save('event', { ...target, deleted: 0 }) }, 5000);
  };

  const sel = selected ? roster.find((x) => x.r.player_id === selected) : undefined;
  const selIsGk = sel?.r.position === 'TW';
  const panelActions = actions.filter((a) => (sel ? (selIsGk ? a.forGoalkeeper : a.forField) : a.forField));
  const direct = panelActions.filter((a) => a.direct);
  const details = panelActions.filter((a) => !a.direct);
  const gkActions = actions.filter((a) => a.group === 'gk' && a.type.startsWith('gk_'));
  const recent = [...activeEvents].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, logOpen ? 200 : 6);

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 dark:bg-slate-950">
      {/* Kopfzeile mit Spielstand, Uhr und Rückgängig */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-2 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:px-4">
        <div className="flex items-center gap-2">
          <button className="btn-ghost p-2" onClick={() => nav(`/spiele/${g.id}`)} aria-label="Zurück">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button className="flex min-w-0 flex-1 items-center justify-center gap-2 sm:gap-4" onClick={() => setScoreEdit(true)} title="Spielstand korrigieren">
            <span className="hidden max-w-[10rem] truncate text-right text-sm font-semibold sm:block">{g.home ? team?.short_name || team?.name || 'Wir' : opponent?.name}</span>
            <span className="text-4xl font-black tabular-nums sm:text-5xl" aria-label={`Spielstand ${score.own} zu ${score.opp}`}>
              <span className={g.home ? '' : 'text-slate-500'}>{g.home ? score.own : score.opp}</span>
              <span className="mx-1 text-slate-400">:</span>
              <span className={g.home ? 'text-slate-500' : ''}>{g.home ? score.opp : score.own}</span>
            </span>
            <span className="hidden max-w-[10rem] truncate text-sm font-semibold sm:block">{g.home ? opponent?.name : team?.short_name || team?.name || 'Wir'}</span>
          </button>
          <SyncBadge compact />
          <button className="btn h-12 bg-slate-600 px-3 text-white hover:bg-slate-500 sm:px-4" onClick={() => void undo()} aria-label="Letzte Aktion rückgängig">
            <Undo2 className="h-5 w-5" /> <span className="hidden sm:inline">Rückgängig</span>
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <button onClick={() => setClockEdit(true)} className={cx('rounded-xl px-3 py-1 font-mono text-3xl font-bold tabular-nums', clock.phase === 'running' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200')} title="Zeit korrigieren">
            {fmtTime(inPeriodS + periodStartS(g, clock.period))}
          </button>
          <span className="chip bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">{periodLabel}</span>
          {clock.phase === 'running' ? (
            <button className="btn bg-amber-500 text-white" onClick={() => void pauseClock()}>
              <Pause className="h-4 w-4" /> Pause
            </button>
          ) : clock.phase !== 'ended' && !finished ? (
            <button className="btn bg-emerald-600 text-white" onClick={() => void startClock()}>
              <Play className="h-4 w-4" /> {clock.phase === 'pre' ? 'Anpfiff' : clock.phase === 'break' ? `Start ${clock.period + 1 <= g.periods ? `${clock.period + 1}. HZ` : 'Verl.'}` : 'Weiter'}
            </button>
          ) : null}
          {(clock.phase === 'running' || clock.phase === 'paused') && (
            <button className="btn-secondary" onClick={() => void endPeriod()}>
              <Timer className="h-4 w-4" /> {clock.period >= g.periods ? 'Abpfiff' : 'Halbzeit'}
            </button>
          )}
          {clock.phase !== 'pre' && (
            <button className={cx('btn', clock.phase === 'break' ? 'bg-brand text-white' : 'btn-secondary')} onClick={() => setHalftime(true)}>
              <ClipboardList className="h-4 w-4" /> {clock.phase === 'break' && clock.period < g.periods ? 'Halbzeit-Auswertung' : 'Auswertung'}
            </button>
          )}
          {clock.phase === 'ended' && !finished && (
            <button className="btn-secondary" onClick={() => void startExtra()}>
              <Plus className="h-4 w-4" /> Verlängerung
            </button>
          )}
          {!finished ? (
            <button className="btn-secondary" onClick={() => setFinishOpen(true)}>
              <Flag className="h-4 w-4" /> Spielende
            </button>
          ) : (
            <span className="chip bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">Abgeschlossen – Korrekturmodus</span>
          )}
          {clock.phase !== 'running' && !finished && (
            <span className="chip bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" title="Aktionen werden mit der angezeigten Zeit gespeichert">
              <AlarmClockOff className="h-3 w-3" /> Uhr steht
            </span>
          )}
        </div>
      </header>

      <main className="grid flex-1 gap-3 p-2 sm:p-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Spielerauswahl */}
        <section className="space-y-3">
          {roster.length === 0 && (
            <div className="card p-4 text-sm">
              Für dieses Spiel ist noch kein Kader festgelegt.{' '}
              <Link className="font-semibold text-brand" to={`/spiele/${g.id}/bearbeiten`}>
                Kader festlegen
              </Link>
            </div>
          )}
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 xl:grid-cols-6" role="group" aria-label="Spieler auswählen">
            {[...goalkeepers, ...fieldPlayers].map(({ r, p }) => {
              const l = perPlayer.get(r.player_id);
              const isSel = selected === r.player_id;
              const disq = (l?.red ?? 0) > 0 || (l?.blue ?? 0) > 0 || (l?.two_min ?? 0) >= 3;
              return (
                <button
                  key={r.player_id}
                  onClick={() => setSelected(isSel ? null : r.player_id)}
                  aria-pressed={isSel}
                  className={cx(
                    'relative flex min-h-[72px] flex-col items-center justify-center rounded-2xl border-2 px-1 py-1.5 transition active:scale-95',
                    isSel ? 'border-brand bg-brand text-white shadow-lg shadow-brand/30' : 'border-transparent bg-white shadow-sm dark:bg-slate-900',
                    r.position === 'TW' && !isSel && 'border-teal-300 dark:border-teal-800',
                    disq && !isSel && 'opacity-50',
                  )}
                >
                  <span className="text-3xl font-black leading-none tabular-nums">{r.jersey_number ?? '–'}</span>
                  <span className="mt-1 w-full truncate text-center text-[11px] font-semibold leading-tight">{p?.nickname || p?.last_name || '?'}</span>
                  {r.position === 'TW' && <span className={cx('absolute left-1 top-1 text-[9px] font-bold', isSel ? 'text-white' : 'text-teal-600')}>TW</span>}
                  {(l?.goals ?? 0) > 0 && <span className={cx('absolute right-1 top-1 rounded-md px-1 text-[10px] font-bold', isSel ? 'bg-white/25' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300')}>{l!.goals}</span>}
                  {(l?.two_min ?? 0) + (l?.yellow ?? 0) > 0 && (
                    <span className="absolute bottom-1 right-1 flex gap-0.5" aria-label="Strafen">
                      {Array.from({ length: l!.yellow }).map((_, i) => (
                        <span key={`y${i}`} className="h-2 w-1.5 rounded-sm bg-yellow-400" />
                      ))}
                      {Array.from({ length: l!.two_min }).map((_, i) => (
                        <span key={`t${i}`} className="h-2 w-2 rounded-full bg-orange-500" />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Torhüter-Schnellerfassung: 1 Klick mit aktivem Torwart */}
          <div className="card p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Aktiver Torwart</span>
              {goalkeepers.map(({ r, p }) => (
                <button key={r.player_id} onClick={() => setGk(r.player_id)} className={cx('chip px-3 py-1', activeGk === r.player_id ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                  #{r.jersey_number} {playerName(p, true)}
                </button>
              ))}
              <button onClick={() => setGk(null)} className={cx('chip px-3 py-1', activeGk === null ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                ohne TW
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {gkActions.map((a) => {
                const disabled = !activeGk && a.type === 'gk_save';
                return <ActionButton key={a.key} a={a} disabled={disabled} onClick={() => void record(a, activeGk)} compact />;
              })}
            </div>
            {!activeGk && <p className="mt-2 text-xs text-slate-500">Gegentore werden ohne Torhüter erfasst (zählen für den Spielstand, nicht für die Paradequote).</p>}
          </div>
        </section>

        {/* Aktionen für den gewählten Spieler + Protokoll */}
        <section className="space-y-3">
          <div className="card relative overflow-hidden p-3">
            <div className="mb-2 flex min-h-[28px] items-center justify-between gap-2">
              <div className="truncate text-sm font-bold">
                {sel ? (
                  <>
                    #{sel.r.jersey_number ?? '–'} {playerName(sel.p)} <span className="text-xs font-semibold text-slate-500">({sel.r.position})</span>
                  </>
                ) : (
                  <span className="text-slate-500">① Spieler wählen · ② Aktion antippen</span>
                )}
              </div>
              {details.length > 0 && (
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setShowDetails(!showDetails)} aria-expanded={showDetails}>
                  {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />} Details
                </button>
              )}
            </div>
            {flash && (
              <div key={flash.key} className={cx('pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-center gap-2 py-2 text-sm font-bold text-white', COLOR[flash.color].split(' ')[0])} role="status">
                <CheckCircle2 className="h-5 w-5" /> {flash.text} gespeichert
              </div>
            )}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {direct.map((a) => (
                <ActionButton key={a.key} a={a} disabled={!sel} onClick={() => sel && void record(a, sel.r.player_id)} />
              ))}
            </div>
            {showDetails && (
              <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                {(Object.keys(GROUP_LABELS) as ActionGroup[]).map((grp) => {
                  const list = details.filter((a) => a.group === grp);
                  if (!list.length) return null;
                  return (
                    <div key={grp}>
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">{GROUP_LABELS[grp]}</div>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {list.map((a) => (
                          <ActionButton key={a.key} a={a} disabled={!sel} onClick={() => sel && void record(a, sel.r.player_id)} compact />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card p-3">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">Letzte Aktionen ({activeEvents.length})</h2>
              <div className="flex gap-1">
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setAdding(true)}>
                  <ListPlus className="h-4 w-4" /> Nachtragen
                </button>
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setLogOpen(!logOpen)}>
                  {logOpen ? 'Weniger' : 'Alle'}
                </button>
              </div>
            </div>
            {recent.length === 0 ? (
              <p className="py-3 text-center text-sm text-slate-500">Noch keine Aktionen erfasst.</p>
            ) : (
              <ul className={cx('divide-y divide-slate-100 dark:divide-slate-800', logOpen && 'max-h-[50vh] overflow-y-auto')}>
                {recent.map((e) => {
                  const r = roster.find((x) => x.r.player_id === e.player_id);
                  const p = e.player_id ? playerById.get(e.player_id) : undefined;
                  const a = actionForEvent(e, r?.r.position === 'TW');
                  const pending = !e.rev;
                  return (
                    <li key={e.id}>
                      <button className="flex w-full items-center gap-2 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50" onClick={() => setEditing(e)}>
                        <span className="w-12 shrink-0 font-mono text-xs text-slate-500">{fmtTime(e.time_s)}</span>
                        <Icon name={a?.icon ?? 'Circle'} className={cx('h-4 w-4 shrink-0', TEXT[a?.color ?? 'gray'])} />
                        <span className="min-w-0 flex-1 truncate">
                          <b>{a?.short ?? e.type}</b> {e.player_id ? `· #${r?.r.jersey_number ?? '–'} ${playerName(p, true)}` : e.type === 'gk_conceded' ? '· ohne TW' : ''}
                        </span>
                        {pending && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" title="Noch nicht auf dem Server" />}
                        {e.device_id && e.device_id !== me && <span className="text-[10px] text-sky-600">anderes Gerät</span>}
                        <Pencil className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </main>

      <EventEditor
        open={!!editing || adding}
        onClose={() => {
          setEditing(null);
          setAdding(false);
        }}
        game={g}
        roster={roster}
        event={editing}
        defaults={{ period: clock.period, time_s: gameTimeS }}
        onDelete={async () => {
          if (editing) await save('event', { ...editing, deleted: 1 });
          setEditing(null);
          toast('Aktion gelöscht', 'info');
        }}
        onSave={async (v) => {
          if (editing) await save('event', { ...editing, ...v });
          else
            await save('event', {
              id: uuid(),
              game_id: g.id,
              ...v,
              created_at: new Date().toISOString(),
              created_by: auth.user?.id ?? null,
              device_id: me,
              deleted: 0,
            } as GameEvent);
          toast(editing ? 'Aktion geändert' : 'Aktion nachgetragen');
          setEditing(null);
          setAdding(false);
        }}
      />
      <ClockEditor
        open={clockEdit}
        onClose={() => setClockEdit(false)}
        game={g}
        period={clock.period}
        inPeriodS={inPeriodS}
        onSave={async (p, s) => {
          const running = clock.phase === 'running';
          await saveClock({ period: p, phase: clock.phase === 'pre' ? 'paused' : clock.phase, elapsed_ms: s * 1000, running_since: running ? Date.now() : null });
          setClockEdit(false);
        }}
      />
      <ScoreEditor
        open={scoreEdit}
        onClose={() => setScoreEdit(false)}
        game={g}
        own={score.own}
        opp={score.opp}
        onSave={async (a, b) => {
          await save('game', { ...g, score_adj_own: a, score_adj_opp: b });
          setScoreEdit(false);
        }}
      />
      <FinishDialog open={finishOpen} onClose={() => setFinishOpen(false)} onFinish={(r) => void finishGame(r)} score={score} />
      {halftime && <HalftimeReport game={g} events={events} roster={rosterRows ?? []} players={[...playerById.values()]} currentPeriod={clock.period} onClose={() => setHalftime(false)} />}
      <Toasts />
    </div>
  );
}

function useEffectFlash(flash: { key: number } | null, setFlash: (v: null) => void) {
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1300);
    return () => clearTimeout(t);
  }, [flash, setFlash]);
}

function ActionButton({ a, onClick, disabled, compact }: { a: ActionDef; onClick: () => void; disabled?: boolean; compact?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'flex flex-col items-center justify-center gap-1 rounded-2xl px-1 text-center font-bold shadow-sm transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35',
        compact ? 'min-h-[56px] text-xs' : 'min-h-[72px] text-sm',
        COLOR[a.color],
      )}
    >
      <Icon name={a.icon} className={compact ? 'h-4 w-4' : 'h-6 w-6'} />
      <span className="leading-tight">{a.short}</span>
    </button>
  );
}

function FullCenter({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">{children}</div>;
}
