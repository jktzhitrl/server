// Geführte Mobility-Routine: Countdown je Übung, Seitenwechsel, Übungswechsel mit Ansage per Signalton.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Pause, Play, SkipForward } from 'lucide-react'
import { useStore } from '../app/store'
import { completeMobility } from '../app/ops'
import { routineTotalSeconds } from '../core/library'
import { formatDuration } from '../core/meta'
import type { MobilityRoutine } from '../core/types'
import { Button } from '../ui/kit'
import { beep, keepAwake, unlockAudio, vibrate } from '../ui/sound'

interface Phase { kind: 'uebung' | 'wechsel'; exerciseID: string; seconds: number; label: string; cue: string }

function buildPhases(r: MobilityRoutine): Phase[] {
  const out: Phase[] = []
  r.steps.forEach((s, i) => {
    if (s.perSide) {
      out.push({ kind: 'uebung', exerciseID: s.exerciseID, seconds: s.durationSeconds, label: 'Linke Seite', cue: s.cue })
      out.push({ kind: 'wechsel', exerciseID: s.exerciseID, seconds: r.transitionSeconds, label: 'Seitenwechsel', cue: '' })
      out.push({ kind: 'uebung', exerciseID: s.exerciseID, seconds: s.durationSeconds, label: 'Rechte Seite', cue: s.cue })
    } else out.push({ kind: 'uebung', exerciseID: s.exerciseID, seconds: s.durationSeconds, label: '', cue: s.cue })
    if (i < r.steps.length - 1) out.push({ kind: 'wechsel', exerciseID: r.steps[i + 1].exerciseID, seconds: r.transitionSeconds, label: 'Nächste Übung', cue: '' })
  })
  return out
}

export function MobilityPlayer({ routine, onClose }: { routine: MobilityRoutine; onClose: () => void }) {
  const { catalog, update } = useStore()
  const phases = useMemo(() => buildPhases(routine), [routine])
  const [i, setI] = useState(-1) // -1 = Start
  const [left, setLeft] = useState(phases[0]?.seconds ?? 0)
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(false)
  const elapsed = useRef(0)

  useEffect(() => { keepAwake(true); return () => { keepAwake(false) } }, [])
  useEffect(() => {
    if (!running || done) return
    const t = setInterval(() => {
      elapsed.current += 1
      setLeft((l) => {
        if (l <= 4 && l > 1) beep(1, 660)
        if (l > 1) return l - 1
        const next = i + 1
        if (next >= phases.length) { setDone(true); setRunning(false); beep(3); vibrate([300, 100, 300]); return 0 }
        setI(next)
        beep(phases[next].kind === 'wechsel' ? 1 : 2, phases[next].kind === 'wechsel' ? 520 : 880)
        vibrate(150)
        return phases[next].seconds
      })
    }, 1000)
    return () => clearInterval(t)
  }, [running, i, done, phases])

  const finish = () => { update((d) => completeMobility(d, routine, Math.max(elapsed.current, 60))); onClose() }
  const phase = phases[Math.max(0, i)]
  const ex = phase ? catalog.exercises[phase.exerciseID] : undefined
  const remainingTotal = phases.slice(Math.max(0, i) + 1).reduce((a, p) => a + p.seconds, 0) + (i < 0 ? phases[0]?.seconds ?? 0 : left)

  return (
    <div>
      <div className="page-header">
        <div className="side"><button className="back" onClick={onClose}><ChevronDown size={24} />Schließen</button></div>
        <h2>{routine.name}</h2>
        <div className="side right" />
      </div>
      <div className="page">
        {done ? (
          <div className="center" style={{ paddingTop: 40 }}>
            <div className="large-title">Geschafft ✓</div>
            <p className="muted">{routine.name} – {Math.round(elapsed.current / 60)} min</p>
            <Button size="big" onClick={finish}>Speichern</Button>
          </div>
        ) : i < 0 ? (
          <div>
            <div className="card"><div className="muted small">{routine.summary}</div><div className="bold mt">{Math.round(routineTotalSeconds(routine) / 60)} min · {routine.steps.length} Übungen</div></div>
            <div className="list">{routine.steps.map((s) => <div className="cell" key={s.id}><div className="grow">{catalog.exercises[s.exerciseID]?.name ?? s.exerciseID}<div className="small muted">{s.durationSeconds} s{s.perSide ? ' pro Seite' : ''}{s.cue ? ` · ${s.cue}` : ''}</div></div></div>)}</div>
            <Button size="big" icon={Play} onClick={() => { unlockAudio(); beep(2); setI(0); setLeft(phases[0].seconds); setRunning(true) }}>Starten</Button>
            <div className="xs muted center mt">Signaltöne kündigen Übungs- und Seitenwechsel an. Lautlos-Schalter am iPhone beachten.</div>
          </div>
        ) : (
          <div className="center">
            <div className="badge accent" style={{ marginTop: 12 }}>{phase.kind === 'wechsel' ? phase.label : phase.label || `Übung ${routine.steps.findIndex((s) => s.exerciseID === phase.exerciseID) + 1}/${routine.steps.length}`}</div>
            <div className="bold" style={{ fontSize: 26, margin: '12px 0 4px' }}>{phase.kind === 'wechsel' ? `Gleich: ${ex?.name ?? ''}` : ex?.name}</div>
            {phase.cue && <div className="muted">{phase.cue}</div>}
            <div className="timer-huge" style={{ margin: '28px 0', color: phase.kind === 'wechsel' ? 'var(--text-2)' : 'var(--text)' }}>{left}</div>
            <div className="small muted mb">Restzeit gesamt {formatDuration(remainingTotal)}</div>
            {phase.kind === 'uebung' && ex && <div className="card small" style={{ textAlign: 'left' }}>{ex.instructions.slice(0, 3).map((t) => <div key={t}>• {t}</div>)}</div>}
            <div className="grid2">
              <Button variant="secondary" icon={running ? Pause : Play} onClick={() => setRunning(!running)}>{running ? 'Pause' : 'Weiter'}</Button>
              <Button variant="tinted" icon={SkipForward} onClick={() => { const n = i + 1; if (n >= phases.length) { setDone(true); setRunning(false) } else { setI(n); setLeft(phases[n].seconds) } }}>Überspringen</Button>
            </div>
            <button className="link-btn mt" onClick={() => setDone(true)}>Routine beenden</button>
          </div>
        )}
      </div>
    </div>
  )
}
