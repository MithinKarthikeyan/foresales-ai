import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AppShell } from "@/components/foresales/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { AuthGate } from "@/components/foresales/AuthGate";
import { TooltipProvider } from "@/components/ui/tooltip";
import { applyTheme, getPrefs, usePrefs } from "@/lib/prefs";
import { CursorProximityEffect } from "@/components/foresales/CursorProximity";
import { LiquidGlassDefs } from "@/components/foresales/LiquidGlassDefs";

function NotFoundComponent() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="glass max-w-md p-8 text-center">
        <h1 className="text-fire font-display text-7xl font-bold">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">The page you&apos;re looking for doesn&apos;t exist.</p>
        <Link to="/" className="press mt-6 inline-flex rounded-full bg-fire px-5 py-2.5 text-sm font-semibold text-white">Go to Overview</Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="glass max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold tracking-tight">This page didn&apos;t load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Something went wrong. Try refreshing or head back home.</p>
        <div className="mt-6 flex justify-center gap-2.5">
          <button onClick={() => { router.invalidate(); reset(); }} className="press rounded-full bg-fire px-5 py-2.5 text-sm font-semibold text-white">Try again</button>
          <a href="/" className="press glass-pill rounded-full px-5 py-2.5 text-sm font-medium">Go home</a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "ForeSales — AI Sales Intelligence" },
      { name: "description", content: "AI-powered sales forecasting and analytics platform by MITHN." },
      { name: "theme-color", content: "#020403" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg?v=2", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico?v=2", type: "image/x-icon", sizes: "32x32" },
      { rel: "apple-touch-icon", href: "/favicon.svg?v=2" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..600&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=JetBrains+Mono:wght@400;500;600&family=Doto:wght@600;800;900&display=swap" },
    ],
  }),
  scripts: () => [{ children: `try{var p=JSON.parse(localStorage.getItem("foresales.prefs")||"{}"),d=document.documentElement;if(p.v===3&&p.theme==="light"){d.classList.remove("dark");d.classList.add("light");d.style.colorScheme="light"}else{d.classList.remove("light");d.classList.add("dark");d.style.colorScheme="dark"}if(p.motion===false)d.classList.add("no-motion")}catch(e){}` }],
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const prefs = usePrefs();
  useEffect(() => { applyTheme(getPrefs()); }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={150}>
        <LiquidGlassDefs />
        <CursorProximityEffect />
        <AuthGate>
          <AppShell>
            <Outlet />
          </AppShell>
        </AuthGate>
      </TooltipProvider>
      <Toaster theme={prefs.theme} position="bottom-right" />
    </QueryClientProvider>
  );
}
