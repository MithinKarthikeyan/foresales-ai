import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
import { Cpu, Info, Layers, ShieldAlert } from "lucide-react";
import { Panel, PageHeader, Loading, Glass, ErrorState, Empty, DataTable } from "@/components/foresales/ui";
import { ThreeOrFallback } from "@/components/foresales/three/Gate";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { LeaderRow } from "@/services/api";
import type { Scores } from "@/services/api";
import { useDatasetKey, useLeaderboard, useModelCard, useModelMetrics, useSummary } from "@/hooks/use-foresales";

const Constellation = lazy(() => import("@/components/foresales/three/Constellation"));

const METRIC_HELP: Record<string, string> = {
  MAE: "Mean Absolute Error: on an average day, how far the forecast is from the real number.",
  RMSE: "Like MAE, but big misses count extra.",
  MAPE: "The average miss as a percent of real sales.",
  MASE: "The miss compared with a simple guess: below 1 means better than the guess.",
  RMSLE: "Miss measured on a log scale, so a 10% miss counts the same for small and big items.",
  Bias: "Whether forecasts run too high (positive) or too low (negative) on average.",
};

function Hint({ label }: { label: string }) {
  const text = METRIC_HELP[label];
  if (!text) return <>{label}</>;
  return <Tooltip><TooltipTrigger className="inline-flex items-center gap-1 underline decoration-dotted underline-offset-4">{label}<Info className="h-3 w-3" aria-hidden /></TooltipTrigger><TooltipContent className="max-w-60">{text}</TooltipContent></Tooltip>;
}
import { fmtDate, fmtMoney, fmtNum } from "@/lib/format";
import { gaugeScale } from "@/lib/overview";

export const Route = createFileRoute("/model")({
  head: () => ({
    meta: [
      { title: "Model Performance — ForeSales" },
      { name: "description", content: "Random Forest model details, metrics and limitations." },
      { property: "og:title", content: "ForeSales Model Performance" },
      { property: "og:description", content: "Model type, evaluation metrics, features and limitations." },
    ],
  }),
  component: Model,
});

const METHOD_LABELS: Record<string, string> = {
  saved_model: "Saved model",
  last_value: "Repeat last known day",
  same_weekday_last_week: "Same weekday last week",
  average_last_7: "Average of last 7 days",
};

const COLUMNS: { key: keyof Scores; label: string; hint: string; fmt: (n: number) => string }[] = [
  { key: "mae", label: "MAE", hint: "Mean Absolute Error — average size of a miss per day.", fmt: (n) => fmtMoney(n) },
  { key: "rmse", label: "RMSE", hint: "Root Mean Squared Error — penalises large misses more.", fmt: (n) => fmtMoney(n) },
  { key: "mape", label: "MAPE", hint: "Average miss as a share of actual sales.", fmt: (n) => `${n.toFixed(1)}%` },
];

