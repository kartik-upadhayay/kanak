// Builds the demo world from real OpenStreetMap geography: each real village gets its own consolidation
// grid of killas (one acre each, five by five to a murabba), rotated a little, clipped to the area that is
// nearer to it than to any other village, and kept off village cores, rivers, canals and main roads.
// Farms, owners, harvest dates and machine centres on top of that grid are simulated and seeded.
import { project, unproject, WINDOW_SIZE_M } from "../geo/window.ts";
import { between, clamp, hashSeed, intBetween, normal, pick, rng } from "./rng.ts";
import { ownerName } from "./names.ts";
import {
  KILLA_H,
  KILLA_W,
  MURABBA_GAP,
  type BuyerData,
  type Chc,
  type Farm,
  type Line,
  type OsmWindow,
  type Pt,
  type Village,
  type WindowData,
  type World,
} from "./types.ts";

const MASK_RES = 20;
const NEAR_RES = 100;
const PITCH_U = 5 * KILLA_W + MURABBA_GAP;
const PITCH_V = 5 * KILLA_H + MURABBA_GAP;

const WATER_HALF: Record<string, number> = { river: 45, canal: 14, drain: 8, stream: 8 };
const ROAD_HALF: Record<string, number> = { trunk: 14, primary: 10, secondary: 8, tertiary: 5 };

