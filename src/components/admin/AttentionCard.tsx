"use client";

import Link from "next/link";
import { PrintedReductionAlerts } from "@/components/alerts/PrintedReductionAlerts";
import { usePrintedReductions } from "@/components/alerts/use-printed-reductions";
import { useStockAlerts } from "@/components/stock/use-stock-alerts";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { readSession } from "@/lib/session";
import { stockLevel } from "@/lib/stock-level";
import { StatsCard } from "./stats-ui";

/** Reduced orders and stock as of now; reprints for the chosen period. */
export function AttentionCard({ reprintCount }: { reprintCount: number }) {
  const t = useTranslations();
  const { rows, markChecked } = usePrintedReductions(readSession()?.id ?? null);
  const stock = useStockAlerts(true);
  const sortedStock = [...stock].sort(
    (a, b) => Number(stockLevel(b) === "out") - Number(stockLevel(a) === "out"),
  );
  const nothing = rows.length + stock.length + reprintCount === 0;

  return (
    <StatsCard title={t("admin.dashboard.attention")}>
      <div className="mt-3 space-y-3">
        <PrintedReductionAlerts rows={rows} onChecked={markChecked} />
        {sortedStock.length > 0 ? (
          <ul className="max-h-64 divide-y divide-stone-200 overflow-y-auto">
            {sortedStock.map((item) => {
              const out = stockLevel(item) === "out";
              return (
                <li key={item.id}>
                  <Link href="/admin/stock" className="flex min-h-[44px] items-center gap-3 py-2 text-sm">
                    <span
                      className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${
                        out ? "bg-red-100 text-red-900" : "bg-orange-100 text-orange-950"
                      }`}
                    >
                      {t(out ? "stock.alert.out" : "stock.alert.low")}
                    </span>
                    <span className="min-w-0 flex-1 break-words font-medium text-stone-900">{item.name}</span>
                    <span className="tabular-nums text-stone-600">
                      {t("admin.dashboard.stockLeft", {
                        qty: `${item.quantityOnHand} ${t(`admin.stock.unit.${item.unit}`)}`,
                      })}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
        {reprintCount > 0 ? (
          <Link href="/admin/cashiers" className="flex min-h-[44px] items-center text-sm font-medium text-stone-900 underline">
            {t("admin.dashboard.reprints", { count: String(reprintCount) })}
          </Link>
        ) : null}
        {nothing ? <p className="text-stone-600">{t("admin.dashboard.attentionNone")}</p> : null}
      </div>
    </StatsCard>
  );
}
