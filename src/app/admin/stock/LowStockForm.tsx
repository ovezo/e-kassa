"use client";

import { useState, type FormEvent } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { readSession } from "@/lib/session";
import { parseLowStockThreshold } from "@/lib/stock-level";
import { stockBtn, stockInputCompact, type StockItemRow } from "./stock-ui";

/** Changes at which quantity an existing item starts to alert. */
export function LowStockForm({
  item,
  onSaved,
}: {
  item: Pick<StockItemRow, "id" | "unit" | "lowStockThreshold">;
  onSaved: () => void;
}) {
  const t = useTranslations();
  const [value, setValue] = useState(String(item.lowStockThreshold ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const lowStockThreshold = parseLowStockThreshold(value);
    if (lowStockThreshold === undefined) {
      setError(t("admin.stock.errQty"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("stock.items.update", {
        id: item.id,
        lowStockThreshold,
        actorUserId: readSession()?.id,
      });
      if (res.ok) {
        onSaved();
        return;
      }
      setError(res.error ?? t("admin.stock.errSaveAlert"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.stock.errSaveAlert"));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={(ev) => void save(ev)} className="mt-5 border-t border-stone-200 pt-4">
      <label htmlFor="low-stock-threshold" className="text-sm font-medium text-stone-600">
        {t("admin.stock.alertAt", { unit: t(`admin.stock.unit.${item.unit}`) })}
      </label>
      <div className="flex items-end gap-2">
        <input
          id="low-stock-threshold"
          type="number"
          inputMode="decimal"
          step="any"
          min={0}
          className={stockInputCompact}
          placeholder={t("admin.stock.alertOff")}
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit" className={`${stockBtn} min-h-[48px] shrink-0`} disabled={busy}>
          {t("common.save")}
        </button>
      </div>
      {error ? <p className="mt-2 text-sm text-red-800">{error}</p> : null}
    </form>
  );
}
