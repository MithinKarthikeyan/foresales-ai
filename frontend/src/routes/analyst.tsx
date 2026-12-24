import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bot, Database, Loader2, Send, Sparkle } from "lucide-react";
import { Glass, FireButton, PageHeader } from "@/components/foresales/ui";
import { DatasetGuard, SpecChart } from "@/components/foresales/workspace";
import { useDataset } from "@/hooks/use-workspace";
import { ws, type AskResult } from "@/services/workspace";
import type { ApiError } from "@/services/api";
import { fmtNum } from "@/lib/format";

export const Route = createFileRoute("/analyst")({
  head: () => ({ meta: [{ title: "AI analyst — ForeSales" }, { name: "description", content: "Ask questions about your sales data in plain English." }] }),
  component: () => <DatasetGuard>{(id) => <Analyst id={id} />}</DatasetGuard>,
});

type Msg = { role: "user"; text: string } | { role: "bot"; result: AskResult } | { role: "err"; text: string };

function Analyst({ id }: { id: string }) {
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
    <div className="space-y-5">
      <PageHeader eyebrow="Your data" title="AI data analyst" subtitle={`Every number in an answer is calculated from ${meta?.filename ?? "your file"}, not guessed. If your data can't answer, it says so.`}
        led={{ text: String(msgs.filter((m) => m.role === "bot").length), label: "Answers this session" }} />
      <Glass className="mx-auto flex h-[min(74vh,760px)] min-h-[480px] max-w-4xl flex-col">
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
    </div>
  );
}
