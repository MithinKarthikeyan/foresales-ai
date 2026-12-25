import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowUpRight, CalendarDays, Download, Filter, MapPin, Package, ShoppingBag, TrendingUp, User, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Drawer } from "@/components/foresales/Drawer";
import { LedNumber } from "@/components/foresales/Led";
import { Empty, ErrorState, FilterChip, GhostButton, Glass, Kpi, Loading, PageHeader, PillSelect, SearchPill, StatusPill } from "@/components/foresales/ui";
import { DatasetGuard } from "@/components/foresales/workspace";
import { useDatasetOrders, useFilterOptions } from "@/hooks/use-workspace";
import { downloadCsv, fmtDate, fmtNum, shortDate } from "@/lib/format";
import type { DatasetOrderRow } from "@/services/workspace";

export const Route = createFileRoute("/orders")({
  head: () => ({ meta: [{ title: "Orders — ForeSales" }, { name: "description", content: "Orders from your uploaded sales dataset." }] }),
  component: () => <DatasetGuard>{(id) => <UploadedOrders id={id} />}</DatasetGuard>,
});

const PAGE_SIZE = 50;

function UploadedOrders({ id }: { id: string }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "amount">("newest");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<DatasetOrderRow | null>(null);

  const opts = useFilterOptions(id);
  const res = useDatasetOrders(id, { q: q.trim(), sort, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  const data = res.data;
  const rows = data?.rows ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const avgOrder = data && data.revenue != null && data.total > 0 ? data.revenue / data.total : null;

  const quickChips = useMemo(() => {
    const cats = (opts.data?.["category"]?.values ?? []).slice(0, 3);
    const regs = (opts.data?.["region"]?.values ?? []).slice(0, 2);
    return Array.from(new Set([...cats, ...regs]));
  }, [opts.data]);

  const applyChip = (val: string) => {
    setQ(val);
    setPage(0);
  };

  const exportCsv = () => {
    if (!rows.length) return;
    downloadCsv(
      "uploaded-orders.csv",
      rows.map((r) => ({
        order_id: r.order_id,
        date: r.date ?? "",
        product: r.product ?? "",
        category: r.category ?? "",
        region: r.region ?? r.country ?? "",
        customer: r.customer_name ?? r.customer_id ?? "",
        qty: r.qty ?? "",
        total: r.total ?? "",
      })),
    );
    toast.success(`Exported ${rows.length} orders`);
  };

  return (
    <div className="space-y-5 animate-rise">
      <PageHeader
        flush
        eyebrow={
          data
            ? `${data.total.toLocaleString()} ${data.has_order_id ? "orders" : "rows"}${data.revenue != null ? ` · ${fmtNum(data.revenue, true)} revenue` : ""}${data.range ? ` · ${shortDate(data.range.first)} – ${shortDate(data.range.last)}` : ""}`
            : res.isError
              ? "Orders unavailable"
              : "Loading your orders…"
        }
        title="Orders"
        led={data ? { label: data.has_order_id ? "Total orders" : "Total rows", text: data.total.toLocaleString(), loading: res.isLoading } : undefined}
      />

      {data && (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi icon={ShoppingBag} label={data.has_order_id ? "Orders in view" : "Rows in view"} value={data.total.toLocaleString()} hint={q ? `Filtered by "${q}"` : "Full dataset"} />
          <Kpi icon={Wallet} label="Revenue" value={data.revenue != null ? fmtNum(data.revenue, true) : "—"} hint="Sum of matched orders" />
          <Kpi icon={TrendingUp} label="Avg order value" value={avgOrder != null ? fmtNum(avgOrder) : "—"} hint="Revenue per order" />
          <Kpi icon={CalendarDays} label="Date range" value={data.range ? `${shortDate(data.range.first)} – ${shortDate(data.range.last)}` : "—"} hint="Order period" />
        </div>
      )}

      {quickChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip label="All" active={!q} onClick={() => applyChip("")} />
          {quickChips.map((c) => (
            <FilterChip key={c} label={c} active={q.toLowerCase() === c.toLowerCase()} onClick={() => applyChip(q.toLowerCase() === c.toLowerCase() ? "" : c)} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SearchPill
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(0);
          }}
          placeholder="Search order, product, region, customer…"
          className="w-full sm:w-72"
        />
        <PillSelect
          label="Sort"
          value={sort}
          onChange={(v) => {
            setSort(v);
            setPage(0);
          }}
          options={[
            { value: "newest", label: "Newest" },
            { value: "oldest", label: "Oldest" },
            { value: "amount", label: "Highest total" },
          ]}
        />
        <GhostButton onClick={exportCsv} disabled={!rows.length} className="ml-auto">
          <Download className="h-4 w-4" />
          Export
        </GhostButton>
      </div>

      {res.isLoading ? (
        <Glass className="p-6"><Loading label="Loading orders…" /></Glass>
      ) : res.isError ? (
        <Glass className="p-6"><ErrorState error={res.error} onRetry={() => void res.refetch()} /></Glass>
      ) : !rows.length ? (
        <Glass className="p-8"><Empty label={q ? `No orders match "${q}"` : "No orders found in this dataset"} /></Glass>
      ) : (
        <Glass className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="border-b border-glass-border bg-surface/85 text-left font-mono text-[11px] uppercase tracking-[0.09em] text-muted-foreground">
                  <th className="py-3.5 pl-5 pr-4">{data?.has_order_id ? "Order ID" : "Row"}</th>
                  <th className="py-3.5 pr-4">Date</th>
                  <th className="py-3.5 pr-4">Product / Category</th>
                  <th className="py-3.5 pr-4">Region</th>
                  <th className="py-3.5 pr-4">Customer</th>
                  <th className="py-3.5 pr-4 text-right">Qty</th>
                  <th className="py-3.5 pr-5 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.order_id}
                    onClick={() => setOpen(r)}
                    className="group cursor-pointer border-t border-border/60 transition-colors hover:bg-accent/70"
                  >
                    <td className="py-3.5 pl-5 pr-4 font-mono text-[12.5px] font-medium text-ember">
                      <span className="inline-flex items-center gap-1">
                        #{r.order_id}
                        <ArrowUpRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 font-mono text-[12px] text-muted-foreground">{r.date ? fmtDate(r.date) : "—"}</td>
                    <td className="max-w-[260px] py-3.5 pr-4">
                      <div className="truncate font-medium text-foreground">{r.product ?? r.category ?? "—"}</div>
                      {r.product && r.category && <div className="truncate text-[12px] text-muted-foreground">{r.category}</div>}
                    </td>
                    <td className="py-3.5 pr-4 text-muted-foreground">{r.region ?? r.country ?? "—"}</td>
                    <td className="py-3.5 pr-4 text-muted-foreground">{r.customer_name ?? r.customer_id ?? "—"}</td>
                    <td className="num py-3.5 pr-4 text-right font-mono text-[12.5px]">{r.qty != null ? fmtNum(r.qty) : "—"}</td>
                    <td className="num py-3.5 pr-5 text-right font-semibold text-foreground">{r.total != null ? fmtNum(r.total) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-glass-border bg-surface/50 px-5 py-3 font-mono text-xs text-muted-foreground">
              <span>Page {page + 1} of {totalPages} · {data?.total.toLocaleString()} total</span>
              <div className="flex gap-2 font-sans">
                <GhostButton className="h-8 px-3 text-xs" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</GhostButton>
                <GhostButton className="h-8 px-3 text-xs" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</GhostButton>
              </div>
            </div>
          )}
        </Glass>
      )}

      <Drawer
        open={!!open}
        onOpenChange={(v) => { if (!v) setOpen(null); }}
        title={open ? `Order #${open.order_id}` : "Order"}
        description={open?.date ? fmtDate(open.date) : undefined}
      >
        {open && (
          <div className="space-y-4">
            <Glass className="bg-surface/90 p-5">
              <div className="flex items-center justify-between">
                <span className="mono-eyebrow text-muted-foreground">Order total</span>
                <StatusPill tone="ok" dot>{open.lines} line{open.lines === 1 ? "" : "s"}</StatusPill>
              </div>
              <LedNumber text={open.total != null ? fmtNum(open.total) : "—"} label="Order total" className="mt-3 text-[44px]" />
              {avgOrder != null && open.total != null && avgOrder > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{(open.total / avgOrder).toFixed(1)}×</span> the average order ({fmtNum(avgOrder)})
                </p>
              )}
            </Glass>
            <Glass className="space-y-2.5 p-4 text-sm">
              {(open.customer_name || open.customer_id) && (
                <div className="flex items-center gap-2.5"><User className="h-4 w-4 text-ember" /><span>{open.customer_name ?? open.customer_id}</span></div>
              )}
              {(open.region || open.country) && (
                <div className="flex items-center gap-2.5"><MapPin className="h-4 w-4 text-ember" /><span>{[open.region, open.country].filter(Boolean).join(", ")}</span></div>
              )}
              {open.payment_method && (
                <div className="flex items-center gap-2.5"><ShoppingBag className="h-4 w-4 text-ember" /><span>{open.payment_method}</span></div>
              )}
              {(open.product || open.region || open.country) && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {open.product && (
                    <GhostButton className="h-8 px-3 text-xs" onClick={() => { applyChip(open.product!); setOpen(null); }}>
                      <Filter className="h-3 w-3" /> Filter by product
                    </GhostButton>
                  )}
                  {(open.region || open.country) && (
                    <GhostButton className="h-8 px-3 text-xs" onClick={() => { applyChip((open.region ?? open.country)!); setOpen(null); }}>
                      <Filter className="h-3 w-3" /> Filter by region
                    </GhostButton>
                  )}
                </div>
              )}
            </Glass>
            {open.items.length > 0 && (
              <Glass className="p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Package className="h-4 w-4 text-ember" />Items</div>
                <ul className="divide-y divide-border text-sm">
                  {open.items.map((it, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{it.product ?? "Item"}</div>
                        <div className="font-mono text-[11.5px] text-muted-foreground">{[it.category, it.qty != null ? `Qty ${it.qty}` : null].filter(Boolean).join(" · ")}</div>
                      </div>
                      <span className="num font-semibold">{it.revenue != null ? fmtNum(it.revenue) : "—"}</span>
                    </li>
                  ))}
                </ul>
              </Glass>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
