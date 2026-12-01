// Satz- und Einheitenlogik (entspricht Session.swift).
import { parseRepRange } from './library'
import type { Exercise, ExerciseLog, SetLog, WorkoutSession, WorkoutTemplate } from './types'
import { iso, uuid } from './date'

export const setVolume = (s: SetLog) => (s.weightKg ?? 0) * (s.reps ?? 0)
export function estimatedOneRepMax(s: SetLog): number | undefined {
  const w = s.weightKg, r = s.reps
  if (!w || !r || w <= 0 || r <= 0) return undefined
  if (r === 1) return w
  return w * (1 + Math.min(r, 12) / 30)
}
export const workSets = (l: ExerciseLog) => l.sets.filter((s) => s.type !== 'aufwaermen' && s.completed)
export const logVolume = (l: ExerciseLog) => workSets(l).reduce((a, s) => a + setVolume(s), 0)
export function bestE1RM(l: ExerciseLog): number | undefined {
  const v = workSets(l).map(estimatedOneRepMax).filter((x): x is number => x !== undefined)
  return v.length ? Math.max(...v) : undefined
}

export function activeSeconds(s: WorkoutSession, now = new Date()): number {
  const end = s.endedAt ? new Date(s.endedAt) : s.status === 'pausiert' ? new Date(s.pausedAt ?? now) : now
  return Math.max(0, (end.getTime() - new Date(s.startedAt).getTime()) / 1000 - s.pausedSeconds)
}
export const durationMinutes = (s: WorkoutSession) => activeSeconds(s, s.endedAt ? new Date(s.endedAt) : new Date()) / 60
export const sessionLoad = (s: WorkoutSession) =>
  s.sessionRPE !== undefined && s.status === 'abgeschlossen' ? s.sessionRPE * durationMinutes(s) : undefined
export const totalVolume = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + logVolume(e), 0)
export const completedSetCount = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + workSets(e).length, 0)

export function pause(s: WorkoutSession, at = new Date()): WorkoutSession {
  return s.status === 'laufend' ? { ...s, status: 'pausiert', pausedAt: iso(at) } : s
}
export function resume(s: WorkoutSession, at = new Date()): WorkoutSession {
  if (s.status !== 'pausiert' || !s.pausedAt) return s
  return { ...s, pausedSeconds: s.pausedSeconds + (at.getTime() - new Date(s.pausedAt).getTime()) / 1000, pausedAt: undefined, status: 'laufend' }
}
export function finish(s: WorkoutSession, rpe: number | undefined, at = new Date()): WorkoutSession {
  const r = resume(s, at)
  return { ...r, status: 'abgeschlossen', endedAt: iso(at), sessionRPE: rpe }
}
export function cancel(s: WorkoutSession, at = new Date()): WorkoutSession {
  return { ...resume(s, at), status: 'abgebrochen', endedAt: iso(at) }
}

export function newSet(partial: Partial<SetLog> = {}): SetLog {
  return { id: uuid(), type: 'arbeit', completed: false, ...partial }
}

export function startSession(t: WorkoutTemplate, lookup: Record<string, Exercise>, at = new Date(), calendarEventID?: string): WorkoutSession {
  const logs: ExerciseLog[] = []
  for (const block of t.blocks) {
    for (const item of block.items) {
      const ex = lookup[item.exerciseID]
      const setCount = block.kind === 'einzeln' ? item.sets : Math.max(block.rounds, 1)
      const sets: SetLog[] = Array.from({ length: item.warmupSets }, () => newSet({ type: 'aufwaermen' }))
      const range = parseRepRange(item.reps)
      for (let i = 0; i < setCount; i++) {
        sets.push(newSet({
          reps: ex?.measure === 'zeit' ? undefined : range?.[1],
          durationSeconds: item.durationSeconds ?? (ex?.measure === 'zeit' ? ex?.defaultDurationSeconds : undefined),
        }))
      }
      logs.push({ id: uuid(), exerciseID: item.exerciseID, blockID: block.id, sets, notes: '' })
    }
  }
  return { id: uuid(), templateID: t.id, name: t.name, type: t.type, startedAt: iso(at), status: 'laufend',
    pausedSeconds: 0, exercises: logs, notes: '', calendarEventID, isDemo: false }
}
