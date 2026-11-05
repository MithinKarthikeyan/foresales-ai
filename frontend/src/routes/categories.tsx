import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Crown, Download } from "lucide-react";
import { Panel, PageHeader, Loading, ErrorState, Empty, GhostButton, DataTable, Glass } from "@/components/foresales/ui";
import { CategoryBars } from "@/components/foresales/charts";
import { useCategories } from "@/hooks/use-foresales";
import { downloadCsv, fmtMoney } from "@/lib/format";

export const Route = createFileRoute("/categories")({
  head: () => ({
    meta: [
      { title: "Product Categories — ForeSales" },
      { name: "description", content: "Rank and compare product categories by revenue." },
      { property: "og:title", content: "ForeSales Category Intelligence" },
      { property: "og:description", content: "Category revenue ranking, share and comparison." },
    ],
  }),
  component: Categories,
});

function Categories() {
  const cats = useCategories();
  const points = cats.data?.points ?? [];
  const total = points.reduce((s, p) => s + p.value, 0);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const ca = points.find((p) => p.label === (a || points[0]?.label));
  const cb = points.find((p) => p.label === (b || points[1]?.label));
  const rows = useMemo(() => points.map((c, i) => ({ rank: i + 1, category: c.label, revenue: c.value, share: total ? (c.value / total) * 100 : 0 })), [points, total]);
  const sel = "h-9 w-full rounded-lg border border-input bg-muted px-3 text-sm outline-none focus:border-primary/50";

  if (cats.isLoading) return <Loading className="min-h-96" />;
  if (cats.isError) return <><PageHeader title="Product Categories" /><Glass><ErrorState error={cats.error} onRetry={() => cats.refetch()} /></Glass></>;

  return (
    <div className="space-y-5">
      <PageHeader title="Product Categories" subtitle="Revenue by category, as returned by your backend.">
        <GhostButton disabled={!rows.length} onClick={() => downloadCsv("categories.csv", rows)}><Download className="h-3.5 w-3.5" /> Export CSV</GhostButton>
      </PageHeader>
      {!points.length ? <Glass><Empty /></Glass> : (
        <>
          <Glass className="relative overflow-hidden p-6 shadow-glow">
            <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-fire opacity-20 blur-3xl" />
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-ember"><Crown className="h-3.5 w-3.5" /> Highest revenue category</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight">{points[0]!.label}</div>
            <div className="num mt-1 text-sm text-muted-foreground">{fmtMoney(points[0]!.value)} · {((points[0]!.value / total) * 100).toFixed(1)}% of total</div>
          </Glass>
          <div className="grid gap-4 xl:grid-cols-5">
            <Panel title="Ranked Revenue" className="xl:col-span-3"><CategoryBars data={points} /></Panel>
            <Panel title="Compare Categories" className="xl:col-span-2">
              <div className="grid grid-cols-2 gap-2">
                <select aria-label="First category" className={sel} value={ca?.label} onChange={(e) => setA(e.target.value)}>{points.map((p) => <option key={p.label}>{p.label}</option>)}</select>
                <select aria-label="Second category" className={sel} value={cb?.label} onChange={(e) => setB(e.target.value)}>{points.map((p) => <option key={p.label}>{p.label}</option>)}</select>
              </div>
              {ca && cb && (
                <div className="mt-5 space-y-4">
                  {[ca, cb].map((c, i) => (
                    <div key={i}>
                      <div className="flex justify-between text-sm"><span>{c.label}</span><span className="num">{fmtMoney(c.value, true)}</span></div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-fire" style={{ width: `${(c.value / Math.max(ca.value, cb.value)) * 100}%` }} /></div>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">
                    {ca.value === cb.value ? "Equal revenue." : `${(ca.value > cb.value ? ca : cb).label} earned ${fmtMoney(Math.abs(ca.value - cb.value), true)} more (${((Math.max(ca.value, cb.value) / Math.min(ca.value, cb.value) - 1) * 100).toFixed(1)}% higher).`}
                  </p>
                </div>
              )}
            </Panel>
          </div>
          <Panel title="Category Revenue Table">
            <DataTable rows={rows} columns={[
              { key: "rank", label: "#" },
              { key: "category", label: "Category" },
              { key: "revenue", label: "Revenue", align: "right", render: (r) => fmtMoney(r.revenue) },
              { key: "share", label: "Share of total", align: "right", render: (r) => `${r.share.toFixed(1)}%` },
            ]} />
          </Panel>
        </>
      )}
    </div>
  );
}
