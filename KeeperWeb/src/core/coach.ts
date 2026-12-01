// Coach-Kontext und regelbasierter Coach (entspricht Coach.swift). Keine Diagnosen.
import { availableEquipment, isPossible } from './library'
import { L } from './meta'
import { READINESS_LABEL, type ReadinessResult } from './readiness'
import { daysBetween, formatDayShort } from './date'
import { isStrengthType } from './meta'
import type { AthleteProfile, CalendarEvent, DailyCheckIn, Exercise, MobilityRoutine, WorkoutSession, WorkoutTemplate } from './types'

export interface CoachContext {
  now: Date
  profile: AthleteProfile
  readiness: ReadinessResult
  todaysEvents: CalendarEvent[]
  upcomingEvents: CalendarEvent[]
  recentSessions: WorkoutSession[]
  exercises: Record<string, Exercise>
  templates: Record<string, WorkoutTemplate>
  routines: MobilityRoutine[]
  checkIn?: DailyCheckIn
}

export function daysToNextGame(ctx: CoachContext): number | undefined {
  const v = [...ctx.todaysEvents, ...ctx.upcomingEvents].filter((e) => e.kind === 'spiel').map((e) => daysBetween(ctx.now, new Date(e.start))).filter((d) => d >= 0)
  return v.length ? Math.min(...v) : undefined
}

/** Datensparsame Zusammenfassung für den optionalen KI-Coach (Name wird nicht gesendet). */
export function coachSummary(ctx: CoachContext): string {
  const p = ctx.profile, r = ctx.readiness
  const lines: string[] = []
  lines.push(`Profil: Handballtorhüter, ${p.age} Jahre, ${Math.round(p.heightCm)} cm, ${p.weightKg.toFixed(1)} kg, Niveau: ${L.trainingLevel[p.trainingLevel]}, Spielklasse: ${p.league || 'k. A.'}.`)
  lines.push(`Saisonphase: ${L.seasonPhase[p.seasonPhase]}. Ziele: ${p.goals.map((g) => L.goal[g] ?? g).join(', ')}.`)
  if (p.limitations.length) lines.push(`Einschränkungen: ${p.limitations.join('; ')}.`)
  lines.push(`Zeit pro Einheit: ${p.availableMinutesPerSession} min. Fitnessstudio: ${p.gymAccess ? 'ja' : 'nein'}, Halle: ${p.hallAccess ? 'ja' : 'nein'}.`)
  if (r.score !== undefined) lines.push(`Erholung heute: ${Math.round(r.score)}/100 (${READINESS_LABEL[r.level]}). Bausteine: ${r.components.map((c) => `${c.name} ${c.detail}`).join('; ')}.`)
  else lines.push('Erholung heute: keine ausreichenden Daten.')
  if (r.missing.length) lines.push(`Nicht verfügbar: ${r.missing.join(', ')}.`)
  const c = ctx.checkIn
  if (c) {
    lines.push(`Check-in: Energie ${c.energy}/5, Muskelkater ${c.soreness}/5, Schlafqualität ${c.sleepQuality}/5, Motivation ${c.motivation}/5, Stress ${c.stress}/5.`)
    if (c.pains.length) lines.push(`Beschwerden: ${c.pains.map((x) => `${L.bodyArea[x.area] ?? x.area} ${x.intensity}/10`).join(', ')}.`)
  }
  const d = daysToNextGame(ctx)
  if (d !== undefined) lines.push(`Nächstes Spiel in ${d} Tag(en).`)
  if (ctx.todaysEvents.length) lines.push(`Heute geplant: ${ctx.todaysEvents.map((e) => `${L.eventKind[e.kind]} "${e.title}"`).join(', ')}.`)
  const recent = ctx.recentSessions.filter((s) => s.status === 'abgeschlossen').sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 5)
  if (recent.length) lines.push(`Letzte Einheiten: ${recent.map((s) => `${formatDayShort(s.startedAt)} ${s.name}${s.sessionRPE !== undefined ? ` RPE ${Math.round(s.sessionRPE)}` : ''}`).join('; ')}.`)
  return lines.join('\n')
}

export const SUGGESTED_QUESTIONS = [
  'Was sollte ich heute trainieren?',
  'Welche Mobility-Routine ist heute sinnvoll?',
  'Wie trainiere ich zwei Tage vor einem Spiel?',
  'Welche Übungen verbessern meine seitliche Explosivkraft?',
  'Sollte ich heute Krafttraining machen oder regenerieren?',
]

