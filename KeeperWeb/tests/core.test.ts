import { describe, expect, it } from 'vitest'
import { EXERCISES, ROUTINES, TEMPLATES, exerciseByID, parseRepRange, routineMinutes, templateByID, buildCatalog } from '../src/core/library'
import { evaluateReadiness } from '../src/core/readiness'
import { suggestProgression, newRecords } from '../src/core/progression'
import { materializeRecurring, planWeek, adjustForReadiness, undoChange } from '../src/core/planner'
import { finish, startSession, pause, resume, activeSeconds } from '../src/core/session'
import { preferredMetrics, weightSeries } from '../src/core/analytics'
import { generateDemo } from '../src/core/demo'
import { defaultProfile, emptyData, stripDemo } from '../src/core/store-data'
import { exportJSON, importJSON, csvFiles } from '../src/core/exporter'
import { addDays, daysBetween, iso, startOfWeek, weekdayOf } from '../src/core/date'
import type { DailyCheckIn, MetricSample, WorkoutSession } from '../src/core/types'

const checkIn = (over: Partial<DailyCheckIn> = {}, date = new Date()): DailyCheckIn => ({
  id: 'c', date: iso(date), energy: 4, soreness: 2, sleepQuality: 4, motivation: 4, stress: 2, wellbeing: 4, pains: [], note: '', isDemo: false, ...over })

describe('Bibliothek', () => {
  it('ist vollständig und konsistent', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(70)
    expect(TEMPLATES.length).toBe(23)
    for (const t of TEMPLATES) for (const b of t.blocks) for (const i of b.items) expect(exerciseByID[i.exerciseID], `${t.id}/${i.exerciseID}`).toBeDefined()
    for (const r of ROUTINES) for (const s of r.steps) expect(exerciseByID[s.exerciseID]).toBeDefined()
  })
  it('Mobility-Routinen haben 5/10/15/20/30 Minuten', () => {
    const mins = new Set(ROUTINES.map(routineMinutes))
    for (const m of [5, 10, 15, 20, 30]) expect(mins.has(m)).toBe(true)
  })
  it('liest Wiederholungsangaben', () => {
    expect(parseRepRange('6–8')).toEqual([6, 8])
    expect(parseRepRange('5 pro Seite')).toEqual([5, 5])
    expect(parseRepRange('30 s')).toBeNull()
    expect(parseRepRange('2min')).toBeNull()
  })
})

describe('Einheit', () => {
  it('Start, Pause und Abschluss', () => {
    const t0 = new Date('2026-03-02T17:00:00')
    let s = startSession(templateByID['ganzkoerper-a'], exerciseByID, t0)
    expect(s.exercises.length).toBeGreaterThan(0)
    s = pause(s, new Date(t0.getTime() + 10 * 60000))
    s = resume(s, new Date(t0.getTime() + 15 * 60000))
    s = finish(s, 7, new Date(t0.getTime() + 45 * 60000))
    expect(Math.round(activeSeconds(s) / 60)).toBe(40)
  })
})

describe('Erholung', () => {
  it('schätzt keine fehlenden Werte', () => {
    const r = evaluateReadiness(new Date(), [], undefined, [])
    expect(r.level).toBe('unbekannt')
    expect(r.score).toBeUndefined()
    expect(r.missing).toContain('HRV')
  })
  it('Schmerzen blockieren Steigerung', () => {
    const now = new Date()
    const r = evaluateReadiness(now, [], checkIn({ pains: [{ id: 'p', area: 'leiste', intensity: 4, note: '' }] }, now), [])
    expect(r.blockProgression).toBe(true)
    expect(r.score!).toBeLessThanOrEqual(60)
  })
})

describe('Progression', () => {
  const ex = exerciseByID['kniebeuge']
  const sessionWith = (reps: number, weight: number, rpe = 7): WorkoutSession => ({
    id: 's' + reps + weight, name: 'x', type: 'ganzkoerper', startedAt: iso(new Date('2026-01-01T17:00')), endedAt: iso(new Date('2026-01-01T18:00')),
    status: 'abgeschlossen', pausedSeconds: 0, notes: '', isDemo: false,
    exercises: [{ id: 'l', exerciseID: 'kniebeuge', notes: '', sets: [1, 2, 3].map((i) => ({ id: 'x' + i, type: 'arbeit', reps, weightKg: weight, rpe, completed: true })) }] })
  it('steigert Gewicht am oberen Ende mit Reserve', () => {
    const s = suggestProgression(ex, '6–8', [sessionWith(8, 100)], false)
    expect(s.kind).toBe('steigern'); expect(s.weightKg).toBe(102.5)
  })
  it('steigert nie bei Beschwerden', () => {
    const s = suggestProgression(ex, '6–8', [sessionWith(8, 100)], true)
    expect(s.kind).toBe('halten'); expect(s.weightKg).toBe(100)
  })
  it('erste Ausführung ist kein Rekord', () => {
    const a = sessionWith(8, 100)
    expect(newRecords(a, [])).toHaveLength(0)
    const b = { ...sessionWith(8, 110), id: 'b', startedAt: iso(new Date('2026-01-05T17:00')) }
    expect(newRecords(b, [a]).some((r) => r.kind === 'schwerstesGewicht')).toBe(true)
  })
})

