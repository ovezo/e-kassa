import type { PrismaClient } from "@prisma/client";
import { StockMovementReason, StockUnit } from "@prisma/client";
import { z } from "zod";
import { applyMovement, recomputeStockBalance } from "../../stock";
import { audit } from "../audit";

const stockUnitSchema = z.nativeEnum(StockUnit);
const adjustReasonSchema = z.enum([
  StockMovementReason.SPOILED,
  StockMovementReason.EXPIRED,
  StockMovementReason.INCORRECT_ADD,
  StockMovementReason.ADJUSTMENT,
  StockMovementReason.CORRECTION,
]);

/** null switches the low-stock alert off, undefined leaves it as it is. */
const lowStockThresholdSchema = z.number().positive().nullable().optional();

const actorSchema = z.object({ actorUserId: z.string().optional() });

export async function handleStockChannel(
  prisma: PrismaClient,
  channel: string,
  payload: unknown,
): Promise<unknown> {
  switch (channel) {
    case "stock.items.list": {
      const q = z.object({ activeOnly: z.boolean().optional() }).safeParse(payload);
      const activeOnly = q.success ? q.data.activeOnly : false;
      return prisma.stockItem.findMany({
        where: activeOnly ? { active: true } : undefined,
        orderBy: { name: "asc" },
      });
    }

    case "stock.items.create": {
      const parsed = z
        .object({
          name: z.string().min(1).max(200),
          unit: stockUnitSchema,
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const existing = await prisma.stockItem.findUnique({
        where: { name: parsed.data.name.trim() },
      });
      if (existing) return { ok: false as const, error: "Stock item already exists" };
      const item = await prisma.stockItem.create({
        data: {
          name: parsed.data.name.trim(),
          unit: parsed.data.unit,
        },
      });
      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.items.create",
        entity: "StockItem",
        payload: { id: item.id },
      });
      return { ok: true as const, item };
    }

    case "stock.items.update": {
      const parsed = z
        .object({
          id: z.string(),
          name: z.string().min(1).max(200).optional(),
          unit: stockUnitSchema.optional(),
          active: z.boolean().optional(),
          lowStockThreshold: lowStockThresholdSchema,
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const item = await prisma.stockItem.findUnique({ where: { id: parsed.data.id } });
      if (!item) return { ok: false as const, error: "Stock item not found" };

      if (parsed.data.unit != null && parsed.data.unit !== item.unit) {
        const movCount = await prisma.stockMovement.count({
          where: { stockItemId: item.id },
        });
        if (movCount > 0) {
          return { ok: false as const, error: "Cannot change unit after movements exist" };
        }
      }

      if (parsed.data.name != null && parsed.data.name.trim() !== item.name) {
        const clash = await prisma.stockItem.findUnique({
          where: { name: parsed.data.name.trim() },
        });
        if (clash) return { ok: false as const, error: "Name already in use" };
      }

      const updated = await prisma.stockItem.update({
        where: { id: parsed.data.id },
        data: {
          name: parsed.data.name?.trim(),
          unit: parsed.data.unit,
          active: parsed.data.active,
          lowStockThreshold: parsed.data.lowStockThreshold,
        },
      });
      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.items.update",
        entity: "StockItem",
        payload: { id: updated.id },
      });
      return { ok: true as const, item: updated };
    }

    case "stock.movements.list": {
      const parsed = z
        .object({
          stockItemId: z.string().optional(),
          limit: z.number().int().min(1).max(500).optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const limit = parsed.data.limit ?? 100;
      return prisma.stockMovement.findMany({
        where: parsed.data.stockItemId ? { stockItemId: parsed.data.stockItemId } : undefined,
        orderBy: { createdAt: "desc" },
        take: limit,
        include: {
          stockItem: { select: { id: true, name: true, unit: true } },
        },
      });
    }

    case "stock.receive": {
      const parsed = z
        .object({
          stockItemId: z.string().optional(),
          newItem: z
            .object({
              name: z.string().min(1).max(200),
              unit: stockUnitSchema,
            })
            .optional(),
          quantity: z.number().positive(),
          unitCostTmt: z.number().positive(),
          packageCount: z.number().int().min(1).optional(),
          sizePerUnit: z.number().positive().optional(),
          note: z.string().max(500).optional(),
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      if (!parsed.data.stockItemId && !parsed.data.newItem) {
        return { ok: false as const, error: "Select or create a stock item" };
      }

      const packageCount = parsed.data.packageCount ?? 1;
      const sizePerUnit = parsed.data.sizePerUnit ?? parsed.data.quantity;

      const result = await prisma.$transaction(async (tx) => {
        let stockItemId = parsed.data.stockItemId;
        if (!stockItemId && parsed.data.newItem) {
          const created = await tx.stockItem.create({
            data: {
              name: parsed.data.newItem.name.trim(),
              unit: parsed.data.newItem.unit,
            },
          });
          stockItemId = created.id;
        }
        if (!stockItemId) throw new Error("Stock item required");

        const item = await tx.stockItem.findUnique({ where: { id: stockItemId } });
        if (!item) throw new Error("Stock item not found");

        await applyMovement(tx, {
          stockItemId,
          delta: parsed.data.quantity,
          reason: StockMovementReason.PURCHASE,
          unitCostTmt: parsed.data.unitCostTmt,
          note: parsed.data.note,
          actorUserId: parsed.data.actorUserId,
          packageCount,
          sizePerUnit,
          lastReceiveDefaults: {
            sizePerUnit,
            packageCount,
            note: parsed.data.note,
          },
        });

        return tx.stockItem.findUnique({ where: { id: stockItemId } });
      });

      if (!result) return { ok: false as const, error: "Failed to receive stock" };

      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.receive",
        entity: "StockItem",
        payload: {
          stockItemId: result.id,
          quantity: parsed.data.quantity,
          unitCostTmt: parsed.data.unitCostTmt,
        },
      });
      return { ok: true as const, item: result };
    }

    case "stock.receiveBatch": {
      const lineSchema = z.object({
        stockItemId: z.string().optional(),
        newItem: z
          .object({
            name: z.string().min(1).max(200),
            unit: stockUnitSchema,
          })
          .optional(),
        quantity: z.number().positive(),
        unitCostTmt: z.number().positive(),
        packageCount: z.number().int().min(1),
        sizePerUnit: z.number().positive(),
        note: z.string().max(500).optional(),
        lowStockThreshold: lowStockThresholdSchema,
      });
      const parsed = z
        .object({
          lines: z.array(lineSchema).min(1).max(200),
          note: z.string().max(500).optional(),
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };

      for (const line of parsed.data.lines) {
        if (!line.stockItemId && !line.newItem) {
          return { ok: false as const, error: "Each line needs an item" };
        }
      }

      const items = await prisma.$transaction(async (tx) => {
        const updated: { id: string; name: string }[] = [];
        for (const line of parsed.data.lines) {
          let stockItemId = line.stockItemId;
          if (!stockItemId && line.newItem) {
            const existing = await tx.stockItem.findUnique({
              where: { name: line.newItem.name.trim() },
            });
            if (existing) {
              stockItemId = existing.id;
            } else {
              const created = await tx.stockItem.create({
                data: {
                  name: line.newItem.name.trim(),
                  unit: line.newItem.unit,
                },
              });
              stockItemId = created.id;
            }
          }
          if (!stockItemId) throw new Error("Stock item required");

          await applyMovement(tx, {
            stockItemId,
            delta: line.quantity,
            reason: StockMovementReason.PURCHASE,
            unitCostTmt: line.unitCostTmt,
            note: line.note ?? parsed.data.note,
            actorUserId: parsed.data.actorUserId,
            packageCount: line.packageCount,
            sizePerUnit: line.sizePerUnit,
            lastReceiveDefaults: {
              sizePerUnit: line.sizePerUnit,
              packageCount: line.packageCount,
              note: line.note ?? parsed.data.note,
            },
          });

          const item = await tx.stockItem.update({
            where: { id: stockItemId },
            data: { lowStockThreshold: line.lowStockThreshold },
          });
          updated.push({ id: item.id, name: item.name });
        }
        return updated;
      });

      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.receive_batch",
        entity: "StockItem",
        payload: { lineCount: parsed.data.lines.length },
      });
      return { ok: true as const, items };
    }

    case "stock.adjust": {
      const parsed = z
        .object({
          stockItemId: z.string(),
          quantity: z.number().positive(),
          reason: adjustReasonSchema,
          note: z.string().max(500).optional(),
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };

      const item = await prisma.stockItem.findUnique({
        where: { id: parsed.data.stockItemId },
      });
      if (!item) return { ok: false as const, error: "Stock item not found" };

      const updated = await prisma.$transaction(async (tx) => {
        await applyMovement(tx, {
          stockItemId: parsed.data.stockItemId,
          delta: -parsed.data.quantity,
          reason: parsed.data.reason,
          note: parsed.data.note,
          actorUserId: parsed.data.actorUserId,
        });
        return tx.stockItem.findUnique({ where: { id: parsed.data.stockItemId } });
      });

      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.adjust",
        entity: "StockItem",
        payload: {
          stockItemId: parsed.data.stockItemId,
          quantity: parsed.data.quantity,
          reason: parsed.data.reason,
        },
      });
      return { ok: true as const, item: updated };
    }

    case "stock.movement.update": {
      const parsed = z
        .object({
          id: z.string(),
          packageCount: z.number().int().min(1),
          sizePerUnit: z.number().positive(),
          unitCostTmt: z.number().positive(),
          note: z.string().max(500).nullable().optional(),
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };

      const mov = await prisma.stockMovement.findUnique({ where: { id: parsed.data.id } });
      if (!mov) return { ok: false as const, error: "Movement not found" };
      if (mov.orderLineId || mov.reason === StockMovementReason.SALE) {
        return { ok: false as const, error: "Cannot edit sale movements" };
      }
      if (mov.reason !== StockMovementReason.PURCHASE) {
        return { ok: false as const, error: "Only purchase movements can be edited" };
      }

      const delta = parsed.data.packageCount * parsed.data.sizePerUnit;
      const note =
        parsed.data.note !== undefined ? parsed.data.note : mov.note;

      const item = await prisma.$transaction(async (tx) => {
        await tx.stockMovement.update({
          where: { id: mov.id },
          data: {
            delta,
            packageCount: parsed.data.packageCount,
            sizePerUnit: parsed.data.sizePerUnit,
            unitCostTmt: parsed.data.unitCostTmt,
            note,
          },
        });
        await recomputeStockBalance(tx, mov.stockItemId);

        const latestPurchase = await tx.stockMovement.findFirst({
          where: {
            stockItemId: mov.stockItemId,
            reason: StockMovementReason.PURCHASE,
          },
          orderBy: { createdAt: "desc" },
        });
        if (latestPurchase?.id === mov.id) {
          await tx.stockItem.update({
            where: { id: mov.stockItemId },
            data: {
              lastUnitCostTmt: parsed.data.unitCostTmt,
              lastSizePerUnit: parsed.data.sizePerUnit,
              lastPackageCount: parsed.data.packageCount,
              lastReceiveNote: note,
            },
          });
        }

        return tx.stockItem.findUnique({ where: { id: mov.stockItemId } });
      });

      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.movement.update",
        entity: "StockMovement",
        payload: {
          id: mov.id,
          delta,
          packageCount: parsed.data.packageCount,
          sizePerUnit: parsed.data.sizePerUnit,
        },
      });
      return { ok: true as const, item };
    }

    case "stock.movement.delete": {
      const parsed = z
        .object({
          id: z.string(),
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };

      const mov = await prisma.stockMovement.findUnique({ where: { id: parsed.data.id } });
      if (!mov) return { ok: false as const, error: "Movement not found" };
      if (mov.orderLineId) {
        return { ok: false as const, error: "Cannot delete sale movements" };
      }
      if (mov.reason === StockMovementReason.SALE) {
        return { ok: false as const, error: "Cannot delete sale movements" };
      }

      const item = await prisma.$transaction(async (tx) => {
        await tx.stockMovement.delete({ where: { id: mov.id } });
        await recomputeStockBalance(tx, mov.stockItemId);
        return tx.stockItem.findUnique({ where: { id: mov.stockItemId } });
      });

      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.movement.delete",
        entity: "StockMovement",
        payload: { id: mov.id },
      });
      return { ok: true as const, item };
    }

    case "stock.recipe.get": {
      const parsed = z.object({ productId: z.string() }).safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const lines = await prisma.productRecipeLine.findMany({
        where: { productId: parsed.data.productId },
        include: { stockItem: { select: { id: true, name: true, unit: true, active: true } } },
        orderBy: { stockItem: { name: "asc" } },
      });
      return { ok: true as const, lines };
    }

    case "stock.recipe.set": {
      const parsed = z
        .object({
          productId: z.string(),
          lines: z.array(
            z.object({
              stockItemId: z.string(),
              quantityPerUnit: z.number().positive(),
            }),
          ),
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };

      const product = await prisma.product.findUnique({ where: { id: parsed.data.productId } });
      if (!product) return { ok: false as const, error: "Product not found" };

      const stockIds = [...new Set(parsed.data.lines.map((l) => l.stockItemId))];
      if (stockIds.length !== parsed.data.lines.length) {
        return { ok: false as const, error: "Duplicate stock items in recipe" };
      }

      const stockCount = await prisma.stockItem.count({
        where: { id: { in: stockIds }, active: true },
      });
      if (stockCount !== stockIds.length) {
        return { ok: false as const, error: "Invalid stock item" };
      }

      await prisma.$transaction(async (tx) => {
        await tx.productRecipeLine.deleteMany({ where: { productId: parsed.data.productId } });
        if (parsed.data.lines.length > 0) {
          await tx.productRecipeLine.createMany({
            data: parsed.data.lines.map((l) => ({
              productId: parsed.data.productId,
              stockItemId: l.stockItemId,
              quantityPerUnit: l.quantityPerUnit,
            })),
          });
        }
      });

      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "stock.recipe.set",
        entity: "Product",
        payload: { productId: parsed.data.productId, lineCount: parsed.data.lines.length },
      });
      return { ok: true as const };
    }

    default:
      return undefined;
  }
}
