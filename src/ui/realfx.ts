import { store } from '../core/state';

/**
 * אש ומים מציאותיים. במקום ציור וקטורי, מייצרים בזמן ריצה (פעם אחת, ברקע, בחלקים קטנים)
 * תמונות מרנדור פרוצדורלי: להבה מרעש מתפתל עם פלטת חום אמיתית (אדום ← כתום ← צהוב ← לבן),
 * ומים עם עומק, קווי אור מתחת לפני השטח (קאוסטיקה), ברק על הגלים וקצף.
 * התמונות נטענות כמשתני CSS, ו-CSS מנגן אותן. עד שהן מוכנות (או אם הדפדפן לא תומך) נשארים הסקינים הוקטוריים.
 */
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1013904223);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const wrap = (i: number, p: number) => (p > 0 ? ((i % p) + p) % p : i);

/** רעש ערכים תלת-ממדי, מחזורי ב-x (px תאים) וב-y (py תאים) כשהם גדולים מאפס: מאפשר אריחים ולולאות חלקות */
function noise3(x: number, y: number, z: number, px = 0, py = 0): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const fx = x - x0, fy = y - y0, fz = z - z0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const xa = wrap(x0, px), xb = wrap(x0 + 1, px), ya = wrap(y0, py), yb = wrap(y0 + 1, py);
  const a = lerp(lerp(hash3(xa, ya, z0), hash3(xb, ya, z0), ux), lerp(hash3(xa, yb, z0), hash3(xb, yb, z0), ux), uy);
  const b = lerp(lerp(hash3(xa, ya, z0 + 1), hash3(xb, ya, z0 + 1), ux), lerp(hash3(xa, yb, z0 + 1), hash3(xb, yb, z0 + 1), ux), uy);
  return lerp(a, b, uz);
}

/** סינכרוני (ללא המתנה לפריים או לאירוע): מהיר ויציב גם כשהדף ברקע */
const toUrl = (cv: HTMLCanvasElement) => Promise.resolve(cv.toDataURL('image/png'));
/** מחזיר שליטה לדפדפן בלי השהיה (MessageChannel לא מוגבל בטאב רקע, בניגוד ל-setTimeout) */
const tick = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

/* ------------------------------------------------------------------ אש */
const FIRE_STOPS: Array<[number, number, number, number]> = [
  [0.00, 110, 8, 0], [0.22, 205, 40, 4], [0.42, 255, 100, 10], [0.62, 255, 168, 36], [0.82, 255, 224, 118], [1.00, 255, 249, 222],
];
function fireColor(h: number): [number, number, number] {
  const t = clamp(h);
  for (let i = 1; i < FIRE_STOPS.length; i++) {
    const a = FIRE_STOPS[i - 1], b = FIRE_STOPS[i];
    if (t <= b[0]) { const k = (t - a[0]) / (b[0] - a[0]); return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)]; }
  }
  return [255, 249, 222];
}

export const FIRE_FRAMES = 24;
async function makeFire(): Promise<string[]> {
  const W = 256, H = 64, N = FIRE_FRAMES;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2d');
  const img = g.createImageData(W, H);
  const d = img.data;
  const urls: string[] = [];
  for (let f = 0; f < N; f++) {
    const tau = f / N, c = Math.cos(tau * Math.PI * 2), s = Math.sin(tau * Math.PI * 2);
    for (let py = 0; py < H; py++) {
      const v = 1 - (py + 0.5) / H;
      for (let px = 0; px < W; px++) {
        const u = (px + 0.5) / W;
        // כל האוקטבות מתגלגלות כלפי מעלה במספר שלם של תאים, ולכן הלולאה חלקה
        const n1 = noise3(u * 9, v * 1.6 - tau * 2, c * 0.6, 9, 2);
        const n2 = noise3(u * 18, v * 3.2 - tau * 4, s * 0.5 + 9.1, 18, 4);
        const n3 = noise3(u * 36, v * 6.4 - tau * 8, c * 0.4 + 3.7, 36, 8);
        const turb = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
        // לשונות בגבהים שונים לאורך הרוחב, שמשתנות בזמן במעגל
        // כל טור הוא לשון נפרדת: גובה לפי רעש בתדר גבוה יותר, מוטה הצידה (התפתלות) ככל שעולים
        const wx = u + (n1 - 0.5) * 0.07 * v + (n2 - 0.5) * 0.02;
        const th = noise3(wx * 11, 7.3 + s * 0.9, c * 0.9, 11, 0);
        const hb = 0.16 + 0.8 * Math.pow(th, 1.15);
        const base = 1 - v / hb;
        const I = base + (turb - 0.5) * 1.05 * (0.1 + v * 0.9);
        const a = sstep(0.04, 0.26, I);
        const [r, gg, b] = fireColor(I * 1.02);
        const o = (py * W + px) * 4;
        d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = Math.round(a * 250);
      }
    }
    g.putImageData(img, 0, 0);
    urls.push(await toUrl(cv));
    await tick();
  }
  return urls;
}

