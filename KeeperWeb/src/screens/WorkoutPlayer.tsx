// Geführter Trainingsmodus: Schritt für Schritt, Pausentimer, Supersätze/Zirkel, RPE, Alternativen, Rekorde.
import { useEffect, useMemo, useState } from 'react'
import { Award, Check, ChevronDown, ChevronLeft, ChevronRight, List, Pause, Play, Plus, Repeat, SkipForward, Timer, X } from 'lucide-react'
import { useStore } from '../app/store'
import { useNav } from '../app/nav'
import { cancelSession, finishSession, updateSession } from '../app/ops'
import { alternatives, availableEquipment, parseRepRange } from '../core/library'
import { formatDuration, num } from '../core/meta'
import { compareSession, lastLog, suggestProgression, RECORD_LABEL, type PersonalRecord } from '../core/progression'
import { activeSeconds, completedSetCount, newSet, pause, resume, totalVolume, workSets } from '../core/session'
import { iso, uuid } from '../core/date'
import type { Exercise, ExerciseLog, SetLog, WorkoutSession } from '../core/types'
import { BigStepper, Button, Chips, Notice, Sheet, confirmAction } from '../ui/kit'
import { beep, keepAwake, unlockAudio, vibrate } from '../ui/sound'
import { ExercisePicker } from './ExercisePicker'

interface Step { log: number; set: number; restAfter: number; blockLabel?: string }

/** Reihenfolge der Sätze: Einzelübungen nacheinander, Supersätze/Zirkel rundenweise abwechselnd. */
function buildSteps(s: WorkoutSession, template: ReturnType<typeof useStore>['catalog']['templates'][string] | undefined, ex: Record<string, Exercise>): Step[] {
  const steps: Step[] = []
  const groups: number[][] = []
  s.exercises.forEach((l, i) => {
    const g = groups.find((x) => s.exercises[x[0]].blockID && s.exercises[x[0]].blockID === l.blockID)
    if (g) g.push(i); else groups.push([i])
  })
  for (const g of groups) {
    const block = template?.blocks.find((b) => b.id === s.exercises[g[0]].blockID)
    const itemOf = (li: number) => block?.items.find((it) => it.exerciseID === (s.exercises[li].substitutedFromID ?? s.exercises[li].exerciseID))
    const restOf = (li: number) => itemOf(li)?.restSeconds ?? ex[s.exercises[li].exerciseID]?.defaultRestSeconds ?? 90
    if (!block || block.kind === 'einzeln' || g.length === 1) {
      for (const li of g) s.exercises[li].sets.forEach((st, si) => steps.push({ log: li, set: si, restAfter: st.type === 'aufwaermen' ? 60 : restOf(li) }))
      continue
    }
    const label = block.kind === 'supersatz' ? 'Supersatz' : 'Zirkel'
    for (const li of g) s.exercises[li].sets.forEach((st, si) => { if (st.type === 'aufwaermen') steps.push({ log: li, set: si, restAfter: 45, blockLabel: label }) })
    const rounds = Math.max(...g.map((li) => s.exercises[li].sets.filter((x) => x.type !== 'aufwaermen').length))
    for (let r = 0; r < rounds; r++) {
      g.forEach((li, k) => {
        const work = s.exercises[li].sets.map((x, i) => ({ x, i })).filter(({ x }) => x.type !== 'aufwaermen')
        if (!work[r]) return
        const lastInRound = k === g.length - 1
        steps.push({ log: li, set: work[r].i, restAfter: lastInRound ? block.restAfterRoundSeconds : Math.min(restOf(li), 20), blockLabel: `${label} · Runde ${r + 1}/${rounds}` })
      })
    }
  }
  return steps
}

