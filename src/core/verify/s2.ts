// Sentinel-2 L2A from Earth Search (Element 84, no key, CORS open): find scenes, and read the 20 m bands
// for one UTM box straight out of the cloud-optimised GeoTIFFs with HTTP range requests.
// The same code runs in the data pipeline (Node) and in the Verify screen (browser).
import { fromUrl } from "geotiff";
import proj4 from "proj4";

export const STAC = "https://earth-search.aws.element84.com/v1/search";
/** All four tiles over the demo window are in UTM zone 43 N. */
export const UTM43 = "+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs";
export const RES = 20;

export interface Scene {
  id: string;
  date: string;
  tile: string;
  cloud: number;
  hrefs: Record<"nir08" | "swir16" | "swir22" | "scl" | "visual", string>;
  /** Reflectance = DN * scale + offset. */
  scale: number;
  offset: number;
}

export function toUtm(lon: number, lat: number): [number, number] {
  return proj4("EPSG:4326", UTM43, [lon, lat]) as [number, number];
}
export function fromUtm(x: number, y: number): [number, number] {
  return proj4(UTM43, "EPSG:4326", [x, y]) as [number, number];
}

type StacItem = {
  id: string;
  properties: Record<string, unknown>;
  assets: Record<string, { href: string; "raster:bands"?: { scale?: number; offset?: number }[] }>;
};

export async function searchScenes(bbox: [number, number, number, number], from: string, to: string, maxCloud = 30): Promise<Scene[]> {
  const res = await fetch(STAC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ collections: ["sentinel-2-l2a"], bbox, datetime: `${from}T00:00:00Z/${to}T23:59:59Z`, limit: 500 }),
  });
  if (!res.ok) throw new Error(`Earth Search ${res.status}`);
  const items = ((await res.json()) as { features: StacItem[] }).features;
  const scenes = items
    .map((f): Scene => {
      const band = f.assets.nir08?.["raster:bands"]?.[0] ?? {};
      return {
        id: f.id,
        date: String(f.properties.datetime).slice(0, 10),
        tile: String(f.properties["s2:mgrs_tile"] ?? f.id.split("_")[1]),
        cloud: Number(f.properties["eo:cloud_cover"] ?? 100),
        hrefs: {
          nir08: f.assets.nir08!.href,
          swir16: f.assets.swir16!.href,
          swir22: f.assets.swir22!.href,
          scl: f.assets.scl!.href,
          visual: f.assets.visual!.href,
        },
        scale: band.scale ?? 0.0001,
        // Earth Search already subtracts the baseline-04.00 offset from these COGs when this flag is set, though
        // the band metadata still lists -0.1; applying it twice drives dark pixels negative.
        offset: f.properties["earthsearch:boa_offset_applied"] === true ? 0 : (band.offset ?? -0.1),
      };
    })
    .filter((s) => s.cloud <= maxCloud);
  // Where a tile was processed twice on one day, keep the clearer copy.
  const best = new Map<string, Scene>();
  for (const s of scenes) {
    const k = `${s.date}:${s.tile}`;
    if (!best.has(k) || best.get(k)!.cloud > s.cloud) best.set(k, s);
  }
  return [...best.values()].sort((a, b) => a.date.localeCompare(b.date) || a.tile.localeCompare(b.tile));
}

/** A 20 m grid in UTM 43 N; x0/y1 is the top-left corner. */
export interface Grid {
  x0: number;
  y1: number;
  w: number;
  h: number;
}

export function gridFor(west: number, south: number, east: number, north: number): Grid {
  const corners = [toUtm(west, south), toUtm(east, south), toUtm(west, north), toUtm(east, north)];
  const x0 = Math.floor(Math.min(...corners.map((c) => c[0])) / RES) * RES;
  const x1 = Math.ceil(Math.max(...corners.map((c) => c[0])) / RES) * RES;
  const y0 = Math.floor(Math.min(...corners.map((c) => c[1])) / RES) * RES;
  const y1 = Math.ceil(Math.max(...corners.map((c) => c[1])) / RES) * RES;
  return { x0, y1, w: (x1 - x0) / RES, h: (y1 - y0) / RES };
}

/**
 * Reads one 20 m band of one scene into the grid. Cells the scene does not cover stay NaN.
 * `raw` skips the reflectance conversion (for the SCL class band).
 */
