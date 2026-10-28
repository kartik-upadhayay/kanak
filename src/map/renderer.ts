// Canvas renderer for the survey map. The land is drawn, never a tile or a photograph: killas from the
// world, real water, roads and the state line from OpenStreetMap, paper grain and two fold creases,
// all on one sheet with a graticule round its edge.
// Zoomed out, field colours come from a raster at 20 m a pixel; zoomed in, each killa is a rotated plot.
import { FieldStatus } from "../core/sim/season.ts";
import { project, WINDOW } from "../core/geo/window.ts";
import { KILLA_H, KILLA_W, type Line, type World } from "../core/world/types.ts";

export interface View {
  cx: number;
  cy: number;
  /** Pixels per metre. */
  scale: number;
  w: number;
  h: number;
}

export interface Palette {
  paper: string;
  paper2: string;
  paper3: string;
  ink: string;
  ink2: string;
  muted: string;
  rule: string;
  accent: string;
  water: string;
  green: string;
  status: string[];
  strawHatch: string;
  abadi: string;
  hatch: string;
  road: string;
  lane: string;
  fire: string;
  fontBody: string;
  fontMono: string;
}

export function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (k: string) => cs.getPropertyValue(k).trim();
  return {
    paper: v("--color-paper"),
    paper2: v("--color-paper-2"),
    paper3: v("--color-paper-3"),
    ink: v("--color-ink"),
    ink2: v("--color-ink-2"),
    muted: v("--color-muted"),
    rule: v("--color-rule"),
    accent: v("--color-accent"),
    water: v("--color-water"),
    green: v("--color-green"),
    status: [v("--map-standing"), v("--map-straw"), v("--map-booked"), v("--map-cleared"), v("--map-burnt")],
    strawHatch: v("--map-straw-hatch"),
    abadi: v("--map-abadi"),
    hatch: v("--map-hatch"),
    road: v("--map-road"),
    lane: v("--map-lane"),
    fire: v("--map-fire"),
    fontBody: v("--font-body"),
    fontMono: v("--font-outlier"),
  };
}

export const RASTER_RES = 20;
export const VECTOR_SCALE = 0.085;

export const toScreen = (v: View, x: number, y: number): [number, number] => [v.w / 2 + (x - v.cx) * v.scale, v.h / 2 - (y - v.cy) * v.scale];
export const toWorld = (v: View, sx: number, sy: number): [number, number] => [v.cx + (sx - v.w / 2) / v.scale, v.cy - (sy - v.h / 2) / v.scale];

/** Field colours at 20 m a pixel, rebuilt when the day or the policy changes. */
export class FieldRaster {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly img: ImageData;
  private readonly rgba: Uint8ClampedArray[];

  constructor(
    private readonly world: World,
    palette: Palette,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.ceil(world.width / RASTER_RES);
    this.canvas.height = Math.ceil(world.height / RASTER_RES);
    this.ctx = this.canvas.getContext("2d")!;
    this.img = this.ctx.createImageData(this.canvas.width, this.canvas.height);
    this.rgba = palette.status.map(toRgba);
  }

  update(statusOfFarm: Uint8Array) {
    const { world, img } = this;
    const data = img.data;
    data.fill(0);
    const W = this.canvas.width;
    const H = this.canvas.height;
    const bw = Math.floor(KILLA_W / RASTER_RES);
    const bh = Math.floor(KILLA_H / RASTER_RES);
    for (let k = 0; k < world.killa.n; k++) {
      const fid = world.killa.farm[k]!;
      if (fid < 0) continue;
      const c = this.rgba[statusOfFarm[fid]!]!;
      const x0 = Math.floor((world.killa.cx[k]! - KILLA_W / 2) / RASTER_RES);
      const y0 = Math.floor((world.height - world.killa.cy[k]! - KILLA_H / 2) / RASTER_RES);
      for (let j = 0; j < bh; j++) {
        const y = y0 + j;
        if (y < 0 || y >= H) continue;
        for (let i = 0; i < bw; i++) {
          const x = x0 + i;
          if (x < 0 || x >= W) continue;
          const o = (y * W + x) * 4;
          data[o] = c[0]!;
          data[o + 1] = c[1]!;
          data[o + 2] = c[2]!;
          data[o + 3] = 255;
        }
      }
    }
    this.ctx.putImageData(img, 0, 0);
  }
}

