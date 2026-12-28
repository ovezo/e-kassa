import type { OrderType } from "@prisma/client";

export const RECEIPT_PRINT_LIMIT_MIN = 1;
export const RECEIPT_PRINT_LIMIT_MAX = 5;

/** Setting row per order type: times a customer receipt can be printed without a reason. */
export const RECEIPT_PRINT_LIMIT_SETTINGS: Record<OrderType, string> = {
  TABLE: "receipt_print_limit_table",
  TAKEAWAY_PICKUP: "receipt_print_limit_pickup",
  TAKEAWAY_DELIVERY: "receipt_print_limit_delivery",
};

/** Delivery: one for the customer, one for the courier. */
export const RECEIPT_PRINT_LIMIT_DEFAULTS: Record<OrderType, number> = {
  TABLE: 1,
  TAKEAWAY_PICKUP: 1,
  TAKEAWAY_DELIVERY: 2,
};

export function isValidReceiptPrintLimit(value: string): boolean {
  const n = Number(value);
  return /^\d+$/.test(value) && n >= RECEIPT_PRINT_LIMIT_MIN && n <= RECEIPT_PRINT_LIMIT_MAX;
}

export function parseReceiptPrintLimit(orderType: OrderType, value: string | undefined): number {
  return value !== undefined && isValidReceiptPrintLimit(value)
    ? Number(value)
    : RECEIPT_PRINT_LIMIT_DEFAULTS[orderType];
}
