import type { State } from './types';
import { dayInfo } from './calc';
import { addDays, dateKey, parseKey, weekStart, DAY_NAMES, dow } from './dates';
import { burnOf } from './health';
import { EXERCISES } from '../data/exercises';

/**
 * נתונים למסך ההתקדמות: תקופה (שבוע, חודש, 3 חודשים, שנה) שאפשר לדפדף בה אחורה,
 * עמודות לפי תקופה, ממוצעים והשוואה לתקופה שלפני, ותובנות. הכל נגזר מהנתונים הקיימים, בלי לשמור כלום.
 * רק ימים שהסתיימו נכנסים לממוצע (והיום עצמו רק אם אין עדיין יום שהסתיים), וימי חופש מספירה לא נכנסים בכלל.
 */
export type Range = 'w' | 'm' | '3m' | 'y';
export type Metric = 'k' | 'p' | 'c' | 'f' | 'steps' | 'w';
export type DayMetric = Exclude<Metric, 'w'>;

export const MON_S = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
export const MON_L = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
/** 5 בדצמ׳ */
export const dmShort = (k: string) => { const d = parseKey(k); return `${d.getDate()} ב${MON_S[d.getMonth()]}`; };
/** יום ג׳ 25 בנוב׳ */
export const dayFull = (k: string) => `יום ${DAY_NAMES[dow(k)]} ${dmShort(k)}`;

export interface BucketDef { key: string; start: string; end: string; label: string; short: string; isDay: boolean }
export interface Period { range: Range; offset: number; start: string; end: string; title: string; label: string; buckets: BucketDef[] }
export interface Bucket extends BucketDef { v: number | null; n: number; target: number | null; future: boolean; today: boolean; off: boolean }

const monthsBack = (today: string, n: number) => { const d = parseKey(today); d.setDate(1); d.setMonth(d.getMonth() - n); return d; };
const eachDay = (a: string, b: string): string[] => { const out: string[] = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };

