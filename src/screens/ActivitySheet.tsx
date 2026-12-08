import { useEffect, useRef, useState } from 'preact/hooks';
import { Minus, Plus, Sparkles, Trash2, Check } from 'lucide-preact';
import { store } from '../core/state';
import { actions } from '../core/actions';
import { dayLabel, todayKey } from '../core/dates';
import { KINDS, QUICK, kcalFor } from '../core/exercise';
import { exerciseOf } from '../core/exercise';
import { estimateActivity, estimateLocal } from '../ai/activity';
import { aiState } from '../ai/gemini';
import { ui, setUi, toast } from '../ui/ui';
import { Sheet } from '../ui/components';

/**
 * הוספת פעילות שלא תוכננה, בדומה להוספת ארוחה: בוחרים מהרשימה המהירה (משך ← קלוריות מיד),
 * או כותבים בחופשיות וה-AI מעריך. אפשר לתקן משך וקלוריות לפני ההוספה. פעילות קיימת נפתחת לעריכה ומחיקה.
 */
interface Draft { name: string; min: number; kcal: number; note: string; ai: boolean; kind?: string }

export function ActivitySheet() {
  const req = ui.use((u) => u.activitySheet);
  const s = store.useWhen((x) => x, !!req);
  const configured = aiState.use((x) => x.configured);
  const last = useRef<{ date: string; id?: string }>({ date: '' });
  if (req) last.current = req;
  const date = req?.date ?? last.current.date;
  const editId = req?.id;
  const kg = [...s.weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.kg ?? s.settings.profile.weightKg;
  const today = todayKey(s.settings.resetHour);

  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!req) return;
    setText(''); setErr(''); setBusy(false);
    if (req.id) {
      const it = exerciseOf(store.get(), req.date).items.find((x) => x.ref === req.id);
      setDraft(it ? { name: it.name, min: it.min, kcal: it.kcal, note: it.src === 'workout' ? 'אימון מהתוכנית' : '', ai: false } : null);
    } else setDraft(null);
    // טקסט שהגיע ממסך ההוספה (למשל ״רצתי 40 דקות״): מעריכים אותו מיד
    if (req.text && !req.id) { setText(req.text); void estimate(req.text); }
  }, [req?.date, req?.id, !!req]);

  const close = () => setUi({ activitySheet: null });
  const pick = (id: string) => {
    const k = KINDS.find((x) => x.id === id);
    if (!k) return;
    const min = id === 'gym' ? 60 : 45;
    setDraft({ name: k.name, min, kcal: kcalFor(k.met, kg, min), note: `לפי ${k.name} בעצימות בינונית (MET ${k.met})`, ai: false, kind: id });
    setErr('');
  };
  const setMin = (min: number) => {
    if (!draft) return;
    min = Math.max(5, Math.min(480, Math.round(min)));
    const k = draft.kind ? KINDS.find((x) => x.id === draft.kind) : undefined;
    // משך שהשתנה: מחשבים מחדש לפי אותו קצב שריפה (קלוריות לדקה)
    const perMin = k ? kcalFor(k.met, kg, 60) / 60 : draft.min > 0 ? draft.kcal / draft.min : 0;
    setDraft({ ...draft, min, kcal: Math.round(perMin * min) });
  };
  const estimate = async (override?: string) => {
    const t = (override ?? text).trim();
    if (!t) return;
    setBusy(true); setErr('');
    const r = await estimateActivity(t, configured);
    setBusy(false);
    if (!r) { setErr('לא הבנתי איזו פעילות זו. נסה לכתוב למשל: ריצה 40 דקות, או בחר מהרשימה'); return; }
    setDraft({ name: r.name, min: r.min, kcal: r.kcal, note: r.note, ai: r.ai });
  };
  const save = () => {
    if (!draft || draft.kcal <= 0) return;
    if (editId) {
      const w = store.get().workouts.find((x) => x.id === editId);
      if (w) actions.updateWorkout(editId, { min: draft.min, kcal: draft.kcal });
      else actions.updateActivity(editId, { name: draft.name, min: draft.min, kcal: draft.kcal, est: true });
      toast('עודכן');
    } else {
      const a = actions.addActivity({ date, name: draft.name, min: draft.min, kcal: draft.kcal, est: true, src: draft.ai ? 'ai' : draft.kind ? 'list' : 'manual' });
      toast(`נוספה פעילות: ${draft.name} · כ-${draft.kcal} קל׳`, () => actions.removeActivity(a.id));
    }
    close();
  };
  const remove = () => {
    if (!editId) return;
    const a = store.get().activities.find((x) => x.id === editId);
    if (a) { actions.removeActivity(editId); toast('הפעילות נמחקה', () => actions.addActivity({ date: a.date, name: a.name, min: a.min, kcal: a.kcal, est: a.est, src: a.src })); }
    else {
      actions.updateWorkout(editId, { min: undefined, kcal: undefined });
      toast('חזר להערכה האוטומטית');
    }
    close();
  };
  const isWorkout = !!editId && !!store.get().workouts.find((x) => x.id === editId);
  const localOnly = !configured;

  return (
    <Sheet open={!!req} onClose={close}>
      <div class="acs">
        <h3>{editId ? 'עריכת פעילות' : 'הוסף פעילות'}</h3>
        <div class="mu" style={{ fontSize: 13, marginBottom: 10 }}>{dayLabel(date, today)} · הקלוריות הן הערכה לפי המשקל שלך ({kg} ק״ג)</div>

        {!editId && (
          <>
            <div class="acs-q">
              {QUICK.map((k) => <button key={k.id} class={'chip' + (draft?.kind === k.id ? ' on' : '')} onClick={() => pick(k.id)}>{k.name}</button>)}
            </div>
            <div class="acs-in">
              <Sparkles />
              <textarea rows={1} value={text} placeholder={localOnly ? 'או כתוב: ריצה 40 דקות…' : 'או ספר בחופשיות: שיחקתי כדורגל שעה וחצי…'} enterkeyhint="send"
                onInput={(e) => { const el = e.target as HTMLTextAreaElement; setText(el.value); el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 96) + 'px'; }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void estimate(); } }} />
              <button class={'acs-go' + (text.trim() ? ' on' : '')} disabled={!text.trim() || busy} onClick={() => void estimate()}>{busy ? '…' : 'הערך'}</button>
            </div>
            {localOnly && <div class="mu" style={{ fontSize: 12, marginTop: 6 }}>בלי AI מחובר ההערכה לפי מילות מפתח (ריצה, כדורגל, אופניים…) וטבלת MET. עם AI אפשר לתאר כל פעילות ועצימות.</div>}
          </>
        )}
        {err && <div class="acs-err">{err}</div>}

        {draft && (
          <div class="g acs-card">
            <div class="acs-n"><b>{draft.name}</b>{draft.ai ? <small class="mu">הערכת AI</small> : null}</div>
            <div class="acs-s">
              <button aria-label="הפחת 5 דקות" onClick={() => setMin(draft.min - 5)}><Minus /></button>
              <span class="num"><b>{draft.min}</b> דקות</span>
              <button aria-label="הוסף 5 דקות" onClick={() => setMin(draft.min + 5)}><Plus /></button>
            </div>
            <div class="acs-k num"><input inputMode="numeric" value={draft.kcal} aria-label="קלוריות" onInput={(e) => setDraft({ ...draft, kcal: Math.max(0, Math.round(Number((e.target as HTMLInputElement).value) || 0)) })} /><span>קל׳ נשרפו (הערכה)</span></div>
            {draft.note && <div class="mu acs-note">{draft.note}</div>}
          </div>
        )}

        <div class="acs-acts">
          {editId && <button class="btn" onClick={remove}><Trash2 />{isWorkout ? 'חזרה להערכה אוטומטית' : 'מחק'}</button>}
          <button class="btn primary" style={{ flex: 1 }} disabled={!draft || draft.kcal <= 0} onClick={save}><Check />{editId ? 'שמור' : 'הוסף ליום'}</button>
        </div>
        <div class="mu" style={{ fontSize: 12, lineHeight: 1.6, marginTop: 12 }}>הקלוריות מחושבות נטו (בלי המנוחה, שנספרת בנפרד). אם יש לך שעון שמודד אימונים, אפשר לסמן בהגדרות את זה, כדי לא לספור פעמיים.</div>
      </div>
    </Sheet>
  );
}

export { estimateLocal };
