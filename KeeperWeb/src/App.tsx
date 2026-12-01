import { useEffect } from 'react'
import { CalendarDays, Dumbbell, Home, Play, TrendingUp, User } from 'lucide-react'
import { useStore } from './app/store'
import { useNav, type Tab } from './app/nav'
import { activeSession } from './app/ops'
import { useTrainingActions } from './app/actions'
import { activeSeconds } from './core/session'
import { formatDuration } from './core/meta'
import { Onboarding } from './screens/Onboarding'
import { TodayScreen } from './screens/Today'
import { TrainingHub } from './screens/Training'
import { CalendarScreen } from './screens/Calendar'
import { ProgressScreen } from './screens/Progress'
import { ProfileScreen } from './screens/Profile'
import { useNow } from './ui/useNow'

const TABS: { id: Tab; label: string; icon: typeof Home; C: () => JSX.Element }[] = [
  { id: 'heute', label: 'Heute', icon: Home, C: TodayScreen },
  { id: 'training', label: 'Training', icon: Dumbbell, C: TrainingHub },
  { id: 'kalender', label: 'Kalender', icon: CalendarDays, C: CalendarScreen },
  { id: 'fortschritt', label: 'Fortschritt', icon: TrendingUp, C: ProgressScreen },
  { id: 'profil', label: 'Profil', icon: User, C: ProfileScreen },
]

/** Relative Leuchtdichte (WCAG) eines Hex-Werts. */
function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
function darken(hex: string, f: number): string {
  const h = hex.replace('#', '')
  return '#' + [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('')
}
/** Wie in der nativen App: im hellen Modus abdunkeln, bis der Kontrast reicht. */
export function accentForLight(hex: string): string {
  let c = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#7CFF4F'
  for (let i = 0; i < 20 && luminance(c) > 0.18; i++) c = darken(c, 0.88)
  return c
}

function useTheme() {
  const { data } = useStore()
  const { appearance, accentHex } = data.settings
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      const light = appearance === 'hell' || (appearance === 'system' && mq.matches)
      const root = document.documentElement
      root.dataset.theme = light ? 'light' : 'dark'
      const base = /^#[0-9a-f]{6}$/i.test(accentHex) ? accentHex : '#7CFF4F'
      const text = light ? accentForLight(base) : base
      const fill = light ? text : base
      root.style.setProperty('--accent', fill)
      root.style.setProperty('--accent-text', text)
      root.style.setProperty('--on-accent', luminance(fill) > 0.35 ? '#0b0b0b' : '#ffffff')
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f2f2f7' : '#000000')
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [appearance, accentHex])
}

function ActiveBar() {
  const { data, catalog } = useStore()
  const nav = useNav()
  const { openPlayer } = useTrainingActions()
  useNow(1000)
  const s = activeSession(data)
  if (!s || nav.overlays.some((o) => o.kind === 'full')) return null
  const t = s.templateID ? catalog.templates[s.templateID] : undefined
  return (
    <button className="active-bar" onClick={() => openPlayer(s.id)}>
      <Play size={18} fill="currentColor" />
      <span className="grow" style={{ textAlign: 'left' }}>{s.name || t?.name || 'Training'} läuft{s.pausedAt ? ' (pausiert)' : ''}</span>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatDuration(activeSeconds(s))}</span>
    </button>
  )
}

export default function App() {
  const { data, isDemo } = useStore()
  const nav = useNav()
  useTheme()
  const tab = TABS.find((t) => t.id === nav.tab)!
  const top = nav.stack.at(-1)

  if (!data.profile) return (
    <div className={isDemo ? "app demo" : "app"}>
      {isDemo && <div className="demo-banner">DEMO-MODUS – Beispieldaten</div>}
      <Onboarding />
    </div>
  )

  return (
    <div className={isDemo ? "app demo" : "app"}>
      {isDemo && <div className="demo-banner">DEMO-MODUS – Beispieldaten, nicht deine echten Werte</div>}
      <main key={nav.tab + ':' + nav.stack.length}>{top ? top.render() : <tab.C />}</main>
      <ActiveBar />
      <nav className="tabbar">
        <div className="tabbar-inner">
          {TABS.map((t) => (
            <button key={t.id} className={t.id === nav.tab ? 'on' : ''} onClick={() => nav.setTab(t.id)}>
              <t.icon size={24} strokeWidth={t.id === nav.tab ? 2.4 : 1.8} />{t.label}
            </button>
          ))}
        </div>
      </nav>
      {nav.overlays.map((o) => (
        <div key={o.key} className={o.kind === 'full' ? 'fullscreen' : ''}>{o.render(() => nav.close(o.key))}</div>
      ))}
    </div>
  )
}