export function WorkoutPlayer({ sessionID, onClose }: { sessionID: string; onClose: () => void }) {
  const { data, catalog, update, readiness } = useStore()
  const nav = useNav()
  const session = data.sessions.find((s) => s.id === sessionID)
  const template = session?.templateID ? catalog.templates[session.templateID] : undefined
  const steps = useMemo(() => (session ? buildSteps(session, template, catalog.exercises) : []), [session, template, catalog.exercises])
  const firstOpen = steps.findIndex((st) => !session?.exercises[st.log]?.sets[st.set]?.completed)
  const [idx, setIdx] = useState(firstOpen >= 0 ? firstOpen : 0)
  const [rest, setRest] = useState<{ until: number; total: number } | null>(null)
  const [, tick] = useState(0)
  const [view, setView] = useState<'step' | 'overview'>('step')
  const [finished, setFinished] = useState<{ records: PersonalRecord[]; session: WorkoutSession } | null>(null)

  useEffect(() => { unlockAudio(); keepAwake(true); const t = setInterval(() => tick((x) => x + 1), 500); return () => { clearInterval(t); keepAwake(false) } }, [])
  useEffect(() => {
    if (!rest) return
    const left = rest.until - Date.now()
    if (left <= 0) {
      setRest(null)
      if (data.settings.restTimerSound) beep(3)
      if (data.settings.restTimerHaptics) vibrate([200, 100, 200])
    } else if (left <= 3500 && left > 3000 && data.settings.restTimerSound) beep(1, 660)
  })

  if (finished) return <FinishedView {...finished} onClose={onClose} />
  if (!session) return <div className="page"><p>Einheit nicht gefunden.</p><Button onClick={onClose}>Schließen</Button></div>

  const save = (s: WorkoutSession) => update((d) => updateSession(d, s))
  const setLog = (li: number, l: ExerciseLog) => save({ ...session, exercises: session.exercises.map((x, i) => (i === li ? l : x)) })
  const setSet = (li: number, si: number, ch: Partial<SetLog>) => {
    const l = session.exercises[li]
    setLog(li, { ...l, sets: l.sets.map((x, i) => (i === si ? { ...x, ...ch } : x)) })
  }
  const paused = session.status === 'pausiert'
  const step = steps[Math.min(idx, steps.length - 1)]
  const elapsed = activeSeconds(session)

  const completeStep = () => {
    if (!step) return
    const l = session.exercises[step.log]
    // Werte in folgende, noch offene Sätze derselben Übung übernehmen
    const cur = l.sets[step.set]
    const sets = l.sets.map((x, i) => {
      if (i === step.set) return { ...x, completed: true, completedAt: iso(new Date()) }
      if (i > step.set && !x.completed && x.type === cur.type) return { ...x, weightKg: x.weightKg ?? cur.weightKg, reps: x.reps ?? cur.reps }
      return x
    })
    setLog(step.log, { ...l, sets })
    const next = idx + 1
    if (next < steps.length) {
      setIdx(next)
      if (data.settings.autoStartRestTimer && step.restAfter > 0) setRest({ until: Date.now() + step.restAfter * 1000, total: step.restAfter })
    } else setView('overview')
  }

  const finishFlow = () => nav.open({ key: 'finish', kind: 'sheet', render: (close) => (
    <FinishSheet session={session} onClose={close} onFinish={(rpe, notes) => {
      let res: { records: PersonalRecord[]; session: WorkoutSession } | null = null
      update((d) => { const [next, records, s] = finishSession(d, { ...session, notes }, rpe); res = { records, session: s }; return next })
      close()
      keepAwake(false)
      if (res) setFinished(res)
    }} />
  ) })

  const cancelFlow = () => {
    if (confirmAction('Einheit verwerfen? Die erfassten Sätze werden nicht gespeichert.')) { update((d) => cancelSession(d, session)); onClose() }
  }

  const addExercise = () => nav.open({ key: 'pick', kind: 'sheet', render: (close) => <ExercisePicker onClose={close} onPick={(e) => {
    const range = parseRepRange(e.recommendedReps)
    const sets = Array.from({ length: e.recommendedSets }, () => newSet({ reps: e.measure === 'zeit' ? undefined : range?.[1], durationSeconds: e.measure === 'zeit' ? e.defaultDurationSeconds : undefined }))
    save({ ...session, exercises: [...session.exercises, { id: uuid(), exerciseID: e.id, sets, notes: '' }] })
  }} /> })

  return (
    <div>
      <div className="page-header">
        <div className="side"><button className="back" onClick={onClose}><ChevronDown size={24} />Minimieren</button></div>
        <h2>{formatDuration(elapsed)}</h2>
        <div className="side right"><button className="link-btn" onClick={finishFlow}>Beenden</button></div>
      </div>
      <div className="page">
        <div className="row between mb">
          <div className="grow"><div className="bold ellipsis" style={{ fontSize: 20 }}>{session.name}</div><div className="small muted">{completedSetCount(session)} Sätze · {num(totalVolume(session), 0)} kg Volumen</div></div>
          <button className="btn small secondary" onClick={() => save(paused ? resume(session) : pause(session))}>{paused ? <><Play size={16} />Weiter</> : <><Pause size={16} />Pause</>}</button>
        </div>
        {readiness.blockProgression && <Notice>Beschwerden im Check-in angegeben: keine Gewichtssteigerung, schmerzhafte Übungen auslassen oder Alternative wählen.</Notice>}
        {paused && <Notice kind="info">Pausiert – die Pausenzeit zählt nicht zur Trainingsdauer.</Notice>}

        <div className="seg">
          <button className={view === 'step' ? 'on' : ''} onClick={() => setView('step')}>Aktueller Satz</button>
          <button className={view === 'overview' ? 'on' : ''} onClick={() => setView('overview')}><List size={14} /> Übersicht</button>
        </div>

        {rest && view === 'step' && <RestCard rest={rest} setRest={setRest} />}

        {view === 'step' && step && !rest && (
          <StepView session={session} step={step} idx={idx} total={steps.length} setSet={setSet} onComplete={completeStep}
            onPrev={() => setIdx(Math.max(0, idx - 1))} onNext={() => setIdx(Math.min(steps.length - 1, idx + 1))}
            onSwap={(e) => setLog(step.log, { ...session.exercises[step.log], exerciseID: e.id, substitutedFromID: session.exercises[step.log].substitutedFromID ?? session.exercises[step.log].exerciseID })}
            readinessBlock={readiness.blockProgression} readinessLevel={readiness.level} history={data.sessions} />
        )}
        {view === 'step' && !step && (
          <div className="card center"><div className="muted mb">Diese Einheit hat noch keine Übungen.</div><Button icon={Plus} onClick={addExercise}>Übung hinzufügen</Button></div>
        )}
        {view === 'step' && step && steps.every((st) => session.exercises[st.log]?.sets[st.set]?.completed) && (
          <div className="card center"><div className="bold mb">Alle Sätze erledigt 💪</div><Button onClick={finishFlow}>Einheit abschließen</Button></div>
        )}

        {view === 'overview' && (
          <Overview session={session} steps={steps} onJump={(i) => { setIdx(i); setView('step') }} setLog={setLog} />
        )}

        <div className="grid2 mt">
          <Button variant="secondary" icon={Plus} onClick={addExercise}>Übung</Button>
          <Button variant="danger" icon={X} onClick={cancelFlow}>Verwerfen</Button>
        </div>
      </div>
    </div>
  )
}

