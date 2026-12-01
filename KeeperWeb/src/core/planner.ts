// Intelligenter Wochenplaner (entspricht PlanGenerator.swift).
//
// Regeln (jeweils in autoReason begründet):
// - Feste Termine (Mannschaftstraining, Spiele, persönliche, manuelle oder fixierte Einträge) bleiben unverändert.
// - Kein Kraft-/Sprungtraining am Spieltag (MD), am Vortag (MD-1) und am Tag danach (MD+1).
// - MD-2 höchstens eine kurze Kraft-Erhalt-Einheit (nur Wettkampfphase).
// - Keine Krafteinheiten an aufeinanderfolgenden Tagen.
// - Anzahl nach Saisonphase, begrenzt durch die Zahl möglicher Zusatzeinheiten.
// - Tag nach dem Spiel: aktive Regeneration. Freie Tage: Mobility.
import { routineByID, routineMinutes } from './library'
import { L, strengthPerWeek, EVENT_KIND_IS_TRAINING } from './meta'
import type { ReadinessResult } from './readiness'
import { addDays, atTime, daysBetween, formatPlanDay, iso, sameDay, startOfDay, startOfWeek, uuid, weekdayOf } from './date'
import type { AthleteProfile, CalendarEvent, MobilityRoutine, PlanChange, RecurringSession, WorkoutTemplate } from './types'

export interface PlanResult { events: CalendarEvent[]; changes: PlanChange[] }

const endOf = (e: CalendarEvent) => new Date(new Date(e.start).getTime() + e.durationMinutes * 60000)
const byStart = (a: CalendarEvent, b: CalendarEvent) => a.start.localeCompare(b.start)

export function makeEvent(p: Partial<CalendarEvent> & Pick<CalendarEvent, 'kind' | 'title' | 'start' | 'durationMinutes'>): CalendarEvent {
  return { id: uuid(), intensity: 'mittel', important: false, source: 'manuell', locked: false, notes: '', ...p }
}

/** Stabile ID für Spieltage aus dem Profil (pro Wochentag). */
export const gameRecurringID = (weekday: number) => `6A4D0000-0000-0000-0000-0000000000${String(weekday).padStart(2, '0')}`

export function recurrenceKey(id: string, day: Date): string {
  return `${id}-${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`
}

export function materializeRecurring(weekStart: Date, profile: AthleteProfile, events: CalendarEvent[], skipped: Set<string>): CalendarEvent[] {
  const result = [...events]
  const monday = startOfWeek(weekStart)
  for (let o = 0; o < 7; o++) {
    const day = addDays(monday, o)
    const wd = weekdayOf(day)
    const templates: RecurringSession[] = profile.recurringSessions.filter((r) => r.weekday === wd)
    if (profile.gameDays.includes(wd)) {
      templates.push({ id: gameRecurringID(wd), kind: 'spiel', title: 'Spiel', weekday: wd, start: profile.defaultGameTime, durationMinutes: 90, intensity: 'hoch' })
    }
    for (const r of templates) {
      if (skipped.has(recurrenceKey(r.id, day))) continue
      if (result.some((e) => e.recurringID === r.id && sameDay(new Date(e.start), day))) continue
      result.push(makeEvent({ kind: r.kind, title: r.title, start: iso(atTime(day, r.start)), durationMinutes: r.durationMinutes,
        intensity: r.intensity, important: r.kind === 'spiel', source: 'wiederkehrend', recurringID: r.id }))
    }
  }
  return result.sort(byStart)
}

export function templateRotation(profile: AthleteProfile, templates: Record<string, WorkoutTemplate>): WorkoutTemplate[] {
  let ids: string[]
  if (profile.gymAccess) {
    ids = {
      saisonvorbereitung: ['unterkoerper', 'oberkoerper', 'explosiv'],
      wettkampfphase: ['explosiv', 'ganzkoerper-b'],
      saisonpause: ['ganzkoerper-a', 'ganzkoerper-b', 'plyometrie'],
      uebergang: ['zuhause-ohne-geraete'],
    }[profile.seasonPhase]
  } else {
    ids = profile.hallAccess ? ['zuhause-ohne-geraete', 'torhueter-athletik'] : ['zuhause-ohne-geraete', 'stabilisation']
  }
  const list = ids.map((id) => templates[id]).filter(Boolean)
    .filter((t) => t.estimatedMinutes <= profile.availableMinutesPerSession + 15 || Object.keys(templates).length === 1)
  return list.length ? list : templates['zuhause-ohne-geraete'] ? [templates['zuhause-ohne-geraete']] : []
}

