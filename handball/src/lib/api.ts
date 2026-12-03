// Fetch-Wrapper für die API. Trainer authentifizieren sich per HttpOnly-Cookie,
// Spieler per Freigabe-Token (Header X-Share-Token).

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const SHARE_KEY = 'hb_share_token';
export const getShareToken = () => localStorage.getItem(SHARE_KEY);

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-HB': '1' };
  const share = getShareToken();
  if (share) headers['X-Share-Token'] = share;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: 'same-origin',
      signal: ctrl.signal,
    });
  } catch {
    throw new ApiError(0, 'Keine Verbindung zum Server');
  } finally {
    clearTimeout(timer);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* leer */
  }
  if (!res.ok) {
    const j = json as { error?: string; details?: unknown } | null;
    throw new ApiError(res.status, j?.error || `Fehler ${res.status}`, j?.details);
  }
  return json as T;
}
