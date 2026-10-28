// Scores the reply reader on eval/replies.json against the language model and the offline keyword parser.
// Writes eval/replies.md. `npx tsx eval/run-replies.ts`
import { readFileSync, writeFileSync } from "node:fs";
import { parseReply } from "../src/core/messages/templates.ts";

process.loadEnvFile(".env.local");
const { readReply } = await import("../server/llm.ts");

type Case = { text: string; choice: string; dayOffset: number | null };
const { cases } = JSON.parse(readFileSync("eval/replies.json", "utf8")) as { cases: Case[] };
const offer = { acres: 4, harvested: "2025-10-23", sowBy: "2025-11-04", state: "HR" as const, centre: "Dogal", buyerNear: true };

let choiceOk = 0;
let dayOk = 0;
let dayCases = 0;
let keywordOk = 0;
const ms: number[] = [];
const misses: string[] = [];
const models = new Map<string, number>();
for (const c of cases) {
  // The keyword parser only knows sell / seeder / later; questions and unclear count as right when it returns null.
  const kw = parseReply(c.text);
  if ((kw ?? "none") === c.choice || (kw === null && (c.choice === "question" || c.choice === "unclear"))) keywordOk++;
  try {
    const r = await readReply({ text: c.text, lang: "hi", today: "Saturday 25 Oct 2025", offer });
    ms.push(r.ms);
    models.set(r.model, (models.get(r.model) ?? 0) + 1);
    if (r.choice === c.choice) choiceOk++;
    else misses.push(`- "${c.text}": expected ${c.choice}, got ${r.choice}`);
    if (c.dayOffset !== null) {
      dayCases++;
      if (r.dayOffset === c.dayOffset) dayOk++;
      else misses.push(`- "${c.text}": expected day +${c.dayOffset}, got ${r.dayOffset ?? "none"}`);
    }
  } catch (e) {
    misses.push(`- "${c.text}": error ${e instanceof Error ? e.message.slice(0, 80) : e}`);
  }
  // Gemini's free tier allows about 15 requests a minute; stay under it so the score measures reading, not quota.
  await new Promise((res) => setTimeout(res, 4500));
}
ms.sort((a, b) => a - b);
const lines = [
  "# Reply reader: evaluation",
  "",
  `${cases.length} farmer replies (eval/replies.json): Devanagari Hindi, Roman Hinglish and English. Today is Saturday 25 Oct 2025.`,
  "",
  "| Reader | Choice right | Day right (where a day was given) | Median time |",
  "|---|---|---|---|",
  `| Language model (${[...models.keys()].join(", ")}) | ${choiceOk}/${cases.length} | ${dayOk}/${dayCases} | ${((ms[Math.floor(ms.length / 2)] ?? 0) / 1000).toFixed(1)} s |`,
  `| Offline keyword parser | ${keywordOk}/${cases.length} | not attempted | instant |`,
  "",
  misses.length ? "Misses:" : "No misses.",
  "",
  ...misses,
  "",
];
writeFileSync("eval/replies.md", lines.join("\n"));
console.log(lines.join("\n"));
