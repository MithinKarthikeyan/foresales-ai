import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Bot, FileCheck2, ShieldCheck, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Dropzone } from "@/components/foresales/Dropzone";
import { FireButton, GhostButton, Glass, IconChip, Loading, PageHeader } from "@/components/foresales/ui";
import { Badge, bytes } from "@/components/foresales/workspace";
import { useDatasets } from "@/hooks/use-workspace";
import { setActiveDataset, useActiveDataset, ws, type DatasetMeta } from "@/services/workspace";
import type { ApiError } from "@/services/api";

const Scene3D = lazy(() => import("@/components/foresales/Scene3D"));

export const Route = createFileRoute("/upload")({
  head: () => ({ meta: [{ title: "Upload data — ForeSales" }, { name: "description", content: "Upload any sales CSV or Excel file and get instant analytics, AI insights, forecasts and reports." }] }),
  component: UploadPage,
});

const FEATURES = [
  { icon: FileCheck2, t: "Any sales file", d: "Column names are detected automatically. Fix them by hand if needed." },
  { icon: BarChart3, t: "Instant dashboard", d: "KPIs and charts that adapt to the columns you actually have." },
  { icon: Bot, t: "Ask in plain English", d: "Answers are calculated from your data, not guessed." },
  { icon: TrendingUp, t: "Forecasts you can trust", d: "Only shown when they beat a simple baseline on past data." },
];

function UploadPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const list = useDatasets();
  const active = useActiveDataset();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const open = (m: DatasetMeta) => { setActiveDataset(m.id); qc.invalidateQueries({ queryKey: ["ws-list"] }); nav({ to: "/dataset" }); };
  const onError = (e: unknown) => toast.error((e as ApiError).message || "Upload failed");
  const upload = useMutation({ mutationFn: ws.upload, onSuccess: (m) => { toast.success(`${m.filename} uploaded: ${m.rows.toLocaleString()} rows`); open(m); }, onError });
  const demo = useMutation({ mutationFn: ws.demo, onSuccess: open, onError });
  const remove = useMutation({
    mutationFn: ws.remove,
    onSuccess: (r) => { if (r.deleted === active) setActiveDataset(null); qc.invalidateQueries({ queryKey: ["ws-list"] }); toast.success("Dataset deleted"); },
    onError,
  });
  const busy = upload.isPending || demo.isPending;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Universal sales analytics" title="Upload any sales data. Get answers."
        subtitle="Drop a CSV or Excel file. We detect your columns, check data quality, build the dashboard, explain it with AI and forecast what's next."
        led={{ text: list.data ? String(list.data.length) : null, label: "Datasets this session", loading: list.isLoading }}>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--hero-muted)]"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Your file stays private to this browser session</span>
        <span className="text-[12.5px] text-[var(--hero-muted)]">· AI only sees summary numbers, never raw rows</span>
      </PageHeader>

      <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Glass className="animate-rise p-5 md:p-6">
          <Dropzone busy={busy} onFile={(f) => upload.mutate(f)} onReject={(m) => toast.error(m)} />
          <div className="mt-3 text-center text-[13px] text-muted-foreground">
            No file handy? <button disabled={busy} onClick={() => demo.mutate()} className="font-medium text-ember hover:underline disabled:opacity-50">Try the Amazon demo dataset</button>
          </div>
        </Glass>
        <div className="dark relative hidden min-h-[260px] overflow-hidden rounded-[var(--radius)] bg-[radial-gradient(80%_90%_at_50%_0%,#2B1E16_0%,#121011_60%,#0B0B0D_100%)] p-6 text-white lg:block" aria-hidden>
          {mounted && (
            <Suspense fallback={null}>
              <Scene3D energy={busy ? 1.2 : 0.45} className="pointer-events-none absolute inset-0 opacity-90" />
            </Suspense>
          )}
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12px]"><Sparkles className="h-3 w-3" />{busy ? "Reading your file…" : "Ready for your file"}</span>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => (
          <Glass key={f.t} className="card-lift animate-rise p-5">
            <IconChip icon={f.icon} />
            <div className="mt-3 text-[15px] font-semibold">{f.t}</div>
            <p className="mt-1 text-[13px] text-muted-foreground">{f.d}</p>
          </Glass>
        ))}
      </section>

      <section>
        <h2 className="mb-3 text-[15px] font-semibold">Your datasets</h2>
        {list.isLoading ? <Loading /> : list.isError ? (
          <Glass className="p-4 text-sm text-muted-foreground">Can't reach the backend right now, so saved datasets can't be listed. Start it with <code className="font-mono text-xs">uvicorn main:app --port 8000</code>.</Glass>
        ) : !list.data?.length ? (
          <Glass className="p-5 text-sm text-muted-foreground">Nothing uploaded yet in this session.</Glass>
        ) : (
          <div className="grid gap-2">
            {list.data.map((d) => (
              <Glass key={d.id} className="flex flex-wrap items-center gap-3 p-3 pl-4">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{d.filename}</div>
                  <div className="text-xs text-muted-foreground">{d.rows.toLocaleString()} rows · {d.columns} columns · {bytes(d.size_bytes)}</div>
                </div>
                {d.id === active && <Badge tone="ok">Active</Badge>}
                <GhostButton onClick={() => open(d)}>Open</GhostButton>
                <GhostButton aria-label={`Delete ${d.filename}`} disabled={remove.isPending} onClick={() => remove.mutate(d.id)}><Trash2 className="h-3.5 w-3.5" /></GhostButton>
              </Glass>
            ))}
          </div>
        )}
        {active && <FireButton className="mt-4" onClick={() => nav({ to: "/dashboard" })}>Go to dashboard</FireButton>}
      </section>
    </div>
  );
}
