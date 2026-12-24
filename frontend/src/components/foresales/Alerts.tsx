import { useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Bell, CheckCheck, PackageX, ServerCrash, TrendingDown, Trophy } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useCategoryWeekly, useDatasetKey, useHealth, useLeaderboard } from "@/hooks/use-foresales";
import { useProductStats } from "@/hooks/use-store";
import { gaugeScale, weeklyAttention } from "@/lib/overview";
import { cn } from "@/lib/utils";

export type Alert = { id: string; tone: "danger" | "warn" | "info"; icon: React.ElementType; title: string; detail: string; to: string; search?: Record<string, string> };

/** Alerts worked out from real backend data. Nothing here is a fake notification. */
export function useAlerts(): Alert[] {
  const dataset = useDatasetKey();
  const amazon = dataset === "amazon";
  const health = useHealth();
  const weekly = useCategoryWeekly();
  const board = useLeaderboard();
  const stats = useProductStats(amazon && health.isSuccess);
  return useMemo(() => {
    const out: Alert[] = [];
    if (health.isError) out.push({ id: "backend-down", tone: "danger", icon: ServerCrash, title: "Backend not reachable", detail: "Start the FastAPI server or change its address in Settings.", to: "/settings" });
    for (const a of weeklyAttention(weekly.data).filter((a) => a.trend === "Falling").slice(0, 3)) {
      out.push({ id: `fall-${dataset}-${a.category}-${a.week}`, tone: "danger", icon: TrendingDown, title: `${a.category} fell ${Math.abs(a.pct).toFixed(0)}%`, detail: `Week of ${a.week} vs the week before.`, to: "/demo" });
    }
    const q = stats.data?.quiet;
    if (amazon && q && q.sizes > 0) out.push({ id: `quiet-${q.sizes}`, tone: "warn", icon: PackageX, title: `${q.sizes.toLocaleString("en-IN")} sizes went quiet`, detail: `Across ${q.styles} styles: sold before, no orders in the last ${stats.data?.window.days ?? 14} days.`, to: "/sample-products", search: { quiet: "1" } });
    const g = gaugeScale(board.data?.leaderboard ?? []);
    if (g?.chosen && g.danger != null) {
      const beats = g.chosen.value < g.danger;
      out.push(beats
        ? { id: `model-ok-${dataset}`, tone: "info", icon: Trophy, title: "Model beats every baseline", detail: `${g.chosen.label} has the lowest ${g.key.toUpperCase()} in the backtest.`, to: "/model" }
        : { id: `model-${dataset}`, tone: "warn", icon: AlertTriangle, title: "A baseline beats the model", detail: `Another compared model has a lower ${g.key.toUpperCase()}.`, to: "/model" });
    }
    return out;
  }, [health.isError, weekly.data, stats.data, board.data, dataset, amazon]);
}

const SEEN_KEY = "foresales.alerts.seen";
const listeners = new Set<() => void>();
const readSeen = () => { try { return localStorage.getItem(SEEN_KEY) ?? ""; } catch { return ""; } };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

const TONE = { danger: "bg-danger-soft text-danger-ink", warn: "bg-warn-soft text-warn-ink", info: "bg-info-soft text-info-ink" };

export function BellMenu({ className }: { className?: string }) {
  const alerts = useAlerts();
  const seenRaw = useSyncExternalStore(subscribe, readSeen, () => "");
  const seen = useMemo(() => new Set(seenRaw.split("|")), [seenRaw]);
  const unseen = alerts.filter((a) => !seen.has(a.id)).length;
  const [open, setOpen] = useState(false);
  const markAll = () => {
    try { localStorage.setItem(SEEN_KEY, alerts.map((a) => a.id).join("|")); } catch { /* private mode */ }
    listeners.forEach((l) => l());
  };
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={(o) => { setOpen(o); if (!o && unseen) markAll(); }}>
      <DropdownMenuTrigger className={cn("relative", className)} aria-label={unseen ? `Notifications, ${unseen} new` : "Notifications"}>
        <Bell className="h-4 w-4" aria-hidden />
        {unseen > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#E5484D] px-1 text-[10px] font-semibold text-white ring-2 ring-background">{unseen}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={12} className="glass-popover w-[340px] rounded-[20px] p-2">
        <div className="flex items-center justify-between px-2 pb-2 pt-1">
          <div className="text-[14px] font-semibold">Alerts</div>
          {alerts.length > 0 && <button onClick={markAll} className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"><CheckCheck className="h-3.5 w-3.5" />Mark all read</button>}
        </div>
        {!alerts.length ? <div className="px-2 py-6 text-center text-[13px] text-muted-foreground">You're all caught up.</div> : (
          <ul className="grid gap-1">
            {alerts.map((a) => (
              <li key={a.id}>
                <Link to={a.to} {...(a.search ? { search: a.search as never } : {})} onClick={() => setOpen(false)} className="flex items-start gap-3 rounded-2xl p-2 transition-colors hover:bg-accent">
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", TONE[a.tone])}><a.icon className="h-4 w-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[13.5px] font-medium">{a.title}{!seen.has(a.id) && <span className="h-1.5 w-1.5 rounded-full bg-[#E5484D]" aria-label="new" />}</span>
                    <span className="block text-[12px] leading-snug text-muted-foreground">{a.detail}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="px-2 pb-2 pt-2 text-[11px] leading-relaxed text-muted-foreground">Worked out from your backend data. Historical dataset, not live.</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
