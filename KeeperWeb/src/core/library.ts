// Standardbibliothek + eigene Inhalte (eigene Einträge überschreiben gleiche IDs).
import libraryJSON from '../data/library.json'
import { EQUIPMENT_ALWAYS, EQUIPMENT_GYM, EQUIPMENT_HALL } from './meta'
import type { AppData, AthleteProfile, Exercise, MobilityRoutine, TrainingLocation, WorkoutTemplate } from './types'
import { uuid } from './date'

const lib = libraryJSON as unknown as { exercises: Exercise[]; templates: WorkoutTemplate[]; routines: MobilityRoutine[] }

const EXERCISE_DEFAULTS: Partial<Exercise> = { secondaryMuscles: [], alternativeIDs: [], perSide: false, isCustom: false,
  weightIncrementKg: 2.5, defaultRestSeconds: 90, commonMistakes: [], safetyNotes: [] }
function normalizeExercise(e: Exercise): Exercise {
  return { ...EXERCISE_DEFAULTS, ...e } as Exercise
}

export const EXERCISES: Exercise[] = lib.exercises.map(normalizeExercise)
export const TEMPLATES: WorkoutTemplate[] = lib.templates
export const ROUTINES: MobilityRoutine[] = lib.routines
export const exerciseByID: Record<string, Exercise> = Object.fromEntries(EXERCISES.map((e) => [e.id, e]))
export const templateByID: Record<string, WorkoutTemplate> = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]))
export const routineByID: Record<string, MobilityRoutine> = Object.fromEntries(ROUTINES.map((r) => [r.id, r]))

export function routineTotalSeconds(r: MobilityRoutine): number {
  const steps = r.steps.reduce((a, s) => a + (s.perSide ? s.durationSeconds * 2 : s.durationSeconds), 0)
  return steps + Math.max(0, r.steps.length - 1) * r.transitionSeconds + r.steps.filter((s) => s.perSide).length * r.transitionSeconds
}
export const routineMinutes = (r: MobilityRoutine) => Math.round(routineTotalSeconds(r) / 60)
export function routinesForMinutes(minutes: number, list: MobilityRoutine[]): MobilityRoutine[] {
  return list.filter((r) => Math.abs(routineMinutes(r) - minutes) <= Math.max(2, Math.floor(minutes / 5)))
}

export interface Catalog {
  exercises: Record<string, Exercise>
  templates: Record<string, WorkoutTemplate>
  routines: Record<string, MobilityRoutine>
}

export function buildCatalog(data: AppData): Catalog {
  const exercises = { ...exerciseByID }
  for (const e of data.customExercises) exercises[e.id] = normalizeExercise(e)
  const templates: Record<string, WorkoutTemplate> = { ...templateByID }
  for (const t of data.customTemplates) templates[t.id] = t
  for (const id of data.hiddenTemplateIDs) delete templates[id]
  for (const id of data.favoriteTemplateIDs) if (templates[id]) templates[id] = { ...templates[id], isFavorite: true }
  const routines: Record<string, MobilityRoutine> = { ...routineByID }
  for (const r of data.customRoutines) routines[r.id] = r
  for (const id of data.favoriteRoutineIDs) if (routines[id]) routines[id] = { ...routines[id], isFavorite: true }
  return { exercises, templates, routines }
}

const collator = new Intl.Collator('de')
export const sortedExercises = (c: Catalog) => Object.values(c.exercises).sort((a, b) => collator.compare(a.name, b.name))
export const sortedTemplates = (c: Catalog) =>
  Object.values(c.templates).sort((a, b) => (Number(b.isFavorite) - Number(a.isFavorite)) || collator.compare(a.name, b.name))
export const sortedRoutines = (c: Catalog) => Object.values(c.routines).sort((a, b) => routineTotalSeconds(a) - routineTotalSeconds(b))

export function availableEquipment(p: AthleteProfile, location: TrainingLocation): Set<string> {
  const set = new Set([...p.equipment, ...EQUIPMENT_ALWAYS])
  const add = (l: string[]) => l.forEach((e) => set.add(e))
  if (location === 'fitnessstudio' && p.gymAccess) add(EQUIPMENT_GYM)
  if (location === 'sporthalle' && p.hallAccess) add(EQUIPMENT_HALL)
  if (location === 'ueberall') { if (p.gymAccess) add(EQUIPMENT_GYM); if (p.hallAccess) add(EQUIPMENT_HALL) }
  return set
}

export const isPossible = (e: Exercise, available: Set<string>) =>
  e.equipment.every((q) => available.has(q) || EQUIPMENT_ALWAYS.includes(q))

export function alternatives(c: Catalog, ex: Exercise, available?: Set<string>): Exercise[] {
  const ids = [...ex.alternativeIDs]
  if (ex.easierVariantID) ids.push(ex.easierVariantID)
  if (ex.harderVariantID) ids.push(ex.harderVariantID)
  let result = ids.map((id) => c.exercises[id]).filter(Boolean) as Exercise[]
  const similar = Object.values(c.exercises)
    .filter((o) => o.id !== ex.id && o.category === ex.category && o.primaryMuscles.some((m) => ex.primaryMuscles.includes(m)) && !ids.includes(o.id))
    .sort((a, b) => collator.compare(a.name, b.name))
  result.push(...similar.slice(0, 4))
  if (available) result = result.filter((e) => isPossible(e, available))
  const seen = new Set<string>()
  return result.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)))
}

export function duplicateTemplate(t: WorkoutTemplate, name?: string): WorkoutTemplate {
  return {
    ...structuredClone(t),
    id: 'custom-' + uuid(),
    name: name ?? `${t.name} (Kopie)`,
    isCustom: true,
    isFavorite: false,
    blocks: t.blocks.map((b) => ({ ...b, id: uuid(), items: b.items.map((i) => ({ ...i, id: uuid() })) })),
  }
}

/** "8", "6–8", "8–10 pro Seite" → [min, max]. Zeitangaben → null. */
export function parseRepRange(text: string): [number, number] | null {
  const tokens = text.toLowerCase().split(/[ /]/).filter(Boolean)
  const units = new Set(['s', 'sek', 'sek.', 'sekunden', 'min', 'min.', 'minuten', 'm', 'meter'])
  for (const t of tokens) {
    if (units.has(t)) return null
    if (/^\d/.test(t) && (t.endsWith('s') || t.endsWith('min') || t.endsWith('m'))) return null
  }
  const nums = (text.replace(/[–—]/g, '-').match(/\d+/g) ?? []).slice(0, 2).map(Number)
  if (!nums.length) return null
  const a = nums[0], b = nums[1] ?? nums[0]
  return [Math.min(a, b), Math.max(a, b)]
}

