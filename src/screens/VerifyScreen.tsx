import { useEffect, useMemo, useState } from "react";
import checksData from "../../data/s2/checks-2025.json";
import { verdict, WELL_SEEN, type LookStat, type Verdict } from "../core/verify/check.ts";
import { dayToDate, HR_INCENTIVE_PER_ACRE } from "../core/sim/season.ts";
import { fmtDate, fmtNum, type StringKey } from "../core/i18n/strings.ts";
import { KILLA_H, KILLA_W } from "../core/world/types.ts";
import { nameIn } from "../lib/derive.ts";
import { useAppParams, useT } from "../lib/params.ts";
import type { Sim } from "../lib/world.tsx";
import { SeasonClock } from "../ui/SeasonClock.tsx";

interface Check {
  fid: number;
  kind: Verdict;
  acres: number;
  from: number;
  looks: LookStat[];
  chips: Record<string, string>;
  chipBox: { tl: [number, number]; br: [number, number] };
}
const CHECKS = (checksData as unknown as { checks: Check[] }).checks;
const CHIP_URLS = import.meta.glob("../../data/s2/chips/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const chipUrl = (rel: string) => CHIP_URLS[`../../data/s2/${rel}`];

export function VerifyScreen({ sim }: { sim: Sim }) {
  const t = useT();
  const [p, set] = useAppParams();
  const { world } = sim;
  const checks = useMemo(() => CHECKS.filter((c) => world.farms[c.fid]?.acres === c.acres), [world]);
  const open = checks.find((c) => c.fid === p.farm) ?? checks[0];
  const asOf = (c: Check) => (p.day < c.from ? null : verdict(c.looks.filter((l) => l.day <= p.day), c.from + 1));

  return (
    <div className="verify-screen">
      <aside className="rail rail--left">
        <h2>{t("v.listTitle")}</h2>
        <p className="rail-sub">{t("v.listSub")}</p>
        <ul className="calls ruled">
          {checks.map((c) => {
            const f = world.farms[c.fid]!;
            const v = asOf(c);
            return (
              <li key={c.fid} className={open?.fid === c.fid ? "is-open" : undefined}>
                <button className="calls-row" onClick={() => set({ farm: c.fid })}>
                  <span className="calls-name">{nameIn(f.owner, p.lang)}</span>
                  <span className="calls-meta">
                    {world.villages[f.village]!.name}, {t(`state.${world.villages[f.village]!.state}` as StringKey)}, <span className="num">{f.acres}</span> {t("fig.acres")}
                  </span>
                  <span className={`verdict-pill verdict-pill--${v?.verdict ?? "standing"}`}>{v ? t(`v.${v.verdict}` as StringKey) : t("v.notCut")}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <SeasonClock />
      </aside>
      {open ? (
        <Record check={open} sim={sim} />
      ) : (
        <div className="verify-main">
          <p className="empty">{t("v.empty")}</p>
        </div>
      )}
    </div>
  );
}

function Record({ check, sim }: { check: Check; sim: Sim }) {
  const t = useT();
  const [{ day, lang }] = useAppParams();
  const { world } = sim;
  const f = world.farms[check.fid]!;
  const v = world.villages[f.village]!;
  const looks = useMemo(() => check.looks.filter((l) => l.day <= day), [check, day]);
  const result = day < check.from ? null : verdict(looks, check.from + 1);
  const since = looks.filter((l) => l.day > check.from);
  const before = [...check.looks].reverse().find((l) => l.day <= check.from && check.chips[l.date]);
  const shown = [before, ...(result?.decisive ?? [])].filter((l): l is LookStat => !!l && !!check.chips[l.date]);
  const next = check.looks.find((l) => l.day > day);
  const [hash, setHash] = useState("");

  useEffect(() => {
    const body = JSON.stringify({ farm: check.fid, from: check.from, looks, verdict: result?.verdict ?? null });
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)).then((buf) => setHash([...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16)));
  }, [check, looks, result?.verdict]);

  return (
    <div className="verify-main">
      <article className="record">
        <header className="record-head">
          <div>
            <h1>{t("v.recordTitle")}</h1>
            <p className="muted">
              {nameIn(f.owner, lang)}, {v.name}, {t(`state.${v.state}` as StringKey)}
            </p>
          </div>
          <p className="record-id num">{hash}</p>
        </header>

        <dl className="record-facts">
          <div>
            <dt>{t("card.area")}</dt>
            <dd className="num">
              {f.acres} {t("fig.acres")}
            </dd>
          </div>
          <div>
            <dt>{t("v.cut")}</dt>
            <dd className="num">{fmtDate(dayToDate(check.from), lang)}</dd>
          </div>
          <div>
            <dt>{t("v.passes")}</dt>
            <dd className="num">{since.length}</dd>
          </div>
          <div>
            <dt>{t("v.asOf")}</dt>
            <dd className="num">{fmtDate(dayToDate(day), lang)}</dd>
          </div>
        </dl>

        <div className="chips-row">
          {shown.map((l) => (
            <figure key={l.date} className="chip-figure">
              <div className="chip-frame">
                <img src={chipUrl(check.chips[l.date]!)} alt={t("v.chipAlt", { date: fmtDate(new Date(`${l.date}T00:00:00Z`), lang) })} width={240} height={240} />
                <FieldOutline check={check} sim={sim} />
              </div>
              <figcaption>
                <span className="num">{fmtDate(new Date(`${l.date}T00:00:00Z`), lang)}</span>
                <span className="muted">{l.day <= check.from ? t("v.beforeCut") : l.burnt >= 0.35 ? t("v.scarSeen") : t("v.noScar")}</span>
              </figcaption>
            </figure>
          ))}
        </div>

        <table className="table table--compact passes">
          <caption className="table-caption">{t("v.everyPass")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("v.date")}</th>
              <th scope="col" className="num">{t("v.clear")}</th>
              <th scope="col" className="num">NBR</th>
              <th scope="col" className="num">{t("v.scar")}</th>
            </tr>
          </thead>
          <tbody>
            {since.map((l) => (
              <tr key={l.date} className={l.clear < WELL_SEEN ? "is-dim" : undefined}>
                <td>{fmtDate(new Date(`${l.date}T00:00:00Z`), lang)}</td>
                <td className="num">{Math.round(l.clear * 100)}%</td>
                <td className="num">{l.nbr == null || Number.isNaN(l.nbr) ? "—" : l.nbr.toFixed(2)}</td>
                <td className="num">{l.clear < WELL_SEEN ? t("v.cloud") : `${Math.round(l.burnt * 100)}%`}</td>
              </tr>
            ))}
            {since.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  {t("v.noPassYet")}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <footer className={`stamp stamp--${result?.verdict ?? "standing"}`}>
          <p className="stamp-verdict">{result ? t(`v.${result.verdict}Long` as StringKey) : t("v.notCut")}</p>
          <p className="stamp-outcome">
            {!result
              ? ""
              : result.verdict === "clean"
                ? v.state === "HR"
                  ? t("v.released", { acres: f.acres, total: fmtNum(f.acres * HR_INCENTIVE_PER_ACRE, lang) })
                  : t("v.recordIssued")
                : result.verdict === "burnt"
                  ? t("v.notReleased")
                  : next
                    ? t("v.nextPass", { date: fmtDate(new Date(`${next.date}T00:00:00Z`), lang) })
                    : ""}
          </p>
        </footer>
      </article>
      <p className="honest">{t("v.honest")}</p>
    </div>
  );
}

/** The field's killas drawn over the chip, in the chip's own pixels. */
function FieldOutline({ check, sim }: { check: Check; sim: Sim }) {
  const { world } = sim;
  const f = world.farms[check.fid]!;
  const a = world.villages[f.village]!.angle;
  const [tlx, tly] = check.chipBox.tl;
  const [brx, bry] = check.chipBox.br;
  const sx = (x: number) => ((x - tlx) / (brx - tlx)) * 240;
  const sy = (y: number) => ((tly - y) / (tly - bry)) * 240;
  return (
    <svg className="chip-outline" viewBox="0 0 240 240" aria-hidden>
      {f.killas.map((k) => {
        const cx = world.killa.cx[k]!;
        const cy = world.killa.cy[k]!;
        const pts = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]
          .map(([u, w]) => {
            const du = (u! * KILLA_W) / 2;
            const dv = (w! * KILLA_H) / 2;
            return `${sx(cx + du * Math.cos(a) - dv * Math.sin(a))},${sy(cy + du * Math.sin(a) + dv * Math.cos(a))}`;
          })
          .join(" ");
        return <polygon key={k} points={pts} />;
      })}
    </svg>
  );
}
