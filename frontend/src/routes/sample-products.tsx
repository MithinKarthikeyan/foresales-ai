import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowDownRight, ArrowUpRight, Copy, Download, MoreHorizontal, Package, Shirt, ShoppingBag, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { StoreError, PageHeader, FilterChip, PillSelect, SearchPill, Glass, StatusPill, ErrorState, Empty, GhostButton } from "@/components/foresales/ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Drawer } from "@/components/foresales/Drawer";
import { LedNumber } from "@/components/foresales/Led";
import { PENDING_QUESTION_KEY } from "@/components/foresales/CommandPalette";
import { useDatasetKey } from "@/hooks/use-foresales";
import { useProducts } from "@/hooks/use-store";
import { downloadCsv, fmtCompact2, fmtMoney, fmtNum, shortDate } from "@/lib/format";
import { normalise } from "@/lib/overview";
import { setPrefs } from "@/lib/prefs";
import type { StoreProduct } from "@/services/api";
import { cn } from "@/lib/utils";
import { tileClass } from "@/lib/store-ui";

type Sort = "revenue" | "units" | "rising" | "falling" | "quiet";
type Search = { category?: string | undefined; q?: string | undefined; style?: string | undefined; quiet?: string | undefined; sort?: Sort | undefined };
const SORTS: Sort[] = ["revenue", "units", "rising", "falling", "quiet"];

export const Route = createFileRoute("/sample-products")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    category: typeof s["category"] === "string" && s["category"] ? s["category"] : undefined,
    q: typeof s["q"] === "string" && s["q"] ? s["q"] : undefined,
    style: typeof s["style"] === "string" && s["style"] ? s["style"] : undefined,
    quiet: s["quiet"] === "1" || s["quiet"] === 1 ? "1" : undefined,
    sort: SORTS.includes(s["sort"] as Sort) ? (s["sort"] as Sort) : undefined,
  }),
  head: () => ({ meta: [{ title: "Products — ForeSales" }, { name: "description", content: "Every style in the Amazon report with revenue, units and sizes." }] }),
  component: Products,
});


function useDebounced<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

