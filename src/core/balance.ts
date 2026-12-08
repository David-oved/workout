import type { State } from './types';
import { dayInfo } from './calc';
import { burnOf } from './health';
import { exerciseOf } from './exercise';
import { K, planOf } from './goal';
import { addDays } from './dates';

/**
 * מאזן קלוריות יומי: כמה נשרף מול כמה נכנס, ופסק דין פשוט לפי המטרה שלך.
 * נשרף = מנוחה ועיכול + צעדים + פעילות (הערכה, טעות של 10-20%), ולכן מדברים בטווחים ובמילים פשוטות.
 */
export type Tone = 'good' | 'info' | 'warn';
export interface Balance {
  date: string;
  today: boolean;
  eaten: number;
  /** כמה נשרף עד עכשיו, ובצפי ליום שלם (בהווה זהים לימים שעברו) */
  burned: number;
  full: number;
  rest: number;
  steps: number;
  exercise: number;
  exCounted: boolean;
  stepsK: number;
  haveSteps: boolean;
  est: boolean;
  /** נכנס פחות נשרף (שלילי = גירעון). להיום: לפי הצפי ליום שלם */
  net: number;
  /** כמה אפשר עוד לאכול היום כדי להגיע למאזן המתוכנן (שלילי = עברת) */
  room: number | null;
  planned: number;
  tone: Tone;
  verdict: string;
  why: string;
}

const fmtK = (n: number) => Math.round(Math.abs(n)).toLocaleString('en-US');

