// Downloads VIIRS active-fire detections for the Punjab–Haryana paddy belt, 25 Sep–30 Nov of each season,
// from the NASA FIRMS area API in 5-day chunks. Archive ("standard processing") data for past seasons,
// near-real-time for the current one. Each chunk is cached under data/firms/raw, so reruns only fetch gaps.
// Output: data/firms/fires-<season>.json, one compact row per detection.
// `npx tsx data-pipeline/fetch-firms.ts [2020 2021 ...]`
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

process.loadEnvFile(".env.local");
const KEY = process.env.FIRMS_MAP_KEY;
if (!KEY) throw new Error("FIRMS_MAP_KEY missing from .env.local");

/** The paddy belt of Punjab and north-west Haryana (W, S, E, N). */
export const BELT = [73.8, 28.8, 77.6, 32.6] as const;
const CURRENT_SEASON = 2026;
const START = "09-25";
const END = "11-30";

const seasons = process.argv.slice(2).map(Number).filter(Boolean);
const wanted = seasons.length ? seasons : [2020, 2021, 2022, 2023, 2024, 2025, CURRENT_SEASON];

function sensorsFor(season: number): string[] {
  if (season === CURRENT_SEASON) return ["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT"];
  return season >= 2023 ? ["VIIRS_SNPP_SP", "VIIRS_NOAA20_SP", "VIIRS_NOAA21_SP"] : ["VIIRS_SNPP_SP", "VIIRS_NOAA20_SP"];
}

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function getChunk(sensor: string, from: string, days: number): Promise<string> {
  const dir = `data/firms/raw/${sensor}`;
  const file = `${dir}/${from}_${days}.csv`;
  if (existsSync(file)) return readFileSync(file, "utf8");
  const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${KEY}/${sensor}/${BELT.join(",")}/${days}/${from}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url);
    const text = await res.text();
    if (res.ok && text.startsWith("latitude")) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, text);
      return text;
    }
    console.warn(`${sensor} ${from}: HTTP ${res.status} ${text.slice(0, 120)}`);
    await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
  }
  throw new Error(`gave up on ${sensor} ${from}`);
}

export interface FireRow {
  /** lat, lon (5 dp), season day (0 = 1 Oct), local hour (IST), sensor (0 SNPP, 1 NOAA-20, 2 NOAA-21), FRP MW, confidence (0 low, 1 nominal, 2 high) */
  r: [number, number, number, number, number, number, number];
}

for (const season of wanted) {
  const today = new Date();
  const last = new Date(Math.min(day(`${season}-${END}`).getTime(), today.getTime() - 86_400_000));
  const rows: FireRow["r"][] = [];
  for (const sensor of sensorsFor(season)) {
    const jobs: Promise<string>[] = [];
    for (let d = day(`${season}-${START}`); d <= last; d = new Date(d.getTime() + 5 * 86_400_000)) {
      const days = Math.min(5, Math.round((last.getTime() - d.getTime()) / 86_400_000) + 1);
      jobs.push(getChunk(sensor, iso(d), days));
    }
    const sensorId = sensor.includes("SNPP") ? 0 : sensor.includes("NOAA20") ? 1 : 2;
    for (const csv of await Promise.all(jobs)) {
      const lines = csv.trim().split("\n");
      const head = lines[0]!.split(",");
      const at = (k: string) => head.indexOf(k);
      const [iLat, iLon, iDate, iTime, iFrp, iConf] = ["latitude", "longitude", "acq_date", "acq_time", "frp", "confidence"].map(at);
      for (const line of lines.slice(1)) {
        const c = line.split(",");
        const date = day(c[iDate!]!);
        const seasonDay = Math.round((date.getTime() - day(`${season}-10-01`).getTime()) / 86_400_000);
        const hhmm = Number(c[iTime!]);
        const istHour = (Math.floor(hhmm / 100) + (hhmm % 100) / 60 + 5.5) % 24;
        const conf = c[iConf!] === "h" ? 2 : c[iConf!] === "l" ? 0 : 1;
        rows.push([Number(Number(c[iLat!]).toFixed(5)), Number(Number(c[iLon!]).toFixed(5)), seasonDay, Math.round(istHour * 10) / 10, sensorId, Number(c[iFrp!]), conf]);
      }
    }
  }
  mkdirSync("data/firms", { recursive: true });
  writeFileSync(`data/firms/fires-${season}.json`, JSON.stringify({ season, belt: BELT, sensors: sensorsFor(season), dayZero: `${season}-10-01`, rows }));
  console.log(`${season}: ${rows.length} detections (${sensorsFor(season).join(", ")})`);
}