function Products() {
  const dataset = useDatasetKey();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/sample-products" });
  const [q, setQ] = useState(search.q ?? "");
  const dq = useDebounced(q.trim());
  const sort = search.sort ?? (search.quiet ? "quiet" : "revenue");
  const amazon = dataset === "amazon";
  const products = useProducts({ category: search.category, q: dq, sort, quiet_only: !!search.quiet }, amazon);
  const first = products.data?.pages[0];
  const rows = useMemo(() => products.data?.pages.flatMap((p) => p.rows) ?? [], [products.data]);
  const set = (patch: Partial<Search>) => void navigate({ search: (p: Search) => ({ ...p, ...patch }) });
  const syncedQ = useRef(search.q ?? "");
  useEffect(() => {
    if (dq === syncedQ.current) return;
    syncedQ.current = dq;
    void navigate({ search: (s: Search) => ({ ...s, q: dq || undefined }), replace: true });
  }, [dq, navigate]);

  // Keep the first page's category counts and quiet totals even while a filter narrows the list.
  const [meta, setMeta] = useState<{ categories: { category: string; styles: number }[]; all: number; quiet: { sizes: number; styles: number; examples: string[] } } | null>(null);
  useEffect(() => { if (first) setMeta((m) => m ?? { categories: first.categories, all: first.all, quiet: first.quiet }); }, [first]);

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = products;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (!amazon) {
    return (
      <div className="space-y-5">
        <PageHeader flush eyebrow="Favorita grocery" title="Products" />
        <Glass className="p-8 text-center">
          <Package className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">Favorita has product families, not styles</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">See them on the Product categories page, or switch to the Amazon report for styles, sizes and SKUs.</p>
          <div className="mt-5 flex justify-center gap-2">
            <Link to="/categories" className="press inline-flex h-10 items-center rounded-full border border-border bg-card px-5 text-sm font-medium hover:bg-accent">Product categories</Link>
            <button onClick={() => setPrefs({ dataset: "amazon" })} className="press inline-flex h-10 items-center rounded-full bg-fire px-5 text-sm font-medium text-white">Switch to Amazon</button>
          </div>
        </Glass>
      </div>
    );
  }

  const m = meta ?? (first ? { categories: first.categories, all: first.all, quiet: first.quiet } : null);
  const win = first?.window;
  const openStyle = (style: string | undefined) => set({ style });

  return (
    <div className="space-y-5">
      <PageHeader flush
        eyebrow={m ? `${m.all.toLocaleString("en-IN")} styles in the report · grouped by style code` : products.isError ? "Products unavailable" : "Loading catalogue…"}
        title="Products"
        led={products.isError ? undefined : { label: "Sizes gone quiet", text: m ? String(m.quiet.sizes).padStart(3, "0") : null, loading: !m }} />

      <div className="flex min-w-0 flex-col gap-3 2xl:flex-row 2xl:items-center">
        <div className="no-scrollbar flex min-w-0 max-w-full gap-2 overflow-x-auto py-1" role="group" aria-label="Category">
          <FilterChip tone="ink" active={!search.category} onClick={() => set({ category: undefined })} label="All" count={m?.all} />
          {m?.categories.map((c) => <FilterChip key={c.category} tone="ink" active={search.category === c.category} onClick={() => set({ category: c.category })} label={c.category} count={c.styles} />)}
        </div>
        <div className="flex flex-wrap items-center gap-2 2xl:ml-auto">
          <SearchPill value={q} onChange={setQ} placeholder="Style code or category…" className="w-full sm:w-56" />
          <PillSelect label="Sort" value={sort} onChange={(v) => set({ sort: v })} options={[
            { value: "revenue", label: "Top revenue" }, { value: "units", label: "Most units" }, { value: "rising", label: "Rising" }, { value: "falling", label: "Falling" }, { value: "quiet", label: "Most quiet sizes" },
          ]} />
          <GhostButton disabled={!rows.length} onClick={() => { downloadCsv("foresales-products.csv", rows.map((r) => ({ style: r.style, category: r.category, revenue: r.revenue, units: r.units, orders: r.orders, skus: r.skus, avg_price: r.avg_price, recent_units: r.recent_units, prev_units: r.prev_units, quiet_sizes: r.quiet_sizes.join(" ") }))); toast.success(`Exported ${rows.length} products`); }}>
            <Download className="h-4 w-4" />Export
          </GhostButton>
        </div>
      </div>

      {m && m.quiet.sizes > 0 && (
        <div className="glass card-lift flex flex-col gap-3 rounded-[22px] border border-amber-500/25 bg-[linear-gradient(100deg,rgb(255_255_255/0.86)_0%,rgb(254_243_199/0.45)_100%)] px-4 py-3.5 text-foreground sm:flex-row sm:items-center sm:px-5 dark:bg-[linear-gradient(100deg,rgb(12_20_16/0.85)_0%,rgb(45_28_14/0.75)_100%)]">
          <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
            <span className="icon-3d grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-amber-500/25 bg-warn-soft text-warn-ink"><AlertCircle className="h-4 w-4" aria-hidden /></span>
            <p className="min-w-0 text-[13.5px] leading-snug">
              <span className="font-semibold">{m.quiet.sizes.toLocaleString("en-IN")} sizes went quiet</span>
              <span className="text-muted-foreground"> across {m.quiet.styles} styles · e.g. {m.quiet.examples.join(", ")} · sold in the {win?.days ?? 14} days before, no orders in the last {win?.days ?? 14}{win ? ` (to ${shortDate(win.end)})` : ""}. No stock data in the report, so check stock before restocking.</span>
            </p>
          </div>
          <button onClick={() => set({ quiet: search.quiet ? undefined : "1", sort: undefined })} className="press inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-fire px-5 text-[13px] font-semibold text-white">
            {search.quiet ? "Show all" : "Review"}
          </button>
        </div>
      )}

      {products.isError ? <StoreError error={products.error} onRetry={() => void products.refetch()} /> : (
        <>
          <div className={cn("grid grid-cols-2 gap-3 transition-opacity duration-200 sm:gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5", products.isPlaceholderData && "opacity-60")}>
            {products.isLoading && Array.from({ length: 10 }, (_, i) => <div key={i} className="glass p-2.5"><div className="skeleton aspect-[4/3] rounded-[18px]" /><div className="skeleton mt-3 h-4 w-2/3" /><div className="skeleton mt-2 h-8 w-1/2" /></div>)}
            {rows.map((p, i) => <ProductCard key={p.style} p={p} i={i} onOpen={() => openStyle(p.style)} />)}
          </div>
          {!products.isLoading && !rows.length && <Glass><Empty label={dq ? `No styles match “${dq}”` : "No styles in this view"} /></Glass>}
          <div ref={sentinel} className="flex h-12 items-center justify-center text-[12.5px] text-muted-foreground">
            {isFetchingNextPage ? "Loading more…" : hasNextPage ? `Showing ${rows.length} of ${first?.total.toLocaleString("en-IN")}` : rows.length ? `All ${rows.length.toLocaleString("en-IN")} styles shown` : ""}
          </div>
        </>
      )}

      <ProductDrawer style={search.style ?? null} fromList={rows.find((r) => r.style === search.style) ?? null} weeks={first?.weeks ?? []} onClose={() => openStyle(undefined)} />
    </div>
  );
}

