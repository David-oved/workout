import type { State } from './types';
import { dayInfo } from './calc';
import { addDays, weekStart } from './dates';

/**
 * מגמות למסך ההתקדמות לפי שבועות קלנדריים (ראשון עד שבת), כמו בלוח השנה:
 * השבוע הנוכחי מול השבוע שלפניו, בשפה פשוטה (עלה, ירד, בערך אותו דבר).
 * רק ימים שהסתיימו נכנסים לממוצע (והיום עצמו רק אם אין עדיין שום יום שהסתיים).
 * ביום ראשון בבוקר, כשעוד אין יום שהסתיים, מציגים את שבוע שעבר מול זה שלפניו (offset = 1).
 */
export type Metric = 'k' | 'p' | 'steps' | 'w';

export interface Pt { d: string; v: number | null; target?: number; off?: boolean; today?: boolean; future?: boolean }
export interface Trend {
  cur: number | null; // ממוצע השבוע המוצג
  prev: number | null; // ממוצע השבוע שלפניו
  n: number; // כמה ימים נכנסו לממוצע
  pct: number | null; // שינוי באחוזים מול הקודם
  targetAvg: number | null; // ממוצע היעד באותם ימים (קלוריות/חלבון)
  offset: 0 | 1; // 0 = השבוע, 1 = שבוע שעבר
}

export function dayValue(s: State, d: string, m: 'k' | 'p' | 'steps'): number | null {
  if (m === 'steps') { const v = s.health?.[d]?.steps; return v && v > 0 ? v : null; }
  const i = dayInfo(s, d);
  return i.tracked && i.entries.length ? i.eaten[m] : null;
}

/** 7 ימי השבוע (ראשון עד שבת) שמרוחקים `off` שבועות אחורה */
export const weekDates = (today: string, off: number): string[] => {
  const st = addDays(weekStart(today), -7 * off);
  return Array.from({ length: 7 }, (_, i) => addDays(st, i));
};

/** עמודות לשבוע שלם: ימים שעוד לא הגיעו מסומנים כ-future */
export function series(s: State, today: string, m: 'k' | 'p' | 'steps', off = 0): Pt[] {
  return weekDates(today, off).map((d) => {
    const i = dayInfo(s, d);
    const future = d > today;
    return { d, v: future ? null : dayValue(s, d, m), target: m === 'steps' || future ? undefined : i.target[m], off: m !== 'steps' && !future && !i.tracked, today: d === today, future };
  });
}

function avg(list: number[]): number | null { return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null; }

/** ממוצע שבוע: ימים שהסתיימו בלבד (ואם אין, היום עצמו) */
export function weekAvg(s: State, today: string, m: 'k' | 'p' | 'steps', off: number): { v: number | null; n: number; target: number | null } {
  const dates = weekDates(today, off);
  const collect = (list: string[]) => {
    const vals: number[] = [], tg: number[] = [];
    for (const d of list) {
      const v = dayValue(s, d, m);
      if (v === null) continue;
      vals.push(v);
      if (m !== 'steps') tg.push(dayInfo(s, d).target[m]);
    }
    return { v: avg(vals), n: vals.length, target: avg(tg) };
  };
  const done = collect(dates.filter((d) => d < today));
  if (done.n > 0 || off > 0) return done;
  return collect(dates.filter((d) => d === today));
}

export function trendOf(s: State, today: string, m: 'k' | 'p' | 'steps'): Trend {
  let offset: 0 | 1 = 0;
  let cur = weekAvg(s, today, m, 0);
  // השבוע הנוכחי עוד ריק (למשל ביום ראשון בבוקר): מציגים את שבוע שעבר
  if (cur.n === 0) { cur = weekAvg(s, today, m, 1); offset = 1; }
  const prev = weekAvg(s, today, m, offset + 1);
  const pct = cur.v !== null && prev.v !== null && prev.v > 0 && prev.n >= 2 && cur.n >= 1 ? ((cur.v - prev.v) / prev.v) * 100 : null;
  return { cur: cur.v, prev: prev.v, n: cur.n, pct, targetAvg: cur.target, offset };
}

/** 4 שבועות מהישן לחדש, לתצוגת "4 שבועות" */
export function monthBars(s: State, today: string, m: 'k' | 'p' | 'steps'): { label: string; v: number | null; target: number | null }[] {
  const names = ['לפני 3 שב׳', 'לפני 2 שב׳', 'שבוע שעבר', 'השבוע'];
  return [3, 2, 1, 0].map((off, idx) => {
    const w = weekAvg(s, today, m, off);
    return { label: names[idx], v: w.v, target: w.target };
  });
}

/** שינוי משקל ב-28 הימים האחרונים (ק״ג), או null אם אין שתי שקילות */
export function weightChange(s: State, today: string): { kg: number; from: string } | null {
  const all = [...s.weights].sort((a, b) => a.date.localeCompare(b.date));
  const last = all.at(-1);
  if (!last) return null;
  const from = addDays(today, -28);
  const past = all.filter((w) => w.date >= from && w.date < last.date);
  const ref = past[0];
  return ref ? { kg: last.kg - ref.kg, from: ref.date } : null;
}
