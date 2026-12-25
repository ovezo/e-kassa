"use client";

import type { StockUnit } from "@prisma/client";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { stockLevel } from "@/lib/stock-level";

export type StockAlertItem = {
  name: string;
  unit: StockUnit;
  quantityOnHand: number;
  lowStockThreshold: number | null;
};

const MAX_NAMES = 6;

/** Red box for items that ran out, orange box for items that are running low. */
export function StockAlertBanner({ items }: { items: StockAlertItem[] }) {
  const t = useTranslations();
  const boxes = [
    {
      level: "out",
      title: t("stock.alert.out"),
      className: "border-red-300 bg-red-100 text-red-900",
    },
    {
      level: "low",
      title: t("stock.alert.low"),
      className: "border-orange-300 bg-orange-100 text-orange-950",
    },
  ] as const;

  return boxes.map(({ level, title, className }) => {
    const matching = items.filter((i) => stockLevel(i) === level);
    if (matching.length === 0) return null;
    const names = matching
      .slice(0, MAX_NAMES)
      .map((i) => `${i.name} (${i.quantityOnHand} ${t(`admin.stock.unit.${i.unit}`)})`);
    const more = matching.length - names.length;
    return (
      <p
        key={level}
        role="status"
        className={`shrink-0 break-words rounded-xl border px-4 py-2 text-sm print:hidden ${className}`}
      >
        <span className="font-semibold">{title}:</span> {names.join(", ")}
        {more > 0 ? ` +${more}` : ""}
      </p>
    );
  });
}
