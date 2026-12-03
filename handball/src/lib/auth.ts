import { useSyncExternalStore } from 'react';
import { api, SHARE_KEY } from './api';
import { clearLocalData, pull, setSyncRole, startAutoSync, push } from './sync';
import type { Coach } from '../../shared/types';

export type Role = 'admin' | 'coach' | 'viewer' | null;

export interface AuthState {
  loaded: boolean;
  role: Role;
  user: Coach | null;
  needsSetup: boolean;
  setupEnabled: boolean;
  offline: boolean;
}

let state: AuthState = { loaded: false, role: null, user: null, needsSetup: false, setupEnabled: false, offline: false };
const listeners = new Set<() => void>();
function set(patch: Partial<AuthState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  setSyncRole(state.role);
  if (state.role) localStorage.setItem('hb_role', JSON.stringify({ role: state.role, user: state.user }));
}
export const authStore = { get: () => state, subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)) };
export const useAuth = () => useSyncExternalStore(authStore.subscribe, authStore.get);
export const isCoach = (r: Role) => r === 'admin' || r === 'coach';

export async function loadAuth() {
  try {
    const s = await api<{ needsSetup: boolean; setupEnabled: boolean; role: Role; user: Coach | null }>('/api/auth/status');
    if (!s.role && localStorage.getItem(SHARE_KEY)) {
      // Token ungültig / widerrufen
      localStorage.removeItem(SHARE_KEY);
    }
    set({ loaded: true, offline: false, role: s.role, user: s.user, needsSetup: s.needsSetup, setupEnabled: s.setupEnabled });
    if (!s.role) localStorage.removeItem('hb_role');
  } catch {
    // Offline: zuletzt bekannte Rolle verwenden (der Server prüft beim Synchronisieren erneut)
    const cached = localStorage.getItem('hb_role');
    const c = cached ? (JSON.parse(cached) as { role: Role; user: Coach | null }) : null;
    set({ loaded: true, offline: true, role: c?.role ?? null, user: c?.user ?? null });
  }
  if (state.role) {
    startAutoSync();
    void push().then(() => pull());
  }
}

export async function login(email: string, password: string) {
  localStorage.removeItem(SHARE_KEY);
  await api('/api/auth/login', { method: 'POST', body: { email, password } });
  await loadAuth();
}

export async function setupFirst(body: { code: string; email: string; name: string; password: string; teamName: string }) {
  localStorage.removeItem(SHARE_KEY);
  await api('/api/auth/setup', { method: 'POST', body });
  await loadAuth();
}

export async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch {
    /* offline */
  }
  localStorage.removeItem('hb_role');
  await clearLocalData();
  set({ role: null, user: null });
}

export async function applyShareToken(token: string) {
  localStorage.setItem(SHARE_KEY, token);
  await loadAuth();
}

export async function leaveShare() {
  localStorage.removeItem(SHARE_KEY);
  localStorage.removeItem('hb_role');
  await clearLocalData();
  set({ role: null, user: null });
}
