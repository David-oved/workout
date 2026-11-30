import { useState } from 'preact/hooks';
import { Settings as Cog, Scale, Check, Dumbbell, Sparkles, Trophy, TrendingUp, ArrowUp, ArrowDown, Minus } from 'lucide-preact';
import { store } from '../core/state';
import { actions } from '../core/actions';
import { dayInfo, fmt } from '../core/calc';
import { DAY_NAMES, DAY_SHORT, addDays, dow, todayKey, weekStart } from '../core/dates';
import { ui, setUi, toast, openAdd } from '../ui/ui';
import { aiState } from '../ai/gemini';
import { sendMessage } from '../ai/chat';
import { shiftTargets, weeklyReview } from '../core/review';
import { e1rm } from '../data/exercises';
import { hold, openMenu } from '../ui/actmenu';
import { askAi as askAiHold } from '../ai/ask';
import { weekHealth, baselineOf } from '../core/health';
import { monthBars, series, trendOf, weightChange, type Trend } from '../core/trends';

type Metric = 'k' | 'p' | 'steps' | 'w';
type Tone = 'good' | 'warn' | 'mid';
interface Delta { dir: 'up' | 'down' | 'same' | 'none'; text: string; good: boolean | null }

/** מספר קצר לעמודה: 2,720 ← 2.7K */
const cmpN = (v: number) => (v >= 10000 ? Math.round(v / 1000) + 'K' : v >= 1000 ? Math.round(v / 100) / 10 + 'K' : String(Math.round(v)));
const dm = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const NONE: Trend = { cur: null, prev: null, n: 0, pct: null, targetAvg: null, offset: 0 };

/** שינוי מול השבוע שלפני, במילים. goodUp: האם עלייה היא דבר טוב (null = לא שופטים) */
function deltaOf(t: Trend, goodUp: boolean | null): Delta {
  if (t.cur === null) return { dir: 'none', text: 'עוד אין נתונים', good: null };
  if (t.pct === null) return { dir: 'none', text: 'עוד אין שבוע להשוואה', good: null };
  const p = Math.round(Math.abs(t.pct));
  if (p < 3) return { dir: 'same', text: 'בערך כמו השבוע שלפני', good: null };
  const up = t.pct > 0;
  return { dir: up ? 'up' : 'down', text: `${p}% ${up ? 'יותר' : 'פחות'} מהשבוע שלפני`, good: goodUp === null ? null : up === goodUp };
}

function DeltaChip({ d }: { d: Delta }) {
  const Ic = d.dir === 'up' ? ArrowUp : d.dir === 'down' ? ArrowDown : Minus;
  return <span class={'td ' + (d.good === true ? 'good' : d.good === false ? 'bad' : 'neu')}>{d.dir !== 'none' && <Ic />}{d.text}</span>;
}

