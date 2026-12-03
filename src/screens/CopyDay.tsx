import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Check, Copy } from 'lucide-preact';
import { store } from '../core/state';
import { actions } from '../core/actions';
import { dayInfo, fmt } from '../core/calc';
import { addDays, dayLabel, dayMonth, todayKey } from '../core/dates';
import { ui, setUi, toast } from '../ui/ui';
import { Sheet } from '../ui/components';

const r = Math.round;

/**
 * העתקה מיום קודם: בוחרים מאיזה יום, ואילו ארוחות ומנות. לא מועתק כלום עד לחיצה על "העתק",
 * מנות שכבר רשומות באותה ארוחה לא מסומנות מראש, ואחרי ההעתקה אפשר לבטל.
 */
export function CopyDaySheet() {
  const target = ui.use((u) => u.copyDay);
  const s = store.useWhen((x) => x, !!target);
  const last = useRef('');
  if (target) last.current = target;
  const date = target ?? last.current;
  const today = todayKey(s.settings.resetHour);

  // ימים מה-7 האחרונים שיש בהם מנות (החדש קודם)
  const days = useMemo(() => {
    if (!date) return [];
    const have = new Set(s.entries.map((e) => e.date));
    return Array.from({ length: 7 }, (_, i) => addDays(date, -(i + 1))).filter((d) => have.has(d));
  }, [date, s.entries.length]);

  const [src, setSrc] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const cur = days.includes(src) ? src : days[0] ?? '';

  const info = date ? dayInfo(s, date) : null;
  const srcEntries = useMemo(() => (cur ? s.entries.filter((e) => e.date === cur).sort((a, b) => a.ts - b.ts) : []), [cur, s.entries.length]);
  // מנה שכבר רשומה היום באותה ארוחה עם אותו שם: לא מסמנים מראש
  const dup = (e: (typeof srcEntries)[number]) => !!info?.entries.some((x) => x.slot === e.slot && x.name === e.name);

  // בכל פתיחה או החלפת יום: מסמנים הכל חוץ ממה שכבר רשום
  useEffect(() => {
    if (!target) return;
    setSel(new Set(srcEntries.filter((e) => !dup(e)).map((e) => e.id)));
  }, [target, cur, srcEntries.length]);
  useEffect(() => { if (target) setSrc(''); }, [target]);

  const close = () => setUi({ copyDay: null });
  const known = new Set(s.settings.slots.map((x) => x.id));
  const groups = [
    ...s.settings.slots.map((sl) => ({ id: sl.id, name: sl.name, list: srcEntries.filter((e) => e.slot === sl.id) })),
    { id: '__other', name: 'אחר', list: srcEntries.filter((e) => !known.has(e.slot)) },
  ].filter((g) => g.list.length);

  const chosen = srcEntries.filter((e) => sel.has(e.id));
  const add = chosen.reduce((a, e) => ({ k: a.k + e.k, p: a.p + e.p }), { k: 0, p: 0 });
  const after = info ? { k: info.eaten.k + add.k, p: info.eaten.p + add.p } : { k: 0, p: 0 };
  const toggle = (id: string) => setSel((c) => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleGroup = (ids: string[]) => setSel((c) => {
    const n = new Set(c);
    const all = ids.every((i) => n.has(i));
    for (const i of ids) all ? n.delete(i) : n.add(i);
    return n;
  });

  const copy = () => {
    if (!chosen.length) return;
    const ids = actions.copyEntries(chosen.map((e) => e.id), date);
    close();
    toast(`${ids.length === 1 ? 'הועתקה מנה אחת' : `הועתקו ${ids.length} מנות`} מ${dayLabel(cur, today)}`, () => actions.removeEntries(ids));
  };

  return (
    <Sheet open={!!target} onClose={close}>
      <div class="cpd">
        <div class="cpd-h"><b>העתק מיום קודם</b><span class="mu">ל{date ? dayLabel(date, today) : ''}</span></div>
        {days.length > 1 && (
          <div class="cpd-d">
            {days.map((d) => (
              <button key={d} class={'chip' + (d === cur ? ' on' : '')} onClick={() => setSrc(d)}>{dayLabel(d, today).replace('יום ', '')}<small class="mu"> {dayMonth(d).split(' ')[0]}</small></button>
            ))}
          </div>
        )}
        {!days.length && <div class="emp">אין מנות רשומות ב-7 הימים האחרונים</div>}
        <div class="cpd-l">
          {groups.map((g) => {
            const ids = g.list.map((e) => e.id);
            const all = ids.every((i) => sel.has(i));
            const kc = g.list.reduce((a, e) => a + e.k, 0);
            return (
              <div key={g.id} class="cpd-g">
                <button class="cpd-gh" onClick={() => toggleGroup(ids)}>
                  <b>{g.name}</b><span class="mu num">{fmt(r(kc))} קל׳</span><em>{all ? 'בטל הכל' : 'בחר הכל'}</em>
                </button>
                {g.list.map((e) => (
                  <button key={e.id} class={'cpd-r' + (sel.has(e.id) ? ' on' : '')} onClick={() => toggle(e.id)} aria-pressed={sel.has(e.id)}>
                    <span class="cpd-c">{sel.has(e.id) && <Check />}</span>
                    <span class="cpd-n">{e.name}{dup(e) && <small class="mu"> · כבר רשום</small>}</span>
                    <span class="mu num">{r(e.k)} קל׳ · {r(e.p)} ח׳</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        {info && chosen.length > 0 && (
          <div class="cpd-s">
            <span>אחרי ההעתקה</span>
            <b class="num">{fmt(r(after.k))}<small class="mu"> מתוך {fmt(r(info.target.k))} קל׳</small></b>
            <b class="num">{fmt(r(after.p))}<small class="mu"> מתוך {fmt(r(info.target.p))} ח׳</small></b>
          </div>
        )}
        <button class="btn primary block" disabled={!chosen.length} onClick={copy}><Copy />{chosen.length ? `${chosen.length === 1 ? 'העתק מנה אחת' : `העתק ${chosen.length} מנות`} · ${fmt(r(add.k))} קל׳` : 'בחר מה להעתיק'}</button>
      </div>
    </Sheet>
  );
}
