// Real satellite checks for the Verify screen. Picks fields from the grounded world (clean, burnt, and one
// the clouds hide at the time of the visit), summarises every Sentinel-2 look at each from the band cache,
// and fetches true-colour chips (10 m) for the looks that decide it.
// Outputs data/s2/checks-2025.json and data/s2/chips/<farm>-<date>.png
// `npx tsx data-pipeline/s2-checks.ts`
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildWorld } from "../src/core/world/build.ts";
import { applyTruth, farmTruth } from "../src/core/sim/truth.ts";
import { project, unproject, WINDOW } from "../src/core/geo/window.ts";
import { CLEAR_SCL, fromUtm, RES, readVisual, searchScenes, toUtm, type Grid } from "../src/core/verify/s2.ts";
import { looksBurnt } from "../src/core/verify/rules.ts";
import { verdict, type LookStat } from "../src/core/verify/check.ts";
import { KILLA_H, KILLA_W, type OsmWindow, type WindowData } from "../src/core/world/types.ts";
import { decodePng, encodePng } from "./png.ts";

const osm = JSON.parse(readFileSync("data/osm-window.json", "utf8")) as OsmWindow;
const buyers = JSON.parse(readFileSync("data/buyers.json", "utf8")).buyers;
const real = JSON.parse(readFileSync("data/window.json", "utf8")) as WindowData;
const scan = JSON.parse(readFileSync("data/s2/scan-2025.json", "utf8"));
const landPng = decodePng(readFileSync("data/s2/land-2025.png"));
const world = buildWorld(osm, buyers, 2025, real);
const truth = farmTruth(world, { cell: scan.land.cell, w: landPng.w, h: landPng.h, rgba: landPng.rgba });
applyTruth(world, truth);

const meta = JSON.parse(readFileSync("data/s2/cache/grid-2025.json", "utf8")) as { grid: Grid; bands: string[]; dates: string[] };
const { grid } = meta;
const n = grid.w * grid.h;
const B = Object.fromEntries(meta.bands.map((x, i) => [x, i])) as Record<string, number>;
const dayOf = (iso: string) => Math.round((Date.parse(iso) - Date.parse("2025-10-01")) / 86_400_000);
const scenes = meta.dates.map((date) => {
  const buf = readFileSync(`data/s2/cache/${date}.bin`);
  return { date, day: dayOf(date), u16: new Uint16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + n * meta.bands.length * 2)), scl: buf.subarray(n * meta.bands.length * 2) };
});

/** The 20 m pixels whose centres fall inside a farm's killas. */
function farmPixels(fid: number): number[] {
  const f = world.farms[fid]!;
  const a = world.villages[f.village]!.angle;
  const xs = f.killas.map((k) => world.killa.cx[k]!);
  const ys = f.killas.map((k) => world.killa.cy[k]!);
  const [lonA, latA] = unproject(Math.min(...xs) - 60, Math.min(...ys) - 60);
  const [lonB, latB] = unproject(Math.max(...xs) + 60, Math.max(...ys) + 60);
  const [ux0, uy0] = toUtm(lonA, latA);
  const [ux1, uy1] = toUtm(lonB, latB);
  const out: number[] = [];
  for (let gy = Math.floor((grid.y1 - Math.max(uy0, uy1)) / RES); gy <= Math.ceil((grid.y1 - Math.min(uy0, uy1)) / RES); gy++)
    for (let gx = Math.floor((Math.min(ux0, ux1) - grid.x0) / RES); gx <= Math.ceil((Math.max(ux0, ux1) - grid.x0) / RES); gx++) {
      if (gx < 0 || gy < 0 || gx >= grid.w || gy >= grid.h) continue;
      const [lon, lat] = fromUtm(grid.x0 + (gx + 0.5) * RES, grid.y1 - (gy + 0.5) * RES);
      const [x, y] = project(lon, lat);
      const inside = f.killas.some((k) => {
        const dx = x - world.killa.cx[k]!;
        const dy = y - world.killa.cy[k]!;
        return Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) <= KILLA_W / 2 && Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) <= KILLA_H / 2;
      });
      if (inside) out.push(gy * grid.w + gx);
    }
  return out;
}

function looksAt(px: number[]): LookStat[] {
  const prev = new Map<number, number>();
  const out: LookStat[] = [];
  for (const s of scenes) {
    let clear = 0;
    let nbrSum = 0;
    let burnt = 0;
    for (const i of px) {
      const nir = s.u16[B.nir08! * n + i]! / 1e4;
      if (!CLEAR_SCL.has(s.scl[i]!) || nir <= 0) continue;
      const swir1 = s.u16[B.swir16! * n + i]! / 1e4;
      const swir2 = s.u16[B.swir22! * n + i]! / 1e4;
      const v = (nir - swir2) / (nir + swir2);
      clear++;
      nbrSum += v;
      const p = prev.get(i);
      if (p !== undefined && looksBurnt({ nir, swir1, swir2 }, p)) burnt++;
      prev.set(i, v);
    }
    out.push({ date: s.date, day: s.day, clear: px.length ? clear / px.length : 0, nbr: clear ? nbrSum / clear : NaN, burnt: clear ? burnt / clear : 0 });
  }
  return out;
}

