import { useState } from 'preact/hooks';
import { Gauge, Check } from 'lucide-preact';
import { store } from '../core/state';
import { actions } from '../core/actions';
import { fmt, suggestTargets } from '../core/calc';
import { calibrationOf, calibSuggestion, calibDismissed, dismissCalib, CAL } from '../core/calibrate';
import { toast } from '../ui/ui';

/** האם יש הצעת כיול שלא נדחתה (לתג) */
export const hasCalibSuggestion = (s: Parameters<typeof calibSuggestion>[0], today: string) => !calibDismissed() && !!calibSuggestion(s, today);

/**
 * כיול התחזוקה האישית: משווה את מה שאכלת לשינוי במשקל, ומחשב כמה אתה באמת שורף.
 * ההצעה מוחלת רק באישור, אפשר לבטל, ואפשר לאפס בכל זמן.
 */
export function CalibCard({ today }: { today: string }) {
  const s = store.use((x) => x);
  const [, force] = useState(0);
  const p = s.settings.profile;
  const r = calibrationOf(s, today);
  const sug = calibSuggestion(s, today);
  const active = p.calib;
  const skip = calibDismissed();

  const apply = () => {
    if (!r.ok) return;
    const before = { profile: p, targets: s.settings.targets };
    const np = { ...p, calib: { f: r.f, est: r.est, n: r.loggedDays, at: Date.now() } };
    actions.saveSettings({ profile: np, targets: suggestTargets(np) });
    toast('הכיול עודכן והיעדים חושבו מחדש', () => actions.saveSettings(before));
  };
  const reset = () => {
    const before = { profile: p, targets: s.settings.targets };
    const np = { ...p, calib: undefined };
    actions.saveSettings({ profile: np, targets: suggestTargets(np) });
    toast('הכיול אופס', () => actions.saveSettings(before));
  };
  const later = () => { dismissCalib(); force((n) => n + 1); };

  const newT = r.ok ? suggestTargets({ ...p, calib: { f: r.f, est: r.est, n: r.loggedDays, at: Date.now() } })['home-rest'].k : 0;
  const curT = s.settings.targets['home-rest'].k;

  return (
    <div class="cb">
      {active && (
        <div class="cb-on"><Check /><span>הכיול פעיל: התחזוקה שלך כ-<b class="num">{fmt(active.est)}</b> קל׳ ביום (על סמך {active.n} ימים).</span><button class="btn sm" onClick={reset}>אפס</button></div>
      )}
      {r.ok && sug && !skip && (
        <>
          <p>ב-{CAL.window} הימים האחרונים אכלת בממוצע <b class="num">{fmt(r.avgEaten)}</b> קל׳, והמשקל {r.kgWeek === 0 ? 'לא השתנה' : `${r.kgWeek < 0 ? 'ירד' : 'עלה'} ב-${Math.abs(r.kgWeek).toFixed(2)} ק״ג בשבוע`}. מזה יוצא שהתחזוקה האמיתית שלך היא בערך <b class="num">{fmt(r.est)}</b> קל׳ ({r.err < 50 ? 'טעות קטנה' : `טעות של כ-${fmt(Math.round(r.err / 50) * 50)}`}), ולא <span class="num">{fmt(r.formula)}</span> כמו שהנוסחה חישבה.</p>
          <div class="cb-t num"><span>יעד הקלוריות שלך</span><b>{fmt(curT)} ← {fmt(newT)}</b></div>
          {r.clamped && <div class="mu cb-n">כדי להיות זהירים, מעדכנים בשלבים: לא יותר מ-{r.f < 1 ? Math.round((1 - r.f) * 100) : Math.round((r.f - 1) * 100)}% בכל פעם. אחרי שבועיים-שלושה אפשר לכייל שוב.</div>}
          <div class="mu cb-n">המאזן והיעדים יתעדכנו בהתאם. ההצעה מבוססת על {r.loggedDays} ימים מתועדים ו-{r.weighIns} שקילות, ואפשר לבטל.</div>
          <div class="cb-a"><button class="btn primary" onClick={apply}>עדכן את היעדים</button><button class="btn" onClick={later}>לא עכשיו</button></div>
        </>
      )}
      {r.ok && !sug && (
        <p class="mu">{active ? 'הכיול הנוכחי עדיין מתאים לנתונים שלך, אין מה לעדכן.' : `לפי ${r.loggedDays} ימים מתועדים ו-${r.weighIns} שקילות, החישוב של האפליקציה קרוב מאוד למה שקורה בפועל (התחזוקה שלך בערך ${fmt(r.est)}). אין צורך בכיול.`}</p>
      )}
      {r.ok && sug && skip && <p class="mu">יש הצעת כיול, שדחית לאחרונה. היא תופיע שוב בעוד כמה ימים.</p>}
      {!r.ok && (
        <>
          <p class="mu">{r.reason}</p>
          <div class="cb-p">
            <div><span>ימים מתועדים</span><div class="cb-bar"><i style={{ width: Math.min(100, (r.loggedDays / CAL.minLoggedDays) * 100) + '%' }} /></div><b class="num">{r.loggedDays}/{CAL.minLoggedDays}</b></div>
            <div><span>שקילות</span><div class="cb-bar"><i style={{ width: Math.min(100, (r.weighIns / CAL.minWeighIns) * 100) + '%' }} /></div><b class="num">{r.weighIns}/{CAL.minWeighIns}</b></div>
          </div>
        </>
      )}
      <div class="mu cb-n" style={{ marginTop: 10 }}>איך זה עובד: תחזוקה = ממוצע מה שאכלת פחות שינוי המשקל (7,700 קל׳ לק״ג). זה עובד רק אם מתעדים את כל האוכל, ולכן האפליקציה לא מציעה כיול בלי נתונים מספיקים.</div>
    </div>
  );
}

export { Gauge };
