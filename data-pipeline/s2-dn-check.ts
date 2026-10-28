// Prints the STAC raster metadata and raw DN percentiles for one band, to settle the reflectance offset.
import { fromUrl } from "geotiff";

const res = await fetch("https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_43REP_20251023_0_L2A");
const item = (await res.json()) as { properties: Record<string, unknown>; assets: Record<string, Record<string, unknown>> };
console.log("baseline", item.properties["s2:processing_baseline"], "boa_offset_applied", item.properties["earthsearch:boa_offset_applied"]);
for (const b of ["nir08", "swir22"]) console.log(b, JSON.stringify(item.assets[b]!["raster:bands"]));
const tiff = await fromUrl(item.assets.swir22!.href as string);
const img = await tiff.getImage();
const [d] = (await img.readRasters({ window: [2000, 2000, 2400, 2400], samples: [0] })) as unknown as [Uint16Array];
const v = [...d].filter((x) => x > 0).sort((a, b) => a - b);
console.log("swir22 DN p1/p50/p99:", v[Math.floor(v.length * 0.01)], v[Math.floor(v.length * 0.5)], v[Math.floor(v.length * 0.99)]);
