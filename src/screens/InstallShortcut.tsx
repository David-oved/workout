import { Download } from 'lucide-preact';
import { SHORTCUT_LINKS, type ShortcutId } from '../siri/shortcuts';
import { toast } from '../ui/ui';

/** לחיצה אחת: מעתיקה את הכתובת האישית ופותחת את הקיצור להוספה */
export function InstallShortcut({ id, url }: { id: ShortcutId; url: string }) {
  const link = SHORTCUT_LINKS[id];
  if (!link) return null;
  const failed = () => toast('ההעתקה נכשלה, לחץ על ״העתק כתובת״');
  // ההעתקה חייבת לקרות בתוך הלחיצה עצמה (דרישה של Safari), ולכן זה קישור רגיל ולא window.open
  const copy = () => {
    try { navigator.clipboard.writeText(url).then(() => toast('הכתובת הועתקה'), failed); } catch { failed(); }
  };
  return (
    <div style={{ padding: '0 0 12px' }}>
      <a class="btn primary block" style={{ textDecoration: 'none' }} href={link} target="_blank" rel="noopener" onClick={copy}><Download />הוסף את הקיצור</a>
      <div class="mu">הכתובת האישית שלך מועתקת לבד. בהרצה הראשונה הקיצור יבקש אותה, ופשוט מדביקים.</div>
    </div>
  );
}
