import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Cpu, Download, Sigma, Sparkles, TrendingUp } from "lucide-react";
import { Kpi, Panel, PageHeader, Loading, ErrorState, Empty, FireButton, GhostButton, Segmented, DataTable, DataNotice } from "@/components/foresales/ui";
import { ForecastChart } from "@/components/foresales/charts";
import { api, extractMetrics, toForecast } from "@/services/api";
import { useTrends } from "@/hooks/use-foresales";
import { downloadCsv, fmtDate, fmtMoney, fmtNum } from "@/lib/format";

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
  const [days, setDays] = useState(14);
  const [custom, setCustom] = useState("");
  const trends = useTrends();
  const m = useMutation({ mutationFn: async (d: number) => { const raw = await api.forecast(d); return { raw, points: toForecast(raw), metrics: extractMetrics(raw) }; } });

  const customNum = Number(custom);
  const customInvalid = custom !== "" && (!Number.isInteger(customNum) || customNum < 1 || customNum > 30);
  const horizon = custom && !customInvalid ? customNum : days;

  const pts = m.data?.points ?? [];
  const stats = useMemo(() => {
    if (!pts.length) return null;
    const total = pts.reduce((s, p) => s + p.value, 0);
    const hi = pts.reduce((a, b) => (b.value > a.value ? b : a));
    const lo = pts.reduce((a, b) => (b.value < a.value ? b : a));
    return { total, hi, lo, avg: total / pts.length };
  }, [pts]);

  const chart = useMemo(() => {
    const hist = (trends.data?.points ?? []).slice(-30).map((p) => ({ label: p.label, actual: p.value as number | undefined, predicted: undefined as number | undefined }));
    return [...hist, ...pts.map((p) => ({ label: p.label, actual: undefined, predicted: p.value }))];
  }, [trends.data, pts]);

  const lastHist = trends.data?.points.at(-1)?.label;

  return (
    <div className="space-y-5">
      <PageHeader title="Sales Forecasting" subtitle="Generate model estimates for the days following the end of your training data." />

      <DataNotice>
        <strong>Historical dataset.</strong> Training data ends {lastHist ? fmtDate(lastHist) : "in June 2022"}. Forecasts below are model estimates for the dates returned by the backend — they are not current 2026 business predictions.
      </DataNotice>

      <Panel title="Forecast Controls" subtitle="Choose a horizon between 1 and 30 days">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <div className="mb-1.5 text-xs text-muted-foreground">Horizon</div>
            <Segmented value={custom ? -1 : days} options={[1, 7, 14, 30].map((d) => ({ value: d, label: `${d}D` }))} onChange={(v) => { setDays(v); setCustom(""); }} />
          </div>
          <div>
            <label htmlFor="custom" className="mb-1.5 block text-xs text-muted-foreground">Custom (1–30)</label>
            <input id="custom" inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 21"
              className="h-9 w-28 rounded-lg border border-input bg-muted px-3 text-sm outline-none focus:border-primary/50 aria-[invalid=true]:border-primary" aria-invalid={customInvalid} />
          </div>
          <FireButton onClick={() => m.mutate(horizon)} disabled={m.isPending || customInvalid}>
            {m.isPending ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" /> : <Sparkles className="h-4 w-4" />}
            {m.isPending ? "Running model…" : `Generate ${horizon}-day forecast`}
          </FireButton>
          {pts.length > 0 && <GhostButton onClick={() => downloadCsv(`forecast-${pts.length}d.csv`, pts.map((p) => ({ date: p.label, predicted_sales: p.value })))}><Download className="h-3.5 w-3.5" /> CSV</GhostButton>}
        </div>
        {customInvalid && <p className="mt-2 text-xs text-primary">Enter a whole number between 1 and 30.</p>}
      </Panel>

      {m.isPending && <Panel title="Forecast"><Loading label="Running Random Forest predictions…" className="min-h-72" /></Panel>}
      {m.isError && <Panel title="Forecast"><ErrorState error={m.error} onRetry={() => m.mutate(horizon)} /></Panel>}
      {m.isSuccess && !pts.length && <Panel title="Forecast"><Empty label="Backend returned no predictions" /></Panel>}

      {stats && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Total Predicted" icon={Sigma} value={fmtMoney(stats.total, true)} hint={`Across ${pts.length} forecast days`} />
            <Kpi label="Highest Day" icon={ArrowUpRight} value={fmtMoney(stats.hi.value, true)} hint={fmtDate(stats.hi.label)} />
            <Kpi label="Lowest Day" icon={ArrowDownRight} value={fmtMoney(stats.lo.value, true)} hint={fmtDate(stats.lo.label)} />
            <Kpi label="Avg Predicted / Day" icon={TrendingUp} value={fmtMoney(stats.avg, true)} hint="Calculated from returned predictions" />
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Panel title="Forecast vs. Recent History" subtitle="Grey: last 30 historical days · Fire: model estimates" className="xl:col-span-2">
              <ForecastChart data={chart} />
            </Panel>
            <Panel title="Predictions" subtitle="Model estimates">
              <DataTable searchable={false} pageSize={8} rows={pts.map((p) => ({ date: p.label, predicted: p.value }))}
                columns={[{ key: "date", label: "Date", render: (r) => fmtDate(r.date) }, { key: "predicted", label: "Estimate", align: "right", render: (r) => <span className="text-fire font-medium">{fmtMoney(r.predicted)}</span> }]} />
            </Panel>
          </div>
        </>
      )}

      <Panel title="Model Information" action={<Cpu className="h-4 w-4 text-ember" />}>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">Model type</dt><dd className="mt-1">Random Forest Regressor</dd></div>
          <div><dt className="text-xs text-muted-foreground">Feature engineering</dt><dd className="mt-1">Lagged sales, rolling averages, calendar features</dd></div>
          <div><dt className="text-xs text-muted-foreground">Evaluation metrics</dt><dd className="mt-1">
            {m.data?.metrics.length ? m.data.metrics.map(([k, v]) => <span key={k} className="mr-3 num">{k.toUpperCase()}: {fmtNum(v)}</span>) : <span className="text-muted-foreground">Not supplied by backend</span>}
          </dd></div>
        </dl>
      </Panel>
    </div>
  );
}
