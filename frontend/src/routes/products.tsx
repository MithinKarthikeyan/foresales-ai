import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, Info, Layers, MapPin, Package, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { AnimatedMeter, Reveal } from "@/components/foresales/motion";
import { CategoryBars, Donut } from "@/components/foresales/charts";
import { Empty, ErrorState, FilterChip, GhostButton, Glass, Kpi, Loading, PageHeader, PillSelect, SearchPill, Segmented } from "@/components/foresales/ui";
import { Badge, DatasetGuard } from "@/components/foresales/workspace";
import { useDatasetRegions, useProducts } from "@/hooks/use-workspace";
import { downloadCsv, fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/products")({
  validateSearch: (s: Record<string, unknown>): { tab?: "all" | "products" | "regions" | undefined } => ({
    tab: s["tab"] === "products" || s["tab"] === "regions" ? (s["tab"] as "products" | "regions") : undefined,
  }),
  head: () => ({ meta: [{ title: "Breakdown — ForeSales" }, { name: "description", content: "Product and regional performance from your uploaded sales data." }] }),
  component: () => {
    const { tab } = Route.useSearch();
    return <DatasetGuard>{(id) => <BreakdownView id={id} initialTab={tab ?? "all"} />}</DatasetGuard>;
  },
});

type ViewTab = "all" | "products" | "regions";
type ProductSort = "revenue" | "quantity" | "growth";
type RegionSort = "revenue" | "orders";
type TierFilter = "all" | "A" | "B" | "C";

export function BreakdownView({ id, initialTab = "all" }: { id: string; initialTab?: ViewTab }) {
  const prodRes = useProducts(id);
  const regRes = useDatasetRegions(id);

  const [tab, setTab] = useState<ViewTab>(initialTab);
  const [pq, setPq] = useState("");
  const [tier, setTier] = useState<TierFilter>("all");
  const [pSort, setPSort] = useState<ProductSort>("revenue");
  const [rq, setRq] = useState("");
  const [rSort, setRSort] = useState<RegionSort>("revenue");

  const prodOk = !!prodRes.data?.available;
  const regOk = !!regRes.data?.available;
  const allProducts = useMemo(() => prodRes.data?.products ?? [], [prodRes.data]);
  const allRegions = useMemo(() => regRes.data?.rows ?? [], [regRes.data]);

  const tierStats = useMemo(() => {
    const sums = { A: 0, B: 0, C: 0 };
    let total = 0;
    let tierACount = 0;
    for (const p of allProducts) {
      total += p.revenue;
      if (p.abc === "A") { sums.A += p.revenue; tierACount++; }
      else if (p.abc === "B") sums.B += p.revenue;
      else sums.C += p.revenue;
    }
    const tierAShare = total > 0 ? (sums.A / total) * 100 : 0;
    const fastest = [...allProducts].filter((p) => p.growth_pct != null).sort((a, b) => (b.growth_pct ?? -1e9) - (a.growth_pct ?? -1e9))[0];
    return { tierACount, tierAShare, fastest, abcDonut: [
      { label: "Tier A (Top 80%)", value: sums.A },
      { label: "Tier B (Next 15%)", value: sums.B },
      { label: "Tier C (Tail 5%)", value: sums.C },
    ].filter((d) => d.value > 0) };
  }, [allProducts]);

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
        eyebrow="WORKSPACE · PRODUCTS & REGIONS"
        title="Breakdown"
        subtitle="Top-performing products, ABC revenue tiers and regional concentration from your uploaded file."
      >
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "all", label: "All" },
            { value: "products", label: "Products" },
            { value: "regions", label: "Regions" },
          ]}
        />
      </PageHeader>

      {loading ? (
        <Glass className="p-6"><Loading label="Loading product and regional breakdown…" /></Glass>
      ) : (
        <>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              icon={Package}
              label="Products tracked"
              value={prodOk ? String(allProducts.length) : "—"}
              hint={prodOk ? `${tierStats.tierACount} in Tier A` : "Map product column"}
            />
            <Kpi
              icon={Layers}
              label="Tier A share"
              value={prodOk ? `${tierStats.tierAShare.toFixed(1)}%` : "—"}
              hint="Revenue from core products"
            />
            <Kpi
              icon={TrendingUp}
              label="Fastest growing"
              value={tierStats.fastest?.growth_pct != null ? `${tierStats.fastest.growth_pct >= 0 ? "+" : ""}${tierStats.fastest.growth_pct.toFixed(1)}%` : "—"}
              hint={tierStats.fastest ? tierStats.fastest.product : "Needs date column"}
            />
            <Kpi
              icon={MapPin}
              label="Top region"
              value={regOk && allRegions[0] ? allRegions[0].region : "—"}
              hint={regOk && allRegions[0] ? `${allRegions[0].share.toFixed(1)}% of revenue (${allRegions.length} total)` : "Map region column"}
            />
          </div>

          {(prodOk || regOk) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {prodOk && allProducts.length > 0 && (
                <Glass className="p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Top products by revenue</h2>
                    <span className="font-mono text-[11px] text-muted-foreground">Top {Math.min(8, allProducts.length)}</span>
                  </div>
                  <CategoryBars data={allProducts.slice(0, 8).map((p) => ({ label: p.product, value: p.revenue }))} height={240} />
                </Glass>
              )}

              {regOk && allRegions.length > 0 ? (
                <Glass className="p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">Revenue by region</h2>
                    <span className="font-mono text-[11px] text-muted-foreground">{allRegions.length} regions</span>
                  </div>
                  <Donut data={allRegions.slice(0, 6).map((r) => ({ label: r.region, value: r.revenue }))} height={240} />
                </Glass>
              ) : prodOk && tierStats.abcDonut.length > 0 && (
                <Glass className="p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em]">ABC revenue split</h2>
                    <span className="font-mono text-[11px] text-muted-foreground">Pareto tiers</span>
                  </div>
                  <Donut data={tierStats.abcDonut} height={240} />
                </Glass>
              )}
            </div>
          )}

          {(tab === "all" || tab === "products") && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Products</h2>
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
        </>
      )}
    </div>
  );
}
