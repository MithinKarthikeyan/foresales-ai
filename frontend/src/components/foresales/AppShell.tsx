import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LayoutGroup, motion } from "motion/react";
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
import { HERO_OVERLAP, HeroCtx } from "./hero";
import { PILL_SPRING, useMotionOk } from "./motion";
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

const pill = "press inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border border-glass-border bg-surface/85 px-3.5 text-[13px] text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-md transition-colors hover:border-primary/35 hover:bg-accent";
const countBadge = "num rounded-full px-1.5 py-px font-mono text-[11px] font-medium";

function NavPill({ motionOk }: { motionOk: boolean }) {
  return (
    <motion.span layoutId="nav-pill" aria-hidden
      className="absolute inset-0 -z-10 rounded-full bg-fire shadow-[0_6px_18px_-6px_var(--orange-glow)]"
      transition={motionOk ? { type: "spring", stiffness: 380, damping: 32, mass: 0.8 } : { duration: 0 }} />
  );
}

function DraggableNav({ children, path }: { children: ReactNode; path: string }) {
  const ref = useRef<HTMLElement>(null);
  const drag = useRef({ active: false, startX: 0, startScroll: 0, moved: false });

  useEffect(() => {
    const el = ref.current;
    const active = el?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView?.({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [path]);

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const el = ref.current;
    if (!el) return;
    drag.current = { active: true, startX: e.clientX, startScroll: el.scrollLeft, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d.active || !el) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 6) d.moved = true;
    if (d.moved) el.scrollLeft = d.startScroll - dx;
  };
  const stopDrag = () => { drag.current.active = false; };
  const onClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (drag.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      drag.current.moved = false;
    }
  };

  return (
    <nav
      ref={ref}
      aria-label="Main"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDrag}
      onPointerLeave={stopDrag}
      onPointerCancel={stopDrag}
      onClickCapture={onClickCapture}
      className="no-scrollbar hidden min-w-0 cursor-grab select-none items-center gap-0.5 overflow-x-auto rounded-full border border-glass-border bg-surface/85 p-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] active:cursor-grabbing lg:flex"
    >
      {children}
    </nav>
  );
}