function ScoreTable({ title, scores }: { title: string; scores: Record<string, Scores> }) {
  const best = (key: keyof Scores) => Math.min(...Object.values(scores).map((s) => s[key]));
  return (
    <div>
      <div className="mb-2 text-xs font-medium text-muted-foreground">{title}</div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border/60 text-xs text-muted-foreground">
            <th className="py-2 text-left font-normal">Method</th>
            {COLUMNS.map((c) => <th key={c.key} className="py-2 text-right font-normal"><Hint label={c.label} /></th>)}
          </tr>
        </thead>
        <tbody>
          {Object.entries(scores).map(([name, s]) => (
            <tr key={name} className="border-b border-border/60 last:border-0">
              <td className={`py-2 ${name === "saved_model" ? "font-medium" : ""}`}>{METHOD_LABELS[name] ?? name}</td>
              {COLUMNS.map((c) => <td key={c.key} className={`num py-2 text-right ${s[c.key] === best(c.key) ? "font-semibold text-ember" : ""}`}>{c.fmt(s[c.key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Leaderboard() {
  const dataset = useDatasetKey();
  const lb = useLeaderboard();
  const card = useModelCard();
  const rows = lb.data?.leaderboard ?? [];
  const favorita = dataset === "favorita";
  const errKey: "rmsle" | "mae" = favorita ? "rmsle" : "mae";
  const cols: { key: keyof LeaderRow & string; label: string; fmt: (n: number) => string }[] = favorita
    ? [{ key: "rmsle", label: "RMSLE", fmt: (n) => n.toFixed(4) }, { key: "mae", label: "MAE", fmt: (n) => fmtNum(n) }, { key: "mase", label: "MASE", fmt: (n) => n.toFixed(3) }, { key: "bias", label: "Bias", fmt: (n) => fmtNum(n) }]
    : [{ key: "mae", label: "MAE", fmt: (n) => fmtMoney(n) }, { key: "rmse", label: "RMSE", fmt: (n) => fmtMoney(n) }, { key: "mape", label: "MAPE", fmt: (n) => `${n.toFixed(1)}%` }];
  const stars = rows.filter((r) => r[errKey] != null).map((r) => ({ key: r.model, label: r.label, error: r[errKey]!, chosen: r.chosen }));
  const best = rows.length ? rows.reduce((a, b) => ((b[errKey] ?? Infinity) < (a[errKey] ?? Infinity) ? b : a)) : null;
  const chosen = rows.find((r) => r.chosen);
  const why = lb.data?.reason ?? (chosen && best ? (chosen.model === best.model ? `${chosen.label} had the lowest error in the backtest, so it is the one used.` : `${chosen.label} is the model the app uses, but ${best.label} scored a lower error in this backtest. Treat the forecast as no better than that simple guess.`) : null);
  const weights = card.data?.blend_weights ?? {};

  return (
    <Panel title="Leaderboard" subtitle={lb.data?.method ?? lb.data?.metric ?? "Models compared on the same backtest"}>
      {lb.isLoading ? <Loading className="min-h-48" /> : lb.isError ? <ErrorState error={lb.error} onRetry={() => lb.refetch()} /> : !rows.length ? <Empty label="No leaderboard returned" /> : (
        <div className="space-y-5">
          <ThreeOrFallback height={340}
            summary={`3D constellation of ${rows.length} models. Brighter stars have lower error. The chosen model, ${chosen?.label ?? "none"}, is the largest star.`}
            scene={<Constellation stars={stars} weights={weights} />}
            fallback={<p className="text-xs text-muted-foreground">The table below shows the same comparison.</p>} />
          <DataTable searchable={false} pageSize={10} rows={rows.map((r) => ({ ...r }))}
            columns={[{ key: "label", label: "Model", render: (r) => <span className={r.chosen ? "font-semibold text-ember" : ""}>{r.label}{r.chosen ? " (in use)" : ""}</span> },
              ...cols.map((c) => ({ key: c.key as keyof (typeof rows)[number] & string, label: c.label, align: "right" as const, render: (r: LeaderRow) => (r[c.key] == null ? "—" : c.fmt(r[c.key] as number)) }))]} />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{cols.map((c) => <span key={c.key}><Hint label={c.label} /></span>)}<span>Lower is better, except bias (closer to 0).</span></div>
          {why && <p className="rounded-xl border border-border bg-muted/50 p-3 text-sm"><strong>Why this model:</strong> {why}</p>}
        </div>
      )}
    </Panel>
  );
}

function Model() {
  const summary = useSummary();
  const metrics = useModelMetrics();
  const m = metrics.data;
  const board = useLeaderboard();
  const gauge = gaugeScale(board.data?.leaderboard ?? []);
  const forecast = m?.forecast["saved_model"];
  const beatsGuesses = !!m && !!forecast && Object.entries(m.forecast).every(([name, s]) => name === "saved_model" || forecast.mae <= s.mae);

  return (
    <div className="space-y-5">
      <PageHeader title="Model Performance" subtitle="How the forecasting model works and how well it predicts days it has not seen."
        led={{ text: gauge?.chosen ? (gauge.key === "mape" ? `${gauge.chosen.value.toFixed(1)}%` : gauge.chosen.value.toFixed(3)) : null, loading: board.isLoading, label: gauge ? `Backtest ${gauge.key.toUpperCase()} · lower is better` : "Backtest error" }} />
      <Leaderboard />
      <div className="grid gap-4 md:grid-cols-4">
        <Glass className="card-lift p-5"><div className="text-xs text-muted-foreground">Model</div><div className="kpi-3d mt-2 text-lg font-semibold">Random Forest Regressor</div><div className="mt-1 text-xs text-muted-foreground">scikit-learn ensemble of decision trees</div></Glass>
        {COLUMNS.map((c) => (
          <Glass key={c.key} className="card-lift p-5">
            <div className="text-xs text-muted-foreground">{c.label}</div>
            {metrics.isLoading ? <Loading className="min-h-0 justify-start" /> : <div className="kpi-3d num mt-2 text-2xl font-semibold">{forecast ? c.fmt(forecast[c.key]) : <span className="text-base text-muted-foreground">Not provided by backend</span>}</div>}
            <p className="mt-1 text-xs text-muted-foreground">{c.hint}</p>
          </Glass>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {m
          ? `Forecast error over ${m.testedOn.days} days (${fmtDate(m.testedOn.start)} – ${fmtDate(m.testedOn.end)}) that the saved model never trained on. Scores generated ${m.generatedAt ?? "at an unknown time"}.`
          : metrics.isLoading ? "" : "Scores unavailable. Run evaluate_model.py in the backend folder, then restart the backend."}
      </p>
      {m && (
        <Panel title="How it compares with simple guesses" subtitle={`Trained on ${fmtDate(m.trainedOn.start)} – ${fmtDate(m.trainedOn.end)} (${m.trainedOn.rows} days). Lower is better; the best value in each column is highlighted.`}>
          <div className="grid gap-6 lg:grid-cols-2">
            <ScoreTable title="Forecast made on the last training day, as the app does it" scores={m.forecast} />
            <ScoreTable title="One day ahead, using the real previous days" scores={m.oneStep} />
          </div>
          <ul className="mt-4 list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
            <li>This is a small test: {m.testedOn.days} days in one window, so treat the scores as rough.</li>
            {m.salesChangePct != null && <li>Average daily sales were {Math.abs(m.salesChangePct).toFixed(0)}% {m.salesChangePct < 0 ? "lower" : "higher"} than in the 7 days before the test, a shift no method here anticipated.</li>}
            <li>{beatsGuesses ? "The saved model had the lowest average miss in the forecast test." : "At least one simple guess had a lower average miss than the saved model in the forecast test."}</li>
          </ul>
        </Panel>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Feature engineering" action={<Layers className="h-4 w-4 text-ember" />}>
          <ul className="space-y-2 text-sm">
            <li><span className="text-ember">Lagged sales</span> — previous days' totals as predictors.</li>
            <li><span className="text-ember">Rolling averages</span> — smoothed recent demand windows.</li>
            <li><span className="text-ember">Calendar features</span> — day of week, month and similar signals.</li>
          </ul>
        </Panel>
        <Panel title="Limitations" action={<ShieldAlert className="h-4 w-4 text-warning" />}>
          <ul className="list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
            <li>Trained on historical data ending {summary.data?.end ? fmtDate(summary.data.end) : "June 2022"}.</li>
            <li>Recursive multi-day forecasts compound error as the horizon grows.</li>
            <li>No external drivers (promotions, holidays, pricing) unless engineered.</li>
            <li>No confidence intervals are produced by the current backend.</li>
          </ul>
        </Panel>
      </div>
      <Panel title="Training data" action={<Cpu className="h-4 w-4 text-ember" />}>
        <div className="text-sm">{fmtDate(summary.data?.start)} – {fmtDate(summary.data?.end)}</div>
        <p className="mt-2 text-xs text-muted-foreground">Actual-vs-predicted chart will appear here once the backend exposes evaluation data.</p>
      </Panel>
    </div>
  );
}
