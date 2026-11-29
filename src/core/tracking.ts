import type { State } from './types';
import { dow } from './dates';

/**
 * ימים שסופרים: ברירת מחדל כל הימים. ימי חופש מספירה (למשל שישי ושבת) נקבעים בהגדרות לפי יום בשבוע,
 * ואפשר לשנות תאריך בודד (לספור יום חופש, או לא לספור יום רגיל, למשל חג).
 * יום שלא סופרים: בלי עיגול קלוריות, בלי יעדים, בלי תזכורות ובלי כניסה לסטטיסטיקה, אבל אוכל שנרשם בו נשמר ביומן.
 */
export const isOffByRule = (s: State, date: string): boolean => (s.settings.offDays ?? []).includes(dow(date));

export function isTracked(s: State, date: string): boolean {
  const o = s.dayOverride?.[date];
  return o !== undefined ? o : !isOffByRule(s, date);
}

/** כמה ימים בשבוע סופרים */
export const trackedPerWeek = (s: State): number => 7 - new Set((s.settings.offDays ?? []).filter((d) => d >= 0 && d <= 6)).size;
