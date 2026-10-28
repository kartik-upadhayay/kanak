// Ranks every window the size of the demo window along the Punjab–Haryana border by VIIRS detections
// in the 2024 and 2025 seasons, and reports where the chosen window stands. Detections are thinned to
// one per 375 m cell per day first, so three satellites seeing the same fire count once.
import { readFileSync } from "node:fs";
import { WINDOW } from "../src/core/geo/window.ts";

const W = WINDOW.bbox.east - WINDOW.bbox.west;
const H = WINDOW.bbox.north - WINDOW.bbox.south;

function thinned(season: number): [number, number][] {
  const rows = JSON.parse(readFileSync(`data/firms/fires-${season}.json`, "utf8")).rows as number[][];
  const seen = new Set<string>();
  const out: [number, number][] = [];
  for (const [lat, lon, d] of rows) {
    const k = `${Math.round(lat! / 0.0034)}:${Math.round(lon! / 0.0039)}:${d}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([lat!, lon!]);
  }
  return out;
}

const pts = [...thinned(2024), ...thinned(2025)];
const count = (w: number, s: number) => pts.filter(([lat, lon]) => lon >= w && lon < w + W && lat >= s && lat < s + H).length;

// The border zone: Sangrur/Patiala/Mansa on the Punjab side, Kaithal/Jind/Fatehabad on the Haryana side.
const results: { w: number; s: number; n: number }[] = [];
for (let w = 75.3; w + W <= 77.0; w += 0.04) for (let s = 29.3; s + H <= 30.5; s += 0.04) results.push({ w, s, n: count(w, s) });
results.sort((a, b) => b.n - a.n);
const ours = count(WINDOW.bbox.west, WINDOW.bbox.south);
const rank = results.filter((r) => r.n > ours).length + 1;
console.log(`demo window ${WINDOW.id}: ${ours} thinned detections in 2024+2025, rank ${rank} of ${results.length} border windows`);
console.log("top 5:");
for (const r of results.slice(0, 5)) console.log(`  W ${r.w.toFixed(2)} S ${r.s.toFixed(2)}: ${r.n}`);
console.log(`median window: ${results[Math.floor(results.length / 2)]!.n}`);
for (const season of [2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
  const p = thinned(season);
  const n = p.filter(([lat, lon]) => lon >= WINDOW.bbox.west && lon < WINDOW.bbox.east && lat >= WINDOW.bbox.south && lat < WINDOW.bbox.north).length;
  console.log(`  ${season}: ${n} in the demo window, ${p.length} in the belt`);
}
