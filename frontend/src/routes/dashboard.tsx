import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Reveal } from "@/components/foresales/motion";
import { PageHeader, Panel, Loading, ErrorState, Glass, DataTable, StatusPill } from "@/components/foresales/ui";
import { Badge, DatasetGuard, FilterBar, KpiTile, SpecChart } from "@/components/foresales/workspace";
import { useCharts, useFilterOptions, useKpis, useProducts } from "@/hooks/use-workspace";
import type { Filters } from "@/services/workspace";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — ForeSales" }, { name: "description", content: "KPIs and interactive charts built from your uploaded sales data." }] }),
  component: () => <DatasetGuard>{(id) => <Dashboard id={id} />}</DatasetGuard>,
});

function Dashboard({ id }: { id: string }) {
  const [filters, setFilters] = useState<Filters>({});
  const opts = useFilterOptions(id);
  const kpis = useKpis(id, filters);
  const charts = useCharts(id, filters);
  const products = useProducts(id);
  const shown = charts.data?.charts.filter((c) => c.available) ?? [];
  const hidden = charts.data?.charts.filter((c) => !c.available) ?? [];

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="WORKSPACE · LIVE ANALYTICS"
        title="Sales dashboard"
        subtitle="Everything here is calculated from your file. Anything your data can't support is hidden, with the reason."
      >
        {kpis.data && <StatusPill tone="ok" dot>{kpis.data.rows.toLocaleString()} rows in view</StatusPill>}
      </PageHeader>
      <FilterBar options={opts.data} filters={filters} onChange={setFilters} />

      {kpis.isLoading ? <Loading /> : kpis.isError ? <Glass className="p-4"><ErrorState error={kpis.error} onRetry={() => kpis.refetch()} /></Glass> : (
        <>
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.data!.kpis.filter((k) => k.available).map((k, i) => (
              <Reveal key={k.key} i={i}>
                <KpiTile kpi={k} />
              </Reveal>
            ))}
          </div>
          {(() => {
            const hiddenKpis = kpis.data!.kpis.filter((k) => !k.available);
            return hiddenKpis.length > 0 && (
              <details className="group mt-3.5 rounded-2xl border border-glass-border bg-surface/55 px-4 py-2.5 text-xs text-muted-foreground">
                <summary className="cursor-pointer font-medium transition-colors hover:text-foreground">
                  {hiddenKpis.length} {hiddenKpis.length === 1 ? "metric" : "metrics"} hidden: your data doesn&apos;t include what {hiddenKpis.length === 1 ? "it needs" : "they need"}
                </summary>
                <div className="mt-3 grid gap-3 pb-1 sm:grid-cols-2 xl:grid-cols-4">
                  {hiddenKpis.map((k) => <KpiTile key={k.key} kpi={k} />)}
                </div>
              </details>
            );
          })()}
        </>
      )}

      <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        {charts.isLoading ? <Loading className="lg:col-span-2" /> : charts.isError ? <Glass className="p-4 lg:col-span-2"><ErrorState error={charts.error} onRetry={() => charts.refetch()} /></Glass>
          : shown.map((c, i) => (
            <Reveal key={c.key} i={i + 2} className={cn("min-w-0", i === 0 && "lg:col-span-2")}>
              <SpecChart spec={c} height={i === 0 ? 310 : 265} />
            </Reveal>
          ))}
      </div>

      {hidden.length > 0 && (
        <details className="mt-4 rounded-2xl border border-glass-border bg-surface/55 px-4 py-2.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium transition-colors hover:text-foreground">{hidden.length} {hidden.length === 1 ? "chart" : "charts"} unavailable for this dataset</summary>
          <ul className="mt-2 space-y-1 pb-1 pl-4">{hidden.map((c) => <li key={c.key} className="list-disc"><span className="text-foreground">{c.title}:</span> {c.reason}</li>)}</ul>
        </details>
      )}

      {products.data?.available && (
        <Panel title="Product performance" subtitle="ABC: A products make up the first 80% of revenue. Growth compares the second half of the period with the first." className="mt-5">
          <DataTable pageSize={8} rows={products.data.products as unknown as Record<string, unknown>[]} columns={[
            { key: "product", label: "Product", render: (r) => <span className="font-medium text-foreground">{String(r["product"] ?? "—")}</span> },
            { key: "revenue", label: "Revenue", align: "right", render: (r) => <span className="font-semibold text-foreground">{fmtNum(r["revenue"] as number)}</span> },
            { key: "share", label: "Share", align: "right", render: (r) => `${(r["share"] as number).toFixed(2)}%` },
            { key: "abc", label: "ABC", render: (r) => <Badge tone={r["abc"] === "A" ? "ok" : r["abc"] === "B" ? "warn" : "muted"}>Tier {String(r["abc"])}</Badge> },
            {
              key: "growth_pct",
              label: "Growth",
              align: "right",
              render: (r) => {
                const g = r["growth_pct"] as number | null | undefined;
                if (g == null) return "—";
                return (
                  <span className={cn("font-mono text-xs font-medium", g >= 0 ? "text-ember" : "text-destructive")}>
                    {g >= 0 ? "+" : ""}{g.toFixed(1)}%
                  </span>
                );
              },
            },
          ]} />
        </Panel>
      )}
    </div>
  );
}
