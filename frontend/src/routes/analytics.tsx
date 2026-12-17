import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Activity, CalendarRange, Download, Hash, Wallet } from "lucide-react";
import { Kpi, Panel, PageHeader, Loading, ErrorState, Empty, GhostButton, Segmented, DataTable } from "@/components/foresales/ui";
import { TrendChart, WeekdayChart } from "@/components/foresales/charts";
import { useCategories, useDatasetKey, useSummary, useTrends } from "@/hooks/use-foresales";
import { aggregate, downloadCsv, fmtCompact2 as compact2, fmtDate, fmtMoney, fmtNum, movingAverage, weekdayPattern } from "@/lib/format";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Sales Analytics — ForeSales" },
      { name: "description", content: "Explore historical sales trends with aggregation and date filters." },
      { property: "og:title", content: "ForeSales Sales Analytics" },
      { property: "og:description", content: "Daily, weekly and monthly sales trends and category ranking." },
    ],
  }),
  component: Analytics,
});

function Analytics() {
  const trends = useTrends();
  const cats = useCategories();
  const summary = useSummary();
  const dataset = useDatasetKey();
  const [agg, setAgg] = useState<"daily" | "weekly" | "monthly">("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [ma, setMa] = useState(false);

  const filtered = useMemo(() => (trends.data?.points ?? []).filter((p) => (!from || p.label >= from) && (!to || p.label <= to)), [trends.data, from, to]);
  const series = useMemo(() => aggregate(filtered, agg), [filtered, agg]);
  const maSeries = useMemo(() => (ma && agg === "daily" ? movingAverage(series.map((p) => p.value), 7) : undefined), [ma, agg, series]);
  const weekday = useMemo(() => weekdayPattern(filtered), [filtered]);
  const total = filtered.reduce((s, p) => s + p.value, 0);
  const catTotal = (cats.data?.points ?? []).reduce((s, p) => s + p.value, 0);
  const inputCls = "h-9 rounded-lg border border-input bg-muted px-3 text-sm outline-none focus:border-primary/50 ";

  return (
    <div className="space-y-5">
      <PageHeader title="Sales Analytics" subtitle="Historical sales aggregated from raw transaction records."
        led={{ text: filtered.length ? compact2(total, dataset !== "favorita") : null, loading: trends.isLoading, label: `Sales in range · ${filtered.length} days` }}>
        <GhostButton disabled={!series.length} onClick={() => downloadCsv(`sales-${agg}.csv`, series.map((p) => ({ period: p.label, sales: p.value })))}><Download className="h-3.5 w-3.5" /> Export CSV</GhostButton>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Sales in range" icon={Wallet} loading={trends.isLoading} value={fmtMoney(total, true)} hint="Sum of filtered daily totals" />
        <Kpi label="Days in range" icon={CalendarRange} loading={trends.isLoading} value={fmtNum(filtered.length)} hint="Aggregated daily points" />
        <Kpi label="Avg per day" icon={Activity} loading={trends.isLoading} value={fmtMoney(filtered.length ? total / filtered.length : null, true)} hint="Mean over filtered days" />
        <Kpi label="Raw records" icon={Hash} loading={summary.isLoading} value={fmtNum(summary.data?.records ?? null)} hint="Transaction rows (whole dataset)" />
      </div>

      <Panel title="Sales Trend" subtitle={`${agg.charAt(0).toUpperCase() + agg.slice(1)} aggregation`}
        action={<div className="flex flex-wrap items-center gap-2">
          <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={ma} onChange={(e) => setMa(e.target.checked)} disabled={agg !== "daily"} className="accent-[var(--ember)]" /> 7-day average</label>
          <Segmented value={agg} onChange={setAgg} options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }]} />
        </div>}>
        {trends.isLoading ? <Loading /> : trends.isError ? <ErrorState error={trends.error} onRetry={() => trends.refetch()} /> : series.length ? <TrendChart data={series} height={320} ma={maSeries} brush /> : <Empty label="No sales in this date range" />}
      </Panel>

      <Panel title="Weekday pattern" subtitle="Average sales by day of the week, over the selected range">
        {trends.isLoading ? <Loading /> : weekday.every((w) => w.days === 0) ? <Empty /> : <WeekdayChart data={weekday} />}
      </Panel>

      <Panel title="Category Ranking" subtitle="Category totals across the full dataset (the API does not expose per-date category data)">
        {cats.isLoading ? <Loading /> : cats.isError ? <ErrorState error={cats.error} onRetry={() => cats.refetch()} /> : (
          <DataTable rows={(cats.data?.points ?? []).map((c, i) => ({ rank: i + 1, category: c.label, revenue: c.value, share: catTotal ? (c.value / catTotal) * 100 : 0 }))}
            toolbar={<GhostButton onClick={() => downloadCsv("categories.csv", (cats.data?.points ?? []).map((c) => ({ category: c.label, revenue: c.value })))}><Download className="h-3.5 w-3.5" /> CSV</GhostButton>}
            columns={[
              { key: "rank", label: "#" },
              { key: "category", label: "Category" },
              { key: "revenue", label: "Revenue", align: "right", render: (r) => fmtMoney(r.revenue) },
              { key: "share", label: "Share", align: "right", render: (r) => `${r.share.toFixed(1)}%` },
            ]} />
        )}
      </Panel>
      {filtered.length > 0 && <p className="text-[11px] text-muted-foreground">Showing {fmtDate(filtered[0]?.label)} – {fmtDate(filtered.at(-1)!.label)}</p>}
    </div>
  );
}
