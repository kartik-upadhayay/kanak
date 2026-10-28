// One paddy season, day by day, on the simulated farms. Two policies on the same seed:
//  - "status-quo": farmers who already know the machine route book it themselves and are served first come,
//    first served (how i-Khet and phone-a-friend booking work today); the rest burn once their patience runs out.
//  - "kanak": the same farms and machines, but Kanak messages every farmer at harvest, the call-first list
//    gets a phone call before a likely burn, and machines are given to the nearest deadline first.
// With satellite truth (src/core/sim/truth.ts) the status quo is simply 2025 as Sentinel-2 saw it: the
// fields that really burned burn on their real day and no others. Kanak then has to reach a real burner
// with a machine before that day to stop the fire; who it calls is decided by its own priority ranking,
// not by knowing who will burn. Everything here is a simulation and is labelled as such where shown.
import { hashSeed, rng } from "../world/rng.ts";
import type { World } from "../world/types.ts";
import type { FarmTruth } from "./truth.ts";
import { fieldRisk } from "../risk/score.ts";

export type Policy = "kanak" | "status-quo";

export const SEASON_START_UTC = Date.UTC(2025, 9, 1);
export const SEASON_DAYS = 61;
/** 15 Nov: PAU's last date for timely wheat sowing. */
export const SOW_DEADLINE_DAY = 45;
export const STRAW_TONNES_PER_ACRE = 2.5;
export const BUYER_RADIUS_M = 45_000;
export const HR_INCENTIVE_PER_ACRE = 1200;

export const MESSAGE_REACH = 0.85;
export const MESSAGE_ACCEPT = 0.75;
export const CALL_ACCEPT = 0.5;
/** Phone calls a centre's field officer can make in a day from the call-first list. */
export const CALLS_PER_CENTRE = 25;

export const FieldStatus = { Standing: 0, Straw: 1, Booked: 2, Cleared: 3, Burnt: 4 } as const;
export type FieldStatus = (typeof FieldStatus)[keyof typeof FieldStatus];

export const Method = { None: 0, Sold: 1, Seeder: 2 } as const;
export type Method = (typeof Method)[keyof typeof Method];

export interface DayTotals {
  day: number;
  standing: number;
  straw: number;
  booked: number;
  cleared: number;
  burnt: number;
  soldTonnes: number;
  seederAcres: number;
  messages: number;
  calls: number;
}

export interface Season {
  policy: Policy;
  /** True when the run is grounded on satellite truth. */
  grounded: boolean;
  contact: Int16Array;
  call: Int16Array;
  request: Int16Array;
  cleared: Int16Array;
  burnt: Int16Array;
  method: Uint8Array;
  totals: DayTotals[];
}

