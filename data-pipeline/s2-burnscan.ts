// Season scan of the demo window with Sentinel-2 at 20 m. Walks every clear date in order and, per pixel,
// compares each clear look with the previous one:
//   harvest: NBR falls from crop level (> 0.35) to below 0.25
//   burn:    NBR falls by 0.12 or more to char level (≤ 0.03) with dark NIR (≤ 0.24)
// Clouds, shadows and no-data are skipped using the scene classification band.
// Outputs data/s2/scan-<season>.bin (Int16 harvest day, Int16 burn day; -1 = never) + .json header,
// and a QA picture data/s2/qa-<season>.png with VIIRS detections marked.
// Checkpoints after every date, so an interrupted run resumes. `npx tsx data-pipeline/s2-burnscan.ts 2025`
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { WINDOW } from "../src/core/geo/window.ts";
import { CLEAR_SCL, gridFor, nbr, readBand, RES, searchScenes, toUtm, type Scene } from "../src/core/verify/s2.ts";
import { encodePng } from "./png.ts";

const season = Number(process.argv[2] ?? 2025);
export const RULES = { harvestFrom: 0.35, harvestTo: 0.25, burnDrop: 0.12, burnNbr: 0.03, burnNir: 0.24 };

const { west, south, east, north } = WINDOW.bbox;
const grid = gridFor(west, south, east, north);
const n = grid.w * grid.h;
const dayOf = (iso: string) => Math.round((Date.parse(iso) - Date.parse(`${season}-10-01`)) / 86_400_000);

const scenes = await searchScenes([west, south, east, north], `${season}-09-20`, `${season}-12-05`, 40);
const dates = [...new Set(scenes.map((s) => s.date))];
mkdirSync("data/s2", { recursive: true });
const ckFile = `data/s2/checkpoint-${season}.bin`;
const ckMeta = `data/s2/checkpoint-${season}.json`;

let prevNbr = new Float32Array(n).fill(NaN);
let harvest = new Int16Array(n).fill(-1);
let burn = new Int16Array(n).fill(-1);
let done: string[] = [];
if (existsSync(ckFile) && existsSync(ckMeta)) {
  const buf = readFileSync(ckFile);
  prevNbr = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + n * 4));
  harvest = new Int16Array(buf.buffer.slice(buf.byteOffset + n * 4, buf.byteOffset + n * 6));
  burn = new Int16Array(buf.buffer.slice(buf.byteOffset + n * 6, buf.byteOffset + n * 8));
  done = JSON.parse(readFileSync(ckMeta, "utf8")).done;
  console.log(`resuming after ${done.length} dates`);
}

async function readTile(s: Scene, nir: Float32Array, s2: Float32Array, scl: Float32Array) {
  await readBand(s.hrefs.scl, grid, scl, 1, 0, true);
  await readBand(s.hrefs.nir08, grid, nir, s.scale, s.offset);
  await readBand(s.hrefs.swir22, grid, s2, s.scale, s.offset);
}

