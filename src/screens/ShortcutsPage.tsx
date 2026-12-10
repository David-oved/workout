import { useState } from 'preact/hooks';
import { Camera, Gauge, Mic } from 'lucide-preact';
import { siri, enableSiri, disableSiri, rotateSiri, siriUrl, photoUrl, statusUrl, testSiri } from '../siri/siri';
import { srvEnabled, setSrvEnabled } from '../siri/cfg';
import { toast } from '../ui/ui';
import { ShortcutCard } from './ShortcutCard';
import { HealthShortcut } from './HealthShortcut';

/** הגדרות ← Siri וקיצורים: כל מה שקשור לקיצורים באייפון */
export function ShortcutsPage() {
  const sr = siri.use((x) => x);
  const [srvOn, setSrvOn] = useState(srvEnabled());

  return (
    <div class="sxp">
      <div class="g rows">
        <button class="row2" onClick={() => (sr.on ? disableSiri() : enableSiri())}>
          <span>קיצורים באייפון<small>רושמים ארוחה בלי לפתוח את האפליקציה</small></span>
          <span class={'tgl' + (sr.on ? ' on' : '')} />
        </button>
      </div>

      {sr.on && (
        <>
          <div class="sec"><span>ארוחות</span></div>

          <ShortcutCard id="photo" icon={<Camera />} title="ארוחה מתמונה" desc="מצלמים, והארוחה מחכה לאישור" url={photoUrl()}>
            <ol>
              <li><b>״בחר מתפריט״</b>: ״מצלמה״ (פעולה ״צלם תמונה״) ו״גלריה״ (״בחר תמונות״, בלי בחירה מרובה).</li>
              <li><b>״בקש קלט״</b> מסוג טקסט: ״רוצה להוסיף הערה? (אפשר לדלג)״.</li>
              <li><b>״המר תמונה״</b> ל-JPEG, ואחריה <b>״שנה גודל״</b> לרוחב 1280.</li>
              <li><b>״קידוד Base64״</b> עם מעברי שורה: ללא.</li>
              <li><b>״קבל תוכן של כתובת URL״</b>: POST, גוף <b>טופס</b>, שני שדות טקסט: <b>image</b> = הקידוד, <b>text</b> = ההערה (יכולה להיות ריקה).</li>
            </ol>
            <div class="mu">לבדיקה: ההתראה בסוף אומרת ״התמונה נרשמה ✓״. אם כתוב ״בלי תמונה״, היא גם מפרטת מה הגיע.</div>
          </ShortcutCard>

          <ShortcutCard id="voice" icon={<Mic />} title="ארוחה בקול" desc="״היי Siri, רשום ארוחה״" url={siriUrl()}>
            <ol>
              <li>בקיצורים: + לקיצור חדש.</li>
              <li>פעולה <b>״הכתבת טקסט״</b>, שפה: עברית.</li>
              <li>פעולה <b>״קבל תוכן של כתובת URL״</b> עם הכתובת מכאן. הצג עוד ← שיטה <b>POST</b>, גוף <b>JSON</b>, שדה טקסט: מפתח <b>text</b>, ערך = הטקסט המוכתב.</li>
              <li>רשות: ״הצג התראה״ עם התוצאה (״נרשם ✓״).</li>
              <li>שם לקיצור, למשל ״רשום ארוחה״.</li>
            </ol>
            <div class="mu">אם Siri לא בעברית, תן שם באנגלית (Log meal). עם כפתור פעולה: הגדרות ← כפתור פעולה ← קיצור.</div>
            <div style={{ marginTop: 12 }}><button class="btn sm" disabled={sr.busy} onClick={() => void testSiri()}>שלח בדיקה</button></div>
            {sr.msg && <div class="mu">{sr.msg}</div>}
          </ShortcutCard>

          <ShortcutCard id="status" icon={<Gauge />} title="כמה נשאר לי היום?" desc="Siri מקריא קלוריות וחלבון" url={statusUrl()}>
            <ol>
              <li><b>״קבל תוכן של כתובת URL״</b> עם הכתובת הזו (GET, בלי גוף).</li>
              <li><b>״אמור טקסט״</b> עם התוצאה, ושם לקיצור: ״כמה נשאר לי״.</li>
            </ol>
          </ShortcutCard>
        </>
      )}

      <HealthShortcut />

      {sr.on && (
        <details class="g card scd sx-adv">
          <summary><b>מתקדם</b><small>ניתוח בשרת, החלפת קוד, אנדרואיד</small></summary>
          <button class="row2" onClick={() => { const v = !srvOn; setSrvOn(v); setSrvEnabled(v); toast(v ? 'הניתוח בשרת פעיל' : 'המפתח נמחק מהשרת'); }}>
            <span>ניתוח גם כשהאפליקציה סגורה<small>דורש חיבור AI</small></span>
            <span class={'tgl' + (srvOn ? ' on' : '')} />
          </button>
          <div class="mu">כשזה פעיל, מפתח ה-Gemini נשמר גם ב-Worker הפרטי שלך ב-Cloudflare (לא בגיבוי ולא ב-GitHub). כיבוי המתג מוחק אותו משם.</div>
          <div class="mu">הקוד האישי נשמר רק בטלפון. מי שיש לו אותו יכול לשלוח לך ארוחות, אז לא משתפים. אם הוא דלף, מחליפים, והקיצורים הישנים יפסיקו לעבוד.</div>
          <button class="btn block" style={{ marginTop: 12 }} onClick={() => { if (confirm('ליצור קוד חדש? הקיצורים הישנים יפסיקו לעבוד.')) rotateSiri(); }}>צור קוד חדש</button>
          <div class="mu">אנדרואיד: אותן כתובות עובדות עם אפליקציות כמו HTTP Shortcuts או Tasker (שליחת POST או GET לכתובת).</div>
        </details>
      )}
    </div>
  );
}
