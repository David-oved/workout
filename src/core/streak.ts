import { addDays } from './dates';
import { isTracked } from './tracking';
import type { State } from './types';

/**
 * כמה ימים ברצף רשמת אוכל. אם עוד לא רשמת היום, הרצף של אתמול עדיין חי.
 * יום שלא סופרים לא שובר את הרצף ולא מוסיף אליו: מדלגים עליו.
 */
export function streakOf(s: State, today: string): number {
  const days = new Set(s.entries.map((e) => e.date));
  let d = today;
  // היום עוד לא נרשם (או שהוא יום חופש): הרצף מתחיל מאתמול
  if (!days.has(d) || !isTracked(s, d)) d = addDays(d, -1);
  let n = 0;
  for (let i = 0; i < 1500; i++) {
    if (isTracked(s, d)) {
      if (!days.has(d)) break;
      n++;
    }
    d = addDays(d, -1);
  }
  return n;
}
