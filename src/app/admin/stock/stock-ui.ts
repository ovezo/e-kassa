import type { StockUnit } from "@prisma/client";

export type StockItemRow = {
  id: string;
  name: string;
  unit: StockUnit;
  quantityOnHand: number;
  lastUnitCostTmt: number | null;
  lastSizePerUnit: number | null;
  lastPackageCount: number | null;
  lastReceiveNote: string | null;
  lowStockThreshold: number | null;
  active: boolean;
};

export const stockBtn =
  "min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-4 py-2 text-base text-stone-800 hover:bg-stone-50 disabled:opacity-50";
export const stockBtnPrimary =
  "min-h-[44px] touch-manipulation rounded-xl bg-stone-900 px-4 py-2 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-50";
export const stockBtnOutline =
  "min-h-[44px] touch-manipulation rounded-xl border-2 border-stone-900 bg-white px-4 py-2 text-base font-medium text-stone-900 hover:bg-stone-50 disabled:opacity-50";
export const stockInput =
  "mt-1 w-full min-h-[48px] touch-manipulation rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-stone-400";
export const stockInputCompact =
  "mt-1 w-full min-h-[48px] touch-manipulation rounded-xl border border-stone-300 px-3 py-2 text-base outline-none focus:ring-2 focus:ring-stone-400";

/** Display order for unit selectors */
export const STOCK_UNITS: StockUnit[] = ["G", "ML", "PC", "KG", "L"];
