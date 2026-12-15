import { useState, type ReactNode } from "react";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  BarChart3, Bell, Bot, Boxes, ChevronsLeft, Database, FileDown, Gauge, LayoutDashboard, Menu, Search, Settings, TrendingUp, Calendar,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Logo, LogoMark } from "./Logo";
import { StatusDot } from "./ui";
import { useHealth, useSummary } from "@/hooks/use-foresales";
import { fmtDate } from "@/lib/format";

export const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/analytics", label: "Sales Analytics", icon: BarChart3 },
  { to: "/forecast", label: "Sales Forecasting", icon: TrendingUp },
  { to: "/assistant", label: "AI Assistant", icon: Bot },
  { to: "/categories", label: "Product Categories", icon: Boxes },
  { to: "/explorer", label: "Data Explorer", icon: Database },
  { to: "/model", label: "Model Performance", icon: Gauge },
  { to: "/reports", label: "Reports & Export", icon: FileDown },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

function SystemStatus({ collapsed }: { collapsed?: boolean | undefined }) {
  const h = useHealth();
  const backend = h.isLoading ? "loading" : h.isSuccess ? "ok" : "down";
  const raw = JSON.stringify(h.data ?? {}).toLowerCase();
  const ai = h.isLoading ? "loading" : !h.isSuccess ? "down" : /(llm|gemini|agent|ai|model)[^,}]*?(true|ok|ready|loaded|available)/.test(raw) ? "ok" : "warn";
  if (collapsed) return <div className="flex flex-col items-center gap-2 py-2"><StatusDot state={backend} /><StatusDot state={ai} /></div>;
  return (
    <div className="space-y-2 rounded-xl border border-sidebar-border bg-muted p-3 text-xs">
      <div className="flex items-center justify-between"><span className="text-muted-foreground">Backend</span><span className="flex items-center gap-1.5"><StatusDot state={backend} />{backend === "ok" ? "Connected" : backend === "loading" ? "Checking" : "Offline"}</span></div>
      <div className="flex items-center justify-between"><span className="text-muted-foreground">Local AI</span><span className="flex items-center gap-1.5"><StatusDot state={ai} />{ai === "ok" ? "Ready" : ai === "warn" ? "Unverified" : ai === "loading" ? "Checking" : "Unavailable"}</span></div>
    </div>
  );
}

function NavList({ collapsed, onNavigate }: { collapsed?: boolean | undefined; onNavigate?: (() => void) | undefined }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="flex flex-col gap-0.5">
      {NAV.map(({ to, label, icon: Icon }) => {
        const active = to === "/" ? path === "/" : path.startsWith(to);
        return (
          <Link key={to} to={to} onClick={onNavigate} title={collapsed ? label : undefined}
            className={cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all",
              active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
              collapsed && "justify-center px-0")}>
            {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r bg-fire shadow-glow" />}
            <Icon className={cn("h-4 w-4 shrink-0", active && "text-ember")} />
            {!collapsed && <span>{label}</span>}
          </Link>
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
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const current = NAV.find((n) => (n.to === "/" ? path === "/" : path.startsWith(n.to))) ?? NAV[0];
  const s = useSummary();

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const hit = NAV.find((n) => n.label.toLowerCase().includes(q.toLowerCase()));
    if (hit) { navigate({ to: hit.to }); setQ(""); }
  };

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
          <div className="min-w-0">
            <div className="text-[11px] text-muted-foreground">ForeSales <span className="mx-1 opacity-50">/</span> {current.label}</div>
            <div className="truncate text-sm font-medium">{current.label}</div>
          </div>
          <form onSubmit={onSearch} className="relative ml-auto hidden w-64 md:block">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Jump to page…" className="h-9 w-full rounded-lg border border-input bg-muted pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/50" />
          </form>
          <div className="hidden items-center gap-1.5 rounded-lg border border-glass-border bg-muted px-3 py-1.5 text-xs text-muted-foreground xl:flex">
            <Calendar className="h-3.5 w-3.5" />
            {s.data?.start || s.data?.end ? `${fmtDate(s.data.start)} – ${fmtDate(s.data.end)}` : "Dataset range unavailable"}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger className="relative ml-auto rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground md:ml-0" aria-label="Notifications"><Bell className="h-4 w-4" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64"><DropdownMenuLabel>Notifications</DropdownMenuLabel><DropdownMenuSeparator /><div className="px-2 py-3 text-xs text-muted-foreground">You're all caught up.</div></DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger className="grid h-8 w-8 place-items-center rounded-full bg-fire text-xs font-semibold text-primary-foreground ring-2 ring-background" aria-label="Profile">MK</DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Mithin Karthikeyan</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link to="/settings">Settings</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/model">Model info</Link></DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-6 md:py-8">{children}</main>
      </div>
    </div>
  );
}
