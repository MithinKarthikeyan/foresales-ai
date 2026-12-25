import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Activity, Download, Info, MapPin, Package, Users } from "lucide-react";
import { toast } from "sonner";
import { AnimatedMeter, Reveal } from "@/components/foresales/motion";
import { CategoryBars, PieWithLegend } from "@/components/foresales/charts";
import { DataTable, Empty, ErrorState, FilterChip, GhostButton, Glass, Kpi, Loading, PageHeader, Panel, PillSelect, SearchPill, Segmented } from "@/components/foresales/ui";
import { Badge, DatasetGuard } from "@/components/foresales/workspace";
import { useAnomalies, useDatasetRegions, useProducts, useSegments } from "@/hooks/use-workspace";
import { downloadCsv, fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

type ViewTab = "all" | "products" | "regions" | "anomalies" | "customers";

export const Route = createFileRoute("/products")({
  validateSearch: (s: Record<string, unknown>): { tab?: ViewTab | undefined } => {
    const t = s["tab"];
    return {
      tab: t === "products" || t === "regions" || t === "anomalies" || t === "customers" ? t : undefined,
    };
  },
  head: () => ({ meta: [{ title: "Breakdown — ForeSales" }, { name: "description", content: "Products, regions, unusual sales days and customer groups from your uploaded data." }] }),
  component: () => {
    const { tab } = Route.useSearch();
    return <DatasetGuard>{(id) => <BreakdownView id={id} initialTab={tab ?? "all"} />}</DatasetGuard>;
  },
});

type ProductSort = "revenue" | "quantity" | "growth";
type RegionSort = "revenue" | "orders";
type TierFilter = "all" | "A" | "B" | "C";

function buildPieSlices<T>(items: T[], getLabel: (x: T) => string, getValue: (x: T) => number, maxSlices = 5, otherLabel = "Other") {
  const top = items.slice(0, maxSlices).map((x) => ({ label: getLabel(x), value: getValue(x) }));
  const rest = items.slice(maxSlices).reduce((s, x) => s + getValue(x), 0);
  if (rest > 0) top.push({ label: otherLabel, value: rest });
  return top.filter((d) => d.value > 0);
}

export function BreakdownView({ id, initialTab = "all" }: { id: string; initialTab?: ViewTab }) {
  const prodRes = useProducts(id);
  const regRes = useDatasetRegions(id);
  const anomRes = useAnomalies(id);
  const segRes = useSegments(id);

  const [tab, setTab] = useState<ViewTab>(initialTab);
  const [pq, setPq] = useState("");
  const [tier, setTier] = useState<TierFilter>("all");
  const [pSort, setPSort] = useState<ProductSort>("revenue");
  const [rq, setRq] = useState("");
  const [rSort, setRSort] = useState<RegionSort>("revenue");

  const prodOk = !!prodRes.data?.available;
  const regOk = !!regRes.data?.available;
  const anomOk = !!anomRes.data?.available;
  const segOk = !!segRes.data?.available;
  const allProducts = useMemo(() => prodRes.data?.products ?? [], [prodRes.data]);
  const allRegions = useMemo(() => regRes.data?.rows ?? [], [regRes.data]);
  const anomalies = useMemo(() => (anomOk ? (anomRes.data?.anomalies ?? []) : []), [anomOk, anomRes.data]);
  const segments = useMemo(() => (segOk ? (segRes.data?.segments ?? []) : []), [segOk, segRes.data]);

  const tierStats = useMemo(() => {
    let total = 0;
    let tierACount = 0;
    let tierARev = 0;
    for (const p of allProducts) {
      total += p.revenue;
      if (p.abc === "A") { tierACount++; tierARev += p.revenue; }
    }
    const tierAShare = total > 0 ? (tierARev / total) * 100 : 0;
    const fastest = [...allProducts].filter((p) => p.growth_pct != null).sort((a, b) => (b.growth_pct ?? -1e9) - (a.growth_pct ?? -1e9))[0];
    return { tierACount, tierAShare, fastest };
  }, [allProducts]);

  const productPie = useMemo(() => buildPieSlices(allProducts, (p) => p.product, (p) => p.revenue, 5, "Other products"), [allProducts]);
  const regionPie = useMemo(() => buildPieSlices(allRegions, (r) => r.region, (r) => r.revenue, 5, "Other regions"), [allRegions]);
  const segmentPie = useMemo(() => segments.map((s) => ({ label: s.segment, value: s.total_revenue })), [segments]);

  const maxProdShare = useMemo(() => Math.max(1, ...allProducts.map((p) => p.share)), [allProducts]);
  const maxRegShare = useMemo(() => Math.max(1, ...allRegions.map((r) => r.share)), [allRegions]);

  const filteredProducts = useMemo(() => {
    let list = allProducts;
    if (tier !== "all") list = list.filter((p) => p.abc === tier);
    if (pq.trim()) {
      const needle = pq.trim().toLowerCase();
      list = list.filter((p) => p.product.toLowerCase().includes(needle));
    }
    if (pSort === "quantity") list = [...list].sort((a, b) => (b.quantity ?? 0) - (a.quantity ?? 0));
    if (pSort === "growth") list = [...list].sort((a, b) => (b.growth_pct ?? -1e9) - (a.growth_pct ?? -1e9));
    return list;
  }, [allProducts, tier, pq, pSort]);

  const filteredRegions = useMemo(() => {
    let list = allRegions;
    if (rq.trim()) {
      const needle = rq.trim().toLowerCase();
      list = list.filter((r) => r.region.toLowerCase().includes(needle));
    }
    if (rSort === "orders") list = [...list].sort((a, b) => b.orders - a.orders);
    return list;
  }, [allRegions, rq, rSort]);

  const loading = prodRes.isLoading || regRes.isLoading;

  return (
    <div className="space-y-6 animate-rise">
      <PageHeader
        flush
        eyebrow="WORKSPACE · FULL BREAKDOWN"
        title="Breakdown"
        subtitle="See where your sales come from by product, region, unusual days and customer groups — with clear pie charts."
      >
        <Segmented<ViewTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "all", label: "All" },
            { value: "products", label: "Products" },
            { value: "regions", label: "Regions" },
            { value: "anomalies", label: "Unusual days" },
            { value: "customers", label: "Customers" },
          ]}
        />
      </PageHeader>

      {loading ? (
        <Glass className="p-6"><Loading label="Loading breakdown…" /></Glass>
      ) : (
        <>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              icon={Package}
              label="Top sellers"
              value={prodOk ? `${tierStats.tierACount} of ${allProducts.length}` : "—"}
              hint={prodOk ? `Bring ${tierStats.tierAShare.toFixed(0)}% of revenue` : "Map product column"}
            />
            <Kpi
              icon={MapPin}
              label="Top region"
              value={regOk && allRegions[0] ? allRegions[0].region : "—"}
              hint={regOk && allRegions[0] ? `${allRegions[0].share.toFixed(1)}% of sales` : "Map region column"}
            />
            <Kpi
              icon={Activity}
              label="Unusual days"
              value={anomOk ? String(anomalies.length) : "—"}
              hint={anomOk ? (anomalies.length ? "Sudden spikes or drops" : "Sales look steady") : "Needs daily dates"}
            />
            <Kpi
              icon={Users}
              label="Customer groups"
              value={segOk && segRes.data?.k ? String(segRes.data.k) : "—"}
              hint={segOk && segRes.data?.customers ? `${segRes.data.customers.toLocaleString()} buyers` : "Needs customer column"}
            />
          </div>

          {(tab === "all" || tab === "products" || tab === "regions") && (prodOk || regOk) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {prodOk && productPie.length > 0 && (
                <Glass className="p-5">
                  <div className="mb-1 flex items-center justify-between">
                    <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Sales share by product</h2>
                    <span className="font-mono text-[11px] text-muted-foreground">Top 5 vs rest</span>
                  </div>
                  <p className="mb-4 text-xs text-muted-foreground">How much of your total revenue each top-selling item brings in.</p>
                  <PieWithLegend data={productPie} height={210} />
                </Glass>
              )}

              {regOk && regionPie.length > 0 ? (
                <Glass className="p-5">
                  <div className="mb-1 flex items-center justify-between">
                    <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Sales share by region</h2>
                    <span className="font-mono text-[11px] text-muted-foreground">{allRegions.length} regions</span>
                  </div>
                  <p className="mb-4 text-xs text-muted-foreground">Which locations contribute the biggest slice of your revenue.</p>
                  <PieWithLegend data={regionPie} height={210} />
                </Glass>
              ) : prodOk && allProducts.length > 0 && (
                <Glass className="p-5">
                  <div className="mb-1 flex items-center justify-between">
                    <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Top products ranking</h2>
                    <span className="font-mono text-[11px] text-muted-foreground">Top {Math.min(8, allProducts.length)}</span>
                  </div>
                  <p className="mb-3 text-xs text-muted-foreground">Side-by-side revenue comparison of your best products.</p>
                  <CategoryBars data={allProducts.slice(0, 8).map((p) => ({ label: p.product, value: p.revenue }))} height={210} />
                </Glass>
              )}
            </div>
          )}

          {(tab === "all" || tab === "products") && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Products</h2>
                  <p className="text-xs text-muted-foreground">Tier A = core top sellers (80% of revenue) · Tier B = mid sellers · Tier C = long tail</p>
                </div>
                {prodOk && (
                  <GhostButton
                    onClick={() => { downloadCsv("uploaded-products.csv", filteredProducts); toast.success(`Exported ${filteredProducts.length} products`); }}
                    disabled={!filteredProducts.length}
                  >
                    <Download className="h-4 w-4" /> Export
                  </GhostButton>
                )}
              </div>

              {prodRes.isError ? (
                <Glass className="p-6"><ErrorState error={prodRes.error} onRetry={() => void prodRes.refetch()} /></Glass>
              ) : !prodOk ? (
                <Glass className="flex items-start gap-3 p-6 text-sm">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
                  <div>
                    <div className="font-semibold">Product breakdown unavailable</div>
                    <p className="mt-1 text-muted-foreground">{prodRes.data?.reason ?? "Map a product and revenue column to view product performance."}</p>
                  </div>
                </Glass>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <SearchPill value={pq} onChange={setPq} placeholder="Search product…" className="w-full sm:w-64" />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["all", "A", "B", "C"] as const).map((t) => (
                        <FilterChip key={t} label={t === "all" ? "All tiers" : `Tier ${t}`} active={tier === t} onClick={() => setTier(t)} />
                      ))}
                    </div>
                    <PillSelect
                      label="Sort products"
                      value={pSort}
                      onChange={setPSort}
                      className="ml-auto"
                      options={[
                        { value: "revenue", label: "Top revenue" },
                        { value: "quantity", label: "Most units" },
                        { value: "growth", label: "Highest growth" },
                      ]}
                    />
                  </div>

                  {!filteredProducts.length ? (
                    <Glass className="p-8"><Empty label={pq ? `No products match "${pq}"` : "No products in this tier"} /></Glass>
                  ) : (
                    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {filteredProducts.map((p, i) => (
                        <Reveal key={p.product} i={i}>
                          <Glass className="card-lift flex h-full flex-col justify-between gap-3.5 p-5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="icon-3d grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-glass-border bg-surface text-ember">
                                  <Package className="h-4 w-4" aria-hidden />
                                </span>
                                <h3 className="truncate font-display text-[15.5px] font-semibold tracking-[-0.02em]" title={p.product}>{p.product}</h3>
                              </div>
                              <Badge tone={p.abc === "A" ? "ok" : p.abc === "B" ? "warn" : "muted"}>Tier {p.abc}</Badge>
                            </div>
                            <AnimatedMeter pct={(p.share / maxProdShare) * 100} tone={p.abc === "A" ? "emerald" : "amber"} />
                            <div className="flex items-end justify-between gap-2 pt-1">
                              <div>
                                <div className="num text-lg font-semibold text-foreground">{fmtNum(p.revenue, true)}</div>
                                <div className="font-mono text-[11px] text-muted-foreground">
                                  {p.share.toFixed(1)}% share{p.quantity != null ? ` · ${fmtNum(p.quantity, true)} units` : ""}
                                </div>
                              </div>
                              {p.growth_pct != null && (
                                <span className={cn("num rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold", p.growth_pct >= 0 ? "bg-ok-soft text-ok-ink" : "bg-danger-soft text-danger-ink")}>
                                  {p.growth_pct >= 0 ? "+" : ""}{p.growth_pct.toFixed(1)}%
                                </span>
                              )}
                            </div>
                          </Glass>
                        </Reveal>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {(tab === "all" || tab === "regions") && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Regions</h2>
                {regOk && (
                  <GhostButton
                    onClick={() => { downloadCsv("uploaded-regions.csv", filteredRegions); toast.success(`Exported ${filteredRegions.length} regions`); }}
                    disabled={!filteredRegions.length}
                  >
                    <Download className="h-4 w-4" /> Export
                  </GhostButton>
                )}
              </div>

              {regRes.isError ? (
                <Glass className="p-6"><ErrorState error={regRes.error} onRetry={() => void regRes.refetch()} /></Glass>
              ) : !regOk ? (
                <Glass className="flex items-start gap-3 p-6 text-sm">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
                  <div>
                    <div className="font-semibold">Regional breakdown unavailable</div>
                    <p className="mt-1 text-muted-foreground">{regRes.data?.reason ?? "Map a region or country column and revenue column to view regional sales."}</p>
                  </div>
                </Glass>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <SearchPill value={rq} onChange={setRq} placeholder="Search region or country…" className="w-full sm:w-64" />
                    <PillSelect
                      label="Sort regions"
                      value={rSort}
                      onChange={setRSort}
                      className="ml-auto"
                      options={[
                        { value: "revenue", label: "Top revenue" },
                        { value: "orders", label: "Most orders" },
                      ]}
                    />
                  </div>

                  {!filteredRegions.length ? (
                    <Glass className="p-8"><Empty label={`No regions match "${rq}"`} /></Glass>
                  ) : (
                    <Glass className="divide-y divide-border/70 p-2">
                      {filteredRegions.map((r, i) => {
                        const aov = r.orders > 0 ? r.revenue / r.orders : null;
                        return (
                          <div key={r.region} className="row-in grid grid-cols-[34px_1fr_auto] items-center gap-4 rounded-xl px-3.5 py-3.5 transition-colors hover:bg-accent/65">
                            <span className="num font-mono text-xs font-medium text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-ember" aria-hidden />
                                <span className="truncate font-display text-[15px] font-semibold tracking-[-0.015em] text-foreground">{r.region}</span>
                                {(r.top_category || r.top_product) && (
                                  <span className="hidden truncate font-mono text-[11.5px] text-muted-foreground sm:inline">
                                    · Top: {r.top_category ?? r.top_product}
                                  </span>
                                )}
                              </div>
                              <AnimatedMeter pct={(r.share / maxRegShare) * 100} tone={i < 3 ? "emerald" : "amber"} className="mt-2.5" />
                            </div>
                            <div className="text-right">
                              <div className="num text-sm font-semibold text-foreground">{fmtNum(r.revenue, true)}</div>
                              <div className="num font-mono text-[11px] text-muted-foreground">
                                {r.share.toFixed(1)}% · {r.orders.toLocaleString()} orders{aov != null ? ` · ${fmtNum(aov)} AOV` : ""}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </Glass>
                  )}
                </>
              )}
            </section>
          )}

          {(tab === "all" || tab === "anomalies") && (
            <section className="space-y-4">
              <div>
                <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Unusual sales days</h2>
                <p className="text-xs text-muted-foreground">Days where sales jumped much higher or dropped much lower than your normal daily pattern.</p>
              </div>
              {anomRes.isLoading ? (
                <Loading />
              ) : anomRes.isError || !anomRes.data ? (
                <Glass className="p-4"><ErrorState error={anomRes.error} onRetry={() => void anomRes.refetch()} /></Glass>
              ) : !anomOk ? (
                <Glass className="flex items-start gap-3 p-5 text-sm">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
                  <div>
                    <div className="font-semibold">Unusual days check unavailable</div>
                    <p className="mt-1 text-muted-foreground">{anomRes.data.reason}</p>
                  </div>
                </Glass>
              ) : !anomalies.length ? (
                <Glass className="p-5 text-sm text-muted-foreground">{anomRes.data.note ?? "No unusual spikes or drops were found in your daily sales."}</Glass>
              ) : (
                <Panel title={`${anomalies.length} unusual ${anomalies.length === 1 ? "day" : "days"} found`} subtitle="Compare actual sales against what was normally expected on that day.">
                  <DataTable
                    searchable={false}
                    pageSize={8}
                    rows={anomalies as unknown as Record<string, unknown>[]}
                    columns={[
                      { key: "date", label: "Date" },
                      { key: "direction", label: "What happened", render: (r) => <Badge tone={r["direction"] === "spike" ? "ok" : "bad"}>{r["direction"] === "spike" ? "High spike" : "Sharp drop"}</Badge> },
                      { key: "actual", label: "Actual sales", align: "right", render: (r) => <span className="font-semibold text-foreground">{fmtNum(r["actual"] as number)}</span> },
                      { key: "expected", label: "Normal expected", align: "right", render: (r) => fmtNum(r["expected"] as number) },
                    ]}
                  />
                </Panel>
              )}
            </section>
          )}

          {(tab === "all" || tab === "customers") && (
            <section className="space-y-4">
              <div>
                <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Customer groups</h2>
                <p className="text-xs text-muted-foreground">Automatically groups your buyers by how often they order, how recently they bought, and how much they spend.</p>
              </div>
              {segRes.isLoading ? (
                <Loading />
              ) : segRes.isError || !segRes.data ? (
                <Glass className="p-4"><ErrorState error={segRes.error} onRetry={() => void segRes.refetch()} /></Glass>
              ) : !segOk ? (
                <Glass className="flex items-start gap-3 p-5 text-sm">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
                  <div>
                    <div className="font-semibold">Customer groups unavailable</div>
                    <p className="mt-1 text-muted-foreground">{segRes.data.reason}</p>
                  </div>
                </Glass>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Glass className="p-5">
                    <div className="mb-1 flex items-center justify-between">
                      <h3 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Revenue by customer group</h3>
                      <span className="font-mono text-[11px] text-muted-foreground">{segRes.data.customers?.toLocaleString()} buyers</span>
                    </div>
                    <p className="mb-4 text-xs text-muted-foreground">How much total revenue each buyer group contributes.</p>
                    <PieWithLegend data={segmentPie} height={210} />
                  </Glass>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {segments.map((g) => (
                      <Glass key={g.segment} className="card-lift p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{g.segment}</span>
                          <Badge tone="fire">{g.share_of_revenue}% share</Badge>
                        </div>
                        <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                          <div><dt className="text-muted-foreground">Buyers</dt><dd className="num mt-0.5 text-sm font-medium">{g.customers.toLocaleString()}</dd></div>
                          <div><dt className="text-muted-foreground">Avg orders</dt><dd className="num mt-0.5 text-sm font-medium">{g.avg_orders}</dd></div>
                          <div><dt className="text-muted-foreground">Last bought</dt><dd className="num mt-0.5 text-sm font-medium">{Math.round(g.avg_days_since_last_purchase)}d ago</dd></div>
                        </dl>
                      </Glass>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
