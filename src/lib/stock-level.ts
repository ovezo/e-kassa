export type StockLevel = "ok" | "low" | "out";

/** "low" needs a threshold on the item; "out" (nothing left, or below zero) does not. */
export function stockLevel(item: {
  quantityOnHand: number;
  lowStockThreshold: number | null;
}): StockLevel {
  if (item.quantityOnHand <= 0) return "out";
  if (item.lowStockThreshold != null && item.quantityOnHand <= item.lowStockThreshold) return "low";
  return "ok";
}

/** Alert level typed by the user; empty or 0 means no alert, undefined means invalid. */
export function parseLowStockThreshold(input: string): number | null | undefined {
  if (input.trim() === "") return null;
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n === 0 ? null : n;
}
