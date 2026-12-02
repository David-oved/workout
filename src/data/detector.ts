import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/**
 * קורא ברקוד: של הדפדפן אם קיים, ואחרת ZXing ב-WebAssembly (iOS), שנטען מקומית ורק בפעם הראשונה.
 * משמש גם את סורק המצלמה וגם את הפענוח של תמונות שנשלחות ל-AI.
 */
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
export type Detector = { detect: (src: any) => Promise<{ rawValue: string }[]> };
let detectorP: Promise<Detector> | null = null;

export function getDetector(): Promise<Detector> {
  detectorP ??= (async () => {
    const W = window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } };
    if (W.BarcodeDetector) {
      try {
        const sup = (await W.BarcodeDetector.getSupportedFormats?.()) ?? [];
        if (FORMATS.some((f) => sup.includes(f))) return new W.BarcodeDetector({ formats: FORMATS });
      } catch { /* ממשיכים לגיבוי */ }
    }
    const m = await import('barcode-detector/ponyfill');
    m.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });
    return new m.BarcodeDetector({ formats: FORMATS as never }) as unknown as Detector;
  })();
  detectorP.catch(() => { detectorP = null; });
  return detectorP;
}

/** מפענח ברקודים מתמונה (base64). מנסה את התמונה כמו שהיא, ואז מוגדלת במרכזה. מחזיר רק קודים שספרת הביקורת שלהם נכונה */
export async function decodeBarcodes(data: string, mime: string, gtinOk: (c: string) => boolean): Promise<string[]> {
  const det = await getDetector();
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([bytes], { type: mime }));
  const found = new Set<string>();
  const run = async (src: ImageBitmap | HTMLCanvasElement) => {
    try { for (const r of await det.detect(src)) if (gtinOk(r.rawValue)) found.add(r.rawValue); } catch { /* ממשיכים */ }
  };
  try {
    await run(bmp);
    if (!found.size) {
      // ברקוד קטן בתמונה: חותכים לרצועה האמצעית ומגדילים
      const w = bmp.width, h = bmp.height;
      const c = document.createElement('canvas');
      const cw = Math.round(w * 0.9), ch = Math.round(h * 0.5);
      const scale = Math.min(2, 2000 / Math.max(cw, ch));
      c.width = Math.round(cw * scale); c.height = Math.round(ch * scale);
      const ctx = c.getContext('2d');
      if (ctx) { ctx.drawImage(bmp, Math.round(w * 0.05), Math.round(h * 0.25), cw, ch, 0, 0, c.width, c.height); await run(c); }
    }
  } finally { bmp.close?.(); }
  return [...found];
}
