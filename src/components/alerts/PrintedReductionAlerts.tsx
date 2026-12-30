"use client";

import { formatLocaleDate } from "@/lib/format-datetime";
import { useState } from "react";
import { formatTmt } from "@/lib/format-money";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import type { PrintedReductionRow } from "@/lib/pos/printed-reduction";
import { orderTypeKey } from "@/lib/pos/receipt-reprint";

/** Red box per order that was reduced or cancelled after a kitchen ticket or receipt was printed. */
export function PrintedReductionAlerts({
  rows,
  onChecked,
}: {
  rows: PrintedReductionRow[];
  onChecked: (orderId: string) => Promise<void>;
}) {
  const t = useTranslations();
  const { locale } = useLocale();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (rows.length === 0) return null;

  async function check(orderId: string) {
    setBusyId(orderId);
    setError(null);
    try {
      await onChecked(orderId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusyId(null);
    }
  }

  const time = (iso: string) =>
    formatLocaleDate(iso, locale, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div className="rounded-xl border border-red-300 bg-red-50 text-red-900">
      <h3 className="px-3 pt-3 text-sm font-semibold">
        {t("admin.reduced.title")} ({rows.length})
      </h3>
      {error ? <p className="px-3 pt-1 text-sm">{error}</p> : null}
      <ul className="max-h-80 divide-y divide-red-200 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.orderId} className="flex flex-wrap items-start justify-between gap-2 px-3 py-3">
            <div className="min-w-0 flex-1 basis-48 space-y-1 text-sm">
              <p className="font-medium">
                {t(orderTypeKey(r.orderType))}
                {r.tableLabel ? ` · ${r.tableLabel}` : ""}
                {r.orderStatus === null ? ` · ${t("admin.reduced.orderGone")}` : ""}
              </p>
              {r.cancel ? (
                <p>
                  <span className="font-semibold">
                    {t("admin.reduced.cancelled", { no: String(r.cancel.receiptNo) })}
                  </span>{" "}
                  ({formatTmt(r.cancel.totalTmt)}): {r.cancel.reason}
                  <span className="block text-red-800">
                    {time(r.cancel.at)} · {r.cancel.userName}
                  </span>
                </p>
              ) : null}
              {r.items.map((i) => (
                <p key={i.productName}>
                  <span className="font-semibold">{i.productName}</span>:{" "}
                  {[
                    i.kitchenQty > 0
                      ? t("admin.reduced.kitchen", { qty: String(i.kitchenQty) })
                      : null,
                    i.receiptQty > 0
                      ? t("admin.reduced.receipt", { qty: String(i.receiptQty) })
                      : null,
                    t("admin.reduced.now", { qty: String(i.currentQty) }),
                  ]
                    .filter(Boolean)
                    .join(", ")}{" "}
                  ({formatTmt(i.missingTmt)})
                </p>
              ))}
              {r.changes.map((c) => (
                <p key={c.id} className="text-red-800">
                  {time(c.at)} · {c.userName} · {c.productName} {c.fromQty} → {c.toQty}
                </p>
              ))}
            </div>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void check(r.orderId)}
              className="min-h-[44px] touch-manipulation rounded-xl border border-red-300 bg-white px-4 py-2 text-base font-medium text-red-900 hover:bg-red-50 disabled:opacity-50"
            >
              {t("admin.reduced.checked")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
