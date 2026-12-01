import { useState } from 'react'
import { Droplet, Plus, Settings2, Trash2 } from 'lucide-react'
import { useStore } from '../app/store'
import { useNav } from '../app/nav'
import { GAME_DAY_GUIDE, TRAINING_GUIDE, suggestedNutritionGoals } from '../core/analytics'
import { L, num } from '../core/meta'
import { WEEKDAYS_MONDAY_FIRST, WEEKDAY_LABEL, iso, sameDay, uuid } from '../core/date'
import type { FoodEntry, MealType, NutritionGoals, Weekday } from '../core/types'
import { Button, Card, Field, NumberInput, PageHeader, ProgressBar, Segmented, Sheet, Toggle } from '../ui/kit'

export function NutritionScreen() {
  const { data, update } = useStore()
  const nav = useNav()
  const [tab, setTab] = useState<'heute' | 'plan' | 'rat'>('heute')
  const p = data.profile!
  const simple = p.nutritionMode !== 'detailliert'
  const goals = data.nutritionGoals ?? suggestedNutritionGoals(p, p.recurringSessions.length + p.maxExtraSessionsPerWeek)
  const now = new Date()
  const foods = data.foods.filter((f) => sameDay(new Date(f.date), now))
  const water = data.water.filter((w) => sameDay(new Date(w.date), now)).reduce((a, w) => a + w.milliliters, 0)
  const sum = (k: 'kcal' | 'proteinG' | 'carbsG' | 'fatG') => foods.reduce((a, f) => a + (f[k] ?? 0), 0)
  const addWater = (ml: number) => update((d) => ({ ...d, water: [...d.water, { id: uuid(), date: iso(new Date()), milliliters: ml }] }))

  return (
    <div>
      <PageHeader title="Ernährung" right={<button className="link-btn" onClick={() => nav.open({ key: 'goals', kind: 'sheet', render: (c) => <GoalsSheet onClose={c} /> })}><Settings2 size={20} /></button>} />
      <div className="page">
        <Segmented value={tab} onChange={setTab} options={[['heute', 'Heute'], ['plan', 'Planung'], ['rat', 'Ratgeber']]} />
        {tab === 'heute' && <>
          <Card title="Wasser" icon={Droplet} right={<span className="small muted">{num(water / 1000, 2)} / {num(goals.waterMl / 1000, 1)} l</span>}>
            <ProgressBar value={water} max={goals.waterMl} />
            <div className="row mt">{[250, 500, 750].map((ml) => <button key={ml} className="btn small secondary" onClick={() => addWater(ml)}>+{ml} ml</button>)}</div>
          </Card>
          {simple ? (
            <Card title="Heute ausgewogen?">
              <div className="small muted mb">Einfacher Modus: kein Kalorienzählen. Achte auf Protein und Gemüse zu jeder Hauptmahlzeit.</div>
              <div className="row between small"><span>Mahlzeiten mit Proteinquelle</span><b>{foods.filter((f) => f.hasProteinSource).length}/{foods.length}</b></div>
              <div className="row between small mt"><span>Mahlzeiten mit Gemüse/Obst</span><b>{foods.filter((f) => f.hasVegetables).length}/{foods.length}</b></div>
            </Card>
          ) : (
            <Card title="Kalorien & Makros">
              {([['kcal', 'Kalorien', goals.kcal, 'kcal'], ['proteinG', 'Protein', goals.proteinG, 'g'], ['carbsG', 'Kohlenhydrate', goals.carbsG, 'g'], ['fatG', 'Fett', goals.fatG, 'g']] as const).map(([k, l, g, u]) => (
                <div key={k} className="mb"><div className="row between small"><span>{l}</span><span className="muted">{num(sum(k), 0)} / {num(g, 0)} {u}</span></div><ProgressBar value={sum(k)} max={g} /></div>
              ))}
            </Card>
          )}
          <div className="section-title">Mahlzeiten heute</div>
          <div className="list">
            {foods.map((f) => (
              <div className="cell" key={f.id}>
                <div className="grow"><div>{f.name || L.meal[f.meal]}</div><div className="small muted">{L.meal[f.meal]}{f.kcal ? ` · ${num(f.kcal, 0)} kcal` : ''}{f.proteinG ? ` · ${num(f.proteinG, 0)} g Protein` : ''}{f.hasProteinSource ? ' · Protein ✓' : ''}{f.hasVegetables ? ' · Gemüse ✓' : ''}</div></div>
                <button className="link-btn" style={{ color: 'var(--red)' }} onClick={() => update((d) => ({ ...d, foods: d.foods.filter((x) => x.id !== f.id) }))}><Trash2 size={16} /></button>
              </div>
            ))}
            {!foods.length && <div className="cell muted small">Noch nichts eingetragen.</div>}
          </div>
          <Button icon={Plus} onClick={() => nav.open({ key: 'food', kind: 'sheet', render: (c) => <AddFoodSheet simple={simple} onClose={c} /> })}>Mahlzeit hinzufügen</Button>
        </>}
        {tab === 'plan' && <MealPlan />}
        {tab === 'rat' && <>
          <Card title="Spieltag"><div className="stack small">{GAME_DAY_GUIDE.map(([t, d]) => <div key={t}><b>{t}</b><div className="muted">{d}</div></div>)}</div></Card>
          <Card title="Rund ums Training"><div className="stack small">{TRAINING_GUIDE.map(([t, d]) => <div key={t}><b>{t}</b><div className="muted">{d}</div></div>)}</div></Card>
          <div className="xs muted">Allgemeine Orientierung für Sportler, keine medizinische Ernährungsberatung.</div>
        </>}
      </div>
    </div>
  )
}

