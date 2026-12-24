import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { animate, motion, useMotionValue, useSpring, useTransform, useVelocity } from "motion/react";
import {
  BarChart3, Bot, Boxes, ChevronDown, Database, FileDown, Gauge, LayoutDashboard, Map, Menu, Package, Search, Settings, ShoppingBag,
  TrendingUp, BrainCircuit, FileText, LogOut, Moon, Sun, ShieldCheck, MessageSquareText, Sparkles, Table2, UploadCloud, Keyboard,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Wordmark } from "./Logo";
import { useHealth } from "@/hooks/use-foresales";
import { useDatasets } from "@/hooks/use-workspace";
import { usePulse } from "@/hooks/use-store";
import { adminApi, getToken, setToken } from "@/services/auth";
import { CommandPalette } from "./CommandPalette";
import { BellMenu } from "./Alerts";
import { setPrefs, usePrefs, type DatasetKey } from "@/lib/prefs";
import { HeroCtx } from "./hero";
import { BUBBLE_SPRING, useMotionOk } from "./motion";
import { NorthernLightsCanvas } from "./NorthernLightsCanvas";
import { ThemeToggle } from "./ThemeToggle";
import { threadCount } from "@/lib/threads";

type Item = { to: string; label: string; icon: React.ElementType; hint?: string; key?: string };

/** Main tabs, always visible on desktop (own uploaded data only). `key` is the "g then key" shortcut. */
export const TABS: Item[] = [
  { to: "/", label: "Upload", icon: UploadCloud, key: "u" },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, key: "d" },
  { to: "/orders", label: "Orders", icon: ShoppingBag, key: "r" },
  { to: "/products", label: "Products", icon: Package, key: "p" },
  { to: "/regions", label: "Regions", icon: Map, key: "g" },
];
/** Sample/demo pages shown ONLY inside the expanded More menu. */
export const DEMO_ITEMS: Item[] = [
  { to: "/demo", label: "Demo: Amazon sales", icon: ShoppingBag, hint: "Overview of the built-in Amazon demo dataset", key: "o" },
  { to: "/sample-orders", label: "Sample orders", icon: ShoppingBag, hint: "Orders in the Amazon demo dataset" },
  { to: "/sample-products", label: "Sample products", icon: Package, hint: "Styles & sizes in the Amazon demo dataset" },
  { to: "/sample-regions", label: "Sample regions", icon: Map, hint: "Ship-to states in the Amazon demo dataset" },
  { to: "/forecast", label: "Sample forecast", icon: TrendingUp, hint: "Amazon / Favorita forecast studio", key: "f" },
  { to: "/assistant", label: "Sample AI assistant", icon: Bot, hint: "Ask questions about the Amazon demo", key: "a" },
];
/** Routes backed by the built-in demo dataset (show the subtle "Demo data" badge). */
const DEMO_ROUTES = new Set([
  "/demo",
  "/sample-orders",
  "/sample-products",
  "/sample-regions",
  "/forecast",
  "/assistant",
  "/analytics",
  "/categories",
  "/model",
  "/explorer",
  "/reports",
]);
/** Pages that work on a file you uploaded (sub-pages inside More; Upload & Dashboard are main tabs). */
export const YOUR_DATA: Item[] = [
  { to: "/dataset", label: "Dataset & quality", icon: Table2, hint: "Preview, column mapping, quality" },
  { to: "/insights", label: "AI insights", icon: Sparkles, hint: "Written from your statistics" },
  { to: "/analyst", label: "AI analyst", icon: MessageSquareText, hint: "Ask questions about your file" },
  { to: "/predict", label: "Forecast & ML", icon: BrainCircuit, hint: "Forecast, anomalies, segments" },
  { to: "/report", label: "Dataset report", icon: FileText, hint: "PDF or Excel of your file" },
];
/** Everything else about the built-in data, plus system pages. */
export const MORE: Item[] = [
  { to: "/analytics", label: "Sales analytics", icon: BarChart3, hint: "Trend, moving average, weekdays", key: "y" },
  { to: "/categories", label: "Product categories", icon: Boxes, hint: "Revenue by category" },
  { to: "/model", label: "Model performance", icon: Gauge, hint: "Leaderboard and model card", key: "m" },
  { to: "/explorer", label: "Data explorer", icon: Database, hint: "Raw endpoint responses" },
  { to: "/reports", label: "Demo sales report", icon: FileDown, hint: "Printable report and CSV" },
  { to: "/settings", label: "Settings", icon: Settings, hint: "Theme, 3D, motion, backend", key: "s" },
];
const ADMIN: Item = { to: "/admin", label: "Admin", icon: ShieldCheck, hint: "Users and approvals" };

