// Eindeutig gekennzeichnete Beispieldaten für den Demo-Modus (entspricht DemoData.swift).
import { exerciseByID, templateByID } from './library'
import { finish, startSession } from './session'
import { emptyData, defaultProfile } from './store-data'
import { addDays, iso, startOfDay, uuid, weekdayOf } from './date'
import type { AppData, MetricSample, MetricType } from './types'

class Rng {
  private s = 42n
  next(): number {
    this.s = (this.s * 6364136223846793005n + 1442695040888963407n) & 0xFFFFFFFFFFFFFFFFn
    return Number((this.s >> 33n) % 10000n) / 10000
  }
  range(a: number, b: number) { return a + (b - a) * this.next() }
}

export function generateDemo(now = new Date()): AppData {
  const rng = new Rng()
  const d = emptyData()
  d.profile = { ...defaultProfile(), name: 'Demo-Torhüter', age: 22, heightCm: 189, weightKg: 86, league: 'Oberliga (Demo)',
    goals: ['explosivkraft', 'hueftbeweglichkeit', 'reaktion', 'verletzungspraevention'], garminModel: 'Demo-Uhr', targetWeightKg: 86 }
  d.settings.demoMode = true
  const today = startOfDay(now)
  const m = (type: MetricType, value: number, date: Date): MetricSample => ({ id: uuid(), type, value, date: iso(date), source: 'demo' })
  for (let back = 41; back >= 0; back--) {
    const day = addDays(today, -back)
    const morning = new Date(day.getTime() + 7 * 3600000)
    d.metrics.push(m('hrv', rng.range(58, 78), morning), m('ruhepuls', Math.round(rng.range(48, 56)), morning),
      m('schlafdauer', rng.range(6.3, 8.6), morning), m('schlafqualitaet', Math.round(rng.range(60, 92)), morning),
      m('bodyBattery', Math.round(rng.range(45, 95)), morning), m('stress', Math.round(rng.range(20, 45)), new Date(day.getTime() + 20 * 3600000)),
      m('schritte', Math.round(rng.range(5500, 13000)), new Date(day.getTime() + 21 * 3600000)))
    if (back % 2 === 0) d.metrics.push(m('gewicht', 86.4 - (42 - back) * 0.01 + rng.range(-0.4, 0.4), morning))
    if (back % 7 === 0) d.metrics.push(m('vo2max', 52, morning))
    d.checkIns.push({ id: uuid(), date: iso(morning), energy: Math.floor(rng.range(3, 5.99)), soreness: Math.floor(rng.range(1, 3.99)),
      sleepQuality: Math.floor(rng.range(3, 5.99)), motivation: Math.floor(rng.range(3, 5.99)), stress: Math.floor(rng.range(1, 3.99)),
      wellbeing: Math.floor(rng.range(3, 5.99)), pains: [], note: '', isDemo: true })
    const wd = weekdayOf(day)
    if ((wd === 2 || wd === 4) && back > 0) {
      const t = templateByID[wd === 2 ? 'ganzkoerper-a' : 'explosiv']
      let s = startSession(t, exerciseByID, new Date(day.getTime() + 17 * 3600000))
      const progress = (42 - back) / 42
      s.exercises = s.exercises.map((log) => {
        const ex = exerciseByID[log.exerciseID]
        return { ...log, sets: log.sets.map((st) => {
          const set = { ...st, completed: true, completedAt: s.startedAt }
          if (ex?.measure === 'gewichtWiederholungen') {
            const base = ex.id === 'kniebeuge' ? 100 : ex.id === 'rumaenisches-kreuzheben' ? 90 : 26
            const warm = st.type === 'aufwaermen'
            set.weightKg = Math.round(((base + base * 0.08 * progress) * (warm ? 0.6 : 1)) / 2.5) * 2.5
            set.reps = set.reps ?? 6
            set.rpe = warm ? undefined : 7.5 + rng.range(0, 1)
          }
          return set
        }) }
      })
      s = finish(s, 7, new Date(new Date(s.startedAt).getTime() + t.estimatedMinutes * 60000))
      s.isDemo = true
      d.sessions.push(s)
    }
    if (wd === 7 && back > 0) {
      d.games.push({ id: uuid(), date: iso(new Date(day.getTime() + 18 * 3600000)), opponent: `Demo-Gegner ${42 - back}`, homeGame: back % 14 === 0,
        minutesPlayed: Math.floor(rng.range(30, 60)), saves: Math.floor(rng.range(8, 16)), goalsAgainst: Math.floor(rng.range(18, 30)),
        sevenMeterSaves: Math.floor(rng.range(0, 3)), sevenMeterFaced: 4, rating: Math.floor(rng.range(5, 9)), notes: '', isDemo: true })
    }
    if (back % 3 === 0) d.mobilityCompletions.push({ id: uuid(), routineID: 'mob-10-huefte', date: iso(new Date(day.getTime() + 9 * 3600000)), seconds: 600, isDemo: true })
  }
  ;[35, 7].forEach((back, i) => {
    const dt = iso(addDays(today, -back))
    d.tests.push({ id: uuid(), type: 'countermovementJump', date: dt, value: 44 + i * 2, note: '', isDemo: true },
      { id: uuid(), type: 'shuffle5105', date: dt, value: 5.1 - i * 0.12, note: '', isDemo: true },
      { id: uuid(), type: 'reaktionLineal', date: dt, value: 17 - i, note: '', isDemo: true },
      { id: uuid(), type: 'sitAndReach', date: dt, value: 4 + i * 3, note: '', isDemo: true })
  })
  return d
}