for (const date of dates) {
  if (done.includes(date)) continue;
  const t = performance.now();
  const nir = new Float32Array(n).fill(NaN);
  const s2 = new Float32Array(n).fill(NaN);
  const scl = new Float32Array(n).fill(NaN);
  await Promise.all(scenes.filter((s) => s.date === date).map((s) => readTile(s, nir, s2, scl)));
  const d = dayOf(date);
  let clear = 0;
  let newBurn = 0;
  let newHarvest = 0;
  for (let i = 0; i < n; i++) {
    if (!CLEAR_SCL.has(scl[i]!) || !(nir[i]! > 0) || !(s2[i]! > 0)) continue;
    clear++;
    const v = nbr(nir[i]!, s2[i]!);
    const p = prevNbr[i]!;
    if (!Number.isNaN(p)) {
      if (harvest[i] === -1 && p > RULES.harvestFrom && v < RULES.harvestTo) {
        harvest[i] = d;
        newHarvest++;
      }
      if (burn[i] === -1 && p - v >= RULES.burnDrop && v <= RULES.burnNbr && nir[i]! <= RULES.burnNir) {
        burn[i] = d;
        newBurn++;
      }
    }
    prevNbr[i] = v;
  }
  done.push(date);
  writeFileSync(ckFile, Buffer.concat([Buffer.from(prevNbr.buffer), Buffer.from(harvest.buffer), Buffer.from(burn.buffer)]));
  writeFileSync(ckMeta, JSON.stringify({ done }));
  console.log(
    `${date} (day ${d}): clear ${((100 * clear) / n).toFixed(0)}%, new harvest ${((newHarvest * RES * RES) / 4047).toFixed(0)} acres, new burn ${((newBurn * RES * RES) / 4047).toFixed(0)} acres, ${((performance.now() - t) / 1000).toFixed(0)} s`,
  );
}

// Drop speckle: a burnt pixel needs at least 3 burnt neighbours (a field of 0.4 ha is ~10 pixels).
const clean = new Int16Array(burn);
for (let y = 1; y < grid.h - 1; y++)
  for (let x = 1; x < grid.w - 1; x++) {
    const i = y * grid.w + x;
    if (burn[i] === -1) continue;
    let nb = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && burn[i + dy * grid.w + dx]! >= 0) nb++;
    if (nb < 3) clean[i] = -1;
  }

writeFileSync(`data/s2/scan-${season}.bin`, Buffer.concat([Buffer.from(harvest.buffer), Buffer.from(clean.buffer)]));
const burntPx = clean.reduce((s, v) => s + (v >= 0 ? 1 : 0), 0);
const harvestPx = harvest.reduce((s, v) => s + (v >= 0 ? 1 : 0), 0);
writeFileSync(
  `data/s2/scan-${season}.json`,
  JSON.stringify({ season, grid, res: RES, crs: "EPSG:32643", rules: RULES, dates: done, layout: "Int16 harvestDay[w*h], Int16 burnDay[w*h]; day 0 = 1 Oct; -1 = never" }, null, 1),
);
console.log(`burnt ${((burntPx * RES * RES) / 4047).toFixed(0)} acres, harvested ${((harvestPx * RES * RES) / 4047).toFixed(0)} acres`);

// QA picture at full resolution: grey = last NBR, green = harvested, red = burnt, yellow = VIIRS detection.
const rgba = new Uint8Array(n * 4);
for (let i = 0; i < n; i++) {
  const g = Number.isNaN(prevNbr[i]!) ? 0 : Math.max(0, Math.min(255, (prevNbr[i]! + 0.2) * 300));
  let c = [g, g, g];
  if (harvest[i]! >= 0) c = [g * 0.5, Math.min(255, g * 0.5 + 90), g * 0.5];
  if (clean[i]! >= 0) c = [230, 40, 30];
  rgba.set([c[0]!, c[1]!, c[2]!, 255], i * 4);
}
const fires = JSON.parse(readFileSync(`data/firms/fires-${season}.json`, "utf8")).rows as number[][];
for (const [lat, lon] of fires) {
  if (lon! < west || lon! > east || lat! < south || lat! > north) continue;
  const [x, y] = toUtm(lon!, lat!);
  const gx = Math.floor((x - grid.x0) / RES);
  const gy = Math.floor((grid.y1 - y) / RES);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const X = gx + dx;
      const Y = gy + dy;
      if (X >= 0 && Y >= 0 && X < grid.w && Y < grid.h && (Math.abs(dx) === 2 || Math.abs(dy) === 2)) rgba.set([255, 220, 0, 255], (Y * grid.w + X) * 4);
    }
}
writeFileSync(`data/s2/qa-${season}.png`, encodePng(grid.w, grid.h, rgba));
console.log(`QA picture: data/s2/qa-${season}.png`);
