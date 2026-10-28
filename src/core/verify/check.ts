// The satellite check that releases an incentive. For one field, every Sentinel-2 look after the machine's
// visit is summarised as: how much of the field was clear of cloud, its mean NBR, and the share of its
// pixels that turned into a burn scar since their previous clear look (rules.ts). Then:
//   burnt   - any well-seen look shows a scar over a third of the field or more
//   clean   - two well-seen looks at least five days apart, both without a scar
//   unclear - otherwise (cloud, smoke, or not enough looks yet): wait for the next pass
export interface LookStat {
  date: string;
  day: number;
  /** Share of the field's pixels the satellite saw clearly. */
  clear: number;
  /** Mean NBR over the clear pixels. */
  nbr: number;
  /** Share of the clear pixels that look newly burnt. */
  burnt: number;
}

export type Verdict = "clean" | "burnt" | "unclear";

export const WELL_SEEN = 0.6;
export const SCAR_SHARE = 0.35;
export const CLEAN_SHARE = 0.1;

export function verdict(looks: LookStat[], fromDay: number): { verdict: Verdict; decisive: LookStat[] } {
  const after = looks.filter((l) => l.day >= fromDay && l.clear >= WELL_SEEN);
  const scar = after.find((l) => l.burnt >= SCAR_SHARE);
  if (scar) return { verdict: "burnt", decisive: [scar] };
  const clean = after.filter((l) => l.burnt < CLEAN_SHARE);
  if (clean.length >= 2 && clean.at(-1)!.day - clean[0]!.day >= 5) return { verdict: "clean", decisive: [clean[0]!, clean.at(-1)!] };
  return { verdict: "unclear", decisive: [] };
}
