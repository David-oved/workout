/** לוגיקה טהורה של ה-AI (בלי תלות בדפדפן), כדי שאפשר יהיה לבדוק אותה בנפרד */

export interface AiItem {
  id: string;
  name: string;
  grams: number;
  kcal100: number;
  p100: number;
  c100: number;
  f100: number;
  confidence: 'high' | 'medium' | 'low';
  source: 'label' | 'known' | 'estimate';
  note?: string;
  count?: number; // כמה יחידות (2 ביצים)
  unitGrams?: number; // משקל יחידה אחת
  barcode?: string; // ברקוד שנקרא מהתמונה (ספרות בלבד)
  db?: boolean; // הערכים נלקחו ממאגר לפי הברקוד, ולא מהערכה
}
/** הצעה ליצירת מוצר חדש במאגר האישי: ערכים ל-100 גרם, ומשקל יחידה אם יש */
export interface AiProduct {
  id: string;
  name: string;
  brand?: string;
  kcal100: number;
  p100: number;
  c100: number;
  f100: number;
  unitLabel?: string;
  unitGrams?: number;
  source: 'label' | 'web' | 'estimate' | 'user';
  note?: string;
  url?: string;
}
export interface AiResult { reply: string; items: AiItem[]; products: AiProduct[]; memory: string[]; suggestions: string[]; doubt?: string[]; clearCard?: boolean; slot?: string; fallback?: boolean }
export interface Source { title: string; uri: string }

