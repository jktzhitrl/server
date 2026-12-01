import { useEffect, useRef, useState } from 'react'
import { Bell, Brain, Database, Download, Info, Link2, Palette, Shield, Smartphone, Trash2, Upload, User, Watch } from 'lucide-react'
import { getAIKey, setAIKey, useStore } from '../app/store'
import { useNav } from '../app/nav'
import { planCurrentAndNextWeek } from '../app/ops'
import { csvFiles, exportJSON, importJSON } from '../core/exporter'
import { L } from '../core/meta'
import type { AppearanceMode, AthleteProfile } from '../core/types'
import { Button, Card, Cell, Field, Notice, PageHeader, RootHeader, Segmented, ToggleCell, confirmAction, download } from '../ui/kit'
import { PROFILE_SECTIONS } from './ProfileSections'

export const ACCENTS: [string, string][] = [['#7CFF4F', 'Neon-Grün'], ['#36D1FF', 'Eisblau'], ['#FF9F0A', 'Orange'], ['#FF375F', 'Pink'], ['#BF5AF2', 'Violett'], ['#FFD60A', 'Gelb']]

export function ProfileScreen() {
  const { data, isDemo, setDemoMode, persistOK } = useStore()
  const nav = useNav()
  const p = data.profile!
  const s = data.settings
  const sub = (key: string, title: string, C: () => JSX.Element) => nav.push({ key, title, render: () => <C /> })
  return (
    <div>
      <RootHeader title="Profil" />
      <div className="page">
        <div className="card row" style={{ gap: 14 }}>
          <div className="icon-box big"><User size={28} /></div>
          <div className="grow">
            <div className="bold" style={{ fontSize: 20 }}>{p.name || 'Torhüter'}</div>
            <div className="small muted">{[p.league, (L.trainingLevel as Record<string, string>)[p.trainingLevel], (L.seasonPhase as Record<string, string>)[p.seasonPhase]].filter(Boolean).join(' · ')}</div>
            <div className="small muted">{p.age} Jahre · {p.heightCm} cm · {String(p.weightKg).replace('.', ',')} kg</div>
          </div>
        </div>

        <div className="section-title">Profil</div>
        <div className="list">
          {PROFILE_SECTIONS.map((sec) => <Cell key={sec.key} title={sec.title} onClick={() => nav.push({ key: 'ps-' + sec.key, title: sec.title, render: () => <ProfileSectionEditor sKey={sec.key} /> })} />)}
        </div>

        <div className="section-title">Einstellungen</div>
        <div className="list">
          <Cell icon={Link2} title="Verbindungen" subtitle="Garmin, Apple Health" onClick={() => sub('conn', 'Verbindungen', ConnectionsScreen)} />
          <Cell icon={Palette} title="Darstellung" subtitle={(L.appearance as Record<string, string>)[s.appearance] ?? s.appearance} onClick={() => sub('look', 'Darstellung', AppearanceScreen)} />
          <Cell icon={Bell} title="Training" subtitle="Pausentimer, Ton, Vibration" onClick={() => sub('trs', 'Training', TrainingSettingsScreen)} />
          <Cell icon={Brain} title="KI-Coach" subtitle={s.aiEnabled && s.aiConsent ? 'Aktiv' : 'Aus (regelbasierter Coach aktiv)'} onClick={() => sub('ai', 'KI-Coach', AISettingsScreen)} />
          <Cell icon={Shield} title="Datenschutz & Daten" subtitle="Export, Import, Löschen" onClick={() => sub('priv', 'Datenschutz & Daten', PrivacyScreen)} />
        </div>

        <div className="section-title">Demo-Modus</div>
        <div className="list">
          <ToggleCell title="Demo-Daten anzeigen" subtitle="Beispieldaten getrennt von deinen echten Daten. Beim Ausschalten kehrst du zu deinen Daten zurück." checked={isDemo}
            onChange={(v) => { if (!v || confirmAction('Demo-Modus aktivieren? Deine echten Daten bleiben unverändert gespeichert.')) setDemoMode(v) }} />
        </div>

        <div className="section-title">Über</div>
        <div className="list">
          <Cell icon={Smartphone} title="Auf den Home-Bildschirm" subtitle="Safari → Teilen → „Zum Home-Bildschirm“" onClick={() => sub('inst', 'Installieren', InstallScreen)} />
          <Cell icon={Info} title="Keeper Performance (Web)" subtitle="Daten bleiben lokal auf diesem Gerät" chevron={false} />
        </div>
        {persistOK === false && <Notice>Der Browser hat dauerhaften Speicher nicht bestätigt. Exportiere regelmäßig ein Backup (Datenschutz & Daten).</Notice>}
      </div>
    </div>
  )
}

