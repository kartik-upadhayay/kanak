// Season-to-date totals for one policy, for the Ledger screen.
import { FieldStatus, HR_INCENTIVE_PER_ACRE, Method, statusAt, STRAW_TONNES_PER_ACRE, type Season } from "../core/sim/season.ts";
import type { World } from "../core/world/types.ts";

/** kg of CO2 per tonne of paddy straw burnt (Punjab study, International Energy Journal 2021). Factors vary across studies. */
export const CO2_KG_PER_T = 1460;
/** kg of PM2.5 per tonne of rice straw burnt, spread burning (8.3 ± 2.2 g/kg, compiled field measurements). */
export const PM25_KG_PER_T = 8.3;

export interface Ledger {
  cleared: number;
  soldTonnes: number;
  seederAcres: number;
  burnt: number;
  messages: number;
  calls: number;
  /** Haryana fields cleared in time and not burnt: the ₹1,200/acre the state pays out. */
  incentiveRs: number;
  incentiveAcres: number;
}

export function ledger(world: World, s: Season, d: number): Ledger {
  const out: Ledger = { cleared: 0, soldTonnes: 0, seederAcres: 0, burnt: 0, messages: 0, calls: 0, incentiveRs: 0, incentiveAcres: 0 };
  for (const f of world.farms) {
    const st = statusAt(world, s, f.id, d);
    if (st === FieldStatus.Burnt) out.burnt += f.acres;
    if (st !== FieldStatus.Cleared) continue;
    out.cleared += f.acres;
    if (s.method[f.id] === Method.Sold) out.soldTonnes += f.acres * STRAW_TONNES_PER_ACRE;
    else out.seederAcres += f.acres;
    if (world.villages[f.village]!.state === "HR") {
      out.incentiveAcres += f.acres;
      out.incentiveRs += f.acres * HR_INCENTIVE_PER_ACRE;
    }
  }
  for (let k = 0; k <= d; k++) {
    out.messages += s.totals[k]!.messages;
    out.calls += s.totals[k]!.calls;
  }
  return out;
}
