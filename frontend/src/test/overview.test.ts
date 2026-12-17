import { describe, expect, it } from "vitest";
import { forecastTone, gaugeScale, normalise, trendOf, weeklyAttention } from "@/lib/overview";

describe("needs-attention status", () => {
  it("uses the agreed thresholds", () => {
    expect(trendOf(12)).toBe("Rising");
    expect(trendOf(10)).toBe("Stable");
    expect(trendOf(-3)).toBe("Stable");
    expect(trendOf(-3.1)).toBe("Watch");
    expect(trendOf(-10)).toBe("Watch");
    expect(trendOf(-10.1)).toBe("Falling");
  });
  it("compares the last two complete weeks and skips partial ones", () => {
    const rows = weeklyAttention({
      weeks: ["w0", "w1", "w2", "w3"],
      complete_week: [false, true, true, false],
      categories: [
        { category: "Set", sales: [1, 100, 80, 5] },
        { category: "Kurta", sales: [1, 100, 120, 999] },
        { category: "New", sales: [0, 0, 50, 1] },
      ],
    });
    expect(rows.map((r) => [r.category, Math.round(r.pct), r.trend])).toEqual([["Set", -20, "Falling"], ["Kurta", 20, "Rising"]]);
    expect(rows[0]!.week).toBe("w2");
    expect(rows[0]!.prevWeek).toBe("w1");
  });
  it("returns nothing without two complete weeks", () => {
    expect(weeklyAttention({ weeks: ["a"], complete_week: [true], categories: [{ category: "x", sales: [1] }] })).toEqual([]);
    expect(weeklyAttention(undefined)).toEqual([]);
  });
});

describe("error gauge", () => {
  const rows = [
    { model: "model", label: "Random forest", chosen: true, mape: 15.6 },
    { model: "lv", label: "Last value", chosen: false, mape: 14.2 },
    { model: "a7", label: "Average 7", chosen: false, mape: 15.0 },
  ];
  it("starts the red zone at the best baseline", () => {
    const g = gaugeScale(rows)!;
    expect(g.key).toBe("mape");
    expect(g.danger).toBe(14.2);
    expect(g.chosen?.value).toBe(15.6);
    expect(g.max).toBe(25);           // 15.6 * 1.6 = 24.96, rounded up to the next 5
  });
  it("falls back to RMSLE when there is no MAPE", () => {
    const g = gaugeScale([{ model: "l", label: "LightGBM", chosen: true, rmsle: 0.391 }, { model: "s", label: "Seasonal", chosen: false, rmsle: 0.55 }])!;
    expect(g.key).toBe("rmsle");
    expect(g.danger).toBe(0.55);
    expect(g.max).toBeCloseTo(0.9);       // 0.55 * 1.6 = 0.88, rounded up to the next 0.1
  });
  it("is null without scores", () => {
    expect(gaugeScale([])).toBeNull();
  });
});

describe("next-days tone and bar scaling", () => {
  it("marks days clearly above or below the recent average", () => {
    expect(forecastTone(110, 100)).toBe("info");
    expect(forecastTone(102, 100)).toBe("neutral");
    expect(forecastTone(89, 100)).toBe("danger");
    expect(forecastTone(50, 0)).toBe("neutral");
  });
  it("scales into floor..1", () => {
    normalise([10, 20, 30], 0.2).forEach((v, i) => expect(v).toBeCloseTo([0.2, 0.6, 1][i]!));
    expect(normalise([5, 5])).toEqual([0.6, 0.6]);
  });
});
