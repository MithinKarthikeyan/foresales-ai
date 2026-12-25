import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bot, Database, Lightbulb, Loader2, RefreshCw, Send, Sparkle, Sparkles, TrendingUp } from "lucide-react";
import { Badge, DatasetGuard, SpecChart } from "@/components/foresales/workspace";
import { DataNotice, ErrorState, FireButton, GhostButton, Glass, Loading, PageHeader, Panel, Segmented } from "@/components/foresales/ui";
import { useDataset, useInsights } from "@/hooks/use-workspace";
import { ws, type AskResult, type Insight } from "@/services/workspace";
import type { ApiError } from "@/services/api";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/analyst")({
  head: () => ({ meta: [{ title: "AI — ForeSales" }, { name: "description", content: "Ask questions about your sales data and read AI-generated business insights." }] }),
  component: () => <DatasetGuard>{(id) => <AiWorkspace id={id} initialTab="ask" />}</DatasetGuard>,
});

type AiTab = "ask" | "insights";
type Msg = { role: "user"; text: string } | { role: "bot"; result: AskResult } | { role: "err"; text: string };

const ICON: Record<string, ReactNode> = {
  Risks: <AlertTriangle className="h-4 w-4 text-warning" />,
  Suggestions: <Lightbulb className="h-4 w-4 text-ember" />,
  Trends: <TrendingUp className="h-4 w-4 text-success" />,
};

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

export function AiWorkspace({ id, initialTab = "ask" }: { id: string; initialTab?: AiTab }) {
  const [tab, setTab] = useState<AiTab>(initialTab);
  const { data: meta } = useDataset();

  return (
    <div className="space-y-5 animate-rise">
      <PageHeader
        eyebrow="WORKSPACE · AI ASSISTANT"
        title="AI analyst & insights"
        subtitle={`Ask questions in plain English or read automatic takeaways calculated from ${meta?.filename ?? "your file"}.`}
      >
        <Segmented<AiTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "ask", label: "Ask AI" },
            { value: "insights", label: "Auto Insights" },
          ]}
        />
      </PageHeader>
      {tab === "ask" ? <AskView id={id} /> : <InsightsView id={id} />}
    </div>
  );
}

