import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownUp, ArrowUpRight, Bot, CornerDownLeft, Database, FileText, Loader2, Moon, Package, ShoppingBag, Sparkles, TrendingUp, Download } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { matchPages } from "@/lib/commands";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { api } from "@/services/api";
import { fmtMoney, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const PENDING_QUESTION_KEY = "foresales.pendingQuestion";

const item = "flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-[13.5px] text-foreground/85 transition-colors data-[selected=true]:bg-accent data-[selected=true]:text-foreground";
const chip = "grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border bg-surface text-foreground/80";
const kbd = "ml-auto rounded-md border border-border bg-muted px-1.5 py-px font-sans text-[10.5px] text-muted-foreground";

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** Ctrl/Cmd+K: find an order or product, run an action, jump to a page, or ask the AI. Dark, like a launcher. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const prefs = usePrefs();
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 180);
  const amazon = prefs.dataset === "amazon";
  const searchOn = open && amazon && dq.length >= 2;
  const orders = useQuery({ queryKey: ["palette-orders", dq], queryFn: ({ signal }) => api.orders({ q: dq, limit: 4 }, signal), enabled: searchOn, staleTime: 60_000, retry: 0, placeholderData: keepPreviousData });
  const products = useQuery({ queryKey: ["palette-products", dq], queryFn: ({ signal }) => api.products({ q: dq, limit: 3 }, signal), enabled: searchOn, staleTime: 60_000, retry: 0, placeholderData: keepPreviousData });

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [open, onOpenChange]);
  useEffect(() => {
    if (!open) {
      setQ("");
      setSelected("");
    }
  }, [open]);

  const close = () => onOpenChange(false);
  const go = (to: string, search?: Record<string, string>) => { close(); void navigate({ to, search: search as never }); };
  const ask = () => { sessionStorage.setItem(PENDING_QUESTION_KEY, q.trim()); go("/assistant"); };
  const other = prefs.dataset === "amazon" ? "favorita" : "amazon";
  const actions = [
    { key: "forecast", label: "Generate a 14-day forecast", icon: TrendingUp, hint: "G F", run: () => go("/forecast") },
    ...(amazon ? [
      { key: "returned", label: "Show returned orders", icon: ShoppingBag, hint: "", run: () => go("/sample-orders", { status: "returned" }) },
      { key: "quiet", label: "Review sizes that went quiet", icon: Package, hint: "", run: () => go("/sample-products", { quiet: "1" }) },
    ] : []),
    { key: "dataset", label: `Switch to ${other === "amazon" ? "Amazon sales" : "Favorita grocery"}`, icon: Database, hint: "", run: () => { setPrefs({ dataset: other }); void qc.invalidateQueries(); close(); } },
    { key: "report", label: "Download the demo sales report", icon: Download, hint: "", run: () => go("/reports") },
    { key: "dsreport", label: "Dataset report (PDF / Excel)", icon: FileText, hint: "", run: () => go("/report") },
    { key: "theme", label: prefs.theme === "dark" ? "Use the light theme" : "Use the dim theme", icon: Moon, hint: "", run: () => { setPrefs({ theme: prefs.theme === "dark" ? "light" : "dark" }); close(); } },
  ];
  const pages = matchPages(q);
  const orderRows = searchOn ? orders.data?.rows ?? [] : [];
  const productRows = searchOn ? products.data?.rows ?? [] : [];
  const loading = searchOn && (orders.isFetching || products.isFetching);
  // Highlight the first hit when search results arrive (cmdk keeps the old selection otherwise).
  const [selected, setSelected] = useState("");
  const firstHit = orderRows[0]
    ? `order ${orderRows[0].order_id}`
    : productRows[0]
      ? `product ${productRows[0].style}`
      : "";
  useEffect(() => {
    if (firstHit) setSelected(firstHit);
    else setSelected("");
  }, [firstHit, q]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-popover top-[14%] max-w-[600px] translate-y-0 overflow-hidden rounded-[24px] p-0 text-foreground [&>button]:hidden">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <Command shouldFilter={false} value={selected} onValueChange={setSelected} className="bg-transparent text-foreground [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.14em] [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-input-wrapper]]:border-border [&_[cmdk-input-wrapper]]:px-4 [&_[cmdk-input]]:h-14 [&_[cmdk-input]]:text-[15px] [&_[cmdk-input]]:text-foreground [&_[cmdk-input]]:caret-[var(--orange-vivid)] [&_[cmdk-input]]:outline-none [&_[cmdk-input]]:placeholder:text-muted-foreground">
          <div className="relative">
            <CommandInput placeholder={amazon ? "Search orders, products, pages… or ask the AI" : "Jump to a page, run an action, or ask the AI…"} value={q} onValueChange={setQ} aria-label="Search" />
            <span className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-2">
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden />}
              <kbd className="rounded-md border border-border bg-muted px-1.5 py-px font-sans text-[10.5px] text-muted-foreground">esc</kbd>
            </span>
          </div>
          <CommandList className="scroll-thin max-h-[min(460px,60vh)] px-2 pb-2">
            <CommandEmpty className="py-6 text-center text-sm text-muted-foreground">Nothing matches. Press Enter to ask the AI.</CommandEmpty>

            {orderRows.length > 0 && (
              <CommandGroup heading="Orders">
                {orderRows.map((o) => (
                  <CommandItem key={o.order_id} value={`order ${o.order_id}`} onSelect={() => go("/sample-orders", { order: o.order_id })} className={item}>
                    <span className={chip}><ShoppingBag className="h-4 w-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground"><span className="font-mono text-[12.5px]">#{o.order_id}</span> · {o.city ?? o.state}</span>
                      <span className="block truncate text-[12px] text-muted-foreground">{o.summary} · {fmtMoney(o.total)} · {o.group_label} · {shortDate(o.date)}</span>
                    </span>
                    <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground/60" aria-hidden />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {productRows.length > 0 && (
              <CommandGroup heading="Products">
                {productRows.map((p) => (
                  <CommandItem key={p.style} value={`product ${p.style}`} onSelect={() => go("/sample-products", { style: p.style })} className={item}>
                    <span className={cn(chip, `tile-${p.category.toLowerCase().replace(/\s+/g, "-")}`, "border-transparent text-white")}><Package className="h-4 w-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">{p.style} · {p.category}</span>
                      <span className="block truncate text-[12px] text-muted-foreground">{fmtMoney(p.revenue, true)} · {p.units.toLocaleString("en-IN")} units · {p.sizes.length} sizes</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {q.trim().length > 2 && (
              <CommandGroup heading="Ask">
                <CommandItem value={`ask ${q}`} onSelect={ask} className={item}>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--ai)] text-white"><Sparkles className="h-4 w-4" aria-hidden /></span>
                  <span className="truncate">Ask the AI: “{q.trim()}”</span>
                  <span className={kbd}>↵</span>
                </CommandItem>
              </CommandGroup>
            )}

            {(!q.trim() || actions.some((a) => a.label.toLowerCase().includes(q.trim().toLowerCase()))) && (
              <CommandGroup heading="Actions">
                {actions.filter((a) => !q.trim() || a.label.toLowerCase().includes(q.trim().toLowerCase())).map((a, i) => (
                  <CommandItem key={a.key} value={`action ${a.label}`} onSelect={a.run} className={item}>
                    <span className={cn(chip, i === 0 && "border-transparent bg-fire text-white")}><a.icon className="h-4 w-4" aria-hidden /></span>{a.label}
                    {a.hint && <span className={kbd}>{a.hint}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {pages.length > 0 && (
              <CommandGroup heading="Go to">
                {pages.map((p) => (
                  <CommandItem key={p.to} value={`${p.label} ${p.keywords}`} onSelect={() => go(p.to)} className={item}>
                    <span className={chip}><ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></span>{p.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {!amazon && !q && <p className="px-3 pb-2 pt-3 text-[11.5px] text-muted-foreground"><Bot className="mr-1 inline h-3 w-3" />Order and product search works on the Amazon dataset.</p>}
          </CommandList>
          <div className="flex items-center gap-4 border-t border-border px-4 py-2.5 text-[11.5px] text-muted-foreground">
            <span className="flex items-center gap-1.5"><kbd className="rounded border border-border bg-muted px-1 py-px"><ArrowDownUp className="h-3 w-3" /></kbd>Move</span>
            <span className="flex items-center gap-1.5"><kbd className="rounded border border-border bg-muted px-1 py-px"><CornerDownLeft className="h-3 w-3" /></kbd>Open</span>
            <span className="flex items-center gap-1.5"><kbd className="rounded border border-border bg-muted px-1.5 py-px font-sans">?</kbd>Shortcuts</span>
            <span className="ml-auto">Historical data</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
