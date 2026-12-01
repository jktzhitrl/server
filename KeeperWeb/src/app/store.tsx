// App-Zustand: lädt/speichert lokal (IndexedDB), getrennte Speicher für echte Daten und Demo-Modus.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { del, get, keys, set } from 'idb-keyval'
import { buildCatalog, type Catalog } from '../core/library'
import { generateDemo } from '../core/demo'
import { emptyData, normalizeData } from '../core/store-data'
import type { AppData } from '../core/types'
import { planCurrentAndNextWeek, readinessFor } from './ops'
import type { ReadinessResult } from '../core/readiness'

const REAL_KEY = 'keeper-data'
const DEMO_KEY = 'keeper-demo'
export const AI_KEY = 'keeper-ai-key'

interface StoreValue {
  data: AppData
  catalog: Catalog
  readiness: ReadinessResult
  isDemo: boolean
  /** Ändert den Zustand (reine Funktion) und speichert automatisch. */
  update: (fn: (d: AppData, c: Catalog) => AppData) => void
  setDemoMode: (on: boolean) => Promise<void>
  replaceAll: (d: AppData) => Promise<void>
  deleteEverything: () => Promise<void>
  persistOK: boolean | null
}

const Ctx = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null)
  const [persistOK, setPersistOK] = useState<boolean | null>(null)
  const dataRef = useRef<AppData | null>(null)
  const saveTimer = useRef<number>()

  useEffect(() => {
    ;(async () => {
      let d: AppData
      try {
        const demo = await get(DEMO_KEY)
        const real = await get(REAL_KEY)
        d = normalizeData((demo ?? real ?? emptyData()) as AppData)
      } catch { d = emptyData() }
      // Startparameter ?demo=1 für Vorschau/Screenshots
      const params = new URLSearchParams(location.search)
      if (params.get('demo') === '1' && !d.settings.demoMode) {
        const demo = generateDemo()
        demo.settings.appearance = d.settings.appearance
        d = planCurrentAndNextWeek(demo, buildCatalog(demo))
      } else if (d.profile) {
        d = planCurrentAndNextWeek(d, buildCatalog(d)) // laufende Woche aktuell halten
      }
      dataRef.current = d
      setData(d)
      try { setPersistOK(await navigator.storage?.persist?.() ?? null) } catch { setPersistOK(null) }
    })()
  }, [])

  const persist = useCallback((d: AppData) => {
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      set(d.settings.demoMode ? DEMO_KEY : REAL_KEY, d).catch((e) => console.error('Speichern fehlgeschlagen', e))
    }, 250)
  }, [])

  const catalog = useMemo(() => (data ? buildCatalog(data) : buildCatalog(emptyData())), [data?.customExercises, data?.customTemplates,
    data?.hiddenTemplateIDs, data?.favoriteTemplateIDs, data?.customRoutines, data?.favoriteRoutineIDs]) // eslint-disable-line

  const update = useCallback((fn: (d: AppData, c: Catalog) => AppData) => {
    const cur = dataRef.current
    if (!cur) return
    const next = fn(cur, buildCatalog(cur))
    if (next === cur) return
    dataRef.current = next
    setData(next)
    persist(next)
  }, [persist])

  const setDemoMode = useCallback(async (on: boolean) => {
    const cur = dataRef.current
    if (!cur) return
    let next: AppData
    if (on) {
      await set(REAL_KEY, cur)
      const demo = generateDemo()
      demo.settings.appearance = cur.settings.appearance
      demo.settings.accentHex = cur.settings.accentHex
      next = planCurrentAndNextWeek(demo, buildCatalog(demo))
      await set(DEMO_KEY, next)
    } else {
      await del(DEMO_KEY)
      next = normalizeData(((await get(REAL_KEY)) ?? emptyData()) as AppData)
      next.settings.demoMode = false
    }
    dataRef.current = next
    setData(next)
  }, [])

  const replaceAll = useCallback(async (d: AppData) => {
    const next = { ...d, settings: { ...d.settings, demoMode: false } }
    await del(DEMO_KEY)
    await set(REAL_KEY, next)
    dataRef.current = next
    setData(next)
  }, [])

  const deleteEverything = useCallback(async () => {
    for (const k of await keys()) await del(k)
    try { localStorage.clear() } catch { /* ignorieren */ }
    const next = emptyData()
    dataRef.current = next
    setData(next)
  }, [])

  const readiness = useMemo(() => (data ? readinessFor(data) : readinessFor(emptyData())), [data?.metrics, data?.checkIns, data?.sessions]) // eslint-disable-line

  if (!data) return <div className="splash"><div className="splash-logo">Keeper</div></div>
  return (
    <Ctx.Provider value={{ data, catalog, readiness, isDemo: data.settings.demoMode, update, setDemoMode, replaceAll, deleteEverything, persistOK }}>
      {children}
    </Ctx.Provider>
  )
}

export function useStore(): StoreValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('StoreProvider fehlt')
  return v
}

// Medien (Fotos/Videos) lokal als Blob
export const saveMedia = (id: string, blob: Blob) => set('media:' + id, blob)
export const loadMedia = (id: string) => get<Blob>('media:' + id)
export const deleteMedia = (id: string) => del('media:' + id)
export const getAIKey = async () => ((await get<string>(AI_KEY)) ?? '')
export const setAIKey = (k: string) => (k ? set(AI_KEY, k) : del(AI_KEY))
