export const DASH = '–';

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH;
  return v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' %';
}

/** Quote mit Anzahl der zugrunde liegenden Versuche, z. B. "62,5 % (5/8)". */
export function fmtPctOf(n: number, d: number, digits = 1): string {
  if (!d) return `${DASH} (0/0)`;
  return `${fmtPct((n / d) * 100, digits)} (${n}/${d})`;
}

export function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH;
  return v.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

export function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** Spielminute im üblichen Format: 0:00–0:59 = 1. Minute. */
export const gameMinute = (s: number) => Math.floor(s / 60) + 1;

export function fmtDate(iso: string, withTime = false): string {
  if (!iso) return DASH;
  const d = new Date(iso.length <= 10 ? iso + 'T00:00' : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}

export const fmtDiff = (n: number) => (n > 0 ? `+${n}` : String(n));

export const playerName = (p: { first_name: string; last_name: string; nickname?: string | null } | undefined, short = false) => {
  if (!p) return 'Unbekannt';
  if (short) return p.nickname || `${p.first_name.charAt(0)}. ${p.last_name}`;
  return `${p.first_name} ${p.last_name}`;
};
