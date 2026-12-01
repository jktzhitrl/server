// Abschnitte des Sportlerprofils – im Onboarding und im Profil wiederverwendet. Alle Angaben bleiben änderbar.
import { Plus, Trash2 } from 'lucide-react'
import { L, keys, seasonExplanation } from '../core/meta'
import { WEEKDAYS_MONDAY_FIRST, WEEKDAY_LABEL, parseTime, timeString, uuid, weekdayShort } from '../core/date'
import type { AthleteProfile, EventKind, RecurringSession, Weekday } from '../core/types'
import { Button, Chips, Field, NumberInput, ScalePicker, Segmented, StepperCell, Toggle } from '../ui/kit'

type P = { p: AthleteProfile; set: (p: AthleteProfile) => void }

export function WeekdayPicker({ value, onChange }: { value: Weekday[]; onChange: (v: Weekday[]) => void }) {
  return <Chips multi value={value} options={WEEKDAYS_MONDAY_FIRST.map((w) => [w, weekdayShort(w)])}
    onChange={(w) => onChange(value.includes(w) ? value.filter((x) => x !== w) : [...value, w])} />
}

export function BodySection({ p, set }: P) {
  return (
    <div>
      <Field label="Vorname (optional, nur für die Begrüßung)"><input value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} placeholder="z. B. Max" /></Field>
      <div className="field-row">
        <Field label="Alter"><NumberInput decimals={0} value={p.age} onChange={(v) => set({ ...p, age: v ?? p.age })} /></Field>
        <Field label="Größe (cm)"><NumberInput decimals={0} value={p.heightCm} onChange={(v) => set({ ...p, heightCm: v ?? p.heightCm })} /></Field>
        <Field label="Gewicht (kg)"><NumberInput value={p.weightKg} onChange={(v) => set({ ...p, weightKg: v ?? p.weightKg })} /></Field>
      </div>
      <Field label="Gewichtsziel">
        <Segmented value={p.weightGoal} options={keys<AthleteProfile['weightGoal']>(L.weightGoal).map((k) => [k, k === 'halten' ? 'Halten' : k === 'aufbauen' ? 'Aufbauen' : 'Reduzieren'])}
          onChange={(v) => set({ ...p, weightGoal: v })} />
      </Field>
      <Field label="Zielgewicht (kg, optional)"><NumberInput value={p.targetWeightKg} onChange={(v) => set({ ...p, targetWeightKg: v })} placeholder="–" /></Field>
    </div>
  )
}

