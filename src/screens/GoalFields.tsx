import { useMemo } from 'preact/hooks';
import { AlertTriangle, Info } from 'lucide-preact';
import { GOAL_LABEL, goalOf, planOf } from '../core/goal';
import { fmt } from '../core/calc';
import { AmtInput } from './FoodPicker';
import type { Goal, Profile } from '../core/types';

const GOALS: Goal[] = ['gain', 'cut', 'maintain'];
const PACE_NAMES: Record<Goal, Record<Profile['pace'], string>> = {
  gain: { slow: 'איטי ונקי', mid: 'בינוני', fast: 'אגרסיבי' },
  cut: { slow: 'עדין', mid: 'בינוני', fast: 'מהיר' },
  maintain: { slow: '', mid: '', fast: '' },
};
const ACT: Array<[number, string]> = [[1.4, 'קל'], [1.55, 'בינוני'], [1.7, 'גבוה']];

/**
 * מטרה, קצב ופרטים שמדייקים את היעדים (שומן, פעילות, בטיחות), עם תצוגה חיה של מה שיוצא.
 * משמש גם בהצטרפות וגם בהגדרות. המנוע והנימוקים ב-core/goal.ts.
 */
export function GoalFields({ p, set, simple = false }: { p: Profile; set: (patch: Partial<Profile>) => void; simple?: boolean }) {
  const goal = goalOf(p);
  const plan = useMemo(() => planOf(p), [p.sex, p.age, p.heightCm, p.weightKg, p.goalKg, p.pace, p.goal, p.bodyFat, p.act, p.care]);
  const pickGoal = (g: Goal) => {
    const patch: Partial<Profile> = { goal: g };
    if (g === 'cut' && p.goalKg >= p.weightKg) patch.goalKg = Math.round(p.weightKg * 0.92 * 2) / 2;
    if (g === 'gain' && p.goalKg <= p.weightKg) patch.goalKg = Math.round((p.weightKg + 4) * 2) / 2;
    if (g === 'maintain') patch.goalKg = p.weightKg;
    set(patch);
  };
  const weekly = (pace: Profile['pace']) => Math.abs(planOf({ ...p, pace }).weeklyKg);
  const sign = plan.applied === 'cut' ? 'ירידה' : 'עלייה';
  return (
    <div class="gf">
      <label class="lbl">מה המטרה שלך?</label>
      <div class="chips" style={{ margin: '4px 0 0' }}>
        {GOALS.map((g) => <button key={g} class={'chip' + (goal === g ? ' on' : '')} onClick={() => pickGoal(g)}>{GOAL_LABEL[g]}</button>)}
      </div>

      {goal !== 'maintain' && (
        <>
          <label class="lbl" style={{ marginTop: 14 }}>קצב רצוי</label>
          <div class="gf-pace">
            {(['slow', 'mid', 'fast'] as const).map((k) => (
              <button key={k} class={'opt' + (p.pace === k ? ' on' : '')} onClick={() => set({ pace: k })}>
                <span>{PACE_NAMES[goal][k]}<small class="mu num" style={{ display: 'block', fontSize: 12.5 }}>כ-{weekly(k).toFixed(2).replace(/0$/, '')} ק״ג בשבוע</small></span><span class="rd" />
              </button>
            ))}
          </div>
        </>
      )}

      {!simple && (
        <>
          <label class="lbl" style={{ marginTop: 14 }}>רמת פעילות כללית (מעבר לאימון עצמו)</label>
          <div class="chips" style={{ margin: '4px 0 0' }}>
            {ACT.map(([v, n]) => <button key={v} class={'chip' + (Math.abs((p.act ?? 0) - v) < 0.01 ? ' on' : '')} onClick={() => set({ act: p.act === v ? undefined : v })}>{n}</button>)}
          </div>
          <div class="mu" style={{ fontSize: 12.5, marginTop: 6 }}>{p.act ? 'לחיצה נוספת מחזירה לברירת המחדל.' : 'עכשיו: ברירת מחדל לפי המטרה.'}</div>
        </>
      )}

      {goal === 'cut' && (
        <div class="ob-row" style={{ marginTop: 10 }}>
          <span>אחוז שומן (אם ידוע)</span>
          <AmtInput value={p.bodyFat ?? 0} onChange={(n) => set({ bodyFat: n >= 4 && n <= 60 ? n : undefined })} suffix="%" />
        </div>
      )}
      {goal === 'cut' && <div class="mu" style={{ fontSize: 12.5, lineHeight: 1.55 }}>{p.bodyFat ? 'לפי הערך שהזנת.' : `לא הוזן: מעריכים ${Math.round(plan.bodyFat)}% לפי גיל, גובה ומשקל (הערכה גסה, אפשר להזין ערך מדויק יותר).`}</div>}

      {goal === 'cut' && (
        <button class="gf-care" onClick={() => set({ care: !p.care })}>
          <span class={'tgl' + (p.care ? ' on' : '')} style={{ width: 44, height: 26 }} />
          <span>הריון, הנקה, הפרעת אכילה בעבר, או מחלה שמחייבת ליווי רפואי</span>
        </button>
      )}

      <div class="g gf-plan">
        <div class="gf-h">היעד היומי שלך{plan.applied !== goal ? ` (${GOAL_LABEL[plan.applied]})` : ''}</div>
        <div class="gf-k num"><b>{fmt(plan.kcal)}</b><small>קלוריות ליום</small></div>
        <div class="gf-m num">
          <span><i class="m1">{plan.protein}</i> חלבון</span>
          <span><i class="m2">{plan.carbs}</i> פחמימה</span>
          <span><i class="m3">{plan.fat}</i> שומן</span>
        </div>
        {plan.applied !== 'maintain' && plan.weeks !== null && (
          <div class="mu num" style={{ fontSize: 13, marginTop: 8 }}>{sign} צפויה של כ-{Math.abs(plan.weeklyKg).toFixed(2).replace(/0$/, '')} ק״ג בשבוע, בערך {plan.weeks} שבועות עד {p.goalKg} ק״ג. זו הערכה, ויש לכייל אחרי 2-3 שבועות לפי מה שקורה במשקל.</div>
        )}
      </div>
      {plan.notes.map((n, i) => (
        <div class={'gf-note ' + n.kind} key={i}>{n.kind === 'warn' ? <AlertTriangle /> : <Info />}<span>{n.text}</span></div>
      ))}
    </div>
  );
}
