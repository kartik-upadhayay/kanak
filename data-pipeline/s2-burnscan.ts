// Season scan of the demo window from the cached Sentinel-2 bands (data-pipeline/s2-cache.ts). Walks the clear
// dates in order and, per 20 m pixel, records the first harvest and the first burn (rules in
// src/core/verify/rules.ts), skipping cloud, shadow and no-data with the scene classification band.
// Outputs:
//   data/s2/land-<season>.png  the window at 60 m in the app's own projection: R = harvest day + 16,
//                              G = burn day + 16 (0 = never / unknown), B = burnt share of the cell × 255
//   data/s2/scan-<season>.json header, totals and the agreement with VIIRS
//   data/s2/qa-<season>.png    full-resolution QA picture with VIIRS detections marked
// `npx tsx data-pipeline/s2-burnscan.ts 2025`
import { readFileSync, writeFileSync } from "node:fs";
import { unproject, WINDOW, WINDOW_SIZE_M } from "../src/core/geo/window.ts";
import { CLEAR_SCL, RES, toUtm, type Grid } from "../src/core/verify/s2.ts";
import { BURN, HARVEST, looksBurnt, looksHarvested } from "../src/core/verify/rules.ts";
import { encodePng } from "./png.ts";

const season = Number(process.argv[2] ?? 2025);
const meta = JSON.parse(readFileSync(`data/s2/cache/grid-${season}.json`, "utf8")) as { grid: Grid; bands: string[]; dates: string[] };
const { grid } = meta;
const n = grid.w * grid.h;
const B = Object.fromEntries(meta.bands.map((b, i) => [b, i])) as Record<string, number>;
const dayOf = (iso: string) => Math.round((Date.parse(iso) - Date.parse(`${season}-10-01`)) / 86_400_000);

const prevNbr = new Float32Array(n).fill(NaN);
const harvest = new Int16Array(n).fill(-99);
const burn = new Int16Array(n).fill(-99);
const looked = new Uint8Array(n);
const prevDay = new Int16Array(n).fill(-99);
const dates: string[] = [];
for (const date of meta.dates) {
  let buf: Buffer;
  try {
    buf = readFileSync(`data/s2/cache/${date}.bin`);
  } catch {
    continue;
  }
  dates.push(date);
  const u16 = new Uint16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + n * meta.bands.length * 2));
  const scl = buf.subarray(n * meta.bands.length * 2);
  const d = dayOf(date);
  let newBurn = 0;
  for (let i = 0; i < n; i++) {
    const nir = u16[B.nir08! * n + i]! / 1e4;
    if (!CLEAR_SCL.has(scl[i]!) || nir <= 0) continue;
    const swir1 = u16[B.swir16! * n + i]! / 1e4;
    const swir2 = u16[B.swir22! * n + i]! / 1e4;
    const v = (nir - swir2) / (nir + swir2);
    const p = prevNbr[i]!;
    looked[i] = 1;
    if (!Number.isNaN(p)) {
      if (harvest[i] === -99 && looksHarvested(v, p)) harvest[i] = d;
      if (burn[i] === -99 && looksBurnt({ nir, swir1, swir2 }, p)) {
        burn[i] = d;
        newBurn++;
        // Cut and burnt between two looks: the cut is placed midway between them, the best estimate there is.
        if (harvest[i] === -99) harvest[i] = Math.round((prevDay[i]! + d) / 2);
      }
    }
    prevNbr[i] = v;
    prevDay[i] = d;
  }
  console.log(`${date} (day ${d}): new burn ${((newBurn * RES * RES) / 4047).toFixed(0)} acres (before speckle filter)`);
}

// Speckle: a burnt pixel needs at least 3 burnt neighbours (the smallest field is about 10 pixels).
const burnt = new Uint8Array(n);
for (let y = 1; y < grid.h - 1; y++)
  for (let x = 1; x < grid.w - 1; x++) {
    const i = y * grid.w + x;
    if (burn[i] === -99) continue;
    let nb = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && burn[i + dy * grid.w + dx] !== -99) nb++;
    if (nb >= 3) burnt[i] = 1;
  }
const burntAcres = (burnt.reduce((s, v) => s + v, 0) * RES * RES) / 4047;
const harvestedAcres = (harvest.reduce((s, v) => s + (v !== -99 ? 1 : 0), 0) * RES * RES) / 4047;

