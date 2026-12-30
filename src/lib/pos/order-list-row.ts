import type { OrderStatus, OrderType } from "@prisma/client";
import type { DiscountType } from "./discount";

/** Dictionary key for the status badge of an order. */
export function orderStatusKey(status: OrderStatus): string {
  switch (status) {
    case "OPEN":
      return "pos.history.badgeOpen";
    case "CLOSED":
      return "pos.history.badgeClosed";
    case "CANCELLED":
      return "pos.history.badgeCancelled";
  }
}

export type OrderPeopleFields = {
  status: OrderStatus;
  openedAt: string;
  openedBy?: { id: string; displayName: string };
  /** Table orders only. */
  waiter?: { id: string; name: string } | null;
  closedAt?: string | null;
  /** Null on open orders, and on old ones whose log entry is missing. */
  closedByName?: string | null;
  cancelledAt?: string | null;
  cancelledByName?: string | null;
};

export type PosOrderListRow = OrderPeopleFields & {
  id: string;
  type: OrderType;
  status: OrderStatus;
  openedAt: string;
  totalTmt: number;
  /** Part of the total that goes to the courier. */
  deliveryFeeTmt: number;
  table: { id: string; label: string } | null;
  closedByUserId?: string | null;
  cancelledByUserId?: string | null;
  lines: Array<{ productName: string; qty: number }>;
};

export type PosOrderDetail = {
  id: string;
  type: OrderType;
  status: OrderStatus;
  openedAt: string;
  openedBy: { id: string; displayName: string };
  waiter: { id: string; name: string } | null;
  closedAt: string | null;
  closedByName: string | null;
  table: { id: string; label: string } | null;
  lines: Array<{
    id: string;
    productName: string;
    unitPriceTmt: number;
    qty: number;
    lineTotalTmt: number;
  }>;
  subtotalTmt: number;
  serviceFeeTmt: number;
  serviceFeeWaived: boolean;
  deliveryFeeTmt: number;
  discountType: DiscountType | null;
  discountValue: number;
  discountTmt: number;
  totalTmt: number;
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledByName: string | null;
};