function Tab({ item, path, badge, motionOk }: { item: Item; path: string; badge?: string | number | undefined; motionOk: boolean }) {
  const active = isActive(item.to, path);
  return (
    <Link to={item.to} aria-current={active ? "page" : undefined}
      className={cn("press relative isolate inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium transition-colors xl:gap-1.5 xl:px-3.5 xl:text-[13.5px] 2xl:px-4",
        active ? "text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
      {active && <NavPill motionOk={motionOk} />}
      {item.label}
      {badge != null && badge !== "" && <span className={cn(countBadge, "hidden xl:inline-block", active ? "bg-white/25 text-white" : "bg-surface text-muted-foreground")}>{badge}</span>}
    </Link>
  );
}

function MenuTab({ label, groups, path, badge, motionOk }: { label: string; groups: { title?: string; items: Item[] }[]; path: string; badge?: number | undefined; motionOk: boolean }) {
  const active = groups.some((g) => g.items.some((i) => isActive(i.to, path)));
  const current = groups.flatMap((g) => g.items).find((i) => isActive(i.to, path));
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn("press relative isolate inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring xl:gap-1.5 xl:px-3.5 xl:text-[13.5px]",
        active ? "text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground")}>
        {active && <NavPill motionOk={motionOk} />}
        {current ? current.label : label}
        {badge != null && badge > 0 && <span className={cn(countBadge, active ? "bg-white/25 text-white" : "bg-surface text-muted-foreground")}>{badge}</span>}
        <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={12} className="max-h-[70vh] w-[328px] overflow-y-auto rounded-[22px] border-glass-border bg-popover/95 p-1.5 shadow-lift backdrop-blur-xl">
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
      <DropdownMenuTrigger className={cn(pill, "h-10 shrink-0 gap-2 pl-1 pr-2.5 sm:h-11 sm:gap-2.5 sm:pl-1.5 sm:pr-3")} aria-label="Account menu">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fire text-xs font-semibold text-white ring-2 ring-border">{initials(email)}</span>
        <span className="hidden max-w-[10rem] text-left leading-tight 2xl:block">
          <span className="block truncate text-[13px] font-medium text-foreground">{name}</span>
          <span className="block text-[11px] text-muted-foreground">{role}</span>
        </span>
        <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground sm:block" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={12} className="w-64 rounded-[20px] p-1.5">
        <DropdownMenuLabel className="truncate">{email ?? "Not signed in"}<span className="block text-xs font-normal text-muted-foreground">{role}</span></DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="rounded-lg"><Link to="/settings"><Settings className="mr-2 h-4 w-4" />Settings</Link></DropdownMenuItem>
        <DropdownMenuItem asChild className="rounded-lg"><Link to="/model"><Gauge className="mr-2 h-4 w-4" />Model info</Link></DropdownMenuItem>
        {me.data?.role === "admin" && <DropdownMenuItem asChild className="rounded-lg"><Link to="/admin"><ShieldCheck className="mr-2 h-4 w-4" />Admin</Link></DropdownMenuItem>}
        <DropdownMenuItem className="rounded-lg" onSelect={() => setPrefs({ theme: prefs.theme === "dark" ? "light" : "dark" })}>
          {prefs.theme === "dark" ? <Sun className="mr-2 h-4 w-4" /> : <Moon className="mr-2 h-4 w-4" />}{prefs.theme === "dark" ? "Light theme" : "Obsidian dark theme"}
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
      <DialogContent className="max-w-md rounded-[24px] p-6">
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

/** Tall hero layer; we move it with translateY (compositor only) instead of animating its height. */
const HERO_LAYER = 1600;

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

  // Bottom edge of the dark layer = bottom of the page header + overlap. Before the header reports,
  // use a guess for this route so the server render already looks right.
  const frame = useRef<HTMLDivElement>(null);
  const [bottom, setBottom] = useState<number | null>(null);
  const report = useCallback((b: number) => setBottom((old) => (old === b ? old : b)), []);
  const hero = useMemo(() => ({ report, frame }), [report]);
  useEffect(() => { setMobile(false); }, [path]);
  const openPalette = useCallback(() => setPalette(true), []);
  const openHelp = useCallback(() => setHelp(true), []);
  useShortcuts(openPalette, openHelp);
  useEffect(() => {
    window.addEventListener("foresales:palette", openPalette);
    return () => window.removeEventListener("foresales:palette", openPalette);
  }, [openPalette]);
  const guess = path === "/" ? 600 : 250;
  const height = (bottom ?? guess) + HERO_OVERLAP;
  const layer = Math.max(HERO_LAYER, height + 200);

  const badges: Record<string, string | number | undefined> = {};

  const isDemo = DEMO_ROUTES.has(path);

  return (
    <HeroCtx.Provider value={hero}>
      <div className="min-h-screen sm:p-3 lg:p-5" style={{ background: "var(--page)" }}>
        <div ref={frame} className="relative mx-auto min-h-[calc(100vh-2.5rem)] max-w-[1560px] overflow-clip border border-glass-border bg-frame shadow-[0_1px_0_rgb(255_255_255/0.07)_inset,0_28px_84px_-36px_rgb(0_0_0/0.75)] sm:rounded-[28px] lg:rounded-[34px]">
          <motion.div aria-hidden className="hero-bg pointer-events-none absolute inset-x-0 top-0 overflow-hidden" style={{ height: layer }}
            initial={false} animate={{ y: height - layer }} transition={motionOk ? { type: "spring", stiffness: 170, damping: 26, mass: 0.9 } : { duration: 0 }}>
            <div className="aurora aurora-3" /><div className="aurora aurora-1" /><div className="aurora aurora-2" />
            <div className="grain" />
          </motion.div>

          <header className="relative z-30 px-3 pt-3 sm:px-4 sm:pt-4 lg:px-6 lg:pt-5">
            <div className="flex min-w-0 items-center gap-2 rounded-[24px] border border-glass-border bg-card/85 px-2.5 py-2 shadow-card backdrop-blur-xl sm:px-3.5">
              <Link to="/" className="press mr-1 shrink-0 rounded-full pr-1" aria-label="ForeSales home"><Wordmark /></Link>

              <LayoutGroup id="main-nav">
                <DraggableNav path={path}>
                  {TABS.map((t) => <Tab key={t.to} item={t} path={path} badge={badges[t.to]} motionOk={motionOk} />)}
                  <MenuTab label="More" path={path} motionOk={motionOk} badge={isAdmin ? pending.data?.counts?.pending : datasets.data?.length || undefined}
                    groups={[{ title: "Your data", items: YOUR_DATA }, { title: "Sample (Demo)", items: [...DEMO_ITEMS, ...more.slice(0, -1)] }, { title: "System", items: more.slice(-1) }]} />
                </DraggableNav>
              </LayoutGroup>

              <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
                <span className="hidden 2xl:inline-flex"><AiPill /></span>
                {isDemo && <DatasetPill className="hidden shrink-0 md:inline-flex" />}
                <button onClick={openPalette} aria-label="Search or ask AI" className={cn(pill, "hidden shrink-0 xl:inline-flex")}>
                  <Search className="h-3.5 w-3.5" aria-hidden /><span className="hidden 2xl:inline">Search</span>
                  <kbd className="rounded-md bg-surface px-1.5 py-px font-sans text-[10.5px] text-muted-foreground">{mac ? "⌘K" : "Ctrl K"}</kbd>
                </button>
                <button onClick={openPalette} aria-label="Search" className={cn(pill, "w-10 shrink-0 justify-center px-0 xl:hidden")}><Search className="h-4 w-4" /></button>
                <BellMenu className={cn(pill, "w-10 shrink-0 justify-center px-0")} />
                <UserMenu onShortcuts={openHelp} />
                <button onClick={() => setMobile(true)} className={cn(pill, "w-10 shrink-0 justify-center px-0 lg:hidden")} aria-label="Open navigation"><Menu className="h-4 w-4" /></button>
              </div>
            </div>
            {isDemo && (
              <div className="mt-2.5 flex justify-center">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-warn-ink/20 bg-warn-soft px-3.5 py-1 text-[12px] font-medium text-warn-ink shadow-card">
                  <span className="h-1.5 w-1.5 rounded-full bg-warn-ink" aria-hidden />
                  Demo data — viewing the built-in {prefs.dataset === "favorita" ? "Favorita" : "Amazon"} sample dataset.
                  <Link to="/" className="font-semibold underline underline-offset-2 hover:opacity-80">Upload your own file</Link>
                </div>
              </div>
            )}
          </header>

          <Sheet open={mobile} onOpenChange={setMobile}>
            <SheetContent side="right" className="w-[86vw] max-w-sm overflow-y-auto p-5">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="relative mb-5 flex flex-wrap items-center gap-2 overflow-hidden rounded-2xl border border-border bg-surface p-3">
                <AiPill compact />
                <DatasetPill />
              </div>
              <MobileNav path={path} onNavigate={() => setMobile(false)}
                items={[{ title: "Main", list: TABS }, { title: "Demo", list: DEMO_ITEMS }, { title: "Analysis", list: more }, { title: "Your data", list: YOUR_DATA }]} />
            </SheetContent>
          </Sheet>
          <CommandPalette open={palette} onOpenChange={setPalette} />
          <ShortcutsDialog open={help} onOpenChange={setHelp} />

          <main className="relative z-10 px-3 pb-12 sm:px-4 lg:px-8"><div key={path} className="page-enter">{children}</div></main>
        </div>
      </div>
    </HeroCtx.Provider>
  );
}
