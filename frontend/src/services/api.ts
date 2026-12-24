/**
 * ForeSales API client — all calls to the local FastAPI backend live here.
 * Response schemas are inspected at runtime and normalized tolerantly; nothing
 * is invented when a field is missing.
 */
import { authHeaders, handleUnauthorized } from "./session";

function normalizeApiUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed) ? `http://${trimmed}` : `https://${trimmed}`;
}

const DEFAULT_URL = normalizeApiUrl(
  (import.meta.env["VITE_API_BASE_URL"] as string | undefined) ||
    (import.meta.env.PROD ? "https://foresales-api-production.up.railway.app" : "http://127.0.0.1:8000"),
);
const URL_KEY = "foresales.apiBaseUrl";
const CHAT_KEY = "foresales.chatPath";

export function validateApiBaseUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, url: DEFAULT_URL };
  if (/\s/.test(trimmed) || trimmed.length > 512) {
    return { ok: false, error: "Enter a valid http:// or https:// backend URL." };
  }
  const normalized = normalizeApiUrl(trimmed);
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "Backend URL must start with http:// or https://." };
    }
    const host = parsed.hostname;
    const isLocal = host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    const isDomain = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(host);
    if (!isLocal && !isDomain) {
      return { ok: false, error: "Enter a valid backend hostname (for example http://127.0.0.1:8000 or https://api.example.com)." };
    }
    return { ok: true, url: normalized };
  } catch {
    return { ok: false, error: "Enter a valid http:// or https:// backend URL." };
  }
}

export function getApiBaseUrl(): string {
  if (typeof window === "undefined") return DEFAULT_URL;
  const saved = localStorage.getItem(URL_KEY);
  if (!saved) return DEFAULT_URL;
  const check = validateApiBaseUrl(saved);
  return check.ok ? check.url : DEFAULT_URL;
}
export function setApiBaseUrl(url: string) {
  const check = validateApiBaseUrl(url);
  if (!check.ok) throw new Error(check.error);
  localStorage.setItem(URL_KEY, check.url);
}
export function getChatPath(): string {
  if (typeof window === "undefined") return "/chat";
  return localStorage.getItem(CHAT_KEY) || "/chat";
}
export function setChatPath(p: string) {
  localStorage.setItem(CHAT_KEY, p.startsWith("/") ? p : `/${p}`);
}
export const DEFAULT_API_URL = DEFAULT_URL;

export class ApiError extends Error {
  constructor(message: string, public status?: number, public detail?: string) {
    super(message);
  }
}

async function request<T = unknown>(path: string, init?: RequestInit & { timeoutMs?: number | undefined }): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 20000);
  try {
    const res = await fetch(url, { ...init, signal: init?.signal ?? ctrl.signal, headers: { "Content-Type": "application/json", ...authHeaders(), ...init?.headers } });
    const text = await res.text();
    let body: unknown = text;
    try { body = text ? JSON.parse(text) : null; } catch { /* plain text */ }
    handleUnauthorized(res.status, typeof body === "object" && body && "detail" in body ? (body as { detail: unknown }).detail : undefined);
    if (!res.ok) {
      const detail = typeof body === "object" && body && "detail" in body ? JSON.stringify((body as { detail: unknown }).detail) : String(text).slice(0, 300);
      throw new ApiError(`Backend returned ${res.status} for ${path}`, res.status, detail);
    }
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error).name === "AbortError") throw new ApiError(`Request to ${path} timed out`);
    throw new ApiError(`Cannot reach backend at ${getApiBaseUrl()}`, undefined, (e as Error).message);
  } finally {
    clearTimeout(t);
  }
}

const ds = (dataset: string | undefined, first = true) => (dataset && dataset !== "amazon" ? `${first ? "?" : "&"}dataset=${dataset}` : "");

