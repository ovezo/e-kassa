import type { OrderType, PrismaClient } from "@prisma/client";
import type { PrintedReductionItem, PrintedReductionRow } from "../../pos/printed-reduction";
import { audit } from "./audit";
import { CANCEL_ACTION, type CancelPayload } from "./cancel-order";
import { PRINT_ACTION, REPRINT_ACTION, printedLines, type PrintedLine } from "./receipt-prints";

const KITCHEN_ACTION = "orders.kitchen_print";
export const REDUCED_ACTION = "orders.reduced_after_print";
const REVIEWED_ACTION = "orders.reduction_reviewed";
const LIST_DAYS = 90;

type ReducedPayload = {
  orderId: string;
  orderType: OrderType;
  tableLabel: string | null;
  productId: string | null;
  productName: string;
  unitPriceTmt: number;
  fromQty: number;
  toQty: number;
  kitchenQty: number;
  receiptQty: number;
};

function productKey(line: { productId: string | null; productName: string }): string {
  return line.productId ?? line.productName;
}

export async function recordKitchenPrint(
  prisma: PrismaClient,
  input: { orderId: string; actorUserId: string; lineIds: string[] },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await prisma.user.findUnique({ where: { id: input.actorUserId } });
  if (!user?.active) return { ok: false, error: "Invalid user" };
  await audit(prisma, {
    userId: input.actorUserId,
    action: KITCHEN_ACTION,
    entity: "Order",
    payload: {
      orderId: input.orderId,
      lines: await printedLines(prisma, input.orderId, input.lineIds),
    },
  });
  return { ok: true };
}

/** Call after a line was reduced or removed (toQty 0); tells admins if paper shows more. */
export async function noteReductionAfterPrint(
  prisma: PrismaClient,
  input: {
    orderId: string;
    line: { productId: string | null; productName: string; unitPriceTmt: number };
    fromQty: number;
    toQty: number;
    actorUserId?: string;
  },
): Promise<void> {
  if (input.toQty >= input.fromQty) return;
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { table: { select: { label: true } } },
  });
  if (!order) return;

  const prints = await prisma.auditLog.findMany({
    where: {
      action: { in: [KITCHEN_ACTION, PRINT_ACTION, REPRINT_ACTION] },
      createdAt: { gte: order.openedAt },
      payload: { contains: input.orderId },
    },
    select: { action: true, payload: true },
  });
  const key = productKey(input.line);
  let kitchenQty = 0;
  let receiptQty = 0;
  for (const print of prints) {
    const { lines = [] } = JSON.parse(print.payload ?? "{}") as { lines?: PrintedLine[] };
    const qty = lines.filter((l) => productKey(l) === key).reduce((sum, l) => sum + l.qty, 0);
    if (print.action === KITCHEN_ACTION) kitchenQty = Math.max(kitchenQty, qty);
    else receiptQty = Math.max(receiptQty, qty);
  }
  if (Math.max(kitchenQty, receiptQty) <= input.toQty) return;

  const payload: ReducedPayload = {
    orderId: input.orderId,
    orderType: order.type,
    tableLabel: order.table?.label ?? null,
    productId: input.line.productId,
    productName: input.line.productName,
    unitPriceTmt: input.line.unitPriceTmt,
    fromQty: input.fromQty,
    toQty: input.toQty,
    kitchenQty,
    receiptQty,
  };
  await audit(prisma, {
    userId: input.actorUserId,
    action: REDUCED_ACTION,
    entity: "Order",
    payload,
  });
}

