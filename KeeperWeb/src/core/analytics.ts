// Statistik, Filter, Ernährung, Tests, Quellenauswahl (entspricht Analytics.swift).
import { availableEquipment, isPossible } from './library'
import { L, testHigherIsBetter } from './meta'
import { bestE1RM, durationMinutes, sessionLoad, totalVolume } from './session'
import { DAY, addDays, sameDay, startOfDay, startOfWeek } from './date'
import type { AthleteProfile, CalendarEvent, DataSource, Exercise, MetricSample, MetricType, MobilityCompletion,
  NutritionGoals, PerformanceTestResult, WeightGoalType, WorkoutSession, WorkoutTemplate, Intensity, TrainingLocation } from './types'

export interface WeightPoint { date: Date; value: number; avg7?: number; avg30?: number }

export function weightSeries(samples: MetricSample[]): WeightPoint[] {
  const perDay = new Map<number, MetricSample>()
  for (const s of samples) {
    if (s.type !== 'gewicht') continue
    const d = startOfDay(new Date(s.date)).getTime()
    const e = perDay.get(d)
    if (e && e.date > s.date) continue
    perDay.set(d, s)
  }
  const sorted = [...perDay.entries()].sort((a, b) => a[0] - b[0])
  const average = (day: number, days: number) => {
    const from = addDays(new Date(day), -(days - 1)).getTime()
    const v = sorted.filter(([k]) => k >= from && k <= day).map(([, s]) => s.value)
    return v.length >= Math.min(3, days) ? v.reduce((a, b) => a + b, 0) / v.length : undefined
  }
  return sorted.map(([day, s]) => ({ date: new Date(day), value: s.value, avg7: average(day, 7), avg30: average(day, 30) }))
}

export function weeklyTrend(points: WeightPoint[], days = 28, now = new Date()): number | undefined {
  const from = now.getTime() - days * DAY
  const recent = points.filter((p) => p.date.getTime() >= from)
  if (recent.length < 4) return undefined
  const t0 = recent[0].date.getTime()
  const xs = recent.map((p) => (p.date.getTime() - t0) / DAY), ys = recent.map((p) => p.value)
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n
  let num = 0, den = 0
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2 })
  return den > 0 ? (num / den) * 7 : undefined
}

export function weightAssessment(trend: number | undefined, goal: WeightGoalType, bodyWeight: number): string {
  if (trend === undefined) return 'Für eine Trendaussage werden mindestens 4 Messungen in 4 Wochen benötigt.'
  const f = `${trend >= 0 ? '+' : '−'}${Math.abs(trend).toFixed(2).replace('.', ',')}`
  const pct = (trend / bodyWeight) * 100
  if (goal === 'halten') return Math.abs(pct) < 0.3 ? 'Stabil – passt zu deinem Ziel.' : `Gewicht verändert sich um ${f} kg/Woche. Prüfe, ob das gewollt ist.`
  if (goal === 'aufbauen') {
    if (pct > 0.5) return `Zunahme ${f} kg/Woche ist recht schnell. Für sauberen Muskelaufbau sind ca. 0,25–0,5 % pro Woche sinnvoll.`
    if (pct >= 0.1) return `Zunahme ${f} kg/Woche – ein gesundes Tempo für Muskelaufbau.`
    return 'Kaum Zunahme. Falls Muskelaufbau das Ziel ist: etwas mehr essen, vor allem Protein und Kohlenhydrate rund ums Training.'
  }
  if (pct < -1) return `Abnahme ${f} kg/Woche ist zu schnell und kann Leistung und Regeneration kosten. Max. ca. 0,5–0,7 % pro Woche.`
  if (pct <= -0.2) return `Abnahme ${f} kg/Woche – nachhaltiges Tempo.`
  return 'Kaum Veränderung. Kleine Anpassungen genügen; Leistungsfähigkeit hat Vorrang.'
}

export interface WeekStat { weekStart: Date; sessions: number; minutes: number; volumeKg: number; load: number; mobilityMinutes: number }

