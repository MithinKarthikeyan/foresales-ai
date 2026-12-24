import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Building2, Download, MapPin, ShoppingBag, Store, Truck } from "lucide-react";
import { StoreError, PageHeader, Glass, StatusPill, ErrorState, Empty, SearchPill, PillSelect, GhostButton, Panel } from "@/components/foresales/ui";
import { LedNumber } from "@/components/foresales/Led";
import { useDatasetKey } from "@/hooks/use-foresales";
import { useRegion, useRegions } from "@/hooks/use-store";
import { downloadCsv, fmtCompact2, fmtMoney, fmtNum, shortDate } from "@/lib/format";
import { normalise } from "@/lib/overview";
import { setPrefs } from "@/lib/prefs";
import type { Region } from "@/services/api";
import { cn } from "@/lib/utils";
import { tileClass } from "@/lib/store-ui";

type Search = { state?: string | undefined };
export const Route = createFileRoute("/sample-regions")({
  validateSearch: (s: Record<string, unknown>): Search => ({ state: typeof s["state"] === "string" && s["state"] ? s["state"] : undefined }),
  head: () => ({ meta: [{ title: "Regions — ForeSales" }, { name: "description", content: "Where Amazon orders ship: revenue and orders by state and city." }] }),
  component: Regions,
});

type SortKey = "revenue" | "orders" | "change";

