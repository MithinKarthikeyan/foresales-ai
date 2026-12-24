import { getPrefs } from "./prefs";
export const fmtMoney = (n: number | null | undefined, compact = false) =>
  n == null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: compact ? 1 : 0, notation: compact ? "compact" : "standard" }).format(n);

export const fmtNum = (n: number | null | undefined, compact = false) =>
  n == null ? "—" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, notation: compact ? "compact" : "standard" }).format(n);

/** Compact with up to 2 decimals for big LED numbers, e.g. ₹1.02Cr (money) or 32.39K (units). */
export const fmtCompact2 = (n: number, money: boolean) =>
  new Intl.NumberFormat("en-IN", { ...(money ? { style: "currency", currency: "INR" } : {}), notation: "compact", maximumFractionDigits: 2 }).format(n);

export const fmtDate = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

export const shortDate = (s: string) => {
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0] ?? {});
  const esc = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@]/.test(s) && !/^[-+]?\d+(\.\d+)?%?$/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

/** Group daily points into weekly or monthly sums. */
export function aggregate(points: { label: string; value: number }[], by: "daily" | "weekly" | "monthly") {
  if (by === "daily") return points;
  const map = new Map<string, number>();
  for (const p of points) {
    const d = new Date(p.label);
    if (isNaN(d.getTime())) return points;
    let key: string;
    if (by === "monthly") key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
    else {
      const m = new Date(d);
      m.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      key = m.toISOString().slice(0, 10);
    }
    map.set(key, (map.get(key) ?? 0) + p.value);
  }
  return [...map.entries()].map(([label, value]) => ({ label, value }));
}

/** "+12.3%" / "-4.0%" with an explicit sign; "—" when missing. */
export const fmtDelta = (pct: number | null | undefined) =>
  pct == null || !isFinite(pct) ? "—" : `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;

/** Percent change from `before` to `after`; null when it can't be computed. */
export const pctChange = (after: number, before: number) => (before ? (after / before - 1) * 100 : null);

/** Simple moving average; the first `window-1` points are null so the line starts late rather than lying. */
export function movingAverage(values: number[], window: number): (number | null)[] {
  return values.map((_, i) => (i + 1 < window ? null : values.slice(i + 1 - window, i + 1).reduce((s, v) => s + v, 0) / window));
}

/** Average sales per weekday (Mon..Sun) from dated points. */
export function weekdayPattern(points: { label: string; value: number }[]) {
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const sum = new Array<number>(7).fill(0), n = new Array<number>(7).fill(0);
  for (const p of points) {
    const d = new Date(p.label);
    if (isNaN(d.getTime())) continue;
    const i = (d.getDay() + 6) % 7;
    sum[i]! += p.value; n[i]! += 1;
  }
  return names.map((day, i) => ({ day, value: n[i] ? sum[i]! / n[i]! : 0, days: n[i]! }));
}

/** Sales in the active dataset's unit: rupees for Amazon, plain unit counts for Favorita.
 *  Pages that read the dataset (and so re-render when it changes) can call this directly. */
export const fmtSales = (n: number | null | undefined, compact = false) =>
  getPrefs().dataset === "favorita" ? fmtNum(n, compact) : fmtMoney(n, compact);
