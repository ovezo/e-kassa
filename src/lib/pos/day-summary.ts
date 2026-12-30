import type { OrderType } from "@prisma/client";
import type { SalesMetric } from "../dashboard-stats";
import type { ReceiptPrintPayload } from "./receipt-html";
import { buildReceiptPrintPayload, receiptPrintLabels } from "./receipt-print-payload";
import type { ReceiptReprintRow } from "./receipt-reprint";
import { salesBreakdown, type CourierFees } from "./restaurant-sales";
import { DEFAULT_VENUE_NAME } from "./venue";

export type DaySummaryData = {
  businessDayStart: string;
  businessDayEnd: string;
  venueName: string;
  orderCount: number;
  products: { productName: string; qty: number; totalTmt: number }[];
  byType: Record<OrderType, SalesMetric>;
  service: { count: number; totalTmt: number } | null;
  /** Couriers' money; not in `dayTotalTmt`. */
  delivery: CourierFees | null;
  discount: { count: number; totalTmt: number } | null;
  dayTotalTmt: number;
  reprints: ReceiptReprintRow[];
};

/** The restaurant's day summary for the 80 mm printer. */
export function daySummaryPrintPayload(input: {
  summary: DaySummaryData;
  title: string;
  userName: string;
  settings: Record<string, string>;
  t: (key: string, params?: Record<string, string>) => string;
}): ReceiptPrintPayload {
  const { summary, settings, t } = input;
  const labels = receiptPrintLabels(t);
  return {
    ...buildReceiptPrintPayload({
      venueName: settings.venue_name ?? DEFAULT_VENUE_NAME,
      venueAddress: settings.venue_address ?? "",
      cashierName: input.userName,
      customerLabel: `${input.title} (${summary.orderCount} orders)`,
      timestamp: summary.businessDayStart,
      orderType: "TABLE",
      lines: summary.products.map((p, idx) => ({
        id: `product-${idx}`,
        productName: p.productName,
        qty: p.qty,
        unitPriceTmt: p.totalTmt / p.qty,
        lineTotalTmt: p.totalTmt,
      })),
      totals: {
        subtotalTmt: summary.products.reduce((sum, p) => sum + p.totalTmt, 0),
        serviceFeeTmt: summary.service?.totalTmt ?? 0,
        deliveryFeeTmt: 0,
        totalTmt: summary.dayTotalTmt,
        serviceFeeWaived: false,
        discountTmt: summary.discount?.totalTmt ?? 0,
      },
      labels: { ...labels, footer: settings.receipt_footer ?? labels.footer },
      servicePct: settings.service_fee_percent ?? "10",
    }),
    breakdown: salesBreakdown(summary.byType, summary.delivery, t),
  };
}
