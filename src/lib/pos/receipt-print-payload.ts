import { OrderType } from "@prisma/client";
import type { ReceiptPrintLabels, ReceiptPrintPayload } from "./receipt-html";
import type { ReceiptLine, ReceiptTotals } from "./receipt-print";
import type { ReceiptTemplate } from "./receipt-template";

export function receiptPrintLabels(
  t: (key: string, params?: Record<string, string>) => string,
): ReceiptPrintLabels {
  return {
    kassir: t("pos.receipt.print.kassir"),
    musderi: t("pos.receipt.print.musderi"),
    bellik: t("pos.receipt.print.bellik"),
    wagt: t("pos.receipt.print.wagt"),
    sene: t("pos.receipt.print.sene"),
    colProduct: t("pos.receipt.print.colProduct"),
    colQty: t("pos.receipt.print.colQty"),
    colPrice: t("pos.receipt.print.colPrice"),
    colTotal: t("pos.receipt.print.colTotal"),
    grandTotal: t("pos.receipt.print.grandTotal"),
    eltipBerme: t("pos.receipt.print.eltipBerme"),
    hyzmat: t("pos.receipt.print.hyzmat"),
    arzanladys: t("pos.receipt.print.arzanladys"),
    receiptNo: t("pos.receipt.print.receiptNo"),
    footer: t("pos.receipt.print.footer"),
  };
}

/** Normalize order time for print (IPC often sends a `Date` object). */
export function toReceiptTimestamp(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** Table label for dine-in print; empty for pickup/delivery. */
export function receiptCustomerLabel(
  orderType: OrderType,
  _orderTypeLabel: string,
  tableLabel: string | null,
): string {
  if (orderType === OrderType.TABLE && tableLabel) {
    return tableLabel;
  }
  return "";
}

export function buildReceiptPrintPayload(input: {
  venueName: string;
  venueAddress: string;
  cashierName: string;
  customerLabel: string;
  note?: string;
  timestamp: string | Date;
  orderType: OrderType;
  lines: ReceiptLine[];
  totals: ReceiptTotals;
  labels: ReceiptPrintLabels;
  servicePct: string;
  cancelReason?: string;
  template?: ReceiptTemplate;
}): ReceiptPrintPayload {
  return {
    venueName: input.venueName,
    venueAddress: input.venueAddress,
    cashierName: input.cashierName,
    customerLabel: input.customerLabel,
    note: input.note ?? "",
    timestamp: toReceiptTimestamp(input.timestamp),
    orderType: input.orderType,
    lines: input.lines,
    totals: input.totals,
    labels: input.labels,
    servicePct: input.servicePct,
    cancelReason: input.cancelReason,
    template: input.template,
    printedAt: new Date().toISOString(),
  };
}
