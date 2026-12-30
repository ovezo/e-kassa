"use client";

import { formatLocaleDate } from "@/lib/format-datetime";
import { useState, type ReactNode } from "react";
import { SalesByType } from "@/components/admin/SalesByType";
import { SalesTiles, StatsCard, useStats } from "@/components/admin/stats-ui";
import { PageHeader } from "@/components/PageHeader";
import {
  CASHIER_EVENT_KINDS,
  type CashierDetail,
  type CashierEvent,
  type CashierEventKind,
  type StatsRequest,
} from "@/lib/dashboard-stats";
import { formatTmt } from "@/lib/format-money";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import { orderTypeKey } from "@/lib/pos/receipt-reprint";

const PAGE_SIZE = 50;

export function CashierDetailView({
  userId,
  request,
  picker,
}: {
  userId: string;
  request: StatsRequest;
  picker: ReactNode;
}) {
  const t = useTranslations();
  const { locale } = useLocale();
  const { data, loading, error } = useStats<CashierDetail>("stats.cashier", request, userId);
  const [kind, setKind] = useState<CashierEventKind | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);

  function describe(e: CashierEvent): string {
    const product = e.productName ?? t("admin.cashiers.unknownProduct");
    const change = e.fromQty !== undefined ? `${product} ${e.fromQty} → ${e.toQty}` : product;
    switch (e.kind) {
      case "reducedAfterPrint":
        return [
          change,
          e.kitchenQty ? t("admin.reduced.kitchen", { qty: String(e.kitchenQty) }) : null,
          e.receiptQty ? t("admin.reduced.receipt", { qty: String(e.receiptQty) }) : null,
        ]
          .filter(Boolean)
          .join(", ");
      case "lineRemoved":
      case "qtyReduced":
        return change;
      case "cancelled":
      case "reprint":
        return [
          e.receiptNo ? t("admin.cashiers.receiptNo", { no: String(e.receiptNo) }) : null,
          e.reason,
        ]
          .filter(Boolean)
          .join(": ");
      default:
        return "";
    }
  }

  const events = (data?.events ?? []).filter((e) => !kind || e.kind === kind);
  const chip = (active: boolean) =>
    `min-h-[44px] touch-manipulation rounded-xl border px-3 text-sm font-medium ${
      active
        ? "border-stone-900 bg-stone-900 text-white"
        : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
    }`;
  function pick(next: CashierEventKind | null) {
    setKind(next);
    setLimit(PAGE_SIZE);
  }

  return (
    <>
      <PageHeader title={data?.displayName ?? t("admin.cashiers.title")} backHref="/admin/cashiers" />
      {picker}
      {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p> : null}
      {!data && loading ? <p className="text-stone-600">{t("common.loading")}</p> : null}
      {data ? (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <SalesTiles
            current={data.sales}
            previous={data.previousSales}
            when={t(`admin.dashboard.vs.${request.period}`)}
          >
            <div className="min-w-0 rounded-2xl border border-stone-200 bg-white px-4 py-3 max-xl:col-span-2">
              <SalesByType byType={data.byType} />
            </div>
          </SalesTiles>

          <StatsCard title={t("admin.cashiers.events")}>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" aria-pressed={!kind} className={chip(!kind)} onClick={() => pick(null)}>
                {t("admin.cashiers.all")} {data.events.length}
              </button>
              {CASHIER_EVENT_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  className={chip(kind === k)}
                  onClick={() => pick(k)}
                >
                  {t(`admin.cashiers.kind.${k}`)} <span className="font-bold tabular-nums">{data.counts[k]}</span>
                </button>
              ))}
            </div>
            {events.length === 0 ? (
              <p className="mt-4 text-stone-600">{t("admin.cashiers.eventsNone")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-stone-200">
                {events.slice(0, limit).map((e) => (
                  <li key={e.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2.5 text-sm">
                    <span className="w-28 shrink-0 tabular-nums text-stone-600">
                      {formatLocaleDate(e.at, locale, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        hourCycle: "h23",
                      })}
                    </span>
                    <span className="min-w-0 flex-1 basis-56">
                      <span
                        className={`font-semibold ${
                          e.kind === "reducedAfterPrint" ? "text-red-700" : "text-stone-900"
                        }`}
                      >
                        {t(`admin.cashiers.kind.${e.kind}`)}
                      </span>
                      {e.place ? (
                        <span className="text-stone-600">
                          {" · "}
                          {t(orderTypeKey(e.place.orderType))}
                          {e.place.tableLabel ? ` ${e.place.tableLabel}` : ""}
                        </span>
                      ) : null}
                      <span className="block break-words text-stone-800">{describe(e)}</span>
                    </span>
                    {e.amountTmt !== undefined ? (
                      <span className="tabular-nums text-stone-900">{formatTmt(e.amountTmt)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {events.length > limit ? (
              <button type="button" className={chip(false)} onClick={() => setLimit(limit + PAGE_SIZE)}>
                {t("admin.cashiers.showMore")}
              </button>
            ) : null}
          </StatsCard>
        </div>
      ) : null}
    </>
  );
}
