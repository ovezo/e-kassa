import type { OrderStatus, OrderType } from "@prisma/client";

/** A product of which paper shows more than the order now has. */
export type PrintedReductionItem = {
  productName: string;
  /** Largest quantity on one kitchen ticket / customer receipt; 0 = never on one. */
  kitchenQty: number;
  receiptQty: number;
  currentQty: number;
  missingTmt: number;
};

/** An order that was reduced after printing, or cancelled after the customer got a receipt. */
export type PrintedReductionRow = {
  orderId: string;
  orderType: OrderType;
  tableLabel: string | null;
  /** Null when the order is gone: removing its last item discards it. */
  orderStatus: OrderStatus | null;
  items: PrintedReductionItem[];
  /** Set only when the order was cancelled although its customer receipt was printed. */
  cancel: {
    at: string;
    userName: string;
    reason: string;
    receiptNo: number;
    totalTmt: number;
  } | null;
  changes: {
    id: string;
    at: string;
    userName: string;
    productName: string;
    fromQty: number;
    toQty: number;
  }[];
};
