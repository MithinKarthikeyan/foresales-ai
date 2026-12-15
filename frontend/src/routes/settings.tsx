import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PlugZap, Save } from "lucide-react";
import { toast } from "sonner";
import { Panel, PageHeader, FireButton, GhostButton, StatusDot } from "@/components/foresales/ui";
import { api, ApiError, DEFAULT_API_URL, getApiBaseUrl, getChatPath, setApiBaseUrl, setChatPath } from "@/services/api";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — ForeSales" },
      { name: "description", content: "Configure the backend URL and check system health." },
      { property: "og:title", content: "ForeSales Settings" },
      { property: "og:description", content: "Backend configuration and system health." },
    ],
  }),
  component: SettingsPage,
});

type Check = { name: string; path: string; state: "ok" | "down" | "loading"; ms?: number; err?: string };
const ENDPOINTS: [string, () => Promise<unknown>, string][] = [
  ["Root", api.root, "/"], ["Health", api.health, "/health"], ["Summary", api.summary, "/sales/summary"],
  ["Trends", api.trends, "/sales/trends"], ["Categories", api.categories, "/sales/categories"], ["Top categories", api.topCategories, "/sales/top-categories"],
];

function SettingsPage() {
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [chat, setChat] = useState("");
  const [checks, setChecks] = useState<Check[]>([]);
  useEffect(() => { setUrl(getApiBaseUrl()); setChat(getChatPath()); }, []);
  const input = "h-9 w-full rounded-lg border border-input bg-muted px-3 font-mono text-sm outline-none focus:border-primary/50";

  const save = () => { setApiBaseUrl(url || DEFAULT_API_URL); setChatPath(chat || "/chat"); qc.invalidateQueries(); toast.success("Settings saved"); };
  const test = async () => {
    save();
    setChecks(ENDPOINTS.map(([name, , path]) => ({ name, path, state: "loading" })));
    await Promise.all(ENDPOINTS.map(async ([name, fn, path], i) => {
      const t = performance.now();
      try { await fn(); setChecks((c) => c.map((x, j) => (j === i ? { name, path, state: "ok", ms: Math.round(performance.now() - t) } : x))); }
      catch (e) { const er = e as ApiError; setChecks((c) => c.map((x, j) => (j === i ? { name, path, state: "down", err: `${er.message}${er.detail ? ` — ${er.detail}` : ""}` } : x))); }
    }));
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" subtitle="Backend configuration and system health." />
      <Panel title="Backend connection">
        <div className="grid gap-4 md:grid-cols-2">
          <div><label className="mb-1.5 block text-xs text-muted-foreground" htmlFor="url">FastAPI base URL</label><input id="url" className={input} value={url} onChange={(e) => setUrl(e.target.value)} /></div>
          <div><label className="mb-1.5 block text-xs text-muted-foreground" htmlFor="chat">Chat endpoint path (POST)</label><input id="chat" className={input} value={chat} onChange={(e) => setChat(e.target.value)} /></div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Default from <code className="font-mono">VITE_API_BASE_URL</code>: {DEFAULT_API_URL}. Saved in this browser only.</p>
        <div className="mt-4 flex gap-2"><FireButton onClick={test}><PlugZap className="h-4 w-4" /> Test connection</FireButton><GhostButton onClick={save}><Save className="h-3.5 w-3.5" /> Save</GhostButton></div>
      </Panel>

      {checks.length > 0 && (
        <Panel title="System health">
          <ul className="divide-y divide-border">
            {checks.map((c) => (
              <li key={c.path} className="flex flex-col gap-1 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="flex items-center gap-2"><StatusDot state={c.state} />{c.name} <code className="font-mono text-xs text-muted-foreground">{c.path}</code></span>
                <span className="break-all font-mono text-xs text-muted-foreground">{c.state === "ok" ? `${c.ms} ms` : c.state === "loading" ? "…" : c.err}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="AI chat integration" subtitle="Add this to your FastAPI app if it has no chat endpoint yet">
        <pre className="overflow-x-auto rounded-xl border border-border bg-background p-4 font-mono text-xs leading-relaxed text-muted-foreground">{`from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app.add_middleware(CORSMiddleware, allow_origins=["*"],  # tighten for production
                   allow_methods=["*"], allow_headers=["*"])

class ChatIn(BaseModel):
    question: str

@app.post("/chat")
def chat(body: ChatIn):
    answer = run_gemini_agent(body.question)   # your existing Gemini agent
    return {"answer": answer}`}</pre>
      </Panel>

      <Panel title="About"><div className="text-sm">ForeSales v1.0.0 · Built by <span className="text-fire font-semibold">MITHN</span></div></Panel>
    </div>
  );
}