export function coachAnswer(question: string, ctx: CoachContext): string {
  const q = question.toLowerCase()
  if (q.includes('schmerz') || q.includes('verletz') || q.includes('weh')) return painAnswer()
  if (q.includes('mobility') || q.includes('beweglich') || q.includes('dehn')) return mobilityAnswer(ctx)
  if (q.includes('vor einem spiel') || q.includes('vor dem spiel') || q.includes('spieltag') || q.includes('tage vor')) return preGameAnswer(ctx)
  if (q.includes('seitlich') || q.includes('explosiv') || q.includes('sprung') || q.includes('schnell'))
    return exercisesAnswer(q.includes('sprung') ? ['sprungkraft', 'explosivkraft'] : ['seitlicheBeinarbeit', 'explosivkraft'], ctx)
  if (q.includes('reaktion')) return exercisesAnswer(['reaktion'], ctx)
  if (q.includes('regener') || (q.includes('oder') && q.includes('kraft'))) return strengthOrRecoveryAnswer(ctx)
  if (q.includes('woche') || q.includes('plan'))
    return `Den Wochenplan erstelle ich im Kalender über „Woche automatisch planen“. Dabei werden Spiele, Mannschaftstraining, deine Saisonphase (${L.seasonPhase[ctx.profile.seasonPhase]}) und verfügbare Zeit berücksichtigt. Jede automatische Einheit enthält eine Begründung und kann verschoben, fixiert oder gelöscht werden.`
  const ex = Object.values(ctx.exercises).find((e) => q.includes(e.name.toLowerCase()))
  if (ex) return explainExercise(ex)
  if (q.includes('heute') || q.includes('trainieren')) return todayAnswer(ctx)
  return todayAnswer(ctx) + '\n\nTipp: Frag mich z. B. nach Mobility, Training vor dem Spiel, seitlicher Explosivkraft oder einer bestimmten Übung. Für freie Fragen kannst du im Profil den optionalen KI-Coach aktivieren.'
}

export function todayAnswer(ctx: CoachContext): string {
  const r = ctx.readiness
  const d = daysToNextGame(ctx)
  if (d === 0) return 'Heute ist Spieltag. Morgens die 5-min-Spieltag-Mobility, vor dem Spiel die Aktivierung (ca. 12 min, keine statischen Dehnungen), danach Cool-down. Kein zusätzliches Training.'
  if (d === 1) return 'Morgen ist Spiel. Heute nur leichte Mobility (z. B. „Hüfte & Leiste (10 min)“) und ggf. kurze Reaktionsübungen. Kein Kraft- oder Sprungtraining, damit du frisch bist.'
  const parts: string[] = []
  const sc = r.score !== undefined ? ` (${Math.round(r.score)}/100)` : ''
  parts.push({
    rot: `Deine Erholung ist heute niedrig${sc}. Empfehlung: aktive Regeneration (lockeres Radfahren 20 min + Faszienrolle) oder die 20-min-Regenerationsroutine.`,
    gelb: 'Training ist möglich, aber reduziere den Umfang: 1 Satz weniger pro Übung und maximal RPE 7.',
    gruen: 'Du bist gut erholt – führe das geplante Training wie vorgesehen durch.',
    unbekannt: 'Ich habe heute zu wenige Daten zu deiner Erholung. Mach kurz den Check-in, dann kann ich genauer empfehlen.',
  }[r.level])
  const planned = ctx.todaysEvents.filter((e) => e.kind !== 'termin')
  if (!planned.length) {
    const t = r.level !== 'rot' ? suggestedTemplate(ctx) : undefined
    if (t) parts.push(`Heute ist nichts geplant. Vorschlag: „${t.name}“ (${t.estimatedMinutes} min) – ${t.summary}`)
  } else {
    parts.push('Geplant: ' + planned.map((e) => (e.title === L.eventKind[e.kind] ? e.title : `${e.title} (${L.eventKind[e.kind]})`)).join(', ') + '.')
  }
  if (r.blockProgression) parts.push('Wegen angegebener Beschwerden: keine Gewichtssteigerung und schmerzhafte Bewegungen auslassen.')
  parts.push(...r.warnings)
  return parts.join('\n\n')
}

function suggestedTemplate(ctx: CoachContext): WorkoutTemplate | undefined {
  const recentStrength = ctx.recentSessions.some((s) => new Date(s.startedAt).getTime() > ctx.now.getTime() - 3 * 86400000 && isStrengthType(s.type))
  const id = recentStrength ? (ctx.profile.hallAccess ? 'reaktion' : 'mobility-einheit')
    : ctx.profile.gymAccess ? (ctx.profile.seasonPhase === 'wettkampfphase' ? 'wettkampf-kurz' : 'ganzkoerper-a') : 'zuhause-ohne-geraete'
  return ctx.templates[id]
}