export function periodOf(range: Range, offset: number, today: string): Period {
  if (range === 'w') {
    const start = addDays(weekStart(today), -7 * offset);
    const end = addDays(start, 6);
    return {
      range, offset, start, end,
      title: offset === 0 ? 'השבוע' : offset === 1 ? 'שבוע שעבר' : `לפני ${offset} שבועות`,
      label: `${dmShort(start)} – ${dmShort(end)}`,
      buckets: eachDay(start, end).map((d) => ({ key: d, start: d, end: d, label: dayFull(d), short: ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'][dow(d)], isDay: true })),
    };
  }
  if (range === 'm') {
    const first = monthsBack(today, offset);
    const start = dateKey(first);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const end = dateKey(last);
    return {
      range, offset, start, end,
      title: offset === 0 ? 'החודש' : offset === 1 ? 'חודש שעבר' : `${MON_L[first.getMonth()]} ${first.getFullYear()}`,
      label: `${MON_L[first.getMonth()]} ${first.getFullYear()}`,
      buckets: eachDay(start, end).map((d) => ({ key: d, start: d, end: d, label: dayFull(d), short: String(parseKey(d).getDate()), isDay: true })),
    };
  }
  if (range === '3m') {
    const lastWs = addDays(weekStart(today), -7 * 13 * offset);
    const start = addDays(lastWs, -7 * 12);
    const end = addDays(lastWs, 6);
    const buckets: BucketDef[] = [];
    let prevMonth = -1;
    for (let i = 0; i < 13; i++) {
      const s = addDays(start, i * 7);
      const e = addDays(s, 6);
      const mo = parseKey(s).getMonth();
      buckets.push({ key: s, start: s, end: e, label: `שבוע ${dmShort(s)} – ${dmShort(e)}`, short: mo !== prevMonth ? MON_S[mo] : '', isDay: false });
      prevMonth = mo;
    }
    return { range, offset, start, end, title: offset === 0 ? '3 חודשים אחרונים' : `3 חודשים, לפני ${offset * 3} חודשים`, label: `${dmShort(start)} – ${dmShort(end)}`, buckets };
  }
  const year = parseKey(today).getFullYear() - offset;
  const buckets: BucketDef[] = Array.from({ length: 12 }, (_, m) => {
    const s = dateKey(new Date(year, m, 1));
    const e = dateKey(new Date(year, m + 1, 0));
    return { key: s, start: s, end: e, label: `${MON_L[m]} ${year}`, short: String(m + 1), isDay: false };
  });
  return { range, offset, start: `${year}-01-01`, end: `${year}-12-31`, title: offset === 0 ? 'השנה' : String(year), label: String(year), buckets };
}

/** ערך של יום: אכילה (רק יום שנספר ושיש בו רישום) או צעדים */
export function dayVal(s: State, d: string, m: DayMetric): number | null {
  if (m === 'steps') { const v = s.health?.[d]?.steps; return v && v > 0 ? v : null; }
  const i = dayInfo(s, d);
  return i.tracked && i.entries.length ? i.eaten[m] : null;
}

const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

interface DayPt { d: string; v: number; target: number | null }
/** ימים עם ערך בטווח: ימים שהסתיימו, ואם אין אף אחד, היום עצמו */
function valuedDays(s: State, m: DayMetric, a: string, b: string, today: string): DayPt[] {
  const pick = (list: string[]) => {
    const out: DayPt[] = [];
    for (const d of list) {
      const v = dayVal(s, d, m);
      if (v === null) continue;
      out.push({ d, v, target: m === 'steps' ? null : dayInfo(s, d).target[m] });
    }
    return out;
  };
  const days = eachDay(a, b).filter((d) => d <= today);
  const done = pick(days.filter((d) => d < today));
  return done.length ? done : pick(days.filter((d) => d === today));
}

export function buckets(s: State, p: Period, m: DayMetric, today: string): Bucket[] {
  return p.buckets.map((b) => {
    const future = b.start > today;
    const days = future ? [] : valuedDays(s, m, b.start, b.end, today);
    const v = avg(days.map((x) => x.v));
    const tg = avg(days.filter((x) => x.target !== null).map((x) => x.target as number));
    const off = b.isDay && !future && m !== 'steps' && !dayInfo(s, b.start).tracked;
    return { ...b, v, n: days.length, target: tg, future, today: b.start <= today && b.end >= today, off };
  });
}

export interface Summary {
  avg: number | null; n: number; targetAvg: number | null;
  prev: number | null; prevN: number; pct: number | null;
  tracked: number; // כמה ימים שהסתיימו נספרים בתקופה (שיכלו להיות מתועדים)
  good: number; // כמה מהם בטווח היעד
  max: DayPt | null; min: DayPt | null; total: number;
}

/** האם יום נחשב "בטווח": קלוריות ±8%, חלבון לפחות 90% מהיעד, פחמימה ושומן ±15% */
export function inRange(m: DayMetric, v: number, target: number | null): boolean {
  if (target === null || target <= 0) return false;
  const r = v / target;
  return m === 'k' ? r >= 0.92 && r <= 1.08 : m === 'p' ? r >= 0.9 : m === 'steps' ? false : r >= 0.85 && r <= 1.15;
}

export function summary(s: State, p: Period, m: DayMetric, today: string): Summary {
  const cur = valuedDays(s, m, p.start, p.end, today);
  const pp = periodOf(p.range, p.offset + 1, today);
  const prev = valuedDays(s, m, pp.start, pp.end, today);
  const a = avg(cur.map((x) => x.v)), pa = avg(prev.map((x) => x.v));
  const days = eachDay(p.start, p.end).filter((d) => d < today);
  const tracked = m === 'steps' ? days.length : days.filter((d) => dayInfo(s, d).tracked).length;
  const sorted = [...cur].sort((x, y) => x.v - y.v);
  return {
    avg: a, n: cur.length, targetAvg: avg(cur.filter((x) => x.target !== null).map((x) => x.target as number)),
    prev: pa, prevN: prev.length,
    pct: a !== null && pa !== null && pa > 0 && prev.length >= 2 ? ((a - pa) / pa) * 100 : null,
    tracked, good: cur.filter((x) => inRange(m, x.v, x.target)).length,
    max: sorted.at(-1) ?? null, min: sorted[0] ?? null, total: cur.reduce((t, x) => t + x.v, 0),
  };
}

// ---------- משקל ----------
export interface WPoint { d: string; kg: number; trend: number }
export interface WeightView { pts: WPoint[]; change: number | null; perWeek: number | null; days: number }
const WSPAN: Record<Range, number> = { w: 56, m: 90, '3m': 180, y: 365 };

/** מגמה מוחלקת (EMA) על כל השקילות, ואז חיתוך לחלון של התקופה */
export function weightView(s: State, p: Period, today: string): WeightView {
  const all = [...s.weights].sort((a, b) => a.date.localeCompare(b.date));
  let t = all[0]?.kg ?? 0;
  const withTrend = all.map((w, i) => { t = i === 0 ? w.kg : t + 0.3 * (w.kg - t); return { d: w.date, kg: w.kg, trend: t }; });
  const end = p.end > today ? today : p.end;
  const from = addDays(end, -WSPAN[p.range]);
  const pts = withTrend.filter((x) => x.d >= from && x.d <= end);
  const first = pts[0], last = pts.at(-1);
  const days = first && last ? Math.round((parseKey(last.d).getTime() - parseKey(first.d).getTime()) / 86400_000) : 0;
  return {
    pts,
    change: first && last && pts.length >= 2 ? last.kg - first.kg : null,
    perWeek: first && last && pts.length >= 3 && days >= 10 ? ((last.trend - first.trend) / days) * 7 : null,
    days,
  };
}

// ---------- עקביות ----------
export type HeatTone = 'good' | 'near' | 'off' | 'none' | 'rest' | 'future';
export interface HeatCell { d: string; tone: HeatTone; today: boolean }
/** עד 12 שבועות (עמודות) × 7 ימים, אבל רק מהשבוע הראשון שיש בו תיעוד (לפחות 5), כדי שלא יהיה ים אפור של ימים שלפני שהתחלת.
 *  ירוק = בטווח היעד, כתום = רחוק, אפור = לא תועד */
export function heatmap(s: State, today: string): HeatCell[][] {
  const cur = weekStart(today);
  let weeks = 5;
  for (let w = 11; w >= 0; w--) {
    const ws = addDays(cur, -7 * w);
    if (Array.from({ length: 7 }, (_, i) => addDays(ws, i)).some((d) => d <= today && dayInfo(s, d).entries.length > 0)) { weeks = Math.max(5, w + 1); break; }
  }
  const start = addDays(cur, -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, w * 7 + i);
      if (d > today) return { d, tone: 'future' as HeatTone, today: false };
      const info = dayInfo(s, d);
      if (!info.tracked) return { d, tone: 'rest' as HeatTone, today: d === today };
      if (!info.entries.length) return { d, tone: 'none' as HeatTone, today: d === today };
      const r = info.eaten.k / info.target.k;
      return { d, tone: (r >= 0.92 && r <= 1.08 ? 'good' : r >= 0.8 && r <= 1.2 ? 'near' : 'off') as HeatTone, today: d === today };
    }),
  );
}

