// Daily weather for the paddy belt on a 0.5° grid (64 points) for each season, from the Open-Meteo archive
// (free, no key, CC BY 4.0). Half a degree keeps the request weight inside the free daily budget; rain and
// humidity vary smoothly at that scale. Output: data/weather/weather-<season>.json
// `npx tsx data-pipeline/fetch-weather.ts 2020 2021 ...`
import { mkdirSync, writeFileSync } from "node:fs";

const [W, S, E, N] = [73.8, 28.8, 77.6, 32.6];
const STEP = 0.5;
const lats: number[] = [];
const lons: number[] = [];
for (let lat = S + STEP / 2; lat < N; lat += STEP) for (let lon = W + STEP / 2; lon < E; lon += STEP) {
  lats.push(Number(lat.toFixed(3)));
  lons.push(Number(lon.toFixed(3)));
}

const VARS = ["precipitation_sum", "relative_humidity_2m_mean", "wind_speed_10m_max"] as const;
const seasons = process.argv.slice(2).map(Number).filter(Boolean);

for (const season of seasons.length ? seasons : [2020, 2021, 2022, 2023, 2024, 2025]) {
  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${lats.join(",")}&longitude=${lons.join(",")}` +
    `&start_date=${season}-09-25&end_date=${season}-12-03&daily=${VARS.join(",")}&timezone=Asia%2FKolkata`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo ${season}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { daily: Record<string, (number | null)[]> & { time: string[] } }[];
  const dayZero = Date.parse(`${season}-10-01`);
  const points = body.map((b, i) => ({
    lat: lats[i]!,
    lon: lons[i]!,
    day0: Math.round((Date.parse(b.daily.time[0]!) - dayZero) / 86_400_000),
    rain: b.daily.precipitation_sum!.map((v) => v ?? 0),
    rh: b.daily.relative_humidity_2m_mean!.map((v) => v ?? 60),
    wind: b.daily.wind_speed_10m_max!.map((v) => v ?? 8),
  }));
  mkdirSync("data/weather", { recursive: true });
  writeFileSync(`data/weather/weather-${season}.json`, JSON.stringify({ season, step: STEP, source: "Open-Meteo historical weather API (ERA5), CC BY 4.0", points }));
  console.log(`${season}: ${points.length} points × ${points[0]!.rain.length} days`);
}
