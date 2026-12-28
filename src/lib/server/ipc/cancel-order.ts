import type { PrismaClient } from "@prisma/client";
import { OrderStatus } from "@prisma/client";
import { audit } from "./audit";
import { printedReceiptNo } from "./receipt-prints";

export const CANCEL_ACTION = "orders.cancel";

export type CancelPayload = {
  orderId: string;
  orderType: "TABLE" | "TAKEAWAY_PICKUP" | "TAKEAWAY_DELIVERY";
  tableLabel: string | null;
  reason: string;
  totalTmt: number;
  /** Null = the customer never got a receipt. */
  receiptNo: number | null;
};

/**
 * Cancels an open order for good. Its lines and their stock deductions stay:
 * the products count as made. To put stock back, items are removed instead.
 */
export async function cancelOrder(
  prisma: PrismaClient,
  input: { orderId: string; actorUserId: string; reason: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await prisma.user.findUnique({ where: { id: input.actorUserId } });
  if (!user?.active) return { ok: false, error: "Invalid user" };

  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { table: { select: { label: true } }, lines: { select: { id: true } } },
  });
  if (!order || order.status !== OrderStatus.OPEN) {
    return { ok: false, error: "Order not found or not open" };
  }
  if (order.lines.length === 0) return { ok: false, error: "Order has no items" };

  // The status is checked again in the write: the order may have been closed meanwhile.
  const { count } = await prisma.order.updateMany({
    where: { id: order.id, status: OrderStatus.OPEN },
    data: {
      status: OrderStatus.CANCELLED,
      cancelledAt: new Date(),
      cancelReason: input.reason,
      cancelledByUserId: user.id,
      cancelledByName: user.displayName,
    },
  });
  if (count === 0) return { ok: false, error: "Order not found or not open" };

  const payload: CancelPayload = {
    orderId: order.id,
    orderType: order.type,
    tableLabel: order.table?.label ?? null,
    reason: input.reason,
    totalTmt: order.totalTmt,
    receiptNo: await printedReceiptNo(prisma, order.id),
  };
  await audit(prisma, { userId: user.id, action: CANCEL_ACTION, entity: "Order", payload });
  return { ok: true };
}
