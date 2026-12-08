import type { Goal, Macros, Profile, TargetKey } from './types';

export type { Goal };
export const GOAL_LABEL: Record<Goal, string> = { gain: 'עלייה במסה', cut: 'חיטוב', maintain: 'שמירה' };

/** המטרה: מה שבחרת, ואם לא בחרת אז לפי הפער בין המשקל הנוכחי ליעד */
export const goalOf = (p: Profile): Goal => p.goal ?? (p.goalKg < p.weightKg - 0.4 ? 'cut' : p.goalKg > p.weightKg + 0.4 ? 'gain' : 'maintain');

/**
 * מנוע היעדים. הקבועים כאן במקום אחד, עם המקור בהערה. מבוסס על סקירת ספרות (3/12/2026):
 * Helms 2014 (J Int Soc Sports Nutr), Garthe 2011, ISSN 2017, Roberts 2020, Murphy & Koehler 2022,
 * Hector & Phillips 2018, Longland 2016, MATADOR (Byrne 2018), וההנחיות הקליניות לתפריט דל קלוריות.
 * הערכה בלבד, ולא תחליף לרופא או לתזונאי. אין מחקרים על חיטוב מתחת לגיל 18, ולכן שם אין גירעון בכלל.
 */
export const K = {
  /** מכפיל פעילות ברירת מחדל לפי מטרה (אפשר לבחור 1.4 / 1.55 / 1.7) */
  activity: { gain: 1.6, maintain: 1.55, cut: 1.55 } as Record<Goal, number>,
  /** עלייה: עודף קלורי יומי לפי הקצב */
  surplus: { slow: 300, mid: 500, fast: 750 } as Record<Profile['pace'], number>,
  /** חיטוב: אחוז מהמשקל לירידה בשבוע לפי הקצב שבחרת (טווח מומלץ לשימור שריר: 0.5-1%) */
  cutPct: { slow: 0.5, mid: 0.7, fast: 1.0 } as Record<Profile['pace'], number>,
  /** תקרת הקצב לפי רמת שומן: רזים לאט יותר (Garthe 2011: 0.7% בשבוע שימר שריר טוב יותר מ-1.4%) */
  capPct: { lean: 0.5, mid: 0.75, high: 1.0 },
  /** תקרת גירעון: הקטן מביניהם. 500 לרזים (Murphy & Koehler 2022), 750 ו-25% מהתחזוקה לשאר */
  maxDeficit: { lean: 500, other: 750 },
  maxDeficitPct: 0.25,
  /** רצפת קלוריות: הגבוה מבין המוחלט ל-30 קל׳ לכל ק״ג מסה רזה (זמינות אנרגיה; RED-S) */
  floor: { m: 1500, f: 1200 },
  eaPerFfm: 30,
  /** סף שומן (%) לרזה, בינוני, ושמן, לפי מין */
  leanMax: { m: 15, f: 22 },
  highMin: { m: 25, f: 32 },
  /** חלבון: עלייה/שמירה (ג׳ לק״ג משקל), ובחיטוב לפי מסה רזה: שמן 2.0 לפי משקל היעד, בינוני 2.3 לפי מסה רזה, רזה 2.7 */
  protein: { gain: 2.0, maintain: 1.8 },
  proteinCut: { high: 2.0, mid: 2.3, lean: 2.7 },
  proteinMinPerKg: 1.6,
  proteinMaxPerKg: 2.7,
  proteinMaxPerFfm: 3.1,
  /** שומן: ג׳ לק״ג (עלייה/שמירה), ובחיטוב לפחות 0.6 ג׳ לק״ג ו-20% מהקלוריות (נשים 25%), עד 30% */
  fatPerKg: { gain: 1.1, maintain: 1.0 },
  fatCut: { perKg: 0.6, pct: 0.2, pctF: 0.25, maxPct: 0.3 },
  /** סיבים: 14 גרם לכל 1000 קלוריות */
  fiberPer1000: 14,
  /** כמה קלוריות עוד/פחות ביום אימון לעומת יום מנוחה (סביב הממוצע) */
  trainSwing: 100,
  minorAge: 18,
  /** BMI מתחת לזה: אין חיטוב */
  minBmi: 18.5,
  kcalPerKg: 7700,
  /** אחרי כמה שבועות כדאי הפסקה בתחזוקה */
  breakEveryWeeks: 10,
};

