import type { State } from './types';
import { dayInfo } from './calc';
import { addDays } from './dates';

/**
 * מגמות למסך ההתקדמות: ממוצעים של 7 ימים אחרונים מול 7 הימים שלפניהם, בשפה פשוטה (עלה, ירד, בערך אותו דבר).
 * ימים שלא נספרים או בלי נתונים לא נכנסים לממוצע, והיום הנוכחי נכנס רק אם אין שום יום שהסתיים.
 */
export type Metric = 'k' | 'p' | 'steps' | 'w';

export interface Pt { d: string; v: number | null; target?: number; off?: boolean; today?: boolean }
export interface Trend {
  cur: number | null; // ממוצע 7 ימים אחרונים
  prev: number | null; // 7 הימים שלפני
  n: number; // כמה ימים נכנסו לממוצע
  pct: number | null; // שינוי באחוזים מול הקודם
  targetAvg: number | null; // ממוצע היעד באותם ימים (קלוריות/חלבון)
}

export function dayValue(s: State, d: string, m: 'k' | 'p' | 'steps'): number | null {
  if (m === 'steps') { const v = s.health?.[d]?.steps; return v && v > 0 ? v : null; }
  const i = dayInfo(s, d);
  return i.tracked && i.entries.length ? i.eaten[m] : null;
}

/** 7 הימים האחרונים כולל היום, לעמודות */
export function series(s: State, today: string, m: 'k' | 'p' | 'steps', n = 7): Pt[] {
  return Array.from({ length: n }, (_, idx) => {
    const d = addDays(today, -(n - 1 - idx));
    const i = dayInfo(s, d);
    return { d, v: dayValue(s, d, m), target: m === 'steps' ? undefined : i.target[m], off: m !== 'steps' && !i.tracked, today: d === today };
  });
}

function avg(list: number[]): number | null { return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null; }

/** ממוצע לחלון של 7 ימים שמסתיים `endAgo` ימים לפני היום (1 = אתמול) */
export function windowAvg(s: State, today: string, m: 'k' | 'p' | 'steps', endAgo: number): { v: number | null; n: number; target: number | null } {
  const vals: number[] = [], tg: number[] = [];
  for (let i = endAgo; i < endAgo + 7; i++) {
    const d = addDays(today, -i);
    const v = dayValue(s, d, m);
    if (v === null) continue;
    vals.push(v);
    if (m !== 'steps') tg.push(dayInfo(s, d).target[m]);
  }
  return { v: avg(vals), n: vals.length, target: avg(tg) };
}

export function trendOf(s: State, today: string, m: 'k' | 'p' | 'steps'): Trend {
  let cur = windowAvg(s, today, m, 1);
  // רק היום הוזן עד עכשיו: מציגים אותו, כדי שהמסך לא יהיה ריק ביום הראשון
  if (cur.n === 0) { const v = dayValue(s, today, m); if (v !== null) cur = { v, n: 1, target: m === 'steps' ? null : dayInfo(s, today).target[m] }; }
  const prev = windowAvg(s, today, m, 8);
  const pct = cur.v !== null && prev.v !== null && prev.v > 0 && prev.n >= 2 && cur.n >= 2 ? ((cur.v - prev.v) / prev.v) * 100 : null;
  return { cur: cur.v, prev: prev.v, n: cur.n, pct, targetAvg: cur.target };
}

/** 4 שבועות (חלונות של 7 ימים) מהישן לחדש, לתצוגת "חודש" */
export function monthBars(s: State, today: string, m: 'k' | 'p' | 'steps'): { label: string; v: number | null; target: number | null }[] {
  const names = ['לפני 3 שב׳', 'לפני 2 שב׳', 'שבוע שעבר', 'השבוע'];
  return [3, 2, 1, 0].map((i, idx) => {
    const w = windowAvg(s, today, m, 1 + i * 7);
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