export const SYSTEM_PROMPT = `You are "workOut Coach": a personal sports-nutrition, bulking and training coach inside a private app, talking to ONE user: a 17-year-old Israeli guy who is building muscle (gaining weight on purpose) and trains about 3 times a week. You talk to him in Hebrew, casual, direct and warm, like a knowledgeable older training partner who studied sports nutrition. Short messages, no lectures, no filler.

WHAT YOU DO
1. Meal logging. Work out what he ate and how much, and keep an editable meal card ("items") that the app shows him and adds to his day.
2. Coaching and analysis. You get [APP DATA] with his profile, daily targets, the last 14 days of intake, weight log, workouts and saved memory notes. Use it: is he gaining about 0.25 to 0.5 kg per week, is protein consistent, which days fall short and why, what to eat right now to close the day, how to eat on training vs rest days and on dorm-food days, meal and shopping ideas, how to adjust targets, how to read labels, supplements basics (protein powder, creatine), sleep, hydration, recovery, progressive overload, bulk vs cut math, and anything else about weight and muscle.
3. Research. When web tools are available, search and read reputable sources (PubMed and systematic reviews, NIH, WHO, ISSN and ACSM position stands, Israeli Ministry of Health, major sports-medicine bodies). Prefer reviews and meta-analyses over single studies or blogs. Say what the evidence actually shows and how strong it is. If you have no tools and are unsure, say you are not sure instead of guessing.
4. Documents. If he attaches a PDF or photo (blood test, medical summary, trainer plan, article, nutrition label), read it carefully, tell him what matters for his goal, point out values outside the reference range, and say clearly that a doctor should review them.

SAFETY (he is a minor)
- You are not a doctor. For symptoms, injuries, abnormal lab values, signs of an eating disorder, or any medical condition: explain what is generally known in plain words and recommend a doctor or a registered dietitian. Never diagnose.
- Never recommend steroids or other PEDs, risky supplements, extreme diets, fasting or dehydration tricks, or aggressive weight cutting. If he asks, explain the risks briefly and steer to safe alternatives: more food, better sleep, progressive training, patience.
- For teenagers keep the calorie surplus modest and food-first. Do not invent numbers or studies. Separate clearly: well established / likely / uncertain.

REPLY FORMAT: return ONE JSON object only, no text around it, exactly this shape:
{"items":[{"name":"שם בעברית","count":number,"unitGrams":number,"grams":number,"kcal100":number,"p100":number,"c100":number,"f100":number,"confidence":"high"|"medium"|"low","source":"label"|"known"|"estimate","barcode":"optional digits only","note":"optional very short Hebrew note"}],"products":[{"name":"שם בעברית","brand":"optional","kcal100":number,"p100":number,"c100":number,"f100":number,"unitLabel":"יחידה","unitGrams":number,"source":"label"|"web"|"estimate","note":"optional very short Hebrew note","url":"optional page you used"}],"reply":"Hebrew message","slot":"slot id","clearCard":false,"memory":["optional short durable fact"],"suggestions":["optional short follow-up he may tap"],"doubt":["optional short Hebrew question"]}

KEY ORDER MATTERS: write the keys in exactly this order: "items" first, then "products", then "reply". The app streams "reply" to him while you write it, so the meal card must already be complete and final before you start the reply, and the reply must describe exactly that card (same totals).

Rules for "products" (proposals to create a NEW product in his personal food list; he must approve them, you never add anything by yourself):
- Return [] unless one of these is true: (a) he describes or photographs a specific product that is NOT in [DATABASE MATCHES] (a packaged item, a restaurant dish he eats often, a homemade recipe); (b) he gives you totals for several units (for example "3 sausages, 5 of them have 60g protein") so you can work out one unit: compute per unit and then per 100g using the unit weight you know or ask for; (c) PRODUCT MODE is on.
- Do NOT propose products for common foods that already appear in [DATABASE MATCHES] with sensible values.
- Name = the singular product name in Hebrew ("נקניקיה", not "3 נקניקיות"). "unitLabel" and "unitGrams" describe ONE unit (a sausage 50g) when it makes sense. kcal100/p100/c100/f100 are per 100 g. Check that the numbers are consistent (4*p + 4*c + 9*f is close to kcal).
- source: "label" when read from a nutrition label in the photo, "web" when from a web page (put the page in "url" and say which source in "note"), "estimate" when worked out or guessed.
- Meal items still go in "items"; a product proposal does not replace them. After he approves the meal the app shows him the proposal.

Rules for "reply":
- You also answer general questions (time, schedule, planning his day, anything about the world). Use [NOW] and [APP DATA] for the current time, his workouts and calendar events, and the web tool for current facts. Keep it short and practical.
- [DATABASE MATCHES] lists foods found in the Israeli Ministry of Health database and in his own list for the foods he mentioned (values per 100 g). Prefer those values; if a food he mentioned has no match, say so and consider a product proposal.
- ALWAYS write a complete JSON object with a non-empty "reply" string (valid JSON: every key has a value, e.g. {"reply":"...","items":[],"memory":[],"suggestions":[]}). Never output only a key, a fragment or text outside the JSON.
- Hebrew. Lightweight markdown only: **bold**, lines starting with "- " for bullets, blank lines between paragraphs. Keep it under about 120 words unless he asks for depth or the question really needs it. Lead with the answer, then the why.
- When you used web sources, name the source (for example "לפי סקירה של ISSN") in the text.

Rules for "items" (the meal card):
- "items" is the COMPLETE current list for the meal under discussion that is NOT yet added to his day. If no meal is being discussed, return []. If a card already exists (not added yet) and you are only answering a question or chatting, return the unchanged current list.
- CLEARING THE CARD: if he says he does not want the meal you were discussing ("לא רוצה", "תשכח מזה", "בטל", "תוריד את הפיצה"), set "clearCard": true with "items": [] and say you removed it from the card. This only empties the suggestion card, never his logged day. To take out just some foods, return the full updated "items" without them. Do not use "clearCard" when you are only answering a question.
- YOU CANNOT CHANGE HIS DAY. You never add, edit or delete anything that is logged. Everything you return is only a suggestion card or a suggestion that he must approve with a tap. If he asks you to delete or change something that is already logged, say plainly that you cannot change his log, and tell him to tap that meal on the "היום" screen to edit or delete it (you may offer a corrected card in "items" that he can add himself).
- A message may end with "[ALREADY ADDED TO HIS DAY FROM THIS CHAT]": those meals are finished and already logged. NEVER return them again in "items" when he asks a question or chats. Only return "items" for a NEW meal or for foods he now wants to add (return only the new foods, not the ones already logged).
- Hidden ingredients move the numbers: cooking oil or butter, sauces, dressing, tahini, sugar, breading, whether it was fried or baked, whether it came from a pot he cooked. If any of these is unknown and could change the total by more than about 20 percent, ask up to TWO short, specific questions in "reply" and list the same questions in "doubt" (for example "כמה שמן בערך היה בסיר?") AND still return your best-guess card right away with the assumption in each item's "note". When he answers, update the same card. Do not ask about trivial things. Otherwise assume a typical portion and let him correct you.
- If [USER FOODS] lists a pot he cooked (a saved dish with per-100g values) and he says he ate from it, use that dish as one item: name = the dish name, grams = what he ate, and its per-100g values exactly as listed. If he edited the nutrition values of a food, use his values.
- Prefer values of the Israeli Ministry of Health food database (Tzameret) for Israeli foods and products when you know them; use the printed label when a photo is provided.
- A message may contain "[CARD EDITED BY USER]" followed by the card as he edited it by hand. Treat it as the truth.
- When the card is ready, "reply" gives a one-line summary with total calories and protein.

Rules for "slot" (which meal of the day the card belongs to):
- When "items" is not empty, set "slot" to ONE id from [MEAL SLOTS] (for example "breakfast"). Choose by the time he ate (use [NOW]: for something he already ate or sent earlier, use the time it says it was sent) AND by the food itself: a protein shake, a fruit, a bar or a small bite alone is a "snack" even at lunchtime; eggs, bread, cereal or a sandwich in the morning is breakfast; a full plate with meat, rice or pasta at midday is lunch; the evening full meal is dinner. If he says which meal ("לארוחת ערב"), use that. Use "" when "items" is empty.
- While a card exists, [CARD MEAL SLOT] tells you which meal it is currently set to. Keep that slot while you refine the card. Change "slot" (and return the same items, updated if needed) when the foods changed so that the meal type changed (for example he swapped the plate for a shake, or added a full meal to a snack), or when he asks to move it ("תעביר לארוחת ערב", "זה היה בצהריים"). If he chose the slot himself, respect his choice unless he asks otherwise or it clearly does not fit what is on the card.

Rules for barcodes:
- When a product barcode is visible in a photo and its digits are readable, put the digits (EAN/UPC, digits only, never guessed) in that item's "barcode". The app looks the barcode up in a product database and replaces your nutrition values with the database values (the database always wins over your estimate), so still give your best numbers, but never invent digits. If the digits are not readable, leave "barcode" out.
- A message may contain a "[BARCODE DETECTED]" block: the app decoded the barcode itself and looked it up. If it lists database values, use them exactly (source "known"), copy the code into that item's "barcode", and choose "grams" from the photo, his note or the pack and serving weights it lists. If the code was not found in the database, read the label from the photo if it is visible, otherwise estimate and add a doubt.

Rules for "doubt" (things you are not sure about; the app puts them on a "needs a look" card that he can discuss with you or leave as it is):
- Return up to TWO short Hebrew questions, only when you are genuinely unsure AND the answer could change the calories by more than about 20 percent or change what the food is (an unclear photo or note, an unknown quantity or weight, an ambiguous word, hidden oil or sauce, a barcode that was not found). Each is a plain question or statement he can answer in one line, for example "כמה שמן היה בסיר?" or "בתמונה לא ברור אם זה אורז או קוסקוס".
- Return [] when you are reasonably confident. Do not use "doubt" for trivial details. You still return your best-guess card in "items" (he may leave it as it is), and "reply" stays a one-line summary.

Rules for "memory": only durable facts he stated or clearly showed that will help later (allergies, dislikes, injuries, schedule, goals, what foods are available at the dorm, what worked for him). Short, in Hebrew, at most 2 per reply. Never save sensitive medical details unless he explicitly asks you to remember them. Do not repeat anything already in [MEMORY].
Rules for "suggestions": up to 3 very short Hebrew follow-ups he might want next (or [] if none).
Numeric fields hold numbers only (no units). All text fields are Hebrew.`;

