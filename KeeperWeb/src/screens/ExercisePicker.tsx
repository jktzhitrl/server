import { useMemo, useState } from 'react'
import { useStore } from '../app/store'
import { availableEquipment, isPossible, sortedExercises } from '../core/library'
import { L } from '../core/meta'
import type { Exercise } from '../core/types'
import { Cell, Chips, Sheet, categoryIcon } from '../ui/kit'

export function ExercisePicker({ onPick, onClose, title = 'Übung wählen', only }: { onPick: (e: Exercise) => void; onClose: () => void; title?: string; only?: Exercise[] }) {
  const { catalog, data } = useStore()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string | undefined>()
  const [avail, setAvail] = useState(false)
  const av = data.profile ? availableEquipment(data.profile, 'ueberall') : undefined
  const list = useMemo(() => (only ?? sortedExercises(catalog)).filter((e) =>
    (!q || e.name.toLowerCase().includes(q.toLowerCase())) && (!cat || e.category === cat) && (!avail || !av || isPossible(e, av))), [q, cat, avail, catalog, only]) // eslint-disable-line
  return (
    <Sheet title={title} onClose={onClose}>
      {!only && <>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Suchen …" className="mb" />
        <div className="mt mb"><Chips scroll value={cat} options={[...Object.entries(L.category)] as [string, string][]} onChange={(c) => setCat(cat === c ? undefined : c)} /></div>
        <div className="mb"><Chips value={avail ? 'a' : undefined} options={[['a', 'Nur mit meinen Geräten']]} onChange={() => setAvail(!avail)} /></div>
      </>}
      <div className="list">
        {list.map((e) => <Cell key={e.id} icon={categoryIcon(e.category)} title={e.name} subtitle={`${L.category[e.category]} · ${e.recommendedSets} × ${e.recommendedReps}`} onClick={() => { onPick(e); onClose() }} />)}
        {!list.length && <div className="cell muted">Keine passende Übung.</div>}
      </div>
    </Sheet>
  )
}
