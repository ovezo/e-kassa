import type { OrderType } from "@prisma/client";

export const REPRINT_REASON_MAX_LENGTH = 200;

/** One repeated customer receipt print, as shown in the day summary. */
export type ReceiptReprintRow = {
  id: string;
  receiptNo: number | null;
  printedAt: string;
  userName: string;
  reason: string;
  /** 2 = second print of the same order, and so on. */
  printNo: number;
  orderType: OrderType;
  tableLabel: string | null;
  totalTmt: number;
};

/** One numbered customer receipt, as listed for admins. */
export type PrintedReceiptRow = {
  no: number;
  orderId: string;
  orderType: OrderType;
  tableLabel: string | null;
  totalTmt: number;
  printCount: number;
  lastPrintedAt: string;
  orderDeleted: boolean;
  orderCancelled: boolean;
};

/** Dictionary key for an order type label. */
export function orderTypeKey(type: OrderType): string {
  switch (type) {
    case "TABLE":
      return "pos.order.type.table";
    case "TAKEAWAY_PICKUP":
      return "pos.order.type.pickup";
    case "TAKEAWAY_DELIVERY":
      return "pos.order.type.delivery";
  }
}
