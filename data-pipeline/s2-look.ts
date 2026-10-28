// Eyeball check: where the burn rule fires between two cached dates, crops 128 × 128 px (2.5 km) of each date
// in false colour (SWIR2, NIR, red: vegetation green, bare soil tan-pink, burn scars dark maroon to black),
// before beside after, with flagged pixels outlined in yellow. Writes data/s2/look-<a>-<b>.png
// `npx tsx data-pipeline/s2-look.ts 2025-10-25 2025-11-02`
import { readFileSync, writeFileSync } from "node:fs";
import { CLEAR_SCL, type Grid } from "../src/core/verify/s2.ts";
import { looksBurnt, nbrOf } from "../src/core/verify/rules.ts";
import { encodePng } from "./png.ts";

const [a, b] = [process.argv[2] ?? "2025-10-25", process.argv[3] ?? "2025-11-02"];
const meta = JSON.parse(readFileSync("data/s2/cache/grid-2025.json", "utf8")) as { grid: Grid; bands: string[] };
const { grid } = meta;
const n = grid.w * grid.h;
const B = Object.fromEntries(meta.bands.map((x, i) => [x, i])) as Record<string, number>;
const load = (date: string) => {
  const buf = readFileSync(`data/s2/cache/${date}.bin`);
  return { u16: new Uint16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + n * meta.bands.length * 2)), scl: buf.subarray(n * meta.bands.length * 2) };
};
const A = load(a);
const Bd = load(b);
const v = (s: typeof A, band: string, i: number) => s.u16[B[band]! * n + i]! / 1e4;
const look = (s: typeof A, i: number) => ({ nir: v(s, "nir08", i), swir1: v(s, "swir16", i), swir2: v(s, "swir22", i) });

const flagged = new Uint8Array(n);
const hits: number[] = [];
for (let i = 0; i < n; i++) {
  if (!CLEAR_SCL.has(A.scl[i]!) || !CLEAR_SCL.has(Bd.scl[i]!)) continue;
  if (looksBurnt(look(Bd, i), nbrOf(look(A, i)))) {
    flagged[i] = 1;
    hits.push(i);
  }
}
console.log(`${hits.length} pixels flagged (${((hits.length * 400) / 4047).toFixed(0)} acres) between ${a} and ${b}`);

const C = 128;
const picks = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((q) => hits[Math.floor(q * (hits.length - 1))]!);
const W = 2 * C + 6;
const H = picks.length * (C + 6);
const img = new Uint8Array(W * H * 4).fill(255);
picks.forEach((centre, r) => {
  const cx = centre % grid.w;
  const cy = Math.floor(centre / grid.w);
  [A, Bd].forEach((s, col) => {
    for (let y = 0; y < C; y++)
      for (let x = 0; x < C; x++) {
        const gx = cx - C / 2 + x;
        const gy = cy - C / 2 + y;
        if (gx < 0 || gy < 0 || gx >= grid.w || gy >= grid.h) continue;
        const i = gy * grid.w + gx;
        let px = [v(s, "swir22", i), v(s, "nir08", i), v(s, "red", i)].map((q) => Math.max(0, Math.min(255, q * 650)));
        if (col === 1 && flagged[i] && !(flagged[i - 1] && flagged[i + 1] && flagged[i - grid.w] && flagged[i + grid.w])) px = [255, 230, 0];
        img.set([px[0]!, px[1]!, px[2]!, 255], ((r * (C + 6) + y) * W + col * (C + 6) + x) * 4);
      }
  });
});
writeFileSync(`data/s2/look-${a}-${b}.png`, encodePng(W, H, img));
console.log(`data/s2/look-${a}-${b}.png`);
