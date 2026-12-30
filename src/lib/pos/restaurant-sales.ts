import type { OrderType } from "@prisma/client";
import type { SalesMetric } from "../dashboard-stats";
import type { PrintBreakdown } from "./receipt-html";
import { orderTypeKey } from "./receipt-reprint";

type PaidOrder = { totalTmt: number; deliveryFeeTmt: number };

export const ORDER_TYPES: OrderType[] = ["TABLE", "TAKEAWAY_PICKUP", "TAKEAWAY_DELIVERY"];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** The customer pays `totalTmt`, but the delivery fee in it goes to the courier. */
export function restaurantTmt(order: PaidOrder): number {
  return round2(order.totalTmt - order.deliveryFeeTmt);
}

/** The restaurant's own money from these orders. */
export function sumSales(orders: PaidOrder[]): SalesMetric {
  return {
    count: orders.length,
    revenueTmt: round2(orders.reduce((sum, o) => sum + restaurantTmt(o), 0)),
  };
}

export function salesByType(
  orders: (PaidOrder & { type: OrderType })[],
): Record<OrderType, SalesMetric> {
  const of = (type: OrderType) => sumSales(orders.filter((o) => o.type === type));
  return {
    TABLE: of("TABLE"),
    TAKEAWAY_PICKUP: of("TAKEAWAY_PICKUP"),
    TAKEAWAY_DELIVERY: of("TAKEAWAY_DELIVERY"),
  };
}

export type CourierFees = { count: number; totalTmt: number };

/** Delivery fees owed to couriers; null when there are none. */
export function courierFees(orders: PaidOrder[]): CourierFees | null {
  const paid = orders.filter((o) => o.deliveryFeeTmt > 0);
  if (paid.length === 0) return null;
  return { count: paid.length, totalTmt: round2(paid.reduce((sum, o) => sum + o.deliveryFeeTmt, 0)) };
}

/** Order types and courier money, as printed on day summaries. */
export function salesBreakdown(
  byType: Record<OrderType, SalesMetric>,
  courier: CourierFees | null,
  t: (key: string, params?: Record<string, string>) => string,
): PrintBreakdown {
  return {
    title: t("pos.history.byType"),
    rows: ORDER_TYPES.map((type) => ({
      name: `${t(orderTypeKey(type))} ×${byType[type].count}`,
      amountTmt: byType[type].revenueTmt,
    })),
    courier: courier
      ? {
          name: t("pos.history.deliveryLine", { count: String(courier.count) }),
          amountTmt: courier.totalTmt,
        }
      : undefined,
  };
}
