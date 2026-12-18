import { useQuery } from "@tanstack/react-query";
import { api, toCategories, toModelMetrics, toSummary, toTrend, type CategoryWeekly, type FavoritaForecast, type Leaderboard } from "@/services/api";
import { usePrefs } from "@/lib/prefs";

// Backend is local to the user's machine, so queries run in the browser only.
const opts = { retry: 1, staleTime: 60_000, refetchOnWindowFocus: false } as const;

/** The dataset chosen in the top bar ("amazon" or "favorita"). */
export const useDatasetKey = () => usePrefs().dataset;

export const useHealth = () =>
  useQuery({ queryKey: ["health"], queryFn: api.health, retry: 0, refetchInterval: 30_000, refetchOnWindowFocus: false });
export const useSummary = () => {
  const d = useDatasetKey();
  return useQuery({ queryKey: ["summary", d], queryFn: async () => { const raw = await api.summary(d); return { ...toSummary(raw), rawResponse: raw }; }, ...opts });
};
export const useTrends = () => {
  const d = useDatasetKey();
  return useQuery({ queryKey: ["trends", d], queryFn: async () => { const raw = await api.trends(d); return { raw, points: toTrend(raw) }; }, ...opts });
};
export const useCategories = () => {
  const d = useDatasetKey();
  return useQuery({ queryKey: ["categories", d], queryFn: async () => { const raw = await api.categories(d); return { raw, points: toCategories(raw) }; }, ...opts });
};
export const useModelMetrics = () =>
  useQuery({ queryKey: ["model-metrics"], queryFn: async () => toModelMetrics(await api.modelMetrics()), retry: 0, staleTime: 60_000, refetchOnWindowFocus: false });
export const useTopCategories = () => {
  const d = useDatasetKey();
  return useQuery({ queryKey: ["top-categories", d], queryFn: async () => { const raw = await api.topCategories(d); return { raw, points: toCategories(raw) }; }, ...opts });
};
/** Weekly sales per category (Amazon, rupees) or per product family (Favorita, units over the stored ~90-day window). */
export const useCategoryWeekly = (dataset?: string) => {
  const active = useDatasetKey();
  const d = dataset ?? active;
  return useQuery({ queryKey: ["category-weekly", d], queryFn: () => api.categoryWeekly(6, d) as Promise<CategoryWeekly>, retry: 0, staleTime: 60_000, refetchOnWindowFocus: false });
};
export const useLeaderboard = () => {
  const d = useDatasetKey();
  return useQuery({ queryKey: ["leaderboard", d], queryFn: () => api.leaderboard(d) as Promise<Leaderboard>, retry: 0, staleTime: 60_000, refetchOnWindowFocus: false });
};
export const useModelCard = () => {
  const d = useDatasetKey();
  return useQuery({ queryKey: ["model-card", d], queryFn: async () => (await api.card(d)) as { blend_weights?: Record<string, number>; chosen_model?: string }, retry: 0, staleTime: 60_000, refetchOnWindowFocus: false });
};

/** Dates the backend says are incomplete (e.g. a partial last day). They are left out of trend comparisons and the forecast history. */
export const useExcludedDates = () =>
  useQuery({
    queryKey: ["excluded-dates"],
    queryFn: async () => {
      const raw = (await api.modelMetrics()) as { excluded_dates?: { date: string; reason: string }[] };
      return raw.excluded_dates ?? [];
    },
    retry: 0, staleTime: 60_000, refetchOnWindowFocus: false,
  });

/* ---- next-14-day forecast shared by the Overview and the assistant side panel ---- */
export const HORIZON = 14;
/** Favorita forecasts exist per store and product family; the Overview uses the same default series as Forecast Studio. */
export const FAV_SERIES = { store: 1, family: "GROCERY I" } as const;

export type FRow = { date: string; predicted: number; lower: number | null; upper: number | null };

/** Next-14-day forecast for the active dataset, normalised to one shape. */
export function useNextDaysForecast(dataset: string) {
  return useQuery({
    queryKey: ["overview-forecast", dataset, HORIZON],
    /** `seriesAvg`: mean of the forecast series' own last 7 days (Favorita: one store and family), when the backend sends that history. */
    queryFn: async (): Promise<{ rows: FRow[]; seriesAvg: number | null }> => {
      if (dataset === "favorita") {
        const f = (await api.forecastFavorita(FAV_SERIES.store, FAV_SERIES.family, HORIZON)) as FavoritaForecast;
        const h = (f.history ?? []).slice(-7);
        return {
          rows: f.forecast.map((r) => ({ date: r.date, predicted: r.predicted_sales, lower: r.lower ?? null, upper: r.upper ?? null })),
          seriesAvg: h.length ? h.reduce((t, r) => t + r.sales, 0) / h.length : null,
        };
      }
      const f = (await api.forecast(HORIZON)) as { forecast?: { date: string; predicted_sales: number; lower?: number; upper?: number }[] };
      return { rows: (f.forecast ?? []).map((r) => ({ date: r.date, predicted: r.predicted_sales, lower: r.lower ?? null, upper: r.upper ?? null })), seriesAvg: null };
    },
    retry: 0, staleTime: 5 * 60_000, refetchOnWindowFocus: false,
  });
}

