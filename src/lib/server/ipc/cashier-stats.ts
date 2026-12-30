import type { AuditLog, OrderType, PrismaClient } from "@prisma/client";
import {
  CASHIER_EVENT_KINDS,
  type CashierDetail,
  type CashierEvent,
  type CashierEventKind,
  type CashierRow,
} from "../../dashboard-stats";
import { restaurantTmt, salesByType, sumSales } from "../../pos/restaurant-sales";
import type { PeriodRange, PeriodRanges } from "../../stats-period";
import { CANCEL_ACTION } from "./cancel-order";
import { REDUCED_ACTION } from "./printed-reductions";
import { REPRINT_ACTION } from "./receipt-prints";
import { closedOrdersIn } from "./order-period";
import { rangeInfo } from "./sales-stats";

const REMOVED_ACTION = "orders.remove_line";
const QTY_ACTION = "orders.update_line_qty";
const EMPTIED_ACTION = "orders.discard_empty";
const SET_DISCOUNT_ACTION = "orders.set_discount";
const REMOVE_DISCOUNT_ACTION = "orders.remove_discount";
const WAIVED_ACTION = "orders.service_fee_waived";
const RESTORED_ACTION = "orders.service_fee_restored";
const LOGIN_ACTION = "auth.login";

type EventPayload = {
  orderId?: string;
  productName?: string;
  /** Quantity set by update_line_qty; quantity taken off by remove_line. */
  qty?: number;
  oldQty?: number;
  fromQty?: number;
  toQty?: number;
  kitchenQty?: number;
  receiptQty?: number;
  receiptNo?: number | null;
  reason?: string;
  totalTmt?: number;
};

function createdIn(range: PeriodRange) {
  return { gte: range.start, lt: range.end };
}

type LogEntry = { log: AuditLog; payload: EventPayload };

/**
 * Reads the payloads, oldest first. A reduction after printing is logged right after
 * the plain one it belongs to; only the more telling of the two is kept.
 */
function readEntries(logs: AuditLog[]): LogEntry[] {
  const entries = logs.map((log) => ({
    log,
    payload: JSON.parse(log.payload ?? "{}") as EventPayload,
  }));
  return entries.filter(({ log, payload }, i) => {
    if (log.action !== REMOVED_ACTION && log.action !== QTY_ACTION) return true;
    const next = entries.slice(i + 1).find((e) => e.log.userId === log.userId);
    return !(next?.log.action === REDUCED_ACTION && next.payload.orderId === payload.orderId);
  });
}

