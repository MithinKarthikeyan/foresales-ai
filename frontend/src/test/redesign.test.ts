import { beforeEach, describe, expect, it } from "vitest";
import { fmtSales } from "@/lib/format";
import { setPrefs } from "@/lib/prefs";
import { loadThreads, MAX_THREADS, saveThreads, titleFrom, type Thread } from "@/lib/threads";
import { matchPages } from "@/lib/commands";

const t = (id: string, updated: string, pinned = false): Thread => ({ id, title: id, created: updated, updated, pinned, msgs: [] });

describe("dataset-aware sales format", () => {
  it("uses rupees for Amazon and plain units for Favorita", () => {
    setPrefs({ dataset: "amazon" });
    expect(fmtSales(1500)).toContain("₹");
    setPrefs({ dataset: "favorita" });
    expect(fmtSales(1500)).not.toContain("₹");
    expect(fmtSales(null)).toBe("—");
    setPrefs({ dataset: "amazon" });
  });
});

describe("assistant threads", () => {
  beforeEach(() => localStorage.clear());
  it("keeps pinned first, then newest, and caps the list", () => {
    const list = Array.from({ length: MAX_THREADS + 5 }, (_, i) => t(`t${i}`, `2026-01-${String((i % 28) + 1).padStart(2, "0")}T00:00:${String(i % 60).padStart(2, "0")}Z`));
    list.push(t("pinned-old", "2020-01-01T00:00:00Z", true));
    const saved = saveThreads(list);
    expect(saved).toHaveLength(MAX_THREADS);
    expect(saved[0]!.id).toBe("pinned-old");
    expect(loadThreads().map((x) => x.id)).toEqual(saved.map((x) => x.id));
  });
  it("survives junk in storage", () => {
    localStorage.setItem("foresales.threads.v1", "not json");
    expect(loadThreads()).toEqual([]);
  });
  it("shortens long titles", () => {
    expect(titleFrom("  hello   world ")).toBe("hello world");
    expect(titleFrom("x".repeat(80)).length).toBeLessThanOrEqual(47);
  });
});

describe("palette pages", () => {
  it("finds the new store pages", () => {
    expect(matchPages("orders")[0]?.to).toBe("/orders");
    expect(matchPages("size")[0]?.to).toBe("/sample-products");
    expect(matchPages("states")[0]?.to).toBe("/regions");
  });
});