export type FatTier = 'lean' | 'mid' | 'high';

export interface Plan {
  goal: Goal;
  /** המטרה שנקבעה בפועל (יכולה להיות שונה ממה שביקשת, אם חיטוב לא בטוח) */
  applied: Goal;
  bmr: number;
  maintain: number;
  /** שינוי יומי בקלוריות לעומת התחזוקה (שלילי בחיטוב) */
  delta: number;
  weeklyKg: number;
  weeks: number | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber: number;
  bmi: number;
  goalBmi: number;
  bodyFat: number;
  /** האם אחוז השומן הוערך (ולא הוזן) */
  bfEstimated: boolean;
  tier: FatTier;
  ffm: number;
  notes: Array<{ kind: 'warn' | 'info'; text: string }>;
}

const round50 = (n: number) => Math.round(n / 50) * 50;

/** הערכת אחוז שומן לפי BMI וגיל (Deurenberg 1991): גסה, ולכן מסומנת כהערכה */
export const estimateBodyFat = (bmi: number, age: number, sex: 'm' | 'f') => Math.min(45, Math.max(6, 1.2 * bmi + 0.23 * age - 10.8 * (sex === 'm' ? 1 : 0) - 5.4));

export function planOf(p: Profile): Plan {
  const sex = p.sex ?? 'm';
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (sex === 'f' ? -161 : 5);
  const h = p.heightCm / 100;
  const bmi = p.weightKg / (h * h);
  const goalBmi = p.goalKg / (h * h);
  const goal = goalOf(p);
  const bfEstimated = !(p.bodyFat && p.bodyFat >= 4 && p.bodyFat <= 60);
  const bodyFat = bfEstimated ? estimateBodyFat(bmi, p.age, sex) : (p.bodyFat as number);
  const ffm = p.weightKg * (1 - bodyFat / 100);
  const tier: FatTier = bodyFat < K.leanMax[sex] ? 'lean' : bodyFat > K.highMin[sex] ? 'high' : 'mid';
  const notes: Plan['notes'] = [];
  let applied: Goal = goal;

  if (goal === 'cut') {
    if (p.age < K.minorAge) {
      applied = 'maintain';
      notes.push({ kind: 'warn', text: 'מתחת לגיל 18 לא עושים גירעון קלורי בלי ליווי של רופא או תזונאי, כי הגוף עדיין גדל ואין מחקרים על חיטוב בגילאים האלה. קבענו יעד שמירה עם חלבון גבוה. אפשר להתייעץ ולשנות.' });
    } else if (p.care) {
      applied = 'maintain';
      notes.push({ kind: 'warn', text: 'ציינת מצב שמחייב ליווי רפואי (הריון, הנקה, הפרעת אכילה או מחלה). בנסיבות כאלה לא מציעים גירעון קלורי, וקבענו יעד שמירה. כדאי להתייעץ עם רופא או תזונאי.' });
    } else if (bmi < K.minBmi + 0.5) {
      applied = 'maintain';
      notes.push({ kind: 'warn', text: 'לפי הגובה והמשקל שהזנת אין מקום לירידה במשקל. קבענו יעד שמירה. אם זה לא נכון, בדוק את הנתונים.' });
    } else if (goalBmi < K.minBmi) {
      notes.push({ kind: 'warn', text: 'משקל היעד נמוך מדי לגובה שלך (מתחת לטווח הבריא). כדאי לבחור יעד גבוה יותר או להתייעץ עם תזונאי.' });
    }
    if (applied === 'cut' && !bfEstimated && bodyFat < (sex === 'm' ? 8 : 15)) {
      notes.push({ kind: 'warn', text: 'אחוז השומן שהזנת נמוך מאוד. חיטוב נוסף בטווח הזה דורש ליווי מקצועי. הקצב הוגבל לעדין.' });
    }
  }

  const maintain = bmr * (p.act && p.act >= 1.2 && p.act <= 2 ? p.act : K.activity[applied]) * (p.calib?.f ?? 1);
  let delta = 0;
  if (applied === 'gain') delta = K.surplus[p.pace];
  if (applied === 'cut') {
    const pct = Math.min(K.cutPct[p.pace], K.capPct[tier]);
    const weekly = (p.weightKg * pct) / 100;
    const cap = Math.min(maintain * K.maxDeficitPct, tier === 'lean' ? K.maxDeficit.lean : K.maxDeficit.other);
    delta = -Math.min((weekly * K.kcalPerKg) / 7, cap);
  }
  let kcal = maintain + delta;
  if (applied === 'cut') {
    const floor = Math.max(K.floor[sex], K.eaPerFfm * ffm);
    if (kcal < floor) {
      kcal = Math.min(maintain, floor);
      delta = kcal - maintain;
      notes.push({ kind: 'info', text: 'היעד הוגבל לרצפת קלוריות בטוחה (לא פחות מ-' + Math.round(floor) + '), ולכן הקצב איטי יותר מהמבוקש.' });
    }
  }
  const weeklyKg = (delta * 7) / K.kcalPerKg;
  const gap = Math.abs(p.weightKg - p.goalKg);
  const weeks = applied !== 'maintain' && Math.abs(weeklyKg) > 0.01 && gap > 0.3 ? Math.round(gap / Math.abs(weeklyKg)) : null;

  let protein: number;
  if (applied === 'cut') {
    const target = tier === 'high' ? K.proteinCut.high * Math.min(p.goalKg, p.weightKg) : (tier === 'mid' ? K.proteinCut.mid : K.proteinCut.lean) * ffm;
    protein = Math.round(Math.min(Math.max(target, K.proteinMinPerKg * p.weightKg), K.proteinMaxPerKg * p.weightKg, K.proteinMaxPerFfm * ffm));
  } else protein = Math.round(p.weightKg * K.protein[applied]);

  let fat: number;
  if (applied === 'cut') {
    const pct = sex === 'f' ? K.fatCut.pctF : K.fatCut.pct;
    fat = Math.round(Math.min(Math.max(p.weightKg * K.fatCut.perKg, (kcal * pct) / 9), (kcal * K.fatCut.maxPct) / 9));
  } else fat = Math.round(Math.max(p.weightKg * K.fatPerKg[applied], (kcal * 0.2) / 9));
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fiber = Math.round((kcal / 1000) * K.fiberPer1000);

  if (applied === 'cut' && weeks && weeks > K.breakEveryWeeks) notes.push({ kind: 'info', text: `אם החיטוב ארוך מ-${K.breakEveryWeeks} שבועות, כדאי שבוע או שבועיים בקלוריות תחזוקה בין השלבים. זה עוזר להתמיד ולהקל על הגוף.` });
  return { goal, applied, bmr, maintain, delta, weeklyKg, weeks, kcal: round50(kcal), protein, fat, carbs, fiber, bmi, goalBmi, bodyFat, bfEstimated, tier, ffm, notes };
}

/** יעדים לארבעת סוגי הימים: ממוצע התוכנית, עם הטיה קלה לפחמימה ביום אימון */
export function targetsOf(p: Profile): Record<TargetKey, Macros> {
  const pl = planOf(p);
  const mk = (k: number): Macros => {
    const kk = round50(k);
    return { k: kk, p: pl.protein, c: Math.max(0, Math.round((kk - pl.protein * 4 - pl.fat * 9) / 4)), f: pl.fat };
  };
  const rest = mk(pl.kcal - K.trainSwing);
  const train = mk(pl.kcal + K.trainSwing);
  return { 'dorm-rest': rest, 'dorm-train': train, 'home-rest': { ...rest }, 'home-train': { ...train } };
}