export function weeklyStats(sessions: WorkoutSession[], mobility: MobilityCompletion[], weeks = 12, now = new Date()): WeekStat[] {
  const thisWeek = startOfWeek(now)
  const out: WeekStat[] = []
  for (let back = weeks - 1; back >= 0; back--) {
    const start = addDays(thisWeek, -7 * back), end = addDays(start, 7)
    const inR = (d: string) => { const t = new Date(d); return t >= start && t < end }
    const s = sessions.filter((x) => x.status === 'abgeschlossen' && inR(x.startedAt))
    const m = mobility.filter((x) => inR(x.date))
    out.push({ weekStart: start, sessions: s.length, minutes: s.reduce((a, x) => a + durationMinutes(x), 0),
      volumeKg: s.reduce((a, x) => a + totalVolume(x), 0),
      load: s.map(sessionLoad).filter((x): x is number => x !== undefined).reduce((a, b) => a + b, 0),
      mobilityMinutes: m.reduce((a, x) => a + x.seconds, 0) / 60 })
  }
  return out
}

export function strengthCurve(exerciseID: string, sessions: WorkoutSession[]): { date: Date; e1rm: number }[] {
  return sessions.filter((s) => s.status === 'abgeschlossen').sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .flatMap((s) => {
      const v = s.exercises.filter((e) => e.exerciseID === exerciseID).map(bestE1RM).filter((x): x is number => x !== undefined)
      return v.length ? [{ date: new Date(s.startedAt), e1rm: Math.max(...v) }] : []
    })
}

