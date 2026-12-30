"use client";

import { formatOrderListDateTime } from "@/lib/format-datetime";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import type { OrderPeopleFields } from "@/lib/pos/order-list-row";

/** The waiter, who opened the order and who closed or cancelled it, with the times. */
export function OrderPeople({ order }: { order: OrderPeopleFields }) {
  const t = useTranslations();
  const { locale } = useLocale();
  const steps = [{ key: "pos.order.openedBy", name: order.openedBy?.displayName, at: order.openedAt }];
  if (order.waiter) steps.unshift({ key: "pos.waiter.label", name: order.waiter.name, at: "" });
  if (order.status === "CLOSED") {
    steps.push({ key: "pos.order.closedBy", name: order.closedByName ?? undefined, at: order.closedAt ?? "" });
  }
  if (order.status === "CANCELLED") {
    steps.push({
      key: "pos.order.cancelledBy",
      name: order.cancelledByName ?? undefined,
      at: order.cancelledAt ?? "",
    });
  }
  return (
    <ul className="text-sm text-stone-600">
      {steps.map((s) => (
        <li key={s.key} className="flex flex-wrap justify-between gap-x-2">
          <span className="min-w-0 break-words">
            {t(s.key)}: <span className="font-medium text-stone-900">{s.name ?? "—"}</span>
          </span>
          {s.at ? (
            <span className="shrink-0 text-xs leading-5 tabular-nums text-stone-500">
              {formatOrderListDateTime(s.at, locale)}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
