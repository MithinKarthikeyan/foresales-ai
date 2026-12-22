/**
 * Dataset-scoped API (upload, mapping, KPIs, charts, AI, ML, reports).
 * A random session id is kept in this browser; the backend only returns
 * datasets that belong to that session.
 */
import { useSyncExternalStore } from "react";
import { ApiError, getApiBaseUrl } from "./api";
import { authHeaders, handleUnauthorized } from "./session";

const SESSION_KEY = "foresales.session";
const ACTIVE_KEY = "foresales.activeDataset";

export function getSessionId(): string {
  if (typeof window === "undefined") return "ssr-placeholder";
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = (crypto.randomUUID?.() ?? `${Date.now()}${Math.random().toString(16).slice(2)}`).replace(/-/g, "");
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

const listeners = new Set<() => void>();
export function getActiveDataset(): string | null {
  return typeof window === "undefined" ? null : localStorage.getItem(ACTIVE_KEY);
}
export function setActiveDataset(id: string | null) {
  if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY);
  listeners.forEach((l) => l());
}
export function useActiveDataset(): string | null {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, getActiveDataset, () => null);
}

export type MappingEntry = { column: string; confidence: number; needs_review: boolean; manual?: boolean };
export type DatasetMeta = {
  id: string; filename: string; size_bytes: number; rows: number; columns: number; column_names: string[];
  mapping: Record<string, MappingEntry>;
  detection: { unmapped_fields: string[]; warnings: string[]; labels: Record<string, string> };
};
export type Kpi = { key: string; label: string; value: number | null; format: "money" | "number" | "percent"; available: boolean; reason: string | null; hint: string | null };
export type ChartSpec = { key: string; title: string; type: "line" | "bar" | "multi"; available: boolean; reason: string | null; data: Record<string, number | string>[]; granularity?: string };
export type Filters = { date_from?: string; date_to?: string; product?: string[]; category?: string[]; region?: string[]; country?: string[] };
export type FilterOptions = Record<string, { values?: string[]; total?: number; min?: string; max?: string }>;
export type Quality = {
  rows: number; columns: number; duplicates: number; duplicate_percent: number; completeness: number; quality_score: number; note: string;
  missing_by_column: { column: string; missing: number; percent: number }[];
  outliers: { field: string; count: number; max: number; median: number }[];
  cleaning_log: { step: string; count: number; detail: string }[];
};
export type Insight = { category: string; title: string; text: string; severity: string };
export type InsightsResult = { source: "ai" | "rules"; insights: Insight[]; ai_text: string | null; notice: string | null };
export type AskResult = {
  source: string; answer: string; chart: { type: "line" | "bar"; data: { label: string; value: number }[] } | null;
  tables: { title: string; columns: string[]; rows: Record<string, unknown>[] }[];
};
export type ForecastResult = {
  available: boolean; reason?: string; granularity?: "D" | "W"; folds?: number; points?: number; interval?: string; caveat?: string; series_notes?: string[];
  chosen?: { name: string; label: string; beats_baseline: boolean; improvement_vs_best_baseline_pct: number; best_baseline: string; reason: string };
  weights?: Record<string, number> | null; tuned?: Record<string, unknown> | null; seconds?: number;
  leaderboard?: { model: string; label: string; is_baseline: boolean; mae: number; rmse: number; smape: number; bias: number; mase_vs_seasonal_naive: number }[];
  history?: { date: string; value: number }[];
  forecast?: { date: string; predicted: number; lower: number; upper: number }[];
};
export type AnomalyResult = { available: boolean; reason?: string; method?: string; note?: string; anomalies?: { date: string; actual: number; expected: number; z: number; direction: "spike" | "drop" }[] };
export type SegmentResult = {
  available: boolean; reason?: string; method?: string; k?: number; customers?: number; silhouette?: number;
  segments?: { segment: string; customers: number; avg_days_since_last_purchase: number; avg_orders: number; avg_spend: number; total_revenue: number; share_of_revenue: number }[];
};
export type ProductRow = { product: string; revenue: number; share: number; abc: string; quantity?: number; profit?: number; growth_pct?: number | null };
export type DatasetOrderItem = { product?: string | null; category?: string | null; qty?: number | null; revenue?: number | null };
export type DatasetOrderRow = {
  order_id: string; date?: string | null; total?: number | null; qty?: number | null; lines: number;
  product?: string | null; category?: string | null; region?: string | null; country?: string | null;
  customer_name?: string | null; customer_id?: string | null; payment_method?: string | null;
  items: DatasetOrderItem[];
};
export type DatasetOrdersPage = {
  total: number; offset: number; limit: number; revenue: number | null;
  range: { first: string; last: string } | null; has_order_id: boolean; rows: DatasetOrderRow[];
};
export type DatasetRegionRow = {
  region: string; revenue: number; share: number; orders: number; units?: number | null;
  top_category?: string | null; top_product?: string | null;
};
export type DatasetRegionsResult = {
  available: boolean; reason?: string; field?: string; total_revenue?: number; regions?: number; rows: DatasetRegionRow[];
};

/** Headers for every dataset call: the browser session id plus the login token.
 *  Content-Type is only set for JSON bodies; for FormData the browser sets it (with the boundary). */
