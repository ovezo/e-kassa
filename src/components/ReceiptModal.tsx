"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { IS_CLOUD_PANEL } from "@/lib/cloud-panel";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

type ReceiptModalProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Shown next to Close when the user removed lines from this receipt preview. */
  onReset?: () => void;
  /** Direct / silent thermal print. */
  onPrint?: () => void;
  /** OS print dialog (choose any printer). */
  onSystemPrint?: () => void;
  /** Kitchen ticket (no prices). */
  onKitchenPrint?: () => void;
  printBusy?: boolean;
  printError?: string | null;
};

export function ReceiptModal({
  open,
  onClose,
  title,
  children,
  onReset,
  onPrint,
  onSystemPrint,
  onKitchenPrint,
  printBusy = false,
  printError,
}: ReceiptModalProps) {
  const t = useTranslations();
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !portalReady) return null;

  // The printer and the receipt numbers are in the restaurant.
  const showPrintFooter = !IS_CLOUD_PANEL && (onPrint || onSystemPrint);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex min-h-dvh items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "receipt-modal-title" : undefined}
    >
      <button
        type="button"
        className="absolute inset-0 min-h-dvh bg-stone-900/50"
        aria-label={t("common.close")}
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[min(90dvh,720px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
          {title ? (
            <h2 id="receipt-modal-title" className="min-w-0 flex-1 text-lg font-semibold text-stone-900">
              {title}
            </h2>
          ) : (
            <span className="min-w-0 flex-1 text-lg font-semibold text-stone-900">
              {t("pos.order.receiptTitle")}
            </span>
          )}
          <div className="flex shrink-0 items-center gap-2">
            {onReset ? (
              <button
                type="button"
                onClick={onReset}
                className="min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
              >
                {t("pos.order.receiptReset")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] shrink-0 touch-manipulation rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-base font-medium text-red-900 hover:bg-red-100 active:scale-[0.98]"
            >
              {t("common.close")}
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        {showPrintFooter ? (
          <div className="shrink-0 border-t border-stone-200 bg-white p-4">
            {printError ? (
              <p className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{printError}</p>
            ) : null}
            <div className="flex gap-2">
              {onPrint ? (
                <button
                  type="button"
                  disabled={printBusy}
                  onClick={onPrint}
                  className="min-h-[52px] min-w-0 flex-1 touch-manipulation rounded-xl bg-stone-900 px-4 py-3 text-base font-semibold text-white hover:bg-stone-800 active:scale-[0.99] disabled:opacity-50"
                >
                  {printBusy ? t("pos.order.receiptPrinting") : t("pos.order.receiptPrint")}
                </button>
              ) : null}
              {onKitchenPrint ? (
                <button
                  type="button"
                  disabled={printBusy}
                  onClick={onKitchenPrint}
                  className="min-h-[52px] min-w-0 flex-1 touch-manipulation rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-base font-semibold text-amber-950 hover:bg-amber-100 active:scale-[0.99] disabled:opacity-50"
                >
                  {t("pos.order.receiptPrintKitchen")}
                </button>
              ) : null}
              {onSystemPrint ? (
                <button
                  type="button"
                  disabled={printBusy}
                  onClick={onSystemPrint}
                  className="min-h-[52px] shrink-0 touch-manipulation rounded-xl border border-stone-300 bg-white px-4 py-3 text-base font-semibold text-stone-900 hover:bg-stone-50 active:scale-[0.99] disabled:opacity-50"
                >
                  {t("pos.order.receiptPrintSystem")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
