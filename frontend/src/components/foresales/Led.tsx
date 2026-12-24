import { animate, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { ledFrame, ledRuns } from "@/lib/led";
import { useMotionOk } from "./motion";

/**
 * A big dot-matrix number. Digits count up one by one when it first appears.
 * Screen readers get the final text only; the animated digits are hidden from them.
 * `text` must already be formatted from real data; null shows a dash.
 */
export function LedNumber({ text, className, symbolClassName, label }: {
  text: string | null | undefined; className?: string; symbolClassName?: string;
  /** Spoken label, e.g. "Average daily sales ₹2,450". Defaults to the text. */ label?: string;
}) {
  const final = text ?? "—";
  const ok = useMotionOk();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [p, setP] = useState(1);
  useEffect(() => {
    if (!ok || text == null) { setP(1); return; }
    if (!inView) { setP(0); return; }
    const c = animate(0, 1, { duration: 1.1, ease: "linear", onUpdate: setP });
    // Safety net: if the browser pauses animation frames (background tab, power saving), still land on the real number.
    const t = setTimeout(() => { c.stop(); setP(1); }, 1600);
    return () => { c.stop(); clearTimeout(t); };
  }, [text, ok, inView]);
  const shown = ledFrame(final, p);
  return (
    <span ref={ref} className={cn("inline-flex select-none items-baseline whitespace-nowrap", className)} role="img" aria-label={label ?? final}>
      {ledRuns(shown).map((r, i) =>
        r.led
          ? <span key={i} aria-hidden className="font-led font-extrabold">{r.text}</span>
          : <span key={i} aria-hidden className={cn("mr-[0.08em] font-sans font-medium opacity-60 text-[0.55em]", symbolClassName)}>{r.text}</span>,
      )}
    </span>
  );
}
