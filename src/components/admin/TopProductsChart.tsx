"use client";

import { useState } from "react";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import type { ProductSaleRow } from "@/lib/product-sales";
import { CURRENT_COLOR, StatsCard } from "./stats-ui";

const SHORT_LIST = 10;

/** Products by revenue, with the quantity sold in the earlier period for comparison. */
export function TopProductsChart({ rows }: { rows: ProductSaleRow[] }) {
  const t = useTranslations();
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map((r) => r.revenueTmt));
  const th = "pb-2 pl-2 text-right font-medium";

  return (
    <StatsCard title={t("admin.dashboard.productsTitle")}>
      {rows.length === 0 ? (
        <p className="mt-3 text-stone-600">{t("admin.dashboard.noSales")}</p>
      ) : (
        <table className="mt-3 w-full text-sm tabular-nums">
          <thead className="text-stone-600">
            <tr>
              <td />
              <th scope="col" className={th}>
                {t("admin.dashboard.qty")}
              </th>
              <th scope="col" className={th}>
                {t("admin.dashboard.before")}
              </th>
              <th scope="col" className={th}>
                {t("admin.dashboard.revenue")}
              </th>
            </tr>
          </thead>
          <tbody>
            {(all ? rows : rows.slice(0, SHORT_LIST)).map((r) => (
              <tr key={r.key} className="border-t border-stone-200">
                <th scope="row" className="w-1/2 py-2 text-left font-medium text-stone-900">
                  <span className="break-words">{r.productName}</span>
                  <span
                    className="mt-1 block h-1.5 rounded-full"
                    style={{
                      width: `${(r.revenueTmt / max) * 100}%`,
                      backgroundColor: CURRENT_COLOR,
                    }}
                  />
                </th>
                <td className="py-2 pl-2 text-right font-semibold text-stone-900">{r.qty}</td>
                <td className="py-2 pl-2 text-right text-stone-600">{r.previousQty}</td>
                <td className="py-2 pl-2 text-right text-stone-900">{formatTmt(r.revenueTmt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > SHORT_LIST ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-2 min-h-[44px] touch-manipulation rounded-xl border border-stone-300 px-4 text-base font-medium hover:bg-stone-50"
        >
          {all
            ? t("admin.dashboard.showLess")
            : t("admin.dashboard.showAll", { count: String(rows.length) })}
        </button>
      ) : null}
    </StatsCard>
  );
}
