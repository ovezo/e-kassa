"use client";

import { useState } from "react";
import { ReceiptModal } from "@/components/ReceiptModal";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import type { WaiterRow } from "@/lib/pos/waiter";
import { WaiterPicker } from "./WaiterPicker";

/** Who serves the table, with a way to correct it while the order is open. */
export function OrderWaiterRow({
  name,
  selectedId,
  waiters,
  editable,
  busy,
  onPick,
}: {
  name: string | null;
  selectedId: string | null;
  waiters: WaiterRow[];
  editable: boolean;
  busy: boolean;
  onPick: (waiterId: string) => void;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const canPick = editable && waiters.length > 0;
  if (!name && !canPick) return null;

  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-4 py-2 sm:px-5">
      <span className="min-w-0 break-words text-sm text-stone-600">
        {t("pos.waiter.label")}: <span className="font-semibold text-stone-900">{name ?? "—"}</span>
      </span>
      {canPick ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => setOpen(true)}
          className="min-h-[44px] shrink-0 touch-manipulation rounded-xl px-2 text-sm font-medium text-amber-900 underline disabled:opacity-50"
        >
          {t(name ? "pos.waiter.change" : "pos.waiter.pick")}
        </button>
      ) : null}
      {open ? (
        <ReceiptModal open onClose={() => setOpen(false)} title={t("pos.waiter.title")}>
          <WaiterPicker
            waiters={waiters}
            selectedId={selectedId}
            onPick={(id) => {
              setOpen(false);
              if (id !== selectedId) onPick(id);
            }}
          />
        </ReceiptModal>
      ) : null}
    </div>
  );
}
