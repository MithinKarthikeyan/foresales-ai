import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Panel, PageHeader, Loading, ErrorState, Empty, GhostButton, Segmented, DataTable, DataNotice } from "@/components/foresales/ui";
import { useCategories, useSummary, useTrends, useTopCategories } from "@/hooks/use-foresales";
import { findRows } from "@/services/api";
import { downloadCsv, fmtDate } from "@/lib/format";

export const Route = createFileRoute("/explorer")({
  head: () => ({
    meta: [
      { title: "Data Explorer — ForeSales" },
      { name: "description", content: "Browse the sales datasets exposed by the backend." },
      { property: "og:title", content: "ForeSales Data Explorer" },
      { property: "og:description", content: "Searchable, sortable tables of your sales data." },
    ],
  }),
  component: Explorer,
});

type Src = "trends" | "categories" | "top" | "summary";

function Explorer() {
  const [src, setSrc] = useState<Src>("trends");
  const trends = useTrends();
  const q = { trends, categories: useCategories(), top: useTopCategories(), summary: useSummary() }[src];
  const summary = useSummary();
  const rangeStart = summary.data?.start ?? trends.data?.points[0]?.label ?? null;
  const rangeEnd = summary.data?.end ?? trends.data?.points.at(-1)?.label ?? null;

  const rows = useMemo<Record<string, unknown>[]>(() => {
    const raw = q.data?.raw;
    if (src === "summary") return (summary.data?.raw ?? []).map(([k, v]) => ({ field: k, value: typeof v === "object" ? JSON.stringify(v) : v }));
    return findRows(raw).map((r) => (r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, unknown>) : Array.isArray(r) ? { key: r[0], value: r[1] } : { value: r }));
  }, [q.data, src, summary.data]);
  const columns = rows.length ? Object.keys(rows[0] ?? {}) : [];

  return (
    <div className="space-y-5">
      <PageHeader title="Data Explorer" subtitle="Inspect exactly what each backend endpoint returns.">
        <GhostButton disabled={!rows.length} onClick={() => downloadCsv(`${src}.csv`, rows)}><Download className="h-3.5 w-3.5" /> Export CSV</GhostButton>
      </PageHeader>
      <DataNotice>The backend exposes aggregated endpoints only — raw transaction rows are not available through the API. Dataset range: {fmtDate(rangeStart)} – {fmtDate(rangeEnd)}.</DataNotice>
      <Segmented value={src} onChange={setSrc} options={[{ value: "trends", label: "/sales/trends" }, { value: "categories", label: "/sales/categories" }, { value: "top", label: "/sales/top-categories" }, { value: "summary", label: "/sales/summary" }]} />
      <Panel title="Available columns" subtitle={`${rows.length} rows`}>
        <div className="flex flex-wrap gap-1.5">{columns.length ? columns.map((c) => <code key={c} className="rounded-md border border-glass-border bg-muted px-2 py-0.5 font-mono text-xs">{c}</code>) : <span className="text-xs text-muted-foreground">—</span>}</div>
      </Panel>
      <Panel title="Records">
        {q.isLoading ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !rows.length ? <Empty /> : (
          <DataTable pageSize={15} rows={rows} columns={columns.map((c) => ({ key: c, label: c, render: (r: Record<string, unknown>) => { const v = r[c]; return typeof v === "object" ? JSON.stringify(v) : String(v ?? "—"); } }))} />
        )}
      </Panel>
    </div>
  );
}
