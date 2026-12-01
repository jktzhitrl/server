// Progression, Rekorde und Vergleich (entspricht Progression.swift).
import { parseRepRange } from './library'
import { bestE1RM, estimatedOneRepMax, logVolume, setVolume, workSets } from './session'
import type { ReadinessLevel } from './readiness'
import type { Exercise, ExerciseLog, WorkoutSession } from './types'

export type ProgressionKind = 'steigern' | 'wiederholungenSteigern' | 'halten' | 'reduzieren' | 'ersteEinheit'
export interface ProgressionSuggestion { kind: ProgressionKind; weightKg?: number; targetReps?: number; reason: string }

const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined)
const roundTo = (v: number, step: number) => Math.max(0, Math.round(v / step) * step)
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','))

export function lastLog(exerciseID: string, history: WorkoutSession[]): ExerciseLog | undefined {
  const sorted = history.filter((s) => s.status === 'abgeschlossen').sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  for (const s of sorted) {
    const l = s.exercises.find((e) => e.exerciseID === exerciseID && workSets(e).length > 0)
    if (l) return l
  }
  return undefined
}

export function suggestProgression(ex: Exercise, plannedReps: string, history: WorkoutSession[],
  blockProgression: boolean, readiness: ReadinessLevel = 'unbekannt'): ProgressionSuggestion {
  if (ex.measure !== 'gewichtWiederholungen' && ex.measure !== 'wiederholungen') {
    return { kind: 'halten', reason: 'Zeit-/Distanzübung: Qualität vor Dauer, steigere nur, wenn die Ausführung sauber bleibt.' }
  }
  const [lo, hi] = parseRepRange(plannedReps) ?? parseRepRange(ex.recommendedReps) ?? [8, 12]
  const last = lastLog(ex.id, history)
  if (!last || !workSets(last).length) {
    return { kind: 'ersteEinheit', targetReps: lo, reason: `Erste Einheit: Wähle ein Gewicht, mit dem du ${hi} saubere Wiederholungen mit 2–3 Wdh. Reserve schaffst.` }
  }
  const sets = workSets(last)
  const weights = sets.map((s) => s.weightKg).filter((x): x is number => x !== undefined)
  const weight = weights.length ? Math.max(...weights) : undefined
  const reps = sets.map((s) => s.reps).filter((x): x is number => x !== undefined)
  const minReps = reps.length ? Math.min(...reps) : 0
  const avgRPE = avg(sets.map((s) => s.rpe).filter((x): x is number => x !== undefined))
  const rirs = sets.map((s) => s.rir).filter((x): x is number => x !== undefined)
  const minRIR = rirs.length ? Math.min(...rirs) : undefined

  if (blockProgression || readiness === 'rot') {
    return blockProgression
      ? { kind: 'halten', weightKg: weight, targetReps: lo, reason: 'Keine Steigerung wegen angegebener Beschwerden oder starkem Muskelkater. Gewicht halten oder reduzieren und schmerzfrei bleiben.' }
      : { kind: 'reduzieren', weightKg: weight !== undefined ? roundTo(weight * 0.9, ex.weightIncrementKg) : undefined, targetReps: lo, reason: 'Geringe Erholung heute: ca. 10 % weniger Gewicht, Technik und Tempo im Fokus.' }
  }
  const tooHard = (avgRPE ?? 0) >= 9.5 || ((minRIR ?? 3) === 0 && minReps < lo)
  if (minReps < lo || tooHard) {
    return { kind: 'reduzieren', weightKg: weight !== undefined ? roundTo(weight - ex.weightIncrementKg, ex.weightIncrementKg) : undefined, targetReps: lo,
      reason: `Letztes Mal unter ${lo} Wdh. bzw. am Limit. Gewicht leicht reduzieren und sauber in den Zielbereich kommen.` }
  }
  const hitTop = minReps >= hi
  const reserve = (avgRPE === undefined || avgRPE <= 8.5) && (minRIR === undefined || minRIR >= 1)
  if (hitTop && reserve) {
    if (weight !== undefined && ex.measure === 'gewichtWiederholungen') {
      return { kind: 'steigern', weightKg: weight + ex.weightIncrementKg, targetReps: lo,
        reason: `Alle Sätze mit ${hi}+ Wdh. und Reserve geschafft → +${fmt(ex.weightIncrementKg)} kg, wieder bei ${lo} Wdh. starten.` }
    }
    return { kind: 'steigern', targetReps: hi + 2, reason: 'Oberes Ende erreicht. Schwierigere Variante wählen oder Wiederholungen erhöhen.' }
  }
  const target = Math.min(minReps + 1, hi)
  return { kind: 'wiederholungenSteigern', weightKg: weight, targetReps: target, reason: `Gleiches Gewicht, Ziel: ${target} Wdh. pro Satz.` }
}

