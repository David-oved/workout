import { useState } from 'preact/hooks';
import { AlertTriangle, Dumbbell } from 'lucide-preact';
import { store, update } from '../core/state';
import { actions } from '../core/actions';
import { suggestTargets } from '../core/calc';
import { DAY_NAMES } from '../core/dates';
import { setUi } from '../ui/ui';
import { BigSheet } from '../ui/components';
import { AmtInput } from './FoodPicker';
import { GoalFields } from './GoalFields';
import type { Profile } from '../core/types';

/** היכרות ראשונה: פרופיל ויעד, כדי שהיעדים והמלצות ה-AI יתאימו לך. הכל נשמר רק במכשיר */
export function Onboarding() {
  const s = store.use((x) => x);
  const open = s.meta.onboarded === false;
  const [p, setP] = useState<Profile>({ ...s.settings.profile });
  const set = (patch: Partial<Profile>) => setP((x) => ({ ...x, ...patch }));
  const [off, setOff] = useState<number[]>(() => [...(s.settings.offDays ?? [])]);
  const untouched = p.age === 25 && p.heightCm === 175 && p.weightKg === 70;
  const flip = (d: number) => setOff((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]));
  const finish = (toPlan: boolean) => {
    actions.saveSettings({ profile: p, targets: suggestTargets(p) });
    actions.setOffDays(off);
    update((x) => ({ ...x, weights: x.weights.length ? [{ ...x.weights[0], kg: p.weightKg }] : [{ date: new Date().toISOString().slice(0, 10), kg: p.weightKg }], meta: { ...x.meta, onboarded: true } }));
    if (toPlan) setUi({ plan: { dayId: null } });
  };
  return (
    <BigSheet open={open} onClose={() => undefined}>
      <div class="as-top">
        <div>
          <div class="as-ti" style={{ fontSize: 28 }}>ברוך הבא</div>
          <div class="as-su">כמה פרטים כדי להתאים הכל אליך. אפשר לשנות בהגדרות</div>
        </div>
        <div class="ob-ic"><Dumbbell /></div>
      </div>
      <div class="as-body" style={{ paddingBottom: 40 }}>
        <div class="g ob-card">
          <label class="lbl">קודם כל, כמה פרטים עליך</label>
          <div class="mu" style={{ fontSize: 12.5, margin: '2px 0 8px' }}>לפיהם מחושב היעד היומי שלך.</div>
          <div class="chips" style={{ margin: '4px 0 14px' }}>
            <button class={'chip' + (p.sex !== 'f' ? ' on' : '')} onClick={() => set({ sex: 'm' })}>גבר</button>
            <button class={'chip' + (p.sex === 'f' ? ' on' : '')} onClick={() => set({ sex: 'f' })}>אישה</button>
          </div>
          <div class="ob-row"><span>גיל</span><AmtInput value={p.age} onChange={(n) => set({ age: Math.round(n) })} suffix="שנים" /></div>
          <div class="ob-row"><span>גובה</span><AmtInput value={p.heightCm} onChange={(n) => set({ heightCm: Math.round(n) })} suffix="ס״מ" /></div>
          <div class="ob-row"><span>משקל עכשיו</span><AmtInput value={p.weightKg} onChange={(n) => set({ weightKg: n })} suffix="ק״ג" /></div>
          <div class="ob-row"><span>משקל יעד</span><AmtInput value={p.goalKg} onChange={(n) => set({ goalKg: n })} suffix="ק״ג" /></div>
          {untouched && <div class="gf-note warn" style={{ marginTop: 8 }}><AlertTriangle /><span>אלה ערכי ברירת מחדל. כדאי להזין את הנתונים שלך, כדי שהיעד יהיה מדויק.</span></div>}
        </div>
        <div class="g ob-card" style={{ marginTop: 12 }}>
          <GoalFields p={p} set={set} simple />
        </div>
        <details class="g ob-card ob-more" style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontSize: 15 }}>ימי חופש מספירה <span class="mu" style={{ fontSize: 13 }}>{off.length ? `(${off.length} ימים)` : '(כל הימים נספרים)'}</span></summary>
          <div class="chips ob-days" style={{ margin: '10px 0 0', flexWrap: 'wrap', overflow: 'visible' }}>
            {DAY_NAMES.map((n, d) => <button key={d} class={'chip' + (!off.includes(d) ? ' on' : '')} onClick={() => flip(d)}>{n}</button>)}
          </div>
          <div class="mu" style={{ fontSize: 12.5, lineHeight: 1.6, marginTop: 10 }}>ימים שלא מסומנים הם ימי חופש: בלי יעדים, בלי תזכורות, ובלי כניסה לסטטיסטיקה. למשל שישי ושבת. אפשר לשנות בהגדרות, ויום בודד אפשר להחליף בכל זמן.</div>
        </details>
        <div class="mu" style={{ fontSize: 12.5, lineHeight: 1.6, margin: '12px 6px' }}>מידע כללי ולא ייעוץ רפואי. לפני דיאטה כדאי להתייעץ עם רופא, במיוחד מתחת לגיל 18, בהריון או בהנקה, ובמחלה או היסטוריה של הפרעת אכילה. כל הנתונים שלך נשמרים רק במכשיר הזה.</div>
        <button class="as-cta" style={{ position: 'static' }} onClick={() => finish(false)}>התחל</button>
        <button class="btn block" style={{ marginTop: 10 }} onClick={() => finish(true)}>יש לי תוכנית אימונים: ייבא</button>
      </div>
    </BigSheet>
  );
}