// Agreement with VIIRS: of the fires seen in the window (nominal/high confidence), how many have a burnt
// pixel within one VIIRS footprint (±190 m)?
const fires = (JSON.parse(readFileSync(`data/firms/fires-${season}.json`, "utf8")).rows as number[][]).filter(
  ([lat, lon, , , , , conf]) => lon! >= WINDOW.bbox.west && lon! < WINDOW.bbox.east && lat! >= WINDOW.bbox.south && lat! < WINDOW.bbox.north && conf! >= 1,
);
let matched = 0;
for (const [lat, lon] of fires) {
  const [x, y] = toUtm(lon!, lat!);
  const gx = Math.floor((x - grid.x0) / RES);
  const gy = Math.floor((grid.y1 - y) / RES);
  let hit = false;
  for (let dy = -9; dy <= 9 && !hit; dy++)
    for (let dx = -9; dx <= 9 && !hit; dx++) {
      const X = gx + dx;
      const Y = gy + dy;
      if (X >= 0 && Y >= 0 && X < grid.w && Y < grid.h && burnt[Y * grid.w + X]) hit = true;
    }
  if (hit) matched++;
}

// The land picture for the app: 60 m cells in the window's own projection, each summarising the 20 m pixels in it.
const CELL = 60;
const lw = Math.ceil(WINDOW_SIZE_M[0] / CELL);
const lh = Math.ceil(WINDOW_SIZE_M[1] / CELL);
const land = new Uint8Array(lw * lh * 4);
const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
for (let j = 0; j < lh; j++)
  for (let i = 0; i < lw; i++) {
    const [lon, lat] = unproject((i + 0.5) * CELL, WINDOW_SIZE_M[1] - (j + 0.5) * CELL);
    const [ux, uy] = toUtm(lon, lat);
    const harvests: number[] = [];
    const burns: number[] = [];
    let seen = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const gx = Math.floor((ux - grid.x0) / RES) + dx;
        const gy = Math.floor((grid.y1 - uy) / RES) + dy;
        if (gx < 0 || gy < 0 || gx >= grid.w || gy >= grid.h) continue;
        const k = gy * grid.w + gx;
        if (!looked[k]) continue;
        seen++;
        if (harvest[k] !== -99) harvests.push(harvest[k]!);
        if (burnt[k]) burns.push(burn[k]!);
      }
    const o = (j * lw + i) * 4;
    land[o] = harvests.length ? Math.max(1, median(harvests) + 16) : 0;
    land[o + 1] = burns.length ? Math.max(1, Math.min(...burns) + 16) : 0;
    land[o + 2] = seen ? Math.round((255 * burns.length) / seen) : 0;
    land[o + 3] = seen ? 255 : 0;
  }
writeFileSync(`data/s2/land-${season}.png`, encodePng(lw, lh, land));

const header = {
  season,
  rules: { burn: BURN, harvest: HARVEST },
  dates,
  land: { cell: CELL, w: lw, h: lh, projection: "window-local equirectangular metres (src/core/geo/window.ts)", encoding: "R harvest day + 16, G burn day + 16 (0 = none), B burnt share × 255, A 0 = never seen clear" },
  burntAcres: Math.round(burntAcres),
  harvestedAcres: Math.round(harvestedAcres),
  viirs: { firesInWindow: fires.length, withBurntPixelWithin190m: matched },
};
writeFileSync(`data/s2/scan-${season}.json`, JSON.stringify(header, null, 1));
console.log(`burnt ${Math.round(burntAcres)} acres of ${Math.round(harvestedAcres)} harvested; VIIRS fires with a burnt pixel within 190 m: ${matched}/${fires.length}`);

// QA picture: grey = last NBR, green = harvested, red = burnt, yellow squares = VIIRS detections.
const rgba = new Uint8Array(n * 4);
for (let i = 0; i < n; i++) {
  const g = Number.isNaN(prevNbr[i]!) ? 0 : Math.max(0, Math.min(255, (prevNbr[i]! + 0.2) * 300));
  let c = [g, g, g];
  if (harvest[i] !== -99) c = [g * 0.5, Math.min(255, g * 0.5 + 90), g * 0.5];
  if (burnt[i]) c = [230, 40, 30];
  rgba.set([c[0]!, c[1]!, c[2]!, 255], i * 4);
}
for (const [lat, lon] of fires) {
  const [x, y] = toUtm(lon!, lat!);
  const gx = Math.floor((x - grid.x0) / RES);
  const gy = Math.floor((grid.y1 - y) / RES);
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const X = gx + dx;
      const Y = gy + dy;
      if (X >= 0 && Y >= 0 && X < grid.w && Y < grid.h && (Math.abs(dx) === 3 || Math.abs(dy) === 3)) rgba.set([255, 220, 0, 255], (Y * grid.w + X) * 4);
    }
}
writeFileSync(`data/s2/qa-${season}.png`, encodePng(grid.w, grid.h, rgba));
