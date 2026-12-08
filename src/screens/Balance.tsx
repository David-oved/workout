import { useState } from 'preact/hooks';
import { Flame, Footprints, Dumbbell, Plus, ChevronDown, Info, Sparkles, CheckCircle2, AlertTriangle, Circle, Watch } from 'lucide-preact';
import { store } from '../core/state';
import { actions } from '../core/actions';
import { fmt } from '../core/calc';
import { dayLabel, dayMonth } from '../core/dates';
import { balanceOf, weekBalance } from '../core/balance';
import { exerciseOf } from '../core/exercise';
import { restKcal } from '../core/health';
import { GOAL_LABEL, planOf } from '../core/goal';
import { setUi } from '../ui/ui';
import { Sheet } from '../ui/components';
import { aiReady, askAi } from '../ai/ask';

const fk = (n: number) => fmt(Math.round(n));

/**
 * כרטיס "מאזן קלוריות": כמה נשרף מול כמה נכנס, פסק דין במילים פשוטות לפי המטרה, ופירוט של מה נספר.
 * מקור הצעדים: אפליקציית בריאות דרך הקיצור. פעילות ואימונים מתווספים בנפרד.
 */
export function BalanceCard({ date, today }: { date: string; today: string }) {
  const s = store.use((x) => x);
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const b = balanceOf(s, date, today);
  const healthOn = s.settings.health.on;
  const addAct = () => setUi({ activitySheet: { date } });

  if (!b) {
    return (
      <div class="g bal">
        <div class="bal-h"><b><Flame />מאזן קלוריות</b></div>
        <div class="bal-w mu" style={{ marginTop: 6 }}>
          {healthOn ? 'מחכה לנתוני הצעדים מהקיצור. בינתיים אפשר להוסיף פעילות ידנית.' : 'כמה אתה שורף ביום? חבר את הצעדים מאפליקציית בריאות, או הוסף פעילות ידנית, ונראה כמה נשרף מול כמה אכלת.'}
        </div>
        <div class="bal-acts">
          {!healthOn && <button class="btn sm" onClick={() => setUi({ settingsOpen: true, settingsPage: 'health' })}><Footprints />חבר צעדים</button>}
          <button class="btn sm primary" onClick={addAct}><Plus />הוסף פעילות</button>
        </div>
      </div>
    );
  }

  const shownBurn = b.today ? b.full : b.burned;
  const max = Math.max(shownBurn, b.eaten, 1);
  const ex = exerciseOf(s, date);
  const week = weekBalance(s, today);
  const wmax = Math.max(1, ...week.flatMap((x) => [x.eaten ?? 0, x.burned ?? 0]));
  const Icon = b.tone === 'good' ? CheckCircle2 : b.tone === 'warn' ? AlertTriangle : Circle;
  const plan = planOf(s.settings.profile);

  return (
    <div class="g bal">
      <div class="bal-h">
        <b><Flame />מאזן קלוריות</b>
        <span class="mu">{b.today ? 'היום' : dayLabel(date, today) + ' · ' + dayMonth(date)}</span>
        <button class="bal-i" aria-label="איך זה מחושב" onClick={() => setHelp(true)}><Info /></button>
      </div>

      <div class="bal-r">
        <span>נשרף{b.today ? ' (צפי)' : ''}</span>
        <div class="bal-b"><i class="burn" style={{ width: Math.max(4, (shownBurn / max) * 100) + '%' }} /></div>
        <b class="num">{fk(shownBurn)}</b>
      </div>
      <div class="bal-r">
        <span>נכנס{b.today ? ' (עד כה)' : ''}</span>
        <div class="bal-b"><i class="eat" style={{ width: Math.max(b.eaten ? 4 : 0, (b.eaten / max) * 100) + '%' }} /></div>
        <b class="num">{fk(b.eaten)}</b>
      </div>

      <div class={'bal-v ' + b.tone}><Icon /><b>{b.verdict}</b></div>
      <div class="bal-w">{b.why}</div>
      {b.est && <div class="bal-e mu">{b.haveSteps ? 'הנתון כולל הערכה לפי צעדים.' : 'עוד אין צעדים להיום, ולכן הנשרף הוא הערכה של יום שקט.'} טעות של 10-20% היא נורמלית.</div>}

      <div class="bal-acts">
        <button class="btn sm" onClick={() => setOpen((v) => !v)}><ChevronDown class={open ? 'flip' : ''} />{open ? 'הסתר פירוט' : 'מה נספר?'}</button>
        <button class="btn sm primary" onClick={addAct}><Plus />הוסף פעילות</button>
      </div>

      {open && (
        <div class="bal-d">
          <div class="bal-l"><span>מנוחה ועיכול<small>מה שהגוף שורף גם בלי לזוז</small></span><b class="num">{fk(b.rest)}</b></div>
          <div class="bal-l"><span><Footprints />צעדים ותנועה{b.haveSteps ? <small class="num">{fmt(b.steps)} צעדים{b.est ? ' (הערכה)' : ''}</small> : <small>לא התקבלו נתונים</small>}</span><b class="num">{fk(b.stepsK)}</b></div>
          <div class="bal-l"><span><Dumbbell />אימונים ופעילות{!b.exCounted && ex.k > 0 ? <small>השעון כבר סופר אותם</small> : null}</span><b class="num">{b.exCounted ? fk(b.exercise) : 0}</b></div>
          {ex.items.map((it) => (
            <button class="bal-x" key={it.id} onClick={() => setUi({ activitySheet: { date, id: it.ref } })}>
              <span>{it.name}<small class="num">{it.min} דק׳ · {it.src === 'workout' ? 'אימון שסומן כבוצע' : 'פעילות'}{it.est ? ' · הערכה' : ''}</small></span>
              <b class="num">{fk(it.kcal)}</b>
            </button>
          ))}
          {b.today && <div class="bal-l tot"><span>עד עכשיו נשרפו</span><b class="num">{fk(b.burned)}</b></div>}
          <div class="bal-wk">
            <div class="mu" style={{ fontSize: 12.5, marginBottom: 6 }}>7 הימים האחרונים: נשרף (כחול) מול נכנס (ירוק)</div>
            <div class="bal-g">
              {week.map((x) => (
                <div class="bal-c" key={x.d}>
                  <div class="bal-p">
                    <i class="burn" style={{ height: x.burned ? Math.max(4, (x.burned / wmax) * 100) + '%' : '0' }} />
                    <i class="eat" style={{ height: x.eaten ? Math.max(4, (x.eaten / wmax) * 100) + '%' : '0' }} />
                  </div>
                  <small class="mu num">{x.d.slice(8)}</small>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Sheet open={help} onClose={() => setHelp(false)}>
        <div class="bal-help">
          <h3>איך זה מחושב</h3>
          <p><b>נשרף</b> = מנוחה ועיכול + תנועה + אימונים.</p>
          <ul>
            <li><b>מנוחה ועיכול ({fk(restKcal(s) * 1.2)} ליממה):</b> מה שהגוף שורף גם כשיושבים, לפי הגיל, הגובה והמשקל שלך.</li>
            <li><b>תנועה:</b> לפי הצעדים מאפליקציית בריאות (כ-0.035 קל׳ לצעד ל-70 ק״ג), או לפי האנרגיה הפעילה אם יש שעון.</li>
            <li><b>אימונים ופעילות:</b> לפי סוג הפעילות, המשך והמשקל שלך (מדד MET). אימון מהתוכנית שסימנת כבוצע נספר כ-60 דקות, ואפשר לתקן.</li>
          </ul>
          <p><b>כמה זה מדויק?</b> זו הערכה. הטעות הרגילה היא 10-20%, ולכן עדיף להסתכל על ממוצע שבועי ולא על יום בודד. אם המשקל לא זז כמו שהמאזן אומר, סמוך על המשקל.</p>
          <p><b>מה אומר הפער?</b> בערך 7,700 קל׳ של גירעון הם ק״ג שומן אחד, ועודף דומה הוא ק״ג עלייה (חלקו שריר, חלקו שומן). המטרה שלך עכשיו: <b>{GOAL_LABEL[plan.applied]}</b>{plan.applied === 'cut' ? `, גירעון מתוכנן של כ-${fk(-plan.delta)} קל׳ ביום.` : plan.applied === 'gain' ? `, עודף מתוכנן של כ-${fk(plan.delta)} קל׳ ביום.` : ', מאזן קרוב לאפס.'}</p>
          <p class="mu">הנשרף לא משנה את יעד האכילה שלך, הוא רק עוזר להבין איפה אתה. אפשר לשנות את זה בהגדרות ← תנועה ושריפה.</p>
          <button class="bal-w2" onClick={() => actions.saveSettings({ health: { ...s.settings.health, watch: !s.settings.health.watch } })}>
            <span class={'tgl' + (s.settings.health.watch ? ' on' : '')} style={{ width: 44, height: 26 }} />
            <span><Watch size={16} /> יש לי שעון חכם שכבר סופר אימונים (לא לספור אותם שוב)</span>
          </button>
          {aiReady() && (
            <button class="btn block" style={{ marginTop: 12 }} onClick={() => {
              setHelp(false);
              const hint = `[CONTEXT] He opened the calorie balance card for ${date}. Eaten ${b.eaten} kcal; estimated burn ${shownBurn} kcal (rest ${b.rest}, movement ${b.stepsK}, exercise ${b.exCounted ? b.exercise : 0}${b.today ? ', burn is the full-day projection' : ''}); steps ${b.steps || 'unknown'}; planned daily balance ${plan.applied === 'cut' ? '-' + Math.round(-plan.delta) : Math.round(plan.delta)} kcal (${plan.applied}). The app verdict: "${b.verdict}". Explain simply whether this is good for his goal and what to do next. Burn numbers are estimates with 10-20 percent error.`;
              askAi('מה אתה אומר על המאזן הקלורי שלי? האם זה טוב למטרה שלי ומה כדאי לעשות?', { hint, date });
            }}><Sparkles size={16} /> שאל את ה-AI על המאזן שלי</button>
          )}
          <button class="btn block" style={{ marginTop: 12 }} onClick={() => { setHelp(false); setUi({ settingsOpen: true, settingsPage: 'health' }); }}>הגדרות צעדים ושריפה</button>
        </div>
      </Sheet>
    </div>
  );
}