/** Every user, with sales of the orders they closed and what they changed or printed again. */
export async function cashierList(prisma: PrismaClient, ranges: PeriodRanges): Promise<CashierRow[]> {
  const [users, sales, logs] = await Promise.all([
    prisma.user.findMany({ select: { id: true, displayName: true, active: true } }),
    prisma.order.groupBy({
      by: ["closedByUserId"],
      where: closedOrdersIn(ranges.current),
      _count: { _all: true },
      _sum: { totalTmt: true, deliveryFeeTmt: true },
    }),
    prisma.auditLog.findMany({
      where: {
        action: { in: [REDUCED_ACTION, REMOVED_ACTION, CANCEL_ACTION, REPRINT_ACTION] },
        createdAt: createdIn(ranges.current),
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const entries = readEntries(logs);
  const actionCount = (userId: string, action: string) =>
    entries.filter((e) => e.log.userId === userId && e.log.action === action).length;

  return users
    .map((u) => {
      const own = sales.find((s) => s.closedByUserId === u.id);
      return {
        userId: u.id,
        displayName: u.displayName,
        active: u.active,
        count: own?._count._all ?? 0,
        revenueTmt: restaurantTmt({
          totalTmt: own?._sum.totalTmt ?? 0,
          deliveryFeeTmt: own?._sum.deliveryFeeTmt ?? 0,
        }),
        reducedAfterPrint: actionCount(u.id, REDUCED_ACTION),
        lineRemoved: actionCount(u.id, REMOVED_ACTION),
        cancelled: actionCount(u.id, CANCEL_ACTION),
        reprint: actionCount(u.id, REPRINT_ACTION),
      };
    })
    .filter((r) => r.active || r.count + r.reducedAfterPrint + r.lineRemoved + r.cancelled + r.reprint > 0)
    .sort((a, b) => b.revenueTmt - a.revenueTmt || a.displayName.localeCompare(b.displayName));
}

/** The last matching action on each order: a discount set and then removed again is not one. */
function lastPerOrder(logs: LogEntry[], actions: string[]) {
  const last = new Map<string, LogEntry>();
  for (const entry of logs) {
    if (actions.includes(entry.log.action) && entry.payload.orderId) {
      last.set(entry.payload.orderId, entry);
    }
  }
  return [...last.values()];
}

export async function cashierDetail(
  prisma: PrismaClient,
  userId: string,
  ranges: PeriodRanges,
): Promise<CashierDetail | null> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return null;

  const ownOrders = (range: PeriodRange) =>
    prisma.order.findMany({
      where: { ...closedOrdersIn(range), closedByUserId: userId },
      select: { type: true, totalTmt: true, deliveryFeeTmt: true },
    });
  const [orders, previousOrders, logs] = await Promise.all([
    ownOrders(ranges.current),
    ownOrders(ranges.previous),
    prisma.auditLog.findMany({
      where: {
        userId,
        createdAt: createdIn(ranges.current),
        action: {
          in: [
            REDUCED_ACTION,
            REMOVED_ACTION,
            QTY_ACTION,
            EMPTIED_ACTION,
            CANCEL_ACTION,
            REPRINT_ACTION,
            SET_DISCOUNT_ACTION,
            REMOVE_DISCOUNT_ACTION,
            WAIVED_ACTION,
            RESTORED_ACTION,
            LOGIN_ACTION,
          ],
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const entries = readEntries(logs);

  const orderIds = [...new Set(entries.flatMap((e) => e.payload.orderId ?? []))];
  const touched = await prisma.order.findMany({
    where: { id: { in: orderIds } },
    select: {
      id: true,
      type: true,
      table: { select: { label: true } },
      discountTmt: true,
      serviceFeeTmt: true,
      serviceFeeWaived: true,
    },
  });
  const orderById = new Map(touched.map((o) => [o.id, o]));

  const events: CashierEvent[] = [];
  const add = (
    kind: CashierEventKind,
    { log, payload }: LogEntry,
    details: Partial<CashierEvent> = {},
  ) => {
    const order = orderById.get(payload.orderId ?? "");
    events.push({
      id: log.id,
      kind,
      at: log.createdAt.toISOString(),
      place: order
        ? { orderType: order.type as OrderType, tableLabel: order.table?.label ?? null }
        : undefined,
      ...details,
    });
  };

  for (const entry of entries) {
    const p = entry.payload;
    switch (entry.log.action) {
      case REDUCED_ACTION:
        add("reducedAfterPrint", entry, {
          productName: p.productName,
          fromQty: p.fromQty,
          toQty: p.toQty,
          kitchenQty: p.kitchenQty,
          receiptQty: p.receiptQty,
        });
        break;
      case REMOVED_ACTION:
        add("lineRemoved", entry, { productName: p.productName, fromQty: p.qty, toQty: 0 });
        break;
      case QTY_ACTION:
        if (p.oldQty !== undefined && p.qty !== undefined && p.qty < p.oldQty) {
          add("qtyReduced", entry, {
            productName: p.productName,
            fromQty: p.oldQty,
            toQty: p.qty,
          });
        }
        break;
      case EMPTIED_ACTION:
        add("orderEmptied", entry);
        break;
      case CANCEL_ACTION:
        add("cancelled", entry, {
          receiptNo: p.receiptNo ?? undefined,
          reason: p.reason,
          amountTmt: p.totalTmt,
        });
        break;
      case REPRINT_ACTION:
        add("reprint", entry, { receiptNo: p.receiptNo ?? undefined, reason: p.reason, amountTmt: p.totalTmt });
        break;
      case LOGIN_ACTION:
        add("login", entry);
        break;
    }
  }
  for (const entry of lastPerOrder(entries, [SET_DISCOUNT_ACTION, REMOVE_DISCOUNT_ACTION])) {
    const order = orderById.get(entry.payload.orderId!);
    if (entry.log.action === SET_DISCOUNT_ACTION && order && order.discountTmt > 0) {
      add("discount", entry, { amountTmt: order.discountTmt });
    }
  }
  for (const entry of lastPerOrder(entries, [WAIVED_ACTION, RESTORED_ACTION])) {
    const order = orderById.get(entry.payload.orderId!);
    if (entry.log.action === WAIVED_ACTION && order?.serviceFeeWaived) {
      add("serviceWaived", entry, { amountTmt: order.serviceFeeTmt });
    }
  }
  events.sort((a, b) => b.at.localeCompare(a.at));

  return {
    range: rangeInfo(ranges),
    displayName: user.displayName,
    sales: sumSales(orders),
    previousSales: sumSales(previousOrders),
    byType: salesByType(orders),
    counts: Object.fromEntries(
      CASHIER_EVENT_KINDS.map((kind) => [kind, events.filter((e) => e.kind === kind).length]),
    ) as Record<CashierEventKind, number>,
    events,
  };
}
