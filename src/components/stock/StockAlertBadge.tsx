import { stockLevel } from "@/lib/stock-level";
import type { StockAlertItem } from "./StockAlertBanner";

/** Number of low or empty items; red as soon as one of them ran out. */
export function StockAlertBadge({
  items,
  className = "",
}: {
  items: StockAlertItem[];
  className?: string;
}) {
  if (items.length === 0) return null;
  const color = items.some((i) => stockLevel(i) === "out") ? "bg-red-600" : "bg-orange-600";
  return (
    <span
      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums text-white ${color} ${className}`}
    >
      {items.length}
    </span>
  );
}