function toRgba(color: string): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = color;
  x.fillRect(0, 0, 1, 1);
  return x.getImageData(0, 0, 1, 1).data;
}

/** Spatial buckets of killas for culling and picking. */
export class KillaIndex {
  static readonly CELL = 500;
  private readonly cols: number;
  private readonly rows: number;
  private readonly cells: Int32Array[];

  constructor(private readonly world: World) {
    this.cols = Math.ceil(world.width / KillaIndex.CELL);
    this.rows = Math.ceil(world.height / KillaIndex.CELL);
    const lists: number[][] = Array.from({ length: this.cols * this.rows }, () => []);
    for (let k = 0; k < world.killa.n; k++) {
      const i = Math.min(this.cols - 1, Math.floor(world.killa.cx[k]! / KillaIndex.CELL));
      const j = Math.min(this.rows - 1, Math.floor(world.killa.cy[k]! / KillaIndex.CELL));
      lists[j * this.cols + i]!.push(k);
    }
    this.cells = lists.map((l) => Int32Array.from(l));
  }

  *within(x0: number, y0: number, x1: number, y1: number): Generator<number> {
    const i0 = Math.max(0, Math.floor(x0 / KillaIndex.CELL));
    const i1 = Math.min(this.cols - 1, Math.floor(x1 / KillaIndex.CELL));
    const j0 = Math.max(0, Math.floor(y0 / KillaIndex.CELL));
    const j1 = Math.min(this.rows - 1, Math.floor(y1 / KillaIndex.CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) yield* this.cells[j * this.cols + i]!;
  }

  /** The killa under a world point, if any. */
  pick(x: number, y: number): number {
    const w = this.world;
    for (const k of this.within(x - 80, y - 80, x + 80, y + 80)) {
      const a = w.villages[w.killa.village[k]!]!.angle;
      const dx = x - w.killa.cx[k]!;
      const dy = y - w.killa.cy[k]!;
      const u = dx * Math.cos(a) + dy * Math.sin(a);
      const v = -dx * Math.sin(a) + dy * Math.cos(a);
      if (Math.abs(u) <= KILLA_W / 2 && Math.abs(v) <= KILLA_H / 2) return k;
    }
    return -1;
  }
}

export interface Overlay {
  selectedFarm: number | null;
  /** Villages to ring for 72 h risk: index and expected acres. */
  risk: { village: number; acres: number }[];
  atRiskLabel: (acres: number) => string;
  buyerLabel: (name: string, tpd: number) => string;
  /** Real VIIRS detections to mark: world metres and age in days (0 = today). */
  fires: { x: number; y: number; age: number }[];
  /** Machine routes for the day, centre first; `active` ones are the open centre's. */
  routes?: { pts: [number, number][]; active: boolean }[];
  selectedChc?: number | null;
}

type Box = [number, number, number, number];
interface Tag {
  x: number;
  y: number;
  text: string;
  strong: boolean;
  box: Box;
}

const grainCache = new Map<string, CanvasPattern>();
function grain(ctx: CanvasRenderingContext2D, ink: string): CanvasPattern {
  const hit = grainCache.get(ink);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const g = c.getContext("2d")!;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = ink;
  for (let i = 0; i < 2600; i++) {
    g.globalAlpha = 0.018 + rnd() * 0.045;
    g.fillRect(Math.floor(rnd() * 160), Math.floor(rnd() * 160), 1, 1);
  }
  const p = ctx.createPattern(c, "repeat")!;
  grainCache.set(ink, p);
  return p;
}

export function drawMap(
  ctx: CanvasRenderingContext2D,
  view: View,
  world: World,
  raster: FieldRaster,
  index: KillaIndex,
  statusOfFarm: Uint8Array,
  pal: Palette,
  ov: Overlay,
) {
  const { w, h, scale } = view;
  ctx.save();
  // The table under the sheet, then the sheet itself; everything on the land is clipped to it.
  ctx.fillStyle = pal.paper3;
  ctx.fillRect(0, 0, w, h);
  const [sx0, sy0] = toScreen(view, 0, world.height);
  const sw = world.width * scale;
  const sh = world.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx0, sy0, sw, sh);
  ctx.clip();
  ctx.fillStyle = pal.paper;
  ctx.fillRect(sx0, sy0, sw, sh);

