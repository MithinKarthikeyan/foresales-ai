import { createFileRoute } from "@tanstack/react-router";
import { lazy, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Clapperboard, Copy, Cpu, Download, Sigma, Sparkles, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Kpi, Panel, PageHeader, Loading, ErrorState, Empty, FireButton, GhostButton, DataTable, DataNotice, PredictedBadge } from "@/components/foresales/ui";
import { ForecastChart, type ForecastRow } from "@/components/foresales/charts";
import { ThreeOrFallback } from "@/components/foresales/three/Gate";
import { api, extractMetrics, toForecast, type FavoritaForecast } from "@/services/api";
import { useDatasetKey, useExcludedDates, useTrends } from "@/hooks/use-foresales";
import { downloadCsv, fmtCompact2 as compact2, fmtDate, fmtMoney, fmtNum } from "@/lib/format";

const Ribbon = lazy(() => import("@/components/foresales/three/Ribbon"));

export const Route = createFileRoute("/forecast")({
  head: () => ({
    meta: [
      { title: "Sales Forecasting — ForeSales" },
      { name: "description", content: "Generate 1–30 day sales forecasts from the Random Forest model." },
      { property: "og:title", content: "ForeSales Forecasting Workstation" },
      { property: "og:description", content: "Model-estimated sales forecasts with clear data-freshness labels." },
    ],
  }),
  component: Forecast,
});

