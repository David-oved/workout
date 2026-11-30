import { store, update } from '../core/state';
import { PUSH_URL } from '../push/config';
import type { HealthDay } from '../core/types';
import { createStore } from '../core/store';

/**
 * נתוני בריאות: קיצור באייפון קורא צעדים ואנרגיה פעילה מאפליקציית "בריאות" ושולח ל-Worker (/hput),
 * והאפליקציה מושכת אותם כאן (/health). אותו מפתח אישי כמו שאר הקיצורים.
 */
const TOKEN = 'wo:siri-token';
const tok = () => { try { return localStorage.getItem(TOKEN); } catch { return null; } };
const base = () => `${PUSH_URL}/siri/${tok() ?? ''}`;

export const healthUrl = () => `${base()}/hput`;
export const healthState = createStore({ busy: false, at: 0, msg: '' });

let busy = false;
export async function syncHealth(manual = false): Promise<boolean> {
  if (busy || !tok() || !PUSH_URL) return false;
  if (!manual && !store.get().settings.health?.on) return false;
  busy = true;
  if (manual) healthState.set((s) => ({ ...s, busy: true, msg: '' }));
  try {
    const r = await fetch(`${base()}/health`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { days?: Record<string, { steps?: number; active?: number; at?: number }> };
    const cur = store.get().health ?? {};
    const next: Record<string, HealthDay> = { ...cur };
    let changed = 0;
    for (const [d, v] of Object.entries(j.days ?? {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !v || typeof v !== 'object') continue;
      const steps = Number.isFinite(v.steps) ? Math.max(0, Math.round(v.steps as number)) : undefined;
      const active = Number.isFinite(v.active) ? Math.max(0, Math.round(v.active as number)) : undefined;
      if (steps === undefined && active === undefined) continue;
      const old = cur[d];
      if (old && old.steps === steps && old.active === active) continue;
      next[d] = { ...(steps !== undefined ? { steps } : {}), ...(active !== undefined ? { active } : {}), at: typeof v.at === 'number' ? v.at : Date.now() };
      changed++;
    }
    if (changed) update((s) => ({ ...s, health: next }));
    healthState.set({ busy: false, at: Date.now(), msg: manual ? (changed ? 'התקבלו נתונים חדשים' : Object.keys(j.days ?? {}).length ? 'הכל מעודכן' : 'עוד לא הגיע שום נתון מהקיצור') : '' });
    return true;
  } catch {
    if (manual) healthState.set((s) => ({ ...s, busy: false, msg: 'הסנכרון נכשל. בדוק חיבור לאינטרנט.' }));
    return false;
  } finally { busy = false; }
}

export function startHealthSync() {
  void syncHealth();
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // חוזרים לאפליקציה: מרעננים אם עברו כמה דקות
    if (Date.now() - last > 2 * 60_000) { last = Date.now(); void syncHealth(); }
  });
  setInterval(() => { if (document.visibilityState === 'visible') { last = Date.now(); void syncHealth(); } }, 10 * 60_000);
}
