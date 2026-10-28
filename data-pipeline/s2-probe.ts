// Calibration probe: for two clear Sentinel-2 dates, compares NBR, MIRBI and NIR at pixels where VIIRS saw a
// fire in between against random pixels, so the burn-scar thresholds come from the data.
// `npx tsx data-pipeline/s2-probe.ts 2025-10-20 2025-10-25`
import { readFileSync } from "node:fs";
import { WINDOW } from "../src/core/geo/window.ts";
import { CLEAR_SCL, gridFor, mirbi, nbr, readBand, RES, searchScenes, toUtm, type Grid } from "../src/core/verify/s2.ts";

const [before, after] = [process.argv[2] ?? "2025-10-20", process.argv[3] ?? "2025-10-25"];
const { west, south, east, north } = WINDOW.bbox;
const grid = gridFor(west, south, east, north);
const scenes = await searchScenes([west, south, east, north], before, after, 20);

async function stack(date: string, g: Grid) {
  const n = g.w * g.h;
  const out = { nir: new Float32Array(n).fill(NaN), s1: new Float32Array(n).fill(NaN), s2: new Float32Array(n).fill(NaN), scl: new Float32Array(n).fill(NaN) };
  for (const s of scenes.filter((x) => x.date === date)) {
    await readBand(s.hrefs.nir08, g, out.nir, s.scale, s.offset);
    await readBand(s.hrefs.swir16, g, out.s1, s.scale, s.offset);
    await readBand(s.hrefs.swir22, g, out.s2, s.scale, s.offset);
    await readBand(s.hrefs.scl, g, out.scl, 1, 0, true);
  }
  return out;
}

console.log(`grid ${grid.w} x ${grid.h} at ${RES} m; reading ${before} and ${after}`);
const t = performance.now();
const A = await stack(before, grid);
const B = await stack(after, grid);
console.log(`read in ${((performance.now() - t) / 1000).toFixed(1)} s`);

const seasonDay = (iso: string) => Math.round((Date.parse(iso) - Date.parse("2025-10-01")) / 86_400_000);
const d0 = seasonDay(before);
const d1 = seasonDay(after);
const fires = (JSON.parse(readFileSync("data/firms/fires-2025.json", "utf8")).rows as number[][]).filter(
  ([lat, lon, d, , , , conf]) => lon! >= west && lon! < east && lat! >= south && lat! < north && d! > d0 && d! <= d1 && conf! >= 1,
);

function sampleAt(i: number) {
  if (!CLEAR_SCL.has(A.scl[i]!) || !CLEAR_SCL.has(B.scl[i]!)) return null;
  const nb = nbr(A.nir[i]!, A.s2[i]!);
  const na = nbr(B.nir[i]!, B.s2[i]!);
  return { nbrBefore: nb, nbrAfter: na, dnbr: nb - na, mirbi: mirbi(B.s1[i]!, B.s2[i]!), nir: B.nir[i]! };
}

// At each fire, the pixel within one VIIRS footprint (±180 m) with the biggest NBR drop.
const fireSamples = fires
  .map(([lat, lon]) => {
    const [x, y] = toUtm(lon!, lat!);
    const gx = Math.floor((x - grid.x0) / RES);
    const gy = Math.floor((grid.y1 - y) / RES);
    let best: ReturnType<typeof sampleAt> = null;
    for (let dy = -9; dy <= 9; dy++)
      for (let dx = -9; dx <= 9; dx++) {
        const X = gx + dx;
        const Y = gy + dy;
        if (X < 0 || Y < 0 || X >= grid.w || Y >= grid.h) continue;
        const s = sampleAt(Y * grid.w + X);
        if (s && (!best || s.dnbr > best.dnbr)) best = s;
      }
    return best;
  })
  .filter((s) => s !== null);

const randomSamples: NonNullable<ReturnType<typeof sampleAt>>[] = [];
let seed = 11;
while (randomSamples.length < 4000) {
  seed = (seed * 16807) % 2147483647;
  const s = sampleAt(seed % (grid.w * grid.h));
  if (s) randomSamples.push(s);
}

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)]!;
function report(name: string, xs: NonNullable<ReturnType<typeof sampleAt>>[]) {
  console.log(`\n${name} (n=${xs.length})  p10 / p50 / p90`);
  for (const k of ["nbrBefore", "nbrAfter", "dnbr", "mirbi", "nir"] as const) {
    const v = xs.map((s) => s[k]);
    console.log(`  ${k.padEnd(10)} ${pct(v, 0.1).toFixed(3)} / ${pct(v, 0.5).toFixed(3)} / ${pct(v, 0.9).toFixed(3)}`);
  }
}
console.log(`fires between the dates (nominal/high confidence): ${fires.length}`);
report("best pixel near a VIIRS fire", fireSamples);
report("random pixels", randomSamples);