export function simulateSeason(world: World, policy: Policy, seed = 2025, truth: FarmTruth | null = null): Season {
  const n = world.farms.length;
  const s: Season = {
    policy,
    grounded: truth !== null,
    contact: new Int16Array(n).fill(-1),
    call: new Int16Array(n).fill(-1),
    request: new Int16Array(n).fill(-1),
    cleared: new Int16Array(n).fill(-1),
    burnt: new Int16Array(n).fill(-1),
    method: new Uint8Array(n),
    totals: [],
  };
  const { contact, call, request, cleared, burnt, method } = s;
  const plannedBurn = new Int16Array(n).fill(-1);
  const deadlineDecided = new Uint8Array(n);
  // Same draws for both policies, so the only difference between runs is the policy.
  const r = rng(hashSeed(seed, "season"));
  const draws = world.farms.map(() => ({ reach: r(), accept: r(), call: r(), burn: r(), deadlineBurn: r() }));
  const realBurn = (fid: number) => (truth && truth.burnDay[fid] !== -99 ? Math.max(0, truth.burnDay[fid]!) : -1);

  const byHarvest: number[][] = Array.from({ length: SEASON_DAYS }, () => []);
  for (const f of world.farms) byHarvest[Math.min(SEASON_DAYS - 1, Math.max(0, f.harvestDay))]!.push(f.id);
  const queues: number[][] = world.chcs.map(() => []);
  const chcOf = (fid: number) => world.villages[world.farms[fid]!.village]!.chc;
  const propensity = (fid: number) => world.villages[world.farms[fid]!.village]!.propensity;

  const buyerDist = world.villages.map((v) =>
    world.buyers.length ? Math.min(...world.buyers.map((b) => Math.hypot(b.x - v.x, b.y - v.y))) : Infinity,
  );
  const buyerDaily = world.buyers.reduce((sum, b) => sum + b.designTonnesPerDay, 0);
  const messagesOn = new Int32Array(SEASON_DAYS);
  const callsOn = new Int32Array(SEASON_DAYS);

  const enqueue = (fid: number, d: number) => {
    request[fid] = d;
    queues[chcOf(fid)]!.push(fid);
  };

  for (let d = 0; d < SEASON_DAYS; d++) {
    for (const fid of byHarvest[d] ?? []) {
      const f = world.farms[fid]!;
      const dr = draws[fid]!;
      const burner = realBurn(fid) >= 0;
      if (policy === "kanak") {
        contact[fid] = d;
        messagesOn[d]!++;
      }
      if (truth) {
        // Grounded: a field that did not burn in 2025 went the machine route; a field that burned did not,
        // unless Kanak's message lands and the farmer takes it up.
        if (!burner) enqueue(fid, d);
        else if (policy === "kanak" && dr.reach < MESSAGE_REACH && dr.accept < MESSAGE_ACCEPT) enqueue(fid, d);
        continue;
      }
      if (f.aware) {
        enqueue(fid, d);
        continue;
      }
      if (policy === "kanak" && dr.reach < MESSAGE_REACH && dr.accept < MESSAGE_ACCEPT) {
        enqueue(fid, d);
        continue;
      }
      plannedBurn[fid] = d + f.patience;
    }

    // Kanak's call-first list: each centre's officer calls the highest-priority fields with straw lying and
    // no booking. Priority is Kanak's own ranking, which does not know who will burn.
    if (policy === "kanak") {
      const lists: { fid: number; p: number }[][] = world.chcs.map(() => []);
      for (const f of world.farms) {
        const fid = f.id;
        if (request[fid]! >= 0 || call[fid]! >= 0 || cleared[fid]! >= 0 || burnt[fid]! >= 0 || f.harvestDay > d) continue;
        const risk = fieldRisk(world, s, fid, d);
        if (risk) lists[chcOf(fid)]!.push({ fid, p: risk.priority });
      }
      for (const list of lists) {
        list.sort((a, b) => b.p - a.p || a.fid - b.fid);
        for (const { fid } of list.slice(0, CALLS_PER_CENTRE)) {
          call[fid] = d;
          callsOn[d]!++;
          if (draws[fid]!.call < CALL_ACCEPT) {
            plannedBurn[fid] = -1;
            enqueue(fid, d);
          }
        }
      }
    }

    // Burns happen before the day's machines go out.
    for (const f of world.farms) {
      const fid = f.id;
      if (burnt[fid]! >= 0 || cleared[fid]! >= 0) continue;
      if (truth) {
        if (realBurn(fid) === d) {
          burnt[fid] = d;
          const q = queues[chcOf(fid)]!;
          const at = q.indexOf(fid);
          if (at >= 0) q.splice(at, 1);
        }
        continue;
      }
      if (plannedBurn[fid] !== d || request[fid]! >= 0) continue;
      if (draws[fid]!.burn < propensity(fid)) burnt[fid] = d;
      else enqueue(fid, d);
    }

    let buyerLeft = buyerDaily;
    for (const c of world.chcs) {
      const q = queues[c.idx]!;
      if (policy === "kanak") {
        // Kanak's own priority (deadline pressure plus the model's area risk) decides who gets today's machines.
        const pr = new Map(q.map((fid) => [fid, fieldRisk(world, s, fid, d)?.priority ?? 0]));
        q.sort((a, b) => pr.get(b)! - pr.get(a)! || world.farms[a]!.sowBy - world.farms[b]!.sowBy || a - b);
      } else {
        q.sort((a, b) => request[a]! - request[b]! || a - b);
      }
      let baler = c.balers * 20;
      let seeder = c.superSeeders * 8;
      const waiting: number[] = [];
      for (const fid of q) {
        if (burnt[fid]! >= 0) continue;
        const f = world.farms[fid]!;
        const tonnes = f.acres * STRAW_TONNES_PER_ACRE;
        if (buyerDist[f.village]! <= BUYER_RADIUS_M && buyerLeft >= tonnes && baler >= f.acres) {
          baler -= f.acres;
          buyerLeft -= tonnes;
          cleared[fid] = d;
          method[fid] = Method.Sold;
        } else if (seeder >= f.acres) {
          seeder -= f.acres;
          cleared[fid] = d;
          method[fid] = Method.Seeder;
        } else if (!truth && d >= f.sowBy && !deadlineDecided[fid]) {
          // Still waiting on the day the field should be sown: some strike the match, the rest sow late.
          deadlineDecided[fid] = 1;
          if (draws[fid]!.deadlineBurn < propensity(fid)) burnt[fid] = d;
          else waiting.push(fid);
        } else {
          waiting.push(fid);
        }
      }
      queues[c.idx] = waiting;
    }
  }

  s.totals = Array.from({ length: SEASON_DAYS }, (_, d) => dayTotals(world, s, d, messagesOn[d]!, callsOn[d]!));
  return s;
}

export function statusAt(world: World, s: Season, fid: number, d: number): FieldStatus {
  if (d < world.farms[fid]!.harvestDay) return FieldStatus.Standing;
  if (s.burnt[fid]! >= 0 && d >= s.burnt[fid]!) return FieldStatus.Burnt;
  if (s.cleared[fid]! >= 0 && d >= s.cleared[fid]!) return FieldStatus.Cleared;
  if (s.request[fid]! >= 0 && d >= s.request[fid]!) return FieldStatus.Booked;
  return FieldStatus.Straw;
}

function dayTotals(world: World, s: Season, d: number, messages: number, calls: number): DayTotals {
  const t: DayTotals = { day: d, standing: 0, straw: 0, booked: 0, cleared: 0, burnt: 0, soldTonnes: 0, seederAcres: 0, messages, calls };
  for (const f of world.farms) {
    const st = statusAt(world, s, f.id, d);
    if (st === FieldStatus.Standing) t.standing += f.acres;
    else if (st === FieldStatus.Straw) t.straw += f.acres;
    else if (st === FieldStatus.Booked) t.booked += f.acres;
    else if (st === FieldStatus.Burnt) t.burnt += f.acres;
    else {
      t.cleared += f.acres;
      if (s.method[f.id] === Method.Sold) t.soldTonnes += f.acres * STRAW_TONNES_PER_ACRE;
      else t.seederAcres += f.acres;
    }
  }
  return t;
}

export function dayToDate(d: number): Date {
  return new Date(SEASON_START_UTC + d * 86_400_000);
}
