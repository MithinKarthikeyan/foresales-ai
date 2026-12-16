import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Bot, FileCheck2, ShieldCheck, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Dropzone } from "@/components/foresales/Dropzone";
import { FireButton, GhostButton, Glass, Loading } from "@/components/foresales/ui";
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
    <div className="space-y-10">
      <section className="relative overflow-hidden rounded-3xl border border-glass-border">
        {mounted && (
          <Suspense fallback={null}>
            <Scene3D energy={busy ? 1.2 : 0.45} className="pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_70%_50%,black,transparent_75%)]" />
          </Suspense>
        )}
        <div className="relative grid gap-8 p-6 md:p-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div className="animate-rise">
            <Badge tone="fire"><Sparkles className="mr-1 h-3 w-3" /> Universal sales analytics</Badge>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight md:text-5xl">Upload any sales data.<br /><span className="text-fire">Get answers.</span></h1>
            <p className="mt-4 max-w-md text-sm text-muted-foreground md:text-base">Drop a CSV or Excel file. We detect your columns, check data quality, build the dashboard, explain it with AI and forecast what's next.</p>
            <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-success" /> Your file stays private to this browser session</span>
              <span>·</span><span>AI only sees summary numbers, never raw rows</span>
            </div>
          </div>
          <div className="animate-rise [animation-delay:120ms]">
            <Dropzone busy={busy} onFile={(f) => upload.mutate(f)} onReject={(m) => toast.error(m)} />
            <div className="mt-3 text-center text-xs text-muted-foreground">
              No file handy? <button disabled={busy} onClick={() => demo.mutate()} className="text-ember hover:underline disabled:opacity-50">Try the Amazon demo dataset</button>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => (
          <Glass key={f.t} className="animate-rise p-4">
            <f.icon className="h-5 w-5 text-ember" />
            <div className="mt-3 text-sm font-medium">{f.t}</div>
            <p className="mt-1 text-xs text-muted-foreground">{f.d}</p>
          </Glass>
        ))}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-medium">Your datasets</h2>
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
