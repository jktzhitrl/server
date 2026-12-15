import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { X, Info, ArrowUp, ArrowDown, ChevronsUpDown } from 'lucide-react';
import { CircleAlert, CircleDot, CircleMinus, CircleX, Flag, Footprints, Hand, HandMetal, Handshake, Magnet, MoveUpRight, RectangleVertical, Repeat, Send, Shield, ShieldCheck, ShieldOff, ShieldPlus, Square, Target, Timer, TriangleAlert, UserX, Zap, Circle } from 'lucide-react';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = { CircleAlert, CircleDot, CircleMinus, CircleX, Flag, Footprints, Hand, HandMetal, Handshake, Magnet, MoveUpRight, RectangleVertical, Repeat, Send, Shield, ShieldCheck, ShieldOff, ShieldPlus, Square, Target, Timer, TriangleAlert, UserX, Zap };

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function Card({ children, className, title, actions, subtitle }: { children: ReactNode; className?: string; title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={cx('card p-4 sm:p-5', className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-base font-bold tracking-tight">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Kpi({ label, value, sub, tone, title }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'neutral'; title?: string }) {
  return (
    <div className="card p-3 sm:p-4" title={title}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</div>
      <div className={cx('mt-1 font-display text-3xl font-semibold tabular-nums sm:text-4xl', tone === 'good' && 'text-emerald-600 dark:text-emerald-400', tone === 'bad' && 'text-red-600 dark:text-red-400')}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">{sub}</div>}
    </div>
  );
}

export function Empty({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
      {icon ?? <Info className="h-6 w-6" />}
      <div>{children}</div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose} role="dialog" aria-modal="true">
      <div className={cx('card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="btn-ghost p-2" onClick={onClose} aria-label="Schließen">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
        {footer && <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('flex cursor-pointer items-start justify-between gap-4 py-2', disabled && 'opacity-50')}>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="block text-xs text-slate-500 dark:text-slate-400">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-brand' : 'bg-slate-300 dark:bg-slate-700')}
      >
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex flex-wrap rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('rounded-lg font-semibold transition', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm', value === o.value ? 'bg-white text-slate-900 shadow dark:bg-slate-950 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const ResultBadge = ({ r }: { r: 'S' | 'U' | 'N' }) => (
  <span
    className={cx('inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold text-white', r === 'S' ? 'bg-emerald-600' : r === 'N' ? 'bg-red-600' : 'bg-slate-500')}
    title={r === 'S' ? 'Sieg' : r === 'N' ? 'Niederlage' : 'Unentschieden'}
  >
    {r}
  </span>
);

export function Avatar({ photo, name, number, size = 40 }: { photo?: string | null; name: string; number?: number | null; size?: number }) {
  if (photo) return <img src={photo} alt={name} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <div className="flex shrink-0 items-center justify-center rounded-full bg-brand/15 font-extrabold text-brand" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {number ?? name.charAt(0)}
    </div>
  );
}

export function Icon({ name, className }: { name: string; className?: string }) {
  const C = ICONS[name] ?? Circle;
  return <C className={className} />;
}

// ---------------------------------------------------------------------------
// Sortierbare Tabelle
// ---------------------------------------------------------------------------

export interface Column<T> {
  key: string;
  label: ReactNode;
  title?: string;
  value: (row: T) => number | string | null;
  render?: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  sticky?: boolean;
}

export function SortTable<T>({ rows, columns, initialSort, rowKey, onRowClick, dense }: { rows: T[]; columns: Column<T>[]; initialSort?: { key: string; dir: 'asc' | 'desc' }; rowKey: (r: T) => string; onRowClick?: (r: T) => void; dense?: boolean }) {
  const [sort, setSort] = useState(initialSort ?? { key: columns[0]?.key, dir: 'asc' as const });
  const col = columns.find((c) => c.key === sort.key);
  const sorted = [...rows];
  if (col) {
    sorted.sort((a, b) => {
      const va = col.value(a);
      const vb = col.value(b);
      // Fehlende Werte immer ans Ende
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'de');
      return sort.dir === 'asc' ? r : -r;
    });
  }
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className={cx('table-base', dense && '[&_td]:py-1.5')}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} title={c.title} className={cx(c.align === 'right' && 'text-right', c.align === 'center' && 'text-center', c.sticky && 'sticky left-0 z-10 bg-white dark:bg-slate-900')}>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 uppercase hover:text-slate-900 dark:hover:text-white"
                  onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === 'desc' ? 'asc' : 'desc' }))}
                >
                  {c.label}
                  {sort.key === c.key ? sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3 opacity-30" />}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={rowKey(r)} className={cx(onRowClick && 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60')} onClick={onRowClick ? () => onRowClick(r) : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={cx(c.align === 'right' && 'text-right', c.align === 'center' && 'text-center', c.sticky && 'sticky left-0 z-10 bg-white dark:bg-slate-900')}>
                  {c.render ? c.render(r) : (c.value(r) ?? '–')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export interface ToastMsg {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
  action?: { label: string; run: () => void };
}
let toasts: ToastMsg[] = [];
const tl = new Set<() => void>();
let tid = 0;
export function toast(text: string, tone: ToastMsg['tone'] = 'success', action?: ToastMsg['action'], ms = 3500) {
  const id = ++tid;
  toasts = [...toasts, { id, text, tone, action }].slice(-3);
  tl.forEach((l) => l());
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    tl.forEach((l) => l());
  }, ms);
}
export function Toasts() {
  const list = useSyncExternalStore(
    (l) => (tl.add(l), () => tl.delete(l)),
    () => toasts,
  );
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          className={cx(
            'pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg',
            t.tone === 'success' && 'bg-emerald-600',
            t.tone === 'error' && 'bg-red-600',
            t.tone === 'info' && 'bg-slate-800',
          )}
        >
          <span>{t.text}</span>
          {t.action && (
            <button
              className="rounded-lg bg-white/20 px-2 py-1 text-xs uppercase hover:bg-white/30"
              onClick={() => {
                t.action!.run();
                toasts = toasts.filter((x) => x.id !== t.id);
                tl.forEach((l) => l());
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Spinner() {
  return <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-brand" role="status" aria-label="Lädt" />;
}
