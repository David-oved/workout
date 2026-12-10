import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Check, Copy, Download } from 'lucide-preact';
import { createStore } from '../core/store';
import { SHORTCUT_LINKS, type ShortcutId } from '../siri/shortcuts';
import { Sheet } from '../ui/components';

const writeClip = async (v: string): Promise<boolean> => { try { await navigator.clipboard.writeText(v); return true; } catch { return false; } };

/** חלון ההסבר שנפתח לפני המעבר לאפליקציית קיצורים */
const guide = createStore<{ open: boolean; url: string; link: string; copied: boolean }>({ open: false, url: '', link: '', copied: true });

function openGuide(url: string, link: string) {
  guide.set(() => ({ open: true, url, link, copied: true }));
  // ההעתקה חייבת להתחיל בתוך הלחיצה עצמה (דרישה של Safari)
  void writeClip(url).then((ok) => guide.set((g) => ({ ...g, copied: ok })));
}

/** כפתור העתקה שמראה על עצמו שזה הצליח */
export function CopyButton({ text, label, cls = 'btn block' }: { text: () => string; label: string; cls?: string }) {
  const [st, setSt] = useState<'' | 'ok' | 'fail'>('');
  const go = async () => {
    const ok = await writeClip(text());
    setSt(ok ? 'ok' : 'fail');
    setTimeout(() => setSt(''), 2500);
  };
  return (
    <button class={cls + (st === 'ok' ? ' sx-done' : '')} onClick={() => void go()}>
      {st === 'ok' ? <><Check />הועתק</> : st === 'fail' ? 'ההעתקה נכשלה, נסה שוב' : <><Copy />{label}</>}
    </button>
  );
}

/**
 * כרטיס אחד לכל קיצור: מה הוא עושה, כפתור הוספה (אם יש קישור מוכן), והבנייה הידנית מוסתרת.
 * toggle: לקיצור שצריך להפעיל קודם (צעדים). כשהוא כבוי רואים רק את הכותרת.
 */
export function ShortcutCard({ id, icon, title, desc, url, toggle, info, children }: {
  id: ShortcutId;
  icon: ComponentChildren;
  title: string;
  desc: string;
  url: string;
  toggle?: { on: boolean; onToggle: () => void };
  info?: ComponentChildren;
  children: ComponentChildren;
}) {
  const link = SHORTCUT_LINKS[id];
  const head = (
    <>
      <i>{icon}</i>
      <div><b>{title}</b><small>{desc}</small></div>
      {toggle && <span class={'tgl' + (toggle.on ? ' on' : '')} />}
    </>
  );
  return (
    <div class="g sx">
      {toggle ? <button class="sx-h" onClick={toggle.onToggle} aria-pressed={toggle.on}>{head}</button> : <div class="sx-h">{head}</div>}
      {(!toggle || toggle.on) && (
        <>
          {info}
          {link && <button class="btn primary block sx-add" onClick={() => openGuide(url, link)}><Download />הוסף את הקיצור</button>}
          <details class="sx-man">
            <summary>{link ? 'להגדיר ידנית' : 'איך מגדירים'}</summary>
            <CopyButton text={() => url} label="העתק את הכתובת שלי" />
            {children}
          </details>
        </>
      )}
    </div>
  );
}

export function ShortcutGuide() {
  const g = guide.use((x) => x);
  return (
    <Sheet open={g.open} onClose={() => guide.set((x) => ({ ...x, open: false }))}>
      <div class="sxg">
        <h3>ככה מוסיפים את הקיצור</h3>
        {g.copied ? (
          <div class="sxg-ok">
            <i><Check /></i>
            <div><b>הקוד האישי שלך הועתק</b><small>עוד רגע תדביק אותו בקיצור</small></div>
          </div>
        ) : (
          <div class="sxg-ok warn">
            <div><b>הקוד עוד לא הועתק</b><small>לוחצים כאן לפני שממשיכים</small></div>
            <CopyButton text={() => g.url} label="העתק" cls="btn sm primary" />
          </div>
        )}
        <ol>
          <li><i>1</i><span><b>לוחצים על הכפתור למטה</b>נפתחת אפליקציית ״קיצורים״ של האייפון</span></li>
          <li><i>2</i><span><b>לוחצים ״הוסף קיצור״</b>באנגלית: Add Shortcut</span></li>
          <li><i>3</i><span><b>לוחצים על הקיצור החדש</b>כדי להפעיל אותו בפעם הראשונה</span></li>
          <li><i>4</i><span><b>כשהוא מבקש קוד, מדביקים</b>לחיצה ארוכה בתיבה ← ״הדבק״ ← אישור. זה קורה רק פעם אחת</span></li>
        </ol>
        <div class="sxg-note">אם האייפון שואל אם לאשר גישה, לוחצים ״אפשר״.</div>
        <a class="btn primary block" href={g.link} target="_blank" rel="noopener" onClick={() => void writeClip(g.url)}>פתח את הקיצורים</a>
      </div>
    </Sheet>
  );
}
