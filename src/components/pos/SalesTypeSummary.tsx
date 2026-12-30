"use client";

import type { OrderType } from "@prisma/client";
import { SalesByType } from "@/components/admin/SalesByType";
import type { SalesMetric } from "@/lib/dashboard-stats";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import type { CourierFees } from "@/lib/pos/restaurant-sales";

/** Day summary part: orders and money per type, then the couriers' money apart from it. */
export function SalesTypeSummary({
  byType,
  courier,
}: {
  byType: Record<OrderType, SalesMetric>;
  courier: CourierFees | null;
}) {
  const t = useTranslations();
  return (
    <section className="mt-5 text-left">
      <h3 className="text-base font-bold text-stone-900">{t("pos.history.byType")}</h3>
      <SalesByType byType={byType} />
      {courier ? (
        <p className="flex justify-between gap-2 border-t border-stone-200 pt-2 text-sm text-stone-600">
          <span>{t("pos.history.deliveryLine", { count: String(courier.count) })}</span>
          <span className="shrink-0 tabular-nums">{formatTmt(courier.totalTmt)}</span>
        </p>
      ) : null}
    </section>
  );
}
