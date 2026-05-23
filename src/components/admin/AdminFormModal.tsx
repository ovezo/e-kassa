"use client";

import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

type AdminFormModalProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  onSubmit: (e: FormEvent) => void;
  submitLabel: string;
  busy?: boolean;
  wide?: boolean;
};

export function AdminFormModal({
  open,
  title,
  onClose,
  children,
  onSubmit,
  submitLabel,
  busy = false,
  wide = false,
}: AdminFormModalProps) {
  const t = useTranslations();
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, busy]);

  if (!open || !portalReady) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex min-h-dvh items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-form-modal-title"
    >
      <button
        type="button"
        className="absolute inset-0 min-h-dvh bg-stone-900/50"
        aria-label={t("common.close")}
        disabled={busy}
        onClick={onClose}
      />
      <form
        className={`relative z-10 flex max-h-[min(90dvh,800px)] w-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl ${
          wide ? "max-w-2xl" : "max-w-md"
        }`}
        onSubmit={onSubmit}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
          <h2 id="admin-form-modal-title" className="min-w-0 flex-1 text-lg font-semibold text-stone-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-[44px] shrink-0 touch-manipulation rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
          >
            {t("common.close")}
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">{children}</div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-stone-200 bg-stone-50 p-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-4 py-2 text-base text-stone-800 hover:bg-stone-50 disabled:opacity-50"
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] touch-manipulation rounded-xl bg-stone-900 px-4 py-2 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