// Candidates: fields of 4 acres or more the satellite saw cut, spread across the window by a seeded shuffle.
let seed = 17;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pool = world.farms.filter((f) => f.acres >= 4 && truth.harvestDay[f.id] !== -99).sort(() => rnd() - 0.5);
type Pick = { fid: number; kind: "clean" | "burnt" | "unclear"; looks: LookStat[]; from: number };
const picks: Pick[] = [];
const want = { clean: 5, burnt: 4, unclear: 1 };
for (const f of pool) {
  if (picks.length >= 10) break;
  const px = farmPixels(f.id);
  if (px.length < 25) continue;
  const looks = looksAt(px);
  const from = f.harvestDay;
  const v = verdict(looks, from + 1).verdict;
  const burnedTruly = truth.burnDay[f.id] !== -99;
  if (v === "burnt" && burnedTruly && picks.filter((p) => p.kind === "burnt").length < want.burnt) picks.push({ fid: f.id, kind: "burnt", looks, from });
  if (v === "clean" && !burnedTruly && picks.filter((p) => p.kind === "clean").length < want.clean) {
    // Mix the states: clean fields from both Haryana (incentive) and Punjab (record).
    const st = world.villages[f.village]!.state;
    const sameState = picks.filter((p) => p.kind === "clean" && world.villages[world.farms[p.fid]!.village]!.state === st).length;
    if (sameState < 3) picks.push({ fid: f.id, kind: "clean", looks, from });
  }
  // A field cut just before the late-October clouds: on 30 Oct the check cannot decide yet.
  if (picks.filter((p) => p.kind === "unclear").length < want.unclear && !burnedTruly && f.harvestDay >= 25 && f.harvestDay <= 27 && verdict(looks.filter((l) => l.day <= 29), from + 1).verdict === "unclear" && v === "clean") {
    picks.push({ fid: f.id, kind: "unclear", looks, from });
  }
}
console.log(picks.map((p) => `${p.kind} farm ${p.fid} (${world.farms[p.fid]!.acres} ac, ${world.villages[world.farms[p.fid]!.village]!.name})`).join("\n"));

// True-colour chips for the decisive looks plus the last look before the cut.
mkdirSync("data/s2/chips", { recursive: true });
const { west, south, east, north } = WINDOW.bbox;
const all = await searchScenes([west, south, east, north], "2025-09-20", "2025-12-05", 40);
const CHIP = 64;
const out = [];
for (const p of picks) {
  const f = world.farms[p.fid]!;
  const cx = f.killas.reduce((s, k) => s + world.killa.cx[k]!, 0) / f.killas.length;
  const cy = f.killas.reduce((s, k) => s + world.killa.cy[k]!, 0) / f.killas.length;
  const [lon, lat] = unproject(cx, cy);
  const [ux, uy] = toUtm(lon, lat);
  const x0 = Math.round(ux / 10) * 10 - (CHIP / 2) * 10;
  const y1 = Math.round(uy / 10) * 10 + (CHIP / 2) * 10;
  const before = [...p.looks].reverse().find((l) => l.day < p.from && l.clear >= 0.9);
  const decisive = verdict(p.looks, p.from + 1).decisive;
  const chipDays = [before, ...decisive].filter((l) => l !== undefined).map((l) => l!.date);
  const chips: Record<string, string> = {};
  for (const date of [...new Set(chipDays)]) {
    for (const s of all.filter((x) => x.date === date)) {
      const rgba = await readVisual(s.hrefs.visual, x0, y1, CHIP, CHIP);
      const filled = rgba.reduce((acc, v, i) => acc + (i % 4 === 3 && v ? 1 : 0), 0);
      if (filled < CHIP * CHIP * 0.9) continue;
      const file = `data/s2/chips/${p.fid}-${date}.png`;
      writeFileSync(file, encodePng(CHIP, CHIP, new Uint8Array(rgba.buffer)));
      chips[date] = file.replace("data/s2/", "");
      break;
    }
  }
  // The chip's corners in window metres, so the screen can draw the field's killas over it.
  const [lonTL, latTL] = fromUtm(x0, y1);
  const [lonBR, latBR] = fromUtm(x0 + CHIP * 10, y1 - CHIP * 10);
  out.push({
    fid: p.fid,
    kind: p.kind,
    acres: f.acres,
    from: p.from,
    looks: p.looks.map((l) => ({ ...l, clear: Math.round(l.clear * 100) / 100, nbr: Math.round(l.nbr * 1000) / 1000, burnt: Math.round(l.burnt * 100) / 100 })),
    chips,
    chipBox: { tl: project(lonTL, latTL), br: project(lonBR, latBR) },
  });
  console.log(`farm ${p.fid}: chips ${Object.keys(chips).join(", ")}`);
}
writeFileSync("data/s2/checks-2025.json", JSON.stringify({ note: "Real Sentinel-2 checks on fields of the grounded demo world. Looks from the 20 m band cache; chips from the 10 m true-colour product.", checks: out }, null, 1));