function AddFoodSheet({ simple, onClose }: { simple: boolean; onClose: () => void }) {
  const { update } = useStore()
  const h = new Date().getHours()
  const [f, setF] = useState<FoodEntry>({ id: uuid(), date: iso(new Date()), meal: h < 10 ? 'fruehstueck' : h < 15 ? 'mittagessen' : h < 18 ? 'snack' : 'abendessen', name: '', hasProteinSource: false, hasVegetables: false })
  return (
    <Sheet title="Mahlzeit" onClose={onClose}>
      <Field label="Mahlzeit"><select value={f.meal} onChange={(e) => setF({ ...f, meal: e.target.value as MealType })}>{Object.entries(L.meal).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Was?"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="z. B. Haferflocken mit Joghurt" /></Field>
      <div className="list">
        <div className="cell"><div className="grow">Enthält Proteinquelle</div><Toggle checked={f.hasProteinSource} onChange={(v) => setF({ ...f, hasProteinSource: v })} /></div>
        <div className="cell"><div className="grow">Enthält Gemüse/Obst</div><Toggle checked={f.hasVegetables} onChange={(v) => setF({ ...f, hasVegetables: v })} /></div>
      </div>
      {!simple && <div className="grid2">
        <Field label="kcal"><NumberInput decimals={0} value={f.kcal} onChange={(v) => setF({ ...f, kcal: v })} /></Field>
        <Field label="Protein (g)"><NumberInput decimals={0} value={f.proteinG} onChange={(v) => setF({ ...f, proteinG: v })} /></Field>
        <Field label="Kohlenhydrate (g)"><NumberInput decimals={0} value={f.carbsG} onChange={(v) => setF({ ...f, carbsG: v })} /></Field>
        <Field label="Fett (g)"><NumberInput decimals={0} value={f.fatG} onChange={(v) => setF({ ...f, fatG: v })} /></Field>
      </div>}
      <Button onClick={() => { update((d) => ({ ...d, foods: [...d.foods, f] })); onClose() }}>Speichern</Button>
    </Sheet>
  )
}

function MealPlan() {
  const { data, update } = useStore()
  const [day, setDay] = useState<Weekday>(2)
  const meals = data.mealPlan.filter((m) => m.weekday === day)
  return (
    <div>
      <select value={day} onChange={(e) => setDay(Number(e.target.value) as Weekday)} className="mb">{WEEKDAYS_MONDAY_FIRST.map((w) => <option key={w} value={w}>{WEEKDAY_LABEL[w]}</option>)}</select>
      <div className="list mt">
        {(['fruehstueck', 'mittagessen', 'snack', 'abendessen'] as MealType[]).map((meal) => {
          const m = meals.find((x) => x.meal === meal)
          return (
            <div className="cell" key={meal} style={{ display: 'block' }}>
              <div className="small muted">{L.meal[meal]}</div>
              <input value={m?.description ?? ''} placeholder="planen …" style={{ background: 'transparent', padding: '4px 0', minHeight: 32 }}
                onChange={(e) => update((d) => {
                  const rest = d.mealPlan.filter((x) => !(x.weekday === day && x.meal === meal))
                  return { ...d, mealPlan: e.target.value ? [...rest, { id: m?.id ?? uuid(), weekday: day, meal, description: e.target.value }] : rest }
                })} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function GoalsSheet({ onClose }: { onClose: () => void }) {
  const { data, update } = useStore()
  const p = data.profile!
  const suggested = suggestedNutritionGoals(p, p.recurringSessions.length + p.maxExtraSessionsPerWeek)
  const [g, setG] = useState<NutritionGoals>(data.nutritionGoals ?? suggested)
  return (
    <Sheet title="Ernährungsziele" onClose={onClose}>
      <div className="grid2">
        <Field label="kcal"><NumberInput decimals={0} value={g.kcal} onChange={(v) => setG({ ...g, kcal: v ?? g.kcal })} /></Field>
        <Field label="Protein (g)"><NumberInput decimals={0} value={g.proteinG} onChange={(v) => setG({ ...g, proteinG: v ?? g.proteinG })} /></Field>
        <Field label="Kohlenhydrate (g)"><NumberInput decimals={0} value={g.carbsG} onChange={(v) => setG({ ...g, carbsG: v ?? g.carbsG })} /></Field>
        <Field label="Fett (g)"><NumberInput decimals={0} value={g.fatG} onChange={(v) => setG({ ...g, fatG: v ?? g.fatG })} /></Field>
        <Field label="Wasser (ml)"><NumberInput decimals={0} value={g.waterMl} onChange={(v) => setG({ ...g, waterMl: v ?? g.waterMl })} /></Field>
      </div>
      <div className="small muted mb">Vorschlag aus deinem Profil: {num(suggested.kcal, 0)} kcal, {suggested.proteinG} g Protein (Mifflin-St-Jeor, Aktivitätsfaktor nach Trainingstagen).</div>
      <div className="stack">
        <Button variant="secondary" onClick={() => setG(suggested)}>Vorschlag übernehmen</Button>
        <Button onClick={() => { update((d) => ({ ...d, nutritionGoals: g })); onClose() }}>Speichern</Button>
      </div>
    </Sheet>
  )
}
