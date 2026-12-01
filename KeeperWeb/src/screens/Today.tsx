import { useState } from 'react'
import { Activity, Battery, Bed, CalendarDays, Check, ChevronRight, ClipboardCheck, Dumbbell, HeartPulse, Lightbulb, Move,
  Play, Plus, Scale, Sparkles, Utensils, Watch, Waves } from 'lucide-react'
import { useStore } from '../app/store'
import { useNav } from '../app/nav'
import { useTrainingActions } from '../app/actions'
import { addMetric, coachContext, eventsOn, latestMetric, todaysCheckIn, upcomingEvents } from '../app/ops'
import { dayProgress } from '../core/analytics'
import { todayAnswer } from '../core/coach'
import { loadSummary, READINESS_LABEL } from '../core/readiness'
import { routinesForMinutes, sortedRoutines } from '../core/library'
import { L, formatMetric, num } from '../core/meta'
import { formatDayLong, formatDayShort, formatTime, sameDay } from '../core/date'
import type { CalendarEvent } from '../core/types'
import { Button, Card, EVENT_ICON, IconBox, MetricTile, Notice, NumberInput, ProgressBar, Ring, Sheet, readinessColor, Field } from '../ui/kit'
import { CheckInSheet } from './CheckIn'
import { CoachScreen } from './Coach'
import { NutritionScreen } from './Nutrition'

export function EventRow({ e, onStart, onOpen }: { e: CalendarEvent; onStart?: () => void; onOpen?: () => void }) {
  const I = EVENT_ICON[e.kind]
  return (
    <div className="cell" onClick={onOpen} style={{ cursor: onOpen ? 'pointer' : undefined }}>
      <IconBox icon={I} />
      <div className="grow">
        <div className="bold ellipsis">{e.title}{e.source === 'automatisch' && <span className="accent xs"> ✦</span>}</div>
        <div className="small muted">{formatTime(e.start)} · {e.durationMinutes} min · {L.intensity[e.intensity]}</div>
      </div>
      {e.completedSessionID ? <span className="badge accent"><Check size={12} />Erledigt</span>
        : onStart ? <button className="btn small" onClick={(ev) => { ev.stopPropagation(); onStart() }}><Play size={14} />Start</button> : null}
    </div>
  )
}

