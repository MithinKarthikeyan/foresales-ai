import { useQuery } from "@tanstack/react-query";
import { api, toCategories, toModelMetrics, toSummary, toTrend, type CategoryWeekly, type Leaderboard } from "@/services/api";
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
export const useCategoryWeekly = () =>
  useQuery({ queryKey: ["category-weekly"], queryFn: () => api.categoryWeekly(6) as Promise<CategoryWeekly>, retry: 0, staleTime: 60_000, refetchOnWindowFocus: false });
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