  const [wx0, wy1] = toWorld(view, 0, 0);
  const [wx1, wy0] = toWorld(view, w, h);

  // Fields.
  if (scale < VECTOR_SCALE) {
    ctx.imageSmoothingEnabled = scale < 1 / RASTER_RES;
    ctx.drawImage(raster.canvas, sx0, sy0, sw, sh);
  } else {
    drawKillas(ctx, view, world, index, statusOfFarm, pal, [wx0, wy0, wx1, wy1]);
  }

  // Village cores, hatched like buildings on a survey sheet.
  const hatch = hatchPattern(ctx, pal);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = pal.ink2;
  for (const ring of world.layers.abadi) {
    ctx.beginPath();
    ring.forEach(([x, y], i) => {
      const [px, py] = toScreen(view, x, y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = pal.abadi;
    ctx.fill();
    ctx.fillStyle = hatch;
    ctx.fill();
    if (scale > 0.03) ctx.stroke();
  }
  for (const c of world.layers.cores) {
    const [px, py] = toScreen(view, c.x, c.y);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2, c.r * scale), 0, Math.PI * 2);
    ctx.fillStyle = pal.abadi;
    ctx.fill();
    ctx.fillStyle = hatch;
    ctx.fill();
    if (scale > 0.03) ctx.stroke();
  }

  // Water.
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const l of world.layers.water) {
    const width =
      l.kind === "river" ? Math.max(2.4, 90 * scale) : l.kind === "canal" ? Math.max(1.4, 26 * scale) : l.kind === "ditch" ? (scale > 0.05 ? 0.7 : 0) : Math.max(0.9, 12 * scale);
    if (!width) continue;
    strokeLine(ctx, view, l, pal.water, width, l.kind === "drain" ? [3, 2] : []);
  }

  // Roads: main roads in ink, village lanes faint until zoomed in.
  for (const l of world.layers.roads) {
    if (l.kind === "unclassified") {
      if (scale > 0.035) strokeLine(ctx, view, l, pal.lane, scale > 0.1 ? 1.1 : 0.6, []);
      continue;
    }
    const width = l.kind === "trunk" ? 2.4 : l.kind === "tertiary" ? 0.9 : 1.5;
    strokeLine(ctx, view, l, l.kind === "tertiary" ? pal.lane : pal.road, width, []);
  }
  for (const l of world.layers.rail) {
    strokeLine(ctx, view, l, pal.ink, 2.2, []);
    strokeLine(ctx, view, l, pal.paper2, 1.2, [6, 6]);
  }

  // The state line, a surveyor's dash-dot.
  for (const l of world.layers.border) strokeLine(ctx, view, l, pal.paper2, 5, []);
  for (const l of world.layers.border) strokeLine(ctx, view, l, pal.ink, 1.6, [12, 4, 2, 4]);

  // Paper: grain and two fold creases, on the map only.
  ctx.fillStyle = grain(ctx, pal.ink);
  ctx.fillRect(sx0, sy0, sw, sh);
  for (const [fx, fy, vertical] of [
    [world.width / 3, 0, true],
    [0, world.height / 2, false],
  ] as const) {
    const [px, py] = toScreen(view, fx, fy);
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = pal.ink;
    if (vertical) ctx.fillRect(Math.round(px), 0, 1, h);
    else ctx.fillRect(0, Math.round(py), w, 1);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = pal.paper2;
    if (vertical) ctx.fillRect(Math.round(px) + 1, 0, 1, h);
    else ctx.fillRect(0, Math.round(py) + 1, w, 1);
    ctx.globalAlpha = 1;
  }