function AskView({ id }: { id: string }) {
  const { data: meta } = useDataset();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const mapped = new Set(Object.keys(meta?.mapping ?? {}));
  const suggestions = [
    mapped.has("product") && "Which product generated the highest revenue?",
    mapped.has("date") && "What was my best-performing month?",
    mapped.has("category") && mapped.has("profit") && "Which category has the lowest profit?",
    mapped.has("product") && "Show me the top 10 products by sales",
    mapped.has("date") && "What are the sales trends?",
    mapped.has("region") && "Which region contributes the most revenue?",
    mapped.has("date") && "Are there any unusual sales patterns?",
    mapped.has("category") && "Compare the performance of different categories",
  ].filter(Boolean) as string[];

  const ask = useMutation({
    mutationFn: (q: string) => ws.ask(id, q),
    onSuccess: (result) => setMsgs((m) => [...m, { role: "bot", result }]),
    onError: (e) => setMsgs((m) => [...m, { role: "err", text: (e as ApiError).message }]),
  });
  const send = (q: string) => { const t = q.trim(); if (!t || ask.isPending) return; setMsgs((m) => [...m, { role: "user", text: t }]); setText(""); ask.mutate(t); };
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box && (msgs.length || ask.isPending)) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [msgs, ask.isPending]);

  return (
    <Glass className="mx-auto flex h-[min(72vh,740px)] min-h-[460px] max-w-4xl flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {!msgs.length && (
          <div className="grid h-full place-items-center text-center">
            <div>
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--ai)]"><Bot className="h-5 w-5 text-white" /></div>
              <p className="mt-3 text-sm font-medium">Ask anything about your sales</p>
              <div className="mt-4 flex max-w-xl flex-wrap justify-center gap-2">
                {suggestions.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border border-border bg-muted px-3.5 py-2 text-[12.5px] hover:bg-accent">{s}</button>)}
              </div>
            </div>
          </div>
        )}
        {msgs.map((m, i) => m.role === "user" ? (
          <div key={i} className="flex justify-end"><div className="max-w-[80%] break-words [overflow-wrap:anywhere] rounded-[20px] bg-muted px-4 py-3 text-[14.5px]">{m.text}</div></div>
        ) : m.role === "err" ? (
          <div key={i} className="break-words [overflow-wrap:anywhere] rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-ink">{m.text}</div>
        ) : (
          <div key={i} className="flex min-w-0 gap-2">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="mb-1 flex items-center gap-1.5 text-[12px] text-muted-foreground"><Sparkle className="h-3 w-3 text-[#E5484D]" aria-hidden />AI · calculated from your data</div>
              <div className="max-w-[85%] break-words [overflow-wrap:anywhere] rounded-[20px] bg-[var(--ai)] px-4 py-3 text-[14.5px] leading-relaxed text-white">{m.result.answer}
                <div className="mt-2 inline-flex items-center gap-1 text-[10.5px] uppercase tracking-wider text-white/80"><Database className="h-3 w-3" /> Calculated from your data</div>
              </div>
              {m.result.chart && <SpecChart spec={{ key: `ask-${i}`, title: "Chart", type: m.result.chart.type, available: true, reason: null, data: m.result.chart.data }} height={220} />}
              {m.result.tables.map((t) => (
                <div key={t.title} className="overflow-x-auto rounded-xl border border-border">
                  <div className="border-b border-border bg-muted px-3 py-2 text-xs font-medium">{t.title}</div>
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-muted-foreground">{t.columns.map((c) => <th key={c} className="px-3 py-2 font-medium capitalize">{c}</th>)}</tr></thead>
                    <tbody>{t.rows.slice(0, 15).map((r, ri) => <tr key={ri} className="border-t border-border/60">{t.columns.map((c) => { const v = r[c]; return <td key={c} className="px-3 py-1.5">{typeof v === "number" ? (c === "share" ? `${v.toFixed(1)}%` : fmtNum(v)) : String(v ?? "—")}</td>; })}</tr>)}</tbody>
                  </table>
                </div>
              ))}
            </div>
          </div>
        ))}
        {ask.isPending && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin text-ember" /> Thinking…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-2 border-t border-border p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Which region contributes the most revenue?" aria-label="Your question" className="h-11 flex-1 rounded-full border border-input bg-muted px-4 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/50" />
        <FireButton type="submit" disabled={!text.trim() || ask.isPending} aria-label="Send"><Send className="h-4 w-4" /></FireButton>
      </form>
    </Glass>
  );
}

function InsightsView({ id }: { id: string }) {
  const qc = useQueryClient();
  const [ai, setAi] = useState(true);
  const q = useInsights(id, ai);
  const groups = (q.data?.insights ?? []).reduce<Record<string, Insight[]>>((a, i) => ((a[i.category] ??= []).push(i), a), {});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {q.data?.source === "ai" ? <Badge tone="fire"><Sparkles className="mr-1 h-3 w-3" /> AI written, numbers verified</Badge> : <Badge tone="muted">Calculated from your data</Badge>}
        </div>
        <div className="flex items-center gap-2">
          <Segmented value={ai ? "ai" : "rules"} onChange={(v) => setAi(v === "ai")} options={[{ value: "ai", label: "AI written" }, { value: "rules", label: "Rule based" }]} />
          <GhostButton onClick={() => qc.invalidateQueries({ queryKey: ["ws-insights", id] })} disabled={q.isFetching}><RefreshCw className={cn("h-3.5 w-3.5", q.isFetching && "animate-spin")} /> Regenerate</GhostButton>
        </div>
      </div>

      {q.isLoading ? <Loading label={ai ? "Analysing your data and asking the AI…" : "Calculating insights…"} />
        : q.isError || !q.data ? <Glass className="p-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></Glass> : (
          <div className="space-y-4">
            {q.data.notice && <DataNotice>{q.data.notice}</DataNotice>}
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
