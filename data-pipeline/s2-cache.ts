// Downloads the Sentinel-2 bands the burn scan needs for every clear date of a season over the demo window,
// once, into data/s2/cache/<date>.bin (gitignored), so the scan rules can be tuned offline.
// Layout per file: Uint16 reflectance×10000 for BANDS in order (w*h each), then Uint8 SCL (w*h).
// `npx tsx data-pipeline/s2-cache.ts 2025`
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { WINDOW } from "../src/core/geo/window.ts";
import { gridFor, readBand, searchScenes, type Scene } from "../src/core/verify/s2.ts";

export const BANDS = ["red", "rededge2", "rededge3", "nir08", "swir16", "swir22"] as const;
const season = Number(process.argv[2] ?? 2025);
const { west, south, east, north } = WINDOW.bbox;
const grid = gridFor(west, south, east, north);
const n = grid.w * grid.h;
const scenes = await searchScenes([west, south, east, north], `${season}-09-20`, `${season}-12-05`, 40);
const dates = [...new Set(scenes.map((s) => s.date))];
mkdirSync("data/s2/cache", { recursive: true });
writeFileSync(`data/s2/cache/grid-${season}.json`, JSON.stringify({ grid, bands: BANDS, dates }));

async function tile(s: Scene, out: Float32Array[], scl: Float32Array) {
  const item = await (await fetch(`https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/${s.id}`)).json() as { assets: Record<string, { href: string }> };
  await readBand(s.hrefs.scl, grid, scl, 1, 0, true);
  for (let b = 0; b < BANDS.length; b++) await readBand(item.assets[BANDS[b]!]!.href, grid, out[b]!, s.scale * 10000, s.offset * 10000);
}

for (const date of dates) {
  const file = `data/s2/cache/${date}.bin`;
  if (existsSync(file)) continue;
  const t = performance.now();
  const bands = BANDS.map(() => new Float32Array(n).fill(0));
  const scl = new Float32Array(n).fill(0);
  await Promise.all(scenes.filter((s) => s.date === date).map((s) => tile(s, bands, scl)));
  const u16 = new Uint16Array(n * BANDS.length);
  bands.forEach((b, i) => {
    for (let k = 0; k < n; k++) u16[i * n + k] = Math.max(0, Math.min(65535, Math.round(b[k]!)));
  });
  writeFileSync(file, Buffer.concat([Buffer.from(u16.buffer), Buffer.from(Uint8Array.from(scl))]));
  console.log(`${date}: cached in ${((performance.now() - t) / 1000).toFixed(0)} s`);
}
