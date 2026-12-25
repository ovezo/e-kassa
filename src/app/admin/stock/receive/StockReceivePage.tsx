"use client";

import { PageHeader } from "@/components/PageHeader";
import {
  findStockItemByName,
  StockItemCombobox,
} from "@/components/admin/StockItemCombobox";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { readSession } from "@/lib/session";
import { parseLowStockThreshold } from "@/lib/stock-level";
import type { StockUnit } from "@prisma/client";
import {
  stockBtn,
  stockBtnPrimary,
  stockInputCompact,
  STOCK_UNITS,
  type StockItemRow,
} from "../stock-ui";

type DraftLine = {
  id: string;
  stockItemId?: string;
  name: string;
  unit: StockUnit;
  packageCount: number;
  sizePerUnit: number;
  quantity: number;
  unitCostTmt: number;
  note: string | null;
  lowStockThreshold: number | null;
};

export function StockReceivePage() {
  const t = useTranslations();
  const router = useRouter();
  const actorId = readSession()?.id;

  const [items, setItems] = useState<StockItemRow[]>([]);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [nameInput, setNameInput] = useState("");
  const [newItemUnit, setNewItemUnit] = useState<StockUnit>("PC");
  const [packageCount, setPackageCount] = useState("1");
  const [sizePerUnit, setSizePerUnit] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [note, setNote] = useState("");
  const [alertAt, setAlertAt] = useState("");

  const loadItems = useCallback(async () => {
    const list = await unikassaInvoke<StockItemRow[]>("stock.items.list", {});
    setItems(list);
  }, []);

  useEffect(() => {
    void loadItems().catch(() => setItems([]));
  }, [loadItems]);

  const matchedItem = useMemo(
    () => findStockItemByName(items, nameInput),
    [items, nameInput],
  );

  function applyReceiveDefaults(item: StockItemRow) {
    // A line of this item that waits in the list may have changed the level already.
    const pending = draft.findLast((l) => l.stockItemId === item.id);
    setAlertAt(String((pending ?? item).lowStockThreshold ?? ""));
    if (item.lastUnitCostTmt != null) {
      setUnitCost(String(item.lastUnitCostTmt));
    }
    if (item.lastSizePerUnit != null) {
      setSizePerUnit(String(item.lastSizePerUnit));
    }
    if (item.lastPackageCount != null) {
      setPackageCount(String(item.lastPackageCount));
    }
    if (item.lastReceiveNote) {
      setNote(item.lastReceiveNote);
    }
  }

  function onPickItem(item: StockItemRow) {
    applyReceiveDefaults(item);
  }

  useEffect(() => {
    if (matchedItem) {
      applyReceiveDefaults(matchedItem);
    }
  }, [matchedItem?.id]);

  function unitLabel(unit: StockUnit): string {
    return t(`admin.stock.unit.${unit}`);
  }

  function formatLineQty(line: DraftLine): string {
    if (line.packageCount === 1) {
      return `${line.quantity} ${unitLabel(line.unit)}`;
    }
    return `${line.packageCount} × ${line.sizePerUnit} ${unitLabel(line.unit)} (= ${line.quantity})`;
  }

  function resetForm() {
    setNameInput("");
    setNewItemUnit("PC");
    setPackageCount("1");
    setSizePerUnit("");
    setUnitCost("");
    setNote("");
    setAlertAt("");
  }

  function addToDraft(ev: FormEvent) {
    ev.preventDefault();
    setError(null);

    const count = Number(packageCount);
    const perUnit = Number(sizePerUnit);
    const unitCostTmt = Number(unitCost);
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setError(t("admin.stock.errSelectItem"));
      return;
    }
    const existing = findStockItemByName(items, trimmedName);
    if (!Number.isFinite(count) || count < 1 || !Number.isInteger(count)) {
      setError(t("admin.stock.errCount"));
      return;
    }
    if (!Number.isFinite(perUnit) || perUnit <= 0) {
      setError(t("admin.stock.errQty"));
      return;
    }
    if (!Number.isFinite(unitCostTmt) || unitCostTmt <= 0) {
      setError(t("admin.stock.errCost"));
      return;
    }

    const lowStockThreshold = parseLowStockThreshold(alertAt);
    if (lowStockThreshold === undefined) {
      setError(t("admin.stock.errQty"));
      return;
    }

    const quantity = Math.round(count * perUnit * 10000) / 10000;
    const noteTrimmed = note.trim() || null;

    const base = {
      id: crypto.randomUUID(),
      packageCount: count,
      sizePerUnit: perUnit,
      quantity,
      unitCostTmt,
      note: noteTrimmed,
      lowStockThreshold,
    };

    const line: DraftLine = existing
      ? {
          ...base,
          stockItemId: existing.id,
          name: existing.name,
          unit: existing.unit,
        }
      : {
          ...base,
          name: trimmedName,
          unit: newItemUnit,
        };

    setDraft((d) => [...d, line]);
    resetForm();
  }

  function removeDraft(id: string) {
    setDraft((d) => d.filter((l) => l.id !== id));
  }

  async function commitAll() {
    if (draft.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("stock.receiveBatch", {
        lines: draft.map((l) => ({
          ...(l.stockItemId
            ? { stockItemId: l.stockItemId }
            : { newItem: { name: l.name, unit: l.unit } }),
          quantity: l.quantity,
          unitCostTmt: l.unitCostTmt,
          packageCount: l.packageCount,
          sizePerUnit: l.sizePerUnit,
          note: l.note ?? undefined,
          lowStockThreshold: l.lowStockThreshold,
        })),
        actorUserId: actorId,
      });
      if (!res.ok) {
        setError(res.error ?? t("admin.stock.errReceive"));
        return;
      }
      router.push("/admin/stock");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.stock.errReceive"));
    } finally {
      setBusy(false);
    }
  }

  const unitForLabel = matchedItem?.unit ?? newItemUnit;

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.stock.receiveTitle")} backHref="/admin/stock" />

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>
      ) : null}

      <form
        onSubmit={addToDraft}
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
      >
        <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap lg:flex-nowrap">
          <div className="col-span-2 min-w-[200px] sm:flex-[2]">
            <label className="text-sm font-medium text-stone-600">{t("admin.stock.colName")}</label>
            <StockItemCombobox
              items={items}
              value={nameInput}
              onValueChange={setNameInput}
              onSelectItem={onPickItem}
              disabled={busy}
            />
          </div>
          <div className="sm:w-16 sm:shrink-0">
            <label className="text-sm font-medium text-stone-600">{t("admin.stock.colUnit")}</label>
            {matchedItem ? (
              <p className={`${stockInputCompact} flex items-center bg-stone-50 text-stone-700`}>
                {unitLabel(matchedItem.unit)}
              </p>
            ) : (
              <select
                className={stockInputCompact}
                value={newItemUnit}
                disabled={busy}
                onChange={(e) => setNewItemUnit(e.target.value as StockUnit)}
              >
                {STOCK_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {unitLabel(u)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="sm:w-24 sm:shrink-0">
            <label className="text-sm font-medium text-stone-600">
              {t("admin.stock.receivePerItem", { unit: unitLabel(unitForLabel) })}
            </label>
            <input
              type="number"
              step="any"
              min={0.0001}
              required
              className={stockInputCompact}
              value={sizePerUnit}
              disabled={busy}
              onChange={(e) => setSizePerUnit(e.target.value)}
            />
          </div>
          <div className="sm:w-20 sm:shrink-0">
            <label className="text-sm font-medium text-stone-600">{t("admin.stock.receiveCount")}</label>
            <input
              type="number"
              step={1}
              min={1}
              required
              className={stockInputCompact}
              value={packageCount}
              disabled={busy}
              onChange={(e) => setPackageCount(e.target.value)}
            />
          </div>
          <div className="sm:w-32 sm:shrink-0">
            <label className="text-sm font-medium text-stone-600">{t("admin.stock.receiveCostShort")}</label>
            <input
              type="number"
              step="0.01"
              min={0.01}
              required
              className={stockInputCompact}
              value={unitCost}
              disabled={busy || !nameInput.trim()}
              placeholder={nameInput.trim() ? undefined : "—"}
              onChange={(e) => setUnitCost(e.target.value)}
            />
          </div>
          <div className="col-span-2 sm:w-40 sm:shrink-0">
            <label htmlFor="receive-alert-at" className="text-sm font-medium text-stone-600">
              {t("admin.stock.alertAt", { unit: unitLabel(unitForLabel) })}
            </label>
            <input
              id="receive-alert-at"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              className={stockInputCompact}
              placeholder={t("admin.stock.alertOff")}
              value={alertAt}
              disabled={busy}
              onChange={(e) => setAlertAt(e.target.value)}
            />
          </div>
          <div className="col-span-2 w-full sm:max-w-[250px] sm:shrink-0">
            <label className="text-sm font-medium text-stone-600">{t("admin.stock.noteOptional")}</label>
            <input
              className={stockInputCompact}
              value={note}
              disabled={busy}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <button type="submit" className={`${stockBtn} col-span-2 shrink-0 self-end`} disabled={busy}>
            {t("admin.stock.addToDraft")}
          </button>
        </div>
      </form>

      {draft.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-stone-800">{t("admin.stock.draftTitle")}</h2>
          <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white shadow-sm md:hidden">
            {draft.map((line) => (
              <li key={line.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words font-medium text-stone-900">{line.name}</p>
                  <p className="text-sm tabular-nums text-stone-600">
                    {formatLineQty(line)} · {formatTmt(line.unitCostTmt)}
                  </p>
                  {line.note ? <p className="break-words text-sm text-stone-500">{line.note}</p> : null}
                </div>
                <button
                  type="button"
                  className={`${stockBtn} shrink-0`}
                  disabled={busy}
                  onClick={() => removeDraft(line.id)}
                >
                  {t("common.delete")}
                </button>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm md:block">
            <table className="w-full min-w-[560px] text-left text-base">
              <thead className="border-b border-stone-200 bg-stone-50 text-sm font-medium text-stone-600">
                <tr>
                  <th className="px-4 py-3">{t("admin.stock.colName")}</th>
                  <th className="px-4 py-3">{t("admin.stock.colQty")}</th>
                  <th className="px-4 py-3">{t("admin.stock.colLastCost")}</th>
                  <th className="px-4 py-3">{t("admin.stock.noteOptional")}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {draft.map((line) => (
                  <tr key={line.id} className="border-b border-stone-100">
                    <td className="px-4 py-3 font-medium">{line.name}</td>
                    <td className="px-4 py-3 tabular-nums">{formatLineQty(line)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatTmt(line.unitCostTmt)}</td>
                    <td className="px-4 py-3 text-stone-600">{line.note ?? "—"}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className={stockBtn}
                        disabled={busy}
                        onClick={() => removeDraft(line.id)}
                      >
                        {t("common.delete")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className={`${stockBtnPrimary} max-sm:w-full`}
            disabled={busy}
            onClick={() => void commitAll()}
          >
            {t("admin.stock.commitAll")}
          </button>
        </section>
      ) : null}
    </div>
  );
}
