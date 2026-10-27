import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { dayToDate, SEASON_DAYS, SOW_DEADLINE_DAY } from "../core/sim/season.ts";
import { fmtDate, fmtDayMonth } from "../core/i18n/strings.ts";
import { useAppParams, useT } from "../lib/params.ts";

const TICKS = [0, 14, 31, SOW_DEADLINE_DAY, SEASON_DAYS - 1];

export function SeasonClock() {
  const t = useT();
  const [{ day, lang }, set] = useAppParams();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      set({ day: day + 1 >= SEASON_DAYS ? SEASON_DAYS - 1 : day + 1 });
      if (day + 1 >= SEASON_DAYS - 1) setPlaying(false);
    }, 650);
    return () => clearInterval(id);
  }, [playing, day, set]);

  const toDeadline = SOW_DEADLINE_DAY - day;
  const deadlineLine =
    toDeadline > 0 ? t("clock.toDeadline", { n: toDeadline }) : toDeadline === 0 ? t("clock.deadlineToday") : t("clock.pastDeadline", { n: -toDeadline });

  return (
    <section className="clock" aria-label={t("clock.scrub")}>
      <div className="clock-head">
        <div>
          <h1 className="clock-date">{fmtDate(dayToDate(day), lang, true)} 2025</h1>
          <p className="clock-sub">
            {t("clock.day", { d: day + 1 })}. {deadlineLine}.
          </p>
        </div>
        <button className="key key--icon" aria-label={playing ? t("clock.pause") : t("clock.play")} title={playing ? t("clock.pause") : t("clock.play")} onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
        </button>
      </div>
      <div className="clock-track">
        <input
          type="range"
          min={0}
          max={SEASON_DAYS - 1}
          value={day}
          aria-label={t("clock.scrub")}
          aria-valuetext={fmtDate(dayToDate(day), lang)}
          onChange={(e) => set({ day: Number(e.target.value) })}
          style={{ ["--deadline" as string]: `${(SOW_DEADLINE_DAY / (SEASON_DAYS - 1)) * 100}%` }}
        />
        <div className="clock-ticks" aria-hidden>
          {TICKS.map((d) => (
            <span key={d} style={{ left: `${(d / (SEASON_DAYS - 1)) * 100}%` }} className={d === SOW_DEADLINE_DAY ? "num is-deadline" : "num"}>
              {fmtDayMonth(dayToDate(d), lang)}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
