import { useEffect, useRef, useState } from 'react'
import { Camera, Plus, Trash2, Zap } from 'lucide-react'
import { deleteMedia, loadMedia, saveMedia, useStore } from '../app/store'
import { useNav } from '../app/nav'
import { addMetric } from '../app/ops'
import { testImprovement, weightSeries } from '../core/analytics'
import { L, fixed, num, testCategory, testProtocol, testUnit } from '../core/meta'
import { formatDate, fromDateInput, iso, toDateInput, uuid } from '../core/date'
import type { BodyMeasurement, GameRecord, PerformanceTestType } from '../core/types'
import { LineChart } from '../ui/charts'
import { Button, Card, Cell, Field, NumberInput, PageHeader, Sheet, Toggle, confirmAction } from '../ui/kit'
import { AddWeightSheet } from './Today'

export function BodyScreen() {
  const { data, update } = useStore()
  const nav = useNav()
  const weights = weightSeries(data.metrics).slice().reverse()
  const fat = data.metrics.filter((m) => m.type === 'koerperfett').sort((a, b) => b.date.localeCompare(a.date))
  const [fatVal, setFatVal] = useState<number | undefined>()
  const onPhoto = async (f?: File) => {
    if (!f) return
    const id = 'photo-' + uuid()
    await saveMedia(id, f)
    update((d) => ({ ...d, photos: [...d.photos, { id: uuid(), date: iso(new Date()), fileName: id, note: '' }] }))
  }
  return (
    <div>
      <PageHeader title="Körper" />
      <div className="page">
        <Card title="Gewicht" right={<button className="btn small" onClick={() => nav.open({ key: 'w', kind: 'sheet', render: (c) => <AddWeightSheet onClose={c} onSave={(v) => update((d) => addMetric(d, 'gewicht', v))} /> })}><Plus size={16} /></button>}>
          {weights.slice(0, 8).map((w) => <div key={w.date.toISOString()} className="row between small"><span className="muted">{formatDate(w.date)}</span><span>{fixed(w.value)} kg{w.avg7 ? <span className="muted"> · Ø7 {fixed(w.avg7)}</span> : ''}</span></div>)}
          {!weights.length && <div className="small muted">Noch keine Einträge.</div>}
        </Card>
        <Card title="Körperfett (%)">
          <div className="row"><NumberInput value={fatVal} onChange={setFatVal} placeholder="z. B. 14,5" /><button className="btn small" disabled={!fatVal} onClick={() => { update((d) => addMetric(d, 'koerperfett', fatVal!)); setFatVal(undefined) }}>Sichern</button></div>
          {fat.slice(0, 5).map((m) => <div key={m.id} className="row between small mt"><span className="muted">{formatDate(m.date)}</span><span>{fixed(m.value)} %</span></div>)}
          <div className="xs muted mt">Messungen mit Waagen sind ungenau – achte auf den Trend, nicht auf Einzelwerte.</div>
        </Card>
        <Card title="Umfänge (cm)" right={<button className="btn small" onClick={() => nav.open({ key: 'm', kind: 'sheet', render: (c) => <MeasurementSheet onClose={c} /> })}><Plus size={16} /></button>}>
          {[...data.measurements].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((m) => (
            <div key={m.id} className="row between small"><span className="muted">{formatDate(m.date)}</span>
              <span>{([['Taille', m.waistCm], ['Hüfte', m.hipCm], ['Brust', m.chestCm], ['Arm', m.armCm], ['Oberschenkel', m.thighCm], ['Wade', m.calfCm]] as [string, number | undefined][]).filter(([, v]) => v).map(([l, v]) => `${l} ${num(v!)}`).join(' · ')}</span></div>
          ))}
          {!data.measurements.length && <div className="small muted">Noch keine Messungen.</div>}
        </Card>
        <Card title="Fortschrittsfotos">
          <div className="photo-grid">{[...data.photos].sort((a, b) => b.date.localeCompare(a.date)).map((p) => <Photo key={p.id} id={p.fileName} date={p.date} onDelete={async () => { if (confirmAction('Foto löschen?')) { await deleteMedia(p.fileName); update((d) => ({ ...d, photos: d.photos.filter((x) => x.id !== p.id) })) } }} />)}</div>
          <label className="btn small secondary mt" style={{ width: '100%' }}><Camera size={16} />Foto hinzufügen<input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => onPhoto(e.target.files?.[0])} /></label>
          <div className="xs muted mt">Fotos bleiben nur auf diesem Gerät gespeichert und sind nicht im JSON-Export enthalten.</div>
        </Card>
      </div>
    </div>
  )
}