export function SportSection({ p, set }: P) {
  return (
    <div>
      <Field label="Trainingsstand">
        <select value={p.trainingLevel} onChange={(e) => set({ ...p, trainingLevel: e.target.value as AthleteProfile['trainingLevel'] })}>
          {Object.entries(L.trainingLevel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="Spielklasse / Liga"><input value={p.league} onChange={(e) => set({ ...p, league: e.target.value })} placeholder="z. B. Landesliga" /></Field>
      <Field label="Saisonphase">
        <select value={p.seasonPhase} onChange={(e) => set({ ...p, seasonPhase: e.target.value as AthleteProfile['seasonPhase'] })}>
          {Object.entries(L.seasonPhase).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div className="small muted mt">{seasonExplanation(p.seasonPhase)}</div>
      </Field>
    </div>
  )
}

export function GoalsSection({ p, set }: P) {
  const toggle = (g: string) => set({ ...p, goals: p.goals.includes(g) ? p.goals.filter((x) => x !== g) : [...p.goals, g] })
  return (
    <div>
      <div className="small muted mb">Tippe in der Reihenfolge deiner Priorität. Die ersten Ziele werden bei Empfehlungen stärker gewichtet.</div>
      <div className="chips">
        {Object.entries(L.goal).map(([k, v]) => {
          const idx = p.goals.indexOf(k)
          return <button key={k} className={`chip ${idx >= 0 ? 'on' : ''}`} onClick={() => toggle(k)}>{idx >= 0 ? `${idx + 1}. ` : ''}{v}</button>
        })}
      </div>
      <Field label="Eigene Ziele (optional)"><textarea value={p.personalGoalsText} onChange={(e) => set({ ...p, personalGoalsText: e.target.value })} placeholder="z. B. Sprungkraft +5 cm bis zur Saison" /></Field>
    </div>
  )
}

export function ScheduleSection({ p, set }: P) {
  const upd = (id: string, ch: Partial<RecurringSession>) => set({ ...p, recurringSessions: p.recurringSessions.map((r) => (r.id === id ? { ...r, ...ch } : r)) })
  return (
    <div>
      <div className="section-title" style={{ marginTop: 0 }}>Feste Trainings (wöchentlich)</div>
      {p.recurringSessions.map((r) => (
        <div className="card" key={r.id} style={{ background: 'var(--card-2)' }}>
          <div className="field-row">
            <Field label="Art">
              <select value={r.kind} onChange={(e) => upd(r.id, { kind: e.target.value as EventKind, title: L.eventKind[e.target.value as EventKind] })}>
                {(['mannschaftstraining', 'torhuetertraining', 'krafttraining', 'sonstiges'] as EventKind[]).map((k) => <option key={k} value={k}>{L.eventKind[k]}</option>)}
              </select>
            </Field>
            <Field label="Tag">
              <select value={r.weekday} onChange={(e) => upd(r.id, { weekday: Number(e.target.value) as Weekday })}>
                {WEEKDAYS_MONDAY_FIRST.map((w) => <option key={w} value={w}>{WEEKDAY_LABEL[w]}</option>)}
              </select>
            </Field>
          </div>
          <div className="field-row">
            <Field label="Beginn"><input type="time" value={timeString(r.start)} onChange={(e) => upd(r.id, { start: parseTime(e.target.value) })} /></Field>
            <Field label="Dauer (min)"><NumberInput decimals={0} value={r.durationMinutes} onChange={(v) => upd(r.id, { durationMinutes: v ?? 90 })} /></Field>
          </div>
          <div className="row between">
            <select value={r.intensity} style={{ width: 'auto' }} onChange={(e) => upd(r.id, { intensity: e.target.value as RecurringSession['intensity'] })}>
              {Object.entries(L.intensity).map(([k, v]) => <option key={k} value={k}>Intensität: {v}</option>)}
            </select>
            <button className="link-btn" style={{ color: 'var(--red)' }} onClick={() => set({ ...p, recurringSessions: p.recurringSessions.filter((x) => x.id !== r.id) })}><Trash2 size={18} /></button>
          </div>
        </div>
      ))}
      <Button variant="tinted" icon={Plus} onClick={() => set({ ...p, recurringSessions: [...p.recurringSessions, { id: uuid(), kind: 'mannschaftstraining', title: 'Mannschaftstraining', weekday: 3, start: { hour: 19, minute: 0 }, durationMinutes: 90, intensity: 'hoch' }] })}>Training hinzufügen</Button>
      <div className="section-title">Spieltage</div>
      <WeekdayPicker value={p.gameDays} onChange={(v) => set({ ...p, gameDays: v })} />
      <Field label="Übliche Anwurfzeit"><input type="time" value={timeString(p.defaultGameTime)} onChange={(e) => set({ ...p, defaultGameTime: parseTime(e.target.value) })} /></Field>
      <div className="small muted">Einzelne Spiele (z. B. andere Uhrzeit oder spielfrei) kannst du im Kalender anpassen.</div>
    </div>
  )
}

export function EquipmentSection({ p, set }: P) {
  return (
    <div>
      <div className="list">
        <StepperCell title="Minuten pro Einheit" value={p.availableMinutesPerSession} step={5} min={10} max={180} onChange={(v) => set({ ...p, availableMinutesPerSession: v })} />
        <StepperCell title="Zusätzliche Einheiten / Woche" value={p.maxExtraSessionsPerWeek} min={0} max={7} onChange={(v) => set({ ...p, maxExtraSessionsPerWeek: v })} />
        <div className="cell"><div className="grow">Zugang zu Fitnessstudio</div><Toggle checked={p.gymAccess} onChange={(v) => set({ ...p, gymAccess: v })} /></div>
        <div className="cell"><div className="grow">Zugang zur Sporthalle</div><Toggle checked={p.hallAccess} onChange={(v) => set({ ...p, hallAccess: v })} /></div>
      </div>
      <Field label="Bevorzugte Trainingstage"><WeekdayPicker value={p.preferredTrainingDays} onChange={(v) => set({ ...p, preferredTrainingDays: v })} /></Field>
      <Field label="Bevorzugte Uhrzeit"><input type="time" value={timeString(p.preferredTrainingTime)} onChange={(e) => set({ ...p, preferredTrainingTime: parseTime(e.target.value) })} /></Field>
      <Field label="Geräte zu Hause">
        <Chips multi value={p.equipment} options={Object.entries(L.equipment).filter(([k]) => k !== 'keine')}
          onChange={(k) => set({ ...p, equipment: p.equipment.includes(k) ? p.equipment.filter((x) => x !== k) : [...p.equipment, k] })} />
      </Field>
      <div className="small muted">Studio- und Hallengeräte werden automatisch ergänzt, wenn du dort Zugang hast.</div>
    </div>
  )
}

export function MobilitySection({ p, set }: P) {
  return (
    <div>
      <Field label="Beweglichkeit (Selbsteinschätzung)"><ScalePicker value={p.mobilityLevel} onChange={(v) => set({ ...p, mobilityLevel: v })} labels={['sehr steif', 'sehr beweglich']} /></Field>
      <Field label="Einschränkungen / frühere Verletzungen (eine pro Zeile)">
        <textarea value={p.limitations.join('\n')} onChange={(e) => set({ ...p, limitations: e.target.value.split('\n').filter((x, i, a) => x.trim() || i === a.length - 1) })} placeholder="z. B. Leistenzerrung 2025, linkes Sprunggelenk" />
      </Field>
      <div className="small muted">Die App stellt keine Diagnosen. Bei aktuellen Beschwerden hilft der tägliche Check-in: Dann wird nicht gesteigert.</div>
    </div>
  )
}

export function WatchSection({ p, set }: P) {
  return (
    <div>
      <Field label="Garmin-Uhr (Modell)"><input value={p.garminModel} onChange={(e) => set({ ...p, garminModel: e.target.value })} placeholder="z. B. Forerunner 265" /></Field>
      <Field label="Ernährung">
        <select value={p.nutritionMode} onChange={(e) => set({ ...p, nutritionMode: e.target.value as AthleteProfile['nutritionMode'] })}>
          {Object.entries(L.nutritionMode).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
    </div>
  )
}

export const PROFILE_SECTIONS: { key: string; title: string; C: (p: P) => JSX.Element }[] = [
  { key: 'body', title: 'Körper & Gewichtsziel', C: BodySection },
  { key: 'sport', title: 'Trainingsstand & Saisonphase', C: SportSection },
  { key: 'goals', title: 'Ziele & Prioritäten', C: GoalsSection },
  { key: 'schedule', title: 'Trainings & Spieltage', C: ScheduleSection },
  { key: 'equipment', title: 'Zeit, Orte & Geräte', C: EquipmentSection },
  { key: 'mobility', title: 'Beweglichkeit & Einschränkungen', C: MobilitySection },
  { key: 'watch', title: 'Uhr & Ernährung', C: WatchSection },
]
