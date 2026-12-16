import { useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3, Bell, Bot, Boxes, ChevronsLeft, Database, FileDown, Gauge, LayoutDashboard, Menu, Search, Settings, TrendingUp, Calendar,
  BrainCircuit, FileText, Moon, Sun, ShieldCheck, MessageSquareText, Sparkles, Table2, UploadCloud,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Logo, LogoMark } from "./Logo";
import { StatusDot } from "./ui";
import { useHealth, useSummary, useTrends } from "@/hooks/use-foresales";
import { useDataset } from "@/hooks/use-workspace";
import { adminApi, getToken, setToken } from "@/services/auth";
import { CommandPalette } from "./CommandPalette";
import { setPrefs, usePrefs, type DatasetKey } from "@/lib/prefs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtDate } from "@/lib/format";

export const NAV = [
  { to: "/upload", label: "Upload & datasets", icon: UploadCloud, section: "Your data" },
  { to: "/dataset", label: "Dataset & quality", icon: Table2, section: "Your data" },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, section: "Your data" },
  { to: "/insights", label: "AI insights", icon: Sparkles, section: "Your data" },
  { to: "/analyst", label: "AI analyst", icon: MessageSquareText, section: "Your data" },
  { to: "/predict", label: "Forecast & ML", icon: BrainCircuit, section: "Your data" },
  { to: "/report", label: "Reports", icon: FileText, section: "Your data" },
  { to: "/", label: "Overview", icon: LayoutDashboard, section: "Amazon demo" },
  { to: "/analytics", label: "Sales Analytics", icon: BarChart3, section: "Amazon demo" },
  { to: "/forecast", label: "Sales Forecasting", icon: TrendingUp, section: "Amazon demo" },
  { to: "/assistant", label: "AI Assistant", icon: Bot, section: "Amazon demo" },
  { to: "/categories", label: "Product Categories", icon: Boxes, section: "Amazon demo" },
  { to: "/explorer", label: "Data Explorer", icon: Database, section: "Amazon demo" },
  { to: "/model", label: "Model Performance", icon: Gauge, section: "Amazon demo" },
  { to: "/reports", label: "Reports & Export", icon: FileDown, section: "Amazon demo" },
  { to: "/settings", label: "Settings", icon: Settings, section: "System" },
] as const;

const ADMIN_NAV = { to: "/admin", label: "Admin", icon: ShieldCheck, section: "System" } as const;

