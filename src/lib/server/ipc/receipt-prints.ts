import type { PrismaClient } from "@prisma/client";
import type { PrintedReceiptRow, ReceiptReprintRow } from "../../pos/receipt-reprint";
import { audit } from "./audit";

export const PRINT_ACTION = "orders.receipt_print";
export const REPRINT_ACTION = "orders.receipt_reprint";
const RECEIPTS_PAGE_SIZE = 50;

type ReprintPayload = {
  orderId?: string;
  printNo?: number;
  reason?: string;
  orderType?: ReceiptReprintRow["orderType"];
  tableLabel?: string | null;
  totalTmt?: number;
};

export type PrintedLine = { productId: string | null; productName: string; qty: number };

/** What a print of these lines shows, read from the order rather than sent by the caller. */
export async function printedLines(
  prisma: PrismaClient,
  orderId: string,
  lineIds: string[],
): Promise<PrintedLine[]> {
  return prisma.orderLine.findMany({
    where: { orderId, id: { in: lineIds } },
    select: { productId: true, productName: true, qty: true },
  });
}

/** Gives the order its receipt number (kept on reprints) before it goes on paper. */
export async function prepareReceiptPrint(
  prisma: PrismaClient,
  orderId: string,
): Promise<{ ok: true; receiptNo: number; printCount: number } | { ok: false; error: string }> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { table: { select: { label: true } } },
  });
  if (!order) return { ok: false, error: "Order not found" };

  const receipt = await prisma.receipt.upsert({
    where: { orderId },
    create: { orderId, orderType: order.type, tableLabel: order.table?.label ?? null },
    update: {},
  });
  return { ok: true, receiptNo: receipt.no, printCount: receipt.printCount };
}

/** Records one customer receipt print. Every print after the first needs a reason. */
export async function recordReceiptPrint(
  prisma: PrismaClient,
  input: {
    orderId: string;
    actorUserId: string;
    method: "direct" | "system";
    totalTmt: number;
    lineIds: string[];
    reason?: string;
  },
): Promise<{ ok: true; printNo: number } | { ok: false; error: string }> {
  const user = await prisma.user.findUnique({ where: { id: input.actorUserId } });
  if (!user?.active) return { ok: false, error: "Invalid user" };

  const receipt = await prisma.receipt.findUnique({ where: { orderId: input.orderId } });
  if (!receipt) return { ok: false, error: "Receipt not found" };

  const isReprint = receipt.printCount > 0;
  const reason = input.reason?.trim();
  if (isReprint && !reason) return { ok: false, error: "Reprint reason is required" };

  const updated = await prisma.receipt.update({
    where: { no: receipt.no },
    data: {
      printCount: { increment: 1 },
      totalTmt: input.totalTmt,
      lastPrintedAt: new Date(),
    },
  });
  await audit(prisma, {
    userId: input.actorUserId,
    action: isReprint ? REPRINT_ACTION : PRINT_ACTION,
    entity: "Order",
    payload: {
      orderId: input.orderId,
      receiptNo: receipt.no,
      printNo: updated.printCount,
      reason: isReprint ? reason : undefined,
      method: input.method,
      orderType: receipt.orderType,
      tableLabel: receipt.tableLabel,
      totalTmt: input.totalTmt,
      lines: await printedLines(prisma, input.orderId, input.lineIds),
    },
  });
  return { ok: true, printNo: updated.printCount };
}

/** Reprints made in [start, end), by print time rather than order time. */
export async function listReceiptReprints(
  prisma: PrismaClient,
  start: Date,
  end: Date,
): Promise<ReceiptReprintRow[]> {
  const rows = await prisma.auditLog.findMany({
    where: { action: REPRINT_ACTION, createdAt: { gte: start, lt: end } },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { displayName: true } } },
  });
  const parsed = rows.map((row) => ({
    row,
    payload: JSON.parse(row.payload ?? "{}") as ReprintPayload,
  }));
  const receipts = await prisma.receipt.findMany({
    where: { orderId: { in: parsed.map((r) => r.payload.orderId ?? "") } },
    select: { no: true, orderId: true },
  });
  const numbers = new Map(receipts.map((r) => [r.orderId, r.no]));

  return parsed.map(({ row, payload: p }) => ({
    id: row.id,
    receiptNo: numbers.get(p.orderId ?? "") ?? null,
    printedAt: row.createdAt.toISOString(),
    userName: row.user?.displayName ?? "—",
    reason: p.reason ?? "",
    printNo: p.printNo ?? 2,
    orderType: p.orderType ?? "TABLE",
    tableLabel: p.tableLabel ?? null,
    totalTmt: p.totalTmt ?? 0,
  }));
}

/** Printed receipts, newest number first; or only the one with number `no`. */
export async function listPrintedReceipts(
  prisma: PrismaClient,
  filter: { no?: number; beforeNo?: number },
): Promise<{ receipts: PrintedReceiptRow[]; hasMore: boolean }> {
  const rows = await prisma.receipt.findMany({
    where: {
      printCount: { gt: 0 },
      no: filter.no ?? (filter.beforeNo ? { lt: filter.beforeNo } : undefined),
    },
    orderBy: { no: "desc" },
    take: RECEIPTS_PAGE_SIZE + 1,
  });
  const page = rows.slice(0, RECEIPTS_PAGE_SIZE);
  const orders = await prisma.order.findMany({
    where: { id: { in: page.map((r) => r.orderId) } },
    select: { id: true },
  });
  const existing = new Set(orders.map((o) => o.id));

  return {
    receipts: page.map((r) => ({
      no: r.no,
      orderId: r.orderId,
      orderType: r.orderType,
      tableLabel: r.tableLabel,
      totalTmt: r.totalTmt,
      printCount: r.printCount,
      lastPrintedAt: (r.lastPrintedAt ?? r.createdAt).toISOString(),
      orderDeleted: !existing.has(r.orderId),
    })),
    hasMore: rows.length > RECEIPTS_PAGE_SIZE,
  };
}
