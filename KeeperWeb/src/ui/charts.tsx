// Schlanke SVG-Diagramme (Linie, Balken) – ohne externe Bibliothek, passen sich Hell/Dunkel an.
import { formatDM } from '../core/date'

export interface Series { name: string; color: string; points: { x: Date; y: number }[]; dashed?: boolean; dots?: boolean }

const W = 340, H = 170, PL = 34, PR = 8, PT = 10, PB = 22

function niceRange(min: number, max: number): [number, number] {
  if (min === max) { min -= 1; max += 1 }
  const pad = (max - min) * 0.1
  return [min - pad, max + pad]
}

/** Monotone Kurve (kein Überschwingen zwischen Punkten) */
function monotonePath(pts: [number, number][]): string {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : ''
  const n = pts.length
  const dx: number[] = [], m: number[] = [], t: number[] = []
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = dx[i] === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx[i] }
  t[0] = m[0]; t[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += ` C${pts[i][0] + h},${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`
  }
  return d
}

export function LineChart({ series, target, unit = '', digits = 0 }: { series: Series[]; target?: { y: number; label: string }; unit?: string; digits?: number }) {
  const all = series.flatMap((s) => s.points)
  if (all.length < 2) return <div className="empty small">Noch zu wenige Daten für ein Diagramm.</div>
  const xs = all.map((p) => p.x.getTime())
  const ys = all.map((p) => p.y).concat(target ? [target.y] : [])
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)]
  const [y0, y1] = niceRange(Math.min(...ys), Math.max(...ys))
  const sx = (x: number) => PL + ((x - x0) / Math.max(1, x1 - x0)) * (W - PL - PR)
  const sy = (y: number) => PT + (1 - (y - y0) / (y1 - y0)) * (H - PT - PB)
  const ticks = [0, 0.5, 1].map((f) => y0 + f * (y1 - y0))
  const xt = [x0, (x0 + x1) / 2, x1]
  const fmt = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: digits })
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img">
        {ticks.map((t, i) => <g key={i}><line className="grid" x1={PL} x2={W - PR} y1={sy(t)} y2={sy(t)} /><text x={PL - 4} y={sy(t) + 3} textAnchor="end">{fmt(t)}</text></g>)}
        {xt.map((t, i) => <text key={i} x={sx(t)} y={H - 6} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>{formatDM(new Date(t))}</text>)}
        {target && <g><line x1={PL} x2={W - PR} y1={sy(target.y)} y2={sy(target.y)} stroke="var(--orange)" strokeDasharray="4 4" /><text x={W - PR} y={sy(target.y) - 4} textAnchor="end" style={{ fill: 'var(--orange)' }}>{target.label}</text></g>}
        {series.map((s) => {
          const pts = s.points.map((p) => [sx(p.x.getTime()), sy(p.y)] as [number, number])
          return (
            <g key={s.name}>
              <path d={monotonePath(pts)} fill="none" stroke={s.color} strokeWidth={2.2} strokeDasharray={s.dashed ? '5 4' : undefined} strokeLinecap="round" />
              {s.dots && pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={3} fill={s.color} />)}
            </g>
          )
        })}
      </svg>
      {series.length > 1 && <div className="row wrap xs muted" style={{ gap: 12, marginTop: 4 }}>{series.map((s) => <span key={s.name} className="row" style={{ gap: 4 }}><span style={{ width: 12, height: 3, background: s.color, borderRadius: 2, display: 'inline-block' }} />{s.name}</span>)}</div>}
      {unit && <div className="xs muted">{unit}</div>}
    </div>
  )
}

export function BarChart({ bars, color = 'var(--accent)', digits = 0 }: { bars: { label: string; value: number }[]; color?: string; digits?: number }) {
  if (!bars.length) return null
  const max = Math.max(1, ...bars.map((b) => b.value))
  const bw = (W - PL - PR) / bars.length
  const sy = (y: number) => PT + (1 - y / max) * (H - PT - PB)
  const fmt = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: digits })
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img">
      {[0, 0.5, 1].map((f, i) => <g key={i}><line className="grid" x1={PL} x2={W - PR} y1={sy(max * f)} y2={sy(max * f)} /><text x={PL - 4} y={sy(max * f) + 3} textAnchor="end">{fmt(max * f)}</text></g>)}
      {bars.map((b, i) => (
        <g key={i}>
          <rect x={PL + i * bw + bw * 0.18} y={sy(b.value)} width={bw * 0.64} height={Math.max(0, H - PB - sy(b.value))} rx={3} fill={color} />
          {(i % Math.ceil(bars.length / 6) === 0 || i === bars.length - 1) && <text x={PL + i * bw + bw / 2} y={H - 6} textAnchor="middle">{b.label}</text>}
        </g>
      ))}
    </svg>
  )
}
