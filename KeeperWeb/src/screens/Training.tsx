import { useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Filter, Heart, Pencil, Play, PlusCircle, PlayCircle, RotateCcw, Send, Star, Trash2 } from 'lucide-react'
import { useStore } from '../app/store'
import { useNav } from '../app/nav'
import { useTrainingActions } from '../app/actions'
import { completedSessions, toggleIn } from '../app/ops'
import { applyFilter, emptyFilter, filterActive, type WorkoutFilter } from '../core/analytics'
import { duplicateTemplate, routineMinutes, routinesForMinutes, sortedRoutines, sortedTemplates, templateByID } from '../core/library'
import { L, num } from '../core/meta'
import { compareSession } from '../core/progression'
import { completedSetCount, durationMinutes, totalVolume, workSets } from '../core/session'
import { formatDayShort, formatTime, uuid } from '../core/date'
import type { BlockKind, WorkoutBlock, WorkoutItem, WorkoutTemplate } from '../core/types'
import { Button, Cell, Chips, Field, IconBox, NumberInput, PageHeader, RootHeader, Segmented, Sheet, StepperCell, ToggleCell, confirmAction, typeIcon } from '../ui/kit'
import { ExerciseLibrary, ExerciseDetail as ExerciseDetailLazy } from './Exercises'
import { ExercisePicker } from './ExercisePicker'

type Seg = 'einheiten' | 'uebungen' | 'mobility' | 'verlauf'

export function TrainingHub() {
  const [seg, setSeg] = useState<Seg>('einheiten')
  return (
    <div>
      <RootHeader title="Training" />
      <div className="page">
        <Segmented value={seg} onChange={setSeg} options={[['einheiten', 'Einheiten'], ['uebungen', 'Übungen'], ['mobility', 'Mobility'], ['verlauf', 'Verlauf']]} />
        {seg === 'einheiten' && <WorkoutLibrary />}
        {seg === 'uebungen' && <ExerciseLibrary />}
        {seg === 'mobility' && <MobilityList />}
        {seg === 'verlauf' && <History />}
      </div>
    </div>
  )
}

function WorkoutLibrary() {
  const { catalog, data } = useStore()
  const nav = useNav()
  const { startEmpty } = useTrainingActions()
  const [f, setF] = useState<WorkoutFilter>(emptyFilter())
  const list = applyFilter(f, sortedTemplates(catalog), catalog.exercises, data.profile)
  const openFilter = () => nav.open({ key: 'filter', kind: 'sheet', render: (close) => <FilterSheet f={f} setF={setF} onClose={close} /> })
  const openEditor = (t?: WorkoutTemplate) => nav.push({ key: 'edit', title: 'Einheit', render: () => <WorkoutEditor initial={t} /> })
  return (
    <div>
      <div className="row mb">
        <input value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} placeholder="Einheit suchen …" />
        <button className={`btn small ${filterActive({ ...f, search: '' }) ? '' : 'secondary'}`} onClick={openFilter} aria-label="Filter"><Filter size={18} /></button>
      </div>
      <div className="list">
        <Cell icon={PlayCircle} title={<span className="accent">Freies Training starten</span>} onClick={startEmpty} chevron={false} />
        <Cell icon={PlusCircle} title={<span className="accent">Eigene Einheit erstellen</span>} onClick={() => openEditor()} chevron={false} />
      </div>
      <div className="section-title">{list.length} Einheiten</div>
      <div className="list">
        {list.map((t) => (
          <Cell key={t.id} icon={typeIcon(t.type)} onClick={() => nav.push({ key: 't' + t.id, title: t.name, render: () => <WorkoutDetail id={t.id} /> })}
            title={<span className="bold">{t.isFavorite && <Star size={13} className="accent" fill="currentColor" />} {t.name}</span>}
            subtitle={<>{t.estimatedMinutes} min · {L.intensity[t.intensity]} · {L.location[t.location]}<br /><span className="xs">{t.goals.slice(0, 3).map((g) => L.goal[g]).join(', ')}</span></>} />
        ))}
        {!list.length && <div className="cell muted">Keine Einheit passt zu den Filtern.</div>}
      </div>
    </div>
  )
}

