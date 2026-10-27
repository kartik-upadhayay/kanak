// What the screens show about a farm on a given day, worked out from the world and one season run.
import { dayToDate, FieldStatus, HR_INCENTIVE_PER_ACRE, Method, statusAt, type Season } from "../core/sim/season.ts";
import { fmtDate, fmtNum, type Lang, type StringKey } from "../core/i18n/strings.ts";
import type { World } from "../core/world/types.ts";
import type { PersonName } from "../core/world/names.ts";

export const nameIn = (n: PersonName, lang: Lang) => (lang === "hi" ? n.hi : n.en);

export function statusArray(world: World, s: Season, d: number): Uint8Array {
  const out = new Uint8Array(world.farms.length);
  for (const f of world.farms) out[f.id] = statusAt(world, s, f.id, d);
  return out;
}

type T = (key: StringKey, vars?: Record<string, string | number>) => string;

export function chcName(world: World, fid: number): string {
  const f = world.farms[fid]!;
  const chc = world.chcs[world.villages[f.village]!.chc]!;
  return world.villages[chc.village]!.name;
}

export function planText(world: World, s: Season, fid: number, d: number, t: T, lang: Lang): string {
  const st = statusAt(world, s, fid, d);
  if (st === FieldStatus.Standing) return t("card.notYet");
  if (st === FieldStatus.Burnt) return t("card.burntOn", { date: fmtDate(dayToDate(s.burnt[fid]!), lang) });
  const method = s.method[fid] === Method.Sold ? t("card.sold", { buyer: world.buyers[0]?.name ?? "" }) : t("card.seeder", { chc: chcName(world, fid) });
  if (st === FieldStatus.Cleared) return `${method}. ${t("card.doneOn", { date: fmtDate(dayToDate(s.cleared[fid]!), lang) })}`;
  if (st === FieldStatus.Booked) {
    return s.cleared[fid]! >= 0 ? t("card.slot", { method, date: fmtDate(dayToDate(s.cleared[fid]!), lang, true) }) : t("card.waiting");
  }
  return t("card.noBooking");
}

export function incentiveText(world: World, fid: number, t: T, lang: Lang): string {
  const f = world.farms[fid]!;
  if (world.villages[f.village]!.state === "HR") {
    return t("card.hrIncentive", { acres: f.acres, total: fmtNum(f.acres * HR_INCENTIVE_PER_ACRE, lang) });
  }
  return t("card.pbRecord");
}
