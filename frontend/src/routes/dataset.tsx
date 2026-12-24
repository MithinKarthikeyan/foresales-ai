import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, Segmented, Loading, ErrorState, FireButton, GhostButton, Glass, DataNotice } from "@/components/foresales/ui";
import { Badge, DatasetGuard, bytes } from "@/components/foresales/workspace";
import { useDataset, useQuality } from "@/hooks/use-workspace";
import { ws, type DatasetMeta } from "@/services/workspace";
import type { ApiError } from "@/services/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dataset")({
  head: () => ({ meta: [{ title: "Dataset — ForeSales" }, { name: "description", content: "Preview your data, confirm column mapping and review data quality." }] }),
  component: () => <DatasetGuard>{(id) => <DatasetPage id={id} />}</DatasetGuard>,
});

type Tab = "preview" | "mapping" | "quality";

function DatasetPage({ id }: { id: string }) {
  const { data: meta } = useDataset();
  const [tab, setTab] = useState<Tab>("preview");
  if (!meta) return null;
  const needsReview = Object.values(meta.mapping).some((m) => m.needs_review) || meta.detection.warnings.length > 0;
  return (
    <div className="space-y-5 animate-rise">
      <PageHeader title={meta.filename} subtitle={`${meta.rows.toLocaleString()} rows · ${meta.columns} columns · ${bytes(meta.size_bytes)}`}>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: "preview", label: "Preview" }, { value: "mapping", label: needsReview ? "Mapping •" : "Mapping" }, { value: "quality", label: "Data quality" }]} />
        <FireButton asChild><Link to="/dashboard">Open dashboard</Link></FireButton>
      </PageHeader>
      {tab === "preview" && <Preview id={id} />}
      {tab === "mapping" && <Mapping meta={meta} />}
      {tab === "quality" && <QualityTab id={id} />}
    </div>
  );
}

