import { useState } from 'react'
import { ChevronLeft, Shield, Sparkles } from 'lucide-react'
import { useStore } from '../app/store'
import { completeOnboarding } from '../app/ops'
import { defaultProfile } from '../core/store-data'
import type { AthleteProfile } from '../core/types'
import { Button, IconBox, ProgressBar } from '../ui/kit'
import { PROFILE_SECTIONS } from './ProfileSections'

export function Onboarding() {
  const { update, setDemoMode } = useStore()
  const [step, setStep] = useState(0)
  const [p, setP] = useState<AthleteProfile>(defaultProfile())
  const total = PROFILE_SECTIONS.length + 1

  if (step === 0) {
    return (
      <div className="page" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 48px)' }}>
        <div className="center">
          <div style={{ display: 'inline-block' }}><IconBox icon={Shield} size="big" /></div>
          <h1 className="large-title" style={{ marginTop: 16 }}>Keeper Performance</h1>
          <p className="muted">Dein Trainingszentrum als Handballtorhüter: Kraft, Explosivität, Reaktion, Mobility und Regeneration – geplant rund um deine Spiele.</p>
        </div>
        <div className="card mt">
          <div className="stack small">
            <div>• Wochenplan nach Saisonphase, ohne harte Belastung kurz vor Spielen</div>
            <div>• Krafttraining mit Pausentimer, Rekorden und Progression</div>
            <div>• Mobility-Routinen von 5 bis 30 Minuten</div>
            <div>• Erholungsampel aus Check-in und deinen Garmin-Werten</div>
            <div>• Alle Daten bleiben auf deinem Gerät</div>
          </div>
        </div>
        <div className="stack">
          <Button size="big" onClick={() => setStep(1)}>Profil anlegen (ca. 3 min)</Button>
          <Button variant="secondary" icon={Sparkles} onClick={() => setDemoMode(true)}>Erst mit Beispieldaten ansehen</Button>
        </div>
        <p className="xs muted center mt">Keeper gibt Trainingsempfehlungen und ersetzt keine ärztliche oder physiotherapeutische Beratung.</p>
      </div>
    )
  }

  const section = PROFILE_SECTIONS[step - 1]
  const last = step === total - 1
  return (
    <div>
      <div className="page-header">
        <div className="side"><button className="back" onClick={() => setStep(step - 1)}><ChevronLeft size={24} />Zurück</button></div>
        <h2>Schritt {step} von {total - 1}</h2>
        <div className="side right"><button className="link-btn" onClick={() => setStep(step + 1 >= total ? step : step + 1)} style={{ visibility: last ? 'hidden' : 'visible' }}>Weiter</button></div>
      </div>
      <div className="page">
        <ProgressBar value={step} max={total - 1} />
        <h2 className="section-title big" style={{ marginTop: 16 }}>{section.title}</h2>
        <div className="card"><section.C p={p} set={setP} /></div>
        {last
          ? <Button size="big" onClick={() => update((d, c) => completeOnboarding(d, p, c))}>Fertig – Wochenplan erstellen</Button>
          : <Button size="big" onClick={() => setStep(step + 1)}>Weiter</Button>}
        <p className="xs muted center mt">Alles lässt sich später im Profil ändern.</p>
      </div>
    </div>
  )
}