function mobilityAnswer(ctx: CoachContext): string {
  const sore = (ctx.checkIn?.soreness ?? 0) >= 3
  const last = [...ctx.recentSessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
  let id: string, why: string
  if (daysToNextGame(ctx) === 0) { id = 'mob-5-spieltag'; why = 'Am Spieltag kurz und dynamisch.' }
  else if (last && ctx.now.getTime() - new Date(last.startedAt).getTime() < 30 * 3600000 && sore) { id = 'mob-20-regeneration'; why = 'Nach der letzten Belastung und mit Muskelkater hilft die ruhige Regenerationsroutine.' }
  else if (ctx.profile.mobilityLevel <= 2 || ctx.profile.goals.includes('hueftbeweglichkeit')) { id = 'mob-10-huefte'; why = 'Hüftbeweglichkeit ist eines deiner Ziele – die wichtigste Torhüter-Routine.' }
  else { id = 'mob-15-aufwaermen'; why = 'Als dynamisches Aufwärmen vor deinem nächsten Training.' }
  if (ctx.now.getHours() >= 20 && id !== 'mob-5-spieltag') return 'Es ist Abend – nimm die „Abendroutine (10 min)“. Ruhige Dehnungen und Atmung helfen beim Einschlafen.'
  const name = ctx.routines.find((r) => r.id === id)?.name ?? id
  return `Empfehlung: „${name}“. ${why} Du findest sie unter Training → Mobility.`
}

function preGameAnswer(ctx: CoachContext): string {
  const d = daysToNextGame(ctx)
  return `Zwei Tage vor dem Spiel (MD-2):
• Wenn du Krafttraining machst: kurz (max. 30 min), wenige Sätze, schwere aber schnelle Wiederholungen mit 2–3 Wdh. Reserve – z. B. „Kraft-Erhalt Wettkampfphase“.
• Keine neuen Übungen, keine Nordic Curls oder hohe Sprungumfänge (Muskelkater-Risiko).
• Danach 10 min Hüft-Mobility.

Einen Tag vor dem Spiel (MD-1): nur Mobility, Reaktion und kurze Aktivierung. Am Spieltag: Aktivierung, kein zusätzliches Training.` + (d !== undefined ? `\n\nDein nächstes Spiel ist in ${d} Tag(en).` : '')
}

function exercisesAnswer(goals: string[], ctx: CoachContext): string {
  const av = availableEquipment(ctx.profile, 'ueberall')
  const score = (e: Exercise) => goals.filter((g) => e.goals.includes(g)).length
  const matches = Object.values(ctx.exercises).filter((e) => score(e) > 0 && isPossible(e, av))
    .sort((a, b) => score(b) - score(a) || a.difficulty - b.difficulty).slice(0, 5)
  if (!matches.length) return 'Mit deinen angegebenen Geräten habe ich keine passende Übung gefunden. Ergänze Geräte im Profil.'
  return `Passende Übungen für ${goals.map((g) => L.goal[g] ?? g).join(' & ')}:\n${matches.map((e) => `• ${e.name} – ${e.recommendedSets} × ${e.recommendedReps}: ${e.keeperBenefit}`).join('\n')}\n\nWichtig: Explosive Übungen ausgeruht, mit voller Konzentration und langen Pausen (60–120 s). Lieber wenige perfekte Wiederholungen.`
}

function strengthOrRecoveryAnswer(ctx: CoachContext): string {
  const d = daysToNextGame(ctx)
  if (d !== undefined && d <= 1) return `Regenerieren. Das Spiel ist ${d === 0 ? 'heute' : 'morgen'} – Krafttraining würde dich eher ermüden.`
  if (ctx.readiness.blockProgression) return 'Regenerieren bzw. nur schmerzfreies, leichtes Training. Du hast Beschwerden oder starken Muskelkater angegeben. Bei anhaltenden Schmerzen bitte ärztlich oder physiotherapeutisch abklären lassen.'
  const sc = ctx.readiness.score !== undefined ? ` (${Math.round(ctx.readiness.score)}/100)` : ''
  return {
    gruen: `Krafttraining. Deine Werte sprechen für eine gute Erholung${sc}.`,
    gelb: 'Krafttraining ist möglich, aber reduziert: Hauptübungen mit 1 Satz weniger und RPE max. 7, keine Maximalversuche.',
    rot: 'Regenerieren. Deine Erholungswerte sind niedrig – heute bringt dich Erholung weiter als zusätzliche Belastung.',
    unbekannt: 'Dafür fehlen mir heute Daten. Mach den Check-in (30 Sekunden) – dann kann ich das besser beurteilen. Faustregel: fühlst du dich frisch und schmerzfrei → Kraft; müde, schlecht geschlafen → Mobility.',
  }[ctx.readiness.level]
}

const painAnswer = () => 'Ich kann keine Diagnosen stellen. Bei Schmerzen gilt: schmerzhafte Bewegungen auslassen, keine Belastungssteigerung und bei starken, anhaltenden oder zunehmenden Beschwerden ärztlich oder physiotherapeutisch abklären lassen. Trage Beschwerden im Check-in ein – die App plant dann automatisch schonender.'

export function explainExercise(ex: Exercise): string {
  let s = `${ex.name} (${L.category[ex.category] ?? ex.category}, Schwierigkeit ${ex.difficulty}/3)\n`
  s += ex.instructions.map((t, i) => `${i + 1}. ${t}`).join('\n')
  s += `\n\nNutzen für Torhüter: ${ex.keeperBenefit}`
  if (ex.commonMistakes.length) s += `\nHäufige Fehler: ${ex.commonMistakes.join(', ')}.`
  if (ex.safetyNotes.length) s += `\nSicherheit: ${ex.safetyNotes.join(' ')}`
  return s
}
