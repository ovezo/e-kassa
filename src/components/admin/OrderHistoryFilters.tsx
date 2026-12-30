"use client";

import { OrderStatus, OrderType } from "@prisma/client";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import type { PosOrderListRow } from "@/lib/pos/order-list-row";
import { orderTypeKey } from "@/lib/pos/receipt-reprint";
import { sumSales } from "@/lib/pos/restaurant-sales";

export type OrderFilters = {
  status: OrderStatus | null;
  type: OrderType | null;
  cashier: { id: string; displayName: string } | null;
  /** Product or table name. */
  text: string;
};

export const NO_ORDER_FILTERS: OrderFilters = { status: null, type: null, cashier: null, text: "" };

/** Everyone who opened, closed or cancelled the order. */
function orderCashiers(o: PosOrderListRow): { id: string; displayName: string }[] {
  const people = o.openedBy ? [o.openedBy] : [];
  if (o.closedByUserId) people.push({ id: o.closedByUserId, displayName: o.closedByName ?? "—" });
  if (o.cancelledByUserId) {
    people.push({ id: o.cancelledByUserId, displayName: o.cancelledByName ?? "—" });
  }
  return people;
}

export function filterOrders(orders: PosOrderListRow[], filters: OrderFilters): PosOrderListRow[] {
  const text = filters.text.trim().toLocaleLowerCase();
  return orders.filter(
    (o) =>
      (!filters.status || o.status === filters.status) &&
      (!filters.type || o.type === filters.type) &&
      (!filters.cashier || orderCashiers(o).some((c) => c.id === filters.cashier?.id)) &&
      (!text ||
        o.table?.label.toLocaleLowerCase().includes(text) ||
        o.lines.some((l) => l.productName.toLocaleLowerCase().includes(text))),
  );
}

const field =
  "min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 outline-none focus:ring-2 focus:ring-stone-400";

/**
 * Counts and filters for the loaded orders. Each option shows how many orders
 * it would give together with the other filters.
 */
export function OrderHistoryFilters({
  orders,
  filters,
  onChange,
}: {
  orders: PosOrderListRow[];
  filters: OrderFilters;
  onChange: (filters: OrderFilters) => void;
}) {
  const t = useTranslations();
  const matching = (change: Partial<OrderFilters>) => filterOrders(orders, { ...filters, ...change });

  const cashiers = new Map<string, string>();
  if (filters.cashier) cashiers.set(filters.cashier.id, filters.cashier.displayName);
  // Copied names can be older than a rename, so the opener's current name is set last.
  for (const c of orders.flatMap(orderCashiers)) cashiers.set(c.id, c.displayName);
  for (const o of orders) if (o.openedBy) cashiers.set(o.openedBy.id, o.openedBy.displayName);
  const cashierOptions = [...cashiers].sort((a, b) => a[1].localeCompare(b[1]));

  const statuses = [
    { status: null, label: t("admin.orderHistory.allOrders") },
    { status: OrderStatus.CLOSED, label: t("admin.orderHistory.closed") },
    { status: OrderStatus.OPEN, label: t("admin.orderHistory.open") },
    { status: OrderStatus.CANCELLED, label: t("admin.orderHistory.cancelled") },
  ];
  const types = [null, OrderType.TABLE, OrderType.TAKEAWAY_PICKUP, OrderType.TAKEAWAY_DELIVERY];
  const active =
    filters.status !== null || filters.type !== null || filters.cashier !== null || filters.text !== "";

  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-4">
        {statuses.map(({ status, label }) => {
          const rows = matching({ status });
          const selected = filters.status === status;
          // Nobody pays for a cancelled order, so "All" must not add its amount.
          const paid = status ? rows : rows.filter((o) => o.status !== OrderStatus.CANCELLED);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange({ ...filters, status })}
              className={`min-w-0 touch-manipulation rounded-2xl border p-3 text-left sm:p-5 ${
                selected
                  ? "border-transparent bg-[#ffc27a]"
                  : "border-stone-200 bg-white hover:border-stone-400"
              }`}
            >
              <span className="block text-sm text-stone-800">{label}</span>
              <span className="block text-2xl font-bold tabular-nums text-stone-900 sm:text-3xl">
                {rows.length}
              </span>
              <span className="block break-words text-sm tabular-nums text-stone-800">
                {formatTmt(sumSales(paid).revenueTmt)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        {types.map((type) => {
          const selected = filters.type === type;
          return (
            <button
              key={type ?? "all"}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange({ ...filters, type })}
              className={`min-h-[44px] touch-manipulation rounded-xl border px-4 text-base ${
                selected
                  ? "border-stone-900 bg-stone-900 text-white"
                  : "border-stone-300 bg-white text-stone-900 hover:bg-stone-50"
              }`}
            >
              {type ? t(orderTypeKey(type)) : t("admin.orderHistory.allTypes")}{" "}
              <b className="tabular-nums">{matching({ type }).length}</b>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="w-full sm:w-64">
          <select
            aria-label={t("admin.orderHistory.cashier")}
            className={field}
            value={filters.cashier?.id ?? ""}
            onChange={(e) => {
              const id = e.target.value;
              onChange({ ...filters, cashier: id ? { id, displayName: cashiers.get(id) ?? "" } : null });
            }}
          >
            <option value="">{t("admin.orderHistory.allCashiers")}</option>
            {cashierOptions.map(([id, displayName]) => (
              <option key={id} value={id}>
                {displayName} ({matching({ cashier: { id, displayName } }).length})
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-[200px] flex-1">
          <input
            type="search"
            value={filters.text}
            onChange={(e) => onChange({ ...filters, text: e.target.value })}
            placeholder={t("admin.orderHistory.findText")}
            aria-label={t("admin.orderHistory.findText")}
            className={field}
          />
        </div>
        {active ? (
          <button
            type="button"
            onClick={() => onChange(NO_ORDER_FILTERS)}
            className="min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-4 text-base font-medium hover:bg-stone-50"
          >
            {t("admin.orderHistory.clearFilters")}
          </button>
        ) : null}
      </div>
    </section>
  );
}