describe('Wochenplaner', () => {
  const profile = { ...defaultProfile(), seasonPhase: 'saisonvorbereitung' as const, maxExtraSessionsPerWeek: 3 }
  const monday = startOfWeek(new Date('2026-03-04T12:00'))
  const plan = () => {
    const events = materializeRecurring(monday, profile, [], new Set())
    return planWeek(monday, profile, events, templateByID, undefined, monday)
  }
  it('kein Krafttraining an MD-1, MD, MD+1 und nicht an Folgetagen', () => {
    const r = plan()
    const games = r.events.filter((e) => e.kind === 'spiel').map((e) => new Date(e.start))
    const strength = r.events.filter((e) => e.kind === 'krafttraining').map((e) => new Date(e.start))
    expect(games.length).toBe(1)
    expect(strength.length).toBeGreaterThan(0)
    for (const s of strength) for (const g of games) expect([-1, 0, 1]).not.toContain(daysBetween(g, s))
    const sorted = strength.sort((a, b) => a.getTime() - b.getTime())
    for (let i = 1; i < sorted.length; i++) expect(daysBetween(sorted[i - 1], sorted[i])).toBeGreaterThan(1)
    expect(r.events.every((e) => e.source !== 'automatisch' || !!e.autoReason)).toBe(true)
  })
  it('ist stabil bei erneuter Planung', () => {
    const r1 = plan()
    const r2 = planWeek(monday, profile, r1.events, templateByID, undefined, monday)
    expect(r2.changes).toHaveLength(0)
  })
  it('passt bei roter Ampel an und Undo fixiert', () => {
    const r = plan()
    const s = r.events.find((e) => e.kind === 'krafttraining')!
    const red = { score: 30, level: 'rot' as const, components: [], missing: [], blockProgression: false, warnings: [], recommendation: '' }
    const adj = adjustForReadiness(new Date(s.start), r.events, red)
    expect(adj.changes).toHaveLength(1)
    expect(adj.events.find((e) => e.id === s.id)!.kind).toBe('regeneration')
    const undone = undoChange(adj.changes[0], adj.events)
    const back = undone.find((e) => e.id === s.id)!
    expect(back.kind).toBe('krafttraining'); expect(back.locked).toBe(true)
  })
  it('Spieltag liegt auf Samstag', () => {
    const r = plan()
    expect(weekdayOf(new Date(r.events.find((e) => e.kind === 'spiel')!.start))).toBe(7)
  })
})

describe('Daten', () => {
  it('Demo ist gekennzeichnet und vollständig entfernbar', () => {
    const d = generateDemo()
    expect(d.metrics.every((m) => m.source === 'demo')).toBe(true)
    expect(d.sessions.length).toBeGreaterThan(5)
    const s = stripDemo(d)
    expect(s.metrics).toHaveLength(0); expect(s.sessions).toHaveLength(0)
  })
  it('Export/Import und CSV', () => {
    const d = generateDemo()
    const back = importJSON(exportJSON(d))
    expect(back.sessions.length).toBe(d.sessions.length)
    const csv = csvFiles(d, buildCatalog(d).exercises)
    expect(csv['saetze.csv'].split('\n').length).toBeGreaterThan(10)
    expect(() => importJSON('{"foo":1}')).toThrow()
  })
  it('Import ergänzt fehlende Felder', () => {
    const d = importJSON(JSON.stringify({ settings: { demoMode: false } }))
    expect(d.events).toEqual([]); expect(d.settings.accentHex).toBe('#7CFF4F')
    expect(emptyData().schemaVersion).toBe(1)
  })
  it('eine Quelle pro Messwert, Gewicht aus allen Quellen', () => {
    const now = new Date()
    const m = (type: MetricSample['type'], source: MetricSample['source']): MetricSample => ({ id: type + source, type, value: 50, date: iso(addDays(now, -1)), source })
    const r = preferredMetrics([m('hrv', 'garmin'), m('hrv', 'manuell'), m('gewicht', 'garmin'), m('gewicht', 'manuell')], 30, now)
    expect(r.filter((x) => x.type === 'hrv').map((x) => x.source)).toEqual(['garmin'])
    expect(r.filter((x) => x.type === 'gewicht')).toHaveLength(2)
    expect(weightSeries(generateDemo().metrics).length).toBeGreaterThan(10)
  })
})