/** Reduced and cancelled orders no admin has checked yet. Items that were added back are left out. */
export async function listPrintedReductions(prisma: PrismaClient): Promise<PrintedReductionRow[]> {
  const rows = await prisma.auditLog.findMany({
    where: {
      action: { in: [REDUCED_ACTION, CANCEL_ACTION, REVIEWED_ACTION] },
      createdAt: { gte: new Date(Date.now() - LIST_DAYS * 24 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { displayName: true } } },
  });

  const eventsByOrder = new Map<string, { row: (typeof rows)[number]; payload: ReducedPayload }[]>();
  const cancelByOrder = new Map<string, { row: (typeof rows)[number]; payload: CancelPayload }>();
  const reviewedAt = new Map<string, number>();
  for (const row of rows) {
    if (row.action === CANCEL_ACTION) {
      const payload = JSON.parse(row.payload ?? "{}") as CancelPayload;
      if (payload.receiptNo !== null) cancelByOrder.set(payload.orderId, { row, payload });
      continue;
    }
    const payload = JSON.parse(row.payload ?? "{}") as ReducedPayload;
    if (row.action === REVIEWED_ACTION) {
      reviewedAt.set(payload.orderId, row.createdAt.getTime());
      continue;
    }
    const events = eventsByOrder.get(payload.orderId) ?? [];
    events.push({ row, payload });
    eventsByOrder.set(payload.orderId, events);
  }
  for (const [orderId, events] of eventsByOrder) {
    const last = events[events.length - 1]!.row.createdAt.getTime();
    if ((reviewedAt.get(orderId) ?? -1) >= last) eventsByOrder.delete(orderId);
  }
  for (const [orderId, { row }] of cancelByOrder) {
    if ((reviewedAt.get(orderId) ?? -1) >= row.createdAt.getTime()) cancelByOrder.delete(orderId);
  }

  const orders = await prisma.order.findMany({
    where: { id: { in: [...eventsByOrder.keys()] } },
    select: {
      id: true,
      status: true,
      lines: { select: { productId: true, productName: true, qty: true } },
    },
  });
  const orderById = new Map(orders.map((o) => [o.id, o]));

  const result: PrintedReductionRow[] = [];
  for (const orderId of new Set([...eventsByOrder.keys(), ...cancelByOrder.keys()])) {
    const events = eventsByOrder.get(orderId) ?? [];
    const cancel = cancelByOrder.get(orderId);
    const order = orderById.get(orderId);
    const items = new Map<string, PrintedReductionItem>();
    for (const { payload: p } of events) {
      const key = productKey(p);
      const seen = items.get(key);
      const kitchenQty = Math.max(seen?.kitchenQty ?? 0, p.kitchenQty);
      const receiptQty = Math.max(seen?.receiptQty ?? 0, p.receiptQty);
      const currentQty = (order?.lines ?? [])
        .filter((l) => productKey(l) === key)
        .reduce((sum, l) => sum + l.qty, 0);
      const missing = Math.max(kitchenQty, receiptQty) - currentQty;
      items.set(key, {
        productName: p.productName,
        kitchenQty,
        receiptQty,
        currentQty,
        missingTmt: Math.round(missing * p.unitPriceTmt * 100) / 100,
      });
    }
    const missingItems = [...items].filter(
      ([, i]) => Math.max(i.kitchenQty, i.receiptQty) > i.currentQty,
    );
    if (missingItems.length === 0 && !cancel) continue;
    const first = cancel?.payload ?? events[0]!.payload;
    const missingKeys = new Set(missingItems.map(([key]) => key));
    result.push({
      orderId,
      orderType: first.orderType,
      tableLabel: first.tableLabel,
      orderStatus: cancel ? "CANCELLED" : (order?.status ?? null),
      items: missingItems.map(([, item]) => item),
      cancel: cancel
        ? {
            at: cancel.row.createdAt.toISOString(),
            userName: cancel.row.user?.displayName ?? "—",
            reason: cancel.payload.reason,
            receiptNo: cancel.payload.receiptNo!,
            totalTmt: cancel.payload.totalTmt,
          }
        : null,
      changes: events
        .filter((e) => missingKeys.has(productKey(e.payload)))
        .map(({ row, payload: p }) => ({
          id: row.id,
          at: row.createdAt.toISOString(),
          userName: row.user?.displayName ?? "—",
          productName: p.productName,
          fromQty: p.fromQty,
          toQty: p.toQty,
        })),
    });
  }
  return result.reverse();
}

export async function reviewPrintedReduction(
  prisma: PrismaClient,
  input: { orderId: string; actorUserId: string },
): Promise<void> {
  await audit(prisma, {
    userId: input.actorUserId,
    action: REVIEWED_ACTION,
    entity: "Order",
    payload: { orderId: input.orderId },
  });
}
