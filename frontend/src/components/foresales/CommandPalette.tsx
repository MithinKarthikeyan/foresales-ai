import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bot, CornerDownLeft } from "lucide-react";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DialogTitle } from "@/components/ui/dialog";
import { matchPages } from "@/lib/commands";

export const PENDING_QUESTION_KEY = "foresales.pendingQuestion";

/** Ctrl/Cmd+K: jump to a page, or send the typed text to the AI assistant. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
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
  const ask = () => {
    sessionStorage.setItem(PENDING_QUESTION_KEY, q.trim());
    go("/assistant");
  };
  const pages = matchPages(q);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <CommandInput placeholder="Jump to a page, or type a question for the AI…" value={q} onValueChange={setQ} aria-label="Search pages or ask the AI" />
      <CommandList>
        <CommandEmpty>No page matches. Press Enter on “Ask the AI” below.</CommandEmpty>
        <CommandGroup heading="Pages">
          {pages.map((p) => <CommandItem key={p.to} value={`${p.label} ${p.keywords}`} onSelect={() => go(p.to)}>{p.label}</CommandItem>)}
        </CommandGroup>
        {q.trim().length > 2 && (
          <CommandGroup heading="AI Assistant">
            <CommandItem value={`ask ${q}`} onSelect={ask}><Bot className="mr-2 h-4 w-4 text-ember" aria-hidden />Ask: “{q.trim()}” <CornerDownLeft className="ml-auto h-3.5 w-3.5 text-muted-foreground" aria-hidden /></CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
