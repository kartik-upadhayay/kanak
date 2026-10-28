import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildWorld } from "../src/core/world/build.ts";
import { simulateSeason, SEASON_DAYS, type Season } from "../src/core/sim/season.ts";
import { applyTruth, farmTruth, type FarmTruth } from "../src/core/sim/truth.ts";
import { verdict } from "../src/core/verify/check.ts";
import { looksBurnt } from "../src/core/verify/rules.ts";
import { decodePng } from "../data-pipeline/png.ts";
import type { OsmWindow, WindowData, World } from "../src/core/world/types.ts";

let world: World;
let truth: FarmTruth;
let kanak: Season;
let sq: Season;
beforeAll(() => {
  const osm = JSON.parse(readFileSync("data/osm-window.json", "utf8")) as OsmWindow;
  const buyers = JSON.parse(readFileSync("data/buyers.json", "utf8")).buyers;
  const real = JSON.parse(readFileSync("data/window.json", "utf8")) as WindowData;
  const scan = JSON.parse(readFileSync("data/s2/scan-2025.json", "utf8"));
  const land = decodePng(readFileSync("data/s2/land-2025.png"));
  world = buildWorld(osm, buyers, 2025, real);
  truth = farmTruth(world, { cell: scan.land.cell, w: land.w, h: land.h, rgba: land.rgba });
  applyTruth(world, truth);
  kanak = simulateSeason(world, "kanak", 2025, truth);
  sq = simulateSeason(world, "status-quo", 2025, truth);
});

const realDay = (fid: number) => Math.max(0, truth.burnDay[fid]!);

describe("a season grounded on Sentinel-2", () => {
  it("without Kanak burns exactly the fields the satellite saw burn, on their day", () => {
    for (const f of world.farms) {
      const b = truth.burnDay[f.id]!;
      if (b === -99 || b >= SEASON_DAYS) expect(sq.burnt[f.id]).toBe(-1);
      else expect(sq.burnt[f.id]).toBe(realDay(f.id));
    }
  });

  it("with Kanak, a field only ever burns on its real burn day, and never one that did not burn", () => {
    for (const f of world.farms) {
      if (kanak.burnt[f.id]! < 0) continue;
      expect(truth.burnDay[f.id]).not.toBe(-99);
      expect(kanak.burnt[f.id]).toBe(realDay(f.id));
    }
  });

  it("only counts a burn as prevented when the machine came before the real burn day", () => {
    let prevented = 0;
    for (const f of world.farms) {
      const b = truth.burnDay[f.id]!;
      if (b === -99 || b >= SEASON_DAYS || kanak.burnt[f.id]! >= 0) continue;
      prevented++;
      expect(kanak.cleared[f.id]).toBeGreaterThanOrEqual(0);
      expect(kanak.cleared[f.id]!).toBeLessThan(realDay(f.id));
    }
    expect(prevented).toBeGreaterThan(0);
  });
});

describe("the satellite check", () => {
  it("calls a burn on a well-seen look with a scar over a third of the field", () => {
    const looks = [
      { date: "a", day: 10, clear: 1, nbr: 0.1, burnt: 0 },
      { date: "b", day: 12, clear: 1, nbr: -0.2, burnt: 0.6 },
    ];
    expect(verdict(looks, 9).verdict).toBe("burnt");
  });

  it("calls clean only after two clear looks five days apart, and waits through cloud", () => {
    const cloudy = [{ date: "a", day: 12, clear: 0.2, nbr: 0, burnt: 0 }];
    expect(verdict(cloudy, 10).verdict).toBe("unclear");
    const twoClose = [
      { date: "a", day: 12, clear: 1, nbr: 0, burnt: 0 },
      { date: "b", day: 14, clear: 1, nbr: 0, burnt: 0 },
    ];
    expect(verdict(twoClose, 10).verdict).toBe("unclear");
    expect(verdict([...twoClose, { date: "c", day: 18, clear: 1, nbr: 0, burnt: 0 }], 10).verdict).toBe("clean");
  });

  it("tells char from ploughed soil", () => {
    // Medians from the 2025 calibration: char is dark across the infrared, soil stays bright in SWIR1.
    expect(looksBurnt({ nir: 0.09, swir1: 0.15, swir2: 0.14 }, 0.15)).toBe(true);
    expect(looksBurnt({ nir: 0.23, swir1: 0.3, swir2: 0.26 }, 0.15)).toBe(false);
  });
});
