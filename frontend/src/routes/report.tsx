import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, Glass } from "@/components/foresales/ui";
import { DatasetGuard } from "@/components/foresales/workspace";
import { ws } from "@/services/workspace";

export const Route = createFileRoute("/report")({
  head: () => ({ meta: [{ title: "Dataset report — ForeSales" }, { name: "description", content: "Download a PDF or Excel report built from your dataset." }] }),
  component: () => <DatasetGuard>{(id) => <Report id={id} />}</DatasetGuard>,
});

const CONTENTS = ["Dataset overview", "Data-quality summary", "Key performance indicators", "Sales performance", "Product and category insights", "Customer and regional insights", "Important trends", "Anomaly findings", "Forecast (marked as predicted)", "Business recommendations"];

function Report({ id }: { id: string }) {
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);
  const download = async (ext: "pdf" | "xlsx") => {
    setBusy(ext);
    try { await ws.downloadReport(id, ext, ai); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const link = "group flex items-center gap-4 rounded-2xl border border-glass-border bg-glass p-5 transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-glow";
  return (
    <div className="animate-rise">
      <PageHeader title="Dataset report" subtitle="Generated from the dataset you have open, using the same calculations as the dashboard, so the numbers match." />
      <div className="grid gap-4 md:grid-cols-2">
        <button type="button" onClick={() => download("pdf")} disabled={busy !== null} aria-busy={busy === "pdf"} className={`${link} text-left disabled:opacity-60`}>
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-fire shadow-glow">{busy === "pdf" ? <Loader2 className="h-6 w-6 animate-spin text-primary-foreground" /> : <FileText className="h-6 w-6 text-primary-foreground" />}</span>
          <span><span className="block text-base font-medium">Download PDF report</span><span className="text-xs text-muted-foreground">Readable summary to share. Takes a few seconds to build.</span></span>
        </button>
        <button type="button" onClick={() => download("xlsx")} disabled={busy !== null} aria-busy={busy === "xlsx"} className={`${link} text-left disabled:opacity-60`}>
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-fire shadow-glow">{busy === "xlsx" ? <Loader2 className="h-6 w-6 animate-spin text-primary-foreground" /> : <FileSpreadsheet className="h-6 w-6 text-primary-foreground" />}</span>
          <span><span className="block text-base font-medium">Download Excel workbook</span><span className="text-xs text-muted-foreground">One sheet per topic, ready for your own analysis.</span></span>
        </button>
      </div>
      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} className="accent-[var(--primary)]" /> Include AI-written recommendations (falls back to rule-based if AI is unavailable)
      </label>
      <Panel title="What's inside" className="mt-5">
        <ol className="grid gap-2 sm:grid-cols-2">{CONTENTS.map((c, i) => <li key={c} className="flex items-center gap-3 text-sm"><span className="grid h-6 w-6 place-items-center rounded-md bg-muted text-xs text-muted-foreground">{i + 1}</span>{c}</li>)}</ol>
      </Panel>
      <Glass className="mt-4 p-4 text-xs text-muted-foreground">Forecasts in reports are labelled “predicted” and are never mixed with actual results. Sections your data can't support are left out with a reason.</Glass>
    </div>
  );
}
