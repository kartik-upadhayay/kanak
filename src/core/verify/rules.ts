// What a burn scar looks like to Sentinel-2 at 20 m, from the 2025 calibration in data-pipeline/s2-explore.ts:
// fields VIIRS saw burning had median NIR 0.09, SWIR1 0.15, NBR -0.27 and a flat SWIR (SWIR1 - SWIR2 ≈ 0.01),
// while fields whose NBR collapsed with no fire seen (ploughed soil) had NIR 0.23, SWIR1 0.30 (rarely below
// 0.21), NBR -0.04, SWIR1 - SWIR2 ≈ 0.04. Char is dark across the whole infrared; soil stays bright in SWIR1.
// The SWIR1 ceiling was added after November looks showed ploughed brown soil passing the first three tests.
export const BURN = { drop: 0.15, nbr: -0.1, nir: 0.14, swir1: 0.19, swirGap: 0.03 } as const;
/** Paddy is cut when NBR falls from crop level to straw level. */
export const HARVEST = { from: 0.35, to: 0.25 } as const;

export interface Look {
  nir: number;
  swir1: number;
  swir2: number;
}

export const nbrOf = (l: Look) => (l.nir - l.swir2) / (l.nir + l.swir2);

/** Burnt since the previous clear look? */
export function looksBurnt(now: Look, prevNbr: number): boolean {
  const v = nbrOf(now);
  return prevNbr - v >= BURN.drop && v <= BURN.nbr && now.nir <= BURN.nir && now.swir1 <= BURN.swir1 && now.swir1 - now.swir2 <= BURN.swirGap;
}

export function looksHarvested(nowNbr: number, prevNbr: number): boolean {
  return prevNbr > HARVEST.from && nowNbr < HARVEST.to;
}
