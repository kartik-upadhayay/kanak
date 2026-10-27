// Simulated farmer names: common first names and surnames of the region, paired at random, each with
// its Devanagari spelling for the Hindi screens. Nobody in the demo is a real person.
import { pick, type Rng } from "./rng.ts";

type Name = readonly [en: string, hi: string];

const PB_MEN: Name[] = [
  ["Gurpreet", "गुरप्रीत"], ["Harjinder", "हरजिंदर"], ["Balwinder", "बलविंदर"], ["Sukhdev", "सुखदेव"], ["Jaswant", "जसवंत"],
  ["Kuldeep", "कुलदीप"], ["Manjit", "मनजीत"], ["Satnam", "सतनाम"], ["Paramjit", "परमजीत"], ["Gurdev", "गुरदेव"],
  ["Amarjit", "अमरजीत"], ["Jagtar", "जगतार"], ["Lakhwinder", "लखविंदर"], ["Harpal", "हरपाल"], ["Mohinder", "मोहिंदर"],
  ["Rajinder", "राजिंदर"], ["Baljit", "बलजीत"], ["Darshan", "दर्शन"],
];
const PB_WOMEN: Name[] = [["Manpreet", "मनप्रीत"], ["Jaspreet", "जसप्रीत"], ["Harpreet", "हरप्रीत"], ["Surinder", "सुरिंदर"], ["Kulwant", "कुलवंत"], ["Paramjeet", "परमजीत"]];
const PB_SURNAMES: Name[] = [
  ["Sandhu", "संधू"], ["Sidhu", "सिद्धू"], ["Gill", "गिल"], ["Dhillon", "ढिल्लों"], ["Brar", "बराड़"], ["Mann", "मान"],
  ["Grewal", "ग्रेवाल"], ["Virk", "विर्क"], ["Chahal", "चहल"], ["Dhaliwal", "धालीवाल"], ["Bains", "बैंस"], ["Cheema", "चीमा"],
];
const HR_MEN: Name[] = [
  ["Rajbir", "राजबीर"], ["Jagdish", "जगदीश"], ["Om Prakash", "ओम प्रकाश"], ["Dharampal", "धर्मपाल"], ["Sunil", "सुनील"],
  ["Naresh", "नरेश"], ["Satbir", "सतबीर"], ["Ramesh", "रमेश"], ["Suresh", "सुरेश"], ["Joginder", "जोगिंदर"],
  ["Krishan", "कृष्ण"], ["Mahabir", "महाबीर"], ["Ishwar", "ईश्वर"], ["Rajesh", "राजेश"],
];
const HR_WOMEN: Name[] = [["Sunita", "सुनीता"], ["Santosh", "संतोष"], ["Kamlesh", "कमलेश"], ["Bimla", "बिमला"]];
const HR_SURNAMES: Name[] = [
  ["Dhull", "ढुल"], ["Malik", "मलिक"], ["Sheoran", "श्योराण"], ["Redhu", "रेढू"], ["Punia", "पूनिया"], ["Saini", "सैनी"],
  ["Kundu", "कुंडू"], ["Lather", "लाठर"], ["Nain", "नैन"], ["Jaglan", "जागलान"], ["Mor", "मोर"], ["Chahal", "चहल"],
];
const SINGH: Name = ["Singh", "सिंह"];
const KAUR: Name = ["Kaur", "कौर"];

export interface PersonName {
  en: string;
  hi: string;
  firstEn: string;
  firstHi: string;
}

const join = (parts: Name[]): PersonName => ({
  en: parts.map((p) => p[0]).join(" "),
  hi: parts.map((p) => p[1]).join(" "),
  firstEn: parts[0]![0],
  firstHi: parts[0]![1],
});

export function ownerName(r: Rng, state: "PB" | "HR"): PersonName {
  const woman = r() < 0.12;
  if (state === "PB") {
    return woman ? join([pick(r, PB_WOMEN), KAUR]) : join([pick(r, PB_MEN), SINGH, pick(r, PB_SURNAMES)]);
  }
  return woman ? join([pick(r, HR_WOMEN), pick(r, HR_SURNAMES)]) : join([pick(r, HR_MEN), pick(r, HR_SURNAMES)]);
}
