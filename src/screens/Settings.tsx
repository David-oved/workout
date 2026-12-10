import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { X, Mic, ChevronLeft, ChevronRight, User, Target, CalendarDays, CalendarPlus, Copy, Sparkles, Utensils, Sunrise, Download, Upload, RefreshCw, Plus, Minus, Trash, Info, Dumbbell, Bell, Footprints } from 'lucide-preact';
import { store, update, defaultState } from '../core/state';
import { actions } from '../core/actions';
import { fmt, suggestTargets } from '../core/calc';
import { trackedPerWeek } from '../core/tracking';
import { DAY_NAMES, todayKey, uid } from '../core/dates';
import { setUi, ui, toast, openAdd } from '../ui/ui';
import { clearAiLog, readAiLog, type AiLogRow } from '../ai/gemini';
import { aiState, getAiKey, maskKey, clearAiKey, testModel, refreshModels, scanModels } from '../ai/gemini';
import { allowedLevels, modelHint, resolveThinking, THINK_LABELS, type Think } from '../ai/pure';
import { addDoc, docsState, loadDocs, removeDoc, toggleDoc } from '../ai/docs';
import { AiSetup } from './AiChat';
import { bridge, scriptSource, pingBridge, connectBridge, disconnectBridge, refreshEvents, syncWorkouts } from '../core/bridge';
import { push, enablePush, disablePush, testPush } from '../push/push';
import { syncWorkouts as syncCal } from '../core/bridge';
import { feedState, feedUrl, webcalUrl, hasToken, verifyToken, saveToken, enableFeed, disconnectFeed, syncFeed } from '../core/calfeed';
import { FullScreen, Sheet } from '../ui/components';
import { exportBackup, importBackup } from '../core/backup';
import { clearLog, fmtSnap, readLog, snapshot } from '../viewportLog';
import { srvEnabled, setSrvEnabled } from '../siri/cfg';
import { healthUrl, healthState, syncHealth } from '../siri/health';
import { baselineOf } from '../core/health';
import { siri, enableSiri, disableSiri, rotateSiri, siriCode, siriUrl, photoUrl, statusUrl, testSiri } from '../siri/siri';
import { APP_VERSION, BUILD_ID, updater, checkForUpdate, applyUpdate } from '../update/updater';
import type { Macros, Profile, TargetKey } from '../core/types';
import { THEMES, themeOf } from '../ui/themes';
import { startTour } from './Tour';
import { GoalFields } from './GoalFields';

type Page = 'home' | 'profile' | 'targets' | 'week' | 'meals' | 'backup' | 'updates' | 'calendar' | 'gcal' | 'cals' | 'ai' | 'aimodels' | 'aiknow' | 'remind' | 'look' | 'siri' | 'ailog' | 'health';
/** לאן חוזרים מכל מסך (ברירת מחדל: הגדרות) */
const PARENT: Partial<Record<Page, Page>> = { aimodels: 'ai', aiknow: 'ai', ailog: 'ai', gcal: 'cals', calendar: 'cals' };
const TITLES: Record<Page, string> = {
  look: 'מראה והתנהגות', health: 'תנועה ושריפה', siri: 'Siri וקיצורים', ailog: 'יומן קריאות ל-AI',
  home: 'הגדרות', profile: 'פרופיל', targets: 'יעדי תזונה', week: 'שבוע ואימונים', meals: 'ארוחות וימים', backup: 'גיבוי ושחזור', updates: 'עדכונים ואבחון', calendar: 'פיד לקריאה בלבד', gcal: 'Google Calendar', cals: 'יומנים וסנכרון', ai: 'AI תזונה', aimodels: 'מודלים וחשיבה', aiknow: 'ידע וזיכרון', remind: 'תזכורות והתראות',
};
const TARGETS: [TargetKey, string][] = [
  ['dorm-rest', 'מעונות · מנוחה'], ['dorm-train', 'מעונות · אימון'], ['home-rest', 'בית · מנוחה'], ['home-train', 'בית · אימון'],
];
const nv = (e: Event) => (e.target as HTMLInputElement).value;

function Row({ icon, title, value, onClick, badge, danger }: { icon: ComponentChildren; title: string; value?: string; onClick: () => void; badge?: boolean; danger?: boolean }) {
  return (
    <button class="lrow" onClick={onClick}>
      <span class={'li' + (danger ? ' dg' : '')}>{icon}</span>
      <span class="lt" style={danger ? { color: 'var(--danger)' } : undefined}>{title}{value && <small>{value}</small>}</span>
      {badge && <i class="bdg" />}
      <ChevronLeft class="lc" />
    </button>
  );
}

function Step({ label, value, step, unit, onChange }: { label: string; value: number; step: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <div class="stp">
      <span>{label}{unit && <small class="mu"> {unit}</small>}</span>
      <div class="sc">
        <button aria-label="הפחת" onClick={() => onChange(Math.max(0, value - step))}><Minus size={18} /></button>
        <input class="num" inputMode="numeric" value={value} onChange={(e) => onChange(Number(nv(e)) || 0)} />
        <button aria-label="הוסף" onClick={() => onChange(value + step)}><Plus size={18} /></button>
      </div>
    </div>
  );
}

function diag() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const t = cs.paddingTop, b = cs.paddingBottom;
  probe.remove();
  const sa = (navigator as any).standalone === true || matchMedia('(display-mode: standalone)').matches;
  return `חלון ${innerWidth}×${innerHeight} · מסך ${screen.width}×${screen.height} · safe ${t}/${b} · ${sa ? 'מסך הבית' : 'דפדפן'}`;
}

/** יומן גובה המסך: מה iOS דיווח ומתי השתנה. אם יש רווח שחור, הפער (gap) יהיה בערך 62 */
function VpLog() {
  const [, setN] = useState(0);
  const now = snapshot('now');
  const log = readLog().slice(-14).reverse();
  const text = [fmtSnap(now), '--- log ---', ...readLog().reverse().map(fmtSnap)].join('\n');
  return (
    <div class="g card" style={{ marginTop: 10 }}>
      <div class="mu" style={{ fontSize: 12.5, marginBottom: 6 }}>אבחון גובה המסך. אם יש רווח שחור למטה, כתוב לי את השורה הראשונה (gap)</div>
      <pre class="adet" style={{ direction: 'ltr', textAlign: 'left', maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 10.5, margin: 0 }}>{[fmtSnap(now), ...log.map(fmtSnap)].join('\n')}</pre>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button class="btn sm" onClick={() => setN((n) => n + 1)}>רענן</button>
        <button class="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(text); toast('הועתק'); } catch { toast('ההעתקה נכשלה'); } }}>העתק הכל</button>
        <button class="btn sm" onClick={() => { clearLog(); setN((n) => n + 1); }}>נקה</button>
      </div>
    </div>
  );
}

/** יומן קריאות ל-AI: כמה ניסיונות נדרשו להודעה ומה נכשל, כדי לאתר את הסיבה */
function AiLogView() {
  const [, setN] = useState(0);
  const rows = readAiLog();
  const turns = new Map<string, AiLogRow[]>();
  for (const r of rows) turns.set(r.turn, [...(turns.get(r.turn) ?? []), r]);
  const list = [...turns.values()];
  const first = list.filter((x) => x[0].ok).length;
  const fails = new Map<string, number>();
  for (const r of rows) if (!r.ok) { const k = r.note.replace(/[0-9]+ תווים/, '').replace(/^(HTTP \d+).*/, '$1').slice(0, 40); fails.set(k, (fails.get(k) ?? 0) + 1); }
  const top = [...fails.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const hm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`; };
  const line = (r: AiLogRow) => `${hm(r.t)} #${r.turn} ${r.ok ? 'OK ' : 'ERR'} ${r.model} [${r.v}] ${(r.ms / 1000).toFixed(1)}s ${r.note}`;
  const text = rows.slice().reverse().map(line).join('\n');
  return (
    <>
      <div class="g card">
        {list.length === 0 ? <div class="mu">עוד אין נתונים. שלח כמה הודעות ל-AI וחזור לכאן.</div> : (
          <>
            <div style={{ fontSize: 15, lineHeight: 1.7 }}>
              <div>מתוך <b class="num">{list.length}</b> הודעות אחרונות, <b class="num">{first}</b> הצליחו בניסיון הראשון (<span class="num">{Math.round((first / list.length) * 100)}%</span>)</div>
              <div>ממוצע <b class="num">{(rows.length / list.length).toFixed(1)}</b> קריאות להודעה</div>
            </div>
            {top.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div class="mu" style={{ fontSize: 12.5, marginBottom: 4 }}>הכשלים הנפוצים</div>
                {top.map(([k, n]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, padding: '3px 0' }}><span dir="ltr" style={{ textAlign: 'left' }}>{k}</span><b class="num">{n}</b></div>)}
              </div>
            )}
          </>
        )}
      </div>
      <pre class="adet" style={{ direction: 'ltr', textAlign: 'left', whiteSpace: 'pre-wrap', fontSize: 10.5, maxHeight: 320, overflow: 'auto', marginTop: 10 }}>{rows.slice(-25).reverse().map(line).join('\n') || '—'}</pre>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button class="btn sm" onClick={() => setN((n) => n + 1)}>רענן</button>
        <button class="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(text); toast('הועתק'); } catch { toast('ההעתקה נכשלה'); } }}>העתק הכל</button>
        <button class="btn sm" onClick={() => { clearAiLog(); setN((n) => n + 1); }}>נקה</button>
      </div>
    </>
  );
}

