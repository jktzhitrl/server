import { useState } from 'react'
import { ChevronLeft, ChevronRight, History, Lock, Plus, Trash2, Undo2, Wand2 } from 'lucide-react'
import { useStore } from '../app/store'
import { useNav } from '../app/nav'
import { useTrainingActions } from '../app/actions'
import { deleteEvent, eventsOn, planWeekContaining, saveEvent, undo } from '../app/ops'
import { makeEvent } from '../core/planner'
import { L, num } from '../core/meta'
import { sortedRoutines, sortedTemplates } from '../core/library'
import { addDays, formatDayLong, formatDM, formatMonth, formatPlanDay, formatTime, fromDateInput, iso, sameDay, startOfWeek, toDateInput, weekdayShort, WEEKDAYS_MONDAY_FIRST } from '../core/date'
import type { CalendarEvent, EventKind } from '../core/types'
import { Button, Chips, Field, Notice, NumberInput, PageHeader, RootHeader, Segmented, Sheet, ToggleCell, confirmAction } from '../ui/kit'
import { EventRow } from './Today'

type Mode = 'tag' | 'woche' | 'monat'

export function CalendarScreen() {
  const { data, update } = useStore()
  const nav = useNav()
  const { startEvent, canStart } = useTrainingActions()
  const [mode, setMode] = useState<Mode>('woche')
  const [sel, setSel] = useState(new Date())

  const shift = (d: number) => setSel(mode === 'tag' ? addDays(sel, d) : mode === 'woche' ? addDays(sel, 7 * d) : new Date(sel.getFullYear(), sel.getMonth() + d, 1))
  const title = mode === 'tag' ? formatDayLong(sel) : mode === 'woche' ? `${formatDM(startOfWeek(sel))} – ${formatDM(addDays(startOfWeek(sel), 6))} ${sel.getFullYear()}` : formatMonth(sel)
  const openEditor = (e?: CalendarEvent, day?: Date) => nav.open({ key: 'ev', kind: 'sheet', render: (close) => <EventEditor initial={e} day={day ?? sel} onClose={close} /> })
  const row = (e: CalendarEvent) => <EventRow key={e.id} e={e} onStart={canStart(e) ? () => startEvent(e) : undefined} onOpen={() => openEditor(e)} />

  return (
    <div>
      <RootHeader title="Kalender" right={<button className="btn small" onClick={() => openEditor()} aria-label="Neuer Eintrag"><Plus size={18} /></button>} />
      <div className="page">
        <Segmented value={mode} onChange={setMode} options={[['tag', 'Tag'], ['woche', 'Woche'], ['monat', 'Monat']]} />
        <div className="row between mb">
          <button className="link-btn" onClick={() => shift(-1)} aria-label="zurück"><ChevronLeft size={24} /></button>
          <button className="bold" style={{ background: 'none', border: 0 }} onClick={() => setSel(new Date())}>{title}</button>
          <button className="link-btn" onClick={() => shift(1)} aria-label="vor"><ChevronRight size={24} /></button>
        </div>

        {mode === 'tag' && <div className="list">{eventsOn(data, sel).map(row)}{!eventsOn(data, sel).length && <div className="cell muted">Keine Einträge.</div>}</div>}

        {mode === 'woche' && WEEKDAYS_MONDAY_FIRST.map((_, i) => {
          const day = addDays(startOfWeek(sel), i)
          const evs = eventsOn(data, day)
          const isGame = evs.some((e) => e.kind === 'spiel')
          return (
            <div key={i}>
              <div className="section-title row between" style={{ color: sameDay(day, new Date()) ? 'var(--accent-text)' : undefined }}><span>{formatPlanDay(day)}</span>{isGame && <span>Spieltag</span>}</div>
              <div className="list">{evs.map(row)}{!evs.length && <button className="cell muted small" onClick={() => openEditor(undefined, day)}>frei</button>}</div>
            </div>
          )
        })}

        {mode === 'monat' && <MonthGrid sel={sel} onSelect={(d) => { setSel(d) }} />}
        {mode === 'monat' && <div className="mt"><div className="section-title">{formatDayLong(sel)}</div><div className="list">{eventsOn(data, sel).map(row)}{!eventsOn(data, sel).length && <div className="cell muted">Keine Einträge.</div>}</div></div>}

        <div className="stack mt">
          <Button icon={Wand2} onClick={() => update((d, c) => planWeekContaining(d, c, sel))}>Woche automatisch planen</Button>
          <Button variant="secondary" icon={History} onClick={() => nav.push({ key: 'changes', title: 'Planänderungen', render: () => <PlanChanges /> })}>Planänderungen ({data.planChanges.length})</Button>
        </div>
        <div className="xs muted mt">✦ = automatisch geplant. Manuelle, wiederkehrende und fixierte Einträge verändert die Planung nie. Kein Kraft- oder Sprungtraining am Spieltag, am Tag davor und danach.</div>
      </div>
    </div>
  )
}