export function balanceOf(s: State, date: string, todayKey: string): Balance | null {
  const burn = burnOf(s, date);
  if (!burn) return null;
  const info = dayInfo(s, date);
  const plan = planOf(s.settings.profile);
  const today = date === todayKey;
  const eaten = Math.round(info.eaten.k);
  const stepsK = Math.max(0, burn.active - (burn.exCounted ? burn.exercise : 0));
  // המאזן המתוכנן: בחיטוב גירעון (שלילי), בעלייה עודף (חיובי), בשמירה אפס
  const planned = plan.applied === 'cut' ? plan.delta : plan.applied === 'gain' ? plan.delta : 0;
  const ref = today ? burn.full : burn.total;
  const net = eaten - ref;
  const room = today ? Math.round(burn.full + planned - eaten) : null;
  const floorK = Math.max(K.floor[s.settings.profile.sex ?? 'm'], K.eaPerFfm * plan.ffm);
  let tone: Tone = 'info';
  let verdict = '';
  let why = '';

  if (!info.tracked) {
    return { date, today, eaten, burned: burn.total, full: burn.full, rest: burn.rest, steps: burn.steps ?? 0, exercise: burn.exercise, exCounted: burn.exCounted, stepsK, haveSteps: !burn.noSteps, est: burn.est, net, room: null, planned, tone: 'info', verdict: 'יום חופש מספירה', why: 'ביום כזה לא בודקים מאזן.' };
  }

  if (today) {
    if (eaten === 0) {
      verdict = 'עוד לא אכלת היום';
      why = plan.applied === 'cut' ? `לפי הצפי נשרפות היום כ-${fmtK(burn.full)} קל׳. כדי לרדת בקצב שתכננת אפשר לאכול עד כ-${fmtK(burn.full + planned)}.` : plan.applied === 'gain' ? `לפי הצפי נשרפות היום כ-${fmtK(burn.full)} קל׳. כדי לעלות בקצב שתכננת כדאי לאכול כ-${fmtK(burn.full + planned)}.` : `לפי הצפי נשרפות היום כ-${fmtK(burn.full)} קל׳. כדי לשמור על המשקל אוכלים בערך כמוהן.`;
    } else if (room !== null) {
      if (plan.applied === 'cut') {
        if (eaten < floorK * 0.85 && new Date().getHours() >= 20) { tone = 'warn'; verdict = 'אכלת מעט מאוד עד עכשיו'; why = `נשאר מקום ל-${fmtK(room)} קל׳. לא כדאי לרדת הרבה מתחת ל-${fmtK(floorK)} ביום, כי זה פוגע בשריר ובאנרגיה.`; }
        else if (room >= 0) { tone = 'good'; verdict = `נשאר מקום ל-${fmtK(room)} קל׳`; why = 'אם תישאר בתוך זה, תגיע לגירעון שתכננת: ירידה בשומן בלי לפגוע בשריר.'; }
        else if (room > -150) { tone = 'info'; verdict = `עברת ב-${fmtK(room)} קל׳ מהמתוכנן`; why = 'סטייה קטנה. לא נורא ליום אחד, ואפשר לאזן ביום שאחריו.'; }
        else { tone = 'warn'; verdict = `עברת ב-${fmtK(room)} קל׳ מהמתוכנן`; why = 'היום לא יהיה גירעון כמתוכנן. אפשר לצאת לצעידה או לאזן במהלך השבוע.'; }
      } else if (plan.applied === 'gain') {
        if (room > 300) { tone = 'info'; verdict = `חסרות עוד ${fmtK(room)} קל׳ לעודף שתכננת`; why = 'כדי לעלות במשקל צריך לאכול יותר ממה שנשרף. נסה להשלים עם ארוחה או שייק.'; }
        else if (room >= -200) { tone = 'good'; verdict = 'אתה קרוב לעודף שתכננת'; why = 'עודף קטן וקבוע הוא מה שבונה מסה בלי להעלות הרבה שומן.'; }
        else { tone = 'info'; verdict = `עברת ב-${fmtK(room)} קל׳ מהעודף שתכננת`; why = 'עודף גדול מדי הופך ליותר שומן ופחות שריר. לא קריטי ליום אחד.'; }
      } else {
        if (Math.abs(room) <= 250) { tone = 'good'; verdict = 'אתה בדיוק במאזן'; why = 'אתה אוכל בערך כמו שאתה שורף, והמשקל יישאר יציב.'; }
        else if (room > 0) { tone = 'info'; verdict = `נשאר מקום ל-${fmtK(room)} קל׳`; why = 'כדי לשמור על המשקל אפשר לאכול עוד קצת.'; }
        else { tone = 'info'; verdict = `עברת ב-${fmtK(room)} קל׳`; why = 'עודף קטן ליום אחד לא משנה את המשקל.'; }
      }
    }
  } else {
    const gap = Math.abs(net);
    const sign = net < 0 ? 'גירעון' : 'עודף';
    if (eaten === 0) { tone = 'info'; verdict = 'לא נרשם אוכל ביום הזה'; why = 'בלי תיעוד אי אפשר לדעת את המאזן.'; }
    else if (plan.applied === 'cut') {
      const want = -plan.delta;
      if (net > 0) { tone = 'warn'; verdict = `עודף של ${fmtK(gap)} קל׳`; why = 'אכלת יותר ממה ששרפת, ולכן לא ירדת בשומן ביום הזה.'; }
      else if (gap < want * 0.5) { tone = 'info'; verdict = `גירעון קטן: ${fmtK(gap)} קל׳`; why = `קטן ממה שתכננת (כ-${fmtK(want)}). הקצב יהיה איטי.`; }
      else if (gap <= want * 1.5 && eaten >= floorK * 0.85) { tone = 'good'; verdict = `גירעון של ${fmtK(gap)} קל׳`; why = 'בדיוק בטווח שמוריד שומן ושומר על שריר.'; }
      else { tone = 'warn'; verdict = `גירעון גדול: ${fmtK(gap)} קל׳`; why = 'גדול מהמתוכנן. גירעון כזה פוגע בשריר ובאנרגיה, אז כדאי לאכול קצת יותר.'; }
    } else if (plan.applied === 'gain') {
      const want = plan.delta;
      if (net < 0) { tone = 'warn'; verdict = `גירעון של ${fmtK(gap)} קל׳`; why = 'אכלת פחות ממה ששרפת, ולכן לא עלית במסה ביום הזה.'; }
      else if (gap < want * 0.4) { tone = 'info'; verdict = `עודף קטן: ${fmtK(gap)} קל׳`; why = 'פחות ממה שתכננת. העלייה תהיה איטית.'; }
      else if (gap <= want * 1.6) { tone = 'good'; verdict = `עודף של ${fmtK(gap)} קל׳`; why = 'בטווח שבונה מסה בלי הרבה שומן.'; }
      else { tone = 'info'; verdict = `עודף גדול: ${fmtK(gap)} קל׳`; why = 'יותר מהמתוכנן. חלק יהפוך לשומן.'; }
    } else {
      if (gap <= 250) { tone = 'good'; verdict = 'מאזן יציב'; why = `${sign} של ${fmtK(gap)} קל׳, קרוב מספיק לאפס.`; }
      else { tone = 'info'; verdict = `${sign} של ${fmtK(gap)} קל׳`; why = 'לשמירה על משקל כדאי להישאר קרוב לאפס לאורך השבוע.'; }
    }
  }
  return { date, today, eaten, burned: burn.total, full: burn.full, rest: burn.rest, steps: burn.steps ?? 0, exercise: burn.exercise, exCounted: burn.exCounted, stepsK, haveSteps: !burn.noSteps, est: burn.est, net, room, planned, tone, verdict, why };
}

/** 7 הימים האחרונים: נשרף מול נכנס, לגרף הקטן */
export function weekBalance(s: State, today: string): Array<{ d: string; eaten: number | null; burned: number | null }> {
  const out: Array<{ d: string; eaten: number | null; burned: number | null }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const info = dayInfo(s, d);
    const b = burnOf(s, d);
    out.push({ d, eaten: info.entries.length && info.tracked ? Math.round(info.eaten.k) : null, burned: b ? (d === today ? b.full : b.total) : null });
  }
  return out;
}

export { exerciseOf };
