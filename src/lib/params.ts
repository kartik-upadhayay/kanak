// App state that belongs in the URL: season day, policy, language, the open farm and the open chat.
import { useCallback } from "react";
import { useSearchParams } from "react-router";
import { SEASON_DAYS } from "../core/sim/season.ts";
import { format, STRINGS, type Lang, type StringKey } from "../core/i18n/strings.ts";
import { clamp } from "../core/world/rng.ts";

/** 25 Oct: harvest at its peak, every field state on the map at once. */
export const DEFAULT_DAY = 24;

export interface AppParams {
  day: number;
  policy: "kanak" | "status-quo";
  lang: Lang;
  farm: number | null;
  chat: number | null;
  chc: number | null;
  /** Queue filter and search, so a filtered list can be shared and the back button restores it. */
  qf: "all" | "unbooked" | "booked";
  q: string;
}

export function useAppParams(): [AppParams, (patch: Partial<AppParams>) => void] {
  const [sp, setSp] = useSearchParams();
  const num = (k: string) => (sp.get(k) === null || sp.get(k) === "" ? null : Number(sp.get(k)));
  const params: AppParams = {
    day: clamp(num("d") ?? DEFAULT_DAY, 0, SEASON_DAYS - 1),
    policy: sp.get("p") === "sq" ? "status-quo" : "kanak",
    lang: sp.get("lang") === "hi" ? "hi" : "en",
    farm: num("farm"),
    chat: num("chat"),
    chc: num("chc"),
    qf: sp.get("qf") === "all" ? "all" : sp.get("qf") === "booked" ? "booked" : "unbooked",
    q: sp.get("q") ?? "",
  };
  const set = useCallback(
    (patch: Partial<AppParams>) => {
      setSp(
        (prev) => {
          const next = new URLSearchParams(prev);
          const put = (k: string, v: string | null) => (v === null ? next.delete(k) : next.set(k, v));
          if ("day" in patch) put("d", String(patch.day));
          if ("policy" in patch) put("p", patch.policy === "status-quo" ? "sq" : null);
          if ("lang" in patch) put("lang", patch.lang === "hi" ? "hi" : null);
          if ("farm" in patch) put("farm", patch.farm === null || patch.farm === undefined ? null : String(patch.farm));
          if ("chat" in patch) put("chat", patch.chat === null || patch.chat === undefined ? null : String(patch.chat));
          if ("chc" in patch) put("chc", patch.chc === null || patch.chc === undefined ? null : String(patch.chc));
          if ("qf" in patch) put("qf", !patch.qf || patch.qf === "unbooked" ? null : patch.qf);
          if ("q" in patch) put("q", patch.q ? patch.q : null);
          return next;
        },
        { replace: true },
      );
    },
    [setSp],
  );
  return [params, set];
}

export function useT() {
  const [{ lang }] = useAppParams();
  return useCallback((key: StringKey, vars?: Record<string, string | number>) => format(STRINGS[lang][key], vars), [lang]);
}
