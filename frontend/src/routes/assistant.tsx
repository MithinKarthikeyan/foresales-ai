import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Bot, Check, Copy, Square, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { Glass, StatusDot } from "@/components/foresales/ui";
import { LogoMark } from "@/components/foresales/Logo";
import { useHealth } from "@/hooks/use-foresales";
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

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);

  // Typewriter reveal for the latest assistant message
  useEffect(() => {
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== "assistant" || (last.shown ?? 0) >= last.text.length) return;
    const t = setTimeout(() => setMsgs((m) => m.map((x) => (x.id === last.id ? { ...x, shown: Math.min(x.text.length, (x.shown ?? 0) + 6) } : x))), 12);
    return () => clearTimeout(t);
  }, [msgs]);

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

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[560px] flex-col gap-4">
      <Glass className="relative flex items-center justify-between overflow-hidden p-4 md:p-5">
        <div className="pointer-events-none absolute -left-10 -top-16 h-40 w-64 rounded-full bg-fire opacity-15 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="relative"><LogoMark className="h-11 w-11" /><span className="absolute -bottom-0.5 -right-0.5"><StatusDot state={ai} /></span></div>
          <div>
            <h1 className="font-display text-lg font-semibold tracking-tight">ForeSales <span className="text-fire">AI</span></h1>
            <p className="text-xs text-muted-foreground">AI-powered sales intelligence · Google Gemini</p>
          </div>
        </div>
        <div className="relative flex items-center gap-2">
          <div className="hidden gap-3 text-xs sm:flex">
            <span className="flex items-center gap-1.5"><StatusDot state={backend} />Backend {backend === "ok" ? "connected" : backend === "loading" ? "checking" : "offline"}</span>
            <span className="flex items-center gap-1.5"><StatusDot state={ai} />Model {ai === "ok" ? "responding" : ai === "down" ? "unavailable" : ai === "loading" ? "checking" : "not yet tested"}</span>
          </div>
          <button onClick={() => setMsgs([])} disabled={!msgs.length} className="rounded-lg border border-glass-border p-2 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40" aria-label="Clear conversation"><Trash2 className="h-4 w-4" /></button>
        </div>
      </Glass>

      <Glass className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto p-4 md:p-6">
          {!msgs.length && (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-fire shadow-glow"><Bot className="h-6 w-6 text-primary-foreground" /></div>
              <h2 className="mt-4 text-xl font-semibold tracking-tight">Ask anything about your sales</h2>
              <p className="mt-1 text-sm text-muted-foreground">Open questions are answered by Google Gemini via FastAPI.</p>
              <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                {PROMPTS.map((p) => (
                  <button key={p} onClick={() => send(p)} className="rounded-xl border border-glass-border bg-muted px-4 py-3 text-left text-sm transition-all hover:border-primary/40 hover:shadow-glow">{p}</button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m) => (
            <div key={m.id} className={cn("flex gap-3", m.role === "user" && "flex-row-reverse")}>
              <div className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", m.role === "user" ? "bg-accent" : m.role === "error" ? "border border-primary/40 bg-primary/10" : "bg-fire")}>
                {m.role === "user" ? <User className="h-4 w-4" /> : <Bot className={cn("h-4 w-4", m.role === "error" ? "text-primary" : "text-primary-foreground")} />}
              </div>
              <div className={cn("group", m.sections?.length ? "w-full max-w-3xl" : "max-w-[80%]", m.role === "user" && "text-right")}>
                {m.sections?.length ? <ChatAnswer sections={m.sections} /> : <div className={cn("inline-block whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-left text-sm leading-relaxed",
                  m.role === "user" ? "rounded-tr-sm bg-fire text-primary-foreground" : m.role === "error" ? "rounded-tl-sm border border-primary/30 bg-primary/5 text-foreground" : "rounded-tl-sm border border-glass-border bg-surface")}>
                  {m.role === "assistant" ? m.text.slice(0, m.shown ?? m.text.length) : m.text}
                </div>}
                <div className={cn("mt-1 flex items-center gap-2 text-[10px] text-muted-foreground", m.role === "user" && "justify-end")}>
                  {m.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  {m.role === "assistant" && (
                    <button onClick={() => { navigator.clipboard.writeText(m.text); setCopied(m.id); toast.success("Copied"); setTimeout(() => setCopied(null), 1500); }} className="opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus:opacity-100" aria-label="Copy response">
                      {copied === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex gap-3">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-fire"><Bot className="h-4 w-4 text-primary-foreground" /></div>
              <div className="flex items-center gap-1 animate-sheen rounded-2xl rounded-tl-sm border border-glass-border bg-surface px-4 py-3" role="status">
                {[0, 1, 2].map((i) => <span key={i} className="animate-typing h-1.5 w-1.5 rounded-full bg-ember" style={{ animationDelay: `${i * 0.15}s` }} />)}
                <span className="ml-2 text-xs text-muted-foreground">Thinking…</span>
              </div>
            </div>
          )}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-border p-3 md:p-4">
          <div className="flex items-end gap-2 rounded-xl border border-input bg-muted p-1.5 focus-within:border-primary/50 focus-within:shadow-glow">
            <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1} placeholder="Ask about sales, categories or forecasts…"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
              className="max-h-32 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground" />
            {busy ? (
              <button type="button" onClick={() => ctrl.current?.abort()} className="grid h-9 w-9 place-items-center rounded-lg border border-glass-border" aria-label="Stop"><Square className="h-3.5 w-3.5" /></button>
            ) : (
              <button type="submit" disabled={!input.trim()} className="grid h-9 w-9 place-items-center rounded-lg bg-fire text-primary-foreground disabled:opacity-40" aria-label="Send"><ArrowUp className="h-4 w-4" /></button>
            )}
          </div>
          <p className="mt-2 text-center text-[10px] text-muted-foreground">Sends POST {getChatPath()} to your backend · configure in <Link to="/settings" className="underline">Settings</Link></p>
        </form>
      </Glass>
    </div>
  );
}
