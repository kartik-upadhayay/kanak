// Builds the world, runs both policies and prints the season totals. `npx tsx scripts/sim-report.ts`
import { readFileSync } from "node:fs";
import { buildWorld } from "../src/core/world/build.ts";
import { simulateSeason, SOW_DEADLINE_DAY, SEASON_DAYS } from "../src/core/sim/season.ts";
import type { OsmWindow } from "../src/core/world/types.ts";

const osm = JSON.parse(readFileSync("data/osm-window.json", "utf8")) as OsmWindow;
const buyers = JSON.parse(readFileSync("data/buyers.json", "utf8")).buyers;

let t = performance.now();
const world = buildWorld(osm, buyers);
const built = performance.now() - t;
const acres = world.farms.reduce((s, f) => s + f.acres, 0);
console.log(`world: ${world.killa.n} killas · ${world.farms.length} farms · ${acres} acres · ${world.villages.length} villages · ${world.chcs.length} CHCs · built in ${built.toFixed(0)} ms`);
console.log(`machines: ${world.chcs.reduce((s, c) => s + c.superSeeders, 0)} Super Seeders, ${world.chcs.reduce((s, c) => s + c.balers, 0)} baler sets`);

for (const policy of ["status-quo", "kanak"] as const) {
  t = performance.now();
  const s = simulateSeason(world, policy);
  const end = s.totals[SEASON_DAYS - 1]!;
  const atDeadline = s.totals[SOW_DEADLINE_DAY]!;
  console.log(
    `${policy.padEnd(10)} burnt ${end.burnt} acres (${((100 * end.burnt) / acres).toFixed(1)}%) · cleared by 15 Nov ${atDeadline.cleared} · sold ${Math.round(end.soldTonnes)} t · seeder ${end.seederAcres} acres · messages ${s.totals.reduce((a, d) => a + d.messages, 0)} · calls ${s.totals.reduce((a, d) => a + d.calls, 0)} · ${(performance.now() - t).toFixed(0)} ms`,
  );
}
