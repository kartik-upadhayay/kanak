import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { MapView } from "../map/MapView.tsx";
import type { Overlay } from "../map/renderer.ts";
import { SeasonClock } from "../ui/SeasonClock.tsx";
import { NotebookCard } from "../ui/NotebookCard.tsx";
import { PhonePanel } from "../ui/PhonePanel.tsx";
import { rankQueue, villageRisk, type Reason } from "../core/risk/score.ts";
import { FieldStatus } from "../core/sim/season.ts";
import { fmtNum, type StringKey } from "../core/i18n/strings.ts";
import { nameIn, statusArray } from "../lib/derive.ts";
import { project } from "../core/geo/window.ts";
import type { Choice } from "../core/messages/templates.ts";
import { useAppParams, useT } from "../lib/params.ts";
import type { Sim } from "../lib/world.tsx";

const CARD_W = 344;

export function MapScreen({ sim }: { sim: Sim }) {
  const t = useT();
  const { search } = useLocation();
  const [p, set] = useAppParams();
  const { world } = sim;
  // A farm named in the URL (from the queue, or a shared link) opens centred.
  const [focus, setFocus] = useState(p.farm !== null ? { farm: p.farm, key: 0 } : null);
  // "Book machine" opens the thread with the farmer's choice already made.
  const [preset, setPreset] = useState<Choice | null>(null);
  const season = p.policy === "kanak" ? sim.kanak : sim.statusQuo;
  const other = p.policy === "kanak" ? sim.statusQuo : sim.kanak;
  const status = useMemo(() => statusArray(world, season, p.day), [world, season, p.day]);
  const totals = season.totals[p.day]!;
  const otherTotals = other.totals[p.day]!;
  const queue = useMemo(() => rankQueue(world, season, p.day).filter((r) => r.reasons.some((x) => x.key === "reason.noBooking")), [world, season, p.day]);

  // Real VIIRS detections in the window over the last three replay days.
  const realFires = useMemo(
    () =>
      (world.real?.fires["2025"] ?? [])
        .filter(([, , d]) => d <= p.day && d >= p.day - 2)
        .map(([lon, lat, d]) => {
          const [x, y] = project(lon, lat);
          return { x, y, age: p.day - d };
        }),
    [world, p.day],
  );

  const overlay: Overlay = useMemo(() => {
    const acres = villageRisk(world, season, p.day);
    const risk = [...acres]
      .map((a, village) => ({ village, acres: a }))
      .filter((r) => r.acres >= 8)
      .sort((a, b) => b.acres - a.acres)
      .slice(0, 6);
    return {
      selectedFarm: p.farm,
      risk,
      atRiskLabel: (n) => t("map.atRisk", { n: fmtNum(n, p.lang) }),
      buyerLabel: (name, tpd) => t("map.buyerTag", { name, tpd }),
      fires: realFires,
    };
  }, [world, season, p.day, p.farm, p.lang, t, realFires]);

  const figures: { key: StringKey; acres: number; status: number }[] = [
    { key: "fig.standing", acres: totals.standing, status: FieldStatus.Standing },
    { key: "fig.straw", acres: totals.straw, status: FieldStatus.Straw },
    { key: "fig.booked", acres: totals.booked, status: FieldStatus.Booked },
    { key: "fig.cleared", acres: totals.cleared, status: FieldStatus.Cleared },
    { key: "fig.burnt", acres: totals.burnt, status: FieldStatus.Burnt },
  ];
  const reasonText = (r: Reason) => t(r.key, "n" in r ? { n: r.n } : undefined);

  return (
    <div className="map-screen">
      <MapView world={world} statusOfFarm={status} overlay={overlay} focus={focus} onPick={(farm) => set({ farm, chat: null })}>
        {(project, view) => {
          if (p.farm === null || !world.farms[p.farm]) return null;
          const f = world.farms[p.farm]!;
          let sx = 0;
          let sy = 0;
          for (const k of f.killas) {
            const [x, y] = project(world.killa.cx[k]!, world.killa.cy[k]!);
            sx += x;
            sy += y;
          }
          sx /= f.killas.length;
          sy /= f.killas.length;
          const right = sx + 28 + CARD_W < view.w - 16;
          const left = right ? sx + 28 : Math.max(16, sx - 28 - CARD_W);
          const top = Math.min(Math.max(16, sy - 120), view.h - 520);
          return (
            <NotebookCard
              world={world}
              season={season}
              fid={p.farm}
              style={{ left, top: Math.max(16, top), width: CARD_W }}
              onMessage={() => {
                setPreset(null);
                set({ chat: p.farm });
              }}
              onBook={() => {
                setPreset("seeder");
                set({ chat: p.farm });
              }}
              onClose={() => set({ farm: null, chat: null })}
            />
          );
        }}
      </MapView>

      <aside className="rail">
        <SeasonClock />

        <section className="rail-section" aria-labelledby="fig-title">
          <h2 id="fig-title">{t("fig.title")}</h2>
          <ul className="figures ruled">
            {figures.map((fg) => (
              <li key={fg.key}>
                <span className={`swatch swatch--${fg.status}`} aria-hidden />
                <span className="figures-label">{t(fg.key)}</span>
                <span className="figures-value num">
                  {fmtNum(fg.acres, p.lang)} <span className="unit">{t("fig.acres")}</span>
                </span>
              </li>
            ))}
          </ul>
          {world.real && (
            <p className="fires-line">
              <span className="fire-dot" aria-hidden />
              <span>{t("fig.fires")}</span>
              <span className="num">{realFires.length}</span>
            </p>
          )}
          <p className="compare">
            {p.policy === "kanak"
              ? t("fig.compare", { n: fmtNum(otherTotals.burnt, p.lang) })
              : t("fig.compareKanak", { n: fmtNum(otherTotals.burnt, p.lang) })}
          </p>
        </section>

        <section className="rail-section" aria-labelledby="call-title">
          <div className="rail-head">
            <h2 id="call-title">{t("call.title")}</h2>
            <Link className="link" to={{ pathname: "/queue", search }}>
              {t("call.open")}
            </Link>
          </div>
          <p className="rail-sub">{t("call.sub")}</p>
          {queue.length === 0 ? (
            <p className="empty">{t("call.empty")}</p>
          ) : (
            <ol className="calls ruled">
              {queue.slice(0, 5).map((r) => {
                const f = world.farms[r.fid]!;
                return (
                  <li key={r.fid} className={p.farm === r.fid ? "is-open" : undefined}>
                    <button
                      className="calls-row"
                      onClick={() => {
                        set({ farm: r.fid, chat: null });
                        setFocus((f) => ({ farm: r.fid, key: (f?.key ?? 0) + 1 }));
                      }}
                    >
                      <span className="calls-name">{nameIn(f.owner, p.lang)}</span>
                      <span className="calls-meta">
                        {world.villages[f.village]!.name}, <span className="num">{f.acres}</span> {t(f.acres === 1 ? "fig.acre" : "fig.acres")}
                      </span>
                      <span className="calls-why chips">
                        {r.reasons.slice(1, 3).map((x, j) => (
                          <span className="chip" key={j}>
                            {reasonText(x)}
                          </span>
                        ))}
                      </span>
                      <span className="calls-risk num" title={t("card.priority")}>
                        {Math.round(r.priority * 100)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <p className="honest">{t("honest")}</p>
      </aside>

      {p.chat !== null && world.farms[p.chat] && <PhonePanel world={world} season={season} fid={p.chat} preset={preset} onClose={() => set({ chat: null })} />}
    </div>
  );
}
