import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, Download, MapPin, Package, Sparkles, Store, Tag, Truck, X, Building2 } from "lucide-react";
import { toast } from "sonner";
import { StoreError, PageHeader, FilterChip, PillSelect, SearchPill, Glass, StatusPill, ErrorState, Empty, DataNotice, GhostButton } from "@/components/foresales/ui";
import { Drawer } from "@/components/foresales/Drawer";
import { LedNumber } from "@/components/foresales/Led";
import { useMotionOk } from "@/components/foresales/motion";
import { useDatasetKey } from "@/hooks/use-foresales";
import { useOrder, useOrders, usePulse } from "@/hooks/use-store";
import { PENDING_QUESTION_KEY } from "@/components/foresales/CommandPalette";
import { downloadCsv, fmtDate, fmtMoney, shortDate } from "@/lib/format";
import { setPrefs } from "@/lib/prefs";
import type { StatusGroup, StoreOrder } from "@/services/api";
import { cn } from "@/lib/utils";
import { STATUS_TONE } from "@/lib/store-ui";

type Search = { status?: StatusGroup | undefined; q?: string | undefined; order?: string | undefined; state?: string | undefined };
const GROUPS: StatusGroup[] = ["shipped", "delivered", "returned", "issue"];

export const Route = createFileRoute("/sample-orders")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    status: GROUPS.includes(s["status"] as StatusGroup) ? (s["status"] as StatusGroup) : undefined,
    q: typeof s["q"] === "string" && s["q"] ? s["q"] : undefined,
    order: typeof s["order"] === "string" && s["order"] ? s["order"] : undefined,
    state: typeof s["state"] === "string" && s["state"] ? s["state"] : undefined,
  }),
  head: () => ({ meta: [{ title: "Orders — ForeSales" }, { name: "description", content: "Every Amazon order in the report: status, ship-to, items and totals." }] }),
  component: Orders,
});

const LABEL: Record<StatusGroup | "all", string> = { all: "All", shipped: "Shipped", delivered: "Delivered", returned: "Returned", issue: "Lost or damaged" };

function useDebounced<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

