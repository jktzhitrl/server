import { useEffect, useState } from 'react'
import { Camera, Copy, Heart, Pencil, Trash2 } from 'lucide-react'
import { deleteMedia, loadMedia, saveMedia, useStore } from '../app/store'
import { useNav } from '../app/nav'
import { toggleIn } from '../app/ops'
import { alternatives, availableEquipment, exerciseByID, isPossible, sortedExercises } from '../core/library'
import { L } from '../core/meta'
import { personalRecords, RECORD_LABEL } from '../core/progression'
import { uuid } from '../core/date'
import type { Exercise, ExerciseMeasure } from '../core/types'
import { Button, Card, Cell, Chips, Field, IconBox, NumberInput, PageHeader, categoryIcon, confirmAction } from '../ui/kit'

export function ExerciseLibrary() {
  const { catalog, data } = useStore()
  const nav = useNav()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string | undefined>()
  const [muscle, setMuscle] = useState('')
  const [avail, setAvail] = useState(false)
  const [fav, setFav] = useState(false)
  const av = data.profile ? availableEquipment(data.profile, 'ueberall') : undefined
  const list = sortedExercises(catalog).filter((e) => (!q || e.name.toLowerCase().includes(q.toLowerCase()))
    && (!cat || e.category === cat) && (!muscle || [...e.primaryMuscles, ...e.secondaryMuscles].includes(muscle))
    && (!avail || !av || isPossible(e, av)) && (!fav || data.favoriteExerciseIDs.includes(e.id)))
  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Übung suchen …" />
      <div className="mt"><Chips scroll value={cat} options={Object.entries(L.category)} onChange={(c) => setCat(cat === c ? undefined : c)} /></div>
      <div className="row mt">
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)}><option value="">Alle Muskeln</option>{Object.entries(L.muscle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div className="mt mb"><Chips value={[avail ? 'a' : '', fav ? 'f' : ''] as string[]} multi options={[['a', 'Meine Geräte'], ['f', 'Favoriten']]} onChange={(v) => (v === 'a' ? setAvail(!avail) : setFav(!fav))} /></div>
      <div className="list">
        <Cell title={<span className="accent">Eigene Übung anlegen</span>} chevron={false} onClick={() => nav.push({ key: 'exnew', title: 'Neue Übung', render: () => <ExerciseEditor /> })} />
      </div>
      <div className="section-title">{list.length} Übungen</div>
      <div className="list">
        {list.map((e) => <Cell key={e.id} icon={categoryIcon(e.category)} title={e.name} subtitle={`${L.category[e.category]} · ${e.primaryMuscles.map((m) => L.muscle[m]).join(', ')}`}
          onClick={() => nav.push({ key: 'ex' + e.id, title: e.name, render: () => <ExerciseDetail id={e.id} /> })} />)}
      </div>
    </div>
  )
}

function useMediaURL(id?: string) {
  const [url, setUrl] = useState<{ src: string; video: boolean } | null>(null)
  useEffect(() => {
    let u: string | undefined
    if (id) loadMedia(id).then((b) => { if (b) { u = URL.createObjectURL(b); setUrl({ src: u, video: b.type.startsWith('video') }) } else setUrl(null) })
    else setUrl(null)
    return () => { if (u) URL.revokeObjectURL(u) }
  }, [id])
  return url
}

