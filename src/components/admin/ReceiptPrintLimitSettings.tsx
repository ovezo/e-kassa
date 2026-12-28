"use client";

import { OrderType } from "@prisma/client";
import { useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import {
  parseReceiptPrintLimit,
  RECEIPT_PRINT_LIMIT_MAX,
  RECEIPT_PRINT_LIMIT_MIN,
  RECEIPT_PRINT_LIMIT_SETTINGS,
} from "@/lib/pos/receipt-print-limit";

const ROWS: { type: OrderType; labelKey: string }[] = [
  { type: OrderType.TABLE, labelKey: "pos.order.type.table" },
  { type: OrderType.TAKEAWAY_PICKUP, labelKey: "pos.order.type.pickup" },
  { type: OrderType.TAKEAWAY_DELIVERY, labelKey: "pos.order.type.delivery" },
];

const stepButton =
  "h-12 w-12 touch-manipulation rounded-xl border border-stone-300 bg-white text-xl font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40";

type ReceiptPrintLimitSettingsProps = {
  settings: Record<string, string>;
  actorUserId?: string;
  onError: (message: string | null) => void;
  onReload: () => Promise<void>;
};

/** How many times a receipt prints before a reason is asked, per order type. Every tap is saved. */
export function ReceiptPrintLimitSettings({
  settings,
  actorUserId,
  onError,
  onReload,
}: ReceiptPrintLimitSettingsProps) {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);

  async function save(type: OrderType, limit: number) {
    setBusy(true);
    onError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("settings.set", {
        key: RECEIPT_PRINT_LIMIT_SETTINGS[type],
        value: String(limit),
        actorUserId,
      });
      if (!res.ok) {
        onError(res.error ?? t("admin.settings.errSave"));
        return;
      }
      await onReload();
    } catch (e) {
      onError(e instanceof Error ? e.message : t("admin.settings.errSave"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-medium text-stone-800">{t("admin.settings.receiptPrintLimit")}</h2>
      <p className="mt-1 text-sm text-stone-500">{t("admin.settings.receiptPrintLimitHint")}</p>
      <ul className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200">
        {ROWS.map(({ type, labelKey }) => {
          const limit = parseReceiptPrintLimit(type, settings[RECEIPT_PRINT_LIMIT_SETTINGS[type]]);
          const label = t(labelKey);
          return (
            <li key={type} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="text-base text-stone-900">{label}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={stepButton}
                  disabled={busy || limit <= RECEIPT_PRINT_LIMIT_MIN}
                  aria-label={`${label}: −1`}
                  onClick={() => void save(type, limit - 1)}
                >
                  −
                </button>
                <span className="w-8 text-center text-lg font-semibold tabular-nums">{limit}</span>
                <button
                  type="button"
                  className={stepButton}
                  disabled={busy || limit >= RECEIPT_PRINT_LIMIT_MAX}
                  aria-label={`${label}: +1`}
                  onClick={() => void save(type, limit + 1)}
                >
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
