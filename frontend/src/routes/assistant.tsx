import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MessagesSquare, Bot, CalendarDays, Check, Copy, Database, Download, Gauge, MessageSquarePlus, Pin, PinOff, Plus, Send, Sparkle, Sparkles, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Glass, IconChip, PageHeader, SearchPill, StatusDot, FilterChip } from "@/components/foresales/ui";
import { BrandMark } from "@/components/foresales/Logo";
import { LedNumber } from "@/components/foresales/Led";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FAV_SERIES, HORIZON, useDatasetKey, useHealth, useLeaderboard, useNextDaysForecast, useTrends } from "@/hooks/use-foresales";
import { gaugeScale } from "@/lib/overview";
import { fmtCompact2, fmtDate } from "@/lib/format";
import { ChatAnswer } from "@/components/foresales/ChatAnswer";
import { useMotionOk } from "@/components/foresales/motion";
import { PENDING_QUESTION_KEY } from "@/components/foresales/CommandPalette";
import { api, ApiError, getChatPath, toAnswer, toSections } from "@/services/api";
import { loadThreads, newThreadId, saveThreads, titleFrom, type Thread, type ThreadMsg } from "@/lib/threads";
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

const PROMPTS = [
  "Give me an overall sales summary.",
  "What are my total sales and which category sells the most?",
  "How much revenue did kurta make?",
  "What were the best and worst sales days?",
  "Show me a 7-day sales forecast.",
  "Which product line should I focus on?",
];

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
function ago(iso: string, now: number) {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "1 day ago" : `${d} days ago`;
}

