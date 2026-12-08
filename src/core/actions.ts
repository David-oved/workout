import { del } from 'idb-keyval';
import { update } from './state';
import type { Activity, Plan, Session, Dish, Entry, Food, FoodEdit, CustomFood, Routine, Settings, Workout, WorkoutStatus, InboxItem } from './types';
import { addDays, dow, todayKey, uid } from './dates';
import { ensureWorkouts } from './state';

/** פריטים שאושרו או הוסרו: אם עדיין יושבים בשרת (בתור), הסנכרון מתעלם מהם ומאשר אותם */
const GONE = 'wo:inbox-gone';
export const readGone = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(GONE) ?? '[]')); } catch { return new Set(); } };
function markGone(id: string) { try { localStorage.setItem(GONE, JSON.stringify([...readGone(), id].slice(-200))); } catch { /* ignore */ } }

/**
 * כל שינוי נתונים באפליקציה עובר דרך הפעולות האלה (גם ה-UI וגם, בעתיד, ה-AI דרך src/ai/tools.ts).
 * כך יש מקום אחד ללוגיקה ואפשר לבטל כל פעולה.
 */
export const actions = {
  addEntry(e: Omit<Entry, 'id' | 'ts'> & { id?: string; ts?: number }): Entry {
    const entry: Entry = { ...e, id: e.id ?? uid(), ts: e.ts ?? Date.now() };
    update((s) => ({ ...s, entries: [...s.entries, entry] }));
    return entry;
  },
  updateEntry(id: string, patch: Partial<Entry>) {
    update((s) => ({ ...s, entries: s.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  },
  deleteEntry(id: string) {
    update((s) => ({ ...s, entries: s.entries.filter((e) => e.id !== id) }));
  },
  restoreEntry(e: Entry) {
    update((s) => (s.entries.some((x) => x.id === e.id) ? s : { ...s, entries: [...s.entries, e] }));
  },
  duplicateDay(from: string, to: string): number {
    let n = 0;
    update((s) => {
      const copies = s.entries
        .filter((e) => e.date === from)
        .map((e, i) => ({ ...e, id: uid(), date: to, ts: Date.now() + i }));
      n = copies.length;
      return { ...s, entries: [...s.entries, ...copies] };
    });
    return n;
  },
  /** מעתיק מנות נבחרות ליום אחר (באותה ארוחה). מחזיר את המזהים החדשים, לביטול */
  copyEntries(ids: string[], to: string): string[] {
    const out: string[] = [];
    update((s) => {
      const pick = new Set(ids);
      const now = Date.now();
      const copies = s.entries.filter((e) => pick.has(e.id)).sort((a, b) => a.ts - b.ts).map((e, i) => { const id = uid(); out.push(id); return { ...e, id, date: to, ts: now + i }; });
      return { ...s, entries: [...s.entries, ...copies] };
    });
    return out;
  },
  /** פעילות שנעשתה ולא תוכננה, עם קלוריות שנשרפו */
  addActivity(a: Omit<Activity, 'id' | 'ts'>): Activity {
    const act: Activity = { ...a, id: uid(), ts: Date.now() };
    update((s) => ({ ...s, activities: [...(s.activities ?? []), act] }));
    return act;
  },
  updateActivity(id: string, patch: Partial<Activity>) {
    update((s) => ({ ...s, activities: (s.activities ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  },
  removeActivity(id: string) {
    update((s) => ({ ...s, activities: (s.activities ?? []).filter((x) => x.id !== id) }));
  },
  removeEntries(ids: string[]) {
    update((s) => ({ ...s, entries: s.entries.filter((e) => !ids.includes(e.id)) }));
  },

  saveDish(d: Dish) {
    update((s) => ({ ...s, dishes: s.dishes.some((x) => x.id === d.id) ? s.dishes.map((x) => (x.id === d.id ? d : x)) : [d, ...s.dishes] }));
  },
  patchDish(id: string, patch: Partial<Dish>) {
    update((s) => ({ ...s, dishes: s.dishes.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  },
  deleteDish(id: string) {
    update((s) => ({ ...s, dishes: s.dishes.filter((x) => x.id !== id) }));
  },
  setFoodEdit(id: string, e: FoodEdit | null) {
    update((s) => {
      const next = { ...s.foodEdits };
      if (e) next[id] = e; else delete next[id];
      return { ...s, foodEdits: next };
    });
  },
  saveCustomFood(f: CustomFood) {
    update((s) => ({ ...s, customFoods: s.customFoods.some((x) => x.id === f.id) ? s.customFoods.map((x) => (x.id === f.id ? f : x)) : [f, ...s.customFoods] }));
  },
  deleteCustomFood(id: string) {
    update((s) => ({ ...s, customFoods: s.customFoods.filter((x) => x.id !== id) }));
  },

  savePlan(p: Plan) {
    update((s) => ({ ...s, plans: s.plans.some((x) => x.id === p.id) ? s.plans.map((x) => (x.id === p.id ? { ...p, ts: Date.now() } : x)) : [...s.plans, p], activePlan: s.activePlan ?? p.id }));
  },
  deletePlan(id: string) {
    update((s) => { const plans = s.plans.filter((x) => x.id !== id); return { ...s, plans, activePlan: s.activePlan === id ? plans[0]?.id ?? null : s.activePlan }; });
  },
  setActivePlan(id: string) {
    update((s) => ({ ...s, activePlan: id }));
  },
  saveSession(x: Session) {
    update((s) => ({ ...s, sessions: s.sessions.some((y) => y.id === x.id) ? s.sessions.map((y) => (y.id === x.id ? x : y)) : [...s.sessions, x] }));
  },
  deleteSession(id: string) {
    update((s) => ({ ...s, sessions: s.sessions.filter((y) => y.id !== id) }));
  },
  saveSummary(date: string, x: { text: string; ts: number; model: string }) {
    update((s) => ({ ...s, summaries: { ...s.summaries, [date]: x } }));
  },
  addWater(date: string, ml: number) {
    update((s) => ({ ...s, water: { ...s.water, [date]: Math.max(0, (s.water[date] ?? 0) + ml) } }));
  },
  hideTile(key: string) {
    update((s) => ({ ...s, hiddenTiles: s.hiddenTiles.includes(key) ? s.hiddenTiles : [...s.hiddenTiles, key] }));
  },
  unhideTile(key: string) {
    update((s) => ({ ...s, hiddenTiles: s.hiddenTiles.filter((x) => x !== key) }));
  },
  toggleFavorite(food: Omit<Food, 'id'> & { id?: string }) {
    update((s) => {
      const hit = s.favorites.find((x) => x.name === food.name);
      return hit
        ? { ...s, favorites: s.favorites.filter((x) => x.name !== food.name) }
        : { ...s, favorites: [...s.favorites, { ...food, id: food.id ?? uid() }] };
    });
  },

  addWorkout(w: Omit<Workout, 'id' | 'status'> & { status?: WorkoutStatus }) {
    const workout: Workout = { id: uid(), status: 'planned', ...w };
    update((s) => ({ ...s, workouts: [...s.workouts, workout] }));
    return workout;
  },
  updateWorkout(id: string, patch: Partial<Workout>) {
    update((s) => ({ ...s, workouts: s.workouts.map((w) => (w.id === id ? { ...w, ...patch } : w)) }));
  },
  deleteWorkout(id: string) {
    update((s) => {
      const w = s.workouts.find((x) => x.id === id);
      // אימון משגרה לא נמחק אלא מסומן כמבוטל, כדי שלא ייווצר מחדש
      if (w?.routineId) return { ...s, workouts: s.workouts.map((x) => (x.id === id ? { ...x, status: 'skipped' as const } : x)) };
      return { ...s, workouts: s.workouts.filter((x) => x.id !== id) };
    });
  },

  logWeight(date: string, kg: number) {
    update((s) => ({ ...s, weights: [...s.weights.filter((w) => w.date !== date), { date, kg }].sort((a, b) => a.date.localeCompare(b.date)) }));
  },

  patchInbox(id: string, patch: Partial<InboxItem>) {
    update((s) => ({ ...s, inbox: s.inbox.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  },
  addInbox(items: InboxItem[]) {
    update((s) => {
      const have = new Set(s.inbox.map((x) => x.id));
      const fresh = items.filter((x) => !have.has(x.id));
      return fresh.length ? { ...s, inbox: [...s.inbox, ...fresh].slice(-20) } : s;
    });
  },
  dismissInbox(id: string) {
    void del('wo:inbox-img:' + id).catch(() => undefined);
    markGone(id);
    update((s) => ({ ...s, inbox: s.inbox.filter((x) => x.id !== id) }));
  },
  /** ימי חופש מספירה לפי יום בשבוע (0 = ראשון). שינויים מיוחדים לתאריכים בודדים נשמרים */
  setOffDays(days: number[]) {
    const list = [...new Set(days.filter((d) => d >= 0 && d <= 6))].sort();
    update((s) => ({ ...s, settings: { ...s.settings, offDays: list } }));
  },
  /** סופרים (true) או לא (false) תאריך אחד. אם זה כבר מה שהכלל אומר, אין צורך בשינוי מיוחד */
  setDayTracked(date: string, tracked: boolean) {
    update((s) => {
      const rule = !(s.settings.offDays ?? []).includes(dow(date));
      const over = { ...(s.dayOverride ?? {}) };
      if (tracked === rule) delete over[date]; else over[date] = tracked;
      return { ...s, dayOverride: over };
    });
  },
  saveSettings(patch: Partial<Settings>) {
    update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  },
  saveRoutine(routine: Routine[]) {
    update((s) => {
      const keep = new Set(routine.map((r) => r.id));
      const today = todayKey(s.settings.resetHour);
      // מנקים אימונים עתידיים של שגרות שנמחקו/שונו, ומייצרים מחדש
      const workouts = s.workouts.filter((w) => !(w.routineId && w.date >= today && w.status === 'planned'));
      const stale = workouts.filter((w) => w.routineId && !keep.has(w.routineId) && w.date >= today);
      const next = { ...s, settings: { ...s.settings, routine }, workouts: workouts.filter((w) => !stale.includes(w)) };
      return ensureWorkouts(next, today);
    });
  },
  markBackup() {
    update((s) => ({ ...s, meta: { ...s.meta, lastBackup: Date.now() } }));
  },
  yesterdayOf: (d: string) => addDays(d, -1),
};