export function ExerciseDetail({ id }: { id: string }) {
  const { catalog, data, update } = useStore()
  const nav = useNav()
  const ex = catalog.exercises[id]
  const media = useMediaURL(ex?.userMediaFile)
  if (!ex) return <div><PageHeader title="Übung" /><div className="page empty">Nicht gefunden.</div></div>
  const fav = data.favoriteExerciseIDs.includes(ex.id)
  const records = personalRecords(data.sessions).filter((r) => r.exerciseID === ex.id)
  const av = data.profile ? availableEquipment(data.profile, 'ueberall') : undefined
  const alts = alternatives(catalog, ex)
  const saveEx = (e: Exercise) => update((d) => ({ ...d, customExercises: [...d.customExercises.filter((c) => c.id !== e.id), e] }))
  const open = (e: Exercise) => nav.push({ key: 'ex' + e.id, title: e.name, render: () => <ExerciseDetail id={e.id} /> })

  const onFile = async (f?: File) => {
    if (!f) return
    if (f.size > 60 * 1024 * 1024) { alert('Die Datei ist zu groß (max. 60 MB).'); return }
    const mid = 'ex-' + uuid()
    await saveMedia(mid, f)
    if (ex.userMediaFile) await deleteMedia(ex.userMediaFile)
    saveEx({ ...ex, userMediaFile: mid })
  }

  return (
    <div>
      <PageHeader title={ex.name} right={<button className="link-btn" onClick={() => update((d) => ({ ...d, favoriteExerciseIDs: toggleIn(d.favoriteExerciseIDs, ex.id) }))}><Heart size={20} fill={fav ? 'currentColor' : 'none'} /></button>} />
      <div className="page">
        {media ? (media.video ? <video className="media" src={media.src} controls playsInline muted loop /> : <img className="media" src={media.src} alt={ex.name} />)
          : <div className="card center"><div style={{ display: 'inline-block' }}><IconBox icon={categoryIcon(ex.category)} size="big" /></div></div>}
        <label className="btn small secondary mt mb" style={{ width: '100%' }}>
          <Camera size={16} />{ex.userMediaFile ? 'Eigenes Foto/Video ersetzen' : 'Eigenes Foto/Video hinzufügen'}
          <input type="file" accept="image/*,video/*" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {ex.userMediaFile && <button className="link-btn small" style={{ color: 'var(--red)' }} onClick={async () => { await deleteMedia(ex.userMediaFile!); saveEx({ ...ex, userMediaFile: undefined }) }}>Medium entfernen</button>}

        <div className="card">
          <div className="chips mb"><span className="badge accent">{L.category[ex.category]}</span><span className="badge">Schwierigkeit {ex.difficulty}/3</span><span className="badge">{ex.recommendedSets} × {ex.recommendedReps}</span><span className="badge">Pause {ex.defaultRestSeconds} s</span>
            {av && !isPossible(ex, av) && <span className="badge warn">Geräte fehlen</span>}</div>
          <ol style={{ paddingLeft: 20, margin: 0 }} className="stack">{ex.instructions.map((t) => <li key={t}>{t}</li>)}</ol>
        </div>
        <Card title="Nutzen für Torhüter"><div className="small">{ex.keeperBenefit}</div></Card>
        <Card title="Muskeln & Geräte">
          <div className="small"><b>Hauptmuskeln:</b> {ex.primaryMuscles.map((m) => L.muscle[m]).join(', ')}</div>
          {ex.secondaryMuscles.length > 0 && <div className="small"><b>Unterstützend:</b> {ex.secondaryMuscles.map((m) => L.muscle[m]).join(', ')}</div>}
          <div className="small"><b>Geräte:</b> {ex.equipment.map((e) => L.equipment[e]).join(', ') || 'keine'}</div>
          <div className="small"><b>Ziele:</b> {ex.goals.map((g) => L.goal[g]).join(', ')}</div>
        </Card>
        {ex.commonMistakes.length > 0 && <Card title="Häufige Fehler"><ul className="small" style={{ paddingLeft: 18, margin: 0 }}>{ex.commonMistakes.map((t) => <li key={t}>{t}</li>)}</ul></Card>}
        {ex.safetyNotes.length > 0 && <Card title="Sicherheit"><ul className="small" style={{ paddingLeft: 18, margin: 0 }}>{ex.safetyNotes.map((t) => <li key={t}>{t}</li>)}</ul></Card>}
        {records.length > 0 && <Card title="Deine Rekorde">{records.map((r) => <div key={r.id} className="row between small"><span>{RECORD_LABEL[r.kind]}</span><b>{r.detail}</b></div>)}</Card>}
        {(ex.easierVariantID || ex.harderVariantID || alts.length > 0) && <>
          <div className="section-title">Varianten & Alternativen</div>
          <div className="list">
            {ex.easierVariantID && catalog.exercises[ex.easierVariantID] && <Cell title={catalog.exercises[ex.easierVariantID].name} subtitle="Leichtere Variante" onClick={() => open(catalog.exercises[ex.easierVariantID!])} />}
            {ex.harderVariantID && catalog.exercises[ex.harderVariantID] && <Cell title={catalog.exercises[ex.harderVariantID].name} subtitle="Schwerere Variante" onClick={() => open(catalog.exercises[ex.harderVariantID!])} />}
            {alts.filter((a) => a.id !== ex.easierVariantID && a.id !== ex.harderVariantID).slice(0, 6).map((a) => <Cell key={a.id} title={a.name} subtitle="Alternative" onClick={() => open(a)} />)}
          </div>
        </>}
        <div className="grid2">
          <Button variant="secondary" icon={Pencil} onClick={() => nav.push({ key: 'exe' + ex.id, title: 'Bearbeiten', render: () => <ExerciseEditor initial={ex} /> })}>Bearbeiten</Button>
          <Button variant="secondary" icon={Copy} onClick={() => { const c = { ...ex, id: 'custom-' + uuid(), name: `${ex.name} (Kopie)`, isCustom: true, userMediaFile: undefined }; saveEx(c); open(c) }}>Duplizieren</Button>
        </div>
        {(ex.isCustom || exerciseByID[ex.id]) && data.customExercises.some((c) => c.id === ex.id) && (
          <div className="mt"><Button variant="danger" icon={Trash2} onClick={() => {
            if (!confirmAction(ex.isCustom ? 'Eigene Übung löschen?' : 'Änderungen verwerfen und Original wiederherstellen?')) return
            update((d) => ({ ...d, customExercises: d.customExercises.filter((c) => c.id !== ex.id) }))
            if (ex.isCustom) nav.pop()
          }}>{ex.isCustom ? 'Löschen' : 'Original wiederherstellen'}</Button></div>
        )}
        <div className="xs muted mt">Keeper liefert bewusst keine fremden Bilder oder Videos mit. Am besten lässt du dich von deinem Torwarttrainer filmen.</div>
      </div>
    </div>
  )
}