function RestCard({ rest, setRest }: { rest: { until: number; total: number }; setRest: (r: { until: number; total: number } | null) => void }) {
  const left = Math.max(0, Math.ceil((rest.until - Date.now()) / 1000))
  return (
    <div className="card center">
      <div className="small muted row" style={{ justifyContent: 'center', gap: 6 }}><Timer size={16} />Pause</div>
      <div className="timer-huge" style={{ margin: '12px 0' }}>{formatDuration(left)}</div>
      <div className="progress mb"><div style={{ width: `${(1 - left / rest.total) * 100}%` }} /></div>
      <div className="grid3">
        <Button variant="secondary" onClick={() => setRest({ ...rest, until: rest.until - 15000 })}>−15 s</Button>
        <Button variant="secondary" onClick={() => setRest({ until: rest.until + 15000, total: rest.total + 15 })}>+15 s</Button>
        <Button variant="tinted" icon={SkipForward} onClick={() => setRest(null)}>Weiter</Button>
      </div>
    </div>
  )
}

function StepView({ session, step, idx, total, setSet, onComplete, onPrev, onNext, onSwap, readinessBlock, readinessLevel, history }: {
  session: WorkoutSession; step: Step; idx: number; total: number; setSet: (li: number, si: number, ch: Partial<SetLog>) => void
  onComplete: () => void; onPrev: () => void; onNext: () => void; onSwap: (e: Exercise) => void
  readinessBlock: boolean; readinessLevel: Parameters<typeof suggestProgression>[4]; history: WorkoutSession[]
}) {
  const { catalog, data } = useStore()
  const nav = useNav()
  const log = session.exercises[step.log]
  const set = log.sets[step.set]
  const ex = catalog.exercises[log.exerciseID]
  const [timer, setTimer] = useState<{ end: number } | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { setTimer(null) }, [idx])
  useEffect(() => {
    if (!timer) return
    const t = setInterval(() => {
      tick((x) => x + 1)
      if (Date.now() >= timer.end) { clearInterval(t); setTimer(null); beep(3); vibrate([200, 100, 200]) }
    }, 250)
    return () => clearInterval(t)
  }, [timer])
  if (!ex) return <div className="card">Unbekannte Übung ({log.exerciseID})</div>
  const workIndex = log.sets.slice(0, step.set + 1).filter((x) => x.type === set.type).length
  const workCount = log.sets.filter((x) => x.type === set.type).length
  const prev = lastLog(ex.id, history.filter((s) => s.id !== session.id))
  const prevSets = prev ? workSets(prev) : []
  const sug = suggestProgression(ex, ex.recommendedReps, history.filter((s) => s.id !== session.id), readinessBlock, readinessLevel)
  const av = data.profile ? availableEquipment(data.profile, 'ueberall') : undefined
  const alts = alternatives(catalog, ex, av)
  const timed = ex.measure === 'zeit'
  const left = timer ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)) : set.durationSeconds ?? ex.defaultDurationSeconds ?? 30

  return (
    <div className="card">
      <div className="row between xs muted"><span>Schritt {idx + 1} von {total}</span>{step.blockLabel && <span className="badge accent">{step.blockLabel}</span>}</div>
      <div className="bold mt" style={{ fontSize: 24, lineHeight: 1.15 }}>{ex.name}</div>
      <div className="muted small">{set.type === 'aufwaermen' ? `Aufwärmsatz ${workIndex}/${workCount}` : `Satz ${workIndex} von ${workCount}`}{ex.perSide ? ' · pro Seite' : ''}{log.substitutedFromID ? ` · statt ${catalog.exercises[log.substitutedFromID]?.name ?? ''}` : ''}</div>
      {prevSets.length > 0 && <div className="small mt">Letztes Mal: {prevSets.map((s) => s.weightKg ? `${num(s.weightKg)}×${s.reps ?? '–'}` : s.reps ? `${s.reps} Wdh.` : `${s.durationSeconds ?? '–'} s`).join(' · ')}</div>}
      {set.type === 'arbeit' && <div className="xs muted mt">{sug.reason}</div>}

      <div className="mt" style={{ display: 'grid', gap: 10, gridTemplateColumns: ex.measure === 'gewichtWiederholungen' ? '1fr 1fr' : '1fr' }}>
        {ex.measure === 'gewichtWiederholungen' && <BigStepper label="Gewicht" unit="kg" value={set.weightKg} step={ex.weightIncrementKg || 2.5} decimals={2} onChange={(v) => setSet(step.log, step.set, { weightKg: v })} />}
        {(ex.measure === 'gewichtWiederholungen' || ex.measure === 'wiederholungen') && <BigStepper label="Wiederholungen" value={set.reps} step={1} onChange={(v) => setSet(step.log, step.set, { reps: v })} />}
        {ex.measure === 'distanz' && <BigStepper label="Distanz" unit="m" value={set.distanceMeters} step={5} onChange={(v) => setSet(step.log, step.set, { distanceMeters: v })} />}
      </div>
      {timed && (
        <div className="center mt">
          <div className="timer-big">{formatDuration(left)}</div>
          <div className="row" style={{ justifyContent: 'center' }}>
            {!timer ? <button className="btn small tinted" onClick={() => { unlockAudio(); setTimer({ end: Date.now() + (set.durationSeconds ?? ex.defaultDurationSeconds ?? 30) * 1000 }) }}><Play size={16} />Timer starten</button>
              : <button className="btn small secondary" onClick={() => setTimer(null)}>Stopp</button>}
            <button className="btn small secondary" onClick={() => setSet(step.log, step.set, { durationSeconds: Math.max(5, (set.durationSeconds ?? 30) - 5) })}>−5 s</button>
            <button className="btn small secondary" onClick={() => setSet(step.log, step.set, { durationSeconds: (set.durationSeconds ?? 30) + 5 })}>+5 s</button>
          </div>
        </div>
      )}
      {set.type === 'arbeit' && !timed && (
        <div className="mt">
          <div className="xs muted mb">Anstrengung (RPE, optional) – 10 = keine Wiederholung mehr möglich</div>
          <Chips value={set.rpe} options={[6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => [v, String(v).replace('.', ',')] as [number, string])}
            onChange={(v) => setSet(step.log, step.set, { rpe: set.rpe === v ? undefined : v, rir: set.rpe === v ? undefined : Math.max(0, Math.round(10 - v)) })} />
        </div>
      )}
      <div className="mt"><Button size="big" icon={Check} onClick={onComplete}>{set.completed ? 'Erneut bestätigen' : 'Satz abschließen'}</Button></div>
      <div className="row between mt">
        <button className="link-btn row" onClick={onPrev} disabled={idx === 0}><ChevronLeft size={18} />Zurück</button>
        {alts.length > 0 && <button className="link-btn row" style={{ gap: 4 }} onClick={() => nav.open({ key: 'alt', kind: 'sheet', render: (close) => <ExercisePicker title="Alternative wählen" only={alts} onClose={close} onPick={onSwap} /> })}><Repeat size={16} />Alternative</button>}
        <button className="link-btn row" onClick={onNext} disabled={idx >= total - 1}>Überspringen<ChevronRight size={18} /></button>
      </div>
      {ex.instructions.length > 0 && (
        <details className="mt small"><summary className="muted">Ausführung</summary><ol style={{ paddingLeft: 18 }}>{ex.instructions.map((t) => <li key={t}>{t}</li>)}</ol>
          {ex.safetyNotes.length > 0 && <div className="muted">Sicherheit: {ex.safetyNotes.join(' ')}</div>}</details>
      )}
    </div>
  )
}

