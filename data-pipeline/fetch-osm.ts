// Pulls the real geography of the demo window from OpenStreetMap (Overpass API):
// villages, canals and rivers, roads, rail, built-up village cores and the state line.
// Output: data/osm-window.json, plain lon/lat arrays rounded to ~1 m.
import { writeFileSync, mkdirSync } from "node:fs";
import { WINDOW } from "../src/core/geo/window.ts";

const { south, west, north, east } = WINDOW.bbox;
const bb = `${south},${west},${north},${east}`;

const query = `
[out:json][timeout:180];
(
  node["place"~"^(village|town|hamlet|city)$"](${bb});
  way["waterway"~"^(canal|river|drain|ditch|stream)$"](${bb});
  way["highway"~"^(trunk|primary|secondary|tertiary|unclassified)$"](${bb});
  way["railway"="rail"](${bb});
  way["landuse"="residential"](${bb});
  way["boundary"="administrative"]["admin_level"="4"](${bb});
);
out geom tags;
`;

type El = {
  type: "node" | "way";
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
};

const r6 = (n: number) => Math.round(n * 1e5) / 1e5;
const line = (g: { lat: number; lon: number }[]) => g.map((p) => [r6(p.lon), r6(p.lat)] as [number, number]);

async function overpass(q: string): Promise<{ elements: El[] }> {
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  let last: unknown;
  // Public Overpass mirrors return 502/504 under load; three rounds with a growing pause usually gets through.
  for (let round = 0; round < 3; round++) {
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: "POST",
          body: new URLSearchParams({ data: q }),
          headers: { "User-Agent": "kanak-hackathon-prototype/0.1" },
        });
        if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
        return (await res.json()) as { elements: El[] };
      } catch (e) {
        last = e;
        console.warn(String(e));
      }
    }
    await new Promise((r) => setTimeout(r, 15_000 * (round + 1)));
  }
  throw last;
}

const { elements } = await overpass(query);

// Which settlements fall inside Punjab's state polygon; everything else in the window is Haryana.
const inPunjab = await overpass(`
[out:json][timeout:120];
area["ISO3166-2"="IN-PB"]["admin_level"="4"]->.pb;
node["place"~"^(village|town|hamlet|city)$"](area.pb)(${bb});
out ids;
`);
const punjabIds = new Set(inPunjab.elements.map((e) => e.id));

const villages = elements
  .filter((e) => e.type === "node" && e.tags?.place && e.tags.name)
  .map((e) => ({
    id: e.id,
    name: e.tags!.name!,
    nameHi: e.tags!["name:hi"] ?? null,
    place: e.tags!.place!,
    state: punjabIds.has(e.id) ? ("PB" as const) : ("HR" as const),
    lon: r6(e.lon!),
    lat: r6(e.lat!),
  }));

const ways = elements.filter((e) => e.type === "way" && e.geometry && e.geometry.length > 1);
const water = ways
  .filter((e) => e.tags?.waterway)
  .map((e) => ({ kind: e.tags!.waterway!, name: e.tags!.name ?? null, coords: line(e.geometry!) }));
const roads = ways
  .filter((e) => e.tags?.highway)
  .map((e) => ({ kind: e.tags!.highway!, name: e.tags!.name ?? e.tags!.ref ?? null, coords: line(e.geometry!) }));
const rail = ways.filter((e) => e.tags?.railway === "rail").map((e) => ({ coords: line(e.geometry!) }));
const abadi = ways.filter((e) => e.tags?.landuse === "residential").map((e) => ({ coords: line(e.geometry!) }));
const border = ways.filter((e) => e.tags?.boundary === "administrative").map((e) => ({ coords: line(e.geometry!) }));

mkdirSync("data", { recursive: true });
const out = { source: "OpenStreetMap contributors (ODbL), via Overpass API", fetched: new Date().toISOString(), bbox: WINDOW.bbox, villages, water, roads, rail, abadi, border };
writeFileSync("data/osm-window.json", JSON.stringify(out));
console.log(
  `villages ${villages.length} (Punjab ${villages.filter((v) => v.state === "PB").length}) · water ${water.length} · roads ${roads.length} · rail ${rail.length} · abadi ${abadi.length} · border ${border.length}`,
);
