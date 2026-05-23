"use client";

import { PageHeader } from "@/components/PageHeader";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { readSession } from "@/lib/session";
import { StockMovementReason, type StockUnit } from "@prisma/client";
import {
  stockBtn,
  stockBtnPrimary,
  stockInput,
  stockInputCompact,
  type StockItemRow,
} from "../stock-ui";

type MovementRow = {
  id: string;
  stockItemId: string;
  delta: number;
  reason: StockMovementReason;
  note: string | null;
  unitCostTmt: number | null;
  packageCount: number | null;
  sizePerUnit: number | null;
  orderLineId: string | null;
  createdAt: string;
  stockItem: { id: string; name: string; unit: StockUnit };
};

const REDUCE_REASONS = [StockMovementReason.SPOILED, StockMovementReason.CORRECTION] as const;

type ReduceReason = (typeof REDUCE_REASONS)[number];

function isPurchaseRow(m: MovementRow): boolean {
  return m.reason === StockMovementReason.PURCHASE && !m.orderLineId;
}

function canDeleteMovement(m: MovementRow): boolean {
  return !m.orderLineId && m.reason !== StockMovementReason.SALE;
}

export function StockHistoryPage() {
  const t = useTranslations();
  const actorId = readSession()?.id;

  const [items, setItems] = useState<StockItemRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [historyFilterId, setHistoryFilterId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<MovementRow | null>(null);
  const [editCount, setEditCount] = useState("");
  const [editSizePerUnit, setEditSizePerUnit] = useState("");
  const [editUnitCost, setEditUnitCost] = useState("");
  const [editNote, setEditNote] = useState("");

  const [reducing, setReducing] = useState<MovementRow | null>(null);
  const [reduceQty, setReduceQty] = useState("");
  const [reduceReason, setReduceReason] = useState<ReduceReason>(StockMovementReason.SPOILED);
  const [reduceNote, setReduceNote] = useState("");

  const loadItems = useCallback(async () => {
    const list = await unikassaInvoke<StockItemRow[]>("stock.items.list", {});
    setItems(list);
  }, []);

  const loadMovements = useCallback(async (stockItemId?: string) => {
    const list = await unikassaInvoke<MovementRow[]>("stock.movements.list", {
      stockItemId: stockItemId || undefined,
      limit: 200,
    });
    setMovements(list);
  }, []);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      await loadItems();
      await loadMovements(historyFilterId || undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.stock.errLoad"));
    }
  }, [loadItems, loadMovements, historyFilterId, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function unitLabel(unit: StockUnit): string {
    return t(`admin.stock.unit.${unit}`);
  }

  function reasonLabel(reason: StockMovementReason): string {
    return t(`admin.stock.reason.${reason}`);
  }

  function movementBreakdown(m: MovementRow): string | null {
    if (m.packageCount == null || m.sizePerUnit == null) return null;
    return t("admin.stock.historyBreakdown", {
      count: String(m.packageCount),
      size: String(m.sizePerUnit),
      unit: unitLabel(m.stockItem.unit),
    });
  }

  function openEdit(m: MovementRow) {
    setEditing(m);
    setEditCount(String(m.packageCount ?? 1));
    setEditSizePerUnit(String(m.sizePerUnit ?? Math.abs(m.delta)));
    setEditUnitCost(String(m.unitCostTmt ?? ""));
    setEditNote(m.note ?? "");
    setError(null);
  }

  function closeEdit() {
    setEditing(null);
  }

  function openReduce(m: MovementRow) {
    setReducing(m);
    setReduceQty("");
    setReduceReason(StockMovementReason.SPOILED);
    setReduceNote("");
    setError(null);
  }

  function closeReduce() {
    setReducing(null);
  }

  async function saveEdit(ev: FormEvent) {
    ev.preventDefault();
    if (!editing) return;
    const packageCount = Number(editCount);
    const sizePerUnit = Number(editSizePerUnit);
    const unitCostTmt = Number(editUnitCost);
    if (!Number.isFinite(packageCount) || packageCount < 1 || !Number.isInteger(packageCount)) {
      setError(t("admin.stock.errCount"));
      return;
    }
    if (!Number.isFinite(sizePerUnit) || sizePerUnit <= 0) {
      setError(t("admin.stock.errQty"));
      return;
    }
    if (!Number.isFinite(unitCostTmt) || unitCostTmt <= 0) {
      setError(t("admin.stock.errCost"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("stock.movement.update", {
        id: editing.id,
        packageCount,
        sizePerUnit,
        unitCostTmt,
        note: editNote.trim() || null,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? t("admin.stock.errUpdateMovement"));
      else {
        closeEdit();
        await refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.stock.errUpdateMovement"));
    } finally {
      setBusy(false);
    }
  }

  async function saveReduce(ev: FormEvent) {
    ev.preventDefault();
    if (!reducing) return;
    const quantity = Number(reduceQty);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError(t("admin.stock.errQty"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("stock.adjust", {
        stockItemId: reducing.stockItemId,
        quantity,
        reason: reduceReason,
        note: reduceNote.trim() || undefined,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? t("admin.stock.errAdjust"));
      else {
        closeReduce();
        await refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.stock.errAdjust"));
    } finally {
      setBusy(false);
    }
  }

  async function deleteMovement(id: string) {
    if (!confirm(t("admin.stock.confirmDeleteMovement"))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>(
        "stock.movement.delete",
        { id, actorUserId: actorId },
      );
      if (!res.ok) setError(res.error ?? t("admin.stock.errDelete"));
      else await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.stock.errDelete"));
    } finally {
      setBusy(false);
    }
  }

  const modalOpen = editing != null || reducing != null;

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.stock.historyTitle")} backHref="/admin/stock" />

      {error && !modalOpen ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>
      ) : null}

      <section className="space-y-4">
        <div className="max-w-md">
          <label className="text-sm font-medium text-stone-600">{t("admin.stock.filterItem")}</label>
          <select
            className={stockInput}
            value={historyFilterId}
            onChange={(e) => setHistoryFilterId(e.target.value)}
          >
            <option value="">{t("admin.stock.filterAll")}</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </div>
        <ul className="space-y-2">
          {movements.map((m) => {
            const breakdown = movementBreakdown(m);
            return (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm"
              >
                <div>
                  <span className="font-medium text-stone-900">{m.stockItem.name}</span>
                  <span className="ml-2 text-stone-600">{reasonLabel(m.reason)}</span>
                  <span className={"ml-2 tabular-nums font-medium"+(m.delta < 0 ? " text-red-600" : m.delta > 0 ? " text-green-600" : "")}>
                    {m.delta > 0 ? "+" : ""}
                    {m.delta} {unitLabel(m.stockItem.unit)}
                  </span>
                  {breakdown ? (
                    <p className="text-stone-500">{breakdown}</p>
                  ) : null}
                  {m.unitCostTmt != null ? (
                    <span className="ml-2 text-stone-500">@ {formatTmt(m.unitCostTmt)}</span>
                  ) : null}
                  {m.note ? <p className="text-stone-500">{m.note}</p> : null}
                  <p className="text-xs text-stone-400">{new Date(m.createdAt).toLocaleString()}</p>
                </div>
                {isPurchaseRow(m) || canDeleteMovement(m) ? (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {isPurchaseRow(m) ? (
                      <>
                        <button
                          type="button"
                          className={stockBtn}
                          disabled={busy}
                          onClick={() => openEdit(m)}
                        >
                          {t("common.edit")}
                        </button>
                        <button
                          type="button"
                          className={stockBtn}
                          disabled={busy}
                          onClick={() => openReduce(m)}
                        >
                          {t("admin.stock.reduce")}
                        </button>
                      </>
                    ) : null}
                    {canDeleteMovement(m) ? (
                      <button
                        type="button"
                        className={stockBtn}
                        disabled={busy}
                        onClick={() => void deleteMovement(m.id)}
                      >
                        {t("common.delete")}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {movements.length === 0 ? (
          <p className="text-stone-500">{t("admin.stock.emptyHistory")}</p>
        ) : null}
      </section>

      {editing ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-purchase-title"
        >
          <form
            onSubmit={(ev) => void saveEdit(ev)}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-purchase-title" className="text-lg font-semibold text-stone-900">
              {t("admin.stock.editPurchaseTitle")}
            </h2>
            <p className="mt-1 text-sm text-stone-600">{editing.stockItem.name}</p>

            {error ? (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
            ) : null}

            <div className="mt-4 space-y-4">
              <div>
                <label className="text-sm font-medium text-stone-600">
                  {t("admin.stock.receiveCount")}
                </label>
                <input
                  type="number"
                  step={1}
                  min={1}
                  required
                  className={stockInputCompact}
                  value={editCount}
                  disabled={busy}
                  onChange={(e) => setEditCount(e.target.value)}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-stone-600">
                  {t("admin.stock.receivePerItem", {
                    unit: unitLabel(editing.stockItem.unit),
                  })}
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.0001}
                  required
                  className={stockInputCompact}
                  value={editSizePerUnit}
                  disabled={busy}
                  onChange={(e) => setEditSizePerUnit(e.target.value)}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-stone-600">
                  {t("admin.stock.receiveCostShort")}
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.0001}
                  required
                  className={stockInputCompact}
                  value={editUnitCost}
                  disabled={busy}
                  onChange={(e) => setEditUnitCost(e.target.value)}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-stone-600">
                  {t("admin.stock.noteOptional")}
                </label>
                <input
                  className={stockInputCompact}
                  value={editNote}
                  disabled={busy}
                  onChange={(e) => setEditNote(e.target.value)}
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" className={stockBtn} disabled={busy} onClick={closeEdit}>
                {t("common.cancel")}
              </button>
              <button type="submit" className={stockBtnPrimary} disabled={busy}>
                {t("common.save")}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {reducing ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reduce-stock-title"
        >
          <form
            onSubmit={(ev) => void saveReduce(ev)}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="reduce-stock-title" className="text-lg font-semibold text-stone-900">
              {t("admin.stock.reduceTitle")}
            </h2>
            <p className="mt-1 text-sm text-stone-600">{reducing.stockItem.name}</p>

            {error ? (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
            ) : null}

            <div className="mt-4 space-y-4">
              <div>
                <label className="text-sm font-medium text-stone-600">
                  {t("admin.stock.adjustQty")} ({unitLabel(reducing.stockItem.unit)})
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.0001}
                  required
                  className={stockInputCompact}
                  value={reduceQty}
                  disabled={busy}
                  onChange={(e) => setReduceQty(e.target.value)}
                />
              </div>
              <div>
                <span className="text-sm font-medium text-stone-600">
                  {t("admin.stock.adjustReason")}
                </span>
                <div className="mt-2 flex gap-2" role="group" aria-label={t("admin.stock.adjustReason")}>
                  {REDUCE_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={busy}
                      onClick={() => setReduceReason(r)}
                      className={`min-h-[44px] flex-1 touch-manipulation rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                        reduceReason === r
                          ? "bg-stone-900 text-white"
                          : "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
                      }`}
                    >
                      {reasonLabel(r)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-stone-600">
                  {t("admin.stock.noteOptional")}
                </label>
                <input
                  className={stockInputCompact}
                  value={reduceNote}
                  disabled={busy}
                  onChange={(e) => setReduceNote(e.target.value)}
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" className={stockBtn} disabled={busy} onClick={closeReduce}>
                {t("common.cancel")}
              </button>
              <button type="submit" className={stockBtnPrimary} disabled={busy}>
                {t("admin.stock.reduceSubmit")}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
