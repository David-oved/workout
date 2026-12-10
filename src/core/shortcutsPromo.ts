/** היכרות עם הקיצורים: מזכירים במסך היום רק באייפון, רק כשהם כבויים, ופעם בכמה ימים אחרי שסגרו */
const SNOOZE_KEY = 'wo:sc-promo';
const EVERY = 4 * 86400_000;

export const isIos = (): boolean => {
  try { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch { return false; }
};

export const shouldPromoteShortcuts = (now = Date.now()): boolean => {
  try { return isIos() && !localStorage.getItem('wo:siri-token') && now - Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > EVERY; } catch { return false; }
};

export const snoozeShortcutsPromo = () => { try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* ignore */ } };
