"use client";

import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { useCallback, useEffect, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import {
  stockBtnOutline,
  stockBtnPrimary,
  type StockItemRow,
} from "./stock-ui";
import type { StockUnit } from "@prisma/client";

export function StockAdmin() {
  const t = useTranslations();
  const [items, setItems] = useState<StockItemRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    const list = await unikassaInvoke<StockItemRow[]>("stock.items.list", {});
    setItems(list);
  }, []);

  useEffect(() => {
    setError(null);
    void loadItems().catch((e) =>
      setError(e instanceof Error ? e.message : t("admin.stock.errLoad")),
    );
  }, [loadItems, t]);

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

      <section className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
        <table className="w-full min-w-[520px] text-left text-base">
          <thead className="border-b border-stone-200 bg-stone-50 text-sm font-medium text-stone-600">
            <tr>
              <th className="px-4 py-3">{t("admin.stock.colName")}</th>
              <th className="px-4 py-3">{t("admin.stock.colQty")}</th>
              <th className="px-4 py-3">{t("admin.stock.colLastCost")}</th>
              <th className="px-4 py-3 max-w-[200px]">{t("admin.stock.noteOptional")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className={`border-b border-stone-100 ${item.quantityOnHand <= 0 ? "bg-amber-50" : ""}`}
              >
                <td className="px-4 py-3 font-medium text-stone-900">
                  {item.name}
                  {!item.active ? (
                    <span className="ml-2 text-xs text-stone-500">
                      ({t("admin.stock.inactive")})
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 tabular-nums">{item.quantityOnHand} {unitLabel(item.unit)}</td>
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
    </div>
  );
}
