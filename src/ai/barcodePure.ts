import type { AiItem } from './pure';
import { gtinOk } from '../data/offPure';

/**
 * ברקוד שה-AI קרא (או שהאפליקציה פענחה) מתמונה: הערכים מהמאגר תמיד גוברים על הערכה של ה-AI.
 * הלוגיקה טהורה ומקבלת פונקציית חיפוש, כך שהאפליקציה (מוצרים שלך, ואז Open Food Facts) והשרת (Open Food Facts) משתמשים באותו קוד.
 */
export interface BcFound { name: string; per100: { k: number; p: number; c: number; f: number }; mine?: boolean }
/** null = לא נמצא (או בלי ערכים), 'offline' = לא הצלחנו לבדוק */
export type BcLookup = (code: string) => Promise<BcFound | null | 'offline'>;

export async function applyBarcodeDb(items: AiItem[], lookup: BcLookup): Promise<{ items: AiItem[]; doubts: string[] }> {
  const doubts: string[] = [];
  const out: AiItem[] = [];
  for (const it of items) {
    const code = (it.barcode ?? '').replace(/\D/g, '');
    if (!code || it.db) { out.push(it); continue; }
    if (!gtinOk(code)) {
      doubts.push(`לא הצלחתי לקרוא את הברקוד של ״${it.name}״ בוודאות, אז הערכים הם הערכה`);
      out.push({ ...it, barcode: undefined });
      continue;
    }
    const r = await lookup(code);
    if (r === 'offline') { out.push({ ...it, barcode: code }); continue; }
    if (!r) {
      doubts.push(`הברקוד של ״${it.name}״ לא נמצא במאגר, אז הערכים מהאריזה או הערכה`);
      out.push({ ...it, barcode: code });
      continue;
    }
    out.push({
      ...it,
      barcode: code,
      db: true,
      name: r.mine ? r.name : it.name || r.name,
      kcal100: r.per100.k, p100: r.per100.p, c100: r.per100.c, f100: r.per100.f,
      source: 'known',
      confidence: 'high',
      note: r.mine ? 'לפי המוצר ששמרת (ברקוד)' : 'ערכים מהמאגר לפי הברקוד',
    });
  }
  return { items: out, doubts };
}
