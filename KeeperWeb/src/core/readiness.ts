// Erholungsbewertung (entspricht Readiness.swift). Fehlende Werte werden nie geschätzt.
import { L, formatMetric } from './meta'
import { sessionLoad } from './session'
import { DAY, addDays, sameDay, startOfDay } from './date'
import type { DailyCheckIn, DataSource, MetricSample, MetricType, WorkoutSession } from './types'

export type ReadinessLevel = 'gruen' | 'gelb' | 'rot' | 'unbekannt'
export const READINESS_LABEL: Record<ReadinessLevel, string> = {
  gruen: 'Gut erholt', gelb: 'Eingeschränkt erholt', rot: 'Erholung empfohlen', unbekannt: 'Zu wenige Daten',
}

export interface ReadinessComponent { name: string; score: number; weight: number; detail: string; source: DataSource }
export interface ReadinessResult {
  score?: number
  level: ReadinessLevel
  components: ReadinessComponent[]
  missing: string[]
  blockProgression: boolean
  warnings: string[]
  recommendation: string
}

const clamp = (v: number) => Math.max(0, Math.min(100, v))
const pct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.round(Math.abs(v * 100))} %`

export function evaluateReadiness(day: Date, metrics: MetricSample[], checkIn: DailyCheckIn | undefined,
  sessions: WorkoutSession[]): ReadinessResult {
  const components: ReadinessComponent[] = []
  const missing: string[] = []
  const warnings: string[] = []
  const dayStart = startOfDay(day)
  const t = day.getTime()

  const latest = (type: MetricType, withinHours = 36) =>
    metrics.filter((m) => {
      const mt = new Date(m.date).getTime()
      return m.type === type && mt <= t + 12 * 3600000 && t - mt < withinHours * 3600000
    }).sort((a, b) => b.date.localeCompare(a.date))[0]
  const baseline = (type: MetricType, days = 28) => {
    const from = addDays(dayStart, -days).getTime()
    const v = metrics.filter((m) => { const mt = new Date(m.date).getTime(); return m.type === type && mt >= from && mt < dayStart.getTime() }).map((m) => m.value)
    return v.length >= 5 ? v.reduce((a, b) => a + b, 0) / v.length : undefined
  }

  const hrv = latest('hrv')
  if (hrv) {
    const base = baseline('hrv')
    if (base) {
      const ratio = hrv.value / base
      components.push({ name: 'HRV', score: clamp(50 + (ratio - 1) * 250), weight: 1.5,
        detail: `${Math.round(hrv.value)} ms vs. Ø ${Math.round(base)} ms (${pct(ratio - 1)})`, source: hrv.source })
    } else missing.push('HRV-Basislinie (mind. 5 Tage Daten nötig)')
  } else missing.push('HRV')

  const rhr = latest('ruhepuls')
  if (rhr) {
    const base = baseline('ruhepuls')
    if (base) {
      const diff = rhr.value - base
      components.push({ name: 'Ruhepuls', score: clamp(70 - diff * 8), weight: 1.0,
        detail: `${Math.round(rhr.value)} bpm vs. Ø ${Math.round(base)} bpm (${diff >= 0 ? '+' : ''}${Math.round(diff)})`, source: rhr.source })
      if (diff >= 7) warnings.push('Ruhepuls deutlich über deinem Durchschnitt. Achte auf mögliche Erkältungszeichen – im Zweifel ärztlich abklären.')
    } else missing.push('Ruhepuls-Basislinie')
  } else missing.push('Ruhepuls')

  const sleep = latest('schlafdauer')
  if (sleep) components.push({ name: 'Schlafdauer', score: clamp((sleep.value - 5) / 3.5 * 100), weight: 1.2, detail: formatMetric('schlafdauer', sleep.value), source: sleep.source })
  else missing.push('Schlafdauer')

  const q = latest('schlafqualitaet')
  if (q) components.push({ name: 'Schlafqualität (Uhr)', score: clamp(q.value), weight: 0.6, detail: `${Math.round(q.value)}/100`, source: q.source })

  const bb = latest('bodyBattery')
  if (bb) components.push({ name: 'Body Battery', score: clamp(bb.value), weight: 1.0, detail: `${Math.round(bb.value)}/100`, source: bb.source })
  else missing.push('Body Battery')

  const tr = latest('trainingsbereitschaft')
  if (tr) components.push({ name: 'Trainingsbereitschaft (Garmin)', score: clamp(tr.value), weight: 1.0, detail: `${Math.round(tr.value)}/100`, source: tr.source })

  const load = loadSummary(sessions, day)
  if (load.acwr !== undefined) {
    const a = load.acwr
    const score = a < 0.8 ? 80 : a <= 1.3 ? 75 : a <= 1.5 ? 45 : 20
    components.push({ name: 'Belastungsverhältnis', score, weight: 0.8, detail: `Akut/Chronisch ${a.toFixed(2).replace('.', ',')}`, source: 'berechnet' })
    if (a > 1.5) warnings.push(`Deine Belastung der letzten 7 Tage ist deutlich höher als üblich (Verhältnis ${a.toFixed(1).replace('.', ',')}). Plane bewusst Erholung ein.`)
  }

  let blockProgression = false
  if (checkIn && sameDay(new Date(checkIn.date), day)) {
    components.push({ name: 'Befinden (Check-in)', score: subjectiveScore(checkIn), weight: 2.0,
      detail: `Energie ${checkIn.energy}/5, Muskelkater ${checkIn.soreness}/5, Stress ${checkIn.stress}/5`, source: 'manuell' })
    if (hasRelevantPain(checkIn)) {
      blockProgression = true
      const areas = checkIn.pains.filter((p) => p.intensity >= 3).map((p) => L.bodyArea[p.area] ?? p.area).join(', ')
      warnings.push(`Beschwerden angegeben (${areas}). Keine Belastungssteigerung, betroffene Bereiche schonen.`)
    }
    if (maxPain(checkIn) >= 6) warnings.push('Starke Schmerzen: Bitte nicht trainieren, sondern ärztlich oder physiotherapeutisch abklären lassen.')
    if (checkIn.soreness >= 4) blockProgression = true
  } else missing.push('Täglicher Check-in')

  if (!components.length) {
    return { level: 'unbekannt', components: [], missing, blockProgression, warnings,
      recommendation: 'Mach den täglichen Check-in und trage deine Morgenwerte aus Garmin Connect ein, damit eine Empfehlung möglich ist.' }
  }
  const total = components.reduce((a, c) => a + c.weight, 0)
  let score = components.reduce((a, c) => a + c.score * c.weight, 0) / total
  if (checkIn && maxPain(checkIn) >= 6) score = Math.min(score, 30)
  else if (blockProgression) score = Math.min(score, 60)
  const level: ReadinessLevel = score >= 67 ? 'gruen' : score >= 45 ? 'gelb' : 'rot'
  const recommendation = {
    gruen: 'Du bist gut erholt. Geplantes Training wie vorgesehen durchführen.',
    gelb: 'Training möglich, aber Umfang oder Intensität reduzieren (z. B. 1 Satz weniger, RPE max. 7).',
    rot: 'Heute Regeneration: Mobility, lockere Bewegung oder Pause. Kein intensives Training.',
    unbekannt: '',
  }[level]
  if (components.length === 1) warnings.push('Bewertung basiert nur auf einem Wert und ist entsprechend unsicher.')
  return { score, level, components, missing, blockProgression, warnings, recommendation }
}

export function subjectiveScore(c: DailyCheckIn): number {
  const positives = c.energy + c.sleepQuality + c.motivation + c.wellbeing
  const negatives = (6 - c.soreness) + (6 - c.stress)
  return clamp((positives + negatives - 6) / 24 * 100)
}
export const maxPain = (c: DailyCheckIn) => Math.max(0, ...c.pains.map((p) => p.intensity))
export const hasRelevantPain = (c: DailyCheckIn) => maxPain(c) >= 3

export interface LoadSummary { acute7: number; chronicWeeklyAvg28: number; acwr?: number; sessionsLast7: number }

export function loadSummary(sessions: WorkoutSession[], day: Date): LoadSummary {
  const end = addDays(startOfDay(day), 1).getTime()
  const start7 = end - 7 * DAY, start28 = end - 28 * DAY
  const done = sessions.filter((s) => s.status === 'abgeschlossen')
  const inRange = (s: WorkoutSession, from: number) => { const x = new Date(s.startedAt).getTime(); return x >= from && x < end }
  const last7 = done.filter((s) => inRange(s, start7))
  const last28 = done.filter((s) => inRange(s, start28))
  const sum = (l: WorkoutSession[]) => l.map(sessionLoad).filter((x): x is number => x !== undefined).reduce((a, b) => a + b, 0)
  const acute = sum(last7)
  const chronic = sum(last28) / 4
  const first = done.map((s) => new Date(s.startedAt).getTime()).sort((a, b) => a - b)[0]
  const enough = first !== undefined && end - first >= 21 * DAY
  return { acute7: acute, chronicWeeklyAvg28: chronic, acwr: chronic > 0 && enough ? acute / chronic : undefined, sessionsLast7: last7.length }
}