export const api = {
  root: () => request("/"),
  health: () => request("/health", { timeoutMs: 6000 }),
  summary: (dataset?: string) => request(`/sales/summary${ds(dataset)}`),
  categories: (dataset?: string) => request(`/sales/categories${ds(dataset)}`),
  topCategories: (dataset?: string) => request(`/sales/top-categories${ds(dataset)}`),
  trends: (dataset?: string) => request(`/sales/trends${ds(dataset)}`),
  categoryWeekly: (top = 6, dataset?: string) => request(`/sales/category-weekly?top=${top}${ds(dataset, false)}`),
  forecast: (days: number) => request(`/forecast?days=${days}`, { timeoutMs: 60000 }),
  forecastFavorita: (store: number, family: string, days: number) =>
    request(`/forecast?dataset=favorita&store=${store}&family=${encodeURIComponent(family)}&days=${days}`, { timeoutMs: 60000 }),
  favoritaSeries: () => request("/favorita/series"),
  modelMetrics: (dataset?: string) => request(`/model/metrics${ds(dataset)}`),
  leaderboard: (dataset?: string) => request(`/model/leaderboard?dataset=${dataset ?? "amazon"}`),
  card: (dataset?: string) => request(`/model/card?dataset=${dataset ?? "amazon"}`),
  orders: (p: OrderQuery, signal?: AbortSignal) => request<OrdersPage>(`/store/orders?${qs(p)}`, { signal: signal ?? null }),
  order: (id: string) => request<{ order: StoreOrder }>(`/store/orders/${encodeURIComponent(id)}`),
  products: (p: ProductQuery, signal?: AbortSignal) => request<ProductsPage>(`/store/products?${qs(p)}`, { signal: signal ?? null }),
  regions: () => request<RegionsPage>("/store/regions"),
  region: (state: string) => request<RegionDetail>(`/store/regions/${encodeURIComponent(state)}`),
  pulse: () => request<StorePulse>("/store/pulse"),
  chat: (question: string, signal?: AbortSignal) =>
    request(getChatPath(), { method: "POST", body: JSON.stringify({ question, message: question }), timeoutMs: 120000, signal: signal ?? null }),
};

/** Query string from an object; empty, null and "all" values are left out. */
function qs(p: Record<string, string | number | boolean | undefined | null>) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null && v !== "" && v !== false) u.set(k, String(v));
  return u.toString();
}

/* ---- store views of the Amazon report (GET /store/*) ---- */
export type StatusGroup = "shipped" | "delivered" | "returned" | "issue";
export type OrderQuery = { status?: StatusGroup | "all" | undefined; q?: string | undefined; fulfilment?: "all" | "amazon" | "merchant" | undefined; category?: string | undefined; state?: string | undefined; sort?: "newest" | "oldest" | "amount" | undefined; limit?: number | undefined; offset?: number | undefined };
export type OrderItem = { style: string; sku: string; category: string; size: string; qty: number; amount: number | null };
export type StoreOrder = {
  order_id: string; date: string; status: string; group: StatusGroup; group_label: string; fulfilment: string; service: string;
  city: string | null; state: string; total: number | null; qty: number; lines: number; promo: boolean; b2b: boolean; summary: string;
  items: OrderItem[]; postal?: string | null;
};
export type OrdersPage = { total: number; offset: number; limit: number; counts: Record<"all" | StatusGroup, number>; groups: Record<StatusGroup, string>; revenue: number | null; rows: StoreOrder[]; range: { first: string; last: string }; note: string };
export type ProductQuery = { category?: string | undefined; q?: string | undefined; sort?: "revenue" | "units" | "rising" | "falling" | "quiet" | undefined; quiet_only?: boolean | undefined; limit?: number | undefined; offset?: number | undefined };
export type StoreProduct = {
  style: string; category: string; revenue: number | null; units: number; orders: number; skus: number; avg_price: number | null;
  recent_units: number; prev_units: number; sizes: { size: string; units: number; quiet: boolean }[]; quiet_sizes: string[]; weekly_units: number[];
};
export type ProductsPage = {
  total: number; all: number; offset: number; limit: number; categories: { category: string; styles: number }[];
  quiet: { sizes: number; styles: number; examples: string[] }; window: { recent_start: string; end: string; days: number };
  weeks: string[]; rows: StoreProduct[]; note: string;
};
export type Region = {
  state: string; key: string; revenue: number | null; share: number | null; orders: number; units: number; cities: number; b2b_pct: number | null;
  top_city: string; top_category: string; recent: number | null; prev: number | null; change_pct: number | null;
};
export type RegionsPage = { total_revenue: number | null; states: number; rows: Region[]; window: { recent_start: string; end: string; days: number } };
export type RegionDetail = {
  state: string; cities: { city: string; revenue: number | null; orders: number }[]; categories: { category: string; revenue: number | null }[];
  weekly: { week: string; revenue: number | null }[]; fulfilment: Record<string, number>;
};
export type StorePulse = {
  date: string; partial_days: string[]; orders: number; revenue: number | null; units: number; groups: Record<StatusGroup, number>;
  fulfilment: Record<string, number>; daily: { date: string; orders: number; revenue: number | null }[]; states: number; all_orders: number; returned: number;
};

/* ---- typed shapes of the newer endpoints ---- */
export type CategoryWeekly = { weeks: string[]; complete_week: boolean[]; categories: { category: string; sales: number[] }[]; unit?: string; window_days?: number };
export type LeaderRow = { model: string; label: string; chosen: boolean; mae?: number; rmse?: number; mape?: number; rmsle?: number; mase?: number; bias?: number };
export type Leaderboard = { dataset: string; metric: string; method?: string; note?: string | null; reason?: string | null; chosen_model?: string; leaderboard: LeaderRow[] };
export type FavoritaForecast = {
  store: number; family: string; is_prediction: boolean; origin_date: string; forecast_days: number;
  forecast: { date: string; predicted_sales: number; lower: number; upper: number }[];
  band: { level: number; method: string; backtest_coverage: number | null };
  history: { date: string; sales: number }[]; note: string;
};

