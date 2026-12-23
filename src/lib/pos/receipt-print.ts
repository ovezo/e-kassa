import { OrderType } from "@prisma/client";
import { calcDiscountTmt, type DiscountType } from "./discount";

export type ReceiptLine = {
  id: string;
  productName: string;
  unitPriceTmt: number;
  qty: number;
  lineTotalTmt: number;
};

export type ReceiptTotals = {
  subtotalTmt: number;
  serviceFeeTmt: number;
  deliveryFeeTmt: number;
  totalTmt: number;
  /** TABLE: service removed from bill but amount kept for display when closed. */
  serviceFeeWaived?: boolean;
  discountTmt?: number;
  /** Set only for percentage discounts. */
  discountPercent?: number;
};

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function receiptLinesForFull(lines: ReceiptLine[]): ReceiptLine[] {
  return lines.map((l) => ({ ...l }));
}

export function calcReceiptTotals(
  orderType: OrderType,
  lines: ReceiptLine[],
  options: {
    serviceFeePercent: number;
    fullDeliveryFeeTmt: number;
    includeDelivery: boolean;
    serviceFeeWaived?: boolean;
    discountType?: DiscountType | null;
    discountValue?: number;
  },
): ReceiptTotals {
  const subtotalTmt = roundMoney(lines.reduce((s, l) => s + l.lineTotalTmt, 0));
  let serviceFeeTmt = 0;
  let deliveryFeeTmt = 0;

  if (orderType === OrderType.TABLE && subtotalTmt > 0) {
    const pct = Number.isFinite(options.serviceFeePercent) ? options.serviceFeePercent : 10;
    serviceFeeTmt = roundMoney((subtotalTmt * pct) / 100);
  }

  if (orderType === OrderType.TAKEAWAY_DELIVERY && options.includeDelivery) {
    deliveryFeeTmt = roundMoney(options.fullDeliveryFeeTmt);
  }

  const waived = !!options.serviceFeeWaived;
  const serviceInTotal = waived ? 0 : serviceFeeTmt;
  const discountValue = options.discountValue ?? 0;
  const discountTmt = calcDiscountTmt(subtotalTmt, options.discountType, discountValue);
  const totalTmt = roundMoney(subtotalTmt + serviceInTotal + deliveryFeeTmt - discountTmt);
  return {
    subtotalTmt,
    serviceFeeTmt,
    deliveryFeeTmt,
    totalTmt,
    serviceFeeWaived: waived,
    discountTmt,
    discountPercent: options.discountType === "PERCENT" ? discountValue : undefined,
  };
}
