import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, Info, MapPin } from "lucide-react";
import { toast } from "sonner";
import { AnimatedMeter } from "@/components/foresales/motion";
import { Empty, ErrorState, GhostButton, Glass, Loading, PageHeader, PillSelect, SearchPill } from "@/components/foresales/ui";
import { DatasetGuard } from "@/components/foresales/workspace";
import { useDatasetRegions } from "@/hooks/use-workspace";
import { downloadCsv, fmtNum } from "@/lib/format";

export const Route = createFileRoute("/regions")({
  head: () => ({ meta: [{ title: "Regions — ForeSales" }, { name: "description", content: "Regional breakdown from your uploaded sales dataset." }] }),
  component: () => <DatasetGuard>{(id) => <UploadedRegions id={id} />}</DatasetGuard>,
});

type SortKey = "revenue" | "orders";

function UploadedRegions({ id }: { id: string }) {
  const res = useDatasetRegions(id);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("revenue");

  const rows = useMemo(() => {
    let list = res.data?.rows ?? [];
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((r) => r.region.toLowerCase().includes(needle));
    }
    if (sort === "orders") list = [...list].sort((a, b) => b.orders - a.orders);
    return list;
  }, [res.data, q, sort]);

  const maxShare = Math.max(1, ...(res.data?.rows.map((r) => r.share) ?? [1]));

  const exportCsv = () => {
    if (!rows.length) return;
    downloadCsv("uploaded-regions.csv", rows);
    toast.success(`Exported ${rows.length} regions`);
  };

  return (
    <div className="space-y-5 animate-rise">
      <PageHeader
        flush
        eyebrow={res.data?.available ? `${res.data.regions} ${res.data.field === "country" ? "countries" : "regions"} · ${fmtNum(res.data.total_revenue, true)} revenue` : "Your uploaded dataset"}
        title="Regions"
        led={res.data?.available && rows[0] ? { label: `Top: ${rows[0].region}`, text: `${rows[0].share.toFixed(1)}%`, loading: res.isLoading } : undefined}
      />

      {res.isLoading ? (
        <Glass className="p-6"><Loading label="Loading regions…" /></Glass>
      ) : res.isError ? (
        <Glass className="p-6"><ErrorState error={res.error} onRetry={() => void res.refetch()} /></Glass>
      ) : !res.data?.available ? (
        <Glass className="flex items-start gap-3 p-6 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
          <div>
            <div className="font-semibold">Regional breakdown unavailable</div>
            <p className="mt-1 text-muted-foreground">{res.data?.reason ?? "Map a region or country column and revenue column to view regional sales."}</p>
          </div>
        </Glass>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <SearchPill value={q} onChange={setQ} placeholder="Search region or country…" className="w-full sm:w-64" />
            <PillSelect
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: "revenue", label: "Top revenue" },
                { value: "orders", label: "Most orders" },
              ]}
            />
            <GhostButton onClick={exportCsv} disabled={!rows.length} className="ml-auto">
              <Download className="h-4 w-4" />
              Export
            </GhostButton>
          </div>

          {!rows.length ? (
            <Glass className="p-8"><Empty label={`No regions match "${q}"`} /></Glass>
          ) : (
            <Glass className="divide-y divide-border/70 p-2">
              {rows.map((r, i) => (
                <div key={r.region} className="row-in grid grid-cols-[34px_1fr_auto] items-center gap-4 rounded-xl px-3.5 py-3.5 transition-colors hover:bg-accent/65">
                  <span className="num font-mono text-xs font-medium text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-ember" aria-hidden />
                      <span className="truncate font-display text-[15px] font-semibold tracking-[-0.015em] text-foreground">{r.region}</span>
                      {(r.top_category || r.top_product) && (
                        <span className="hidden truncate font-mono text-[11.5px] text-muted-foreground sm:inline">
                          · Top: {r.top_category ?? r.top_product}
                        </span>
                      )}
                    </div>
                    <AnimatedMeter pct={(r.share / maxShare) * 100} tone={i < 3 ? "emerald" : "amber"} className="mt-2.5" />
                  </div>
                  <div className="text-right">
                    <div className="num font-display text-[16px] font-semibold tracking-[-0.02em] text-foreground">{fmtNum(r.revenue, true)}</div>
                    <div className="num mt-0.5 font-mono text-[11.5px] text-muted-foreground">
                      {r.share.toFixed(1)}% · {r.orders.toLocaleString()} orders
                    </div>
                  </div>
                </div>
              ))}
            </Glass>
          )}
        </>
      )}
    </div>
  );
}
