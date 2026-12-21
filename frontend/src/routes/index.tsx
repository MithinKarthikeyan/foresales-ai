import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bot, Boxes, CalendarDays, Database, FileDown, Gauge as GaugeIcon, Layers,
  MapPin, RefreshCw, Search, ShoppingBag, Sparkles, Store, TrendingUp, Truck, Wallet,
} from "lucide-react";
import { usePulse, useProducts, useRegions } from "@/hooks/use-store";
import { STATUS_TONE, tileClass } from "@/lib/store-ui";
import { api, type StatusGroup } from "@/services/api";
import { Reveal } from "@/components/foresales/motion";
import { ThreeOrFallback } from "@/components/foresales/three/Gate";
import { StoreError, isOutdatedBackend, Kpi, Panel, Loading, ErrorState, Empty, GhostButton, Segmented, DataTable, DataNotice, StatusPill, IconChip, Glass, type Tone } from "@/components/foresales/ui";
import { LedNumber } from "@/components/foresales/Led";
import { TickTimeline, Waveform, Gauge, GAUGE_COLORS } from "@/components/foresales/decor";
import { OnDarkCtx, useHeroAnchor } from "@/components/foresales/hero";
import { TrendChart, CategoryBars, Donut, WeeklyStack } from "@/components/foresales/charts";
import { useCategories, useCategoryWeekly, useHealth, useLeaderboard, useSummary, useTrends, useDatasetKey, useExcludedDates, useNextDaysForecast as useOverviewForecast, HORIZON, FAV_SERIES, type FRow } from "@/hooks/use-foresales";
import { fmtCompact2, fmtDate, fmtMoney, fmtNum, downloadCsv, pctChange, shortDate } from "@/lib/format";
import { forecastTone, gaugeScale, weeklyAttention, type Trend } from "@/lib/overview";
import { cn } from "@/lib/utils";

const Terrain = lazy(() => import("@/components/foresales/three/Terrain"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Overview — ForeSales" },
      { name: "description", content: "Sales intelligence overview: KPIs, forecast, model accuracy and categories that need attention." },
      { property: "og:title", content: "ForeSales — Sales Intelligence Overview" },
      { property: "og:description", content: "Understand performance. Anticipate demand. Make smarter decisions." },
    ],
  }),
  component: Overview,
});

