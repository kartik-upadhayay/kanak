// Features for the 72-hour burn-risk model, on a 0.02° grid (about 2 × 2 km) over the paddy belt.
// One row = one cell on one season day; the target is "VIIRS sees at least one fire in this cell in the
// next three days". Everything here is computable on the morning of the day, from past fires and weather.
export const BELT = { west: 73.8, south: 28.8, east: 77.6, north: 32.6 } as const;
export const CELL = 0.02;
export const COLS = Math.round((BELT.east - BELT.west) / CELL);
export const ROWS = Math.round((BELT.north - BELT.south) / CELL);
/** Season days are indexed from 25 Sep (-6) to 3 Dec (63); day 0 is 1 Oct. */
export const FIRST_DAY = -6;
export const DAYS = 70;

export const FEATURES = [
  "hist",
  "histNbr",
  "histNow",
  "histNowNbr",
  "rec1",
  "rec3",
  "recNbr3",
  "recWide7",
  "cum",
  "t",
  "t2",
  "rainPast3",
  "rainNext3",
  "rhNext3",
  "windNext3",
] as const;
export type FeatureName = (typeof FEATURES)[number];

export const cellOf = (lon: number, lat: number): number => {
  const i = Math.floor((lon - BELT.west) / CELL);
  const j = Math.floor((lat - BELT.south) / CELL);
  return i < 0 || j < 0 || i >= COLS || j >= ROWS ? -1 : j * COLS + i;
};
export const cellCentre = (c: number): [number, number] => [BELT.west + ((c % COLS) + 0.5) * CELL, BELT.south + (Math.floor(c / COLS) + 0.5) * CELL];

