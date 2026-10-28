// Trains the 72-hour burn-risk model (logistic regression) on seasons 2021–2024 and tests it on 2025, which it
// never sees. Writes data/model.json and eval/backtest.md with the held-out numbers and two baselines:
//   - history: last seasons' fire counts in the cell (the "usual suspects" list)
//   - recent:  fires in and around the cell over the last three days
// Ranking metric, per day: of the cells that burn in the next 72 h, how many sit in the top 5 % flagged?
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cellOf, COLS, features, FEATURES, FireCube, History, predict, ROWS, target, Weather, type RiskModel, type WeatherGrid } from "../src/core/risk/features.ts";
import { WINDOW } from "../src/core/geo/window.ts";

const TRAIN = [2021, 2022, 2023, 2024];
const TEST = 2025;
const DAY_FROM = 0;
const DAY_TO = 56;
const NEG_KEEP = 0.08;

const cubes = new Map<number, FireCube>();
const weather = new Map<number, Weather>();
for (const s of [2020, ...TRAIN, TEST]) {
  cubes.set(s, new FireCube(JSON.parse(readFileSync(`data/firms/fires-${s}.json`, "utf8")).rows));
  weather.set(s, new Weather(JSON.parse(readFileSync(`data/weather/weather-${s}.json`, "utf8")) as WeatherGrid));
}
const historyFor = (s: number) => new History([s - 3, s - 2, s - 1].filter((x) => cubes.has(x)).map((x) => cubes.get(x)!));

/** Cells that had any fire in the five seasons: the farmed, burning part of the belt. */
const active: number[] = [];
for (let c = 0; c < COLS * ROWS; c++) if ([2020, ...TRAIN].some((s) => cubes.get(s)!.total(c) > 0)) active.push(c);
console.log(`active cells: ${active.length} of ${COLS * ROWS}`);

// Training rows: every positive, and a seeded 8 % of negatives (weighted back up).
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const X: number[][] = [];
const Y: number[] = [];
const Wt: number[] = [];
for (const s of TRAIN) {
  const cube = cubes.get(s)!;
  const hist = historyFor(s);
  const wx = weather.get(s)!;
  for (const c of active)
    for (let d = DAY_FROM; d <= DAY_TO; d++) {
      const y = target(c, d, cube);
      if (!y && rnd() > NEG_KEEP) continue;
      X.push(features(c, d, cube, hist, wx));
      Y.push(y);
      Wt.push(y ? 1 : 1 / NEG_KEEP);
    }
  console.log(`${s}: ${X.length} rows so far`);
}

// Standardise, then fit with Adam on the weighted log-loss plus a little L2.
const k = FEATURES.length;
const mean = Array.from({ length: k }, (_, j) => X.reduce((s, x) => s + x[j]!, 0) / X.length);
const std = Array.from({ length: k }, (_, j) => Math.sqrt(X.reduce((s, x) => s + (x[j]! - mean[j]!) ** 2, 0) / X.length) || 1);
const Z = X.map((x) => x.map((v, j) => (v - mean[j]!) / std[j]!));
const w = Array.from({ length: k }, () => 0);
let b = 0;
const m1 = Array.from({ length: k + 1 }, () => 0);
const m2 = Array.from({ length: k + 1 }, () => 0);
const totalW = Wt.reduce((a, v) => a + v, 0);
for (let it = 1; it <= 400; it++) {
  const g = Array.from({ length: k + 1 }, () => 0);
  for (let i = 0; i < Z.length; i++) {
    let z = b;
    for (let j = 0; j < k; j++) z += w[j]! * Z[i]![j]!;
    const err = (1 / (1 + Math.exp(-z)) - Y[i]!) * Wt[i]!;
    for (let j = 0; j < k; j++) g[j]! += err * Z[i]![j]!;
    g[k]! += err;
  }
  for (let j = 0; j <= k; j++) {
    const gj = g[j]! / totalW + (j < k ? 1e-4 * w[j]! : 0);
    m1[j] = 0.9 * m1[j]! + 0.1 * gj;
    m2[j] = 0.999 * m2[j]! + 0.001 * gj * gj;
    const step = (0.05 * (m1[j]! / (1 - 0.9 ** it))) / (Math.sqrt(m2[j]! / (1 - 0.999 ** it)) + 1e-8);
    if (j < k) w[j]! -= step;
    else b -= step;
  }
}
const model: RiskModel & { trainedOn: number[]; testedOn: number; cell: string; note: string } = {
  features: FEATURES,
  mean,
  std,
  w,
  b,
  trainedOn: TRAIN,
  testedOn: TEST,
  cell: "0.02° grid over 73.8–77.6 E, 28.8–32.6 N",
  note: "Weather in the backtest is the observed weather (a perfect forecast); live use takes the Open-Meteo forecast.",
};

