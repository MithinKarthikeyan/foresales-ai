import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, BrainCircuit, FileDown, FileSpreadsheet, MapPin, Package, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { AnimatedMeter, Reveal } from "@/components/foresales/motion";
import { PieWithLegend } from "@/components/foresales/charts";
import { PageHeader, Loading, ErrorState, Glass, GhostButton, PillSelect, StatusPill } from "@/components/foresales/ui";
import { Badge, DatasetGuard, FilterBar, KpiTile, SpecChart } from "@/components/foresales/workspace";
import { useAnomalies, useCharts, useDataset, useDatasetRegions, useDatasets, useFilterOptions, useInsights, useKpis, useProducts } from "@/hooks/use-workspace";
import { setActiveDataset, ws, type Filters } from "@/services/workspace";
import { fmtNum, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — ForeSales" }, { name: "description", content: "KPIs, pie charts and trends built from your uploaded sales data." }] }),
  component: () => <DatasetGuard>{(id) => <Dashboard id={id} />}</DatasetGuard>,
});

function Dashboard({ id }: { id: string }) {
  const [filters, setFilters] = useState<Filters>({});
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);
  const meta = useDataset();
  const list = useDatasets();
  const opts = useFilterOptions(id);
  const kpis = useKpis(id, filters);
  const charts = useCharts(id, filters);
  const products = useProducts(id);
  const regions = useDatasetRegions(id);
  const anomalies = useAnomalies(id);
  const quickInsights = useInsights(id, false);
  const shown = charts.data?.charts.filter((c) => c.available) ?? [];
  const hidden = charts.data?.charts.filter((c) => !c.available) ?? [];
  const anomalyList = anomalies.data?.available ? (anomalies.data.anomalies ?? []) : [];

  const summaryLines = useMemo(() => (quickInsights.data?.insights ?? []).slice(0, 2), [quickInsights.data]);

  const pieBlock = useMemo(() => {
    if (regions.data?.available && regions.data.rows.length > 0) {
      const top = regions.data.rows.slice(0, 5).map((r) => ({ label: r.region, value: r.revenue }));
      const rest = regions.data.rows.slice(5).reduce((s, r) => s + r.revenue, 0);
      if (rest > 0) top.push({ label: "Other regions", value: rest });
      return { title: "Where sales come from (by region)", subtitle: "Percentage of total revenue from each location.", data: top };
    }
    if (products.data?.available && products.data.products.length > 0) {
      const top = products.data.products.slice(0, 5).map((p) => ({ label: p.product, value: p.revenue }));
      const rest = products.data.products.slice(5).reduce((s, p) => s + p.revenue, 0);
      if (rest > 0) top.push({ label: "Other products", value: rest });
      return { title: "Where sales come from (by product)", subtitle: "Percentage of total revenue from your top items.", data: top };
    }
    return null;
  }, [regions.data, products.data]);

  const exportFile = async (ext: "pdf" | "xlsx") => {
    setExporting(ext);
    try {
      await ws.downloadReport(id, ext, false);
      toast.success(`Downloaded ${ext.toUpperCase()} report`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : `Could not download ${ext.toUpperCase()}`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={
          meta.data?.filename
            ? `WORKSPACE · ${meta.data.filename}${opts.data?.["date"]?.min && opts.data?.["date"]?.max ? ` · ${shortDate(opts.data["date"].min)} – ${shortDate(opts.data["date"].max)}` : ""}`
            : "WORKSPACE · LIVE ANALYTICS"
        }
        title="Sales dashboard"
        subtitle="Clear overview of your revenue, trends and top drivers — calculated directly from your file."
      >
        <div className="flex flex-wrap items-center gap-2">
          {(list.data?.length ?? 0) > 1 && (
            <PillSelect
              label="Switch dataset"
              value={id}
              onChange={(nextId) => setActiveDataset(nextId)}
              options={(list.data ?? []).map((d) => ({ value: d.id, label: d.filename }))}
              className="h-9 max-w-[200px] text-[13px]"
            />
          )}
          {kpis.data && <StatusPill tone="ok" dot>{kpis.data.rows.toLocaleString()} rows</StatusPill>}
          <Link to="/predict" className="press glass-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-foreground hover:border-[var(--glass-border-strong)]">
            <BrainCircuit className="h-3.5 w-3.5 text-ember" aria-hidden /> Forecast
          </Link>
          <Link to="/analyst" className="press glass-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-foreground hover:border-[var(--glass-border-strong)]">
            <Sparkles className="h-3.5 w-3.5 text-ember" aria-hidden /> Ask AI
          </Link>
          <GhostButton onClick={() => void exportFile("pdf")} disabled={exporting !== null} className="h-9 px-3.5 text-[13px]">
            <FileDown className="h-3.5 w-3.5" aria-hidden /> {exporting === "pdf" ? "Exporting…" : "PDF"}
          </GhostButton>
          <GhostButton onClick={() => void exportFile("xlsx")} disabled={exporting !== null} className="h-9 px-3.5 text-[13px]">
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden /> {exporting === "xlsx" ? "Exporting…" : "Excel"}
          </GhostButton>
        </div>
      </PageHeader>

      {summaryLines.length > 0 && (
        <Glass className="mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
          <div className="flex min-w-0 items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-ember" aria-hidden />
            <div className="space-y-0.5">
              {summaryLines.map((s, i) => (
                <p key={i} className={i === 0 ? "font-medium text-foreground" : "text-xs text-muted-foreground"}>{s.text}</p>
              ))}
            </div>
          </div>
          <Link to="/insights" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ember hover:underline">
            Read all insights <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </Glass>
      )}

      {anomalyList.length > 0 && (
        <Glass className="mb-4 flex flex-wrap items-center justify-between gap-3 border-warn-ink/25 bg-warn-soft/50 px-4 py-3 text-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warn-ink" aria-hidden />
            <div>
              <span className="font-semibold text-foreground">{anomalyList.length} unusual sales {anomalyList.length === 1 ? "day" : "days"} detected</span>
              <span className="ml-2 text-muted-foreground">
                Latest: {shortDate(anomalyList[0]!.date)} ({anomalyList[0]!.direction} — {fmtNum(anomalyList[0]!.actual)} vs {fmtNum(anomalyList[0]!.expected)} expected)
              </span>
            </div>
          </div>
          <Link to="/products" search={{ tab: "anomalies" }} className="inline-flex items-center gap-1 text-xs font-semibold text-ember hover:underline">
            View unusual days <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </Glass>
      )}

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
        {pieBlock && (
          <Reveal i={6} className="min-w-0 lg:col-span-2">
            <Glass className="p-5">
              <div className="mb-1 flex items-center justify-between gap-2">
                <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">{pieBlock.title}</h2>
                <Link to="/products" className="inline-flex items-center gap-1 text-xs font-medium text-ember hover:underline">
                  Full breakdown <ArrowRight className="h-3 w-3" aria-hidden />
                </Link>
              </div>
              <p className="mb-4 text-xs text-muted-foreground">{pieBlock.subtitle}</p>
              <PieWithLegend data={pieBlock.data} height={210} />
            </Glass>
          </Reveal>
        )}
      </div>

      {hidden.length > 0 && (
        <details className="mt-4 rounded-2xl border border-glass-border bg-surface/55 px-4 py-2.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium transition-colors hover:text-foreground">{hidden.length} {hidden.length === 1 ? "chart" : "charts"} unavailable for this dataset</summary>
          <ul className="mt-2 space-y-1 pb-1 pl-4">{hidden.map((c) => <li key={c.key} className="list-disc"><span className="text-foreground">{c.title}:</span> {c.reason}</li>)}</ul>
        </details>
      )}

      {(products.data?.available || regions.data?.available) && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {products.data?.available && (
            <Glass className="p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-ember" aria-hidden />
                  <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Top products</h2>
                </div>
                <Link to="/products" search={{ tab: "products" }} className="inline-flex items-center gap-1 text-xs font-medium text-ember hover:underline">
                  Full breakdown <ArrowRight className="h-3 w-3" aria-hidden />
                </Link>
              </div>
              <div className="space-y-2.5">
                {products.data.products.slice(0, 5).map((p) => (
                  <div key={p.product} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface/40 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">{p.product}</span>
                        <Badge tone={p.abc === "A" ? "ok" : p.abc === "B" ? "warn" : "muted"}>Tier {p.abc}</Badge>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{p.share.toFixed(1)}% of revenue</div>
                    </div>
                    <div className="text-right">
                      <div className="num text-sm font-semibold text-foreground">{fmtNum(p.revenue, true)}</div>
                      {p.growth_pct != null && (
                        <div className={cn("num font-mono text-[11px] font-medium", p.growth_pct >= 0 ? "text-ember" : "text-destructive")}>
                          {p.growth_pct >= 0 ? "+" : ""}{p.growth_pct.toFixed(1)}%
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Glass>
          )}

          {regions.data?.available && (
            <Glass className="p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-ember" aria-hidden />
                  <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Top regions</h2>
                </div>
                <Link to="/products" search={{ tab: "regions" }} className="inline-flex items-center gap-1 text-xs font-medium text-ember hover:underline">
                  All regions <ArrowRight className="h-3 w-3" aria-hidden />
                </Link>
              </div>
              <div className="space-y-3">
                {(() => {
                  const maxShare = Math.max(1, ...regions.data.rows.map((r) => r.share));
                  return regions.data.rows.slice(0, 5).map((r, i) => (
                    <div key={r.region} className="rounded-xl border border-border/60 bg-surface/40 px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-foreground">{r.region}</span>
                        <span className="num text-sm font-semibold text-foreground">{fmtNum(r.revenue, true)} <span className="text-xs font-normal text-muted-foreground">({r.share.toFixed(1)}%)</span></span>
                      </div>
                      <AnimatedMeter pct={(r.share / maxShare) * 100} tone={i === 0 ? "emerald" : "amber"} className="mt-2" />
                    </div>
                  ));
                })()}
              </div>
            </Glass>
          )}
        </div>
      )}
    </div>
  );
}
