"use client";

import { formatLocaleDate } from "@/lib/format-datetime";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { OrderReceiptDialog } from "@/components/pos/OrderReceiptDialog";
import { IS_CLOUD_PANEL } from "@/lib/cloud-panel";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import { orderTypeKey, type PrintedReceiptRow } from "@/lib/pos/receipt-reprint";
import { readSession } from "@/lib/session";

const btnAction =
  "min-h-[44px] touch-manipulation rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-base font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50";
const btnPlain =
  "min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-4 py-2 text-base font-medium hover:bg-stone-50 disabled:opacity-50";

type ListResult = {
  ok: boolean;
  receipts?: PrintedReceiptRow[];
  hasMore?: boolean;
  error?: string;
};

export default function AdminReceiptsPage() {
  const t = useTranslations();
  const { locale } = useLocale();
  const [receipts, setReceipts] = useState<PrintedReceiptRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [numberInput, setNumberInput] = useState("");
  /** Number the list is filtered by; null = all receipts. */
  const [searchedNo, setSearchedNo] = useState<number | null>(null);
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const load = useCallback(async (no: number | null, beforeNo?: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await unikassaInvoke<ListResult>("orders.listReceipts", {
        actorUserId: readSession()?.id,
        no: no ?? undefined,
        beforeNo,
      });
      if (!res.ok || !res.receipts) {
        setError(res.error ?? "Failed to load");
        return;
      }
      const rows = res.receipts;
      setReceipts((prev) => (beforeNo ? [...prev, ...rows] : rows));
      setHasMore(!!res.hasMore);
      setSearchedNo(no);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);

  function closeReceipt() {
    setOpenOrderId(null);
    // The print count may have changed.
    void load(searchedNo);
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.receipts.title")} backHref="/admin/dashboard" />

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(numberInput ? Number(numberInput) : null);
        }}
      >
        <input
          inputMode="numeric"
          value={numberInput}
          maxLength={9}
          onChange={(e) => setNumberInput(e.target.value.replace(/\D/g, ""))}
          placeholder={t("admin.receipts.number")}
          aria-label={t("admin.receipts.number")}
          className="min-h-[44px] w-48 rounded-xl max-sm:w-0 max-sm:flex-1 border border-stone-300 px-4 py-2 text-base outline-none focus:ring-2 focus:ring-stone-400"
        />
        <button type="submit" className={btnAction} disabled={loading}>
          {t("admin.receipts.find")}
        </button>
        {searchedNo !== null ? (
          <button
            type="button"
            className={btnPlain}
            disabled={loading}
            onClick={() => {
              setNumberInput("");
              void load(null);
            }}
          >
            {t("admin.receipts.showAll")}
          </button>
        ) : null}
      </form>

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>
      ) : null}

      {receipts.length > 0 ? (
        <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white shadow-sm">
          {receipts.map((r) => (
            <li key={r.no} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <span className="text-lg sm:w-20 font-semibold tabular-nums text-stone-900">№ {r.no}</span>
              <div className="min-w-[180px] flex-1">
                <div className="font-medium text-stone-900">
                  {r.tableLabel
                    ? `${t(orderTypeKey(r.orderType))} · ${r.tableLabel}`
                    : t(orderTypeKey(r.orderType))}
                  {r.orderCancelled ? (
                    <span className="text-red-700"> · {t("pos.history.badgeCancelled")}</span>
                  ) : null}
                </div>
                <div className="text-sm text-stone-500">
                  {formatLocaleDate(r.lastPrintedAt, locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  · {t("admin.receipts.printCount", { count: String(r.printCount) })}
                </div>
              </div>
              <span className="font-semibold tabular-nums text-stone-900 max-sm:flex-1">{formatTmt(r.totalTmt)}</span>
              {r.orderDeleted ? (
                <span className="text-sm text-stone-500">{t("admin.receipts.orderDeleted")}</span>
              ) : (
                <button type="button" className={btnAction} onClick={() => setOpenOrderId(r.orderId)}>
                  {t(IS_CLOUD_PANEL ? "panel.view" : "pos.order.receiptPrint")}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : !loading && !error ? (
        <p className="text-lg text-stone-500">{t("admin.receipts.empty")}</p>
      ) : null}

      {hasMore ? (
        <button
          type="button"
          className={btnPlain}
          disabled={loading}
          onClick={() => void load(null, receipts[receipts.length - 1]!.no)}
        >
          {t("admin.receipts.loadMore")}
        </button>
      ) : null}

      <OrderReceiptDialog orderId={openOrderId} onClose={closeReceipt} />
    </div>
  );
}