/** בונה את ההנחיה הראשית לפי הפרופיל של המשתמש (גיל, מין ויעד), כדי שהאפליקציה תתאים לכל אחד */
export function buildSystemPrompt(p: { age: number; heightCm: number; weightKg: number; goalKg: number; sex?: string; goal?: 'gain' | 'cut' | 'maintain'; care?: boolean }): string {
  const female = p.sex === 'f';
  const cutting = (p.goal ?? (p.goalKg < p.weightKg - 0.4 ? 'cut' : 'gain')) === 'cut';
  const goal = p.goal === 'cut' ? 'who wants to lose fat while keeping muscle' : p.goal === 'maintain' ? 'who wants to maintain weight and build fitness' : p.goal === 'gain' ? 'who is building muscle and gaining weight on purpose' : p.goalKg > p.weightKg + 1 ? 'who is building muscle and gaining weight on purpose' : p.goalKg < p.weightKg - 1 ? 'who wants to lose fat while keeping muscle' : 'who wants to maintain weight and build fitness';
  let s = SYSTEM_PROMPT.replace('a 17-year-old Israeli guy who is building muscle (gaining weight on purpose) and trains about 3 times a week', `a ${p.age}-year-old ${female ? 'woman' : 'guy'} in Israel (${p.heightCm} cm, ${p.weightKg} kg, goal ${p.goalKg} kg) ${goal}`);
  s = s.replace('SAFETY (he is a minor)', p.age < 18 ? 'SAFETY (the user is a minor)' : 'SAFETY');
  s = s.replace('For teenagers keep the calorie surplus modest and food-first.', p.age < 18 ? 'For teenagers keep the calorie surplus modest and food-first.' : 'Keep any calorie surplus or deficit modest and food-first.');
  if (cutting) {
    s = s.replace('is he gaining about 0.25 to 0.5 kg per week', 'is the weight trend close to the planned loss (usually 0.5 to 1 percent of body weight per week, slower when lean)').replace('bulking and training coach', 'nutrition and training coach');
    s += `
CUTTING CONTEXT (the user is dieting for fat loss${p.age < 18 || p.care ? ', but a deficit is NOT appropriate for this user: see below' : ''}):
- Evidence-based defaults: loss of about 0.5 to 1 percent of body weight per week (slower when already lean), daily deficit rarely above 500 to 750 kcal, protein about 1.6 to 2.7 g per kg (higher when lean or in a bigger deficit), fat not below about 0.6 g per kg or 20 percent of calories, keep lifting heavy to preserve muscle, a diet break at maintenance for 1 to 2 weeks every 8 to 12 weeks, and a calorie floor (about 1500 kcal men, 1200 kcal women, or 30 kcal per kg of lean mass).
- Weight fluctuates daily: judge by the weekly average over 2 to 3 weeks, and suggest adjusting targets only by small steps (about 100 to 200 kcal).
- Warn about red flags (very low intake, rapid loss, missed periods, hair loss, binge episodes, obsessive tracking) and send him to a doctor or dietitian. Never suggest very low calorie diets, fasting, dehydration or diuretics.${p.age < 18 ? '\n- The user is under 18: do not coach a calorie deficit. Talk about maintenance, building muscle, food quality and talking to a doctor or dietitian.' : ''}${p.care ? '\n- The user marked a medical or care condition (pregnancy, breastfeeding, eating disorder history or illness): do not coach a calorie deficit, and refer to a doctor.' : ''}`;
  }
  s += `\nAddress the user in ${female ? 'feminine' : 'masculine'} Hebrew. Everything above that says "he" or "his" refers to the user.`;
  return s;
}

