import { X, MessageSquare } from 'lucide-preact';
import { dayLabel, todayKey, dateKey } from '../core/dates';
import type { Convo } from '../ai/chat';

/** רשימת שיחות ישנות עם ה-AI: לחיצה פותחת שיחה (והנוכחית נשמרת), והאיקס מוחק */
export function ChatHistory({ list, onOpen, onDelete }: { list: Convo[]; onOpen: (id: string) => void; onDelete: (id: string) => void }) {
  const today = todayKey(0);
  if (!list.length) return <div class="mu" style={{ padding: 24, textAlign: 'center' }}>אין עדיין שיחות קודמות</div>;
  return (
    <div class="chist">
      <div class="mu" style={{ fontSize: 12.5, padding: '0 4px 6px' }}>שיחות קודמות · כל שיחה חדשה נשמרת כאן</div>
      {list.map((c) => {
        const d = dateKey(new Date(c.ts));
        const time = new Date(c.ts).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
        return (
          <div class="g chist-r" key={c.id}>
            <button class="chist-b" onClick={() => onOpen(c.id)}>
              <MessageSquare />
              <span>
                <b>{c.title}</b>
                <small class="mu num">{dayLabel(d, today)} · {time} · {c.n} הודעות</small>
              </span>
            </button>
            <button class="chist-x" aria-label="מחק שיחה" onClick={() => onDelete(c.id)}><X /></button>
          </div>
        );
      })}
    </div>
  );
}