function Orders() {
  const dataset = useDatasetKey();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/sample-orders" });
  const status = search.status ?? "all";
  const [q, setQ] = useState(search.q ?? "");
  const dq = useDebounced(q.trim());
  const [fulfilment, setFulfilment] = useState<"all" | "amazon" | "merchant">("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "amount">("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const amazon = dataset === "amazon";
  const pulse = usePulse(amazon);
  const orders = useOrders({ status, q: dq, fulfilment, sort, state: search.state }, amazon);
  const first = orders.data?.pages[0];
  const rows = useMemo(() => orders.data?.pages.flatMap((p) => p.rows) ?? [], [orders.data]);

  const syncedQ = useRef(search.q ?? "");
  useEffect(() => {
    if (dq === syncedQ.current) return;
    syncedQ.current = dq;
    void navigate({ search: (s: Search) => ({ ...s, q: dq || undefined }), replace: true });
  }, [dq, navigate]);
  useEffect(() => { setSelected(new Set()); }, [status, dq, fulfilment, sort, search.state]);

  // Infinite scroll: load the next page when the sentinel comes into view.
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = orders;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const setStatus = (s: StatusGroup | "all") => void navigate({ search: (p: Search) => ({ ...p, status: s === "all" ? undefined : s }) });
  const openOrder = (id: string | undefined) => void navigate({ search: (p: Search) => ({ ...p, order: id }) });
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.order_id));
  const toggleAll = () => setSelected(allOn ? new Set() : new Set(rows.map((r) => r.order_id)));

  const exportRows = (list: StoreOrder[]) => {
    downloadCsv(`foresales-orders-${status}.csv`, list.map((r) => ({
      order_id: r.order_id, date: r.date, status: r.status, city: r.city, state: r.state, items: r.summary, qty: r.qty, total: r.total, fulfilment: r.fulfilment, service: r.service, b2b: r.b2b, promotion: r.promo,
    })));
    toast.success(`Exported ${list.length.toLocaleString("en-IN")} orders`);
  };

  if (!amazon) {
    return (
      <div className="space-y-5">
        <PageHeader flush eyebrow="Favorita grocery" title="Orders" />
        <Glass className="p-8 text-center">
          <Package className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">The Favorita data has no orders</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">It records daily unit sales per store and product family, not individual orders. Orders come from the Amazon report.</p>
          <button onClick={() => setPrefs({ dataset: "amazon" })} className="press mt-5 inline-flex h-10 items-center rounded-full bg-fire px-5 text-sm font-medium text-white">Switch to Amazon</button>
        </Glass>
      </div>
    );
  }

  const counts = first?.counts;
  return (
    <div className="space-y-5">
      <PageHeader flush
        eyebrow={first ? `${first.total.toLocaleString("en-IN")} ${status === "all" ? "" : `${LABEL[status].toLowerCase()} `}orders · ${fmtMoney(first.revenue, true)}${first.range ? ` · ${shortDate(first.range.first)} – ${shortDate(first.range.last)}` : ""}` : orders.isError ? "Orders unavailable" : "Loading orders…"}
        title="Orders"
        led={pulse.isError ? undefined : { label: pulse.data ? `Orders on ${shortDate(pulse.data.date)}` : "Last full day", text: pulse.data ? String(pulse.data.orders).padStart(3, "0") : null, loading: pulse.isLoading }} />

      {search.state && (
        <div className="flex items-center gap-2 text-[13px]">
          <StatusPill tone="neutral"><MapPin className="h-3 w-3" />Ship-to state: {search.state}</StatusPill>
          <button onClick={() => void navigate({ search: (p: Search) => ({ ...p, state: undefined }) })} className="press inline-flex items-center gap-1 rounded-full px-2 py-1 text-muted-foreground hover:bg-accent"><X className="h-3.5 w-3.5" />Clear</button>
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-3 2xl:flex-row 2xl:items-center">
        <div className="no-scrollbar flex min-w-0 max-w-full gap-2 overflow-x-auto py-1" role="group" aria-label="Order status">
          {(["all", ...GROUPS] as const).map((g) => (
            <FilterChip key={g} active={status === g} onClick={() => setStatus(g)} label={LABEL[g]} count={counts?.[g]} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 2xl:ml-auto">
          <SearchPill value={q} onChange={setQ} placeholder="Order ID, city, style…" className="w-full sm:w-64" />
          <PillSelect label="Fulfilment" value={fulfilment} onChange={setFulfilment} options={[{ value: "all", label: "All fulfilment" }, { value: "amazon", label: "Amazon" }, { value: "merchant", label: "Merchant" }]} />
          <PillSelect label="Sort" value={sort} onChange={setSort} options={[{ value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }, { value: "amount", label: "Highest total" }]} />
          <GhostButton onClick={() => exportRows(rows)} disabled={!rows.length}><Download className="h-4 w-4" />Export</GhostButton>
        </div>
      </div>

      {orders.isError ? <StoreError error={orders.error} onRetry={() => void orders.refetch()} /> : (
        <Glass className={cn("overflow-hidden p-0 transition-opacity duration-200", orders.isPlaceholderData && "opacity-60")}>
          {/* Desktop table */}
          <div className="hidden md:block">
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="text-left text-[12.5px] text-muted-foreground">
                  <th className="w-12 py-3.5 pl-5"><Checkbox checked={allOn} onChange={toggleAll} label="Select all loaded orders" /></th>
                  <th className="py-3.5 pr-4 font-medium">Order</th>
                  <th className="py-3.5 pr-4 font-medium">Ship to</th>
                  <th className="py-3.5 pr-4 font-medium">Items</th>
                  <th className="py-3.5 pr-4 text-right font-medium">Total</th>
                  <th className="hidden py-3.5 pr-4 font-medium lg:table-cell">Fulfilment</th>
                  <th className="py-3.5 pr-5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.isLoading && Array.from({ length: 8 }, (_, i) => (
                  <tr key={i} className="border-t border-border/70"><td colSpan={7} className="px-5 py-3"><div className="skeleton h-9 w-full" /></td></tr>
                ))}
                {rows.map((r, i) => {
                  const on = selected.has(r.order_id);
                  return (
                    <tr key={r.order_id} onClick={() => openOrder(r.order_id)} style={i < 12 ? { animationDelay: `${i * 18}ms` } : undefined}
                      className={cn(i < 12 && "row-in", "group cursor-pointer border-t border-border/70 transition-colors", on ? "bg-muted" : "hover:bg-muted/60")}>
                      <td className="py-3 pl-5" onClick={(e) => e.stopPropagation()}><Checkbox checked={on} onChange={() => toggle(r.order_id)} label={`Select order ${r.order_id}`} /></td>
                      <td className="py-3 pr-4"><div className="font-mono text-[12.5px] font-medium">#{r.order_id}</div><div className="text-[12px] text-muted-foreground">{fmtDate(r.date)}</div></td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground" title={r.fulfilment}>{r.fulfilment === "Merchant" ? <Store className="h-3.5 w-3.5" /> : <Truck className="h-3.5 w-3.5" />}</span>
                          <div className="min-w-0"><div className="truncate font-semibold">{r.city ?? "—"}</div><div className="truncate text-[12px] text-muted-foreground">{r.state}</div></div>
                        </div>
                      </td>
                      <td className="max-w-[280px] py-3 pr-4"><div className="truncate">{r.summary}</div><div className="text-[12px] text-muted-foreground">{r.qty} unit{r.qty === 1 ? "" : "s"}{r.promo ? " · promotion" : ""}{r.b2b ? " · B2B" : ""}</div></td>
                      <td className="num py-3 pr-4 text-right font-semibold">{fmtMoney(r.total)}</td>
                      <td className="hidden py-3 pr-4 lg:table-cell"><div>{r.fulfilment}</div><div className="text-[12px] text-muted-foreground">{r.service}</div></td>
                      <td className="py-3 pr-5"><StatusPill tone={STATUS_TONE[r.group]}>{r.group_label}</StatusPill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* Phone list */}
          <ul className="divide-y divide-border md:hidden">
            {orders.isLoading && Array.from({ length: 6 }, (_, i) => <li key={i} className="p-4"><div className="skeleton h-14" /></li>)}
            {rows.map((r, i) => (
              <li key={r.order_id} className={cn(i < 8 && "row-in", "flex items-start gap-3 p-4")}>
                <Checkbox checked={selected.has(r.order_id)} onChange={() => toggle(r.order_id)} label={`Select order ${r.order_id}`} />
                <button onClick={() => openOrder(r.order_id)} className="min-w-0 flex-1 text-left">
                  <div className="flex items-center justify-between gap-2"><span className="font-mono text-[12.5px] font-medium">#{r.order_id}</span><span className="num font-semibold">{fmtMoney(r.total)}</span></div>
                  <div className="mt-0.5 truncate text-[13px]">{r.city ?? "—"}, {r.state}</div>
                  <div className="mt-1 flex items-center justify-between gap-2"><span className="truncate text-[12px] text-muted-foreground">{r.summary}</span><StatusPill tone={STATUS_TONE[r.group]}>{r.group_label}</StatusPill></div>
                </button>
              </li>
            ))}
          </ul>
          {!orders.isLoading && !rows.length && <Empty label={dq ? `No orders match “${dq}”` : "No orders in this view"} />}
          <div ref={sentinel} className="flex h-14 items-center justify-center border-t border-border/70 text-[12.5px] text-muted-foreground">
            {orders.isFetchingNextPage ? "Loading more…" : orders.hasNextPage ? `Showing ${rows.length.toLocaleString("en-IN")} of ${first?.total.toLocaleString("en-IN")}` : rows.length ? `All ${rows.length.toLocaleString("en-IN")} orders shown` : ""}
          </div>
        </Glass>
      )}
      {first && <p className="text-[12px] text-muted-foreground">{first.note} “Shipped” is the last status Amazon recorded for the order.</p>}

      <BulkBar count={selected.size} onClear={() => setSelected(new Set())}
        onExport={() => exportRows(rows.filter((r) => selected.has(r.order_id)))}
        onCopy={() => { void navigator.clipboard.writeText([...selected].join("\n")); toast.success(`Copied ${selected.size} order IDs`); }} />

      <OrderDrawer id={search.order ?? null} fromList={rows.find((r) => r.order_id === search.order) ?? null} onClose={() => openOrder(undefined)} />
    </div>
  );
}

function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} onClick={onChange}
      className={cn("press grid h-[20px] w-[20px] shrink-0 place-items-center rounded-[6px] border transition-colors", checked ? "border-transparent bg-[#111113] text-white dark:bg-white dark:text-[#111113]" : "border-input bg-card hover:border-foreground/40")}>
      {checked && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
    </button>
  );
}

function BulkBar({ count, onClear, onExport, onCopy }: { count: number; onClear: () => void; onExport: () => void; onCopy: () => void }) {
  const ok = useMotionOk();
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {count > 0 && (
        <motion.div role="toolbar" aria-label="Selected orders"
          className="glass-popover fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-xl items-center gap-2 rounded-full border border-glass-border p-1.5 pl-5 text-foreground"
          initial={ok ? { y: 90, opacity: 0 } : false} animate={{ y: 0, opacity: 1 }} exit={ok ? { y: 90, opacity: 0 } : { opacity: 0 }}
          transition={{ type: "spring", stiffness: 460, damping: 36 }}>
          <span className="text-[13.5px] font-medium"><span className="num">{count}</span> selected</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button onClick={onCopy} className="press inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[13px] font-medium hover:bg-accent"><Copy className="h-4 w-4" />Copy IDs</button>
            <button onClick={onExport} className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-fire px-4 text-[13px] font-medium text-white"><Download className="h-4 w-4" />Export CSV</button>
            <button onClick={onClear} className="press grid h-10 w-10 place-items-center rounded-full hover:bg-accent" aria-label="Clear selection"><X className="h-4 w-4" /></button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function OrderDrawer({ id, fromList, onClose }: { id: string | null; fromList: StoreOrder | null; onClose: () => void }) {
  const detail = useOrder(id && !fromList ? id : null);
  const o = fromList ?? detail.data?.order ?? null;
  const navigate = useNavigate();
  const ask = (q: string) => { sessionStorage.setItem(PENDING_QUESTION_KEY, q); void navigate({ to: "/assistant" }); };
  const top = o?.items[0];
  return (
    <Drawer open={!!id} onOpenChange={(v) => { if (!v) onClose(); }} title={id ? `Order #${id}` : "Order"} description={o ? `${fmtDate(o.date)} · ${o.fulfilment} fulfilment · ${o.service}` : undefined}>
      {!o ? (detail.isError ? <ErrorState error={detail.error} /> : <div className="space-y-3"><div className="skeleton h-40" /><div className="skeleton h-24" /></div>) : (
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-[24px] border border-emerald-500/20 bg-[radial-gradient(120%_90%_at_0%_0%,rgb(16_185_129/0.14)_0%,rgb(255_255_255/0.85)_55%,rgb(241_245_249/0.90)_100%)] p-5 text-foreground shadow-[var(--shadow-card)] dark:bg-[radial-gradient(120%_90%_at_0%_0%,rgb(16_185_129/0.22)_0%,rgb(10_20_16/0.90)_60%,rgb(6_12_10/0.95)_100%)]">
            <div className="flex items-start justify-between gap-2">
              <div><div className="text-[15px] font-semibold">Order total</div><div className="text-[12.5px] text-muted-foreground">{o.lines} line{o.lines === 1 ? "" : "s"} · {o.qty} unit{o.qty === 1 ? "" : "s"}</div></div>
              <StatusPill tone={STATUS_TONE[o.group]}>{o.group_label}</StatusPill>
            </div>
            <LedNumber text={fmtMoney(o.total)} label={`Order total ${fmtMoney(o.total)}`} className="mt-5 text-[52px]" />
            <div className="mt-2 text-[12.5px] text-muted-foreground">Amazon status: {o.status}</div>
          </div>

          <Glass className="p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-muted"><MapPin className="h-4 w-4" /></span>
              <div className="min-w-0"><div className="font-semibold">{o.city ?? "—"}, {o.state}</div><div className="text-[12.5px] text-muted-foreground">{o.postal ? `PIN ${o.postal} · ` : ""}Ship-to address (the report has no customer names)</div></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <StatusPill tone="neutral">{o.fulfilment === "Merchant" ? <Store className="h-3 w-3" /> : <Truck className="h-3 w-3" />}{o.fulfilment}</StatusPill>
              <StatusPill tone="neutral">{o.service}</StatusPill>
              {o.b2b && <StatusPill tone="info"><Building2 className="h-3 w-3" />B2B</StatusPill>}
              {o.promo && <StatusPill tone="warn"><Tag className="h-3 w-3" />Promotion applied</StatusPill>}
            </div>
          </Glass>

          <Glass className="p-4">
            <div className="mb-2 text-[14px] font-semibold">Items</div>
            <ul className="divide-y divide-border">
              {o.items.map((it, i) => (
                <li key={`${it.sku}-${i}`} className="flex items-center gap-3 py-2.5">
                  <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[11px] font-bold text-white", `tile-${it.category.toLowerCase().replace(/\s+/g, "-")}`)}>{it.size}</span>
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{it.category} · {it.style}</div><div className="truncate font-mono text-[11.5px] text-muted-foreground">{it.sku} · × {it.qty}</div></div>
                  <span className="num font-semibold">{fmtMoney(it.amount)}</span>
                </li>
              ))}
            </ul>
          </Glass>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { void navigator.clipboard.writeText(o.order_id); toast.success("Order ID copied"); }} className="press inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-card text-[13.5px] font-medium hover:bg-accent"><Copy className="h-4 w-4" />Copy ID</button>
            {top && <button onClick={() => ask(`How much revenue did ${top.category} make, and how is it trending?`)} className="press inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--ai)] text-[13.5px] font-medium text-white"><Sparkles className="h-4 w-4" />Ask AI</button>}
            {top && <Link to="/sample-products" search={{ style: top.style } as never} className="press inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-card text-[13.5px] font-medium hover:bg-accent"><Package className="h-4 w-4" />Product {top.style}</Link>}
            <Link to="/sample-regions" search={{ state: o.state } as never} className="press inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-card text-[13.5px] font-medium hover:bg-accent"><MapPin className="h-4 w-4" />{o.state}</Link>
          </div>
          <DataNotice>Historical order from the Amazon report. Actions here never change the data.</DataNotice>
        </div>
      )}
    </Drawer>
  );
}
