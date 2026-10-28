// Everything real the app needs for the demo window, in one small file (data/window.json):
//   - per village (nearest-village areas, the same rule the world uses): thinned VIIRS detections per season
//   - the 2025 detections inside the window, for the fire marks on the map
//   - the trained model's 72-hour risk for every 2 km cell of the window on every day of the 2025 season
import { readFileSync, writeFileSync } from "node:fs";
import { WINDOW } from "../src/core/geo/window.ts";
import { cellCentre, cellOf, COLS, features, FireCube, History, predict, Weather, type RiskModel, type WeatherGrid } from "../src/core/risk/features.ts";
import type { OsmWindow } from "../src/core/world/types.ts";

const SEASONS = [2020, 2021, 2022, 2023, 2024, 2025];
const REPLAY = 2025;
const { west, south, east, north } = WINDOW.bbox;
const inWin = (lon: number, lat: number) => lon >= west && lon < east && lat >= south && lat < north;

const osm = JSON.parse(readFileSync("data/osm-window.json", "utf8")) as OsmWindow;
const nearestVillage = (lon: number, lat: number) => {
  let best = 0;
  let bd = Infinity;
  const k = Math.cos((((south + north) / 2) * Math.PI) / 180);
  osm.villages.forEach((v, i) => {
    const d = ((v.lon - lon) * k) ** 2 + (v.lat - lat) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
};

// Thinned detections (one per 375 m pixel per day) in the window, per season.
const thin = (rows: number[][]) => {
  const seen = new Set<string>();
  return rows.filter(([lat, lon, d]) => {
    const key = `${Math.round(lat! / 0.0034)}:${Math.round(lon! / 0.0039)}:${d}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
const bySeason = new Map<number, number[][]>();
for (const s of SEASONS) bySeason.set(s, thin(JSON.parse(readFileSync(`data/firms/fires-${s}.json`, "utf8")).rows).filter(([lat, lon]) => inWin(lon!, lat!)));

const villageFires = osm.villages.map(() => SEASONS.map(() => 0));
SEASONS.forEach((s, si) => {
  for (const [lat, lon] of bySeason.get(s)!) villageFires[nearestVillage(lon!, lat!)]![si]!++;
});

// The model's risk for the window's cells on each replay day.
const model = JSON.parse(readFileSync("data/model.json", "utf8")) as RiskModel;
const cube = new FireCube(JSON.parse(readFileSync(`data/firms/fires-${REPLAY}.json`, "utf8")).rows);
const past = [REPLAY - 3, REPLAY - 2, REPLAY - 1].map((s) => new FireCube(JSON.parse(readFileSync(`data/firms/fires-${s}.json`, "utf8")).rows));
const hist = new History(past);
const wx = new Weather(JSON.parse(readFileSync(`data/weather/weather-${REPLAY}.json`, "utf8")) as WeatherGrid);
const cells: number[] = [];
for (let lat = south + 0.01; lat < north; lat += 0.02) for (let lon = west + 0.01; lon < east; lon += 0.02) {
  const c = cellOf(lon, lat);
  if (c >= 0 && !cells.includes(c)) cells.push(c);
}
const risk: number[][] = [];
for (let d = 0; d <= 60; d++) risk.push(cells.map((c) => Math.round(predict(model, features(c, d, cube, hist, wx)) * 1000) / 1000));

const out = {
  note: "Real data for the demo window. VIIRS detections thinned to one per 375 m pixel per day; risk from data/model.json (trained 2021–24).",
  seasons: SEASONS,
  villages: osm.villages.map((v, i) => ({ osmId: v.id, fires: villageFires[i] })),
  fires: Object.fromEntries(SEASONS.filter((s) => s >= 2024).map((s) => [s, bySeason.get(s)!.map(([lat, lon, d, hour]) => [lon, lat, d, hour])])),
  risk: { season: REPLAY, cellSize: 0.02, cells: cells.map((c) => cellCentre(c).map((v) => Math.round(v * 1000) / 1000)), byDay: risk },
};
writeFileSync("data/window.json", JSON.stringify(out));
const totals = SEASONS.map((s, si) => `${s} ${villageFires.reduce((a, v) => a + v[si]!, 0)}`).join(", ");
console.log(`villages ${osm.villages.length}; fires by season: ${totals}; risk cells ${cells.length} x ${risk.length} days`);
void COLS;
