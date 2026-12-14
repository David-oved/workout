import type { State } from './types';

/**
 * שריפה מפעילות ומאימונים. החישוב לפי ערכי MET (Compendium of Physical Activities):
 * קלוריות נטו = (MET - 1) × משקל × שעות. מורידים את ה-1 כי המנוחה כבר נספרת בנפרד, כדי לא לספור פעמיים.
 * כל מספר כאן הערכה, בטווח טעות של 15-25%.
 */
export interface ActivityKind { id: string; name: string; met: number; re: RegExp; hint?: string }

/** הרשימה המהירה, וגם זיהוי מתוך תיאור חופשי כשאין AI. הסדר חשוב: הספציפי קודם, והרחב (כוח) אחרון */
export const KINDS: ActivityKind[] = [
  { id: 'hiit', name: 'HIIT / אימון אינטרוולים', met: 8, re: /hiit|אינטרוול|טבטה|קרוספיט|crossfit|מעגלים/i },
  { id: 'run-fast', name: 'ריצה מהירה', met: 11, re: /ריצה מהירה|ספרינט|sprint/i },
  { id: 'run', name: 'ריצה', met: 9.5, re: /ריצה|רצתי|לרוץ|run|jog|ג׳וגינג|גוגינג/i, hint: 'קצב בינוני, בערך 9-10 קמ"ש' },
  { id: 'walk-fast', name: 'הליכה מהירה', met: 4.8, re: /הליכה מהירה|הליכה נמרצת|power walk/i },
  { id: 'walk', name: 'הליכה', met: 3.5, re: /הליכה|הלכתי|טיול|לטייל|walk|hike|טרק/i },
  { id: 'cycle', name: 'אופניים', met: 7.5, re: /אופניים|רכיבה|אופניי|cycl|bike|ספינינג|spinning/i },
  { id: 'swim', name: 'שחייה', met: 6.5, re: /שחייה|שחיתי|בריכה|swim/i },
  { id: 'soccer', name: 'כדורגל', met: 7.5, re: /כדורגל|כדורגלו|soccer|football/i },
  { id: 'basket', name: 'כדורסל', met: 7, re: /כדורסל|basket/i },
  { id: 'tennis', name: 'טניס / פאדל', met: 7, re: /טניס|פאדל|טניס שולחן|padel|tennis|מטקות/i },
  { id: 'martial', name: 'אומנויות לחימה', met: 8.5, re: /אגרוף|קיקבוקס|קראטה|ג׳ודו|ג'ודו|קרב מגע|ספארינג|mma|boxing|muay|ברזילאי/i },
  { id: 'climb', name: 'טיפוס', met: 7.5, re: /טיפוס|קיר טיפוס|climb|בולדר/i },
  { id: 'rope', name: 'קפיצה בחבל', met: 11, re: /חבל|rope/i },
  { id: 'calisthenics', name: 'אימון משקל גוף', met: 4.5, re: /משקל גוף|מתח|מקבילים|שכיבות|סטטי|calisthenics|פילאטיס|pilates/i },
  { id: 'dance', name: 'ריקוד / זומבה', met: 5.5, re: /ריקוד|זומבה|דאנס|רקדתי|dance|zumba/i },
  { id: 'yoga', name: 'יוגה / מתיחות', met: 2.5, re: /יוגה|מתיחות|yoga|stretch/i },
  { id: 'row', name: 'חתירה', met: 7, re: /חתירה|row/i },
  { id: 'gym', name: 'אימון כוח', met: 5, re: /משקולות|כוח|חדר כושר|כושר|חזה|(?:^|[^א-ת])[בלהוכמש]?גב(?![א-ת])|רגליים|כתפיים|יד קדמית|תרגילי כוח|וייט|gym|weights?/i, hint: 'חדר כושר או משקולות' },
  { id: 'other', name: 'פעילות אחרת', met: 5, re: /$^/ },
];
export const QUICK = ['gym', 'run', 'walk-fast', 'soccer', 'basket', 'cycle', 'swim', 'hiit', 'martial', 'yoga'].map((id) => KINDS.find((k) => k.id === id) as ActivityKind);

const weightOf = (s: State): number => [...s.weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.kg ?? s.settings.profile.weightKg;

export const kcalFor = (met: number, kg: number, min: number): number => Math.max(0, Math.round((met - 1) * kg * (min / 60)));

/** מזהה סוג פעילות ומשך מתוך תיאור חופשי ("שיחקתי כדורגל שעה וחצי"). null אם לא הבנו */
export function parseActivity(text: string): { kind: ActivityKind; min: number; named: boolean } | null {
  const t = text.trim();
  if (!t) return null;
  const kind = KINDS.find((k) => k.id !== 'other' && k.re.test(t));
  let min = 0;
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(שעות|שעה|דקות|דק׳|דק'|דק|min|hours?|hrs?|h)(?![a-zA-Zא-ת])/i);
  if (m) {
    const n = parseFloat(m[1].replace(',', '.'));
    min = /ש|h/i.test(m[2]) ? n * 60 : n;
  } else if (/שעה וחצי/.test(t)) min = 90;
  else if (/חצי שעה/.test(t)) min = 30;
  else if (/שעתיים/.test(t)) min = 120;
  else if (/שלושת רבעי שעה|שלושה רבעי שעה/.test(t)) min = 45;
  else if (/רבע שעה/.test(t)) min = 15;
  else if (/שעה/.test(t)) min = 60;
  else if (/(?:^|\s)45(?:\s|$)/.test(t)) min = 45;
  if (/שעה וחצי/.test(t)) min = 90;
  if (!kind) return null;
  return { kind, min: Math.round(min), named: true };
}

/** האם טקסט שנכתב במסך ההוספה הוא פעילות ולא אוכל (מילות פעילות מפורשות, ובלי מילות אכילה) */
const ACT_HINT = /(ג׳ודו|ג'ודו|קראטה|קיקבוקס|פילאטיס|רצתי|ריצה|שיחקתי|הלכתי|הליכה|רכבתי|אופניים|שחיתי|שחייה|התאמנתי|אימון|טיול|ספינינג|יוגה|קרוספיט|hiit|כדורגל|כדורסל|טניס|פאדל|אגרוף|טיפוס|זומבה|ריקוד|רקדתי|קפצתי|חתירה)/i;
const FOOD_HINT = /(אכלתי|שתיתי|אוכל|ארוחה|פיתה|לחם|אורז|עוף|ביצ|גבינה|שייק|חלבון|קפה|תה |סלט)/;
export const looksLikeActivity = (text: string): boolean => ACT_HINT.test(text) && !FOOD_HINT.test(text) && !!parseActivity(text);

export interface ExItem { id: string; name: string; min: number; kcal: number; est: boolean; src: 'activity' | 'workout'; ref: string }

/** כל מה שנשרף מפעילות באותו יום: פעילויות שהוספת, ואימונים מהתוכנית שסימנת כבוצעו (הערכה, או מה שעדכנת) */
export function exerciseOf(s: State, date: string): { k: number; items: ExItem[] } {
  const kg = weightOf(s);
  const items: ExItem[] = [];
  for (const a of s.activities ?? []) if (a.date === date) items.push({ id: 'a:' + a.id, name: a.name, min: a.min, kcal: a.kcal, est: a.est !== false, src: 'activity', ref: a.id });
  for (const w of s.workouts) {
    if (w.date !== date || w.status !== 'done') continue;
    const min = w.min ?? 60;
    items.push({ id: 'w:' + w.id, name: w.title, min, kcal: w.kcal ?? kcalFor(5, kg, min), est: w.kcal === undefined, src: 'workout', ref: w.id });
  }
  return { k: items.reduce((a, x) => a + x.kcal, 0), items };
}
