// The day plan behind the Dispatch screen: for one machine centre on one day, which fields its machines clear,
// in what order and when. The season run decides which fields are cleared that day; this lays them out as
// jobs: balers (20 acres a day) and Super Seeders (8 acres a day, about one acre an hour). The fields are
// swept round the centre by bearing and cut into one slice per machine, so each machine works its own
// sector, nearest field next, from 9 am.
import { Method, type Season } from "./season.ts";
import type { World } from "../world/types.ts";

export interface Job {
  fid: number;
  method: Method;
  machine: string;
  start: number;
  end: number;
}

export interface CentrePlan {
  chc: number;
  jobs: Job[];
  acres: number;
  soldTonnes: number;
  /** Acres that could be cleared that day. */
  capacity: number;
  /** Fields waiting for this centre with straw lying and no slot yet. */
  waiting: number;
}

const HOURS_PER_ACRE: Record<number, number> = { [Method.Sold]: 0.5, [Method.Seeder]: 1.2 };
const DAY_START = 9;

export function farmCentre(world: World, fid: number): [number, number] {
  const f = world.farms[fid]!;
  let x = 0;
  let y = 0;
  for (const k of f.killas) {
    x += world.killa.cx[k]!;
    y += world.killa.cy[k]!;
  }
  return [x / f.killas.length, y / f.killas.length];
}

export function dayPlan(world: World, s: Season, d: number): CentrePlan[] {
  const plans: CentrePlan[] = world.chcs.map((c) => ({ chc: c.idx, jobs: [], acres: 0, soldTonnes: 0, capacity: c.capacity, waiting: 0 }));
  const today: number[][] = world.chcs.map(() => []);
  for (const f of world.farms) {
    const chc = world.villages[f.village]!.chc;
    if (s.cleared[f.id] === d) today[chc]!.push(f.id);
    else if (s.request[f.id]! >= 0 && s.request[f.id]! <= d && (s.cleared[f.id]! < 0 || s.cleared[f.id]! > d) && (s.burnt[f.id]! < 0 || s.burnt[f.id]! > d)) plans[chc]!.waiting++;
  }
  for (const c of world.chcs) {
    const plan = plans[c.idx]!;
    for (const method of [Method.Sold, Method.Seeder]) {
      const count = method === Method.Sold ? c.balers : c.superSeeders;
      const prefix = method === Method.Sold ? "B" : "S";
      const bearing = (fid: number) => {
        const [x, y] = farmCentre(world, fid);
        return Math.atan2(y - c.y, x - c.x);
      };
      const fields = today[c.idx]!.filter((fid) => s.method[fid] === method).sort((a, b) => bearing(a) - bearing(b));
      if (!fields.length) continue;
      const total = fields.reduce((sum, fid) => sum + world.farms[fid]!.acres, 0);
      const used = Math.max(1, Math.min(count, fields.length));
      const perMachine = total / used;
      let at = 0;
      for (let m = 0; m < used; m++) {
        // This machine's slice: fields in bearing order until its share of the day's acres is reached.
        const slice: number[] = [];
        let acres = 0;
        while (at < fields.length && (acres < perMachine || m === used - 1)) {
          slice.push(fields[at]!);
          acres += world.farms[fields[at]!]!.acres;
          at++;
        }
        let pos: [number, number] = [c.x, c.y];
        let clock = DAY_START;
        while (slice.length) {
          let bi = 0;
          let bd = Infinity;
          slice.forEach((fid, i) => {
            const [x, y] = farmCentre(world, fid);
            const dd = Math.hypot(x - pos[0], y - pos[1]);
            if (dd < bd) {
              bd = dd;
              bi = i;
            }
          });
          const fid = slice.splice(bi, 1)[0]!;
          const start = clock + bd / 25_000;
          const end = start + world.farms[fid]!.acres * HOURS_PER_ACRE[method]!;
          plan.jobs.push({ fid, method, machine: `${prefix}${m + 1}`, start, end });
          plan.acres += world.farms[fid]!.acres;
          if (method === Method.Sold) plan.soldTonnes += world.farms[fid]!.acres * 2.5;
          pos = farmCentre(world, fid);
          clock = end;
        }
      }
    }
    plan.jobs.sort((a, b) => a.machine.localeCompare(b.machine, "en", { numeric: true }) || a.start - b.start);
  }
  return plans;
}

export const fmtClock = (h: number) => {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60 / 5) * 5;
  return `${String(hh + Math.floor(mm / 60)).padStart(2, "0")}:${String(mm % 60).padStart(2, "0")}`;
};
