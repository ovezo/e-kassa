import type { OrderType } from "@prisma/client";
import { formatBusinessDayRange } from "../business-day";
import { formatOrderListDateTime } from "../format-datetime";
import type { PrintReport } from "./receipt-html";
import { orderTypeKey } from "./receipt-reprint";
import { courierFees, restaurantTmt, salesByType, sumSales, type CourierFees } from "./restaurant-sales";

export type OwnReceiptRow = {
  orderId: string;
  /** Null = no customer receipt was printed. */
  receiptNo: number | null;
  cancelled: boolean;
  cancelReason: string | null;
  orderType: OrderType;
  tableLabel: string | null;
  /** What the customer pays, with the courier's delivery fee in it. */
  totalTmt: number;
  deliveryFeeTmt: number;
  finishedAt: string;
  openedByName: string;
};

/** What one cashier closed and cancelled in a business day. */
export type OwnDaySummary = {
  businessDayStart: string;
  businessDayEnd: string;
  userName: string;
  closed: OwnReceiptRow[];
  cancelled: OwnReceiptRow[];
};

/** Order types and courier money of the closed receipts. */
export function ownSales(summary: OwnDaySummary): {
  byType: ReturnType<typeof salesByType>;
  courier: CourierFees | null;
} {
  return {
    byType: salesByType(summary.closed.map((r) => ({ ...r, type: r.orderType }))),
    courier: courierFees(summary.closed),
  };
}

/** The same receipts as on screen, for the 80 mm printer. */
export function ownDayReport(
  summary: OwnDaySummary,
  t: (key: string, params?: Record<string, string>) => string,
  locale: string,
): PrintReport {
  const section = (title: string, rows: OwnReceiptRow[]): PrintReport["sections"][number] => ({
    title: `${title} (${rows.length})`,
    totalTmt: sumSales(rows).revenueTmt,
    rows: rows.map((r) => ({
      name: [
        r.receiptNo !== null ? `№ ${r.receiptNo}` : null,
        r.tableLabel ?? t(orderTypeKey(r.orderType)),
      ]
        .filter(Boolean)
        .join(" · "),
      amountTmt: restaurantTmt(r),
      note: r.cancelReason ?? undefined,
      detail: `${formatOrderListDateTime(r.finishedAt, locale)} · ${t("pos.order.openedBy")}: ${r.openedByName}`,
    })),
  });
  return {
    title: t("pos.history.daySummaryTitle"),
    period: formatBusinessDayRange(
      new Date(summary.businessDayStart),
      new Date(summary.businessDayEnd),
      locale,
    ),
    sections: [
      section(t("admin.orderHistory.closed"), summary.closed),
      section(t("admin.orderHistory.cancelled"), summary.cancelled),
    ],
  };
}
