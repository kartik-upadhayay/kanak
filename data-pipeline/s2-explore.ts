// Burnt or just ploughed? Compares Sentinel-2 spectra (from data/s2/cache) at fields VIIRS saw burning
// against fields whose NBR collapsed with no fire seen within 2 km and 10 days (mostly ploughing or
// irrigation, though some will be unseen evening burns). Prints the distributions of candidate indices
// and writes a contact sheet of false-colour crops (SWIR2, NIR, red) for eyeballing: data/s2/explore.png
import { readFileSync, writeFileSync } from "node:fs";
import { WINDOW } from "../src/core/geo/window.ts";
import { CLEAR_SCL, mirbi, nbr, RES, toUtm, type Grid } from "../src/core/verify/s2.ts";
import { encodePng } from "./png.ts";

const meta = JSON.parse(readFileSync("data/s2/cache/grid-2025.json", "utf8")) as { grid: Grid; bands: string[]; dates: string[] };
const { grid } = meta;
const n = grid.w * grid.h;
const B = Object.fromEntries(meta.bands.map((b, i) => [b, i])) as Record<string, number>;
const dayOf = (iso: string) => Math.round((Date.parse(iso) - Date.parse("2025-10-01")) / 86_400_000);

const scenes = meta.dates
  .map((date) => {
    try {
      const buf = readFileSync(`data/s2/cache/${date}.bin`);
      const u16 = new Uint16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + n * meta.bands.length * 2));
      const scl = new Uint8Array(buf.buffer.slice(buf.byteOffset + n * meta.bands.length * 2, buf.byteOffset + n * meta.bands.length * 2 + n));
      return { date, day: dayOf(date), u16, scl };
    } catch {
      return null;
    }
  })
  .filter((s) => s !== null);
console.log(`${scenes.length} cached dates`);

const band = (s: (typeof scenes)[number], name: string, i: number) => s.u16[B[name]! * n + i]! / 10000;
const clear = (s: (typeof scenes)[number], i: number) => CLEAR_SCL.has(s.scl[i]!) && s.u16[B.nir08! * n + i]! > 0;

function spectra(s: (typeof scenes)[number], i: number) {
  const red = band(s, "red", i);
  const re2 = band(s, "rededge2", i);
  const re3 = band(s, "rededge3", i);
  const nir = band(s, "nir08", i);
  const s1 = band(s, "swir16", i);
  const s2 = band(s, "swir22", i);
  const bais2 = (1 - Math.sqrt((re2 * re3 * nir) / Math.max(red, 1e-4))) * ((s2 - nir) / Math.sqrt(s2 + nir) + 1);
  return { red, nir, s1, s2, nbr: nbr(nir, s2), mirbi: mirbi(s1, s2), bais2, s1s2: s1 - s2 };
}

// Previous clear look for a pixel before scene index k.
const prevClear = (k: number, i: number) => {
  for (let j = k - 1; j >= 0; j--) if (clear(scenes[j]!, i)) return scenes[j]!;
  return null;
};

const fires = (JSON.parse(readFileSync("data/firms/fires-2025.json", "utf8")).rows as number[][]).filter(
  ([lat, lon, , , , , conf]) => lon! >= WINDOW.bbox.west && lon! < WINDOW.bbox.east && lat! >= WINDOW.bbox.south && lat! < WINDOW.bbox.north && conf! >= 1,
);
const firePx = fires.map(([lat, lon, d]) => {
  const [x, y] = toUtm(lon!, lat!);
  return { gx: Math.floor((x - grid.x0) / RES), gy: Math.floor((grid.y1 - y) / RES), d: d! };
});

