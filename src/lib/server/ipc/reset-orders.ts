import path from "path";
import type { PrismaClient } from "@prisma/client";
import { StockMovementReason } from "@prisma/client";
import bcrypt from "bcryptjs";
import { RECOMPUTE_STOCK } from "../sync/statements";
import { audit } from "./audit";
import { isActiveAdmin } from "./is-active-admin";

/** Must not start with "orders.": those entries are deleted by the reset. */
const RESET_ACTION = "reset.orders";

const RESET_TX = { maxWait: 15_000, timeout: 120_000 };

export type ResetOrdersResult =
  | { ok: true; orders: number; backupFile: string }
  | { ok: false; code: "forbidden" | "wrong_password" };

/** Copies the whole database next to itself and returns the file name. */
async function backUpDatabase(prisma: PrismaClient): Promise<string> {
  const databases = await prisma.$queryRawUnsafe<{ name: string; file: string }[]>(
    "PRAGMA database_list",
  );
  const file = databases.find((d) => d.name === "main")?.file;
  if (!file) throw new Error("Database file not found");
  const { dir, name } = path.parse(file);
  const time = new Date().toISOString().replace(/[:.]/g, "-");
  const backupFile = `${name}-before-reset-${time}.db`;
  await prisma.$executeRawUnsafe("VACUUM INTO ?", path.join(dir, backupFile));
  return backupFile;
}

/**
 * Deletes every order, open ones too, with all that came from orders: receipts
 * (numbers start at 1 again), alerts, bonuses, log entries and stock deductions.
 * Menu, users, tables, waiters, settings, stock items and purchases stay.
 */
export async function resetOrders(
  prisma: PrismaClient,
  input: { actorUserId: string; password: string },
): Promise<ResetOrdersResult> {
  if (!(await isActiveAdmin(prisma, input.actorUserId))) return { ok: false, code: "forbidden" };
  const admin = await prisma.user.findUniqueOrThrow({ where: { id: input.actorUserId } });
  if (!(await bcrypt.compare(input.password, admin.passwordHash))) {
    return { ok: false, code: "wrong_password" };
  }

  const backupFile = await backUpDatabase(prisma);
  const orders = await prisma.$transaction(async (tx) => {
    await tx.stockMovement.deleteMany({ where: { reason: StockMovementReason.SALE } });
    await tx.orderLine.deleteMany();
    const { count } = await tx.order.deleteMany();
    await tx.receipt.deleteMany();
    await tx.$executeRawUnsafe(`DELETE FROM sqlite_sequence WHERE name = 'Receipt'`);
    await tx.auditLog.deleteMany({ where: { action: { startsWith: "orders." } } });
    await tx.$executeRawUnsafe(RECOMPUTE_STOCK.sql);
    return count;
  }, RESET_TX);

  await audit(prisma, {
    userId: admin.id,
    action: RESET_ACTION,
    entity: "Order",
    payload: { orders, backupFile },
  });
  return { ok: true, orders, backupFile };
}
