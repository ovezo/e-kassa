export type DiscountType = "PERCENT" | "AMOUNT";

/** One-tap discount choices on the receipt (percent). */
export const DISCOUNT_PERCENT_PRESETS = [5, 10, 15, 20] as const;

/** Discount in TMT; applies to products only and never exceeds their subtotal. */
export function calcDiscountTmt(
  subtotalTmt: number,
  type: DiscountType | null | undefined,
  value: number,
): number {
  if (!type || !Number.isFinite(value) || value <= 0) return 0;
  const raw = type === "PERCENT" ? (subtotalTmt * value) / 100 : value;
  return Math.round(Math.min(raw, subtotalTmt) * 100) / 100;
}

export function isValidDiscount(type: DiscountType, value: number): boolean {
  return Number.isFinite(value) && value > 0 && (type !== "PERCENT" || value <= 100);
}
