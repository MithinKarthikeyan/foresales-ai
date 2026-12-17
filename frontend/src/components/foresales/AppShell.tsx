import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { motion } from "motion/react";
import {
  BarChart3, Bell, Bot, Boxes, ChevronDown, Database, FileDown, Gauge, LayoutDashboard, Menu, Search, Settings, TrendingUp,
  BrainCircuit, FileText, LogOut, Moon, Sun, ShieldCheck, MessageSquareText, Sparkles, Table2, UploadCloud,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Wordmark } from "./Logo";
import { useHealth } from "@/hooks/use-foresales";
import { useDatasets } from "@/hooks/use-workspace";
import { adminApi, getToken, setToken } from "@/services/auth";
import { CommandPalette } from "./CommandPalette";
import { setPrefs, usePrefs, type DatasetKey } from "@/lib/prefs";
import { HERO_OVERLAP, HeroCtx } from "./hero";
import { useMotionOk } from "./motion";

type Item = { to: string; label: string; icon: React.ElementType; hint?: string };

/** Main tabs, always visible on desktop. */
export const TABS: Item[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/forecast", label: "Forecast", icon: TrendingUp },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/assistant", label: "Assistant", icon: Bot },
];
/** Pages that work on a file you uploaded. */
export const YOUR_DATA: Item[] = [
  { to: "/upload", label: "Upload & datasets", icon: UploadCloud, hint: "Add a CSV or Excel file" },
  { to: "/dataset", label: "Dataset & quality", icon: Table2, hint: "Preview, column mapping, quality" },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, hint: "KPIs and charts for your file" },
  { to: "/insights", label: "AI insights", icon: Sparkles, hint: "Written from your statistics" },
  { to: "/analyst", label: "AI analyst", icon: MessageSquareText, hint: "Ask questions about your file" },
  { to: "/predict", label: "Forecast & ML", icon: BrainCircuit, hint: "Forecast, anomalies, segments" },
  { to: "/report", label: "Dataset report", icon: FileText, hint: "PDF or Excel of your file" },
];
/** Everything else about the built-in demo data, plus system pages. */
export const MORE: Item[] = [
  { to: "/categories", label: "Product categories", icon: Boxes, hint: "Revenue by category" },
  { to: "/explorer", label: "Data explorer", icon: Database, hint: "Raw endpoint responses" },
  { to: "/model", label: "Model performance", icon: Gauge, hint: "Leaderboard and model card" },
  { to: "/reports", label: "Demo sales report", icon: FileDown, hint: "Printable report and CSV" },
  { to: "/settings", label: "Settings", icon: Settings, hint: "Theme, 3D, motion, backend" },
];
const ADMIN: Item = { to: "/admin", label: "Admin", icon: ShieldCheck, hint: "Users and approvals" };

/** Flat list (kept for anything that needs every page). */
export const NAV: Item[] = [...TABS, ...YOUR_DATA, ...MORE];

