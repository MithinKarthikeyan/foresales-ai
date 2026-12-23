import { lazy, Suspense, useEffect, useState } from "react";
import { detectEnv, shouldUse3D, usePrefs } from "@/lib/prefs";

const LogoMark3D = lazy(() => import("./three/LogoMark3D"));

/** Small spinning 3D mark when allowed; the flat SVG mark otherwise. */
export function AnimatedLogoMark({ className = "h-8 w-8" }: { className?: string }) {
  const prefs = usePrefs();
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(shouldUse3D(prefs, detectEnv()).use3D); }, [prefs]);
  if (!on) return <LogoMark className={className} />;
  return <div className={className} aria-hidden><Suspense fallback={<LogoMark className={className} />}><LogoMark3D /></Suspense></div>;
}

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg-fire" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--primary)" />
          <stop offset="100%" stopColor="var(--ember)" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="var(--surface)" stroke="url(#lg-fire)" strokeOpacity=".5" />
      <rect x="7" y="19" width="3.2" height="6" rx="1" fill="url(#lg-fire)" opacity=".5" />
      <rect x="12.4" y="15" width="3.2" height="10" rx="1" fill="url(#lg-fire)" opacity=".75" />
      <path d="M8 15.5 L14 11 L18 14 L24.5 7.5" fill="none" stroke="url(#lg-fire)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 7 h5 v5" fill="none" stroke="url(#lg-fire)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="17.8" y="17.5" width="3.2" height="7.5" rx="1" fill="url(#lg-fire)" />
    </svg>
  );
}

/** Bespoke Liquid Glass obsidian-emerald geometric "F" prism monogram (header and login). */
export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <linearGradient id="fs-shell" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#103824" />
          <stop offset="48%" stopColor="#0B2618" />
          <stop offset="100%" stopColor="#05130C" />
        </linearGradient>
        <radialGradient id="fs-caustic" cx="30%" cy="22%" r="72%">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0.62" />
          <stop offset="52%" stopColor="#16A34A" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#05130C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="fs-rim" x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
          <stop offset="40%" stopColor="#6EE7B7" stopOpacity="0.48" />
          <stop offset="72%" stopColor="#FDE68A" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.65" />
        </linearGradient>
        <linearGradient id="fs-blade-top" x1="10" y1="11" x2="31" y2="11" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
        <linearGradient id="fs-blade-mid" x1="10" y1="20" x2="27" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#4ADE80" />
        </linearGradient>
        <linearGradient id="fs-spark" x1="27" y1="9" x2="33" y2="15" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>
      {/* Sculpted obsidian-emerald glass housing */}
      <rect x="1.5" y="1.5" width="37" height="37" rx="11.5" fill="url(#fs-shell)" />
      <rect x="1.5" y="1.5" width="37" height="37" rx="11.5" fill="url(#fs-caustic)" />
      {/* Curved top liquid glass specular dome */}
      <path d="M9 3.2 H31 C34.2 3.2 36.8 5.8 36.8 9 V11.5 C30 14.5 10 14.5 3.2 11.5 V9 C3.2 5.8 5.8 3.2 9 3.2 Z" fill="#FFFFFF" fillOpacity="0.14" />
      <rect x="1.75" y="1.75" width="36.5" height="36.5" rx="11.25" fill="none" stroke="url(#fs-rim)" strokeWidth="1.25" />

      {/* Geometric ascending "F" prism monogram */}
      {/* Vertical stem + top ascending wing */}
      <path d="M11.5 29.5 V14.2 C11.5 12.1 13.1 10.5 15.2 10.5 H26.8 L23.8 15 H16.2 V29.5 Z" fill="url(#fs-blade-top)" />
      {/* Mid forecast crossbar angled upward into a sleek facet */}
      <path d="M16.2 18.8 H25.6 L22.8 23.1 H16.2 Z" fill="url(#fs-blade-mid)" />
      {/* Luminous 4-point forecast apex spark */}
      <path d="M29.4 8.2 L30.4 11.1 L33.3 12.1 L30.4 13.1 L29.4 16 L28.4 13.1 L25.5 12.1 L28.4 11.1 Z" fill="url(#fs-spark)" />
    </svg>
  );
}

/** Brand mark + refined dual-tone wordmark. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`group inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <BrandMark className="h-9 w-9 shrink-0 transition-transform duration-200 group-hover:scale-[1.04]" />
      <span className="font-display text-[19.5px] font-bold tracking-[-0.036em] text-foreground max-[419px]:sr-only">
        Fore<span className="bg-gradient-to-r from-[#4ADE80] via-[#34D399] to-[#FBBF24] bg-clip-text text-transparent [html.light_&]:from-[#15803D] [html.light_&]:via-[#16A34A] [html.light_&]:to-[#B45309]">Sales</span>
      </span>
    </span>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <AnimatedLogoMark />
      <div className="leading-none">
        <div className="font-display text-[16px] font-semibold tracking-tight">Fore<span className="text-fire">Sales</span></div>
        <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Sales Intelligence</div>
      </div>
    </div>
  );
}
