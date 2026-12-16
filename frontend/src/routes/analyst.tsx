import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bot, Database, Loader2, Send, User } from "lucide-react";
import { Glass, FireButton } from "@/components/foresales/ui";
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
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, ask.isPending]);

  return (
    <div className="mx-auto flex h-[calc(100vh-9rem)] max-w-4xl flex-col animate-rise">
      <div className="mb-3">
        <h1 className="text-2xl font-semibold tracking-tight">AI data analyst</h1>
        <p className="mt-1 text-sm text-muted-foreground">Every number in an answer is calculated from <span className="text-foreground">{meta?.filename}</span>, not guessed. If your data can't answer, it says so.</p>
      </div>
      <Glass className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {!msgs.length && (
            <div className="grid h-full place-items-center text-center">
              <div>
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-fire shadow-glow"><Bot className="h-5 w-5 text-primary-foreground" /></div>
                <p className="mt-3 text-sm font-medium">Ask anything about your sales</p>
                <div className="mt-4 flex max-w-xl flex-wrap justify-center gap-2">
                  {suggestions.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border border-glass-border bg-muted px-3 py-1.5 text-xs hover:border-primary/40 hover:bg-accent">{s}</button>)}
                </div>
              </div>
            </div>
          )}
          {msgs.map((m, i) => m.role === "user" ? (
            <div key={i} className="flex justify-end gap-2"><div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-fire px-4 py-2.5 text-sm text-primary-foreground">{m.text}</div><User className="mt-1 h-5 w-5 text-muted-foreground" /></div>
          ) : m.role === "err" ? (
            <div key={i} className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">{m.text}</div>
          ) : (
            <div key={i} className="flex gap-2"><Bot className="mt-1 h-5 w-5 shrink-0 text-ember" />
              <div className="min-w-0 flex-1 space-y-3">
                <div className="rounded-2xl rounded-tl-sm border border-glass-border bg-muted px-4 py-3 text-sm leading-relaxed">{m.result.answer}
                  <div className="mt-2 inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-success"><Database className="h-3 w-3" /> Calculated from your data</div>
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
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Which region contributes the most revenue?" aria-label="Your question" className="h-11 flex-1 rounded-xl border border-input bg-muted px-4 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/50" />
          <FireButton type="submit" disabled={!text.trim() || ask.isPending} aria-label="Send"><Send className="h-4 w-4" /></FireButton>
        </form>
      </Glass>
    </div>
  );
}