function Regions() {
  const dataset = useDatasetKey();
  const amazon = dataset === "amazon";
  const regions = useRegions(amazon);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/sample-regions" });
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("revenue");
  const detailRef = useRef<HTMLDivElement>(null);
  const data = regions.data;
  const list = useMemo(() => {
    let r = data?.rows ?? [];
    if (q.trim()) r = r.filter((x) => `${x.state} ${x.top_city}`.toLowerCase().includes(q.trim().toLowerCase()));
    if (sort === "orders") r = [...r].sort((a, b) => b.orders - a.orders);
    if (sort === "change") r = [...r].sort((a, b) => (b.change_pct ?? -1e9) - (a.change_pct ?? -1e9));
    return r;
  }, [data, q, sort]);
  const selectedKey = search.state ? data?.rows.find((r) => r.state.toLowerCase() === search.state!.toLowerCase() || r.key === search.state!.toUpperCase())?.key : data?.rows[0]?.key;
  const selected = data?.rows.find((r) => r.key === selectedKey) ?? null;
  const maxShare = Math.max(1, ...(data?.rows.map((r) => r.share ?? 0) ?? [1]));

  if (!amazon) {
    return (
      <div className="space-y-5">
        <PageHeader flush eyebrow="Favorita grocery" title="Regions" />
        <Glass className="p-8 text-center">
          <MapPin className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">Regions come from Amazon ship-to addresses</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Favorita forecasts are per store; pick a store on the Forecast page.</p>
          <button onClick={() => setPrefs({ dataset: "amazon" })} className="press mt-5 inline-flex h-10 items-center rounded-full bg-fire px-5 text-sm font-medium text-white">Switch to Amazon</button>
        </Glass>
      </div>
    );
  }

  const top = data?.rows[0];
  return (
    <div className="space-y-5">
      <PageHeader flush
        eyebrow={data ? `${data.states} states · ${fmtMoney(data.total_revenue, true)} shipped · spellings merged` : regions.isError ? "Regions unavailable" : "Loading regions…"}
        title="Regions"
        led={regions.isError ? undefined : { label: top ? `${top.state} share` : "Top state share", text: top?.share != null ? `${top.share.toFixed(1)}%` : null, loading: regions.isLoading }} />

      {regions.isError ? <StoreError error={regions.error} onRetry={() => void regions.refetch()} /> : (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <Glass className="flex min-w-0 flex-col p-0 lg:max-h-[calc(100vh-9rem)] lg:min-h-[640px]">
            <div className="flex flex-wrap items-center gap-2 p-4 pb-3">
              <SearchPill value={q} onChange={setQ} placeholder="State or city…" className="min-w-40 flex-1" />
              <PillSelect label="Sort" value={sort} onChange={setSort} options={[{ value: "revenue", label: "Revenue" }, { value: "orders", label: "Orders" }, { value: "change", label: "Change, 14 days" }]} />
              <GhostButton className="w-10 px-0" aria-label="Export regions CSV" disabled={!data} onClick={() => data && downloadCsv("foresales-regions.csv", data.rows.map(({ key: _k, ...r }) => r))}><Download className="h-4 w-4" /></GhostButton>
            </div>
            <ol className="scroll-thin flex-1 overflow-y-auto px-2 pb-2">
              {regions.isLoading && Array.from({ length: 9 }, (_, i) => <li key={i} className="p-2"><div className="skeleton h-12" /></li>)}
              {list.map((r, i) => (
                <li key={r.key}>
                  <button onClick={() => { void navigate({ search: { state: r.state }, replace: true }); if (window.innerWidth < 1024) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} aria-current={r.key === selectedKey ? "true" : undefined}
                    className={cn(i < 12 && "row-in", "press grid w-full grid-cols-[28px_1fr_auto] items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors", r.key === selectedKey ? "bg-emerald-500/12 text-foreground ring-1 ring-emerald-500/30 font-medium" : "hover:bg-muted")}
                    style={{ animationDelay: `${Math.min(i, 14) * 20}ms` }}>
                    <span className={cn("num text-[12px] font-medium", r.key === selectedKey ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>{(data?.rows.indexOf(r) ?? i) + 1}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold">{r.state}</span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                        <span className="block h-full origin-left rounded-full bg-[var(--orange-vivid)]" style={{ transform: `scaleX(${(r.share ?? 0) / maxShare})` }} />
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="num block text-[13.5px] font-semibold">{fmtMoney(r.revenue, true)}</span>
                      <span className={cn("num block text-[11.5px]", r.key === selectedKey ? "text-foreground/75" : "text-muted-foreground")}>{r.share != null ? `${r.share.toFixed(1)}%` : "—"} · {fmtNum(r.orders, true)} orders</span>
                    </span>
                  </button>
                </li>
              ))}
              {!regions.isLoading && !list.length && <Empty label="No state matches" />}
            </ol>
          </Glass>

          <div ref={detailRef} className="order-first scroll-mt-4 lg:order-none">
            {selected ? <RegionDetailPanel r={selected} /> : regions.isLoading ? <Glass className="p-6"><div className="skeleton h-96" /></Glass> : <Glass><Empty /></Glass>}
          </div>
        </div>
      )}
      {data && <p className="text-[12px] text-muted-foreground">Ship-to states from the Amazon report, with spellings such as “Rajshthan” and “RJ” merged. Change compares the last {data.window.days} full days (to {shortDate(data.window.end)}) with the {data.window.days} before.</p>}
    </div>
  );
}

function RegionDetailPanel({ r }: { r: Region }) {
  const d = useRegion(r.key);
  const det = d.data;
  const stale = d.isPlaceholderData;
  const cats = det?.categories ?? [];
  const catTotal = cats.reduce((t, c) => t + (c.revenue ?? 0), 0);
  const weekly = det?.weekly ?? [];
  const bars = normalise(weekly.map((w) => w.revenue ?? 0), 0.06);
  const maxCity = Math.max(1, ...(det?.cities.map((c) => c.revenue ?? 0) ?? [1]));
  const ful = det?.fulfilment ?? {};
  const fulTotal = Object.values(ful).reduce((a, b) => a + b, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="card-lift relative rounded-[var(--radius)] border border-emerald-500/20 bg-[radial-gradient(115%_95%_at_100%_0%,rgb(16_185_129/0.15)_0%,rgb(56_189_248/0.08)_45%,rgb(255_255_255/0.88)_100%)] p-6 text-foreground shadow-[var(--shadow-card)] dark:bg-[radial-gradient(115%_95%_at_100%_0%,rgb(16_185_129/0.24)_0%,rgb(10_22_17/0.90)_55%,rgb(6_12_10/0.96)_100%)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground"><MapPin className="h-3.5 w-3.5 text-ember" />Ship-to state</div>
            <h2 className="mt-1 text-[32px] font-bold leading-none tracking-[-0.03em]">{r.state}</h2>
            <div className="mt-2 text-[13px] text-muted-foreground">Top city {r.top_city} · top category {r.top_category}</div>
          </div>
          {r.change_pct != null && (
            <StatusPill tone={r.change_pct >= 0 ? "ok" : "danger"} className="num">{r.change_pct >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{r.change_pct >= 0 ? "+" : ""}{r.change_pct.toFixed(1)}% · 14 days</StatusPill>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <LedNumber text={fmtCompact2(r.revenue ?? 0, true)} label={`Revenue ${fmtMoney(r.revenue)}`} className="text-[54px]" />
          <div className="flex h-16 items-end gap-[4px]" aria-hidden>
            {bars.map((v, i) => <span key={i} className="w-[4px] rounded-full bg-emerald-600/70 dark:bg-emerald-400/80" style={{ height: `${Math.round(v * 100)}%` }} />)}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[["Orders", fmtNum(r.orders)], ["Units", fmtNum(r.units)], ["Cities", fmtNum(r.cities)], ["B2B", r.b2b_pct != null ? `${r.b2b_pct.toFixed(1)}%` : "—"]].map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-border bg-surface px-3 py-2.5"><div className="text-[11.5px] text-muted-foreground">{k}</div><div className="num text-[16px] font-semibold">{v}</div></div>
          ))}
        </div>
      </div>

      <div className={cn("grid gap-4 transition-opacity duration-200 xl:grid-cols-2", stale && "opacity-50")}>
        <Panel title="Top cities" subtitle="By revenue, whole report">
          {d.isLoading ? <div className="skeleton h-56" /> : d.isError ? <ErrorState error={d.error} /> : (
            <ul className="space-y-2.5">
              {det?.cities.slice(0, 8).map((c) => (
                <li key={c.city} className="text-[13px]">
                  <div className="flex items-baseline justify-between gap-2"><span className="truncate font-medium">{c.city}</span><span className="num text-muted-foreground">{fmtMoney(c.revenue, true)}</span></div>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full origin-left rounded-full bg-[var(--ai)]" style={{ transform: `scaleX(${(c.revenue ?? 0) / maxCity})` }} /></span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Category mix" subtitle="Share of this state's revenue">
          {d.isLoading ? <div className="skeleton h-56" /> : !cats.length ? <Empty /> : (
            <>
              <div className="flex h-3 overflow-hidden rounded-full" role="img" aria-label={cats.map((c) => `${c.category} ${(((c.revenue ?? 0) / catTotal) * 100).toFixed(0)}%`).join(", ")}>
                {cats.map((c) => <span key={c.category} className={tileClass(c.category)} style={{ width: `${((c.revenue ?? 0) / catTotal) * 100}%` }} />)}
              </div>
              <ul className="mt-4 grid gap-2 text-[13px]">
                {cats.slice(0, 6).map((c) => (
                  <li key={c.category} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2"><span className={cn("h-2.5 w-2.5 rounded-full", tileClass(c.category))} />{c.category}</span>
                    <span className="num text-muted-foreground">{(((c.revenue ?? 0) / catTotal) * 100).toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
              {fulTotal > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {Object.entries(ful).map(([k, v]) => <StatusPill key={k} tone="neutral">{k === "Merchant" ? <Store className="h-3 w-3" /> : <Truck className="h-3 w-3" />}{k} {((v / fulTotal) * 100).toFixed(0)}%</StatusPill>)}
                  {r.b2b_pct != null && r.b2b_pct > 0 && <StatusPill tone="info"><Building2 className="h-3 w-3" />B2B {r.b2b_pct.toFixed(1)}%</StatusPill>}
                </div>
              )}
            </>
          )}
        </Panel>
      </div>
      <Link to="/sample-orders" search={{ state: r.state } as never} className="press inline-flex h-11 items-center justify-center gap-2 self-start rounded-full bg-fire px-5 text-[13.5px] font-medium text-white"><ShoppingBag className="h-4 w-4" />Orders shipped to {r.state}</Link>
    </div>
  );
}
