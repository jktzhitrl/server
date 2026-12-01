// Einfache Navigation: je Tab ein Stapel von Seiten, dazu Overlays (Sheets, Vollbild-Player).
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

export type Tab = 'heute' | 'training' | 'kalender' | 'fortschritt' | 'profil'
export interface Page { key: string; title: string; render: () => ReactNode }
export interface Overlay { key: string; kind: 'sheet' | 'full'; render: (close: () => void) => ReactNode }

interface NavValue {
  tab: Tab
  setTab: (t: Tab) => void
  stack: Page[]
  push: (p: Page) => void
  pop: () => void
  popToRoot: () => void
  overlays: Overlay[]
  open: (o: Overlay) => void
  close: (key?: string) => void
}

const Ctx = createContext<NavValue | null>(null)
const TABS: Tab[] = ['heute', 'training', 'kalender', 'fortschritt', 'profil']

export function NavProvider({ children }: { children: ReactNode }) {
  const initial = (new URLSearchParams(location.search).get('tab') as Tab) || 'heute'
  const [tab, setTabState] = useState<Tab>(TABS.includes(initial) ? initial : 'heute')
  const [stacks, setStacks] = useState<Record<Tab, Page[]>>({ heute: [], training: [], kalender: [], fortschritt: [], profil: [] })
  const [overlays, setOverlays] = useState<Overlay[]>([])

  const setTab = useCallback((t: Tab) => {
    setTabState((cur) => {
      if (cur === t) setStacks((s) => ({ ...s, [t]: [] })) // erneutes Tippen → zurück zur Übersicht
      return t
    })
    window.scrollTo(0, 0)
  }, [])
  const push = useCallback((p: Page) => { setStacks((s) => ({ ...s, [tab]: [...s[tab], p] })); window.scrollTo(0, 0) }, [tab])
  const pop = useCallback(() => setStacks((s) => ({ ...s, [tab]: s[tab].slice(0, -1) })), [tab])
  const popToRoot = useCallback(() => setStacks((s) => ({ ...s, [tab]: [] })), [tab])
  const open = useCallback((o: Overlay) => setOverlays((l) => [...l.filter((x) => x.key !== o.key), o]), [])
  const close = useCallback((key?: string) => setOverlays((l) => (key ? l.filter((x) => x.key !== key) : l.slice(0, -1))), [])

  return <Ctx.Provider value={{ tab, setTab, stack: stacks[tab], push, pop, popToRoot, overlays, open, close }}>{children}</Ctx.Provider>
}

export function useNav(): NavValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('NavProvider fehlt')
  return v
}
