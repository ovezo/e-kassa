import type { OrderStatus, OrderType } from "@prisma/client";
import type { DiscountType } from "./discount";

export type PosOrderListRow = {
  id: string;
  type: OrderType;
  status: OrderStatus;
  openedAt: string;
  closedAt?: string | null;
  totalTmt: number;
  table: { id: string; label: string } | null;
  openedBy?: { id: string; displayName: string };
  lines: Array<{ productName: string; qty: number }>;
};

export type PosOrderDetail = {
  id: string;
  type: OrderType;
  status: OrderStatus;
  openedAt: string;
  closedAt: string | null;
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
};
