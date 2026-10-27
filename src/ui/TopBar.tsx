import { NavLink, useLocation } from "react-router";
import { useAppParams, useT } from "../lib/params.ts";
import type { StringKey } from "../core/i18n/strings.ts";
import { Segmented } from "./Segmented.tsx";

const NAV: { to: string; key: StringKey }[] = [
  { to: "/", key: "nav.map" },
  { to: "/queue", key: "nav.queue" },
  { to: "/dispatch", key: "nav.dispatch" },
  { to: "/verify", key: "nav.verify" },
  { to: "/ledger", key: "nav.ledger" },
  { to: "/how", key: "nav.how" },
];

export function TopBar() {
  const t = useT();
  const [p, set] = useAppParams();
  const { search } = useLocation();
  return (
    <header className="topbar">
      <a className="wordmark" href={`/${search}`} aria-label="Kanak, home">
        <span>Kanak</span>
        <span className="wordmark-hi" lang="hi">
          कनक
        </span>
      </a>
      <nav className="tabs" aria-label="Screens">
        {NAV.map((n) => (
          <NavLink key={n.to} to={{ pathname: n.to, search }} end className="tab">
            {t(n.key)}
          </NavLink>
        ))}
      </nav>
      <div className="topbar-end">
        <Segmented
          label={t("policy.label")}
          value={p.policy}
          onChange={(policy) => set({ policy })}
          options={[
            { value: "kanak", label: t("policy.kanak") },
            { value: "status-quo", label: t("policy.sq") },
          ]}
        />
        <Segmented
          label={t("lang.label")}
          value={p.lang}
          onChange={(lang) => set({ lang })}
          options={[
            { value: "en", label: "EN" },
            { value: "hi", label: "हिं", lang: "hi" },
          ]}
        />
      </div>
    </header>
  );
}
