import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, Bot, Boxes, CalendarDays, Database, FileDown, RefreshCw, Sparkles, TrendingUp, Trophy, Wallet } from "lucide-react";
import { Kpi, Panel, PageHeader, Loading, ErrorState, Empty, GhostButton, Segmented, DataTable, DataNotice, StatusDot } from "@/components/foresales/ui";
import { TrendChart, CategoryBars, Donut } from "@/components/foresales/charts";
import { useCategories, useHealth, useSummary, useTrends } from "@/hooks/use-foresales";
import { fmtDate, fmtMoney, fmtNum, downloadCsv } from "@/lib/format";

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
  const [range, setRange] = useState<"all" | "90" | "30">("all");

  const trend = useMemo(() => {
    const p = trends.data?.points ?? [];
    return range === "all" ? p : p.slice(-Number(range));
  }, [trends.data, range]);
  const s = summary.data;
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
        <Kpi label="Total Sales" icon={Wallet} loading={summary.isLoading} value={fmtMoney(s?.total ?? null, true)} hint="Sum of all eligible sales" />
        <Kpi label="Eligible Records" icon={Database} loading={summary.isLoading} value={fmtNum(s?.records ?? null)} hint="Raw rows used for analysis" />
        <Kpi label="Avg Daily Sales" icon={Activity} loading={summary.isLoading} value={fmtMoney(s?.average ?? null, true)} hint="Mean of aggregated daily totals" />
        <Kpi label="Best Sales Day" icon={Trophy} loading={summary.isLoading} value={fmtMoney(s?.bestDay?.value ?? null, true)} hint={s?.bestDay?.date ? fmtDate(s.bestDay.date) : "Peak historical day"} />
      </div>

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
