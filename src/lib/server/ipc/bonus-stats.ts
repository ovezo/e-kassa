import type { Prisma, PrismaClient } from "@prisma/client";
import { OrderType } from "@prisma/client";
import type { BonusKind, BonusOrders, BonusReport, BonusRow } from "../../pos/bonus";
import { restaurantTmt } from "../../pos/restaurant-sales";
import type { PeriodRange } from "../../stats-period";
import { closedOrdersIn } from "./order-period";

type EarningOrder = { totalTmt: number; deliveryFeeTmt: number; bonusTmt: number };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sumBonus(orders: EarningOrder[]) {
  return {
    count: orders.length,
    salesTmt: round2(orders.reduce((sum, o) => sum + restaurantTmt(o), 0)),
    bonusTmt: round2(orders.reduce((sum, o) => sum + o.bonusTmt, 0)),
  };
}

/** Orders closed before bonuses existed have percent 0, as have those closed while it was set to 0. */
function earningOrders(kind: BonusKind, range: PeriodRange) {
  return {
    ...closedOrdersIn(range),
    type: kind === "waiter" ? OrderType.TABLE : OrderType.TAKEAWAY_DELIVERY,
    bonusPercent: { gt: 0 },
  } satisfies Prisma.OrderWhereInput;
}

const amounts = { totalTmt: true, deliveryFeeTmt: true, bonusTmt: true } as const;

/** Bonuses of a period: every active person, and inactive ones who earned something. */
export async function bonusReport(prisma: PrismaClient, range: PeriodRange): Promise<BonusReport> {
  const [waiters, users, tableOrders, deliveries, tablesWithoutWaiter] = await Promise.all([
    prisma.waiter.findMany(),
    prisma.user.findMany({ select: { id: true, displayName: true, active: true } }),
    prisma.order.findMany({
      where: earningOrders("waiter", range),
      select: { waiterId: true, ...amounts },
    }),
    prisma.order.findMany({
      where: earningOrders("cashier", range),
      select: { closedByUserId: true, closedByName: true, ...amounts },
    }),
    prisma.order.count({
      where: { ...closedOrdersIn(range), type: OrderType.TABLE, waiterId: null },
    }),
  ]);

  const rank = (rows: BonusRow[]) =>
    rows
      .filter((r) => r.active || r.count > 0)
      .sort((a, b) => b.bonusTmt - a.bonusTmt || a.name.localeCompare(b.name));

  // Only the closing name is left of a user who was deleted.
  const known = new Set(users.map((u) => u.id));
  const deleted = new Map(
    deliveries.flatMap((o) =>
      o.closedByUserId && !known.has(o.closedByUserId)
        ? [[o.closedByUserId, o.closedByName ?? "—"] as const]
        : [],
    ),
  );
  const people = [
    ...users.map((u) => ({ id: u.id, name: u.displayName, active: u.active })),
    ...[...deleted].map(([id, name]) => ({ id, name, active: false })),
  ];

  return {
    waiters: rank(
      waiters.map((w) => ({
        id: w.id,
        name: w.name,
        active: w.active,
        ...sumBonus(tableOrders.filter((o) => o.waiterId === w.id)),
      })),
    ),
    cashiers: rank(
      people.map((p) => ({ ...p, ...sumBonus(deliveries.filter((o) => o.closedByUserId === p.id)) })),
    ),
    tablesWithoutWaiter,
  };
}

/** The orders behind one person's bonus, newest first. */
export async function bonusOrders(
  prisma: PrismaClient,
  kind: BonusKind,
  id: string,
  range: PeriodRange,
): Promise<BonusOrders | null> {
  const orders = await prisma.order.findMany({
    where: {
      ...earningOrders(kind, range),
      ...(kind === "waiter" ? { waiterId: id } : { closedByUserId: id }),
    },
    include: { table: { select: { label: true } } },
    orderBy: { closedAt: "desc" },
  });
  const name =
    kind === "waiter"
      ? (await prisma.waiter.findUnique({ where: { id } }))?.name
      : ((await prisma.user.findUnique({ where: { id } }))?.displayName ?? orders[0]?.closedByName);
  if (!name) return null;

  const receipts = await prisma.receipt.findMany({
    where: { orderId: { in: orders.map((o) => o.id) }, printCount: { gt: 0 } },
    select: { no: true, orderId: true },
  });
  const numbers = new Map(receipts.map((r) => [r.orderId, r.no]));
  return {
    name,
    total: sumBonus(orders),
    orders: orders.map((o) => ({
      id: o.id,
      closedAt: (o.closedAt ?? o.openedAt).toISOString(),
      tableLabel: o.table?.label ?? null,
      receiptNo: numbers.get(o.id) ?? null,
      salesTmt: restaurantTmt(o),
      percent: o.bonusPercent,
      bonusTmt: o.bonusTmt,
    })),
  };
}
