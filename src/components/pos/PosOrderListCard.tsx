"use client";

import Link from "next/link";
import { OrderStatus, OrderType } from "@prisma/client";
import { IS_CLOUD_PANEL } from "@/lib/cloud-panel";
import { formatOrderListDateTime } from "@/lib/format-datetime";
import { formatTmt } from "@/lib/format-money";
import { formatOrderCardItemsSummary } from "@/lib/pos/order-items-summary";
import type { PosOrderListRow } from "@/lib/pos/order-list-row";
import { OrderTypeIcon, orderTypeIconWrapClass } from "./order-type-icons";
import { posBtnPrimary, posBtnReceipt } from "./pos-order-buttons";

export type PosOrderListCardProps = {
  order: PosOrderListRow;
  locale: string;
  typeLabel: (type: OrderType) => string;
  statusLabel: string;
  t: (key: string, params?: Record<string, string>) => string;
  onReceipt: () => void;
  onPayClose?: () => void;
  receiptBusy?: boolean;
  payCloseBusy?: boolean;
  showCashier?: boolean;
};

export function PosOrderListCard({
  order,
  locale,
  typeLabel,
  statusLabel,
  t,
  onReceipt,
  onPayClose,
  receiptBusy = false,
  payCloseBusy = false,
  showCashier = false,
}: PosOrderListCardProps) {
  const hasLines = order.lines.length > 0;
  const isOpen = order.status === OrderStatus.OPEN;
  const dateLabel = formatOrderListDateTime(order.openedAt, locale);
  const actionsBusy = receiptBusy || payCloseBusy;
  const orderAriaLabel = order.table
    ? `${typeLabel(order.type)} · ${order.table.label}`
    : typeLabel(order.type);

  return (
    <article className={`relative flex h-full min-h-[160px] w-full min-w-0 flex-col rounded-2xl border border-stone-200 shadow-sm transition-colors hover:border-amber-300 ${isOpen ? "bg-white" : "bg-gray-100"}`}>
      {isOpen && !IS_CLOUD_PANEL ? (
        <Link
          href={`/pos/order?id=${order.id}`}
          aria-label={orderAriaLabel}
          className="absolute inset-0 z-10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2"
        />
      ) : (
        <button
          type="button"
          onClick={onReceipt}
          aria-label={t("pos.order.printReceiptFull")}
          className="absolute inset-0 z-10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col p-5 pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 text-stone-900">
            <OrderTypeIcon type={order.type} className="h-5 w-5" />
            <span className="min-w-0 truncate text-lg font-semibold leading-snug">
              {order.type === OrderType.TABLE ? order.table?.label : typeLabel(order.type)}
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            <span
              className={
                isOpen
                  ? "rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950"
                  : "rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-800"
              }
            >
              {statusLabel}
            </span>
          </div>
        </div>
        <p className="mt-2 min-w-0 text-sm text-stone-600 line-clamp-2">
          {formatOrderCardItemsSummary(order.lines, t)}
        </p>
        {showCashier && order.openedBy ? (
          <p className="mt-1 truncate text-sm text-stone-500">{order.openedBy.displayName}</p>
        ) : null}
        <div className="mt-auto pt-2 flex items-end justify-between">
          <p className="text-xl font-bold text-stone-900">{formatTmt(order.totalTmt)}</p>
          <span className="text-xs tabular-nums text-stone-500 mb-1">{dateLabel}</span>
        </div>
      </div>

      <div className="relative z-20 mt-auto flex w-full min-w-0 items-stretch gap-2 border-t border-stone-100 p-4">
        <button
          type="button"
          className={`${posBtnReceipt} min-w-0`}
          disabled={!hasLines || actionsBusy}
          onClick={onReceipt}
        >
          <span className="truncate">
            {receiptBusy ? t("common.loading") : t("pos.order.printReceiptFull")}
          </span>
        </button>
        {onPayClose ? (
          <button
            type="button"
            className={`${posBtnPrimary} min-w-0`}
            disabled={!hasLines || actionsBusy}
            onClick={onPayClose}
          >
            <span className="truncate">
              {payCloseBusy ? t("common.loading") : t("pos.order.payClose")}
            </span>
          </button>
        ) : null}
      </div>
    </article>
  );
}
