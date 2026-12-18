import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api, type OrderQuery, type ProductQuery } from "@/services/api";

/** Store views exist for the Amazon report only (it has order, style and ship-to columns). */
const opts = { retry: 0, staleTime: 5 * 60_000, refetchOnWindowFocus: false } as const;

export const ORDER_PAGE = 40;
export function useOrders(q: Omit<OrderQuery, "offset" | "limit">, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["store-orders", q],
    queryFn: ({ pageParam, signal }) => api.orders({ ...q, limit: ORDER_PAGE, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.rows.length < last.total ? last.offset + last.rows.length : undefined),
    placeholderData: keepPreviousData,
    enabled,
    ...opts,
  });
}

export const useOrder = (id: string | null) =>
  useQuery({ queryKey: ["store-order", id], queryFn: () => api.order(id!), enabled: !!id, ...opts });

export const PRODUCT_PAGE = 24;
export function useProducts(q: Omit<ProductQuery, "offset" | "limit">, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["store-products", q],
    queryFn: ({ pageParam, signal }) => api.products({ ...q, limit: PRODUCT_PAGE, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.rows.length < last.total ? last.offset + last.rows.length : undefined),
    placeholderData: keepPreviousData,
    enabled,
    ...opts,
  });
}

export const useRegions = (enabled = true) => useQuery({ queryKey: ["store-regions"], queryFn: api.regions, enabled, ...opts });
export const useRegion = (state: string | null) =>
  useQuery({ queryKey: ["store-region", state], queryFn: () => api.region(state!), enabled: !!state, placeholderData: keepPreviousData, ...opts });
export const usePulse = (enabled = true) => useQuery({ queryKey: ["store-pulse"], queryFn: api.pulse, enabled, ...opts });
/** Small, cheap products call used for counts (quiet sizes, number of styles). */
export const useProductStats = (enabled = true) =>
  useQuery({ queryKey: ["store-product-stats"], queryFn: () => api.products({ limit: 5 }), enabled, ...opts });