const isActive = (to: string, path: string) => (to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`));

function SystemStatus({ collapsed }: { collapsed?: boolean | undefined }) {
  const h = useHealth();
  const backend = h.isLoading ? "loading" : h.isSuccess ? "ok" : "down";
  const raw = JSON.stringify(h.data ?? {}).toLowerCase();
  const ai = h.isLoading ? "loading" : !h.isSuccess ? "down" : /(llm|gemini|agent|ai|model)[^,}]*?(true|ok|ready|loaded|available)/.test(raw) ? "ok" : "warn";
  if (collapsed) return <div className="flex flex-col items-center gap-2 py-2"><StatusDot state={backend} /><StatusDot state={ai} /></div>;
  return (
    <div className="space-y-2 rounded-xl border border-sidebar-border bg-muted p-3 text-xs">
      <div className="flex items-center justify-between"><span className="text-muted-foreground">Backend</span><span className="flex items-center gap-1.5"><StatusDot state={backend} />{backend === "ok" ? "Connected" : backend === "loading" ? "Checking" : "Offline"}</span></div>
      <div className="flex items-center justify-between"><span className="text-muted-foreground">AI assistant</span><span className="flex items-center gap-1.5"><StatusDot state={ai} />{ai === "ok" ? "Ready" : ai === "warn" ? "Unverified" : ai === "loading" ? "Checking" : "Unavailable"}</span></div>
    </div>
  );
}

function TopStatus() {
  const h = useHealth();
  const backend = h.isLoading ? "loading" : h.isSuccess ? "ok" : "down";
  const pill = "hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-glass-border bg-muted px-2.5 py-1 text-[11px] text-muted-foreground xl:flex";
  return (
    <div className="flex items-center gap-1.5" aria-label="System status">
      <span className={pill}><StatusDot state={backend} />API {backend === "ok" ? "online" : backend === "loading" ? "…" : "offline"}</span>
      <span className={pill}><StatusDot state={!h.isSuccess ? "down" : (h.data as { checks?: { forecast_model?: boolean } } | undefined)?.checks?.forecast_model ? "ok" : "warn"} />Model {h.isSuccess && (h.data as { checks?: { forecast_model?: boolean } } | undefined)?.checks?.forecast_model ? "loaded" : "unverified"}</span>
    </div>
  );
}

function NavList({ collapsed, onNavigate }: { collapsed?: boolean | undefined; onNavigate?: (() => void) | undefined }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const me = useQuery({ queryKey: ["me"], queryFn: adminApi.me, retry: 0, enabled: !!getToken(), staleTime: 60_000 });
  const items = me.data?.role === "admin"
    ? [...NAV.filter((n) => n.section !== "System"), ADMIN_NAV, ...NAV.filter((n) => n.section === "System")]
    : NAV;
  return (
    <nav className="flex flex-col gap-0.5">
      {items.map(({ to, label, icon: Icon, section }, i) => {
        const active = isActive(to, path);
        const heading = !collapsed && section !== items[i - 1]?.section;
        return (
          <div key={to} className="contents">
          {heading && <div className={cn("px-3 pb-1 text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground/70", i > 0 && "pt-4")}>{section}</div>}
          <Link to={to} onClick={onNavigate} title={collapsed ? label : undefined}
            className={cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all",
              active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
              collapsed && "justify-center px-0")}>
            {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r bg-fire shadow-glow" />}
            <Icon className={cn("h-4 w-4 shrink-0", active && "text-ember")} />
            {!collapsed && <span>{label}</span>}
          </Link>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarBody({ collapsed, onNavigate, onToggle }: { collapsed?: boolean | undefined; onNavigate?: (() => void) | undefined; onToggle?: (() => void) | undefined }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between")}>
        {collapsed ? <LogoMark /> : <Logo />}
        {onToggle && !collapsed && (
          <button onClick={onToggle} aria-label="Collapse sidebar" className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"><ChevronsLeft className="h-4 w-4" /></button>
        )}
      </div>
      {onToggle && collapsed && (
        <button onClick={onToggle} aria-label="Expand sidebar" className="mx-auto rounded-md p-1 text-muted-foreground hover:bg-accent"><ChevronsLeft className="h-4 w-4 rotate-180" /></button>
      )}
      <div className="flex-1 overflow-y-auto"><NavList collapsed={collapsed} onNavigate={onNavigate} /></div>
      <div className="space-y-3">
        <SystemStatus collapsed={collapsed} />
        {!collapsed && <div className="text-center text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Built by <span className="text-fire font-semibold">MITHN</span></div>}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [palette, setPalette] = useState(false);
  const prefs = usePrefs();
  const qc = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const current = [...NAV, ADMIN_NAV].find((n) => isActive(n.to, path)) ?? NAV[0];
  const ds = useDataset();
  const s = useSummary();
  const tr = useTrends();
  const first = tr.data?.points[0]?.label, last = tr.data?.points.at(-1)?.label;

  return (
    <div className="ambient flex min-h-screen w-full">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] duration-300 lg:block", collapsed ? "w-[76px]" : "w-64")}>
        <SidebarBody collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </aside>
      <Sheet open={mobile} onOpenChange={setMobile}>
        <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBody onNavigate={() => setMobile(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/70 px-4 backdrop-blur-xl md:px-6">
          <button onClick={() => setMobile(true)} className="rounded-md p-1.5 text-muted-foreground hover:bg-accent lg:hidden" aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1 md:flex-none">
            <div className="hidden text-[11px] text-muted-foreground sm:block">ForeSales <span className="mx-1 opacity-50">/</span> {current.label}</div>
            <div className="max-w-[9rem] truncate text-sm font-medium sm:max-w-none">{current.label}</div>
          </div>
          <button onClick={() => setPalette(true)} aria-label="Open command palette (Ctrl+K)"
            className="relative ml-auto hidden h-9 w-56 lg:w-64 items-center gap-2 rounded-lg border border-input bg-muted px-3 text-sm text-muted-foreground hover:border-primary/40 md:flex">
            <Search className="h-3.5 w-3.5" aria-hidden /> <span>Search or ask AI…</span>
            <kbd className="ml-auto rounded border border-glass-border px-1.5 text-[10px]">Ctrl K</kbd>
          </button>
          <button onClick={() => setPalette(true)} aria-label="Search" className="rounded-md p-2 text-muted-foreground hover:bg-accent md:hidden"><Search className="h-4 w-4" /></button>
          <TopStatus />
          <select aria-label="Dataset" value={prefs.dataset} onChange={(e) => { setPrefs({ dataset: e.target.value as DatasetKey }); qc.invalidateQueries(); }}
            className="h-9 max-w-[7.5rem] rounded-lg border border-input bg-muted px-2 text-xs outline-none focus:border-primary/50 sm:max-w-none">
            <option value="amazon">Amazon sales</option>
            <option value="favorita">Favorita grocery</option>
          </select>
          <button onClick={() => setPrefs({ theme: prefs.theme === "dark" ? "light" : "dark" })} aria-label={prefs.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground">
            {prefs.theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <CommandPalette open={palette} onOpenChange={setPalette} />
          <div className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-glass-border bg-muted px-3 py-1.5 text-xs text-muted-foreground 2xl:flex">
            <Calendar className="h-3.5 w-3.5" />
            {ds.data ? ds.data.filename : first && last ? `${fmtDate(first)} – ${fmtDate(last)}` : s.data?.start || s.data?.end ? `${fmtDate(s.data.start)} – ${fmtDate(s.data.end)}` : "Dataset range unavailable"}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger className="relative rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Notifications"><Bell className="h-4 w-4" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64"><DropdownMenuLabel>Notifications</DropdownMenuLabel><DropdownMenuSeparator /><div className="px-2 py-3 text-xs text-muted-foreground">You're all caught up.</div></DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger className="grid h-8 w-8 place-items-center rounded-full bg-fire text-xs font-semibold text-primary-foreground ring-2 ring-background" aria-label="Profile">MK</DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Mithin Karthikeyan</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link to="/settings">Settings</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/model">Model info</Link></DropdownMenuItem>
              {getToken() && <DropdownMenuItem onSelect={() => { setToken(null); qc.clear(); }}>Sign out</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-6 md:py-8">{children}</main>
      </div>
    </div>
  );
}
