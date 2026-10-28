// The demo window: Lehragaga and Khanauri (Sangrur, Punjab) across the state line to the Guhla–Kaithal side
// (Haryana). The west edge takes in the Verbio CBG plant at Bhutal Kalan, a real straw buyer.
// Provisional until pick-region confirms it against 2024–25 VIIRS fire counts.
export const WINDOW = {
  id: "lehragaga-guhla",
  bbox: { south: 29.78, west: 75.84, north: 30.0, east: 76.32 },
} as const;

const R = 6371008.8;
const toRad = (d: number) => (d * Math.PI) / 180;
const LAT0 = toRad((WINDOW.bbox.south + WINDOW.bbox.north) / 2);

/** Local equirectangular projection in metres from the window's south-west corner (error < 0.1% at this size). */
export function project(lon: number, lat: number): [number, number] {
  const x = toRad(lon - WINDOW.bbox.west) * R * Math.cos(LAT0);
  const y = toRad(lat - WINDOW.bbox.south) * R;
  return [x, y];
}

export function unproject(x: number, y: number): [number, number] {
  const lon = WINDOW.bbox.west + (x / (R * Math.cos(LAT0)) / Math.PI) * 180;
  const lat = WINDOW.bbox.south + (y / R / Math.PI) * 180;
  return [lon, lat];
}

export const WINDOW_SIZE_M = project(WINDOW.bbox.east, WINDOW.bbox.north);

export function haversineM(a: [number, number], b: [number, number]): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
