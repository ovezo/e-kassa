"use client";

import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { useCallback, useEffect, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { notifyStockChanged } from "@/components/stock/use-stock-alerts";
import { stockLevel } from "@/lib/stock-level";
import { ReduceStockModal } from "./ReduceStockModal";
import {
  stockBtnOutline,
  stockBtnPrimary,
  type StockItemRow,
} from "./stock-ui";
import type { StockUnit } from "@prisma/client";

const ROW_COLOR = { ok: "", low: "bg-orange-100", out: "bg-red-100" } as const;
const ROW_HOVER = {
  ok: "hover:bg-stone-50",
  low: "hover:bg-orange-200",
  out: "hover:bg-red-200",
} as const;

export function StockAdmin() {
  const t = useTranslations();
  const [items, setItems] = useState<StockItemRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reducing, setReducing] = useState<StockItemRow | null>(null);

  const loadItems = useCallback(async () => {
    const list = await unikassaInvoke<StockItemRow[]>("stock.items.list", {});
    setItems(list);
  }, []);

  const refresh = useCallback(() => {
    setError(null);
    void loadItems().catch((e) =>
      setError(e instanceof Error ? e.message : t("admin.stock.errLoad")),
    );
  }, [loadItems, t]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function unitLabel(unit: StockUnit): string {
    return t(`admin.stock.unit.${unit}`);
  }

  const headerActions = (
    <>
      <Link href="/admin/stock/history" className={stockBtnOutline}>
        {t("admin.stock.historyBtn")}
      </Link>
      <Link href="/admin/stock/receive" className={stockBtnPrimary}>
        {t("admin.stock.receiveBtn")}
      </Link>
    </>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.stock.title")}
        showBack={false}
        actions={headerActions}
      />

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>
      ) : null}

      {items.length > 0 ? (
        <p className="text-sm text-stone-600">{t("admin.stock.tapToReduce")}</p>
      ) : null}

      {items.length > 0 ? (
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm md:hidden">
          {items.map((item) => (
            <li key={item.id} className={ROW_COLOR[stockLevel(item)]}>
              <button
                type="button"
                className="block w-full touch-manipulation px-4 py-3 text-left active:bg-stone-100"
                onClick={() => setReducing(item)}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words font-medium text-stone-900">
                    {item.name}
                    {!item.active ? (
                      <span className="ml-2 text-xs font-normal text-stone-500">
                        ({t("admin.stock.inactive")})
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-stone-900">
                    {item.quantityOnHand} {unitLabel(item.unit)}
                  </span>
                </span>
                {item.lowStockThreshold != null ? (
                  <span className="mt-0.5 block text-sm text-stone-500">
                    {t("admin.stock.colAlert")}: {item.lowStockThreshold} {unitLabel(item.unit)}
                  </span>
                ) : null}
                {item.lastUnitCostTmt != null ? (
                  <span className="mt-0.5 block text-sm text-stone-500">
                    {t("admin.stock.colLastCost")}: {formatTmt(item.lastUnitCostTmt)}
                  </span>
                ) : null}
                {item.lastReceiveNote ? (
                  <span className="block break-words text-sm text-stone-500">{item.lastReceiveNote}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <section
        className={`overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm ${
          items.length > 0 ? "hidden md:block" : ""
        }`}
      >
        <table className="hidden w-full min-w-[520px] text-left text-base md:table">
          <thead className="border-b border-stone-200 bg-stone-50 text-sm font-medium text-stone-600">
            <tr>
              <th className="px-4 py-3">{t("admin.stock.colName")}</th>
              <th className="px-4 py-3">{t("admin.stock.colQty")}</th>
              <th className="px-4 py-3">{t("admin.stock.colAlert")}</th>
              <th className="px-4 py-3">{t("admin.stock.colLastCost")}</th>
              <th className="px-4 py-3 max-w-[200px]">{t("admin.stock.noteOptional")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                onClick={() => setReducing(item)}
                className={`cursor-pointer border-b border-stone-100 ${
                  `${ROW_COLOR[stockLevel(item)]} ${ROW_HOVER[stockLevel(item)]}`
                }`}
              >
                <td className="px-4 py-3 font-medium text-stone-900">
                  {/* Keyboard access; the click bubbles to the row. */}
                  <button type="button" className="text-left">
                    {item.name}
                  </button>
                  {!item.active ? (
                    <span className="ml-2 text-xs text-stone-500">
                      ({t("admin.stock.inactive")})
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 tabular-nums">{item.quantityOnHand} {unitLabel(item.unit)}</td>
                <td className="px-4 py-3 tabular-nums">
                  {item.lowStockThreshold != null
                    ? `${item.lowStockThreshold} ${unitLabel(item.unit)}`
                    : "—"}
                </td>
                <td className="px-4 py-3 tabular-nums">
                  {item.lastUnitCostTmt != null ? formatTmt(item.lastUnitCostTmt) : "—"}
                </td>
                <td className="px-4 py-3 text-stone-600 max-w-[200px]">{item.lastReceiveNote ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-stone-500">{t("admin.stock.emptyItems")}</p>
        ) : null}
      </section>

      {reducing ? (
        <ReduceStockModal
          item={reducing}
          onClose={() => setReducing(null)}
          onDone={() => {
            setReducing(null);
            refresh();
            notifyStockChanged();
          }}
        />
      ) : null}
    </div>
  );
}
