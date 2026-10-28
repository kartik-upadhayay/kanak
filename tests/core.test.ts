import { describe, expect, it } from "vitest";
import { STRINGS } from "../src/core/i18n/strings.ts";
import { mirbi, nbr } from "../src/core/verify/s2.ts";
import { FEATURES, predict } from "../src/core/risk/features.ts";
import { parseReply } from "../src/core/messages/templates.ts";
import { project, unproject } from "../src/core/geo/window.ts";

describe("strings", () => {
  it("has every English string in Hindi too, with the same placeholders", () => {
    const en = STRINGS.en;
    const hi = STRINGS.hi;
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
    const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(holes(hi[k]), k).toEqual(holes(en[k]));
  });
});

describe("satellite indices", () => {
  it("computes NBR and MIRBI from reflectance", () => {
    expect(nbr(0.3, 0.1)).toBeCloseTo(0.5, 6);
    expect(nbr(0.1, 0.1)).toBe(0);
    expect(mirbi(0.3, 0.2)).toBeCloseTo(10 * 0.2 - 9.8 * 0.3 + 2, 6);
  });
});

describe("the risk model", () => {
  it("is a logistic over standardised features", () => {
    const m = { features: FEATURES, mean: FEATURES.map(() => 0), std: FEATURES.map(() => 1), w: FEATURES.map(() => 0), b: 0 };
    expect(predict(m, FEATURES.map(() => 5))).toBeCloseTo(0.5, 6);
    m.w[0] = 1;
    expect(predict(m, FEATURES.map((_, i) => (i === 0 ? 2 : 0)))).toBeCloseTo(1 / (1 + Math.exp(-2)), 6);
  });
});

describe("farmer replies", () => {
  it("reads 1, 2, 3 and common Hindi or Hinglish words", () => {
    expect(parseReply("1")).toBe("sell");
    expect(parseReply("पराली बेचनी है")).toBe("sell");
    expect(parseReply("2 वाला")).toBe("seeder");
    expect(parseReply("super seeder bhej do")).toBe("seeder");
    expect(parseReply("baad mein")).toBe("later");
    expect(parseReply("kya hai yeh")).toBeNull();
  });
});

describe("the window projection", () => {
  it("round-trips lon/lat through metres", () => {
    const [x, y] = project(76.1, 29.9);
    const [lon, lat] = unproject(x, y);
    expect(lon).toBeCloseTo(76.1, 8);
    expect(lat).toBeCloseTo(29.9, 8);
  });
});
