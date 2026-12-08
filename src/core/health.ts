import type { State } from './types';
import { addDays } from './dates';
import { exerciseOf } from './exercise';

/**
 * נתוני בריאות (צעדים, אנרגיה פעילה) מגיעים מקיצור באייפון. כאן מחשבים מהם כמה שרפת ביום:
 * מנוחה ועיכול (BMR ×1.2, לפי הפרופיל והמשקל האחרון) + תנועה. בלי שעון אין "אנרגיה פעילה" אמיתית, אז מעריכים אותה מהצעדים.
 * כל מספר כאן הערכה, ומוצג ככזה.
 */
const KCAL_PER_STEP_KG = 0.0005; // ≈ 0.035 קל׳ לצעד למי ששוקל 70 ק״ג
const LIVING = 1.2; // מנוחה + עיכול ותנועה יומיומית שהצעדים לא תופסים (כמו מקדם "יושבני")
const BASE_DAYS = 14;
const BASE_MIN = 3;

const calToday = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const weightNow = (s: State): number => [...s.weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.kg ?? s.settings.profile.weightKg;

/** שריפה במנוחה ביממה שלמה (Mifflin-St Jeor) */
export function restKcal(s: State): number {
  const p = s.settings.profile;
  return Math.round((10 * weightNow(s) + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'f' ? -161 : 5)) * (p.calib?.f ?? 1));
}

export const hasHealth = (s: State, date: string): boolean => {
  const h = s.health?.[date];
  return !!h && (h.steps !== undefined || h.active !== undefined);
};

/** תנועה ביום: אנרגיה פעילה אמיתית אם יש, אחרת הערכה מהצעדים */
export function activeOf(s: State, date: string): { k: number; est: boolean } | null {
  const h = s.health?.[date];
  if (!h) return null;
  if (h.active !== undefined && h.active > 0) return { k: Math.round(h.active), est: false };
  if (h.steps !== undefined) return { k: Math.round(h.steps * KCAL_PER_STEP_KG * weightNow(s)), est: true };
  return null;
}

/** "הרגיל שלך": ממוצע התנועה בימים שלפני. צריך לפחות 3 ימים עם נתונים */
export function baselineOf(s: State, date: string): { active: number; steps: number; n: number } | null {
  let a = 0, st = 0, n = 0;
  for (let i = 1; i <= BASE_DAYS; i++) {
    const d = addDays(date, -i);
    const x = activeOf(s, d);
    if (!x || x.k <= 0) continue;
    a += x.k; st += s.health[d]?.steps ?? 0; n++;
  }
  return n >= BASE_MIN ? { active: a / n, steps: st / n, n } : null;
}

/** תוספת לקלוריות היום בגלל תנועה מעל הרגיל שלך. אף פעם לא מורידה את היעד, והיעד לא יורד באמצע היום */
export function adjustOf(s: State, date: string): number {
  const cfg = s.settings.health;
  if (!cfg?.on || !cfg.adjust) return 0;
  const cur = activeOf(s, date);
  const base = baselineOf(s, date);
  if (!cur || !base) return 0;
  const extra = (cur.k - base.active) * (Math.max(0, Math.min(100, cfg.eatBack)) / 100);
  return extra < 30 ? 0 : Math.min(600, Math.round(extra / 10) * 10);
}

/**
 * כמה שרפת: מנוחה ועיכול + תנועה (צעדים או אנרגיה פעילה) + פעילות ואימונים שסימנת.
 * אם יש שעון שכבר סופר אימונים בתוך האנרגיה הפעילה (health.watch) ויש אנרגיה פעילה אמיתית, האימונים לא מתווספים שוב.
 * להיום, המנוחה היא החלק היחסי של היממה עד עכשיו (total), ו-full הוא הצפי לכל היום.
 */
export function burnOf(s: State, date: string, now = new Date()): { rest: number; active: number; steps?: number; total: number; full: number; est: boolean; partial: boolean; exercise: number; exCounted: boolean; noSteps: boolean } | null {
  const a = activeOf(s, date);
  const ex = exerciseOf(s, date);
  if (!a && !ex.k) return null;
  const watch = !!s.settings.health?.watch && !!a && !a.est;
  const exCounted = !watch;
  const partial = date === calToday();
  const frac = partial ? Math.min(1, (now.getHours() * 60 + now.getMinutes()) / 1440) : 1;
  const restFull = Math.round(restKcal(s) * LIVING);
  const rest = Math.round(restFull * frac);
  const active = (a?.k ?? 0) + (exCounted ? ex.k : 0);
  return { rest, active, total: rest + active, full: restFull + active, est: a ? a.est : true, steps: s.health?.[date]?.steps, partial, exercise: ex.k, exCounted, noSteps: !a };
}

/** השוואה לשבוע האחרון: ממוצע צעדים, שרפה מול אכילה, והערכת שינוי משקל. ימים שלא נספרים לא נכנסים */
export function weekHealth(s: State, today: string, eatenOf: (d: string) => number | null) {
  const days: { d: string; steps: number | null; burn: number | null; eaten: number | null }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const b = burnOf(s, d);
    days.push({ d, steps: s.health?.[d]?.steps ?? null, burn: b && !b.partial ? b.total : null, eaten: eatenOf(d) });
  }
  const st = days.filter((x) => x.steps !== null && x.steps > 0);
  const pair = days.filter((x) => x.burn !== null && x.eaten !== null && x.eaten > 0);
  const avgSteps = st.length ? Math.round(st.reduce((a, x) => a + (x.steps as number), 0) / st.length) : null;
  const avgBurn = pair.length ? Math.round(pair.reduce((a, x) => a + (x.burn as number), 0) / pair.length) : null;
  const avgEaten = pair.length ? Math.round(pair.reduce((a, x) => a + (x.eaten as number), 0) / pair.length) : null;
  const bal = avgBurn !== null && avgEaten !== null ? avgEaten - avgBurn : null;
  return { days, avgSteps, avgBurn, avgEaten, bal, balDays: pair.length, kgWeek: bal === null ? null : (bal * 7) / 7700 };
}