/* ---------------- normalization helpers ---------------- */

export type Point = { label: string; value: number };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const toNum = (v: unknown): number | null => {
  if (typeof v === "number" && isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Number(v);
  return null;
};

/** Find the main list in a response: an array, or the first array property, or a {key: number} map. */
export function findRows(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (!isObj(data)) return [];
  for (const v of Object.values(data)) if (Array.isArray(v) && v.length) return v;
  for (const v of Object.values(data)) if (isObj(v)) { const r = findRows(v); if (r.length) return r; }
  const entries = Object.entries(data).filter(([, v]) => toNum(v) !== null);
  if (entries.length && entries.length === Object.keys(data).length) return entries.map(([k, v]) => ({ label: k, value: toNum(v) }));
  return [];
}

/** Turn rows into label/value points, preferring keys that match hints. */
export function toPoints(data: unknown, labelHints: RegExp, valueHints: RegExp): Point[] {
  const rows = findRows(data);
  // Parallel arrays: { dates: [...], predictions: [...] }
  if (isObj(data) && rows.every((r) => !isObj(r))) {
    const arrays = Object.entries(data).filter(([, v]) => Array.isArray(v)) as [string, unknown[]][];
    const lab = arrays.find(([k]) => labelHints.test(k)) ?? arrays.find(([, a]) => a.some((x) => typeof x === "string"));
    const val = arrays.find(([k, a]) => valueHints.test(k) && a.every((x) => toNum(x) !== null)) ?? arrays.find(([, a]) => a.every((x) => toNum(x) !== null));
    if (lab && val) return val[1].map((v, i) => ({ label: String(lab[1][i] ?? i + 1), value: toNum(v) ?? 0 }));
    if (val) return val[1].map((v, i) => ({ label: `Day ${i + 1}`, value: toNum(v) ?? 0 }));
  }
  return rows.flatMap((r, i) => {
    if (Array.isArray(r) && r.length >= 2) return [{ label: String(r[0]), value: toNum(r[1]) ?? 0 }];
    if (!isObj(r)) { const n = toNum(r); return n === null ? [] : [{ label: `#${i + 1}`, value: n }]; }
    const keys = Object.keys(r);
    const numKeys = keys.filter((k) => toNum(r[k]) !== null);
    const strKeys = keys.filter((k) => typeof r[k] === "string" && toNum(r[k]) === null);
    const lk = strKeys.find((k) => labelHints.test(k)) ?? strKeys[0];
    const vk = numKeys.find((k) => valueHints.test(k)) ?? numKeys[0];
    if (vk === undefined) return [];
    return [{ label: lk ? String(r[lk]) : `#${i + 1}`, value: toNum(r[vk])! }];
  });
}

export const DATE_HINT = /date|day|ds|time|period|month|week/i;
export const SALES_HINT = /pred|forecast|sales|amount|revenue|total|value|yhat/i;
export const CAT_HINT = /category|cat|name|product|label/i;

export const toTrend = (d: unknown) => toPoints(d, DATE_HINT, SALES_HINT);
export const toForecast = (d: unknown) => toPoints(d, DATE_HINT, /pred|forecast|yhat|sales|value/i);
export const toCategories = (d: unknown) => toPoints(d, CAT_HINT, /revenue|sales|amount|total|value/i).sort((a, b) => b.value - a.value);

/** Flatten an object into dot-path → primitive pairs. */
export function flatten(data: unknown, prefix = ""): [string, unknown][] {
  if (!isObj(data)) return [];
  return Object.entries(data).flatMap(([k, v]) => (isObj(v) ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v] as [string, unknown]]));
}

export type Summary = {
  total: number | null;
  records: number | null;
  average: number | null;
  bestDay: { date: string | null; value: number | null } | null;
  start: string | null;
  end: string | null;
  raw: [string, unknown][];
};

export function toSummary(data: unknown): Summary {
  const flat = flatten(data);
  const pickNum = (re: RegExp, not?: RegExp) => {
    const hit = flat.find(([k, v]) => re.test(k) && !(not && not.test(k)) && toNum(v) !== null);
    return hit ? toNum(hit[1]) : null;
  };
  const pickStr = (re: RegExp) => {
    const hit = flat.find(([k, v]) => re.test(k) && typeof v === "string");
    return hit ? String(hit[1]) : null;
  };
  const bestVal = pickNum(/(best|max|peak|highest).*(sales|value|amount)?/i, /date|day$/i) ?? pickNum(/best|max|peak|highest/i, /date/i);
  const bestDate = pickStr(/(best|max|peak|highest).*(date|day)/i) ?? pickStr(/(best|max|peak|highest)/i);
  return {
    total: pickNum(/total.*(sales|revenue|amount)|^total$|sales_total/i),
    records: pickNum(/record|rows|count|eligible|n_/i),
    average: pickNum(/avg|average|mean/i),
    bestDay: bestVal !== null || bestDate ? { date: bestDate, value: bestVal } : null,
    start: pickStr(/start|from|min.*date|first/i),
    end: pickStr(/end|to$|max.*date|last/i),
    raw: flat,
  };
}

