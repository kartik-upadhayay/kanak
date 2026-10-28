// The farmer's side of Kanak: plain WhatsApp messages in Hindi or English. Templates are the offline
// fallback; phase 5 lets the language model word them and read free-text replies.
import { fmtDate, fmtNum, type Lang } from "../i18n/strings.ts";
import { HR_INCENTIVE_PER_ACRE } from "../sim/season.ts";
import type { StateCode } from "../world/types.ts";

export interface OfferInput {
  firstName: string;
  acres: number;
  harvested: Date;
  sowBy: Date;
  /** The day the message goes out; a sowing date already behind it is not quoted back to the farmer. */
  today: Date;
  state: StateCode;
  chc: string;
  buyerNear: boolean;
}

export type Choice = "sell" | "seeder" | "later";

export function offer(i: OfferInput, lang: Lang): string {
  const incentive = fmtNum(i.acres * HR_INCENTIVE_PER_ACRE, lang);
  const late = i.sowBy.getTime() < i.today.getTime();
  if (lang === "hi") {
    return [
      `नमस्ते ${i.firstName} जी, कनक से संदेश।`,
      `आपके ${i.acres} एकड़ धान की कटाई ${fmtDate(i.harvested, lang)} को हुई। ${late ? "गेहूं की बुवाई में देर हो रही है, हर हफ़्ते की देरी पैदावार घटाती है।" : `गेहूं की बुवाई ${fmtDate(i.sowBy, lang)} तक करनी है।`}`,
      `पराली जलाने की ज़रूरत नहीं, मशीन हम बुक कर देंगे:`,
      i.buyerNear ? `1  पराली बेचें: बेलर आएगा, पराली Verbio प्लांट जाएगी` : `1  पराली बेचें: अभी पास में ख़रीदार की जगह नहीं, 2 बेहतर रहेगा`,
      `2  सुपर सीडर: पराली मिट्टी में, उसी दिन बुवाई (${i.chc} केंद्र)`,
      `3  बाद में`,
      i.state === "HR" ? `खेत साफ़ रहने पर हरियाणा सरकार ₹1,200 प्रति एकड़ देती है: आपके लिए ₹${incentive}।` : `खेत साफ़ रहने पर आपको उपग्रह जाँच वाला 'न जलाने का प्रमाण' मिलेगा।`,
    ].join("\n");
  }
  return [
    `Hello ${i.firstName} ji, this is Kanak.`,
    `Your ${i.acres} acres of paddy were cut on ${fmtDate(i.harvested, lang)}. ${late ? "Wheat sowing is running late, and every week of delay costs yield." : `Wheat needs to go in by ${fmtDate(i.sowBy, lang)}.`}`,
    `No need to burn the straw. We will book the machine:`,
    i.buyerNear ? `1  Sell the straw: a baler comes, the straw goes to the Verbio plant` : `1  Sell the straw: the buyer has no room nearby right now, 2 is better`,
    `2  Super Seeder: straw goes into the soil, wheat sown the same day (${i.chc} centre)`,
    `3  Later`,
    i.state === "HR" ? `Haryana pays ₹1,200 an acre when the field stays clean: ₹${incentive} for you.` : `When the field stays clean you get a satellite-checked no-burn record.`,
  ].join("\n");
}

export function parseReply(text: string): Choice | null {
  const s = text.trim().toLowerCase();
  if (/^1\b|बेच|बेलर|sell|baler|bech/.test(s)) return "sell";
  if (/^2\b|सीडर|seeder|seed|बुवाई/.test(s)) return "seeder";
  if (/^3\b|बाद|later|baad|kal/.test(s)) return "later";
  return null;
}

export function confirm(choice: Choice, slot: Date, chc: string, operator: string, lang: Lang): string {
  if (choice === "later") {
    return lang === "hi"
      ? `ठीक है। जब तैयार हों, 1 या 2 लिखें। ${chc} केंद्र पर मशीनें अभी ख़ाली हैं।`
      : `All right. Reply 1 or 2 when you are ready. The ${chc} centre has machines free right now.`;
  }
  const what = choice === "sell" ? (lang === "hi" ? "बेलर" : "Baler") : lang === "hi" ? "सुपर सीडर" : "Super Seeder";
  return lang === "hi"
    ? `बुक हो गया। ${what}, ${fmtDate(slot, lang, true)} सुबह 9 बजे। ऑपरेटर: ${operator} (${chc} केंद्र)। कोई बदलाव हो तो यहीं लिखें।`
    : `Booked. ${what}, ${fmtDate(slot, lang, true)} at 9 am. Operator: ${operator} (${chc} centre). Reply here if anything changes.`;
}

export function satellite(state: StateCode, acres: number, checked: Date, lang: Lang): string {
  const total = fmtNum(acres * HR_INCENTIVE_PER_ACRE, lang);
  if (lang === "hi") {
    return state === "HR"
      ? `उपग्रह जाँच (Sentinel-2, ${fmtDate(checked, lang)}): खेत में जलने का निशान नहीं। ₹${total} का प्रोत्साहन आपके खाते के लिए भेज दिया गया है।`
      : `उपग्रह जाँच (Sentinel-2, ${fmtDate(checked, lang)}): खेत में जलने का निशान नहीं। आपका 'न जलाने का प्रमाण' तैयार है।`;
  }
  return state === "HR"
    ? `Satellite check (Sentinel-2, ${fmtDate(checked, lang)}): no burn scar on your field. Your ₹${total} incentive has been sent for payment.`
    : `Satellite check (Sentinel-2, ${fmtDate(checked, lang)}): no burn scar on your field. Your no-burn record is ready.`;
}
