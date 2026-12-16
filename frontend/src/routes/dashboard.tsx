import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader, Panel, Loading, ErrorState, Glass, DataTable } from "@/components/foresales/ui";
import { Badge, DatasetGuard, FilterBar, KpiTile, SpecChart } from "@/components/foresales/workspace";
import { useCharts, useFilterOptions, useKpis, useProducts } from "@/hooks/use-workspace";
import type { Filters } from "@/services/workspace";
import { fmtNum } from "@/lib/format";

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
      <PageHeader title="Sales dashboard" subtitle="Everything here is calculated from your file. Anything your data can't support is hidden, with the reason.">
        {kpis.data && <Badge tone="muted">{kpis.data.rows.toLocaleString()} rows in view</Badge>}
      </PageHeader>
      <FilterBar options={opts.data} filters={filters} onChange={setFilters} />

      {kpis.isLoading ? <Loading /> : kpis.isError ? <Glass className="p-4"><ErrorState error={kpis.error} onRetry={() => kpis.refetch()} /></Glass> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.data!.kpis.filter((k) => k.available).map((k) => <KpiTile key={k.key} kpi={k} />)}
          </div>
          {kpis.data!.kpis.some((k) => !k.available) && (
            <details className="mt-3 text-xs text-muted-foreground">
              <summary className="cursor-pointer hover:text-foreground">{kpis.data!.kpis.filter((k) => !k.available).length} metrics hidden: your data doesn't include what they need</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{kpis.data!.kpis.filter((k) => !k.available).map((k) => <KpiTile key={k.key} kpi={k} />)}</div>
            </details>
          )}
        </>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {charts.isLoading ? <Loading className="lg:col-span-2" /> : charts.isError ? <Glass className="p-4 lg:col-span-2"><ErrorState error={charts.error} onRetry={() => charts.refetch()} /></Glass>
          : shown.map((c, i) => <div key={c.key} className={i === 0 ? "lg:col-span-2" : ""}><SpecChart spec={c} height={i === 0 ? 300 : 260} /></div>)}
      </div>

      {hidden.length > 0 && (
        <details className="mt-4 text-xs text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground">{hidden.length} charts unavailable for this dataset</summary>
          <ul className="mt-2 space-y-1 pl-4">{hidden.map((c) => <li key={c.key} className="list-disc"><span className="text-foreground">{c.title}:</span> {c.reason}</li>)}</ul>
        </details>
      )}

      {products.data?.available && (
        <Panel title="Product performance" subtitle="ABC: A products make up the first 80% of revenue. Growth compares the second half of the period with the first." className="mt-5">
          <DataTable pageSize={8} rows={products.data.products as unknown as Record<string, unknown>[]} columns={[
            { key: "product", label: "Product" },
            { key: "revenue", label: "Revenue", align: "right", render: (r) => fmtNum(r["revenue"] as number) },
            { key: "share", label: "Share", align: "right", render: (r) => `${(r["share"] as number).toFixed(2)}%` },
            { key: "abc", label: "ABC", render: (r) => <Badge tone={r["abc"] === "A" ? "ok" : r["abc"] === "B" ? "warn" : "muted"}>{String(r["abc"])}</Badge> },
            { key: "growth_pct", label: "Growth", align: "right", render: (r) => (r["growth_pct"] == null ? "—" : `${(r["growth_pct"] as number).toFixed(1)}%`) },
          ]} />
        </Panel>
      )}
    </div>
  );
}
