import { useMemo, useRef, useState } from 'preact/hooks';
import { Settings as Cog, Scale, Check, Dumbbell, Sparkles, Trophy, TrendingUp, ChevronLeft, ChevronRight, ArrowUp, ArrowDown, Minus, CalendarDays, Lightbulb } from 'lucide-preact';
import { store } from '../core/state';
import { actions } from '../core/actions';
import { dayInfo, fmt } from '../core/calc';
import { DAY_NAMES, DAY_SHORT, dow, todayKey } from '../core/dates';
import { ui, setUi, toast, openAdd } from '../ui/ui';
import { aiState } from '../ai/gemini';
import { sendMessage } from '../ai/chat';
import { shiftTargets, weeklyReview } from '../core/review';
import { streakOf } from '../core/streak';
import { e1rm } from '../data/exercises';
import { hold, openMenu } from '../ui/actmenu';
import { askAi as askAiHold } from '../ai/ask';
import { balance, buckets, dmShort, dayFull, heatmap, inRange, offsetFor, periodOf, setsByGroup, summary, weekdayPattern, weightView, workoutsIn, type Bucket, type DayMetric, type Metric, type Range } from '../core/stats';

const UNIT: Record<Metric, string> = { k: 'קל׳', p: 'ג׳', c: 'ג׳', f: 'ג׳', steps: 'צעדים', w: 'ק״ג' };
const NAME: Record<Metric, string> = { k: 'קלוריות', p: 'חלבון', c: 'פחמימה', f: 'שומן', steps: 'צעדים', w: 'משקל' };
const RANGES: [Range, string][] = [['w', 'שבוע'], ['m', 'חודש'], ['3m', '3 חודשים'], ['y', 'שנה']];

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
const fmtV = (m: Metric, v: number) => (m === 'w' ? v.toFixed(1) : fmt(v));

interface Chg { dir: 'up' | 'down' | 'same'; text: string; good: boolean | null }
/** שינוי באחוזים מול התקופה הקודמת. goodUp: האם עלייה טובה (null = לא שופטים) */
function chg(pct: number | null, goodUp: boolean | null): Chg | null {
  if (pct === null) return null;
  const p = Math.round(Math.abs(pct));
  if (p < 3) return { dir: 'same', text: 'בערך כמו התקופה הקודמת', good: null };
  const up = pct > 0;
  return { dir: up ? 'up' : 'down', text: `${p}% ${up ? 'יותר' : 'פחות'} מהתקופה הקודמת`, good: goodUp === null ? null : up === goodUp };
}
function Chip({ c }: { c: Chg }) {
  const Ic = c.dir === 'up' ? ArrowUp : c.dir === 'down' ? ArrowDown : Minus;
  return <span class={'td ' + (c.good === true ? 'good' : c.good === false ? 'bad' : 'neu')}><Ic />{c.text}</span>;
}

/** צבע עמודה: ירוק קרוב ליעד, כתום רחוק ממנו */
const barTone = (m: DayMetric, v: number, target: number | null) => (m === 'steps' || target === null ? 'var(--accent)' : inRange(m, v, target) ? 'var(--accent)' : '#F5C26B');

