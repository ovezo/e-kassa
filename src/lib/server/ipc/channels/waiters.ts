import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { audit } from "../audit";
import { isActiveAdmin } from "../is-active-admin";

const nameSchema = z.string().trim().min(1).max(64);
const createSchema = z.object({ name: nameSchema, actorUserId: z.string() });
const updateSchema = z.object({
  id: z.string(),
  name: nameSchema.optional(),
  active: z.boolean().optional(),
  actorUserId: z.string(),
});
const deleteSchema = z.object({ id: z.string(), actorUserId: z.string() });

/** The till reads the list; only admins change it. */
export async function handleWaiterChannel(
  prisma: PrismaClient,
  channel: string,
  payload: unknown,
): Promise<unknown> {
  switch (channel) {
    case "waiters.list":
      return prisma.waiter.findMany({
        orderBy: [{ active: "desc" }, { name: "asc" }],
        include: { _count: { select: { orders: true } } },
      });

    case "waiters.create": {
      const parsed = createSchema.safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const { name, actorUserId } = parsed.data;
      if (!(await isActiveAdmin(prisma, actorUserId))) return { ok: false as const, error: "Forbidden" };
      const waiter = await prisma.waiter.create({ data: { name } });
      await audit(prisma, {
        userId: actorUserId,
        action: "waiters.create",
        entity: "Waiter",
        payload: { id: waiter.id, name },
      });
      return { ok: true as const, waiter };
    }

    case "waiters.update": {
      const parsed = updateSchema.safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const { id, actorUserId, ...data } = parsed.data;
      if (!(await isActiveAdmin(prisma, actorUserId))) return { ok: false as const, error: "Forbidden" };
      if (!(await prisma.waiter.findUnique({ where: { id } }))) {
        return { ok: false as const, error: "Waiter not found" };
      }
      const waiter = await prisma.waiter.update({ where: { id }, data });
      await audit(prisma, {
        userId: actorUserId,
        action: "waiters.update",
        entity: "Waiter",
        payload: { id, ...data },
      });
      return { ok: true as const, waiter };
    }

    case "waiters.delete": {
      const parsed = deleteSchema.safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const { id, actorUserId } = parsed.data;
      if (!(await isActiveAdmin(prisma, actorUserId))) return { ok: false as const, error: "Forbidden" };
      const waiter = await prisma.waiter.findUnique({
        where: { id },
        include: { _count: { select: { orders: true } } },
      });
      if (!waiter) return { ok: false as const, error: "Waiter not found" };
      if (waiter._count.orders > 0) {
        return { ok: false as const, error: "Waiter has orders; deactivate instead of deleting" };
      }
      await prisma.waiter.delete({ where: { id } });
      await audit(prisma, {
        userId: actorUserId,
        action: "waiters.delete",
        entity: "Waiter",
        payload: { id, name: waiter.name },
      });
      return { ok: true as const };
    }

    default:
      throw new Error(`Unknown waiters channel: ${channel}`);
  }
}
