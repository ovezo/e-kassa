"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { REPRINT_REASON_MAX_LENGTH } from "@/lib/pos/receipt-reprint";

type ReasonDialogProps = {
  title: string;
  hint: string;
  confirmLabel: string;
  /** Dismiss button; "Cancel" would be unclear where the question is about cancelling. */
  dismissLabel: string;
  /** Quick reasons to tap. */
  presets: string[];
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

/** Asks for a mandatory reason. Mount it only while asking. */
export function ReasonDialog({
  title,
  hint,
  confirmLabel,
  dismissLabel,
  presets,
  onCancel,
  onConfirm,
}: ReasonDialogProps) {
  const t = useTranslations();
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Keep Escape from also closing the receipt window underneath.
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex min-h-dvh items-center justify-center bg-stone-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reason-dialog-title"
    >
      <form
        className="w-full max-w-sm space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed) onConfirm(trimmed);
        }}
      >
        <h2 id="reason-dialog-title" className="text-lg font-semibold text-stone-900">
          {title}
        </h2>
        <p className="text-sm text-stone-600">{hint}</p>
        <div className="flex max-h-[40dvh] flex-wrap gap-2 overflow-y-auto">
          {presets.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => setReason(label)}
              className={`min-h-[44px] touch-manipulation rounded-xl border px-3 py-2 text-sm font-medium ${
                trimmed === label
                  ? "border-stone-900 bg-stone-900 text-white"
                  : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          autoFocus
          value={reason}
          maxLength={REPRINT_REASON_MAX_LENGTH}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("pos.reprint.placeholder")}
          aria-label={t("pos.reprint.placeholder")}
          className="min-h-[48px] w-full rounded-xl border border-stone-300 px-4 py-2 text-base outline-none focus:ring-2 focus:ring-stone-400"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] flex-1 touch-manipulation rounded-xl border border-stone-300 bg-white px-4 py-2 text-base font-medium text-stone-800 hover:bg-stone-50"
          >
            {dismissLabel}
          </button>
          <button
            type="submit"
            disabled={!trimmed}
            className="min-h-[48px] flex-1 touch-manipulation rounded-xl bg-stone-900 px-4 py-2 text-base font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
