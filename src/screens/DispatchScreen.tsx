import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { MapView } from "../map/MapView.tsx";
import type { Overlay } from "../map/renderer.ts";
import { dayPlan, farmCentre, fmtClock } from "../core/sim/dayplan.ts";
import { Method } from "../core/sim/season.ts";
import { fmtNum } from "../core/i18n/strings.ts";
import { nameIn, statusArray } from "../lib/derive.ts";
import { useAppParams, useT } from "../lib/params.ts";
import type { Sim } from "../lib/world.tsx";
import { SeasonClock } from "../ui/SeasonClock.tsx";

const CENTRE_PICK_PX = 14;

export function DispatchScreen({ sim }: { sim: Sim }) {
  const t = useT();
  const [p, set] = useAppParams();
  const { world } = sim;
  const season = p.policy === "kanak" ? sim.kanak : sim.statusQuo;
  const status = useMemo(() => statusArray(world, season, p.day), [world, season, p.day]);
  const plans = useMemo(() => dayPlan(world, season, p.day), [world, season, p.day]);
  const open = p.chc !== null && world.chcs[p.chc] ? p.chc : null;
  // A centre named in the URL opens centred, like a farm on the map screen.
  const [focusAt, setFocusAt] = useState<{ x: number; y: number; scale: number; key: number } | null>(() =>
    open !== null ? { x: world.chcs[open]!.x, y: world.chcs[open]!.y, scale: 0.12, key: 0 } : null,
  );

  const totals = plans.reduce(
    (a, pl) => ({
      out: a.out + new Set(pl.jobs.map((j) => j.machine)).size,
      acres: a.acres + pl.acres,
      tonnes: a.tonnes + pl.soldTonnes,
      waiting: a.waiting + pl.waiting,
    }),
    { out: 0, acres: 0, tonnes: 0, waiting: 0 },
  );
  const fleet = world.chcs.reduce((s, c) => s + c.balers + c.superSeeders, 0);
  const buyerDaily = world.buyers.reduce((s, b) => s + b.designTonnesPerDay, 0);

  const overlay: Overlay = useMemo(() => {
    const routes: { pts: [number, number][]; active: boolean }[] = [];
    // Only the open centre's routes: all 1,300 machines at once read as a smudge.
    for (const pl of plans) {
      if (pl.chc !== open) continue;
      const c = world.chcs[pl.chc]!;
      const byMachine = new Map<string, [number, number][]>();
      for (const j of pl.jobs) {
        if (!byMachine.has(j.machine)) byMachine.set(j.machine, [[c.x, c.y]]);
        byMachine.get(j.machine)!.push(farmCentre(world, j.fid));
      }
      for (const pts of byMachine.values()) routes.push({ pts, active: pl.chc === open });
    }
    return { selectedFarm: null, risk: [], atRiskLabel: () => "", buyerLabel: (name) => name, fires: [], routes, selectedChc: open };
  }, [plans, world, open]);

  const pick = (chc: number) => {
    set({ chc });
    const c = world.chcs[chc]!;
    setFocusAt((f) => ({ x: c.x, y: c.y, scale: 0.12, key: (f?.key ?? 0) + 1 }));
  };

  const plan = open !== null ? plans[open]! : null;
  const centreName = (chc: number) => world.villages[world.chcs[chc]!.village]!.name;

  return (
    <div className="dispatch-screen">
      <MapView
        world={world}
        statusOfFarm={status}
        overlay={overlay}
        focusAt={focusAt}
        onPick={() => undefined}
        onClickWorld={(x, y, mpp) => {
          const hit = world.chcs.find((c) => Math.hypot(c.x - x, c.y - y) < CENTRE_PICK_PX * mpp);
          if (hit) pick(hit.idx);
          return true;
        }}
      />
      <aside className="rail rail--wide">
        <SeasonClock />
        <header className="screen-head">
          <h2>{t("d.title")}</h2>
          <p className="rail-sub">{p.policy === "kanak" ? t("d.sub") : t("d.subSq")}</p>
        </header>
        <dl className="stat-row">
          <div>
            <dt>{t("d.working")}</dt>
            <dd className="num">
              {fmtNum(totals.out, p.lang)}
              <span className="unit"> / {fmtNum(fleet, p.lang)}</span>
            </dd>
          </div>
          <div>
            <dt>{t("d.acres")}</dt>
            <dd className="num">{fmtNum(totals.acres, p.lang)}</dd>
          </div>
          <div>
            <dt>{t("d.toBuyer")}</dt>
            <dd className="num">
              {fmtNum(totals.tonnes, p.lang)}
              <span className="unit"> / {buyerDaily} t</span>
            </dd>
          </div>
          <div>
            <dt>{t("d.waiting")}</dt>
            <dd className="num">{fmtNum(totals.waiting, p.lang)}</dd>
          </div>
        </dl>

        <table className="table table--compact">
          <thead>
            <tr>
              <th scope="col">{t("d.centre")}</th>
              <th scope="col" className="num">{t("d.jobs")}</th>
              <th scope="col" className="num">{t("q.acres")}</th>
              <th scope="col">{t("d.load")}</th>
              <th scope="col" className="num">{t("d.waitingShort")}</th>
            </tr>
          </thead>
          <tbody>
            {[...plans]
              .sort((a, b) => b.acres - a.acres)
              .map((pl) => {
                const load = Math.min(1, pl.acres / pl.capacity);
                return (
                  <tr key={pl.chc} className={pl.chc === open ? "is-open" : undefined}>
                    <td>
                      <button className="link-button" onClick={() => pick(pl.chc)}>
                        {centreName(pl.chc)}
                      </button>
                    </td>
                    <td className="num">{pl.jobs.length}</td>
                    <td className="num">{fmtNum(pl.acres, p.lang)}</td>
                    <td>
                      <span className="load" aria-label={`${Math.round(load * 100)}%`}>
                        <span style={{ width: `${Math.round(load * 100)}%` }} />
                      </span>
                    </td>
                    <td className="num">{pl.waiting}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </aside>

      {plan && (
        <article className="entry job-sheet" aria-label={t("d.sheet", { name: centreName(plan.chc) })}>
          <header className="entry-head">
            <span className="entry-kind">{t("d.sheet", { name: centreName(plan.chc) })}</span>
            <span className="entry-when">
              {t("d.machineCount", { s: world.chcs[plan.chc]!.superSeeders, b: world.chcs[plan.chc]!.balers })}
            </span>
            <button className="entry-close" aria-label={t("act.close")} onClick={() => set({ chc: null })}>
              <X size={16} aria-hidden />
            </button>
          </header>
          {plan.jobs.length === 0 ? (
            <p className="empty job-empty">{t("d.noJobs")}</p>
          ) : (
            <div className="job-scroll">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th scope="col">{t("d.machine")}</th>
                    <th scope="col">{t("d.time")}</th>
                    <th scope="col">{t("d.field")}</th>
                    <th scope="col" className="num">{t("q.acres")}</th>
                    <th scope="col">{t("d.method")}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.jobs.map((j) => {
                    const f = world.farms[j.fid]!;
                    return (
                      <tr key={j.fid}>
                        <td className="num">{j.machine}</td>
                        <td className="num">
                          {fmtClock(j.start)}–{fmtClock(j.end)}
                        </td>
                        <td>
                          {nameIn(f.owner, p.lang)}
                          <span className="muted">, {world.villages[f.village]!.name}</span>
                        </td>
                        <td className="num">{f.acres}</td>
                        <td>{j.method === Method.Sold ? t("d.sold") : t("d.seeder")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>
      )}
      {!plan && <p className="dispatch-hint">{t("d.pick")}</p>}
    </div>
  );
}
