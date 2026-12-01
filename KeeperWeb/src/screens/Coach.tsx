import { useEffect, useRef, useState } from 'react'
import { Send, Sparkles, Trash2 } from 'lucide-react'
import { getAIKey, useStore } from '../app/store'
import { coachContext } from '../app/ops'
import { coachAnswer, coachSummary, SUGGESTED_QUESTIONS } from '../core/coach'
import { askAI } from '../core/ai'
import { iso, uuid } from '../core/date'
import type { CoachMessage } from '../core/types'
import { PageHeader, Toggle } from '../ui/kit'

export function CoachScreen() {
  const { data, catalog, update } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [hasKey, setHasKey] = useState(false)
  const [useAI, setUseAI] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const history = data.coachHistory
  const aiAvailable = data.settings.aiConsent && data.settings.aiEnabled && hasKey

  useEffect(() => { getAIKey().then((k) => { setHasKey(!!k); setUseAI(!!k && data.settings.aiEnabled && data.settings.aiConsent) }) }, []) // eslint-disable-line
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [history.length, busy])

  const add = (m: CoachMessage) => update((d) => ({ ...d, coachHistory: [...d.coachHistory, m].slice(-100) }))

  const ask = async (q: string) => {
    if (!q.trim() || busy) return
    setText('')
    const ctx = coachContext(data, catalog)
    if (!ctx) return
    add({ id: uuid(), date: iso(new Date()), role: 'nutzer', text: q })
    if (useAI && aiAvailable) {
      setBusy(true)
      try {
        const answer = await askAI(await getAIKey(), q, coachSummary(ctx), history)
        add({ id: uuid(), date: iso(new Date()), role: 'coach', text: answer, origin: 'ki' })
      } catch (e) {
        add({ id: uuid(), date: iso(new Date()), role: 'coach', text: `${(e as Error).message}\n\nRegelbasierte Antwort:\n${coachAnswer(q, ctx)}`, origin: 'regelbasiert' })
      } finally { setBusy(false) }
    } else {
      add({ id: uuid(), date: iso(new Date()), role: 'coach', text: coachAnswer(q, ctx), origin: 'regelbasiert' })
    }
  }

  return (
    <div>
      <PageHeader title="Coach" right={history.length ? <button className="link-btn" onClick={() => update((d) => ({ ...d, coachHistory: [] }))}><Trash2 size={18} /></button> : undefined} />
      <div className="page">
        {aiAvailable && (
          <div className="card row between">
            <div><div className="bold row" style={{ gap: 6 }}><Sparkles size={16} className="accent" />KI-Coach verwenden</div><div className="xs muted">Sendet eine Zusammenfassung deiner Daten (ohne Namen) an Claude.</div></div>
            <Toggle checked={useAI} onChange={setUseAI} />
          </div>
        )}
        {!history.length && <div className="muted small mb">Frag mich zu Training, Mobility, Spielvorbereitung oder Übungen. Ich nutze deine echten Daten und plane rund um deine Spiele.</div>}
        {history.map((m) => (
          <div key={m.id}>
            <div className={`bubble ${m.role === 'nutzer' ? 'me' : 'coach'}`}>{m.text}</div>
            {m.role === 'coach' && <div className="xs muted" style={{ margin: '-4px 0 10px 6px' }}>{m.origin === 'ki' ? 'KI-Empfehlung (Claude) – keine medizinische Beratung' : 'Regelbasierte Empfehlung'}</div>}
          </div>
        ))}
        {busy && <div className="bubble coach muted">Denke nach …</div>}
        <div ref={endRef} />
        <div className="chips mt mb">{SUGGESTED_QUESTIONS.map((q) => <button key={q} className="chip" onClick={() => ask(q)}>{q}</button>)}</div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); ask(text) }} style={{ position: 'sticky', bottom: 'calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 8px)' }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Frage stellen …" />
          <button type="submit" className="btn small" disabled={!text.trim() || busy}><Send size={16} /></button>
        </form>
      </div>
    </div>
  )
}
