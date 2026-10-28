import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import osmData from "../../data/osm-window.json";
import buyerData from "../../data/buyers.json";
import windowData from "../../data/window.json";
import { buildWorld } from "../core/world/build.ts";
import { simulateSeason, type Season } from "../core/sim/season.ts";
import type { BuyerData, OsmWindow, WindowData, World } from "../core/world/types.ts";

export interface Sim {
  world: World;
  kanak: Season;
  statusQuo: Season;
}

type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; sim: Sim };

const SimContext = createContext<Load>({ state: "loading" });

export function SimProvider({ children }: { children: ReactNode }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    // Let the shell paint first; building 2.5 lakh killas and two seasons takes most of a second.
    const id = setTimeout(() => {
      try {
        const world = buildWorld(osmData as unknown as OsmWindow, (buyerData as { buyers: BuyerData[] }).buyers, 2025, windowData as unknown as WindowData);
        setLoad({ state: "ready", sim: { world, kanak: simulateSeason(world, "kanak"), statusQuo: simulateSeason(world, "status-quo") } });
      } catch (e) {
        setLoad({ state: "error", message: e instanceof Error ? e.message : String(e) });
      }
    }, 30);
    return () => clearTimeout(id);
  }, []);
  return <SimContext.Provider value={load}>{children}</SimContext.Provider>;
}

export const useSimLoad = () => useContext(SimContext);