const isActive = (to: string, path: string) => (to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`));

function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: adminApi.me, retry: 0, enabled: !!getToken(), staleTime: 60_000 });
}

const pill = "inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.07] px-3 text-[13px] text-white/90 transition-colors hover:bg-white/[0.12]";
const countBadge = "num rounded-full bg-white/15 px-1.5 py-px text-[11px] font-medium text-white/85";

function Tab({ item, path }: { item: Item; path: string }) {
  const active = isActive(item.to, path);
  return (
    <Link to={item.to} aria-current={active ? "page" : undefined}
      className={cn("inline-flex h-9 items-center whitespace-nowrap rounded-full px-4 text-[13.5px] font-medium transition-colors",
        active ? "bg-fire text-white shadow-[0_6px_18px_-6px_rgb(194_65_12/0.7)]" : "text-white/75 hover:bg-white/10 hover:text-white")}>
      {item.label}
    </Link>
  );
}

function MenuTab({ label, items, path, badge }: { label: string; items: Item[]; path: string; badge?: number | undefined }) {
  const active = items.some((i) => isActive(i.to, path));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn("inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white/70",
        active ? "bg-fire text-white" : "text-white/75 hover:bg-white/10 hover:text-white data-[state=open]:bg-white/10 data-[state=open]:text-white")}>
        {label}
        {badge != null && badge > 0 && <span className={countBadge}>{badge}</span>}
        <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={10} className="w-72 rounded-2xl p-1.5">
        {items.map((i) => (
          <DropdownMenuItem key={i.to} asChild className={cn("rounded-xl px-2.5 py-2", isActive(i.to, path) && "bg-accent")}>
            <Link to={i.to} className="flex items-start gap-3">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted"><i.icon className="h-4 w-4 text-ember" aria-hidden /></span>
              <span><span className="block text-sm font-medium">{i.label}</span>{i.hint && <span className="block text-xs text-muted-foreground">{i.hint}</span>}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "AI ready" pill: what /health says, never assumed. */
function AiPill({ compact }: { compact?: boolean }) {
  const h = useHealth();
  const raw = JSON.stringify(h.data ?? {}).toLowerCase();
  const ai = h.isLoading ? "loading" : !h.isSuccess ? "down" : /(llm|gemini|agent|ai|model)[^,}]*?(true|ok|ready|loaded|available)/.test(raw) ? "ok" : "warn";
  const dot = { ok: "bg-[#A3E635] shadow-[0_0_8px_#A3E635]", warn: "bg-[#FBBF24]", down: "bg-[#F97066]", loading: "bg-white/50 animate-pulse-dot" }[ai];
  const text = { ok: "AI ready", warn: "AI unverified", down: "API offline", loading: "Checking" }[ai];
  return (
    <span className={cn(pill, "cursor-default hover:bg-white/[0.07]")} title={h.isSuccess ? "Backend reachable" : "Backend not reachable"}>
      <span className={cn("h-2 w-2 rounded-full", dot)} aria-hidden />
      <span className="font-medium text-white">{text}</span>
      {!compact && h.isSuccess && <span className="hidden text-white/60 2xl:inline">· API online</span>}
    </span>
  );
}

function DatasetPill({ className }: { className?: string }) {
  const prefs = usePrefs();
  const qc = useQueryClient();
  return (
    <label className={cn(pill, "relative cursor-pointer pr-7 focus-within:ring-2 focus-within:ring-white/70", className)}>
      <span className="sr-only">Dataset</span>
      <select value={prefs.dataset} onChange={(e) => { setPrefs({ dataset: e.target.value as DatasetKey }); qc.invalidateQueries(); }}
        className="cursor-pointer appearance-none bg-transparent text-[13px] text-white outline-none [&>option]:text-black">
        <option value="amazon">Amazon sales</option>
        <option value="favorita">Favorita grocery</option>
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-white/60" aria-hidden />
    </label>
  );
}

function initials(email?: string | null) {
  if (!email) return "FS";
  const name = email.split("@")[0] ?? "";
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "FS";
}

function UserMenu({ compact }: { compact?: boolean }) {
  const me = useMe();
  const qc = useQueryClient();
  const prefs = usePrefs();
  const email = me.data?.email;
  const role = me.data?.role === "admin" ? "Admin" : email ? "Member" : getToken() ? "Signed in" : "Local mode";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(pill, "h-11 gap-2.5 pl-1.5 pr-3")} aria-label="Account menu">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-fire text-xs font-semibold text-white ring-2 ring-white/20">{initials(email)}</span>
        {!compact && (
          <span className="hidden max-w-[11rem] text-left leading-tight xl:block">
            <span className="block truncate text-[13px] font-medium text-white">{email ?? "ForeSales"}</span>
            <span className="block text-[11px] text-white/60">{role}</span>
          </span>
        )}
        <ChevronDown className="hidden h-3.5 w-3.5 text-white/60 sm:block" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className="w-60 rounded-2xl p-1.5">
        <DropdownMenuLabel className="truncate">{email ?? "Not signed in"}<span className="block text-xs font-normal text-muted-foreground">{role}</span></DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="rounded-lg"><Link to="/settings"><Settings className="mr-2 h-4 w-4" />Settings</Link></DropdownMenuItem>
        <DropdownMenuItem asChild className="rounded-lg"><Link to="/model"><Gauge className="mr-2 h-4 w-4" />Model info</Link></DropdownMenuItem>
        {me.data?.role === "admin" && <DropdownMenuItem asChild className="rounded-lg"><Link to="/admin"><ShieldCheck className="mr-2 h-4 w-4" />Admin</Link></DropdownMenuItem>}
        <DropdownMenuItem className="rounded-lg" onSelect={() => setPrefs({ theme: prefs.theme === "dark" ? "light" : "dark" })}>
          {prefs.theme === "dark" ? <Sun className="mr-2 h-4 w-4" /> : <Moon className="mr-2 h-4 w-4" />}{prefs.theme === "dark" ? "Light theme" : "Dark theme"}
        </DropdownMenuItem>
        {getToken() && <><DropdownMenuSeparator /><DropdownMenuItem className="rounded-lg" onSelect={() => { setToken(null); qc.clear(); }}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BellMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(pill, "w-9 justify-center px-0")} aria-label="Notifications"><Bell className="h-4 w-4" /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className="w-64 rounded-2xl"><DropdownMenuLabel>Notifications</DropdownMenuLabel><DropdownMenuSeparator /><div className="px-2 py-3 text-xs text-muted-foreground">You're all caught up.</div></DropdownMenuContent>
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
                className={cn("flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm", isActive(i.to, path) ? "bg-fire font-medium text-white" : "hover:bg-accent")}>
                <i.icon className="h-4 w-4" aria-hidden />{i.label}
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [mobile, setMobile] = useState(false);
  const [palette, setPalette] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const me = useMe();
  const isAdmin = me.data?.role === "admin";
  const datasets = useDatasets();
  const pending = useQuery({ queryKey: ["admin-users"], queryFn: adminApi.users, enabled: isAdmin, retry: 0, staleTime: 60_000 });
  const more = isAdmin ? [...MORE.slice(0, -1), ADMIN, MORE.at(-1)!] : MORE;
  const motionOk = useMotionOk();

  // Height of the dark layer = bottom of the page header + overlap. Before the header reports,
  // use a guess for this route so the server render already looks right.
  const frame = useRef<HTMLDivElement>(null);
  const [bottom, setBottom] = useState<number | null>(null);
  const report = useCallback((b: number) => setBottom((old) => (old === b ? old : b)), []);
  useEffect(() => { setMobile(false); }, [path]);
  useEffect(() => {
    const open = () => setPalette(true);
    window.addEventListener("foresales:palette", open);
    return () => window.removeEventListener("foresales:palette", open);
  }, []);
  const guess = path === "/" ? 540 : 230;
  const height = (bottom ?? guess) + HERO_OVERLAP;

  return (
    <HeroCtx.Provider value={{ report, frame }}>
      <div className="min-h-screen sm:p-3 lg:p-5" style={{ background: "var(--page)" }}>
        <div ref={frame} className="relative mx-auto min-h-[calc(100vh-2.5rem)] max-w-[1520px] overflow-clip bg-frame shadow-[0_30px_80px_-40px_rgb(17_17_19/0.35)] sm:rounded-[28px] lg:rounded-[34px]">
          <motion.div aria-hidden className="hero-bg hero-drift absolute inset-x-0 top-0"
            initial={false} animate={{ height }} transition={motionOk ? { type: "spring", stiffness: 140, damping: 24, mass: 0.9 } : { duration: 0 }} />

          <header className="relative z-20 px-3 pt-3 sm:px-4 sm:pt-4 lg:px-6 lg:pt-5">
            <div className="flex items-center gap-2 rounded-[22px] border border-white/10 bg-black/25 px-2.5 py-2 backdrop-blur-md sm:px-3">
              <Link to="/" className="mr-1 shrink-0 rounded-full pr-2" aria-label="ForeSales home"><Wordmark /></Link>

              <nav aria-label="Main" className="hidden items-center gap-0.5 rounded-full border border-white/10 bg-white/[0.05] p-1 lg:flex">
                {TABS.map((t) => <Tab key={t.to} item={t} path={path} />)}
                <MenuTab label="Your data" items={YOUR_DATA} path={path} badge={datasets.data?.length} />
                <MenuTab label="More" items={more} path={path} badge={isAdmin ? pending.data?.counts?.pending : undefined} />
              </nav>

              <div className="ml-auto flex items-center gap-1.5">
                <span className="hidden xl:inline-flex"><AiPill /></span>
                <DatasetPill className="hidden md:inline-flex" />
                <button onClick={() => setPalette(true)} aria-label="Search or ask AI (Ctrl+K)" className={cn(pill, "hidden sm:inline-flex")}>
                  <Search className="h-3.5 w-3.5" aria-hidden /><span className="hidden xl:inline">Search</span>
                  <kbd className="rounded-md bg-white/10 px-1.5 py-px font-sans text-[10.5px] text-white/70">Ctrl K</kbd>
                </button>
                <button onClick={() => setPalette(true)} aria-label="Search" className={cn(pill, "w-9 justify-center px-0 sm:hidden")}><Search className="h-4 w-4" /></button>
                <BellMenu />
                <UserMenu />
                <button onClick={() => setMobile(true)} className={cn(pill, "w-9 justify-center px-0 lg:hidden")} aria-label="Open navigation"><Menu className="h-4 w-4" /></button>
              </div>
            </div>
          </header>

          <Sheet open={mobile} onOpenChange={setMobile}>
            <SheetContent side="right" className="w-80 overflow-y-auto p-5">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl hero-bg p-3">
                <AiPill compact />
                <DatasetPill />
              </div>
              <MobileNav path={path} onNavigate={() => setMobile(false)}
                items={[{ title: "Main", list: TABS }, { title: "Your data", list: YOUR_DATA }, { title: "More", list: more }]} />
            </SheetContent>
          </Sheet>
          <CommandPalette open={palette} onOpenChange={setPalette} />

          <main className="relative z-10 px-3 pb-12 sm:px-4 lg:px-8"><div key={path} className="page-enter">{children}</div></main>
        </div>
      </div>
    </HeroCtx.Provider>
  );
}