function Photo({ id, date, onDelete }: { id: string; date: string; onDelete: () => void }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => { let u: string | undefined; loadMedia(id).then((b) => { if (b) { u = URL.createObjectURL(b); setUrl(u) } }); return () => { if (u) URL.revokeObjectURL(u) } }, [id])
  return <div style={{ position: 'relative' }} onClick={onDelete}>{url && <img src={url} alt="" />}<div className="xs muted center">{formatDate(date)}</div></div>
}

function MeasurementSheet({ onClose }: { onClose: () => void }) {
  const { update } = useStore()
  const [m, setM] = useState<BodyMeasurement>({ id: uuid(), date: iso(new Date()), note: '' })
  const f = (k: keyof BodyMeasurement, l: string) => <Field label={l}><NumberInput value={m[k] as number | undefined} onChange={(v) => setM({ ...m, [k]: v })} /></Field>
  return (
    <Sheet title="Umfänge" onClose={onClose}>
      <div className="grid2">{f('waistCm', 'Taille')}{f('hipCm', 'Hüfte')}{f('chestCm', 'Brust')}{f('armCm', 'Oberarm')}{f('thighCm', 'Oberschenkel')}{f('calfCm', 'Wade')}</div>
      <Button onClick={() => { update((d) => ({ ...d, measurements: [...d.measurements, m] })); onClose() }}>Speichern</Button>
    </Sheet>
  )
}

