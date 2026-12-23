import { animate, motion } from "motion/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { normalise, type GaugeScale } from "@/lib/overview";
import { useMotionOk } from "./motion";

/** Thin tick marks, one per day; tick height follows sales and the last day is highlighted. */
export function TickTimeline({ values, labels, className }: { values: number[]; labels: [string, string, string]; className?: string }) {
  const ok = useMotionOk();
  const h = normalise(values, 0.35);
  return (
    <div className={className}>
      <div className="flex h-7 items-end gap-[3px]" aria-hidden>
        {h.map((v, i) => {
          const last = i === h.length - 1;
          return (
            <motion.span key={i} className={cn("w-[2px] origin-bottom rounded-full", last ? "bg-[var(--orange-vivid)]" : "bg-foreground/70")}
              style={{ height: `${Math.round(v * 100)}%` }}
              initial={ok ? { scaleY: 0 } : false} animate={{ scaleY: 1 }} transition={{ delay: ok ? 0.2 + i * 0.015 : 0, duration: 0.35 }} />
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11.5px] text-[var(--hero-muted)]"><span>{labels[0]}</span><span>{labels[1]}</span><span>{labels[2]}</span></div>
    </div>
  );
}

/** Vertical bars for recent actual days, then dotted orange bars for forecast days. */
export function Waveform({ actual, forecast, className, label }: { actual: number[]; forecast: number[]; className?: string; label: string }) {
  const ok = useMotionOk();
  const all = normalise([...actual, ...forecast], 0.08);
  return (
    <div className={cn("flex h-24 items-end gap-[5px]", className)} role="img" aria-label={label}>
      {all.map((v, i) => {
        const pred = i >= actual.length;
        return (
          <motion.span key={i} aria-hidden
            className={cn("w-[3px] origin-bottom rounded-full", pred ? "bg-[repeating-linear-gradient(to_top,var(--orange-vivid)_0_3px,transparent_3px_7px)]" : "bg-foreground/75")}
            style={{ height: `${Math.round(v * 100)}%` }}
            initial={ok ? { scaleY: 0, opacity: 0 } : false} animate={{ scaleY: 1, opacity: 1 }}
            transition={{ delay: ok ? 0.3 + i * 0.025 : 0, duration: 0.45, ease: [0.22, 1, 0.36, 1] }} />
        );
      })}
    </div>
  );
}

const SWEEP = 220;              // degrees of arc
const START = 180 - (SWEEP - 180) / 2;   // 160°: lower left. Angles run clockwise from 3 o'clock (SVG y is down)

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** Tick gauge. Ticks past the red-zone start are red; the needle points at the chosen model's error. */
export function Gauge({ scale, format }: { scale: GaugeScale; format: (n: number) => string }) {
  const ok = useMotionOk();
  const N = 56, cx = 160, cy = 150, r1 = 112, r2 = 128;
  const angleOf = (v: number) => START + (Math.min(v, scale.max) / scale.max) * SWEEP;
  const target = scale.chosen ? angleOf(scale.chosen.value) : null;
  const [needle, setNeedle] = useState<number | null>(ok ? START : target);
  useEffect(() => {
    if (target == null) { setNeedle(null); return; }
    if (!ok) { setNeedle(target); return; }
    const c = animate(START, target, { type: "spring", stiffness: 50, damping: 11, delay: 0.3, onUpdate: setNeedle });
    return () => c.stop();
  }, [target, ok]);
  const colors = GAUGE_COLORS;
  const others = scale.models.filter((m) => !m.chosen);
  return (
    <svg viewBox="0 0 320 228" className="w-full max-w-[340px]" aria-hidden>
      {Array.from({ length: N + 1 }, (_, i) => {
        const v = (i / N) * scale.max;
        const deg = START + (i / N) * SWEEP;
        const red = scale.danger != null && v >= scale.danger;
        const major = i % 7 === 0;
        const a = polar(cx, cy, major ? r1 - 6 : r1, deg), b = polar(cx, cy, r2, deg);
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={red ? "#E5484D" : "currentColor"} strokeOpacity={red ? 1 : 0.35} strokeWidth={red ? 2.6 : 1.4} strokeLinecap="round" />;
      })}
      {others.map((m, i) => {
        const p = polar(cx, cy, r2 + 12, angleOf(m.value));
        return <circle key={m.label} cx={p.x} cy={p.y} r={5} fill={colors[i % colors.length]} stroke="white" strokeWidth={2} />;
      })}
      {scale.chosen && target != null && (() => { const p = polar(cx, cy, r2 + 12, target); return <circle cx={p.x} cy={p.y} r={6.5} fill="var(--orange-vivid)" stroke="white" strokeWidth={2} />; })()}
      {needle != null && (() => { const a = polar(cx, cy, 70, needle), b = polar(cx, cy, r2 - 4, needle); return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#E5484D" strokeWidth={3.5} strokeLinecap="round" />; })()}
      <text x={cx} y={cy - 30} textAnchor="middle" className="fill-muted-foreground text-[12px]">{scale.key.toUpperCase()}</text>
      <text x={22} y={cy + 70} className="fill-muted-foreground text-[11px]">0</text>
      <text x={298} y={cy + 70} textAnchor="end" className="fill-muted-foreground text-[11px]">{format(scale.max)}</text>
    </svg>
  );
}

export const GAUGE_COLORS = ["#2F5BD3", "#1F7A3F", "#8A5300", "#6B6B73", "#7C3AED", "#BE185D", "#0E7490"];
