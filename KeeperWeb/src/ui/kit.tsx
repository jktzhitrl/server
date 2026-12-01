// Wiederverwendbare Oberflächen-Bausteine.
import { useEffect, useState, type ReactNode } from 'react'
import {
  Activity, AlertTriangle, ChevronLeft, ChevronRight, Circle, Dumbbell, Eye, Flame, Footprints, Heart, Home, Info, Leaf,
  Move, Shield, Star, Target, Trophy, Users, Zap, Calendar, type LucideIcon,
} from 'lucide-react'
import { useNav } from '../app/nav'
import { L } from '../core/meta'
import type { DataSource, EventKind } from '../core/types'
import { relativeAge } from '../core/date'

export const EVENT_ICON: Record<EventKind, LucideIcon> = {
  mannschaftstraining: Users, torhuetertraining: Shield, spiel: Trophy, krafttraining: Dumbbell, mobility: Move,
  regeneration: Leaf, termin: Calendar, sonstiges: Circle,
}
const TYPE_ICON: Record<string, LucideIcon> = {
  ganzkoerper: Dumbbell, oberkoerper: Dumbbell, unterkoerper: Dumbbell, push: Dumbbell, pull: Dumbbell, legs: Dumbbell,
  explosiv: Zap, plyometrie: Zap, torhueterAthletik: Shield, reaktion: Eye, koordination: Footprints, stabilisation: Target,
  core: Target, ausdauer: Heart, mobility: Move, stretching: Move, aktiveRegeneration: Leaf, warmup: Flame,
  spielAktivierung: Flame, cooldown: Leaf, zuhauseOhneGeraete: Home, eigene: Star,
}
const CATEGORY_ICON: Record<string, LucideIcon> = {
  kraft: Dumbbell, explosiv: Zap, plyometrie: Zap, torhueter: Shield, reaktion: Eye, koordination: Footprints, core: Target,
  stabilisation: Target, mobility: Move, dehnung: Move, ausdauer: Heart, aufwaermen: Flame,
}
export const typeIcon = (t: string): LucideIcon => TYPE_ICON[t] ?? Activity
export const categoryIcon = (c: string): LucideIcon => CATEGORY_ICON[c] ?? Activity

export function IconBox({ icon: I, size = 'md' }: { icon: LucideIcon; size?: 'sm' | 'md' | 'big' }) {
  return <div className={`icon-box ${size === 'md' ? '' : size}`}><I size={size === 'big' ? 32 : size === 'sm' ? 16 : 20} /></div>
}

/** Seitenkopf für Unterseiten (mit Zurück) */
export function PageHeader({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  const nav = useNav()
  return (
    <div className="page-header">
      <div className="side"><button className="back" onClick={onBack ?? nav.pop}><ChevronLeft size={24} />Zurück</button></div>
      <h2>{title}</h2>
      <div className="side right">{right}</div>
    </div>
  )
}

export function RootHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="page root-header">
      <div className="row between"><h1 className="large-title">{title}</h1>{right}</div>
    </div>
  )
}

export function Card({ title, icon: I, right, children, className = '' }: { title?: ReactNode; icon?: LucideIcon; right?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`card ${className}`}>
      {(title || right) && <div className="row between mb" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>{I && <I size={18} className="accent" />}{title}</h3>{right}</div>}
      {children}
    </div>
  )
}

export function Cell({ icon, title, subtitle, value, onClick, chevron = true, right }: {
  icon?: LucideIcon; title: ReactNode; subtitle?: ReactNode; value?: ReactNode; onClick?: () => void; chevron?: boolean; right?: ReactNode
}) {
  const content = (
    <>
      {icon && <IconBox icon={icon} size="sm" />}
      <div className="grow"><div className="ellipsis">{title}</div>{subtitle && <div className="small muted">{subtitle}</div>}</div>
      {value !== undefined && <div className="value small">{value}</div>}
      {right}
      {onClick && chevron && <ChevronRight size={18} className="chev" />}
    </>
  )
  return onClick ? <button className="cell" onClick={onClick}>{content}</button> : <div className="cell">{content}</div>
}

