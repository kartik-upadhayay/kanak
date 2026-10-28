// Writes the daily burnt-acre series of both season runs (grounded on Sentinel-2) as a script the video page can
// load from file://. `npx tsx scripts/export-video-data.ts <out.js>`
import { readFileSync, writeFileSync } from "node:fs";
import { buildWorld } from "../src/core/world/build.ts";
import { simulateSeason } from "../src/core/sim/season.ts";
import { applyTruth, farmTruth } from "../src/core/sim/truth.ts";
import { decodePng } from "../data-pipeline/png.ts";
import type { OsmWindow, WindowData } from "../src/core/world/types.ts";

const out = process.argv[2] ?? "video-data.js";
const world = buildWorld(
  JSON.parse(readFileSync("data/osm-window.json", "utf8")) as OsmWindow,
  JSON.parse(readFileSync("data/buyers.json", "utf8")).buyers,
  2025,
  JSON.parse(readFileSync("data/window.json", "utf8")) as WindowData,
);
const scan = JSON.parse(readFileSync("data/s2/scan-2025.json", "utf8"));
const land = decodePng(readFileSync("data/s2/land-2025.png"));
const truth = farmTruth(world, { cell: scan.land.cell, w: land.w, h: land.h, rgba: land.rgba });
applyTruth(world, truth);
const sq = simulateSeason(world, "status-quo", 2025, truth);
const kanak = simulateSeason(world, "kanak", 2025, truth);
const data = { without: sq.totals.map((d) => d.burnt), with: kanak.totals.map((d) => d.burnt) };
writeFileSync(out, `window.SERIES = ${JSON.stringify(data)};\n`);
console.log(`wrote ${out}: without ${data.without.at(-1)}, with ${data.with.at(-1)}`);
