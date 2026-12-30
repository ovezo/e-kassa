import type { PrismaClient } from "@prisma/client";
import { OrderStatus } from "@prisma/client";
import { z } from "zod";
import { getBusinessDayRange } from "../../../business-day";
import { BONUS_KINDS } from "../../../pos/bonus";
import { restaurantTmt } from "../../../pos/restaurant-sales";
import { getPeriodRanges, STATS_PERIODS } from "../../../stats-period";
import { bonusOrders, bonusReport } from "../bonus-stats";
import { cashierDetail, cashierList } from "../cashier-stats";
import { isActiveAdmin } from "../is-active-admin";
import { closedOrdersIn } from "../order-period";
import { dashboardStats } from "../sales-stats";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Revenue and staff figures: only active admins may read them. */
const statsSchema = z
  .object({
    actorUserId: z.string(),
    period: z.enum(STATS_PERIODS),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
    /** A user; for bonusOrders of kind "waiter", a waiter. */
    userId: z.string().optional(),
    bonusKind: z.enum(BONUS_KINDS).optional(),
  })
  .refine((q) => q.period !== "custom" || (q.from && q.to && q.from <= q.to));

export async function handleStatsChannel(
  prisma: PrismaClient,
  channel: string,
  payload: unknown,
): Promise<unknown> {
  switch (channel) {
    case "stats.today": {
      const whereClosedToday = closedOrdersIn(getBusinessDayRange());
      const [closedOrdersToday, sumRow, openOrders] = await Promise.all([
        prisma.order.count({ where: whereClosedToday }),
        prisma.order.aggregate({
          where: whereClosedToday,
          _sum: { totalTmt: true, deliveryFeeTmt: true },
        }),
        prisma.order.count({ where: { status: OrderStatus.OPEN } }),
      ]);
      return {
        closedOrdersToday,
        revenueTmtToday: restaurantTmt({
          totalTmt: sumRow._sum.totalTmt ?? 0,
          deliveryFeeTmt: sumRow._sum.deliveryFeeTmt ?? 0,
        }),
        openOrders,
      };
    }
    case "stats.dashboard":
    case "stats.cashiers":
    case "stats.cashier":
    case "stats.bonuses":
    case "stats.bonusOrders": {
      const parsed = statsSchema.safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const { actorUserId, period, from, to, userId, bonusKind } = parsed.data;
      if (!(await isActiveAdmin(prisma, actorUserId))) {
        return { ok: false as const, error: "Forbidden" };
      }
      const now = new Date();
      const ranges = getPeriodRanges(period, now, from && to ? { from, to } : undefined);

      if (channel === "stats.dashboard") {
        return { ok: true as const, data: await dashboardStats(prisma, ranges, now) };
      }
      if (channel === "stats.cashiers") {
        return { ok: true as const, data: await cashierList(prisma, ranges) };
      }
      if (channel === "stats.bonuses") {
        return { ok: true as const, data: await bonusReport(prisma, ranges.current) };
      }
      if (channel === "stats.bonusOrders") {
        if (!userId || !bonusKind) return { ok: false as const, error: "Invalid input" };
        const data = await bonusOrders(prisma, bonusKind, userId, ranges.current);
        return data ? { ok: true as const, data } : { ok: false as const, error: "Person not found" };
      }
      const detail = userId ? await cashierDetail(prisma, userId, ranges) : null;
      return detail
        ? { ok: true as const, data: detail }
        : { ok: false as const, error: "User not found" };
    }
    default:
      throw new Error(`Unknown stats channel: ${channel}`);
  }
}
