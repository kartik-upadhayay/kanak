import { useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router";
import { rankQueue, type Reason } from "../core/risk/score.ts";
import { dayToDate, FieldStatus, statusAt } from "../core/sim/season.ts";
import { fmtDate, type StringKey } from "../core/i18n/strings.ts";
import { useAppParams, useT } from "../lib/params.ts";
import { nameIn } from "../lib/derive.ts";
import type { Sim } from "../lib/world.tsx";
import { Segmented } from "../ui/Segmented.tsx";
import { SeasonClock } from "../ui/SeasonClock.tsx";
import { PhonePanel } from "../ui/PhonePanel.tsx";

type Filter = "all" | "unbooked" | "booked";

export function QueueScreen({ sim }: { sim: Sim }) {
  const t = useT();
  const nav = useNavigate();
  const { search } = useLocation();
  const [p, set] = useAppParams();
  const [filter, setFilter] = useState<Filter>("unbooked");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(50);
  const { world } = sim;
  const season = p.policy === "kanak" ? sim.kanak : sim.statusQuo;
  const ranked = useMemo(() => rankQueue(world, season, p.day), [world, season, p.day]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return ranked.filter((r) => {
      const booked = statusAt(world, season, r.fid, p.day) === FieldStatus.Booked;
      if (filter === "unbooked" && booked) return false;
      if (filter === "booked" && !booked) return false;
      if (!needle) return true;
      const f = world.farms[r.fid]!;
      return f.owner.en.toLowerCase().includes(needle) || f.owner.hi.includes(needle) || world.villages[f.village]!.name.toLowerCase().includes(needle);
    });
  }, [ranked, filter, q, world, season, p.day]);

  const reasonText = (r: Reason) => t(r.key, "n" in r ? { n: r.n } : undefined);
  const openOnMap = (fid: number) => {
    const sp = new URLSearchParams(search);
    sp.set("farm", String(fid));
    nav({ pathname: "/", search: `?${sp}` });
  };

  return (
    <div className="queue-screen">
      <div className="queue-main">
        <header className="screen-head">
          <h1>{t("q.title")}</h1>
          <p className="lead">{t("q.sub", { n: rows.length.toLocaleString(p.lang === "hi" ? "hi-IN" : "en-IN") })}</p>
        </header>
        <div className="filters">
          <Segmented
            label={t("q.status")}
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setShown(50);
            }}
            options={[
              { value: "unbooked", label: t("q.unbooked") },
              { value: "booked", label: t("q.booked") },
              { value: "all", label: t("q.all") },
            ]}
          />
          <label className="field field--inline">
            <span>{t("q.search")}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} type="search" />
          </label>
        </div>
        <div className="sheet">
          {rows.length === 0 ? (
            <p className="empty">{t("q.empty")}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col" className="num">{t("q.rank")}</th>
                  <th scope="col">{t("q.farmer")}</th>
                  <th scope="col">{t("q.village")}</th>
                  <th scope="col" className="num">{t("q.acres")}</th>
                  <th scope="col">{t("q.harvested")}</th>
                  <th scope="col" className="num">{t("q.left")}</th>
                  <th scope="col" className="num">{t("q.risk")}</th>
                  <th scope="col">{t("q.why")}</th>
                  <th scope="col">{t("q.status")}</th>
                  <th scope="col"><span className="visually-hidden">{t("act.message")}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, shown).map((r, i) => {
                  const f = world.farms[r.fid]!;
                  const v = world.villages[f.village]!;
                  const st = statusAt(world, season, r.fid, p.day);
                  return (
                    <tr key={r.fid}>
                      <td className="num muted">{i + 1}</td>
                      <td>
                        <button className="link-button" onClick={() => openOnMap(r.fid)}>
                          {nameIn(f.owner, p.lang)}
                        </button>
                      </td>
                      <td>
                        {v.name} <span className="muted">{t(`state.${v.state}` as StringKey)}</span>
                      </td>
                      <td className="num">{f.acres}</td>
                      <td className="num">{fmtDate(dayToDate(f.harvestDay), p.lang)}</td>
                      <td className="num">{f.sowBy - p.day}</td>
                      <td className="num">
                        <span className="risk-cell">
                          <span className="risk-bar" style={{ width: `${Math.round(r.priority * 48)}px` }} aria-hidden />
                          {Math.round(r.priority * 100)}
                        </span>
                      </td>
                      <td>
                        <span className="chips">
                          {r.reasons
                            .filter((x) => filter !== "unbooked" || x.key !== "reason.noBooking")
                            .slice(0, 3)
                            .map((x, j) => (
                            <span className="chip" key={j}>
                              {reasonText(x)}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td>
                        <span className={`state-pill state-pill--${st}`}>{t(`status.${st}` as StringKey)}</span>
                      </td>
                      <td>
                        <button className="key key--small" onClick={() => set({ chat: r.fid })}>
                          {t("act.message")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {rows.length > shown && (
            <button className="key more" onClick={() => setShown((s) => s + 50)}>
              {t("q.more")}
            </button>
          )}
        </div>
      </div>
      <aside className="rail rail--narrow">
        <SeasonClock />
        <p className="honest">{t("honest")}</p>
      </aside>
      {p.chat !== null && world.farms[p.chat] && <PhonePanel world={world} season={season} fid={p.chat} onClose={() => set({ chat: null })} />}
    </div>
  );
}