export function TestsScreen() {
  const { data } = useStore()
  const nav = useNav()
  const types = Object.keys(L.test) as PerformanceTestType[]
  const cats = [...new Set(types.map(testCategory))]
  return (
    <div>
      <PageHeader title="Leistungstests" />
      <div className="page">
        <div className="small muted mb">Teste alle 4–8 Wochen unter gleichen Bedingungen (ausgeruht, nach dem Aufwärmen), um Fortschritte objektiv zu sehen.</div>
        {cats.map((c) => (
          <div key={c}>
            <div className="section-title">{c}</div>
            <div className="list">{types.filter((t) => testCategory(t) === c).map((t) => {
              const res = data.tests.filter((r) => r.type === t).sort((a, b) => a.date.localeCompare(b.date))
              const imp = testImprovement(res)
              return <Cell key={t} title={L.test[t]} onClick={() => nav.push({ key: 'test' + t, title: L.test[t], render: () => <TestDetail type={t} /> })}
                subtitle={res.length ? `Letzter Wert: ${num(res.at(-1)!.value, 2)} ${testUnit(t)}` : 'Noch nicht getestet'}
                value={imp !== undefined ? <span style={{ color: imp >= 0 ? 'var(--green)' : 'var(--orange)' }}>{imp >= 0 ? '+' : '−'}{Math.abs(Math.round(imp))} %</span> : undefined} />
            })}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

function TestDetail({ type }: { type: PerformanceTestType }) {
  const { data, update } = useStore()
  const nav = useNav()
  const [v, setV] = useState<number | undefined>()
  const [date, setDate] = useState(toDateInput(new Date()))
  const res = data.tests.filter((r) => r.type === type).sort((a, b) => a.date.localeCompare(b.date))
  const add = (value: number) => update((d) => ({ ...d, tests: [...d.tests, { id: uuid(), type, date: iso(fromDateInput(date)), value, note: '', isDemo: d.settings.demoMode }] }))
  return (
    <div>
      <PageHeader title={L.test[type]} />
      <div className="page">
        <Card title="Durchführung"><div className="small">{testProtocol(type)}</div></Card>
        {type === 'reaktionApp' && <Button icon={Zap} onClick={() => nav.open({ key: 'react', kind: 'full', render: (c) => <ReactionTest onClose={c} onDone={(ms) => { add(ms); c() }} /> })}>Reaktionstest starten</Button>}
        <div className="card mt">
          <div className="field-row">
            <Field label={`Wert (${testUnit(type)})`}><NumberInput decimals={2} value={v} onChange={setV} /></Field>
            <Field label="Datum"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <Button disabled={v === undefined} onClick={() => { add(v!); setV(undefined) }}>Ergebnis speichern</Button>
        </div>
        {res.length >= 2 && <Card><LineChart digits={2} series={[{ name: L.test[type], color: 'var(--accent-text)', points: res.map((r) => ({ x: new Date(r.date), y: r.value })), dots: true }]} unit={testUnit(type)} /></Card>}
        <div className="list">{[...res].reverse().map((r) => (
          <div className="cell" key={r.id}><div className="grow">{num(r.value, 2)} {testUnit(type)}{r.isDemo && <span className="badge demo" style={{ marginLeft: 6 }}>DEMO</span>}</div><span className="small muted">{formatDate(r.date)}</span>
            <button className="link-btn" style={{ color: 'var(--red)' }} onClick={() => update((d) => ({ ...d, tests: d.tests.filter((x) => x.id !== r.id) }))}><Trash2 size={16} /></button></div>
        ))}</div>
      </div>
    </div>
  )
}

function ReactionTest({ onClose, onDone }: { onClose: () => void; onDone: (ms: number) => void }) {
  const [state, setState] = useState<'idle' | 'wait' | 'go' | 'early'>('idle')
  const [times, setTimes] = useState<number[]>([])
  const goAt = useRef(0), timer = useRef<number>()
  const start = () => { setState('wait'); timer.current = window.setTimeout(() => { goAt.current = performance.now(); setState('go') }, 1200 + Math.random() * 2800) }
  const tap = () => {
    if (state === 'idle' || state === 'early') return start()
    if (state === 'wait') { clearTimeout(timer.current); setState('early'); return }
    const ms = Math.round(performance.now() - goAt.current)
    const next = [...times, ms]
    setTimes(next)
    setState('idle')
    if (next.length >= 5) onDone(Math.round(next.reduce((a, b) => a + b, 0) / next.length))
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const bg = state === 'go' ? 'var(--green)' : state === 'wait' ? 'var(--red)' : state === 'early' ? 'var(--orange)' : 'var(--card)'
  return (
    <div className="page" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 16px)' }}>
      <div className="row between mb"><b>Reaktionstest ({times.length}/5)</b><button className="link-btn" onClick={onClose}>Abbrechen</button></div>
      <button className="react-pad" style={{ background: bg, color: state === 'idle' ? 'var(--text)' : '#111' }} onPointerDown={tap}>
        {state === 'idle' ? (times.length ? `${times.at(-1)} ms – tippen für den nächsten Versuch` : 'Tippen zum Starten') : state === 'wait' ? 'Warten …' : state === 'go' ? 'JETZT!' : 'Zu früh! Tippen zum Wiederholen'}
      </button>
      <div className="small muted mt center">Tippe, sobald das Feld grün wird. Mittelwert aus 5 Versuchen wird gespeichert.</div>
    </div>
  )
}

export function GamesScreen() {
  const { data } = useStore()
  const nav = useNav()
  const games = [...data.games].sort((a, b) => b.date.localeCompare(a.date))
  const saves = games.reduce((a, g) => a + g.saves, 0), shots = games.reduce((a, g) => a + g.saves + g.goalsAgainst, 0)
  const s7 = games.reduce((a, g) => a + g.sevenMeterSaves, 0), f7 = games.reduce((a, g) => a + g.sevenMeterFaced, 0)
  const open = (g?: GameRecord) => nav.open({ key: 'game', kind: 'sheet', render: (c) => <GameEditor initial={g} onClose={c} /> })
  const quotes = [...games].reverse().filter((g) => g.saves + g.goalsAgainst > 0)
  return (
    <div>
      <PageHeader title="Spiele" right={<button className="link-btn" onClick={() => open()}><Plus size={22} /></button>} />
      <div className="page">
        <div className="grid3 mb">
          <div className="tile"><div className="t-label">Spiele</div><div className="t-value">{games.length}</div></div>
          <div className="tile"><div className="t-label">Fangquote</div><div className="t-value">{shots ? num((saves / shots) * 100, 1) : '–'}<small>%</small></div></div>
          <div className="tile"><div className="t-label">7 m</div><div className="t-value">{s7}/{f7}</div></div>
        </div>
        {quotes.length >= 2 && <Card title="Fangquote je Spiel"><LineChart digits={0} series={[{ name: 'Quote', color: 'var(--accent-text)', points: quotes.map((g) => ({ x: new Date(g.date), y: (g.saves / (g.saves + g.goalsAgainst)) * 100 })), dots: true }]} unit="%" /></Card>}
        <div className="list">
          {games.map((g) => <Cell key={g.id} title={`${g.opponent || 'Spiel'} ${g.homeGame ? '(H)' : '(A)'}`} onClick={() => open(g)}
            subtitle={`${formatDate(g.date)} · ${g.minutesPlayed} min · ${g.saves} Paraden · ${g.goalsAgainst} Gegentore${g.isDemo ? ' · DEMO' : ''}`}
            value={g.saves + g.goalsAgainst > 0 ? `${Math.round((g.saves / (g.saves + g.goalsAgainst)) * 100)} %` : undefined} />)}
          {!games.length && <div className="cell muted">Noch keine Spiele eingetragen.</div>}
        </div>
      </div>
    </div>
  )
}

function GameEditor({ initial, onClose }: { initial?: GameRecord; onClose: () => void }) {
  const { update, data } = useStore()
  const [g, setG] = useState<GameRecord>(initial ?? { id: uuid(), date: iso(new Date()), opponent: '', homeGame: true, minutesPlayed: 60, saves: 0, goalsAgainst: 0, sevenMeterSaves: 0, sevenMeterFaced: 0, rating: 6, notes: '', isDemo: data.settings.demoMode })
  const n = (k: keyof GameRecord, l: string) => <Field label={l}><NumberInput decimals={0} value={g[k] as number} onChange={(v) => setG({ ...g, [k]: v ?? 0 })} /></Field>
  return (
    <Sheet title={initial ? 'Spiel' : 'Neues Spiel'} onClose={onClose}>
      <Field label="Gegner"><input value={g.opponent} onChange={(e) => setG({ ...g, opponent: e.target.value })} /></Field>
      <div className="field-row">
        <Field label="Datum"><input type="date" value={toDateInput(g.date)} onChange={(e) => setG({ ...g, date: iso(fromDateInput(e.target.value)) })} /></Field>
        <Field label="Heimspiel"><div style={{ paddingTop: 6 }}><Toggle checked={g.homeGame} onChange={(v) => setG({ ...g, homeGame: v })} /></div></Field>
      </div>
      <div className="grid2">{n('minutesPlayed', 'Spielminuten')}{n('saves', 'Paraden')}{n('goalsAgainst', 'Gegentore')}{n('rating', 'Eigene Bewertung (1–10)')}{n('sevenMeterSaves', '7 m gehalten')}{n('sevenMeterFaced', '7 m gesamt')}</div>
      <Field label="Notizen"><textarea value={g.notes} onChange={(e) => setG({ ...g, notes: e.target.value })} placeholder="z. B. untere Ecken gut, Rückraum links schwächer" /></Field>
      <Button onClick={() => { update((d) => ({ ...d, games: [...d.games.filter((x) => x.id !== g.id), g] })); onClose() }}>Speichern</Button>
      {initial && <div className="mt"><Button variant="danger" icon={Trash2} onClick={() => { if (confirmAction('Spiel löschen?')) { update((d) => ({ ...d, games: d.games.filter((x) => x.id !== g.id) })); onClose() } }}>Löschen</Button></div>}
    </Sheet>
  )
}
