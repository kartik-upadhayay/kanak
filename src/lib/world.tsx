import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import osmData from "../../data/osm-window.json";
import buyerData from "../../data/buyers.json";
import windowData from "../../data/window.json";
import scanData from "../../data/s2/scan-2025.json";
import landUrl from "../../data/s2/land-2025.png?url";
import { buildWorld } from "../core/world/build.ts";
import { simulateSeason, type Season } from "../core/sim/season.ts";
import { applyTruth, farmTruth, type FarmTruth } from "../core/sim/truth.ts";
import type { BuyerData, OsmWindow, WindowData, World } from "../core/world/types.ts";

export interface Sim {
  world: World;
  kanak: Season;
  statusQuo: Season;
  /** What Sentinel-2 saw on each farm's land in 2025, when the land picture loaded. */
  truth: FarmTruth | null;
}

type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; sim: Sim };

const SimContext = createContext<Load>({ state: "loading" });

async function loadLand(): Promise<ImageData> {
  const img = new Image();
  img.src = landUrl;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

export function SimProvider({ children }: { children: ReactNode }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    // Let the shell paint first; building 2.5 lakh killas and two seasons takes most of a second.
    const id = setTimeout(async () => {
      try {
        const world = buildWorld(osmData as unknown as OsmWindow, (buyerData as { buyers: BuyerData[] }).buyers, 2025, windowData as unknown as WindowData);
        let truth: FarmTruth | null = null;
        try {
          const land = await loadLand();
          truth = farmTruth(world, { cell: scanData.land.cell, w: land.width, h: land.height, rgba: land.data });
          applyTruth(world, truth);
        } catch {
          // Without the land picture the seasons run fully simulated.
        }
        const sim = { world, truth, kanak: simulateSeason(world, "kanak", 2025, truth), statusQuo: simulateSeason(world, "status-quo", 2025, truth) };
        if (alive) setLoad({ state: "ready", sim });
      } catch (e) {
        if (alive) setLoad({ state: "error", message: e instanceof Error ? e.message : String(e) });
      }
    }, 30);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, []);
  return <SimContext.Provider value={load}>{children}</SimContext.Provider>;
}

export const useSimLoad = () => useContext(SimContext);