export function workspaceHeaders(json: boolean): Record<string, string> {
  return { "X-Session-Id": getSessionId(), ...authHeaders(), ...(json ? { "Content-Type": "application/json" } : {}) };
}

export async function call<T>(path: string, init?: RequestInit & { json?: unknown; timeoutMs?: number }): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 60000);
  const headers = workspaceHeaders(init?.json !== undefined);
  const body = init?.json !== undefined ? JSON.stringify(init.json) : init?.body;
  try {
    const res = await fetch(`${getApiBaseUrl()}${path}`, { ...init, body: body ?? null, headers, signal: ctrl.signal });
    const text = await res.text();
    let data: unknown = text;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) {
      const detail = typeof data === "object" && data && "detail" in data ? (data as { detail: unknown }).detail : text.slice(0, 300);
      handleUnauthorized(res.status, detail);
      throw new ApiError(typeof detail === "string" ? detail : `Request failed (${res.status})`, res.status, typeof detail === "string" ? undefined : JSON.stringify(detail));
    }
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error).name === "AbortError") throw new ApiError("The request took too long and was cancelled.");
    throw new ApiError(`Cannot reach the backend at ${getApiBaseUrl()}`, undefined, (e as Error).message);
  } finally { clearTimeout(timer); }
}

const qs = (f?: Filters) => {
  if (!f) return "";
  const p = new URLSearchParams();
  if (f.date_from) p.set("date_from", f.date_from);
  if (f.date_to) p.set("date_to", f.date_to);
  for (const k of ["product", "category", "region", "country"] as const) if (f[k]?.length) p.set(k, f[k]!.join("||"));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const ws = {
  upload: (file: File) => { const fd = new FormData(); fd.append("file", file); return call<DatasetMeta>("/datasets/upload", { method: "POST", body: fd, timeoutMs: 180000 }); },
  demo: () => call<DatasetMeta>("/datasets/demo", { method: "POST", timeoutMs: 180000 }),
  list: () => call<DatasetMeta[]>("/datasets"),
  get: (id: string) => call<DatasetMeta>(`/datasets/${id}`),
  remove: (id: string) => call<{ deleted: string }>(`/datasets/${id}`, { method: "DELETE" }),
  preview: (id: string, page: number) => call<{ columns: string[]; rows: Record<string, string | null>[]; total_rows: number; page: number; page_size: number }>(`/datasets/${id}/preview?page=${page}&page_size=25`),
  setMapping: (id: string, mapping: Record<string, string | null>) => call<DatasetMeta>(`/datasets/${id}/mapping`, { method: "PUT", json: { mapping } }),
  quality: (id: string) => call<Quality>(`/datasets/${id}/quality`),
  filters: (id: string) => call<FilterOptions>(`/datasets/${id}/filters`),
  kpis: (id: string, f?: Filters) => call<{ rows: number; kpis: Kpi[] }>(`/datasets/${id}/kpis${qs(f)}`),
  charts: (id: string, f?: Filters) => call<{ rows: number; charts: ChartSpec[] }>(`/datasets/${id}/charts${qs(f)}`),
  products: (id: string) => call<{ available: boolean; reason: string | null; products: ProductRow[] }>(`/datasets/${id}/products`),
  orders: (id: string, p?: { q?: string; sort?: string; limit?: number; offset?: number }) => {
    const u = new URLSearchParams();
    if (p?.q) u.set("q", p.q);
    if (p?.sort) u.set("sort", p.sort);
    if (p?.limit != null) u.set("limit", String(p.limit));
    if (p?.offset != null) u.set("offset", String(p.offset));
    const s = u.toString();
    return call<DatasetOrdersPage>(`/datasets/${id}/orders${s ? `?${s}` : ""}`);
  },
  regions: (id: string) => call<DatasetRegionsResult>(`/datasets/${id}/regions`),
  insights: (id: string, ai = true) => call<InsightsResult>(`/datasets/${id}/insights?ai=${ai}`, { timeoutMs: 120000 }),
  ask: (id: string, question: string) => call<AskResult>(`/datasets/${id}/ask`, { method: "POST", json: { question }, timeoutMs: 120000 }),
  forecast: (id: string, days: number, tune: boolean) => call<ForecastResult>(`/datasets/${id}/forecast?days=${days}&tune=${tune}`, { timeoutMs: 240000 }),
  anomalies: (id: string) => call<AnomalyResult>(`/datasets/${id}/anomalies`),
  segments: (id: string) => call<SegmentResult>(`/datasets/${id}/segments`),
  /** Download a PDF/Excel report. A plain link cannot send the login token, so fetch it and save the file. */
  downloadReport: async (id: string, ext: "pdf" | "xlsx", ai: boolean) => {
    const res = await fetch(`${getApiBaseUrl()}/datasets/${id}/report.${ext}?ai=${ai}`, { headers: workspaceHeaders(false) });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { detail?: unknown };
      handleUnauthorized(res.status, j.detail);
      throw new ApiError(typeof j.detail === "string" ? j.detail : `Report failed (${res.status})`, res.status);
    }
    const name = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `foresales-report.${ext}`;
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
