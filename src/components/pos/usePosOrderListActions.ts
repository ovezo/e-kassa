"use client";

import { OrderStatus } from "@prisma/client";
import { useCallback, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import type { PosOrderListRow } from "@/lib/pos/order-list-row";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { readSession } from "@/lib/session";

export function usePosOrderListActions(onOrdersChange: () => void | Promise<void>) {
  const t = useTranslations();
  const session = readSession();
  const [receiptOrderId, setReceiptOrderId] = useState<string | null>(null);
  const [payCloseBusyId, setPayCloseBusyId] = useState<string | null>(null);

  const openReceipt = useCallback((orderId: string) => {
    setReceiptOrderId(orderId);
  }, []);

  const closeReceipt = useCallback(() => {
    setReceiptOrderId(null);
  }, []);

  const payClose = useCallback(
    async (order: PosOrderListRow) => {
      if (!session || order.status !== OrderStatus.OPEN) return;
      if (!confirm(t("pos.order.closeConfirm", { total: formatTmt(order.totalTmt) }))) return;

      setPayCloseBusyId(order.id);
      try {
        const res = await unikassaInvoke<{ ok: boolean; error?: string }>("orders.close", {
          orderId: order.id,
          actorUserId: session.id,
        });
        if (!res.ok) {
          alert(res.error ?? "Close failed");
          return;
        }
        await onOrdersChange();
      } catch (e) {
        alert(e instanceof Error ? e.message : "Close failed");
      } finally {
        setPayCloseBusyId(null);
      }
    },
    [session, t, onOrdersChange],
  );

  const notifyReceiptOrderUpdated = useCallback(() => {
    void onOrdersChange();
  }, [onOrdersChange]);

  return {
    session,
    receiptOrderId,
    openReceipt,
    closeReceipt,
    onReceiptOrderUpdated: notifyReceiptOrderUpdated,
    payClose,
    payCloseBusyId,
    isAdmin: session?.role === "ADMIN",
  };
}
