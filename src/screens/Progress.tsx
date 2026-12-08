import { useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Settings as Cog, Scale, Check, Dumbbell, Sparkles, Trophy, TrendingUp, ChevronLeft, ChevronRight, ChevronDown, ArrowUp, ArrowDown, Minus, CalendarDays, Lightbulb, Flame, Footprints, Target, Gauge } from 'lucide-preact';
import { store } from '../core/state';
import { actions } from '../core/actions';
import { dayInfo, fmt } from '../core/calc';
import { DAY_NAMES, DAY_SHORT, dow, todayKey } from '../core/dates';
import { ui, setUi, toast, openAdd } from '../ui/ui';
import { Ring } from '../ui/components';
import { CountNum } from '../ui/anim';
import { aiState } from '../ai/gemini';
import { sendMessage } from '../ai/chat';
import { shiftTargets, weeklyReview } from '../core/review';
import { GOAL_LABEL, K, planOf } from '../core/goal';
import { CalibCard, hasCalibSuggestion } from './CalibCard';
import { streakOf } from '../core/streak';
import { e1rm } from '../data/exercises';
import { hold, openMenu } from '../ui/actmenu';
import { askAi as askAiHold } from '../ai/ask';
import { balance, buckets, dmShort, dayFull, heatmap, inRange, offsetFor, periodOf, setsByGroup, summary, weekdayPattern, weightView, workoutsIn, type Bucket, type DayMetric, type Metric, type Range, type Summary } from '../core/stats';

const UNIT: Record<Metric, string> = { k: 'קל׳', p: 'ג׳', c: 'ג׳', f: 'ג׳', steps: 'צעדים', w: 'ק״ג' };
const NAME: Record<Metric, string> = { k: 'קלוריות', p: 'חלבון', c: 'פחמימה', f: 'שומן', steps: 'צעדים', w: 'משקל' };
const RANGES: [Range, string][] = [['w', 'שבוע'], ['m', 'חודש'], ['3m', '3 חודשים'], ['y', 'שנה']];
type Tone = 'good' | 'warn' | 'mid';

const rd = (k: string, d: string): string => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const wr = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

/** מספר קצר: 2,720 ← 2.7K */
const cmpN = (v: number) => (v >= 10000 ? Math.round(v / 1000) + 'K' : v >= 1000 ? Math.round(v / 100) / 10 + 'K' : String(Math.round(v)));
/** גבול עליון "עגול" לציר */
const niceMax = (v: number) => {
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
};

interface Chg { dir: 'up' | 'down' | 'same'; text: string; good: boolean | null }
/** שינוי באחוזים מול התקופה הקודמת. goodUp: האם עלייה טובה (null = לא שופטים) */
function chg(pct: number | null, goodUp: boolean | null): Chg | null {
  if (pct === null) return null;
  const p = Math.round(Math.abs(pct));
  if (p < 3) return { dir: 'same', text: 'כמו הקודמת', good: null };
  const up = pct > 0;
  return { dir: up ? 'up' : 'down', text: `${p}% ${up ? 'יותר' : 'פחות'} מהקודמת`, good: goodUp === null ? null : up === goodUp };
}
function Chip({ c }: { c: Chg }) {
  const Ic = c.dir === 'up' ? ArrowUp : c.dir === 'down' ? ArrowDown : Minus;
  return <span class={'td ' + (c.good === true ? 'good' : c.good === false ? 'bad' : 'neu')}><Ic />{c.text}</span>;
}

/** צבע עמודה: ירוק קרוב ליעד, כתום רחוק ממנו */
const barTone = (m: DayMetric, v: number, target: number | null) => (m === 'steps' || target === null ? 'var(--accent)' : inRange(m, v, target) ? 'var(--accent)' : '#F5C26B');

