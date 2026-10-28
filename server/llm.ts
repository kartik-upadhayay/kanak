// Reads a farmer's free-text reply to Kanak's offer (Hindi, Hinglish or English) and words a short answer.
// Gemini first, OpenRouter's free models as the fallback, each with a timeout; the caller falls back to the
// keyword parser if both fail. The model only ever sees the offer it is replying to and a fixed list of
// facts, so it cannot promise what the scheme does not give.
import { z } from "zod";

export const ReplySchema = z.object({
  choice: z.enum(["sell", "seeder", "later", "question", "unclear"]),
  /** When the farmer wants the machine, in their words turned into a day offset from today (0 = today), if said. */
  dayOffset: z.number().int().min(0).max(14).nullable(),
  /** One or two short sentences back to the farmer, in the language they wrote in. */
  answer: z.string().max(400),
});
export type Reply = z.infer<typeof ReplySchema>;

export interface ReplyRequest {
  text: string;
  lang: "hi" | "en";
  /** The replay's today, e.g. "Saturday 25 Oct 2025", so "kal" and "Friday" resolve. */
  today: string;
  offer: { acres: number; harvested: string; sowBy: string; state: "PB" | "HR"; centre: string; buyerNear: boolean };
}

const FACTS = [
  "Kanak is a free messaging service that books existing government-subsidised machines and straw buyers for farmers.",
  "Option 1: sell the straw. A baler from the custom hiring centre bales it; the Verbio CBG plant at Bhutal Kalan buys it. Only offer this if buyerNear is true.",
  "Option 2: Super Seeder. It mixes the straw into the soil and sows wheat the same day. Machines are rented from the custom hiring centre at the centre's subsidised rate; it is not free.",
  "Option 3: later.",
  "Haryana pays Rs 1,200 per acre for straw managed without burning, after a satellite check shows no burn scar. Punjab has no cash incentive; there the farmer gets a satellite-checked no-burn record.",
  "Never promise money, dates or machines beyond these facts. Never threaten fines. If you do not know, say a field officer will call.",
];

const SYSTEM = `You read one WhatsApp reply from a paddy farmer to Kanak's offer and return JSON only.
Facts you may use:
${FACTS.map((f) => `- ${f}`).join("\n")}
Classify the reply: "sell" (option 1), "seeder" (option 2), "later" (option 3 or not now), "question" (asks something), "unclear".
If the farmer both asks a question and asks for a machine or a day, classify the machine ("sell" or "seeder") and answer the question in the same reply.
dayOffset: if they say when (aaj = 0, kal = 1, parson = 2, a weekday = days from today), else null.
answer: write it in the script named by answerIn, at most two short sentences, warm and plain. For sell/seeder confirm you are booking the slot; for later say they can reply 1 or 2 any time; for a question answer only from the facts.`;

const JSON_SCHEMA = {
  type: "object",
  properties: {
    choice: { type: "string", enum: ["sell", "seeder", "later", "question", "unclear"] },
    dayOffset: { type: "integer", nullable: true },
    answer: { type: "string" },
  },
  required: ["choice", "dayOffset", "answer"],
};

async function withTimeout<T>(p: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctl = new AbortController();
  const id = setTimeout(() => ctl.abort(), ms);
  try {
    return await p(ctl.signal);
  } finally {
    clearTimeout(id);
  }
}

async function gemini(user: string, key: string, model: string): Promise<string> {
  return withTimeout(async (signal) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: JSON_SCHEMA },
      }),
    });
    const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message?: string } };
    const text = j.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!res.ok || !text) throw new Error(`gemini ${model}: ${j.error?.message ?? res.status}`);
    return text;
  }, 8000);
}

async function openrouter(user: string, key: string, model: string): Promise<string> {
  return withTimeout(async (signal) => {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${SYSTEM}\nReturn exactly: {"choice": ..., "dayOffset": ..., "answer": ...}` },
          { role: "user", content: user },
        ],
      }),
    });
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
    const text = j.choices?.[0]?.message?.content;
    if (!res.ok || !text) throw new Error(`openrouter ${model}: ${j.error?.message ?? res.status}`);
    return text;
  }, 12000);
}

export async function readReply(req: ReplyRequest): Promise<Reply & { model: string; ms: number }> {
  // Small models drift into Roman Hinglish; name the script to answer in.
  const script = /[ऀ-ॿ]/.test(req.text)
    ? "Devanagari Hindi"
    : /\b(hai|nahi|kal|aaj|bhej|karo|kitne|wala|ji|paisa)\b/i.test(req.text)
      ? "Roman-script Hinglish"
      : "English";
  const user = JSON.stringify({ today: req.today, offer: req.offer, farmerWrote: req.text.slice(0, 600), answerIn: script });
  const t0 = Date.now();
  const tries: [string, () => Promise<string>][] = [];
  const g = process.env.GEMINI_API_KEY;
  const o = process.env.OPENROUTER_API_KEY;
  if (g) for (const m of (process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite,gemini-3.8-flash").split(",")) tries.push([m, () => gemini(user, g, m)]);
  if (o) for (const m of (process.env.OPENROUTER_MODELS ?? "google/gemma-4-31b-it:free").split(",")) tries.push([m, () => openrouter(user, o, m)]);
  const errors: string[] = [];
  for (const [model, run] of tries) {
    try {
      const raw = await run();
      const parsed = ReplySchema.parse(JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim()));
      return { ...parsed, model, ms: Date.now() - t0 };
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(errors.join(" | ") || "no language model configured");
}
