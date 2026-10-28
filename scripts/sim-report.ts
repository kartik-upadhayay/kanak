// Builds the world, grounds it on the Sentinel-2 land picture, runs both policies and prints the season
// totals. `npx tsx scripts/sim-report.ts`
import { readFileSync } from "node:fs";
import { buildWorld } from "../src/core/world/build.ts";
import { simulateSeason, SOW_DEADLINE_DAY, SEASON_DAYS } from "../src/core/sim/season.ts";
import { applyTruth, farmTruth } from "../src/core/sim/truth.ts";
import { decodePng } from "../data-pipeline/png.ts";
import type { OsmWindow, WindowData } from "../src/core/world/types.ts";

const osm = JSON.parse(readFileSync("data/osm-window.json", "utf8")) as OsmWindow;
const buyers = JSON.parse(readFileSync("data/buyers.json", "utf8")).buyers;
const real = JSON.parse(readFileSync("data/window.json", "utf8")) as WindowData;
const scan = JSON.parse(readFileSync("data/s2/scan-2025.json", "utf8"));
const land = decodePng(readFileSync("data/s2/land-2025.png"));

let t = performance.now();
const world = buildWorld(osm, buyers, 2025, real);
const truth = farmTruth(world, { cell: scan.land.cell, w: land.w, h: land.h, rgba: land.rgba });
applyTruth(world, truth);
const acres = world.farms.reduce((s, f) => s + f.acres, 0);
const realBurners = world.farms.filter((f) => truth.burnDay[f.id] !== -99);
const realHarvest = world.farms.filter((f) => truth.harvestDay[f.id] !== -99).length;
console.log(`world: ${world.farms.length} farms, ${acres} acres, built and grounded in ${(performance.now() - t).toFixed(0)} ms`);
console.log(`satellite truth: harvest seen on ${realHarvest} farms; ${realBurners.length} farms (${realBurners.reduce((s, f) => s + f.acres, 0)} acres) burned`);

for (const policy of ["status-quo", "kanak"] as const) {
  t = performance.now();
  const s = simulateSeason(world, policy, 2025, truth);
  const end = s.totals[SEASON_DAYS - 1]!;
  console.log(
    `${policy.padEnd(10)} burnt ${end.burnt} acres (${((100 * end.burnt) / acres).toFixed(1)}%) · cleared by 15 Nov ${s.totals[SOW_DEADLINE_DAY]!.cleared} · sold ${Math.round(end.soldTonnes)} t · messages ${s.totals.reduce((a, d) => a + d.messages, 0)} · calls ${s.totals.reduce((a, d) => a + d.calls, 0)} · ${(performance.now() - t).toFixed(0)} ms`,
  );
}