function Overview({ session, steps, onJump, setLog }: { session: WorkoutSession; steps: Step[]; onJump: (i: number) => void; setLog: (li: number, l: ExerciseLog) => void }) {
  const { catalog } = useStore()
  return (
    <div>
      {session.exercises.map((l, li) => {
        const ex = catalog.exercises[l.exerciseID]
        return (
          <div className="card" key={l.id}>
            <div className="row between"><div className="bold">{ex?.name ?? l.exerciseID}</div>
              <button className="link-btn small" onClick={() => setLog(li, { ...l, sets: [...l.sets, newSet({ weightKg: l.sets.at(-1)?.weightKg, reps: l.sets.at(-1)?.reps, durationSeconds: l.sets.at(-1)?.durationSeconds })] })}>+ Satz</button></div>
            {l.sets.map((s, si) => {
              const stepIdx = steps.findIndex((st) => st.log === li && st.set === si)
              return (
                <div className="set-row" key={s.id} onClick={() => stepIdx >= 0 && onJump(stepIdx)}>
                  <div className="n">{s.type === 'aufwaermen' ? 'W' : si + 1 - l.sets.filter((x, k) => k < si && x.type === 'aufwaermen').length}</div>
                  <div className="small">{s.weightKg !== undefined ? `${num(s.weightKg)} kg` : ex?.measure === 'zeit' ? `${s.durationSeconds ?? '–'} s` : '–'}</div>
                  <div className="small">{s.reps !== undefined ? `${s.reps} Wdh.` : ''}{s.rpe ? ` · RPE ${String(s.rpe).replace('.', ',')}` : ''}</div>
                  <div className={`check ${s.completed ? 'on' : ''}`}><Check size={18} /></div>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

function FinishSheet({ session, onClose, onFinish }: { session: WorkoutSession; onClose: () => void; onFinish: (rpe: number | undefined, notes: string) => void }) {
  const [rpe, setRpe] = useState<number | undefined>(7)
  const [notes, setNotes] = useState(session.notes)
  const done = completedSetCount(session)
  return (
    <Sheet title="Einheit abschließen" onClose={onClose}>
      <div className="small muted mb">{done} Sätze erledigt · {formatDuration(activeSeconds(session))} aktive Zeit. Nicht abgeschlossene Sätze werden verworfen.</div>
      <div className="field"><div className="lbl">Wie anstrengend war die gesamte Einheit? (Session-RPE, 1 = sehr leicht, 10 = maximal)</div>
        <Chips value={rpe} options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => [v, String(v)] as [number, string])} onChange={setRpe} /></div>
      <div className="small muted mb">Daraus berechnet die App deine Trainingsbelastung (RPE × Minuten) für die Erholungsbewertung.</div>
      <div className="field"><div className="lbl">Notiz</div><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="z. B. Knie gut, Sprünge explosiv" /></div>
      <Button disabled={done === 0} onClick={() => onFinish(rpe, notes)}>Speichern</Button>
      {done === 0 && <div className="xs muted center mt">Mindestens einen Satz abschließen oder die Einheit verwerfen.</div>}
    </Sheet>
  )
}

function FinishedView({ records, session, onClose }: { records: PersonalRecord[]; session: WorkoutSession; onClose: () => void }) {
  const { catalog, data } = useStore()
  const comparison = compareSession(session, data.sessions)
  return (
    <div className="page" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 32px)' }}>
      <div className="center"><div className="large-title">Stark! 💪</div><div className="muted">{session.name} abgeschlossen</div></div>
      <div className="grid3 mt mb">
        <div className="tile"><div className="t-label">Dauer</div><div className="t-value">{Math.round(activeSeconds(session) / 60)}<small>min</small></div></div>
        <div className="tile"><div className="t-label">Sätze</div><div className="t-value">{completedSetCount(session)}</div></div>
        <div className="tile"><div className="t-label">Volumen</div><div className="t-value">{num(totalVolume(session), 0)}<small>kg</small></div></div>
      </div>
      {records.length > 0 && (
        <div className="card"><h3><Award size={18} className="accent" />Neue Rekorde</h3>
          {records.map((r) => <div key={r.id} className="row between small mt"><span>{catalog.exercises[r.exerciseID]?.name}: {RECORD_LABEL[r.kind]}</span><b>{r.detail}</b></div>)}
        </div>
      )}
      {comparison.some((c) => c.volumeChangePercent !== undefined) && (
        <div className="card"><h3>Vergleich zur letzten Einheit</h3>
          {comparison.filter((c) => c.volumeChangePercent !== undefined).map((c) => (
            <div key={c.exerciseID} className="row between small mt"><span>{catalog.exercises[c.exerciseID]?.name}</span>
              <b style={{ color: c.volumeChangePercent! >= 0 ? 'var(--green)' : 'var(--orange)' }}>{c.volumeChangePercent! >= 0 ? '+' : '−'}{Math.abs(Math.round(c.volumeChangePercent!))} % Volumen</b></div>
          ))}
        </div>
      )}
      <Button size="big" onClick={onClose}>Fertig</Button>
    </div>
  )
}