function Forecast() {
  const dataset = useDatasetKey();
  const fav = dataset === "favorita";
  const maxDays = fav ? 16 : 30;
  const [days, setDays] = useState(14);
  const [store, setStore] = useState(1);
  const [family, setFamily] = useState("GROCERY I");
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [flyKey, setFlyKey] = useState(0);
  const trends = useTrends();
  const series = useQuery({ queryKey: ["fav-series"], queryFn: () => api.favoritaSeries() as Promise<{ stores: { store_nbr: number }[]; families: string[] }>, enabled: fav, retry: 0 });
  useEffect(() => { if (days > maxDays) setDays(maxDays); }, [maxDays, days]);

  const m = useMutation({
    mutationFn: async (d: number) => {
      if (fav) {
        const raw = (await api.forecastFavorita(store, family, d)) as FavoritaForecast;
        return { points: raw.forecast.map((f) => ({ label: f.date, value: f.predicted_sales })), bands: raw.forecast.map((f) => [f.lower, f.upper] as [number, number]), history: raw.history.map((h) => ({ label: h.date, value: h.sales })), metrics: [] as [string, number][], band: raw.band };
      }
      const raw = await api.forecast(d);
      // The Amazon endpoint adds lower/upper per day (80% band from backtest misses) when the backend has one saved.
      const rows = (raw as { forecast?: { lower?: number; upper?: number }[] }).forecast ?? [];
      const hasBand = rows.length > 0 && rows.every((r) => typeof r.lower === "number" && typeof r.upper === "number");
      const interval = (raw as { interval?: { level: number; method: string } | null }).interval ?? null;
      return {
        points: toForecast(raw),
        bands: hasBand ? rows.map((r) => [r.lower!, r.upper!] as [number, number]) : null,
        history: null, metrics: extractMetrics(raw),
        band: hasBand && interval ? { level: interval.level, method: interval.method, backtest_coverage: null } : null,
      };
    },
  });

  const pts = m.data?.points ?? [];
  const bands = m.data?.bands ?? null;
  const excluded = useExcludedDates().data ?? [];
  const hist = useMemo(() => {
    const skip = new Set(excluded.map((e) => e.date));
    return (m.data?.history ?? trends.data?.points ?? []).filter((p) => !skip.has(p.label)).slice(-30);
  }, [m.data, trends.data, excluded]);
  const stats = useMemo(() => {
    if (!pts.length) return null;
    const total = pts.reduce((s, p) => s + p.value, 0);
    return { total, hi: pts.reduce((a, b) => (b.value > a.value ? b : a)), lo: pts.reduce((a, b) => (b.value < a.value ? b : a)), avg: total / pts.length };
  }, [pts]);
  const chart: ForecastRow[] = useMemo(() => [
    ...hist.map((p) => ({ label: p.label, actual: p.value })),
    ...pts.map((p, i) => ({ label: p.label, predicted: p.value, band: bands?.[i] })),
  ], [hist, pts, bands]);
  const lastHist = trends.data?.points.at(-1)?.label;
  const subject = fav ? `store ${store}, ${family}` : "total sales";

  const copySummary = async () => {
    if (!stats) return;
    const text = `ForeSales ${pts.length}-day forecast for ${subject} (PREDICTED, not actual): total ${fmtMoney(stats.total)}, average ${fmtMoney(stats.avg)} per day, highest ${fmtMoney(stats.hi.value)} on ${fmtDate(stats.hi.label)}, lowest ${fmtMoney(stats.lo.value)} on ${fmtDate(stats.lo.label)}.`;
    try { await navigator.clipboard.writeText(text); toast.success("Summary copied"); } catch { toast.error("Could not copy. Select the figures manually."); }
  };

  const select = "h-9 rounded-lg border border-input bg-muted px-3 text-sm outline-none focus:border-primary/50";
  const twoD = <ForecastChart data={chart} />;

  return (
    <div className="space-y-5">
      <PageHeader title="Forecast Studio" subtitle="Generate model estimates for the days after the end of your training data."
        led={{ text: stats ? compact2(stats.total, !fav) : m.isPending ? null : "—", loading: m.isPending, label: stats ? `Predicted total, ${pts.length} days` : "Predicted total (generate below)" }}>
        <PredictedBadge>Forecasts are predictions</PredictedBadge>
      </PageHeader>

      <DataNotice>
        {excluded.length > 0 && <span className="block pb-1">Incomplete in the data, so the forecast uses the model’s estimate for it instead: {excluded.map((e) => `${fmtDate(e.date)} (${e.reason})`).join(", ")}.</span>}
        <strong>Historical dataset.</strong> Training data ends {lastHist ? fmtDate(lastHist) : "on the last date in the data"}. Everything in blue is a model estimate for the dates returned by the backend, not actual sales.
      </DataNotice>

      <Panel title="Forecast controls" subtitle={`Choose a horizon between 1 and ${maxDays} days`}>
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-56 flex-1">
            <label htmlFor="horizon" className="mb-2 flex justify-between text-xs text-muted-foreground"><span>Horizon</span><span className="num text-foreground">{days} days</span></label>
            <input id="horizon" type="range" min={1} max={maxDays} value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-full accent-[var(--predict)]" />
          </div>
          {fav && (
            <>
              <div><label htmlFor="store" className="mb-1.5 block text-xs text-muted-foreground">Store</label>
                <select id="store" className={select} value={store} onChange={(e) => setStore(Number(e.target.value))}>{(series.data?.stores ?? [{ store_nbr: 1 }]).map((s) => <option key={s.store_nbr} value={s.store_nbr}>{s.store_nbr}</option>)}</select></div>
              <div><label htmlFor="family" className="mb-1.5 block text-xs text-muted-foreground">Product family</label>
                <select id="family" className={select} value={family} onChange={(e) => setFamily(e.target.value)}>{(series.data?.families ?? ["GROCERY I"]).map((f) => <option key={f}>{f}</option>)}</select></div>
            </>
          )}
          <FireButton onClick={() => m.mutate(days)} disabled={m.isPending}>
            {m.isPending ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" /> : <Sparkles className="h-4 w-4" aria-hidden />}
            {m.isPending ? "Running model…" : `Generate ${days}-day forecast`}
          </FireButton>
        </div>
        {fav && series.isError && <p className="mt-2 text-xs text-primary">Favorita series list unavailable ({(series.error as Error).message}). Run <code className="font-mono">python -m ml.favorita_serving</code> in the backend.</p>}
      </Panel>

      {m.isPending && <Panel title="Forecast"><Loading label="Running the model…" className="min-h-72" /></Panel>}
      {m.isError && <Panel title="Forecast"><ErrorState error={m.error} onRetry={() => m.mutate(days)} /></Panel>}
      {m.isSuccess && !pts.length && <Panel title="Forecast"><Empty label="Backend returned no predictions" /></Panel>}

      {stats && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Total predicted" icon={Sigma} value={compact2(stats.total, !fav)} numeric={stats.total} format={(n) => compact2(n, !fav)} hint={`Across ${pts.length} forecast days`} />
            <Kpi label="Highest predicted day" icon={ArrowUpRight} value={compact2(stats.hi.value, !fav)} numeric={stats.hi.value} format={(n) => compact2(n, !fav)} hint={fmtDate(stats.hi.label)} />
            <Kpi label="Lowest predicted day" icon={ArrowDownRight} value={compact2(stats.lo.value, !fav)} numeric={stats.lo.value} format={(n) => compact2(n, !fav)} hint={fmtDate(stats.lo.label)} />
            <Kpi label="Avg predicted / day" icon={TrendingUp} value={compact2(stats.avg, !fav)} numeric={stats.avg} format={(n) => compact2(n, !fav)} hint="Calculated from returned predictions" />
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Panel title="Forecast vs. recent history" subtitle={bands ? `Orange = actual, blue dashed = predicted, shaded = ${Math.round((m.data?.band?.level ?? 0.8) * 100)}% range` : "Orange = actual, blue dashed = predicted (this model gives no range)"} className="xl:col-span-2"
              action={<div className="flex items-center gap-2"><PredictedBadge />
                <div className="inline-flex rounded-lg border border-glass-border bg-muted p-0.5 text-xs" role="tablist" aria-label="Chart view">
                  {(["3d", "2d"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-md px-2.5 py-1 ${view === v ? "bg-fire text-primary-foreground" : "text-muted-foreground"}`}>{v.toUpperCase()}</button>)}
                </div></div>}>
              {view === "2d" ? twoD : (
                <>
                  <ThreeOrFallback height={380} showToggle={false}
                    summary={`3D ribbon of ${hist.length} actual days followed by ${pts.length} predicted days for ${subject}. Predicted total ${fmtMoney(stats.total)}.`}
                    scene={<Ribbon history={hist.map((h) => ({ value: h.value }))} forecast={pts.map((p, i) => ({ value: p.value, ...(bands?.[i] ? { lower: bands[i]![0], upper: bands[i]![1] } : {}) }))} flyKey={flyKey} />}
                    fallback={twoD} />
                  <div className="mt-2 flex justify-end"><GhostButton className="h-8 text-xs print-hide" onClick={() => setFlyKey((k) => k + 1)}><Clapperboard className="h-3.5 w-3.5" aria-hidden /> Fly through</GhostButton></div>
                </>
              )}
            </Panel>
            <Panel title="Predictions" subtitle="Model estimates" action={<div className="flex gap-1.5 print-hide">
              <GhostButton className="h-8 px-2.5 text-xs" onClick={() => downloadCsv(`forecast-${pts.length}d.csv`, pts.map((p, i) => ({ date: p.label, predicted_sales: p.value, ...(bands?.[i] ? { lower: bands[i]![0], upper: bands[i]![1] } : {}) })))}><Download className="h-3.5 w-3.5" aria-hidden /> CSV</GhostButton>
              <GhostButton className="h-8 px-2.5 text-xs" onClick={copySummary}><Copy className="h-3.5 w-3.5" aria-hidden /> Copy</GhostButton></div>}>
              <DataTable searchable={false} pageSize={8} rows={pts.map((p, i) => ({ date: p.label, predicted: p.value, range: bands?.[i] ? `${fmtNum(bands[i]![0], true)} – ${fmtNum(bands[i]![1], true)}` : "" }))}
                columns={[{ key: "date", label: "Date", render: (r) => fmtDate(r.date) }, { key: "predicted", label: "Predicted", align: "right", render: (r) => <span className="font-medium text-predict">{fmtMoney(r.predicted)}</span> },
                  ...(bands ? [{ key: "range" as const, label: "80% range", align: "right" as const }] : [])]} />
            </Panel>
          </div>
        </>
      )}

      <Panel title="Model information" action={<Cpu className="h-4 w-4 text-ember" aria-hidden />}>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">Model type</dt><dd className="mt-1">{fav ? "Chosen on the Model page (LightGBM / stack)" : "Random Forest Regressor"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Feature engineering</dt><dd className="mt-1">{fav ? "Lags, rolling means, promotions, holidays, calendar" : "Lagged sales, rolling averages, calendar features"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Evaluation metrics</dt><dd className="mt-1">
            {m.data?.metrics.length ? m.data.metrics.map(([k, v]) => <span key={k} className="num mr-3">{k.toUpperCase()}: {fmtNum(v)}</span>) : <span className="text-muted-foreground">See Model Performance</span>}
          </dd></div>
        </dl>
      </Panel>
    </div>
  );
}
