"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { StockItemRow } from "@/app/admin/stock/stock-ui";
import { unikassaInvoke } from "@/lib/electron-api";
import { stockLevel } from "@/lib/stock-level";

const STOCK_CHANGED_EVENT = "unikassa-stock-changed";

/** Call after changing stock on a page that stays open. */
export function notifyStockChanged(): void {
  window.dispatchEvent(new Event(STOCK_CHANGED_EVENT));
}

/** Active items that are low or out; read again on navigation and when the app comes back into view. */
export function useStockAlerts(enabled: boolean): StockItemRow[] {
  const pathname = usePathname();
  const [items, setItems] = useState<StockItemRow[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    const load = () => {
      if (document.hidden) return;
      unikassaInvoke<StockItemRow[]>("stock.items.list", { activeOnly: true }).then(
        (list) => {
          if (current) setItems(list.filter((i) => stockLevel(i) !== "ok"));
        },
        () => undefined,
      );
    };
    load();
    window.addEventListener(STOCK_CHANGED_EVENT, load);
    document.addEventListener("visibilitychange", load);
    return () => {
      current = false;
      window.removeEventListener(STOCK_CHANGED_EVENT, load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [enabled, pathname]);

  return items;
}
