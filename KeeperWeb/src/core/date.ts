// Datumshilfen. Woche beginnt am Montag, deutsche Formate, lokale Zeitzone.
import type { ISODate, TimeOfDay, Weekday } from './types'

export const DAY = 86400000

export const iso = (d: Date): ISODate => d.toISOString()
export const parse = (s: ISODate): Date => new Date(s)

export function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}
/** Ganze Kalendertage von a nach b (b − a). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY)
}
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d)
  const idx = (x.getDay() + 6) % 7 // Montag = 0
  return addDays(x, -idx)
}
export function weekdayOf(d: Date): Weekday {
  return (d.getDay() + 1) as Weekday // JS: 0 = Sonntag → 1
}
export function atTime(day: Date, t: TimeOfDay): Date {
  const x = new Date(day)
  x.setHours(t.hour, t.minute, 0, 0)
  return x
}
export const timeString = (t: TimeOfDay) => `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`
export function parseTime(s: string): TimeOfDay {
  const [h, m] = s.split(':').map(Number)
  return { hour: Math.max(0, Math.min(23, h || 0)), minute: Math.max(0, Math.min(59, m || 0)) }
}

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  2: 'Montag', 3: 'Dienstag', 4: 'Mittwoch', 5: 'Donnerstag', 6: 'Freitag', 7: 'Samstag', 1: 'Sonntag',
}
export const WEEKDAYS_MONDAY_FIRST: Weekday[] = [2, 3, 4, 5, 6, 7, 1]
export const weekdayShort = (w: Weekday) => WEEKDAY_LABEL[w].slice(0, 2)

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('de-DE', o)
const fTime = fmt({ hour: '2-digit', minute: '2-digit' })
const fDayLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' })
const fDayShort = fmt({ weekday: 'short', day: 'numeric', month: 'short' })
const fDate = fmt({ day: '2-digit', month: '2-digit', year: 'numeric' })
const fDM = fmt({ day: 'numeric', month: 'short' })
const fMonth = fmt({ month: 'long', year: 'numeric' })
const fPlan = fmt({ weekday: 'long', day: 'numeric', month: 'short' })

export const formatTime = (d: Date | ISODate) => fTime.format(new Date(d))
export const formatDayLong = (d: Date | ISODate) => fDayLong.format(new Date(d))
export const formatDayShort = (d: Date | ISODate) => fDayShort.format(new Date(d))
export const formatDate = (d: Date | ISODate) => fDate.format(new Date(d))
export const formatDM = (d: Date | ISODate) => fDM.format(new Date(d))
export const formatMonth = (d: Date | ISODate) => fMonth.format(new Date(d))
export const formatPlanDay = (d: Date | ISODate) => fPlan.format(new Date(d))

export function relativeAge(d: Date | ISODate, now = new Date()): string {
  const mins = Math.round((now.getTime() - new Date(d).getTime()) / 60000)
  if (mins < 1) return 'gerade eben'
  if (mins < 60) return `vor ${mins} min`
  const h = Math.round(mins / 60)
  if (h < 24) return `vor ${h} ${h === 1 ? 'Stunde' : 'Stunden'}`
  const days = Math.round(h / 24)
  return `vor ${days} ${days === 1 ? 'Tag' : 'Tagen'}`
}

/** Datum für <input type="date"> (lokal). */
export function toDateInput(d: Date | ISODate): string {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
export function toDateTimeInput(d: Date | ISODate): string {
  const x = new Date(d)
  return `${toDateInput(x)}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`
}
export function fromDateInput(s: string, base?: Date): Date {
  const [y, m, dd] = s.split('-').map(Number)
  const x = base ? new Date(base) : new Date()
  x.setFullYear(y, (m || 1) - 1, dd || 1)
  if (!base) x.setHours(12, 0, 0, 0)
  return x
}

export const uuid = (): string =>
  (globalThis.crypto && 'randomUUID' in globalThis.crypto)
    ? globalThis.crypto.randomUUID().toUpperCase()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      }).toUpperCase()
