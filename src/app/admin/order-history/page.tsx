"use client";

import {
  filterOrders,
  NO_ORDER_FILTERS,
  OrderHistoryFilters,
} from "@/components/admin/OrderHistoryFilters";
import { PageHeader } from "@/components/PageHeader";
import { DaySummaryReceiptView, type DaySummaryData } from "@/components/DaySummaryPrintView";
import { OrderReceiptDialog } from "@/components/pos/OrderReceiptDialog";
import { PosOrderListCard } from "@/components/pos/PosOrderListCard";
import { PosOrderListGrid, PosOrderListGridItem } from "@/components/pos/PosOrderListGrid";
import { usePosOrderListActions } from "@/components/pos/usePosOrderListActions";
import { ReceiptModal } from "@/components/ReceiptModal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrderStatus, OrderType } from "@prisma/client";
import { getBusinessDayRange } from "@/lib/business-day";
import { IS_CLOUD_PANEL } from "@/lib/cloud-panel";
import { unikassaInvoke } from "@/lib/electron-api";
import type { PosOrderListRow } from "@/lib/pos/order-list-row";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import { attachReceiptLogo } from "@/lib/pos/receipt-print-logo";
import { printReceiptSilent, printReceiptSystemDialog } from "@/lib/pos/print-receipt";
import type { ReceiptPrintPayload } from "@/lib/pos/receipt-html";
import { DEFAULT_VENUE_NAME } from "@/lib/pos/venue";
import { readSession } from "@/lib/session";
import { addDays } from "@/lib/stats-period";

const btnAction =
  "min-h-[44px] touch-manipulation rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-base font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50";
const input =
  "min-h-[44px] touch-manipulation rounded-xl border border-stone-300 px-4 py-2 text-base outline-none focus:ring-2 focus:ring-stone-400";

const PAGE_SIZE = 60;
const PRESETS = ["today", "yesterday", "week", "month"] as const;
type DateRange = { startDate: string; endDate: string };

/** Local time in the form a datetime-local input takes. */
function formatDateTimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function presetRanges(): Record<(typeof PRESETS)[number], DateRange> {
  const { start, end } = getBusinessDayRange();
  const range = (from: Date, to: Date): DateRange => ({
    startDate: formatDateTimeLocal(from),
    endDate: formatDateTimeLocal(to),
  });
  return {
    today: range(start, end),
    yesterday: range(addDays(start, -1), start),
    week: range(addDays(start, -((start.getDay() + 6) % 7)), end),
    month: range(addDays(start, 1 - start.getDate()), end),
  };
}

