// Optionaler KI-Coach (Claude API). Nur mit ausdrücklicher Zustimmung und eigenem API-Schlüssel.
// Der Schlüssel liegt ausschließlich lokal im Browser-Speicher dieses Geräts.
import type { CoachMessage } from './types'

export const AI_MODEL = 'claude-opus-5-5'

const SYSTEM_PROMPT = `Du bist ein erfahrener Athletiktrainer für Handballtorhüter und antwortest auf Deutsch, klar und praxisnah.
Regeln:
- Nutze die bereitgestellten Trainings- und Erholungsdaten. Erfinde keine Messwerte; fehlende Werte benennst du als fehlend.
- Stelle keine medizinischen Diagnosen und leite aus einzelnen Messwerten keine sicheren Aussagen über Verletzungen oder Krankheiten ab.
  Empfiehl bei starken, anhaltenden oder unklaren Beschwerden ärztliche oder physiotherapeutische Abklärung.
- Bei angegebenen Schmerzen: keine Belastungssteigerung empfehlen.
- Vermeide hohe Belastungen 1–2 Tage vor Spielen.
- Antworte kompakt (meist unter 200 Wörtern), mit konkreten Übungen, Sätzen/Wiederholungen oder Dauer, wenn sinnvoll.`

export async function askAI(apiKey: string, question: string, context: string, history: CoachMessage[]): Promise<string> {
  if (!apiKey) throw new Error('Kein API-Schlüssel hinterlegt (Profil → KI-Coach).')
  const messages = history.slice(-8).map((m) => ({ role: m.role === 'nutzer' ? 'user' : 'assistant', content: m.text }))
  messages.push({ role: 'user', content: `Aktuelle Daten:\n${context}\n\nFrage: ${question}` })
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model: AI_MODEL, max_tokens: 16000, system: SYSTEM_PROMPT, messages,
      output_config: { effort: 'low' }, fallbacks: 'default' }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`KI-Anfrage fehlgeschlagen (${res.status}): ${json?.error?.message ?? 'Unbekannter Fehler'}`)
  if (json.stop_reason === 'refusal') throw new Error('Die KI hat diese Anfrage abgelehnt. Bitte formuliere sie anders.')
  const text = (json.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('\n').trim()
  if (!text) throw new Error('Leere Antwort erhalten.')
  return text
}
