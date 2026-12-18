import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useMotionOk } from "./motion";

/**
 * Right-hand detail panel. Radix handles focus, Escape and screen readers; motion springs it in.
 * Only transform and opacity animate, so it stays smooth on high-refresh screens.
 */
export function Drawer({ open, onOpenChange, title, description, children, className }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string | undefined; children: ReactNode; className?: string | undefined;
}) {
  const ok = useMotionOk();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px]"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: ok ? 0.22 : 0 }} />
            </DialogPrimitive.Overlay>
            <DialogPrimitive.Content asChild forceMount>
              <motion.div
                className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-[480px] flex-col bg-frame shadow-[0_0_80px_-20px_rgb(0_0_0/0.5)] outline-none sm:inset-y-3 sm:right-3 sm:rounded-[28px]", className)}
                initial={ok ? { x: "105%" } : false} animate={{ x: 0 }} exit={ok ? { x: "105%" } : { opacity: 0 }}
                transition={ok ? { type: "spring", stiffness: 420, damping: 40, mass: 0.8 } : { duration: 0 }}>
                <div className="flex items-start justify-between gap-3 px-6 pb-3 pt-6">
                  <div className="min-w-0">
                    <DialogPrimitive.Title className="truncate text-[19px] font-semibold tracking-tight">{title}</DialogPrimitive.Title>
                    {description ? <DialogPrimitive.Description className="mt-0.5 text-[13px] text-muted-foreground">{description}</DialogPrimitive.Description>
                      : <DialogPrimitive.Description className="sr-only">Details</DialogPrimitive.Description>}
                  </div>
                  <DialogPrimitive.Close className="press grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-card hover:bg-accent" aria-label="Close">
                    <X className="h-4 w-4" />
                  </DialogPrimitive.Close>
                </div>
                <div className="scroll-thin flex-1 overflow-y-auto px-6 pb-6">{children}</div>
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