export function ExerciseEditor({ initial }: { initial?: Exercise }) {
  const { update } = useStore()
  const nav = useNav()
  const [e, setE] = useState<Exercise>(initial ?? { id: 'custom-' + uuid(), name: '', category: 'kraft', measure: 'gewichtWiederholungen', instructions: [], primaryMuscles: [],
    secondaryMuscles: [], equipment: [], difficulty: 2, recommendedSets: 3, recommendedReps: '8–10', defaultRestSeconds: 90, perSide: false, commonMistakes: [],
    safetyNotes: [], alternativeIDs: [], keeperBenefit: '', goals: [], symbol: '', isCustom: true, weightIncrementKg: 2.5 })
  const lines = (v: string[]) => v.join('\n')
  const split = (s: string) => s.split('\n').map((x) => x.trimStart()).filter((x, i, a) => x || i === a.length - 1)
  const save = () => { if (!e.name.trim()) return; update((d) => ({ ...d, customExercises: [...d.customExercises.filter((c) => c.id !== e.id), { ...e, instructions: e.instructions.filter(Boolean), commonMistakes: e.commonMistakes.filter(Boolean), safetyNotes: e.safetyNotes.filter(Boolean) }] })); nav.pop() }
  return (
    <div>
      <PageHeader title={initial ? 'Übung bearbeiten' : 'Neue Übung'} right={<button className="link-btn" onClick={save}>Sichern</button>} />
      <div className="page">
        <div className="card">
          <Field label="Name"><input value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
          <div className="field-row">
            <Field label="Kategorie"><select value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })}>{Object.entries(L.category).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Messung"><select value={e.measure} onChange={(x) => setE({ ...e, measure: x.target.value as ExerciseMeasure })}>
              <option value="gewichtWiederholungen">Gewicht × Wdh.</option><option value="wiederholungen">Wiederholungen</option><option value="zeit">Zeit</option><option value="distanz">Distanz</option></select></Field>
          </div>
          <div className="field-row">
            <Field label="Sätze"><NumberInput decimals={0} value={e.recommendedSets} onChange={(v) => setE({ ...e, recommendedSets: v ?? 3 })} /></Field>
            <Field label="Wdh./Zeit"><input value={e.recommendedReps} onChange={(x) => setE({ ...e, recommendedReps: x.target.value })} /></Field>
            <Field label="Pause (s)"><NumberInput decimals={0} value={e.defaultRestSeconds} onChange={(v) => setE({ ...e, defaultRestSeconds: v ?? 90 })} /></Field>
          </div>
          <div className="field-row">
            <Field label="Schwierigkeit (1–3)"><NumberInput decimals={0} value={e.difficulty} onChange={(v) => setE({ ...e, difficulty: Math.min(3, Math.max(1, v ?? 2)) })} /></Field>
            <Field label="Gewichtsschritt (kg)"><NumberInput value={e.weightIncrementKg} onChange={(v) => setE({ ...e, weightIncrementKg: v ?? 2.5 })} /></Field>
            {e.measure === 'zeit' && <Field label="Dauer (s)"><NumberInput decimals={0} value={e.defaultDurationSeconds} onChange={(v) => setE({ ...e, defaultDurationSeconds: v })} /></Field>}
          </div>
        </div>
        <div className="card">
          <Field label="Anleitung (ein Schritt pro Zeile)"><textarea value={lines(e.instructions)} onChange={(x) => setE({ ...e, instructions: split(x.target.value) })} /></Field>
          <Field label="Nutzen für Torhüter"><textarea value={e.keeperBenefit} onChange={(x) => setE({ ...e, keeperBenefit: x.target.value })} /></Field>
          <Field label="Häufige Fehler (pro Zeile)"><textarea value={lines(e.commonMistakes)} onChange={(x) => setE({ ...e, commonMistakes: split(x.target.value) })} /></Field>
          <Field label="Sicherheitshinweise (pro Zeile)"><textarea value={lines(e.safetyNotes)} onChange={(x) => setE({ ...e, safetyNotes: split(x.target.value) })} /></Field>
        </div>
        <div className="card">
          <Field label="Hauptmuskeln"><Chips multi value={e.primaryMuscles} options={Object.entries(L.muscle)} onChange={(m) => setE({ ...e, primaryMuscles: toggleIn(e.primaryMuscles, m) })} /></Field>
          <Field label="Geräte"><Chips multi value={e.equipment} options={Object.entries(L.equipment).filter(([k]) => k !== 'keine')} onChange={(m) => setE({ ...e, equipment: toggleIn(e.equipment, m) })} /></Field>
          <Field label="Ziele"><Chips multi value={e.goals} options={Object.entries(L.goal)} onChange={(m) => setE({ ...e, goals: toggleIn(e.goals, m) })} /></Field>
        </div>
        <Button disabled={!e.name.trim()} onClick={save}>Speichern</Button>
      </div>
    </div>
  )
}
