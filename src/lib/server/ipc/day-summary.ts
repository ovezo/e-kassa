import type { PrismaClient } from "@prisma/client";
import type { DaySummaryData } from "../../pos/day-summary";
import { courierFees, salesByType, sumSales } from "../../pos/restaurant-sales";
import { DEFAULT_VENUE_NAME } from "../../pos/venue";
import type { PeriodRange } from "../../stats-period";
import { closedOrdersIn } from "./order-period";
import { listReceiptReprints } from "./receipt-prints";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function countAndSum(amounts: number[]): { count: number; totalTmt: number } | null {
  if (amounts.length === 0) return null;
  return { count: amounts.length, totalTmt: round2(amounts.reduce((sum, a) => sum + a, 0)) };
}

/** The whole restaurant's closed orders of a period. */
export async function daySummary(prisma: PrismaClient, range: PeriodRange): Promise<DaySummaryData> {
  const orders = await prisma.order.findMany({
    where: closedOrdersIn(range),
    include: { lines: true },
  });

  const productMap = new Map<string, { qty: number; totalTmt: number }>();
  for (const line of orders.flatMap((o) => o.lines)) {
    const prev = productMap.get(line.productName) ?? { qty: 0, totalTmt: 0 };
    productMap.set(line.productName, {
      qty: prev.qty + line.qty,
      totalTmt: round2(prev.totalTmt + line.lineTotalTmt),
    });
  }
  const venueRow = await prisma.setting.findUnique({ where: { key: "venue_name" } });

  return {
    businessDayStart: range.start.toISOString(),
    businessDayEnd: range.end.toISOString(),
    venueName: venueRow?.value ?? DEFAULT_VENUE_NAME,
    orderCount: orders.length,
    products: [...productMap.entries()]
      .map(([productName, v]) => ({ productName, ...v }))
      .sort((a, b) => a.productName.localeCompare(b.productName)),
    byType: salesByType(orders),
    service: countAndSum(
      orders.filter((o) => o.serviceFeeTmt > 0 && !o.serviceFeeWaived).map((o) => o.serviceFeeTmt),
    ),
    delivery: courierFees(orders),
    discount: countAndSum(orders.filter((o) => o.discountTmt > 0).map((o) => o.discountTmt)),
    dayTotalTmt: sumSales(orders).revenueTmt,
    reprints: await listReceiptReprints(prisma, range.start, range.end),
  };
}
