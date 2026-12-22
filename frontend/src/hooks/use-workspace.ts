import { useQuery } from "@tanstack/react-query";
import { useActiveDataset, ws, type Filters } from "@/services/workspace";

const base = { retry: 0, staleTime: 5 * 60_000, refetchOnWindowFocus: false } as const;

export const useDatasets = () => useQuery({ queryKey: ["ws-list"], queryFn: ws.list, ...base, staleTime: 10_000 });

/** Metadata for the dataset the user is working on (null id -> disabled). */
export function useDataset() {
  const id = useActiveDataset();
  return { id, ...useQuery({ queryKey: ["ws-meta", id], queryFn: () => ws.get(id!), enabled: !!id, ...base }) };
}
export const useQuality = (id: string | null) => useQuery({ queryKey: ["ws-quality", id], queryFn: () => ws.quality(id!), enabled: !!id, ...base });
export const useFilterOptions = (id: string | null) => useQuery({ queryKey: ["ws-filters", id], queryFn: () => ws.filters(id!), enabled: !!id, ...base });
export const useKpis = (id: string | null, f: Filters) => useQuery({ queryKey: ["ws-kpis", id, f], queryFn: () => ws.kpis(id!, f), enabled: !!id, ...base, placeholderData: (p) => p });
export const useCharts = (id: string | null, f: Filters) => useQuery({ queryKey: ["ws-charts", id, f], queryFn: () => ws.charts(id!, f), enabled: !!id, ...base, placeholderData: (p) => p });
export const useProducts = (id: string | null) => useQuery({ queryKey: ["ws-products", id], queryFn: () => ws.products(id!), enabled: !!id, ...base });
export const useDatasetOrders = (id: string | null, p: { q?: string; sort?: string; limit?: number; offset?: number }) =>
  useQuery({ queryKey: ["ws-orders", id, p], queryFn: () => ws.orders(id!, p), enabled: !!id, ...base, placeholderData: (prev) => prev });
export const useDatasetRegions = (id: string | null) => useQuery({ queryKey: ["ws-regions", id], queryFn: () => ws.regions(id!), enabled: !!id, ...base });
export const useInsights = (id: string | null, ai: boolean) => useQuery({ queryKey: ["ws-insights", id, ai], queryFn: () => ws.insights(id!, ai), enabled: !!id, ...base });
export const useAnomalies = (id: string | null) => useQuery({ queryKey: ["ws-anomalies", id], queryFn: () => ws.anomalies(id!), enabled: !!id, ...base });
export const useSegments = (id: string | null) => useQuery({ queryKey: ["ws-segments", id], queryFn: () => ws.segments(id!), enabled: !!id, ...base });
export const useForecast = (id: string | null, days: number, tune: boolean) =>
  useQuery({ queryKey: ["ws-forecast", id, days, tune], queryFn: () => ws.forecast(id!, days, tune), enabled: !!id, ...base });
