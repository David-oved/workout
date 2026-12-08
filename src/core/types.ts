import type { TItem } from '../ui/tray';

export interface Macros { k: number; p: number; c: number; f: number }
export type Place = 'dorm' | 'home';
export type TargetKey = 'dorm-rest' | 'dorm-train' | 'home-rest' | 'home-train';

export interface Slot { id: string; name: string; time: string }

/** רכיב בתוך ארוחה: כמות ב-g (ערכים ל-100 ג׳) או במנות (ערכים למנה אחת) */
export interface Part {
  id: string;
  name: string;
  unit: 'g' | 'p';
  amount: number;
  base: number; // 100 לגרמים, 1 למנות
  per: Macros; // לפי base
  est?: boolean;
  foodId?: string;
  unitG?: number; // משקל יחידה אחת (ביצה 50 ג׳), כדי להציג ×2 במקום 100 ג׳
  sub?: Part[]; // רכיבים גולמיים שנכנסו לחלק הזה (כשאוכלים מנה מסיר)
}

export interface Entry extends Macros {
  id: string;
  date: string; // YYYY-MM-DD
  slot: string;
  name: string;
  est?: boolean; // הערכה ולא מדידה מדויקת
  ts: number;
  parts?: Part[]; // ארוחה מורכבת: מה שבפנים
  dishId?: string; // אם נאכל מסיר שמור
}

export interface Food extends Macros {
  id: string;
  name: string;
  unit?: string;
  est?: boolean;
  parts?: Part[];
  foodId?: string; // מצרך מהמאגר (כדי לשמור מנות וגרמים מדויקים)
}

/** סיר/מתכון שמור: מצרכים גולמיים, משקל אחרי בישול ואחוז שומן שנשפך */
export interface Dish {
  id: string;
  name: string;
  parts: Part[];
  cookedG: number;
  measured: boolean; // המשקל נשקל בפועל (ולא הערכה)
  fatLoss: number; // 0..0.5, חלק מהשומן שנשפך בבישול
  remainG?: number; // כמה נשאר בסיר
  createdAt: number;
  last?: number;
}

export interface FoodEdit { k: number; p: number; c: number; f: number; name?: string }
export interface Portion { l: string; g: number }
/** מזון אישי שהוספת בעצמך (לכל 100 ג׳ או למנה) */
export interface CustomFood { id: string; name: string; unit: 'g' | 'p'; per: Macros; portions?: Portion[]; barcode?: string }

export type WorkoutStatus = 'planned' | 'done' | 'skipped';
export interface Workout {
  id: string;
  date: string;
  time: string;
  title: string;
  status: WorkoutStatus;
  routineId?: string;
  /** משך וקלוריות שנשרפו (אם עדכנת ידנית). ריק = הערכה אוטומטית */
  min?: number;
  kcal?: number;
}

/** פעילות שנעשתה ולא תוכננה (כדורגל, ריצה...) עם הערכת קלוריות שנשרפו */
export interface Activity { id: string; date: string; name: string; min: number; kcal: number; est?: boolean; ts: number; src?: 'list' | 'ai' | 'manual' }
export interface Routine { id: string; dow: number; time: string; title: string }
export interface SetLog { kg: number; reps: number } // reps = שניות כשהתרגיל בזמן
export interface ExLog { name: string; sets: SetLog[]; unit?: 'reps' | 'sec'; group?: string; target?: { sets: number; reps: number } }

/** תוכנית אימונים: ימים ← בלוקים ← תרגילים. כללית לכל משתמש, והתוכן נשמר רק במכשיר שלו */
export interface PlanEx { id: string; name: string; sets: number; reps: number; unit: 'reps' | 'sec'; kg?: number; note?: string }
export interface PlanBlock { id: string; title: string; exercises: PlanEx[] }
export interface PlanDay { id: string; name: string; blocks: PlanBlock[] }
export interface Plan { id: string; name: string; days: PlanDay[]; ts: number }
/** אימון שנרשם בפועל: תרגילים, סטים, משקל וחזרות */
export interface Session { id: string; date: string; title: string; workoutId?: string; exercises: ExLog[]; ts: number }
export interface Weigh { date: string; kg: number }

export type Goal = 'gain' | 'cut' | 'maintain';
export interface Profile { sex?: 'm' | 'f'; age: number; heightCm: number; weightKg: number; goalKg: number; pace: 'slow' | 'mid' | 'fast'; goal?: Goal;
  /** אחוז שומן אם ידוע (אופציונלי): מדייק חלבון וקצב בחיטוב */
  bodyFat?: number;
  /** מכפיל פעילות (1.4 קל, 1.55 בינוני, 1.7 גבוה); ריק = ברירת מחדל לפי מטרה */
  act?: number;
  /** יש מצב שמחייב ליווי רפואי (הריון, הנקה, הפרעת אכילה, מחלה): אין גירעון קלורי */
  care?: boolean;
  /** כיול התחזוקה מהנתונים: f = מקדם על התחזוקה שהנוסחה נותנת, est = התחזוקה שחושבה (קל׳), n = ימים, at = מתי */
  calib?: { f: number; est: number; n: number; at: number } }

