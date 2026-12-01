// Signaltöne (Web Audio) und Vibration, Bildschirm wach halten während des Trainings.
let ctx: AudioContext | undefined

/** Muss einmal durch eine Nutzeraktion aufgerufen werden (iOS-Vorgabe). */
export function unlockAudio() {
  try {
    ctx = ctx ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
  } catch { /* kein Audio */ }
}

export function beep(times = 1, freq = 880) {
  try {
    unlockAudio()
    if (!ctx) return
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = freq
      o.connect(g); g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.25
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      o.start(t); o.stop(t + 0.2)
    }
  } catch { /* ignorieren */ }
}

export function vibrate(pattern: number | number[] = 200) {
  try { navigator.vibrate?.(pattern) } catch { /* iOS unterstützt keine Vibration im Browser */ }
}

let lock: { release: () => Promise<void> } | undefined
export async function keepAwake(on: boolean) {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock
    if (on && wl && !lock) lock = await wl.request('screen')
    if (!on && lock) { await lock.release(); lock = undefined }
  } catch { lock = undefined }
}
