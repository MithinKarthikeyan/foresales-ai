import type { StatusGroup } from "@/services/api";
import type { Tone } from "@/components/foresales/ui";

/** Status pill colour per order status group. */
export const STATUS_TONE: Record<StatusGroup, Tone> = { shipped: "info", delivered: "ok", returned: "danger", issue: "warn" };

/** One vivid gradient per product category (classes live in styles.css). */
export const tileClass = (category: string) => `tile-${category.toLowerCase().replace(/\s+/g, "-")}`;