/* ------------------------------------------------------------------ מים */
interface WaterOpts {
  W: number; H: number; surf: number; waves: Array<[number, number, number]>; shallow: [number, number, number]; deep: [number, number, number];
  aShallow: number; aDeep: number; caustic: number; foam: number; seed: number;
}
function renderWater(o: WaterOpts): HTMLCanvasElement {
  const { W, H } = o;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2d');
  const img = g.createImageData(W, H);
  const d = img.data;
  const surfY = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = x / W;
    let y = o.surf;
    for (const [k, amp, ph] of o.waves) y += amp * Math.sin(Math.PI * 2 * (k * u) + ph);
    y += (noise3(u * 18, 0, o.seed, 18, 0) - 0.5) * 2.2; // אדוות קטנות
    surfY[x] = y;
  }
  for (let x = 0; x < W; x++) {
    const u = x / W;
    const ys = surfY[x];
    const slope = surfY[(x + 2) % W] - surfY[(x + W - 2) % W]; // שיפוע מקומי (מחזורי)
    for (let y = 0; y < H; y++) {
      const dep = y - ys;
      if (dep < -1.4) continue;
      const edge = sstep(-1.4, 0.7, dep);
      const t = clamp(dep / Math.max(1, H - ys));
      let r = lerp(o.shallow[0], o.deep[0], Math.pow(t, 0.7));
      let gg = lerp(o.shallow[1], o.deep[1], Math.pow(t, 0.7));
      let b = lerp(o.shallow[2], o.deep[2], Math.pow(t, 0.7));
      let a = lerp(o.aShallow, o.aDeep, t);
      // קאוסטיקה: רשת קווי אור, חזקה ליד פני השטח ודועכת בעומק
      const n = noise3(u * 9 + dep * 0.012, dep * 0.07, o.seed + 3, 9, 0);
      const n2 = noise3(u * 14 - dep * 0.01, dep * 0.11, o.seed + 8, 14, 0);
      const ridge = Math.pow(1 - Math.abs(2 * n - 1), 6) * 0.7 + Math.pow(1 - Math.abs(2 * n2 - 1), 8) * 0.5;
      const cs = ridge * o.caustic * Math.pow(1 - t, 1.3);
      r += 190 * cs; gg += 200 * cs; b += 180 * cs; a += 0.25 * cs;
      // ברק על פני הגל: חזק יותר היכן שהשיפוע פונה אל האור
      if (dep < 2.8) {
        const lit = clamp(0.55 + (-slope) * 0.12);
        const k = (1 - dep / 2.8) * (0.4 + 0.6 * lit);
        r = lerp(r, 255, k * 0.85); gg = lerp(gg, 255, k * 0.9); b = lerp(b, 255, k * 0.95); a = Math.max(a, 0.35 + 0.55 * k);
      }
      // קצף: כתמים לבנים ליד הפסגה
      if (dep < 9) {
        const fn = noise3(u * 46, dep * 0.4, o.seed + 21, 46, 0);
        const fk = sstep(0.64, 0.86, fn) * (1 - dep / 9) * o.foam * (0.45 + 0.55 * clamp(0.5 + slope * 0.1));
        r = lerp(r, 255, fk); gg = lerp(gg, 255, fk); b = lerp(b, 255, fk); a = Math.max(a, fk * 0.9);
      }
      const p = (y * W + x) * 4;
      d[p] = clamp(r, 0, 255); d[p + 1] = clamp(gg, 0, 255); d[p + 2] = clamp(b, 0, 255);
      d[p + 3] = Math.round(clamp(a * edge) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return cv;
}

async function makeWater(): Promise<{ front: string; back: string }> {
  const front = renderWater({
    W: 256, H: 46, surf: 15, waves: [[2, 3.4, 0.4], [5, 1.7, 2.1], [9, 0.8, 4.2]],
    shallow: [150, 232, 250], deep: [12, 92, 182], aShallow: 0.5, aDeep: 0.82, caustic: 0.7, foam: 0.85, seed: 3,
  });
  const fu = await toUrl(front);
  await tick();
  const back = renderWater({
    W: 384, H: 46, surf: 11, waves: [[1, 3.0, 1.3], [3, 2.0, 0.2], [6, 0.9, 3.3]],
    shallow: [170, 240, 255], deep: [20, 120, 205], aShallow: 0.28, aDeep: 0.5, caustic: 0.45, foam: 0.5, seed: 11,
  });
  const bu = await toUrl(back);
  return { front: fu, back: bu };
}

/* ------------------------------------------------------------------ ניהול */
const done = new Set<string>();
const busy = new Set<string>();
const preload = (urls: string[]) => Promise.race([
  Promise.all(urls.map((u) => { const i = new Image(); i.src = u; return i.decode().catch(() => undefined); })),
  new Promise<void>((r) => setTimeout(r, 2500)),
]);

/** מייצר (פעם אחת) את התמונות של הסקין הנוכחי, ורק אז מפעיל אותן. כל כשל משאיר את הסקין הוקטורי */
export async function ensureReal(skin: string) {
  const show = store.get().settings.show;
  if (show.wow === false || show.skin === false) return;
  if (done.has(skin)) { document.body.classList.add('rz-' + skin); return; }
  if (busy.has(skin) || (skin !== 'dusk' && skin !== 'ocean')) return;
  busy.add(skin);
  try {
    const st = document.body.style;
    if (skin === 'dusk') {
      const urls = await makeFire();
      await preload(urls);
      urls.forEach((u, i) => st.setProperty(`--rz-f${i}`, `url("${u}")`));
    } else {
      const w = await makeWater();
      await preload([w.front, w.back]);
      st.setProperty('--rz-w1', `url("${w.front}")`);
      st.setProperty('--rz-w2', `url("${w.back}")`);
    }
    done.add(skin);
    document.body.classList.add('rz-' + skin);
  } catch { /* נשארים עם הסקין הוקטורי */ } finally { busy.delete(skin); }
}
