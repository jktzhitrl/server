// Aktionen auf dem App-Zustand als reine Funktionen (entspricht AppStore.swift).
import { preferredMetrics, suggestedNutritionGoals } from '../core/analytics'
import type { CoachContext } from '../core/coach'
import { type Catalog, sortedRoutines } from '../core/library'
import { adjustForReadiness, materializeRecurring, planWeek, recurrenceKey, undoChange } from '../core/planner'
import { suggestProgression, newRecords, type PersonalRecord } from '../core/progression'
import { evaluateReadiness, type ReadinessResult } from '../core/readiness'
import { finish, startSession } from '../core/session'
import { addDays, iso, sameDay, uuid } from '../core/date'
import type { AppData, AthleteProfile, CalendarEvent, DailyCheckIn, MetricSample, MetricType, MobilityRoutine,
  PlanChange, WorkoutSession, WorkoutTemplate } from '../core/types'

export const latestMetric = (d: AppData, type: MetricType): MetricSample | undefined =>
  preferredMetrics(d.metrics.filter((m) => m.type === type)).sort((a, b) => b.date.localeCompare(a.date))[0]

export const todaysCheckIn = (d: AppData, day = new Date()): DailyCheckIn | undefined =>
  d.checkIns.filter((c) => sameDay(new Date(c.date), day)).sort((a, b) => b.date.localeCompare(a.date))[0]

export const readinessFor = (d: AppData, day = new Date()): ReadinessResult =>
  evaluateReadiness(day, preferredMetrics(d.metrics, 30, day), todaysCheckIn(d, day), d.sessions)

export const eventsOn = (d: AppData, day: Date) =>
  d.events.filter((e) => sameDay(new Date(e.start), day)).sort((a, b) => a.start.localeCompare(b.start))

export function upcomingEvents(d: AppData, days = 7, now = new Date()): CalendarEvent[] {
  const end = now.getTime() + days * 86400000
  return d.events.filter((e) => new Date(e.start).getTime() + e.durationMinutes * 60000 >= now.getTime() && new Date(e.start).getTime() <= end)
    .sort((a, b) => a.start.localeCompare(b.start))
}

export const completedSessions = (d: AppData) =>
  d.sessions.filter((s) => s.status === 'abgeschlossen').sort((a, b) => b.startedAt.localeCompare(a.startedAt))

export const activeSession = (d: AppData) =>
  d.sessions.filter((s) => s.status === 'laufend' || s.status === 'pausiert').sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]

export function coachContext(d: AppData, catalog: Catalog, now = new Date()): CoachContext | undefined {
  if (!d.profile) return undefined
  return { now, profile: d.profile, readiness: readinessFor(d, now), todaysEvents: eventsOn(d, now), upcomingEvents: upcomingEvents(d, 7, now),
    recentSessions: completedSessions(d).slice(0, 10), exercises: catalog.exercises, templates: catalog.templates,
    routines: sortedRoutines(catalog), checkIn: todaysCheckIn(d, now) }
}

const pushChanges = (d: AppData, changes: PlanChange[]): PlanChange[] => [...changes, ...d.planChanges].slice(0, 300)

export function applyReadinessToToday(d: AppData, now = new Date()): AppData {
  const r = adjustForReadiness(now, d.events, readinessFor(d, now), now)
  return r.changes.length ? { ...d, events: r.events, planChanges: pushChanges(d, r.changes) } : d
}

export function planCurrentAndNextWeek(d: AppData, catalog: Catalog, now = new Date()): AppData {
  if (!d.profile) return d
  let events = d.events
  const changes: PlanChange[] = []
  const skipped = new Set(d.skippedRecurrences ?? [])
  for (const offset of [0, 1]) {
    const week = addDays(now, offset * 7)
    events = materializeRecurring(week, d.profile, events, skipped)
    const r = planWeek(week, d.profile, events, catalog.templates, catalog.routines, now)
    events = r.events
    changes.push(...r.changes)
  }
  return applyReadinessToToday({ ...d, events, planChanges: pushChanges(d, changes) }, now)
}

export function planWeekContaining(d: AppData, catalog: Catalog, day: Date, now = new Date()): AppData {
  if (!d.profile) return d
  const base = materializeRecurring(day, d.profile, d.events, new Set(d.skippedRecurrences ?? []))
  const r = planWeek(day, d.profile, base, catalog.templates, catalog.routines, now)
  return { ...d, events: r.events, planChanges: pushChanges(d, r.changes) }
}

export const undo = (d: AppData, change: PlanChange): AppData =>
  ({ ...d, events: undoChange(change, d.events), planChanges: d.planChanges.filter((c) => c.id !== change.id) })

export function saveEvent(d: AppData, event: CalendarEvent): AppData {
  const i = d.events.findIndex((e) => e.id === event.id)
  let events: CalendarEvent[]
  if (i >= 0) {
    const changed = JSON.stringify(d.events[i]) !== JSON.stringify(event)
    // Manuell bearbeitete automatische Einträge werden fixiert
    events = d.events.map((e, k) => (k === i ? { ...event, locked: event.locked || (changed && event.source === 'automatisch') } : e))
  } else events = [...d.events, event]
  return { ...d, events: events.sort((a, b) => a.start.localeCompare(b.start)) }
}

