// Kanak's API (Hono). Two jobs the browser cannot do itself: call the language model with a secret key, and
// fetch today's NASA FIRMS detections (FIRMS sends no CORS headers and needs a key).
import { Hono } from "hono";
import { z } from "zod";
import { readReply } from "./llm.ts";
import { WINDOW } from "../src/core/geo/window.ts";

export const app = new Hono().basePath("/api");

app.get("/health", (c) => c.json({ ok: true, llm: Boolean(process.env.GEMINI_API_KEY || process.env.OPENROUTER_API_KEY), firms: Boolean(process.env.FIRMS_MAP_KEY) }));

const ReplyBody = z.object({
  text: z.string().min(1).max(600),
  lang: z.enum(["hi", "en"]),
  today: z.string().max(40),
  offer: z.object({
    acres: z.number(),
    harvested: z.string(),
    sowBy: z.string(),
    state: z.enum(["PB", "HR"]),
    centre: z.string(),
    buyerNear: z.boolean(),
  }),
});

app.post("/reply", async (c) => {
  const body = ReplyBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "bad request" }, 400);
  try {
    return c.json(await readReply(body.data));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message.slice(0, 300) : "failed" }, 502);
  }
});

// Today's real fires over the window: the last three days of VIIRS near-real-time from all three satellites.
let firesCache: { at: number; body: unknown } | null = null;
app.get("/fires/today", async (c) => {
  const key = process.env.FIRMS_MAP_KEY;
  if (!key) return c.json({ error: "FIRMS_MAP_KEY not set" }, 503);
  if (firesCache && Date.now() - firesCache.at < 15 * 60_000) return c.json(firesCache.body);
  const { west, south, east, north } = WINDOW.bbox;
  const rows: { lon: number; lat: number; date: string; time: string; sensor: string; conf: string }[] = [];
  for (const sensor of ["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT"]) {
    const res = await fetch(`https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/${sensor}/${west},${south},${east},${north}/3`);
    const text = await res.text();
    if (!res.ok || !text.startsWith("latitude")) continue;
    const [head, ...lines] = text.trim().split("\n");
    const h = head!.split(",");
    const at = (k: string) => h.indexOf(k);
    for (const line of lines) {
      const v = line.split(",");
      rows.push({ lat: Number(v[at("latitude")]), lon: Number(v[at("longitude")]), date: v[at("acq_date")]!, time: v[at("acq_time")]!, sensor, conf: v[at("confidence")]! });
    }
  }
  const body = { fetched: new Date().toISOString(), window: WINDOW.bbox, fires: rows };
  firesCache = { at: Date.now(), body };
  return c.json(body);
});
