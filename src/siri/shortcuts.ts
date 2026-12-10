/**
 * קיצורים מוכנים להתקנה בלחיצה. לכל קיצור מדביקים כאן את קישור ה-iCloud שלו
 * (בקיצורים: שיתוף ← Copy iCloud Link).
 * כל עוד אין קישור, כפתור ההתקנה לא מוצג ונשארות רק ההוראות לבנייה ידנית.
 * הקיצור עצמו לא מכיל כתובת אישית: הוא מבקש אותה בהרצה הראשונה ושומר.
 */
export type ShortcutId = 'photo' | 'voice' | 'status' | 'health';

export const SHORTCUT_LINKS: Record<ShortcutId, string> = {
  photo: 'https://www.icloud.com/shortcuts/7782f246d51641ddaaf054644d04d57d',
  voice: 'https://www.icloud.com/shortcuts/4ddb2703c198494787feddad250facc7',
  status: '',
  health: '',
};
