import type { Entry, Macros, Profile, State, TargetKey } from './types';
import { targetsOf } from './goal';
import { dow } from './dates';
import { isTracked } from './tracking';
import { adjustOf } from './health';

export const ZERO: Macros = { k: 0, p: 0, c: 0, f: 0 };

export const sum = (list: Macros[]): Macros =>
  list.reduce((a, e) => ({ k: a.k + e.k, p: a.p + e.p, c: a.c + e.c, f: a.f + e.f }), { ...ZERO });

export const scale = (m: Macros, x: number): Macros => ({
  k: Math.round(m.k * x),
  p: Math.round(m.p * x),
  c: Math.round(m.c * x),
  f: Math.round(m.f * x),
});

export function dayInfo(s: State, date: string) {
  const place = s.settings.places[dow(date)] ?? 'home';
  const workouts = s.workouts.filter((w) => w.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const training = workouts.some((w) => w.status !== 'skipped');
  const key = `${place}-${training ? 'train' : 'rest'}` as TargetKey;
  const baseTarget = s.settings.targets[key];
  // תנועה מעל הרגיל שלך מוסיפה קלוריות (כל התוספת לפחמימה). ביום חופש מספירה אין יעד, ולכן אין תוספת
  const bonus = isTracked(s, date) ? adjustOf(s, date) : 0;
  const target = bonus ? { ...baseTarget, k: baseTarget.k + bonus, c: baseTarget.c + Math.round(bonus / 4) } : baseTarget;
  const entries = s.entries.filter((e) => e.date === date).sort((a, b) => a.ts - b.ts);
  const eaten = sum(entries);
  return { place, training, key, target, baseTarget, bonus, entries, eaten, workouts, tracked: isTracked(s, date) };
}

/** חישוב יעדים מוצע לפי המטרה (עלייה, חיטוב, שמירה): המנוע ב-goal.ts. התוצאה הערכה, לא תחליף לתזונאי. */
export function suggestTargets(p: Profile): Record<TargetKey, Macros> {
  return targetsOf(p);
}

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export function recentFoods(entries: Entry[], limit = 14) {
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const e of [...entries].sort((a, b) => b.ts - a.ts)) {
    if (seen.has(e.name)) continue;
    seen.add(e.name);
    out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}