export function Button({ children, onClick, variant = 'primary', size, disabled, icon: I, type = 'button' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'tinted' | 'danger'; size?: 'small' | 'big';
  disabled?: boolean; icon?: LucideIcon; type?: 'button' | 'submit'
}) {
  return (
    <button type={type} className={`btn ${variant === 'primary' ? '' : variant} ${size ?? ''}`} onClick={onClick} disabled={disabled}>
      {I && <I size={size === 'small' ? 16 : 20} />}{children}
    </button>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="seg">{options.map(([v, l]) => <button key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
}

export function Chips<T extends string | number>({ value, options, onChange, multi, scroll }: {
  value: T | T[] | undefined; options: [T, string][]; onChange: (v: T) => void; multi?: boolean; scroll?: boolean
}) {
  const on = (v: T) => (multi ? (value as T[] | undefined)?.includes(v) : value === v)
  return <div className={`chips ${scroll ? 'scroll' : ''}`}>{options.map(([v, l]) => <button key={String(v)} className={`chip ${on(v) ? 'on' : ''}`} onClick={() => onChange(v)}>{l}</button>)}</div>
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="toggle"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span /></label>
}

export function ToggleCell({ title, subtitle, checked, onChange }: { title: string; subtitle?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <div className="cell"><div className="grow"><div>{title}</div>{subtitle && <div className="small muted">{subtitle}</div>}</div><Toggle checked={checked} onChange={onChange} /></div>
}

export function Stepper({ value, onChange, step = 1, min = -Infinity, max = Infinity, format }: {
  value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 100) / 100))
  return (
    <div className="stepper">
      <button onClick={() => onChange(clamp(value - step))} aria-label="weniger">−</button>
      <div className="val">{format ? format(value) : value}</div>
      <button onClick={() => onChange(clamp(value + step))} aria-label="mehr">+</button>
    </div>
  )
}

export function StepperCell({ title, ...p }: { title: string } & Parameters<typeof Stepper>[0]) {
  return <div className="cell"><div className="grow">{title}</div><Stepper {...p} /></div>
}

/** Große Eingabe mit +/- für Gewicht/Wiederholungen im Training */
export function BigStepper({ label, value, onChange, step, min = 0, decimals = 0, unit }: {
  label: string; value: number | undefined; onChange: (v: number) => void; step: number; min?: number; decimals?: number; unit?: string
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value).replace('.', ','))
  useEffect(() => { setText(value === undefined ? '' : String(value).replace('.', ',')) }, [value])
  const commit = (t: string) => {
    const v = parseFloat(t.replace(',', '.'))
    if (!isNaN(v)) onChange(Math.max(min, Math.round(v * 10 ** decimals) / 10 ** decimals))
  }
  return (
    <div className="big-stepper">
      <div className="lbl">{label}{unit ? ` (${unit})` : ''}</div>
      <div className="row">
        <button onClick={() => onChange(Math.max(min, Math.round(((value ?? 0) - step) * 100) / 100))}>−</button>
        <input inputMode="decimal" value={text} placeholder="–" onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)} />
        <button onClick={() => onChange(Math.round(((value ?? 0) + step) * 100) / 100)}>+</button>
      </div>
    </div>
  )
}

export function ScalePicker({ value, onChange, labels }: { value: number; onChange: (v: number) => void; labels?: [string, string] }) {
  return (
    <div>
      <div className="scale">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={n === value ? 'on' : ''} onClick={() => onChange(n)}>{n}</button>)}</div>
      {labels && <div className="row between xs muted" style={{ marginTop: 4 }}><span>{labels[0]}</span><span>{labels[1]}</span></div>}
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><div className="lbl">{label}</div>{children}</div>
}

export function NumberInput({ value, onChange, step = 1, placeholder, decimals = 1 }: {
  value: number | undefined; onChange: (v: number | undefined) => void; step?: number; placeholder?: string; decimals?: number
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value).replace('.', ','))
  useEffect(() => {
    const cur = parseFloat(text.replace(',', '.'))
    if (value !== cur && !(value === undefined && text === '')) setText(value === undefined ? '' : String(value).replace('.', ','))
  }, [value]) // eslint-disable-line
  return (
    <input inputMode="decimal" step={step} placeholder={placeholder} value={text}
      onChange={(e) => {
        setText(e.target.value)
        const v = parseFloat(e.target.value.replace(',', '.'))
        onChange(e.target.value.trim() === '' || isNaN(v) ? undefined : Math.round(v * 10 ** decimals) / 10 ** decimals)
      }} />
  )
}

export function SourceBadge({ source, date }: { source: DataSource; date?: string }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className={`badge ${source === 'demo' ? 'demo' : ''}`}>{source === 'demo' ? 'DEMO' : source === 'manuell' ? 'Manuell' : L.source[source]}</span>
      {date && <span className="xs muted">{relativeAge(date)}</span>}
    </span>
  )
}

export function MetricTile({ icon: I, label, value, unit, source, date }: {
  icon: LucideIcon; label: string; value?: string; unit?: string; source?: DataSource; date?: string
}) {
  return (
    <div className="tile">
      <div className="t-label"><I size={15} className="accent" />{label}</div>
      {value !== undefined ? <div className="t-value">{value}{unit && <small>{unit}</small>}</div> : <div className="t-na">nicht verfügbar</div>}
      {source && <SourceBadge source={source} date={date} />}
    </div>
  )
}

export function Ring({ value, color, label, sub }: { value?: number; color: string; label: string; sub?: string }) {
  const r = 44, c = 2 * Math.PI * r
  const pct = value === undefined ? 0 : Math.max(0, Math.min(100, value)) / 100
  return (
    <div className="ring-wrap">
      <svg viewBox="0 0 104 104" width="104" height="104">
        <circle cx="52" cy="52" r={r} fill="none" stroke="var(--card-2)" strokeWidth="10" />
        <circle cx="52" cy="52" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 52 52)" />
      </svg>
      <div className="ring-text"><div><b>{label}</b>{sub && <span className="xs muted">{sub}</span>}</div></div>
    </div>
  )
}

export function ProgressBar({ value, max }: { value: number; max: number }) {
  return <div className="progress"><div style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>
}

export function Notice({ kind = 'warn', children }: { kind?: 'warn' | 'info' | 'danger'; children: ReactNode }) {
  return <div className={`notice ${kind}`}>{kind === 'info' ? <Info size={18} className="accent" /> : <AlertTriangle size={18} color={kind === 'danger' ? 'var(--red)' : 'var(--orange)'} />}<div className="small">{children}</div></div>
}

export function Sheet({ title, onClose, children, action }: { title: string; onClose: () => void; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <button className="link-btn" onClick={onClose}>Schließen</button>
          <h3>{title}</h3>
          <div style={{ minWidth: 70, textAlign: 'right' }}>{action}</div>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}

export const readinessColor = (level: string) =>
  level === 'gruen' ? 'var(--green)' : level === 'gelb' ? 'var(--yellow)' : level === 'rot' ? 'var(--red)' : 'var(--text-3)'

export function confirmAction(text: string): boolean {
  return window.confirm(text)
}

export function download(name: string, content: BlobPart, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
