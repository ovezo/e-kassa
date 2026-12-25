import type { Prisma, PrismaClient } from "@prisma/client";
import { OrderStatus, OrderType } from "@prisma/client";
import { BUSINESS_DAY_START_HOUR, getBusinessDayRange } from "../../business-day";
import type {
  CashierSales,
  ChartPoint,
  DashboardStats,
  SalesMetric,
  StatsRange,
} from "../../dashboard-stats";
import { buildProductSales } from "../../product-sales";
import { addDays, daysBetween, type PeriodRange, type PeriodRanges } from "../../stats-period";
import { REPRINT_ACTION } from "./receipt-prints";

const BUSY_HOURS_DAYS = 28;

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sumSales(orders: { totalTmt: number }[]): SalesMetric {
  return {
    count: orders.length,
    revenueTmt: round2(orders.reduce((sum, o) => sum + o.totalTmt, 0)),
  };
}

export function salesByType(
  orders: { type: OrderType; totalTmt: number }[],
): Record<OrderType, SalesMetric> {
  const of = (type: OrderType) => sumSales(orders.filter((o) => o.type === type));
  return {
    TABLE: of(OrderType.TABLE),
    TAKEAWAY_PICKUP: of(OrderType.TAKEAWAY_PICKUP),
    TAKEAWAY_DELIVERY: of(OrderType.TAKEAWAY_DELIVERY),
  };
}

/** Sales belong to the time an order was opened, as in the day summary. */
export function closedOrdersIn(range: PeriodRange) {
  return {
    status: OrderStatus.CLOSED,
    openedAt: { gte: range.start, lt: range.end },
  } satisfies Prisma.OrderWhereInput;
}

export function rangeInfo(ranges: PeriodRanges): StatsRange {
  return {
    start: ranges.current.start.toISOString(),
    end: ranges.current.end.toISOString(),
    previousStart: ranges.previous.start.toISOString(),
    previousEnd: ranges.previous.end.toISOString(),
  };
}

/** 0 = first hour of the business day. */
function hourIndex(d: Date): number {
  return (d.getHours() - BUSINESS_DAY_START_HOUR + 24) % 24;
}

function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function groupBy<T>(items: T[], size: number, indexOf: (item: T) => number): T[][] {
  const groups = Array.from({ length: size }, () => [] as T[]);
  for (const item of items) groups[indexOf(item)]?.push(item);
  return groups;
}

export async function dashboardStats(
  prisma: PrismaClient,
  ranges: PeriodRanges,
  now: Date,
): Promise<DashboardStats> {
  const { current, previous, previousFullEnd, days } = ranges;
  const today = getBusinessDayRange(now).start;
  const select = {
    type: true,
    openedAt: true,
    totalTmt: true,
    serviceFeeTmt: true,
    serviceFeeWaived: true,
    deliveryFeeTmt: true,
    discountTmt: true,
    subtotalTmt: true,
    openedBy: { select: { id: true, displayName: true } },
    lines: { select: { productId: true, productName: true, qty: true, lineTotalTmt: true } },
  } satisfies Prisma.OrderSelect;

  const [orders, previousAll, openOrders, reprintCount, busyOrders] = await Promise.all([
    prisma.order.findMany({ where: closedOrdersIn(current), select, orderBy: { openedAt: "asc" } }),
    prisma.order.findMany({
      where: closedOrdersIn({ start: previous.start, end: previousFullEnd }),
      select: {
        openedAt: true,
        totalTmt: true,
        lines: { select: { productId: true, productName: true, qty: true, lineTotalTmt: true } },
      },
    }),
    prisma.order.findMany({ where: { status: OrderStatus.OPEN }, select: { totalTmt: true } }),
    prisma.auditLog.count({
      where: { action: REPRINT_ACTION, createdAt: { gte: current.start, lt: current.end } },
    }),
    prisma.order.findMany({
      where: closedOrdersIn({ start: addDays(today, -BUSY_HOURS_DAYS), end: today }),
      select: { openedAt: true },
    }),
  ]);
  const previousOrders = previousAll.filter((o) => o.openedAt < previous.end);

  const chart = (keys: string[], index: (openedAt: Date, periodStart: Date) => number): ChartPoint[] => {
    const now = groupBy(orders, keys.length, (o) => index(o.openedAt, current.start));
    const before = groupBy(previousAll, keys.length, (o) => index(o.openedAt, previous.start));
    return keys.map((key, i) => ({
      key,
      current: sumSales(now[i]!),
      previous: sumSales(before[i]!),
    }));
  };
  const hourKeys = Array.from({ length: 24 }, (_, i) => String((i + BUSINESS_DAY_START_HOUR) % 24));
  const periodDays = Math.max(days, daysBetween(previous.start, previousFullEnd));
  const dayKeys = Array.from({ length: periodDays }, (_, i) => dayKey(addDays(current.start, i)));

  const cashiers = new Map<string, CashierSales>();
  for (const o of orders) {
    const c = cashiers.get(o.openedBy.id) ?? {
      userId: o.openedBy.id,
      displayName: o.openedBy.displayName,
      count: 0,
      revenueTmt: 0,
    };
    c.count += 1;
    c.revenueTmt = round2(c.revenueTmt + o.totalTmt);
    cashiers.set(c.userId, c);
  }

  const busyHours = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const { openedAt } of busyOrders) {
    const weekday = (getBusinessDayRange(openedAt).start.getDay() + 6) % 7;
    busyHours[weekday]![hourIndex(openedAt)]! += 1;
  }

  const total = (value: (o: (typeof orders)[number]) => number) =>
    round2(orders.reduce((sum, o) => sum + value(o), 0));

  return {
    range: rangeInfo(ranges),
    current: sumSales(orders),
    previous: sumSales(previousOrders),
    open: sumSales(openOrders),
    byType: salesByType(orders),
    parts: {
      productsTmt: total((o) => o.subtotalTmt),
      serviceTmt: total((o) => (o.serviceFeeWaived ? 0 : o.serviceFeeTmt)),
      deliveryTmt: total((o) => o.deliveryFeeTmt),
      discountTmt: total((o) => o.discountTmt),
    },
    byHour: chart(hourKeys, (openedAt) => hourIndex(openedAt)),
    byDay:
      periodDays > 1
        ? chart(dayKeys, (openedAt, start) => daysBetween(start, getBusinessDayRange(openedAt).start))
        : [],
    products: buildProductSales(
      orders.flatMap((o) => o.lines),
      previousOrders.flatMap((o) => o.lines),
    ),
    cashiers: [...cashiers.values()].sort((a, b) => b.revenueTmt - a.revenueTmt),
    reprintCount,
    busyHours,
  };
}
