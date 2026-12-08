import { chatTurn } from './gemini';
import { store } from '../core/state';
import { kcalFor, parseActivity, KINDS } from '../core/exercise';

/**
 * הערכת קלוריות לפעילות שנכתבה בחופשיות ("שיחקתי כדורגל שעה וחצי, היה אינטנסיבי").
 * עם AI: הוא מעריך לפי MET, המשקל והתיאור. בלי AI או בכשל: זיהוי מילות מפתח לפי טבלת MET מקומית.
 */
export interface ActEstimate { name: string; min: number; kcal: number; note: string; ai: boolean }

const SYS = `You estimate calories burned for a single physical activity a user describes in Hebrew.
Return ONLY one JSON object, no markdown:
{"name": short Hebrew activity name, "minutes": number, "kcal": integer, "note": one short Hebrew sentence with the assumptions}
Rules:
- kcal is NET calories above resting (use (MET - 1) x weight_kg x hours), because resting burn is counted separately.
- Use MET values from the Compendium of Physical Activities. Adjust for the described intensity (easy, hard, competitive, hills, etc.).
- If no duration is given, assume 60 minutes for gym training and 45 minutes otherwise, and say so in the note.
- If the text is not a physical activity, return {"name":"","minutes":0,"kcal":0,"note":"לא הבנתי איזו פעילות עשית"}.
- Be realistic; do not inflate. The result is an estimate with 15 to 25 percent error.`;

const extract = (txt: string): Record<string, unknown> | null => {
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as Record<string, unknown>; } catch { return null; }
};

export function estimateLocal(text: string, kg: number): ActEstimate | null {
  const p = parseActivity(text);
  if (!p) return null;
  const min = p.min > 0 ? p.min : p.kind.id === 'gym' ? 60 : 45;
  return { name: p.kind.name, min, kcal: kcalFor(p.kind.met, kg, min), note: p.min > 0 ? `לפי ${p.kind.name} בעצימות בינונית (MET ${p.kind.met})` : `לא צוין משך, הנחנו ${min} דקות`, ai: false };
}

export async function estimateActivity(text: string, useAi: boolean): Promise<ActEstimate | null> {
  const s = store.get();
  const kg = [...s.weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.kg ?? s.settings.profile.weightKg;
  const local = estimateLocal(text, kg);
  if (!useAi) return local;
  try {
    const p = s.settings.profile;
    const prompt = `User: ${p.sex === 'f' ? 'woman' : 'man'}, ${p.age} years old, ${kg} kg.\nActivity (Hebrew): "${text.trim()}"`;
    const r = await chatTurn([{ role: 'user', text: prompt }], { system: SYS, raw: true, web: false, deep: false, onStage: () => undefined });
    const j = extract(r.reply);
    const min = Number(j?.minutes);
    const kcal = Number(j?.kcal);
    if (j && Number.isFinite(min) && Number.isFinite(kcal) && min > 0 && kcal > 0 && String(j.name ?? '').trim()) {
      return { name: String(j.name).trim().slice(0, 40), min: Math.round(min), kcal: Math.round(kcal), note: String(j.note ?? '').slice(0, 160), ai: true };
    }
    return local;
  } catch { return local; }
}

export { KINDS };
