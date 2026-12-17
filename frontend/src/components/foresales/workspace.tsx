import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, ChevronDown, Info, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum } from "@/lib/format";
import { Glass, Panel, Loading, ErrorState, Empty, FireButton, PageHeader } from "./ui";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDataset } from "@/hooks/use-workspace";
import { setActiveDataset, type ChartSpec, type FilterOptions, type Filters, type Kpi } from "@/services/workspace";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--glass-border)", borderRadius: 12, fontSize: 12, color: "var(--foreground)" },
  labelStyle: { color: "var(--muted-foreground)", marginBottom: 4 }, cursor: { fill: "var(--accent)" },
};
const trunc = (s: string) => (String(s).length > 14 ? `${String(s).slice(0, 13)}…` : String(s));
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

function NoDataset({ expired, onClear }: { expired?: boolean; onClear?: () => void }) {
  return (
    <>
    <PageHeader eyebrow="Your data" title={expired ? "Dataset expired" : "No dataset open"} subtitle="These pages work on a CSV or Excel file you upload. Your file stays private to this browser session." />
    <Glass className="mx-auto max-w-lg p-8 text-center animate-rise">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-fire"><Upload className="h-5 w-5 text-white" /></div>
      <h2 className="mt-4 text-lg font-semibold">{expired ? "That dataset is no longer available" : "No dataset selected"}</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">{expired ? "Uploaded data is kept for a limited time. Upload it again to continue." : "Upload a CSV or Excel file (or try the demo) to see your analytics."}</p>
      <Link to="/upload" onClick={onClear}><FireButton className="mt-5">Go to upload</FireButton></Link>
    </Glass>
    </>
  );
}

