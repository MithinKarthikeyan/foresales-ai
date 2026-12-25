import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Info, Trophy } from "lucide-react";
import { PageHeader, Panel, Segmented, Loading, ErrorState, Glass, DataNotice, DataTable } from "@/components/foresales/ui";
import { Badge, DatasetGuard } from "@/components/foresales/workspace";
import { useForecast } from "@/hooks/use-workspace";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/predict")({
  head: () => ({ meta: [{ title: "Forecast — ForeSales" }, { name: "description", content: "Sales forecast trained and tested on your uploaded history." }] }),
  component: () => <DatasetGuard>{(id) => <Predict id={id} />}</DatasetGuard>,
});

function Predict({ id }: { id: string }) {
  const [days, setDays] = useState(14);
  const [tune, setTune] = useState(false);
  const q = useForecast(id, days, tune);

  return (
    <div className="animate-rise space-y-5">
      <PageHeader
        eyebrow="WORKSPACE · SALES FORECAST"
        title="Sales forecast"
        subtitle="Future sales estimates tested against your past data. Unusual days and customer groups live in Breakdown."
      >
        <Segmented value={days} onChange={setDays} options={[7, 14, 30].map((d) => ({ value: d, label: `${d} days` }))} />
      </PageHeader>

      {q.isLoading ? (
        <Loading label={tune ? "Testing and tuning models… this can take a minute" : "Testing models on your past data…"} />
      ) : q.isError || !q.data ? (
        <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass>
      ) : !q.data.available ? (
        <Glass className="flex items-start gap-3 p-5 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
          <div>
            <div className="font-medium">Forecast unavailable for this dataset</div>
            <p className="mt-1 text-muted-foreground">{q.data.reason}</p>
          </div>
        </Glass>
      ) : (() => {
        const f = q.data;
        const hist = (f.history ?? []).map((h) => ({ label: h.date, actual: h.value }));
        const fc = (f.forecast ?? []).map((p) => ({ label: p.date, predicted: p.predicted, band: [p.lower, p.upper] as [number, number] }));
        const data = [...hist, ...fc];
        const c = f.chosen!;
        const predictedSum = (f.forecast ?? []).reduce((s, r) => s + r.predicted, 0);

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                Expected total over the next <span className="font-semibold text-foreground">{days} days</span>:{" "}
                <span className="num font-semibold text-ember">{fmtNum(predictedSum, true)}</span>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={tune} onChange={(e) => setTune(e.target.checked)} className="accent-[var(--primary)]" /> Fine-tune models (slower)
                </label>
                {q.isFetching && <span className="text-xs text-muted-foreground">Updating…</span>}
              </div>
            </div>

            {f.series_notes?.map((n) => <DataNotice key={n}>{n}</DataNotice>)}

            <Panel title="Past sales vs future forecast" subtitle="The shaded area shows the likely range around the prediction.">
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
              <Panel title="Model selected" className="lg:col-span-1">
                <div className="flex items-center gap-2"><Trophy className="h-4 w-4 text-ember" /><span className="text-base font-semibold">{c.label}</span></div>
                <div className="mt-2 flex flex-wrap gap-1.5">{c.beats_baseline ? <Badge tone="ok">Beats simple guess by {c.improvement_vs_best_baseline_pct}%</Badge> : <Badge tone="warn">Simple baseline used</Badge>}<Badge tone="muted">{f.folds} test windows</Badge></div>
                <p className="mt-3 text-sm text-muted-foreground">{c.reason}</p>
                {f.weights && <div className="mt-4 space-y-2"><div className="text-xs font-medium">Blend weights</div>{Object.entries(f.weights).map(([k, v]) => (
                  <div key={k}><div className="flex justify-between text-xs"><span>{k}</span><span className="num text-muted-foreground">{(v * 100).toFixed(0)}%</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-fire" style={{ width: `${v * 100}%` }} /></div></div>))}</div>}
              </Panel>
              <Panel title="Accuracy comparison" subtitle="Lower error means better predictions on past test days." className="lg:col-span-2">
                <DataTable searchable={false} pageSize={10} rows={(f.leaderboard ?? []) as unknown as Record<string, unknown>[]} columns={[
                  { key: "label", label: "Model", render: (r) => <span className={cn(r["is_baseline"] ? "text-muted-foreground" : "")}>{String(r["label"])}{r["is_baseline"] ? " (baseline)" : ""}</span> },
                  { key: "mae", label: "Avg error", align: "right", render: (r) => fmtNum(r["mae"] as number) },
                  { key: "smape", label: "Error %", align: "right", render: (r) => `${(r["smape"] as number).toFixed(1)}%` },
                  { key: "mase_vs_seasonal_naive", label: "Score", align: "right", render: (r) => (r["mase_vs_seasonal_naive"] as number).toFixed(2) },
                  { key: "bias", label: "Bias", align: "right", render: (r) => fmtNum(r["bias"] as number, true) },
                ]} />
              </Panel>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
