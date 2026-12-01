// Standardwerte, tolerantes Laden (fehlende Felder → Standard) und Demo-Bereinigung.
import type { AppData, AppSettings, AthleteProfile } from './types'
import { uuid } from './date'

export const SCHEMA_VERSION = 1

export const defaultSettings = (): AppSettings => ({
  appearance: 'system', accentHex: '#7CFF4F', demoMode: false, aiConsent: false, aiEnabled: false,
  restTimerSound: true, restTimerHaptics: true, autoStartRestTimer: true, healthKitEnabled: false,
  writeWorkoutsToHealth: false, garminRelayURL: '', cloudBackupEnabled: false, units: 'metrisch',
})

export const defaultProfile = (): AthleteProfile => ({
  name: '', age: 20, heightCm: 185, weightKg: 85, trainingLevel: 'fortgeschritten', league: '',
  goals: ['explosivkraft', 'reaktion', 'hueftbeweglichkeit', 'verletzungspraevention'], personalGoalsText: '',
  recurringSessions: [
    { id: uuid(), kind: 'mannschaftstraining', title: 'Mannschaftstraining', weekday: 3, start: { hour: 19, minute: 30 }, durationMinutes: 90, intensity: 'hoch' },
    { id: uuid(), kind: 'mannschaftstraining', title: 'Mannschaftstraining', weekday: 5, start: { hour: 19, minute: 30 }, durationMinutes: 90, intensity: 'hoch' },
  ],
  gameDays: [7], defaultGameTime: { hour: 18, minute: 0 }, availableMinutesPerSession: 60, maxExtraSessionsPerWeek: 3,
  equipment: ['keine', 'wand', 'gymnastikmatte', 'widerstandsband', 'tennisball'], gymAccess: true, hallAccess: true,
  mobilityLevel: 3, limitations: [], preferredTrainingDays: [2, 4, 6], preferredTrainingTime: { hour: 17, minute: 0 },
  garminModel: '', seasonPhase: 'wettkampfphase', weightGoal: 'halten', nutritionMode: 'einfach',
})

export const emptyData = (): AppData => ({
  schemaVersion: SCHEMA_VERSION, settings: defaultSettings(), customExercises: [], customTemplates: [],
  hiddenTemplateIDs: [], favoriteTemplateIDs: [], favoriteExerciseIDs: [], customRoutines: [], favoriteRoutineIDs: [],
  events: [], planChanges: [], sessions: [], mobilityCompletions: [], checkIns: [], metrics: [], syncStatus: [],
  measurements: [], photos: [], foods: [], water: [], mealPlan: [], games: [], tests: [], coachHistory: [], skippedRecurrences: [],
})

/** Tolerant: ergänzt fehlende Felder (ältere Versionen oder Export der nativen App). */
export function normalizeData(raw: Partial<AppData>): AppData {
  const base = emptyData()
  const d = { ...base, ...raw } as AppData
  d.settings = { ...defaultSettings(), ...(raw.settings ?? {}) }
  if (raw.profile) d.profile = { ...defaultProfile(), ...raw.profile }
  for (const k of Object.keys(base) as (keyof AppData)[]) {
    if (Array.isArray(base[k]) && !Array.isArray(d[k])) (d as unknown as Record<string, unknown>)[k] = []
  }
  return d
}

/** Entfernt alle Demo-Inhalte, echte Daten bleiben unberührt. */
export function stripDemo(d: AppData): AppData {
  return { ...d, metrics: d.metrics.filter((m) => m.source !== 'demo'), sessions: d.sessions.filter((s) => !s.isDemo),
    checkIns: d.checkIns.filter((c) => !c.isDemo), games: d.games.filter((g) => !g.isDemo), tests: d.tests.filter((t) => !t.isDemo),
    mobilityCompletions: d.mobilityCompletions.filter((m) => !m.isDemo), settings: { ...d.settings, demoMode: false } }
}