function FilterSheet({ f, setF, onClose }: { f: WorkoutFilter; setF: (f: WorkoutFilter) => void; onClose: () => void }) {
  const [x, setX] = useState(f)
  const pick = <K extends keyof WorkoutFilter>(k: K, v: WorkoutFilter[K]) => setX({ ...x, [k]: x[k] === v ? undefined : v })
  return (
    <Sheet title="Filter" onClose={onClose} action={<button className="link-btn" onClick={() => { setF(x); onClose() }}>Fertig</button>}>
      <Field label="Maximale Dauer"><Chips value={x.maxMinutes} options={[[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '60 min']]} onChange={(v) => pick('maxMinutes', v)} /></Field>
      <Field label="Intensität"><Chips value={x.intensity} options={Object.entries(L.intensity) as [WorkoutFilter['intensity'] & string, string][]} onChange={(v) => pick('intensity', v)} /></Field>
      <Field label="Ort"><Chips value={x.location} options={Object.entries(L.location).filter(([k]) => k !== 'ueberall') as [string, string][] as never} onChange={(v) => pick('location', v as never)} /></Field>
      <Field label="Ziel"><select value={x.goal ?? ''} onChange={(e) => setX({ ...x, goal: e.target.value || undefined })}><option value="">Alle</option>{Object.entries(L.goal).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Muskelgruppe"><select value={x.muscle ?? ''} onChange={(e) => setX({ ...x, muscle: e.target.value || undefined })}><option value="">Alle</option>{Object.entries(L.muscle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Art"><select value={x.type ?? ''} onChange={(e) => setX({ ...x, type: e.target.value || undefined })}><option value="">Alle</option>{Object.entries(L.workoutType).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <div className="list">
        <ToggleCell title="Nur mit meinen Geräten" checked={x.onlyAvailableEquipment} onChange={(v) => setX({ ...x, onlyAvailableEquipment: v })} />
        <ToggleCell title="Nur Favoriten" checked={x.onlyFavorites} onChange={(v) => setX({ ...x, onlyFavorites: v })} />
      </div>
      <Button variant="secondary" onClick={() => setX({ ...emptyFilter(), search: x.search })}>Zurücksetzen</Button>
    </Sheet>
  )
}

function WorkoutDetail({ id }: { id: string }) {
  const { catalog, data, update } = useStore()
  const nav = useNav()
  const { startTemplate } = useTrainingActions()
  const t = catalog.templates[id]
  if (!t) return <div><PageHeader title="Einheit" /><div className="page empty">Diese Einheit gibt es nicht mehr.</div></div>
  const isFav = data.favoriteTemplateIDs.includes(t.id)
  const modified = !!templateByID[t.id] && data.customTemplates.some((c) => c.id === t.id)
  const edit = (tpl: WorkoutTemplate) => nav.push({ key: 'edit' + tpl.id, title: 'Bearbeiten', render: () => <WorkoutEditor initial={tpl} /> })
  return (
    <div>
      <PageHeader title={t.name} right={<button className="link-btn" onClick={() => update((d) => ({ ...d, favoriteTemplateIDs: toggleIn(d.favoriteTemplateIDs, t.id) }))}><Heart size={20} fill={isFav ? 'currentColor' : 'none'} /></button>} />
      <div className="page">
        <div className="card">
          <div className="row"><IconBox icon={typeIcon(t.type)} /><div className="grow"><div className="bold">{L.workoutType[t.type]}</div><div className="small muted">{t.estimatedMinutes} min · {L.intensity[t.intensity]} · {L.location[t.location]}</div></div></div>
          {t.summary && <p className="small">{t.summary}</p>}
          <div className="chips">{t.goals.map((g) => <span key={g} className="badge accent">{L.goal[g]}</span>)}</div>
          <div className="xs muted mt">Saisonphasen: {t.phases.map((p) => L.seasonPhase[p]).join(', ')}</div>
        </div>
        <Button size="big" icon={Play} onClick={() => startTemplate(t)}>Training starten</Button>
        {t.blocks.map((b) => (
          <div key={b.id}>
            <div className="section-title">{b.title || (b.kind === 'einzeln' ? 'Übungen' : L.eventKind.sonstiges)}{b.kind !== 'einzeln' && ` · ${b.kind === 'supersatz' ? 'Supersatz' : 'Zirkel'} × ${b.rounds}`}</div>
            <div className="list">
              {b.items.map((it) => {
                const ex = catalog.exercises[it.exerciseID]
                return <Cell key={it.id} title={ex?.name ?? it.exerciseID}
                  subtitle={`${b.kind === 'einzeln' ? `${it.sets} × ` : ''}${it.reps}${it.warmupSets ? ` · ${it.warmupSets} Aufwärmsätze` : ''} · Pause ${it.restSeconds} s${it.targetRPE ? ` · RPE ${String(it.targetRPE).replace('.', ',')}` : ''}${it.notes ? ` · ${it.notes}` : ''}`}
                  onClick={ex ? () => nav.push({ key: 'ex' + ex.id, title: ex.name, render: () => <ExerciseDetailLazy id={ex.id} /> }) : undefined} />
              })}
            </div>
          </div>
        ))}
        <div className="grid2 mt">
          <Button variant="secondary" icon={Pencil} onClick={() => edit(t)}>Bearbeiten</Button>
          <Button variant="secondary" icon={Copy} onClick={() => { const c = duplicateTemplate(t); update((d) => ({ ...d, customTemplates: [...d.customTemplates, c] })); edit(c) }}>Duplizieren</Button>
          {modified && <Button variant="secondary" icon={RotateCcw} onClick={() => update((d) => ({ ...d, customTemplates: d.customTemplates.filter((c) => c.id !== t.id) }))}>Original</Button>}
          <Button variant="danger" icon={Trash2} onClick={() => {
            if (!confirmAction(t.isCustom ? 'Einheit löschen?' : 'Standard-Einheit ausblenden?')) return
            update((d) => ({ ...d, customTemplates: d.customTemplates.filter((c) => c.id !== t.id), hiddenTemplateIDs: templateByID[t.id] && !t.isCustom ? [...d.hiddenTemplateIDs, t.id] : d.hiddenTemplateIDs }))
            nav.pop()
          }}>{t.isCustom ? 'Löschen' : 'Ausblenden'}</Button>
        </div>
        <div className="notice info mt"><Send size={18} className="accent" /><div className="small">Auf die Garmin-Uhr senden ist in der Web-App nicht möglich (dafür braucht es die Garmin-Freigabe und die native App). Tipp: Die Einheit hier am Handy mitlaufen lassen und auf der Uhr „Krafttraining“ starten.</div></div>
      </div>
    </div>
  )
}

export function WorkoutEditor({ initial }: { initial?: WorkoutTemplate }) {
  const { update } = useStore()
  const nav = useNav()
  const [t, setT] = useState<WorkoutTemplate>(() => initial ? structuredClone(initial) : {
    id: 'custom-' + uuid(), name: 'Neue Einheit', type: 'eigene', summary: '', goals: [], estimatedMinutes: 45, intensity: 'mittel',
    location: 'fitnessstudio', phases: ['saisonvorbereitung', 'wettkampfphase', 'saisonpause', 'uebergang'], blocks: [], isFavorite: false, isCustom: true })
  const setBlock = (bi: number, b: WorkoutBlock) => setT({ ...t, blocks: t.blocks.map((x, i) => (i === bi ? b : x)) })
  const setItem = (bi: number, ii: number, ch: Partial<WorkoutItem>) => setBlock(bi, { ...t.blocks[bi], items: t.blocks[bi].items.map((x, i) => (i === ii ? { ...x, ...ch } : x)) })
  const move = <T,>(arr: T[], i: number, d: number) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a }
  const addItem = (bi: number) => nav.open({ key: 'pick', kind: 'sheet', render: (close) => <ExercisePicker onClose={close} onPick={(e) =>
    setBlock(bi, { ...t.blocks[bi], items: [...t.blocks[bi].items, { id: uuid(), exerciseID: e.id, sets: e.recommendedSets, reps: e.recommendedReps, durationSeconds: e.defaultDurationSeconds, restSeconds: e.defaultRestSeconds, warmupSets: 0, notes: '' }] })} /> })
  const save = () => { update((d) => ({ ...d, customTemplates: [...d.customTemplates.filter((c) => c.id !== t.id), t], hiddenTemplateIDs: d.hiddenTemplateIDs.filter((x) => x !== t.id) })); nav.pop() }
  return (
    <div>
      <PageHeader title={initial ? 'Bearbeiten' : 'Neue Einheit'} right={<button className="link-btn" onClick={save}>Sichern</button>} />
      <div className="page">
        <div className="card">
          <Field label="Name"><input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
          <Field label="Beschreibung"><textarea value={t.summary} onChange={(e) => setT({ ...t, summary: e.target.value })} /></Field>
          <div className="field-row">
            <Field label="Art"><select value={t.type} onChange={(e) => setT({ ...t, type: e.target.value })}>{Object.entries(L.workoutType).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Intensität"><select value={t.intensity} onChange={(e) => setT({ ...t, intensity: e.target.value as WorkoutTemplate['intensity'] })}>{Object.entries(L.intensity).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          </div>
          <div className="field-row">
            <Field label="Ort"><select value={t.location} onChange={(e) => setT({ ...t, location: e.target.value as WorkoutTemplate['location'] })}>{Object.entries(L.location).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Dauer (min)"><NumberInput decimals={0} value={t.estimatedMinutes} onChange={(v) => setT({ ...t, estimatedMinutes: v ?? 45 })} /></Field>
          </div>
          <Field label="Ziele"><Chips multi value={t.goals} options={Object.entries(L.goal)} onChange={(g) => setT({ ...t, goals: toggleIn(t.goals, g) })} /></Field>
        </div>
        {t.blocks.map((b, bi) => (
          <div className="card" key={b.id}>
            <div className="row between mb">
              <input value={b.title} placeholder="Blockname (optional)" onChange={(e) => setBlock(bi, { ...b, title: e.target.value })} style={{ fontWeight: 600 }} />
              <button className="link-btn" onClick={() => setT({ ...t, blocks: move(t.blocks, bi, -1) })}><ArrowUp size={18} /></button>
              <button className="link-btn" onClick={() => setT({ ...t, blocks: move(t.blocks, bi, 1) })}><ArrowDown size={18} /></button>
              <button className="link-btn" style={{ color: 'var(--red)' }} onClick={() => setT({ ...t, blocks: t.blocks.filter((_, i) => i !== bi) })}><Trash2 size={18} /></button>
            </div>
            <Segmented value={b.kind} onChange={(k: BlockKind) => setBlock(bi, { ...b, kind: k })} options={[['einzeln', 'Einzeln'], ['supersatz', 'Supersatz'], ['zirkel', 'Zirkel']]} />
            {b.kind !== 'einzeln' && <div className="list" style={{ background: 'var(--card-2)' }}>
              <StepperCell title="Runden" value={b.rounds} min={1} max={10} onChange={(v) => setBlock(bi, { ...b, rounds: v })} />
              <StepperCell title="Pause nach Runde (s)" value={b.restAfterRoundSeconds} step={15} min={0} max={600} onChange={(v) => setBlock(bi, { ...b, restAfterRoundSeconds: v })} />
            </div>}
            {b.items.map((it, ii) => (
              <div key={it.id} style={{ borderTop: '1px solid var(--sep)', paddingTop: 10, marginTop: 10 }}>
                <ItemRow it={it} kind={b.kind} onChange={(ch) => setItem(bi, ii, ch)}
                  onUp={() => setBlock(bi, { ...b, items: move(b.items, ii, -1) })} onDown={() => setBlock(bi, { ...b, items: move(b.items, ii, 1) })}
                  onDelete={() => setBlock(bi, { ...b, items: b.items.filter((_, i) => i !== ii) })} />
              </div>
            ))}
            <button className="link-btn mt" onClick={() => addItem(bi)}>+ Übung hinzufügen</button>
          </div>
        ))}
        <Button variant="tinted" icon={PlusCircle} onClick={() => setT({ ...t, blocks: [...t.blocks, { id: uuid(), kind: 'einzeln', title: '', rounds: 3, restAfterRoundSeconds: 90, items: [] }] })}>Block hinzufügen</Button>
        <div className="mt"><Button onClick={save}>Speichern</Button></div>
      </div>
    </div>
  )
}

function ItemRow({ it, kind, onChange, onUp, onDown, onDelete }: { it: WorkoutItem; kind: BlockKind; onChange: (c: Partial<WorkoutItem>) => void; onUp: () => void; onDown: () => void; onDelete: () => void }) {
  const { catalog } = useStore()
  const ex = catalog.exercises[it.exerciseID]
  return (
    <div>
      <div className="row between"><b className="grow ellipsis">{ex?.name ?? it.exerciseID}</b>
        <button className="link-btn" onClick={onUp}><ArrowUp size={16} /></button><button className="link-btn" onClick={onDown}><ArrowDown size={16} /></button>
        <button className="link-btn" style={{ color: 'var(--red)' }} onClick={onDelete}><Trash2 size={16} /></button></div>
      <div className="grid3 mt">
        {kind === 'einzeln' && <Field label="Sätze"><NumberInput decimals={0} value={it.sets} onChange={(v) => onChange({ sets: v ?? 1 })} /></Field>}
        <Field label="Wdh./Zeit"><input value={it.reps} onChange={(e) => onChange({ reps: e.target.value })} /></Field>
        <Field label="Pause (s)"><NumberInput decimals={0} value={it.restSeconds} onChange={(v) => onChange({ restSeconds: v ?? 60 })} /></Field>
        <Field label="Aufwärmsätze"><NumberInput decimals={0} value={it.warmupSets} onChange={(v) => onChange({ warmupSets: v ?? 0 })} /></Field>
        <Field label="Ziel-RPE"><NumberInput value={it.targetRPE} onChange={(v) => onChange({ targetRPE: v })} placeholder="–" /></Field>
        {ex?.measure === 'zeit' && <Field label="Dauer (s)"><NumberInput decimals={0} value={it.durationSeconds} onChange={(v) => onChange({ durationSeconds: v })} /></Field>}
      </div>
      <input value={it.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder="Hinweis (optional)" />
    </div>
  )
}

function MobilityList() {
  const { catalog, data, update } = useStore()
  const { startMobility } = useTrainingActions()
  const nav = useNav()
  const [min, setMin] = useState<number | undefined>()
  const all = sortedRoutines(catalog)
  const list = min ? routinesForMinutes(min, all) : all
  return (
    <div>
      <Chips value={min} options={[[5, '5 min'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min']]} onChange={(m) => setMin(min === m ? undefined : m)} />
      <div className="list mt">
        {list.map((r) => {
          const fav = data.favoriteRoutineIDs.includes(r.id)
          return (
            <div className="cell" key={r.id}>
              <button className="grow" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => nav.push({ key: 'r' + r.id, title: r.name, render: () => <RoutineDetail id={r.id} /> })}>
                <div className="bold">{r.name}</div>
                <div className="small muted">{routineMinutes(r)} min · {L.moment[r.moment]} · {r.focus.map((f) => L.mobilityFocus[f]).join(', ')}</div>
              </button>
              <button className="link-btn" onClick={() => update((d) => ({ ...d, favoriteRoutineIDs: toggleIn(d.favoriteRoutineIDs, r.id) }))}><Heart size={18} fill={fav ? 'currentColor' : 'none'} /></button>
              <button className="btn small" onClick={() => startMobility(r)}><Play size={14} /></button>
            </div>
          )
        })}
      </div>
      <div className="small muted">{data.mobilityCompletions.length} Routinen absolviert · {num(data.mobilityCompletions.reduce((a, m) => a + m.seconds, 0) / 60, 0)} Minuten gesamt</div>
    </div>
  )
}

function RoutineDetail({ id }: { id: string }) {
  const { catalog } = useStore()
  const { startMobility } = useTrainingActions()
  const nav = useNav()
  const r = catalog.routines[id]
  if (!r) return null
  return (
    <div>
      <PageHeader title={r.name} />
      <div className="page">
        <div className="card"><div className="small muted">{r.summary}</div><div className="bold mt">{routineMinutes(r)} min · {L.moment[r.moment]}</div></div>
        <Button size="big" icon={Play} onClick={() => startMobility(r)}>Routine starten</Button>
        <div className="list mt">
          {r.steps.map((s, i) => { const ex = catalog.exercises[s.exerciseID]; return (
            <Cell key={s.id} title={`${i + 1}. ${ex?.name ?? s.exerciseID}`} subtitle={`${s.durationSeconds} s${s.perSide ? ' pro Seite' : ''}${s.cue ? ` · ${s.cue}` : ''}`}
              onClick={ex ? () => nav.push({ key: 'ex' + ex.id, title: ex.name, render: () => <ExerciseDetailLazy id={ex.id} /> }) : undefined} />) })}
        </div>
      </div>
    </div>
  )
}

function History() {
  const { data } = useStore()
  const nav = useNav()
  const sessions = completedSessions(data)
  if (!sessions.length) return <div className="empty">Noch keine abgeschlossenen Einheiten. Starte dein erstes Training!</div>
  return (
    <div className="list">
      {sessions.map((s) => (
        <Cell key={s.id} icon={typeIcon(s.type)} title={s.name} onClick={() => nav.push({ key: 's' + s.id, title: s.name, render: () => <SessionDetail id={s.id} /> })}
          subtitle={`${formatDayShort(s.startedAt)}, ${formatTime(s.startedAt)} · ${Math.round(durationMinutes(s))} min · ${completedSetCount(s)} Sätze${s.isDemo ? ' · DEMO' : ''}`} />
      ))}
    </div>
  )
}

function SessionDetail({ id }: { id: string }) {
  const { data, catalog, update } = useStore()
  const nav = useNav()
  const s = data.sessions.find((x) => x.id === id)
  if (!s) return null
  const cmp = compareSession(s, data.sessions)
  return (
    <div>
      <PageHeader title={s.name} />
      <div className="page">
        <div className="grid3 mb">
          <div className="tile"><div className="t-label">Dauer</div><div className="t-value">{Math.round(durationMinutes(s))}<small>min</small></div></div>
          <div className="tile"><div className="t-label">Volumen</div><div className="t-value">{num(totalVolume(s), 0)}<small>kg</small></div></div>
          <div className="tile"><div className="t-label">RPE</div><div className="t-value">{s.sessionRPE ?? '–'}</div></div>
        </div>
        <div className="small muted mb">{formatDayShort(s.startedAt)}, {formatTime(s.startedAt)}{s.notes ? ` · ${s.notes}` : ''}</div>
        {s.exercises.map((l) => {
          const c = cmp.find((x) => x.exerciseID === l.exerciseID)
          return (
            <div className="card" key={l.id}>
              <div className="bold">{catalog.exercises[l.exerciseID]?.name ?? l.exerciseID}</div>
              {l.sets.map((st, i) => <div key={st.id} className="small row between"><span className="muted">{st.type === 'aufwaermen' ? 'W' : i + 1}</span><span>{st.weightKg !== undefined ? `${num(st.weightKg)} kg × ` : ''}{st.reps ?? ''}{st.reps !== undefined ? ' Wdh.' : st.durationSeconds ? `${st.durationSeconds} s` : ''}{st.rpe ? ` · RPE ${String(st.rpe).replace('.', ',')}` : ''}</span></div>)}
              {c?.volumeChangePercent !== undefined && <div className="xs mt" style={{ color: c.volumeChangePercent >= 0 ? 'var(--green)' : 'var(--orange)' }}>Volumen {c.volumeChangePercent >= 0 ? '+' : '−'}{Math.abs(Math.round(c.volumeChangePercent))} % ggü. letzter Einheit</div>}
              {workSets(l).length === 0 && <div className="xs muted">keine Arbeitssätze</div>}
            </div>
          )
        })}
        <Button variant="danger" icon={Trash2} onClick={() => { if (confirmAction('Einheit aus dem Verlauf löschen?')) { update((d) => ({ ...d, sessions: d.sessions.filter((x) => x.id !== s.id) })); nav.pop() } }}>Löschen</Button>
      </div>
    </div>
  )
}
