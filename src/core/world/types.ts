import type { PersonName } from "./names.ts";

export type StateCode = "PB" | "HR";
export type Pt = [number, number];

/** data/osm-window.json, as written by data-pipeline/fetch-osm.ts (lon/lat). */
export interface OsmWindow {
  source: string;
  fetched: string;
  bbox: { south: number; west: number; north: number; east: number };
  villages: { id: number; name: string; nameHi: string | null; place: string; state: StateCode; lon: number; lat: number }[];
  water: { kind: string; name: string | null; coords: Pt[] }[];
  roads: { kind: string; name: string | null; coords: Pt[] }[];
  rail: { coords: Pt[] }[];
  abadi: { coords: Pt[] }[];
  border: { coords: Pt[] }[];
}

export interface BuyerData {
  id: string;
  name: string;
  kind: string;
  village: string;
  state: StateCode;
  lon: number;
  lat: number;
  designTonnesPerDay: number;
}

export interface Village {
  idx: number;
  osmId: number;
  name: string;
  place: string;
  state: StateCode;
  x: number;
  y: number;
  /** Rotation of this village's consolidation grid, radians. */
  angle: number;
  /** Simulated tendency to burn when time runs out (0–1). Replaced by FIRMS history in phase 1. */
  propensity: number;
  /** Village core drawn when OSM has no residential outline for it (metres). */
  coreR: number;
  chc: number;
}

export interface Farm {
  id: number;
  village: number;
  killas: number[];
  acres: number;
  owner: PersonName;
  /** Season day the paddy is cut (day 0 = 1 Oct). */
  harvestDay: number;
  /** Day the farmer wants the field clear to sow wheat. */
  sowBy: number;
  /** Already uses the machine-booking route without being contacted. */
  aware: boolean;
  /** Days an unaware farmer waits after harvest before striking the match. */
  patience: number;
}

export interface Chc {
  idx: number;
  village: number;
  x: number;
  y: number;
  superSeeders: number;
  balers: number;
  /** Acres per day the centre can clear. */
  capacity: number;
}

export interface Buyer extends BuyerData {
  x: number;
  y: number;
}

export interface Line {
  kind: string;
  name: string | null;
  pts: Pt[];
}

export interface World {
  width: number;
  height: number;
  villages: Village[];
  killa: { n: number; cx: Float32Array; cy: Float32Array; village: Uint16Array; farm: Int32Array };
  farms: Farm[];
  chcs: Chc[];
  buyers: Buyer[];
  layers: { water: Line[]; roads: Line[]; rail: Line[]; border: Line[]; abadi: Pt[][]; cores: { x: number; y: number; r: number }[] };
}

/** One killa: 40 × 36 karam (≈ 67 × 60 m, one acre). A murabba is 5 × 5 killas. */
export const KILLA_W = 67;
export const KILLA_H = 60;
export const MURABBA_GAP = 5;
