import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Inbox, RefreshCw, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/services/api";
import { fmtDelta } from "@/lib/format";
import { LedNumber } from "./Led";
import { OnDarkCtx, useHeroAnchor, useOnDark } from "./hero";

export function Glass({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("glass", className)}>{children}</div>;
}

export function Panel({ title, subtitle, action, className, children }: { title: string; subtitle?: string | undefined; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Glass className={cn("p-5 md:p-6", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </Glass>
  );
}

/** One big real number on the right of a compact page header. */
export type HeaderLed = { text: string | null | undefined; label: string; loading?: boolean };

/**
 * Compact dark header: page title on the left, one LED number on the right.
 * Children are the page's actions; they get their on-dark look automatically.
 */
export function PageHeader({ title, subtitle, children, led, eyebrow }: { title: string; subtitle?: string; children?: ReactNode; led?: HeaderLed | undefined; eyebrow?: string }) {
  const ref = useHeroAnchor<HTMLDivElement>();
  return (
    <OnDarkCtx.Provider value={true}>
      <div ref={ref} className="hero-scrim flex flex-col gap-5 pb-7 pt-7 text-white md:flex-row md:items-end md:justify-between md:pt-9 lg:px-2">
        <div className="min-w-0">
          {eyebrow && <div className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.16em] text-[var(--hero-muted)]">{eyebrow}</div>}
          <h1 className="text-[28px] font-bold leading-[1.05] tracking-[-0.035em] text-white md:text-[40px]">{title}</h1>
          {subtitle && <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-[var(--hero-muted)]">{subtitle}</p>}
          {children && <div className="mt-4 flex flex-wrap items-center gap-2">{children}</div>}
        </div>
        {led && (
          <div className="shrink-0 text-left md:text-right">
            <div className="text-[12.5px] font-medium text-[var(--hero-muted)]">{led.label}</div>
            {led.loading ? <div className="mt-2 h-10 w-36 animate-pulse rounded-lg bg-white/10 md:ml-auto" /> :
              <LedNumber text={led.text} label={`${led.label}: ${led.text ?? "not available"}`} className="mt-1 text-[38px] text-white md:text-[52px]" />}
          </div>
        )}
      </div>
    </OnDarkCtx.Provider>
  );
}

/** Small rounded square holding an icon (KPI cards, list rows). */
export function IconChip({ icon: Icon, className }: { icon: React.ElementType; className?: string }) {
  return <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-muted text-foreground/80", className)}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>;
}

export type Tone = "info" | "danger" | "warn" | "ok" | "neutral";
const TONE: Record<Tone, string> = {
  info: "bg-info-soft text-info-ink", danger: "bg-danger-soft text-danger-ink", warn: "bg-warn-soft text-warn-ink",
  ok: "bg-ok-soft text-ok-ink", neutral: "bg-muted text-muted-foreground",
};
/** Soft status pill: Rising / Watch / Falling / Live... */
export function StatusPill({ tone = "neutral", dot, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium", TONE[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}{children}
    </span>
  );
}

export function Kpi({ label, value, hint, icon: Icon, loading, numeric, format, delta, deltaLabel }: {
  label: string; value: string; hint: string; icon: React.ElementType; loading?: boolean;
  /** When given, `format(numeric)` is the LED text. `value` is then only the fallback. */
  numeric?: number | null | undefined; format?: ((n: number) => string) | undefined;
  /** Percent change vs the previous period (null/undefined hides it). */ delta?: number | null | undefined; deltaLabel?: string | undefined;
}) {
  const text = numeric != null && format ? format(numeric) : value;
  return (
    <Glass className="card-lift relative flex h-full min-h-[148px] flex-col justify-between gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold tracking-tight">{label}</div>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">{delta != null && deltaLabel ? deltaLabel : hint}</p>
        </div>
        {delta != null && isFinite(delta) && (
          <StatusPill tone={delta >= 0 ? "ok" : "danger"} className="num">
            {delta >= 0 ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}{fmtDelta(delta)}
          </StatusPill>
        )}
      </div>
      <div className="flex items-end justify-between gap-3">
        <IconChip icon={Icon} />
        {loading ? <div className="skeleton h-9 w-32" /> : <LedNumber text={text} label={`${label}: ${text}`} className="text-[30px] text-foreground sm:text-[34px]" />}
      </div>
    </Glass>
  );
}

/** Marks anything that is a model estimate, never actual data. */
export function PredictedBadge({ className, children = "Predicted" }: { className?: string; children?: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full border border-dashed border-info-ink/40 bg-info-soft px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-info-ink", className)}>{children}</span>;
}

export function StatusDot({ state }: { state: "ok" | "warn" | "down" | "loading" }) {
  const c = { ok: "bg-success", warn: "bg-warning", down: "bg-destructive", loading: "bg-muted-foreground animate-pulse-dot" }[state];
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
      <AlertTriangle className="h-5 w-5 text-destructive" />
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
    <button {...p} className={cn("inline-flex h-10 items-center justify-center gap-2 rounded-full bg-fire px-5 text-sm font-medium text-white shadow-[0_8px_20px_-10px_rgb(194_65_12/0.8)] transition-all hover:brightness-110 disabled:opacity-50 disabled:shadow-none", className)}>
      {children}
    </button>
  );
}

export function GhostButton({ className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const dark = useOnDark();
  return (
    <button {...p} className={cn("inline-flex h-10 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors disabled:opacity-50",
      dark ? "border-white/15 bg-white/10 text-white hover:bg-white/20" : "border-border bg-card text-foreground hover:bg-accent", className)}>
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const dark = useOnDark();
  return (
    <div className={cn("inline-flex flex-wrap rounded-full border p-1", dark ? "border-white/15 bg-white/10" : "border-border bg-muted")} role="group">
      {options.map((o) => (
        <button key={String(o.value)} onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={cn("rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all", value === o.value ? "bg-fire text-white" : dark ? "text-white/80 hover:text-white" : "text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DataNotice({ children }: { children: ReactNode }) {
  return (
    <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[color-mix(in_srgb,var(--warn-ink)_18%,transparent)] bg-warn-soft px-4 py-3 text-[12.5px] text-warn-ink shadow-[var(--shadow-card)]">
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
              <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search…" className="h-10 w-full rounded-full border border-input bg-muted pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/50" />
            </div>
          )}
          {toolbar}
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl border border-border">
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
