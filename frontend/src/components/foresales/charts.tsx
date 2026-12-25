import { Area, AreaChart, Bar, BarChart, Brush, ComposedChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { fmtNum, shortDate } from "@/lib/format";
import type { Point } from "@/services/api";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--glass-border)", borderRadius: 12, fontSize: 12, color: "var(--foreground)" },
  labelStyle: { color: "var(--muted-foreground)", marginBottom: 4 },
  cursor: { stroke: "var(--glass-border)" },
};
export const PALETTE = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "oklch(0.75 0.12 30)", "oklch(0.6 0.1 60)"];

export function TrendChart({ data, height = 280, name = "Sales", ma, brush }: { data: Point[]; height?: number; name?: string; ma?: (number | null)[] | undefined; brush?: boolean | undefined }) {
  const rows = data.map((d, i) => ({ ...d, ma: ma?.[i] ?? undefined }));
  return (
    <ResponsiveContainer width="100%" height={height + (brush ? 36 : 0)}>
      <ComposedChart data={rows} margin={{ left: -10, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="fireFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--ember)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="fireStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--ember)" />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" {...axis} tickFormatter={shortDate} minTickGap={28} />
        <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
        <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [fmtNum(v), n]} />
        <Area type="monotone" dataKey="value" name={name} stroke="url(#fireStroke)" strokeWidth={2} fill="url(#fireFill)" />
        {ma && <Line type="monotone" dataKey="ma" name="7-day average" stroke="var(--foreground)" strokeWidth={1.5} dot={false} connectNulls={false} />}
        {brush && <Brush dataKey="label" height={24} stroke="var(--ember)" fill="var(--muted)" tickFormatter={shortDate} travellerWidth={8} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function WeekdayChart({ data }: { data: { day: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="day" {...axis} />
        <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
        <Tooltip {...tooltipStyle} cursor={{ fill: "var(--accent)" }} formatter={(v: number) => [fmtNum(v), "Average"]} />
        <Bar dataKey="value" fill="var(--ember)" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** 2D version of the Sales Terrain: stacked weekly bars, one colour per category. */
export function WeeklyStack({ weeks, categories }: { weeks: string[]; categories: { category: string; sales: number[] }[] }) {
  const rows = weeks.map((w, i) => ({ week: w, ...Object.fromEntries(categories.map((c) => [c.category, c.sales[i] ?? 0])) }));
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={rows} margin={{ left: -10, right: 8, top: 8 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="week" {...axis} tickFormatter={shortDate} minTickGap={20} />
        <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
        <Tooltip {...tooltipStyle} cursor={{ fill: "var(--accent)" }} labelFormatter={(l) => `Week of ${shortDate(String(l))}`} formatter={(v: number, n) => [fmtNum(v), n]} />
        <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted-foreground)" }} />
        {categories.map((c, i) => <Bar key={c.category} dataKey={c.category} stackId="a" fill={PALETTE[i % PALETTE.length]!} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export type ForecastRow = { label: string; actual?: number | undefined; predicted?: number | undefined; band?: [number, number] | undefined };

/** Actual = warm solid line. Predicted = blue dashed line, with an optional 80% band. Never styled alike. */
export function ForecastChart({ data, height = 300 }: { data: ForecastRow[]; height?: number }) {
  const hasBand = data.some((d) => d.band);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" {...axis} tickFormatter={shortDate} minTickGap={24} />
        <YAxis {...axis} tickFormatter={(v) => fmtNum(v, true)} width={56} />
        <Tooltip {...tooltipStyle} formatter={(v: number | [number, number], n) => [Array.isArray(v) ? `${fmtNum(v[0])} – ${fmtNum(v[1])}` : fmtNum(v), n]} />
        <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted-foreground)" }} />
        {hasBand && <Area type="monotone" dataKey="band" name="80% range (predicted)" stroke="none" fill="var(--predict)" fillOpacity={0.15} connectNulls />}
        <Line type="monotone" dataKey="actual" name="Actual" stroke="var(--ember)" strokeWidth={2} dot={false} connectNulls />
        <Line type="monotone" dataKey="predicted" name="Predicted" stroke="var(--predict)" strokeWidth={2.5} dot={{ r: 2.5, fill: "var(--predict)" }} strokeDasharray="6 4" connectNulls />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function CategoryBars({ data, height }: { data: Point[]; height?: number }) {
  const h = height ?? Math.max(180, data.length * 34);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 16 }}>
        <defs>
          <linearGradient id="barFire" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--ember)" />
          </linearGradient>
        </defs>
        <XAxis type="number" {...axis} tickFormatter={(v) => fmtNum(v, true)} />
        <YAxis type="category" dataKey="label" {...axis} width={110} tick={{ fill: "var(--foreground)", fontSize: 12 }} />
        <Tooltip {...tooltipStyle} cursor={{ fill: "var(--accent)" }} formatter={(v: number) => [fmtNum(v), "Revenue"]} />
        <Bar dataKey="value" fill="url(#barFire)" radius={[0, 6, 6, 0]} barSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, height = 240 }: { data: Point[]; height?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none">
            {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
          </Pie>
          <Tooltip {...tooltipStyle} formatter={(v: number, n) => [`${fmtNum(v)} (${((v / total) * 100).toFixed(1)}%)`, n]} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div><div className="num text-lg font-semibold">{fmtNum(total, true)}</div><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total</div></div>
      </div>
    </div>
  );
}

/** Plain-English Pie/Donut chart paired with a readable colored legend (label, amount, %). */
export function PieWithLegend({ data, height = 220 }: { data: Point[]; height?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[190px_1fr]">
      <Donut data={data} height={height} />
      <ul className="space-y-2 text-xs">
        {data.map((d, i) => {
          const pct = (d.value / total) * 100;
          return (
            <li key={d.label} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-accent/50">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: PALETTE[i % PALETTE.length] }} aria-hidden />
                <span className="truncate font-medium text-foreground" title={d.label}>{d.label}</span>
              </div>
              <span className="num shrink-0 font-mono text-muted-foreground">
                {fmtNum(d.value, true)} <span className="text-foreground/90">({pct.toFixed(1)}%)</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
