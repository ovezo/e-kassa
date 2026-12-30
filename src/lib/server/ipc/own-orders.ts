import type { Prisma, PrismaClient } from "@prisma/client";
import { OrderStatus } from "@prisma/client";
import type { OwnDaySummary } from "../../pos/own-day-summary";
import type { PeriodRange } from "../../stats-period";
import { cancelledOrdersIn, closedOrdersIn, openOrdersIn } from "./order-period";

/** A finished order belongs to the user who closed or cancelled it, not to the one who opened it. */
function finishedBy(userId: string, range: PeriodRange): Prisma.OrderWhereInput[] {
  return [
    { ...closedOrdersIn(range), closedByUserId: userId },
    { ...cancelledOrdersIn(range), cancelledByUserId: userId },
  ];
}

/** Today for a cashier: everyone's open orders, but only the finished ones that are their own. */
export function visibleToCashier(userId: string, range: PeriodRange): Prisma.OrderWhereInput {
  return {
    OR: [openOrdersIn(range), ...finishedBy(userId, range)],
  };
}

/** The receipts one user closed or cancelled in the period, newest first. */
export async function ownDaySummary(
  prisma: PrismaClient,
  user: { id: string; displayName: string },
  range: PeriodRange,
): Promise<OwnDaySummary> {
  const orders = await prisma.order.findMany({
    where: { OR: finishedBy(user.id, range) },
    include: { table: { select: { label: true } }, openedBy: { select: { displayName: true } } },
  });
  const receipts = await prisma.receipt.findMany({
    where: { orderId: { in: orders.map((o) => o.id) }, printCount: { gt: 0 } },
    select: { no: true, orderId: true },
  });
  const numbers = new Map(receipts.map((r) => [r.orderId, r.no]));

  const rows = orders
    .map((o) => ({
      orderId: o.id,
      receiptNo: numbers.get(o.id) ?? null,
      cancelled: o.status === OrderStatus.CANCELLED,
      cancelReason: o.cancelReason,
      orderType: o.type,
      tableLabel: o.table?.label ?? null,
      totalTmt: o.totalTmt,
      deliveryFeeTmt: o.deliveryFeeTmt,
      finishedAt: (o.cancelledAt ?? o.closedAt ?? o.openedAt).toISOString(),
      openedByName: o.openedBy.displayName,
    }))
    .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));

  return {
    businessDayStart: range.start.toISOString(),
    businessDayEnd: range.end.toISOString(),
    userName: user.displayName,
    closed: rows.filter((r) => !r.cancelled),
    cancelled: rows.filter((r) => r.cancelled),
  };
}
