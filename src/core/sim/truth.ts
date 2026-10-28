// What Sentinel-2 actually saw on each simulated farm's land in 2025: the harvest day and, if the farm
// burned, the burn day. Read from the 60 m land picture written by data-pipeline/s2-burnscan.ts.
import type { World } from "../world/types.ts";

export interface LandPicture {
  /** 60 m cells in the window's own projection, top row first. */
  cell: number;
  w: number;
  h: number;
  rgba: Uint8Array | Uint8ClampedArray;
}

/** A farm counts as burnt if at least this share of its land shows a burn scar. */
export const BURNT_SHARE = 0.35;

export interface FarmTruth {
  /** Real harvest day per farm, or -99 where the satellite never saw it cut. */
  harvestDay: Int16Array;
  /** Real burn day per farm, or -99 if it did not burn. */
  burnDay: Int16Array;
}

export function farmTruth(world: World, land: LandPicture): FarmTruth {
  const harvestDay = new Int16Array(world.farms.length).fill(-99);
  const burnDay = new Int16Array(world.farms.length).fill(-99);
  for (const f of world.farms) {
    const harvests: number[] = [];
    let share = 0;
    let seen = 0;
    let firstBurn = Infinity;
    for (const k of f.killas) {
      const i = Math.floor(world.killa.cx[k]! / land.cell);
      const j = Math.floor((world.height - world.killa.cy[k]!) / land.cell);
      if (i < 0 || j < 0 || i >= land.w || j >= land.h) continue;
      const o = (j * land.w + i) * 4;
      if (!land.rgba[o + 3]) continue;
      seen++;
      if (land.rgba[o]!) harvests.push(land.rgba[o]! - 16);
      if (land.rgba[o + 1]!) firstBurn = Math.min(firstBurn, land.rgba[o + 1]! - 16);
      share += land.rgba[o + 2]! / 255;
    }
    if (!seen) continue;
    if (harvests.length) harvestDay[f.id] = harvests.sort((a, b) => a - b)[Math.floor(harvests.length / 2)]!;
    if (share / seen >= BURNT_SHARE && Number.isFinite(firstBurn)) burnDay[f.id] = firstBurn;
  }
  return { harvestDay, burnDay };
}

/**
 * Moves each farm's harvest to the real one and keeps the farmer's gap to sowing. Farms the satellite never
 * saw cut keep their simulated harvest. A burn implies the field was cut by then.
 */
export function applyTruth(world: World, truth: FarmTruth) {
  for (const f of world.farms) {
    const gap = f.sowBy - f.harvestDay;
    let h = truth.harvestDay[f.id]!;
    const b = truth.burnDay[f.id]!;
    if (b !== -99 && (h === -99 || h > b)) h = b;
    if (h === -99) continue;
    // The season starts on 1 Oct (day 0); a late-September cut counts as day 0.
    f.harvestDay = Math.max(0, h);
    // Nobody plans to sow before the cut, however late the cut: at least the next day, at most 18 Nov.
    f.sowBy = Math.max(f.harvestDay + 1, Math.min(f.harvestDay + gap, 48));
  }
}
