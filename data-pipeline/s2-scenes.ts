// Lists Sentinel-2 L2A scenes over the demo window for a season from Earth Search (no key needed).
// `npx tsx data-pipeline/s2-scenes.ts 2025`
import { WINDOW } from "../src/core/geo/window.ts";

const season = Number(process.argv[2] ?? 2025);
const { west, south, east, north } = WINDOW.bbox;
const body = {
  collections: ["sentinel-2-l2a"],
  bbox: [west, south, east, north],
  datetime: `${season}-09-20T00:00:00Z/${season}-12-05T23:59:59Z`,
  limit: 200,
};
const res = await fetch("https://earth-search.aws.element84.com/v1/search", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const json = (await res.json()) as { features: { id: string; properties: Record<string, unknown>; assets: Record<string, { href: string }> }[] };
console.log(`${json.features.length} scenes`);
for (const f of json.features.sort((a, b) => String(a.properties.datetime).localeCompare(String(b.properties.datetime)))) {
  const p = f.properties;
  console.log(
    `${String(p.datetime).slice(0, 10)}  ${String(p["s2:mgrs_tile"] ?? f.id.split("_")[1])}  cloud ${Number(p["eo:cloud_cover"]).toFixed(1)}%  baseline ${p["s2:processing_baseline"]}  ${f.id}`,
  );
}
const sample = json.features[0];
if (sample) console.log("assets:", Object.keys(sample.assets).join(", "));
