import type { Prisma, PrismaClient, StockUnit } from "@prisma/client";
import { StockMovementReason } from "@prisma/client";
import { stockLevel } from "../../stock-level";

export type StockWarning = {
  stockItemId: string;
  name: string;
  unit: StockUnit;
  quantityOnHand: number;
  lowStockThreshold: number | null;
};

type Tx = Prisma.TransactionClient;

function roundQty(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export async function applyMovement(
  tx: Tx,
  params: {
    stockItemId: string;
    delta: number;
    reason: StockMovementReason;
    note?: string | null;
    unitCostTmt?: number | null;
    orderLineId?: string | null;
    actorUserId?: string | null;
    /** Saved on StockItem after PURCHASE for receive-form suggestions. */
    lastReceiveDefaults?: {
      sizePerUnit: number;
      packageCount: number;
      note?: string | null;
    };
    packageCount?: number | null;
    sizePerUnit?: number | null;
  },
): Promise<{ quantityOnHand: number }> {
  const item = await tx.stockItem.findUnique({ where: { id: params.stockItemId } });
  if (!item) throw new Error("Stock item not found");

  if (params.reason === StockMovementReason.PURCHASE && (params.unitCostTmt == null || params.unitCostTmt <= 0)) {
    throw new Error("Purchase requires unitCostTmt");
  }

  const nextQty = roundQty(item.quantityOnHand + params.delta);
  const isPurchase = params.reason === StockMovementReason.PURCHASE;
  await tx.stockMovement.create({
    data: {
      stockItemId: params.stockItemId,
      delta: params.delta,
      reason: params.reason,
      note: params.note ?? null,
      unitCostTmt: params.unitCostTmt ?? null,
      packageCount: isPurchase ? (params.packageCount ?? null) : null,
      sizePerUnit: isPurchase ? (params.sizePerUnit ?? null) : null,
      orderLineId: params.orderLineId ?? null,
      actorUserId: params.actorUserId ?? null,
    },
  });

  const updateData: Prisma.StockItemUpdateInput = { quantityOnHand: nextQty };
  if (params.reason === StockMovementReason.PURCHASE && params.unitCostTmt != null) {
    updateData.lastUnitCostTmt = params.unitCostTmt;
    if (params.lastReceiveDefaults) {
      updateData.lastSizePerUnit = params.lastReceiveDefaults.sizePerUnit;
      updateData.lastPackageCount = params.lastReceiveDefaults.packageCount;
      updateData.lastReceiveNote = params.lastReceiveDefaults.note ?? null;
    }
  }

  await tx.stockItem.update({
    where: { id: params.stockItemId },
    data: updateData,
  });

  return { quantityOnHand: nextQty };
}

export async function stockWarningsFromBalances(
  prisma: PrismaClient | Tx,
  stockItemIds: string[],
): Promise<StockWarning[]> {
  if (stockItemIds.length === 0) return [];
  const items = await prisma.stockItem.findMany({
    where: { id: { in: stockItemIds } },
    select: { id: true, name: true, unit: true, quantityOnHand: true, lowStockThreshold: true },
  });
  return items
    .filter((i) => stockLevel(i) !== "ok")
    .map(({ id, ...item }) => ({ stockItemId: id, ...item }));
}

export async function deductForSale(
  tx: Tx,
  params: {
    productId: string;
    qty: number;
    orderLineId: string;
    actorUserId?: string | null;
  },
): Promise<StockWarning[]> {
  const recipe = await tx.productRecipeLine.findMany({
    where: { productId: params.productId },
    include: { stockItem: { select: { id: true, name: true } } },
  });
  if (recipe.length === 0) return [];

  const affectedIds: string[] = [];
  for (const line of recipe) {
    const delta = roundQty(-line.quantityPerUnit * params.qty);
    if (delta === 0) continue;
    await applyMovement(tx, {
      stockItemId: line.stockItemId,
      delta,
      reason: StockMovementReason.SALE,
      orderLineId: params.orderLineId,
      actorUserId: params.actorUserId,
    });
    affectedIds.push(line.stockItemId);
  }

  return stockWarningsFromBalances(tx, affectedIds);
}

function netDeltaByItem(movements: { stockItemId: string; delta: number }[]): Map<string, number> {
  const net = new Map<string, number>();
  for (const m of movements) {
    net.set(m.stockItemId, roundQty((net.get(m.stockItemId) ?? 0) + m.delta));
  }
  return net;
}

export async function adjustSaleQty(
  tx: Tx,
  params: {
    orderLineId: string;
    oldQty: number;
    newQty: number;
    actorUserId?: string | null;
  },
): Promise<StockWarning[]> {
  if (params.oldQty === params.newQty) return [];
  if (params.oldQty <= 0) return [];

  const movements = await tx.stockMovement.findMany({
    where: { orderLineId: params.orderLineId, reason: StockMovementReason.SALE },
  });
  if (movements.length === 0) return [];

  // One movement per stock item, from its net amount: scaling each earlier movement
  // separately would double the rows of this line on every quantity change.
  const affectedIds: string[] = [];
  for (const [stockItemId, netDelta] of netDeltaByItem(movements)) {
    const targetDelta = roundQty((netDelta / params.oldQty) * params.newQty);
    const delta = roundQty(targetDelta - netDelta);
    if (delta === 0) continue;
    await applyMovement(tx, {
      stockItemId,
      delta,
      reason: StockMovementReason.SALE,
      orderLineId: params.orderLineId,
      actorUserId: params.actorUserId,
    });
    affectedIds.push(stockItemId);
  }

  return stockWarningsFromBalances(tx, affectedIds);
}

export async function restoreForSale(
  tx: Tx,
  params: { orderLineId: string; actorUserId?: string | null },
): Promise<void> {
  const movements = await tx.stockMovement.findMany({
    where: { orderLineId: params.orderLineId, reason: StockMovementReason.SALE },
  });

  for (const [stockItemId, netDelta] of netDeltaByItem(movements)) {
    if (netDelta === 0) continue;
    await applyMovement(tx, {
      stockItemId,
      delta: -netDelta,
      reason: StockMovementReason.SALE,
      orderLineId: params.orderLineId,
      actorUserId: params.actorUserId,
    });
  }
}

export async function recomputeStockBalance(tx: Tx, stockItemId: string): Promise<void> {
  const movements = await tx.stockMovement.findMany({ where: { stockItemId } });
  const total = roundQty(movements.reduce((s, m) => s + m.delta, 0));
  await tx.stockItem.update({
    where: { id: stockItemId },
    data: { quantityOnHand: total },
  });
}
