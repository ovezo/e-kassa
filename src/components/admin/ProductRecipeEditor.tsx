"use client";

import { useCallback, useEffect, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

import type { StockUnit } from "@prisma/client";

type StockItemRow = {
  id: string;
  name: string;
  unit: StockUnit;
  active: boolean;
};

export type RecipeLineDraft = {
  stockItemId: string;
  quantityPerUnit: number;
};

type Props = {
  disabled?: boolean;
  lines: RecipeLineDraft[];
  onChange: (lines: RecipeLineDraft[]) => void;
};

const input =
  "mt-1 w-full min-h-[44px] rounded-xl border border-stone-300 px-3 py-2 text-base outline-none focus:ring-2 focus:ring-stone-400";

export function ProductRecipeEditor({ disabled, lines, onChange }: Props) {
  const t = useTranslations();
  const [stockItems, setStockItems] = useState<StockItemRow[]>([]);

  const loadStock = useCallback(async () => {
    try {
      const items = await unikassaInvoke<StockItemRow[]>("stock.items.list", {
        activeOnly: true,
      });
      setStockItems(items);
    } catch {
      setStockItems([]);
    }
  }, []);

  useEffect(() => {
    void loadStock();
  }, [loadStock]);

  function unitLabel(unit: StockUnit): string {
    return t(`admin.stock.unit.${unit}`);
  }

  function addRow() {
    const first = stockItems[0];
    if (!first) return;
    onChange([...lines, { stockItemId: first.id, quantityPerUnit: 1 }]);
  }

  return (
    <div className="w-full basis-full space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
      <span className="text-sm font-semibold text-stone-800">{t("admin.catalog.recipeTitle")}</span>
      {lines.length === 0 ? (
        <p className="text-sm text-stone-600">{t("admin.catalog.recipeEmpty")}</p>
      ) : null}
      <ul className="space-y-2">
        {lines.map((line, idx) => {
          const item = stockItems.find((s) => s.id === line.stockItemId);
          return (
            <li key={idx} className="flex flex-wrap items-end gap-2">
              <div className="min-w-[160px] flex-1">
                <label className="text-xs font-medium text-stone-600">
                  {t("admin.catalog.recipeStockItem")}
                </label>
                <select
                  className={input}
                  disabled={disabled}
                  value={line.stockItemId}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...line, stockItemId: e.target.value };
                    onChange(next);
                  }}
                >
                  {stockItems.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({unitLabel(s.unit)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-28">
                <label className="text-xs font-medium text-stone-600">
                  {item ? unitLabel(item.unit) : t("admin.catalog.recipeQty")}
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.0001}
                  className={input}
                  disabled={disabled}
                  value={line.quantityPerUnit || ""}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = {
                      ...line,
                      quantityPerUnit: Number(e.target.value) || 0,
                    };
                    onChange(next);
                  }}
                />
              </div>
              <button
                type="button"
                className="mb-1 min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                disabled={disabled}
                onClick={() => onChange(lines.filter((_, i) => i !== idx))}
              >
                {t("admin.catalog.recipeRemove")}
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
        disabled={disabled || stockItems.length === 0}
        onClick={addRow}
      >
        {t("admin.catalog.recipeAdd")}
      </button>
    </div>
  );
}

export async function loadProductRecipe(productId: string): Promise<RecipeLineDraft[]> {
  const res = await unikassaInvoke<{
    ok: boolean;
    lines?: { stockItemId: string; quantityPerUnit: number }[];
  }>("stock.recipe.get", { productId });
  if (!res.ok || !res.lines) return [];
  return res.lines.map((l) => ({
    stockItemId: l.stockItemId,
    quantityPerUnit: l.quantityPerUnit,
  }));
}

export async function saveProductRecipe(
  productId: string,
  lines: RecipeLineDraft[],
  actorId: string | undefined,
): Promise<{ ok: boolean; error?: string }> {
  return unikassaInvoke<{ ok: boolean; error?: string }>("stock.recipe.set", {
    productId,
    lines: lines.filter((l) => l.stockItemId && l.quantityPerUnit > 0),
    actorUserId: actorId,
  });
}
