import { describe, expect, it } from "vitest";

import { toModelMetrics } from "@/services/api";

const scores = (mae: number) => ({ mae, rmse: mae * 1.2, mape: 10 });

const sample = {
  generated_at: "2026-11-06 06:00 UTC",
  saved_model_holdout: {
    trained_on: { rows: 61, first_target_date: "2022-04-14", last_target_date: "2022-06-13" },
    tested_on: { days: 15, first_date: "2022-06-14", last_date: "2022-06-28" },
    context: { average_daily_sales_tested: 800, average_daily_sales_previous_7_days: 1000 },
    one_step_ahead: { saved_model: scores(70), last_value: scores(50) },
    forecast_from_last_training_day: { saved_model: scores(140), last_value: scores(130) },
  },
};

describe("toModelMetrics", () => {
  it("reads the saved model scores and the days they cover", () => {
    const m = toModelMetrics(sample);

    expect(m?.forecast["saved_model"]?.mae).toBe(140);
    expect(m?.oneStep["last_value"]?.mae).toBe(50);
    expect(m?.trainedOn).toEqual({ start: "2022-04-14", end: "2022-06-13", rows: 61 });
    expect(m?.testedOn).toEqual({ start: "2022-06-14", end: "2022-06-28", days: 15 });
    expect(m?.generatedAt).toBe("2026-11-06 06:00 UTC");
  });

  it("works out how much sales moved during the test days", () => {
    expect(toModelMetrics(sample)?.salesChangePct).toBeCloseTo(-20);
  });

  it("returns null when the response has no saved-model scores", () => {
    expect(toModelMetrics({ status: "success" })).toBeNull();
    expect(toModelMetrics(null)).toBeNull();
    expect(toModelMetrics("not json")).toBeNull();

    const noSavedModel = structuredClone(sample);
    delete (noSavedModel.saved_model_holdout.forecast_from_last_training_day as Record<string, unknown>)["saved_model"];
    expect(toModelMetrics(noSavedModel)).toBeNull();
  });

  it("skips comparison rows that are not complete scores", () => {
    const broken = structuredClone(sample);
    (broken.saved_model_holdout.one_step_ahead as Record<string, unknown>)["last_value"] = { mae: "n/a" };

    const m = toModelMetrics(broken);
    expect(m?.oneStep["last_value"]).toBeUndefined();
    expect(m?.oneStep["saved_model"]?.mae).toBe(70);
  });
});
