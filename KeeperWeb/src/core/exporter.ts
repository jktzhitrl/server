// Export (JSON vollständig, CSV je Bereich) und Import – kompatibel zur nativen App.
import { L } from './meta'
import { durationMinutes, sessionLoad, totalVolume } from './session'
import type { AppData, Exercise } from './types'
import { normalizeData } from './store-data'

export const exportJSON = (d: AppData) => JSON.stringify(d, null, 2)

export function importJSON(text: string): AppData {
  const raw = JSON.parse(text)
  if (typeof raw !== 'object' || raw === null || !('settings' in raw || 'profile' in raw)) throw new Error('Keine gültige Keeper-Exportdatei.')
  return normalizeData(raw)
}

const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
const row = (v: (string | number | undefined)[]) => v.map((x) => esc(x === undefined ? '' : String(x))).join(';')
const n = (v?: number) => (v === undefined ? '' : v.toFixed(2).replace('.', ','))

export function csvFiles(d: AppData, exercises: Record<string, Exercise>): Record<string, string> {
  const f: Record<string, string> = {}
  const sets = [row(['Datum', 'Einheit', 'Übung', 'Satztyp', 'Wiederholungen', 'Gewicht_kg', 'Dauer_s', 'RPE', 'RIR'])]
  const typeLabel = { aufwaermen: 'Aufwärmsatz', arbeit: 'Arbeitssatz', dropsatz: 'Dropsatz' }
  for (const s of d.sessions.filter((x) => x.status === 'abgeschlossen'))
    for (const l of s.exercises) for (const st of l.sets.filter((x) => x.completed))
      sets.push(row([s.startedAt, s.name, exercises[l.exerciseID]?.name ?? l.exerciseID, typeLabel[st.type], st.reps, n(st.weightKg), st.durationSeconds, n(st.rpe), st.rir]))
  f['saetze.csv'] = sets.join('\n')
  f['einheiten.csv'] = [row(['Start', 'Ende', 'Einheit', 'Typ', 'Dauer_min', 'Session_RPE', 'Belastung', 'Volumen_kg', 'Demo']),
    ...d.sessions.map((s) => row([s.startedAt, s.endedAt, s.name, L.workoutType[s.type] ?? s.type, n(durationMinutes(s)), n(s.sessionRPE), n(sessionLoad(s)), n(totalVolume(s)), s.isDemo ? 'ja' : 'nein']))].join('\n')
  f['messwerte.csv'] = [row(['Datum', 'Messwert', 'Wert', 'Quelle']),
    ...[...d.metrics].sort((a, b) => a.date.localeCompare(b.date)).map((m) => row([m.date, L.metric[m.type], n(m.value), L.source[m.source]]))].join('\n')
  f['checkins.csv'] = [row(['Datum', 'Energie', 'Muskelkater', 'Schlafqualität', 'Motivation', 'Stress', 'Wohlbefinden', 'Beschwerden', 'Notiz']),
    ...d.checkIns.map((c) => row([c.date, c.energy, c.soreness, c.sleepQuality, c.motivation, c.stress, c.wellbeing, c.pains.map((p) => `${L.bodyArea[p.area] ?? p.area} ${p.intensity}/10`).join(', '), c.note]))].join('\n')
  f['spiele.csv'] = [row(['Datum', 'Gegner', 'Heim', 'Minuten', 'Paraden', 'Gegentore', 'Quote_%', '7m_gehalten', '7m_gesamt', 'Bewertung', 'Notiz']),
    ...d.games.map((g) => row([g.date, g.opponent, g.homeGame ? 'ja' : 'nein', g.minutesPlayed, g.saves, g.goalsAgainst, n(g.saves + g.goalsAgainst > 0 ? g.saves / (g.saves + g.goalsAgainst) * 100 : undefined), g.sevenMeterSaves, g.sevenMeterFaced, g.rating, g.notes]))].join('\n')
  f['leistungstests.csv'] = [row(['Datum', 'Test', 'Wert', 'Notiz']), ...d.tests.map((t) => row([t.date, L.test[t.type], n(t.value), t.note]))].join('\n')
  f['koerpermasse.csv'] = [row(['Datum', 'Taille_cm', 'Hüfte_cm', 'Brust_cm', 'Arm_cm', 'Oberschenkel_cm', 'Wade_cm']),
    ...d.measurements.map((b) => row([b.date, n(b.waistCm), n(b.hipCm), n(b.chestCm), n(b.armCm), n(b.thighCm), n(b.calfCm)]))].join('\n')
  f['ernaehrung.csv'] = [row(['Datum', 'Mahlzeit', 'Name', 'kcal', 'Protein_g', 'KH_g', 'Fett_g']),
    ...d.foods.map((x) => row([x.date, L.meal[x.meal], x.name, n(x.kcal), n(x.proteinG), n(x.carbsG), n(x.fatG)]))].join('\n')
  return f
}