// Held-out test on 2025: rank the active cells every day and score the top 5 %.
const cube = cubes.get(TEST)!;
const hist = historyFor(TEST);
const wx = weather.get(TEST)!;
const inWindow = new Set(active.filter((c) => {
  const lon = 73.8 + ((c % COLS) + 0.5) * 0.02;
  const lat = 28.8 + (Math.floor(c / COLS) + 0.5) * 0.02;
  return lon >= WINDOW.bbox.west && lon < WINDOW.bbox.east && lat >= WINDOW.bbox.south && lat < WINDOW.bbox.north;
}));
type Scorer = (c: number, d: number, x: number[]) => number;
const at = (name: (typeof FEATURES)[number]) => FEATURES.indexOf(name);
const scorers: Record<string, Scorer> = {
  model: (_c, _d, x) => predict(model, x),
  history: (_c, _d, x) => x[at("hist")]! + 0.001 * x[at("histNbr")]!,
  timing: (_c, _d, x) => x[at("histNow")]! + 0.001 * x[at("hist")]!,
  recent: (_c, _d, x) => x[at("rec3")]! * 2 + x[at("recNbr3")]!,
};
const res: Record<string, { hit: number; pos: number; flaggedPos: number; flagged: number; hitW: number; posW: number }> = {};
for (const name of Object.keys(scorers)) res[name] = { hit: 0, pos: 0, flaggedPos: 0, flagged: 0, hitW: 0, posW: 0 };
let aucPairs = { above: 0, total: 0 };
for (let d = DAY_FROM; d <= DAY_TO; d++) {
  const rows = active.map((c) => ({ c, x: features(c, d, cube, hist, wx), y: target(c, d, cube) }));
  const positives = rows.filter((r) => r.y).length;
  if (!positives) continue;
  const top = Math.ceil(rows.length * 0.05);
  for (const [name, f] of Object.entries(scorers)) {
    const ranked = rows.map((r) => ({ ...r, s: f(r.c, d, r.x) })).sort((a, b2) => b2.s - a.s);
    const flagged = ranked.slice(0, top);
    const hits = flagged.filter((r) => r.y).length;
    res[name]!.hit += hits;
    res[name]!.pos += positives;
    res[name]!.flagged += top;
    res[name]!.flaggedPos += hits;
    // The demo window only.
    const wHits = flagged.filter((r) => r.y && inWindow.has(r.c)).length;
    res[name]!.hitW += wHits;
    res[name]!.posW += rows.filter((r) => r.y && inWindow.has(r.c)).length;
    if (name === "model") {
      // AUC by sampling pairs.
      const pos = ranked.filter((r) => r.y);
      const neg = ranked.filter((r) => !r.y);
      for (let i = 0; i < 400 && pos.length && neg.length; i++) {
        const p = pos[Math.floor(rnd() * pos.length)]!;
        const q = neg[Math.floor(rnd() * neg.length)]!;
        aucPairs.total++;
        if (p.s > q.s) aucPairs.above++;
        else if (p.s === q.s) aucPairs.above += 0.5;
      }
    }
  }
}
const LABEL: Record<string, string> = {
  model: "Kanak model",
  history: "Past seasons' totals only",
  timing: "Same days in past seasons only",
  recent: "Fires in the last 3 days only",
};
const pctOf = (a: number, b2: number) => (b2 ? ((100 * a) / b2).toFixed(1) : "–");
const auc = aucPairs.above / aucPairs.total;
const lines = [
  "# Backtest: the 72-hour burn-risk model",
  "",
  `Trained on the ${TRAIN.join(", ")} seasons; tested on ${TEST}, which the model never saw. Unit: a 0.02° cell (about 2 × 2 km) on one day, ${DAY_FROM === 0 ? "1 Oct" : DAY_FROM} to ${DAY_TO} days later. A cell counts as burning if VIIRS sees at least one fire in it within the next 72 hours (detections thinned to one per 375 m pixel per day).`,
  "",
  `Every day the ${active.length.toLocaleString("en-IN")} farmed cells of the belt are ranked and the top 5 % are flagged. Recall is the share of all burning cells that were flagged; precision is the share of flagged cells that burned.`,
  "",
  "| Ranking | Recall, top 5 % | Precision, top 5 % | Recall in the demo window |",
  "|---|---|---|---|",
  ...Object.entries(res).map(([name, r]) => `| ${LABEL[name]} | ${pctOf(r.hit, r.pos)} % | ${pctOf(r.flaggedPos, r.flagged)} % | ${pctOf(r.hitW, r.posW)} % |`),
  "",
  `Model AUC on ${TEST}: ${auc.toFixed(3)} (sampled pairs).`,
  "",
  "Weights (standardised features):",
  "",
  ...FEATURES.map((f, j) => `- ${f}: ${w[j]!.toFixed(3)}`),
  "",
  `Caveat: the test uses the weather that actually happened in place of a forecast, so the weather terms are a little better than they would be live.`,
];
mkdirSync("eval", { recursive: true });
writeFileSync("eval/backtest.md", lines.join("\n") + "\n");
writeFileSync("data/model.json", JSON.stringify({ ...model, metrics: { auc, ...Object.fromEntries(Object.entries(res).map(([n, r]) => [n, { recallTop5: r.hit / r.pos, precisionTop5: r.flaggedPos / r.flagged, recallWindow: r.hitW / r.posW }])) } }, null, 1));
console.log(lines.join("\n"));
void cellOf;
