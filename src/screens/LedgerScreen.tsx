import { useMemo } from "react";
import modelData from "../../data/model.json";
import { dayToDate, SEASON_DAYS, SOW_DEADLINE_DAY, STRAW_TONNES_PER_ACRE } from "../core/sim/season.ts";
import { fmtDayMonth, fmtNum, type StringKey } from "../core/i18n/strings.ts";
import { CO2_KG_PER_T, ledger, PM25_KG_PER_T, type Ledger } from "../lib/ledger.ts";
import { useAppParams, useT } from "../lib/params.ts";
import type { Sim } from "../lib/world.tsx";
import { LineChart } from "../ui/LineChart.tsx";
import { SeasonClock } from "../ui/SeasonClock.tsx";

type Metrics = { recallTop5: number; precisionTop5: number; recallWindow: number };
const model = modelData as unknown as { trainedOn: number[]; testedOn: number; metrics: { auc: number } & Record<string, Metrics> };

export function LedgerScreen({ sim }: { sim: Sim }) {
  const t = useT();
  const [p] = useAppParams();
  const { world } = sim;
  const k = useMemo(() => ledger(world, sim.kanak, p.day), [world, sim.kanak, p.day]);
  const q = useMemo(() => ledger(world, sim.statusQuo, p.day), [world, sim.statusQuo, p.day]);
  const saved = q.burnt - k.burnt;
  const savedT = saved * STRAW_TONNES_PER_ACRE;
  const n = (v: number) => fmtNum(v, p.lang);

  const rows: { key: StringKey; get: (l: Ledger) => number; unit?: string; rupee?: boolean }[] = [
    { key: "l.cleared", get: (l) => l.cleared },
    { key: "l.sold", get: (l) => l.soldTonnes, unit: "t" },
    { key: "l.seeder", get: (l) => l.seederAcres },
    { key: "l.burnt", get: (l) => l.burnt },
    { key: "l.messages", get: (l) => l.messages },
    { key: "l.calls", get: (l) => l.calls },
    { key: "l.incentive", get: (l) => l.incentiveRs, rupee: true },
  ];

  const bars = [
    { key: "model", label: t("l.mModel") },
    { key: "recent", label: t("l.mRecent") },
    { key: "timing", label: t("l.mTiming") },
    { key: "history", label: t("l.mHistory") },
  ];

  return (
    <div className="ledger-screen">
      <div className="ledger-main">
        <header className="screen-head">
          <h1>{t("l.title")}</h1>
          <p className="lead">{t("l.sub")}</p>
        </header>

        <section className="hero-figure" aria-label={t("l.saved")}>
          <p className="hero-value">{n(saved)}</p>
          <p className="hero-label">
            {t("l.saved")} <span className="muted">{t("l.savedNote", { t: n(savedT) })}</span>
          </p>
        </section>

        <section className="sheet ledger-chart">
          <h2>{t("l.chartTitle")}</h2>
          <LineChart
            title={t("l.chartTitle")}
            series={[
              { key: "sq", label: t("policy.sq"), color: "var(--chart-without)", values: sim.statusQuo.totals.map((d) => d.burnt) },
              { key: "k", label: t("policy.kanak"), color: "var(--chart-kanak)", values: sim.kanak.totals.map((d) => d.burnt) },
            ]}
            xLabel={(i) => fmtDayMonth(dayToDate(i), p.lang)}
            xTicks={[0, 14, 31, SOW_DEADLINE_DAY, SEASON_DAYS - 1]}
            marker={{ index: p.day, label: fmtDayMonth(dayToDate(p.day), p.lang) }}
            format={(v) => `${n(v)} ${t("fig.acres")}`}
          />
        </section>

        <section className="sheet">
          <table className="table">
            <caption className="table-caption">{t("l.tableTitle", { date: fmtDayMonth(dayToDate(p.day), p.lang) })}</caption>
            <thead>
              <tr>
                <th scope="col">{t("l.item")}</th>
                <th scope="col" className="num">{t("policy.kanak")}</th>
                <th scope="col" className="num">{t("policy.sq")}</th>
                <th scope="col" className="num">{t("l.diff")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const a = r.get(k);
                const b = r.get(q);
                const fmt = (v: number) => (r.rupee ? `₹${n(v)}` : `${n(v)}${r.unit ? ` ${r.unit}` : ""}`);
                return (
                  <tr key={r.key}>
                    <th scope="row">{t(r.key)}</th>
                    <td className="num">{fmt(a)}</td>
                    <td className="num">{fmt(b)}</td>
                    <td className="num">{a - b > 0 ? "+" : a - b < 0 ? "−" : ""}{fmt(Math.abs(a - b))}</td>
                  </tr>
                );
              })}
              <tr>
                <th scope="row">{t("l.co2")}</th>
                <td className="num">{n((k.burnt * STRAW_TONNES_PER_ACRE * CO2_KG_PER_T) / 1000)} t</td>
                <td className="num">{n((q.burnt * STRAW_TONNES_PER_ACRE * CO2_KG_PER_T) / 1000)} t</td>
                <td className="num">−{n((savedT * CO2_KG_PER_T) / 1000)} t</td>
              </tr>
              <tr>
                <th scope="row">{t("l.pm")}</th>
                <td className="num">{n((k.burnt * STRAW_TONNES_PER_ACRE * PM25_KG_PER_T) / 1000)} t</td>
                <td className="num">{n((q.burnt * STRAW_TONNES_PER_ACRE * PM25_KG_PER_T) / 1000)} t</td>
                <td className="num">−{n((savedT * PM25_KG_PER_T) / 1000)} t</td>
              </tr>
            </tbody>
          </table>
          <p className="footnote">{t("l.footnote")}</p>
        </section>
      </div>

      <aside className="rail rail--narrow">
        <SeasonClock />
        <section className="rail-section model-card" aria-labelledby="model-title">
          <h2 id="model-title">{t("l.modelTitle")}</h2>
          <p className="rail-sub">{t("l.modelSub", { train: model.trainedOn.join(", "), test: model.testedOn })}</p>
          <ul className="bars">
            {bars.map((b) => {
              const v = model.metrics[b.key]?.recallTop5 ?? 0;
              return (
                <li key={b.key} className={b.key === "model" ? "is-ours" : undefined}>
                  <span className="bars-label">{b.label}</span>
                  <span className="bars-track">
                    <span className="bars-fill" style={{ width: `${(v / 0.35) * 100}%` }} />
                  </span>
                  <span className="bars-value num">{(v * 100).toFixed(1)}%</span>
                </li>
              );
            })}
          </ul>
          <p className="rail-sub">{t("l.modelAuc", { auc: model.metrics.auc.toFixed(2), lift: (model.metrics.model!.recallTop5 / 0.05).toFixed(1) })}</p>
        </section>
        <p className="honest">{t("l.honest")}</p>
      </aside>
    </div>
  );
}