type Sample = ReturnType<typeof spectra> & { dnbr: number; gx: number; gy: number; k: number };
const burnt: Sample[] = [];
for (const f of firePx) {
  const k = scenes.findIndex((s) => s.day > f.d && s.day <= f.d + 6);
  if (k < 0) continue;
  let best: Sample | null = null;
  for (let dy = -9; dy <= 9; dy++)
    for (let dx = -9; dx <= 9; dx++) {
      const X = f.gx + dx;
      const Y = f.gy + dy;
      if (X < 0 || Y < 0 || X >= grid.w || Y >= grid.h) continue;
      const i = Y * grid.w + X;
      if (!clear(scenes[k]!, i)) continue;
      const p = prevClear(k, i);
      if (!p) continue;
      const now = spectra(scenes[k]!, i);
      const dn = spectra(p, i).nbr - now.nbr;
      if (!best || dn > best.dnbr) best = { ...now, dnbr: dn, gx: X, gy: Y, k };
    }
  if (best && best.dnbr > 0.1) burnt.push(best);
}

// "Collapsed without a fire": NBR fell to char level, no VIIRS detection within 2 km and ±10 days.
const quiet: Sample[] = [];
let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let tries = 0; tries < 400000 && quiet.length < 600; tries++) {
  const k = 1 + Math.floor(rnd() * (scenes.length - 1));
  const i = Math.floor(rnd() * n);
  if (!clear(scenes[k]!, i)) continue;
  const p = prevClear(k, i);
  if (!p) continue;
  const now = spectra(scenes[k]!, i);
  const dn = spectra(p, i).nbr - now.nbr;
  if (dn < 0.12 || now.nbr > 0.03) continue;
  const gx = i % grid.w;
  const gy = Math.floor(i / grid.w);
  const near = firePx.some((f) => Math.abs(f.gx - gx) < 100 && Math.abs(f.gy - gy) < 100 && Math.abs(f.d - scenes[k]!.day) <= 10);
  if (near) continue;
  quiet.push({ ...now, dnbr: dn, gx, gy, k });
}

const pct = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * q)] ?? NaN;
for (const [name, xs] of [["burnt (VIIRS-confirmed)", burnt], ["collapsed, no fire seen", quiet]] as const) {
  console.log(`\n${name}: n=${xs.length}   p10 / p50 / p90`);
  for (const key of ["red", "nir", "s1", "s2", "nbr", "mirbi", "bais2", "s1s2", "dnbr"] as const) {
    const v = xs.map((s) => s[key]);
    console.log(`  ${key.padEnd(6)} ${pct(v, 0.1).toFixed(3)} / ${pct(v, 0.5).toFixed(3)} / ${pct(v, 0.9).toFixed(3)}`);
  }
}

// Contact sheet: 8 crops of each kind, 64 × 64 px (1.3 km) false colour, before above after.
const C = 64;
const pick = (xs: Sample[]) => xs.filter((_, j) => j % Math.max(1, Math.floor(xs.length / 8)) === 0).slice(0, 8);
const rows = [pick(burnt), pick(quiet)];
const W = 8 * (C + 4);
const H = rows.length * (2 * C + 12);
const img = new Uint8Array(W * H * 4).fill(255);
rows.forEach((row, r) =>
  row.forEach((smp, c) => {
    for (const [layer, sc] of [
      [0, scenes[Math.max(0, smp.k - 1)]!],
      [1, scenes[smp.k]!],
    ] as const) {
      for (let y = 0; y < C; y++)
        for (let x = 0; x < C; x++) {
          const gx = smp.gx - C / 2 + x;
          const gy = smp.gy - C / 2 + y;
          if (gx < 0 || gy < 0 || gx >= grid.w || gy >= grid.h) continue;
          const i = gy * grid.w + gx;
          const v = [band(sc, "swir22", i), band(sc, "nir08", i), band(sc, "red", i)].map((b) => Math.max(0, Math.min(255, b * 600)));
          const o = ((r * (2 * C + 12) + layer * (C + 2) + y) * W + c * (C + 4) + x) * 4;
          img.set([v[0]!, v[1]!, v[2]!, 255], o);
        }
    }
  }),
);
writeFileSync("data/s2/explore.png", encodePng(W, H, img));
console.log("\ncontact sheet: data/s2/explore.png (top row VIIRS-confirmed burns, bottom row collapsed with no fire seen; each crop before above after)");
