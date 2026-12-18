import { fmtCompact2, fmtMoney, fmtNum } from "@/lib/format";
import { useDatasetKey } from "./use-foresales";

/** Amazon sales are rupees; Favorita sales are unit counts. Every page formats through this so ₹ never lands on units. */
export function useFmt() {
  const fav = useDatasetKey() === "favorita";
  return {
    fav,
    /** "₹7.1Cr" or "32.4K" */
    sales: (n: number | null | undefined, compact = true) => (fav ? fmtNum(n, compact) : fmtMoney(n, compact)),
    /** Big LED numbers: compact with 2 decimals. */
    led: (n: number) => fmtCompact2(n, !fav),
    unitLabel: fav ? "units" : "₹",
    salesWord: fav ? "Unit sales" : "Sales",
  };
}
