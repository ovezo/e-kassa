"use client";

import { formatBusinessDayRange } from "@/lib/business-day";
import { formatOrderListDateTime } from "@/lib/format-datetime";
import { formatTmt } from "@/lib/format-money";
import { ownSales, type OwnDaySummary, type OwnReceiptRow } from "@/lib/pos/own-day-summary";
import { orderTypeKey } from "@/lib/pos/receipt-reprint";
import { restaurantTmt, sumSales } from "@/lib/pos/restaurant-sales";
import { SalesTypeSummary } from "./SalesTypeSummary";

type OwnDaySummaryViewProps = {
  summary: OwnDaySummary;
  t: (key: string, params?: Record<string, string>) => string;
  locale: string;
};

/** One cashier's closed and cancelled receipts of the day. */
export function OwnDaySummaryView({ summary, t, locale }: OwnDaySummaryViewProps) {
  const range = formatBusinessDayRange(
    new Date(summary.businessDayStart),
    new Date(summary.businessDayEnd),
    locale,
  );
  const total = (rows: OwnReceiptRow[]) => formatTmt(sumSales(rows).revenueTmt);

  const sales = ownSales(summary);

  const section = (title: string, rows: OwnReceiptRow[], empty: string) => (
    <section className="mt-5 text-left">
      <h3 className="flex justify-between gap-2 border-b border-stone-900 pb-1 text-base font-bold text-stone-900">
        <span>
          {title} ({rows.length})
        </span>
        <span className="shrink-0">{total(rows)}</span>
      </h3>
      {rows.length === 0 ? <p className="py-2 text-stone-500">{empty}</p> : null}
      <ul>
        {rows.map((r) => (
          <li key={r.orderId} className="border-b border-stone-200 py-2">
            <div className="flex justify-between gap-2 text-stone-900">
              <span className="min-w-0 break-words">
                {r.receiptNo !== null ? (
                  <strong>{t("pos.reprint.receiptNo", { no: String(r.receiptNo) })} · </strong>
                ) : null}
                {r.tableLabel ?? t(orderTypeKey(r.orderType))}
              </span>
              <span className="shrink-0">{formatTmt(restaurantTmt(r))}</span>
            </div>
            {r.cancelReason ? (
              <div className="break-words font-medium text-red-800">{r.cancelReason}</div>
            ) : null}
            <div className="text-xs text-stone-500">
              {formatOrderListDateTime(r.finishedAt, locale)} · {t("pos.order.openedBy")}:{" "}
              {r.openedByName}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="mx-auto max-w-md text-center text-sm">
      <div className="text-xl font-bold">{summary.userName}</div>
      <div className="mt-2 text-stone-600">{range}</div>
      <SalesTypeSummary byType={sales.byType} courier={sales.courier} />
      {section(t("admin.orderHistory.closed"), summary.closed, t("pos.history.daySummaryNoProducts"))}
      {section(t("admin.orderHistory.cancelled"), summary.cancelled, t("pos.history.noCancelled"))}
    </div>
  );
}