function ProfileSectionEditor({ sKey }: { sKey: string }) {
  const { data, update } = useStore()
  const nav = useNav()
  const sec = PROFILE_SECTIONS.find((x) => x.key === sKey)!
  const [p, setP] = useState<AthleteProfile>(data.profile!)
  const save = () => {
    update((d, c) => planCurrentAndNextWeek({ ...d, profile: p }, c))
    nav.pop()
  }
  return (
    <div>
      <PageHeader title={sec.title} right={<button className="link-btn" onClick={save}>Sichern</button>} />
      <div className="page">
        <sec.C p={p} set={setP} />
        <div className="mt"><Button onClick={save}>Speichern & Plan aktualisieren</Button></div>
        <div className="xs muted mt">Nach dem Speichern werden automatisch geplante Einheiten der aktuellen und nächsten Woche neu berechnet. Manuell geänderte Termine bleiben erhalten.</div>
      </div>
    </div>
  )
}

function ConnectionsScreen() {
  return (
    <div>
      <PageHeader title="Verbindungen" />
      <div className="page">
        <Card title="Garmin" icon={Watch}>
          <div className="small">In der Web-App gibt es keinen direkten Zugriff auf Garmin oder Apple Health. Trage deine Morgenwerte (HRV, Ruhepuls, Body Battery, Schlaf, Training Readiness) im täglichen Check-in ein – das dauert etwa 30 Sekunden.</div>
          <div className="small mt">So findest du die Werte: Garmin Connect App → „Mein Tag“ → Schlaf, HRV-Status, Body Battery und Trainingsbereitschaft.</div>
          <div className="small mt">Manuelle Werte werden mit der Quelle „Manuell“ gekennzeichnet und genauso für die Tagesform genutzt.</div>
        </Card>
        <Card title="Apple Health" icon={Smartphone}>
          <div className="small">Automatischer Import aus Apple Health ist nur in der nativen iPhone-App möglich (TestFlight). Deine Daten lassen sich per JSON-Export zwischen Web-App und nativer App übertragen.</div>
        </Card>
      </div>
    </div>
  )
}