export function ProgressScreen() {
  const tab = ui.use((u) => u.tab);
  const s = store.useWhen((x) => x, tab === 'progress');
  const today = todayKey(s.settings.resetHour);

  const [range, setRangeS] = useState<Range>(() => rd('wo:pg-range', 'w') as Range);
  const [metric, setMetricS] = useState<Metric>(() => rd('wo:pg-metric', 'k') as Metric);
  const [offset, setOffset] = useState(0);
  const [sel, setSel] = useState<number | null>(null);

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

  // ---- קריאה: הממוצע של התקופה, או העמודה שנבחרה ----
  const selB: Bucket | null = dm && sel !== null ? bs[sel] ?? null : null;
  const goodUp = m === 'k' ? (grow ? true : cut ? false : null) : m === 'p' || m === 'steps' ? true : null;

  const aiOn = aiState.use((x) => x.configured);
  const review = weeklyReview(s, today);
  const applyShift = (d: number) => {
    const before = s.settings.targets;
    actions.saveSettings({ targets: shiftTargets(before, d) });
    toast(`יעד הקלוריות ${d > 0 ? 'עלה' : 'ירד'} ב-${Math.abs(d)}`, () => actions.saveSettings({ targets: before }));
  };
  const askAi = () => {
    openAdd(undefined, undefined, 'chat');
    if (aiOn) void sendMessage('תן לי סקירה שבועית: האם אני בקצב הנכון לעלייה במשקל, מה לשפר באכילה ובאימונים, ומה הצעד הכי חשוב לשבוע הקרוב?', []);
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

  // ---- תובנות ----
  const insights: string[] = [];
  if (dm && sm && sm.avg !== null && dm !== 'steps' && sm.targetAvg) {
    const r = sm.avg / sm.targetAvg;
    if (dm === 'k') insights.push(r >= 0.92 && r <= 1.08 ? 'הקלוריות שלך על היעד.' : r < 0.92 ? `חסרות לך בממוצע ${fmt(sm.targetAvg - sm.avg)} קל׳ ביום כדי להגיע ליעד.` : `אתה מעל היעד בממוצע ב-${fmt(sm.avg - sm.targetAvg)} קל׳ ביום.`);
    if (dm === 'p') insights.push(r >= 0.9 ? 'החלבון שלך בטווח היעד.' : `חסרים לך בממוצע ${fmt(sm.targetAvg - sm.avg)} ג׳ חלבון ביום.`);
  }
  if (sm && dm && dm !== 'steps' && sm.n >= 3) insights.push(`${sm.good} מתוך ${sm.n} ימים היו בטווח היעד של ${NAME[dm]}.`);
  if (pattern) insights.push(pattern.kind === 'under' ? `בימי ${pattern.day} אתה אוכל בממוצע ${pattern.pct}% פחות מהיעד.` : `בימי ${pattern.day} אתה אוכל בממוצע ${pattern.pct}% מעל היעד.`);
  if (wv.perWeek !== null) {
    const toward = grow ? wv.perWeek > 0.05 : cut ? wv.perWeek < -0.05 : false;
    const eta = toward && left > 0 ? Math.ceil(left / Math.abs(wv.perWeek)) : null;
    insights.push(`המשקל ${wv.perWeek >= 0 ? 'עולה' : 'יורד'} בקצב של ${Math.abs(wv.perWeek).toFixed(2)} ק״ג בשבוע${eta && eta < 80 ? `. בקצב הזה תגיע ל-${goal} ק״ג בעוד כ-${eta} שבועות.` : '.'}`);
  }
  if (bal) insights.push(`${bal.bal >= 0 ? 'עודף' : 'גירעון'} של כ-${fmt(Math.abs(bal.bal))} קל׳ ביום (אכלת ${fmt(bal.eaten)}, שרפת בערך ${fmt(bal.burn)}), בערך ${bal.kgWeek >= 0 ? '+' : '-'}${Math.abs(bal.kgWeek).toFixed(1)} ק״ג בשבוע.`);
  const streak = streakOf(s, today);
  if (streak >= 3) insights.push(`אתה ברצף של ${streak} ימים שתיעדת.`);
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
  const maxRaw = Math.max(1, ...bs.map((b) => b.v ?? 0), ...bs.map((b) => b.target ?? 0));
  const MAXV = niceMax(maxRaw * 1.05);
  const barIdx = (clientX: number): number => {
    const r = chartRef.current?.getBoundingClientRect();
    if (!r || n < 1) return 0;
    const inner = Math.max(1, r.width - 34);
    return Math.max(0, Math.min(n - 1, Math.floor(((r.right - clientX) / inner) * n)));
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

  // ---- ציר X ----
  const xLabel = (b: Bucket, i: number): string => {
    if (period.range === 'w') return b.today ? 'היום' : b.short;
    if (period.range === 'm') return i === 0 || (i + 1) % 7 === 1 ? (i < n - 2 ? b.short : '') : '';
    return b.short;
  };

  return (
    <section class={'screen' + (tab === 'progress' ? ' on' : '')} aria-label="התקדמות">
      <div class="hd">
        <div><div class="t">התקדמות</div><div class="s">היעד: {goal} ק״ג · עכשיו {last.kg}</div></div>
        <button class="g ib" aria-label="הגדרות" onClick={() => setUi({ settingsOpen: true })}><Cog /></button>
      </div>

      {/* 1. טווח ודפדוף */}
      <div class="pg-seg" role="tablist">
        {RANGES.map(([id, label]) => <button key={id} role="tab" aria-selected={range === id} class={range === id ? 'on' : ''} onClick={() => setRange(id)}>{label}</button>)}
      </div>
      <div class="pg-nav">
        <button class="g ib" aria-label="התקופה הקודמת" onClick={() => go(1)}><ChevronRight /></button>
        <button class="pg-t" onClick={() => { setOffset(0); setSel(null); }} aria-label="חזרה להיום">
          <b>{period.title}</b>
          <span class="mu num">{period.label}</span>
        </button>
        <button class="g ib" aria-label="התקופה הבאה" disabled={offset === 0} onClick={() => go(-1)}><ChevronLeft /></button>
      </div>

      {/* 2. מה מציגים */}
      <div class="chips pg-chips">
        {(['k', 'p', 'c', 'f', ...(healthOn ? ['steps'] : []), 'w'] as Metric[]).map((id) => (
          <button key={id} class={'chip' + (m === id ? ' on' : '')} onClick={() => setMetric(id)}>{NAME[id]}</button>
        ))}
      </div>

      {/* 3. קריאה + גרף */}
      <div class="g card pg-card">
        {dm && sm && (
          <>
            <div class="pg-cap mu">{selB ? selB.label : `ממוצע ליום · ${period.title}`}</div>
            <div class="pg-big">
              <b class="num">{selB ? (selB.v !== null ? fmtV(dm, selB.v) : '—') : sm.avg !== null ? fmtV(dm, sm.avg) : '—'}</b>
              <span class="mu">{UNIT[dm]}{selB && selB.n > 1 ? ` · ממוצע ${selB.n} ימים` : ''}</span>
            </div>
            <div class="pg-sub">
              {selB
                ? (selB.v !== null && selB.target
                  ? <><span class={'tst ' + (inRange(dm, selB.v, selB.target) ? 'good' : 'warn')}>{Math.round((selB.v / selB.target) * 100)}% מהיעד</span><span class="mu num">יעד {fmt(selB.target)}</span></>
                  : selB.off ? <span class="mu">יום חופש מספירה</span> : <span class="mu">{selB.v === null ? 'אין נתונים ליום הזה' : ''}</span>)
                : <>
                    {chg(sm.pct, goodUp) && <Chip c={chg(sm.pct, goodUp)!} />}
                    {sm.targetAvg ? <span class="mu num">יעד {fmt(sm.targetAvg)}</span> : null}
                  </>}
            </div>

            {bs.some((b) => b.v !== null) ? (
              <div class="pgc" ref={chartRef} onPointerDown={barDown as never} onPointerMove={barMove as never} onPointerUp={barUp} onPointerCancel={barUp}>
                <div class="pgc-grid" aria-hidden="true">
                  <i style={{ bottom: '100%' }}><b class="num">{cmpN(MAXV)}</b></i>
                  <i style={{ bottom: '50%' }}><b class="num">{cmpN(MAXV / 2)}</b></i>
                  <i style={{ bottom: '0%' }} />
                </div>
                <div class="pgc-bars" style={{ gap: n > 20 ? 2 : n > 10 ? 4 : 7 }}>
                  {bs.map((b, i) => {
                    const h = b.v ? Math.max(3, (b.v / MAXV) * 100) : 0;
                    const partial = b.today && (period.range === 'w' || period.range === 'm');
                    return (
                      <div class={'pgb' + (sel === i ? ' sel' : '') + (sel !== null && sel !== i ? ' dim' : '') + (b.future ? ' fut' : '') + (b.off ? ' off' : '')} key={b.key}>
                        <div class="pgb-t">
                          {b.v !== null && <div class="pgb-f" style={{ height: h + '%', background: partial ? 'var(--accent)' : barTone(dm, b.v, b.target), opacity: partial ? 0.5 : undefined }} />}
                          {b.v !== null && n <= 13 && sel === null && <small class="pgb-v num" style={{ bottom: `calc(${h}% + 3px)` }}>{cmpN(b.v)}</small>}
                          {b.target && b.v !== null && <i class="pgb-k" style={{ bottom: Math.min(100, (b.target / MAXV) * 100) + '%' }} />}
                          {b.off && period.range === 'w' && <small class="pgb-off">חופש</small>}
                        </div>
                        <span class={'pgb-l' + (b.today ? ' today' : '')}>{xLabel(b, i)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : <div class="emp">אין עדיין נתונים בתקופה הזאת.</div>}
            {dm !== 'steps' && <div class="pg-leg mu"><i class="lg good" />קרוב ליעד <i class="lg warn" />רחוק ממנו <i class="lg tk" />היעד של היום</div>}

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

            {/* סיכום התקופה */}
            {sm.n > 0 && (
              <div class="pg-sum">
                <div><b class="num">{sm.n}<small>/{Math.max(sm.tracked, sm.n)}</small></b><span>ימים עם נתונים</span></div>
                {dm === 'steps'
                  ? <div><b class="num">{cmpN(sm.total)}</b><span>סה״כ צעדים</span></div>
                  : <div><b class="num">{sm.good}<small>/{sm.n}</small></b><span>ימים בטווח היעד</span></div>}
                <div><b class="num">{sm.max ? cmpN(sm.max.v) : '—'}</b><span>שיא{sm.max ? ` · ${dmShort(sm.max.d)}` : ''}</span></div>
                <div><b class="num">{sm.min ? cmpN(sm.min.v) : '—'}</b><span>הנמוך{sm.min ? ` · ${dmShort(sm.min.d)}` : ''}</span></div>
              </div>
            )}
          </>
        )}

        {m === 'w' && (
          <>
            <div class="pg-cap mu">{selW ? dayFull(selW.d) : wPts.length > 1 ? `משקל · ${dmShort(wPts[0].d)} – ${dmShort(wPts[wPts.length - 1].d)}` : `משקל · ${period.title}`}</div>
            <div class="pg-big"><b class="num">{(selW ? selW.kg : last.kg).toFixed(1)}</b><span class="mu">ק״ג{selW ? ` · מגמה ${selW.trend.toFixed(1)}` : ''}</span></div>
            <div class="pg-sub">
              {wv.change !== null
                ? <span class={'td ' + (wGood === true ? 'good' : wGood === false ? 'bad' : 'neu')}>
                    {Math.abs(wv.change) < 0.1 ? <Minus /> : wv.change > 0 ? <ArrowUp /> : <ArrowDown />}{Math.abs(wv.change).toFixed(1)} ק״ג {wv.change >= 0 ? 'יותר' : 'פחות'} מ-{dmShort(wPts[0].d)}
                  </span>
                : <span class="mu">צריך לפחות שתי שקילות כדי לראות שינוי</span>}
              {left > 0 && <span class="mu num">נשארו {left.toFixed(1)} ליעד ({goal})</span>}
            </div>
            {wChart ? (
              <div class="pgc w" ref={chartRef} onPointerDown={wDown as never} onPointerMove={wMove as never} onPointerUp={barUp} onPointerCancel={barUp}>
                <svg viewBox={`0 0 ${WW} ${WH}`} width="100%" role="img" aria-label="גרף משקל">
                  {[wChart.mx - 0.3, (wChart.mx + wChart.mn) / 2, wChart.mn + 0.3].map((v, i) => (
                    <g key={i}>
                      <line x1={PL} x2={WW - PR} y1={wChart.y(v)} y2={wChart.y(v)} stroke="rgba(255,255,255,.08)" stroke-dasharray="3 4" />
                      <text x={2} y={wChart.y(v) + 3.5} font-size="10" fill="var(--mu2)" class="num">{v.toFixed(1)}</text>
                    </g>
                  ))}
                  {wChart.goalY !== null && <g><line x1={PL} x2={WW - PR} y1={wChart.goalY} y2={wChart.goalY} stroke="#F5C26B" stroke-opacity=".7" stroke-dasharray="5 4" /><text x={PL + 2} y={wChart.goalY - 4} font-size="10" fill="#F5C26B" fill-opacity=".9">יעד {goal}</text></g>}
                  {wChart.pts.length >= 2 && <polyline points={wChart.pts.map((p) => `${p.cx},${p.ty}`).join(' ')} fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />}
                  {wChart.pts.map((p, i) => <circle key={i} cx={p.cx} cy={p.cy} r={sel === i ? 5.5 : 3} fill={sel === i ? 'var(--accent)' : 'rgba(255,255,255,.55)'} />)}
                  <text x={wChart.pts[0].cx} y={WH - 5} text-anchor="middle" font-size="10" fill="var(--mu2)">{dmShort(wChart.pts[0].d)}</text>
                  {wChart.pts.length > 1 && <text x={wChart.pts[wChart.pts.length - 1].cx} y={WH - 5} text-anchor="middle" font-size="10" fill="var(--mu2)">{dmShort(wChart.pts[wChart.pts.length - 1].d)}</text>}
                </svg>
              </div>
            ) : <div class="emp">אין שקילות בטווח הזה. שקילה פעם בשבוע מספיקה כדי לראות מגמה.</div>}
            <div class="pg-leg mu"><i class="lg dot" />שקילה <i class="lg line" />מגמה מוחלקת (פחות רעש)</div>
            {wv.perWeek !== null && (
              <div class="pg-sum two">
                <div><b class="num">{wv.perWeek >= 0 ? '+' : ''}{wv.perWeek.toFixed(2)}</b><span>ק״ג בשבוע (מגמה)</span></div>
                <div><b class="num">{wPts.length}</b><span>שקילות בטווח</span></div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 4. תובנות */}
      {insights.length > 0 && (
        <div class="g card pg-ins">
          <div class="ch"><b><Lightbulb />מה בולט</b></div>
          {insights.slice(0, 5).map((t, i) => <div class="pg-i" key={i}><i />{t}</div>)}
        </div>
      )}

      {/* 5. עקביות: 12 שבועות */}
      <div class="g card">
        <div class="ch"><b><CalendarDays />עקביות · 12 שבועות</b><span class="mu num">{heatGood} ימים ביעד מתוך {heatLogged}</span></div>
        <div class="hm">
          {DAY_SHORT.map((l) => <small class="hm-l" key={l}>{l}</small>)}
          {heat.map((col) => col.map((c) => (
            <button key={c.d} class={'hm-c ' + c.tone + (c.today ? ' today' : '')} disabled={c.tone === 'future'} aria-label={dayFull(c.d)} onClick={() => openDay(c.d)} />
          )))}
        </div>
        <div class="pg-leg mu" style={{ marginTop: 10 }}><i class="lg good" />בטווח היעד <i class="lg near" />קרוב <i class="lg warn" />רחוק <i class="lg none" />לא תועד</div>
      </div>

      {/* 6. אימונים */}
      <div class="g card">
        <div class="ch"><b><Dumbbell />אימונים · {period.title}</b><span class="mu num">{wk.done} מתוך {wk.list.length} בוצעו</span></div>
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
        ) : <div class="emp" style={{ padding: '8px 0' }}>אין סטים שנרשמו בתקופה הזאת. ביומן האימון אפשר לרשום סטים.</div>}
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
      </div>

      {/* 7. מה כדאי לעשות */}
      <div class="g card rv">
        <div class="ch"><b><TrendingUp />מה כדאי לעשות</b><span class="mu">לפי 14 ימים אחרונים</span></div>
        {review.lines.map((l, i) => <div class={'rv-l ' + l.tone} key={i}><i />{l.text}</div>)}
        {review.action && (
          <button class="btn primary block" style={{ marginTop: 12 }} onClick={() => applyShift(review.action!.deltaK)}>{review.action.label}</button>
        )}
        <button class="btn block" style={{ marginTop: 8 }} onClick={askAi}><Sparkles />סכם לי עם ה-AI</button>
      </div>

      {/* 8. שקילה */}
      <div class="g card">
        <div class="ch"><b><Scale />שקילה</b><span class="mu num">{daysSinceWeigh <= 0 ? 'נשקלת היום' : `נשקלת לפני ${daysSinceWeigh} ימים`}</span></div>
        {adding ? (
          <div style={{ display: 'flex', gap: 10 }}>
            <input class="inp num" style={{ flex: 1 }} inputMode="decimal" placeholder="משקל בק״ג" value={wvIn} onInput={(e) => setWvIn((e.target as HTMLInputElement).value)} autoFocus />
            <button class="btn primary" onClick={saveW}><Check /> שמור</button>
          </div>
        ) : (
          <button class={'btn block' + (daysSinceWeigh >= 7 ? ' primary' : '')} onClick={() => setAdding(true)}>
            <Scale /> {daysSinceWeigh >= 7 ? 'הגיע הזמן להישקל' : 'הוסף שקילה'}
          </button>
        )}
      </div>

      {records.length > 0 && (
        <div class="g card">
          <div class="ch"><b><Trophy />שיאים בתרגילים</b><span class="mu">הסט הטוב ביותר</span></div>
          {records.map(([name, r]) => (
            <div class="rec-r" key={name} {...(aiOn ? hold(() => openMenu(name, [
              { ai: true, icon: <Sparkles />, label: 'איך אשפר את השיא?', run: () => askAiHold(`השיא שלי ב${name} הוא ${r.kg} ק״ג × ${r.reps}. איך כדאי להתקדם משם?`, { hint: `[CONTEXT] He long-pressed his personal record for "${name}": ${r.kg} kg x ${r.reps} reps (${r.date}). Use his training history in the data. Be brief.` }) },
              { ai: true, icon: <Sparkles />, label: 'איך מבצעים נכון?', run: () => askAiHold(`הסבר לי בקצרה איך מבצעים ${name} נכון, טעויות נפוצות, ואיך לא להיפצע.`) },
            ], `${r.kg} ק״ג × ${r.reps}`)) : {})}><span>{name}</span><span class="num">{r.kg} ק״ג × {r.reps}</span></div>
          ))}
        </div>
      )}

      <button class="g card pl-card" onClick={() => setUi({ plan: { dayId: null } })}>
        <Dumbbell />
        <span class="tx"><b>תוכנית האימונים</b><small>{s.plans.length ? (s.plans.find((x) => x.id === s.activePlan) ?? s.plans[0]).days.map((d) => d.name).join(' · ') : 'בנה או ייבא את התוכנית שלך'}</small></span>
      </button>
    </section>
  );
}
