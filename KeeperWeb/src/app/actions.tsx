// Häufige Aktionen, die Zustand und Navigation verbinden (Training starten, Mobility starten).
import { useNav } from './nav'
import { useStore } from './store'
import { emptyTemplate, startWorkout } from './ops'
import type { CalendarEvent, MobilityRoutine, WorkoutTemplate } from '../core/types'
import { WorkoutPlayer } from '../screens/WorkoutPlayer'
import { MobilityPlayer } from '../screens/MobilityPlayer'

export function useTrainingActions() {
  const { update, catalog } = useStore()
  const nav = useNav()

  const openPlayer = (sessionID: string) =>
    nav.open({ key: 'player', kind: 'full', render: (close) => <WorkoutPlayer sessionID={sessionID} onClose={close} /> })

  const startTemplate = (t: WorkoutTemplate, eventID?: string) => {
    let id = ''
    update((d, c) => { const [next, sid] = startWorkout(d, c, t, eventID); id = sid; return next })
    openPlayer(id)
  }

  const startMobility = (r: MobilityRoutine) =>
    nav.open({ key: 'mobility', kind: 'full', render: (close) => <MobilityPlayer routine={r} onClose={close} /> })

  const startEvent = (e: CalendarEvent) => {
    if (e.mobilityRoutineID && catalog.routines[e.mobilityRoutineID]) return startMobility(catalog.routines[e.mobilityRoutineID])
    if (e.templateID && catalog.templates[e.templateID]) return startTemplate(catalog.templates[e.templateID], e.id)
  }
  const canStart = (e: CalendarEvent) =>
    !e.completedSessionID && ((!!e.mobilityRoutineID && !!catalog.routines[e.mobilityRoutineID]) || (!!e.templateID && !!catalog.templates[e.templateID]))

  return { startTemplate, startEmpty: () => startTemplate(emptyTemplate()), startMobility, startEvent, canStart, openPlayer }
}