/** תזכורות: ארוחות לפי שעות הארוחות, שקילה שבועית, סגירת יום, ו"דחיפות" בתוך האפליקציה */
export interface Remind {
  v?: number;
  meals: Record<string, boolean>;
  weigh: { on: boolean; dow: number; time: string };
  close: { on: boolean; time: string };
  nudges: boolean;
  /** "מצב היום": התראה עם כמה אכלת וכמה נשאר, כמה פעמים ביום (הטקסט מחושב ברגע ההתראה) */
  status: { on: boolean; times: string[]; quiet: { from: string; to: string } };
  workouts: boolean; // התראת Push לפני אימון
  summary: { on: boolean; time: string }; // התראה לסיכום סוף יום מה-AI
}

export interface Settings {
  profile: Profile;
  targets: Record<TargetKey, Macros>;
  places: Place[]; // לפי יום בשבוע, 0 = ראשון
  slots: Slot[];
  routine: Routine[];
  resetHour: number;
  /** ימים בשבוע (0 = ראשון) שלא סופרים בהם אוכל, למשל שישי ושבת */
  offDays: number[];
  /** צעדים ואנרגיה מאפליקציית בריאות (דרך קיצורים): הצגה, והתאמת היעד לפי תנועה */
  health: { on: boolean; adjust: boolean; eatBack: number; /** יש שעון שכבר סופר אימונים בתוך האנרגיה הפעילה */ watch?: boolean };
  cal: { enabled: boolean; feedId: string; alertMin: number };
  remind: Remind;
  /** מה מוצג ואיך: מים (כבוי כברירת מחדל), אנימציות והפתעות, ומנוחה בין סטים (0 = בלי טיימר) */
  show: { water: boolean; fx: boolean; restSec: number; glance?: boolean; theme?: string; wow?: boolean; skin?: boolean; fxq?: 'auto' | 'full' | 'lite' };
  ai: {
    provider: 'none' | 'gemini' | 'groq' | 'claude';
    apiKey: string;
    model: string;
    think: 'auto' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
    textModel: string; // ריק = אוטומטי
    visionModel: string; // ריק = אוטומטי (גם לחיפוש, מסמכים ותמונות)
    web: boolean; // חיפוש באינטרנט כברירת מחדל
    shareData: boolean; // לשתף את נתוני האפליקציה עם ה-AI
    memory: string[]; // מה ש-AI זכר עליי
  };
}

/** ארוחה שנאמרה ל-Siri ומחכה לאישור באפליקציה */
export interface InboxLine { name: string; label: string; k: number }
/** כרטיס ארוחה מוכן שהאפליקציה הכינה מראש מהטקסט של Siri */
export interface InboxCard { src: 'db' | 'ai'; items: TItem[]; lines: InboxLine[]; k: number; p: number; c: number; f: number; note?: string;
  /** מה ה-AI לא בטוח בו: הכרטיס מחכה להחלטה (לשוחח או להשאיר כמו שהוא) */
  doubt?: string[];
  /** החלטת המשתמש להשאיר את הכרטיס כמו שהוא, למרות הספק */
  doubtOk?: boolean;
  /** הפריטים כפי שה-AI החזיר אותם (לפתיחת שיחה על הכרטיס) */
  ai?: import('../ai/pure').AiItem[] }
export interface InboxItem { id: string; text: string; ts: number; status?: 'queued' | 'busy' | 'ready' | 'fail'; card?: InboxCard; hasImg?: boolean; thumb?: string; failWhy?: string; srv?: boolean; tries?: number; retryAt?: number; slot?: string }

export interface HealthDay { steps?: number; active?: number; at: number }

export interface State {
  schema: number;
  settings: Settings;
  entries: Entry[];
  workouts: Workout[];
  weights: Weigh[];
  favorites: Food[];
  dishes: Dish[];
  foodEdits: Record<string, FoodEdit>;
  customFoods: CustomFood[];
  plans: Plan[];
  activePlan: string | null;
  sessions: Session[];
  activities: Activity[];
  summaries: Record<string, { text: string; ts: number; model: string }>; // סיכומי סוף יום מה-AI לפי תאריך
  water: Record<string, number>; // מ״ל לפי תאריך
  /** שינוי ידני לתאריך בודד: true = סופרים בכל זאת, false = לא סופרים */
  dayOverride: Record<string, boolean>;
  /** נתוני בריאות לפי תאריך: צעדים, ואנרגיה פעילה בקלוריות אם יש שעון */
  health: Record<string, HealthDay>;
  inbox: InboxItem[]; // הודעות שהגיעו מ-Siri
  hiddenTiles: string[]; // אריחים שהסתרת ממסך ההוספה
  meta: { createdAt: number; lastBackup?: number; onboarded?: boolean; toured?: boolean };
}
