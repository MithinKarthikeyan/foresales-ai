import { createFileRoute } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Lightbulb, RefreshCw, Sparkles, TrendingUp } from "lucide-react";
import { PageHeader, Panel, Loading, ErrorState, Glass, GhostButton, Segmented, DataNotice } from "@/components/foresales/ui";
import { Badge, DatasetGuard } from "@/components/foresales/workspace";
import { useInsights } from "@/hooks/use-workspace";
import type { Insight } from "@/services/workspace";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/insights")({
  head: () => ({ meta: [{ title: "AI insights — ForeSales" }, { name: "description", content: "Business insights written from your computed sales statistics." }] }),
  component: () => <DatasetGuard>{(id) => <Insights id={id} />}</DatasetGuard>,
});

const ICON: Record<string, ReactNode> = { Risks: <AlertTriangle className="h-4 w-4 text-warning" />, Suggestions: <Lightbulb className="h-4 w-4 text-ember" />, Trends: <TrendingUp className="h-4 w-4 text-success" /> };

/** Minimal markdown: ## headings, - bullets, **bold**. */
function Markdown({ text }: { text: string }) {
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") ? <strong key={i} className="font-semibold text-foreground">{p.slice(2, -2)}</strong> : p));
  return (
    <div className="space-y-2">
      {text.split("\n").filter((l) => l.trim()).map((l, i) =>
        l.startsWith("#") ? <h3 key={i} className="pt-3 text-sm font-semibold text-fire first:pt-0">{l.replace(/^#+\s*/, "")}</h3>
          : <p key={i} className="flex gap-2 text-sm leading-relaxed text-muted-foreground">{/^[-*]\s/.test(l) && <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ember" />}<span>{bold(l.replace(/^[-*]\s+/, ""))}</span></p>)}
    </div>
  );
}

function Insights({ id }: { id: string }) {
  const qc = useQueryClient();
  const [ai, setAi] = useState(true);
  const q = useInsights(id, ai);
  const groups = (q.data?.insights ?? []).reduce<Record<string, Insight[]>>((a, i) => ((a[i.category] ??= []).push(i), a), {});

  return (
    <div className="animate-rise">
      <PageHeader title="AI business insights" subtitle="Written only from statistics calculated on your data. The AI is never given raw rows, and any wording with a number not in your data is rejected.">
        <Segmented value={ai ? "ai" : "rules"} onChange={(v) => setAi(v === "ai")} options={[{ value: "ai", label: "AI written" }, { value: "rules", label: "Rule based" }]} />
        <GhostButton onClick={() => qc.invalidateQueries({ queryKey: ["ws-insights", id] })} disabled={q.isFetching}><RefreshCw className={cn("h-3.5 w-3.5", q.isFetching && "animate-spin")} /> Regenerate</GhostButton>
      </PageHeader>

      {q.isLoading ? <Loading label={ai ? "Analysing your data and asking the AI…" : "Calculating insights…"} />
        : q.isError || !q.data ? <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass> : (
          <div className="space-y-4">
            {q.data.notice && <DataNotice>{q.data.notice}</DataNotice>}
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {q.data.source === "ai" ? <Badge tone="fire"><Sparkles className="mr-1 h-3 w-3" /> AI written, numbers verified</Badge> : <Badge tone="muted">Rule based, calculated from your data</Badge>}
            </div>
            {q.data.source === "ai" && q.data.ai_text ? (
              <Panel title="Summary"><Markdown text={q.data.ai_text} /></Panel>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {Object.entries(groups).map(([cat, items]) => (
                  <Panel key={cat} title={cat} action={ICON[cat]}>
                    <ul className="space-y-3">
                      {items.map((i, k) => (
                        <li key={k} className="text-sm">
                          <div className="flex items-center gap-2 font-medium">{i.title}{i.severity === "warning" && <Badge tone="warn">Watch</Badge>}{i.severity === "positive" && <Badge tone="ok">Good</Badge>}</div>
                          <p className="mt-0.5 leading-relaxed text-muted-foreground">{i.text}</p>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                ))}
              </div>
            )}
          </div>
        )}
    </div>
  );
}
