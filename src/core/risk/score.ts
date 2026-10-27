// 72-hour burn risk for one field, from what Kanak can actually observe: how long the straw has lain,
// how close the farmer's sowing date is, whether a machine is booked, and the village's burn history.
// Rule-based v0; phase 1 swaps the history term for VIIRS fire counts and fits the weights on 2022–24.
import { FieldStatus, statusAt, type Season } from "../sim/season.ts";
import { clamp } from "../world/rng.ts";
import type { World } from "../world/types.ts";

export type Reason =
  | { key: "reason.lying"; n: number }
  | { key: "reason.sow"; n: number }
  | { key: "reason.sowPast" }
  | { key: "reason.noBooking" }
  | { key: "reason.history" };

export interface Risk {
  fid: number;
  p: number;
  reasons: Reason[];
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
  const p = clamp(v.propensity * (0.4 * pressure + 0.6 * stall) * (booked ? 0.35 : 1), 0, 0.99);

  const reasons: Reason[] = [];
  if (!booked) reasons.push({ key: "reason.noBooking" });
  if (lying >= 1) reasons.push({ key: "reason.lying", n: lying });
  if (left <= 0) reasons.push({ key: "reason.sowPast" });
  else if (left <= 7) reasons.push({ key: "reason.sow", n: left });
  if (v.propensity >= 0.5) reasons.push({ key: "reason.history" });
  return { fid, p, reasons };
}

export function rankQueue(world: World, s: Season, d: number): Risk[] {
  const out: Risk[] = [];
  for (const f of world.farms) {
    const r = fieldRisk(world, s, f.id, d);
    if (r) out.push(r);
  }
  return out.sort((a, b) => b.p - a.p || a.fid - b.fid);
}

/** Expected acres burning within 72 h, per village. */
export function villageRisk(world: World, s: Season, d: number): Float32Array {
  const acres = new Float32Array(world.villages.length);
  for (const f of world.farms) {
    const r = fieldRisk(world, s, f.id, d);
    if (r) acres[f.village]! += r.p * f.acres;
  }
  return acres;
}
