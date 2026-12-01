import { useState } from 'react'
import { Award, BarChart3, Bed, LineChart as LineIcon, Ruler, Scale, Target, Timer, Trophy } from 'lucide-react'
import { useStore } from '../app/store'
import { useNav } from '../app/nav'
import { strengthCurve, trackedExercises, weeklyStats, weightAssessment, weightSeries, weeklyTrend, preferredMetrics } from '../core/analytics'
import { L, fixed, formatMetric, num, signed } from '../core/meta'
import { personalRecords, RECORD_LABEL } from '../core/progression'
import { formatDM } from '../core/date'
import type { MetricType } from '../core/types'
import { BarChart, LineChart } from '../ui/charts'
import { Card, Cell, PageHeader, ProgressBar, RootHeader, Segmented } from '../ui/kit'
import { BodyScreen, GamesScreen, TestsScreen } from './BodyGamesTests'

export function ProgressScreen() {
  const { data } = useStore()
  const nav = useNav()
  const p = data.profile!
  const weeks = weeklyStats(data.sessions, data.mobilityCompletions, 12)
  const last4 = weeks.slice(-4)
  const avgSessions = last4.reduce((a, w) => a + w.sessions, 0) / 4
  const avgMobility = last4.reduce((a, w) => a + w.mobilityMinutes, 0) / 4
  const targetSessions = Math.min(p.maxExtraSessionsPerWeek, { saisonvorbereitung: 3, wettkampfphase: 2, saisonpause: 3, uebergang: 1 }[p.seasonPhase])
  const series = weightSeries(data.metrics)
  const lastW = series.at(-1)
  return (
    <div>
      <RootHeader title="Fortschritt" />
      <div className="page">
        <Card title="Zielerreichung (Ø 4 Wochen)" icon={Target}>
          <div className="small row between"><span>Krafteinheiten pro Woche (Ziel {targetSessions})</span><b>{num(avgSessions, 1)}/{targetSessions}</b></div>
          <ProgressBar value={avgSessions} max={targetSessions} />
          <div className="small row between mt"><span>Mobility-Minuten pro Woche (Ziel 60)</span><b>{Math.round(avgMobility)}/60</b></div>
          <ProgressBar value={avgMobility} max={60} />
          {lastW && p.targetWeightKg && <div className="small mt">Gewicht: {fixed(lastW.avg7 ?? lastW.value)} kg · Ziel {fixed(p.targetWeightKg)} kg ({signed((lastW.avg7 ?? lastW.value) - p.targetWeightKg)} kg)</div>}
        </Card>
        <StrengthCard />
        <VolumeCard />
        <WeightCard />
        <RecoveryCard />
        <div className="list">
          <Cell icon={Award} title="Persönliche Rekorde" onClick={() => nav.push({ key: 'rec', title: 'Rekorde', render: () => <RecordsScreen /> })} />
          <Cell icon={Ruler} title="Körper: Gewicht, Maße, Fotos" onClick={() => nav.push({ key: 'body', title: 'Körper', render: () => <BodyScreen /> })} />
          <Cell icon={Timer} title="Torhüter-Leistungstests" onClick={() => nav.push({ key: 'tests', title: 'Leistungstests', render: () => <TestsScreen /> })} />
          <Cell icon={Trophy} title="Spiele & Statistik" onClick={() => nav.push({ key: 'games', title: 'Spiele', render: () => <GamesScreen /> })} />
        </div>
      </div>
    </div>
  )
}

function StrengthCard() {
  const { data, catalog } = useStore()
  const tracked = trackedExercises(data.sessions)
  const [ex, setEx] = useState(tracked[0])
  const cur = ex ?? tracked[0]
  const curve = cur ? strengthCurve(cur, data.sessions) : []
  return (
    <Card title="Kraftentwicklung" icon={LineIcon}>
      {!tracked.length ? <div className="small muted">Sobald du Übungen mit Gewicht protokollierst, siehst du hier dein geschätztes Maximalgewicht (1RM).</div> : <>
        <select value={cur} onChange={(e) => setEx(e.target.value)} className="mb">{tracked.map((id) => <option key={id} value={id}>{catalog.exercises[id]?.name ?? id}</option>)}</select>
        <div className="mt"><LineChart series={[{ name: 'Geschätztes 1RM', color: 'var(--accent-text)', points: curve.map((c) => ({ x: c.date, y: c.e1rm })), dots: true }]} unit="kg, geschätztes 1RM (Epley), bester Satz je Einheit" /></div>
        {curve.length >= 2 && <div className="small mt">Veränderung: <b>{signed(curve.at(-1)!.e1rm - curve[0].e1rm)} kg</b> ({signed((curve.at(-1)!.e1rm / curve[0].e1rm - 1) * 100, 0)} %) seit {formatDM(curve[0].date)}</div>}
      </>}
    </Card>
  )
}

