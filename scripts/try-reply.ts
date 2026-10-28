// Tries the reply reader on a few farmer replies. `npx tsx scripts/try-reply.ts`
process.loadEnvFile(".env.local");
const { readReply } = await import("../server/llm.ts");

const offer = { acres: 4, harvested: "2025-10-22", sowBy: "2025-11-04", state: "HR" as const, centre: "Dogal", buyerNear: true };
for (const text of ["2 वाला, कल सुबह भेज दो", "super seeder kitne ka padega?", "abhi nahi, baad mein dekhenge", "Please send the baler on Friday", "पैसा कब मिलेगा?"]) {
  try {
    const r = await readReply({ text, lang: "hi", today: "Saturday 25 Oct 2025", offer });
    console.log(`${text}\n  -> ${r.choice}, day +${r.dayOffset ?? "-"}, ${r.model} ${r.ms} ms\n  ${r.answer}`);
  } catch (e) {
    console.log(`${text}\n  !! ${e instanceof Error ? e.message : e}`);
  }
}