export function TodayScreen() {
  const { data, readiness, catalog, update } = useStore()
  const nav = useNav()
  const { startEvent, canStart, startEmpty, startMobility } = useTrainingActions()
  const now = new Date()
  const today = eventsOn(data, now)
  const upcoming = upcomingEvents(data, 7, now).filter((e) => !sameDay(new Date(e.start), now)).slice(0, 5)
  const prog = dayProgress(data.events, now)
  const checkIn = todaysCheckIn(data, now)
  const ctx = coachContext(data, catalog, now)
  const load = loadSummary(data.sessions, now)
  const p = data.profile!
  const hour = now.getHours()
  const greeting = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend'
  const m = (t: Parameters<typeof latestMetric>[1]) => latestMetric(data, t)
  const hasMorningValues = ['hrv', 'ruhepuls', 'schlafdauer', 'bodyBattery'].some((t) => { const x = m(t as never); return x && sameDay(new Date(x.date), now) })

  const openCheckIn = () => nav.open({ key: 'checkin', kind: 'sheet', render: (close) => <CheckInSheet onClose={close} /> })
  const openCoach = () => nav.push({ key: 'coach', title: 'Coach', render: () => <CoachScreen /> })
  const quickMobility = routinesForMinutes(10, sortedRoutines(catalog))[0]

  return (
    <div className="page root-header">
      <div className="row between">
        <div>
          <div className="muted small" style={{ marginTop: 8 }}>{formatDayLong(now)}</div>
          <h1 className="large-title" style={{ margin: '2px 0 14px', fontSize: 28 }}>{greeting}{p.name ? `, ${p.name}` : ''}</h1>
        </div>
        <button className="icon-box" style={{ border: 0, width: 44, height: 44, borderRadius: 22 }} onClick={openCoach} aria-label="Coach"><Sparkles size={20} /></button>
      </div>

      <div className="card">
        <div className="row" style={{ gap: 16 }}>
          <Ring value={readiness.score} color={readinessColor(readiness.level)} label={readiness.score !== undefined ? String(Math.round(readiness.score)) : '–'} sub="/100" />
          <div className="grow">
            <div className="xs muted">Regeneration</div>
            <div className="bold" style={{ fontSize: 20 }}>{READINESS_LABEL[readiness.level]}</div>
            <div className="small muted">{readiness.recommendation}</div>
          </div>
        </div>
        <div className="row between mt">
          <button className="btn small tinted" onClick={openCheckIn}><ClipboardCheck size={16} />{checkIn ? 'Check-in bearbeiten' : 'Check-in (30 s)'}</button>
          <button className="link-btn" onClick={() => nav.push({ key: 'ready', title: 'Regeneration', render: () => <ReadinessDetail /> })}>Details</button>
        </div>
      </div>

      {readiness.warnings.map((w) => <Notice key={w} kind={w.includes('ärztlich') ? 'danger' : 'warn'}>{w}</Notice>)}

      {!hasMorningValues && !data.settings.demoMode && (
        <button className="notice info" style={{ border: 0, width: '100%', textAlign: 'left' }} onClick={openCheckIn}>
          <Watch size={18} className="accent" />
          <div className="small grow"><b>Morgenwerte eintragen:</b> HRV, Ruhepuls, Schlaf und Body Battery aus der Garmin-Connect-App übernehmen – dauert 20 Sekunden und macht die Empfehlung genauer.</div>
          <ChevronRight size={18} className="muted" />
        </button>
      )}

      <Card title="Heutiger Plan" icon={CalendarDays}>
        {today.length === 0 && <div className="muted small">Heute ist nichts geplant.</div>}
        <div className="list" style={{ margin: '0 -16px', background: 'transparent' }}>
          {today.map((e) => <EventRow key={e.id} e={e} onStart={canStart(e) ? () => startEvent(e) : undefined} />)}
        </div>
      </Card>

      {ctx && (
        <Card title="Empfehlung" icon={Lightbulb} right={<span className="xs muted">Regelbasierte Empfehlung</span>}>
          <div className="pre small">{todayAnswer(ctx)}</div>
          <button className="link-btn" onClick={openCoach}>Coach fragen</button>
        </Card>
      )}

      <div className="section-title big"><HeartPulse size={20} className="accent" />Körper & Erholung</div>
      <div className="grid2 mb">
        {(['bodyBattery', 'hrv', 'schlafdauer', 'ruhepuls'] as const).map((t) => {
          const x = m(t)
          const icons = { bodyBattery: Battery, hrv: Waves, schlafdauer: Bed, ruhepuls: HeartPulse }
          const units = { bodyBattery: '/100', hrv: ' ms', schlafdauer: '', ruhepuls: ' bpm' }
          return <MetricTile key={t} icon={icons[t]} label={L.metric[t]} value={x ? formatMetric(t, x.value) : undefined} unit={units[t]} source={x?.source} date={x?.date} />
        })}
        <MetricTile icon={Activity} label="Belastung 7 Tage" value={load.acute7 > 0 ? num(load.acute7, 0) : undefined} unit=" AU" source={load.acute7 > 0 ? 'berechnet' : undefined} />
        <WeightTile />
      </div>

      <Card title="Fortschritt" icon={Check}>
        <div className="small row between"><span>Heute</span><span className="muted">{prog.todayDone}/{prog.todayTotal}</span></div>
        <ProgressBar value={prog.todayDone} max={prog.todayTotal} />
        <div className="small row between mt"><span>Diese Woche</span><span className="muted">{prog.weekDone}/{prog.weekTotal}</span></div>
        <ProgressBar value={prog.weekDone} max={prog.weekTotal} />
      </Card>

      {upcoming.length > 0 && (
        <>
          <div className="section-title">Demnächst</div>
          <div className="list">
            {upcoming.map((e) => (
              <div className="cell" key={e.id}>
                <IconBox icon={EVENT_ICON[e.kind]} size="sm" />
                <div className="grow"><div className="ellipsis">{e.title}</div><div className="small muted">{formatDayShort(e.start)}, {formatTime(e.start)}</div></div>
                {e.kind === 'spiel' && <span className="badge warn">Spiel</span>}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-title">Schnellstart</div>
      <div className="grid2 mb">
        <Button variant="secondary" icon={Dumbbell} onClick={startEmpty}>Freies Training</Button>
        <Button variant="secondary" icon={Move} onClick={() => quickMobility && startMobility(quickMobility)}>Mobility 10 min</Button>
        <Button variant="secondary" icon={Scale} onClick={() => nav.open({ key: 'weight', kind: 'sheet', render: (close) => <AddWeightSheet onClose={close} onSave={(v) => update((d) => addMetric(d, 'gewicht', v))} /> })}>Gewicht</Button>
        {p.nutritionMode !== 'aus'
          ? <Button variant="secondary" icon={Utensils} onClick={() => nav.push({ key: 'food', title: 'Ernährung', render: () => <NutritionScreen /> })}>Ernährung</Button>
          : <Button variant="secondary" icon={Plus} onClick={openCheckIn}>Check-in</Button>}
      </div>
    </div>
  )
}

function WeightTile() {
  const { data } = useStore()
  const w = latestMetric(data, 'gewicht')
  return <MetricTile icon={Scale} label="Gewicht" value={w ? formatMetric('gewicht', w.value) : undefined} unit=" kg" source={w?.source} date={w?.date} />
}

export function AddWeightSheet({ onClose, onSave }: { onClose: () => void; onSave: (v: number) => void }) {
  const { data } = useStore()
  const [v, setV] = useState<number | undefined>(latestMetric(data, 'gewicht')?.value ?? data.profile?.weightKg)
  return (
    <Sheet title="Gewicht eintragen" onClose={onClose}>
      <Field label="Körpergewicht (kg)"><NumberInput value={v} onChange={setV} /></Field>
      <div className="small muted mb">Tipp: Morgens nach dem Aufstehen wiegen. Die App zeigt den 7- und 30-Tage-Durchschnitt, damit Tagesschwankungen nicht täuschen.</div>
      <Button disabled={!v} onClick={() => { if (v) { onSave(v); onClose() } }}>Speichern</Button>
    </Sheet>
  )
}

export function ReadinessDetail() {
  const { readiness } = useStore()
  return (
    <div className="page">
      <div className="card center">
        <div style={{ display: 'inline-block' }}><Ring value={readiness.score} color={readinessColor(readiness.level)} label={readiness.score !== undefined ? String(Math.round(readiness.score)) : '–'} sub="/100" /></div>
        <div className="bold mt" style={{ fontSize: 20 }}>{READINESS_LABEL[readiness.level]}</div>
        <div className="small muted">{readiness.recommendation}</div>
      </div>
      {readiness.warnings.map((w) => <Notice key={w}>{w}</Notice>)}
      <div className="section-title">Bausteine der Bewertung</div>
      <div className="list">
        {readiness.components.map((c) => (
          <div className="cell" key={c.name}>
            <div className="grow"><div className="bold">{c.name}</div><div className="small muted">{c.detail}</div><div className="xs muted">Quelle: {L.source[c.source]} · Gewichtung {String(c.weight).replace('.', ',')}</div></div>
            <div className="bold" style={{ color: readinessColor(c.score >= 67 ? 'gruen' : c.score >= 45 ? 'gelb' : 'rot') }}>{Math.round(c.score)}</div>
          </div>
        ))}
        {!readiness.components.length && <div className="cell muted">Noch keine Daten.</div>}
      </div>
      {readiness.missing.length > 0 && <>
        <div className="section-title">Nicht verfügbar (wird nicht geschätzt)</div>
        <div className="card small muted">{readiness.missing.join(' · ')}</div>
      </>}
      <div className="xs muted">Die Bewertung ist eine Trainingsorientierung und keine medizinische Aussage. HRV und Ruhepuls werden mit deinem persönlichen 28-Tage-Durchschnitt verglichen (ab 5 Messungen).</div>
    </div>
  )
}
