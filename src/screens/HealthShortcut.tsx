import { store } from '../core/state';
import { actions } from '../core/actions';
import { fmt } from '../core/calc';
import { todayKey } from '../core/dates';
import { baselineOf } from '../core/health';
import { healthUrl, healthState, syncHealth } from '../siri/health';
import { siri, enableSiri } from '../siri/siri';
import { toast } from '../ui/ui';
import { InstallShortcut } from './InstallShortcut';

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

/** חיבור הצעדים: המתג, מה התקבל לאחרונה, והקיצור עצמו. מוצג במסך Siri וקיצורים */
export function HealthShortcut() {
  const s = store.use((x) => x);
  const sr = siri.use((x) => x);
  const hs = healthState.use((x) => x);
  const set = s.settings;
  // בלי הכתובת האישית (כשהקיצורים כבויים) הצעדים לא יכולים להגיע
  const on = set.health.on && sr.on;
  const lastDay = Object.keys(s.health).sort().at(-1);
  const bs = baselineOf(s, todayKey(set.resetHour));

  const toggle = () => {
    const v = !on;
    if (v && !sr.on) enableSiri();
    actions.saveSettings({ health: { ...set.health, on: v } });
    if (v) void syncHealth(true);
  };

  return (
    <>
      <div class="sec"><span>צעדים וקלוריות</span></div>
      <div class="g rows">
        <button class="row2" onClick={toggle}>
          <span>חיבור לאפליקציית בריאות<small>קיצור באייפון שולח לאפליקציה את הצעדים והקלוריות שלך, והיא מחשבת כמה שרפת. הנתונים עוברים רק דרך השרת הפרטי שלך.</small></span>
          <span class={'tgl' + (on ? ' on' : '')} />
        </button>
      </div>
      {on && (
        <>
          <details class="g card scd" style={{ marginTop: 10 }}>
            <summary><b>שליחת צעדים וקלוריות</b><small>קיצור אחד שרץ לבד כל יום</small></summary>
            <InstallShortcut id="health" url={healthUrl()} />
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
          <div class="g card">
            <div class="hlw">
              <div class="rowl"><span>נתון אחרון</span><b class="num">{lastDay ? `${lastDay.slice(8)}/${lastDay.slice(5, 7)} · ${s.health[lastDay].steps !== undefined ? fmt(s.health[lastDay].steps!) + ' צעדים' : fmt(s.health[lastDay].active ?? 0) + ' קל׳'}` : 'עוד לא הגיע'}</b></div>
              <div class="rowl"><span>הרגיל שלך</span><b class="num">{bs ? `${fmt(Math.round(bs.steps / 100) * 100)} צעדים · ${fmt(Math.round(bs.active))} קל׳ בתנועה` : 'לומד: צריך 3 ימים'}</b></div>
            </div>
            <div style={{ marginTop: 10 }}><button class="btn sm" disabled={hs.busy} onClick={() => void syncHealth(true)}>סנכרן עכשיו</button></div>
            {hs.msg && <div class="mu" style={{ marginTop: 8 }}>{hs.msg}</div>}
          </div>
        </>
      )}
    </>
  );
}