function startTime(day: Date, profile: AthleteProfile, events: CalendarEvent[], minutes: number): Date {
  let start = atTime(day, profile.preferredTrainingTime)
  const dayEvents = events.filter((e) => sameDay(new Date(e.start), day)).sort(byStart)
  for (const e of dayEvents) {
    const end = new Date(start.getTime() + minutes * 60000)
    const es = new Date(e.start), ee = endOf(e)
    const overlaps = start < ee && end > es
    const tooClose = EVENT_KIND_IS_TRAINING(e.kind) && Math.abs(es.getTime() - end.getTime()) < 2 * 3600000 && es >= end
    if (overlaps || tooClose) {
      const before = new Date(es.getTime() - minutes * 60000 - 3 * 3600000)
      start = sameDay(before, day) && before.getHours() >= 7 ? before : new Date(ee.getTime() + 1800000)
    }
  }
  return start
}

export function planWeek(weekStart: Date, profile: AthleteProfile, events: CalendarEvent[],
  templates: Record<string, WorkoutTemplate>, routines: Record<string, MobilityRoutine> = routineByID, now = new Date()): PlanResult {
  const monday = startOfWeek(weekStart)
  const nextMonday = addDays(monday, 7)
  const todayStart = startOfDay(now)
  const changes: PlanChange[] = []

  // 1. Noch nicht erledigte, nicht fixierte automatische Einträge ab heute werden neu berechnet.
  const kept: CalendarEvent[] = []
  const removedAuto: CalendarEvent[] = []
  for (const e of events) {
    const s = new Date(e.start)
    const inWeek = s >= monday && s < nextMonday
    if (inWeek && e.source === 'automatisch' && !e.locked && !e.completedSessionID && s >= todayStart) removedAuto.push(e)
    else kept.push(e)
  }

  // 2. Spieltage
  const gameDays = kept.filter((e) => e.kind === 'spiel').map((e) => startOfDay(new Date(e.start)))
  const daysToNextGame = (d: Date) => {
    const v = gameDays.map((g) => daysBetween(d, g)).filter((x) => x >= 0)
    return v.length ? Math.min(...v) : undefined
  }
  const daysSinceLastGame = (d: Date) => {
    const v = gameDays.map((g) => daysBetween(g, d)).filter((x) => x >= 0)
    return v.length ? Math.min(...v) : undefined
  }

  interface DayInfo { date: Date; weekday: number; md?: number; post?: number; hasTeamTraining: boolean; hasFixedStrength: boolean }
  const days: DayInfo[] = []
  for (let o = 0; o < 7; o++) {
    const day = addDays(monday, o)
    const dayEvents = kept.filter((e) => sameDay(new Date(e.start), day))
    days.push({ date: day, weekday: weekdayOf(day), md: daysToNextGame(day), post: daysSinceLastGame(day),
      hasTeamTraining: dayEvents.some((e) => e.kind === 'mannschaftstraining' || e.kind === 'torhuetertraining'),
      hasFixedStrength: dayEvents.some((e) => e.kind === 'krafttraining') })
  }

  // 3. Krafteinheiten verteilen
  const phase = profile.seasonPhase
  const perWeek = strengthPerWeek(phase)
  const fixedCount = days.filter((d) => d.hasFixedStrength).length
  const target = Math.max(0, Math.min(perWeek, profile.maxExtraSessionsPerWeek) - fixedCount)
  const rotation = templateRotation(profile, templates)
  const allowed = (d: DayInfo): [boolean, boolean] => {
    if (d.date < todayStart) return [false, false]
    if (d.md === 0 || d.md === 1) return [false, false]
    if (d.post === 1) return [false, false]
    if (d.hasFixedStrength) return [false, false]
    if (d.md === 2) return [phase === 'wettkampfphase', true]
    return [true, false]
  }
  const rank = (d: DayInfo) => (profile.preferredTrainingDays.includes(d.weekday as never) ? -10 : 0) + (d.hasTeamTraining ? 4 : 0) + (d.md === 2 ? 6 : 0)
  const candidates = days.map((d, i) => ({ d, i })).filter(({ d }) => allowed(d)[0])
    .sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i)

  const chosen = days.map((d, i) => (d.hasFixedStrength ? i : -99)).filter((i) => i >= 0)
  const added: CalendarEvent[] = []
  let rotationIndex = 0
  for (const { d: info, i } of candidates) {
    if (added.filter((e) => e.kind === 'krafttraining').length >= target) break
    if (chosen.some((c) => Math.abs(c - i) <= 1)) continue
    const shortOnly = allowed(info)[1]
    const template = shortOnly ? (templates['wettkampf-kurz'] ?? rotation[0]) : rotation.length ? rotation[rotationIndex % rotation.length] : undefined
    if (!template) continue
    if (!shortOnly) rotationIndex++
    const reasons = [`${L.seasonPhase[phase]}: ${perWeek} Krafteinheiten pro Woche geplant.`]
    if (profile.preferredTrainingDays.includes(info.weekday as never)) reasons.push('Bevorzugter Trainingstag.')
    if (info.md !== undefined) reasons.push(info.md === 2 ? '2 Tage vor dem Spiel: nur kurze Kraft-Erhalt-Einheit mit wenig Volumen.' : `${info.md} Tage bis zum nächsten Spiel.`)
    if (info.hasTeamTraining) reasons.push('Am selben Tag ist Mannschaftstraining – Krafteinheit mit Abstand davor einplanen.')
    const minutes = Math.min(template.estimatedMinutes, profile.availableMinutesPerSession)
    added.push(makeEvent({ kind: 'krafttraining', title: template.name, start: iso(startTime(info.date, profile, kept, minutes)),
      durationMinutes: minutes, intensity: shortOnly ? 'mittel' : template.intensity, templateID: template.id,
      source: 'automatisch', autoReason: reasons.join(' ') }))
    chosen.push(i)
  }

  // 4. Regeneration & Mobility
  days.forEach((info, i) => {
    if (info.date < todayStart) return
    if (info.post === 1) {
      added.push(makeEvent({ kind: 'regeneration', title: 'Aktive Regeneration', start: iso(atTime(info.date, profile.preferredTrainingTime)),
        durationMinutes: 30, intensity: 'leicht', templateID: 'aktive-regeneration', source: 'automatisch',
        autoReason: 'Tag nach dem Spiel: lockere Bewegung fördert die Erholung, keine intensive Belastung.' }))
    } else if (info.md === 0) {
      added.push(makeEvent({ kind: 'mobility', title: 'Spieltag-Mobility', start: iso(atTime(info.date, { hour: 9, minute: 0 })),
        durationMinutes: 5, intensity: 'leicht', mobilityRoutineID: 'mob-5-spieltag', source: 'automatisch',
        autoReason: 'Spieltag: kurze Mobilisation am Morgen, Aktivierung vor dem Spiel in der Halle.' }))
    } else if (!chosen.includes(i) && !info.hasTeamTraining) {
      const rid = info.md === 1 ? 'mob-10-huefte' : profile.mobilityLevel <= 2 ? 'mob-20-torhueter' : 'mob-10-huefte'
      const r = routines[rid]
      added.push(makeEvent({ kind: 'mobility', title: r?.name ?? 'Mobility', start: iso(atTime(info.date, profile.preferredTrainingTime)),
        durationMinutes: r ? routineMinutes(r) : 10, intensity: 'leicht', mobilityRoutineID: rid, source: 'automatisch',
        autoReason: info.md === 1
          ? 'Vortag des Spiels: nur leichte Mobility, um frisch zu bleiben.'
          : 'Trainingsfreier Tag: Beweglichkeit verbessern ohne zusätzliche Ermüdung.' + (profile.mobilityLevel <= 2 ? ' Längere Routine, da Beweglichkeit als Priorität angegeben.' : '') }))
    }
  })

  // 5. Änderungsprotokoll – unveränderte automatische Einträge nicht als Änderung melden
  const sameSlot = (a: CalendarEvent, b: CalendarEvent) =>
    a.kind === b.kind && a.templateID === b.templateID && a.mobilityRoutineID === b.mobilityRoutineID && sameDay(new Date(a.start), new Date(b.start))
  const finalAdded: CalendarEvent[] = []
  for (const e of added) {
    const old = removedAuto.find((o) => sameSlot(o, e))
    if (old) finalAdded.push({ ...e, id: old.id, start: old.start })
    else {
      finalAdded.push(e)
      changes.push({ id: uuid(), date: iso(now), action: 'hinzugefuegt', eventID: e.id, summary: `${L.eventKind[e.kind]}: ${e.title} am ${formatPlanDay(e.start)}`, reason: e.autoReason ?? '' })
    }
  }
  for (const old of removedAuto) {
    if (added.some((e) => sameSlot(old, e))) continue
    changes.push({ id: uuid(), date: iso(now), action: 'entfernt', eventID: old.id, summary: `${old.title} am ${formatPlanDay(old.start)}`,
      reason: 'Neuberechnung des Wochenplans (geänderte Termine oder Profilangaben).', previous: old })
  }
  return { events: [...kept, ...finalAdded].sort(byStart), changes }
}