/** Fires per cell per day for one season, one count per 375 m pixel per day across satellites. */
export class FireCube {
  readonly counts = new Uint16Array(COLS * ROWS * DAYS);
  constructor(rows: number[][]) {
    const seen = new Set<string>();
    for (const [lat, lon, d] of rows) {
      const k = `${Math.round(lat! / 0.0034)}:${Math.round(lon! / 0.0039)}:${d}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const c = cellOf(lon!, lat!);
      const di = d! - FIRST_DAY;
      if (c < 0 || di < 0 || di >= DAYS) continue;
      this.counts[c * DAYS + di]!++;
    }
  }
  at(c: number, d: number): number {
    const di = d - FIRST_DAY;
    return di < 0 || di >= DAYS ? 0 : this.counts[c * DAYS + di]!;
  }
  sum(c: number, d0: number, d1: number): number {
    let s = 0;
    for (let d = d0; d <= d1; d++) s += this.at(c, d);
    return s;
  }
  total(c: number): number {
    return this.sum(c, FIRST_DAY, FIRST_DAY + DAYS - 1);
  }
}

export interface WeatherGrid {
  step: number;
  points: { lat: number; lon: number; day0: number; rain: number[]; rh: number[]; wind: number[] }[];
}

export class Weather {
  private readonly nearest = new Int16Array(COLS * ROWS);
  constructor(private readonly grid: WeatherGrid) {
    for (let c = 0; c < COLS * ROWS; c++) {
      const [lon, lat] = cellCentre(c);
      let best = 0;
      let bd = Infinity;
      grid.points.forEach((p, i) => {
        const dd = (p.lon - lon) ** 2 + (p.lat - lat) ** 2;
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      });
      this.nearest[c] = best;
    }
  }
  private series(c: number, key: "rain" | "rh" | "wind", d0: number, d1: number, agg: "sum" | "mean"): number {
    const p = this.grid.points[this.nearest[c]!]!;
    let s = 0;
    let n = 0;
    for (let d = d0; d <= d1; d++) {
      const v = p[key][d - p.day0];
      if (v === undefined) continue;
      s += v;
      n++;
    }
    return agg === "sum" ? s : n ? s / n : 0;
  }
  rain = (c: number, d0: number, d1: number) => this.series(c, "rain", d0, d1, "sum");
  rh = (c: number, d0: number, d1: number) => this.series(c, "rh", d0, d1, "mean");
  wind = (c: number, d0: number, d1: number) => this.series(c, "wind", d0, d1, "mean");
}

/**
 * Past seasons in a cell: mean fires per season, and mean fires on each season day, because a village
 * harvests, and burns, at much the same time every year.
 */
export class History {
  readonly cell = new Float32Array(COLS * ROWS);
  readonly nbr = new Float32Array(COLS * ROWS);
  private readonly daily = new Float32Array(COLS * ROWS * DAYS);
  constructor(past: FireCube[]) {
    if (!past.length) return;
    for (let c = 0; c < COLS * ROWS; c++) {
      let total = 0;
      for (const cube of past) {
        for (let di = 0; di < DAYS; di++) {
          const v = cube.counts[c * DAYS + di]!;
          if (!v) continue;
          this.daily[c * DAYS + di]! += v / past.length;
          total += v;
        }
      }
      this.cell[c] = total / past.length;
    }
    for (let c = 0; c < COLS * ROWS; c++) this.nbr[c] = neighbourhood(c, (k) => this.cell[k]!, true) / 9;
  }
  /** Mean past fires in the cell over season days d0..d1. */
  window(c: number, d0: number, d1: number): number {
    let s = 0;
    for (let d = Math.max(d0, FIRST_DAY); d <= Math.min(d1, FIRST_DAY + DAYS - 1); d++) s += this.daily[c * DAYS + d - FIRST_DAY]!;
    return s;
  }
}

function neighbourhood(c: number, f: (k: number) => number, includeSelf: boolean, radius = 1): number {
  const i = c % COLS;
  const j = Math.floor(c / COLS);
  let s = 0;
  for (let dj = -radius; dj <= radius; dj++)
    for (let di = -radius; di <= radius; di++) {
      if (!includeSelf && !di && !dj) continue;
      const I = i + di;
      const J = j + dj;
      if (I < 0 || J < 0 || I >= COLS || J >= ROWS) continue;
      s += f(J * COLS + I);
    }
  return s;
}

export function features(c: number, d: number, cube: FireCube, hist: History, wx: Weather): number[] {
  const t = d / 45;
  return [
    Math.log1p(hist.cell[c]!),
    Math.log1p(hist.nbr[c]!),
    Math.log1p(hist.window(c, d - 2, d + 4)),
    Math.log1p(neighbourhood(c, (k) => hist.window(k, d - 2, d + 4), false) / 8),
    Math.log1p(cube.sum(c, d - 1, d - 1) + neighbourhood(c, (k) => cube.sum(k, d - 1, d - 1), false) / 8),
    Math.log1p(cube.sum(c, d - 3, d - 1)),
    Math.log1p(neighbourhood(c, (k) => cube.sum(k, d - 3, d - 1), false)),
    Math.log1p(neighbourhood(c, (k) => cube.sum(k, d - 7, d - 1), false, 2) / 24),
    Math.log1p(cube.sum(c, FIRST_DAY, d - 1)),
    t,
    t * t,
    Math.log1p(wx.rain(c, d - 3, d - 1)),
    Math.log1p(wx.rain(c, d, d + 2)),
    wx.rh(c, d, d + 2) / 100,
    wx.wind(c, d, d + 2) / 20,
  ];
}

export const target = (c: number, d: number, cube: FireCube) => (cube.sum(c, d, d + 2) > 0 ? 1 : 0);

export interface RiskModel {
  features: readonly string[];
  mean: number[];
  std: number[];
  w: number[];
  b: number;
}

export function predict(m: RiskModel, x: number[]): number {
  let z = m.b;
  for (let k = 0; k < x.length; k++) z += (m.w[k]! * (x[k]! - m.mean[k]!)) / m.std[k]!;
  return 1 / (1 + Math.exp(-z));
}