function MonthGrid({ sel, onSelect }: { sel: Date; onSelect: (d: Date) => void }) {
  const { data } = useStore()
  const first = new Date(sel.getFullYear(), sel.getMonth(), 1)
  const start = startOfWeek(first)
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const colors: Partial<Record<EventKind, string>> = { spiel: 'var(--orange)', krafttraining: 'var(--accent-text)', mannschaftstraining: '#5ac8fa', mobility: '#bf5af2', regeneration: 'var(--green)' }
  return (
    <div className="cal-grid">
      {WEEKDAYS_MONDAY_FIRST.map((w) => <div key={w} className="dow">{weekdayShort(w)}</div>)}
      {days.map((d) => {
        const evs = eventsOn(data, d)
        return (
          <button key={d.toISOString()} className={`cal-day ${d.getMonth() !== sel.getMonth() ? 'other' : ''} ${sameDay(d, new Date()) ? 'today' : ''} ${sameDay(d, sel) ? 'sel' : ''}`} onClick={() => onSelect(d)}>
            <span className="num">{d.getDate()}</span>
            <span className="dots">{evs.slice(0, 4).map((e) => <span key={e.id} className="dot" style={{ background: colors[e.kind] ?? 'var(--text-3)' }} />)}</span>
          </button>
        )
      })}
    </div>
  )
}

