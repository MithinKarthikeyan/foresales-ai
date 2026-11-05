export const fmtMoney = (n: number | null | undefined, compact = false) =>
  n == null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: compact ? 1 : 0, notation: compact ? "compact" : "standard" }).format(n);

export const fmtNum = (n: number | null | undefined, compact = false) =>
  n == null ? "—" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, notation: compact ? "compact" : "standard" }).format(n);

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
    const s = v == null ? "" : String(v);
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
