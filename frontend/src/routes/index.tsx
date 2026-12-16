import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowDownRight, ArrowUpRight, ShieldCheck, ShieldAlert, Bot, Boxes, CalendarDays, Database, FileDown, RefreshCw, Sparkles, TrendingUp, Trophy, Wallet } from "lucide-react";
import { Reveal } from "@/components/foresales/motion";
import { ThreeOrFallback } from "@/components/foresales/three/Gate";
import { Kpi, Panel, PageHeader, Loading, ErrorState, Empty, GhostButton, Segmented, DataTable, DataNotice, StatusDot } from "@/components/foresales/ui";
import { TrendChart, CategoryBars, Donut, WeeklyStack } from "@/components/foresales/charts";
import { useCategories, useCategoryWeekly, useHealth, useLeaderboard, useSummary, useTrends, useDatasetKey, useExcludedDates } from "@/hooks/use-foresales";
import { fmtDate, fmtMoney, fmtNum, downloadCsv, pctChange } from "@/lib/format";

const Terrain = lazy(() => import("@/components/foresales/three/Terrain"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Overview — ForeSales" },
      { name: "description", content: "Sales intelligence overview: KPIs, trends and category revenue." },
      { property: "og:title", content: "ForeSales — Sales Intelligence Overview" },
      { property: "og:description", content: "Understand performance. Anticipate demand. Make smarter decisions." },
    ],
  }),
  component: Overview,
});

const RANGES = [
  { value: "all", label: "All" },
  { value: "90", label: "90D" },
  { value: "30", label: "30D" },
] as const;

