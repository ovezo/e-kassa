"use client";

import { OrderType } from "@prisma/client";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { orderTypeKey } from "@/lib/pos/receipt-reprint";

export type OrderTypeFilterValue = OrderType | "ALL";

const OPTIONS: OrderTypeFilterValue[] = [
  "ALL",
  OrderType.TAKEAWAY_DELIVERY,
  OrderType.TAKEAWAY_PICKUP,
  OrderType.TABLE,
];

export function filterByOrderType<T extends { type: OrderType }>(
  orders: T[],
  filter: OrderTypeFilterValue,
): T[] {
  return filter === "ALL" ? orders : orders.filter((o) => o.type === filter);
}

type OrderTypeFilterProps = {
  /** Unfiltered list; used for the count on each button. */
  orders: { type: OrderType }[];
  value: OrderTypeFilterValue;
  onChange: (value: OrderTypeFilterValue) => void;
};

export function OrderTypeFilter({ orders, value, onChange }: OrderTypeFilterProps) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("pos.filter.label")}>
      {OPTIONS.map((option) => {
        const active = option === value;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={`min-h-[44px] touch-manipulation rounded-xl border px-4 py-2 text-base font-medium ${
              active
                ? "border-stone-900 bg-stone-900 text-white"
                : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
            }`}
          >
            {option === "ALL" ? t("pos.filter.all") : t(orderTypeKey(option))}{" "}
            <span className="tabular-nums opacity-60">{filterByOrderType(orders, option).length}</span>
          </button>
        );
      })}
    </div>
  );
}
