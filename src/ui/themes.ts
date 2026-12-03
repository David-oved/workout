/**
 * ערכות צבעים. הרקע תמיד שחור (נראה טוב על מסך OLED), והערכה משנה את צבע המבטא,
 * את שלושת צבעי המקרו (חלבון, פחמימה, שומן) ואת שתי הזוהרות שברקע.
 * הערכה נשמרת בהגדרות, ובנוסף במכשיר (wo:theme) כדי שמסך הפתיחה כבר ייצבע נכון.
 */
export interface Theme {
  id: string;
  name: string;
  /** צבע מבטא, וצבע כהה לטקסט שמעליו */
  accent: string;
  accentD: string;
  /** שלושת צבעי המקרו: חלבון, פחמימה, שומן */
  cp: string; cc: string; cf: string;
  /** זוהרות הרקע (rgb בלי פסיקים) */
  glow1: string; glow2: string;
}

export const THEMES: Theme[] = [
  { id: 'mint', name: 'מנטה', accent: '#5CE1A8', accentD: '#04281b', cp: '#5CE1A8', cc: '#8AB4FF', cf: '#F5C97A', glow1: '92 225 168', glow2: '90 130 255' },
  { id: 'ocean', name: 'אוקיינוס', accent: '#6CC4FF', accentD: '#04213a', cp: '#6CC4FF', cc: '#7EE6CE', cf: '#FFD27A', glow1: '60 160 255', glow2: '40 220 200' },
  { id: 'dusk', name: 'שקיעה', accent: '#FF9A6B', accentD: '#351306', cp: '#FF9A6B', cc: '#FFC76B', cf: '#FF8FB4', glow1: '255 120 80', glow2: '255 70 140' },
  { id: 'violet', name: 'סגול לילה', accent: '#B69CFF', accentD: '#1f1244', cp: '#B69CFF', cc: '#7EC4FF', cf: '#FFB3D9', glow1: '150 110 255', glow2: '70 120 255' },
  { id: 'rose', name: 'ורד', accent: '#FF8FC0', accentD: '#3a0b24', cp: '#FF8FC0', cc: '#B69CFF', cf: '#FFD27A', glow1: '255 110 170', glow2: '160 100 255' },
  { id: 'gold', name: 'זהב', accent: '#F2C75C', accentD: '#2f2300', cp: '#F2C75C', cc: '#8AB4FF', cf: '#FF9F7A', glow1: '242 199 92', glow2: '255 140 70' },
  { id: 'graphite', name: 'גרפיט', accent: '#E4E6EC', accentD: '#14161b', cp: '#E4E6EC', cc: '#9AA6BA', cf: '#CDBA92', glow1: '190 195 215', glow2: '110 120 150' },
];

export const DEFAULT_THEME = THEMES[0];
const LS = 'wo:theme';

export const themeOf = (id?: string): Theme => THEMES.find((t) => t.id === id) ?? DEFAULT_THEME;

/** המשתנים ש-CSS קורא. מפתחות זהים לשמות המשתנים */
export const themeVars = (t: Theme): Record<string, string> => ({
  '--accent': t.accent, '--accent-d': t.accentD, '--cp': t.cp, '--cc': t.cc, '--cf': t.cf,
  '--ar': hexRgb(t.accent), '--ar2': t.glow2, '--gl1': t.glow1,
});

function hexRgb(h: string): string {
  const n = parseInt(h.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

export function applyTheme(id?: string) {
  const t = themeOf(id);
  const vars = themeVars(t);
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
  document.body.dataset.skin = t.id;
  void import('./realfx').then((m) => m.ensureReal(t.id));
  try { localStorage.setItem(LS, JSON.stringify(vars)); } catch { /* ignore */ }
}