/** Passt heutige, automatisch geplante und nicht fixierte Krafteinheiten an Erholung und Beschwerden an. */
export function adjustForReadiness(day: Date, events: CalendarEvent[], r: ReadinessResult, now = new Date()): PlanResult {
  const changes: PlanChange[] = []
  const result = events.map((e) => {
    if (!sameDay(new Date(e.start), day) || e.locked || e.completedSessionID || e.kind !== 'krafttraining' || e.source !== 'automatisch') return e
    if (r.level === 'rot' || (r.blockProgression && e.intensity === 'hoch')) {
      const red = r.level === 'rot'
      const why = red ? `Erholungswerte heute niedrig (${Math.round(r.score ?? 0)}/100).` : 'Beschwerden oder starker Muskelkater angegeben – keine intensive Belastung.'
      const changed: CalendarEvent = { ...e, kind: 'regeneration', title: red ? `Regeneration statt ${e.title}` : `Mobility statt ${e.title}`,
        templateID: red ? 'aktive-regeneration' : undefined, mobilityRoutineID: red ? undefined : 'mob-20-torhueter',
        intensity: 'leicht', durationMinutes: red ? 35 : 20, autoReason: why + ' Du kannst die ursprüngliche Einheit jederzeit wiederherstellen.' }
      changes.push({ id: uuid(), date: iso(now), action: 'angepasst', eventID: e.id, summary: `${e.title} → ${changed.title}`, reason: why, previous: e })
      return changed
    }
    if (r.level === 'gelb' && e.intensity === 'hoch') {
      const changed: CalendarEvent = { ...e, intensity: 'mittel', autoReason: 'Erholung eingeschränkt: Einheit mit reduziertem Umfang (1 Satz weniger, RPE max. 7).' }
      changes.push({ id: uuid(), date: iso(now), action: 'angepasst', eventID: e.id, summary: `${e.title}: Intensität hoch → mittel`, reason: changed.autoReason!, previous: e })
      return changed
    }
    return e
  })
  return { events: result, changes }
}

/** Macht eine Änderung rückgängig. Der wiederhergestellte Eintrag wird fixiert. */
export function undoChange(change: PlanChange, events: CalendarEvent[]): CalendarEvent[] {
  let result = events.filter((e) => e.id !== change.eventID)
  if (change.action !== 'hinzugefuegt') {
    if (!change.previous) return events
    result = [...result, { ...change.previous, locked: true }]
  }
  return result.sort(byStart)
}