function Preview({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["ws-preview", id, page], queryFn: () => ws.preview(id, page), retry: 0, placeholderData: (p) => p });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass>;
  const d = q.data, pages = Math.ceil(d.total_rows / d.page_size);
  return (
    <Panel title="Data preview" subtitle="Exactly as uploaded. Nothing has been changed.">
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border bg-muted text-left text-xs text-muted-foreground">{d.columns.map((c) => <th key={c} className="whitespace-nowrap px-3 py-2.5 font-medium">{c}</th>)}</tr></thead>
          <tbody>
            {d.rows.map((r, i) => (
              <tr key={i} className="border-b border-border/60 last:border-0 hover:bg-accent/50">
                {d.columns.map((c) => <td key={c} className="max-w-56 truncate whitespace-nowrap px-3 py-2" title={r[c] ?? ""}>{r[c] ?? <span className="text-muted-foreground/60">—</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>Rows {(d.page - 1) * d.page_size + 1}–{Math.min(d.page * d.page_size, d.total_rows)} of {d.total_rows.toLocaleString()}</span>
        <div className="flex gap-1">
          <GhostButton className="h-8 px-2" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /></GhostButton>
          <GhostButton className="h-8 px-2" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="h-3.5 w-3.5" /></GhostButton>
        </div>
      </div>
    </Panel>
  );
}

function Mapping({ meta }: { meta: DatasetMeta }) {
  const qc = useQueryClient();
  const labels = meta.detection.labels;
  const fields = Object.keys(labels);
  const initial = () => Object.fromEntries(fields.map((f) => [f, meta.mapping[f]?.column ?? ""]));
  const [draft, setDraft] = useState<Record<string, string>>(initial);
  useEffect(() => setDraft(initial()), [meta.id, meta.mapping]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: () => ws.setMapping(meta.id, Object.fromEntries(fields.map((f) => [f, draft[f] || null]))),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Column mapping saved. Analytics updated."); },
    onError: (e) => toast.error((e as ApiError).message),
  });
  const used = (col: string, field: string) => !!col && fields.some((f) => f !== field && draft[f] === col);
  const dirty = fields.some((f) => (draft[f] || "") !== (meta.mapping[f]?.column || ""));

  return (
    <div className="space-y-4">
      {meta.detection.warnings.map((w) => <DataNotice key={w}>{w}</DataNotice>)}
      <Panel title="Column mapping" subtitle="We matched your columns to standard sales fields. Change anything that looks wrong; choose “Not in my data” to skip a field. Metrics that need a missing field are hidden, never guessed."
        action={<FireButton disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save mapping"}</FireButton>}>
        <div className="grid gap-3 md:grid-cols-2">
          {fields.map((f) => {
            const m = meta.mapping[f];
            const changed = (draft[f] || "") !== (m?.column || "");
            return (
              <label key={f} className="flex items-center gap-3 rounded-xl border border-glass-border bg-muted px-3 py-2.5">
                <span className="w-32 shrink-0 text-sm">{labels[f]}</span>
                <select value={draft[f] ?? ""} onChange={(e) => setDraft({ ...draft, [f]: e.target.value })} aria-label={labels[f]}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-sm outline-none focus:border-primary/50">
                  <option value="">Not in my data</option>
                  {meta.column_names.map((c) => <option key={c} value={c} disabled={used(c, f)}>{c}{used(c, f) ? " (used)" : ""}</option>)}
                </select>
                {!changed && m && (m.needs_review ? <Badge tone="warn">Check</Badge> : <span title={`Confidence ${Math.round(m.confidence * 100)}%`}><CheckCircle2 className="h-4 w-4 text-success" /></span>)}
                {changed && <Badge tone="fire">Edited</Badge>}
              </label>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

function QualityTab({ id }: { id: string }) {
  const q = useQuality(id);
  if (q.isLoading) return <Loading label="Checking data quality…" />;
  if (q.isError || !q.data) return <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass>;
  const d = q.data;
  const tone = d.quality_score >= 90 ? "text-success" : d.quality_score >= 70 ? "text-warning" : "text-primary";
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Quality score", `${d.quality_score}/100`, tone], ["Completeness", `${d.completeness}%`, ""], ["Duplicate rows", d.duplicates.toLocaleString(), d.duplicates ? "text-warning" : ""], ["Columns with gaps", String(d.missing_by_column.length), ""]].map(([l, v, c]) => (
          <Glass key={l} className="card-lift p-4"><div className="text-xs uppercase tracking-wider text-muted-foreground">{l}</div><div className={cn("kpi-3d num mt-2 text-2xl font-semibold", c)}>{v}</div></Glass>
        ))}
      </div>
      <Panel title="What was done to your data" subtitle={d.note}>
        {d.cleaning_log.length ? (
          <ul className="space-y-2">{d.cleaning_log.map((l, i) => <li key={i} className="flex gap-2 text-sm"><Info className="mt-0.5 h-4 w-4 shrink-0 text-ember" />{l.detail}</li>)}</ul>
        ) : <p className="text-sm text-muted-foreground">No cleaning was needed.</p>}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Missing values">
          {d.missing_by_column.length ? (
            <div className="space-y-2.5">{d.missing_by_column.slice(0, 12).map((m) => (
              <div key={m.column}>
                <div className="flex justify-between text-xs"><span className="truncate pr-2">{m.column}</span><span className="num text-muted-foreground">{m.missing.toLocaleString()} ({m.percent}%)</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-fire" style={{ width: `${Math.min(100, m.percent)}%` }} /></div>
              </div>
            ))}</div>
          ) : <p className="text-sm text-muted-foreground">No missing values.</p>}
        </Panel>
        <Panel title="Possible outliers" subtitle="Extreme values are flagged, not removed.">
          {d.outliers.length ? (
            <ul className="space-y-2 text-sm">{d.outliers.map((o) => <li key={o.field} className="flex justify-between gap-2"><span className="capitalize">{o.field.replace("_", " ")}</span><span className="num text-muted-foreground">{o.count} values · max {o.max.toLocaleString()} (median {o.median.toLocaleString()})</span></li>)}</ul>
          ) : <p className="text-sm text-muted-foreground">No extreme values found.</p>}
        </Panel>
      </div>
    </div>
  );
}
