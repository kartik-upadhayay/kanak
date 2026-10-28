import { X } from "lucide-react";
import { dayToDate, FieldStatus, statusAt, type Season } from "../core/sim/season.ts";
import { fieldRisk } from "../core/risk/score.ts";
import type { World } from "../core/world/types.ts";
import { fmtDate, type StringKey } from "../core/i18n/strings.ts";
import { incentiveText, nameIn, planText } from "../lib/derive.ts";
import { useAppParams, useT } from "../lib/params.ts";

interface Props {
  world: World;
  season: Season;
  fid: number;
  style?: React.CSSProperties;
  onMessage: () => void;
  /** Opens the farmer's thread with the Super Seeder already chosen, as a field officer booking on their behalf. */
  onBook: () => void;
  onClose: () => void;
}

export function NotebookCard({ world, season, fid, style, onMessage, onBook, onClose }: Props) {
  const t = useT();
  const [{ day, lang }] = useAppParams();
  const f = world.farms[fid]!;
  const v = world.villages[f.village]!;
  const st = statusAt(world, season, fid, day);
  const risk = fieldRisk(world, season, fid, day);
  const left = f.sowBy - day;
  const canAct = st === FieldStatus.Straw;

  return (
    <article className="entry notebook-card" style={style} aria-label={`${nameIn(f.owner, lang)}, ${v.name}`}>
      <header className="entry-head">
        <span className="entry-kind">{t(`status.${st}` as StringKey)}</span>
        <span className="entry-when">{fmtDate(dayToDate(day), lang, true)}</span>
        <button className="entry-close" aria-label={t("act.close")} onClick={onClose}>
          <X size={16} aria-hidden />
        </button>
      </header>
      <div className="entry-figure">
        <span className="entry-big num">{st === FieldStatus.Standing ? "—" : t("card.daysLeft", { n: Math.abs(left) })}</span>
        <span className="entry-big-label">{left < 0 && st !== FieldStatus.Standing ? t("card.lateToSow") : t("card.toSow")}</span>
      </div>
      <dl className="entry-cells notebook">
        <div>
          <dt>{t("card.farmer")}</dt>
          <dd>{nameIn(f.owner, lang)}</dd>
        </div>
        <div>
          <dt>{t("card.village")}</dt>
          <dd>
            {v.name}, {t(`state.${v.state}` as StringKey)}
          </dd>
        </div>
        <div>
          <dt>{t("card.area")}</dt>
          <dd className="num">
            {f.acres} {t(f.acres === 1 ? "fig.acre" : "fig.acres")}
          </dd>
        </div>
        <div>
          <dt>{t("card.harvested")}</dt>
          <dd className="num">{st === FieldStatus.Standing ? t("card.notYet") : fmtDate(dayToDate(f.harvestDay), lang)}</dd>
        </div>
        <div>
          <dt>{t("card.sowBy")}</dt>
          <dd className="num">{fmtDate(dayToDate(f.sowBy), lang)}</dd>
        </div>
        <div>
          <dt>{t("card.risk")}</dt>
          <dd className="num">{risk && risk.area !== null ? `${Math.round(risk.area * 100)}%` : "—"}</dd>
        </div>
        <div className="span-2">
          <dt>{t("card.plan")}</dt>
          <dd>{planText(world, season, fid, day, t, lang)}</dd>
        </div>
        <div className="span-2">
          <dt>{t("card.incentive")}</dt>
          <dd>{incentiveText(world, fid, t, lang)}</dd>
        </div>
      </dl>
      <footer className="entry-keys">
        <button className="key key--primary" onClick={onMessage}>
          {t("act.message")}
        </button>
        <button className="key" disabled={!canAct} onClick={onBook}>
          {t("act.book")}
        </button>
      </footer>
    </article>
  );
}
