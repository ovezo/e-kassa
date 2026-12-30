import type { OrderType } from "@prisma/client";
import type { ProductSaleRow } from "./product-sales";
import type { StatsPeriod } from "./stats-period";

export type StatsRequest = { period: StatsPeriod; from?: string; to?: string };

export type SalesMetric = { count: number; revenueTmt: number };

/** `current` runs from the start of the period; `previous` is the whole earlier period. */
export type ChartPoint = { key: string; current: SalesMetric; previous: SalesMetric };

export type StatsRange = { start: string; end: string; previousStart: string; previousEnd: string };

export type CashierSales = SalesMetric & { userId: string; displayName: string };

export type DashboardStats = {
  range: StatsRange;
  /** Both cut off after the same time, so that a running period compares fairly. */
  current: SalesMetric;
  previous: SalesMetric;
  /** Orders that are open now, whatever the period. */
  open: SalesMetric;
  /** Orders cancelled in the period; in no other figure here. */
  cancelled: SalesMetric;
  byType: Record<OrderType, SalesMetric>;
  parts: {
    productsTmt: number;
    serviceTmt: number;
    /** Couriers' money; not in revenue. */
    deliveryTmt: number;
    discountTmt: number;
  };
  /** 24 points in business-day order (06, 07 … 05); keys are hours. */
  byHour: ChartPoint[];
  /** One point per business day; empty for a single day. Keys are `YYYY-MM-DD`. */
  byDay: ChartPoint[];
  products: ProductSaleRow[];
  cashiers: CashierSales[];
  reprintCount: number;
  /** Orders per weekday (Monday first) and hour (business-day order) over the last 28 full business days. */
  busyHours: number[][];
};

export const CASHIER_EVENT_KINDS = [
  "reducedAfterPrint",
  "lineRemoved",
  "qtyReduced",
  "orderEmptied",
  "cancelled",
  "reprint",
  "discount",
  "serviceWaived",
  "login",
] as const;
export type CashierEventKind = (typeof CASHIER_EVENT_KINDS)[number];

export type CashierEvent = {
  id: string;
  kind: CashierEventKind;
  at: string;
  /** Older records do not name the product. */
  productName?: string;
  fromQty?: number;
  toQty?: number;
  kitchenQty?: number;
  receiptQty?: number;
  receiptNo?: number;
  reason?: string;
  amountTmt?: number;
  place?: { orderType: OrderType; tableLabel: string | null };
};

export type CashierRow = SalesMetric & {
  userId: string;
  displayName: string;
  active: boolean;
  reducedAfterPrint: number;
  lineRemoved: number;
  cancelled: number;
  reprint: number;
};

export type CashierDetail = {
  range: StatsRange;
  displayName: string;
  sales: SalesMetric;
  previousSales: SalesMetric;
  byType: Record<OrderType, SalesMetric>;
  counts: Record<CashierEventKind, number>;
  /** Newest first. */
  events: CashierEvent[];
};
