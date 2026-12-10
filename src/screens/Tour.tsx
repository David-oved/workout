import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Camera, ScanBarcode, ListChecks, Pencil, Dumbbell, LineChart, ShieldCheck, Share, SquarePlus, Palette, Target, Sparkles, Check, Mic, Smartphone } from 'lucide-preact';
import { isIos } from '../core/shortcutsPromo';
import { store, update } from '../core/state';
import { BigSheet } from '../ui/components';
import { Ring } from '../ui/components';
import { setUi } from '../ui/ui';
import { goalOf, GOAL_LABEL } from '../core/goal';

/**
 * סיור היכרות קצר למי שנכנס בפעם הראשונה: חמישה כרטיסים, משפט אחד בכל אחד, בלי כפתור דילוג.
 * הכפתור ״הבא״ נטען בשנייה כדי שיספיקו לראות, ובסוף לוחצים ״בוא נתחיל״. אפשר לחזור אליו מההגדרות.
 */
const standalone = () => { try { return (navigator as unknown as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches; } catch { return false; } };

export const startTour = () => { update((x) => ({ ...x, meta: { ...x.meta, toured: false } })); setUi({ settingsOpen: false, tab: 'today', glance: true }); };

interface Step { key: string; title: string; text: string; art: ComponentChildren }

export function Tour() {
  const s = store.use((x) => x);
  const open = s.meta.onboarded !== false && s.meta.toured === false;
  const [i, setI] = useState(0);
  const [ready, setReady] = useState(false);
  const goal = goalOf(s.settings.profile);

  const steps: Step[] = [
    {
      key: 'add', title: 'מוסיפים ארוחה בשניות',
      text: 'כותבים מה אכלת, מצלמים צלחת או סורקים ברקוד. האפליקציה מחשבת לבד קלוריות, חלבון, פחמימה ושומן.',
      art: (
        <div class="tr-art tr-tiles">
          <span class="g"><i><Pencil /></i><b>כתיבה</b></span>
          <span class="g"><i><Camera /></i><b>צילום</b></span>
          <span class="g"><i><ScanBarcode /></i><b>סריקה</b></span>
          <span class="g"><i><ListChecks /></i><b>בחירה</b></span>
        </div>
      ),
    },
    ...(isIos() ? [{
      key: 'shortcuts', title: 'גם בלי לפתוח את האפליקציה',
      text: 'אומרים ״היי Siri״ או מקישים פעמיים על גב הטלפון, והארוחה נרשמת. מפעילים את זה בהגדרות ← Siri וקיצורים, ושם יש הסבר צעד אחר צעד.',
      art: (
        <div class="tr-art tr-pair">
          <span class="g"><Mic /><b>היי Siri</b></span>
          <span class="g"><Smartphone /><b>הקשה על הגב</b></span>
        </div>
      ),
    }] : []),
    {
      key: 'rings', title: 'הטבעות מראות מה נשאר',
      text: 'הטבעת הגדולה היא הקלוריות שנשארו להיום. שלוש הקטנות הן חלבון, פחמימה ושומן. כשהטבעת מתמלאת, סיימת את היום.',
      art: (
        <div class="tr-art tr-rings">
          <Ring size={150} stroke={13} pct={0.62} color="var(--accent)"><div class="rc"><div class="big num">1,240</div><div class="mu">נשארו</div></div></Ring>
          <div class="tr-mini">
            <Ring size={58} stroke={6} pct={0.7} color="var(--cp)" cls="mr"><span class="num">42</span></Ring>
            <Ring size={58} stroke={6} pct={0.45} color="var(--cc)" cls="mr"><span class="num">130</span></Ring>
            <Ring size={58} stroke={6} pct={0.55} color="var(--cf)" cls="mr"><span class="num">38</span></Ring>
          </div>
        </div>
      ),
    },
    {
      key: 'goal', title: `היעדים מותאמים למטרה שלך`,
      text: `המטרה שלך עכשיו: ${GOAL_LABEL[goal]}. היעד היומי מחושב לפי הגיל, הגובה, המשקל והקצב שבחרת, ומתעדכן כשהמשקל משתנה. אפשר לשנות הכל בהגדרות.`,
      art: (
        <div class="tr-art tr-goal">
          {(['gain', 'cut', 'maintain'] as const).map((g) => (
            <span class={'g' + (g === goal ? ' on' : '')} key={g}><Target />{GOAL_LABEL[g]}{g === goal && <Check class="ck" />}</span>
          ))}
        </div>
      ),
    },
    {
      key: 'train', title: 'אימונים והתקדמות',
      text: 'רושמים אימון וסטים, ומוסיפים גם פעילות שלא תוכננה (כדורגל, ריצה) עם הערכת קלוריות. כרטיס המאזן מראה כמה נשרף מול כמה אכלת, ובמסך ההתקדמות רואים משקל ועקביות.',
      art: (
        <div class="tr-art tr-pair">
          <span class="g"><Dumbbell /><b>אימון</b></span>
          <span class="g"><LineChart /><b>התקדמות</b></span>
        </div>
      ),
    },
    ...(standalone() ? [] : [{
      key: 'install', title: 'מוסיפים למסך הבית',
      text: 'באייפון: פותחים בספארי, לוחצים על כפתור השיתוף ובוחרים ״הוסף למסך הבית״. כך האפליקציה נפתחת מהר, ואפשר לקבל תזכורות.',
      art: (
        <div class="tr-art tr-pair">
          <span class="g"><Share /><b>שיתוף</b></span>
          <span class="g"><SquarePlus /><b>הוסף למסך הבית</b></span>
        </div>
      ),
    }]),
    {
      key: 'mine', title: 'שלך, פרטי ואישי',
      text: 'הנתונים נשמרים רק בטלפון שלך, ולכן כדאי לגבות מדי פעם בהגדרות. שם גם בוחרים ערכת צבעים ומכבים אפקטים. היעדים הם הערכה בלבד ולא תחליף לרופא או לתזונאי.',
      art: (
        <div class="tr-art tr-pair">
          <span class="g"><ShieldCheck /><b>פרטי</b></span>
          <span class="g"><Palette /><b>ערכות צבעים</b></span>
          <span class="g"><Sparkles /><b>AI</b></span>
        </div>
      ),
    },
  ];
  const last = i >= steps.length - 1;
  const st = steps[Math.min(i, steps.length - 1)];

  useEffect(() => {
    setReady(false);
    const t = setTimeout(() => setReady(true), 1300);
    return () => clearTimeout(t);
  }, [i, open]);
  useEffect(() => { if (open) setI(0); }, [open]);

  const done = () => update((x) => ({ ...x, meta: { ...x.meta, toured: true } }));

  return (
    <BigSheet open={open} onClose={() => undefined}>
      <div class="tr">
        <div class="tr-dots" aria-hidden="true">{steps.map((x, k) => <i key={x.key} class={k === i ? 'on' : k < i ? 'dn' : ''} />)}</div>
        <div class="tr-card" key={st.key}>
          {st.art}
          <h2>{st.title}</h2>
          <p>{st.text}</p>
        </div>
        <div class="tr-acts">
          {i > 0 && <button class="btn" onClick={() => setI(i - 1)}>אחורה</button>}
          <button class={'btn primary tr-next' + (ready ? ' ready' : '')} disabled={!ready} onClick={() => (last ? done() : setI(i + 1))}>
            <span>{last ? 'בוא נתחיל' : 'הבא'}</span>
          </button>
        </div>
        <div class="tr-step num">{i + 1} מתוך {steps.length}</div>
      </div>
    </BigSheet>
  );
}
