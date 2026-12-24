import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Info, Trophy } from "lucide-react";
import { PageHeader, Panel, Segmented, Loading, ErrorState, Glass, DataNotice, DataTable } from "@/components/foresales/ui";
import { Badge, DatasetGuard } from "@/components/foresales/workspace";
import { useAnomalies, useForecast, useSegments } from "@/hooks/use-workspace";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/predict")({
  head: () => ({ meta: [{ title: "Forecast & ML — ForeSales" }, { name: "description", content: "Validated forecasts, anomaly detection and customer segments." }] }),
  component: () => <DatasetGuard>{(id) => <Predict id={id} />}</DatasetGuard>,
});

type Tab = "forecast" | "anomalies" | "segments";

function Predict({ id }: { id: string }) {
  const [tab, setTab] = useState<Tab>("forecast");
  return (
    <div className="animate-rise">
      <PageHeader title="Forecast & machine learning" subtitle="Models are tested on your past data first. A forecast is only shown when there is enough history to check it.">
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: "forecast", label: "Forecast" }, { value: "anomalies", label: "Anomalies" }, { value: "segments", label: "Customer segments" }]} />
      </PageHeader>
      {tab === "forecast" && <ForecastTab id={id} />}
      {tab === "anomalies" && <AnomalyTab id={id} />}
      {tab === "segments" && <SegmentTab id={id} />}
    </div>
  );
}

function Unavailable({ reason }: { reason: string | undefined }) {
  return <Glass className="flex items-start gap-3 p-5 text-sm"><Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" /><div><div className="font-medium">Not available for this dataset</div><p className="mt-1 text-muted-foreground">{reason}</p></div></Glass>;
}

