import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, ChevronDown, Info, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum } from "@/lib/format";
import { Glass, Panel, Loading, ErrorState, Empty, FireButton, PageHeader } from "./ui";
import { useMotionOk } from "./motion";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDataset } from "@/hooks/use-workspace";
import { setActiveDataset, type ChartSpec, type FilterOptions, type Filters, type Kpi } from "@/services/workspace";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--glass-border)",
    borderRadius: 14,
    fontSize: 12,
    color: "var(--foreground)",
    boxShadow: "var(--shadow-card)",
  },
  labelStyle: { color: "var(--muted-foreground)", marginBottom: 4, fontFamily: "var(--font-mono)", fontSize: 11 },
  cursor: { fill: "var(--accent)" },
};
const trunc = (s: string) => (String(s).length > 14 ? `${String(s).slice(0, 13)}…` : String(s));

/** Shown when no dataset is selected (or the selected one has expired). */
export function DatasetGuard({ children }: { children: (id: string) => ReactNode }) {
  const { id, data, isLoading, isError, error } = useDataset();
  if (!id) return <NoDataset />;
  if (isLoading) return <><PageHeader title="Your data" subtitle="Opening your dataset…" /><Glass className="p-6"><Loading label="Opening dataset…" /></Glass></>;
  if (isError || !data) {
    const gone = (error as { status?: number } | null)?.status === 404;
    return gone ? <NoDataset expired onClear={() => setActiveDataset(null)} /> : <><PageHeader title="Your data" /><Glass className="p-6"><ErrorState error={error} /></Glass></>;
  }
  return <>{children(id)}</>;
}

const EMPTY_COPY: Record<string, { title: string; hint: string }> = {
  "/dashboard": { title: "Sales dashboard", hint: "Upload a CSV or Excel file to unlock live KPIs, trend graphs, pie charts and one-click PDF/Excel reports." },
  "/orders": { title: "Orders", hint: "Upload your sales file to search orders, filter by category or region, and inspect order line items." },
  "/products": { title: "Breakdown", hint: "Upload your file to view top products, regional share pie charts, unusual sales days and customer groups." },
  "/regions": { title: "Breakdown", hint: "Upload your file to view top products, regional share pie charts, unusual sales days and customer groups." },
  "/predict": { title: "Sales forecast", hint: "Upload dated sales history to train and test demand forecasts for the next 7 to 30 days." },
  "/analyst": { title: "AI analyst & insights", hint: "Upload your file to ask plain-English questions and read verified business insights." },
  "/insights": { title: "AI analyst & insights", hint: "Upload your file to ask plain-English questions and read verified business insights." },
};