/** Animated number. Jumps straight to the value for reduced-motion users. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(reduceMotion() ? value : 0);
  const raf = useRef(0);
  useEffect(() => {
    if (reduceMotion()) { setShown(value); return; }
    const from = shown, start = performance.now(), dur = 700;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      setShown(from + (value - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <>{format(shown)}</>;
}

const fmtKpi = (k: Kpi) => (n: number) => (k.format === "percent" ? `${n.toFixed(1)}%` : k.format === "number" ? fmtNum(Math.round(n)) : fmtNum(n, Math.abs(n) >= 1e6));

/** KPI tile: counts up, tilts toward the pointer, explains itself when unavailable. */
export function KpiTile({ kpi }: { kpi: Kpi }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el || reduceMotion()) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(700px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg) translateZ(0)`;
  };
  const leave = () => { if (ref.current) ref.current.style.transform = ""; };
  return (
    <div style={{ perspective: 700 }}>
      <div ref={ref} onMouseMove={move} onMouseLeave={leave} className="tilt transition-transform duration-200 ease-out will-change-transform">
        <Glass className={cn("relative h-full overflow-hidden p-5", kpi.available ? "hover:border-primary/30" : "opacity-70")}>
          
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{kpi.label}</div>
          {kpi.available && kpi.value != null ? (
            <div className="num mt-3 text-2xl font-semibold md:text-[1.7rem]"><CountUp value={kpi.value} format={fmtKpi(kpi)} /></div>
          ) : (
            <div className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{kpi.reason ?? "Not available"}</div>
          )}
          {kpi.hint && <p className="mt-1.5 text-xs text-muted-foreground">{kpi.hint}</p>}
        </Glass>
      </div>
    </div>
  );
}

const HORIZONTAL = new Set(["top_products", "categories", "regions"]);

/** Draws any backend ChartSpec; shows the reason when a chart can't be built. */
export function SpecChart({ spec, height = 260 }: { spec: ChartSpec; height?: number }) {
  if (!spec.available) {
    return <Panel title={spec.title}><div className="flex min-h-28 items-center justify-center gap-2 px-4 text-center text-xs text-muted-foreground"><Info className="h-3.5 w-3.5 shrink-0" />{spec.reason}</div></Panel>;
  }
  const d = spec.data as { label: string; value: number; revenue?: number; profit?: number }[];
  const horizontal = HORIZONTAL.has(spec.key);
  return (
    <Panel title={spec.title} subtitle={spec.granularity ? { D: "Daily", W: "Weekly", MS: "Monthly" }[spec.granularity] : undefined} className="animate-rise">
      <ResponsiveContainer width="100%" height={horizontal ? Math.max(200, d.length * 30) : height}>
        {spec.type === "line" ? (
          <AreaChart data={d} margin={{ left: -10, right: 8, top: 8 }}>
            <defs>
              <linearGradient id={`f-${spec.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--ember)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" {...axis} minTickGap={28} />
            <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
            <Tooltip {...tip} formatter={(v: number) => [fmtNum(v), "Value"]} />
            <Area type="monotone" dataKey="value" stroke="var(--ember)" strokeWidth={2} fill={`url(#f-${spec.key})`} animationDuration={900} />
          </AreaChart>
        ) : spec.type === "multi" ? (
          <LineChart data={d} margin={{ left: -10, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" {...axis} />
            <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
            <Tooltip {...tip} cursor={{ stroke: "var(--glass-border)" }} formatter={(v: number, n) => [fmtNum(v), n]} />
            <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted-foreground)" }} />
            <Line type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={2} dot={false} animationDuration={900} />
            <Line type="monotone" dataKey="profit" stroke="var(--success)" strokeWidth={2} dot={false} animationDuration={900} />
          </LineChart>
        ) : horizontal ? (
          <BarChart data={d} layout="vertical" margin={{ left: 0, right: 16 }}>
            <XAxis type="number" {...axis} tickFormatter={(v) => fmtNum(v, true)} />
            <YAxis type="category" dataKey="label" {...axis} width={100} tickFormatter={trunc} tick={{ fill: "var(--foreground)", fontSize: 11 }} />
            <Tooltip {...tip} formatter={(v: number) => [fmtNum(v), "Revenue"]} />
            <Bar dataKey="value" fill="var(--primary)" radius={[0, 6, 6, 0]} barSize={14} animationDuration={900} />
          </BarChart>
        ) : (
          <BarChart data={d} margin={{ left: -10, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" {...axis} tickFormatter={trunc} minTickGap={16} />
            <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
            <Tooltip {...tip} formatter={(v: number) => [fmtNum(v), "Value"]} />
            <Bar dataKey="value" fill="var(--ember)" radius={[6, 6, 0, 0]} animationDuration={900} />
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
      <PopoverTrigger className="inline-flex h-9 items-center gap-2 rounded-lg border border-input bg-muted px-3 text-sm hover:border-primary/40">
        {label}{selected.length > 0 && <span className="rounded bg-fire px-1.5 text-[10px] font-semibold text-primary-foreground">{selected.length}</span>}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}…`} className="mb-2 h-8 w-full rounded-md border border-input bg-muted px-2 text-sm outline-none focus:border-primary/50" />
        <div className="max-h-56 overflow-y-auto">
          {shown.map((v) => (
            <button key={v} onClick={() => toggle(v)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent">
              <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded border", selected.includes(v) ? "border-primary bg-primary" : "border-input")}>{selected.includes(v) && <Check className="h-3 w-3 text-primary-foreground" />}</span>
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
  const dateInput = "h-9 rounded-lg border border-input bg-muted px-2.5 text-sm outline-none focus:border-primary/50";
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {date?.min && (
        <>
          <input aria-label="From date" type="date" min={date.min} max={date.max} value={filters.date_from ?? ""} onChange={(e) => onChange({ ...filters, date_from: e.target.value })} className={dateInput} />
          <span className="text-xs text-muted-foreground">to</span>
          <input aria-label="To date" type="date" min={date.min} max={date.max} value={filters.date_to ?? ""} onChange={(e) => onChange({ ...filters, date_to: e.target.value })} className={dateInput} />
        </>
      )}
      {(["category", "product", "region", "country"] as const).map((k) => options[k]?.values && (
        <MultiFilter key={k} label={k[0]!.toUpperCase() + k.slice(1)} values={options[k]!.values!} total={options[k]!.total ?? options[k]!.values!.length} selected={filters[k] ?? []} onChange={(v) => onChange({ ...filters, [k]: v })} />
      ))}
      {active && <button onClick={() => onChange({})} className="text-xs text-ember hover:underline">Reset filters</button>}
    </div>
  );
}

export function Badge({ tone = "muted", children }: { tone?: "muted" | "ok" | "warn" | "bad" | "fire"; children: ReactNode }) {
  const c = { muted: "bg-muted text-muted-foreground", ok: "bg-ok-soft text-ok-ink", warn: "bg-warn-soft text-warn-ink", bad: "bg-danger-soft text-danger-ink", fire: "bg-fire text-white" }[tone];
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium", c)}>{children}</span>;
}

export const bytes = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export { Empty };
