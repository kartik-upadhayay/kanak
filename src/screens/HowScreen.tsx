import modelData from "../../data/model.json";
import type { StringKey } from "../core/i18n/strings.ts";
import { useT } from "../lib/params.ts";

const model = modelData as unknown as { metrics: { model: { recallTop5: number } } };

const STEPS: { n: string; title: StringKey; body: StringKey; real: StringKey }[] = [
  { n: "1", title: "h.s1", body: "h.s1b", real: "h.s1r" },
  { n: "2", title: "h.s2", body: "h.s2b", real: "h.s2r" },
  { n: "3", title: "h.s3", body: "h.s3b", real: "h.s3r" },
  { n: "4", title: "h.s4", body: "h.s4b", real: "h.s4r" },
];

const ROWS: { what: StringKey; status: "real" | "sim" | "measured"; source: string; href?: string }[] = [
  { what: "h.r.geo", status: "real", source: "OpenStreetMap (Overpass API)", href: "https://www.openstreetmap.org/copyright" },
  { what: "h.r.fires", status: "real", source: "NASA FIRMS, VIIRS S-NPP / NOAA-20 / NOAA-21", href: "https://firms.modaps.eosdis.nasa.gov/" },
  { what: "h.r.weather", status: "real", source: "Open-Meteo historical weather (ERA5)", href: "https://open-meteo.com/" },
  { what: "h.r.s2", status: "real", source: "Copernicus Sentinel-2 L2A via Earth Search", href: "https://earth-search.aws.element84.com/v1" },
  { what: "h.r.truth", status: "measured", source: "data/s2/scan-2025.json" },
  { what: "h.r.buyer", status: "real", source: "Tribune, Renewable Watch", href: "https://renewablewatch.in/2024/01/30/taking-action-cbg-helps-address-the-issue-of-stubble-burning-in-punjab/" },
  { what: "h.r.model", status: "measured", source: "eval/backtest.md" },
  { what: "h.r.farms", status: "sim", source: "src/core/world" },
  { what: "h.r.outcomes", status: "sim", source: "src/core/sim" },
];

const LIMITS: StringKey[] = ["h.l1", "h.l2", "h.l3", "h.l4"];

export function HowScreen() {
  const t = useT();
  return (
    <div className="how-screen">
      <div className="how-main">
        <header className="screen-head">
          <h1>{t("h.title")}</h1>
          <p className="lead">{t("h.lead")}</p>
        </header>

        <ol className="loop">
          {STEPS.map((s) => (
            <li key={s.n}>
              <span className="loop-n num">{s.n}</span>
              <h2>{t(s.title)}</h2>
              <p>{t(s.body)}</p>
              <p className="loop-real">{t(s.real, { pct: Math.round(model.metrics.model.recallTop5 * 100) })}</p>
            </li>
          ))}
        </ol>

        <section className="sheet">
          <table className="table">
            <caption className="table-caption">{t("h.tableTitle")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("h.what")}</th>
                <th scope="col">{t("h.status")}</th>
                <th scope="col">{t("h.source")}</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.what}>
                  <th scope="row">{t(r.what)}</th>
                  <td>
                    <span className={`state-pill state-pill--${r.status}`}>{t(`h.st.${r.status}` as StringKey)}</span>
                  </td>
                  <td>{r.href ? <a href={r.href} target="_blank" rel="noreferrer">{r.source}</a> : <code>{r.source}</code>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="limits">
          <h2>{t("h.limits")}</h2>
          <ul className="ruled">
            {LIMITS.map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