export type RecordKind = 'schwerstesGewicht' | 'geschaetztes1RM' | 'meisteWiederholungen' | 'groesstesVolumen' | 'laengsteZeit'
export const RECORD_LABEL: Record<RecordKind, string> = {
  schwerstesGewicht: 'Schwerstes Gewicht', geschaetztes1RM: 'Geschätztes 1RM', meisteWiederholungen: 'Meiste Wiederholungen',
  groesstesVolumen: 'Größtes Satzvolumen', laengsteZeit: 'Längste Zeit',
}
export interface PersonalRecord { id: string; exerciseID: string; kind: RecordKind; value: number; date: string; detail: string }

export function personalRecords(sessions: WorkoutSession[]): PersonalRecord[] {
  const best = new Map<string, PersonalRecord>()
  const consider = (r: Omit<PersonalRecord, 'id'>) => {
    const id = `${r.exerciseID}-${r.kind}`
    const e = best.get(id)
    if (e && e.value >= r.value) return
    best.set(id, { ...r, id })
  }
  for (const s of sessions) {
    if (s.status !== 'abgeschlossen') continue
    for (const log of s.exercises) {
      for (const set of workSets(log)) {
        const base = { exerciseID: log.exerciseID, date: s.startedAt }
        if (set.weightKg && set.weightKg > 0) consider({ ...base, kind: 'schwerstesGewicht', value: set.weightKg, detail: `${fmt(set.weightKg)} kg × ${set.reps ?? 0}` })
        const e = estimatedOneRepMax(set)
        if (e !== undefined) consider({ ...base, kind: 'geschaetztes1RM', value: e, detail: `${fmt(Math.round(e * 10) / 10)} kg (Epley)` })
        if ((set.weightKg ?? 0) === 0 && set.reps !== undefined) consider({ ...base, kind: 'meisteWiederholungen', value: set.reps, detail: `${set.reps} Wdh.` })
        const v = setVolume(set)
        if (v > 0) consider({ ...base, kind: 'groesstesVolumen', value: v, detail: `${fmt(v)} kg` })
        if (set.durationSeconds !== undefined && set.reps === undefined) consider({ ...base, kind: 'laengsteZeit', value: set.durationSeconds, detail: `${set.durationSeconds} s` })
      }
    }
  }
  return [...best.values()].sort((a, b) => b.date.localeCompare(a.date))
}

/** In dieser Einheit neu aufgestellte Rekorde. Die erste Ausführung einer Übung zählt nicht als Rekord. */
export function newRecords(session: WorkoutSession, previous: WorkoutSession[]): PersonalRecord[] {
  const before = new Map(personalRecords(previous.filter((s) => s.id !== session.id)).map((r) => [r.id, r]))
  return personalRecords([session]).filter((r) => {
    if (r.kind === 'groesstesVolumen') return false
    const old = before.get(r.id)
    return old !== undefined && r.value > old.value
  })
}

export interface ExerciseComparison {
  exerciseID: string
  previousVolume: number
  currentVolume: number
  previousBest1RM?: number
  currentBest1RM?: number
  previousDate?: string
  volumeChangePercent?: number
}

export function compareSession(session: WorkoutSession, history: WorkoutSession[]): ExerciseComparison[] {
  const earlier = history.filter((s) => s.id !== session.id && s.startedAt < session.startedAt)
  return session.exercises.map((log) => {
    const prev = lastLog(log.exerciseID, earlier)
    const prevDate = earlier.filter((s) => s.exercises.some((e) => e.exerciseID === log.exerciseID)).map((s) => s.startedAt).sort().pop()
    const pv = prev ? logVolume(prev) : 0
    const cv = logVolume(log)
    return { exerciseID: log.exerciseID, previousVolume: pv, currentVolume: cv, previousBest1RM: prev ? bestE1RM(prev) : undefined,
      currentBest1RM: bestE1RM(log), previousDate: prevDate, volumeChangePercent: pv > 0 ? (cv - pv) / pv * 100 : undefined }
  })
}