export async function readBand(href: string, grid: Grid, into: Float32Array, scale = 1, offset = 0, raw = false): Promise<number> {
  // S3 drops the odd connection mid-read; three tries with a pause covers it.
  for (let attempt = 0; ; attempt++) {
    try {
      return await readBandOnce(href, grid, into, scale, offset, raw);
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}

async function readBandOnce(href: string, grid: Grid, into: Float32Array, scale: number, offset: number, raw: boolean): Promise<number> {
  const tiff = await fromUrl(href, { allowFullFile: false });
  const img = await tiff.getImage();
  const [ox, oy] = img.getOrigin() as [number, number];
  const [rx] = img.getResolution() as [number, number];
  const step = Math.round(RES / rx);
  const iw = img.getWidth();
  const ih = img.getHeight();
  // The grid in this image's pixels (image rows run north to south).
  const c0 = Math.max(0, Math.floor((grid.x0 - ox) / rx));
  const r0 = Math.max(0, Math.floor((oy - grid.y1) / rx));
  const c1 = Math.min(iw, Math.ceil((grid.x0 + grid.w * RES - ox) / rx));
  const r1 = Math.min(ih, Math.ceil((oy - (grid.y1 - grid.h * RES)) / rx));
  if (c1 <= c0 || r1 <= r0) return 0;
  const [data] = (await img.readRasters({ window: [c0, r0, c1, r1], samples: [0] })) as unknown as [ArrayLike<number>];
  const ww = c1 - c0;
  let filled = 0;
  for (let r = r0; r < r1; r += step) {
    const gy = Math.round((grid.y1 - (oy - (r + 0.5) * rx)) / RES - 0.5);
    if (gy < 0 || gy >= grid.h) continue;
    for (let c = c0; c < c1; c += step) {
      const gx = Math.round((ox + (c + 0.5) * rx - grid.x0) / RES - 0.5);
      if (gx < 0 || gx >= grid.w) continue;
      const dn = data[(r - r0) * ww + (c - c0)]!;
      if (dn === 0) continue; // nodata
      into[gy * grid.w + gx] = raw ? dn : dn * scale + offset;
      filled++;
    }
  }
  return filled;
}

/**
 * True-colour crop from a scene's 10 m "visual" COG: a box of w × h pixels at 10 m whose top-left corner is
 * (x0, y1) in UTM 43 N. Returns RGBA with alpha 0 where the scene has no data.
 */
export async function readVisual(href: string, x0: number, y1: number, w: number, h: number): Promise<Uint8ClampedArray> {
  const out = new Uint8ClampedArray(w * h * 4);
  const tiff = await fromUrl(href, { allowFullFile: false });
  const img = await tiff.getImage();
  const [ox, oy] = img.getOrigin() as [number, number];
  const [rx] = img.getResolution() as [number, number];
  const c0 = Math.round((x0 - ox) / rx);
  const r0 = Math.round((oy - y1) / rx);
  const window = [Math.max(0, c0), Math.max(0, r0), Math.min(img.getWidth(), c0 + w), Math.min(img.getHeight(), r0 + h)];
  if (window[2]! <= window[0]! || window[3]! <= window[1]!) return out;
  const bands = (await img.readRasters({ window, samples: [0, 1, 2] })) as unknown as ArrayLike<number>[];
  const ww = window[2]! - window[0]!;
  for (let r = window[1]!; r < window[3]!; r++)
    for (let c = window[0]!; c < window[2]!; c++) {
      const k = (r - window[1]!) * ww + (c - window[0]!);
      const R = bands[0]![k]!;
      const G = bands[1]![k]!;
      const B = bands[2]![k]!;
      if (!R && !G && !B) continue;
      out.set([R, G, B, 255], ((r - r0) * w + (c - c0)) * 4);
    }
  return out;
}

/** Scene classification classes that are a clear look at the ground: vegetation, bare soil, water, unclassified. */
export const CLEAR_SCL = new Set([4, 5, 6, 7]);

export const nbr = (nir: number, swir2: number) => (nir - swir2) / (nir + swir2);
/** Mid-infrared burn index (Trigg & Flasse 2001) on Sentinel-2's two SWIR bands. */
export const mirbi = (swir1: number, swir2: number) => 10 * swir2 - 9.8 * swir1 + 2;
