"use client";

import { useState, type ReactNode } from "react";
import { StatsCard, useStats } from "@/components/admin/stats-ui";
import { PageHeader } from "@/components/PageHeader";
import type { StatsRequest } from "@/lib/dashboard-stats";
import { formatLocaleDate } from "@/lib/format-datetime";
import { formatTmt } from "@/lib/format-money";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import type { BonusKind, BonusOrders } from "@/lib/pos/bonus";
import { orderTypeKey } from "@/lib/pos/receipt-reprint";

const PAGE_SIZE = 50;

/** Every order behind one person's bonus. */
export function BonusDetailView({
  kind,
  id,
  request,
  picker,
}: {
  kind: BonusKind;
  id: string;
  request: StatsRequest;
  picker: ReactNode;
}) {
  const t = useTranslations();
  const { locale } = useLocale();
  const { data, loading, error } = useStats<BonusOrders>("stats.bonusOrders", request, id, kind);
  const [limit, setLimit] = useState(PAGE_SIZE);

  return (
    <>
      <PageHeader title={data?.name ?? t("admin.bonus.title")} backHref="/admin/bonuses" />
      {picker}
      {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p> : null}
      {!data && loading ? <p className="text-stone-600">{t("common.loading")}</p> : null}
      {data && !error ? (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-2xl bg-[#ffc27a] p-4 max-sm:col-span-2 sm:p-5">
              <p className="text-sm text-stone-900">{t("admin.bonus.bonus")}</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-stone-900">
                {formatTmt(data.total.bonusTmt)}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
              <p className="text-sm text-stone-600">{t(`admin.bonus.base.${kind}`)}</p>
              <p className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{formatTmt(data.total.salesTmt)}</p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
              <p className="text-sm text-stone-600">{t(`admin.bonus.count.${kind}`)}</p>
              <p className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{data.total.count}</p>
            </div>
          </div>
          <StatsCard title={t("admin.bonus.orders")}>
            {data.orders.length === 0 ? (
              <p className="mt-3 text-stone-600">{t("admin.bonus.none")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-stone-200">
                {data.orders.slice(0, limit).map((o) => (
                  <li key={o.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2.5 text-sm">
                    <span className="w-28 shrink-0 tabular-nums text-stone-600">
                      {formatLocaleDate(o.closedAt, locale, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        hourCycle: "h23",
                      })}
                    </span>
                    <span className="min-w-0 flex-1 basis-32 break-words text-stone-900">
                      {o.tableLabel ?? t(orderTypeKey(kind === "waiter" ? "TABLE" : "TAKEAWAY_DELIVERY"))}
                      {o.receiptNo ? (
                        <span className="text-stone-600">
                          {" · "}
                          {t("admin.cashiers.receiptNo", { no: String(o.receiptNo) })}
                        </span>
                      ) : null}
                    </span>
                    <span className="tabular-nums text-stone-600">
                      {formatTmt(o.salesTmt)} × {o.percent}%
                    </span>
                    <span className="w-24 text-right font-semibold tabular-nums text-stone-900">
                      {formatTmt(o.bonusTmt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {data.orders.length > limit ? (
              <button
                type="button"
                className="mt-2 min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-800 hover:bg-stone-50"
                onClick={() => setLimit(limit + PAGE_SIZE)}
              >
                {t("admin.cashiers.showMore")}
              </button>
            ) : null}
          </StatsCard>
        </div>
      ) : null}
    </>
  );
}
