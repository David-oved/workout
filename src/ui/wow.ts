import { store } from '../core/state';

/**
 * אפקטי "וואו": רקע חי (זוהרות שנעות ואבקת אור צפה שמגיבה לאצבע) ומעגל מים בכל לחיצה.
 * הכל בצבעי הערכה שנבחרה. כבוי בהגדרות (show.wow), ואוטומטית כשהמכשיר ביקש פחות תנועה.
 * שאר האפקטים (הילה לטבעת, ברק על כרטיסים, כותרות) הם CSS בלבד תחת body.wow.
 */
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
export const wowOn = () => store.get().settings.show.wow !== false && !reduced();
/** סקינים לכפתורים ולכרטיסים (להבות, גלים ועוד): תלויים באפקטים, ויש להם מתג משלהם */
export const skinOn = () => wowOn() && store.get().settings.show.skin !== false;

interface P { x: number; y: number; vx: number; vy: number; r: number; ph: number; sp: number; a: number }

let layer: HTMLDivElement | null = null;
let cv: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let sprite: HTMLCanvasElement | null = null;
let spriteColor = '';
let parts: P[] = [];
let W = 0, H = 0, dpr = 1;
let raf = 0, lastT = 0, running = false;
const ptr = { x: -999, y: -999, on: false };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#5CE1A8';

/** נקודת אור רכה מצוירת מראש בצבע המבטא, כדי שהציור בכל פריים יהיה זול */
function makeSprite(color: string) {
  const s = document.createElement('canvas');
  s.width = s.height = 64;
  const g = s.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.18, color);
  grad.addColorStop(0.5, color + '55');
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return s;
}

function spawn(initial: boolean): P {
  return {
    x: rnd(0, W), y: initial ? rnd(0, H) : H + rnd(10, 60),
    vx: rnd(-4, 4), vy: -rnd(7, 20), r: rnd(3, 11), ph: rnd(0, 6.28), sp: rnd(0.4, 1.3), a: rnd(0.25, 0.85),
  };
}

function resize() {
  if (!cv) return;
  W = innerWidth; H = innerHeight;
  dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const n = Math.round(Math.min(46, Math.max(24, (W * H) / 16000)));
  while (parts.length < n) parts.push(spawn(true));
  parts.length = n;
}

function frame(t: number) {
  raf = requestAnimationFrame(frame);
  if (t - lastT < 33) return; // ~30fps מספיק לרקע, וחוסך סוללה
  const dt = Math.min(0.1, (t - lastT) / 1000);
  lastT = t;
  if (!ctx || !cv) return;
  const col = accent();
  if (col !== spriteColor) { spriteColor = col; sprite = makeSprite(col.length === 7 ? col : '#5CE1A8'); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    p.ph += dt * p.sp;
    p.x += (p.vx + Math.sin(p.ph) * 9) * dt;
    p.y += p.vy * dt;
    if (ptr.on) {
      const dx = p.x - ptr.x, dy = p.y - ptr.y, d2 = dx * dx + dy * dy;
      if (d2 < 110 * 110 && d2 > 1) { const d = Math.sqrt(d2), f = (1 - d / 110) * 160 * dt; p.x += (dx / d) * f; p.y += (dy / d) * f; }
    }
    if (p.y < -30 || p.x < -30 || p.x > W + 30) { parts[i] = spawn(false); continue; }
    // נעלם בהדרגה בקצה העליון ונדלק בהדרגה בתחתית
    const edge = Math.min(1, p.y / (H * 0.25), (H - p.y) / 60 + 0.2);
    const tw = 0.55 + 0.45 * Math.sin(p.ph * 2.2);
    ctx.globalAlpha = Math.max(0, p.a * tw * Math.max(0, edge) * 0.55);
    const s = p.r * 2.4;
    if (sprite) ctx.drawImage(sprite, p.x - s / 2, p.y - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function loop(on: boolean) {
  if (on && !running && document.visibilityState === 'visible') { running = true; lastT = 0; raf = requestAnimationFrame(frame); }
  else if (!on && running) { running = false; cancelAnimationFrame(raf); ctx?.clearRect(0, 0, W, H); }
}

function build() {
  const app = document.getElementById('app');
  if (!app || layer) return;
  layer = document.createElement('div');
  layer.id = 'wow';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = '<i class="wo o1"></i><i class="wo o2"></i><i class="wo o3"></i>';
  cv = document.createElement('canvas');
  cv.className = 'wcv';
  layer.appendChild(cv);
  app.insertBefore(layer, app.firstChild);
  ctx = cv.getContext('2d');
  resize();
  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.on = true; }, { passive: true });
  addEventListener('pointerup', () => { ptr.on = false; }, { passive: true });
  addEventListener('pointercancel', () => { ptr.on = false; }, { passive: true });
  document.addEventListener('visibilitychange', () => loop(document.body.classList.contains('wow') && document.visibilityState === 'visible'));
}

/** מעגל מים קטן במקום שבו נגעת בכפתור */
function ripple(e: PointerEvent) {
  if (!document.body.classList.contains('wow')) return;
  const t = e.target as Element | null;
  if (!t?.closest('button, .btn, [role=button]')) return;
  const el = document.createElement('span');
  el.className = 'wrp';
  el.style.left = e.clientX + 'px';
  el.style.top = e.clientY + 'px';
  (document.getElementById('app') ?? document.body).appendChild(el);
  const a = el.animate(
    [{ transform: 'translate(-50%,-50%) scale(.15)', opacity: 0.75 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }],
    { duration: 650, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
  );
  a.onfinish = () => el.remove();
}

export function syncWow() {
  const on = wowOn();
  document.body.classList.toggle('wow', on);
  document.body.classList.toggle('skin', skinOn());
  if (skinOn() && document.body.dataset.skin) void import('./realfx').then((m) => m.ensureReal(document.body.dataset.skin ?? ''));
  if (on) build();
  loop(on);
}

export function initWow() {
  syncWow();
  document.addEventListener('pointerdown', ripple, { passive: true });
  let prev = `${store.get().settings.show.wow}|${store.get().settings.show.skin}`;
  store.subscribe(() => { const v = `${store.get().settings.show.wow}|${store.get().settings.show.skin}`; if (v !== prev) { prev = v; syncWow(); } });
  try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', syncWow); } catch { /* ignore */ }
}
