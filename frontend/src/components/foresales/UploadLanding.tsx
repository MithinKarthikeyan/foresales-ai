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
  { tag: "01 · INGEST", icon: FileCheck2, t: "Any sales file", d: "Column names are detected automatically. Adjust them anytime." },
  { tag: "02 · ANALYTICS", icon: BarChart3, t: "Instant dashboard", d: "KPIs and charts tailored to the columns in your file." },
  { tag: "03 · ASK AI", icon: Bot, t: "Ask in plain English", d: "Every answer is calculated from your data, never guessed." },
  { tag: "04 · FORECAST", icon: TrendingUp, t: "Trusted forecasts", d: "Shown only when a model beats simple baselines on backtest." },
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
    <div className="space-y-9 pb-6">
      <section ref={heroRef} className="hero-scrim mx-auto max-w-3xl pb-8 pt-10 text-center md:pb-10 md:pt-14">
        <div className="glass-pill mb-5 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-[11.5px] font-medium tracking-wide text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-ember shadow-[0_0_8px_var(--ember)] animate-pulse-dot" aria-hidden />
          <ShieldCheck className="h-3.5 w-3.5 text-ember" aria-hidden />
          Private to this browser session · CSV, XLSX &amp; XLS
        </div>
        <h1 className="font-display text-[38px] font-semibold leading-[1.04] tracking-[-0.035em] text-[var(--hero-text)] sm:text-[52px] md:text-[60px]">
          Upload your sales data and get instant insights
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-[15.5px] leading-relaxed text-[var(--hero-muted)]">
          Drop in a spreadsheet to detect columns, check data quality, explore your dashboard, ask AI questions and forecast what&apos;s next.
        </p>
      </section>

      <section className="mx-auto max-w-3xl">
        <div className="glass-frame animate-rise p-2 sm:p-3">
          <div className="mono-eyebrow flex items-center justify-between px-3 pb-2 pt-1 text-muted-foreground">
            <span>INGEST · ONE DROPZONE</span>
            <span className="inline-flex items-center gap-1.5 text-ember">
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
              Auto-schema ready
            </span>
          </div>
          <Glass className="p-5 sm:p-7">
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

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[13.5px] text-muted-foreground">
              <span>Just exploring?</span>
              <Link
                to="/demo"
                className="group inline-flex items-center gap-1 font-medium text-ember underline-offset-4 transition-colors hover:underline"
              >
                Try the demo data.
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </div>
          </Glass>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <Reveal key={f.t} i={i + 1}>
            <div className="glass-frame h-full p-1.5">
              <Glass className="card-lift flex h-full flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <IconChip icon={f.icon} />
                    <span className="mono-eyebrow text-muted-foreground/80">{f.tag}</span>
                  </div>
                  <div className="mt-4 font-display text-[17px] font-semibold tracking-[-0.02em] text-foreground">{f.t}</div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{f.d}</p>
                </div>
              </Glass>
            </div>
          </Reveal>
        ))}
      </section>

      {(list.isLoading || list.isError || (list.data?.length ?? 0) > 0) && (
        <section className="mx-auto max-w-3xl">
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="mono-eyebrow text-muted-foreground">SESSION STORAGE</div>
              <h2 className="mt-0.5 font-display text-[20px] font-semibold tracking-[-0.025em]">Your datasets</h2>
            </div>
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