/** משפט אחד, בשפה פשוטה, שאומר איך הולך: על עמודה שנבחרה או על כל התקופה */
function verdictFor(m: DayMetric, sm: Summary, b: Bucket | null): { tone: Tone; text: string } | null {
  if (b) {
    if (b.v === null || b.target === null) return null;
    const r = b.v / b.target, diff = Math.abs(b.v - b.target);
    if (m === 'steps') return null;
    if (m === 'k') return r >= 0.92 && r <= 1.08 ? { tone: 'good', text: 'מדויק על היעד' } : r < 0.92 ? { tone: 'warn', text: `חסרו ${fmt(diff)} קל׳` } : { tone: 'mid', text: `${fmt(diff)} קל׳ מעל היעד` };
    if (m === 'p') return r >= 0.9 ? { tone: 'good', text: 'עמדת ביעד החלבון' } : { tone: 'warn', text: `חסרו ${fmt(diff)} ג׳ חלבון` };
    return inRange(m, b.v, b.target) ? { tone: 'good', text: 'קרוב ליעד' } : { tone: 'warn', text: r < 1 ? 'מתחת ליעד' : 'מעל היעד' };
  }
  if (sm.n === 0 || sm.avg === null) return null;
  if (m === 'steps') return sm.pct === null ? null : sm.pct >= 10 ? { tone: 'good', text: 'יותר פעיל מהתקופה הקודמת' } : sm.pct <= -15 ? { tone: 'warn', text: 'פחות פעיל מהתקופה הקודמת' } : { tone: 'mid', text: 'בקצב הרגיל שלך' };
  const share = sm.n ? sm.good / sm.n : 0;
  const diff = sm.targetAvg ? Math.abs(sm.avg - sm.targetAvg) : 0;
  if (share >= 0.7) return { tone: 'good', text: `מצוין: ${sm.good} מתוך ${sm.n} ימים ביעד` };
  if (m === 'k') return sm.targetAvg && sm.avg < sm.targetAvg ? { tone: 'warn', text: `בממוצע חסרות ${fmt(diff)} קל׳ ביום` } : { tone: 'mid', text: `בממוצע ${fmt(diff)} קל׳ מעל היעד` };
  if (m === 'p') return { tone: 'warn', text: `בממוצע חסרים ${fmt(diff)} ג׳ חלבון ביום` };
  return { tone: 'mid', text: `${sm.good} מתוך ${sm.n} ימים בטווח היעד` };
}

/** אזור שנפתח בלחיצה: מסתיר פרטים עד שצריך אותם */
function Fold({ icon, title, hint, badge, children }: { icon: ComponentChildren; title: string; hint?: string; badge?: boolean; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="g card fold">
      <button class="fold-h" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span class="fold-t">{icon}{title}</span>
        <span class="fold-r mu">{hint}{badge && <i class="bdg" />}<ChevronDown class={open ? 'up' : ''} /></span>
      </button>
      {open && <div class="fold-b">{children}</div>}
    </div>
  );
}

