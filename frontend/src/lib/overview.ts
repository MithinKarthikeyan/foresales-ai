/** Pure helpers for the Overview cards. Every input comes from the backend; nothing is invented. */
import type { CategoryWeekly, LeaderRow } from "@/services/api";

export type Trend = "Rising" | "Stable" | "Watch" | "Falling";

/** Week-on-week change thresholds (percent). */
export function trendOf(pct: number): Trend {
  if (pct > 10) return "Rising";
  if (pct >= -3) return "Stable";
  if (pct >= -10) return "Watch";
  return "Falling";
}

export type Attention = { category: string; week: string; prevWeek: string; sales: number; prev: number; pct: number; trend: Trend };

/**
 * Each category's last complete week vs the complete week before it.
 * Partial weeks (first and last) are skipped. Sorted so the biggest falls come first.
 */
export function weeklyAttention(data: CategoryWeekly | undefined): Attention[] {
  if (!data) return [];
  const full = data.weeks.map((w, i) => ({ w, i })).filter(({ i }) => data.complete_week[i]);
  if (full.length < 2) return [];
  const last = full[full.length - 1]!, prev = full[full.length - 2]!;
  return data.categories
    .map((c) => {
      const sales = c.sales[last.i] ?? 0, before = c.sales[prev.i] ?? 0;
      const pct = before > 0 ? (sales / before - 1) * 100 : NaN;
      return { category: c.category, week: last.w, prevWeek: prev.w, sales, prev: before, pct, trend: trendOf(pct) };
    })
    .filter((a) => isFinite(a.pct))
    .sort((a, b) => a.pct - b.pct);
}

export type GaugeModel = { label: string; value: number; chosen: boolean };
export type GaugeScale = { max: number; danger: number | null; models: GaugeModel[]; chosen: GaugeModel | null; key: "mape" | "rmsle" | "mae" };

/**
 * Gauge for the leaderboard: 0..max on the chosen error metric.
 * The red zone starts at the best other model's error (a simple baseline, or for Favorita
 * also the stack/ensemble candidates), so a needle in the red means another compared model scored better.
 */
export function gaugeScale(rows: LeaderRow[]): GaugeScale | null {
  const key = rows.some((r) => r.mape != null) ? "mape" : rows.some((r) => r.rmsle != null) ? "rmsle" : "mae";
  const models = rows.filter((r) => r[key] != null).map((r) => ({ label: r.label, value: r[key] as number, chosen: r.chosen }));
  if (!models.length) return null;
  const chosen = models.find((m) => m.chosen) ?? null;
  const baselines = models.filter((m) => !m.chosen);
  const danger = baselines.length ? Math.min(...baselines.map((m) => m.value)) : null;
  const top = Math.max(...models.map((m) => m.value)) * 1.6;
  const step = top > 10 ? 5 : top > 1 ? 0.5 : 0.1;
  return { max: Math.ceil(top / step) * step, danger, models, chosen, key };
}

/** Colour of a "next days" block: compare a forecast day with the recent daily average. */
export function forecastTone(predicted: number, recentAvg: number): "info" | "danger" | "neutral" {
  if (!(recentAvg > 0)) return "neutral";
  const r = predicted / recentAvg - 1;
  if (r >= 0.05) return "info";
  if (r <= -0.1) return "danger";
  return "neutral";
}

/** Scale values to 0..1 for small bar decorations (min maps to `floor`, not 0, so every bar shows). */
export function normalise(values: number[], floor = 0.12): number[] {
  if (!values.length) return [];
  const lo = Math.min(...values), hi = Math.max(...values);
  if (hi === lo) return values.map(() => 0.6);
  return values.map((v) => floor + ((v - lo) / (hi - lo)) * (1 - floor));
}