function NoDataset({ expired, onClear }: { expired?: boolean; onClear?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const copy = EMPTY_COPY[path] ?? { title: "Your data", hint: "Upload a CSV or Excel file to unlock analytics on your own data." };
  return (
    <>
    <PageHeader eyebrow="Your data" title={expired ? "Dataset expired" : copy.title} subtitle="These pages work on a CSV or Excel file you upload. Your file stays private to this browser session." />
    <Glass className="liquid-hero card-lift mx-auto max-w-lg p-8 text-center animate-rise">
      <div className="icon-3d mx-auto grid h-12 w-12 place-items-center rounded-full bg-fire"><Upload className="h-5 w-5 text-white" /></div>
      <h2 className="mt-4 text-lg font-semibold">{expired ? "That dataset is no longer available" : "No dataset open yet"}</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">{expired ? "Uploaded data is kept for a limited time. Upload it again to continue." : copy.hint}</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <FireButton asChild><Link to="/" onClick={onClear}>Go to upload</Link></FireButton>
        <Link to="/demo" className="press glass-pill inline-flex h-10 items-center justify-center rounded-full px-4 text-[13.5px] font-medium text-foreground hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-pill-hover)]">Try demo data</Link>
      </div>
    </Glass>
    </>
  );
}

/** Animated number. Jumps straight to the value for reduced-motion users or when Motion toggle is off. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const motionOk = useMotionOk();
  const [shown, setShown] = useState(motionOk ? 0 : value);
  const raf = useRef(0);
  useEffect(() => {
    if (!motionOk) { setShown(value); return; }
    const from = shown, start = performance.now(), dur = 750;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      setShown(from + (value - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, motionOk]);
  return <>{format(shown)}</>;
}

const fmtKpi = (k: Kpi) => (n: number) => (k.format === "percent" ? `${n.toFixed(1)}%` : k.format === "number" ? fmtNum(Math.round(n)) : fmtNum(n, Math.abs(n) >= 1e6));

/** KPI tile: counts up, tilts toward the pointer via CursorProximityEffect, explains itself when unavailable. */
export function KpiTile({ kpi }: { kpi: Kpi }) {
  return (
    <Glass className={cn("card-lift group relative flex h-full flex-col justify-between p-5", kpi.available ? "hover:border-primary/35" : "opacity-70")}>
      <div className="flex items-center justify-between gap-2">
        <span className="mono-eyebrow text-muted-foreground">{kpi.label}</span>
        <span className={cn("h-2 w-2 shrink-0 rounded-full", kpi.available ? "bg-ember shadow-[0_0_8px_var(--ember)]" : "bg-muted-foreground/40")} aria-hidden />
      </div>
      {kpi.available && kpi.value != null ? (
        <div className="kpi-3d num mt-4 font-display text-[28px] font-semibold tracking-[-0.03em] text-foreground md:text-[32px]"><CountUp value={kpi.value} format={fmtKpi(kpi)} /></div>
      ) : (
        <div className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{kpi.reason ?? "Not available"}</div>
      )}
      {kpi.hint && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{kpi.hint}</p>}
    </Glass>
  );
}

const HORIZONTAL = new Set(["top_products", "categories", "regions"]);

/** Draws any backend ChartSpec; shows the reason when a chart can't be built. */
export function SpecChart({ spec, height = 260 }: { spec: ChartSpec; height?: number }) {
  const motionOk = useMotionOk();
  if (!spec.available) {
    return <Panel title={spec.title}><div className="flex min-h-28 items-center justify-center gap-2 px-4 text-center text-xs text-muted-foreground"><Info className="h-3.5 w-3.5 shrink-0" />{spec.reason}</div></Panel>;
  }
  const d = spec.data as { label: string; value: number; revenue?: number; profit?: number }[];
  const horizontal = HORIZONTAL.has(spec.key);
  return (
    <Panel title={spec.title} subtitle={spec.granularity ? { D: "Daily", W: "Weekly", MS: "Monthly" }[spec.granularity] : undefined} className="card-lift animate-rise">
      <ResponsiveContainer width="100%" height={horizontal ? Math.max(200, d.length * 30) : height}>
        {spec.type === "line" ? (
          <AreaChart data={d} margin={{ left: -10, right: 8, top: 8 }}>
            <defs>
              <linearGradient id={`f-${spec.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--orange-vivid)" stopOpacity={0.36} /><stop offset="100%" stopColor="var(--orange-vivid)" stopOpacity={0} /></linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" {...axis} minTickGap={28} />
            <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
            <Tooltip {...tip} formatter={(v: number) => [fmtNum(v), "Value"]} />
            <Area type="monotone" dataKey="value" stroke="var(--orange-vivid)" strokeWidth={2.2} fill={`url(#f-${spec.key})`} isAnimationActive={motionOk} animationDuration={850} />
          </AreaChart>
        ) : spec.type === "multi" ? (
          <LineChart data={d} margin={{ left: -10, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" {...axis} />
            <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
            <Tooltip {...tip} cursor={{ stroke: "var(--glass-border)" }} formatter={(v: number, n) => [fmtNum(v), n]} />
            <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted-foreground)" }} />
            <Line type="monotone" dataKey="revenue" stroke="var(--chart-1)" strokeWidth={2.2} dot={false} isAnimationActive={motionOk} animationDuration={850} />
            <Line type="monotone" dataKey="profit" stroke="var(--chart-2)" strokeWidth={2.2} dot={false} isAnimationActive={motionOk} animationDuration={850} />
          </LineChart>
        ) : horizontal ? (
          <BarChart data={d} layout="vertical" margin={{ left: 0, right: 16 }}>
            <XAxis type="number" {...axis} tickFormatter={(v) => fmtNum(v, true)} />
            <YAxis type="category" dataKey="label" {...axis} width={104} tickFormatter={trunc} tick={{ fill: "var(--foreground)", fontSize: 11 }} />
            <Tooltip {...tip} formatter={(v: number) => [fmtNum(v), "Revenue"]} />
            <Bar dataKey="value" fill="var(--chart-1)" radius={[0, 6, 6, 0]} barSize={14} isAnimationActive={motionOk} animationDuration={850} />
          </BarChart>
        ) : (
          <BarChart data={d} margin={{ left: -10, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" {...axis} tickFormatter={trunc} minTickGap={16} />
            <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
            <Tooltip {...tip} formatter={(v: number) => [fmtNum(v), "Value"]} />
            <Bar dataKey="value" fill="var(--chart-1)" radius={[6, 6, 0, 0]} isAnimationActive={motionOk} animationDuration={850} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </Panel>
  );
}

/** Searchable multi-select used by the dashboard filters. */
export function MultiFilter({ label, values, total, selected, onChange }: { label: string; values: string[]; total: number; selected: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState("");
  const shown = values.filter((v) => v.toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <Popover>
      <PopoverTrigger className="press glass-pill inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-pill-hover)]">
        {label}{selected.length > 0 && <span className="rounded-full bg-fire px-1.5 py-px font-mono text-[10.5px] font-semibold text-white">{selected.length}</span>}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="glass-popover w-64 rounded-2xl p-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}…`} className="glass-well mb-2 h-8 w-full rounded-lg px-2.5 text-sm outline-none focus:border-[var(--glass-border-strong)]" />
        <div className="max-h-56 overflow-y-auto">
          {shown.map((v) => (
            <button key={v} onClick={() => toggle(v)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent">
              <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded border", selected.includes(v) ? "border-orange bg-orange" : "border-input")}>{selected.includes(v) && <Check className="h-3 w-3 text-white" />}</span>
              <span className="truncate">{v}</span>
            </button>
          ))}
          {!shown.length && <div className="px-2 py-3 text-xs text-muted-foreground">No matches</div>}
        </div>
        <div className="mt-1 flex items-center justify-between border-t border-border px-1 pt-2 text-[11px] text-muted-foreground">
          <span>{total > values.length ? `Showing top ${values.length} of ${total}` : `${total} values`}</span>
          {selected.length > 0 && <button className="text-ember hover:underline" onClick={() => onChange([])}>Clear</button>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function FilterBar({ options, filters, onChange }: { options: FilterOptions | undefined; filters: Filters; onChange: (f: Filters) => void }) {
  if (!options) return null;
  const date = options["date"];
  const active = !!(filters.date_from || filters.date_to || filters.product?.length || filters.category?.length || filters.region?.length || filters.country?.length);
  const dateInput = "glass-pill h-9 rounded-full px-3 text-[13px] outline-none focus:border-[var(--glass-border-strong)]";
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {date?.min && (
        <>
          <input aria-label="From date" type="date" min={date.min} max={date.max} value={filters.date_from ?? ""} onChange={(e) => onChange({ ...filters, date_from: e.target.value })} className={dateInput} />
          <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">to</span>
          <input aria-label="To date" type="date" min={date.min} max={date.max} value={filters.date_to ?? ""} onChange={(e) => onChange({ ...filters, date_to: e.target.value })} className={dateInput} />
        </>
      )}
      {(["category", "product", "region", "country"] as const).map((k) => options[k]?.values && (
        <MultiFilter key={k} label={k[0]!.toUpperCase() + k.slice(1)} values={options[k]!.values!} total={options[k]!.total ?? options[k]!.values!.length} selected={filters[k] ?? []} onChange={(v) => onChange({ ...filters, [k]: v })} />
      ))}
      {active && <button onClick={() => onChange({})} className="ml-1 text-xs font-medium text-ember hover:underline">Reset filters</button>}
    </div>
  );
}

export function Badge({ tone = "muted", children }: { tone?: "muted" | "ok" | "warn" | "bad" | "fire"; children: ReactNode }) {
  const c = {
    muted: "border border-glass-border bg-surface text-muted-foreground",
    ok: "border border-ok-ink/20 bg-ok-soft text-ok-ink",
    warn: "border border-warn-ink/20 bg-warn-soft text-warn-ink",
    bad: "border border-danger-ink/20 bg-danger-soft text-danger-ink",
    fire: "bg-fire text-white",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium", c)}>{children}</span>;
}

export const bytes = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export { Empty };
