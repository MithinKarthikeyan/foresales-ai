import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Bot, CalendarDays, Check, Copy, Database, Gauge, Send, Sparkle, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { GhostButton, Glass, IconChip, PageHeader, StatusDot, StatusPill } from "@/components/foresales/ui";
import { BrandMark } from "@/components/foresales/Logo";
import { LedNumber } from "@/components/foresales/Led";
import { FAV_SERIES, HORIZON, useDatasetKey, useHealth, useLeaderboard, useNextDaysForecast, useTrends } from "@/hooks/use-foresales";
import { gaugeScale } from "@/lib/overview";
import { fmtCompact2, fmtDate } from "@/lib/format";
import { ChatAnswer } from "@/components/foresales/ChatAnswer";
import { api, ApiError, getChatPath, toAnswer, toSections, type ChatSection } from "@/services/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/assistant")({
  head: () => ({
    meta: [
      { title: "AI Assistant — ForeSales" },
      { name: "description", content: "Ask ForeSales AI about your sales data, powered by Google Gemini." },
      { property: "og:title", content: "ForeSales AI Assistant" },
      { property: "og:description", content: "Local AI-powered sales intelligence." },
    ],
  }),
  component: Assistant,
});

type Msg = { id: number; role: "user" | "assistant" | "error"; text: string; at: Date; shown?: number; sections?: ChatSection[] | null };

const PROMPTS = [
  "Give me an overall sales summary.",
  "What are my total sales and which category sells the most?",
  "How much revenue did kurta make?",
  "What were the best and worst sales days?",
  "Show me a 7-day sales forecast.",
  "Which product line should I focus on?",
];