/* ---------------- structured chat answers ---------------- */

export type ValueFormat = "money" | "number" | "percent" | "date" | "text";
export type MetricItem = { label: string; value: number | string; format: ValueFormat; hint?: string };
export type ChatBlock =
  | { type: "metrics"; items: MetricItem[] }
  | { type: "table"; columns: { key: string; label: string; format: ValueFormat }[]; rows: Record<string, unknown>[] }
  | { type: "text"; text: string };
export type ChatSection = { title: string; source: "analytics" | "ai" | "error"; blocks: ChatBlock[] };

/** Sections from a structured /chat response, or null for plain-text backends. */
export function toSections(data: unknown): ChatSection[] | null {
  const sections = isObj(data) ? data["sections"] : null;
  if (!Array.isArray(sections)) return null;
  return sections.filter((s): s is ChatSection => isObj(s) && typeof s["title"] === "string" && Array.isArray(s["blocks"]));
}

/** Extract a chat answer string from whatever the backend returns. */
export function toAnswer(data: unknown): string {
  if (typeof data === "string") return data;
  if (isObj(data)) {
    for (const k of ["answer", "response", "reply", "message", "output", "text", "result", "content"]) {
      const v = data[k];
      if (typeof v === "string") return v;
    }
    return "```json\n" + JSON.stringify(data, null, 2) + "\n```";
  }
  return String(data ?? "");
}

/* ---------------- saved-model evaluation scores ---------------- */

export type Scores = { mae: number; rmse: number; mape: number };
export type ModelMetrics = {
  generatedAt: string | null;
  trainedOn: { start: string; end: string; rows: number };
  testedOn: { start: string; end: string; days: number };
  /** Percent change in average daily sales between the 7 days before the test and the test days. */
  salesChangePct: number | null;
  oneStep: Record<string, Scores>;
  forecast: Record<string, Scores>;
};

const toScores = (v: unknown): Scores | null => {
  if (!isObj(v)) return null;
  const mae = toNum(v["mae"]);
  const rmse = toNum(v["rmse"]);
  const mape = toNum(v["mape"]);
  return mae === null || rmse === null || mape === null ? null : { mae, rmse, mape };
};

const toScoreMap = (v: unknown): Record<string, Scores> => {
  const out: Record<string, Scores> = {};
  if (isObj(v)) {
    for (const [name, s] of Object.entries(v)) {
      const scores = toScores(s);
      if (scores) out[name] = scores;
    }
  }
  return out;
};

/** Saved-model scores from /model/metrics, or null when the response is not in the expected shape. */
export function toModelMetrics(data: unknown): ModelMetrics | null {
  if (!isObj(data)) return null;
  const holdout = data["saved_model_holdout"];
  if (!isObj(holdout)) return null;
  const trained = holdout["trained_on"];
  const tested = holdout["tested_on"];
  if (!isObj(trained) || !isObj(tested)) return null;

  const oneStep = toScoreMap(holdout["one_step_ahead"]);
  const forecast = toScoreMap(holdout["forecast_from_last_training_day"]);
  if (!oneStep["saved_model"] || !forecast["saved_model"]) return null;

  const context = holdout["context"];
  const during = isObj(context) ? toNum(context["average_daily_sales_tested"]) : null;
  const before = isObj(context) ? toNum(context["average_daily_sales_previous_7_days"]) : null;

  return {
    generatedAt: typeof data["generated_at"] === "string" ? data["generated_at"] : null,
    trainedOn: { start: String(trained["first_target_date"] ?? ""), end: String(trained["last_target_date"] ?? ""), rows: toNum(trained["rows"]) ?? 0 },
    testedOn: { start: String(tested["first_date"] ?? ""), end: String(tested["last_date"] ?? ""), days: toNum(tested["days"]) ?? 0 },
    salesChangePct: during !== null && before ? (during / before - 1) * 100 : null,
    oneStep,
    forecast,
  };
}

export function extractMetrics(data: unknown): [string, number][] {
  return flatten(data)
    .filter(([k, v]) => /mae|rmse|mape|r2|r\^2|mse|accuracy|score/i.test(k) && toNum(v) !== null)
    .map(([k, v]) => [k, toNum(v)!]);
}