function SettingsBody() {
  const [page, setPage] = useState<Page>(() => (ui.get().settingsPage as Page) || 'home');
  useEffect(() => { if (ui.get().settingsPage) setUi({ settingsPage: null }); }, []);
  const fs_ = feedState.use((x) => x);
  const sr = siri.use((x) => x);
  const siriOn = sr.on;
  const [srvOn, setSrvOn] = useState(srvEnabled());
  const [tok, setTok] = useState('');
  const [busy, setBusy] = useState(false);
  const [tokErr, setTokErr] = useState('');
  const br = bridge.use((x) => x);
  const pu = push.use((x) => x);
  const aiS = aiState.use((x) => x);
  const docsS = docsState.use((x) => x);
  useEffect(() => { void loadDocs(); }, []);
  const docRef = useRef<HTMLInputElement>(null);
  const [memTxt, setMemTxt] = useState('');
  const setAi = (patch: Partial<typeof set.ai>) => actions.saveSettings({ ai: { ...set.ai, ...patch } });
  const [gurl, setGurl] = useState('');
  const [gerr, setGerr] = useState('');
  const settingsOpen = ui.use((x) => x.settingsOpen);
  const s = store.useWhen((x) => x, settingsOpen);
  const u = updater.use((x) => x);
  const set = s.settings;
  const p = set.profile;
  const [tsel, setTsel] = useState<TargetKey>('dorm-train');
  const [rt, setRt] = useState<{ id?: string; dow: number; title: string; time: string } | null>(null);
  const [ml, setMl] = useState<{ id: string; name: string; time: string; isNew?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const setProfile = (patch: Partial<Profile>) => actions.saveSettings({ profile: { ...p, ...patch } });
  const setTarget = (key: TargetKey, m: keyof Macros, v: number) =>
    actions.saveSettings({ targets: { ...set.targets, [key]: { ...set.targets[key], [m]: v } } });
  const recalc = () => {
    const old = set.targets;
    actions.saveSettings({ targets: suggestTargets(p) });
    toast('היעדים חושבו מהפרופיל', () => actions.saveSettings({ targets: old }));
  };

  const last = s.meta.lastBackup;
  const lastTxt = last ? new Date(last).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' }) : 'עוד לא גובה';
  const updAvail = u.status === 'available';
  const hdr = TITLES[page];

  const T = set.targets[tsel];
  const macroKcal = T.p * 4 + T.c * 4 + T.f * 9;

  const saveRt = () => {
    if (!rt) return;
    const title = rt.title.trim() || 'אימון';
    if (rt.id) actions.saveRoutine(set.routine.map((r) => (r.id === rt.id ? { ...r, title, time: rt.time, dow: rt.dow } : r)));
    else actions.saveRoutine([...set.routine, { id: uid(), dow: rt.dow, time: rt.time, title }]);
    setRt(null);
  };
  const saveMl = () => {
    if (!ml) return;
    const name = ml.name.trim() || 'ארוחה';
    if (ml.isNew) actions.saveSettings({ slots: [...set.slots, { id: ml.id, name, time: ml.time }] });
    else actions.saveSettings({ slots: set.slots.map((x) => (x.id === ml.id ? { ...x, name, time: ml.time } : x)) });
    setMl(null);
  };

  return (
    <>
      <div class="hd" style={{ marginBottom: 10 }}>
        <div>
          {page !== 'home' && <button class="back" onClick={() => setPage(PARENT[page] ?? 'home')}><ChevronRight />{TITLES[PARENT[page] ?? 'home']}</button>}
          <div class="t">{hdr}</div>
          {page === 'home' && <div class="s">הכל ניתן לשינוי, והשינויים נשמרים מיד</div>}
        </div>
        <button class="g ib" onClick={() => setUi({ settingsOpen: false })} aria-label="סגור"><X /></button>
      </div>

      <div class="fs-body" style={{ paddingBottom: 60 }}>
        {page === 'home' && (
          <>
            <div class="sec"><span>אני</span></div>
            <div class="g rows">
              <Row icon={<User />} title="פרופיל" value={`${p.sex === 'f' ? 'אישה' : 'גבר'} · גיל ${p.age} · ${p.heightCm} ס״מ · ${p.weightKg}→${p.goalKg} ק״ג`} onClick={() => setPage('profile')} />
              <Row icon={<Target />} title="יעדי תזונה" value={`${fmt(set.targets['dorm-train'].k)} קל׳ באימון · ${fmt(set.targets['dorm-rest'].k)} במנוחה`} onClick={() => setPage('targets')} />
            </div>

            <div class="sec"><span>השגרה שלי</span></div>
            <div class="g rows">
              <Row icon={<Utensils />} title="ארוחות וימים" value={`${set.slots.length} ארוחות · סופרים ${trackedPerWeek(s)} ימים · היום מתחיל ${set.resetHour === 0 ? 'בחצות' : `ב-0${set.resetHour}:00`}`} onClick={() => setPage('meals')} />
              <Row icon={<CalendarDays />} title="שבוע ואימונים" value={`${set.routine.length} אימונים בשבוע · ${set.places.filter((x) => x === 'dorm').length} ימי מעונות`} onClick={() => setPage('week')} />
              <Row icon={<Dumbbell />} title="תוכנית אימונים" value={s.plans.length ? `${(s.plans.find((x) => x.id === s.activePlan) ?? s.plans[0]).days.length} ימים בתוכנית` : 'בנה או ייבא תוכנית'} badge={!s.plans.length} onClick={() => setUi({ settingsOpen: false, plan: { dayId: null } })} />
            </div>

            <div class="sec"><span>AI וקיצורים</span></div>
            <div class="g rows">
              <Row icon={<Sparkles />} title="AI תזונה (Gemini)" value={aiS.configured ? 'מחובר' : 'הערכת קלוריות מטקסט ותמונה'} badge={!aiS.configured} onClick={() => setPage('ai')} />
              <Row icon={<Footprints />} title="תנועה ושריפה" value={set.health.on ? (Object.keys(s.health).length ? 'מחובר · צעדים וקלוריות מהטלפון' : 'מחכה לנתונים מהקיצור') : 'צעדים מאפליקציית בריאות, והיעד מתאים את עצמו'} badge={!set.health.on} onClick={() => setPage('health')} />
              <Row icon={<Mic />} title="Siri וקיצורים" value={siriOn ? `פעיל · ניתוח בשרת ${srvOn ? 'פעיל' : 'כבוי'}` : 'רשום ארוחה בקול או בתמונה'} badge={!siriOn} onClick={() => setPage('siri')} />
            </div>

            <div class="sec"><span>התראות ויומנים</span></div>
            <div class="g rows">
              <Row icon={<Bell />} title="תזכורות והתראות" value={pu.on ? 'התראות Push פעילות' : 'לא מופעלות'} badge={!pu.on && pu.support === 'ok'} onClick={() => setPage('remind')} />
              <Row icon={<CalendarPlus />} title="יומנים וסנכרון" value={`Google ${br.connected ? 'מחובר' : 'לא מחובר'} · פיד לקריאה ${set.cal.enabled ? 'פעיל' : 'כבוי'}`} onClick={() => setPage('cals')} />
            </div>

            <div class="sec"><span>האפליקציה</span></div>
            <div class="g rows">
              <Row icon={<Sparkles />} title="מראה והתנהגות" value={`ערכה: ${themeOf(set.show.theme).name} · אפקטים ${set.show.wow === false ? 'כבויים' : 'פעילים'} · אנימציות ${set.show.fx ? 'פעילות' : 'כבויות'} · מבט מהיר ${set.show.glance === false ? 'כבוי' : 'פעיל'}`} onClick={() => setPage('look')} />
              <Row icon={<Download />} title="גיבוי ושחזור" value={`גיבוי אחרון: ${lastTxt}`} onClick={() => setPage('backup')} />
              <Row icon={<Sparkles />} title="הדרכה קצרה" value="איך משתמשים באפליקציה, בחמישה כרטיסים" onClick={startTour} />
              <Row icon={<RefreshCw />} title="עדכונים ואבחון" value={updAvail ? 'יש גרסה חדשה' : `גרסה ${APP_VERSION}`} badge={updAvail} onClick={() => setPage('updates')} />
            </div>

            <div class="g rows" style={{ marginTop: 18 }}>
              <Row danger icon={<Trash />} title="מחק את כל הנתונים" value="אי אפשר לשחזר בלי גיבוי" onClick={() => {
                if (!confirm('למחוק את כל הנתונים? אי אפשר לשחזר בלי גיבוי.')) return;
                if (!confirm('בטוח? כל הארוחות, האימונים והמשקל יימחקו מהטלפון הזה.')) return;
                update(() => defaultState());
                setUi({ settingsOpen: false });
                toast('הכל נמחק');
              }} />
            </div>
          </>
        )}

        {page === 'siri' && (() => {
          const copy = async (v: string) => { try { await navigator.clipboard.writeText(v); toast('הכתובת הועתקה'); } catch { toast('ההעתקה נכשלה'); } };
          const Addr = ({ v, label }: { v: string; label: string }) => (
            <>
              <pre class="adet" style={{ direction: 'ltr', textAlign: 'left', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 11.5, margin: 0 }}>{v}</pre>
              <div style={{ display: 'flex', gap: 8, margin: '10px 0 4px', flexWrap: 'wrap' }}>
                <button class="btn primary sm" onClick={() => void copy(v)}>{label}</button>
              </div>
            </>
          );
          return (
            <>
              <div class="g rows">
                <button class="row2" onClick={() => (sr.on ? disableSiri() : enableSiri())}>
                  <span>קיצורים לרישום ארוחות<small>שולחים ארוחה מהטלפון בקול, בטקסט או בתמונה, והיא מחכה לאישור במסך היום.</small></span>
                  <span class={'tgl' + (sr.on ? ' on' : '')} />
                </button>
              </div>
              {sr.on && (
                <>
                  <div class="sec"><span>הקוד האישי שלך</span></div>
                  <div class="g card">
                    <div class="mu" style={{ marginBottom: 10, lineHeight: 1.6 }}>הקיצור של workOut מבקש את הקוד בפעם הראשונה ושומר אותו. לא לשתף אותו עם אחרים.</div>
                    <button class="btn primary block" onClick={async () => { try { await navigator.clipboard.writeText(siriCode()); toast('הקוד הועתק'); } catch { toast('ההעתקה נכשלה'); } }}>העתק קוד</button>
                  </div>

                  <div class="sec"><span>ניתוח בשרת</span></div>
                  <div class="g rows">
                    <button class="row2" onClick={() => { const v = !srvOn; setSrvOn(v); setSrvEnabled(v); toast(v ? 'הניתוח בשרת פעיל' : 'המפתח נמחק מהשרת'); }}>
                      <span>ניתוח גם כשהאפליקציה סגורה<small>הכרטיסים מוכנים כשאתה נכנס. השרת מנתח לפי הסדר ומנסה שוב לבד אחרי תקלה או רשת חלשה. דורש חיבור AI.</small></span>
                      <span class={'tgl' + (srvOn ? ' on' : '')} />
                    </button>
                  </div>
                  <div class="note">כשזה פעיל, מפתח ה-Gemini נשמר גם ב-Worker הפרטי שלך ב-Cloudflare (לא בגיבוי ולא ב-GitHub). כיבוי המתג מוחק אותו משם.</div>

                  <div class="sec"><span>הקיצורים (פתח כדי לבנות)</span></div>
                  <details class="g card scd">
                    <summary><b>רישום בקול או בטקסט</b><small>״היי Siri, רשום ארוחה״</small></summary>
                    <Addr v={siriUrl()} label="העתק כתובת" />
                    <ol>
                      <li>בקיצורים: + לקיצור חדש.</li>
                      <li>פעולה <b>״הכתבת טקסט״</b>, שפה: עברית.</li>
                      <li>פעולה <b>״קבל תוכן של כתובת URL״</b> עם הכתובת מכאן. הצג עוד ← שיטה <b>POST</b>, גוף <b>JSON</b>, שדה טקסט: מפתח <b>text</b>, ערך = הטקסט המוכתב.</li>
                      <li>רשות: ״הצג התראה״ עם התוצאה (״נרשם ✓״).</li>
                      <li>שם לקיצור, למשל ״רשום ארוחה״.</li>
                    </ol>
                    <div class="mu">אם Siri לא בעברית, תן שם באנגלית (Log meal). עם כפתור פעולה: הגדרות ← כפתור פעולה ← קיצור.</div>
                    <div style={{ marginTop: 10 }}><button class="btn sm" disabled={sr.busy} onClick={() => void testSiri()}>שלח בדיקה</button></div>
                    {sr.msg && <div class="mu" style={{ marginTop: 8 }}>{sr.msg}</div>}
                  </details>
                  <details class="g card scd">
                    <summary><b>רישום מתמונה</b><small>מצלמים, מוסיפים הערה, והכרטיס מוכן</small></summary>
                    <Addr v={photoUrl()} label="העתק כתובת לתמונות" />
                    <ol>
                      <li><b>״בחר מתפריט״</b>: ״מצלמה״ (פעולה ״צלם תמונה״) ו״גלריה״ (״בחר תמונות״, בלי בחירה מרובה).</li>
                      <li><b>״בקש קלט״</b> מסוג טקסט: ״רוצה להוסיף הערה? (אפשר לדלג)״.</li>
                      <li><b>״המר תמונה״</b> ל-JPEG, ואחריה <b>״שנה גודל״</b> לרוחב 1280.</li>
                      <li><b>״קידוד Base64״</b> עם מעברי שורה: ללא.</li>
                      <li><b>״קבל תוכן של כתובת URL״</b>: POST, גוף <b>טופס</b>, שני שדות טקסט: <b>image</b> = הקידוד, <b>text</b> = ההערה (יכולה להיות ריקה).</li>
                    </ol>
                    <div class="mu">לבדיקה: ההתראה בסוף אומרת ״התמונה נרשמה ✓״. אם כתוב ״בלי תמונה״, היא גם מפרטת מה הגיע.</div>
                  </details>
                  <details class="g card scd">
                    <summary><b>״כמה נשאר לי היום?״</b><small>Siri מקריא קלוריות וחלבון שנשארו</small></summary>
                    <Addr v={statusUrl()} label="העתק כתובת" />
                    <ol>
                      <li><b>״קבל תוכן של כתובת URL״</b> עם הכתובת הזו (GET, בלי גוף).</li>
                      <li><b>״אמור טקסט״</b> עם התוצאה, ושם לקיצור: ״כמה נשאר לי״.</li>
                    </ol>
                  </details>

                  <div class="sec"><span>אבטחה</span></div>
                  <div class="g card">
                    <div class="mu" style={{ lineHeight: 1.6 }}>הכתובות כוללות מפתח אישי. מי שיש לו אותן יכול לשלוח לך ארוחות ולשאול כמה נשאר לך, לכן הן נשמרות רק בטלפון ולא בגיבוי. אם הן דלפו, צור כתובת חדשה (הקיצורים הישנים יפסיקו לעבוד ויצטרכו עדכון).</div>
                    <button class="btn block" style={{ marginTop: 10 }} onClick={() => { if (confirm('ליצור כתובת חדשה? הקיצורים הישנים יפסיקו לעבוד.')) rotateSiri(); }}>צור כתובת חדשה</button>
                  </div>
                  <div class="note">אנדרואיד: אותן כתובות עובדות עם אפליקציות כמו HTTP Shortcuts או Tasker (שליחת POST או GET לכתובת).</div>
                </>
              )}
            </>
          );
        })()}

        {page === 'health' && (() => {
          const hs = healthState.use((x) => x);
          const days = Object.keys(s.health).sort();
          const lastDay = days.at(-1);
          const bs = baselineOf(s, todayKey(set.resetHour));
          const copy = async (v: string, msg: string) => { try { await navigator.clipboard.writeText(v); toast(msg); } catch { toast('ההעתקה נכשלה'); } };
          // נבנה ברגע ההעתקה, כדי שהכתובת תמיד תהיה העדכנית (גם אחרי יצירת כתובת חדשה)
          const makePrompt = () => `Shortcut: "Send Health" (build it by hand, the Shortcuts AI cannot create Health actions)

1. Shortcuts > + (new shortcut). Add the action "Find Health Samples".
   - Add Filter: Type = Steps
   - Add Filter: Start Date = Today
   - If there is a "Limit" option, turn it off.
2. Add "Calculate Statistics". Change the operation from Average to Sum. The input is the previous result (automatic).
3. Add "Current Date", then "Format Date" (input: Current Date). Date Format = Custom, format text: yyyy-MM-dd
4. Add a "Text" action and type exactly this, then insert the two variables from the variable bar above the keyboard:
   ${healthUrl()}?day=[Formatted Date]&steps=[Statistics]
   ([Formatted Date] = the output of Format Date, [Statistics] = the output of Calculate Statistics. They must be real variables, not typed text.)
5. Add "Get Contents of URL". For the URL choose the variable "Text" (step 4). Method stays GET.
6. Add "Show Result" (only for the first test run; delete it before using the automations).
7. Run it once and allow access to Health. The result should start with a check mark and the number of steps.

Automation (runs by itself, 5 times a day): Shortcuts > Automation > + > Time of Day > 09:00 > Daily > Run Shortcut: Send Health > choose "Run Immediately" (not "Ask Before Running") and turn off "Notify When Run". One automation can only have one time, so create five of them: 09:00, 13:00, 17:00, 21:00 and 23:55 (the last one closes the day). Before creating them, delete the "Show Result" action from the shortcut so it runs silently.

Optional, only with Apple Watch: add a second "Find Health Samples" (Type = Active Energy, Start Date = Today) + "Calculate Statistics" (Sum), and append &active=[Statistics 2] to the Text in step 4.`;
          return (
            <>
              <div class="g rows">
                <button class="row2" onClick={() => {
                  const v = !set.health.on;
                  if (v && !sr.on) enableSiri();
                  actions.saveSettings({ health: { ...set.health, on: v } });
                  if (v) void syncHealth(true);
                }}>
                  <span>חיבור לאפליקציית בריאות<small>קיצור באייפון שולח לאפליקציה את הצעדים והקלוריות שלך, והיא מחשבת כמה שרפת. הנתונים עוברים רק דרך השרת הפרטי שלך.</small></span>
                  <span class={'tgl' + (set.health.on ? ' on' : '')} />
                </button>
              </div>
              {set.health.on && (
                <>
                  <div class="g card">
                    <div class="hlw">
                      <div class="rowl"><span>נתון אחרון</span><b class="num">{lastDay ? `${lastDay.slice(8)}/${lastDay.slice(5, 7)} · ${s.health[lastDay].steps !== undefined ? fmt(s.health[lastDay].steps!) + ' צעדים' : fmt(s.health[lastDay].active ?? 0) + ' קל׳'}` : 'עוד לא הגיע'}</b></div>
                      <div class="rowl"><span>הרגיל שלך</span><b class="num">{bs ? `${fmt(Math.round(bs.steps / 100) * 100)} צעדים · ${fmt(Math.round(bs.active))} קל׳ בתנועה` : 'לומד: צריך 3 ימים'}</b></div>
                    </div>
                    <div style={{ marginTop: 10 }}><button class="btn sm" disabled={hs.busy} onClick={() => void syncHealth(true)}>סנכרן עכשיו</button></div>
                    {hs.msg && <div class="mu" style={{ marginTop: 8 }}>{hs.msg}</div>}
                  </div>

                  <div class="sec"><span>שעון חכם</span></div>
                  <div class="g rows">
                    <button class="row2" onClick={() => actions.saveSettings({ health: { ...set.health, watch: !set.health.watch } })}>
                      <span>יש לי שעון שסופר אימונים<small>אם השעון כבר מחשב את האימונים בתוך האנרגיה הפעילה, אימונים ופעילות שתוסיף לא יתווספו שוב לנשרף, כדי לא לספור פעמיים.</small></span>
                      <span class={'tgl' + (set.health.watch ? ' on' : '')} />
                    </button>
                  </div>

                  <div class="sec"><span>התאמת היעד לתנועה</span></div>
                  <div class="g rows">
                    <button class="row2" onClick={() => actions.saveSettings({ health: { ...set.health, adjust: !set.health.adjust } })}>
                      <span>הוסף קלוריות כשאני זז יותר מהרגיל<small>אם הלכת יותר מהממוצע שלך בשבועיים האחרונים, היעד של אותו יום עולה בהתאם. הוא אף פעם לא יורד.</small></span>
                      <span class={'tgl' + (set.health.adjust ? ' on' : '')} />
                    </button>
                  </div>
                  {set.health.adjust && (
                    <div class="g card">
                      <div class="mu" style={{ marginBottom: 8 }}>כמה מהתנועה העודפת להוסיף ליעד</div>
                      <div class="chips" style={{ margin: 0, flexWrap: 'wrap', overflow: 'visible' }}>
                        {[50, 75, 100].map((n) => <button key={n} class={'chip' + (set.health.eatBack === n ? ' on' : '')} onClick={() => actions.saveSettings({ health: { ...set.health, eatBack: n } })}>{n}%</button>)}
                      </div>
                      <div class="hl-note">{set.health.eatBack === 50 ? 'זהיר: מתאים כשהמטרה חיטוב.' : set.health.eatBack === 75 ? 'מאוזן, ברירת המחדל.' : 'מלא: מתאים כשהמטרה מסה.'} השרפה היא הערכה, ולכן אף פעם לא מוסיפים יותר מ-600 קל׳.</div>
                    </div>
                  )}

                  <div class="sec"><span>הקיצור (פתח כדי לבנות)</span></div>
                  <details class="g card scd">
                    <summary><b>שליחת צעדים וקלוריות</b><small>קיצור אחד שרץ לבד כל יום</small></summary>
                    <pre class="adet" style={{ direction: 'ltr', textAlign: 'left', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 11.5, margin: 0 }}>{healthUrl()}</pre>
                    <div style={{ display: 'flex', gap: 8, margin: '10px 0 8px', flexWrap: 'wrap' }}>
                      <button class="btn primary sm" onClick={() => void copy(makePrompt(), 'ההוראות הועתקו')}>העתק הוראות מלאות (עם הכתובת)</button>
                      <button class="btn sm" onClick={() => void copy(healthUrl(), 'הכתובת הועתקה')}>העתק כתובת</button>
                    </div>
                    <ol>
                      <li>בקיצורים: + לקיצור חדש, שם ״שלח בריאות״. <b>את ה-AI של אפל לא משתמשים</b>, הוא לא מכיר את פעולות הבריאות.</li>
                      <li><b>Find Health Samples</b>: סינון <b>Type = Steps</b> וסינון <b>Start Date = Today</b>. אם יש Limit, לכבות.</li>
                      <li><b>Calculate Statistics</b>: להחליף מ-Average ל-<b>Sum</b>.</li>
                      <li><b>Current Date</b> ואחריה <b>Format Date</b>: Custom, <b>yyyy-MM-dd</b>.</li>
                      <li><b>Text</b> עם הכתובת שלמעלה ואחריה <b>?day=</b>[Formatted Date]<b>&steps=</b>[Statistics], כשהסוגריים הם משתנים משורת המשתנים שמעל המקלדת.</li>
                      <li><b>Get Contents of URL</b> עם המשתנה Text (GET), ואחריה <b>Show Result</b>.</li>
                      <li>מריצים פעם אחת ומאשרים גישה לבריאות. אמורה לחזור תשובה שמתחילה ב-״נשמר ✓״.</li>
                    </ol>
                    <div class="mu">להפעלה אוטומטית 5 פעמים ביום: מוחקים את Show Result מהקיצור, ואז בלשונית Automation ← + ← Time of Day ← שעה ← Run Shortcut ← Run Immediately וכיבוי Notify When Run. אוטומציה אחת יכולה לרוץ רק בשעה אחת, ולכן יוצרים חמש: 09:00, 13:00, 17:00, 21:00 ו-23:55 (האחרונה סוגרת את היום).</div>
                  </details>
                  <div class="note">כל המספרים הם הערכות. השרפה במנוחה מחושבת מהגובה, הגיל והמשקל האחרון שלך, ולכן כדאי לעדכן משקל מדי פעם.</div>
                </>
              )}
            </>
          );
        })()}

        {page === 'ailog' && <AiLogView />}

        {page === 'look' && (
          <>
            <div class="sec"><span>ערכת צבעים</span><span class="mu">{themeOf(set.show.theme).name}</span></div>
            <div class="thm">
              {THEMES.map((t) => (
                <button key={t.id} class={'thm-b' + (themeOf(set.show.theme).id === t.id ? ' on' : '')} aria-label={t.name} aria-pressed={themeOf(set.show.theme).id === t.id}
                  onClick={() => actions.saveSettings({ show: { ...set.show, theme: t.id } })}>
                  <span class="thm-s" style={{ background: `radial-gradient(circle at 80% 15%, rgb(${t.glow1} / .55), transparent 55%), radial-gradient(circle at 10% 95%, rgb(${t.glow2} / .5), transparent 55%), #000` }}>
                    <i style={{ background: t.accent }} /><i style={{ background: t.cc }} /><i style={{ background: t.cf }} />
                  </span>
                  <small>{t.name}</small>
                </button>
              ))}
            </div>
            <div class="g rows" style={{ marginTop: 14 }}>
              <button class="row2" onClick={() => actions.saveSettings({ show: { ...set.show, wow: set.show.wow === false } })}>
                <span>אפקטי רקע ו״וואו״<small>רקע חי עם זוהרות ואבק אור שמגיב לאצבע, הילה סביב הטבעת, ברק על הכרטיסים ומעגל מים בלחיצה. אפשר לכבות כדי לחסוך סוללה.</small></span>
                <span class={'tgl' + (set.show.wow !== false ? ' on' : '')} />
              </button>
              <button class="row2" onClick={() => actions.saveSettings({ show: { ...set.show, skin: set.show.skin === false } })}>
                <span>סקין לכל ערכה<small>על הכפתורים והכרטיסים: להבות בשקיעה, גלים באוקיינוס, בועות במנטה, כוכבים בסגול, עלי כותרת בורד, נצנצים בזהב ורשת טכנית בגרפיט. דורש שהאפקטים דלוקים.</small></span>
                <span class={'tgl' + (set.show.skin !== false && set.show.wow !== false ? ' on' : '')} />
              </button>
              <button class="row2" onClick={() => actions.saveSettings({ show: { ...set.show, glance: set.show.glance === false } })}>
                <span>מבט מהיר בכניסה<small>הפתיחה מציגה רק את מדדי האוכל וכפתור הוספה. מחליקים למעלה לכל היום. כשכבוי, האפליקציה נפתחת ישר לכל היום.</small></span>
                <span class={'tgl' + (set.show.glance !== false ? ' on' : '')} />
              </button>
              <button class="row2" onClick={() => actions.saveSettings({ show: { ...set.show, fx: !set.show.fx } })}>
                <span>אנימציות והפתעות<small>מספרים שסופרים, קונפטי אחרי אימון, אימוג׳ים כשאוכלים ועוד. מכבדות את ״הפחתת תנועה״ של המכשיר.</small></span>
                <span class={'tgl' + (set.show.fx ? ' on' : '')} />
              </button>
              <button class="row2" onClick={() => actions.saveSettings({ show: { ...set.show, water: !set.show.water } })}>
                <span>מעקב מים<small>כרטיס מים במסך היום, תזכורת ושורה בסיכום היומי.</small></span>
                <span class={'tgl' + (set.show.water ? ' on' : '')} />
              </button>
            </div>
            <div class="sec"><span>איכות אפקטים</span><span class="mu">{{ auto: 'אוטומטי', full: 'מלא', lite: 'חסכוני' }[set.show.fxq ?? 'auto']}</span></div>
            <div class="chips" style={{ margin: 0 }}>
              {(['auto', 'full', 'lite'] as const).map((q) => (
                <button key={q} class={'chip' + ((set.show.fxq ?? 'auto') === q ? ' on' : '')} onClick={() => { if (q !== 'lite') { try { localStorage.removeItem('wo:lite'); } catch { /* ignore */ } } actions.saveSettings({ show: { ...set.show, fxq: q } }); }}>{{ auto: 'אוטומטי', full: 'מלא', lite: 'חסכוני' }[q]}</button>
              ))}
            </div>
            <div class="note">אוטומטי בודק את קצב המסך, ועובר לחסכוני כשהמכשיר מתקשה או כשמצב חיסכון בסוללה דלוק. חסכוני משאיר את הסקינים כתמונה קבועה, מקטין את הרקע החי ומקל על הטשטוש, כדי להפחית מאמץ וחום. אפקטים נעצרים לבד כשגוללים, כשהמסך מכוסה וכשאלמנט מחוץ לתצוגה.</div>
            <div class="note">לחיצה ארוכה על הודעה בצ׳אט, על מדד, על מנה ביומן או על שיא בתרגיל פותחת תפריט פעולות קצר.</div>
          </>
        )}

        {page === 'profile' && (
          <>
            <div class="sec"><span>מין (משפיע על חישוב היעדים ועל הפנייה של ה-AI)</span></div>
            <div class="grid2">
              {([['m', 'גבר'], ['f', 'אישה']] as const).map(([id, l]) => <button key={id} class={'chip' + ((p.sex ?? 'm') === id ? ' on' : '')} onClick={() => setProfile({ sex: id })}>{l}</button>)}
            </div>
            <div class="g card">
              <div class="field">
                <div><label class="lbl">גיל</label><input class="inp num" inputMode="numeric" value={p.age} onChange={(e) => setProfile({ age: Number(nv(e)) || p.age })} /></div>
                <div><label class="lbl">גובה (ס״מ)</label><input class="inp num" inputMode="numeric" value={p.heightCm} onChange={(e) => setProfile({ heightCm: Number(nv(e)) || p.heightCm })} /></div>
                <div><label class="lbl">משקל נוכחי (ק״ג)</label><input class="inp num" inputMode="decimal" value={p.weightKg} onChange={(e) => setProfile({ weightKg: Number(nv(e).replace(',', '.')) || p.weightKg })} /></div>
                <div><label class="lbl">יעד משקל (ק״ג)</label><input class="inp num" inputMode="decimal" value={p.goalKg} onChange={(e) => setProfile({ goalKg: Number(nv(e).replace(',', '.')) || p.goalKg })} /></div>
              </div>
            </div>
            <div class="g card" style={{ marginTop: 12 }}><GoalFields p={p} set={setProfile} /></div>
            {p.calib && (
              <div class="g card" style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ flex: 1, fontSize: 14, lineHeight: 1.5 }}>כיול אישי פעיל: התחזוקה שלך כ-<b class="num">{fmt(p.calib.est)}</b> קל׳ (חושבה מהמשקל והאכילה). היעדים כבר מבוססים עליה.</span>
                <button class="btn sm" onClick={() => { const np = { ...p, calib: undefined }; actions.saveSettings({ profile: np, targets: suggestTargets(np) }); toast('הכיול אופס'); }}>אפס</button>
              </div>
            )}
            <button class="btn block" style={{ marginTop: 14 }} onClick={recalc}><RefreshCw /> חשב יעדים מהפרופיל</button>
            <div class="note">הערכה בלבד. אחרי 2-3 שבועות כדאי לכייל לפי מגמת המשקל.</div>
          </>
        )}

        {page === 'targets' && (
          <>
            <div class="grid2">
              {TARGETS.map(([key, label]) => <button class={'chip' + (tsel === key ? ' on' : '')} onClick={() => setTsel(key)}>{label}</button>)}
            </div>
            <div class="g rows">
              <Step label="קלוריות" value={T.k} step={50} onChange={(v) => setTarget(tsel, 'k', v)} />
              <Step label="חלבון" unit="גרם" value={T.p} step={5} onChange={(v) => setTarget(tsel, 'p', v)} />
              <Step label="פחמימה" unit="גרם" value={T.c} step={10} onChange={(v) => setTarget(tsel, 'c', v)} />
              <Step label="שומן" unit="גרם" value={T.f} step={5} onChange={(v) => setTarget(tsel, 'f', v)} />
            </div>
            <div class="note num">המקרו מסתכמים ב-{fmt(macroKcal)} קל׳ {Math.abs(macroKcal - T.k) > 80 ? `(הפרש ${fmt(macroKcal - T.k)} מהיעד)` : '(תואם ליעד)'}</div>
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button class="btn" style={{ flex: 1 }} onClick={() => {
                const old = set.targets;
                actions.saveSettings({ targets: { 'dorm-rest': { ...T }, 'dorm-train': { ...T }, 'home-rest': { ...T }, 'home-train': { ...T } } });
                toast('היעד הועתק לכל הסוגים', () => actions.saveSettings({ targets: old }));
              }}>העתק לכולם</button>
              <button class="btn" style={{ flex: 1 }} onClick={recalc}><RefreshCw /> חשב מחדש</button>
            </div>
          </>
        )}

        {page === 'week' && (
          <>
            <div class="g rows">
              {DAY_NAMES.map((d, i) => {
                const list = set.routine.filter((r) => r.dow === i).sort((a, b) => a.time.localeCompare(b.time));
                return (
                  <div class="dayc" key={i}>
                    <div class="dh">
                      <span>{d}</span>
                      <span class="pl2">
                        {(['dorm', 'home'] as const).map((pl) => (
                          <button class={set.places[i] === pl ? 'on' : ''} onClick={() => actions.saveSettings({ places: set.places.map((x, j) => (j === i ? pl : x)) })}>{pl === 'dorm' ? 'מעונות' : 'בית'}</button>
                        ))}
                      </span>
                    </div>
                    {list.map((r) => (
                      <button class="wchip" key={r.id} onClick={() => setRt({ id: r.id, dow: r.dow, title: r.title, time: r.time })}>
                        <Dumbbell /><span style={{ flex: 1 }}>{r.title}</span><span class="tm num">{r.time}</span>
                      </button>
                    ))}
                    <button class="addw" onClick={() => setRt({ dow: i, title: '', time: '18:00' })}><Plus />הוסף אימון</button>
                  </div>
                );
              })}
            </div>
            <div class="note">אימונים קבועים נוצרים אוטומטית בלוח השנה. ביטול אימון בודד נעשה מהלוח או ממסך היום.</div>
            <div class="sec"><span>טיימר מנוחה בין סטים</span></div>
            <div class="g card">
              <div class="chips" style={{ margin: 0, flexWrap: 'wrap', overflow: 'visible' }}>
                {[0, 45, 60, 90, 120, 180].map((n) => <button key={n} class={'chip' + (set.show.restSec === n ? ' on' : '')} onClick={() => actions.saveSettings({ show: { ...set.show, restSec: n } })}>{n === 0 ? 'כבוי' : n >= 60 ? `${n / 60 === Math.floor(n / 60) ? n / 60 : (n / 60).toFixed(1)} דק׳` : `${n} שנ׳`}</button>)}
              </div>
              <div class="note" style={{ marginTop: 10 }}>ביומן האימון מסמנים סט כבוצע והטיימר מתחיל לבד, עם צליל ורטט בסיום.</div>
            </div>
          </>
        )}

        {page === 'remind' && (() => {
          const r = set.remind;
          const setR = (patch: Partial<typeof r>) => actions.saveSettings({ remind: { ...r, ...patch } });
          const syncNow = async () => { await syncWorkouts(true); toast(bridge.get().syncStatus === 'error' ? 'הסנכרון נכשל. בדוק חיבור' : 'התזכורות עודכנו ביומן'); };
          return (
            <>
              <div class="sec"><span>התראות Push (מומלץ)</span></div>
              <div class="g rows" style={{ padding: '14px 16px' }}>
                {pu.support === 'nourl' && <div style={{ fontSize: 15, lineHeight: 1.6 }}>שרת ההתראות עוד לא הוגדר באפליקציה הזו.</div>}
                {pu.support === 'ios-install' && <div style={{ fontSize: 15, lineHeight: 1.6 }}>באייפון התראות עובדות רק כשהאפליקציה במסך הבית: ב-Safari לחץ על שיתוף ← "הוסף למסך הבית", ואז פתח אותה משם והפעל כאן.</div>}
                {pu.support === 'unsupported' && <div style={{ fontSize: 15, lineHeight: 1.6 }}>הדפדפן הזה לא תומך בהתראות Push.</div>}
                {pu.support === 'ok' && (
                  <>
                    <div style={{ fontSize: 15, lineHeight: 1.6 }}>
                      {pu.on ? 'פעילות. ההתראות מגיעות בשעה המדויקת ישירות מהאפליקציה, גם כשהיא סגורה. כשהן פעילות, התזכורות לא נכתבות ליומן (האימונים כן).' : 'הפעל כדי לקבל ארוחות, שקילה, סגירת יום ואימונים כהתראה ישירה מהאפליקציה, גם כשהיא סגורה.'}
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                      {pu.on ? (
                        <>
                          <button class="btn primary" style={{ flex: 1 }} disabled={pu.busy} onClick={() => void testPush()}>שלח התראת בדיקה</button>
                          <button class="btn" disabled={pu.busy} onClick={async () => { await disablePush(); void syncCal(true); }}>כבה</button>
                        </>
                      ) : (
                        <button class="btn primary block" disabled={pu.busy} onClick={async () => { await enablePush(); void syncCal(true); }}>{pu.busy ? 'מפעיל…' : 'הפעל התראות'}</button>
                      )}
                    </div>
                    {pu.msg && <div class="note" style={{ margin: '10px 0 0' }}>{pu.msg}</div>}
                  </>
                )}
              </div>

              <div class="sec"><span>חלופה: דרך יומן Google</span></div>
              <div class="g rows" style={{ padding: '14px 16px' }}>
                <div style={{ fontSize: 15, lineHeight: 1.6 }}>
                  {br.connected ? 'התזכורות נשלחות ליומן Google שלך כאירועים עם התראה, ולכן מגיעות לאייפון גם כשהאפליקציה סגורה (דרך אפליקציית Google Calendar או היומן של אפל).' : 'התזכורות נשלחות דרך Google Calendar, כדי שיגיעו לאייפון גם כשהאפליקציה סגורה. חבר קודם את היומן.'}
                </div>
                {!br.connected && <button class="btn primary block" style={{ marginTop: 12 }} onClick={() => setPage('gcal')}>חבר Google Calendar</button>}
                {br.connected && (br.scriptV ?? 1) < 2 && <div class="note" style={{ color: 'var(--warn)', margin: '10px 0 0' }}>הסקריפט ב-Google בגרסה ישנה, ולכן ההתראה תגיע {set.cal.alertMin} דקות לפני כל תזכורת במקום בשעה עצמה. לעדכון מדויק: הגדרות ← Google Calendar ← העתק קוד, ואז פרסם גרסה חדשה.</div>}
              </div>

              <div class="sec"><span>מצב היום (התראה עם נתונים)</span></div>
              <div class="g rows">
                <button class="row2" onClick={() => setR({ status: { ...r.status, on: !r.status.on } })}>
                  <span>כמה אכלתי וכמה נשאר<small>"נשארו 1,400 קל׳ להיום" + חלבון. המספרים מחושבים ברגע ההתראה</small></span>
                  <span class={'tgl' + (r.status.on ? ' on' : '')} />
                </button>
                {r.status.on && (
                  <div style={{ padding: '4px 16px 14px' }}>
                    <div class="mu" style={{ fontSize: 13, marginBottom: 8 }}>שעות ההתראה</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {r.status.times.map((tm, i) => (
                        <span class="tm" key={i}>
                          <input class="inp num" type="time" value={tm} onChange={(e) => setR({ status: { ...r.status, times: r.status.times.map((x, j) => (j === i ? nv(e) || x : x)).sort() } })} />
                          <button aria-label="הסר שעה" onClick={() => setR({ status: { ...r.status, times: r.status.times.filter((_, j) => j !== i) } })}><X size={14} /></button>
                        </span>
                      ))}
                      {r.status.times.length < 8 && <button class="chip" onClick={() => setR({ status: { ...r.status, times: [...r.status.times, '16:00'].sort() } })}><Plus size={14} /> שעה</button>}
                    </div>
                    <div class="mu" style={{ fontSize: 13, margin: '14px 0 8px' }}>שעות שקט (בלי התראות)</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input class="inp num" type="time" value={r.status.quiet.from} onChange={(e) => setR({ status: { ...r.status, quiet: { ...r.status.quiet, from: nv(e) || r.status.quiet.from } } })} />
                      <span class="mu">עד</span>
                      <input class="inp num" type="time" value={r.status.quiet.to} onChange={(e) => setR({ status: { ...r.status, quiet: { ...r.status.quiet, to: nv(e) || r.status.quiet.to } } })} />
                    </div>
                  </div>
                )}
                <button class="row2" onClick={() => setR({ summary: { ...r.summary, on: !r.summary.on } })}>
                  <span>סיכום סוף יום מה-AI<small>התראה בשעה {r.summary.time}, ולחיצה עליה פותחת סיכום: אכילה, אימון, מה לשפר ומה למחר</small></span>
                  <span class={'tgl' + (r.summary.on ? ' on' : '')} />
                </button>
                {r.summary.on && (
                  <div style={{ padding: '4px 16px 14px' }}>
                    <input class="inp num" type="time" value={r.summary.time} onChange={(e) => setR({ summary: { ...r.summary, time: nv(e) || r.summary.time } })} />
                  </div>
                )}
                <button class="row2" onClick={() => setR({ workouts: !r.workouts })}>
                  <span>התראה לפני אימון<small>{set.cal.alertMin || 30} דקות לפני כל אימון מתוכנן</small></span>
                  <span class={'tgl' + (r.workouts ? ' on' : '')} />
                </button>
              </div>

              <div class="sec"><span>ארוחות</span></div>
              <div class="g rows">
                {set.slots.map((sl) => (
                  <button class="row2" key={sl.id} onClick={() => setR({ meals: { ...r.meals, [sl.id]: !r.meals[sl.id] } })}>
                    <span>{sl.name}<small class="num">תזכורת בשעה {sl.time}, רק אם עוד לא רשמת</small></span>
                    <span class={'tgl' + (r.meals[sl.id] ? ' on' : '')} />
                  </button>
                ))}
              </div>

              <div class="sec"><span>שקילה וסיכום</span></div>
              <div class="g rows">
                <button class="row2" onClick={() => setR({ weigh: { ...r.weigh, on: !r.weigh.on } })}>
                  <span>שקילה שבועית<small>{DAY_NAMES[r.weigh.dow]} בשעה {r.weigh.time}</small></span>
                  <span class={'tgl' + (r.weigh.on ? ' on' : '')} />
                </button>
                {r.weigh.on && (
                  <div style={{ padding: '4px 16px 14px' }}>
                    <div class="chips" style={{ margin: '0 0 10px' }}>
                      {DAY_NAMES.map((n, d) => <button class={'chip' + (r.weigh.dow === d ? ' on' : '')} onClick={() => setR({ weigh: { ...r.weigh, dow: d } })}>{n}</button>)}
                    </div>
                    <input class="inp num" type="time" value={r.weigh.time} onChange={(e) => setR({ weigh: { ...r.weigh, time: nv(e) || r.weigh.time } })} />
                  </div>
                )}
                <button class="row2" onClick={() => setR({ close: { ...r.close, on: !r.close.on } })}>
                  <span>סגירת יום<small>"רשמת הכל?" בשעה {r.close.time}</small></span>
                  <span class={'tgl' + (r.close.on ? ' on' : '')} />
                </button>
                {r.close.on && (
                  <div style={{ padding: '4px 16px 14px' }}>
                    <input class="inp num" type="time" value={r.close.time} onChange={(e) => setR({ close: { ...r.close, time: nv(e) || r.close.time } })} />
                  </div>
                )}
              </div>

              <div class="sec"><span>בתוך האפליקציה</span></div>
              <div class="g rows">
                <button class="row2" onClick={() => setR({ nudges: !r.nudges })}>
                  <span>דחיפות חכמות במסך היום<small>ארוחה שהוחמצה, חלבון חסר בערב, שקילה, אימון שלא נרשם ומים</small></span>
                  <span class={'tgl' + (r.nudges ? ' on' : '')} />
                </button>
              </div>

              <button class="btn block" style={{ marginTop: 14 }} disabled={!br.connected} onClick={syncNow}><RefreshCw /> עדכן ביומן עכשיו</button>
              <div class="note">התזכורות נכתבות ל-14 הימים הקרובים ומתעדכנות לבד. ארוחה שכבר רשמת היום לא תזכיר שוב. אפשר לראות אותן ביומן "workOut".</div>
            </>
          );
        })()}

        {page === 'meals' && (
          <>
            <div class="sec"><span>באילו ימים סופרים אוכל</span></div>
            <div class="g card">
              <div class="chips" style={{ margin: 0, flexWrap: 'wrap', overflow: 'visible' }}>
                {DAY_NAMES.map((n, d) => {
                  const off = (set.offDays ?? []).includes(d);
                  return <button key={d} class={'chip' + (!off ? ' on' : '')} onClick={() => actions.setOffDays(off ? (set.offDays ?? []).filter((x) => x !== d) : [...(set.offDays ?? []), d])}>{n}</button>;
                })}
              </div>
              <div class="note" style={{ marginTop: 10 }}>יום שלא מסומן הוא יום חופש מספירה: בלי יעדים וטבעת קלוריות, בלי תזכורות, ובלי כניסה לממוצעים, לסקירה ולרצף (הוא גם לא שובר אותו). אימונים ושקילה ממשיכים כרגיל. אוכל שתרשום ביום כזה נשמר ביומן אבל לא נספר, ואפשר לבחור ״ספור את היום בכל זאת״ ליום בודד.</div>
            </div>
            <div class="sec"><span>הארוחות שלך</span></div>
            <div class="g rows">
              {[...set.slots].sort((a, b) => a.time.localeCompare(b.time)).map((sl) => (
                <button class="lrow" key={sl.id} onClick={() => setMl({ id: sl.id, name: sl.name, time: sl.time })}>
                  <span class="lt">{sl.name}<small class="num">שעה רגילה {sl.time}</small></span><ChevronLeft class="lc" />
                </button>
              ))}
            </div>
            <button class="btn block" style={{ marginTop: 12 }} onClick={() => setMl({ id: uid(), name: '', time: '12:00', isNew: true })}><Plus /> הוסף ארוחה</button>
            <div class="note">השעה הרגילה קובעת לאיזו ארוחה נרשם מה שאתה מוסיף, ומתי תגיע תזכורת.</div>

            <div class="sec"><span>מתי היום מתחיל</span></div>
            <div class="g rows">
              {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                <button class={'opt' + (set.resetHour === h ? ' on' : '')} key={h} onClick={() => { actions.saveSettings({ resetHour: h }); toast('תחילת היום עודכנה'); }}>
                  <span>{h === 0 ? 'חצות (00:00)' : `0${h}:00 לפנות בוקר`}</span><span class="rd" />
                </button>
              ))}
            </div>
            <div class="note">ארוחות שנרשמו אחרי חצות ועד השעה הזו נספרות ליום הקודם. השינוי מתעדכן מיד.</div>
          </>
        )}

        {page === 'cals' && (
          <>
            <div class="g rows">
              <Row icon={<CalendarDays />} title="Google Calendar" value={br.connected ? `מחובר · ${br.events.length} אירועים` : 'קריאת אירועים וכתיבת אימונים'} badge={!br.connected} onClick={() => setPage('gcal')} />
              <Row icon={<CalendarPlus />} title="פיד לקריאה בלבד" value={set.cal.enabled ? `פעיל${set.cal.alertMin ? ` · התראה ${set.cal.alertMin} דק׳ לפני` : ''}` : 'לא מחובר'} onClick={() => setPage('calendar')} />
            </div>
            <div class="g card">
              <div class="mu" style={{ lineHeight: 1.7 }}>
                <b style={{ color: '#fff' }}>Google Calendar:</b> האפליקציה קוראת את האירועים שלך (כדי לדעת מתי עמוס ומתי יש זמן לאכול), וכותבת ליומן אימונים ותזכורות.<br />
                <b style={{ color: '#fff' }}>פיד לקריאה בלבד:</b> האימונים מופיעים ביומן של אפל כיומן מנוי, בלי לחבר חשבון Google.
              </div>
            </div>
          </>
        )}

        {page === 'backup' && (
          <>
            <div class="g card">
              <div style={{ marginBottom: 4 }}>גיבוי אחרון</div>
              <b style={{ fontSize: 22 }}>{lastTxt}</b>
              <div class="mu" style={{ marginTop: 8 }}>הנתונים נשמרים רק בטלפון. גיבוי לקובץ מגן עליך אם האפליקציה תימחק.</div>
              <div class="mu" style={{ marginTop: 8, fontSize: 12.5, lineHeight: 1.6 }}>בגיבוי: ארוחות, אימונים, משקל, יעדים והגדרות. לא בגיבוי (מטעמי אבטחה): מפתח Gemini, כתובות הקיצורים, טוקנים של יומנים והמסמכים. אחרי שחזור במכשיר חדש צריך לחבר אותם מחדש.</div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
              <button class="btn primary" style={{ flex: 1 }} onClick={async () => { const r = await exportBackup(); if (r !== 'cancelled') toast('הגיבוי נוצר'); }}><Download /> ייצוא</button>
              <button class="btn" style={{ flex: 1 }} onClick={() => fileRef.current?.click()}><Upload /> ייבוא</button>
              <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={async (e) => {
                const f = (e.target as HTMLInputElement).files?.[0];
                if (!f) return;
                if (!confirm('הייבוא יחליף את כל הנתונים הנוכחיים. להמשיך?')) return;
                toast((await importBackup(f)) ? 'הנתונים שוחזרו' : 'הקובץ לא תקין');
              }} />
            </div>
          </>
        )}

        {page === 'ai' && (aiS.configured ? (
          <>
            <div class="g card">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>Gemini מחובר</b><span class="mu num">{maskKey(getAiKey())}</span></div>
              <div class="mu" style={{ marginTop: 8 }}>מודל ברירת מחדל: <b class="num" style={{ color: '#fff', direction: 'ltr', display: 'inline-block' }}>{aiS.model || '—'}</b></div>
              {aiS.test && (
                <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.5, color: aiS.test.ok ? 'var(--accent)' : 'var(--warn)' }}>
                  {aiS.test.ok ? `נבדק ועובד: ${aiS.test.model} (${aiS.test.ms} מ״ש)` : `הבדיקה נכשלה (${aiS.test.model}): ${aiS.test.msg}`}
                  {aiS.test.ok && aiS.test.msg ? ` · ${aiS.test.msg}` : ''}
                </div>
              )}
            </div>
            <div class="g rows">
              <Row icon={<Sparkles />} title="מודלים וחשיבה" value={`חשיבה: ${THINK_LABELS[set.ai.think as Think]} · טקסט: ${set.ai.textModel || 'אוטומטי'} · תמונות/חיפוש: ${set.ai.visionModel || 'אוטומטי'}`} onClick={() => setPage('aimodels')} />
              <Row icon={<User />} title="ידע וזיכרון" value={`${set.ai.memory.length} דברים בזיכרון · ${docsS.docs.filter((d) => d.enabled).length} מסמכים כלולים · אינטרנט: ${set.ai.web ? 'פעיל כברירת מחדל' : 'לפי בקשה'}`} onClick={() => setPage('aiknow')} />
              <Row icon={<RefreshCw />} title="יומן קריאות ל-AI" value="למה לפעמים צריך כמה ניסיונות" onClick={() => setPage('ailog')} />
            </div>
            <button class="btn primary block" style={{ marginTop: 14 }} disabled={aiS.testing} onClick={() => void testModel()}><RefreshCw class={aiS.testing ? 'spin' : ''} /> {aiS.testing ? 'בודק…' : 'בדוק חיבור למודל'}</button>
            <button class="btn block" style={{ marginTop: 10 }} onClick={() => { setUi({ settingsOpen: false }); openAdd(undefined, undefined, 'chat'); }}><Sparkles /> פתח שיחה עם ה-AI</button>
            <button class="btn danger block" style={{ marginTop: 10 }} onClick={() => { if (confirm('לנתק את Gemini? המפתח יימחק מהטלפון.')) { clearAiKey(); toast('נותק'); } }}>נתק</button>
          </>
        ) : <AiSetup onDone={() => toast('Gemini מחובר')} />)}

        {page === 'aimodels' && (() => {
          const pick = (role: 'textModel' | 'visionModel', v: string) => setAi({ [role]: v } as Partial<typeof set.ai>);
          const cur = (role: 'textModel' | 'visionModel') => set.ai[role];
          const eff = (role: 'textModel' | 'visionModel') => cur(role) || (role === 'textModel' ? 'gemini-3.5-flash-lite' : 'gemini-3.6-flash');
          const levels: Think[] = ['auto', 'minimal', 'low', 'medium', 'high', 'xhigh'];
          const scanned = Object.keys(aiS.caps).length > 0;
          const usableModels = scanned ? aiS.models.filter((id) => aiS.caps[id]?.status === 'ok') : aiS.models;
          const blocked = aiS.models.filter((id) => aiS.caps[id] && aiS.caps[id].status !== 'ok');
          const lastScan = Math.max(0, ...Object.values(aiS.caps).map((c) => c.at));
          const ModelList = ({ role }: { role: 'textModel' | 'visionModel' }) => (
            <div class="g rows">
              <button class={'opt' + (!cur(role) ? ' on' : '')} onClick={() => pick(role, '')}>
                <span>אוטומטי<small class="mu" style={{ display: 'block', fontSize: 13 }}>{role === 'textModel' ? 'המהיר ביותר שזמין (מומלץ)' : 'מודל חזק יותר שזמין (מומלץ)'}</small></span><span class="rd" />
              </button>
              {usableModels.map((id) => (
                <button class={'opt' + (cur(role) === id ? ' on' : '')} key={id} onClick={() => pick(role, id)}>
                  <span><span class="num" style={{ direction: 'ltr', display: 'inline-block' }}>{id}</span>{(modelHint(id) || aiS.caps[id]) && <small class="mu" style={{ display: 'block', fontSize: 13 }}>{[modelHint(id), aiS.caps[id]?.status === 'ok' ? (aiS.caps[id].levels.length ? `חשיבה שנבדקה: ${aiS.caps[id].levels.map((l) => THINK_LABELS[l as Think] ?? l).join(' · ')}` : 'עובד, בלי שליטה בחשיבה') : ''].filter(Boolean).join(' · ')}</small>}</span><span class="rd" />
                </button>
              ))}
              {aiS.models.length === 0 && <div class="emp">אין רשימת מודלים. לחץ "רענן רשימה" למטה.</div>}
            </div>
          );
          return (
            <>
              <div class="g card">
                <b>בדיקת זמינות אמיתית</b>
                <div class="mu" style={{ margin: '6px 0 10px', lineHeight: 1.6 }}>שולח בקשה זעירה לכל מודל (עד 6 מודלים, כ-15 בקשות בסך הכל), בודק אם יש לך מכסה, ואילו רמות חשיבה הוא באמת מקבל. הבדיקה צורכת מהמכסה החינמית, ולכן היא רצה רק כשאתה לוחץ. מודלים בלי מכסה במסלול שלך מוסתרים מהרשימות ולא ינוסו.</div>
                {aiS.scan.error && <div style={{ color: 'var(--warn)', fontSize: 14, marginBottom: 8, lineHeight: 1.5 }}>{aiS.scan.error}</div>}
                {aiS.scan.running ? (
                  <div style={{ color: 'var(--accent)', fontSize: 14 }}>בודק {aiS.scan.done + 1} מתוך {aiS.scan.total}: <span class="num" style={{ direction: 'ltr', display: 'inline-block' }}>{aiS.scan.current}</span></div>
                ) : scanned ? (
                  <div class="mu num" style={{ fontSize: 13 }}>{usableModels.length} מודלים זמינים{blocked.length ? ` · ${blocked.length} מוסתרים` : ''} · נבדק {new Date(lastScan).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</div>
                ) : <div class="mu" style={{ fontSize: 13 }}>עוד לא נבדק</div>}
                <button class="btn primary block" style={{ marginTop: 10 }} disabled={aiS.scan.running} onClick={() => void scanModels()}><RefreshCw class={aiS.scan.running ? 'spin' : ''} /> {aiS.scan.running ? 'בודק…' : 'בדוק מה זמין לי'}</button>
              </div>
              <div class="sec"><span>רמת חשיבה</span></div>
              <div class="grid2" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
                {levels.map((l) => <button class={'chip' + (set.ai.think === l ? ' on' : '')} onClick={() => setAi({ think: l })}>{THINK_LABELS[l]}</button>)}
              </div>
              <div class="g card" style={{ fontSize: 13 }}>
                <div class="mu" style={{ lineHeight: 1.7 }}>
                  חשיבה גבוהה נותנת תשובות עמוקות יותר אבל איטיות בהרבה. "אוטומטי" הוא הכי מהיר שהמודל מאפשר. בצ'אט יש גם כפתור "חשיבה עמוקה" שמפעיל רמה גבוהה להודעה אחת.
                </div>
                <div class="mu num" style={{ marginTop: 8, direction: 'ltr', textAlign: 'right' }}>
                  {[eff('textModel'), eff('visionModel')].map((m) => `${m}: ${resolveThinking(m, set.ai.think as Think) ?? 'ללא הגדרה'} (${allowedLevels(m).join('/') || 'לא ידוע'})`).join('  |  ')}
                </div>
              </div>

              <div class="sec"><span>מודל לטקסט (מהיר)</span></div>
              <ModelList role="textModel" />
              <div class="sec"><span>מודל לתמונות, מסמכים, חיפוש וחשיבה עמוקה</span></div>
              <ModelList role="visionModel" />

              <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                <button class="btn" style={{ flex: 1 }} onClick={() => void refreshModels()}><RefreshCw /> רענן רשימה</button>
                <button class="btn" style={{ flex: 1 }} disabled={aiS.testing} onClick={() => void testModel(eff('textModel'))}><RefreshCw class={aiS.testing ? 'spin' : ''} /> בדוק את מודל הטקסט</button>
              </div>
              {aiS.test && <div class="note" style={{ color: aiS.test.ok ? 'var(--accent)' : 'var(--warn)' }}>{aiS.test.ok ? `${aiS.test.model} עובד (${aiS.test.ms} מ״ש)` : `${aiS.test.model}: ${aiS.test.msg}`}</div>}
              {blocked.length > 0 && (
                <details class="note" style={{ marginTop: 10 }}>
                  <summary>מודלים שלא זמינים לך ({blocked.length})</summary>
                  {blocked.map((id) => <div class="num" key={id} style={{ direction: 'ltr', textAlign: 'right', marginTop: 4 }}>{id}: {aiS.caps[id].status === 'noquota' ? (aiS.caps[id].until ? `המכסה היומית נגמרה, מתאפסת ב-${new Date(aiS.caps[id].until!).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}` : 'אין מכסה במסלול שלך') : (aiS.caps[id].msg || 'לא עונה')}</div>)}
                </details>
              )}
              <div class="note">אם מודל שבחרת לא עונה, האפליקציה עוברת לבד לחלופה ומציגה בכל תשובה איזה מודל ענה.</div>
            </>
          );
        })()}

        {page === 'aiknow' && (
          <>
            <div class="g rows">
              <button class="row2" onClick={() => setAi({ web: !set.ai.web })}>
                <span>חיפוש באינטרנט כברירת מחדל<small>מחקרים, מקורות רפואיים ומידע עדכני. איטי יותר ובלי פלט מובנה. אפשר גם להפעיל בצ'אט להודעה אחת.</small></span>
                <span class={'tgl' + (set.ai.web ? ' on' : '')} />
              </button>
              <button class="row2" onClick={() => setAi({ shareData: !set.ai.shareData })}>
                <span>שיתוף נתוני האפליקציה עם ה-AI<small>פרופיל, יעדים, 14 ימים אחרונים, משקל ואימונים. כך הוא יכול לנתח התקדמות.</small></span>
                <span class={'tgl' + (set.ai.shareData ? ' on' : '')} />
              </button>
            </div>

            <div class="sec"><span>מה ה-AI זכר עליי ({set.ai.memory.length})</span></div>
            <div class="g card" style={{ padding: 0 }}>
              {set.ai.memory.length === 0 && <div class="emp">עוד לא נשמר כלום. ה-AI שומר רק דברים קבועים שסיפרת לו, ואפשר גם להוסיף ידנית.</div>}
              {set.ai.memory.map((m, i) => (
                <div class="stp" key={i} style={{ minHeight: 52, alignItems: 'center' }}>
                  <span style={{ flex: 1, fontSize: 15, lineHeight: 1.4 }}>{m}</span>
                  <button class="aix" aria-label="מחק" onClick={() => setAi({ memory: set.ai.memory.filter((_, j) => j !== i) })}><X /></button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, padding: 12 }}>
                <input class="inp" style={{ flex: 1 }} value={memTxt} placeholder="הוסף דבר לזיכרון…" onInput={(e) => setMemTxt(nv(e))} />
                <button class="btn primary" style={{ padding: '0 18px' }} onClick={() => { const t = memTxt.trim(); if (!t) return; setAi({ memory: [...set.ai.memory, t.slice(0, 140)].slice(-60) }); setMemTxt(''); }}>הוסף</button>
              </div>
            </div>

            <div class="sec"><span>ספריית מסמכים ({docsS.docs.length})</span></div>
            <div class="g card" style={{ padding: 0 }}>
              {docsS.docs.length === 0 && <div class="emp">אפשר להוסיף כאן בדיקות דם, סיכומים רפואיים, תוכנית אימון או מאמרים (PDF, תמונה או טקסט). מסמך שסימנת כ"כלול" נשלח ל-AI בכל שיחה.</div>}
              {docsS.docs.map((d) => (
                <div class="stp" key={d.id} style={{ minHeight: 60 }}>
                  <button style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, textAlign: 'right' }} onClick={() => void toggleDoc(d.id, !d.enabled)}>
                    <span class={'tgl' + (d.enabled ? ' on' : '')} style={{ flex: 'none' }} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
                      <small class="mu num">{(d.size / 1024 / 1024).toFixed(1)} MB · {d.enabled ? 'כלול' : 'לא כלול'}</small>
                    </span>
                  </button>
                  <button class="aix" aria-label="מחק מסמך" onClick={() => { if (confirm('למחוק את המסמך מהספרייה?')) void removeDoc(d.id); }}><X /></button>
                </div>
              ))}
              <div style={{ padding: 12 }}>
                <button class="btn block" onClick={() => docRef.current?.click()}><Upload /> הוסף מסמך</button>
                <input ref={docRef} type="file" accept="application/pdf,image/*,text/plain,text/markdown,.md,.txt" style={{ display: 'none' }} onChange={async (e) => {
                  const f = (e.target as HTMLInputElement).files?.[0];
                  (e.target as HTMLInputElement).value = '';
                  if (!f) return;
                  if (!confirm('שים לב: מסמך שכלול נשלח ל-Google בכל שיחה עם ה-AI. לפי התיעוד של Google, במסלול החינמי ייתכן שתוכן שנשלח משמש לשיפור המוצרים שלהם. מסמכים רפואיים הם מידע רגיש. להוסיף?')) return;
                  const r = await addDoc(f);
                  toast(r.ok ? 'המסמך נוסף' : (r.msg ?? 'ההוספה נכשלה'));
                }} />
              </div>
            </div>
            <div class="note">המסמכים נשמרים רק בטלפון הזה ולא נכנסים לגיבוי. ה-AI אינו רופא: הוא יכול להסביר ממצאים כלליים, אבל כל ערך חריג צריך לעבור לרופא.</div>
          </>
        )}

        {page === 'gcal' && (() => {
          const ago = (t?: number) => { if (!t) return 'עוד לא'; const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m === 0 ? 'הרגע' : `לפני ${m} דק׳`; };
          if (!br.connected) {
            return (
              <>
                <div class="g card">
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>חיבור פעם אחת (כ-5 דקות)</div>
                  <ol class="mu" style={{ margin: 0, paddingRight: 20, lineHeight: 1.8 }}>
                    <li>לוחצים "העתק קוד" כאן למטה.</li>
                    <li>פותחים script.google.com ← New project, מוחקים את הקוד שיש ומדביקים.</li>
                    <li>Deploy ← New deployment ← סוג Web app ← Execute as: Me ← Who has access: Anyone ← Deploy.</li>
                    <li>מאשרים הרשאות (אם מופיעה אזהרה: Advanced ← Go to project).</li>
                    <li>מעתיקים את ה-Web app URL (נגמר ב-/exec) ומדביקים בשדה.</li>
                  </ol>
                  <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                    <button class="btn primary" style={{ flex: 1 }} onClick={async () => { try { await navigator.clipboard.writeText(scriptSource()); toast('הקוד הועתק'); } catch { toast('לא הצלחתי להעתיק'); } }}><Copy /> העתק קוד</button>
                    <a class="btn" style={{ flex: 1, textDecoration: 'none', color: 'inherit' }} href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">פתח את Script</a>
                  </div>
                </div>
                <div class="g card">
                  <label class="lbl">כתובת ה-Web app</label>
                  <input class="inp" style={{ direction: 'ltr', textAlign: 'left' }} value={gurl} placeholder="https://script.google.com/macros/s/…/exec (אפשר גם עם #מפתח)" autocomplete="off" autocapitalize="none" spellcheck={false} onInput={(e) => { setGurl(nv(e)); setGerr(''); }} />
                  <div class="err" style={{ gridColumn: 'auto', marginTop: 6 }}>{gerr}</div>
                  <button class="btn primary block" disabled={busy} onClick={async () => {
                    const [v, k] = gurl.trim().split('#');
                    if (!/^https:\/\/script\.google\.com\/.+\/exec/.test(v)) { setGerr('הדבק את הכתובת המלאה שנגמרת ב-/exec'); return; }
                    setBusy(true);
                    const r = await pingBridge(v, k || undefined);
                    setBusy(false);
                    if (!r.ok) { setGerr(r.msg ?? 'שגיאה'); return; }
                    connectBridge(v, r.calendars ?? [], k || undefined);
                    setGurl('');
                    toast(`מחובר. נמצאו ${r.calendars?.length ?? 0} יומנים`);
                  }}>{busy ? 'מתחבר…' : 'חבר'}</button>
                </div>
                <div class="note">הקוד רץ בחשבון Google שלך בלבד. הכתובת והמפתח נשמרים רק בטלפון הזה, ומי שמחזיק בהם יכול לקרוא את היומן, אז אל תשתף אותם.</div>
              </>
            );
          }
          const cur = br.syncStatus === 'error' ? br.syncMsg : br.evStatus === 'error' ? br.evMsg : '';
          return (
            <>
              <div class="g card">
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>מחובר ליומן Google</b><span class="mu num">{br.events.length} אירועים בטווח</span></div>
                <div class="mu" style={{ marginTop: 8, lineHeight: 1.7 }}>
                  קריאת אירועים: {br.evStatus === 'loading' ? 'מרענן…' : ago(br.evAt)}<br />
                  כתיבת אימונים: {br.syncStatus === 'syncing' ? 'מעדכן…' : ago(br.syncAt)}
                </div>
                {cur && <div style={{ color: 'var(--warn)', marginTop: 8, fontSize: 14 }}>שגיאה: {cur}</div>}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button class="btn" style={{ flex: 1 }} onClick={() => void refreshEvents(true)}><RefreshCw class={br.evStatus === 'loading' ? 'spin' : ''} /> רענן אירועים</button>
                <button class="btn" style={{ flex: 1 }} onClick={() => void syncWorkouts(true)}><RefreshCw class={br.syncStatus === 'syncing' ? 'spin' : ''} /> סנכרן אימונים</button>
              </div>
              <div class="sec"><span>מה נמצא ביומן שלך</span></div>
              <div class="g card">
                {br.calendars.length === 0 && <div class="mu">עוד לא נטענו יומנים. לחץ "רענן אירועים".</div>}
                {br.calendars.map((name) => {
                  const n = br.events.filter((e) => e.cal === name).length;
                  return <div class="stp" key={name} style={{ padding: 0, minHeight: 40 }}><span>{name}</span><span class="mu num">{name === 'workOut' ? 'יומן האימונים שלי' : `${n} אירועים`}</span></div>;
                })}
                {br.range && <div class="mu num" style={{ marginTop: 8, fontSize: 12 }}>טווח: {br.range.from} עד {br.range.to}</div>}
                {br.evStatus === 'ok' && br.events.length === 0 && (
                  <div style={{ color: 'var(--warn)', marginTop: 10, fontSize: 14, lineHeight: 1.6 }}>לא נמצאו אירועים ביומני Google האלה. אם האירועים שלך נמצאים ביומן של אפל (iCloud) או בחשבון Google אחר, הם לא יופיעו כאן. אפשר להחליף ל-Google את "יומן ברירת מחדל" באייפון, או לחבר את החשבון הנכון.</div>
                )}
              </div>
              {br.events.length > 0 && (
                <>
                  <div class="sec"><span>האירועים הקרובים</span></div>
                  <div class="g rows">
                    {br.events.filter((e) => e.start.slice(0, 10) >= todayKey(set.resetHour)).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 6).map((e) => (
                      <div class="row2" key={e.id}><span>{e.title}<small>{e.cal}</small></span><span class="mu num" style={{ direction: 'ltr' }}>{e.allDay ? e.start.slice(5, 10) : e.start.slice(5, 10) + ' ' + e.start.slice(11, 16)}</span></div>
                    ))}
                  </div>
                </>
              )}
              <div class="sec"><span>התראה לפני אימון</span></div>
              <div class="chips">
                {([[0, 'ללא'], [15, '15 דק׳'], [30, '30 דק׳'], [60, 'שעה']] as const).map(([m, l]) => (
                  <button class={'chip' + (set.cal.alertMin === m ? ' on' : '')} onClick={() => actions.saveSettings({ cal: { ...set.cal, alertMin: m } })}>{l}</button>
                ))}
              </div>
              <div class="sec"><span>יומן אפל</span></div>
              <div class="g card"><div class="mu" style={{ lineHeight: 1.7 }}>האימונים נכתבים ליומן בשם workOut בחשבון Google. כדי לראות אותם (ולקבל התראות) ביומן של אפל: הגדרות האייפון ← יומן ← חשבונות ← הוספת חשבון Google. אם היומן workOut לא מופיע, ודא שהוא מסומן ב-google.com/calendar/syncselect.</div></div>
              <div class="sec"><span>אירועים מ-iCloud</span></div>
              <div class="g card"><div class="mu" style={{ lineHeight: 1.7 }}>האפליקציה קוראת רק אירועים שנמצאים ב-Google. לאירועים חדשים: באייפון ← הגדרות ← יומן ← יומן ברירת מחדל ← יומן של Google. לאירועים קיימים של iCloud: שתף את היומן כ-Public Calendar והוסף את הקישור ב-Google Calendar ← Other calendars ← From URL (מתעדכן לאט, עד יום).</div></div>
              <button class="btn danger block" style={{ marginTop: 14 }} onClick={() => { if (confirm('לנתק את החיבור ליומן? הכתובת והמפתח יימחקו מהטלפון. אירועי workOut שכבר נכתבו יישארו ביומן.')) { disconnectBridge(); toast('נותק'); } }}>נתק</button>
            </>
          );
        })()}

        {page === 'calendar' && (() => {
          const id = set.cal.feedId;
          const active = set.cal.enabled && hasToken();
          const ago = fs_.at ? Math.max(0, Math.round((Date.now() - fs_.at) / 60000)) : null;
          const statusTxt = fs_.status === 'syncing' ? 'מעדכן…' : fs_.status === 'error' ? `שגיאה: ${fs_.msg}` : ago === null ? 'עוד לא עודכן' : ago === 0 ? 'עודכן הרגע' : `עודכן לפני ${ago} דק׳`;
          if (!active) {
            return (
              <>
                <div class="g card">
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>חיבור פעם אחת</div>
                  <ol class="mu" style={{ margin: 0, paddingRight: 20, lineHeight: 1.8 }}>
                    <li>נכנסים ל-GitHub ויוצרים טוקן (Fine-grained token).</li>
                    <li>Repository access: Only select repositories ← workout-calendar.</li>
                    <li>Permissions ← Repository permissions ← Contents ← Read and write.</li>
                    <li>מעתיקים את הטוקן ומדביקים כאן.</li>
                  </ol>
                  <a class="btn block" style={{ marginTop: 12, textDecoration: 'none', color: 'inherit' }} href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">פתח את GitHub</a>
                </div>
                <div class="g card">
                  <label class="lbl">הטוקן (נשמר רק בטלפון הזה, לא נכנס לגיבוי)</label>
                  <input class="inp" style={{ direction: 'ltr', textAlign: 'left' }} value={tok} placeholder="github_pat_…" autocomplete="off" autocapitalize="none" spellcheck={false} onInput={(e) => { setTok(nv(e)); setTokErr(''); }} />
                  <div class="err" style={{ gridColumn: 'auto', marginTop: 6 }}>{tokErr}</div>
                  <button class="btn primary block" disabled={busy} onClick={async () => {
                    const v = tok.trim();
                    if (!v) { setTokErr('הדבק את הטוקן'); return; }
                    setBusy(true);
                    const r = await verifyToken(v);
                    if (!r.ok) { setTokErr(r.msg ?? 'שגיאה'); setBusy(false); return; }
                    saveToken(v);
                    await enableFeed();
                    if (feedState.get().status === 'error') {
                      const msg = feedState.get().msg ?? 'הפרסום נכשל';
                      disconnectFeed();
                      setTokErr(msg);
                      setBusy(false);
                      return;
                    }
                    setTok('');
                    setBusy(false);
                    toast('הפיד פעיל');
                  }}>{busy ? 'מחבר…' : 'חבר והפעל'}</button>
                </div>
                <div class="note">הקובץ נשמר בריפו ציבורי בכתובת ארוכה ואקראית ויש בו רק שמות ושעות של אימונים.</div>
              </>
            );
          }
          return (
            <>
              <div class="g card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <b>הפיד פעיל</b>
                  <span class="mu" style={{ color: fs_.status === 'error' ? 'var(--warn)' : undefined }}>{statusTxt}</span>
                </div>
                <div class="mu" style={{ marginTop: 6 }}>כל שינוי באימונים נשלח ליומן אוטומטית.</div>
              </div>

              <div class="sec"><span>יומן אפל</span></div>
              <div class="g card">
                <button class="btn primary block" onClick={() => { location.href = webcalUrl(id); }}><CalendarPlus /> הוסף ליומן של אפל</button>
                <div class="mu" style={{ marginTop: 10, lineHeight: 1.6 }}>אחרי אישור "הרשמה", היומן מתעדכן לבד (אפל בודק כל כרבע שעה עד שעה). אם הכפתור לא פותח כלום: הגדרות האייפון ← יומן ← חשבונות ← הוספת חשבון ← אחר ← הוספת יומן מנוי, והדבק את הקישור מהכפתור למטה.</div>
                <button class="btn block" style={{ marginTop: 10 }} onClick={async () => { try { await navigator.clipboard.writeText(feedUrl(id)); toast('הקישור הועתק'); } catch { toast('לא הצלחתי להעתיק'); } }}><Copy /> העתק קישור</button>
              </div>

              <div class="sec"><span>Google Calendar</span></div>
              <div class="g card"><div class="mu" style={{ lineHeight: 1.6 }}>במחשב: Google Calendar ← Other calendars ← From URL, והדבק את אותו קישור. העדכון אצל Google איטי (עד יום).</div></div>

              <div class="sec"><span>התראה לפני אימון</span></div>
              <div class="chips">
                {([[0, 'ללא'], [15, '15 דק׳'], [30, '30 דק׳'], [60, 'שעה']] as const).map(([m, l]) => (
                  <button class={'chip' + (set.cal.alertMin === m ? ' on' : '')} onClick={() => actions.saveSettings({ cal: { ...set.cal, alertMin: m } })}>{l}</button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <button class="btn" style={{ flex: 1 }} onClick={() => void syncFeed(true)}><RefreshCw class={fs_.status === 'syncing' ? 'spin' : ''} /> סנכרן עכשיו</button>
                <button class="btn danger" onClick={() => { if (confirm('לנתק את היומן? הפיד יפסיק להתעדכן והטוקן יימחק מהטלפון.')) { disconnectFeed(); toast('היומן נותק'); } }}>נתק</button>
              </div>
            </>
          );
        })()}

        {page === 'updates' && (
          <>
            <div class="g card">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>הגרסה שלך</span><b class="num">{APP_VERSION}</b></div>
              <div class="mu num" style={{ direction: 'ltr', textAlign: 'right', marginTop: 4 }}>{BUILD_ID}</div>
              <div style={{ margin: '14px 0 4px', color: updAvail ? 'var(--accent)' : 'var(--mu)' }}>
                {{ idle: 'עוד לא נבדק', checking: 'בודק מול השרת…', latest: 'אתה על הגרסה העדכנית ביותר', available: `יש גרסה חדשה${u.remote ? ` (${u.remote.version})` : ''}`, applying: 'מעדכן…', error: 'לא הצלחתי לבדוק. בדוק חיבור לאינטרנט.' }[u.status]}
              </div>
              {updAvail && u.remote?.notes?.length ? <ul class="mu" style={{ margin: '8px 0 0', paddingRight: 18 }}>{u.remote.notes.map((n) => <li>{n}</li>)}</ul> : null}
            </div>
            <div style={{ marginTop: 12 }}>
              {updAvail
                ? <button class="btn primary block" onClick={() => void applyUpdate()}><RefreshCw /> עדכן עכשיו</button>
                : <button class="btn block" onClick={() => void checkForUpdate()}><RefreshCw class={u.status === 'checking' ? 'spin' : ''} /> בדוק עדכונים</button>}
            </div>
            <details class="g card scd" style={{ marginTop: 16 }}>
              <summary><b><Info size={14} style={{ verticalAlign: -2 }} /> אבחון (למקרה של תקלה)</b><small>גודל מסך, יומן גובה ויומן קריאות ל-AI</small></summary>
              <div class="mu num" style={{ fontSize: 12, lineHeight: 1.6 }}>{diag()}</div>
              <VpLog />
              <button class="btn sm" style={{ marginTop: 10 }} onClick={() => setPage('ailog')}>יומן קריאות ל-AI</button>
            </details>
          </>
        )}
      </div>

      <Sheet open={!!rt} onClose={() => setRt(null)}>
        {rt && (
          <div>
            <h3>{rt.id ? 'עריכת אימון קבוע' : 'אימון קבוע חדש'} · {DAY_NAMES[rt.dow]}</h3>
            <div class="field" style={{ marginTop: 12 }}>
              <div class="full"><label class="lbl">שם האימון</label><input class="inp" value={rt.title} placeholder="למשל חזה וכתפיים" onInput={(e) => setRt({ ...rt, title: nv(e) })} /></div>
              <div class="full"><label class="lbl">שעה</label><input class="inp" type="time" value={rt.time} onInput={(e) => setRt({ ...rt, time: nv(e) || rt.time })} /></div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button class="btn primary" style={{ flex: 1 }} onClick={saveRt}>שמור</button>
              {rt.id && <button class="btn danger" onClick={() => { actions.saveRoutine(set.routine.filter((r) => r.id !== rt.id)); setRt(null); }}><Trash /> הסר</button>}
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={!!ml} onClose={() => setMl(null)}>
        {ml && (
          <div>
            <h3>{ml.isNew ? 'ארוחה חדשה' : 'עריכת ארוחה'}</h3>
            <div class="field" style={{ marginTop: 12 }}>
              <div class="full"><label class="lbl">שם</label><input class="inp" value={ml.name} placeholder="למשל ארוחת ביניים" onInput={(e) => setMl({ ...ml, name: nv(e) })} /></div>
              <div class="full"><label class="lbl">שעה רגילה</label><input class="inp" type="time" value={ml.time} onInput={(e) => setMl({ ...ml, time: nv(e) || ml.time })} /></div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button class="btn primary" style={{ flex: 1 }} onClick={saveMl}>שמור</button>
              {!ml.isNew && set.slots.length > 1 && <button class="btn danger" onClick={() => { actions.saveSettings({ slots: set.slots.filter((x) => x.id !== ml.id) }); setMl(null); }}><Trash /> מחק</button>}
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

export function SettingsScreen() {
  const open = ui.use((u) => u.settingsOpen);
  return <FullScreen open={open}><SettingsBody /></FullScreen>;
}
