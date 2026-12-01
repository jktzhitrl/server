import { useState } from 'react'
import { Plus, Trash2, Watch } from 'lucide-react'
import { useStore } from '../app/store'
import { latestMetric, saveCheckIn, todaysCheckIn } from '../app/ops'
import { L } from '../core/meta'
import { iso, sameDay, uuid } from '../core/date'
import type { DailyCheckIn, MetricSample, MetricType, PainReport } from '../core/types'
import { Button, Field, Notice, NumberInput, ScalePicker, Sheet } from '../ui/kit'

const MORNING: { type: MetricType; label: string; unit: string; hint: string }[] = [
  { type: 'hrv', label: 'HRV (Nacht-Durchschnitt)', unit: 'ms', hint: 'Garmin Connect → HRV-Status → „Durchschnitt letzte Nacht“' },
  { type: 'ruhepuls', label: 'Ruhepuls', unit: 'bpm', hint: 'Garmin Connect → Herzfrequenz → Ruhe' },
  { type: 'bodyBattery', label: 'Body Battery (morgens)', unit: '/100', hint: 'Wert nach dem Aufwachen' },
  { type: 'schlafqualitaet', label: 'Schlafwert (Sleep Score)', unit: '/100', hint: 'Garmin Connect → Schlaf' },
  { type: 'trainingsbereitschaft', label: 'Trainingsbereitschaft (falls deine Uhr sie zeigt)', unit: '/100', hint: 'optional' },
]

