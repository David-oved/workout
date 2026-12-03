/**
 * חיסכון: אנימציות הסקין רצות רק על מה שנראה על המסך. כל כפתור, כרטיס ושורה שיוצאים מהתצוגה
 * מקבלים data-skp וה-CSS משהה את האנימציה שלהם (במקום לצייר מחדש 60 פעמים בשנייה משהו שאף אחד לא רואה).
 * המאזינים עובדים רק כשהסקינים דלוקים.
 */
const SEL = '.g:not(.sheet):not(.toast):not(.fs):not(.bsh),.btn,.chip,.fin,.addb,.pl,.wb,.ent,.row2,.lrow,.it,.ev,.stp,.slot-h';

let io: IntersectionObserver | null = null;
let mo: MutationObserver | null = null;
let seen = new WeakSet<Element>();
let timer = 0;

function scan(root: ParentNode = document) {
  if (!io) return;
  root.querySelectorAll(SEL).forEach((el) => { if (!seen.has(el)) { seen.add(el); io!.observe(el); } });
}

function start() {
  if (io) return;
  io = new IntersectionObserver((list) => {
    for (const e of list) {
      if (e.isIntersecting) e.target.removeAttribute('data-skp');
      else e.target.setAttribute('data-skp', '');
    }
  }, { rootMargin: '60px' });
  seen = new WeakSet();
  scan();
  mo = new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => scan(), 250);
  });
  mo.observe(document.getElementById('app') ?? document.body, { childList: true, subtree: true });
}

function stop() {
  io?.disconnect(); mo?.disconnect();
  io = null; mo = null;
  document.querySelectorAll('[data-skp]').forEach((el) => el.removeAttribute('data-skp'));
}

export function startPerf() {
  const sync = () => { if (document.body.classList.contains('skin')) start(); else stop(); };
  sync();
  let prev = document.body.className;
  // עוקבים אחרי הפעלה וכיבוי של הסקינים (המחלקה skin על ה-body)
  new MutationObserver(() => { if (document.body.className !== prev) { prev = document.body.className; sync(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
