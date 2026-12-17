import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Download, Printer, Sparkles } from "lucide-react";
import { Panel, PageHeader, Loading, ErrorState, Empty, GhostButton, FireButton } from "@/components/foresales/ui";
import { TrendChart } from "@/components/foresales/charts";
import { useCategories, useSummary, useTrends } from "@/hooks/use-foresales";
import { api, toForecast } from "@/services/api";
import { downloadCsv, fmtDate, fmtMoney, fmtNum } from "@/lib/format";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Demo sales report — ForeSales" },
      { name: "description", content: "Printable sales, category and forecast reports with CSV export." },
      { property: "og:title", content: "ForeSales demo sales report" },
      { property: "og:description", content: "Generate reports from real backend responses." },
    ],
  }),
  component: Reports,
});

function Reports() {
  const s = useSummary();
  const c = useCategories();
  const t = useTrends();
  const f = useMutation({ mutationFn: async () => toForecast(await api.forecast(14)) });
  const total = (c.data?.points ?? []).reduce((a, b) => a + b.value, 0);

  return (
    <div className="space-y-5">
      <PageHeader title="Demo sales report" subtitle={`Generated ${new Date().toLocaleString()}`}>
        <GhostButton onClick={() => window.print()} className="no-print"><Printer className="h-3.5 w-3.5" /> Print</GhostButton>
      </PageHeader>

      <Panel title="Daily sales trend" subtitle="2D chart (the 3D scenes are hidden when printing)" action={<GhostButton className="no-print h-8" disabled={!t.data?.points.length} onClick={() => downloadCsv("daily-sales.csv", t.data!.points.map((p) => ({ date: p.label, sales: p.value })))}><Download className="h-3.5 w-3.5" /> CSV</GhostButton>}>
        {t.isLoading ? <Loading /> : t.isError ? <ErrorState error={t.error} onRetry={() => t.refetch()} /> : t.data?.points.length ? <TrendChart data={t.data.points} height={220} /> : <Empty />}
      </Panel>

      <Panel title="Sales Summary Report" action={<GhostButton className="no-print h-8" disabled={!s.data} onClick={() => downloadCsv("sales-summary.csv", s.data!.raw.map(([k, v]) => ({ metric: k, value: v })))}><Download className="h-3.5 w-3.5" /> CSV</GhostButton>}>
        {s.isLoading ? <Loading /> : s.isError ? <ErrorState error={s.error} /> : (
          <dl className="grid gap-4 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">Total sales</dt><dd className="num mt-1 font-medium">{fmtMoney(s.data?.total)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Records</dt><dd className="num mt-1 font-medium">{fmtNum(s.data?.records)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Avg daily</dt><dd className="num mt-1 font-medium">{fmtMoney(s.data?.average)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Best day</dt><dd className="num mt-1 font-medium">{fmtMoney(s.data?.bestDay?.value)} {s.data?.bestDay?.date && <span className="text-muted-foreground">· {fmtDate(s.data.bestDay.date)}</span>}</dd></div>
          </dl>
        )}
      </Panel>

      <Panel title="Category Revenue Report" action={<GhostButton className="no-print h-8" disabled={!c.data?.points.length} onClick={() => downloadCsv("category-revenue.csv", c.data!.points.map((p) => ({ category: p.label, revenue: p.value, share_pct: ((p.value / total) * 100).toFixed(2) })))}><Download className="h-3.5 w-3.5" /> CSV</GhostButton>}>
        {c.isLoading ? <Loading /> : c.isError ? <ErrorState error={c.error} /> : !c.data?.points.length ? <Empty /> : (
          <table className="w-full text-sm"><tbody>
            {c.data.points.map((p) => <tr key={p.label} className="border-b border-border/60 last:border-0"><td className="py-2">{p.label}</td><td className="num py-2 text-right">{fmtMoney(p.value)}</td><td className="num w-20 py-2 text-right text-muted-foreground">{((p.value / total) * 100).toFixed(1)}%</td></tr>)}
          </tbody></table>
        )}
      </Panel>

      <Panel title="14-Day Forecast Report" subtitle="Model estimates from historical data. Predicted, not actual." action={<div className="no-print flex gap-2">
        <FireButton className="h-8 px-3 text-xs" onClick={() => f.mutate()} disabled={f.isPending}><Sparkles className="h-3.5 w-3.5" />{f.isPending ? "Running…" : "Generate"}</FireButton>
        <GhostButton className="h-8" disabled={!f.data?.length} onClick={() => downloadCsv("forecast-14d.csv", f.data!.map((p) => ({ date: p.label, predicted_sales: p.value })))}><Download className="h-3.5 w-3.5" /> CSV</GhostButton>
      </div>}>
        {f.isPending ? <Loading /> : f.isError ? <ErrorState error={f.error} /> : !f.data ? <Empty label="Generate to include the forecast in this report" /> : (
          <table className="w-full text-sm"><tbody>
            {f.data.map((p) => <tr key={p.label} className="border-b border-border/60 last:border-0"><td className="py-2">{fmtDate(p.label)}</td><td className="num py-2 text-right">{fmtMoney(p.value)}</td></tr>)}
          </tbody></table>
        )}
      </Panel>
    </div>
  );
}