export function buildWorld(osm: OsmWindow, buyerData: BuyerData[], seed = 2025, real: WindowData | null = null): World {
  const [width, height] = WINDOW_SIZE_M;
  const r = rng(seed);
  const proj = (pts: Pt[]): Pt[] => pts.map(([lon, lat]) => project(lon, lat));

  const water: Line[] = osm.water.map((w) => ({ kind: w.kind, name: w.name, pts: proj(w.coords) }));
  const roads: Line[] = osm.roads.map((w) => ({ kind: w.kind, name: w.name, pts: proj(w.coords) }));
  const rail: Line[] = osm.rail.map((w) => ({ kind: "rail", name: null, pts: proj(w.coords) }));
  const border: Line[] = osm.border.map((w) => ({ kind: "state", name: null, pts: proj(w.coords) }));
  const abadi: Pt[][] = osm.abadi.map((a) => proj(a.coords));

  // Villages. Without real data, burn propensity gets a regional pattern so neighbours resemble each other;
  // with it, propensity is re-ranked from VIIRS history once the village areas are known (below).
  const phase = between(r, 0, Math.PI * 2);
  const realFires = new Map(real?.villages.map((v) => [v.osmId, v.fires]) ?? []);
  const villages: Village[] = osm.villages.map((v, idx) => {
    const [x, y] = project(v.lon, v.lat);
    const vr = rng(hashSeed(seed, v.id));
    const regional = 0.22 * Math.sin(x / 9000 + phase) * Math.cos(y / 7000 - phase);
    return {
      idx,
      osmId: v.id,
      name: v.name,
      place: v.place,
      state: v.state,
      x,
      y,
      angle: between(vr, -0.24, 0.24),
      propensity: clamp(0.4 + regional + normal(vr, 0, 0.12), 0.08, 0.85),
      fires: realFires.get(v.id) ?? null,
      coreR: v.place === "town" ? 450 : v.place === "hamlet" ? 110 : 210,
      chc: -1,
    };
  });

  // Obstacle mask: built-up areas, water and main roads take no killas.
  const mw = Math.ceil(width / MASK_RES);
  const mh = Math.ceil(height / MASK_RES);
  const mask = new Uint8Array(mw * mh);
  for (const ring of abadi) fillPolygon(mask, mw, mh, ring);
  const ringCentres = abadi.map(centroid);
  const cores: { x: number; y: number; r: number }[] = [];
  for (const v of villages) {
    const covered = ringCentres.some(([cx, cy]) => Math.hypot(cx - v.x, cy - v.y) < 500);
    if (!covered) {
      cores.push({ x: v.x, y: v.y, r: v.coreR });
      stampDisc(mask, mw, mh, v.x, v.y, v.coreR);
    }
  }
  for (const w of water) if (WATER_HALF[w.kind]) bufferLine(mask, mw, mh, w.pts, WATER_HALF[w.kind]!);
  for (const w of roads) if (ROAD_HALF[w.kind]) bufferLine(mask, mw, mh, w.pts, ROAD_HALF[w.kind]!);
  for (const w of rail) bufferLine(mask, mw, mh, w.pts, 8);

  // Nearest-village raster: each village's grid stops where the next village's starts.
  const nw = Math.ceil(width / NEAR_RES);
  const nh = Math.ceil(height / NEAR_RES);
  const near = new Uint16Array(nw * nh);
  const vb = villages.map(() => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
  for (let j = 0; j < nh; j++) {
    for (let i = 0; i < nw; i++) {
      const x = (i + 0.5) * NEAR_RES;
      const y = (j + 0.5) * NEAR_RES;
      let best = 0;
      let bd = Infinity;
      for (const v of villages) {
        const d = (v.x - x) ** 2 + (v.y - y) ** 2;
        if (d < bd) {
          bd = d;
          best = v.idx;
        }
      }
      near[j * nw + i] = best;
      const b = vb[best]!;
      b.x0 = Math.min(b.x0, x - NEAR_RES);
      b.y0 = Math.min(b.y0, y - NEAR_RES);
      b.x1 = Math.max(b.x1, x + NEAR_RES);
      b.y1 = Math.max(b.y1, y + NEAR_RES);
    }
  }
  const nearAt = (x: number, y: number) =>
    near[clamp(Math.floor(y / NEAR_RES), 0, nh - 1) * nw + clamp(Math.floor(x / NEAR_RES), 0, nw - 1)]!;
  const masked = (x: number, y: number) => mask[clamp(Math.floor(y / MASK_RES), 0, mh - 1) * mw + clamp(Math.floor(x / MASK_RES), 0, mw - 1)] === 1;

  // Killas, village by village, grouped into murabbas in plough order (a snake through the rows).
  const cx: number[] = [];
  const cy: number[] = [];
  const kv: number[] = [];
  const murabbas: { village: number; killas: number[] }[] = [];
  for (const v of villages) {
    const b = vb[v.idx]!;
    if (!Number.isFinite(b.x0)) continue;
    const vr = rng(hashSeed(seed, "grid", v.osmId));
    const cos = Math.cos(v.angle);
    const sin = Math.sin(v.angle);
    const pu = between(vr, 0, PITCH_U);
    const pv = between(vr, 0, PITCH_V);
    const corners: Pt[] = [
      [b.x0, b.y0],
      [b.x1, b.y0],
      [b.x0, b.y1],
      [b.x1, b.y1],
    ];
    const local = corners.map(([x, y]) => [(x - v.x) * cos + (y - v.y) * sin, -(x - v.x) * sin + (y - v.y) * cos]);
    const u0 = Math.min(...local.map((p) => p[0]!));
    const u1 = Math.max(...local.map((p) => p[0]!));
    const v0 = Math.min(...local.map((p) => p[1]!));
    const v1 = Math.max(...local.map((p) => p[1]!));
    for (let mv = Math.floor((v0 - pv) / PITCH_V); mv <= Math.ceil((v1 - pv) / PITCH_V); mv++) {
      for (let mu = Math.floor((u0 - pu) / PITCH_U); mu <= Math.ceil((u1 - pu) / PITCH_U); mu++) {
        const inMurabba: number[] = [];
        for (let j = 0; j < 5; j++) {
          for (let k = 0; k < 5; k++) {
            const i = j % 2 === 0 ? k : 4 - k;
            const lu = pu + mu * PITCH_U + i * KILLA_W + KILLA_W / 2;
            const lv = pv + mv * PITCH_V + j * KILLA_H + KILLA_H / 2;
            const x = v.x + lu * cos - lv * sin;
            const y = v.y + lu * sin + lv * cos;
            if (x < KILLA_W / 2 || y < KILLA_H / 2 || x > width - KILLA_W / 2 || y > height - KILLA_H / 2) continue;
            if (nearAt(x, y) !== v.idx || masked(x, y)) continue;
            inMurabba.push(cx.length);
            cx.push(x);
            cy.push(y);
            kv.push(v.idx);
          }
        }
        if (inMurabba.length) murabbas.push({ village: v.idx, killas: inMurabba });
      }
    }
  }

  // Real history: rank villages by VIIRS detections per acre over the three seasons before the replay
  // (2022–24) and spread propensity over 0.12–0.78 by rank, so the most fire-prone villages burn most often.
  if (real) {
    const acresOf = Array.from({ length: villages.length }, () => 0);
    for (const v of kv) acresOf[v]!++;
    const past = [2022, 2023, 2024].map((s) => real.seasons.indexOf(s)).filter((i) => i >= 0);
    const rate = villages.map((v) => (v.fires ? past.reduce((s, i) => s + v.fires![i]!, 0) / Math.max(acresOf[v.idx]!, 50) : 0));
    const order = villages.map((v) => v.idx).sort((a, b) => rate[a]! - rate[b]! || a - b);
    order.forEach((vi, rank) => {
      villages[vi]!.propensity = 0.12 + (0.66 * rank) / Math.max(1, order.length - 1);
    });
  }

  // Farms: runs of killas along the plough order; median holding about 2.2 acres (0.9 ha).
  const villageHarvestMean = villages.map((v) => normal(rng(hashSeed(seed, "harvest", v.osmId)), 24, 3));
  const farmOf = new Int32Array(cx.length).fill(-1);
  const farms: Farm[] = [];
  for (const m of murabbas) {
    let at = 0;
    while (at < m.killas.length) {
      const size = clamp(Math.round(Math.exp(normal(r, Math.log(2.2), 0.75))), 1, 25);
      const killas = m.killas.slice(at, at + size);
      at += size;
      const id = farms.length;
      const v = villages[m.village]!;
      const harvestDay = Math.round(clamp(normal(r, villageHarvestMean[m.village]!, 6), 6, 44));
      farms.push({
        id,
        village: m.village,
        killas,
        acres: killas.length,
        owner: ownerName(r, v.state),
        harvestDay,
        sowBy: Math.min(harvestDay + intBetween(r, 9, 16), 48),
        aware: r() < 0.62,
        patience: intBetween(r, 1, 4),
      });
      for (const k of killas) farmOf[k] = id;
    }
  }

  // Custom hiring centres: spread across the window by farthest-point sampling, one per ~5 villages.
  const chcVillages = farthestPoints(villages, Math.max(4, Math.round(villages.length / 5)), r);
  const chcs: Chc[] = chcVillages.map((vi, idx) => ({
    idx,
    village: vi,
    x: villages[vi]!.x,
    y: villages[vi]!.y,
    superSeeders: 0,
    balers: 0,
    capacity: 0,
  }));
  for (const v of villages) {
    let best = 0;
    let bd = Infinity;
    for (const c of chcs) {
      const d = Math.hypot(c.x - v.x, c.y - v.y);
      if (d < bd) {
        bd = d;
        best = c.idx;
      }
    }
    v.chc = best;
  }
  const acresByChc = Array.from({ length: chcs.length }, () => 0);
  for (const f of farms) acresByChc[villages[f.village]!.chc]! += f.acres;
  for (const c of chcs) {
    // Enough machine-days to clear the cluster in about 20 working days if nothing is wasted.
    const need = acresByChc[c.idx]! / 20;
    c.balers = Math.max(1, Math.round((need * 0.25) / 20));
    c.superSeeders = Math.max(1, Math.round((need * 0.75) / 8));
    c.capacity = c.balers * 20 + c.superSeeders * 8;
  }

  const buyers = buyerData.map((b) => {
    const [x, y] = project(b.lon, b.lat);
    return { ...b, x, y };
  });

  // Each farm's 2 km cell in the model's risk grid.
  const riskCellOfFarm = new Int16Array(farms.length).fill(-1);
  if (real) {
    const cells = real.risk.cells;
    for (const f of farms) {
      const k = f.killas[0]!;
      const [lon, lat] = unproject(cx[k]!, cy[k]!);
      let best = -1;
      let bd = Infinity;
      cells.forEach(([clon, clat], i) => {
        const d = (clon - lon) ** 2 + (clat - lat) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      riskCellOfFarm[f.id] = best;
    }
  }

  return {
    width,
    height,
    villages,
    killa: { n: cx.length, cx: Float32Array.from(cx), cy: Float32Array.from(cy), village: Uint16Array.from(kv), farm: farmOf },
    farms,
    chcs,
    buyers,
    layers: { water, roads, rail, border, abadi, cores },
    real,
    riskCellOfFarm,
  };
}

function farthestPoints(villages: Village[], k: number, r: () => number): number[] {
  const towns = villages.filter((v) => v.place === "town").map((v) => v.idx);
  const chosen = [towns.length ? pick(r, towns) : 0];
  const dist = villages.map((v) => Math.hypot(v.x - villages[chosen[0]!]!.x, v.y - villages[chosen[0]!]!.y));
  while (chosen.length < k) {
    let best = 0;
    for (let i = 1; i < dist.length; i++) if (dist[i]! > dist[best]!) best = i;
    chosen.push(best);
    for (let i = 0; i < dist.length; i++) {
      dist[i] = Math.min(dist[i]!, Math.hypot(villages[i]!.x - villages[best]!.x, villages[i]!.y - villages[best]!.y));
    }
  }
  return chosen;
}

function centroid(ring: Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const [px, py] of ring) {
    x += px;
    y += py;
  }
  return [x / ring.length, y / ring.length];
}

function fillPolygon(mask: Uint8Array, mw: number, mh: number, ring: Pt[]) {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [, y] of ring) {
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  for (let j = Math.max(0, Math.floor(y0 / MASK_RES)); j <= Math.min(mh - 1, Math.ceil(y1 / MASK_RES)); j++) {
    const y = (j + 0.5) * MASK_RES;
    const xs: number[] = [];
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const [xi, yi] = ring[i]!;
      const [xk, yk] = ring[k]!;
      if (yi > y !== yk > y) xs.push(xi + ((y - yi) / (yk - yi)) * (xk - xi));
    }
    xs.sort((a, b) => a - b);
    for (let n = 0; n + 1 < xs.length; n += 2) {
      for (let i = Math.max(0, Math.floor(xs[n]! / MASK_RES)); i <= Math.min(mw - 1, Math.floor(xs[n + 1]! / MASK_RES)); i++) {
        mask[j * mw + i] = 1;
      }
    }
  }
}

function stampDisc(mask: Uint8Array, mw: number, mh: number, x: number, y: number, rad: number) {
  const rc = Math.ceil(rad / MASK_RES);
  const ci = Math.floor(x / MASK_RES);
  const cj = Math.floor(y / MASK_RES);
  for (let j = cj - rc; j <= cj + rc; j++) {
    if (j < 0 || j >= mh) continue;
    for (let i = ci - rc; i <= ci + rc; i++) {
      if (i < 0 || i >= mw) continue;
      if (((i + 0.5) * MASK_RES - x) ** 2 + ((j + 0.5) * MASK_RES - y) ** 2 <= rad * rad) mask[j * mw + i] = 1;
    }
  }
}

function bufferLine(mask: Uint8Array, mw: number, mh: number, pts: Pt[], half: number) {
  for (let s = 1; s < pts.length; s++) {
    const [x0, y0] = pts[s - 1]!;
    const [x1, y1] = pts[s]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / (MASK_RES / 2)));
    for (let t = 0; t <= steps; t++) stampDisc(mask, mw, mh, x0 + ((x1 - x0) * t) / steps, y0 + ((y1 - y0) * t) / steps, Math.max(half, MASK_RES / 2));
  }
}
