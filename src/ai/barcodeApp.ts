import { lookupBarcode, type LookupResult } from '../data/barcode';
import { decodeBarcodes } from '../data/detector';
import { gtinOk } from '../data/offPure';
import { applyBarcodeDb, type BcFound, type BcLookup } from './barcodePure';
import type { AiItem } from './pure';

/**
 * ברקוד בתמונה שנשלחת ל-AI (מקיצור או מהצ'אט):
 * 1. האפליקציה מפענחת את הברקוד בעצמה (ZXing), ובודקת קודם במוצרים ששמרת ואז ב-Open Food Facts.
 * 2. התוצאה נשלחת ל-AI כבלוק [BARCODE DETECTED] ("השתמש בערכים האלה בדיוק").
 * 3. אחרי שה-AI עונה, כל פריט עם ברקוד מקבל את ערכי המאגר, גם אם ה-AI פספס (המאגר תמיד גובר על הערכה).
 */
interface Info extends BcFound { brand?: string; servingG?: number; packG?: number; src: string }

function infoOf(r: LookupResult): Info | null | 'offline' {
  if (r.kind === 'local') {
    const f = r.food;
    if (f.unit === 'g') return { name: f.name, per100: f.per, mine: true, src: 'his own saved product' };
    const g = f.portions?.[0]?.g;
    if (!g || g <= 0) return null;
    const x = 100 / g;
    return { name: f.name, per100: { k: Math.round(f.per.k * x), p: Math.round(f.per.p * x * 10) / 10, c: Math.round(f.per.c * x * 10) / 10, f: Math.round(f.per.f * x * 10) / 10 }, mine: true, servingG: g, src: 'his own saved product' };
  }
  if (r.kind === 'off') {
    const p = r.product;
    return p.complete ? { name: p.name, brand: p.brand, per100: p.per, servingG: p.servingG, packG: p.packG, src: 'Open Food Facts' } : null;
  }
  return r.reason === 'notfound' ? null : 'offline';
}

export const appLookup: BcLookup = async (code) => {
  const i = infoOf(await lookupBarcode(code));
  return i === null || i === 'offline' ? i : { name: i.name, per100: i.per100, mine: i.mine };
};

/** מחליף בפריטים את הערכים לפי המאגר (אם יש ברקוד), ומחזיר גם ספקות שעלו מזה */
export async function enrichItems<T extends AiItem>(items: T[]): Promise<{ items: T[]; doubts: string[] }> {
  if (!items.some((i) => i.barcode && !i.db)) return { items, doubts: [] };
  try { return (await applyBarcodeDb(items, appLookup)) as { items: T[]; doubts: string[] }; } catch { return { items, doubts: [] }; }
}

const withTimeout = <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

/** מפענח ברקוד מהתמונות ומחזיר בלוק להוספה להודעה ל-AI (ריק אם אין ברקוד) */
export async function barcodeBlock(images: { data: string; mime: string }[]): Promise<string> {
  const codes: string[] = [];
  for (const im of images.filter((x) => x.mime.startsWith('image/')).slice(0, 3)) {
    try {
      for (const c of await withTimeout(decodeBarcodes(im.data, im.mime, gtinOk), 6000, [] as string[])) if (!codes.includes(c)) codes.push(c);
    } catch { /* בלי פענוח ממשיכים כרגיל */ }
    if (codes.length >= 2) break;
  }
  if (!codes.length) return '';
  const lines: string[] = [];
  for (const code of codes.slice(0, 2)) {
    const i = await withTimeout(lookupBarcode(code).then(infoOf), 10_000, 'offline' as const);
    if (i === 'offline') lines.push(`- code ${code}: could not check the databases right now (no connection). Read the label from the photo if visible, otherwise estimate and add a doubt.`);
    else if (!i) lines.push(`- code ${code}: NOT found in his saved products or in Open Food Facts (or found without nutrition values).`);
    else {
      const per = i.per100;
      lines.push(`- code ${code}: found in ${i.src}: "${i.name}"${i.brand ? ` (${i.brand})` : ''}. Values per 100 g: ${per.k} kcal, protein ${per.p} g, carbs ${per.c} g, fat ${per.f} g.${i.servingG ? ` One serving is ${i.servingG} g.` : ''}${i.packG ? ` The pack is ${i.packG} g.` : ''}`);
    }
  }
  return `[BARCODE DETECTED]\nThe app decoded these barcode(s) from the photo and checked the databases:\n${lines.join('\n')}\nUse the database values exactly for that product (source "known") and copy the code into the item's "barcode". The database always wins over your own estimate.`;
}
