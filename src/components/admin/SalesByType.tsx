"use client";

import type { OrderType } from "@prisma/client";
import type { SalesMetric } from "@/lib/dashboard-stats";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { orderTypeKey } from "@/lib/pos/receipt-reprint";
import { TYPE_COLORS } from "./stats-ui";

const TYPES: OrderType[] = ["TABLE", "TAKEAWAY_PICKUP", "TAKEAWAY_DELIVERY"];

/** Orders and revenue for tables, take-away and delivery. */
export function SalesByType({ byType }: { byType: Record<OrderType, SalesMetric> }) {
  const t = useTranslations();
  return (
    <>
      <div className="mt-3 flex h-5 gap-0.5 overflow-hidden rounded bg-stone-100" aria-hidden>
        {TYPES.filter((type) => byType[type].revenueTmt > 0).map((type) => (
          <span
            key={type}
            className="block rounded"
            style={{ flex: byType[type].revenueTmt, backgroundColor: TYPE_COLORS[type] }}
          />
        ))}
      </div>
      <ul className="mt-2 text-sm">
        {TYPES.map((type) => (
          <li key={type} className="flex items-center gap-2 py-1.5">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: TYPE_COLORS[type] }} />
            <span className="flex-1 text-stone-900">{t(orderTypeKey(type))}</span>
            <span className="text-base font-bold tabular-nums text-stone-900">{byType[type].count}</span>
            <span className="w-28 text-right tabular-nums text-stone-600">
              {formatTmt(byType[type].revenueTmt)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