export function trackedExercises(sessions: WorkoutSession[]): string[] {
  const count = new Map<string, number>()
  for (const s of sessions) if (s.status === 'abgeschlossen') for (const e of s.exercises) if (bestE1RM(e) !== undefined) count.set(e.exerciseID, (count.get(e.exerciseID) ?? 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
}

export function dayProgress(events: CalendarEvent[], day: Date) {
  const rel = events.filter((e) => !['termin', 'sonstiges', 'spiel', 'mannschaftstraining'].includes(e.kind))
  const today = rel.filter((e) => sameDay(new Date(e.start), day))
  const ws = startOfWeek(day), we = addDays(ws, 7)
  const week = rel.filter((e) => { const t = new Date(e.start); return t >= ws && t < we })
  return { todayDone: today.filter((e) => e.completedSessionID).length, todayTotal: today.length,
    weekDone: week.filter((e) => e.completedSessionID).length, weekTotal: week.length }
}

export interface WorkoutFilter {
  search: string; maxMinutes?: number; intensity?: Intensity; goal?: string; muscle?: string
  location?: TrainingLocation; onlyAvailableEquipment: boolean; onlyFavorites: boolean; type?: string
}
export const emptyFilter = (): WorkoutFilter => ({ search: '', onlyAvailableEquipment: false, onlyFavorites: false })
export const filterActive = (f: WorkoutFilter) =>
  !!(f.search || f.maxMinutes || f.intensity || f.goal || f.muscle || f.location || f.onlyAvailableEquipment || f.onlyFavorites || f.type)

export function applyFilter(f: WorkoutFilter, templates: WorkoutTemplate[], exercises: Record<string, Exercise>, profile?: AthleteProfile): WorkoutTemplate[] {
  return templates.filter((t) => {
    if (f.search) {
      const hay = [t.name, t.summary, L.workoutType[t.type] ?? '', ...t.goals.map((g) => L.goal[g] ?? g)].join(' ').toLowerCase()
      if (!hay.includes(f.search.toLowerCase())) return false
    }
    if (f.maxMinutes && t.estimatedMinutes > f.maxMinutes) return false
    if (f.intensity && t.intensity !== f.intensity) return false
    if (f.goal && !t.goals.includes(f.goal)) return false
    if (f.type && t.type !== f.type) return false
    if (f.location && t.location !== f.location && t.location !== 'ueberall') return false
    if (f.onlyFavorites && !t.isFavorite) return false
    const exs = t.blocks.flatMap((b) => b.items).map((i) => exercises[i.exerciseID]).filter(Boolean)
    if (f.muscle && !exs.some((e) => [...e.primaryMuscles, ...e.secondaryMuscles].includes(f.muscle!))) return false
    if (f.onlyAvailableEquipment && profile) {
      const av = availableEquipment(profile, t.location === 'ueberall' ? 'zuhause' : t.location)
      if (!exs.every((e) => isPossible(e, av))) return false
    }
    return true
  })
}

export function suggestedNutritionGoals(p: AthleteProfile, trainingDaysPerWeek: number): NutritionGoals {
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + 5
  let kcal = bmr * (1.45 + Math.min(trainingDaysPerWeek, 7) * 0.05)
  if (p.weightGoal === 'aufbauen') kcal += 250
  if (p.weightGoal === 'reduzieren') kcal -= 300
  const protein = p.weightKg * (p.weightGoal === 'reduzieren' ? 2.0 : 1.8)
  const fat = p.weightKg
  const carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4)
  return { kcal: Math.round(kcal / 50) * 50, proteinG: Math.round(protein), carbsG: Math.round(carbs), fatG: Math.round(fat), waterMl: Math.round((p.weightKg * 35) / 250) * 250 }
}

export const GAME_DAY_GUIDE: [string, string][] = [
  ['3–4 h vor dem Spiel', 'Kohlenhydratreiche, fettarme Hauptmahlzeit (z. B. Nudeln/Reis mit magerem Protein, wenig Ballaststoffe).'],
  ['60–90 min vorher', 'Kleiner Snack: Banane, Reiswaffeln, Toast mit Honig. 300–500 ml Wasser.'],
  ['Während des Spiels', 'In Pausen trinken; bei langen Turnieren Sportgetränk oder Banane.'],
  ['Bis 60 min danach', 'Protein + Kohlenhydrate (z. B. Milchprodukt + Obst, Sandwich), Flüssigkeit auffüllen.'],
  ['Abends', 'Ausgewogene Mahlzeit, ausreichend trinken, Alkohol vermeiden – er verschlechtert die Regeneration.'],
]
export const TRAINING_GUIDE: [string, string][] = [
  ['Vor dem Krafttraining (1–2 h)', 'Leichte Mahlzeit mit Kohlenhydraten und etwas Protein, z. B. Haferflocken mit Joghurt.'],
  ['Nach dem Training', '20–40 g Protein und Kohlenhydrate innerhalb von etwa 2 Stunden.'],
  ['Über den Tag', 'Protein auf 3–5 Mahlzeiten verteilen, Gemüse und Obst zu jeder Hauptmahlzeit.'],
]

export function testImprovement(results: PerformanceTestResult[]): number | undefined {
  const s = [...results].sort((a, b) => a.date.localeCompare(b.date))
  if (s.length < 2 || s[0].value === 0) return undefined
  const change = ((s[s.length - 1].value - s[0].value) / Math.abs(s[0].value)) * 100
  return testHigherIsBetter(s[0].type) ? change : -change
}

const PRIORITY: DataSource[] = ['garmin', 'appleHealth', 'manuell', 'berechnet', 'demo']
/** Eine Quelle pro Messwert (Garmin > Apple Health > manuell), damit Messmethoden nicht vermischt werden. */
export function preferredMetrics(metrics: MetricSample[], lookbackDays = 30, now = new Date()): MetricSample[] {
  const from = now.getTime() - lookbackDays * DAY
  const chosen = new Map<MetricType, DataSource>()
  const types = new Set(metrics.map((m) => m.type))
  for (const type of types) {
    if (type === 'gewicht' || type === 'koerperfett') continue
    const recent = new Set(metrics.filter((m) => m.type === type && new Date(m.date).getTime() >= from).map((m) => m.source))
    const best = PRIORITY.find((p) => recent.has(p))
    if (best) chosen.set(type, best)
  }
  return metrics.filter((m) => !chosen.has(m.type) || chosen.get(m.type) === m.source)
}
