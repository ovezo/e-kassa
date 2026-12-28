import type { Prisma } from "@prisma/client";
import { OrderStatus } from "@prisma/client";
import type { PeriodRange } from "../../stats-period";

/*
 * An order belongs to the day it was closed, whenever it was opened. A cancelled
 * order belongs to the day it was cancelled, an open one to the day it was opened.
 */

export function closedOrdersIn({ start, end }: PeriodRange) {
  return {
    status: OrderStatus.CLOSED,
    closedAt: { gte: start, lt: end },
  } satisfies Prisma.OrderWhereInput;
}

export function cancelledOrdersIn({ start, end }: PeriodRange) {
  return {
    status: OrderStatus.CANCELLED,
    cancelledAt: { gte: start, lt: end },
  } satisfies Prisma.OrderWhereInput;
}

export function openOrdersIn({ start, end }: PeriodRange) {
  return {
    status: OrderStatus.OPEN,
    openedAt: { gte: start, lt: end },
  } satisfies Prisma.OrderWhereInput;
}

export function allOrdersIn(range: PeriodRange): Prisma.OrderWhereInput {
  return { OR: [openOrdersIn(range), closedOrdersIn(range), cancelledOrdersIn(range)] };
}
