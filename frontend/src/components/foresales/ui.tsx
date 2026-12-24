import { useId, useMemo, useState, type ReactNode } from "react";
import { Slot } from "@radix-ui/react-slot";
import { LayoutGroup, motion } from "motion/react";
import { PILL_SPRING, useMotionOk } from "./motion";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Inbox, RefreshCw, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/services/api";
import { fmtDelta } from "@/lib/format";
import { LedNumber } from "./Led";
import { HERO_OVERLAP, OnDarkCtx, useHeroAnchor, useOnDark } from "./hero";

export function Glass({ className, children }: { className?: string | undefined; children: ReactNode }) {
  return <div className={cn("glass", className)}>{children}</div>;
}

export function Panel({ title, subtitle, action, className, children }: { title: string; subtitle?: string | undefined; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Glass className={cn("card-lift min-w-0 p-5 sm:p-6", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-[16.5px] font-semibold tracking-[-0.022em] text-foreground">{title}</h3>
          {subtitle && <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{subtitle}</p>}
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
 * Compact dark header: a small line above the title, the big title, then the page's actions.
 * One LED number sits on the right. `flush` ends the dark layer at the header (for pages whose
 * first row is a toolbar rather than overlapping cards).
 */
export function PageHeader({ title, subtitle, children, led, eyebrow, flush }: { title: string; subtitle?: string | undefined; children?: ReactNode; led?: HeaderLed | undefined; eyebrow?: string | undefined; flush?: boolean }) {
  const ref = useHeroAnchor<HTMLDivElement>(flush ? -HERO_OVERLAP + 4 : 0);
  return (
    <OnDarkCtx.Provider value={false}>
      <div ref={ref} className="hero-scrim flex flex-col gap-5 pb-8 pt-8 text-[var(--hero-text)] md:flex-row md:items-end md:justify-between md:pt-10 lg:px-2">
        <div className="min-w-0">
          {eyebrow && (
            <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.12em] text-[var(--hero-muted)]">
              {eyebrow}
            </div>
          )}
          <h1 className="font-display text-[36px] font-semibold leading-[1.04] tracking-[-0.035em] text-[var(--hero-text)] md:text-[52px]">{title}</h1>
          {subtitle && <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)]">{subtitle}</p>}
          {children && <div className="mt-4 flex flex-wrap items-center gap-2">{children}</div>}
        </div>
        {led && (
          <div className="glass card-lift shrink-0 rounded-2xl px-4 py-3 text-left md:text-right">
            <div className="mono-eyebrow text-[var(--hero-muted)]">{led.label}</div>
            {led.loading ? <div className="mt-2 h-11 w-32 animate-pulse rounded-lg bg-foreground/10 md:ml-auto" /> :
              <LedNumber text={led.text} label={`${led.label}: ${led.text ?? "not available"}`} className="kpi-3d mt-1.5 text-[36px] text-[var(--hero-text)] md:text-[48px]" />}
          </div>
        )}
      </div>
    </OnDarkCtx.Provider>
  );
}

/** Filter chip with a count, like "Delivered 26,566". `tone="ink"` is the dark active style, otherwise emerald glass. */
export function FilterChip({ active, onClick, label, count, tone = "fire", disabled }: { active: boolean; onClick: () => void; label: string; count?: number | string | undefined; tone?: "fire" | "ink"; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} disabled={disabled}
      className={cn("press inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[13.5px] font-medium transition-colors disabled:opacity-50",
        active ? (tone === "ink" ? "btn-crisp border border-transparent" : "border border-transparent bg-fire text-white")
          : "glass-pill text-foreground hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-pill-hover)]")}>
      {label}
      {count != null && <span className={cn("num text-[11.5px]", active ? "opacity-85" : "text-muted-foreground")}>{typeof count === "number" ? count.toLocaleString("en-IN") : count}</span>}
    </button>
  );
}

/** Rounded select that matches the chips. */
export function PillSelect<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; className?: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          "press glass-pill h-10 w-auto gap-2.5 rounded-full border-[var(--glass-border)] px-4 text-[13.5px] font-medium text-foreground shadow-none hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-pill-hover)] focus:ring-2 focus:ring-[var(--ring)] [&>svg]:h-3.5 [&>svg]:w-3.5 [&>svg]:text-muted-foreground [&>svg]:opacity-100",
          className,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Search box shaped like a frosted pill. */
export function SearchPill({ value, onChange, placeholder, className, inputRef }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string; inputRef?: React.Ref<HTMLInputElement> }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input ref={inputRef} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className="glass-pill h-10 w-full rounded-full pl-10 pr-9 text-[13.5px] outline-none transition-[border-color,background-color,box-shadow] duration-150 placeholder:text-muted-foreground focus:border-[var(--glass-border-strong)] focus:bg-[var(--glass-pill-hover)] focus:shadow-[0_0_0_4px_rgb(16_185_129/0.16)]" />
      {value && <button type="button" onClick={() => onChange("")} className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-accent" aria-label="Clear search"><X className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

/** Small rounded 3D beveled keycap holding an icon (floats in Z-space inside `.card-lift`). */
export function IconChip({ icon: Icon, className }: { icon: React.ElementType; className?: string }) {
  return (
    <span
      className={cn(
        "icon-3d grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/15 bg-[linear-gradient(180deg,rgb(255_255_255/0.10)_0%,rgb(255_255_255/0.02)_100%)] text-ember shadow-[inset_0_1.5px_1px_rgb(255_255_255/0.32),inset_0_-1px_0_rgb(0_0_0/0.28),0_6px_14px_-4px_rgb(0_0_0/0.35)] [html.light_&]:border-white/95 [html.light_&]:bg-[linear-gradient(180deg,#FFFFFF_0%,#F1F5F9_100%)] [html.light_&]:shadow-[inset_0_2px_0_#FFFFFF,0_0_0_1px_rgb(15_23_42/0.06),0_8px_18px_-6px_rgb(15_23_42/0.12)]",
        className,
      )}
    >
      <Icon className="h-[18px] w-[18px]" aria-hidden />
    </span>
  );
}

export type Tone = "info" | "danger" | "warn" | "ok" | "neutral";
const TONE: Record<Tone, string> = {
  info: "border border-info-ink/20 bg-info-soft text-info-ink",
  danger: "border border-danger-ink/20 bg-danger-soft text-danger-ink",
  warn: "border border-warn-ink/20 bg-warn-soft text-warn-ink",
  ok: "border border-ok-ink/20 bg-ok-soft text-ok-ink",
  neutral: "border border-glass-border bg-surface text-muted-foreground",
};
/** Soft status pill: Rising / Watch / Falling / Live... */
export function StatusPill({ tone = "neutral", dot, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium", TONE[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current shadow-[0_0_6px_currentColor]" aria-hidden />}{children}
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
        {loading ? <div className="skeleton h-9 w-32" /> : <LedNumber text={text} label={`${label}: ${text}`} className="kpi-3d text-[30px] text-foreground sm:text-[34px]" />}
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

export function FireButton({ className, asChild, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp {...p} className={cn("press inline-flex h-10 items-center justify-center gap-2 rounded-full border border-white/25 bg-fire px-5 text-sm font-semibold text-white transition-[transform,filter,opacity,box-shadow] duration-150 hover:brightness-110 disabled:opacity-50 disabled:shadow-none", className)}>
      {children}
    </Comp>
  );
}

export function GhostButton({ className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const dark = useOnDark();
  return (
    <button {...p} className={cn("press inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition-colors disabled:opacity-50",
      dark ? "border border-white/15 bg-white/10 text-white backdrop-blur-md hover:bg-white/20" : "glass-pill text-foreground hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-pill-hover)]", className)}>
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const dark = useOnDark();
  const id = useId();
  const ok = useMotionOk();
  return (
    <LayoutGroup id={id}>
      <div className={cn("inline-flex flex-wrap rounded-full p-1", dark ? "border border-white/15 bg-white/10 backdrop-blur-md" : "glass-well")} role="group">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <button key={String(o.value)} onClick={() => onChange(o.value)} aria-pressed={on}
              className={cn("press relative isolate rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors", on ? "text-white" : dark ? "text-white/80 hover:text-white" : "text-muted-foreground hover:text-foreground")}>
              {on && <motion.span layoutId="seg" aria-hidden className="absolute inset-0 -z-10 rounded-full bg-fire" transition={ok ? PILL_SPRING : { duration: 0 }} />}
              {o.label}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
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
              <Search className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search…" className="glass-well h-10 w-full rounded-full pl-9 pr-3 text-sm outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground focus:border-[var(--glass-border-strong)] focus:shadow-[0_0_0_4px_rgb(16_185_129/0.14)]" />
            </div>
          )}
          {toolbar}
        </div>
      )}
      <div className="glass-well max-w-full overflow-x-auto rounded-2xl">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-glass-border bg-surface/80 text-left font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
              {columns.map((c) => (
                <th key={c.key} className={cn("px-4 py-3 font-medium", c.align === "right" && "text-right")}>
                  <button className="inline-flex items-center gap-1 transition-colors hover:text-foreground" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: -1 }))}>
                    {c.label}
                    {sort?.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3 text-ember" /> : <ArrowDown className="h-3 w-3 text-ember" />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((r, i) => (
              <tr key={i} className="border-b border-border/60 last:border-0 transition-colors hover:bg-accent/70">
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

/** True when the backend is reachable but has no /store endpoints (started before they were added). */
export const isOutdatedBackend = (e: unknown) => e instanceof ApiError && e.status === 404 && /\/store\//.test(e.message);

/** Error card for the store pages. A 404 from /store/* means the backend is running old code: say so plainly. */
export function StoreError({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  if (!isOutdatedBackend(error)) return <Glass className={className}><ErrorState error={error} {...(onRetry ? { onRetry } : {})} /></Glass>;
  return (
    <Glass className={cn("flex flex-col items-center gap-3 px-6 py-10 text-center", className)}>
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-warn-soft text-warn-ink"><RefreshCw className="h-5 w-5" aria-hidden /></span>
      <h2 className="text-[17px] font-semibold">Your backend is out of date</h2>
      <p className="max-w-lg text-[13.5px] leading-relaxed text-muted-foreground">
        The API answered, but it does not have the orders, products and regions endpoints yet. Redeploy the backend
        (on Railway: open the service and choose Redeploy), or restart it if it runs on your computer.
      </p>
      {onRetry && <GhostButton onClick={onRetry} className="mt-1"><RefreshCw className="h-4 w-4" />Try again</GhostButton>}
    </Glass>
  );
}
