import { store } from '../core/state';
import { dayInfo } from '../core/calc';
import { DAY_NAMES, addDays, dow, todayKey } from '../core/dates';
import { dishPer100 } from '../core/meal';
import { getFood } from '../data/foodDb';
import { baselineOf, burnOf, restKcal, weekHealth } from '../core/health';
import { exerciseOf } from '../core/exercise';
import { planOf } from '../core/goal';

/**
 * בונה את בלוק "נתוני האפליקציה" שנשלח ל-AI עם ההודעה האחרונה: פרופיל, יעדים, 14 הימים האחרונים,
 * משקל, אימונים וזיכרון. אם המשתמש כיבה שיתוף נתונים, נשלח רק מה שנאכל היום והזיכרון.
 */
export function buildAppData(date: string): string {
  const s = store.get();
  const ai = s.settings.ai;
  const today = todayKey(s.settings.resetHour);
  const info = dayInfo(s, date);
  const out: string[] = [];

  out.push('[MEAL SLOTS] (use these ids in "slot")');
  out.push(s.settings.slots.map((x) => `${x.id} = ${x.name} (usually around ${x.time})`).join('; ') + '.');
  out.push('[TODAY SO FAR]');
  if (!info.tracked) out.push('NOTE: this date is a NO-TRACKING day: he chose not to count food on it (for example a weekend or holiday). Do not coach on calories or targets for this date, do not say he is behind or ahead, and do not suggest what to eat to close the day. If he tells you what he ate, just help log it without judging.');
  out.push(`date ${date} (${DAY_NAMES[dow(date)]}); location ${info.place === 'dorm' ? 'dorm' : 'home'}; training ${info.training ? 'yes' : 'no'}.`);
  out.push(`eaten: ${info.eaten.k} kcal, protein ${info.eaten.p}g, carbs ${info.eaten.c}g, fat ${info.eaten.f}g. Targets today: ${info.target.k} kcal, protein ${info.target.p}g, carbs ${info.target.c}g, fat ${info.target.f}g.${info.bonus ? ` The target already includes +${info.bonus} kcal because he moved more than usual today.` : ''}`);
  if (s.settings.health?.on || exerciseOf(s, date).k > 0) {
    const b = burnOf(s, date);
    const ex = exerciseOf(s, date);
    if (ex.items.length) out.push(`activities and workouts that day (estimated calories burned): ${ex.items.map((x) => `${x.name} ${x.min} min about ${x.kcal} kcal`).join('; ')}.${b && !b.exCounted ? ' His watch already counts exercise inside active energy.' : ''}`);
    if (b) out.push(`movement (from his phone health data): ${b.steps !== undefined ? `${b.steps} steps, ` : ''}movement energy ${b.active - (b.exCounted ? b.exercise : 0)} kcal${b.exCounted && b.exercise ? ` plus exercise ${b.exercise} kcal (listed above)` : ''}${b.est ? ' (estimated from steps, he has no watch)' : ''}; total burn ${b.partial ? 'so far today' : 'that day'} about ${b.total} kcal${b.partial ? ` (expected for the full day about ${b.full})` : ''} (resting and daily living ${b.rest}). All burn numbers are estimates.`);
  }

  if (ai.shareData) {
    const p = s.settings.profile;
    const w = s.weights;
    const lastW = w[w.length - 1]?.kg ?? p.weightKg;
    out.push('[APP DATA]');
    const pl = planOf(p);
    out.push(`profile: age ${p.age}, height ${p.heightCm} cm, current weight ${lastW} kg, goal weight ${p.goalKg} kg, chosen pace ${p.pace}. Plan: ${pl.applied}${pl.goal !== pl.applied ? ` (he asked for ${pl.goal}, not safe for him)` : ''}, planned daily balance ${pl.applied === 'cut' ? '-' + Math.round(-pl.delta) : pl.applied === 'gain' ? '+' + Math.round(pl.delta) : '0'} kcal.${p.calib ? ` His maintenance was calibrated from real data (weight trend vs intake over ${p.calib.n} logged days) to about ${p.calib.est} kcal/day, so trust that over generic formulas.` : ''}`);
    const t = s.settings.targets;
    out.push(`targets: rest day ${t['dorm-rest'].k} kcal / ${t['dorm-rest'].p}g protein; training day ${t['dorm-train'].k} kcal / ${t['dorm-train'].p}g protein.`);
    const days: string[] = [];
    for (let i = 14; i >= 1; i--) {
      const d = addDays(today, -i);
      const di = dayInfo(s, d);
      if (di.entries.length && di.tracked) days.push(`${d.slice(5)} ${di.eaten.k}/${di.eaten.p}g${di.training ? ' (training)' : ''}`);
    }
    const offNames = (s.settings.offDays ?? []).map((d) => DAY_NAMES[d]).join(', ');
    if (offNames) out.push(`no-tracking weekdays (food is not counted on these days and they are left out of the stats below): ${offNames}.`);
    out.push(`last 14 days (kcal/protein; empty days omitted): ${days.join('; ') || 'no data yet'}.`);
    out.push(`weight log (recent): ${w.slice(-8).map((x) => `${x.date.slice(5)} ${x.kg}`).join('; ')}.`);
    if (s.settings.health?.on) {
      const hw = weekHealth(s, today, (d) => { const i = dayInfo(s, d); return i.tracked && i.entries.length ? i.eaten.k : null; });
      const bs = baselineOf(s, today);
      const steps = hw.days.filter((x) => x.steps !== null).map((x) => `${x.d.slice(5)} ${x.steps}`).join('; ');
      if (steps) out.push(`steps last 7 days: ${steps}.${bs ? ` His usual: about ${Math.round(bs.steps)} steps and ${Math.round(bs.active)} active kcal a day.` : ''}`);
      if (hw.avgBurn !== null && hw.avgEaten !== null) out.push(`last 7 days average: ate ${hw.avgEaten} kcal, burned about ${hw.avgBurn} kcal (resting and daily living ${Math.round(restKcal(s) * 1.2)} + movement), balance ${hw.bal! >= 0 ? '+' : ''}${hw.bal} kcal/day. Estimates, not measurements.`);
    }
    const acts = (s.activities ?? []).filter((x) => x.date >= addDays(today, -7)).sort((a, b) => a.date.localeCompare(b.date));
    if (acts.length) out.push(`unplanned activities last 7 days: ${acts.map((x) => `${x.date.slice(5)} ${x.name} ${x.min} min about ${x.kcal} kcal`).join('; ')}.`);
    const from = addDays(today, -14);
    const past = s.workouts.filter((x) => x.date >= from && x.date < today);
    const done = past.filter((x) => x.status === 'done').length;
    const skipped = past.filter((x) => x.status === 'skipped').length;
    const upcoming = s.workouts
      .filter((x) => x.date >= today && x.date <= addDays(today, 7) && x.status !== 'skipped')
      .map((x) => `${DAY_NAMES[dow(x.date)]} ${x.time} ${x.title}`);
    out.push(`workouts last 14 days: ${done} done, ${skipped} skipped, ${past.length - done - skipped} not marked. Next 7 days: ${upcoming.join('; ') || 'none'}.`);
  }

  if (ai.shareData) {
    const foods: string[] = [];
    for (const d of s.dishes.slice(0, 8)) {
      const p = dishPer100(d);
      foods.push(`pot "${d.name}": per 100g cooked ${Math.round(p.k)} kcal, protein ${Math.round(p.p * 10) / 10}g, carbs ${Math.round(p.c * 10) / 10}g, fat ${Math.round(p.f * 10) / 10}g; ingredients: ${d.parts.map((x) => `${x.name} ${Math.round(x.amount)}${x.unit === 'g' ? 'g' : ''}`).join(', ')}; cooked weight ${d.cookedG}g${d.remainG != null ? `, remaining ${Math.round(d.remainG)}g` : ''}`);
    }
    for (const c of s.customFoods.slice(0, 15)) foods.push(`custom food "${c.name}": ${c.unit === 'g' ? 'per 100g' : 'per serving'} ${Math.round(c.per.k)} kcal, protein ${c.per.p}g, carbs ${c.per.c}g, fat ${c.per.f}g`);
    for (const [id, e] of Object.entries(s.foodEdits).slice(0, 15)) {
      const r = getFood(id, s);
      if (r) foods.push(`user-corrected values for "${r.name}": per 100g ${e.k} kcal, protein ${e.p}g, carbs ${e.c}g, fat ${e.f}g`);
    }
    if (foods.length) { out.push('[USER FOODS]'); foods.forEach((x) => out.push('- ' + x)); }
  }

  if (ai.memory.length) {
    out.push('[MEMORY]');
    for (const m of ai.memory) out.push(`- ${m}`);
  }
  return out.join('\n');
}