/** Flat list (kept for anything that needs every page). */
export const NAV: Item[] = [...TABS, ...YOUR_DATA, ...MORE];

const isActive = (to: string, path: string) => (to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`));

function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: adminApi.me, retry: 0, enabled: !!getToken(), staleTime: 60_000 });
}

const pill = "press inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/[0.06] px-3 text-[13px] text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.22)] transition-[transform,background-color,border-color,color] duration-150 hover:border-white/35 hover:bg-white/[0.12] [html.light_&]:border-white/95 [html.light_&]:bg-white/75 [html.light_&]:shadow-[inset_0_1.5px_0_#FFFFFF,0_0_0_1px_rgb(15_23_42/0.06),0_3px_10px_rgb(15_23_42/0.06)] [html.light_&]:hover:bg-white/95";
const countBadge = "num rounded-full px-1.5 py-px font-mono text-[11px] font-medium";
/** Inactive nav link: light grey (#D1D5DB) on the dark panel, white on hover. Light theme uses slate for 4.5:1+ on the white panel. */
const INACTIVE_LINK = "text-[#D1D5DB] hover:text-white [html.light_&]:text-slate-600 [html.light_&]:hover:text-slate-900";

function DraggableNav({ path, motionOk, renderItems }: {
  path: string;
  motionOk: boolean;
  renderItems: (opts: { bubbleReady: boolean; hoverTarget: string | null }) => ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const [bubbleReady, setBubbleReady] = useState(false);
  const [hasActive, setHasActive] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);

  const x = useMotionValue(0);
  const w = useMotionValue(0);
  const vx = useVelocity(x);
  const rawScaleX = useTransform(vx, [-1100, 0, 1100], [1.1, 1, 1.1]);
  const rawScaleY = useTransform(vx, [-1100, 0, 1100], [0.91, 1, 0.91]);
  const scaleX = useSpring(rawScaleX, { stiffness: 460, damping: 28 });
  const scaleY = useSpring(rawScaleY, { stiffness: 460, damping: 28 });

  const drag = useRef({
    active: false,
    moved: false,
    suppressClick: false,
    startX: 0,
    grabOffset: 0,
    pointerId: -1,
  });

  const getItems = useCallback(() => {
    const el = ref.current;
    if (!el) return [];
    return Array.from(el.querySelectorAll<HTMLElement>('[data-nav-item="true"]'));
  }, []);

  const syncToActive = useCallback((instant = false) => {
    const el = ref.current;
    if (!el || drag.current.active) return;
    const activeEl = el.querySelector<HTMLElement>('[aria-current="page"], [data-nav-active="true"]');
    setHasActive(!!activeEl);
    if (!activeEl || activeEl.offsetWidth === 0) return;

    const targetLeft = activeEl.offsetLeft;
    const targetWidth = activeEl.offsetWidth;
    if (!bubbleReady || instant || !motionOk) {
      x.set(targetLeft);
      w.set(targetWidth);
      setBubbleReady(true);
    } else {
      animate(x, targetLeft, BUBBLE_SPRING);
      animate(w, targetWidth, BUBBLE_SPRING);
    }
    activeEl.scrollIntoView?.({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [bubbleReady, motionOk, w, x]);

  useEffect(() => {
    syncToActive(false);
  }, [path, syncToActive]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    syncToActive(true);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => syncToActive(true)) : null;
    ro?.observe(el);
    let cancelled = false;
    document.fonts?.ready?.then(() => { if (!cancelled) syncToActive(true); });
    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [syncToActive]);

  const interpolateWidth = (items: HTMLElement[], center: number) => {
    if (items.length === 0) return w.get();
    const centers = items.map((it) => it.offsetLeft + it.offsetWidth / 2);
    if (center <= centers[0]!) return items[0]!.offsetWidth;
    const last = items.length - 1;
    if (center >= centers[last]!) return items[last]!.offsetWidth;
    for (let i = 0; i < last; i++) {
      const c0 = centers[i]!;
      const c1 = centers[i + 1]!;
      if (center >= c0 && center <= c1) {
        const t = c1 === c0 ? 0 : (center - c0) / (c1 - c0);
        return items[i]!.offsetWidth * (1 - t) + items[i + 1]!.offsetWidth * t;
      }
    }
    return w.get();
  };

  const findNearest = (items: HTMLElement[], center: number) => {
    let best = items[0];
    let bestDist = Infinity;
    for (const it of items) {
      const c = it.offsetLeft + it.offsetWidth / 2;
      const dist = Math.abs(center - c);
      if (dist < bestDist) {
        bestDist = dist;
        best = it;
      }
    }
    return best;
  };

  const targetKey = (it?: HTMLElement) => it?.dataset["navTo"] ?? (it?.dataset["navMore"] ? "__more__" : null);

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const localX = e.clientX - rect.left + el.scrollLeft;
    const curX = x.get();
    const curW = w.get();
    const insideBubble = localX >= curX && localX <= curX + curW;
    drag.current = {
      active: true,
      moved: false,
      suppressClick: false,
      startX: e.clientX,
      grabOffset: insideBubble ? localX - curX : curW / 2,
      pointerId: e.pointerId,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d.active || !el) return;
    const dx = e.clientX - d.startX;
    if (!d.moved) {
      if (Math.abs(dx) <= 4) return;
      d.moved = true;
      setDragging(true);
      try { el.setPointerCapture(d.pointerId); } catch {}
    }

    const items = getItems();
    if (items.length === 0) return;
    const rect = el.getBoundingClientRect();
    const localX = e.clientX - rect.left + el.scrollLeft;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const curW = w.get() || first.offsetWidth;
    const minLeft = first.offsetLeft;
    const maxLeft = last.offsetLeft + last.offsetWidth - curW;
    const nextLeft = Math.max(minLeft, Math.min(maxLeft, localX - d.grabOffset));
    const center = nextLeft + curW / 2;
    const nextWidth = interpolateWidth(items, center);
    const clampedLeft = Math.max(minLeft, Math.min(last.offsetLeft + last.offsetWidth - nextWidth, localX - (d.grabOffset * nextWidth) / Math.max(1, curW)));

    x.set(clampedLeft);
    w.set(nextWidth);
    const nearest = findNearest(items, clampedLeft + nextWidth / 2);
    setHoverTarget(targetKey(nearest));
  };

  const finishDrag = () => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    const wasMoved = d.moved;
    d.moved = false;
    setDragging(false);
    setHoverTarget(null);

    const el = ref.current;
    if (el) {
      try { if (el.hasPointerCapture(d.pointerId)) el.releasePointerCapture(d.pointerId); } catch {}
    }
    if (!wasMoved) return;

    d.suppressClick = true;
    window.setTimeout(() => { d.suppressClick = false; }, 60);

    const items = getItems();
    if (items.length === 0) return;
    const lookahead = Math.max(-44, Math.min(44, vx.get() * 0.04));
    const center = x.get() + w.get() / 2 + lookahead;
    const target = findNearest(items, center);
    if (!target) return;

    if (motionOk) {
      animate(x, target.offsetLeft, BUBBLE_SPRING);
      animate(w, target.offsetWidth, BUBBLE_SPRING);
    } else {
      x.set(target.offsetLeft);
      w.set(target.offsetWidth);
    }

    const to = target.dataset["navTo"];
    if (to) {
      if (!isActive(to, path)) void navigate({ to });
    } else if (target.dataset["navMore"]) {
      target.click();
    }
  };

  const onClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (drag.current.suppressClick) {
      e.preventDefault();
      e.stopPropagation();
      drag.current.suppressClick = false;
    }
  };

  return (
    <nav
      ref={ref}
      aria-label="Main"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={onClickCapture}
      style={{ touchAction: "pan-y", contain: "layout style" }}
      className={cn(
        "no-scrollbar relative hidden min-w-0 select-none items-center gap-0.5 overflow-x-auto overflow-y-hidden rounded-full px-1 py-0.5 lg:flex",
        dragging ? "cursor-grabbing" : "cursor-grab",
      )}
    >
      {bubbleReady && hasActive && (
        <motion.span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-0.5 bottom-0.5 left-0 z-0 overflow-hidden rounded-full border border-emerald-400/40 bg-emerald-700 transition-shadow duration-200",
            dragging
              ? "shadow-[0_6px_18px_-4px_rgb(4_120_87/0.7)]"
              : "shadow-[0_3px_10px_-3px_rgb(4_120_87/0.55)]",
          )}
          style={{
            x,
            width: w,
            scaleX: motionOk ? scaleX : 1,
            scaleY: motionOk ? scaleY : 1,
            scale: dragging ? 1.05 : 1,
            transformOrigin: "center center",
          }}
        >
        </motion.span>
      )}
      {renderItems({ bubbleReady, hoverTarget })}
    </nav>
  );
}

function Tab({ item, path, badge, bubbleReady, hovered }: {
  item: Item;
  path: string;
  badge?: string | number | undefined;
  bubbleReady: boolean;
  hovered: boolean;
}) {
  const active = isActive(item.to, path);
  const lit = hovered || active;
  return (
    <Link
      to={item.to}
      draggable={false}
      aria-current={active ? "page" : undefined}
      data-nav-item="true"
      data-nav-to={item.to}
      className={cn(
        "press relative z-10 inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition-colors xl:gap-1.5 xl:px-3.5 xl:text-[13.5px]",
        lit ? "text-white" : INACTIVE_LINK,
        active && !bubbleReady && "bg-emerald-700",
        active && "cursor-grab active:cursor-grabbing",
      )}
    >
      {item.label}
      {badge != null && badge !== "" && <span className={cn(countBadge, "hidden xl:inline-block", lit ? "bg-white/25 text-white" : "bg-white/10 text-[#D1D5DB] [html.light_&]:bg-slate-900/10 [html.light_&]:text-slate-700")}>{badge}</span>}
    </Link>
  );
}

function MenuTab({ label, groups, path, badge, bubbleReady, hovered }: {
  label: string;
  groups: { title?: string; items: Item[] }[];
  path: string;
  badge?: number | undefined;
  bubbleReady: boolean;
  hovered: boolean;
}) {
  const active = groups.some((g) => g.items.some((i) => isActive(i.to, path)));
  const current = groups.flatMap((g) => g.items).find((i) => isActive(i.to, path));
  const lit = hovered || active;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        data-nav-item="true"
        data-nav-more="true"
        data-nav-active={active ? "true" : undefined}
        className={cn(
          "press relative z-10 inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring xl:gap-1.5 xl:px-3.5 xl:text-[13.5px]",
          lit ? "text-white" : cn(INACTIVE_LINK, "data-[state=open]:text-white"),
          active && !bubbleReady && "bg-emerald-700",
        )}
      >
        {current ? current.label : label}
        {badge != null && badge > 0 && <span className={cn(countBadge, lit ? "bg-white/25 text-white" : "bg-white/10 text-[#D1D5DB] [html.light_&]:bg-slate-900/10 [html.light_&]:text-slate-700")}>{badge}</span>}
        <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={12} className="glass-popover max-h-[70vh] w-[328px] overflow-y-auto rounded-[22px] p-1.5">
        {groups.map((g, gi) => (
          <div key={gi}>
            {gi > 0 && <DropdownMenuSeparator />}
            {g.title && <DropdownMenuLabel className="mono-eyebrow px-2.5 pb-1 pt-2 text-muted-foreground">{g.title}</DropdownMenuLabel>}
            {g.items.map((i) => (
              <DropdownMenuItem key={i.to} asChild className={cn("rounded-xl px-2.5 py-2 transition-colors", isActive(i.to, path) && "bg-accent")}>
                <Link to={i.to} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-glass-border bg-surface"><i.icon className="h-4 w-4 text-ember" aria-hidden /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{i.label}</span>{i.hint && <span className="block text-xs text-muted-foreground">{i.hint}</span>}</span>
                </Link>
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "AI live" pill: what /health says, never assumed. */
function AiPill({ compact }: { compact?: boolean }) {
  const h = useHealth();
  const raw = JSON.stringify(h.data ?? {}).toLowerCase();
  const ai = h.isLoading ? "loading" : !h.isSuccess ? "down" : /healthy/.test(raw) ? "ok" : "warn";
  const dot = { ok: "bg-success shadow-[0_0_8px_var(--success)]", warn: "bg-warning shadow-[0_0_8px_var(--warning)]", down: "bg-destructive", loading: "bg-muted-foreground/50 animate-pulse-dot" }[ai];
  const text = { ok: "Live", warn: "Degraded", down: "API offline", loading: "Checking" }[ai];
  return (
    <span className={cn(pill, "cursor-default hover:border-glass-border hover:bg-surface/85")} title={h.isSuccess ? "Backend reachable. Model and data files checked by /health." : "Backend not reachable"}>
      <span className={cn("h-2 w-2 rounded-full", ai === "ok" && "animate-pulse-dot", dot)} aria-hidden />
      <span className="font-medium text-foreground">{text}</span>
      {!compact && h.isSuccess && <span className="hidden text-muted-foreground 2xl:inline">· API healthy</span>}
    </span>
  );
}

function DatasetPill({ className }: { className?: string }) {
  const prefs = usePrefs();
  const qc = useQueryClient();
  return (
    <label className={cn(pill, "relative cursor-pointer pr-8 focus-within:ring-2 focus-within:ring-ring", className)}>
      <span className="sr-only">Dataset</span>
      <select value={prefs.dataset} onChange={(e) => { setPrefs({ dataset: e.target.value as DatasetKey }); void qc.invalidateQueries(); }}
        className="cursor-pointer appearance-none bg-transparent text-[13px] font-medium text-foreground outline-none [&>option]:text-black">
        <option value="amazon">Amazon</option>
        <option value="favorita">Favorita</option>
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
    </label>
  );
}

function initials(email?: string | null) {
  if (!email) return "FS";
  const name = email.split("@")[0] ?? "";
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "FS";
}

function UserMenu({ onShortcuts }: { onShortcuts: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const prefs = usePrefs();
  const email = me.data?.email;
  const name = email ? email.split("@")[0]!.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "ForeSales";
  const role = me.data?.role === "admin" ? "Admin" : email ? "Member" : getToken() ? "Signed in" : "Local mode";
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn(pill, "h-9 shrink-0 gap-2 pl-1 pr-2.5")} aria-label="Account menu">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/25 bg-[linear-gradient(180deg,#2D333D_0%,#181B22_100%)] text-[11px] font-semibold text-white [html.light_&]:border-slate-900/10 [html.light_&]:bg-[linear-gradient(180deg,#1E293B_0%,#0F172A_100%)]">{initials(email)}</span>
        <span className="hidden max-w-[10rem] text-left leading-tight 2xl:block">
          <span className="block truncate text-[13px] font-medium text-foreground">{name}</span>
          <span className="block text-[11px] text-muted-foreground">{role}</span>
        </span>
        <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground sm:block" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={12} className="glass-popover w-64 rounded-[20px] p-1.5">
        <DropdownMenuLabel className="truncate">{email ?? "Not signed in"}<span className="block text-xs font-normal text-muted-foreground">{role}</span></DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="rounded-lg"><Link to="/settings"><Settings className="mr-2 h-4 w-4" />Settings</Link></DropdownMenuItem>
        <DropdownMenuItem asChild className="rounded-lg"><Link to="/model"><Gauge className="mr-2 h-4 w-4" />Model info</Link></DropdownMenuItem>
        {me.data?.role === "admin" && <DropdownMenuItem asChild className="rounded-lg"><Link to="/admin"><ShieldCheck className="mr-2 h-4 w-4" />Admin</Link></DropdownMenuItem>}
        <DropdownMenuItem className="rounded-lg" onSelect={() => setPrefs({ theme: prefs.theme === "dark" ? "light" : "dark" })}>
          {prefs.theme === "dark" ? <Sun className="mr-2 h-4 w-4" /> : <Moon className="mr-2 h-4 w-4" />}{prefs.theme === "dark" ? "White Liquid Glass theme" : "Dark theme"}
        </DropdownMenuItem>
        <DropdownMenuItem className="rounded-lg" onSelect={onShortcuts}><Keyboard className="mr-2 h-4 w-4" />Keyboard shortcuts<kbd className="ml-auto rounded bg-muted px-1.5 text-[11px]">?</kbd></DropdownMenuItem>
        {getToken() && <><DropdownMenuSeparator /><DropdownMenuItem className="rounded-lg" onSelect={() => { setToken(null); qc.clear(); }}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileNav({ path, items, onNavigate }: { path: string; items: { title: string; list: Item[] }[]; onNavigate: () => void }) {
  return (
    <nav className="space-y-5" aria-label="Main">
      {items.map((g) => (
        <div key={g.title}>
          <div className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{g.title}</div>
          <div className="grid gap-0.5">
            {g.list.map((i) => (
              <Link key={i.to} to={i.to} onClick={onNavigate}
                className={cn("press flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm", isActive(i.to, path) ? "bg-fire font-medium text-white" : "hover:bg-accent")}>
                <i.icon className="h-4 w-4" aria-hidden />{i.label}
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Ctrl K", "Search orders, products and pages, or ask the AI"],
  ["/", "Open search"],
  ["?", "Show this list"],
  ...[...TABS, ...MORE].filter((i) => i.key).map((i) => [`G then ${i.key!.toUpperCase()}`, `Go to ${i.label}`] as [string, string]),
];

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-popover max-w-md rounded-[24px] p-6">
        <DialogTitle className="text-[17px] font-semibold">Keyboard shortcuts</DialogTitle>
        <ul className="mt-2 divide-y divide-border">
          {SHORTCUTS.map(([k, d]) => (
            <li key={k} className="flex items-center justify-between gap-4 py-2.5 text-[13.5px]">
              <span className="text-muted-foreground">{d}</span>
              <span className="flex gap-1">{k.split(" ").map((p, i) => p === "then" ? <span key={i} className="px-0.5 text-[11px] text-muted-foreground">then</span> : <kbd key={i} className="min-w-6 rounded-md border border-border bg-muted px-1.5 py-0.5 text-center font-sans text-[11.5px] font-medium">{p}</kbd>)}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** "g then o" style navigation, "/" and "?" — ignored while typing in a field. */
function useShortcuts(openPalette: () => void, openHelp: () => void) {
  const navigate = useNavigate();
  useEffect(() => {
    let pending = 0;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.key === "/") { e.preventDefault(); openPalette(); return; }
      if (e.key === "?") { e.preventDefault(); openHelp(); return; }
      const k = e.key.toLowerCase();
      if (Date.now() - pending < 1200) {
        pending = 0;
        const hit = [...TABS, ...MORE].find((i) => i.key === k);
        if (hit) { e.preventDefault(); void navigate({ to: hit.to }); }
        return;
      }
      if (k === "g") pending = Date.now();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [navigate, openPalette, openHelp]);
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function AppShell({ children }: { children: ReactNode }) {
  const [mobile, setMobile] = useState(false);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const me = useMe();
  const isAdmin = me.data?.role === "admin";
  const datasets = useDatasets();
  const prefs = usePrefs();
  const health = useHealth();
  const pulse = usePulse(prefs.dataset === "amazon" && health.isSuccess);
  const pending = useQuery({ queryKey: ["admin-users"], queryFn: adminApi.users, enabled: isAdmin, retry: 0, staleTime: 60_000 });
  const more = isAdmin ? [...MORE.slice(0, -1), ADMIN, MORE.at(-1)!] : MORE;
  const motionOk = useMotionOk();
  const [mac, setMac] = useState(false);
  const [threads, setThreads] = useState(0);
  useEffect(() => { setMac(isMac()); }, []);
  useEffect(() => { setThreads(threadCount()); }, [path]);

  const frame = useRef<HTMLDivElement>(null);
  const report = useCallback((_b: number) => {}, []);
  const hero = useMemo(() => ({ report, frame }), [report]);
  useEffect(() => { setMobile(false); }, [path]);
  const openPalette = useCallback(() => setPalette(true), []);
  const openHelp = useCallback(() => setHelp(true), []);
  useShortcuts(openPalette, openHelp);
  useEffect(() => {
    window.addEventListener("foresales:palette", openPalette);
    return () => window.removeEventListener("foresales:palette", openPalette);
  }, [openPalette]);

  const badges: Record<string, string | number | undefined> = {};

  const isDemo = DEMO_ROUTES.has(path);

  return (
    <HeroCtx.Provider value={hero}>
      <div className="relative min-h-screen overflow-x-clip" style={{ background: "var(--page)" }}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-fire focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>
        <NorthernLightsCanvas fixed />
        <div ref={frame} className="relative z-10 mx-auto min-h-screen max-w-[1520px]">
          <header className="sticky top-0 z-30 px-3 pt-4 pb-2 sm:px-5 lg:px-8">
            <div className="liquid-bar relative mx-auto flex max-w-[1320px] min-w-0 items-center gap-3 overflow-visible rounded-full border border-white/25 bg-[linear-gradient(180deg,rgb(30_38_34/0.58)_0%,rgb(10_14_12/0.72)_100%)] px-4 py-2 shadow-[inset_0_1.5px_1px_rgb(255_255_255/0.5),inset_0_-1.5px_2px_rgb(255_255_255/0.14),inset_0_0_18px_rgb(255_255_255/0.05),0_20px_44px_-14px_rgb(0_0_0/0.6)] backdrop-blur-xl backdrop-saturate-150 [html.light_&]:border-white/90 [html.light_&]:bg-[linear-gradient(180deg,rgb(255_255_255/0.70)_0%,rgb(244_248_252/0.58)_100%)]">
              <span aria-hidden className="pointer-events-none absolute inset-x-14 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent" />
              <span aria-hidden className="pointer-events-none absolute inset-x-6 top-[3px] h-[38%] rounded-full bg-gradient-to-b from-white/[0.14] to-transparent [html.light_&]:from-white/70" />
              <Link to="/" className="press shrink-0 rounded-full pr-1" aria-label="ForeSales home"><Wordmark /></Link>

              <div className="hidden min-w-0 flex-1 justify-center lg:flex">
                <DraggableNav
                  path={path}
                  motionOk={motionOk}
                  renderItems={({ bubbleReady, hoverTarget }) => (
                    <>
                      {TABS.filter((t) => t.to !== "/").map((t) => (
                        <Tab
                          key={t.to}
                          item={t}
                          path={path}
                          badge={badges[t.to]}
                          bubbleReady={bubbleReady}
                          hovered={hoverTarget === t.to}
                        />
                      ))}
                      <MenuTab
                        label="More"
                        path={path}
                        bubbleReady={bubbleReady}
                        hovered={hoverTarget === "__more__"}
                        badge={isAdmin ? pending.data?.counts?.pending : datasets.data?.length || undefined}
                        groups={[{ title: "Your data", items: YOUR_DATA }, { title: "Sample (Demo)", items: [...DEMO_ITEMS, ...more.slice(0, -1)] }, { title: "System", items: more.slice(-1) }]}
                      />
                    </>
                  )}
                />
              </div>

              <div className="ml-auto flex shrink-0 items-center gap-1.5 lg:ml-0">
                <span className="hidden 2xl:inline-flex"><AiPill /></span>
                {isDemo && <DatasetPill className="hidden shrink-0 md:inline-flex" />}
                <button onClick={openPalette} aria-label="Search or ask AI" className={cn(pill, "hidden shrink-0 xl:inline-flex")}>
                  <Search className="h-3.5 w-3.5" aria-hidden /><span className="hidden 2xl:inline">Search</span>
                  <kbd className="rounded bg-white/10 px-1.5 py-px font-mono text-[10px] text-muted-foreground [html.light_&]:bg-black/[0.06]">{mac ? "⌘K" : "Ctrl K"}</kbd>
                </button>
                <button onClick={openPalette} aria-label="Search" className={cn(pill, "w-9 shrink-0 justify-center px-0 xl:hidden")}><Search className="h-4 w-4" /></button>
                <ThemeToggle className="hidden sm:inline-flex" />
                <BellMenu className={cn(pill, "w-9 shrink-0 justify-center px-0")} />
                <UserMenu onShortcuts={openHelp} />
                <Link
                  to="/"
                  aria-current={path === "/" ? "page" : undefined}
                  className={cn(
                    "press ml-1 hidden shrink-0 items-center rounded-full px-5 py-2 text-[13px] font-bold uppercase tracking-[0.08em] ring-1 transition-[transform,background-color] hover:-translate-y-0.5 md:inline-flex",
                    path === "/"
                      ? "bg-emerald-700 text-white ring-emerald-400/50"
                      : "bg-white text-emerald-900 ring-black/10 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.45)] hover:bg-emerald-50",
                  )}
                >
                  Upload Data
                </Link>
                <button onClick={() => setMobile(true)} className={cn(pill, "w-9 shrink-0 justify-center px-0 lg:hidden")} aria-label="Open navigation"><Menu className="h-4 w-4" /></button>
              </div>
            </div>
            {isDemo && (
              <div className="mt-2 flex justify-center px-1">
                <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border border-warn-ink/20 bg-warn-soft px-3 py-1 text-center text-[11.5px] font-medium leading-snug text-warn-ink shadow-card sm:rounded-full sm:px-3.5 sm:text-[12px]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn-ink" aria-hidden />
                  <span>Demo data — viewing the built-in {prefs.dataset === "favorita" ? "Favorita" : "Amazon"} sample dataset.</span>
                  <Link to="/" className="font-semibold underline underline-offset-2 hover:opacity-80">Upload your own file</Link>
                </div>
              </div>
            )}
          </header>

          <Sheet open={mobile} onOpenChange={setMobile}>
            <SheetContent side="right" className="glass-popover w-[86vw] max-w-sm overflow-y-auto p-5">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="glass-well relative mb-5 flex flex-wrap items-center gap-2 overflow-hidden rounded-2xl p-3">
                <AiPill compact />
                <DatasetPill />
              </div>
              <MobileNav path={path} onNavigate={() => setMobile(false)}
                items={[{ title: "Main", list: TABS }, { title: "Demo", list: DEMO_ITEMS }, { title: "Analysis", list: more }, { title: "Your data", list: YOUR_DATA }]} />
            </SheetContent>
          </Sheet>
          <CommandPalette open={palette} onOpenChange={setPalette} />
          <ShortcutsDialog open={help} onOpenChange={setHelp} />

          <main id="main-content" className="relative z-10 min-w-0 px-3 pb-12 sm:px-4 lg:px-8"><div key={path} className="page-enter min-w-0">{children}</div></main>
        </div>
      </div>
    </HeroCtx.Provider>
  );
}
