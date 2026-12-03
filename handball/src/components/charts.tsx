import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine, ComposedChart } from 'recharts';
import type { ReactNode } from 'react';
import { useData } from '../lib/data';

export function useChartColors() {
  const data = useData();
  const dark = document.documentElement.classList.contains('dark');
  return {
    brand: data.team[0]?.primary_color || '#0f766e',
    brand2: data.team[0]?.secondary_color || '#f59e0b',
    good: '#059669',
    bad: '#dc2626',
    blue: '#2563eb',
    teal: '#0d9488',
    orange: '#ea580c',
    neutral: '#64748b',
    grid: dark ? '#1e293b' : '#e2e8f0',
    text: dark ? '#94a3b8' : '#64748b',
    tooltipBg: dark ? '#0f172a' : '#ffffff',
  };
}

export interface Series {
  key: string;
  label: string;
  color: string;
  type?: 'line' | 'bar';
  yAxis?: 'left' | 'right';
  unit?: string;
  dashed?: boolean;
}

/** Universelles, interaktives Diagramm (Linien und/oder Balken) mit deutscher Formatierung. */
export function Chart({ data, series, xKey = 'label', height = 260, rightUnit, leftUnit, refLine, stacked }: { data: Record<string, unknown>[]; series: Series[]; xKey?: string; height?: number; rightUnit?: string; leftUnit?: string; refLine?: number; stacked?: boolean }) {
  const c = useChartColors();
  if (data.length === 0) return <div className="flex h-32 items-center justify-center text-sm text-slate-500">Keine Daten für die Auswahl</div>;
  const hasRight = series.some((s) => s.yAxis === 'right');
  const fmt = (v: unknown, unit?: string) => (typeof v === 'number' ? `${v.toLocaleString('de-DE', { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ''}` : '–');
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: hasRight ? 0 : 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey={xKey} tick={{ fill: c.text, fontSize: 11 }} tickLine={false} axisLine={{ stroke: c.grid }} interval="preserveStartEnd" />
          <YAxis yAxisId="left" tick={{ fill: c.text, fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} unit={leftUnit} />
          {hasRight && <YAxis yAxisId="right" orientation="right" tick={{ fill: c.text, fontSize: 11 }} tickLine={false} axisLine={false} domain={[0, 100]} unit={rightUnit ?? '%'} />}
          <Tooltip
            contentStyle={{ background: c.tooltipBg, border: `1px solid ${c.grid}`, borderRadius: 12, fontSize: 12 }}
            formatter={(v, name) => {
              const s = series.find((x) => x.label === name);
              return [fmt(v, s?.unit), name];
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {refLine !== undefined && <ReferenceLine yAxisId="left" y={refLine} stroke={c.neutral} strokeDasharray="4 4" />}
          {series.map((s) =>
            s.type === 'bar' ? (
              <Bar key={s.key} yAxisId={s.yAxis ?? 'left'} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} stackId={stacked ? 'a' : undefined} isAnimationActive={false} />
            ) : (
              <Line key={s.key} yAxisId={s.yAxis ?? 'left'} dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? '5 4' : undefined} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontaler Balkenvergleich (z. B. Spielervergleich). */
export function HBars({ data, series, height }: { data: Record<string, unknown>[]; series: Series[]; height?: number }) {
  const c = useChartColors();
  return (
    <div style={{ height: height ?? Math.max(160, data.length * 44) }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={c.grid} horizontal={false} />
          <XAxis type="number" tick={{ fill: c.text, fontSize: 11 }} />
          <YAxis type="category" dataKey="label" tick={{ fill: c.text, fontSize: 11 }} width={110} />
          <Tooltip contentStyle={{ background: c.tooltipBg, border: `1px solid ${c.grid}`, borderRadius: 12, fontSize: 12 }} formatter={(v) => (typeof v === 'number' ? v.toLocaleString('de-DE', { maximumFractionDigits: 1 }) : '–')} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartCard({ title, children, subtitle, className }: { title: string; subtitle?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 ${className ?? ''}`}>
      <h3 className="text-sm font-bold">{title}</h3>
      {subtitle && <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

export { LineChart, Line };