export function deleteEvent(d: AppData, event: CalendarEvent): AppData {
  const skipped = event.recurringID ? [...(d.skippedRecurrences ?? []), recurrenceKey(event.recurringID, new Date(event.start))] : d.skippedRecurrences
  return { ...d, events: d.events.filter((e) => e.id !== event.id), skippedRecurrences: skipped }
}

export function completeOnboarding(d: AppData, profile: AthleteProfile, catalog: Catalog): AppData {
  const metrics = profile.weightKg > 0 ? [...d.metrics, { id: uuid(), type: 'gewicht' as const, value: profile.weightKg, date: iso(new Date()), source: 'manuell' as const }] : d.metrics
  const next: AppData = { ...d, profile, metrics,
    nutritionGoals: suggestedNutritionGoals(profile, profile.recurringSessions.length + profile.maxExtraSessionsPerWeek) }
  return planCurrentAndNextWeek(next, catalog)
}

export function saveCheckIn(d: AppData, c: DailyCheckIn, metrics: MetricSample[]): AppData {
  const day = new Date(c.date)
  // Morgenwerte desselben Tages aus manueller Eingabe ersetzen
  const types = new Set(metrics.map((m) => m.type))
  const kept = d.metrics.filter((m) => !(m.source === 'manuell' && types.has(m.type) && sameDay(new Date(m.date), day) && m.type !== 'gewicht'))
  const next = { ...d, checkIns: [...d.checkIns.filter((x) => !sameDay(new Date(x.date), day)), c], metrics: [...kept, ...metrics] }
  return applyReadinessToToday(next)
}

export function startWorkout(d: AppData, catalog: Catalog, t: WorkoutTemplate, eventID?: string): [AppData, string] {
  const running = activeSession(d)
  if (running) return [d, running.id]
  const s = startSession(t, catalog.exercises, new Date(), eventID)
  const r = readinessFor(d)
  const items = t.blocks.flatMap((b) => b.items)
  s.exercises = s.exercises.map((log) => {
    const ex = catalog.exercises[log.exerciseID]
    if (!ex) return log
    const item = items.find((i) => i.exerciseID === ex.id)
    const sug = suggestProgression(ex, item?.reps ?? ex.recommendedReps, d.sessions, r.blockProgression, r.level)
    return { ...log, sets: log.sets.map((set) => {
      if (set.type === 'arbeit') {
        return { ...set, weightKg: sug.weightKg ?? set.weightKg, reps: sug.targetReps !== undefined && ex.measure !== 'zeit' ? sug.targetReps : set.reps }
      }
      return sug.weightKg !== undefined ? { ...set, weightKg: Math.round((sug.weightKg * 0.5) / 2.5) * 2.5, reps: 8 } : set
    }) }
  })
  s.isDemo = d.settings.demoMode
  return [{ ...d, sessions: [...d.sessions, s] }, s.id]
}

export function emptyTemplate(): WorkoutTemplate {
  return { id: 'frei-' + uuid(), name: 'Freies Training', type: 'eigene', summary: '', goals: [], estimatedMinutes: 45,
    intensity: 'mittel', location: 'ueberall', phases: ['saisonvorbereitung', 'wettkampfphase', 'saisonpause', 'uebergang'], blocks: [], isFavorite: false, isCustom: true }
}

export const updateSession = (d: AppData, s: WorkoutSession): AppData => ({ ...d, sessions: d.sessions.map((x) => (x.id === s.id ? s : x)) })

export function finishSession(d: AppData, session: WorkoutSession, rpe?: number): [AppData, PersonalRecord[], WorkoutSession] {
  let s: WorkoutSession = { ...session, exercises: session.exercises.map((e) => ({ ...e, sets: e.sets.filter((x) => x.completed) })).filter((e) => e.sets.length) }
  s = finish(s, rpe)
  const records = newRecords(s, d.sessions)
  let linked = false
  let events = d.events.map((e) => {
    if (!linked && s.calendarEventID && e.id === s.calendarEventID) { linked = true; return { ...e, completedSessionID: s.id } }
    return e
  })
  if (!linked) {
    const i = events.findIndex((e) => e.templateID === s.templateID && sameDay(new Date(e.start), new Date(s.startedAt)) && !e.completedSessionID)
    if (i >= 0) events = events.map((e, k) => (k === i ? { ...e, completedSessionID: s.id } : e))
  }
  return [{ ...updateSession(d, s), events }, records, s]
}

export const cancelSession = (d: AppData, s: WorkoutSession): AppData => ({ ...d, sessions: d.sessions.filter((x) => x.id !== s.id) })

export function completeMobility(d: AppData, routine: MobilityRoutine, seconds: number, now = new Date()): AppData {
  let done = false
  const events = d.events.map((e) => {
    if (!done && e.mobilityRoutineID === routine.id && sameDay(new Date(e.start), now) && !e.completedSessionID) { done = true; return { ...e, completedSessionID: uuid() } }
    return e
  })
  return { ...d, events, mobilityCompletions: [...d.mobilityCompletions, { id: uuid(), routineID: routine.id, date: iso(now), seconds, isDemo: d.settings.demoMode }] }
}

export const addMetric = (d: AppData, type: MetricType, value: number, date = new Date()): AppData =>
  ({ ...d, metrics: [...d.metrics, { id: uuid(), type, value, date: iso(date), source: d.settings.demoMode ? 'demo' : 'manuell' }] })

export const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