export function CheckInSheet({ onClose }: { onClose: () => void }) {
  const { data, update } = useStore()
  const now = new Date()
  const existing = todaysCheckIn(data, now)
  const [c, setC] = useState<DailyCheckIn>(existing ?? { id: uuid(), date: iso(now), energy: 3, soreness: 2, sleepQuality: 3, motivation: 3, stress: 2, wellbeing: 3, pains: [], note: '', isDemo: data.settings.demoMode })
  const todays = (t: MetricType) => { const m = latestMetric(data, t); return m && m.source === 'manuell' && sameDay(new Date(m.date), now) ? m.value : undefined }
  const [vals, setVals] = useState<Partial<Record<MetricType, number>>>(() => Object.fromEntries(MORNING.map((x) => [x.type, todays(x.type)])))
  const sleepToday = todays('schlafdauer')
  const [sleepH, setSleepH] = useState<number | undefined>(sleepToday !== undefined ? Math.floor(sleepToday) : undefined)
  const [sleepM, setSleepM] = useState<number | undefined>(sleepToday !== undefined ? Math.round((sleepToday % 1) * 60) : undefined)
  const [weight, setWeight] = useState<number | undefined>()

  const setPain = (id: string, ch: Partial<PainReport>) => setC({ ...c, pains: c.pains.map((p) => (p.id === id ? { ...p, ...ch } : p)) })
  const maxPain = Math.max(0, ...c.pains.map((p) => p.intensity))

  const save = () => {
    const date = iso(new Date())
    const src = data.settings.demoMode ? 'demo' : 'manuell'
    const metrics: MetricSample[] = []
    for (const x of MORNING) { const v = vals[x.type]; if (v !== undefined) metrics.push({ id: uuid(), type: x.type, value: v, date, source: src }) }
    if (sleepH !== undefined) metrics.push({ id: uuid(), type: 'schlafdauer', value: sleepH + (sleepM ?? 0) / 60, date, source: src })
    if (weight !== undefined) metrics.push({ id: uuid(), type: 'gewicht', value: weight, date, source: src })
    update((d) => saveCheckIn(d, { ...c, date: existing?.date ?? date }, metrics))
    onClose()
  }

  return (
    <Sheet title="Täglicher Check-in" onClose={onClose} action={<button className="link-btn" onClick={save}>Sichern</button>}>
      <div className="section-title" style={{ marginTop: 0 }}>Wie fühlst du dich?</div>
      <div className="card">
        <Field label="Energie"><ScalePicker value={c.energy} onChange={(v) => setC({ ...c, energy: v })} labels={['sehr müde', 'voller Energie']} /></Field>
        <Field label="Muskelkater"><ScalePicker value={c.soreness} onChange={(v) => setC({ ...c, soreness: v })} labels={['keiner', 'stark']} /></Field>
        <Field label="Schlafqualität (Gefühl)"><ScalePicker value={c.sleepQuality} onChange={(v) => setC({ ...c, sleepQuality: v })} labels={['schlecht', 'sehr gut']} /></Field>
        <Field label="Motivation"><ScalePicker value={c.motivation} onChange={(v) => setC({ ...c, motivation: v })} labels={['keine', 'hoch']} /></Field>
        <Field label="Stress"><ScalePicker value={c.stress} onChange={(v) => setC({ ...c, stress: v })} labels={['kein', 'stark']} /></Field>
        <Field label="Wohlbefinden"><ScalePicker value={c.wellbeing} onChange={(v) => setC({ ...c, wellbeing: v })} labels={['schlecht', 'sehr gut']} /></Field>
      </div>

      <div className="section-title">Schmerzen / Beschwerden</div>
      {c.pains.map((p) => (
        <div className="card" key={p.id}>
          <div className="row">
            <select value={p.area} onChange={(e) => setPain(p.id, { area: e.target.value })}>{Object.entries(L.bodyArea).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <button className="link-btn" style={{ color: 'var(--red)' }} onClick={() => setC({ ...c, pains: c.pains.filter((x) => x.id !== p.id) })}><Trash2 size={18} /></button>
          </div>
          <div className="row mt"><span className="small muted">Stärke</span><input type="range" min={0} max={10} value={p.intensity} onChange={(e) => setPain(p.id, { intensity: Number(e.target.value) })} style={{ padding: 0, minHeight: 30, background: 'none' }} /><b>{p.intensity}/10</b></div>
        </div>
      ))}
      <Button variant="tinted" icon={Plus} onClick={() => setC({ ...c, pains: [...c.pains, { id: uuid(), area: 'leiste', intensity: 3, note: '' }] })}>Beschwerde hinzufügen</Button>
      {maxPain >= 3 && <div className="mt"><Notice kind={maxPain >= 6 ? 'danger' : 'warn'}>{maxPain >= 6 ? 'Starke Schmerzen: Bitte heute nicht trainieren und ärztlich oder physiotherapeutisch abklären lassen.' : 'Bei Beschwerden ab 3/10 steigert die App keine Belastung und passt automatisch geplante Einheiten an.'}</Notice></div>}

      <div className="section-title row" style={{ gap: 6 }}><Watch size={14} />Morgenwerte aus Garmin Connect (optional)</div>
      <div className="card">
        <div className="small muted mb">Öffne die Garmin-Connect-App und übertrage die Werte. Leere Felder werden nicht geschätzt.</div>
        {MORNING.map((x) => (
          <Field key={x.type} label={`${x.label} (${x.unit})`}>
            <NumberInput decimals={0} value={vals[x.type]} onChange={(v) => setVals({ ...vals, [x.type]: v })} placeholder={x.hint} />
          </Field>
        ))}
        <Field label="Schlafdauer">
          <div className="field-row">
            <NumberInput decimals={0} value={sleepH} onChange={setSleepH} placeholder="Stunden" />
            <NumberInput decimals={0} value={sleepM} onChange={setSleepM} placeholder="Minuten" />
          </div>
        </Field>
        <Field label="Gewicht (kg, optional)"><NumberInput value={weight} onChange={setWeight} placeholder="–" /></Field>
      </div>

      <Field label="Notiz"><textarea value={c.note} onChange={(e) => setC({ ...c, note: e.target.value })} placeholder="optional" /></Field>
      <Button onClick={save}>Check-in speichern</Button>
    </Sheet>
  )
}
