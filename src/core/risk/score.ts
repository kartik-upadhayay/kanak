// Who to call first. A field's priority combines two things:
//  - area risk: the trained model's chance that VIIRS sees a fire within this field's 2 km cell in the next
//    72 hours (data/model.json; real fires and weather), or, without real data, the village's propensity;
//  - the field's own pressure, which only Kanak knows: how long the straw has lain, how close the farmer's
//    sowing date is, and whether a machine is already booked.
import { FieldStatus, statusAt, type Season } from "../sim/season.ts";
import { clamp } from "../world/rng.ts";
import type { World } from "../world/types.ts";

export type Reason =
  | { key: "reason.lying"; n: number }
  | { key: "reason.sow"; n: number }
  | { key: "reason.sowPast" }
  | { key: "reason.noBooking" }
  | { key: "reason.area"; n: number }
  | { key: "reason.fires"; n: number }
  | { key: "reason.history" };

export interface Risk {
  fid: number;
  /** 0–1, the ranking key. */
  priority: number;
  /** Model chance of a fire in the field's 2 km cell within 72 h, or null without real data. */
  area: number | null;
  reasons: Reason[];
}

/** Model area risk for a farm on a replay day, if the real data covers that day. */
export function areaRisk(world: World, fid: number, d: number): number | null {
  const real = world.real;
  const cell = world.riskCellOfFarm[fid]!;
  if (!real || cell < 0 || d < 0 || d >= real.risk.byDay.length) return null;
  return real.risk.byDay[d]![cell]!;
}

/** Fires seen in a village in the three seasons before the replay, from VIIRS. */
export function villageFiresBefore(world: World, village: number): number | null {
  const v = world.villages[village]!;
  const seasons = world.real?.seasons;
  if (!v.fires || !seasons) return null;
  return [2022, 2023, 2024].reduce((s, y) => s + (v.fires![seasons.indexOf(y)] ?? 0), 0);
}

export function fieldRisk(world: World, s: Season, fid: number, d: number): Risk | null {
  const st = statusAt(world, s, fid, d);
  if (st !== FieldStatus.Straw && st !== FieldStatus.Booked) return null;
  const f = world.farms[fid]!;
  const v = world.villages[f.village]!;
  const lying = d - f.harvestDay;
  const left = f.sowBy - d;
  const booked = st === FieldStatus.Booked;
  const pressure = 1 / (1 + Math.exp((left - 3) / 1.6));
  const stall = booked ? 0.12 : clamp((lying + 1) / 4, 0, 1);
  const area = areaRisk(world, fid, d);
  const areaTerm = area === null ? v.propensity : clamp(area / 0.4, 0, 1);
  const priority = clamp((0.5 * areaTerm + 0.5 * (0.4 * pressure + 0.6 * stall)) * (booked ? 0.35 : 1), 0, 0.99);

  const reasons: Reason[] = [];
  if (!booked) reasons.push({ key: "reason.noBooking" });
  if (lying >= 1) reasons.push({ key: "reason.lying", n: lying });
  if (left <= 0) reasons.push({ key: "reason.sowPast" });
  else if (left <= 7) reasons.push({ key: "reason.sow", n: left });
  if (area !== null && area >= 0.2) reasons.push({ key: "reason.area", n: Math.round(area * 100) });
  const past = villageFiresBefore(world, f.village);
  if (past !== null) {
    if (past >= 20) reasons.push({ key: "reason.fires", n: past });
  } else if (v.propensity >= 0.5) reasons.push({ key: "reason.history" });
  return { fid, priority, area, reasons };
}

export function rankQueue(world: World, s: Season, d: number): Risk[] {
  const out: Risk[] = [];
  for (const f of world.farms) {
    const r = fieldRisk(world, s, f.id, d);
    if (r) out.push(r);
  }
  return out.sort((a, b) => b.priority - a.priority || a.fid - b.fid);
}

/** Acres of straw per village weighted by priority: where the next 72 hours' trouble is. */
export function villageRisk(world: World, s: Season, d: number): Float32Array {
  const acres = new Float32Array(world.villages.length);
  for (const f of world.farms) {
    const r = fieldRisk(world, s, f.id, d);
    if (r) acres[f.village]! += r.priority * f.acres;
  }
  return acres;
}
