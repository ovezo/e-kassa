import type { OrderType } from "@prisma/client";
import { restaurantTmt } from "./restaurant-sales";

/** Table orders earn their waiter a bonus, deliveries the cashier who closed them. */
export const BONUS_KINDS = ["waiter", "cashier"] as const;
export type BonusKind = (typeof BONUS_KINDS)[number];

export const BONUS_PERCENT_SETTINGS: Record<BonusKind, string> = {
  waiter: "waiter_bonus_percent",
  cashier: "cashier_delivery_bonus_percent",
};

export const BONUS_PERCENT_DEFAULT = "1";

export function isValidBonusPercent(value: string): boolean {
  return /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100;
}

function bonusPercent(kind: BonusKind, settings: Record<string, string>): number {
  const value = settings[BONUS_PERCENT_SETTINGS[kind]];
  return Number(value !== undefined && isValidBonusPercent(value) ? value : BONUS_PERCENT_DEFAULT);
}

/** What closing this order earns. The delivery fee is the courier's, so it never counts. */
export function bonusFor(
  order: { type: OrderType; waiterId: string | null; totalTmt: number; deliveryFeeTmt: number },
  settings: Record<string, string>,
): { bonusPercent: number; bonusTmt: number } {
  const kind: BonusKind | null =
    order.type === "TAKEAWAY_DELIVERY"
      ? "cashier"
      : order.type === "TABLE" && order.waiterId
        ? "waiter"
        : null;
  if (!kind) return { bonusPercent: 0, bonusTmt: 0 };
  const percent = bonusPercent(kind, settings);
  // Whole hundredths first: 35.5 × 1% must round up to 0.36, whatever the float error.
  const hundredths = Math.round(restaurantTmt(order) * 100) * Math.round(percent * 100);
  return { bonusPercent: percent, bonusTmt: Math.round(hundredths / 10_000) / 100 };
}

export type BonusRow = {
  id: string;
  name: string;
  active: boolean;
  count: number;
  /** What the bonus is a percentage of. */
  salesTmt: number;
  bonusTmt: number;
};

export type BonusReport = {
  waiters: BonusRow[];
  cashiers: BonusRow[];
  /** Closed table orders without a waiter: nobody earned anything on them. */
  tablesWithoutWaiter: number;
};

export type BonusOrder = {
  id: string;
  closedAt: string;
  tableLabel: string | null;
  receiptNo: number | null;
  salesTmt: number;
  percent: number;
  bonusTmt: number;
};

export type BonusOrders = { name: string; total: Omit<BonusRow, "id" | "name" | "active">; orders: BonusOrder[] };
