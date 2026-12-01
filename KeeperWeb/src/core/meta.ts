// Beschriftungen und Eigenschaften der Aufzählungen – aus dem Swift-Kern exportiert (data/meta.json).
import metaJSON from '../data/meta.json'
import type { DataSource, EventKind, MetricType, PerformanceTestType, SeasonPhase } from './types'

const meta = metaJSON as Record<string, Record<string, string>>

export const L = {
  seasonPhase: meta.seasonPhase,
  trainingLevel: meta.trainingLevel,
  equipment: meta.equipment,
  muscle: meta.muscleGroup,
  goal: meta.trainingGoal,
  intensity: meta.intensity,
  location: meta.trainingLocation,
  workoutType: meta.workoutType,
  mobilityFocus: meta.mobilityFocus,
  bodyArea: meta.bodyArea,
  category: meta.exerciseCategory,
  moment: meta.routineMoment,
  eventKind: meta.eventKind as Record<EventKind, string>,
  nutritionMode: meta.nutritionMode,
  weightGoal: meta.weightGoalType,
  meal: meta.mealType,
  appearance: meta.appearanceMode,
  test: meta.performanceTest as Record<PerformanceTestType, string>,
  metric: meta.metric as Record<MetricType, string>,
  source: { ...meta.dataSource, manuell: 'Manuell (aus Garmin Connect übertragen)' } as Record<DataSource, string>,
}

export const label = (map: Record<string, string>, key: string | undefined) => (key ? map[key] ?? key : '')

export const seasonExplanation = (p: SeasonPhase) => meta.seasonPhaseExplanation[p]
export const strengthPerWeek = (p: SeasonPhase) => Number(meta.seasonPhaseStrength[p])
export const isStrengthType = (t: string) => meta.workoutTypeStrength[t] === '1'
export const metricUnit = (m: MetricType) => meta.metricUnit[m] ?? ''
export const testUnit = (t: PerformanceTestType) => meta.performanceTestUnit[t]
export const testHigherIsBetter = (t: PerformanceTestType) => meta.performanceTestHigherBetter[t] === '1'
export const testCategory = (t: PerformanceTestType) => meta.performanceTestCategory[t]
export const testProtocol = (t: PerformanceTestType) => meta.performanceTestProtocol[t]

export const EQUIPMENT_ALWAYS = ['keine', 'wand']
export const EQUIPMENT_HOME = Object.keys(meta.equipmentHome)
export const EQUIPMENT_GYM = Object.keys(meta.equipmentGym)
export const EQUIPMENT_HALL = Object.keys(meta.equipmentHall)

export const keys = <T extends string>(map: Record<string, string>) => Object.keys(map) as T[]

export const EVENT_KIND_IS_TRAINING = (k: EventKind) => k !== 'termin' && k !== 'sonstiges'

export function formatMetric(type: MetricType, value: number): string {
  if (type === 'schlafdauer') {
    const h = Math.floor(value)
    const m = Math.round((value - h) * 60)
    return `${h} h ${m} min`
  }
  if (type === 'gewicht' || type === 'koerperfett' || type === 'vo2max') return value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return String(Math.round(value))
}

export const num = (v: number, digits = 1) =>
  v.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: digits })
export const fixed = (v: number, digits = 1) =>
  v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const signed = (v: number, digits = 1) => (v >= 0 ? '+' : '−') + fixed(Math.abs(v), digits)
export const formatKg = (v: number) => `${num(v, 1)} kg`
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
