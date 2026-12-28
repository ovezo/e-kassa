"use client";

import { useCallback, useRef, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { printReceiptSilent, printReceiptSystemDialog } from "@/lib/pos/print-receipt";
import type { ReceiptPrintPayload } from "@/lib/pos/receipt-html";
import { attachReceiptLogo } from "@/lib/pos/receipt-print-logo";
import { readSession } from "@/lib/session";

type PrintMethod = "direct" | "system";

/**
 * Printing for one order's receipt window: kitchen ticket, cancel slip, customer receipt,
 * and the mandatory reason once the customer receipt was printed as often as its order type allows.
 */
export function useOrderReceiptPrint(
  orderId: string | null,
  buildPayload: () => ReceiptPrintPayload | null,
) {
  const t = useTranslations();
  const [printBusy, setPrintBusy] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  /** Set while the cashier is being asked for a reprint reason. */
  const [askReasonFor, setAskReasonFor] = useState<PrintMethod | null>(null);
  const busyRef = useRef(false);

  async function run(job: (payload: ReceiptPrintPayload) => Promise<void>) {
    const payload = buildPayload();
    if (!payload || payload.lines.length === 0 || busyRef.current) return;
    busyRef.current = true;
    setPrintBusy(true);
    setPrintError(null);
    try {
      await job(payload);
    } catch (e) {
      setPrintError(e instanceof Error ? e.message : t("pos.order.receiptPrintFailed"));
    } finally {
      busyRef.current = false;
      setPrintBusy(false);
    }
  }

  async function send(method: PrintMethod, payload: ReceiptPrintPayload): Promise<boolean> {
    const res =
      method === "direct" ? await printReceiptSilent(payload) : printReceiptSystemDialog(payload);
    if (res.ok) return true;
    const message = res.error ?? t("pos.order.receiptPrintFailed");
    setPrintError(
      method === "direct" ? `${message} ${t("pos.order.receiptPrintTrySystem")}` : message,
    );
    return false;
  }

  /** Shows the number of the customer receipt it takes back, if one was printed. */
  function printCancelSlip(method: PrintMethod) {
    return run(async (payload) => {
      const printed = await unikassaInvoke<
        { ok: true; receiptNo: number | null } | { ok: false; error: string }
      >("orders.printedReceiptNo", { orderId });
      if (!printed.ok) {
        setPrintError(printed.error);
        return;
      }
      await send(
        method,
        await attachReceiptLogo({ ...payload, receiptNo: printed.receiptNo ?? undefined }),
      );
    });
  }

  function printCustomer(method: PrintMethod, reason?: string) {
    return run(async (payload) => {
      const session = readSession();
      if (!orderId || !session) return;

      const prepared = await unikassaInvoke<
        { ok: true; receiptNo: number; needsReason: boolean } | { ok: false; error: string }
      >("orders.prepareReceiptPrint", { orderId });
      if (!prepared.ok) {
        setPrintError(prepared.error);
        return;
      }
      if (prepared.needsReason && !reason) {
        setAskReasonFor(method);
        return;
      }

      const withLogo = await attachReceiptLogo({ ...payload, receiptNo: prepared.receiptNo });
      if (!(await send(method, withLogo))) return;

      const saved = await unikassaInvoke<{ ok: boolean; error?: string }>(
        "orders.recordReceiptPrint",
        {
          orderId,
          actorUserId: session.id,
          method,
          totalTmt: payload.totals.totalTmt,
          lineIds: payload.lines.map((l) => l.id),
          reason,
        },
      );
      if (!saved.ok) setPrintError(`${t("pos.reprint.saveFailed")} ${saved.error ?? ""}`);
    });
  }

  function printKitchen() {
    return run(async (payload) => {
      const session = readSession();
      if (!orderId || !session) return;
      const ticket: ReceiptPrintPayload = { ...payload, kitchen: true };
      const res = await printReceiptSilent(ticket);
      if (!res.ok) {
        // No thermal printer: let the user pick one, as the System button does.
        const fallback = printReceiptSystemDialog(ticket);
        if (!fallback.ok) {
          setPrintError(fallback.error);
          return;
        }
      }
      const saved = await unikassaInvoke<{ ok: boolean; error?: string }>(
        "orders.recordKitchenPrint",
        { orderId, actorUserId: session.id, lineIds: payload.lines.map((l) => l.id) },
      );
      if (!saved.ok) setPrintError(`${t("pos.kitchen.saveFailed")} ${saved.error ?? ""}`);
    });
  }

  const cancelReason = useCallback(() => setAskReasonFor(null), []);

  function confirmReason(reason: string) {
    const method = askReasonFor;
    setAskReasonFor(null);
    if (method) void printCustomer(method, reason);
  }

  const resetPrint = useCallback(() => {
    setAskReasonFor(null);
    setPrintError(null);
  }, []);

  return {
    printBusy,
    printError,
    askingReason: askReasonFor !== null,
    printCustomer,
    printCancelSlip,
    printKitchen,
    cancelReason,
    confirmReason,
    resetPrint,
  };
}