function ForecastTab({ id }: { id: string }) {
  const [days, setDays] = useState(14);
  const [tune, setTune] = useState(false);
  const q = useForecast(id, days, tune);
  if (q.isLoading) return <Loading label={tune ? "Testing and tuning models… this can take a minute" : "Testing models on your past data…"} />;
  if (q.isError || !q.data) return <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass>;
  const f = q.data;
  if (!f.available) return <Unavailable reason={f.reason} />;

  const hist = (f.history ?? []).map((h) => ({ label: h.date, actual: h.value }));
  const fc = (f.forecast ?? []).map((p) => ({ label: p.date, predicted: p.predicted, band: [p.lower, p.upper] as [number, number] }));
  const data = [...hist, ...fc];
  const c = f.chosen!;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={days} onChange={setDays} options={[7, 14, 30].map((d) => ({ value: d, label: `${d} days` }))} />
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={tune} onChange={(e) => setTune(e.target.checked)} className="accent-[var(--primary)]" /> Fine-tune models (slower)
        </label>
        {q.isFetching && <span className="text-xs text-muted-foreground">Updating…</span>}
      </div>
      {f.series_notes?.map((n) => <DataNotice key={n}>{n}</DataNotice>)}
      <Panel title="Actual vs predicted" subtitle={f.interval}>
        <ResponsiveContainer width="100%" height={320}>
          <ComposedChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} minTickGap={28} />
            <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => fmtNum(v, true)} width={56} />
            <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--glass-border)", borderRadius: 12, fontSize: 12 }} formatter={(v, n) => [Array.isArray(v) ? `${fmtNum(Number(v[0]))} – ${fmtNum(Number(v[1]))}` : fmtNum(Number(v)), n]} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Area dataKey="band" name="Likely range" stroke="none" fill="var(--ember)" fillOpacity={0.15} isAnimationActive={false} />
            <Line dataKey="actual" name="Actual (past)" stroke="var(--muted-foreground)" strokeWidth={1.8} dot={false} connectNulls />
            <Line dataKey="predicted" name="Predicted" stroke="var(--ember)" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 2.5 }} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-warning" />{f.caveat}</p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Model used" className="lg:col-span-1">
          <div className="flex items-center gap-2"><Trophy className="h-4 w-4 text-ember" /><span className="text-base font-semibold">{c.label}</span></div>
          <div className="mt-2 flex flex-wrap gap-1.5">{c.beats_baseline ? <Badge tone="ok">Beats baseline by {c.improvement_vs_best_baseline_pct}%</Badge> : <Badge tone="warn">Simple baseline used</Badge>}<Badge tone="muted">{f.folds} test windows</Badge></div>
          <p className="mt-3 text-sm text-muted-foreground">{c.reason}</p>
          {f.weights && <div className="mt-4 space-y-2"><div className="text-xs font-medium">Blend weights</div>{Object.entries(f.weights).map(([k, v]) => (
            <div key={k}><div className="flex justify-between text-xs"><span>{k}</span><span className="num text-muted-foreground">{(v * 100).toFixed(0)}%</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-fire" style={{ width: `${v * 100}%` }} /></div></div>))}</div>}
          <p className="mt-4 text-[11px] text-muted-foreground">Model choice was made on the same past windows it is scored on, so real-world error may be a little higher.</p>
        </Panel>
        <Panel title="Model leaderboard" subtitle="Scored on past windows the models had not seen. Lower is better. MASE below 1 beats “same weekday last week”." className="lg:col-span-2">
          <DataTable searchable={false} pageSize={10} rows={(f.leaderboard ?? []) as unknown as Record<string, unknown>[]} columns={[
            { key: "label", label: "Model", render: (r) => <span className={cn(r["is_baseline"] ? "text-muted-foreground" : "")}>{String(r["label"])}{r["is_baseline"] ? " (baseline)" : ""}</span> },
            { key: "mae", label: "Avg error", align: "right", render: (r) => fmtNum(r["mae"] as number) },
            { key: "smape", label: "sMAPE", align: "right", render: (r) => `${(r["smape"] as number).toFixed(1)}%` },
            { key: "mase_vs_seasonal_naive", label: "MASE", align: "right", render: (r) => (r["mase_vs_seasonal_naive"] as number).toFixed(2) },
            { key: "bias", label: "Bias", align: "right", render: (r) => fmtNum(r["bias"] as number, true) },
          ]} />
        </Panel>
      </div>
    </div>
  );
}

function AnomalyTab({ id }: { id: string }) {
  const q = useAnomalies(id);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass>;
  const a = q.data;
  if (!a.available) return <Unavailable reason={a.reason} />;
  return (
    <Panel title="Unusual sales days" subtitle={a.method}>
      {!a.anomalies?.length ? <p className="text-sm text-muted-foreground">{a.note ?? "Nothing unusual found."}</p> : (
        <DataTable searchable={false} pageSize={10} rows={a.anomalies as unknown as Record<string, unknown>[]} columns={[
          { key: "date", label: "Date" },
          { key: "direction", label: "Type", render: (r) => <Badge tone={r["direction"] === "spike" ? "ok" : "bad"}>{String(r["direction"])}</Badge> },
          { key: "actual", label: "Actual", align: "right", render: (r) => fmtNum(r["actual"] as number) },
          { key: "expected", label: "Expected", align: "right", render: (r) => fmtNum(r["expected"] as number) },
          { key: "z", label: "Strength (z)", align: "right" },
        ]} />
      )}
    </Panel>
  );
}

function SegmentTab({ id }: { id: string }) {
  const q = useSegments(id);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass>;
  const s = q.data;
  if (!s.available) return <Unavailable reason={s.reason} />;
  return (
    <Panel title={`${s.k} customer segments`} subtitle={s.method}>
      <div className="grid gap-3 md:grid-cols-2">
        {s.segments!.map((g) => (
          <Glass key={g.segment} className="card-lift p-4">
            <div className="flex items-center justify-between"><span className="font-medium">{g.segment}</span><Badge tone="fire">{g.share_of_revenue}% of revenue</Badge></div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div><dt className="text-muted-foreground">Customers</dt><dd className="num mt-0.5 text-sm">{g.customers.toLocaleString()}</dd></div>
              <div><dt className="text-muted-foreground">Avg orders</dt><dd className="num mt-0.5 text-sm">{g.avg_orders}</dd></div>
              <div><dt className="text-muted-foreground">Last bought</dt><dd className="num mt-0.5 text-sm">{Math.round(g.avg_days_since_last_purchase)}d ago</dd></div>
            </dl>
          </Glass>
        ))}
      </div>
    </Panel>
  );
}