function Overview() {
  const qc = useQueryClient();
  const health = useHealth();
  const summary = useSummary();
  const trends = useTrends();
  const cats = useCategories();
  const weekly = useCategoryWeekly();
  const board = useLeaderboard();
  const dataset = useDatasetKey();
  const [range, setRange] = useState<"all" | "90" | "30">("all");

  const trend = useMemo(() => {
    const p = trends.data?.points ?? [];
    return range === "all" ? p : p.slice(-Number(range));
  }, [trends.data, range]);
  const s = summary.data;
  const excluded = useExcludedDates().data ?? [];
  const skip = new Set(excluded.map((e) => e.date));
  const all = (trends.data?.points ?? []).filter((p) => !skip.has(p.label));
  const last7 = all.slice(-7), prev7 = all.slice(-14, -7);
  const avg = (a: { value: number }[]) => (a.length ? a.reduce((t, p) => t + p.value, 0) / a.length : 0);
  const delta = last7.length === 7 && prev7.length === 7 ? pctChange(avg(last7), avg(prev7)) : null;
  const worst = all.length ? all.reduce((a, b) => (b.value < a.value ? b : a)) : null;
  const rows = board.data?.leaderboard ?? [];
  const chosen = rows.find((r) => r.chosen);
  const others = rows.filter((r) => !r.chosen);
  const errKey = chosen?.rmsle != null ? "rmsle" : "mae";
  const beats = chosen && others.length ? (chosen[errKey] ?? Infinity) <= Math.min(...others.map((r) => r[errKey] ?? Infinity)) : null;
  const refreshing = summary.isFetching || trends.isFetching || cats.isFetching;
  const datasetState = summary.isLoading ? "loading" : summary.isSuccess ? "ok" : "down";

  const exportReport = () => {
    if (!s) return;
    downloadCsv("foresales-summary.csv", s.raw.map(([k, v]) => ({ metric: k, value: v })));
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Sales Intelligence Overview" subtitle="Understand performance. Anticipate demand. Make smarter decisions.">
        <span className="inline-flex items-center gap-2 rounded-lg border border-glass-border bg-muted px-3 py-2 text-xs">
          <StatusDot state={datasetState} />
          {datasetState === "ok" ? "Dataset loaded" : datasetState === "loading" ? "Loading dataset" : "Dataset unavailable"}
        </span>
        <Segmented value={range} options={RANGES.map((r) => ({ ...r }))} onChange={setRange} />
        <GhostButton onClick={() => qc.invalidateQueries()} disabled={refreshing}>
          <RefreshCw className={refreshing ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} /> Refresh
        </GhostButton>
      </PageHeader>

      {health.isError && <DataNotice>Backend not reachable at the configured URL. Start your FastAPI server or update it in <Link to="/settings" className="underline">Settings</Link>.</DataNotice>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Reveal i={0}><Kpi label="Total Sales" icon={Wallet} loading={summary.isLoading} value={fmtMoney(s?.total ?? null, true)} numeric={s?.total} format={(n) => fmtMoney(n, true)} hint="Sum of all eligible sales" /></Reveal>
        <Reveal i={1}><Kpi label="Eligible Records" icon={Database} loading={summary.isLoading} value={fmtNum(s?.records ?? null)} numeric={s?.records} format={(n) => fmtNum(Math.round(n))} hint="Raw rows used for analysis" /></Reveal>
        <Reveal i={2}><Kpi label="Avg Daily Sales" icon={Activity} loading={summary.isLoading} value={fmtMoney(s?.average ?? null, true)} numeric={s?.average} format={(n) => fmtMoney(n, true)} delta={delta} deltaLabel={skip.size ? "last 7 full days vs the 7 before" : "last 7 days vs the 7 before"} hint="Mean of aggregated daily totals" /></Reveal>
        <Reveal i={3}><Kpi label="Best Sales Day" icon={Trophy} loading={summary.isLoading} value={fmtMoney(s?.bestDay?.value ?? null, true)} numeric={s?.bestDay?.value} format={(n) => fmtMoney(n, true)} hint={s?.bestDay?.date ? fmtDate(s.bestDay.date) : "Peak historical day"} /></Reveal>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="Model health" subtitle="Does the saved model beat simple baselines?">
          {board.isLoading ? <Loading className="min-h-16" /> : board.isError ? <p className="text-xs text-muted-foreground">Leaderboard unavailable: {(board.error as Error).message}</p> : beats == null ? <Empty label="No baselines to compare" className="min-h-16" /> : (
            <div className="flex items-start gap-3">
              {beats ? <ShieldCheck className="h-6 w-6 text-success" aria-hidden /> : <ShieldAlert className="h-6 w-6 text-warning" aria-hidden />}
              <div>
                <div className="font-display text-lg font-semibold">{beats ? "Beats every baseline" : "Does not beat the best baseline"}</div>
                <p className="mt-0.5 text-xs text-muted-foreground">{chosen?.label} vs {others.length} baselines on {errKey.toUpperCase()}. <Link to="/model" className="underline">Details</Link></p>
              </div>
            </div>
          )}
        </Panel>
        <Panel title="Best day"><div className="flex items-center gap-3"><ArrowUpRight className="h-5 w-5 text-success" aria-hidden /><div><div className="num text-xl font-semibold">{fmtMoney(s?.bestDay?.value ?? null)}</div><div className="text-xs text-muted-foreground">{fmtDate(s?.bestDay?.date)}</div></div></div></Panel>
        <Panel title="Weakest day" subtitle="Lowest day in the daily series (can be a partial first day)"><div className="flex items-center gap-3"><ArrowDownRight className="h-5 w-5 text-primary" aria-hidden /><div><div className="num text-xl font-semibold">{worst ? fmtMoney(worst.value) : "—"}</div><div className="text-xs text-muted-foreground">{fmtDate(worst?.label)}</div></div></div></Panel>
      </div>

      <Panel title="Sales Terrain" subtitle="Weekly sales by category (height = sales). Drag to orbit, hover a bar for the exact figure." className="print-hide">
        {dataset !== "amazon" ? <Empty label="Weekly category sales is only available for the Amazon dataset." />
          : weekly.isLoading ? <Loading className="min-h-72" />
          : weekly.isError ? <ErrorState error={weekly.error} onRetry={() => weekly.refetch()} />
          : !weekly.data?.categories.length ? <Empty label="No weekly category data. The backend needs GET /sales/category-weekly." />
          : (
            <ThreeOrFallback height={400}
              summary={`3D terrain of weekly sales for ${weekly.data.categories.length} categories over ${weekly.data.weeks.length} weeks. Top category: ${weekly.data.categories[0]?.category}.`}
              scene={<Terrain data={weekly.data} />}
              fallback={<WeeklyStack weeks={weekly.data.weeks} categories={weekly.data.categories} />} />
          )}
        {weekly.data && <p className="mt-2 text-[11px] text-muted-foreground">First and last weeks are partial (dimmed in 3D). Exact weekly values are in the tooltip and in the 2D chart.</p>}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Sales Trend" subtitle="Aggregated daily sales" className="xl:col-span-2"
          action={<span className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="h-2 w-2 rounded-full bg-fire" />Sales</span>}>
          {trends.isLoading ? <Loading /> : trends.isError ? <ErrorState error={trends.error} onRetry={() => trends.refetch()} /> : trend.length ? <TrendChart data={trend} /> : <Empty />}
        </Panel>
        <Panel title="Quick Actions" subtitle="Jump into a workflow">
          <div className="grid gap-2">
            {[
              { to: "/forecast", label: "Generate Forecast", icon: TrendingUp, d: "Random Forest estimates" },
              { to: "/assistant", label: "Ask AI Assistant", icon: Bot, d: "Google Gemini assistant" },
              { to: "/categories", label: "Explore Categories", icon: Boxes, d: "Revenue ranking" },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="group flex items-center gap-3 rounded-xl border border-glass-border bg-muted p-3 transition-all hover:border-primary/40 hover:shadow-glow">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-fire text-primary-foreground"><a.icon className="h-4 w-4" /></span>
                <span><span className="block text-sm font-medium">{a.label}</span><span className="text-xs text-muted-foreground">{a.d}</span></span>
              </Link>
            ))}
            <button onClick={exportReport} disabled={!s} className="flex items-center gap-3 rounded-xl border border-glass-border bg-muted p-3 text-left transition-all hover:border-primary/40 hover:shadow-glow disabled:opacity-50">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-fire text-primary-foreground"><FileDown className="h-4 w-4" /></span>
              <span><span className="block text-sm font-medium">Export Report</span><span className="text-xs text-muted-foreground">Summary as CSV</span></span>
            </button>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Category Revenue" subtitle="Ranked by total sales" className="xl:col-span-2">
          {cats.isLoading ? <Loading /> : cats.isError ? <ErrorState error={cats.error} onRetry={() => cats.refetch()} /> : cats.data?.points.length ? <CategoryBars data={cats.data.points.slice(0, 10)} /> : <Empty />}
        </Panel>
        <Panel title="Sales Distribution" subtitle="Share by category">
          {cats.isLoading ? <Loading /> : cats.data?.points.length ? (
            <>
              <Donut data={cats.data.points.slice(0, 6)} />
              <ul className="mt-3 space-y-1.5 text-xs">
                {cats.data.points.slice(0, 6).map((c, i) => (
                  <li key={c.label} className="flex items-center justify-between">
                    <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-sm" style={{ background: `var(--chart-${(i % 5) + 1})` }} />{c.label}</span>
                    <span className="num text-muted-foreground">{fmtNum(c.value, true)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : <Empty />}
        </Panel>
      </div>

      <Panel title="Recent Sales Summary" subtitle="Latest aggregated days in the dataset" action={<CalendarDays className="h-4 w-4 text-muted-foreground" />}>
        {trends.isLoading ? <Loading /> : trends.data?.points.length ? (
          <DataTable searchable={false} pageSize={7}
            rows={[...trends.data.points].reverse().slice(0, 14).map((p) => ({ date: p.label, sales: p.value }))}
            columns={[{ key: "date", label: "Date", render: (r) => fmtDate(r.date) }, { key: "sales", label: "Sales", align: "right", render: (r) => fmtMoney(r.sales) }]} />
        ) : trends.isError ? <ErrorState error={trends.error} /> : <Empty />}
      </Panel>

      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Sparkles className="h-3 w-3 text-ember" /> All figures come directly from your FastAPI backend. Historical dataset — not live 2026 data.</p>
    </div>
  );
}
