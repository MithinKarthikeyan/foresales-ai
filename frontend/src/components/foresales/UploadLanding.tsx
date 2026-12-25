import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bot,
  FileCheck2,
  FileWarning,
  ShieldCheck,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Dropzone } from "@/components/foresales/Dropzone";
import { useHeroAnchor } from "@/components/foresales/hero";
import { Reveal } from "@/components/foresales/motion";
import { FireButton, GhostButton, Glass, IconChip, Loading, StatusPill } from "@/components/foresales/ui";
import { bytes } from "@/components/foresales/workspace";
import { useDatasets } from "@/hooks/use-workspace";
import { setActiveDataset, useActiveDataset, ws, type DatasetMeta } from "@/services/workspace";
import type { ApiError } from "@/services/api";
import { cn } from "@/lib/utils";

const FEATURES = [
  { icon: FileCheck2, t: "Automatic column mapping", d: "Upload any export — dates, SKUs, regions and totals are matched right away." },
  { icon: BarChart3, t: "Tailored sales dashboard", d: "Revenue, order volume and category breakdowns adapt to your spreadsheet." },
  { icon: Bot, t: "Grounded answers", d: "Ask questions in plain English. Every figure is computed directly from your rows." },
  { icon: TrendingUp, t: "Backtested forecasts", d: "Predictions only appear when a model outperforms simple baselines on your history." },
];

type UploadAlert = { kind: "unsupported" | "error"; message: string } | null;

export function UploadLanding() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const list = useDatasets();
  const active = useActiveDataset();
  const heroRef = useHeroAnchor<HTMLElement>(0);
  const [alert, setAlert] = useState<UploadAlert>(null);

  const openDataset = (m: DatasetMeta) => {
    setActiveDataset(m.id);
    void qc.invalidateQueries({ queryKey: ["ws-list"] });
    void nav({ to: "/dashboard" });
  };

  const handleError = (e: unknown) => {
    const msg = (e as ApiError).message || "Could not upload your file. Please check the file and try again.";
    setAlert({ kind: "error", message: msg });
    toast.error(msg);
  };

  const upload = useMutation({
    mutationFn: ws.upload,
    onMutate: () => setAlert(null),
    onSuccess: (m) => {
      setAlert(null);
      toast.success(`${m.filename} uploaded — ${m.rows.toLocaleString()} rows ready`);
      openDataset(m);
    },
    onError: handleError,
  });

  const remove = useMutation({
    mutationFn: ws.remove,
    onSuccess: (r) => {
      if (r.deleted === active) setActiveDataset(null);
      void qc.invalidateQueries({ queryKey: ["ws-list"] });
      toast.success("Dataset deleted");
    },
    onError: handleError,
  });

  const busy = upload.isPending;

  return (
    <div className="space-y-10 pb-10">
      <section ref={heroRef} className="mx-auto max-w-3xl pb-4 pt-8 text-center md:pb-6 md:pt-12">
        <div className="glass-pill mb-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[12.5px] font-medium text-foreground/90">
          <ShieldCheck className="h-3.5 w-3.5 text-ember" aria-hidden />
          Private to this browser session · CSV, XLSX &amp; XLS
        </div>
        <h1 className="font-display text-[38px] font-semibold leading-[1.04] tracking-[-0.036em] sm:text-[52px] md:text-[60px]">
          <span
            className="gradient-glow-text"
            data-text="Upload your sales data and get instant insights"
          >
            Upload your sales data and get instant insights
          </span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-[16px] leading-relaxed text-[var(--hero-muted)]">
          Drop in a spreadsheet to map columns, audit data quality, explore your dashboard and forecast upcoming demand.
        </p>
      </section>

      <section className="mx-auto max-w-3xl">
        <Glass className="liquid-hero card-lift animate-rise p-4 sm:p-6">
          <Dropzone
            busy={busy}
            onFile={(f) => {
              setAlert(null);
              upload.mutate(f);
            }}
            onReject={(message, kind) => {
              setAlert({ kind, message });
              toast.error(message);
            }}
          />

          {alert && (
            <div
              role="alert"
              className={cn(
                "mt-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm animate-rise",
                alert.kind === "unsupported"
                  ? "border-warn-ink/20 bg-warn-soft text-warn-ink"
                  : "border-danger-ink/20 bg-danger-soft text-danger-ink",
              )}
            >
              {alert.kind === "unsupported" ? (
                <FileWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {alert.kind === "unsupported" ? "Unsupported file" : "Upload failed"}
                </p>
                <p className="mt-0.5 opacity-90">{alert.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setAlert(null)}
                aria-label="Dismiss message"
                className="rounded-full p-1 opacity-70 transition-opacity hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[14px] text-muted-foreground">
            <span>Just exploring?</span>
            <Link
              to="/demo"
              className="group inline-flex items-center gap-1 font-medium text-ember underline-offset-4 transition-colors hover:underline"
            >
              Try the demo data.
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </div>
        </Glass>
      </section>

      <section className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <Reveal key={f.t} i={i + 1}>
            <Glass className="card-lift flex h-full flex-col justify-between p-5 sm:p-6">
              <div>
                <IconChip icon={f.icon} />
                <div className="mt-4 font-display text-[16.5px] font-semibold tracking-[-0.022em] text-foreground">{f.t}</div>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">{f.d}</p>
              </div>
            </Glass>
          </Reveal>
        ))}
      </section>

      {(list.isLoading || list.isError || (list.data?.length ?? 0) > 0) && (
        <section className="mx-auto max-w-3xl">
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Your uploaded files</h2>
            {active && (
              <FireButton className="h-9 px-4 text-[13px]" onClick={() => void nav({ to: "/dashboard" })}>
                Go to dashboard
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </FireButton>
            )}
          </div>
          {list.isLoading ? (
            <Loading />
          ) : list.isError ? (
            <Glass className="p-4 text-sm text-muted-foreground">
              Can&apos;t reach the backend right now to list saved datasets. You can still{" "}
              <Link to="/demo" className="font-medium text-ember underline-offset-4 hover:underline">
                explore the demo data
              </Link>{" "}
              or check the backend URL in{" "}
              <Link to="/settings" className="font-medium text-ember underline-offset-4 hover:underline">
                Settings
              </Link>
              .
            </Glass>
          ) : (
            <div className="grid gap-2.5">
              {list.data!.map((d) => (
                <Glass key={d.id} className="card-lift flex flex-wrap items-center gap-3 p-3.5 pl-4">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-foreground">{d.filename}</div>
                    <div className="mt-0.5 font-mono text-[11.5px] text-muted-foreground">
                      {d.rows.toLocaleString()} rows · {d.columns} columns · {bytes(d.size_bytes)}
                    </div>
                  </div>
                  {d.id === active && <StatusPill tone="ok" dot>Active</StatusPill>}
                  <GhostButton className="h-9 px-3.5 text-[13px]" onClick={() => openDataset(d)}>Open</GhostButton>
                  <GhostButton
                    className="h-9 w-9 px-0"
                    aria-label={`Delete ${d.filename}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(d.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </GhostButton>
                </Glass>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
