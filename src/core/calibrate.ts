import type { State } from './types';
import { dayInfo } from './calc';
import { planOf, K } from './goal';
import { addDays } from './dates';

/**
 * כיול אוטומטי של התחזוקה. הנוסחה (Mifflin-St Jeor × פעילות) היא הערכה לאדם ממוצע,
 * אבל כל גוף שונה. אם עבר מספיק זמן עם תיעוד אוכל ושקילות, אפשר לחשב את התחזוקה בפועל:
 *   תחזוקה = ממוצע מה שאכלת − (שינוי המשקל ביום × 7,700 קל׳ לק״ג)
 * ואז להזיז את כל החישובים (יעדים ושריפה) במקדם אחד. מגבילים את השינוי ודורשים נתונים אמינים,
 * כי תיעוד חסר גורם להערכה נמוכה מדי ולא כדאי לפעול לפיה.
 */
export const CAL = {
  window: 21,
  minLoggedDays: 12,
  minWeighIns: 4,
  minSpanDays: 10,
  /** סטיית התקן מקסימלית מותרת של ההערכה (קל׳) */
  maxUncertainty: 300,
  /** מתחת להפרש הזה לא מציעים כיול */
  minShift: 100,
  /** הורדת תחזוקה זהירה יותר מהעלאה: תיעוד חסר נראה כמו תחזוקה נמוכה, ולכן יורדים בשלבים */
  fMinFew: 0.93,
  fMinMany: 0.88,
  fMax: 1.25,
};

export interface CalibResult {
  ok: boolean;
  /** אם לא ok: למה, בעברית, בשביל להציג למשתמש */
  reason?: string;
  loggedDays: number;
  weighIns: number;
  avgEaten: number;
  /** שינוי משקל בשבוע (ק״ג) לפי קו מגמה */
  kgWeek: number;
  /** תחזוקה לפי הנוסחה (בלי כיול), ותחזוקה מחושבת מהנתונים */
  formula: number;
  est: number;
  /** כמה מוזיז מה שהאפליקציה מחשבת כרגע */
  shift: number;
  f: number;
  /** טווח אי-ודאות (קל׳) */
  err: number;
  /** ההערכה הייתה רחוקה יותר ממה שמותר בפעם אחת, ולכן הכיול מוגבל */
  clamped: boolean;
}

const DAY = 86400_000;
const idx = (d: string, from: string) => Math.round((Date.parse(d) - Date.parse(from)) / DAY);

export function calibrationOf(s: State, today: string): CalibResult {
  const from = addDays(today, -CAL.window);
  const profile = s.settings.profile;
  const raw = planOf({ ...profile, calib: undefined });
  const formula = Math.round(raw.maintain);
  const base: CalibResult = { ok: false, loggedDays: 0, weighIns: 0, avgEaten: 0, kgWeek: 0, formula, est: formula, shift: 0, f: 1, err: 0, clamped: false };

  const eaten: number[] = [];
  for (let i = 1; i <= CAL.window; i++) {
    const info = dayInfo(s, addDays(today, -i));
    if (info.tracked && info.entries.length > 0 && info.eaten.k >= 600) eaten.push(info.eaten.k);
  }
  base.loggedDays = eaten.length;
  base.avgEaten = eaten.length ? Math.round(eaten.reduce((a, b) => a + b, 0) / eaten.length) : 0;

  const w = s.weights.filter((x) => x.date >= from && x.date < today).sort((a, b) => a.date.localeCompare(b.date));
  base.weighIns = w.length;
  if (eaten.length < CAL.minLoggedDays) return { ...base, reason: `צריך לפחות ${CAL.minLoggedDays} ימים מתועדים ב-${CAL.window} הימים האחרונים. יש ${eaten.length}. ממשיכים לתעד.` };
  if (w.length < CAL.minWeighIns) return { ...base, reason: `צריך לפחות ${CAL.minWeighIns} שקילות באותה תקופה. יש ${w.length}. שקילה פעם בכמה ימים מספיקה.` };
  const span = idx(w[w.length - 1].date, w[0].date);
  if (span < CAL.minSpanDays) return { ...base, reason: `השקילות צריכות להתפרס על לפחות ${CAL.minSpanDays} ימים. כרגע ${span}.` };

  // קו מגמה (ריבועים פחותים) לשינוי משקל ביום, עם סטיית תקן לשיפוע
  const xs = w.map((p) => idx(p.date, from));
  const ys = w.map((p) => p.kg);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
  const resid = ys.reduce((a, y, i) => a + (y - (my + slope * (xs[i] - mx))) ** 2, 0);
  const se = n > 2 ? Math.sqrt(resid / (n - 2) / sxx) : 1;
  const unc = Math.round(se * K.kcalPerKg);
  const est = Math.round(base.avgEaten - slope * K.kcalPerKg);
  const fMin = base.loggedDays >= 16 ? CAL.fMinMany : CAL.fMinFew;
  const ratio = est / formula;
  const f = Math.min(CAL.fMax, Math.max(fMin, ratio));
  const out: CalibResult = { ...base, kgWeek: slope * 7, est, f, shift: Math.round(formula * f - formula), err: unc, clamped: f !== ratio };
  if (unc > CAL.maxUncertainty) return { ...out, reason: `המשקל קופץ יותר מדי בין השקילות, ולכן ההערכה לא יציבה (טעות של כ-${unc} קל׳). עוד כמה שקילות באותו תנאי (בוקר, אחרי שירותים) יעזרו.` };
  if (est < 1200 || est > 5500) return { ...out, reason: 'התוצאה לא סבירה, כנראה שחסר תיעוד או שהמשקל השתנה מסיבות אחרות (נוזלים, מחזור, מחלה). לא מציעים כיול.' };
  return { ...out, ok: true };
}

const DISMISS_KEY = 'wo:calib-dismiss';
const DISMISS_MS = 14 * DAY;
export const calibDismissed = (): boolean => { try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < DISMISS_MS; } catch { return false; } };
export const dismissCalib = () => { try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ } };

/** האם יש מה להציע: כיול אמין שמשנה לפחות 100 קל׳ ביחס למה שמוחל עכשיו */
export function calibSuggestion(s: State, today: string): CalibResult | null {
  const r = calibrationOf(s, today);
  if (!r.ok) return null;
  const cur = s.settings.profile.calib?.f ?? 1;
  const shift = Math.round(r.formula * r.f - r.formula * cur);
  return Math.abs(shift) >= CAL.minShift ? r : null;
}