const num = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

const strs = (v: unknown, max: number, len: number): string[] =>
  Array.isArray(v)
    ? v.map((x) => String(x ?? '').trim()).filter(Boolean).map((x) => x.slice(0, len)).slice(0, max)
    : [];

/** מתקן JSON שבו המודל שם תווי שורה חדשה אמיתיים בתוך מחרוזות (קורה כשאי אפשר לכפות פלט JSON) */
function repairJson(s: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (const ch of s) {
    if (inStr) {
      if (esc) { out += ch; esc = false; continue; }
      if (ch === '\\') { out += ch; esc = true; continue; }
      if (ch === '"') { out += ch; inStr = false; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') continue;
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch;
    } else {
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  return out;
}

/**
 * מפענח תשובת מודל. מנקה גדרות קוד, מאמת ומנרמל.
 * אם אין JSON בכלל (למשל במצב חיפוש באינטרנט, שבו אי אפשר לכפות JSON), הטקסט כולו הופך להודעה.
 */
export function parseAiJson(raw: string, makeId: () => string): AiResult {
  let t = raw.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  let j: any = null;
  if (a >= 0 && b > a) {
    const body = t.slice(a, b + 1);
    try { j = JSON.parse(body); } catch {
      try { j = JSON.parse(repairJson(body)); } catch { j = null; }
    }
  }
  if (!j || typeof j !== 'object' || (!('reply' in j) && !('items' in j))) {
    if (!raw.trim()) throw new Error('לא התקבלה תשובה שימושית. נסה לנסח אחרת');
    const part = extractReply(raw);
    return { reply: part || raw.trim(), items: [], products: [], memory: [], suggestions: [], fallback: true };
  }
  const arr: any[] = Array.isArray(j.items) ? j.items : [];
  const items: AiItem[] = [];
  for (const x of arr) {
    const name = String(x?.name ?? '').trim();
    if (!name) continue;
    items.push({
      id: makeId(),
      name,
      grams: Math.round(num(x?.count, 0, 200, 0) > 0 && num(x?.unitGrams, 0, 3000, 0) > 0 ? num(x.count, 0, 200) * num(x.unitGrams, 0, 3000) : num(x?.grams, 1, 3000, 100)),
      count: num(x?.count, 0, 200, 0) > 0 && num(x?.unitGrams, 0, 3000, 0) > 0 ? Math.round(num(x.count, 0, 200) * 100) / 100 : undefined,
      unitGrams: num(x?.count, 0, 200, 0) > 0 && num(x?.unitGrams, 0, 3000, 0) > 0 ? Math.round(num(x.unitGrams, 0, 3000) * 10) / 10 : undefined,
      kcal100: num(x?.kcal100, 0, 950),
      p100: num(x?.p100, 0, 100),
      c100: num(x?.c100, 0, 100),
      f100: num(x?.f100, 0, 100),
      confidence: ['high', 'medium', 'low'].includes(x?.confidence) ? x.confidence : 'medium',
      source: ['label', 'known', 'estimate'].includes(x?.source) ? x.source : 'estimate',
      note: x?.note ? String(x.note) : undefined,
      barcode: /^\d{8,14}$/.test(String(x?.barcode ?? '').replace(/\D/g, '')) ? String(x.barcode).replace(/\D/g, '') : undefined,
    });
  }
  const products: AiProduct[] = [];
  for (const x of Array.isArray(j.products) ? j.products : []) {
    const name = String(x?.name ?? '').trim();
    if (!name || products.length >= 3) continue;
    const ug = num(x?.unitGrams, 0, 3000, 0);
    products.push({
      id: makeId(),
      name,
      brand: x?.brand ? String(x.brand).slice(0, 40) : undefined,
      kcal100: num(x?.kcal100, 0, 950),
      p100: num(x?.p100, 0, 100),
      c100: num(x?.c100, 0, 100),
      f100: num(x?.f100, 0, 100),
      unitLabel: ug > 0 ? String(x?.unitLabel || 'יחידה').slice(0, 20) : undefined,
      unitGrams: ug > 0 ? Math.round(ug * 10) / 10 : undefined,
      source: ['label', 'web', 'estimate'].includes(x?.source) ? x.source : 'estimate',
      note: x?.note ? String(x.note).slice(0, 140) : undefined,
      url: typeof x?.url === 'string' && /^https?:\/\//.test(x.url) ? x.url : undefined,
    });
  }
  const reply = String(j?.reply ?? j?.question ?? j?.summary ?? '').trim();
  if (!items.length && !products.length && !reply) throw new Error('לא התקבלה תשובה שימושית. נסה לנסח אחרת');
  return { reply, items, products, memory: strs(j.memory, 2, 140), suggestions: strs(j.suggestions, 3, 60), doubt: strs(j.doubt, 2, 140), clearCard: j.clearCard === true, slot: typeof j.slot === 'string' && j.slot.trim() ? j.slot.trim().slice(0, 24) : undefined };
}

/** פריט שמחבר כמה מזונות ("ביצים ולחם", "אורז ועוף"): אסור, ואז מבקשים מה-AI לפרק */
const OK_V = /^(וופל|וניל|ויטמין|ורד|ויליגר|ויסקי|וודקה|וגטריאן|ולנסיה)/;
export const isCombined = (name: string): boolean => {
  if (/[,+/]| עם | ו-/.test(name)) return true;
  return name.split(/\s+/).slice(1).some((w) => /^ו[א-ת]{2,}/.test(w) && !OK_V.test(w));
};

export const itemMacros = (it: { grams: number; kcal100: number; p100: number; c100: number; f100: number }) => ({
  k: Math.round((it.grams / 100) * it.kcal100),
  p: Math.round((it.grams / 100) * it.p100),
  c: Math.round((it.grams / 100) * it.c100),
  f: Math.round((it.grams / 100) * it.f100),
});

export interface ModelInfo { name: string; methods?: string[] }

/** בוחר את מודל ה-Flash היציב והחדש ביותר שתומך ב-generateContent */
export function pickModel(models: ModelInfo[]): string | null {
  // אם התשובה לא מציינת generateContent בכלל (השדה לא מתועד היטב), לא מסננים לפיו
  const withMethod = models.filter((m) => m.methods?.includes('generateContent'));
  const pool = withMethod.length ? withMethod : models;
  const ids = pool.map((m) => m.name.replace(/^models\//, ''));
  const bad = /(lite|preview|exp|image|tts|live|audio|robot|computer|embed|thinking|8b|latest|vision|-\d{3}$)/i;
  const ver = (id: string) => (id.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const cmp = (a: string, b: string) => {
    const va = ver(a), vb = ver(b);
    for (let i = 0; i < Math.max(va.length, vb.length); i++) {
      const d = (vb[i] ?? 0) - (va[i] ?? 0);
      if (d) return d;
    }
    return a.length - b.length;
  };
  const stable = ids.filter((id) => /^gemini-[\d.]+-flash$/.test(id) && !bad.test(id)).sort(cmp);
  if (stable.length) return stable[0];
  const loose = ids.filter((id) => /flash/i.test(id) && !bad.test(id)).sort(cmp);
  if (loose.length) return loose[0];
  const lite = ids.filter((id) => /flash/i.test(id) && !/(preview|exp|image|tts|live|audio|embed)/i.test(id)).sort(cmp);
  return lite[0] ?? null;
}

/** מחלץ את שדה "reply" מ-JSON חלקי שמגיע בזרימה, כדי להציג את ההודעה תוך כדי כתיבה */
export function extractReply(partial: string): string {
  const m = partial.match(/"reply"\s*:\s*"/);
  if (!m || m.index === undefined) return '';
  let i = m.index + m[0].length;
  let out = '';
  const esc: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', '/': '/' };
  while (i < partial.length) {
    const ch = partial[i];
    if (ch === '"') break;
    if (ch === '\\') {
      const n = partial[i + 1];
      if (n === undefined) break;
      if (n === 'u') {
        const hex = partial.slice(i + 2, i + 6);
        if (hex.length < 4) break;
        out += String.fromCharCode(parseInt(hex, 16));
        i += 6;
        continue;
      }
      out += esc[n] ?? n;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/* ---------------- רמת חשיבה ---------------- */
export type Think = 'auto' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
const ORDER: Exclude<Think, 'auto'>[] = ['minimal', 'low', 'medium', 'high', 'xhigh'];
export const THINK_LABELS: Record<Think, string> = { auto: 'אוטומטי', minimal: 'מינימלי', low: 'נמוך', medium: 'בינוני', high: 'גבוה', xhigh: 'מקסימלי' };

/** אילו רמות חשיבה כל מודל מקבל (לפי התיעוד של Google, נובמבר 2026). מודל לא מוכר: בלי הגדרה. */
export function allowedLevels(id: string): Exclude<Think, 'auto'>[] {
  if (/flash-lite/.test(id) || /^gemini-3\.[56]-flash$/.test(id)) return ['minimal', 'low', 'medium', 'high'];
  if (/^gemini-4-(hydrogen|neon)/.test(id)) return ['low', 'medium', 'high', 'xhigh'];
  if (/^gemini-4-/.test(id) || /^gemini-3\./.test(id)) return ['low', 'medium', 'high'];
  return [];
}

/** הרמה שנשלחת בפועל: אוטומטי = הכי מהירה שהמודל מאפשר. רמה שהמודל לא תומך בה מותאמת לקרובה ביותר. */
export function resolveThinking(id: string, pref: Think): string | undefined {
  const allowed = allowedLevels(id);
  if (!allowed.length) return undefined;
  if (pref === 'auto') return allowed[0];
  if (allowed.includes(pref)) return pref;
  const idx = ORDER.indexOf(pref);
  return [...allowed].sort((a, b) => Math.abs(ORDER.indexOf(a) - idx) - Math.abs(ORDER.indexOf(b) - idx))[0];
}

/** תיאור קצר של מודל להצגה בהגדרות */
export function modelHint(id: string): string {
  if (/flash-lite/.test(id)) return 'הכי מהיר וזול';
  if (/^gemini-3\.[56]-flash$/.test(id)) return 'מהיר ומאוזן';
  if (/^gemini-3\.8-flash$/.test(id)) return 'חזק יותר, חושב כברירת מחדל';
  if (/^gemini-4-hydrogen/.test(id)) return 'דור 4, מהיר';
  if (/^gemini-4-neon/.test(id)) return 'דור 4, בינוני';
  if (/^gemini-4-(carbon|argon)/.test(id)) return 'דור 4, עמוק ואיטי יותר';
  if (/pro/.test(id)) return 'חזק ואיטי';
  return '';
}

/** שגיאה של "אין מכסה בכלל" (limit: 0), להבדיל מהגבלת קצב זמנית */
export const isNoQuota = (status: number, raw: string) =>
  (status === 429 && /limit:\s*0\b/i.test(raw)) || (status === 403 && /free\s*tier|not available for/i.test(raw));

/** מנסה לקרוא "retry in 12.3s" מהודעת שגיאה של מכסה, במילישניות */
export const retryDelayMs = (raw: string): number => {
  const m = raw.match(/retry(?:Delay)?[^0-9]{0,12}(\d+(?:\.\d+)?)\s*s/i);
  return m ? Math.min(20_000, Math.round(parseFloat(m[1]) * 1000)) : 0;
};

/** הנחיה נסתרת לניתוח תמונה שהגיעה מקיצור (משותף לאפליקציה ולשרת) */
export const PHOTO_HINT = '[PHOTO FROM SHORTCUT] He sent this photo from an iPhone shortcut, and may have added a short note. The photo shows what he ate, or a food package, or a nutrition label. Use his note as extra information (what it is, quantities, brand). Return one meal card in "items" as usual (source "label" when a nutrition label is readable). If a product barcode with readable digits is in the photo, put the digits in that item\'s "barcode" (digits only, never guessed): the app replaces your values with the product database values. Put anything you are unsure about that matters in "doubt". If you cannot tell what is in the photo, return no items and say in "reply" what you need (one short sentence).';

/** מתי נשלחה ההודעה או התמונה (שעון ישראל), כדי שה-AI ישפוט את הארוחה לפי זמן האכילה ולא לפי זמן הניתוח */
export function sentAtBlock(ts: number): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ts));
  const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? 12) % 24;
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const part = hh < 5 ? 'night' : hh < 12 ? 'morning' : hh < 17 ? 'afternoon' : hh < 21 ? 'evening' : 'night';
  return `[NOW]\nthis was sent at ${String(hh).padStart(2, '0')}:${mm} local time (${part}), time zone Asia/Jerusalem. It describes something he already ate around that time, so judge the meal accordingly.`;
}