const RANGES = [{ value: "all", label: "All" }, { value: "90", label: "90D" }, { value: "30", label: "30D" }] as const;
const TREND_TONE: Record<Trend, Tone> = { Falling: "danger", Watch: "warn", Stable: "neutral", Rising: "ok" };
const weekday = (s: string) => { const d = new Date(s); return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-IN", { weekday: "short" }); };

function Overview() {
  const qc = useQueryClient();
  const health = useHealth();
  const summary = useSummary();
  const trends = useTrends();
  const cats = useCategories();
  const dataset = useDatasetKey();
  const weekly = useCategoryWeekly();
  const pulse = usePulse(dataset === "amazon");
  const board = useLeaderboard();
  const forecast = useOverviewForecast(dataset);
  const [range, setRange] = useState<"all" | "90" | "30">("all");
  const fav = dataset === "favorita";
  /** Amazon sales are rupees; Favorita sales are unit counts. */
  const fmt = (n: number | null | undefined, compact = true) => (fav ? fmtNum(n, compact) : fmtMoney(n, compact));
  /** Hero LEDs: compact but with 2 decimals, so a 14-day total of 1.01 crore does not read as "1 Cr". */
  const fmt2 = (n: number) => fmtCompact2(n, !fav);

  const s = summary.data;
  const excluded = useExcludedDates().data ?? [];
  const skip = new Set(fav ? [] : excluded.map((e) => e.date));
  const points = trends.data?.points ?? [];
  const full = points.filter((p) => !skip.has(p.label));
  const trend = useMemo(() => (range === "all" ? points : points.slice(-Number(range))), [points, range]);
  const mean = (a: { value: number }[]) => (a.length ? a.reduce((t, p) => t + p.value, 0) / a.length : null);
  const last7 = full.slice(-7), prev7 = full.slice(-14, -7);
  const delta = last7.length === 7 && prev7.length === 7 ? pctChange(mean(last7)!, mean(prev7)!) : null;
  const avgDaily = s?.average ?? mean(points);
  // Compare forecast days with the same series: total sales for Amazon, the one store/family for Favorita.
  const recentAvg = (fav ? forecast.data?.seriesAvg : mean(last7)) ?? 0;
  const worst = full.length ? full.reduce((a, b) => (b.value < a.value ? b : a)) : null;
  const best = full.length ? full.reduce((a, b) => (b.value > a.value ? b : a)) : null;

  const rows = forecast.data?.rows ?? [];
  const predictedTotal = rows.length ? rows.reduce((t, r) => t + r.predicted, 0) : null;
  const hasBand = rows.some((r) => r.lower != null && r.upper != null);

  const gauge = gaugeScale(board.data?.leaderboard ?? []);
  const fmtErr = (n: number) => (gauge?.key === "mape" ? `${n.toFixed(1)}%` : gauge?.key === "rmsle" ? n.toFixed(3) : fmtMoney(n, true));
  const beats = gauge?.chosen && gauge.danger != null ? gauge.chosen.value < gauge.danger : null;
  const bestBaseline = gauge?.models.filter((m) => !m.chosen).sort((a, b) => a.value - b.value)[0];
  const attention = weeklyAttention(weekly.data);
  const refreshing = summary.isFetching || trends.isFetching || cats.isFetching || forecast.isFetching;
  const seriesCount = fav ? (s?.raw.find(([k]) => k === "series")?.[1] as number | undefined) ?? null : null;

  const exportReport = () => { if (s) downloadCsv("foresales-summary.csv", s.raw.map(([k, v]) => ({ metric: k, value: v }))); };

  return (
    <div className="space-y-5">
      <Hero
        title={fav ? ["Favorita", "Grocery"] : ["Amazon", "Sales"]}
        icon={fav ? Store : ShoppingBag}
        subtitle={[
          points.length ? `${fmtDate(points[0]!.label)} – ${fmtDate(points.at(-1)!.label)}` : summary.isLoading || trends.isLoading ? "Loading dataset…" : "Dataset range unavailable",
          forecast.isSuccess && rows.length ? "AI forecast ready" : forecast.isLoading ? "Preparing forecast…" : "Forecast unavailable",
        ].join(" · ")}
        left={!fav && pulse.data?.daily.length ? {
          label: `Orders on ${shortDate(pulse.data.date)}`, text: String(pulse.data.orders).padStart(3, "0"), loading: false,
          ticks: pulse.data.daily.map((d) => d.orders),
          tickLabels: [shortDate(pulse.data.daily[0]!.date), "orders per day", shortDate(pulse.data.date)],
        } : {
          label: "Avg daily sales", text: avgDaily != null ? fmt2(avgDaily) : null, loading: (summary.isLoading && trends.isLoading) || (!fav && pulse.isLoading),
          ticks: full.slice(-30).map((p) => p.value),
          tickLabels: full.length ? [shortDate(full.slice(-30)[0]!.label), "last 30 days", shortDate(full.at(-1)!.label)] : ["", "", ""],
        }}
        tile={!fav && pulse.data ? { to: "/regions", icons: [MapPin, Truck, Store], text: `${pulse.data.states} states shipped` } : { to: "/analytics", icons: [CalendarDays, Database], text: points.length ? `${points.length} days of data` : "No data yet" }}
        predicted={{ text: predictedTotal != null ? fmt2(predictedTotal) : null, loading: forecast.isLoading, label: fav ? `Predicted, next ${HORIZON} days · store ${FAV_SERIES.store}, ${FAV_SERIES.family}` : `Predicted, next ${HORIZON} days` }}
        wave={{ actual: full.slice(-24).map((p) => p.value), forecast: rows.map((r) => r.predicted) }}
      />

      {health.isError && <DataNotice>Backend not reachable at the configured URL. Start your FastAPI server or update it in <Link to="/settings" className="underline">Settings</Link>.</DataNotice>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Reveal i={0}><Kpi label="Total sales" icon={Wallet} loading={summary.isLoading} value={fmt(s?.total ?? null)} hint={fav ? "Units sold, all stores" : "Sum of all eligible sales"} /></Reveal>
        <Reveal i={1}>{fav
          ? <Kpi label="Series" icon={Layers} loading={summary.isLoading} value={fmtNum(seriesCount)} hint="Store × product family" />
          : <Kpi label="Orders" icon={Database} loading={summary.isLoading && pulse.isLoading} value={fmtNum(pulse.data?.all_orders ?? s?.records ?? null)} hint={pulse.data ? "Unique order IDs" : "Eligible order rows"} />}</Reveal>
        <Reveal i={2}><Kpi label="Avg daily sales" icon={Activity} loading={summary.isLoading && trends.isLoading} value={fmt(avgDaily)} delta={delta}
          deltaLabel={skip.size ? "Last 7 full days vs the 7 before" : "Last 7 days vs the 7 before"} hint="Mean of daily totals" /></Reveal>
        <Reveal i={3}><Kpi label="Model accuracy" icon={GaugeIcon} loading={board.isLoading}
          value={gauge?.chosen ? fmtErr(gauge.chosen.value) : "—"}
          hint={!gauge?.chosen ? "No model scores" : beats ? `${gauge.key.toUpperCase()} · beats every compared model` : `${gauge.key.toUpperCase()} · a compared model scores better`} /></Reveal>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Reveal i={4}><NeedsAttention fav={fav} window={weekly.data?.window_days} loading={weekly.isLoading} error={weekly.isError ? weekly.error : null} rows={attention} fmt={fmt} /></Reveal>
        <Reveal i={5}>
          <Glass className="card-lift flex h-full flex-col p-5 md:p-6">
            <CardHead title="Forecast error" subtitle={gauge ? `Backtest ${gauge.key.toUpperCase()} · lower is better` : "Backtest score"} right={<StatusPill tone="neutral" dot>Backtest</StatusPill>} />
            {board.isLoading ? <Loading className="min-h-56" /> : board.isError ? <ErrorState error={board.error} onRetry={() => board.refetch()} /> : !gauge ? <Empty label="No leaderboard. The backend needs GET /model/leaderboard." /> : (
              <>
                <div className="relative mx-auto mt-1 w-full max-w-[340px] text-foreground">
                  <Gauge scale={gauge} format={fmtErr} />
                  <div className="absolute inset-x-0 top-[57%] text-center">
                    <LedNumber text={gauge.chosen ? fmtErr(gauge.chosen.value) : null} label={`${gauge.chosen?.label ?? "Model"} ${gauge.key}`} className="text-[34px]" />
                    <div className="mt-1 text-[12px] text-muted-foreground">{gauge.chosen?.label ?? "Saved model"}</div>
                  </div>
                </div>
                <ul className="mt-2 flex flex-wrap justify-center gap-1.5">
                  {gauge.models.filter((m) => !m.chosen).map((m, i) => (
                    <li key={m.label} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11.5px]">
                      <span className="h-2 w-2 rounded-full" style={{ background: GAUGE_COLORS[i % GAUGE_COLORS.length] }} aria-hidden />{m.label}<span className="num text-muted-foreground">{fmtErr(m.value)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 text-center">
                  {beats ? <StatusPill tone="ok">Beats every compared model</StatusPill>
                    : bestBaseline ? <StatusPill tone="danger">“{bestBaseline.label}” scores better ({fmtErr(bestBaseline.value)})</StatusPill> : null}
                </div>
              </>
            )}
          </Glass>
        </Reveal>
        <Reveal i={6}><NextDays rows={rows} loading={forecast.isLoading} error={forecast.isError ? forecast.error : null} recentAvg={recentAvg} hasBand={hasBand} fmt={fmt} fav={fav} /></Reveal>
      </div>

      {!fav && <StorePulse />}

      {!fav && (
        <Panel title="Sales terrain" subtitle="Weekly sales by category (height = sales). Drag to orbit, hover a bar for the exact figure." className="print-hide">
          {weekly.isLoading ? <Loading className="min-h-72" />
            : weekly.isError ? <ErrorState error={weekly.error} onRetry={() => weekly.refetch()} />
            : !weekly.data?.categories.length ? <Empty label="No weekly category data. The backend needs GET /sales/category-weekly." />
            : (
              <ThreeOrFallback height={400}
                summary={`3D terrain of weekly sales for ${weekly.data.categories.length} categories over ${weekly.data.weeks.length} weeks. Top category: ${weekly.data.categories[0]?.category}.`}
                scene={<Terrain data={weekly.data} />}
                fallback={<WeeklyStack weeks={weekly.data.weeks} categories={weekly.data.categories} />} />
            )}
          {weekly.data && <p className="mt-2 text-[12px] text-muted-foreground">First and last weeks are partial (dimmed in 3D). Exact weekly values are in the tooltip and in the 2D chart.</p>}
        </Panel>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Sales trend" subtitle="Daily sales totals" className="xl:col-span-2"
          action={<div className="flex items-center gap-2"><Segmented value={range} options={RANGES.map((r) => ({ ...r }))} onChange={setRange} />
            <GhostButton className="h-9 w-9 px-0" aria-label="Refresh data" onClick={() => qc.invalidateQueries()} disabled={refreshing}><RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /></GhostButton></div>}>
          {trends.isLoading ? <Loading /> : trends.isError ? <ErrorState error={trends.error} onRetry={() => trends.refetch()} /> : trend.length ? <TrendChart data={trend} height={420} /> : <Empty />}
        </Panel>
        <Panel title="Quick actions" subtitle="Best and weakest full day, then jump into a workflow">
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-ok-soft p-3"><div className="flex items-center gap-1 text-[12px] font-medium text-ok-ink"><ArrowUpRight className="h-3.5 w-3.5" aria-hidden />Best day</div><div className="num mt-1 text-[17px] font-semibold">{fmt(best?.value, false)}</div><div className="text-[12px] text-muted-foreground">{fmtDate(best?.label)}</div></div>
            <div className="rounded-2xl bg-danger-soft p-3"><div className="flex items-center gap-1 text-[12px] font-medium text-danger-ink"><ArrowDownRight className="h-3.5 w-3.5" aria-hidden />Weakest day</div><div className="num mt-1 text-[17px] font-semibold">{fmt(worst?.value, false)}</div><div className="text-[12px] text-muted-foreground">{fmtDate(worst?.label)}</div></div>
          </div>
          <div className="grid gap-2">
            {[
              { to: "/forecast", label: "Generate forecast", icon: TrendingUp, d: fav ? "LightGBM with an 80% band" : "Random forest with an 80% band" },
              { to: "/assistant", label: "Ask AI assistant", icon: Bot, d: "Google Gemini assistant" },
              { to: "/categories", label: "Explore categories", icon: Boxes, d: "Revenue ranking" },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="card-lift flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
                <IconChip icon={a.icon} className="h-9 w-9" />
                <span><span className="block text-sm font-medium">{a.label}</span><span className="text-[12px] text-muted-foreground">{a.d}</span></span>
              </Link>
            ))}
            <button onClick={exportReport} disabled={!s} className="card-lift flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left disabled:opacity-50">
              <IconChip icon={FileDown} className="h-9 w-9" />
              <span><span className="block text-sm font-medium">Export summary</span><span className="text-[12px] text-muted-foreground">Summary as CSV</span></span>
            </button>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={fav ? "Product family sales" : "Category revenue"} subtitle="Ranked by total sales" className="xl:col-span-2">
          {cats.isLoading ? <Loading /> : cats.isError ? <ErrorState error={cats.error} onRetry={() => cats.refetch()} /> : cats.data?.points.length ? <CategoryBars data={cats.data.points.slice(0, 10)} /> : <Empty />}
        </Panel>
        <Panel title="Sales distribution" subtitle="Share of the top 6">
          {cats.isLoading ? <Loading /> : cats.data?.points.length ? (
            <>
              <Donut data={cats.data.points.slice(0, 6)} />
              <ul className="mt-3 space-y-1.5 text-[12.5px]">
                {cats.data.points.slice(0, 6).map((c, i) => (
                  <li key={c.label} className="flex items-center justify-between">
                    <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: `var(--chart-${(i % 5) + 1})` }} />{c.label}</span>
                    <span className="num text-muted-foreground">{fmtNum(c.value, true)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : <Empty />}
        </Panel>
      </div>

      <Panel title="Recent days" subtitle="Latest daily totals in the dataset" action={<CalendarDays className="h-4 w-4 text-muted-foreground" />}>
        {trends.isLoading ? <Loading /> : points.length ? (
          <DataTable searchable={false} pageSize={7}
            rows={[...points].reverse().slice(0, 14).map((p) => ({ date: p.label, sales: p.value }))}
            columns={[{ key: "date", label: "Date", render: (r) => <>{fmtDate(r.date)}{skip.has(r.date) && <StatusPill tone="warn" className="ml-2">Partial day</StatusPill>}</> }, { key: "sales", label: "Sales", align: "right", render: (r) => fmt(r.sales, false) }]} />
        ) : trends.isError ? <ErrorState error={trends.error} /> : <Empty />}
      </Panel>

      <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><Sparkles className="h-3 w-3 text-ember" /> All figures come directly from your FastAPI backend. Historical dataset, not live data.</p>
    </div>
  );
}

function CardHead({ title, subtitle, right }: { title: string; subtitle: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div><h3 className="text-[15px] font-semibold tracking-tight">{title}</h3><p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p></div>
      {right}
    </div>
  );
}

type HeroLeft = { label: string; text: string | null; loading: boolean; ticks: number[]; tickLabels: [string, string, string] };
function Hero({ title, icon: Icon, subtitle, left, tile, predicted, wave }: {
  title: [string, string]; icon: React.ElementType; subtitle: string; left: HeroLeft;
  tile: { to: string; icons: React.ElementType[]; text: string };
  predicted: { text: string | null; loading: boolean; label: string }; wave: { actual: number[]; forecast: number[] };
}) {
  const ref = useHeroAnchor<HTMLElement>();
  const openPalette = () => window.dispatchEvent(new Event("foresales:palette"));
  return (
    <OnDarkCtx.Provider value={true}>
      <section ref={ref} aria-label="Overview" className="hero-scrim grid gap-8 pb-10 pt-8 text-white md:grid-cols-2 md:gap-x-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-6 lg:px-2 lg:pt-12">
        <div className="order-2 flex flex-col gap-5 lg:order-1">
          <div>
            <div className="text-[13px] font-medium text-[var(--hero-muted)]">{left.label}</div>
            {left.loading ? <div className="mt-2 h-14 w-44 animate-pulse rounded-lg bg-white/10" /> : <LedNumber text={left.text} label={`${left.label}: ${left.text ?? "not available"}`} className="mt-1 text-[52px] md:text-[64px]" />}
          </div>
          {left.ticks.length > 1 && <TickTimeline values={left.ticks} labels={left.tickLabels} className="max-w-[240px]" />}
          <div className="flex gap-2.5">
            <Link to={tile.to} className="press card-lift rounded-[18px] bg-white px-3.5 py-3 text-[#111113] shadow-lg [text-shadow:none]">
              <div className="flex items-center gap-1">{tile.icons.map((I, i) => <span key={i} className="grid h-6 w-6 place-items-center rounded-full border border-black/10"><I className="h-3 w-3 text-[#111113]/75" aria-hidden /></span>)}</div>
              <div className="mt-2 text-[13px] font-medium">{tile.text}</div>
            </Link>
            <button onClick={openPalette} className="press min-w-[104px] rounded-[18px] border border-white/10 bg-white/10 px-3.5 py-3 text-left backdrop-blur transition-colors hover:bg-white/15">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-white/15"><Search className="h-3.5 w-3.5" aria-hidden /></span>
              <span className="mt-2 block text-[13px] font-medium">Search</span>
            </button>
            <Link to="/assistant" className="press hidden min-w-[104px] rounded-[18px] border border-white/10 bg-white/10 px-3.5 py-3 text-left backdrop-blur transition-colors hover:bg-white/15 sm:block">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--ai)]"><Bot className="h-3.5 w-3.5" aria-hidden /></span>
              <span className="mt-2 block text-[13px] font-medium">Ask AI</span>
            </Link>
          </div>
        </div>

        <div className="order-1 flex flex-col items-start md:col-span-2 lg:order-2 lg:col-span-1">
          <span className="grid h-16 w-16 place-items-center rounded-full border-[3px] border-white/90 bg-[radial-gradient(circle_at_30%_25%,#FF9A4D,#D24404_60%,#8A2A00)] shadow-[0_18px_40px_-12px_rgb(255_106_19/0.7)] md:h-[76px] md:w-[76px]"><Icon className="h-7 w-7" aria-hidden /></span>
          <h1 className="mt-4 text-[54px] font-bold leading-[0.93] tracking-[-0.05em] text-white sm:text-[72px] xl:text-[100px]">{title[0]}<br />{title[1]}</h1>
          <p className="mt-4 text-[14px] text-[var(--hero-muted)]">{subtitle}</p>
        </div>

        <div className="order-3 flex flex-col justify-between gap-6 md:items-end md:text-right">
          <div>
            <div className="text-[13px] font-medium text-[var(--hero-muted)]">{predicted.label}</div>
            {predicted.loading ? <div className="mt-2 h-14 w-44 animate-pulse rounded-lg bg-white/10 md:ml-auto" /> : <LedNumber text={predicted.text} label={`${predicted.label}: ${predicted.text ?? "not available"}`} className="mt-1 text-[48px] md:text-[60px]" />}
          </div>
          {wave.actual.length > 1 && (
            <div>
              <Waveform actual={wave.actual} forecast={wave.forecast} label={`Last ${wave.actual.length} days of sales, then ${wave.forecast.length} forecast days`} />
              <div className="mt-2 flex items-center gap-3 text-[11.5px] text-[var(--hero-muted)] md:justify-end">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-[3px] rounded-full bg-white/90" />Actual</span>
                {wave.forecast.length > 0 && <span className="flex items-center gap-1.5"><span className="h-2.5 w-[3px] rounded-full bg-[var(--orange-vivid)]" />Predicted</span>}
              </div>
            </div>
          )}
        </div>
      </section>
    </OnDarkCtx.Provider>
  );
}

function NeedsAttention({ fav, window, loading, error, rows, fmt }: { fav: boolean; window?: number | undefined; loading: boolean; error: unknown; rows: ReturnType<typeof weeklyAttention>; fmt: (n: number, c?: boolean) => string }) {
  return (
    <Glass className="card-lift flex h-full flex-col p-5 md:p-6">
      <CardHead title="Needs attention" subtitle={rows[0] ? `${fav ? "Product families, all stores · " : ""}week of ${shortDate(rows[0].week)} vs the week before` : "Category changes, week on week"} right={<StatusPill tone="neutral">{fav && window ? `Last ${window} days` : "Last full week"}</StatusPill>} />
      {loading ? <Loading className="min-h-56" /> : error ? <ErrorState error={error} /> : !rows.length ? <Empty className="min-h-56" label="Not enough complete weeks to compare." /> : (
          <ul className="divide-y divide-border">
            {rows.slice(0, 5).map((r) => (
              <li key={r.category} className="flex items-center gap-3 py-2.5">
                <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-semibold", { Falling: "bg-danger-soft text-danger-ink", Watch: "bg-warn-soft text-warn-ink", Stable: "bg-muted text-foreground/70", Rising: "bg-ok-soft text-ok-ink" }[r.trend])} aria-hidden>
                  {r.category.slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">{r.category}</div>
                  <div className="num truncate text-[12px] text-muted-foreground">{fmt(r.sales)} vs {fmt(r.prev)} · {r.pct >= 0 ? "+" : ""}{r.pct.toFixed(1)}%</div>
                </div>
                <StatusPill tone={TREND_TONE[r.trend]}>{r.trend}</StatusPill>
              </li>
            ))}
          </ul>
        )}
    </Glass>
  );
}

function NextDays({ rows, loading, error, recentAvg, hasBand, fmt, fav }: { rows: FRow[]; loading: boolean; error: unknown; recentAvg: number; hasBand: boolean; fmt: (n: number, c?: boolean) => string; fav: boolean }) {
  const tone = { info: "bg-info-soft text-info-ink", danger: "bg-danger-soft text-danger-ink", neutral: "border border-border bg-card text-foreground" };
  return (
    <Glass className="card-lift flex h-full flex-col p-5 md:p-6">
      <CardHead title="Next days" subtitle={fav ? `Forecast · store ${FAV_SERIES.store}, ${FAV_SERIES.family}` : "Forecast with the 80% band"} right={<Link to="/forecast" className="rounded-full border border-border px-3 py-1 text-[12px] font-medium hover:bg-accent">Forecast studio</Link>} />
      {loading ? <Loading className="min-h-56" /> : error ? <ErrorState error={error} /> : !rows.length ? <Empty className="min-h-56" label="The forecast endpoint returned no days." /> : (
        <>
          <ol className="flex-1 space-y-2">
            {rows.slice(0, 4).map((r, i) => {
              const t = forecastTone(r.predicted, recentAvg);
              return (
                <li key={r.date} className="grid grid-cols-[44px_1fr] items-stretch gap-2">
                  <div className="pt-2 text-[12px] leading-tight text-muted-foreground"><div className="font-medium text-foreground">{weekday(r.date)}</div>{shortDate(r.date)}</div>
                  <div className={cn("relative rounded-xl px-3 py-2.5", tone[t], i === 0 && "ring-1 ring-[var(--orange-vivid)]/40")}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="num text-[14px] font-semibold">{fmt(r.predicted)}</span>
                      <span className="num text-[11.5px] opacity-80">{r.lower != null && r.upper != null ? `${fmt(r.lower)} – ${fmt(r.upper)}` : "no band"}</span>
                    </div>
                    <div className="mt-0.5 text-[11.5px] opacity-80">{t === "info" ? `Above ${fav ? "this series'" : "the"} last-7-day average` : t === "danger" ? `Below ${fav ? "this series'" : "the"} last-7-day average` : `Close to ${fav ? "this series'" : "the"} last-7-day average`}</div>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 flex items-end justify-between">
            <LedNumber text={String(rows.length)} label={`${rows.length} days forecast`} className="text-[34px]" />
            <span className="text-right text-[12px] text-muted-foreground">days forecast{hasBand ? " · 80% band" : ""}<br />Predicted, not actual sales</span>
          </div>
        </>
      )}
    </Glass>
  );
}

/** Amazon only: the three store views at a glance (top products, order status, top regions). */
function StorePulse() {
  const products = useProducts({ sort: "revenue" });
  const regions = useRegions();
  const pulse = usePulse();
  const top = products.data?.pages[0]?.rows.slice(0, 5) ?? [];
  const reg = regions.data?.rows.slice(0, 5) ?? [];
  const maxShare = Math.max(1, ...reg.map((r) => r.share ?? 0));
  const groups: { key: StatusGroup; label: string }[] = [{ key: "shipped", label: "Shipped" }, { key: "delivered", label: "Delivered" }, { key: "returned", label: "Returned" }, { key: "issue", label: "Lost or damaged" }];
  const all = useQuery({ queryKey: ["store-status-counts"], queryFn: () => api.orders({ limit: 1 }), retry: 0, staleTime: 5 * 60_000 });
  const counts = all.data?.counts;
  // Old backend without /store/*: one plain notice instead of three error cards.
  const outdated = [products.error, regions.error, pulse.error, all.error].some(isOutdatedBackend);
  if (outdated) return <StoreError error={products.error ?? regions.error ?? pulse.error ?? all.error} onRetry={() => { void products.refetch(); void regions.refetch(); void pulse.refetch(); void all.refetch(); }} />;
  const bar: Record<StatusGroup, string> = { shipped: "bg-[var(--ai)]", delivered: "bg-[#1F9D55]", returned: "bg-[#E5484D]", issue: "bg-[#F5A524]" };
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Glass className="card-lift flex flex-col p-5 md:p-6">
        <CardHead title="Top products" subtitle="Styles by revenue, whole report" right={<Link to="/products" className="press rounded-full border border-border px-3 py-1 text-[12px] font-medium hover:bg-accent">All products</Link>} />
        {products.isLoading ? <Loading className="min-h-56" /> : products.isError ? <ErrorState error={products.error} /> : (
          <ul className="divide-y divide-border">
            {top.map((p) => {
              const t = p.prev_units > 0 ? (p.recent_units / p.prev_units - 1) * 100 : null;
              return (
                <li key={p.style}>
                  <Link to="/products" search={{ style: p.style } as never} className="flex items-center gap-3 py-2.5">
                    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white", tileClass(p.category))}><ShoppingBag className="h-4 w-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{p.style}</span><span className="block truncate text-[12px] text-muted-foreground">{p.category} · {p.units.toLocaleString("en-IN")} units</span></span>
                    <span className="text-right"><span className="num block text-[13.5px] font-semibold">{fmtMoney(p.revenue, true)}</span>{t != null && <span className={cn("num block text-[11.5px]", t >= 0 ? "text-ok-ink" : "text-danger-ink")}>{t >= 0 ? "+" : ""}{t.toFixed(0)}% · 14d</span>}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Glass>

      <Glass className="card-lift flex flex-col p-5 md:p-6">
        <CardHead title="Order status" subtitle="Last status Amazon recorded, per order" right={<Link to="/orders" className="press rounded-full border border-border px-3 py-1 text-[12px] font-medium hover:bg-accent">All orders</Link>} />
        {all.isLoading ? <Loading className="min-h-56" /> : !counts ? <Empty /> : (
          <>
            <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={groups.map((g) => `${g.label} ${counts[g.key]}`).join(", ")}>
              {groups.map((g) => <span key={g.key} className={bar[g.key]} style={{ width: `${(counts[g.key] / counts.all) * 100}%` }} />)}
            </div>
            <ul className="mt-4 grid gap-2">
              {groups.map((g) => (
                <li key={g.key}>
                  <Link to="/orders" search={{ status: g.key } as never} className="flex items-center justify-between gap-2 rounded-2xl px-2 py-2 transition-colors hover:bg-muted">
                    <span className="flex items-center gap-2.5 text-[13.5px]"><span className={cn("h-2.5 w-2.5 rounded-full", bar[g.key])} />{g.label}</span>
                    <span className="flex items-center gap-2"><span className="num text-[13.5px] font-semibold">{counts[g.key].toLocaleString("en-IN")}</span><StatusPill tone={STATUS_TONE[g.key]} className="num">{((counts[g.key] / counts.all) * 100).toFixed(1)}%</StatusPill></span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex items-end justify-between pt-4">
              <LedNumber text={counts.all.toLocaleString("en-IN")} label={`${counts.all} orders`} className="text-[30px]" />
              <span className="text-right text-[12px] text-muted-foreground">orders in the report{pulse.data ? <><br />{pulse.data.orders} on {shortDate(pulse.data.date)}</> : null}</span>
            </div>
          </>
        )}
      </Glass>

      <Glass className="card-lift flex flex-col p-5 md:p-6">
        <CardHead title="Top regions" subtitle="Ship-to states by revenue" right={<Link to="/regions" className="press rounded-full border border-border px-3 py-1 text-[12px] font-medium hover:bg-accent">All regions</Link>} />
        {regions.isLoading ? <Loading className="min-h-56" /> : regions.isError ? <ErrorState error={regions.error} /> : (
          <ul className="space-y-3">
            {reg.map((r, i) => (
              <li key={r.key}>
                <Link to="/regions" search={{ state: r.state } as never} className="block rounded-2xl px-2 py-1.5 transition-colors hover:bg-muted">
                  <div className="flex items-baseline justify-between gap-2 text-[13.5px]"><span className="truncate font-semibold"><span className="num mr-2 text-muted-foreground">{i + 1}</span>{r.state}</span><span className="num text-muted-foreground">{fmtMoney(r.revenue, true)} · {r.share?.toFixed(1)}%</span></div>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full origin-left rounded-full bg-[var(--orange-vivid)]" style={{ transform: `scaleX(${(r.share ?? 0) / maxShare})` }} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Glass>
    </div>
  );
}
