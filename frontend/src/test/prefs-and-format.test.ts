import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, PREFS_VERSION, parsePrefs, shouldUse3D, type Env } from "@/lib/prefs";
import { PAGE_COMMANDS, matchPages } from "@/lib/commands";
import { fmtDelta, fmtMoney, fmtNum, movingAverage, pctChange, weekdayPattern } from "@/lib/format";
import { validateApiBaseUrl } from "@/services/api";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "@/routeTree.gen";

const good: Env = { webgl: true, reducedMotion: false, narrow: false };

describe("shouldUse3D (2D fallback logic)", () => {
  it("uses 3D when enabled, WebGL exists and motion is allowed", () => {
    expect(shouldUse3D({ fx3d: true, motion: true }, good)).toEqual({ use3D: true, reason: null });
  });
  it("falls back when the toggle is off", () => {
    const r = shouldUse3D({ fx3d: false, motion: true }, good);
    expect(r.use3D).toBe(false);
    expect(r.reason).toMatch(/switched off/);
  });
  it("falls back without WebGL", () => {
    expect(shouldUse3D({ fx3d: true, motion: true }, { ...good, webgl: false }).use3D).toBe(false);
  });
  it("falls back for reduced motion (OS setting or app setting)", () => {
    expect(shouldUse3D({ fx3d: true, motion: true }, { ...good, reducedMotion: true }).use3D).toBe(false);
    expect(shouldUse3D({ fx3d: true, motion: false }, good).use3D).toBe(false);
  });
});

describe("prefs parsing (3D toggle persistence)", () => {
  it("defaults when nothing or garbage is stored", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{not json")).toEqual(DEFAULT_PREFS);
  });
  it("reads a saved 3D toggle and ignores unknown values", () => {
    expect(parsePrefs(JSON.stringify({ fx3d: false, theme: "light", dataset: "nope" }))).toMatchObject({ fx3d: false, theme: "dark", dataset: "amazon" });
    expect(parsePrefs(JSON.stringify({ v: PREFS_VERSION, fx3d: false, theme: "light", dataset: "nope" }))).toMatchObject({ fx3d: false, theme: "light", dataset: "amazon" });
  });
});

describe("number formatting", () => {
  it("formats rupees and compact numbers", () => {
    expect(fmtMoney(1234567)).toContain("12,34,567");
    expect(fmtMoney(null)).toBe("—");
    expect(fmtNum(2500000, true)).toMatch(/25L|2\.5M|25 ?L/i);
  });
  it("signs percent changes", () => {
    expect(fmtDelta(12.34)).toBe("+12.3%");
    expect(fmtDelta(-4)).toBe("-4.0%");
    expect(fmtDelta(null)).toBe("—");
    expect(pctChange(110, 100)).toBeCloseTo(10);
    expect(pctChange(1, 0)).toBeNull();
  });
  it("moving average starts late instead of inventing values", () => {
    expect(movingAverage([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
  });
  it("weekday pattern averages by weekday", () => {
    const w = weekdayPattern([{ label: "2022-05-02", value: 10 }, { label: "2022-05-09", value: 30 }, { label: "2022-05-03", value: 5 }]);
    expect(w[0]).toMatchObject({ day: "Mon", value: 20, days: 2 });
    expect(w[1]!.value).toBe(5);
  });
});

describe("command palette routes", () => {
  it("filters by label and keyword, all words required", () => {
    expect(matchPages("forecast").map((c) => c.to)).toContain("/forecast");
    expect(matchPages("leaderboard")[0]?.to).toBe("/model");
    expect(matchPages("zzzz")).toEqual([]);
    expect(matchPages("")).toEqual(PAGE_COMMANDS);
  });
  it("only links to pages that exist in the route tree and has unique keys", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const ids = Object.keys(router.routesByPath);
    const seen = new Set<string>();
    for (const c of PAGE_COMMANDS) {
      expect(ids).toContain(c.to);
      expect(seen.has(c.to)).toBe(false);
      seen.add(c.to);
    }
    expect(seen.has("/dataset")).toBe(true);
  });
});

describe("validateApiBaseUrl", () => {
  it("accepts localhost, IPv4, and valid domains, and rejects arbitrary strings", () => {
    expect(validateApiBaseUrl("http://127.0.0.1:8000")).toEqual({ ok: true, url: "http://127.0.0.1:8000" });
    expect(validateApiBaseUrl("localhost:8000")).toEqual({ ok: true, url: "http://localhost:8000" });
    expect(validateApiBaseUrl("https://foresales-api-production.up.railway.app/")).toEqual({
      ok: true,
      url: "https://foresales-api-production.up.railway.app",
    });
    expect(validateApiBaseUrl("invalid-url-qa").ok).toBe(false);
    expect(validateApiBaseUrl("has spaces.com").ok).toBe(false);
  });
});
