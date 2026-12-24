import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, Info, Package } from "lucide-react";
import { toast } from "sonner";
import { AnimatedMeter, Reveal } from "@/components/foresales/motion";
import { Empty, ErrorState, GhostButton, Glass, Loading, PageHeader, PillSelect, SearchPill } from "@/components/foresales/ui";
import { Badge, DatasetGuard } from "@/components/foresales/workspace";
import { useProducts } from "@/hooks/use-workspace";
import { downloadCsv, fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/products")({
  head: () => ({ meta: [{ title: "Products — ForeSales" }, { name: "description", content: "Product performance from your uploaded sales dataset." }] }),
  component: () => <DatasetGuard>{(id) => <UploadedProducts id={id} />}</DatasetGuard>,
});

type SortKey = "revenue" | "quantity" | "growth";

function UploadedProducts({ id }: { id: string }) {
  const res = useProducts(id);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("revenue");

  const maxShare = useMemo(() => Math.max(1, ...(res.data?.products?.map((p) => p.share) ?? [1])), [res.data]);

  const rows = useMemo(() => {
    let list = res.data?.products ?? [];
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((p) => p.product.toLowerCase().includes(needle));
    }
    if (sort === "quantity") list = [...list].sort((a, b) => (b.quantity ?? 0) - (a.quantity ?? 0));
    if (sort === "growth") list = [...list].sort((a, b) => (b.growth_pct ?? -1e9) - (a.growth_pct ?? -1e9));
    return list;
  }, [res.data, q, sort]);

  const exportCsv = () => {
    if (!rows.length) return;
    downloadCsv("uploaded-products.csv", rows);
    toast.success(`Exported ${rows.length} products`);
  };

  return (
    <div className="space-y-5 animate-rise">
      <PageHeader
        flush
        eyebrow={res.data?.available ? `${res.data.products.length} top products · ABC revenue tiers` : "Your uploaded dataset"}
        title="Products"
        led={res.data?.available ? { label: "Products shown", text: String(res.data.products.length), loading: res.isLoading } : undefined}
      />

      {res.isLoading ? (
        <Glass className="p-6"><Loading label="Loading products…" /></Glass>
      ) : res.isError ? (
        <Glass className="p-6"><ErrorState error={res.error} onRetry={() => void res.refetch()} /></Glass>
      ) : !res.data?.available ? (
        <Glass className="flex items-start gap-3 p-6 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
          <div>
            <div className="font-semibold">Product breakdown unavailable</div>
            <p className="mt-1 text-muted-foreground">{res.data?.reason ?? "Map a product and revenue column to view product performance."}</p>
          </div>
        </Glass>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <SearchPill value={q} onChange={setQ} placeholder="Search product…" className="w-full sm:w-64" />
            <PillSelect
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: "revenue", label: "Top revenue" },
                { value: "quantity", label: "Most units" },
                { value: "growth", label: "Highest growth" },
              ]}
            />
            <GhostButton onClick={exportCsv} disabled={!rows.length} className="ml-auto">
              <Download className="h-4 w-4" />
              Export
            </GhostButton>
          </div>

          {!rows.length ? (
            <Glass className="p-8"><Empty label={`No products match "${q}"`} /></Glass>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {rows.map((p, i) => (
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

                    <div className="space-y-2 pt-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="num font-display text-[22px] font-semibold tracking-[-0.03em] text-foreground">{fmtNum(p.revenue)}</span>
                        <span className="num font-mono text-[11.5px] text-muted-foreground">{p.share.toFixed(1)}% share</span>
                      </div>
                      <AnimatedMeter pct={(p.share / maxShare) * 100} tone={p.abc === "A" ? "emerald" : "amber"} />
                    </div>

                    <div className="flex items-center justify-between border-t border-border/60 pt-2.5 font-mono text-[11.5px] text-muted-foreground">
                      <span>{p.quantity != null ? `${fmtNum(p.quantity)} units` : "Units n/a"}</span>
                      <span className={cn(p.growth_pct != null && (p.growth_pct >= 0 ? "text-ember" : "text-destructive"))}>
                        {p.growth_pct != null ? `${p.growth_pct >= 0 ? "+" : ""}${p.growth_pct.toFixed(1)}% growth` : "—"}
                      </span>
                    </div>
                  </Glass>
                </Reveal>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
