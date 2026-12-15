import { useEffect, useState } from 'react';
import { Trash2, Save, Minus, Plus } from 'lucide-react';
import { Modal, Toggle, Field } from '../components/ui';
import { ACTIONS, GROUP_LABELS, actionForEvent, type ActionGroup } from '../../shared/actions';
import { periodLengthS, periodStartS } from '../../shared/stats';
import { fmtTime, playerName } from '../../shared/format';
import type { Game, GameEvent, Player, RosterEntry } from '../../shared/types';

export interface RosterPlayer {
  r: RosterEntry;
  p: Player | undefined;
}

const parseMmSs = (s: string): number | null => {
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(s.trim());
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = /^(\d{1,3})$/.exec(s.trim());
  return n ? Number(n[1]) * 60 : null;
};

/** Bearbeiten oder Nachtragen einer Aktion (Spieler, Aktionsart, Halbzeit, Spielzeit). */
export function EventEditor({
  open,
  onClose,
  game,
  roster,
  event,
  defaults,
  onSave,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  game: Game;
  roster: RosterPlayer[];
  event: GameEvent | null; // null = nachtragen
  defaults: { period: number; time_s: number };
  onSave: (e: Pick<GameEvent, 'player_id' | 'type' | 'situation' | 'detail' | 'period' | 'time_s'>) => void;
  onDelete?: () => void;
}) {
  const [playerId, setPlayerId] = useState<string>('');
  const [actionKey, setActionKey] = useState('goal');
  const [period, setPeriod] = useState(1);
  const [time, setTime] = useState('00:00');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
    if (event) {
      const isGk = roster.find((x) => x.r.player_id === event.player_id)?.r.position === 'TW';
      setPlayerId(event.player_id ?? '');
      setActionKey(actionForEvent(event, isGk)?.key ?? 'goal');
      setPeriod(event.period);
      setTime(fmtTime(event.time_s - periodStartS(game, event.period)));
    } else {
      setPlayerId('');
      setActionKey('goal');
      setPeriod(defaults.period);
      setTime(fmtTime(defaults.time_s - periodStartS(game, defaults.period)));
    }
  }, [open, event, defaults, game, roster]);

  const maxPeriod = Math.max(game.periods + 2, period);
  const groups = Object.keys(GROUP_LABELS) as ActionGroup[];
  const action = ACTIONS.find((a) => a.key === actionKey)!;
  const needsPlayer = action.type !== 'gk_conceded' && action.type !== 'gk_save';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={event ? 'Aktion bearbeiten' : 'Aktion nachtragen'}
      footer={
        <>
          {event && onDelete && (
            <button className="btn-ghost mr-auto text-red-600" onClick={onDelete}>
              <Trash2 className="h-4 w-4" /> Löschen
            </button>
          )}
          <button className="btn-secondary" onClick={onClose}>
            Abbrechen
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              const inP = parseMmSs(time);
              if (inP === null) return setErr('Spielzeit im Format mm:ss eingeben, z. B. 12:30');
              if (needsPlayer && !playerId) return setErr('Bitte Spieler wählen.');
              if (action.type === 'gk_save' && !playerId) return setErr('Für eine Parade bitte den Torhüter wählen.');
              const len = periodLengthS(game, period);
              onSave({ player_id: playerId || null, type: action.type, situation: action.situation, detail: action.detail, period, time_s: periodStartS(game, period) + Math.min(inP, len) });
            }}
          >
            <Save className="h-4 w-4" /> Speichern
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Spieler">
          <select className="input" value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
            <option value="">– ohne Spieler (z. B. Gegentor ohne Torhüter) –</option>
            {roster.map(({ r, p }) => (
              <option key={r.player_id} value={r.player_id}>
                #{r.jersey_number ?? '–'} {playerName(p)} ({r.position})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Aktion">
          <select className="input" value={actionKey} onChange={(e) => setActionKey(e.target.value)}>
            {groups.map((g) => (
              <optgroup key={g} label={GROUP_LABELS[g]}>
                {ACTIONS.filter((a) => a.group === g && !a.key.startsWith('gkx_')).map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Halbzeit">
            <select className="input" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
              {Array.from({ length: maxPeriod }, (_, i) => i + 1).map((p) => (
                <option key={p} value={p}>
                  {p <= game.periods ? `${p}. Halbzeit` : `${p - game.periods}. Verlängerung`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Zeit in der Halbzeit (mm:ss)">
            <input className="input" inputMode="numeric" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </Modal>
  );
}

export function ClockEditor({ open, onClose, game, period, inPeriodS, onSave }: { open: boolean; onClose: () => void; game: Game; period: number; inPeriodS: number; onSave: (period: number, inPeriodS: number) => void }) {
  const [p, setP] = useState(period);
  const [t, setT] = useState(fmtTime(inPeriodS));
  const [err, setErr] = useState('');
  useEffect(() => {
    if (open) {
      setP(period);
      setT(fmtTime(inPeriodS));
      setErr('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Spielzeit korrigieren"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Abbrechen
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              const s = parseMmSs(t);
              if (s === null || s > periodLengthS(game, p)) return setErr(`Zeit zwischen 00:00 und ${fmtTime(periodLengthS(game, p))} eingeben.`);
              onSave(p, s);
            }}
          >
            Übernehmen
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Halbzeit">
          <select className="input" value={p} onChange={(e) => setP(Number(e.target.value))}>
            {Array.from({ length: game.periods + 2 }, (_, i) => i + 1).map((x) => (
              <option key={x} value={x}>
                {x <= game.periods ? `${x}. Halbzeit` : `${x - game.periods}. Verlängerung`}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Laufende Zeit (mm:ss)" hint="Zeit innerhalb der Halbzeit">
          <input className="input text-lg font-bold" inputMode="numeric" value={t} onChange={(e) => setT(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[-60, -10, -1, 1, 10, 60].map((d) => (
          <button
            key={d}
            className="btn-secondary px-3 py-1.5"
            onClick={() => {
              const s = parseMmSs(t) ?? 0;
              setT(fmtTime(Math.max(0, Math.min(periodLengthS(game, p), s + d))));
            }}
          >
            {d > 0 ? '+' : ''}
            {Math.abs(d) >= 60 ? `${d / 60} min` : `${d} s`}
          </button>
        ))}
      </div>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </Modal>
  );
}

export function ScoreEditor({ open, onClose, game, own, opp, onSave }: { open: boolean; onClose: () => void; game: Game; own: number; opp: number; onSave: (adjOwn: number, adjOpp: number) => void }) {
  const [a, setA] = useState(game.score_adj_own);
  const [b, setB] = useState(game.score_adj_opp);
  useEffect(() => {
    if (open) {
      setA(game.score_adj_own);
      setB(game.score_adj_opp);
    }
  }, [open, game]);
  const Stepper = ({ v, set, label }: { v: number; set: (n: number) => void; label: string }) => (
    <div className="text-center">
      <div className="label">{label}</div>
      <div className="flex items-center justify-center gap-2">
        <button className="btn-secondary p-3" onClick={() => set(v - 1)} aria-label={`${label} verringern`}>
          <Minus className="h-5 w-5" />
        </button>
        <span className="w-12 text-2xl font-extrabold tabular-nums">{v > 0 ? `+${v}` : v}</span>
        <button className="btn-secondary p-3" onClick={() => set(v + 1)} aria-label={`${label} erhöhen`}>
          <Plus className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Spielstand manuell korrigieren"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn-primary" onClick={() => onSave(a, b)}>
            Übernehmen
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-500">
        Der Spielstand ergibt sich automatisch aus Toren und Gegentoren. Fehlen Aktionen, besser über „Aktion nachtragen“ ergänzen. Eine Korrektur hier ändert nur das Ergebnis, nicht die Spielerstatistik.
      </p>
      <div className="mb-4 text-center font-display text-5xl font-bold tabular-nums">
        {own - game.score_adj_own + a} : {opp - game.score_adj_opp + b}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Stepper v={a} set={setA} label="Eigene Tore" />
        <Stepper v={b} set={setB} label="Gegentore" />
      </div>
    </Modal>
  );
}

export function FinishDialog({ open, onClose, onFinish, score }: { open: boolean; onClose: () => void; onFinish: (release: boolean) => void; score: { own: number; opp: number } }) {
  const [release, setRelease] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Spiel abschließen"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Weiter erfassen
          </button>
          <button className="btn-primary" onClick={() => onFinish(release)}>
            Abschließen & Bericht anzeigen
          </button>
        </>
      }
    >
      <div className="mb-4 text-center font-display text-6xl font-bold tabular-nums">
        {score.own}:{score.opp}
      </div>
      <Toggle checked={release} onChange={setRelease} label="Statistiken sofort für Spieler freigeben" description="Kann jederzeit im Spielbericht geändert werden. Korrekturen sind auch nach dem Abschluss möglich." />
    </Modal>
  );
}