function PlanChanges() {
  const { data, update } = useStore()
  return (
    <div>
      <PageHeader title="Planänderungen" />
      <div className="page">
        <div className="small muted mb">Jede automatische Änderung ist begründet und lässt sich rückgängig machen. Rückgängig gemachte Einträge werden fixiert und nicht erneut automatisch geändert.</div>
        {!data.planChanges.length && <div className="empty">Noch keine Änderungen.</div>}
        <div className="list">
          {data.planChanges.slice(0, 100).map((c) => (
            <div className="cell" key={c.id} style={{ alignItems: 'flex-start' }}>
              <div className="grow">
                <div className="row" style={{ gap: 6 }}><span className={`badge ${c.action === 'entfernt' ? 'warn' : 'accent'}`}>{c.action === 'hinzugefuegt' ? 'Hinzugefügt' : c.action === 'angepasst' ? 'Angepasst' : 'Entfernt'}</span><span className="xs muted">{formatDM(c.date)}, {formatTime(c.date)}</span></div>
                <div className="bold small mt">{c.summary}</div>
                <div className="small muted">{c.reason}</div>
              </div>
              <button className="btn small secondary" onClick={() => update((d) => undo(d, c))}><Undo2 size={14} /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function EventEditor({ initial, day, onClose }: { initial?: CalendarEvent; day: Date; onClose: () => void }) {
  const { update, catalog } = useStore()
  const { startEvent, canStart } = useTrainingActions()
  const base = new Date(day); base.setHours(17, 0, 0, 0)
  const [e, setE] = useState<CalendarEvent>(initial ?? makeEvent({ kind: 'krafttraining', title: 'Krafttraining', start: iso(base), durationMinutes: 60 }))
  const start = new Date(e.start)
  const setStart = (d: Date) => setE({ ...e, start: iso(d) })
  const save = () => { update((d) => saveEvent(d, e)); onClose() }
  return (
    <Sheet title={initial ? 'Eintrag' : 'Neuer Eintrag'} onClose={onClose} action={<button className="link-btn" onClick={save}>Sichern</button>}>
      {e.autoReason && <Notice kind="info"><b>Automatisch geplant:</b> {e.autoReason}</Notice>}
      {initial && canStart(e) && <div className="mb"><Button onClick={() => { onClose(); startEvent(e) }}>Jetzt starten</Button></div>}
      <Field label="Art"><Chips value={e.kind} options={Object.entries(L.eventKind) as [EventKind, string][]} onChange={(k) => setE({ ...e, kind: k, title: e.title === L.eventKind[e.kind] || !e.title ? L.eventKind[k] : e.title, important: k === 'spiel' || e.important })} /></Field>
      <Field label="Titel"><input value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} /></Field>
      <div className="field-row">
        <Field label="Datum"><input type="date" value={toDateInput(start)} onChange={(x) => setStart(fromDateInput(x.target.value, start))} /></Field>
        <Field label="Uhrzeit"><input type="time" value={formatTime(start)} onChange={(x) => { const [h, m] = x.target.value.split(':').map(Number); const d = new Date(start); d.setHours(h || 0, m || 0); setStart(d) }} /></Field>
      </div>
      <div className="field-row">
        <Field label="Dauer (min)"><NumberInput decimals={0} value={e.durationMinutes} onChange={(v) => setE({ ...e, durationMinutes: v ?? 60 })} /></Field>
        <Field label="Intensität"><select value={e.intensity} onChange={(x) => setE({ ...e, intensity: x.target.value as CalendarEvent['intensity'] })}>{Object.entries(L.intensity).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      </div>
      {['krafttraining', 'regeneration', 'torhuetertraining', 'sonstiges'].includes(e.kind) && (
        <Field label="Einheit (zum Starten)"><select value={e.templateID ?? ''} onChange={(x) => { const t = catalog.templates[x.target.value]; setE({ ...e, templateID: x.target.value || undefined, mobilityRoutineID: undefined, title: t ? t.name : e.title, durationMinutes: t ? t.estimatedMinutes : e.durationMinutes }) }}>
          <option value="">–</option>{sortedTemplates(catalog).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.estimatedMinutes} min)</option>)}</select></Field>
      )}
      {e.kind === 'mobility' && (
        <Field label="Routine"><select value={e.mobilityRoutineID ?? ''} onChange={(x) => { const r = catalog.routines[x.target.value]; setE({ ...e, mobilityRoutineID: x.target.value || undefined, templateID: undefined, title: r ? r.name : e.title }) }}>
          <option value="">–</option>{sortedRoutines(catalog).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      )}
      <div className="list">
        <ToggleCell title="Wichtig" checked={e.important} onChange={(v) => setE({ ...e, important: v })} />
        <ToggleCell title="Fixieren" subtitle="Automatische Planung verändert diesen Eintrag nicht" checked={e.locked} onChange={(v) => setE({ ...e, locked: v })} />
      </div>
      <Field label="Notiz"><textarea value={e.notes} onChange={(x) => setE({ ...e, notes: x.target.value })} /></Field>
      <div className="small muted mb">{e.source === 'automatisch' ? 'Automatisch geplant' : e.source === 'wiederkehrend' ? 'Aus deinen festen Trainings/Spieltagen (Profil)' : 'Manuell'}{e.locked && <> · <Lock size={12} /> fixiert</>}{e.completedSessionID ? ' · erledigt' : ''}</div>
      <Button onClick={save}>Speichern</Button>
      {initial && <div className="mt"><Button variant="danger" icon={Trash2} onClick={() => { if (confirmAction(e.recurringID ? 'Diesen einzelnen Termin löschen? (Andere Wochen bleiben erhalten.)' : 'Eintrag löschen?')) { update((d) => deleteEvent(d, e)); onClose() } }}>Löschen</Button></div>}
      <div className="xs muted center mt">{num(e.durationMinutes, 0)} min · bis {formatTime(new Date(start.getTime() + e.durationMinutes * 60000))}</div>
    </Sheet>
  )
}
