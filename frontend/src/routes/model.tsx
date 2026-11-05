import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Cpu, Layers, ShieldAlert } from "lucide-react";
import { Panel, PageHeader, Loading, Glass } from "@/components/foresales/ui";
import { api, extractMetrics } from "@/services/api";
import { useSummary } from "@/hooks/use-foresales";
import { fmtDate, fmtNum } from "@/lib/format";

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

function Model() {
  const summary = useSummary();
  const meta = useQuery({ queryKey: ["root-health-meta"], queryFn: async () => {
    const [r, h] = await Promise.allSettled([api.root(), api.health()]);
    return [r, h].flatMap((x) => (x.status === "fulfilled" ? extractMetrics(x.value) : []));
  }, retry: 0 });
  const metrics = [...(meta.data ?? []), ...extractMetrics(summary.data?.raw)];
  const get = (re: RegExp) => metrics.find(([k]) => re.test(k))?.[1];

  return (
    <div className="space-y-5">
      <PageHeader title="Model Performance" subtitle="How the forecasting model works and how well it fitted historical data." />
      <div className="grid gap-4 md:grid-cols-3">
        <Glass className="p-5"><div className="text-xs text-muted-foreground">Model</div><div className="mt-2 text-lg font-semibold">Random Forest Regressor</div><div className="mt-1 text-xs text-muted-foreground">scikit-learn ensemble of decision trees</div></Glass>
        {[["MAE", /(^|\.)mae$/i, "Mean Absolute Error — average size of a miss, in sales units."], ["RMSE", /rmse/i, "Root Mean Squared Error — penalises large misses more."]].map(([n, re, d]) => {
          const v = get(re as RegExp);
          return (
            <Glass key={n as string} className="p-5">
              <div className="text-xs text-muted-foreground">{n as string}</div>
              {meta.isLoading ? <Loading className="min-h-0 justify-start" /> : <div className="num mt-2 text-2xl font-semibold">{v != null ? fmtNum(v) : <span className="text-base text-muted-foreground">Not provided by backend</span>}</div>}
              <p className="mt-1 text-xs text-muted-foreground">{d as string}</p>
            </Glass>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">Metrics, when shown, are from historical training evaluation — not live performance measurements.</p>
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
