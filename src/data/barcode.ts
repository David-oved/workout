import { store } from '../core/state';
import type { CustomFood } from '../core/types';
import { fetchOff, type ScanProduct } from './offPure';

/**
 * חיפוש מוצר לפי ברקוד: קודם מה ששמרת בעבר (מיידי, גם בלי רשת), ואז Open Food Facts (חינמי, בלי מפתח).
 * ערכים חסרים לא מומצאים: מוצר בלי ערכים תזונתיים חוזר כ"נמצא בלי ערכים", והמשתמש משלים אותם בעצמו.
 * הפענוח עצמו נמצא ב-offPure.ts (משותף גם לשרת).
 */
export { validCode, gtinOk, parseQuantity, parseOff, type ScanProduct } from './offPure';
export type LookupResult =
  | { kind: 'local'; food: CustomFood }
  | { kind: 'off'; product: ScanProduct }
  | { kind: 'none'; reason: 'notfound' | 'offline' | 'error'; code: string };

const cache = new Map<string, LookupResult>();

export async function lookupBarcode(code: string): Promise<LookupResult> {
  const local = store.get().customFoods.find((x) => x.barcode === code);
  if (local) return { kind: 'local', food: local };
  const hit = cache.get(code);
  if (hit) return hit;
  const r = await fetchOff(code);
  if (r.kind === 'off') cache.set(code, r);
  return r;
}
