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

/** An order whose items were reduced or removed after they had been printed. */
export type PrintedReductionRow = {
  orderId: string;
  orderType: OrderType;
  tableLabel: string | null;
  /** Null when the order is gone: removing its last item discards it. */
  orderStatus: OrderStatus | null;
  items: PrintedReductionItem[];
  changes: {
    id: string;
    at: string;
    userName: string;
    productName: string;
    fromQty: number;
    toQty: number;
  }[];
};
