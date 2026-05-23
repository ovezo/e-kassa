import type { StockUnit } from "@prisma/client";

export type ProductRecipeLineSummary = {
  quantityPerUnit: number;
  stockItem: {
    name: string;
    unit: StockUnit;
    lastUnitCostTmt: number | null;
  };
};

export function formatRecipeIngredient(
  line: ProductRecipeLineSummary,
  unitLabel: (unit: StockUnit) => string,
): string {
  const qty = line.quantityPerUnit;
  const qtyStr = Number.isInteger(qty) ? String(qty) : String(qty);
  return `${line.stockItem.name} ${qtyStr}${unitLabel(line.stockItem.unit)}`;
}

export function computeRecipeCostTmt(lines: ProductRecipeLineSummary[]): number {
  return lines.reduce((sum, line) => {
    const unitCost = line.stockItem.lastUnitCostTmt ?? 0;
    return sum + line.quantityPerUnit * unitCost;
  }, 0);
}

function formatRecipeCostAmount(total: number): string {
  const rounded = Math.round(total * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export function formatProductRecipeMeta(
  lines: ProductRecipeLineSummary[] | undefined,
  unitLabel: (unit: StockUnit) => string,
  noRecipeLabel: string,
): string {
  if (!lines || lines.length === 0) return noRecipeLabel;
  const totalStr = formatRecipeCostAmount(computeRecipeCostTmt(lines));
  const parts = lines.map((line) => formatRecipeIngredient(line, unitLabel));
  return `${totalStr} - ${parts.join(", ")}`;
}