function Assistant() {
  const health = useHealth();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState<{ id: number; shown: number } | null>(null);
  const [aiState, setAiState] = useState<"unknown" | "ok" | "down">("unknown");
  const [copied, setCopied] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | "pinned">("all");
  const [q, setQ] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const ctrl = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const ok = useMotionOk();

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  // Load saved conversations once (browser only).
  useEffect(() => { const t = loadThreads(); setThreads(t); setActiveId(t[0]?.id ?? null); }, []);

  const active = threads.find((t) => t.id === activeId) ?? null;
  const msgs = useMemo(() => active?.msgs ?? [], [active]);

  const update = useCallback((fn: (list: Thread[]) => Thread[]) => setThreads((list) => saveThreads(fn(list))), []);

  // A question typed into the command palette (Ctrl+K) arrives through sessionStorage.
  useEffect(() => {
    const pending = sessionStorage.getItem(PENDING_QUESTION_KEY);
    if (pending) { sessionStorage.removeItem(PENDING_QUESTION_KEY); void send(pending, true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll the message list only (never the page).
  useEffect(() => {
    const el = box.current;
    if (el && (msgs.length || busy)) el.scrollTo({ top: el.scrollHeight, behavior: ok ? "smooth" : "auto" });
  }, [msgs.length, busy, typed?.shown, ok]);

  // Typewriter reveal for the newest plain-text answer (rAF, about 6 characters a frame).
  useEffect(() => {
    if (!typed) return;
    const m = msgs.find((x) => x.id === typed.id);
    if (!m || typed.shown >= m.text.length) { setTyped(null); return; }
    const r = requestAnimationFrame(() => setTyped((t) => (t ? { ...t, shown: t.shown + 6 } : t)));
    return () => cancelAnimationFrame(r);
  }, [typed, msgs]);

  const copy = (m: ThreadMsg) => { void navigator.clipboard.writeText(m.text); setCopied(m.id); toast.success("Copied"); setTimeout(() => setCopied(null), 1500); };

  function newChat() {
    if (busy) ctrl.current?.abort();
    setListOpen(false);
    setActiveId(null);
    setInput("");
    inputRef.current?.focus();
  }

  async function send(raw: string, fresh = false) {
    const question = raw.trim();
    if (!question || busy) return;
    setInput("");
    const at = new Date().toISOString();
    const userMsg: ThreadMsg = { id: Date.now(), role: "user", text: question, at };
    let id = fresh ? null : activeId;
    if (!id) {
      id = newThreadId();
      const t: Thread = { id, title: titleFrom(question), created: at, updated: at, msgs: [userMsg] };
      update((list) => [t, ...list]);
      setActiveId(id);
    } else {
      const tid = id;
      update((list) => list.map((t) => (t.id === tid ? { ...t, updated: at, msgs: [...t.msgs, userMsg] } : t)));
    }
    const tid = id;
    setBusy(true);
    ctrl.current = new AbortController();
    let reply: ThreadMsg;
    try {
      const res = await api.chat(question, ctrl.current.signal);
      setAiState("ok");
      const text = toAnswer(res);
      const sections = toSections(res);
      reply = { id: Date.now() + 1, role: "assistant", text, sections, at: new Date().toISOString() };
      if (!sections?.length && ok) setTyped({ id: reply.id, shown: 0 });
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 404) setAiState("down");
      const text = err.status === 404
        ? `The chat endpoint ${getChatPath()} was not found on your backend. Add a POST endpoint that accepts {"question": "..."} and returns {"answer": "..."}; see Settings.`
        : `${err.message}${err.detail ? ` (${err.detail})` : ""}`;
      reply = { id: Date.now() + 1, role: "error", text, at: new Date().toISOString() };
    } finally {
      setBusy(false);
      ctrl.current = null;
    }
    update((list) => list.map((t) => (t.id === tid ? { ...t, updated: reply.at, msgs: [...t.msgs, reply] } : t)));
  }

  const backend = health.isLoading ? "loading" : health.isSuccess ? "ok" : "down";
  const ai = aiState === "ok" ? "ok" : aiState === "down" || backend === "down" ? "down" : backend === "loading" ? "loading" : "warn";
  const answers = threads.reduce((n, t) => n + t.msgs.filter((m) => m.role === "assistant").length, 0);
  const lastAnswer = [...msgs].reverse().find((m) => m.role === "assistant") ?? null;
  const shownThreads = useMemo(() => threads
    .filter((t) => filter === "all" || t.pinned)
    .filter((t) => !q.trim() || `${t.title} ${t.msgs.map((m) => m.text).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase())), [threads, filter, q]);

  const exportThread = () => {
    if (!active) return;
    const md = [`# ${active.title}`, "", ...active.msgs.map((m) => `**${m.role === "user" ? "You" : m.role === "error" ? "Error" : "ForeSales AI"}** · ${fmtDate(m.at)} ${time(m.at)}\n\n${m.text}\n`)].join("\n");
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    Object.assign(document.createElement("a"), { href: url, download: `foresales-chat-${active.id}.md` }).click();
    URL.revokeObjectURL(url);
  };

  const threadPanel = (
    <>
          <div className="flex items-center gap-2 p-1">
            <SearchPill value={q} onChange={setQ} placeholder="Search chats…" className="flex-1" />
            <button onClick={newChat} className="press grid h-10 w-10 shrink-0 place-items-center rounded-full bg-fire text-white" aria-label="New chat"><MessageSquarePlus className="h-4 w-4" /></button>
          </div>
          <div className="flex gap-1.5 px-1 pb-2 pt-1.5">
            <FilterChip tone="ink" active={filter === "all"} onClick={() => setFilter("all")} label="All" count={threads.length} />
            <FilterChip tone="ink" active={filter === "pinned"} onClick={() => setFilter("pinned")} label="Pinned" count={threads.filter((t) => t.pinned).length} />
          </div>
          <ul className="scroll-thin -mx-1 flex-1 space-y-0.5 overflow-y-auto px-1">
            <AnimatePresence initial={false}>
              {shownThreads.map((t) => {
                const last = t.msgs.at(-1);
                return (
                  <motion.li key={t.id} layout={ok ? "position" : false} initial={ok ? { opacity: 0, y: -6 } : false} animate={{ opacity: 1, y: 0 }} exit={ok ? { opacity: 0, x: -20 } : { opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 40 }}>
                    <div className={cn("group relative rounded-2xl transition-colors", t.id === activeId ? "bg-muted" : "hover:bg-muted/60")}>
                      <button onClick={() => { setActiveId(t.id); setListOpen(false); }} className="block w-full px-3 py-3 pr-14 text-left" aria-current={t.id === activeId ? "true" : undefined}>
                        <span className="flex items-center gap-1.5 text-[13.5px] font-semibold"><span className="truncate">{t.title}</span>{t.pinned && <Pin className="h-3 w-3 shrink-0 text-ember" aria-label="Pinned" />}</span>
                        <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{last?.role === "assistant" ? "AI: " : ""}{last?.text.replace(/\s+/g, " ").slice(0, 80)}</span>
                      </button>
                      <span className="absolute right-3 top-3 text-[11px] text-muted-foreground group-hover:opacity-0 [@media(hover:none)]:hidden">{ago(t.updated, now)}</span>
                      <span className="absolute right-2 top-2 flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                        <button onClick={() => update((l) => l.map((x) => (x.id === t.id ? { ...x, pinned: !x.pinned } : x)))} className="grid h-7 w-7 place-items-center rounded-full hover:bg-card" aria-label={t.pinned ? "Unpin" : "Pin"}>{t.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}</button>
                        <button onClick={() => { update((l) => l.filter((x) => x.id !== t.id)); if (t.id === activeId) setActiveId(null); }} className="grid h-7 w-7 place-items-center rounded-full hover:bg-card hover:text-destructive" aria-label="Delete conversation"><Trash2 className="h-3.5 w-3.5" /></button>
                      </span>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
            {!shownThreads.length && <li className="px-3 py-10 text-center text-[12.5px] text-muted-foreground">{threads.length ? "No chats match." : "Your conversations will show up here."}</li>}
          </ul>
    </>
  );

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={`${threads.length} conversation${threads.length === 1 ? "" : "s"} · saved in this browser`} title="Assistant"
        led={{ text: String(answers).padStart(3, "0"), label: "Answers so far" }} />

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[300px_minmax(0,1fr)_320px]">
        {/* Conversations */}
        <Glass className="hidden h-[min(78vh,800px)] min-h-[560px] min-w-0 flex-col p-3 xl:flex">
          {threadPanel}
        </Glass>

        {/* Chat */}
        <Glass className="flex h-[min(78vh,800px)] min-h-[560px] min-w-0 flex-col">
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <span className="relative"><BrandMark className="h-11 w-11" /><span className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-card"><StatusDot state={ai} /></span></span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15.5px] font-semibold">{active?.title ?? "New conversation"}</div>
              <div className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><span className={cn("h-1.5 w-1.5 rounded-full", ai === "ok" ? "bg-success" : ai === "down" ? "bg-destructive" : "bg-muted-foreground")} />{busy ? "AI is answering this chat…" : ai === "down" ? "AI unavailable" : "ForeSales AI · Gemini"}</div>
            </div>
            {active && <button onClick={exportThread} className="press hidden h-10 items-center gap-1.5 rounded-full px-3 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground sm:inline-flex" aria-label="Export conversation"><Download className="h-4 w-4" /></button>}
            <Popover open={listOpen} onOpenChange={setListOpen}>
              <PopoverTrigger className="press inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[13px] font-medium hover:bg-accent xl:hidden" aria-label="Saved chats">
                <MessagesSquare className="h-4 w-4" /><span className="num">{threads.length}</span>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={8} className="flex h-[min(70vh,560px)] w-[min(92vw,360px)] flex-col rounded-[22px] p-2">{threadPanel}</PopoverContent>
            </Popover>
            <button onClick={newChat} className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-info-soft px-3 text-[13.5px] font-medium text-info-ink hover:brightness-95 sm:px-4" aria-label="New chat"><Plus className="h-4 w-4" /><span className="hidden sm:inline">New chat</span></button>
          </div>

          <div ref={box} className="scroll-thin flex-1 space-y-5 overflow-y-auto p-4 md:p-6" aria-live="polite">
            {!msgs.length && !busy && (
              <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
                <div className="grid h-16 w-16 place-items-center rounded-full bg-[var(--ai)] shadow-[0_16px_40px_-14px_var(--orange-glow)]"><Sparkles className="h-7 w-7 text-white" /></div>
                <h2 className="mt-4 text-[22px] font-semibold tracking-tight">Ask anything about your sales</h2>
                <p className="mt-1 text-sm text-muted-foreground">Try one of these, or press Ctrl K anywhere and type a question.</p>
                <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                  {PROMPTS.map((p, i) => (
                    <button key={p} onClick={() => void send(p)} className="card-lift row-in rounded-2xl border border-border bg-muted px-4 py-3 text-left text-sm" style={{ animationDelay: `${i * 40}ms` }}>{p}</button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m) => {
              const shown = typed?.id === m.id ? typed.shown : m.text.length;
              return (
                <motion.div key={m.id} className={cn("flex flex-col", m.role === "user" ? "items-start" : "items-end")}
                  initial={ok ? { opacity: 0, y: 10, scale: 0.98 } : false} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 32 }}>
                  {m.role !== "user" && (
                    <div className="mb-1 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                      <Sparkle className={cn("h-3 w-3", m.role === "error" ? "text-destructive" : "fill-[#E5484D] text-[#E5484D]")} aria-hidden />{m.role === "error" ? "Error" : "AI"} · {time(m.at)}
                    </div>
                  )}
                  <div className={cn("group min-w-0", m.sections?.length ? "w-full max-w-3xl" : "max-w-[88%] md:max-w-[75%]")}>
                    {m.sections?.length ? <div className="min-w-0 overflow-x-auto rounded-[22px] border border-info-ink/15 bg-info-soft/60 p-3"><ChatAnswer sections={m.sections} /></div> : (
                      <div className={cn("inline-block max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[22px] px-4 py-3 text-left text-[14.5px] leading-relaxed",
                        m.role === "user" ? "bg-muted text-foreground" : m.role === "error" ? "bg-danger-soft text-danger-ink" : "bg-[var(--ai)] text-white shadow-[0_12px_28px_-14px_var(--orange-glow)]")}>
                        {m.text.slice(0, shown)}
                      </div>
                    )}
                    <div className={cn("mt-1 flex items-center gap-2 text-[11px] text-muted-foreground", m.role !== "user" && "justify-end")}>
                      {m.role === "user" && time(m.at)}
                      {m.role === "assistant" && (
                        <button onClick={() => copy(m)} className="opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100" aria-label="Copy response">
                          {copied === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
            {busy && (
              <div className="flex flex-col items-end">
                <div className="mb-1 flex items-center gap-1.5 text-[12px] text-muted-foreground"><Sparkle className="h-3 w-3 fill-[#E5484D] text-[#E5484D]" aria-hidden />AI</div>
                <div className="flex items-center gap-1 rounded-[22px] bg-muted px-4 py-3.5" role="status" aria-label="AI is typing">
                  {[0, 1, 2].map((i) => <span key={i} className="animate-typing h-1.5 w-1.5 rounded-full bg-foreground/50" style={{ animationDelay: `${i * 0.15}s` }} />)}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="p-3 md:p-4">
            <div className="flex items-end gap-2">
              <Popover>
                <PopoverTrigger className="press grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border bg-card hover:bg-accent" aria-label="Suggested questions"><Plus className="h-5 w-5" /></PopoverTrigger>
                <PopoverContent align="start" side="top" sideOffset={10} className="w-80 rounded-[20px] p-1.5">
                  <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Suggestions</div>
                  {PROMPTS.map((p) => <button key={p} type="button" onClick={() => void send(p)} className="block w-full rounded-xl px-2.5 py-2 text-left text-[13px] hover:bg-accent">{p}</button>)}
                </PopoverContent>
              </Popover>
              <div className="flex min-h-12 flex-1 items-end rounded-[24px] border border-input bg-muted pl-4 pr-1.5 transition-shadow focus-within:border-[var(--ai)] focus-within:shadow-[0_0_0_4px_var(--orange-glow)]">
                <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} rows={1} placeholder={busy ? "AI is replying…" : "Ask about sales, categories or forecasts…"} aria-label="Your question"
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
                  className="max-h-32 flex-1 resize-none bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
                {busy ? (
                  <button type="button" onClick={() => ctrl.current?.abort()} className="press my-1.5 grid h-9 w-9 place-items-center rounded-full border border-border bg-card" aria-label="Stop"><Square className="h-3.5 w-3.5" /></button>
                ) : (
                  <button type="submit" disabled={!input.trim()} className="press my-1.5 grid h-9 w-9 place-items-center rounded-full bg-[var(--ai)] text-white transition-opacity disabled:opacity-40" aria-label="Send"><Send className="h-4 w-4" /></button>
                )}
              </div>
            </div>
            <p className="mt-2 break-words text-center text-[11px] text-muted-foreground">Sends POST {getChatPath()} to your backend · chats stay in this browser · <Link to="/settings" className="underline">Settings</Link></p>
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
    <aside className="flex min-w-0 flex-col gap-4" aria-label="Context">
      <Glass className="card-lift min-w-0 p-5">
        <div className="flex items-center gap-2.5"><IconChip icon={Database} className="h-10 w-10" /><div><div className="text-[15.5px] font-semibold">{fav ? "Favorita grocery" : "Amazon sales"}</div><div className="text-[12.5px] text-muted-foreground">Dataset the AI answers from</div></div></div>
        <dl className="mt-4 space-y-3 text-[13px]">
          <div className="flex items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-muted"><CalendarDays className="h-4 w-4" aria-hidden /></span><span>{pts.length ? `${fmtDate(pts[0]!.label)} – ${fmtDate(pts.at(-1)!.label)}` : "Range loading…"}<span className="block text-[11.5px] text-muted-foreground">{pts.length ? `${pts.length} days of sales` : ""}</span></span></div>
          <div className="flex items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-muted"><Gauge className="h-4 w-4" aria-hidden /></span><span>{gauge?.chosen ? `${gauge.chosen.label}` : "Model scores loading…"}<span className="block text-[11.5px] text-muted-foreground">{gauge?.chosen ? `${gauge.key.toUpperCase()} ${gauge.key === "mape" ? `${gauge.chosen.value.toFixed(1)}%` : gauge.chosen.value.toFixed(3)} in backtest` : ""}</span></span></div>
        </dl>
      </Glass>

      <div className="card-lift relative min-w-0 rounded-[var(--radius)] border border-emerald-500/20 bg-[radial-gradient(120%_90%_at_0%_0%,rgb(16_185_129/0.15)_0%,rgb(255_255_255/0.88)_55%,rgb(241_245_249/0.92)_100%)] p-5 text-foreground shadow-[var(--shadow-card)] dark:bg-[radial-gradient(120%_90%_at_0%_0%,rgb(16_185_129/0.22)_0%,rgb(10_22_17/0.90)_55%,rgb(6_12_10/0.96)_100%)]">
        <div className="flex items-start justify-between gap-2">
          <div><div className="text-[16.5px] font-semibold">Forecast</div><div className="text-[12.5px] text-muted-foreground">Next {HORIZON} days{fav ? ` · store ${FAV_SERIES.store}, ${FAV_SERIES.family}` : ""}</div></div>
          <span className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11.5px] text-emerald-700 dark:text-emerald-300">{fc.isLoading ? "Loading" : fc.isError ? "Unavailable" : "Predicted"}</span>
        </div>
        <div className="mt-7">
          {fc.isLoading ? <div className="h-12 w-40 animate-pulse rounded-lg bg-foreground/10" /> : <LedNumber text={total != null ? fmt2(total) : null} label={`Predicted total, next ${HORIZON} days: ${total != null ? fmt2(total) : "not available"}`} className="kpi-3d text-[48px]" />}
        </div>
        <p className="mt-3 text-[12.5px] text-muted-foreground">{fc.data?.rows.some((r) => r.lower != null) ? "Each day comes with an 80% band." : "Predicted, not actual sales."}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onCopy} disabled={!lastAnswer} className="press h-11 rounded-full border border-border bg-surface text-[13.5px] font-medium text-foreground hover:bg-accent disabled:opacity-40">Copy answer</button>
          <Link to="/forecast" className="press inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-fire text-[13.5px] font-medium text-white"><Check className="h-4 w-4" aria-hidden />Open forecast</Link>
        </div>
      </div>

      <Glass className="card-lift min-w-0 p-5">
        <div className="flex items-center gap-2 text-[15px] font-semibold"><Sparkle className="h-4 w-4" aria-hidden />AI note</div>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">Parts of an answer marked “From your data” are calculated by the backend. Parts marked “AI-generated” are written by Gemini, so check those numbers against the Overview.</p>
        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-muted px-3 py-2 text-[12px] text-muted-foreground"><Bot className="h-3.5 w-3.5 shrink-0" />Conversations are saved only in this browser.</div>
      </Glass>
    </aside>
  );
}