// ---------- איזון אכילה מול שרפה ----------
export function balance(s: State, p: Period, today: string) {
  const days = eachDay(p.start, p.end).filter((d) => d < today);
  const rows = days.map((d) => ({ e: dayVal(s, d, 'k'), b: burnOf(s, d)?.total ?? null })).filter((x): x is { e: number; b: number } => x.e !== null && x.b !== null);
  if (rows.length < 3) return null;
  const e = rows.reduce((t, x) => t + x.e, 0) / rows.length;
  const b = rows.reduce((t, x) => t + x.b, 0) / rows.length;
  return { eaten: e, burn: b, bal: e - b, kgWeek: ((e - b) * 7) / 7700, n: rows.length };
}

// ---------- תובנות ----------
/** באיזה יום בשבוע אתה סוטה מהיעד, לפי 8 השבועות האחרונים */
export function weekdayPattern(s: State, today: string): { day: string; pct: number; kind: 'under' | 'over' } | null {
  const sums = Array.from({ length: 7 }, () => ({ r: 0, n: 0 }));
  for (let i = 1; i <= 56; i++) {
    const d = addDays(today, -i);
    const info = dayInfo(s, d);
    if (!info.tracked || !info.entries.length) continue;
    const x = sums[dow(d)];
    x.r += info.eaten.k / info.target.k; x.n++;
  }
  const rows = sums.map((x, i) => ({ i, r: x.n >= 3 ? x.r / x.n : null })).filter((x): x is { i: number; r: number } => x.r !== null);
  if (rows.length < 4) return null;
  const worst = [...rows].sort((a, b) => Math.abs(b.r - 1) - Math.abs(a.r - 1))[0];
  const dev = worst.r - 1;
  if (Math.abs(dev) < 0.12) return null;
  return { day: DAY_NAMES[worst.i], pct: Math.round(Math.abs(dev) * 100), kind: dev < 0 ? 'under' : 'over' };
}

// ---------- אימונים ----------
const GROUP = new Map(EXERCISES.map((e) => [e.name, e.group as string]));
/** כמה סטים כל קבוצת שריר קיבלה בתקופה */
export function setsByGroup(s: State, a: string, b: string): { group: string; sets: number }[] {
  const m = new Map<string, number>();
  for (const se of s.sessions) {
    if (se.date < a || se.date > b) continue;
    for (const ex of se.exercises) {
      const g = ex.group ?? GROUP.get(ex.name) ?? 'אחר';
      m.set(g, (m.get(g) ?? 0) + ex.sets.length);
    }
  }
  return [...m.entries()].map(([group, sets]) => ({ group, sets })).sort((x, y) => y.sets - x.sets);
}

export function workoutsIn(s: State, a: string, b: string) {
  const list = s.workouts.filter((w) => w.date >= a && w.date <= b && w.status !== 'skipped');
  return { list, done: list.filter((w) => w.status === 'done').length };
}

/** כמה תקופות אחורה צריך כדי להגיע לתאריך (לצלילה מעמודה שבועית או חודשית) */
export function offsetFor(range: 'w' | 'm', date: string, today: string): number {
  if (range === 'w') return Math.max(0, Math.round((parseKey(weekStart(today)).getTime() - parseKey(weekStart(date)).getTime()) / (7 * 86400_000)));
  const a = parseKey(today), b = parseKey(date);
  return Math.max(0, (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth());
}