export default function AdminOrderHistoryPage() {
  const t = useTranslations();
  const { locale } = useLocale();
  const [orders, setOrders] = useState<PosOrderListRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [daySummary, setDaySummary] = useState<DaySummaryData | null>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const [settings, setSettings] = useState<Record<string, string> | null>(null);
  const [loading, setLoading] = useState(false);

  const [{ startDate, endDate }, setRange] = useState(() => presetRanges().today);
  const [filters, setFilters] = useState(NO_ORDER_FILTERS);
  const [shown, setShown] = useState(PAGE_SIZE);
  const lastRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++lastRequest.current;
    setError(null);
    const start = new Date(startDate);
    const end = new Date(endDate);
    const invalid =
      // A half-typed year is a valid date in the first centuries.
      !(start.getFullYear() >= 2000 && end.getFullYear() >= 2000)
        ? t("admin.orderHistory.errDate")
        : start >= end
          ? t("admin.orderHistory.errRange")
          : null;
    if (invalid) {
      setOrders([]);
      setLoading(false);
      setError(invalid);
      return;
    }

    setLoading(true);
    try {
      const result = await unikassaInvoke<{ ok: boolean; orders?: PosOrderListRow[]; error?: string }>(
        "orders.listByDateRange",
        {
          startDate: start.toISOString(),
          endDate: end.toISOString(),
        },
      );
      if (request !== lastRequest.current) return;

      if (!result.ok || !result.orders) {
        setOrders([]);
        setError(result.error ?? "Failed to load orders");
        return;
      }

      setOrders(result.orders);
    } catch (e) {
      if (request !== lastRequest.current) return;
      setOrders([]);
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [startDate, endDate, t]);

  const {
    receiptOrderId,
    openReceipt,
    closeReceipt,
    onReceiptOrderUpdated,
    payClose,
    payCloseBusyId,
  } = usePosOrderListActions(load);

  // Waits a moment, because typing a date passes through other valid dates.
  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => void load(), 300);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => setShown(PAGE_SIZE), [startDate, endDate, filters]);

  const visibleOrders = useMemo(() => filterOrders(orders, filters), [orders, filters]);
  const presets = presetRanges();

  const orderTypeLabel = useCallback(
    (type: OrderType) => {
      switch (type) {
        case OrderType.TABLE:
          return t("pos.order.type.table");
        case OrderType.TAKEAWAY_PICKUP:
          return t("pos.order.type.pickup");
        case OrderType.TAKEAWAY_DELIVERY:
          return t("pos.order.type.delivery");
        default:
          return type;
      }
    },
    [t],
  );

  function statusLabel(order: PosOrderListRow): string {
    return order.status === OrderStatus.OPEN
      ? t("pos.history.badgeOpen")
      : t("pos.history.badgeClosed");
  }

  async function openDaySummary() {
    setSummaryBusy(true);
    setError(null);
    try {
      const start = new Date(startDate);
      const end = new Date(endDate);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        setError("Invalid date format");
        return;
      }

      const [result, cfg] = await Promise.all([
        unikassaInvoke<{ ok: boolean; summary?: DaySummaryData; error?: string }>(
          "orders.daySummaryByDateRange",
          {
            startDate: start.toISOString(),
            endDate: end.toISOString(),
            actorUserId: readSession()?.id,
          },
        ),
        unikassaInvoke<Record<string, string>>("settings.getAll"),
      ]);

      if (!result.ok || !result.summary) {
        setError(result.error ?? "Failed to load summary");
        return;
      }

      setDaySummary(result.summary);
      setSettings(cfg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load summary");
    } finally {
      setSummaryBusy(false);
    }
  }

  function buildDaySummaryPrintPayload(): ReceiptPrintPayload | null {
    if (!daySummary || !settings) return null;
    const session = readSession();
    if (!session) return null;

    const lines = daySummary.products.map((p, idx) => ({
      id: `product-${idx}`,
      productName: p.productName,
      qty: p.qty,
      unitPriceTmt: p.totalTmt / p.qty,
      lineTotalTmt: p.totalTmt,
    }));

    let subtotal = daySummary.products.reduce((sum, p) => sum + p.totalTmt, 0);
    const serviceTotal = daySummary.service?.totalTmt ?? 0;
    const deliveryTotal = daySummary.delivery?.totalTmt ?? 0;

    return {
      venueName: settings.venue_name ?? DEFAULT_VENUE_NAME,
      venueAddress: settings.venue_address ?? "",
      cashierName: session.displayName,
      customerLabel: `${t("admin.orderHistory.summaryTitle")} (${daySummary.orderCount} orders)`,
      note: "",
      timestamp: daySummary.businessDayStart,
      orderType: OrderType.TABLE,
      lines,
      totals: {
        subtotalTmt: subtotal,
        serviceFeeTmt: serviceTotal,
        deliveryFeeTmt: deliveryTotal,
        totalTmt: daySummary.dayTotalTmt,
        serviceFeeWaived: false,
        discountTmt: daySummary.discount?.totalTmt ?? 0,
      },
      labels: {
        kassir: t("pos.receipt.print.kassir"),
        musderi: t("pos.receipt.print.musderi"),
        bellik: t("pos.receipt.print.bellik"),
        wagt: t("pos.receipt.print.wagt"),
        sene: t("pos.receipt.print.sene"),
        colProduct: t("pos.receipt.print.colProduct"),
        colQty: t("pos.receipt.print.colQty"),
        colPrice: t("pos.receipt.print.colPrice"),
        colTotal: t("pos.receipt.print.colTotal"),
        grandTotal: t("pos.receipt.print.grandTotal"),
        eltipBerme: t("pos.receipt.print.eltipBerme"),
        hyzmat: t("pos.receipt.print.hyzmat"),
        arzanladys: t("pos.receipt.print.arzanladys"),
        receiptNo: t("pos.receipt.print.receiptNo"),
        footer: settings.receipt_footer ?? t("pos.receipt.print.footer"),
      },
      servicePct: settings.service_fee_percent ?? "10",
    };
  }

  async function handlePrintDaySummary() {
    const payload = buildDaySummaryPrintPayload();
    if (!payload) return;

    setPrintBusy(true);
    setError(null);
    try {
      const res = await printReceiptSilent(await attachReceiptLogo(payload));
      if (!res.ok) {
        setError(
          `${res.error ?? t("pos.order.receiptPrintFailed")} ${t("pos.order.receiptPrintTrySystem")}`,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("pos.order.receiptPrintFailed"));
    } finally {
      setPrintBusy(false);
    }
  }

  async function handleSystemPrintDaySummary() {
    const payload = buildDaySummaryPrintPayload();
    if (!payload) return;

    setError(null);
    const res = printReceiptSystemDialog(await attachReceiptLogo(payload));
    if (!res.ok) setError(res.error ?? t("pos.order.receiptPrintFailed"));
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.orderHistory.title")} backHref="/admin/dashboard" />

      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-lg font-medium text-stone-800">{t("admin.orderHistory.filterTitle")}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => {
            const range = presets[preset];
            const selected = range.startDate === startDate && range.endDate === endDate;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={selected}
                onClick={() => setRange(range)}
                className={`min-h-[44px] touch-manipulation rounded-xl px-4 text-base font-medium ${
                  selected ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-800 hover:bg-stone-200"
                }`}
              >
                {t(`admin.orderHistory.preset.${preset}`)}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1 max-sm:basis-full">
            <label className="text-sm font-medium text-stone-600">
              {t("admin.orderHistory.startDate")}
            </label>
            <input
              type="datetime-local"
              className={input + " mt-1 w-full min-w-0 cursor-pointer max-sm:appearance-none"}
              value={startDate}
              onChange={(e) => setRange({ startDate: e.target.value, endDate })}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.();
                } catch (err) {
                  // Ignore showPicker errors
                }
              }}
            />
          </div>
          <div className="min-w-[200px] flex-1 max-sm:basis-full">
            <label className="text-sm font-medium text-stone-600">
              {t("admin.orderHistory.endDate")}
            </label>
            <input
              type="datetime-local"
              className={input + " mt-1 w-full min-w-0 cursor-pointer max-sm:appearance-none"}
              value={endDate}
              onChange={(e) => setRange({ startDate, endDate: e.target.value })}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.();
                } catch (err) {
                  // Ignore showPicker errors
                }
              }}
            />
          </div>
          <button
            type="button"
            className={`${btnAction} max-sm:flex-1`}
            disabled={summaryBusy || loading || orders.length === 0}
            onClick={() => void openDaySummary()}
          >
            {t("admin.orderHistory.viewSummary")}
          </button>
        </div>
      </div>

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>
      ) : null}

      <div className={`space-y-6 transition-opacity ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
        <OrderHistoryFilters orders={orders} filters={filters} onChange={setFilters} />

        <PosOrderListGrid>
          {visibleOrders.slice(0, shown).map((o) => (
            <PosOrderListGridItem key={o.id}>
              <PosOrderListCard
                order={o}
                locale={locale}
                typeLabel={orderTypeLabel}
                statusLabel={statusLabel(o)}
                t={t}
                showCashier
                onReceipt={() => openReceipt(o.id)}
                onPayClose={
                  !IS_CLOUD_PANEL && o.status === OrderStatus.OPEN
                    ? () => void payClose(o)
                    : undefined
                }
                receiptBusy={receiptOrderId === o.id}
                payCloseBusy={payCloseBusyId === o.id}
              />
            </PosOrderListGridItem>
          ))}
        </PosOrderListGrid>

        {visibleOrders.length > shown ? (
          <button type="button" className={btnAction} onClick={() => setShown(shown + PAGE_SIZE)}>
            {t("admin.orderHistory.showMore", { count: String(visibleOrders.length - shown) })}
          </button>
        ) : null}

        {visibleOrders.length === 0 && !error && !loading ? (
          <p className="text-lg text-stone-500">
            {t(orders.length === 0 ? "admin.orderHistory.empty" : "admin.orderHistory.noMatch")}
          </p>
        ) : null}
      </div>

      <OrderReceiptDialog
        orderId={receiptOrderId}
        onClose={closeReceipt}
        onOrderUpdated={onReceiptOrderUpdated}
      />

      {daySummary ? (
        <ReceiptModal
          open
          onClose={() => setDaySummary(null)}
          title={t("admin.orderHistory.summaryTitle")}
          onPrint={() => void handlePrintDaySummary()}
          onSystemPrint={handleSystemPrintDaySummary}
          printBusy={printBusy}
        >
          <DaySummaryReceiptView
            summary={daySummary}
            t={t}
            locale={locale === "ru" ? "ru-RU" : "en-US"}
          />
        </ReceiptModal>
      ) : null}
    </div>
  );
}
