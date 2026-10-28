import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildWorld } from "../src/core/world/build.ts";
import { FieldStatus, Method, simulateSeason, SEASON_DAYS, statusAt, type Season } from "../src/core/sim/season.ts";
import { dayPlan } from "../src/core/sim/dayplan.ts";
import { rankQueue } from "../src/core/risk/score.ts";
import type { OsmWindow, WindowData, World } from "../src/core/world/types.ts";

const osm = JSON.parse(readFileSync("data/osm-window.json", "utf8")) as OsmWindow;
const buyers = JSON.parse(readFileSync("data/buyers.json", "utf8")).buyers;
const real = JSON.parse(readFileSync("data/window.json", "utf8")) as WindowData;

let world: World;
let kanak: Season;
let sq: Season;
beforeAll(() => {
  world = buildWorld(osm, buyers, 2025, real);
  kanak = simulateSeason(world, "kanak");
  sq = simulateSeason(world, "status-quo");
});

describe("the world", () => {
  it("is the same every time for the same seed", () => {
    const again = buildWorld(osm, buyers, 2025, real);
    expect(again.killa.n).toBe(world.killa.n);
    expect(again.farms.length).toBe(world.farms.length);
    expect(again.farms[1234]).toEqual(world.farms[1234]);
  });

  it("puts every killa in exactly one farm, and farm acres match their killas", () => {
    let assigned = 0;
    for (let k = 0; k < world.killa.n; k++) if (world.killa.farm[k]! >= 0) assigned++;
    expect(assigned).toBe(world.killa.n);
    for (const f of world.farms.slice(0, 2000)) expect(f.acres).toBe(f.killas.length);
  });

  it("has a median holding near 0.9 ha (about 2 acres)", () => {
    const sizes = world.farms.map((f) => f.acres).sort((a, b) => a - b);
    const median = sizes[Math.floor(sizes.length / 2)]!;
    expect(median).toBeGreaterThanOrEqual(1);
    expect(median).toBeLessThanOrEqual(3);
  });

  it("ranks village propensity from real fire history when it is loaded", () => {
    const withFires = world.villages.filter((v) => v.fires !== null);
    expect(withFires.length).toBe(world.villages.length);
    const ps = world.villages.map((v) => v.propensity);
    expect(Math.min(...ps)).toBeCloseTo(0.12, 2);
    expect(Math.max(...ps)).toBeCloseTo(0.78, 2);
  });
});

describe("the season", () => {
  it("never both burns and clears a field, and nothing happens before harvest", () => {
    for (const s of [kanak, sq]) {
      for (const f of world.farms) {
        expect(s.burnt[f.id]! >= 0 && s.cleared[f.id]! >= 0).toBe(false);
        if (s.cleared[f.id]! >= 0) expect(s.cleared[f.id]!).toBeGreaterThanOrEqual(f.harvestDay);
        if (s.burnt[f.id]! >= 0) expect(s.burnt[f.id]!).toBeGreaterThanOrEqual(f.harvestDay);
      }
    }
  });

  it("never sends a centre more acres in a day than its machines can clear", () => {
    for (const s of [kanak, sq]) {
      for (let d = 0; d < SEASON_DAYS; d++) {
        const used = Array.from({ length: world.chcs.length }, () => 0);
        for (const f of world.farms) if (s.cleared[f.id] === d) used[world.villages[f.village]!.chc]! += f.acres;
        world.chcs.forEach((c, i) => expect(used[i]!).toBeLessThanOrEqual(c.capacity));
      }
    }
  });

  it("never sells more straw in a day than the buyer is built for", () => {
    const cap = world.buyers.reduce((s, b) => s + b.designTonnesPerDay, 0);
    for (let d = 0; d < SEASON_DAYS; d++) {
      let t = 0;
      for (const f of world.farms) if (kanak.cleared[f.id] === d && kanak.method[f.id] === Method.Sold) t += f.acres * 2.5;
      expect(t).toBeLessThanOrEqual(cap);
    }
  });

  it("with Kanak burns fewer acres than without, on the same draws", () => {
    expect(kanak.totals.at(-1)!.burnt).toBeLessThan(sq.totals.at(-1)!.burnt);
  });

  it("only messages and calls farmers when Kanak is running", () => {
    expect(sq.totals.reduce((s, d) => s + d.messages + d.calls, 0)).toBe(0);
    expect(kanak.totals.reduce((s, d) => s + d.messages, 0)).toBeGreaterThan(0);
  });
});

describe("the day plan and the queue", () => {
  it("schedules exactly the fields cleared that day, each once", () => {
    const d = 30;
    const plans = dayPlan(world, kanak, d);
    const planned = plans.flatMap((p) => p.jobs.map((j) => j.fid)).sort((a, b) => a - b);
    const cleared = world.farms.filter((f) => kanak.cleared[f.id] === d).map((f) => f.id);
    expect(planned).toEqual(cleared);
  });

  it("ranks only fields with straw lying or a booking, highest priority first", () => {
    const q = rankQueue(world, kanak, 26);
    for (const r of q.slice(0, 500)) {
      const st = statusAt(world, kanak, r.fid, 26);
      expect([FieldStatus.Straw, FieldStatus.Booked]).toContain(st);
    }
    for (let i = 1; i < Math.min(q.length, 500); i++) expect(q[i - 1]!.priority).toBeGreaterThanOrEqual(q[i]!.priority);
  });
});