function trendPct(p: StoreProduct) {
  return p.prev_units > 0 ? (p.recent_units / p.prev_units - 1) * 100 : null;
}

function ProductCard({ p, i, onOpen }: { p: StoreProduct; i: number; onOpen: () => void }) {
  const navigate = useNavigate();
  const bars = normalise(p.weekly_units, 0.08);
  const t = trendPct(p);
  const ask = () => { sessionStorage.setItem(PENDING_QUESTION_KEY, `How much revenue did ${p.category} make, and which product line should I focus on?`); void navigate({ to: "/assistant" }); };
  return (
    <article className={cn("glass card-lift group flex flex-col p-2.5", i < 10 && "row-in")} style={i < 10 ? { animationDelay: `${i * 28}ms` } : undefined}>
      <button onClick={onOpen} className={cn("relative aspect-[4/3] overflow-hidden rounded-[18px] text-left text-white", tileClass(p.category))} aria-label={`Open ${p.style}`}>
        <span className="absolute left-2.5 top-2.5 max-w-[calc(100%-5.5rem)] truncate rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-medium backdrop-blur-sm sm:left-3 sm:top-3">{p.category}</span>
        {t != null && <span className={cn("absolute right-2.5 top-2.5 inline-flex items-center gap-0.5 sm:right-3 sm:top-3 rounded-full px-2 py-1 text-[11px] font-semibold", t >= 0 ? "bg-white text-[#1F7A3F]" : "bg-black/35 text-white")}>{t >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(t).toFixed(0)}%</span>}
        <Shirt className="absolute left-1/2 top-[48%] h-9 w-9 sm:top-[44%] sm:h-12 sm:w-12 -translate-x-1/2 -translate-y-1/2 opacity-90 drop-shadow-[0_10px_20px_rgb(0_0_0/0.25)] transition-transform duration-500 ease-[var(--ease-out)] group-hover:-translate-y-[60%] group-hover:scale-110" strokeWidth={1.4} aria-hidden />
        <span className="absolute inset-x-3 bottom-3 flex h-8 items-end gap-[3px]" aria-hidden>
          {bars.map((v, k) => <span key={k} className="flex-1 rounded-full bg-white/75" style={{ height: `${Math.round(v * 100)}%` }} />)}
        </span>
      </button>
      <div className="flex flex-1 flex-col px-1.5 pb-1 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><h3 className="truncate text-[14.5px] font-semibold">{p.style}</h3><p className="truncate text-[12px] text-muted-foreground">{p.skus} SKU{p.skus === 1 ? "" : "s"} · {p.avg_price != null ? `avg ${fmtMoney(p.avg_price)}` : "—"}</p></div>
          <DropdownMenu>
            <DropdownMenuTrigger className="press -mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`More for ${p.style}`}><MoreHorizontal className="h-4 w-4" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52 rounded-2xl p-1.5">
              <DropdownMenuItem className="rounded-lg" onSelect={onOpen}><Package className="mr-2 h-4 w-4" />Details</DropdownMenuItem>
              <DropdownMenuItem asChild className="rounded-lg"><Link to="/sample-orders" search={{ q: p.style } as never}><ShoppingBag className="mr-2 h-4 w-4" />View orders</Link></DropdownMenuItem>
              <DropdownMenuItem className="rounded-lg" onSelect={() => { void navigator.clipboard.writeText(p.style); toast.success("Style code copied"); }}><Copy className="mr-2 h-4 w-4" />Copy style code</DropdownMenuItem>
              <DropdownMenuItem className="rounded-lg" onSelect={ask}><Sparkles className="mr-2 h-4 w-4" />Ask AI about {p.category}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <LedNumber text={p.revenue != null ? fmtCompact2(p.revenue, true) : null} label={`Revenue ${fmtMoney(p.revenue)}`} className="mt-2 text-[26px]" />
        <ul className="mt-2.5 flex flex-wrap gap-1" aria-label="Units by size">
          {p.sizes.map((s) => (
            <li key={s.size} title={s.quiet ? `${s.size}: no orders in the last 14 days` : `${s.size}: ${s.units} units`}
              className={cn("rounded-md px-1.5 py-0.5 font-mono text-[10.5px]", s.quiet ? "bg-danger-soft text-danger-ink" : "bg-muted text-foreground/75")}>
              {s.size} <span className="opacity-70">{fmtNum(s.units, true)}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function ProductDrawer({ style, fromList, weeks, onClose }: { style: string | null; fromList: StoreProduct | null; weeks: string[]; onClose: () => void }) {
  // A style opened from search may not be in the loaded pages; fetch it on its own.
  const single = useProducts({ q: style ?? "", sort: "revenue" }, !!style && !fromList);
  const p = fromList ?? single.data?.pages[0]?.rows.find((r) => r.style === style) ?? null;
  const w = weeks.length ? weeks : single.data?.pages[0]?.weeks ?? [];
  const maxSize = Math.max(1, ...(p?.sizes.map((s) => s.units) ?? [1]));
  const maxWeek = Math.max(1, ...(p?.weekly_units ?? [1]));
  const t = p ? trendPct(p) : null;
  return (
    <Drawer open={!!style} onOpenChange={(v) => { if (!v) onClose(); }} title={style ? `Style ${style}` : "Style"} description={p ? `${p.category} · ${p.skus} SKUs` : undefined}>
      {!p ? (single.isLoading ? <div className="space-y-3"><div className="skeleton h-44" /><div className="skeleton h-32" /></div> : <Empty label="Style not found in the report" />) : (
        <div className="space-y-4">
          <div className={cn("relative overflow-hidden rounded-[24px] p-5 text-white", tileClass(p.category))}>
            <div className="flex items-start justify-between"><div className="text-[13px] font-medium text-white/85">Revenue, whole report</div>{t != null && <span className="rounded-full bg-white/20 px-2.5 py-1 text-[11.5px] font-semibold">{t >= 0 ? "+" : ""}{t.toFixed(0)}% last 14 days</span>}</div>
            <LedNumber text={fmtCompact2(p.revenue ?? 0, true)} label={`Revenue ${fmtMoney(p.revenue)}`} className="mt-4 text-[54px]" />
            <Shirt className="absolute -bottom-4 -right-4 h-32 w-32 opacity-20" strokeWidth={1.2} aria-hidden />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[["Units", fmtNum(p.units)], ["Orders", fmtNum(p.orders)], ["Avg price", fmtMoney(p.avg_price)], ["Last 14 days", `${p.recent_units} units`]].map(([k, v]) => (
              <div key={k} className="glass card-lift p-3.5"><div className="text-[12px] text-muted-foreground">{k}</div><div className="kpi-3d num mt-0.5 text-[17px] font-semibold">{v}</div></div>
            ))}
          </div>
          <Glass className="p-4">
            <div className="mb-3 flex items-center justify-between"><div className="text-[14px] font-semibold">Units by size</div>{p.quiet_sizes.length > 0 && <StatusPill tone="danger">{p.quiet_sizes.length} quiet</StatusPill>}</div>
            <ul className="space-y-2">
              {p.sizes.map((s) => (
                <li key={s.size} className="grid grid-cols-[44px_1fr_52px] items-center gap-2 text-[12.5px]">
                  <span className="font-mono font-medium">{s.size}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full origin-left rounded-full", s.quiet ? "bg-[#E5484D]" : "bg-[var(--orange-vivid)]")} style={{ transform: `scaleX(${s.units / maxSize})` }} /></span>
                  <span className="num text-right text-muted-foreground">{s.units}</span>
                </li>
              ))}
            </ul>
            {p.quiet_sizes.length > 0 && <p className="mt-3 text-[12px] text-muted-foreground">Red sizes sold in the 14 days before but had no orders in the last 14. The report has no stock levels.</p>}
          </Glass>
          <Glass className="p-4">
            <div className="mb-3 text-[14px] font-semibold">Units per week</div>
            <div className="flex h-28 items-end gap-1" role="img" aria-label={`Weekly units: ${p.weekly_units.join(", ")}`}>
              {p.weekly_units.map((u, k) => (
                <span key={k} className="group/bar relative flex-1">
                  <span className="block origin-bottom rounded-t-md bg-[var(--orange-vivid)]/85" style={{ height: `${Math.max(3, (u / maxWeek) * 108)}px` }} />
                  <span className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-md glass-popover border border-border px-1.5 py-0.5 text-[10.5px] text-foreground shadow-md group-hover/bar:block">{w[k] ? shortDate(w[k]!) : ""}: {u}</span>
                </span>
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{w[0] ? shortDate(w[0]) : ""}</span><span>Weeks start Monday; first and last are partial</span><span>{w.at(-1) ? shortDate(w.at(-1)!) : ""}</span></div>
          </Glass>
          <div className="grid grid-cols-2 gap-2">
            <Link to="/sample-orders" search={{ q: p.style } as never} className="press inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-fire text-[13.5px] font-medium text-white"><ShoppingBag className="h-4 w-4" />View orders</Link>
            <button onClick={() => { void navigator.clipboard.writeText(p.style); toast.success("Style code copied"); }} className="press inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-card text-[13.5px] font-medium hover:bg-accent"><Copy className="h-4 w-4" />Copy code</button>
          </div>
        </div>
      )}
    </Drawer>
  );
}
