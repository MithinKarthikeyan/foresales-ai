import { useQuery } from "@tanstack/react-query";
import { api, toCategories, toModelMetrics, toSummary, toTrend } from "@/services/api";

// Backend is local to the user's machine, so queries run in the browser only.
const opts = { retry: 1, staleTime: 60_000, refetchOnWindowFocus: false } as const;

export const useHealth = () =>
  useQuery({ queryKey: ["health"], queryFn: api.health, retry: 0, refetchInterval: 30_000, refetchOnWindowFocus: false });
export const useSummary = () =>
  useQuery({ queryKey: ["summary"], queryFn: async () => { const raw = await api.summary(); return { ...toSummary(raw), rawResponse: raw }; }, ...opts });
export const useTrends = () =>
  useQuery({ queryKey: ["trends"], queryFn: async () => { const raw = await api.trends(); return { raw, points: toTrend(raw) }; }, ...opts });
export const useCategories = () =>
  useQuery({ queryKey: ["categories"], queryFn: async () => { const raw = await api.categories(); return { raw, points: toCategories(raw) }; }, ...opts });
export const useModelMetrics = () =>
  useQuery({ queryKey: ["model-metrics"], queryFn: async () => toModelMetrics(await api.modelMetrics()), retry: 0, staleTime: 60_000, refetchOnWindowFocus: false });
export const useTopCategories = () =>
  useQuery({ queryKey: ["top-categories"], queryFn: async () => { const raw = await api.topCategories(); return { raw, points: toCategories(raw) }; }, ...opts });
