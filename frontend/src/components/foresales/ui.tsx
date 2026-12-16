import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Inbox, RefreshCw, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/services/api";
import { fmtDelta } from "@/lib/format";
import { CountUp } from "./motion";

export function Glass({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("glass", className)}>{children}</div>;
}

export function Panel({ title, subtitle, action, className, children }: { title: string; subtitle?: string | undefined; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Glass className={cn("p-5", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium tracking-tight">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </Glass>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight md:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Kpi({ label, value, hint, icon: Icon, loading, numeric, format, delta, deltaLabel }: {
  label: string; value: string; hint: string; icon: React.ElementType; loading?: boolean;
  /** When given, the number counts up and `format` renders it. `value` is then only the fallback. */
  numeric?: number | null | undefined; format?: ((n: number) => string) | undefined;
  /** Percent change vs the previous period (null/undefined hides it). */ delta?: number | null | undefined; deltaLabel?: string | undefined;
}) {
  return (
    <Glass className="group relative overflow-hidden p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/30">
      <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-fire opacity-10 blur-2xl transition-opacity group-hover:opacity-25" />
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className="grid h-8 w-8 place-items-center rounded-lg border border-glass-border bg-muted">
          <Icon className="h-4 w-4 text-ember" aria-hidden />
        </span>
      </div>
      {loading ? <div className="skeleton mt-4 h-8 w-32" /> : (
        <div className="num mt-3 text-2xl font-semibold md:text-[1.7rem]">
          {numeric != null && format ? <CountUp value={numeric} format={format} /> : value}
        </div>
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        {delta != null && isFinite(delta) && (
          <span className={cn("num inline-flex items-center gap-0.5 font-medium", delta >= 0 ? "text-success" : "text-primary")}>
            {delta >= 0 ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}{fmtDelta(delta)}
          </span>
        )}
        <span>{delta != null && deltaLabel ? deltaLabel : hint}</span>
      </p>
    </Glass>
  );
}

/** Marks anything that is a model estimate, never actual data. */
export function PredictedBadge({ className, children = "Predicted" }: { className?: string; children?: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full border border-dashed border-predict/60 bg-predict/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-predict", className)}>{children}</span>;
}

export function StatusDot({ state }: { state: "ok" | "warn" | "down" | "loading" }) {
  const c = { ok: "bg-success", warn: "bg-warning", down: "bg-primary", loading: "bg-muted-foreground animate-pulse-dot" }[state];
  return <span className={cn("inline-block h-2 w-2 rounded-full", c, state === "ok" && "shadow-[0_0_8px_var(--success)]")} />;
}

export function Loading({ label = "Loading data…", className }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("flex min-h-40 flex-col justify-center gap-3 p-1", className)}>
      <div className="skeleton h-4 w-1/3" />
      <div className="skeleton h-24 w-full" />
      <div className="skeleton h-4 w-2/3" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const e = error as ApiError;
  return (
    <div className={cn("flex min-h-40 flex-col items-center justify-center gap-2 px-4 text-center", className)}>
      <AlertTriangle className="h-5 w-5 text-primary" />
      <p className="text-sm font-medium">{e?.message || "Something went wrong"}</p>
      {e?.detail && <p className="max-w-md break-words font-mono text-[11px] text-muted-foreground">{e.detail}</p>}
      <p className="text-xs text-muted-foreground">Check that the FastAPI server is running and CORS allows this origin.</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-glass-border px-3 py-1.5 text-xs hover:bg-accent">
          <RefreshCw className="h-3 w-3" /> Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ label = "No data returned", className }: { label?: string; className?: string }) {
  return (
    <div className={cn("flex min-h-40 flex-col items-center justify-center gap-2 text-sm text-muted-foreground", className)}>
      <Inbox className="h-5 w-5" /> {label}
    </div>
  );
}

export function FireButton({ className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...p} className={cn("inline-flex items-center justify-center gap-2 rounded-lg bg-fire px-4 py-2 text-sm font-medium text-primary-foreground shadow-glow transition-all hover:brightness-110 disabled:opacity-50 disabled:shadow-none", className)}>
      {children}
    </button>
  );
}

export function GhostButton({ className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...p} className={cn("inline-flex items-center justify-center gap-2 rounded-lg border border-glass-border bg-muted px-3.5 py-2 text-sm text-foreground transition-colors hover:border-primary/40 hover:bg-accent disabled:opacity-50", className)}>
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-glass-border bg-muted p-0.5">
      {options.map((o) => (
        <button key={String(o.value)} onClick={() => onChange(o.value)} className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition-all", value === o.value ? "bg-fire text-primary-foreground shadow-glow" : "text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DataNotice({ children }: { children: ReactNode }) {
  return (
    <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-xs text-warning">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

export type Column<R> = { key: keyof R & string; label: string; align?: "right"; render?: (r: R) => ReactNode };

export function DataTable<R extends Record<string, unknown>>({ rows, columns, pageSize = 10, searchable = true, toolbar }: { rows: R[]; columns: Column<R>[]; pageSize?: number; searchable?: boolean; toolbar?: ReactNode }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    let r = q ? rows.filter((x) => Object.values(x).some((v) => String(v ?? "").toLowerCase().includes(q.toLowerCase()))) : rows;
    if (sort) r = [...r].sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      return (typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv))) * sort.dir;
    });
    return r;
  }, [rows, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const slice = filtered.slice(cur * pageSize, cur * pageSize + pageSize);

  return (
    <div>
      {(searchable || toolbar) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {searchable && (
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search…" className="h-9 w-full rounded-lg border border-input bg-muted pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/50" />
            </div>
          )}
          {toolbar}
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted text-left text-xs text-muted-foreground">
              {columns.map((c) => (
                <th key={c.key} className={cn("px-4 py-2.5 font-medium", c.align === "right" && "text-right")}>
                  <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: -1 }))}>
                    {c.label}
                    {sort?.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((r, i) => (
              <tr key={i} className="border-b border-border/60 last:border-0 transition-colors hover:bg-accent/50">
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-4 py-2.5", c.align === "right" && "num text-right")}>{c.render ? c.render(r) : String(r[c.key] ?? "—")}</td>
                ))}
              </tr>
            ))}
            {!slice.length && <tr><td colSpan={columns.length}><Empty label={q ? "No matches" : "No rows"} className="min-h-24" /></td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
          <span>{filtered.length} rows · page {cur + 1} of {pages}</span>
          <div className="flex gap-1">
            <GhostButton className="h-8 px-2" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /></GhostButton>
            <GhostButton className="h-8 px-2" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label="Next page"><ChevronRight className="h-3.5 w-3.5" /></GhostButton>
          </div>
        </div>
      )}
    </div>
  );
}