export function ProgressScreen() {
  const tab = ui.use((u) => u.tab);
  const s = store.useWhen((x) => x, tab === 'progress');
  const today = todayKey(s.settings.resetHour);

  const [range, setRangeS] = useState<Range>(() => rd('wo:pg-range', 'w') as Range);
  const [metric, setMetricS] = useState<Metric>(() => rd('wo:pg-metric', 'k') as Metric);
  const [offset, setOffset] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [moreM, setMoreM] = useState(false);
  const [insAll, setInsAll] = useState(false);

  const healthOn = !!s.settings.health?.on && Object.keys(s.health ?? {}).length > 0;
  const m: Metric = metric === 'steps' && !healthOn ? 'k' : metric;
  const setRange = (r: Range) => { setRangeS(r); wr('wo:pg-range', r); setOffset(0); setSel(null); };
  const setMetric = (x: Metric) => { setMetricS(x); wr('wo:pg-metric', x); setSel(null); };
  const go = (n: number) => { setOffset((o) => Math.max(0, o + n)); setSel(null); };

  const weights = s.weights;
  const last = weights[weights.length - 1];
  const goal = s.settings.profile.goalKg;
  const grow = goal > last.kg + 1, cut = goal < last.kg - 1;
  const daysSinceWeigh = Math.floor((Date.now() - new Date(last.date).getTime()) / 86400_000);
  const left = Math.max(0, grow ? goal - last.kg : cut ? last.kg - goal : 0);

  const period = useMemo(() => periodOf(range, offset, today), [range, offset, today]);
  const dm: DayMetric | null = m === 'w' ? null : m;
  const bs = useMemo(() => (dm ? buckets(s, period, dm, today) : []), [s, period, dm, today]);
  const sm = useMemo(() => (dm ? summary(s, period, dm, today) : null), [s, period, dm, today]);
  const wv = useMemo(() => weightView(s, period, today), [s, period, today]);
  const heat = useMemo(() => heatmap(s, today), [s, today]);
  const bal = useMemo(() => (healthOn ? balance(s, period, today) : null), [s, period, today, healthOn]);
  const pattern = useMemo(() => weekdayPattern(s, today), [s, today]);

  const selB: Bucket | null = dm && sel !== null ? bs[sel] ?? null : null;
  const goodUp = m === 'k' ? (grow ? true : cut ? false : null) : m === 'p' || m === 'steps' ? true : null;
  const verdict = dm && sm ? verdictFor(dm, sm, selB) : null;

  const aiOn = aiState.use((x) => x.configured);
  const review = weeklyReview(s, today);
  const applyShift = (d: number) => {
    const before = s.settings.targets;
    const prof = s.settings.profile;
    const pl = planOf(prof);
    const floor = pl.applied === 'cut' ? Math.max(K.floor[prof.sex ?? 'm'], K.eaPerFfm * pl.ffm) : 1500;
    actions.saveSettings({ targets: shiftTargets(before, d, floor) });
    toast(`יעד הקלוריות ${d > 0 ? 'עלה' : 'ירד'} ב-${Math.abs(d)}`, () => actions.saveSettings({ targets: before }));
  };
  const askAi = () => {
    openAdd(undefined, undefined, 'chat');
    if (aiOn) void sendMessage(`תן לי סקירה שבועית: האם אני בקצב הנכון לפי המטרה שלי (${GOAL_LABEL[planOf(s.settings.profile).applied]}), מה לשפר באכילה ובאימונים, ומה הצעד הכי חשוב לשבוע הקרוב?`, []);
  };

  const [wvIn, setWvIn] = useState('');
  const [adding, setAdding] = useState(false);
  const saveW = () => {
    const v = Number(wvIn.replace(',', '.'));
    if (!v || v < 30 || v > 200) return;
    actions.logWeight(today, v);
    setWvIn(''); setAdding(false);
    toast(`נשמר: ${v} ק״ג`);
  };

  const records = (() => {
    const best = new Map<string, { kg: number; reps: number; date: string; e: number }>();
    for (const se of s.sessions) for (const ex of se.exercises) for (const st of ex.sets) {
      if (st.kg <= 0) continue;
      const e = e1rm(st.kg, st.reps);
      const cur = best.get(ex.name);
      if (!cur || e > cur.e) best.set(ex.name, { kg: st.kg, reps: st.reps, date: se.date, e });
    }
    return [...best.entries()].sort((a, b) => b[1].date.localeCompare(a[1].date)).slice(0, 6);
  })();

  const wk = workoutsIn(s, period.start, period.end);
  const sets = setsByGroup(s, period.start, period.end);
  const maxSets = Math.max(1, ...sets.map((x) => x.sets));
  const openDay = (d: string) => setUi({ date: d, tab: 'today', glance: false });
  const streak = streakOf(s, today);

  // ---- תובנות: הכי חשוב קודם ----
  const insights: string[] = [];
  if (bal) insights.push(`${bal.bal >= 0 ? 'עודף' : 'גירעון'} של כ-${fmt(Math.abs(bal.bal))} קל׳ ביום (אכלת ${fmt(bal.eaten)}, שרפת בערך ${fmt(bal.burn)}), בערך ${bal.kgWeek >= 0 ? '+' : '-'}${Math.abs(bal.kgWeek).toFixed(1)} ק״ג בשבוע.`);
  if (wv.perWeek !== null) {
    const toward = grow ? wv.perWeek > 0.05 : cut ? wv.perWeek < -0.05 : false;
    const eta = toward && left > 0 ? Math.ceil(left / Math.abs(wv.perWeek)) : null;
    insights.push(`המשקל ${wv.perWeek >= 0 ? 'עולה' : 'יורד'} בקצב של ${Math.abs(wv.perWeek).toFixed(2)} ק״ג בשבוע${eta && eta < 80 ? `. בקצב הזה תגיע ל-${goal} ק״ג בעוד כ-${eta} שבועות.` : '.'}`);
  }
  if (pattern) insights.push(pattern.kind === 'under' ? `בימי ${pattern.day} אתה אוכל בממוצע ${pattern.pct}% פחות מהיעד.` : `בימי ${pattern.day} אתה אוכל בממוצע ${pattern.pct}% מעל היעד.`);
  const heatAll = heat.flat();
  const heatGood = heatAll.filter((c) => c.tone === 'good').length;
  const heatLogged = heatAll.filter((c) => c.tone === 'good' || c.tone === 'near' || c.tone === 'off').length;

  // ---- הגרף ----
  const chartRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ on: boolean; moved: boolean; start: number | null; idx: number }>({ on: false, moved: false, start: null, idx: -1 });
  const selRef = useRef<number | null>(null);
  selRef.current = sel;
  const pick = (i: number) => { selRef.current = i; setSel(i); };
  const n = bs.length;
  const maxRaw = Math.max(1, ...bs.map((b) => b.v ?? 0), sm?.targetAvg ?? 0);
  const MAXV = niceMax(maxRaw * 1.08);
  const barIdx = (clientX: number): number => {
    const r = chartRef.current?.getBoundingClientRect();
    if (!r || n < 1) return 0;
    return Math.max(0, Math.min(n - 1, Math.floor(((r.right - clientX) / Math.max(1, r.width)) * n)));
  };
  const barDown = (e: PointerEvent) => {
    const i = barIdx(e.clientX);
    if (bs[i]?.future) return;
    dragRef.current = { on: true, moved: false, start: selRef.current, idx: i };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pick(i);
  };
  const barMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d.on) return;
    const i = barIdx(e.clientX);
    if (bs[i]?.future || i === d.idx) return;
    d.moved = true; d.idx = i;
    pick(i);
  };
  const barUp = () => {
    const d = dragRef.current;
    if (!d.on) return;
    d.on = false;
    // לחיצה חוזרת על אותה עמודה מבטלת את הבחירה
    if (!d.moved && d.start === d.idx) { selRef.current = null; setSel(null); }
  };

  // החלקה אופקית מעל המספר הגדול: תקופה קודמת / הבאה
  const swipe = useRef({ x: 0, y: 0 });
  const swipeStart = (e: TouchEvent) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const swipeEnd = (e: TouchEvent) => {
    const dx = e.changedTouches[0].clientX - swipe.current.x, dy = e.changedTouches[0].clientY - swipe.current.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) go(dx > 0 ? 1 : -1);
  };

  // ---- משקל ----
  const wPts = wv.pts;
  const WW = 320, WH = 150, PL = 38, PR = 10, PT = 16, PB = 20;
  const wChart = (() => {
    if (wPts.length < 1) return null;
    const goalIn = Math.abs(goal - last.kg) <= 6;
    const vals = wPts.flatMap((p) => [p.kg, p.trend]).concat(goalIn ? [goal] : []);
    const mn = Math.min(...vals) - 0.3, mx = Math.max(...vals) + 0.3;
    const t0 = new Date(wPts[0].d).getTime(), t1 = new Date(wPts[wPts.length - 1].d).getTime();
    const x = (d: string) => (t1 === t0 ? WW / 2 : WW - PR - ((new Date(d).getTime() - t0) / (t1 - t0)) * (WW - PL - PR));
    const y = (v: number) => PT + (1 - (v - mn) / (mx - mn)) * (WH - PT - PB);
    return { mn, mx, y, goalY: goalIn ? y(goal) : null, pts: wPts.map((p) => ({ ...p, cx: x(p.d), cy: y(p.kg), ty: y(p.trend) })) };
  })();
  const nearestW = (clientX: number): number => {
    const r = chartRef.current?.getBoundingClientRect();
    if (!r || !wChart) return 0;
    const px = ((clientX - r.left) / r.width) * WW;
    let bi = 0, bd = 1e9;
    wChart.pts.forEach((p, i) => { const dd = Math.abs(p.cx - px); if (dd < bd) { bd = dd; bi = i; } });
    return bi;
  };
  const wDown = (e: PointerEvent) => {
    const i = nearestW(e.clientX);
    dragRef.current = { on: true, moved: false, start: selRef.current, idx: i };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pick(i);
  };
  const wMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d.on) return;
    const i = nearestW(e.clientX);
    if (i === d.idx) return;
    d.moved = true; d.idx = i;
    pick(i);
  };
  const selW = m === 'w' && sel !== null ? wPts[sel] ?? null : null;
  const wGood = wv.change === null ? null : grow ? wv.change > 0 : cut ? wv.change < 0 : null;
  const wVerdict: { tone: Tone; text: string } | null = (() => {
    if (wv.perWeek === null) return null;
    const flat = Math.abs(wv.perWeek) < 0.05;
    if (flat) return { tone: 'mid', text: 'המשקל יציב' };
    const toward = grow ? wv.perWeek > 0 : cut ? wv.perWeek < 0 : null;
    if (toward === null) return { tone: 'mid', text: `המשקל ${wv.perWeek > 0 ? 'עולה' : 'יורד'}` };
    return toward ? { tone: 'good', text: 'בדרך הנכונה ליעד' } : { tone: 'warn', text: `המשקל ${wv.perWeek > 0 ? 'עולה' : 'יורד'}, הפוך מהיעד` };
  })();

  // ---- ציר X ----
  const xLabel = (b: Bucket, i: number): string => {
    if (period.range === 'w') return b.today ? 'היום' : b.short;
    if (period.range === 'm') return i === 0 || (i + 1) % 7 === 1 ? (i < n - 2 ? b.short : '') : '';
    return b.short;
  };

  // ---- שלושה מספרים בקצרה ----
  const glance: { icon: ComponentChildren; big: ComponentChildren; label: string; on?: () => void }[] = (() => {
    if (m === 'w') return [
      { icon: <TrendingUp />, big: wv.perWeek !== null ? `${wv.perWeek >= 0 ? '+' : ''}${wv.perWeek.toFixed(2)}` : '—', label: 'ק״ג בשבוע' },
      { icon: <Target />, big: left > 0 ? left.toFixed(1) : '0', label: `ק״ג עד ${goal}` },
      { icon: <Scale />, big: String(wPts.length), label: 'שקילות בטווח' },
    ];
    if (m === 'steps') return [
      { icon: <Footprints />, big: sm ? cmpN(sm.total) : '—', label: 'סה״כ צעדים' },
      { icon: <Trophy />, big: sm?.max ? cmpN(sm.max.v) : '—', label: sm?.max ? `שיא · ${dmShort(sm.max.d)}` : 'שיא' },
      { icon: <Flame />, big: String(streak), label: 'ימים ברצף' },
    ];
    return [
      { icon: sm && sm.n ? <Ring size={40} stroke={5} pct={sm.good / sm.n} color="var(--accent)" /> : <Target />, big: sm ? <>{sm.good}<small>/{sm.n}</small></> : '—', label: 'ימים ביעד' },
      { icon: <Flame />, big: String(streak), label: 'ימים ברצף' },
      { icon: <Scale />, big: wv.change !== null ? `${wv.change >= 0 ? '+' : ''}${wv.change.toFixed(1)}` : '—', label: 'ק״ג בתקופה', on: () => setMetric('w') },
    ];
  })();

  const MAIN: Metric[] = ['k', 'p', 'w', ...(healthOn ? (['steps'] as Metric[]) : [])];
  const showMore = moreM || m === 'c' || m === 'f';

  return (
    <section class={'screen' + (tab === 'progress' ? ' on' : '')} aria-label="התקדמות">
      <div class="hd">
        <div><div class="t">התקדמות</div><div class="s">היעד: {goal} ק״ג · עכשיו {last.kg}</div></div>
        <button class="g ib" aria-label="הגדרות" onClick={() => setUi({ settingsOpen: true })}><Cog /></button>
      </div>

      {/* בחירה: טווח, תקופה, ומה לראות */}
      <div class="pg-seg" role="tablist">
        {RANGES.map(([id, label]) => <button key={id} role="tab" aria-selected={range === id} class={range === id ? 'on' : ''} onClick={() => setRange(id)}>{label}</button>)}
      </div>
      <div class="chips pg-chips">
        {MAIN.map((id) => <button key={id} class={'chip' + (m === id ? ' on' : '')} onClick={() => setMetric(id)}>{NAME[id]}</button>)}
        {showMore
          ? (['c', 'f'] as Metric[]).map((id) => <button key={id} class={'chip' + (m === id ? ' on' : '')} onClick={() => setMetric(id)}>{NAME[id]}</button>)
          : <button class="chip ghost" onClick={() => setMoreM(true)}>עוד</button>}
      </div>

      {/* הכרטיס הראשי: מספר, משפט אחד, גרף */}
      <div class="g card pg-card">
      <div class="pg-nav in">
        <button class="g ib" aria-label="התקופה הקודמת" onClick={() => go(1)}><ChevronRight /></button>
        <button class="pg-t" onClick={() => { setOffset(0); setSel(null); }} aria-label="חזרה להיום">
          <b>{period.title}</b>
          <span class="mu num">{period.label}</span>
          {offset > 0 && <em>חזרה להיום</em>}
        </button>
        <button class="g ib" aria-label="התקופה הבאה" disabled={offset === 0} onClick={() => go(-1)}><ChevronLeft /></button>
      </div>
        <div class="pg-ro" onTouchStart={swipeStart as never} onTouchEnd={swipeEnd as never}>
          {dm && sm ? (
            <>
              <div class="pg-cap mu">{selB ? selB.label : 'ממוצע ליום'}</div>
              <div class="pg-big">
                <b class="num">{(() => { const v = selB ? selB.v : sm.avg; return v === null ? '—' : <CountNum v={v} ms={350} raw={dm !== 'k' && dm !== 'steps'} />; })()}</b>
                <span class="mu">{UNIT[dm]}{selB && selB.n > 1 ? ` · ממוצע ${selB.n} ימים` : ''}</span>
              </div>
              <div class="pg-sub">
                {selB
                  ? (selB.target && selB.v !== null ? <span class="mu num">{Math.round((selB.v / selB.target) * 100)}% מהיעד ({fmt(selB.target)})</span> : selB.off ? <span class="mu">יום חופש מספירה</span> : selB.v === null ? <span class="mu">אין נתונים ליום הזה</span> : null)
                  : <>{chg(sm.pct, goodUp) && <Chip c={chg(sm.pct, goodUp)!} />}{sm.targetAvg ? <span class="mu num">יעד {fmt(sm.targetAvg)}</span> : null}</>}
              </div>
              {verdict && <div class={'pg-vd ' + verdict.tone}><i />{verdict.text}</div>}
            </>
          ) : (
            <>
              <div class="pg-cap mu">{selW ? dayFull(selW.d) : wPts.length > 1 ? `משקל · ${dmShort(wPts[0].d)} – ${dmShort(wPts[wPts.length - 1].d)}` : `משקל · ${period.title}`}</div>
              <div class="pg-big"><b class="num">{(selW ? selW.kg : last.kg).toFixed(1)}</b><span class="mu">ק״ג{selW ? ` · מגמה ${selW.trend.toFixed(1)}` : ''}</span></div>
              <div class="pg-sub">
                {wv.change !== null
                  ? <span class={'td ' + (wGood === true ? 'good' : wGood === false ? 'bad' : 'neu')}>
                      {Math.abs(wv.change) < 0.1 ? <Minus /> : wv.change > 0 ? <ArrowUp /> : <ArrowDown />}{Math.abs(wv.change).toFixed(1)} ק״ג {wv.change >= 0 ? 'יותר' : 'פחות'} מ-{dmShort(wPts[0].d)}
                    </span>
                  : <span class="mu">צריך לפחות שתי שקילות כדי לראות שינוי</span>}
              </div>
              {wVerdict && <div class={'pg-vd ' + wVerdict.tone}><i />{wVerdict.text}</div>}
            </>
          )}
        </div>

        {dm && (bs.some((b) => b.v !== null) ? (
          <div class="pgc" ref={chartRef} onPointerDown={barDown as never} onPointerMove={barMove as never} onPointerUp={barUp} onPointerCancel={barUp}>
            {sm?.targetAvg ? (
              <div class="pgc-grid" aria-hidden="true">
                <i class="tl" style={{ bottom: Math.min(100, (sm.targetAvg / MAXV) * 100) + '%' }}><b>יעד</b></i>
              </div>
            ) : null}
            <div class="pgc-bars" key={`${range}-${offset}-${dm}`} style={{ gap: n > 20 ? 2 : n > 10 ? 4 : 7 }}>
              {bs.map((b, i) => {
                const h = b.v ? Math.max(3, (b.v / MAXV) * 100) : 0;
                const partial = b.today && (period.range === 'w' || period.range === 'm');
                return (
                  <div class={'pgb' + (sel === i ? ' sel' : '') + (sel !== null && sel !== i ? ' dim' : '') + (b.future ? ' fut' : '') + (b.off ? ' off' : '')} key={b.key}>
                    <div class="pgb-t">
                      {b.v !== null && <div class="pgb-f" style={{ height: h + '%', background: partial ? 'var(--accent)' : barTone(dm, b.v, b.target), opacity: partial ? 0.5 : undefined }} />}
                      {b.v !== null && n <= 13 && sel === null && <small class="pgb-v num" style={{ bottom: `calc(${h}% + 3px)` }}>{cmpN(b.v)}</small>}
                      {b.off && period.range === 'w' && <small class="pgb-off">חופש</small>}
                    </div>
                    <span class={'pgb-l' + (b.today ? ' today' : '')}>{xLabel(b, i)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : <div class="emp">אין עדיין נתונים בתקופה הזאת.</div>)}

        {m === 'w' && (wChart ? (
          <div class="pgc w" ref={chartRef} onPointerDown={wDown as never} onPointerMove={wMove as never} onPointerUp={barUp} onPointerCancel={barUp}>
            <svg viewBox={`0 0 ${WW} ${WH}`} width="100%" role="img" aria-label="גרף משקל">
              {[wChart.mx - 0.3, wChart.mn + 0.3].map((v, i) => (
                <g key={i}>
                  <line x1={PL} x2={WW - PR} y1={wChart.y(v)} y2={wChart.y(v)} stroke="rgba(255,255,255,.07)" stroke-dasharray="3 4" />
                  <text x={2} y={wChart.y(v) + 3.5} font-size="10" fill="var(--mu2)" class="num">{v.toFixed(1)}</text>
                </g>
              ))}
              {wChart.goalY !== null && <g><line x1={PL} x2={WW - PR} y1={wChart.goalY} y2={wChart.goalY} stroke="#F5C26B" stroke-opacity=".7" stroke-dasharray="5 4" /><text x={PL + 2} y={wChart.goalY - 4} font-size="10" fill="#F5C26B" fill-opacity=".9">יעד {goal}</text></g>}
              {wChart.pts.length >= 2 && <polyline points={wChart.pts.map((p) => `${p.cx},${p.ty}`).join(' ')} fill="none" stroke="var(--accent)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />}
              {wChart.pts.map((p, i) => <circle key={i} cx={p.cx} cy={p.cy} r={sel === i ? 5.5 : 2.8} fill={sel === i ? 'var(--accent)' : 'rgba(255,255,255,.5)'} />)}
              <text x={wChart.pts[0].cx} y={WH - 5} text-anchor="middle" font-size="10" fill="var(--mu2)">{dmShort(wChart.pts[0].d)}</text>
              {wChart.pts.length > 1 && <text x={wChart.pts[wChart.pts.length - 1].cx} y={WH - 5} text-anchor="middle" font-size="10" fill="var(--mu2)">{dmShort(wChart.pts[wChart.pts.length - 1].d)}</text>}
            </svg>
          </div>
        ) : <div class="emp">אין שקילות בטווח הזה. שקילה פעם בשבוע מספיקה כדי לראות מגמה.</div>)}

        {dm && dm !== 'steps' && <div class="pg-leg mu"><i class="lg good" />קרוב ליעד<i class="lg warn" />רחוק ממנו</div>}
        {m === 'w' && <div class="pg-leg mu"><i class="lg dot" />שקילה<i class="lg line" />מגמה מוחלקת</div>}

        {/* פירוט העמודה שנבחרה */}
        {selB && selB.v !== null && selB.isDay && (() => {
          const info = dayInfo(s, selB.start);
          const rows: [string, number, number, string][] = [['קלוריות', info.eaten.k, info.target.k, 'קל׳'], ['חלבון', info.eaten.p, info.target.p, 'ג׳'], ['פחמימה', info.eaten.c, info.target.c, 'ג׳'], ['שומן', info.eaten.f, info.target.f, 'ג׳']];
          const stp = s.health?.[selB.start]?.steps;
          return (
            <div class="pg-day">
              {rows.map(([l, v, t, u]) => <div class="pd-r" key={l}><span>{l}</span><b class="num">{fmt(v)}<small> / {fmt(t)} {u}</small></b></div>)}
              {stp !== undefined && <div class="pd-r"><span>צעדים</span><b class="num">{fmt(stp)}</b></div>}
              {info.workouts.length > 0 && <div class="pd-r"><span>אימון</span><b>{info.workouts.map((w) => w.title).join(', ')}</b></div>}
              <button class="btn sm" style={{ marginTop: 10 }} onClick={() => openDay(selB.start)}>פתח את היום</button>
            </div>
          );
        })()}
        {selB && selB.v !== null && !selB.isDay && (
          <button class="btn sm" style={{ marginTop: 10 }} onClick={() => { const r: Range = period.range === 'y' ? 'm' : 'w'; setRangeS(r); wr('wo:pg-range', r); setOffset(offsetFor(r, selB.start, today)); setSel(null); }}>
            {period.range === 'y' ? 'הצג לפי ימים בחודש הזה' : 'הצג לפי ימים בשבוע הזה'}
          </button>
        )}
      </div>

      {/* שלושה מספרים */}
      <div class="pg-tiles">
        {glance.map((g, i) => {
          const body = <><span class="pt-i">{g.icon}</span><span class="pt-t"><b class="num">{g.big}</b><small>{g.label}</small></span></>;
          return g.on ? <button class="g pt" key={i} onClick={g.on}>{body}</button> : <div class="g pt" key={i}>{body}</div>;
        })}
      </div>

      {/* תובנות: שתיים, והשאר בלחיצה */}
      {insights.length > 0 && (
        <div class="g card pg-ins">
          <div class="ch"><b><Lightbulb />מה בולט</b></div>
          {(insAll ? insights : insights.slice(0, 2)).map((t, i) => <div class="pg-i" key={i}><i />{t}</div>)}
          {insights.length > 2 && <button class="pg-more" onClick={() => setInsAll(!insAll)}>{insAll ? 'פחות' : `עוד ${insights.length - 2}`}</button>}
        </div>
      )}

      {/* עקביות */}
      <div class="g card">
        <div class="ch"><b><CalendarDays />עקביות · {heat.length} שבועות</b><span class="mu num">{heatGood} ימים ביעד מתוך {heatLogged}</span></div>
        <div class={'hm' + (heat.length < 12 ? ' few' : '')} style={{ gridTemplateColumns: `14px repeat(${heat.length},1fr)` }}>
          {DAY_SHORT.map((l) => <small class="hm-l" key={l}>{l}</small>)}
          {heat.map((col) => col.map((c) => (
            <button key={c.d} class={'hm-c ' + c.tone + (c.today ? ' today' : '')} disabled={c.tone === 'future'} aria-label={dayFull(c.d)} onClick={() => openDay(c.d)} />
          )))}
        </div>
        <div class="pg-leg mu" style={{ marginTop: 10 }}><i class="lg good" />ביעד<i class="lg near" />קרוב<i class="lg warn" />רחוק<i class="lg none" />לא תועד</div>
      </div>

      {/* שקילה בשורה אחת */}
      <div class="g card pg-w">
        {adding ? (
          <div style={{ display: 'flex', gap: 10, width: '100%' }}>
            <input class="inp num" style={{ flex: 1 }} inputMode="decimal" placeholder="משקל בק״ג" value={wvIn} onInput={(e) => setWvIn((e.target as HTMLInputElement).value)} autoFocus />
            <button class="btn primary" onClick={saveW}><Check /> שמור</button>
          </div>
        ) : (
          <>
            <span class="pg-wt"><Scale /><span>{daysSinceWeigh <= 0 ? 'נשקלת היום' : `נשקלת לפני ${daysSinceWeigh} ימים`}<small class="mu num">{last.kg} ק״ג</small></span></span>
            <button class={'btn sm' + (daysSinceWeigh >= 7 ? ' primary' : '')} onClick={() => setAdding(true)}>{daysSinceWeigh >= 7 ? 'הגיע הזמן להישקל' : 'הוסף שקילה'}</button>
          </>
        )}
      </div>

      {/* פרטים נוספים, סגורים עד שצריך */}
      <Fold icon={<Dumbbell />} title="אימונים" hint={`${wk.done} מתוך ${wk.list.length} · ${period.title}`}>
        {sets.length > 0 ? (
          <>
            <div class="mu" style={{ marginBottom: 8, fontSize: 13 }}>סטים לפי שריר</div>
            {sets.map((x) => (
              <div class="sg" key={x.group}>
                <span>{x.group}</span>
                <div class="sg-b"><i style={{ width: (x.sets / maxSets) * 100 + '%' }} /></div>
                <b class="num">{x.sets}</b>
              </div>
            ))}
          </>
        ) : <div class="emp" style={{ padding: '8px 0' }}>אין סטים שנרשמו בתקופה הזאת.</div>}
        {period.range === 'w' && wk.list.length > 0 && (
          <div style={{ marginTop: 10 }}>
            {[...wk.list].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((w) => (
              <button class="ev" key={w.id} onClick={() => setUi({ workoutSheet: { id: w.id, date: w.date } })}>
                {w.status === 'done' ? <Check class="ok" /> : <Dumbbell />}
                <div>{w.title}<small>{DAY_NAMES[dow(w.date)]} · {w.time}{w.status === 'done' ? ' · בוצע' : ''}</small></div>
              </button>
            ))}
          </div>
        )}
      </Fold>

      <Fold icon={<TrendingUp />} title="מה כדאי לעשות" hint="לפי 14 ימים" badge={!!review.action}>
        {review.lines.map((l, i) => <div class={'rv-l ' + l.tone} key={i}><i />{l.text}</div>)}
        {review.action && <button class="btn primary block" style={{ marginTop: 12 }} onClick={() => applyShift(review.action!.deltaK)}>{review.action.label}</button>}
        <button class="btn block" style={{ marginTop: 8 }} onClick={askAi}><Sparkles />סכם לי עם ה-AI</button>
      </Fold>

      <Fold icon={<Gauge />} title="כיול אישי של התחזוקה" hint={s.settings.profile.calib ? `כ-${fmt(s.settings.profile.calib.est)} קל׳` : 'לפי המשקל והאכילה'} badge={hasCalibSuggestion(s, today)}>
        <CalibCard today={today} />
      </Fold>

      <Fold icon={<Trophy />} title="שיאים ותוכנית" hint={records.length ? `${records.length} שיאים` : 'תוכנית האימונים'}>
        {records.map(([name, r]) => (
          <div class="rec-r" key={name} {...(aiOn ? hold(() => openMenu(name, [
            { ai: true, icon: <Sparkles />, label: 'איך אשפר את השיא?', run: () => askAiHold(`השיא שלי ב${name} הוא ${r.kg} ק״ג × ${r.reps}. איך כדאי להתקדם משם?`, { hint: `[CONTEXT] He long-pressed his personal record for "${name}": ${r.kg} kg x ${r.reps} reps (${r.date}). Use his training history in the data. Be brief.` }) },
            { ai: true, icon: <Sparkles />, label: 'איך מבצעים נכון?', run: () => askAiHold(`הסבר לי בקצרה איך מבצעים ${name} נכון, טעויות נפוצות, ואיך לא להיפצע.`) },
          ], `${r.kg} ק״ג × ${r.reps}`)) : {})}><span>{name}</span><span class="num">{r.kg} ק״ג × {r.reps}</span></div>
        ))}
        <button class="btn block" style={{ marginTop: records.length ? 12 : 0 }} onClick={() => setUi({ plan: { dayId: null } })}>
          <Dumbbell />{s.plans.length ? `תוכנית: ${(s.plans.find((x) => x.id === s.activePlan) ?? s.plans[0]).days.map((d) => d.name).join(' · ')}` : 'בנה או ייבא תוכנית אימונים'}
        </button>
      </Fold>
    </section>
  );
}
