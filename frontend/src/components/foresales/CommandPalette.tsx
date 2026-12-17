import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDownUp, ArrowUpRight, Bot, CornerDownLeft, Database, FileText, Moon, TrendingUp } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { matchPages } from "@/lib/commands";
import { setPrefs, usePrefs } from "@/lib/prefs";

export const PENDING_QUESTION_KEY = "foresales.pendingQuestion";

const item = "flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-[13.5px] text-white/85 data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-white";
const chip = "grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/[0.08] text-white/80";

/** Ctrl/Cmd+K: jump to a page, run an action, or send the typed text to the AI assistant. Dark, like a launcher. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const prefs = usePrefs();
  const [q, setQ] = useState("");
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [open, onOpenChange]);
  useEffect(() => { if (!open) setQ(""); }, [open]);

  const go = (to: string) => { onOpenChange(false); navigate({ to }); };
  const ask = () => { sessionStorage.setItem(PENDING_QUESTION_KEY, q.trim()); go("/assistant"); };
  const other = prefs.dataset === "amazon" ? "favorita" : "amazon";
  const actions = [
    { key: "forecast", label: "Generate a forecast", icon: TrendingUp, run: () => go("/forecast") },
    { key: "dataset", label: `Switch dataset to ${other === "amazon" ? "Amazon sales" : "Favorita grocery"}`, icon: Database, run: () => { setPrefs({ dataset: other }); qc.invalidateQueries(); onOpenChange(false); } },
    { key: "report", label: "Download a dataset report (PDF / Excel)", icon: FileText, run: () => go("/report") },
    { key: "theme", label: prefs.theme === "dark" ? "Use the light theme" : "Use the dark theme", icon: Moon, run: () => { setPrefs({ theme: prefs.theme === "dark" ? "light" : "dark" }); onOpenChange(false); } },
  ];
  const pages = matchPages(q);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="dark top-[18%] max-w-[560px] translate-y-0 overflow-hidden rounded-[22px] border border-white/10 bg-[#111113] p-0 text-white shadow-[0_40px_100px_-30px_rgb(0_0_0/0.8)] [&>button]:hidden">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <Command className="bg-transparent text-white [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.14em] [&_[cmdk-group-heading]]:text-white/50 [&_[cmdk-input-wrapper]]:border-white/10 [&_[cmdk-input-wrapper]]:px-4 [&_[cmdk-input]]:h-14 [&_[cmdk-input]]:text-[15px] [&_[cmdk-input]]:text-white [&_[cmdk-input]]:outline-none [&_[cmdk-input]]:placeholder:text-white/40">
          <CommandInput placeholder="Jump to a page, run an action, or ask the AI…" value={q} onValueChange={setQ} aria-label="Search pages or ask the AI" />
          <CommandList className="max-h-[380px] px-2 pb-2">
            <CommandEmpty className="py-6 text-center text-sm text-white/60">No page matches. Ask the AI below.</CommandEmpty>
            {q.trim().length > 2 && (
              <CommandGroup heading="Ask">
                <CommandItem value={`ask ${q}`} onSelect={ask} className={item}>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-fire text-white"><Bot className="h-4 w-4" aria-hidden /></span>
                  <span className="truncate">Ask the AI: “{q.trim()}”</span>
                  <CornerDownLeft className="ml-auto h-3.5 w-3.5 text-white/40" aria-hidden />
                </CommandItem>
              </CommandGroup>
            )}
            <CommandGroup heading="Actions">
              {actions.map((a) => (
                <CommandItem key={a.key} value={`action ${a.label}`} onSelect={a.run} className={item}>
                  <span className={chip}><a.icon className="h-4 w-4" aria-hidden /></span>{a.label}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading="Go to">
              {pages.map((p) => (
                <CommandItem key={p.to} value={`${p.label} ${p.keywords}`} onSelect={() => go(p.to)} className={item}>
                  <span className={chip}><ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></span>{p.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <div className="flex items-center gap-4 border-t border-white/10 px-4 py-2.5 text-[11.5px] text-white/50">
            <span className="flex items-center gap-1.5"><kbd className="rounded bg-white/10 px-1 py-px"><ArrowDownUp className="h-3 w-3" /></kbd>Move</span>
            <span className="flex items-center gap-1.5"><kbd className="rounded bg-white/10 px-1 py-px"><CornerDownLeft className="h-3 w-3" /></kbd>Open</span>
            <span className="flex items-center gap-1.5"><kbd className="rounded bg-white/10 px-1.5 py-px font-sans">Esc</kbd>Close</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