function VolumeCard() {
  const { data } = useStore()
  const [m, setM] = useState<'sessions' | 'volumeKg' | 'load' | 'mobilityMinutes'>('sessions')
  const weeks = weeklyStats(data.sessions, data.mobilityCompletions, 12)
  const labels = { sessions: 'Abgeschlossene Einheiten', volumeKg: 'Volumen (kg × Wdh.)', load: 'Belastung (Session-RPE × min)', mobilityMinutes: 'Mobility-Minuten' }
  return (
    <Card title="Training pro Woche" icon={BarChart3}>
      <Segmented value={m} onChange={setM} options={[['sessions', 'Einheiten'], ['volumeKg', 'Volumen'], ['load', 'Belastung'], ['mobilityMinutes', 'Mobility']]} />
      <BarChart bars={weeks.map((w) => ({ label: formatDM(w.weekStart), value: w[m] }))} />
      <div className="xs muted">{labels[m]}</div>
    </Card>
  )
}

function WeightCard() {
  const { data } = useStore()
  const p = data.profile!
  const series = weightSeries(data.metrics).slice(-60)
  const trend = weeklyTrend(series)
  const last = series.at(-1)
  return (
    <Card title="Gewicht" icon={Scale}>
      {!series.length ? <div className="small muted">Noch kein Gewicht eingetragen.</div> : <>
        <div className="grid3 mb">
          <div><div className="xs muted">Aktuell</div><div className="bold">{fixed(last!.value)} kg</div></div>
          <div><div className="xs muted">Ø 7 Tage</div><div className="bold">{last!.avg7 ? fixed(last!.avg7) : '–'}</div></div>
          <div><div className="xs muted">Ø 30 Tage</div><div className="bold">{last!.avg30 ? fixed(last!.avg30) : '–'}</div></div>
        </div>
        <LineChart digits={1} target={p.targetWeightKg ? { y: p.targetWeightKg, label: `Ziel ${fixed(p.targetWeightKg)}` } : undefined} series={[
          { name: 'Messung', color: 'var(--text-3)', points: series.map((s) => ({ x: s.date, y: s.value })), dots: true },
          { name: 'Ø 7 Tage', color: 'var(--accent-text)', points: series.filter((s) => s.avg7).map((s) => ({ x: s.date, y: s.avg7! })) },
          { name: 'Ø 30 Tage', color: 'var(--orange)', points: series.filter((s) => s.avg30).map((s) => ({ x: s.date, y: s.avg30! })), dashed: true },
        ]} />
        <div className="small mt">{weightAssessment(trend, p.weightGoal, last!.value)}</div>
      </>}
    </Card>
  )
}

function RecoveryCard() {
  const { data } = useStore()
  const [t, setT] = useState<MetricType>('schlafdauer')
  const metrics = preferredMetrics(data.metrics).filter((m) => m.type === t).sort((a, b) => a.date.localeCompare(b.date)).slice(-42)
  const colors: Partial<Record<MetricType, string>> = { schlafdauer: '#bf5af2', hrv: 'var(--accent-text)', ruhepuls: 'var(--red)', bodyBattery: 'var(--green)' }
  return (
    <Card title="Schlaf & Erholung" icon={Bed}>
      <Segmented value={t} onChange={setT} options={[['schlafdauer', 'Schlaf'], ['hrv', 'HRV'], ['ruhepuls', 'Ruhepuls'], ['bodyBattery', 'Body Battery']]} />
      {metrics.length < 2 ? <div className="small muted">Noch zu wenige Werte. Trage deine Morgenwerte im Check-in ein.</div> : <>
        <LineChart digits={t === 'schlafdauer' ? 1 : 0} series={[{ name: L.metric[t], color: colors[t] ?? 'var(--accent-text)', points: metrics.map((m) => ({ x: new Date(m.date), y: m.value })) }]} />
        <div className="small mt">Ø {formatMetric(t, metrics.reduce((a, m) => a + m.value, 0) / metrics.length)} · Quelle: {L.source[metrics.at(-1)!.source]}</div>
      </>}
    </Card>
  )
}

function RecordsScreen() {
  const { data, catalog } = useStore()
  const recs = personalRecords(data.sessions)
  const byEx = new Map<string, typeof recs>()
  for (const r of recs) byEx.set(r.exerciseID, [...(byEx.get(r.exerciseID) ?? []), r])
  return (
    <div>
      <PageHeader title="Rekorde" />
      <div className="page">
        {!recs.length && <div className="empty">Noch keine Rekorde. Die erste Ausführung einer Übung legt den Startwert fest.</div>}
        {[...byEx.entries()].map(([id, list]) => (
          <div className="card" key={id}>
            <div className="bold mb">{catalog.exercises[id]?.name ?? id}</div>
            {list.map((r) => <div key={r.id} className="row between small"><span className="muted">{RECORD_LABEL[r.kind]}</span><span><b>{r.detail}</b> <span className="xs muted">{formatDM(r.date)}</span></span></div>)}
          </div>
        ))}
      </div>
    </div>
  )
}

