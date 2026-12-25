"use client";

import { useState, type FormEvent } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { readSession } from "@/lib/session";
import { StockMovementReason } from "@prisma/client";
import { LowStockForm } from "./LowStockForm";
import { stockBtn, stockBtnPrimary, stockInputCompact, type StockItemRow } from "./stock-ui";

const REDUCE_REASONS = [
  StockMovementReason.EXPIRED,
  StockMovementReason.SPOILED,
  StockMovementReason.CORRECTION,
] as const;

type ReduceReason = (typeof REDUCE_REASONS)[number];

export function ReduceStockModal({
  item,
  onClose,
  onDone,
}: {
  item: Pick<StockItemRow, "id" | "name" | "unit" | "quantityOnHand" | "lowStockThreshold">;
  onClose: () => void;
  /** Called after the reduction or the alert level is saved. */
  onDone: () => void;
}) {
  const t = useTranslations();
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState<ReduceReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unit = t(`admin.stock.unit.${item.unit}`);
  const quantity = Number(qty);
  const validQty = qty !== "" && Number.isFinite(quantity) && quantity > 0;
  const remaining = validQty
    ? Math.round((item.quantityOnHand - quantity) * 10000) / 10000
    : null;

  async function save(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    if (!validQty) {
      setError(t("admin.stock.errQty"));
      return;
    }
    if (!reason) {
      setError(t("admin.stock.errReason"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("stock.adjust", {
        stockItemId: item.id,
        quantity,
        reason,
        note: note.trim() || undefined,
        actorUserId: readSession()?.id,
      });
      if (res.ok) {
        onDone();
        return;
      }
      setError(res.error ?? t("admin.stock.errAdjust"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.stock.errAdjust"));
    }
    setBusy(false);
  }

  return (
    <div
      className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reduce-stock-title"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:p-6">
        <form onSubmit={(ev) => void save(ev)}>
          <h2 id="reduce-stock-title" className="text-lg font-semibold text-stone-900">
            {t("admin.stock.reduceTitle")}
          </h2>
          <p className="mt-1 break-words text-base font-medium text-stone-900">{item.name}</p>
          <p className="text-sm tabular-nums text-stone-600">
            {t("admin.stock.colQty")}: {item.quantityOnHand} {unit}
          </p>

          {error ? (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
          ) : null}

          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="reduce-stock-qty" className="text-sm font-medium text-stone-600">
                {t("admin.stock.adjustQty")} ({unit})
              </label>
              <input
                id="reduce-stock-qty"
                type="number"
                inputMode="decimal"
                step="any"
                min={0.0001}
                required
                autoFocus
                className={stockInputCompact}
                value={qty}
                disabled={busy}
                onChange={(e) => setQty(e.target.value)}
              />
              {remaining != null ? (
                <p
                  className={`mt-1 text-sm tabular-nums ${
                    remaining < 0 ? "font-medium text-red-700" : "text-stone-600"
                  }`}
                >
                  {t("admin.stock.remaining")}: {remaining} {unit}
                </p>
              ) : null}
            </div>
            <div>
              <span className="text-sm font-medium text-stone-600">
                {t("admin.stock.adjustReason")}
              </span>
              <div
                className="mt-2 flex flex-wrap gap-2"
                role="group"
                aria-label={t("admin.stock.adjustReason")}
              >
                {REDUCE_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={busy}
                    aria-pressed={reason === r}
                    onClick={() => {
                      setReason(r);
                      setError(null);
                    }}
                    className={`min-h-[44px] flex-1 touch-manipulation whitespace-nowrap rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                      reason === r
                        ? "border-stone-900 bg-stone-900 text-white"
                        : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
                    }`}
                  >
                    {t(`admin.stock.reason.${r}`)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="reduce-stock-note" className="text-sm font-medium text-stone-600">
                {t("admin.stock.noteOptional")}
              </label>
              <input
                id="reduce-stock-note"
                className={stockInputCompact}
                maxLength={500}
                value={note}
                disabled={busy}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" className={stockBtn} disabled={busy} onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button type="submit" className={stockBtnPrimary} disabled={busy}>
              {t("admin.stock.reduceSubmit")}
            </button>
          </div>
        </form>
        <LowStockForm item={item} onSaved={onDone} />
      </div>
    </div>
  );
}