function Assistant() {
  const health = useHealth();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiState, setAiState] = useState<"unknown" | "ok" | "down">("unknown");
  const [copied, setCopied] = useState<number | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // A question typed into the command palette (Ctrl+K) arrives through sessionStorage.
  useEffect(() => {
    const q = sessionStorage.getItem("foresales.pendingQuestion");
    if (q) { sessionStorage.removeItem("foresales.pendingQuestion"); void send(q); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll the message list only (never the page), and only once there is something to show.
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box && (msgs.length || busy)) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  // Typewriter reveal for the latest assistant message
  useEffect(() => {
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== "assistant" || (last.shown ?? 0) >= last.text.length) return;
    const t = setTimeout(() => setMsgs((m) => m.map((x) => (x.id === last.id ? { ...x, shown: Math.min(x.text.length, (x.shown ?? 0) + 6) } : x))), 12);
    return () => clearTimeout(t);
  }, [msgs]);

  const copy = (m: Msg) => { navigator.clipboard.writeText(m.text); setCopied(m.id); toast.success("Copied"); setTimeout(() => setCopied(null), 1500); };

  async function send(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setInput("");
    setMsgs((m) => [...m, { id: Date.now(), role: "user", text: question, at: new Date() }]);
    setBusy(true);
    ctrl.current = new AbortController();
    try {
      const res = await api.chat(question, ctrl.current.signal);
      setAiState("ok");
      const text = toAnswer(res);
      const sections = toSections(res);
      // Structured answers animate per section instead of typing out.
      setMsgs((m) => [...m, { id: Date.now() + 1, role: "assistant", text, sections, at: new Date(), shown: sections?.length ? text.length : 0 }]);
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 404) setAiState("down");
      const text = err.status === 404
        ? `The chat endpoint ${getChatPath()} was not found on your backend. Add a POST endpoint that accepts {"question": "..."} and returns {"answer": "..."} — see Settings for the integration notes.`
        : `${err.message}${err.detail ? ` — ${err.detail}` : ""}`;
      setMsgs((m) => [...m, { id: Date.now() + 1, role: "error", text, at: new Date() }]);
    } finally {
      setBusy(false);
      ctrl.current = null;
    }
  }

  const backend = health.isLoading ? "loading" : health.isSuccess ? "ok" : "down";
  const ai = aiState === "ok" ? "ok" : aiState === "down" || backend === "down" ? "down" : backend === "loading" ? "loading" : "warn";
  const answers = msgs.filter((m) => m.role === "assistant").length;
  const lastAnswer = [...msgs].reverse().find((m) => m.role === "assistant");
  const time = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-5">
      <PageHeader title="AI Assistant" subtitle="Ask about your sales in plain English. Answers come from your FastAPI backend, worded by Google Gemini."
        led={{ text: String(answers), label: "Answers this session" }}>
        <StatusPill tone={backend === "ok" ? "ok" : backend === "loading" ? "neutral" : "danger"} dot>Backend {backend === "ok" ? "connected" : backend === "loading" ? "checking" : "offline"}</StatusPill>
        <StatusPill tone={ai === "ok" ? "ok" : ai === "down" ? "danger" : "neutral"} dot>Model {ai === "ok" ? "responding" : ai === "down" ? "unavailable" : ai === "loading" ? "checking" : "not yet tested"}</StatusPill>
        <GhostButton onClick={() => setMsgs([])} disabled={!msgs.length} className="h-8 px-3 text-[12.5px]" aria-label="Clear conversation"><Trash2 className="h-3.5 w-3.5" />Clear</GhostButton>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Glass className="flex h-[min(76vh,780px)] min-h-[520px] flex-col">
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <span className="relative"><BrandMark className="h-10 w-10" /><span className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-card"><StatusDot state={ai} /></span></span>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold">ForeSales AI</div>
            <div className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><span className={cn("h-1.5 w-1.5 rounded-full", ai === "ok" ? "bg-success" : ai === "down" ? "bg-destructive" : "bg-muted-foreground")} />{busy ? "AI is answering…" : "Ready for a question"}</div>
          </div>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-4 md:p-6" aria-live="polite">
          {!msgs.length && (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
              <div className="grid h-14 w-14 place-items-center rounded-full bg-[var(--predict)]"><Bot className="h-6 w-6 text-white" /></div>
              <h2 className="mt-4 text-xl font-semibold tracking-tight">Ask anything about your sales</h2>
              <p className="mt-1 text-sm text-muted-foreground">Try one of these, or press Ctrl K anywhere and type a question.</p>
              <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                {PROMPTS.map((p) => (
                  <button key={p} onClick={() => send(p)} className="card-lift rounded-2xl border border-border bg-muted px-4 py-3 text-left text-sm">{p}</button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m) => (
            <div key={m.id} className={cn("flex flex-col", m.role === "user" ? "items-end" : "items-start")}>
              {m.role !== "user" && (
                <div className="mb-1 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                  <Sparkle className={cn("h-3 w-3", m.role === "error" ? "text-destructive" : "text-[#E5484D]")} aria-hidden />{m.role === "error" ? "Error" : "AI"} · {time(m.at)}
                </div>
              )}
              <div className={cn("group", m.sections?.length ? "w-full max-w-3xl" : "max-w-[85%] md:max-w-[75%]")}>
                {m.sections?.length ? <div className="rounded-2xl border border-info-ink/15 bg-info-soft/60 p-3"><ChatAnswer sections={m.sections} /></div> : <div className={cn("inline-block whitespace-pre-wrap rounded-[20px] px-4 py-3 text-left text-[14.5px] leading-relaxed",
                  m.role === "user" ? "bg-muted text-foreground" : m.role === "error" ? "bg-danger-soft text-danger-ink" : "bg-[var(--predict)] text-white shadow-[0_10px_24px_-14px_rgb(47_91_211/0.8)]")}>
                  {m.role === "assistant" ? m.text.slice(0, m.shown ?? m.text.length) : m.text}
                </div>}
                <div className={cn("mt-1 flex items-center gap-2 text-[11px] text-muted-foreground", m.role === "user" && "justify-end")}>
                  {m.role === "user" && time(m.at)}
                  {m.role === "assistant" && (
                    <button onClick={() => copy(m)} className="opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus:opacity-100" aria-label="Copy response">
                      {copied === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex flex-col items-start">
              <div className="mb-1 flex items-center gap-1.5 text-[12px] text-muted-foreground"><Sparkle className="h-3 w-3 text-[#E5484D]" aria-hidden />AI</div>
              <div className="flex items-center gap-1 rounded-[20px] bg-[var(--predict)] px-4 py-3.5" role="status">
                {[0, 1, 2].map((i) => <span key={i} className="animate-typing h-1.5 w-1.5 rounded-full bg-white" style={{ animationDelay: `${i * 0.15}s` }} />)}
                <span className="ml-2 text-xs text-white/85">Thinking…</span>
              </div>
            </div>
          )}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="p-3 md:p-4">
          <div className="flex items-end gap-2 rounded-full border border-input bg-muted p-1.5 pl-3 focus-within:border-[var(--predict)]">
            <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1} placeholder={busy ? "AI is replying…" : "Ask about sales, categories or forecasts…"} aria-label="Your question"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
              className="max-h-32 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted-foreground" />
            {busy ? (
              <button type="button" onClick={() => ctrl.current?.abort()} className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card" aria-label="Stop"><Square className="h-3.5 w-3.5" /></button>
            ) : (
              <button type="submit" disabled={!input.trim()} className="grid h-10 w-10 place-items-center rounded-full bg-[var(--predict)] text-white disabled:opacity-40" aria-label="Send"><Send className="h-4 w-4" /></button>
            )}
          </div>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">Sends POST {getChatPath()} to your backend · configure in <Link to="/settings" className="underline">Settings</Link></p>
        </form>
      </Glass>
      <ContextPanel lastAnswer={lastAnswer?.text ?? null} onCopy={() => lastAnswer && copy(lastAnswer)} />
      </div>
    </div>
  );
}

/** Right side panel: the data the assistant answers from, plus one dark action card. Real figures only. */
function ContextPanel({ lastAnswer, onCopy }: { lastAnswer: string | null; onCopy: () => void }) {
  const dataset = useDatasetKey();
  const fav = dataset === "favorita";
  const trends = useTrends();
  const board = useLeaderboard();
  const fc = useNextDaysForecast(dataset);
  const pts = trends.data?.points ?? [];
  const gauge = gaugeScale(board.data?.leaderboard ?? []);
  const total = fc.data?.rows.length ? fc.data.rows.reduce((t, r) => t + r.predicted, 0) : null;
  const fmt2 = (n: number) => fmtCompact2(n, !fav);
  return (
    <aside className="flex flex-col gap-4" aria-label="Context">
      <Glass className="p-5">
        <div className="flex items-center gap-2.5"><IconChip icon={Database} className="h-9 w-9" /><div><div className="text-[15px] font-semibold">{fav ? "Favorita grocery" : "Amazon sales"}</div><div className="text-[12.5px] text-muted-foreground">Dataset in use</div></div></div>
        <dl className="mt-4 space-y-2.5 text-[13px]">
          <div className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-muted"><CalendarDays className="h-4 w-4" aria-hidden /></span><span>{pts.length ? `${fmtDate(pts[0]!.label)} – ${fmtDate(pts.at(-1)!.label)}` : "Range loading…"}<span className="block text-[11.5px] text-muted-foreground">{pts.length ? `${pts.length} days of sales` : ""}</span></span></div>
          <div className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-muted"><Gauge className="h-4 w-4" aria-hidden /></span><span>{gauge?.chosen ? `${gauge.chosen.label}` : "Model scores loading…"}<span className="block text-[11.5px] text-muted-foreground">{gauge?.chosen ? `${gauge.key.toUpperCase()} ${gauge.key === "mape" ? `${gauge.chosen.value.toFixed(1)}%` : gauge.chosen.value.toFixed(3)} in backtest` : ""}</span></span></div>
        </dl>
      </Glass>

      <div className="dark relative overflow-hidden rounded-[var(--radius)] bg-[radial-gradient(120%_80%_at_0%_0%,#5A3A22_0%,#1A1412_45%,#0F0F11_100%)] p-5 text-white shadow-[var(--shadow-lift)]">
        <div className="flex items-start justify-between gap-2">
          <div><div className="text-[16px] font-semibold">Forecast</div><div className="text-[12.5px] text-white/65">Next {HORIZON} days{fav ? ` · store ${FAV_SERIES.store}, ${FAV_SERIES.family}` : ""}</div></div>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] text-white/75">{fc.isLoading ? "Loading" : fc.isError ? "Unavailable" : "Predicted"}</span>
        </div>
        <div className="mt-6">
          {fc.isLoading ? <div className="h-12 w-40 animate-pulse rounded-lg bg-white/10" /> : <LedNumber text={total != null ? fmt2(total) : null} label={`Predicted total, next ${HORIZON} days: ${total != null ? fmt2(total) : "not available"}`} className="text-[44px]" />}
        </div>
        <p className="mt-3 text-[12.5px] text-white/65">{fc.data?.rows.some((r) => r.lower != null) ? "Each day comes with an 80% band." : "Predicted, not actual sales."}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onCopy} disabled={!lastAnswer} className="h-11 rounded-full bg-white/10 text-[13.5px] font-medium text-white hover:bg-white/15 disabled:opacity-40">Copy answer</button>
          <Link to="/forecast" className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-fire text-[13.5px] font-medium text-white hover:brightness-110"><Check className="h-4 w-4" aria-hidden />Open forecast</Link>
        </div>
      </div>

      <Glass className="p-5">
        <div className="flex items-center gap-2 text-[15px] font-semibold"><Sparkle className="h-4 w-4" aria-hidden />AI note</div>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">Parts of an answer marked “From your data” are calculated by the backend. Parts marked “AI-generated” are written by Gemini, so check those numbers against the Overview.</p>
      </Glass>
    </aside>
  );
}