  // Tags reserve their room first, so village names give way to them.
  const tags: Tag[] = [];
  const placeTag = (x: number, y: number, text: string, strong: boolean, flipX = 0) => {
    ctx.font = `500 12px ${pal.fontBody}`;
    const pw = ctx.measureText(text).width + 14;
    // Near the sheet's right edge the tag hangs to the left of its anchor instead.
    if (x + pw > sx0 + sw - 8) x = flipX - pw;
    y = Math.min(Math.max(y, sy0 + 16), sy0 + sh - 16);
    const box: Box = [x, y - 11, x + pw, y + 11];
    if (tags.some((t) => overlaps(t.box, box))) return;
    tags.push({ x, y, text, strong, box });
  };
  for (const b of world.buyers) {
    const [px, py] = toScreen(view, b.x, b.y);
    placeTag(px + 12, py - 20, sw < 700 ? b.name : ov.buyerLabel(b.name, b.designTonnesPerDay), true, px - 12);
  }

  // Risk rings: dotted, sized by acres likely to burn in the next 72 hours.
  for (const { village, acres } of ov.risk) {
    const v = world.villages[village]!;
    const [px, py] = toScreen(view, v.x, v.y);
    const r = 14 + Math.sqrt(acres) * 2.2;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.setLineDash([1.5, 3.5]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = pal.ink;
    ctx.stroke();
    ctx.setLineDash([]);
    // On a small sheet the rings speak for themselves; the figures come back once zoomed in.
    if (sw >= 700) placeTag(px + r * 0.72 + 4, py - r * 0.72 - 4, ov.atRiskLabel(acres), false, px - r * 0.72 - 4);
  }

  // Real VIIRS detections: a disc the size of the 375 m pixel once zoomed in, older ones fainter.
  for (const f of ov.fires) {
    const [px, py] = toScreen(view, f.x, f.y);
    const r = Math.max(4, 187 * scale);
    const footprint = r > 8;
    const alpha = f.age === 0 ? 1 : f.age === 1 ? 0.6 : 0.35;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = pal.fire;
    ctx.globalAlpha = footprint ? alpha * 0.22 : alpha;
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = footprint ? 2 : 1.5;
    ctx.strokeStyle = footprint ? pal.fire : pal.paper2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Village names, set like a surveyor's: small, sentence case, dropped where they would collide.
  drawVillageNames(ctx, view, world, pal, tags.map((t) => t.box));

  // The day's machine routes: dashed like a surveyor's track, the open centre's in tangerine on top.
  for (const pass of [false, true]) {
    for (const r of ov.routes ?? []) {
      if (r.active !== pass) continue;
      ctx.beginPath();
      r.pts.forEach(([x, y], i) => {
        const [px, py] = toScreen(view, x, y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.setLineDash(pass ? [7, 4] : [3, 4]);
      ctx.lineWidth = pass ? 2.5 : 1;
      ctx.strokeStyle = pass ? pal.accent : pal.ink2;
      ctx.globalAlpha = pass ? 1 : 0.55;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (pass) {
        for (const [x, y] of r.pts.slice(1)) {
          const [px, py] = toScreen(view, x, y);
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = pal.ink;
          ctx.fill();
        }
      }
    }
  }

  // Machine centres (triangles) and the straw buyer (diamond).
  for (const c of world.chcs) {
    const [px, py] = toScreen(view, c.x, c.y);
    const s = ov.selectedChc === c.idx ? 9 : 6;
    ctx.beginPath();
    ctx.moveTo(px, py - s - 6);
    ctx.lineTo(px + s, py + s - 6);
    ctx.lineTo(px - s, py + s - 6);
    ctx.closePath();
    ctx.fillStyle = ov.selectedChc === c.idx ? pal.accent : pal.ink;
    ctx.strokeStyle = ov.selectedChc === c.idx ? pal.ink : pal.paper2;
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
  }
  for (const b of world.buyers) {
    const [px, py] = toScreen(view, b.x, b.y);
    const s = 8;
    ctx.beginPath();
    ctx.moveTo(px, py - s);
    ctx.lineTo(px + s, py);
    ctx.lineTo(px, py + s);
    ctx.lineTo(px - s, py);
    ctx.closePath();
    ctx.fillStyle = pal.ink;
    ctx.strokeStyle = pal.paper2;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }
  for (const t of tags) drawTag(ctx, pal, t);

  // The open farm: its plots edged in tangerine.
  if (ov.selectedFarm !== null && world.farms[ov.selectedFarm]) {
    const f = world.farms[ov.selectedFarm]!;
    const a = world.villages[f.village]!.angle;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = pal.accent;
    for (const k of f.killas) {
      const [px, py] = toScreen(view, world.killa.cx[k]!, world.killa.cy[k]!);
      plot(ctx, px, py, Math.max(3, (KILLA_W / 2) * scale), Math.max(3, (KILLA_H / 2) * scale), a);
    }
  }
  ctx.restore();

  // Sheet edge and graticule, in the margin.
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(Math.round(sx0) + 0.5, Math.round(sy0) + 0.5, Math.round(sw), Math.round(sh));
  drawGraticule(ctx, view, pal, [sx0, sy0, sw, sh]);
  ctx.restore();
}

function drawGraticule(ctx: CanvasRenderingContext2D, view: View, pal: Palette, [sx0, sy0, sw, sh]: [number, number, number, number]) {
  const { south, west, north, east } = WINDOW.bbox;
  ctx.font = `400 11px ${pal.fontMono}`;
  ctx.fillStyle = pal.muted;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1;
  // The coarsest of 0.01°, 0.05° or 0.1° that keeps ticks at least 70 px apart (0.01° of longitude ≈ 966 m here).
  const step = [0.01, 0.05, 0.1].find((s) => s * 96_600 * view.scale >= 70) ?? 0.1;
  ctx.textBaseline = "bottom";
  ctx.textAlign = "center";
  for (let lon = Math.ceil(west / step) * step; lon <= east + 1e-9; lon += step) {
    const [x] = toScreen(view, ...project(lon, south));
    if (x < sx0 + 20 || x > sx0 + sw - 20) continue;
    ctx.beginPath();
    ctx.moveTo(x, sy0);
    ctx.lineTo(x, sy0 + 7);
    ctx.moveTo(x, sy0 + sh);
    ctx.lineTo(x, sy0 + sh - 7);
    ctx.stroke();
    if (sy0 > 16) ctx.fillText(`${lon.toFixed(2)}° E`, x, sy0 - 3);
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let lat = Math.ceil(south / step) * step; lat <= north + 1e-9; lat += step) {
    const [, y] = toScreen(view, ...project(west, lat));
    if (y < sy0 + 14 || y > sy0 + sh - 14) continue;
    ctx.beginPath();
    ctx.moveTo(sx0, y);
    ctx.lineTo(sx0 + 7, y);
    ctx.moveTo(sx0 + sw, y);
    ctx.lineTo(sx0 + sw - 7, y);
    ctx.stroke();
    if (sx0 > 64) ctx.fillText(`${lat.toFixed(2)}° N`, sx0 - 5, y);
  }
  ctx.textAlign = "start";
}

function drawKillas(
  ctx: CanvasRenderingContext2D,
  view: View,
  world: World,
  index: KillaIndex,
  statusOfFarm: Uint8Array,
  pal: Palette,
  [x0, y0, x1, y1]: [number, number, number, number],
) {
  const inset = view.scale > 0.2 ? 1.6 : 0.6;
  const paths = pal.status.map(() => new Path2D());
  const bookedEdge = new Path2D();
  for (const k of index.within(x0 - 100, y0 - 100, x1 + 100, y1 + 100)) {
    const fid = world.killa.farm[k]!;
    if (fid < 0) continue;
    const st = statusOfFarm[fid]!;
    const [px, py] = toScreen(view, world.killa.cx[k]!, world.killa.cy[k]!);
    const a = world.villages[world.killa.village[k]!]!.angle;
    const hw = Math.max(0.5, (KILLA_W / 2) * view.scale - inset);
    const hh = Math.max(0.5, (KILLA_H / 2) * view.scale - inset);
    addPlot(paths[st]!, px, py, hw, hh, a);
    if (st === FieldStatus.Booked && view.scale > 0.14) addPlot(bookedEdge, px, py, hw - 1, hh - 1, a);
  }
  pal.status.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fill(paths[i]!);
  });
  if (view.scale > 0.22) {
    // Straw lying gets a sienna hatch so it reads without colour.
    ctx.save();
    ctx.clip(paths[FieldStatus.Straw]!);
    ctx.strokeStyle = pal.strawHatch;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let d = -view.h; d < view.w; d += 7) {
      ctx.moveTo(d, view.h);
      ctx.lineTo(d + view.h, 0);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 1.4;
  ctx.stroke(bookedEdge);
}

function addPlot(p: Path2D, px: number, py: number, hw: number, hh: number, a: number) {
  // Screen y points down, so the rotation flips sign.
  const c = Math.cos(-a);
  const s = Math.sin(-a);
  p.moveTo(px + -hw * c - -hh * s, py + -hw * s + -hh * c);
  p.lineTo(px + hw * c - -hh * s, py + hw * s + -hh * c);
  p.lineTo(px + hw * c - hh * s, py + hw * s + hh * c);
  p.lineTo(px + -hw * c - hh * s, py + -hw * s + hh * c);
  p.closePath();
}

function plot(ctx: CanvasRenderingContext2D, px: number, py: number, hw: number, hh: number, a: number) {
  const p = new Path2D();
  addPlot(p, px, py, hw, hh, a);
  ctx.stroke(p);
}

function strokeLine(ctx: CanvasRenderingContext2D, view: View, l: Line, color: string, width: number, dash: number[]) {
  ctx.beginPath();
  l.pts.forEach(([x, y], i) => {
    const [px, py] = toScreen(view, x, y);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

const hatchCache = new Map<string, CanvasPattern>();
function hatchPattern(ctx: CanvasRenderingContext2D, pal: Palette): CanvasPattern {
  const hit = hatchCache.get(pal.hatch);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 6;
  const g = c.getContext("2d")!;
  g.strokeStyle = pal.hatch;
  g.globalAlpha = 0.55;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(0, 6);
  g.lineTo(6, 0);
  g.stroke();
  const p = ctx.createPattern(c, "repeat")!;
  hatchCache.set(pal.hatch, p);
  return p;
}

const overlaps = (a: Box, b: Box) => !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);

function drawVillageNames(ctx: CanvasRenderingContext2D, view: View, world: World, pal: Palette, reserved: Box[]) {
  const placed: Box[] = [...reserved];
  const order = [...world.villages].sort((a, b) => rankPlace(b.place) - rankPlace(a.place));
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const v of order) {
    if (v.place === "hamlet" && view.scale < 0.06) continue;
    const town = v.place === "town";
    ctx.font = `${town ? 600 : 500} ${town ? 15 : 12}px ${pal.fontBody}`;
    const [px, py] = toScreen(view, v.x, v.y);
    const tw = ctx.measureText(v.name).width;
    const box: Box = [px + 8, py - 9, px + 12 + tw, py + 9];
    if (box[2] < 0 || box[0] > view.w || box[3] < 0 || box[1] > view.h) continue;
    if (placed.some((b) => overlaps(b, box))) continue;
    placed.push(box);
    ctx.strokeStyle = pal.paper;
    ctx.lineWidth = 3.5;
    ctx.strokeText(v.name, px + 10, py);
    ctx.fillStyle = town ? pal.ink : pal.ink2;
    ctx.fillText(v.name, px + 10, py);
  }
}

const rankPlace = (p: string) => (p === "town" ? 3 : p === "village" ? 2 : 1);

function drawTag(ctx: CanvasRenderingContext2D, pal: Palette, t: Tag) {
  ctx.font = `500 12px ${pal.fontBody}`;
  ctx.textBaseline = "middle";
  const [x0, y0, x1, y1] = t.box;
  ctx.fillStyle = t.strong ? pal.ink : pal.paper2;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 4);
  ctx.fill();
  if (!t.strong) ctx.stroke();
  ctx.fillStyle = t.strong ? pal.paper2 : pal.ink;
  ctx.fillText(t.text, t.x + 7, t.y + 0.5);
}