export function ProgressScreen() {
  const tab = ui.use((u) => u.tab);
  const s = store.useWhen((x) => x, tab === 'progress');
  const today = todayKey(s.settings.resetHour);
  const ws = weekStart(today);
  const [m, setM] = useState<Metric>('k');
  const [range, setRange] = useState<'w' | 'm'>('w');

  const weights = s.weights;
  const last = weights[weights.length - 1];
  const first = weights[0];
  const goal = s.settings.profile.goalKg;
  const grow = goal > last.kg + 1, cut = goal < last.kg - 1;
  const startKg = first?.kg ?? last.kg;
  const prog = goal === startKg ? 1 : Math.max(0, Math.min(1, (last.kg - startKg) / (goal - startKg)));
  const daysSinceWeigh = Math.floor((Date.now() - new Date(last.date).getTime()) / 86400_000);

  const healthOn = !!s.settings.health?.on && Object.keys(s.health ?? {}).length > 0;
  const tk = trendOf(s, today, 'k');
  const tp = trendOf(s, today, 'p');
  const ts = healthOn ? trendOf(s, today, 'steps') : null;
  const wc = weightChange(s, today);
  const hbase = healthOn ? baselineOf(s, today) : null;

  // ---- משקל ----
  const wDir: Delta = (() => {
    if (!wc) return { dir: 'none', text: 'עוד אין מגמה', good: null };
    const a = Math.abs(wc.kg);
    if (a < 0.1) return { dir: 'same', text: 'כמעט בלי שינוי בחודש', good: null };
    const up = wc.kg > 0;
    return { dir: up ? 'up' : 'down', text: `${a.toFixed(1)} ק״ג ${up ? 'יותר' : 'פחות'} מלפני חודש`, good: grow ? up : cut ? !up : null };
  })();

  // ---- סטטוס בשפה פשוטה לכל אריח ----
  const ratioK = tk.cur !== null && tk.targetAvg ? tk.cur / tk.targetAvg : null;
  const ratioP = tp.cur !== null && tp.targetAvg ? tp.cur / tp.targetAvg : null;
  const stK: { tone: Tone; text: string } | null = ratioK === null ? null : ratioK >= 0.92 && ratioK <= 1.08 ? { tone: 'good', text: 'בול על היעד' } : ratioK < 0.92 ? { tone: 'warn', text: 'מתחת ליעד' } : { tone: 'mid', text: 'מעל היעד' };
  const stP: { tone: Tone; text: string } | null = ratioP === null ? null : ratioP >= 0.9 ? { tone: 'good', text: 'עומד ביעד' } : { tone: 'warn', text: 'חסר חלבון' };
  const stS: { tone: Tone; text: string } | null = !ts || ts.pct === null ? null : ts.pct >= 10 ? { tone: 'good', text: 'יותר מהרגיל' } : ts.pct <= -15 ? { tone: 'warn', text: 'פחות מהרגיל' } : { tone: 'mid', text: 'כמו הרגיל' };
  const left = Math.max(0, grow ? goal - last.kg : cut ? last.kg - goal : 0);
  const stW: { tone: Tone; text: string } = daysSinceWeigh >= 7 ? { tone: 'warn', text: 'הגיע זמן להישקל' } : { tone: 'mid', text: left > 0 ? `${left.toFixed(1)} ק״ג ליעד` : 'בטווח היעד' };

  const tiles: { id: Metric; label: string; value: string; unit: string; d: Delta; st: { tone: Tone; text: string } | null }[] = [
    { id: 'k', label: 'קלוריות ביום', value: tk.cur !== null ? fmt(tk.cur) : '—', unit: 'קל׳', d: deltaOf(tk, grow ? true : cut ? false : null), st: stK },
    { id: 'p', label: 'חלבון ביום', value: tp.cur !== null ? fmt(tp.cur) : '—', unit: 'ג׳', d: deltaOf(tp, true), st: stP },
    ...(ts ? [{ id: 'steps' as Metric, label: 'צעדים ביום', value: ts.cur !== null ? fmt(ts.cur) : '—', unit: '', d: deltaOf(ts, true), st: stS }] : []),
    { id: 'w', label: 'משקל', value: String(last.kg), unit: 'ק״ג', d: wDir, st: stW },
  ];

  // ---- הגרף הגדול לפי מה שנבחר ----
  const mm = m === 'w' ? null : m;
  const off0 = (mm === 'k' ? tk : mm === 'p' ? tp : mm === 'steps' ? ts : null)?.offset ?? tk.offset;
  const weekName = off0 ? 'שבוע שעבר' : 'השבוע';
  const items = mm
    ? range === 'w'
      ? series(s, today, mm, off0).map((p) => ({ label: p.today ? 'היום' : DAY_SHORT[dow(p.d)], v: p.v, target: p.target ?? null, off: !!p.off, today: !!p.today, fut: !!p.future }))
      : monthBars(s, today, mm).map((p, i) => ({ label: p.label, v: p.v, target: p.target, off: false, today: i === 3, fut: false }))
    : [];
  const maxV = Math.max(1, ...items.map((i) => i.v ?? 0), ...items.map((i) => i.target ?? 0)) * 1.1;
  const BARH = 78;
  const barColor = (v: number, target: number | null) => {
    if (mm === 'steps' || !target) return 'var(--accent)';
    const r = v / target;
    return mm === 'k' ? (r >= 0.92 && r <= 1.08 ? 'var(--accent)' : '#F5C26B') : r >= 0.9 ? 'var(--accent)' : '#F5C26B';
  };

  const cur = m === 'k' ? tk : m === 'p' ? tp : ts;
  const target = m === 'k' ? tk.targetAvg : m === 'p' ? tp.targetAvg : null;
  const insight = (() => {
    if (m === 'k' && tk.cur !== null && tk.targetAvg) {
      const diff = Math.round(Math.abs(tk.cur - tk.targetAvg));
      if (ratioK! >= 0.92 && ratioK! <= 1.08) return 'אתה על היעד. ככה ממשיכים.';
      return tk.cur < tk.targetAvg ? `חסרות לך בממוצע ${fmt(diff)} קל׳ ביום כדי להגיע ליעד.` : `אתה מעל היעד בממוצע ב-${fmt(diff)} קל׳ ביום.`;
    }
    if (m === 'p' && tp.cur !== null && tp.targetAvg) {
      const diff = Math.round(Math.abs(tp.cur - tp.targetAvg));
      return tp.cur >= tp.targetAvg * 0.9 ? 'החלבון שלך בטווח היעד.' : `חסרים לך בממוצע ${fmt(diff)} ג׳ חלבון ביום.`;
    }
    if (m === 'steps') return hbase ? `הרגיל שלך: בערך ${fmt(Math.round(hbase.steps / 100) * 100)} צעדים ביום.` : 'אחרי 3 ימים עם נתונים אלמד מה הרגיל שלך.';
    return '';
  })();
  const unit = m === 'k' ? 'קל׳ ביום' : m === 'p' ? 'ג׳ ביום' : 'צעדים ביום';
  const title = m === 'k' ? 'קלוריות' : m === 'p' ? 'חלבון' : m === 'steps' ? 'צעדים' : 'משקל';

  // איזון אכילה מול שרפה (רק כשיש נתוני תנועה)
  const hw = healthOn ? weekHealth(s, today, (d) => { const i = dayInfo(s, d); return i.tracked && i.entries.length ? i.eaten.k : null; }) : null;
  const balText = (() => {
    if (!hw || hw.bal === null) return '';
    const b = hw.bal, w = hw.kgWeek ?? 0;
    const per = `${b >= 0 ? 'עודף' : 'גירעון'} של כ-${fmt(Math.abs(b))} קל׳ ליום (אכלת ${fmt(hw.avgEaten!)}, שרפת בערך ${fmt(hw.avgBurn!)}), שזה בערך ${w >= 0 ? '+' : '-'}${Math.abs(w).toFixed(1)} ק״ג בשבוע`;
    if (grow && b < 150) return `${per}. למסה כדאי עודף של כ-300, כלומר להוסיף בערך ${fmt(Math.max(50, Math.round((300 - b) / 50) * 50))} קל׳ ביום.`;
    if (cut && b > -150) return `${per}. לחיטוב כדאי גירעון של כ-300, כלומר להוריד בערך ${fmt(Math.max(50, Math.round((b + 300) / 50) * 50))} קל׳ ביום.`;
    return `${per}.`;
  })();

  // ---- גרף משקל ----
  const pts = [...weights].sort((a, b) => a.date.localeCompare(b.date)).slice(-8);
  const wChart = (() => {
    if (pts.length < 2) return null;
    const mn = Math.min(...pts.map((p) => p.kg)), mx = Math.max(...pts.map((p) => p.kg));
    const rng = Math.max(0.6, mx - mn);
    return pts.map((p, i) => ({ x: 24 + (i / (pts.length - 1)) * 252, y: 26 + (1 - (p.kg - mn) / rng) * 56, kg: p.kg, d: p.date }));
  })();

  const [wv, setWv] = useState('');
  const [adding, setAdding] = useState(false);
  const saveW = () => {
    const v = Number(wv.replace(',', '.'));
    if (!v || v < 30 || v > 200) return;
    actions.logWeight(today, v);
    setWv(''); setAdding(false);
    toast(`נשמר: ${v} ק״ג`);
  };

  const review = weeklyReview(s, today);
  const aiOn = aiState.use((x) => x.configured);
  const applyShift = (d: number) => {
    const before = s.settings.targets;
    actions.saveSettings({ targets: shiftTargets(before, d) });
    toast(`יעד הקלוריות ${d > 0 ? "עלה" : "ירד"} ב-${Math.abs(d)}`, () => actions.saveSettings({ targets: before }));
  };
  const askAi = () => {
    openAdd(undefined, undefined, 'chat');
    if (aiOn) void sendMessage('תן לי סקירה שבועית: האם אני בקצב הנכון לעלייה במשקל, מה לשפר באכילה ובאימונים, ומה הצעד הכי חשוב לשבוע הקרוב?', []);
  };
  const records = (() => {
    const best = new Map<string, { kg: number; reps: number; date: string; e: number }>();
    for (const se of s.sessions) for (const ex of se.exercises) for (const st of ex.sets) {
      if (st.kg <= 0) continue;
      const e = e1rm(st.kg, st.reps);
      const cur2 = best.get(ex.name);
      if (!cur2 || e > cur2.e) best.set(ex.name, { kg: st.kg, reps: st.reps, date: se.date, e });
    }
    return [...best.entries()].sort((a, b) => b[1].date.localeCompare(a[1].date)).slice(0, 6);
  })();

  const weekWorkouts = s.workouts.filter((w) => w.date >= ws && w.date <= addDays(ws, 6)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  return (
    <section class={'screen' + (tab === 'progress' ? ' on' : '')} aria-label="התקדמות">
      <div class="hd">
        <div><div class="t">התקדמות</div><div class="s">היעד: {goal} ק״ג · עכשיו {last.kg}</div></div>
        <button class="g ib" aria-label="הגדרות" onClick={() => setUi({ settingsOpen: true })}><Cog /></button>
      </div>

      <div class="sec" style={{ marginTop: 4 }}><span>{tk.offset ? 'שבוע שעבר' : 'השבוע'} · ראשון עד שבת, ימים שהסתיימו</span></div>
      <div class="tiles">
        {tiles.map((t) => (
          <button class={'g tile' + (m === t.id ? ' on' : '')} key={t.id} onClick={() => setM(t.id)} aria-pressed={m === t.id}>
            <span class="tl">{t.label}</span>
            <b class="tv num">{t.value}{t.unit && <small>{t.unit}</small>}</b>
            <DeltaChip d={t.d} />
            {t.st && <span class={'tst ' + t.st.tone}>{t.st.text}</span>}
          </button>
        ))}
      </div>

      <div class="g card trc">
        <div class="ch"><b>{title}</b>{mm && (
          <span class="rng">
            <button class={range === 'w' ? 'on' : ''} onClick={() => setRange('w')}>{weekName}</button>
            <button class={range === 'm' ? 'on' : ''} onClick={() => setRange('m')}>4 שבועות</button>
          </span>
        )}</div>

        {mm && (
          <>
            <div class="trh">
              <b class="num">{cur?.cur != null ? fmt(cur.cur) : '—'}</b><span class="mu">{unit}, ממוצע {weekName}</span>
              <DeltaChip d={deltaOf(cur ?? NONE, mm === 'k' ? (grow ? true : cut ? false : null) : true)} />
            </div>
            {target ? <div class="mu trs num">היעד שלך: {fmt(target)} {m === 'k' ? 'קל׳' : 'ג׳'} ביום</div> : null}
            {items.some((i) => i.v !== null) ? (
              <div class="trbars">
                {items.map((it, idx) => {
                  const h = it.v ? Math.max(4, (it.v / maxV) * BARH) : 0;
                  return (
                    <div class={'tb' + (it.off ? ' off' : '') + (it.fut ? ' fut' : '')} key={idx}>
                      <div class="tbt">
                        {it.v !== null && <small class="tbv num" style={{ bottom: h + 3 }}>{cmpN(it.v)}</small>}
                        <div class="tbf" style={{ height: h, background: it.v ? (it.today && range === 'w' ? 'var(--accent)' : barColor(it.v, it.target)) : undefined, opacity: it.today && range === 'w' ? 0.5 : 1 }} />
                        {it.target && !it.off && <div class="tbk" style={{ bottom: (it.target / maxV) * BARH }} />}
                        {it.off && <small class="bc-off">חופש</small>}
                        {it.fut && <i class="tbd" />}
                      </div>
                      <span class="mu" style={{ color: it.today ? 'var(--accent)' : undefined }}>{it.label}</span>
                    </div>
                  );
                })}
              </div>
            ) : <div class="emp">עוד אין נתונים להצגה. ברגע שיהיו, הגרף יתמלא.</div>}
            {mm !== 'steps' && <div class="mu trl">הקו המקווקו הוא היעד. עמודה ירוקה: קרוב ליעד. כתומה: רחוק ממנו. היום (בהיר) עוד לא נגמר.</div>}
            {insight && <div class="trn">{insight}</div>}
            {m === 'k' && balText && <div class="trn" style={{ marginTop: 8 }}>{balText}</div>}
          </>
        )}

        {m === 'w' && (
          <>
            <div class="trh"><b class="num">{last.kg}</b><span class="mu">ק״ג עכשיו</span><DeltaChip d={wDir} /></div>
            {wChart ? (
              <svg viewBox="0 0 300 118" width="100%" class="wsvg" role="img" aria-label="גרף משקל">
                <polyline points={wChart.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
                {wChart.map((p, i) => (
                  <g key={i}>
                    <circle cx={p.x} cy={p.y} r={i === wChart.length - 1 ? 5 : 3.5} fill="var(--accent)" />
                    <text x={p.x} y={p.y - 10} text-anchor="middle" font-size="11" fill="currentColor" class="num">{p.kg}</text>
                  </g>
                ))}
                <text x={wChart[0].x} y="112" text-anchor="middle" font-size="10" fill="var(--mu2)" class="num">{dm(wChart[0].d)}</text>
                <text x={wChart[wChart.length - 1].x} y="112" text-anchor="middle" font-size="10" fill="var(--mu2)" class="num">{dm(wChart[wChart.length - 1].d)}</text>
              </svg>
            ) : <div class="emp">צריך לפחות שתי שקילות כדי לראות גרף. שקילה פעם בשבוע מספיקה.</div>}
            <div class="trn">{wc ? `${wc.kg >= 0 ? 'עלית' : 'ירדת'} ${Math.abs(wc.kg).toFixed(1)} ק״ג בחודש האחרון. ` : ''}{left > 0 ? `נשארו ${left.toFixed(1)} ק״ג ליעד (${goal}).` : 'אתה בטווח היעד.'}</div>
          </>
        )}
      </div>

      <div class="g card rv">
        <div class="ch"><b><TrendingUp />מה כדאי לעשות</b><span class="mu">לפי 14 ימים אחרונים</span></div>
        {review.lines.map((l, i) => <div class={'rv-l ' + l.tone} key={i}><i />{l.text}</div>)}
        {review.action && (
          <button class="btn primary block" style={{ marginTop: 12 }} onClick={() => applyShift(review.action!.deltaK)}>{review.action.label}</button>
        )}
        <button class="btn block" style={{ marginTop: 8 }} onClick={askAi}><Sparkles />סכם לי עם ה-AI</button>
      </div>

      <div class="g card">
        <div class="ch"><b>שקילה</b><span class="mu num">{daysSinceWeigh <= 0 ? 'נשקלת היום' : `נשקלת לפני ${daysSinceWeigh} ימים`}</span></div>
        <div style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,.08)', margin: '2px 0 6px', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${prog * 100}%`, background: 'var(--accent)', borderRadius: 4, marginLeft: 'auto', transition: 'width .6s' }} />
        </div>
        <div class="mu num">{left > 0 ? `נשארו ${left.toFixed(1)} ק״ג ליעד` : 'הגעת ליעד'}</div>
        {adding ? (
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <input class="inp num" style={{ flex: 1 }} inputMode="decimal" placeholder="משקל בק״ג" value={wv} onInput={(e) => setWv((e.target as HTMLInputElement).value)} autoFocus />
            <button class="btn primary" onClick={saveW}><Check /> שמור</button>
          </div>
        ) : (
          <button class={'btn block' + (daysSinceWeigh >= 7 ? ' primary' : '')} style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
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

      <div class="g card" style={{ padding: '16px 0 4px' }}>
        <div class="ch" style={{ padding: '0 16px' }}><b>אימונים השבוע</b><span class="mu">{weekWorkouts.filter((w) => w.status === 'done').length} מתוך {weekWorkouts.filter((w) => w.status !== 'skipped').length}</span></div>
        {weekWorkouts.length === 0 && <div class="emp">אין אימונים השבוע. אפשר להוסיף מלוח השנה.</div>}
        {weekWorkouts.map((w) => (
          <button class="ev" key={w.id} onClick={() => setUi({ workoutSheet: { id: w.id, date: w.date } })}>
            {w.status === 'done' ? <Check class="ok" /> : <Dumbbell />}
            <div style={{ textDecoration: w.status === 'skipped' ? 'line-through' : undefined, opacity: w.status === 'skipped' ? 0.5 : 1 }}>
              {w.title}<small>{DAY_NAMES[dow(w.date)]} · {w.time}{w.status === 'done' ? ' · בוצע' : w.status === 'skipped' ? ' · בוטל' : ''}</small>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
