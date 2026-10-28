import { useEffect, useMemo, useRef, useState } from "react";
import { SendHorizontal, X } from "lucide-react";
import { BUYER_RADIUS_M, dayToDate, type Season } from "../core/sim/season.ts";
import type { World } from "../core/world/types.ts";
import type { Lang } from "../core/i18n/strings.ts";
import { confirm, offer, parseReply, satellite, type Choice } from "../core/messages/templates.ts";
import { ownerName } from "../core/world/names.ts";
import { hashSeed, rng } from "../core/world/rng.ts";
import { chcName, nameIn } from "../lib/derive.ts";
import { useAppParams, useT } from "../lib/params.ts";
import { Segmented } from "./Segmented.tsx";

interface Props {
  world: World;
  season: Season;
  fid: number;
  /** A choice already made for the farmer (the Book machine key), shown as their first reply. */
  preset?: Choice | null;
  onClose: () => void;
}

type Msg = { from: "kanak" | "farmer" | "note" | "meta"; text: string };

export function PhonePanel({ world, season, fid, preset = null, onClose }: Props) {
  const t = useT();
  const [{ day, lang: uiLang }] = useAppParams();
  const [lang, setLang] = useState<Lang>("hi");
  const [replies, setReplies] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const f = world.farms[fid]!;
  const v = world.villages[f.village]!;
  const chc = chcName(world, fid);
  const operatorName = useMemo(() => ownerName(rng(hashSeed("operator", fid)), v.state), [fid, v.state]);
  const operator = nameIn(operatorName, lang);
  const buyerNear = world.buyers.some((b) => Math.hypot(b.x - v.x, b.y - v.y) <= BUYER_RADIUS_M);
  const phoneTail = String(hashSeed("phone", fid) % 1000).padStart(3, "0");

  const opening: Msg = {
    from: "kanak",
    text: offer(
      { firstName: lang === "hi" ? f.owner.firstHi : f.owner.firstEn, acres: f.acres, harvested: dayToDate(f.harvestDay), sowBy: dayToDate(f.sowBy), today: dayToDate(day), state: v.state, chc, buyerNear },
      lang,
    ),
  };

  useEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [replies]);

  /** Kanak's side of the thread once the farmer's choice is known; `ack` is the model's own short reply. */
  const followUp = (choice: Choice | null, opts: { ack?: string; dayOffset?: number | null } = {}): Msg[] => {
    const out: Msg[] = [];
    if (opts.ack) out.push({ from: "kanak", text: opts.ack });
    if (!choice) {
      if (!opts.ack) out.push({ from: "kanak", text: lang === "hi" ? "माफ़ कीजिए, समझ नहीं पाए। कृपया 1, 2 या 3 लिखें।" : "Sorry, we did not get that. Please reply 1, 2 or 3." });
      return out;
    }
    const asked = opts.dayOffset != null ? day + opts.dayOffset : null;
    const slotDay = asked ?? (season.cleared[fid]! >= 0 ? season.cleared[fid]! : Math.max(day, f.harvestDay) + 1);
    if (choice === "later" && opts.ack) return out;
    out.push({ from: "kanak", text: confirm(choice, dayToDate(slotDay), chc, operator, lang) });
    if (choice !== "later") {
      out.push({ from: "note", text: lang === "hi" ? "मशीन के जाने के 3 दिन बाद" : "Three days after the machine visit" });
      out.push({ from: "kanak", text: satellite(v.state, f.acres, dayToDate(slotDay + 3), lang) });
    }
    return out;
  };

  const answer = (text: string, choice: Choice | null) => setReplies((r) => [...r, { from: "farmer", text }, ...followUp(choice)]);

  // A fresh thread for each farmer and language; a preset choice starts it already answered.
  useEffect(() => {
    const q = preset ? quick.find((x) => x.choice === preset) : undefined;
    setReplies(q ? [{ from: "farmer", text: q.label }, ...followUp(q.choice)] : []);
  }, [fid, lang, preset]);

  // Typed replies go to the language model through the API; without it, the keyword parser reads them.
  const answerTyped = async (text: string) => {
    setReplies((r) => [...r, { from: "farmer", text }]);
    setBusy(true);
    try {
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text,
          lang,
          today: dayToDate(day).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
          offer: { acres: f.acres, harvested: dayToDate(f.harvestDay).toISOString().slice(0, 10), sowBy: dayToDate(f.sowBy).toISOString().slice(0, 10), state: v.state, centre: chc, buyerNear },
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const r = (await res.json()) as { choice: Choice | "question" | "unclear"; dayOffset: number | null; answer: string; model: string; ms: number };
      const choice = r.choice === "question" || r.choice === "unclear" ? null : r.choice;
      setReplies((m) => [...m, { from: "meta", text: t("ph.readBy", { model: r.model, s: (r.ms / 1000).toFixed(1) }) }, ...followUp(choice, { ack: r.answer, dayOffset: r.dayOffset })]);
    } catch {
      setReplies((m) => [...m, { from: "meta", text: t("ph.readOffline") }, ...followUp(parseReply(text))]);
    } finally {
      setBusy(false);
    }
  };

  const quick: { label: string; choice: Choice }[] =
    lang === "hi"
      ? [
          { label: "1 पराली बेचें", choice: "sell" },
          { label: "2 सुपर सीडर", choice: "seeder" },
          { label: "3 बाद में", choice: "later" },
        ]
      : [
          { label: "1 Sell the straw", choice: "sell" },
          { label: "2 Super Seeder", choice: "seeder" },
          { label: "3 Later", choice: "later" },
        ];

  return (
    <aside className="phone" aria-label={`${t("ph.title")}: ${nameIn(f.owner, uiLang)}`} lang={uiLang}>
      <header className="phone-head">
        <div>
          <p className="phone-name">{nameIn(f.owner, uiLang)}</p>
          <p className="phone-meta">
            <span className="num">+91 98••• ••{phoneTail}</span> {t("ph.sim")}
          </p>
        </div>
        <Segmented
          label={t("ph.lang")}
          value={lang}
          onChange={setLang}
          options={[
            { value: "hi", label: "हिं", lang: "hi" },
            { value: "en", label: "EN" },
          ]}
        />
        <button className="key key--icon" aria-label={t("act.close")} onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </header>
      <div className="phone-body" ref={body} lang={lang}>
        {[opening, ...replies].map((m, i) =>
          m.from === "note" || m.from === "meta" ? (
            <p key={i} className={m.from === "note" ? "phone-note" : "phone-meta-line"} lang={uiLang}>
              {m.text}
            </p>
          ) : (
            <p key={i} className={`bubble bubble--${m.from}`}>
              {m.text}
            </p>
          ),
        )}
        {busy && (
          <p className="phone-meta-line" role="status" lang={uiLang}>
            {t("ph.reading")}
          </p>
        )}
      </div>
      <div className="phone-quick" lang={lang}>
        {quick.map((q) => (
          <button key={q.choice} className="chip-key" onClick={() => answer(q.label, q.choice)}>
            {q.label}
          </button>
        ))}
      </div>
      <form
        className="phone-input"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim() || busy) return;
          void answerTyped(draft.trim());
          setDraft("");
        }}
      >
        <label className="field">
          <span>{t("ph.typeAs")}</span>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} lang={lang} />
        </label>
        <button className="key key--primary key--icon" aria-label={t("ph.send")} title={t("ph.send")}>
          <SendHorizontal size={18} aria-hidden />
        </button>
      </form>
    </aside>
  );
}