function AppearanceScreen() {
  const { data, update } = useStore()
  const s = data.settings
  const set = (patch: Partial<typeof s>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  return (
    <div>
      <PageHeader title="Darstellung" />
      <div className="page">
        <Card title="Modus">
          <Segmented<AppearanceMode> value={s.appearance} onChange={(v) => set({ appearance: v })} options={[['system', 'System'], ['hell', 'Hell'], ['dunkel', 'Dunkel']]} />
        </Card>
        <Card title="Akzentfarbe">
          <div className="row wrap" style={{ gap: 12 }}>
            {ACCENTS.map(([hex, name]) => (
              <button key={hex} aria-label={name} title={name} onClick={() => set({ accentHex: hex })}
                style={{ width: 40, height: 40, borderRadius: 20, background: hex, border: s.accentHex.toUpperCase() === hex ? '3px solid var(--text)' : '3px solid transparent' }} />
            ))}
            <label style={{ width: 40, height: 40, borderRadius: 20, overflow: 'hidden', border: '1px dashed var(--text-3)', display: 'grid', placeItems: 'center', position: 'relative' }} title="Eigene Farbe">
              <span className="xs">+</span>
              <input type="color" value={s.accentHex} onChange={(e) => set({ accentHex: e.target.value.toUpperCase() })} style={{ position: 'absolute', inset: 0, opacity: 0 }} />
            </label>
          </div>
          <div className="xs muted mt">Im hellen Modus wird die Farbe automatisch abgedunkelt, damit Texte gut lesbar bleiben.</div>
        </Card>
      </div>
    </div>
  )
}

function TrainingSettingsScreen() {
  const { data, update } = useStore()
  const s = data.settings
  const set = (patch: Partial<typeof s>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  return (
    <div>
      <PageHeader title="Training" />
      <div className="page">
        <div className="list">
          <ToggleCell title="Pausentimer automatisch starten" subtitle="Nach jedem abgehakten Satz" checked={s.autoStartRestTimer} onChange={(v) => set({ autoStartRestTimer: v })} />
          <ToggleCell title="Ton am Ende der Pause" checked={s.restTimerSound} onChange={(v) => set({ restTimerSound: v })} />
          <ToggleCell title="Vibration" subtitle="Nur auf Geräten, die das im Browser unterstützen (nicht iPhone-Safari)" checked={s.restTimerHaptics} onChange={(v) => set({ restTimerHaptics: v })} />
        </div>
        <div className="xs muted">Tipp: Lass den Bildschirm während des Trainings an – die App verhindert, wo möglich, dass er sich abschaltet. Töne funktionieren auf dem iPhone nur, wenn der Stummschalter aus ist.</div>
      </div>
    </div>
  )
}

function AISettingsScreen() {
  const { data, update } = useStore()
  const s = data.settings
  const set = (patch: Partial<typeof s>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  const [key, setKey] = useState('')
  const [hasKey, setHasKey] = useState(false)
  useEffect(() => { getAIKey().then((k) => setHasKey(!!k)) }, [])
  return (
    <div>
      <PageHeader title="KI-Coach" />
      <div className="page">
        <Notice kind="info">Der KI-Coach ist optional. Ohne ihn beantwortet ein regelbasierter Coach deine Fragen – komplett offline.</Notice>
        <Card title="Was wird gesendet?">
          <div className="small">Wenn aktiviert, werden deine Frage und eine kurze Zusammenfassung (Tagesform, nächste Termine, letzte Einheiten, Ziele – ohne Namen) direkt von deinem Browser an die Claude-API von Anthropic gesendet. Es läuft nichts über einen eigenen Server.</div>
        </Card>
        <div className="list">
          <ToggleCell title="Ich stimme der Datenübertragung zu" checked={s.aiConsent} onChange={(v) => set({ aiConsent: v, aiEnabled: v ? s.aiEnabled : false })} />
          <ToggleCell title="KI-Coach verwenden" checked={s.aiEnabled && s.aiConsent} onChange={(v) => s.aiConsent && set({ aiEnabled: v })} />
        </div>
        <Card title="API-Schlüssel">
          <div className="small muted mb">{hasKey ? 'Ein Schlüssel ist auf diesem Gerät gespeichert.' : 'Noch kein Schlüssel gespeichert.'} Du erhältst ihn unter console.anthropic.com. Er wird nur lokal gespeichert und ist nicht im Export enthalten.</div>
          <Field label="Schlüssel"><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" /></Field>
          <div className="row" style={{ gap: 8 }}>
            <Button disabled={!key.trim()} onClick={async () => { await setAIKey(key.trim()); setKey(''); setHasKey(true) }}>Speichern</Button>
            {hasKey && <Button variant="secondary" onClick={async () => { await setAIKey(''); setHasKey(false) }}>Entfernen</Button>}
          </div>
        </Card>
      </div>
    </div>
  )
}

function PrivacyScreen() {
  const { data, catalog, replaceAll, deleteEverything, isDemo } = useStore()
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string>()
  const stamp = new Date().toISOString().slice(0, 10)
  const onImport = async (f?: File) => {
    if (!f) return
    try {
      const d = importJSON(await f.text())
      if (!confirmAction('Import ersetzt alle aktuellen Daten auf diesem Gerät. Fortfahren?')) return
      await replaceAll(d)
      setMsg('Import erfolgreich.')
    } catch (e) {
      setMsg('Import fehlgeschlagen: ' + (e instanceof Error ? e.message : 'unbekannter Fehler'))
    }
  }
  return (
    <div>
      <PageHeader title="Datenschutz & Daten" />
      <div className="page">
        <Card title="Wo sind meine Daten?" icon={Database}>
          <div className="small">Alle Daten liegen ausschließlich im Speicher dieses Browsers auf deinem Gerät. Es gibt kein Konto und keine Cloud. Wenn du die Website-Daten in Safari löschst, sind auch die App-Daten weg – exportiere deshalb regelmäßig ein Backup.</div>
        </Card>
        {isDemo && <Notice kind="info">Du bist im Demo-Modus. Export und Import betreffen die Demo-Daten.</Notice>}
        <div className="list">
          <Cell icon={Download} title="Backup exportieren (JSON)" subtitle="Vollständig, wieder importierbar – auch in der nativen App" onClick={() => download(`keeper-backup-${stamp}.json`, exportJSON(data), 'application/json')} />
          <Cell icon={Download} title="Tabellen exportieren (CSV)" subtitle="Einheiten, Sätze, Körperwerte, Spiele, Tests" onClick={() => {
            const files = csvFiles(data, catalog.exercises)
            Object.entries(files).forEach(([name, content], i) => setTimeout(() => download(name, '﻿' + content, 'text/csv;charset=utf-8'), i * 300))
          }} />
          <Cell icon={Upload} title="Backup importieren" onClick={() => file.current?.click()} />
        </div>
        <input ref={file} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e) => { onImport(e.target.files?.[0]); e.target.value = '' }} />
        {msg && <Notice kind={msg.startsWith('Import erfolgreich') ? 'info' : 'danger'}>{msg}</Notice>}
        <div className="mt">
          <Button variant="danger" icon={Trash2} onClick={async () => {
            if (confirmAction('Wirklich ALLE Daten löschen? Profil, Trainings, Werte, Fotos und API-Schlüssel werden entfernt. Das kann nicht rückgängig gemacht werden.')) await deleteEverything()
          }}>Alle Daten löschen</Button>
        </div>
      </div>
    </div>
  )
}

function InstallScreen() {
  return (
    <div>
      <PageHeader title="Installieren" />
      <div className="page">
        <Card title="iPhone (Safari)">
          <ol className="small" style={{ paddingLeft: 18, margin: 0, lineHeight: 1.7 }}>
            <li>Diese Seite in <b>Safari</b> öffnen.</li>
            <li>Unten auf <b>Teilen</b> tippen (Quadrat mit Pfeil).</li>
            <li><b>„Zum Home-Bildschirm“</b> wählen und „Hinzufügen“ tippen.</li>
            <li>Die App startet dann im Vollbild wie eine normale App und funktioniert auch offline.</li>
          </ol>
        </Card>
        <Card title="Android (Chrome)">
          <div className="small">Menü (⋮) → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.</div>
        </Card>
        <div className="xs muted">Wichtig: Die Daten der installierten App und die Daten im normalen Safari-Tab sind getrennt. Nutze am besten nur die installierte App.</div>
      </div>
    </div>
  )
}
