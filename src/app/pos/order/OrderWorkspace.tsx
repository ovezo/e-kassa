"use client";

import { OrderStatus, OrderType } from "@prisma/client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { EditableOrderReceiptView } from "@/components/EditableOrderReceiptView";
import { OrderReceiptView } from "@/components/OrderReceiptView";
import { PageHeader } from "@/components/PageHeader";
import { ReceiptModal } from "@/components/ReceiptModal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StockAlertBanner, type StockAlertItem } from "@/components/stock/StockAlertBanner";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import {
  calcReceiptTotals,
  receiptLinesForFull,
  type ReceiptLine,
  type ReceiptTotals,
} from "@/lib/pos/receipt-print";
import { DeliveryFeeRow } from "@/components/pos/DeliveryFeeRow";
import { DiscountRow } from "@/components/pos/DiscountRow";
import { OrderWaiterRow } from "@/components/pos/OrderWaiterRow";
import { ReasonDialog } from "@/components/pos/ReasonDialog";
import { ReprintReasonDialog } from "@/components/pos/ReprintReasonDialog";
import { ServiceFeeRow } from "@/components/pos/ServiceFeeRow";
import { useOrderReceiptPrint } from "@/components/pos/useOrderReceiptPrint";
import { DELIVERY_FEE_STEP_TMT } from "@/lib/pos/delivery-fee";
import type { DiscountType } from "@/lib/pos/discount";
import { reasonPresets } from "@/lib/pos/reason-presets";
import {
  buildReceiptPrintPayload,
  receiptCustomerLabel,
  receiptPrintLabels,
} from "@/lib/pos/receipt-print-payload";
import { parseReceiptTemplate, RECEIPT_TEMPLATE_SETTING } from "@/lib/pos/receipt-template";
import { fetchActiveWaiters, type WaiterRow } from "@/lib/pos/waiter";
import { DEFAULT_VENUE_NAME } from "@/lib/pos/venue";
import { readSession } from "@/lib/session";
import { productImageDisplayUrl } from "@/lib/product-image-url";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

const btn =
  "min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-3 py-2 text-base font-medium text-stone-800 hover:bg-stone-50 active:scale-[0.99] disabled:opacity-50";
const btnPrimary =
  "min-h-[52px] w-full touch-manipulation rounded-xl bg-stone-900 px-4 py-3 text-base font-semibold text-white hover:bg-stone-800 active:scale-[0.99] disabled:opacity-50";
const btnReceipt =
  "min-h-[48px] flex-1 touch-manipulation rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-base font-medium text-amber-950 hover:bg-amber-100 active:scale-[0.99] disabled:opacity-50";
const btnBack =
  "flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center self-center rounded-xl border border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100 active:scale-[0.99]";
const btnDanger =
  "min-h-[44px] touch-manipulation rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-800 hover:bg-red-50";

type OrderLine = {
  id: string;
  productId: string | null;
  productName: string;
  unitPriceTmt: number;
  qty: number;
  lineTotalTmt: number;
};

type OrderDetail = {
  id: string;
  type: OrderType;
  status: OrderStatus;
  openedAt: string;
  closedAt: string | null;
  closedByName: string | null;
  tableId: string | null;
  table: { id: string; label: string } | null;
  lines: OrderLine[];
  subtotalTmt: number;
  serviceFeeTmt: number;
  serviceFeeWaived: boolean;
  deliveryFeeTmt: number;
  discountType: DiscountType | null;
  discountValue: number;
  discountTmt: number;
  totalTmt: number;
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledByName: string | null;
  openedBy: { id: string; displayName: string };
  waiter: { id: string; name: string } | null;
};

type CategoryRow = { id: string; name: string; sortOrder: number; active: boolean };
type ProductRow = {
  id: string;
  name: string;
  priceTmt: number;
  categoryId: string;
  active: boolean;
  sortOrder: number;
  imageUrl: string | null;
};

function ProductMenuImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={src}
      alt=""
      className="h-[72px] w-[72px] shrink-0 rounded-xl border border-stone-100 bg-stone-50 object-cover"
      onError={() => setFailed(true)}
    />
  );
}

function ProductTile({
  product,
  disabled,
  onAdd,
}: {
  product: ProductRow;
  disabled: boolean;
  onAdd: (id: string) => void;
}) {
  const imageSrc = productImageDisplayUrl(product.imageUrl);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onAdd(product.id)}
      className="flex min-h-[96px] w-full touch-manipulation flex-row items-stretch justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3 text-left shadow-sm transition hover:border-amber-300 hover:shadow active:scale-[0.98] disabled:opacity-50"
    >
      <div className="flex min-w-0 flex-1 flex-col items-start justify-between">
        <span className="font-semibold leading-snug text-stone-900">{product.name}</span>
        <span className="mt-2 text-sm text-stone-600">{formatTmt(product.priceTmt)}</span>
      </div>
      {imageSrc ? <ProductMenuImage src={imageSrc} /> : null}
    </button>
  );
}

export function OrderWorkspace() {
  const router = useRouter();
  const search = useSearchParams();
  const session = readSession();
  const t = useTranslations();

  const initialOrderId = useRef(search.get("id"));
  const initialPendingType = useRef(search.get("type") as OrderType | null);
  const initialPendingTableId = useRef(search.get("tableId"));
  const initialPendingWaiterId = useRef(search.get("waiterId"));
  
  const [pendingOrderContext, setPendingOrderContext] = useState<{
    type: OrderType;
    tableId: string | null;
    waiterId: string | null;
  } | null>(
    initialPendingType.current
      ? {
          type: initialPendingType.current,
          tableId: initialPendingTableId.current,
          waiterId: initialPendingWaiterId.current,
        }
      : null
  );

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

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [waiters, setWaiters] = useState<WaiterRow[]>([]);
  const [settings, setSettings] = useState<Record<string, string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askingCancelReason, setAskingCancelReason] = useState(false);
  const [stockWarnings, setStockWarnings] = useState<StockAlertItem[]>([]);
  const [venueName, setVenueName] = useState(DEFAULT_VENUE_NAME);
  const [printJob, setPrintJob] = useState<{
    allLines: ReceiptLine[];
    omittedLineIds: string[];
    editable: boolean;
    /** Frozen totals for read-only (closed) receipt preview. */
    totals?: ReceiptTotals;
  } | null>(null);
  const {
    printBusy,
    printError,
    askingReason,
    printCustomer,
    printCancelSlip,
    printKitchen,
    cancelReason,
    confirmReason,
    resetPrint,
  } = useOrderReceiptPrint(order?.id ?? null, buildPrintPayload);
  const prevEffectiveOrderIdRef = useRef<string | null | undefined>(undefined);

  const storeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const categoriesSorted = useMemo(
    () =>
      [...categories].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
      ),
    [categories],
  );

  const productsByCategory = useMemo(() => {
    const m = new Map<string, ProductRow[]>();
    for (const p of storeProducts) {
      const arr = m.get(p.categoryId) ?? [];
      arr.push(p);
      m.set(p.categoryId, arr);
    }
    for (const list of m.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    }
    return m;
  }, [storeProducts]);

  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);

  const categoriesWithProducts = useMemo(
    () => categoriesSorted.filter((c) => (productsByCategory.get(c.id) ?? []).length > 0),
    [categoriesSorted, productsByCategory],
  );

  useEffect(() => {
    if (categoriesWithProducts.length === 0) {
      setActiveCategoryId(null);
      return;
    }
    setActiveCategoryId((prev) =>
      prev && categoriesWithProducts.some((c) => c.id === prev)
        ? prev
        : categoriesWithProducts[0].id,
    );
  }, [categoriesWithProducts]);

  const loadCatalog = useCallback(async () => {
    const [cats, prods, cfg, activeWaiters] = await Promise.all([
      unikassaInvoke<CategoryRow[]>("categories.list"),
      unikassaInvoke<ProductRow[]>("products.list", {}),
      unikassaInvoke<Record<string, string>>("settings.getAll"),
      fetchActiveWaiters(),
    ]);
    setWaiters(activeWaiters);
    setCategories(cats.filter((c) => c.active));
    setProducts(prods);
    setSettings(cfg);
    setVenueName(cfg.venue_name ?? DEFAULT_VENUE_NAME);
  }, []);

  useEffect(() => {
    const orderId = initialOrderId.current;
    const pendingType = initialPendingType.current;

    if (!orderId && !pendingType) {
      setLoading(false);
      setOrder(null);
      return;
    }

    setLoading(true);
    setError(null);
    void (async () => {
      try {
        if (orderId) {
          const [o] = await Promise.all([
            unikassaInvoke<{ ok: true; order: OrderDetail } | { ok: false; error: string }>(
              "orders.get",
              { id: orderId }
            ),
            loadCatalog(),
          ]);
          if (!o.ok) {
            setError(o.error ?? "Order not found");
            setOrder(null);
          } else {
            setOrder(o.order);
          }
        } else {
          await loadCatalog();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    })();
  }, [loadCatalog]);

  const handleLeaveToOpen = useCallback(async () => {
    router.push("/pos/open");
  }, [router]);

  const viewOrder = order;
  const closeCancelReason = useCallback(() => setAskingCancelReason(false), []);

  useEffect(() => {
    const current = order?.id ?? null;
    const prev = prevEffectiveOrderIdRef.current;

    if (prev !== undefined) {
      const switchedOrder =
        prev !== null && current !== null && prev !== current;
      const leftOrder = prev !== null && current === null;
      if (switchedOrder || leftOrder) {
        setPrintJob(null);
      }
    }

    prevEffectiveOrderIdRef.current = current;
  }, [order?.id]);

  const canAddFromMenu = !!session && (order?.status === OrderStatus.OPEN || !!pendingOrderContext);

  const orderIsOpen = order?.status === OrderStatus.OPEN;
  const orderIsCancelled = order?.status === OrderStatus.CANCELLED;

  const receiptVisibleLines = useMemo(() => {
    if (!printJob) return [];
    return printJob.allLines.filter((l) => !printJob.omittedLineIds.includes(l.id));
  }, [printJob]);

  const receiptDisplayTotals = useMemo((): ReceiptTotals | null => {
    if (!printJob || !viewOrder) return null;
    if (!printJob.editable && printJob.totals) return printJob.totals;
    const pct = Number.parseFloat(settings?.service_fee_percent ?? "10");
    return calcReceiptTotals(viewOrder.type, receiptVisibleLines, {
      serviceFeePercent: Number.isFinite(pct) ? pct : 10,
      fullDeliveryFeeTmt: viewOrder.deliveryFeeTmt,
      includeDelivery: true,
      serviceFeeWaived: viewOrder.serviceFeeWaived,
      discountType: viewOrder.discountType,
      discountValue: viewOrder.discountValue,
    });
  }, [printJob, viewOrder, receiptVisibleLines, settings]);

  async function toggleServiceFeeWaived() {
    if (!order || !session || !orderIsOpen || viewOrder?.type !== OrderType.TABLE) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; order?: OrderDetail; error?: string }>(
        "orders.setServiceFeeWaived",
        {
          orderId: order.id,
          waived: !viewOrder.serviceFeeWaived,
          actorUserId: session.id,
        },
      );
      if (!res.ok || !res.order) setError(res.error ?? "Update failed");
      else setOrder(res.order);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  /** Before the first item there is no order yet, so the choice waits for it. */
  async function pickWaiter(waiterId: string) {
    if (!session) return;
    if (!order) {
      setPendingOrderContext((c) => (c ? { ...c, waiterId } : c));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; order?: OrderDetail; error?: string }>(
        "orders.setWaiter",
        { orderId: order.id, waiterId, actorUserId: session.id },
      );
      if (!res.ok || !res.order) setError(res.error ?? "Update failed");
      else setOrder(res.order);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function adjustDeliveryFee(delta: number) {
    if (!order || !session || !orderIsOpen || viewOrder?.type !== OrderType.TAKEAWAY_DELIVERY) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; order?: OrderDetail; error?: string }>(
        "orders.adjustDeliveryFee",
        { orderId: order.id, delta, actorUserId: session.id },
      );
      if (!res.ok || !res.order) setError(res.error ?? "Update failed");
      else setOrder(res.order);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function setDiscount(type: DiscountType | null, value: number) {
    if (!order || !session || !orderIsOpen) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; order?: OrderDetail; error?: string }>(
        "orders.setDiscount",
        { orderId: order.id, type, value, actorUserId: session.id },
      );
      if (!res.ok || !res.order) setError(res.error ?? "Update failed");
      else setOrder(res.order);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function addProduct(productId: string) {
    if (!session) return;
    setBusy(true);
    setError(null);
    setStockWarnings([]);
    try {
      if (order) {
        if (!canAddFromMenu) return;
        const res = await unikassaInvoke<{
          ok: boolean;
          order?: OrderDetail;
          stockWarnings?: StockAlertItem[];
          error?: string;
        }>("orders.addLine", { orderId: order.id, productId, qty: 1, actorUserId: session.id });
        if (!res.ok || !res.order) setError(res.error ?? "Could not add item");
        else {
          setOrder(res.order);
          setStockWarnings(res.stockWarnings ?? []);
        }
      } else if (pendingOrderContext) {
        const res = await unikassaInvoke<{
          ok: boolean;
          order?: OrderDetail;
          stockWarnings?: StockAlertItem[];
          error?: string;
        }>("orders.createWithLine", {
          type: pendingOrderContext.type,
          tableId: pendingOrderContext.tableId,
          waiterId: pendingOrderContext.waiterId,
          productId,
          qty: 1,
          actorUserId: session.id,
        });
        if (!res.ok || !res.order) {
          setError(res.error ?? "Could not create order");
          return;
        }
        setOrder(res.order);
        setPendingOrderContext(null);
        setStockWarnings(res.stockWarnings ?? []);
        window.history.replaceState(
          null,
          "",
          `/pos/order?id=${encodeURIComponent(res.order.id)}`
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function setQty(lineId: string, qty: number) {
    if (!order || !session || !orderIsOpen) return;
    setBusy(true);
    setError(null);
    setStockWarnings([]);
    try {
      const res = await unikassaInvoke<{
        ok: boolean;
        order?: OrderDetail;
        stockWarnings?: StockAlertItem[];
        error?: string;
      }>("orders.updateLineQty", { orderId: order.id, lineId, qty, actorUserId: session.id });
      if (!res.ok || !res.order) setError(res.error ?? "Update failed");
      else {
        setOrder(res.order);
        setStockWarnings(res.stockWarnings ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function removeLine(lineId: string) {
    if (!order || !session || !orderIsOpen) return;
    
    const isLastLine = order.lines.length === 1;
    
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; order?: OrderDetail; error?: string }>(
        "orders.removeLine",
        { orderId: order.id, lineId, actorUserId: session.id },
      );
      if (!res.ok || !res.order) {
        setError(res.error ?? "Remove failed");
        return;
      }
      setOrder(res.order);
      
      if (isLastLine) {
        const orderType = order.type;
        const tableId = order.tableId;
        const waiterId = order.waiter?.id ?? null;
        
        const deleteRes = await unikassaInvoke<{ ok: boolean; discarded?: boolean; error?: string }>(
          "orders.discardIfEmpty",
          { orderId: order.id, actorUserId: session.id }
        );
        
        if (deleteRes.ok && deleteRes.discarded) {
          setOrder(null);
          setPendingOrderContext({ type: orderType, tableId, waiterId });
          
          const params = new URLSearchParams({ type: orderType });
          if (tableId) params.set("tableId", tableId);
          if (waiterId) params.set("waiterId", waiterId);
          window.history.replaceState(null, "", `/pos/order?${params.toString()}`);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function closeOrder() {
    if (!order || !session || !orderIsOpen) return;
    if (!confirm(t("pos.order.closeConfirm", { total: formatTmt(order.totalTmt) }))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; order?: OrderDetail; error?: string }>(
        "orders.close",
        { orderId: order.id, actorUserId: session.id },
      );
      if (!res.ok || !res.order) setError(res.error ?? "Close failed");
      else {
        setOrder(res.order);
        router.push("/pos/history");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  /** Cancels for good, then shows the slip to print. */
  async function cancelOrder(reason: string) {
    setAskingCancelReason(false);
    if (!order || !session || !orderIsOpen) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; order?: OrderDetail; error?: string }>(
        "orders.cancel",
        { orderId: order.id, reason, actorUserId: session.id },
      );
      if (!res.ok || !res.order) setError(res.error ?? "Cancel failed");
      else {
        setOrder(res.order);
        showFinalReceipt(res.order);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  function closeReceiptModal() {
    setPrintJob(null);
    resetPrint();
    if (orderIsCancelled) router.push("/pos/open");
  }

  /** Receipt of an order that can no longer change. */
  function showFinalReceipt(o: OrderDetail) {
    setPrintJob({
      allLines: receiptLinesForFull(o.lines),
      omittedLineIds: [],
      editable: false,
      totals: {
        subtotalTmt: o.subtotalTmt,
        serviceFeeTmt: o.serviceFeeTmt,
        deliveryFeeTmt: o.deliveryFeeTmt,
        totalTmt: o.totalTmt,
        serviceFeeWaived: o.serviceFeeWaived,
        discountTmt: o.discountTmt,
        discountPercent: o.discountType === "PERCENT" ? o.discountValue : undefined,
      },
    });
  }

  if (!order && !pendingOrderContext) {
    return (
      <div className="space-y-4">
        <PageHeader title={t("pos.order.title")} backHref="/pos/open" />
        <p className="text-stone-600">{t("pos.order.none")}</p>
        <Link href="/pos/create" className="text-amber-900 underline">
          {t("pos.order.createLink")}
        </Link>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="space-y-4">
        <PageHeader title={t("pos.order.title")} backHref="/pos/open" />
        <p className="text-stone-600">{t("pos.order.needLogin")}</p>
        <Link href="/login" className="text-amber-900 underline">
          {t("pos.order.loginLink")}
        </Link>
      </div>
    );
  }

  if (loading) {
    return <p className="text-lg text-stone-500">{t("pos.order.loading")}</p>;
  }

  if (initialOrderId.current && error && !order) {
    return (
      <div className="space-y-4">
        <PageHeader title={t("pos.order.title")} backHref="/pos/open" />
        <p className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>
        <Link href="/pos/open" className={btn}>
          {t("pos.nav.openOrders")}
        </Link>
      </div>
    );
  }

  const mockOrderForPending = pendingOrderContext && !order ? {
    id: "",
    type: pendingOrderContext.type,
    status: OrderStatus.OPEN,
    openedAt: new Date().toISOString(),
    closedAt: null,
    closedByName: null,
    tableId: pendingOrderContext.tableId,
    table: null,
    lines: [],
    subtotalTmt: 0,
    serviceFeeTmt: 0,
    serviceFeeWaived: false,
    deliveryFeeTmt: 0,
    discountType: null,
    discountValue: 0,
    discountTmt: 0,
    totalTmt: 0,
    cancelledAt: null,
    cancelReason: null,
    cancelledByName: null,
    openedBy: { id: session?.id ?? "", displayName: session?.displayName ?? "" },
    waiter: waiters.find((w) => w.id === pendingOrderContext.waiterId) ?? null,
  } as OrderDetail : null;

  if (!viewOrder && !mockOrderForPending) return null;

  const displayOrder = viewOrder ?? mockOrderForPending;
  if (!displayOrder) return null;

  const servicePct = settings?.service_fee_percent ?? "10";
  function showReceipt() {
    if (!viewOrder || viewOrder.lines.length === 0 || !orderIsOpen) return;
    setPrintJob({
      allLines: receiptLinesForFull(viewOrder.lines),
      omittedLineIds: [],
      editable: true,
    });
  }

  function toggleLineOnReceipt(lineId: string) {
    setPrintJob((j) => {
      if (!j?.editable) return j;
      const omitted = j.omittedLineIds.includes(lineId)
        ? j.omittedLineIds.filter((id) => id !== lineId)
        : [...j.omittedLineIds, lineId];
      return { ...j, omittedLineIds: omitted };
    });
  }

  function resetReceiptLines() {
    setPrintJob((j) => (j?.editable ? { ...j, omittedLineIds: [] } : j));
  }

  function buildPrintPayload() {
    if (!printJob || !order || !viewOrder || !receiptDisplayTotals || !session) return null;
    const labels = receiptPrintLabels(t);
    labels.footer = settings?.receipt_footer ?? labels.footer;
    return buildReceiptPrintPayload({
      venueName,
      venueAddress: settings?.venue_address ?? "",
      cashierName: order.cancelledByName ?? session.displayName,
      customerLabel: receiptCustomerLabel(
        viewOrder.type,
        orderTypeLabel(viewOrder.type),
        viewOrder.table?.label ?? null,
      ),
      timestamp: order.cancelledAt ?? order.openedAt,
      orderType: viewOrder.type,
      lines: receiptVisibleLines,
      totals: receiptDisplayTotals,
      labels,
      servicePct,
      cancelReason: order.cancelReason ?? undefined,
      template: parseReceiptTemplate(settings?.[RECEIPT_TEMPLATE_SETTING]),
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden print:min-h-0 print:overflow-visible print:gap-2">
      {error ? (
        <p className="shrink-0 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-950 print:hidden">{error}</p>
      ) : null}
      <StockAlertBanner items={stockWarnings} />

      <div className="flex min-h-0 flex-1 flex-row gap-0 overflow-hidden rounded-2xl border border-stone-200 bg-stone-50/50 print:hidden">
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-r border-stone-200 p-4 sm:p-5">
          <div className="flex shrink-0 items-stretch gap-2 border-b border-stone-200 pb-3">
            <button
              type="button"
              className={btnBack}
              aria-label={t("common.back")}
              onClick={() => void handleLeaveToOpen()}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
            <div className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain">
              <div className="flex w-max gap-1.5 pr-1">
                {categoriesWithProducts.map((cat) => {
                  const active = cat.id === activeCategoryId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`shrink-0 touch-manipulation rounded-xl border px-4 py-2.5 text-base font-semibold transition active:scale-[0.99] ${
                        active
                          ? "border-stone-900 bg-stone-900 text-white shadow-sm"
                          : "border-stone-200 bg-white text-stone-800 hover:border-amber-300 hover:bg-amber-50/60"
                      }`}
                      onClick={() => setActiveCategoryId(cat.id)}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-4">
            {activeCategoryId ? (
              <div className="grid grid-cols-4 gap-3">
                {(productsByCategory.get(activeCategoryId) ?? []).map((p) => (
                  <ProductTile
                    key={p.id}
                    product={p}
                    disabled={busy || !canAddFromMenu}
                    onAdd={() => void addProduct(p.id)}
                  />
                ))}
              </div>
            ) : null}
          </div>
        </section>

        <aside className="flex h-full min-h-0 w-[min(100%,300px)] min-w-[300px] shrink-0 flex-col self-stretch border-l border-stone-200 bg-white">
          {displayOrder.type === OrderType.TABLE ? (
            <OrderWaiterRow
              name={displayOrder.waiter?.name ?? null}
              selectedId={displayOrder.waiter?.id ?? null}
              waiters={waiters}
              editable={displayOrder.status === OrderStatus.OPEN}
              busy={busy}
              onPick={(waiterId) => void pickWaiter(waiterId)}
            />
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-5">
            <ul className="divide-y divide-stone-100">
              {displayOrder.lines.length === 0 ? (
                <li className="py-8 text-center text-stone-500">{t("pos.order.cartEmpty")}</li>
              ) : (
                displayOrder.lines.map((line) => (
                  <li key={line.id} className="py-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 font-medium leading-snug text-stone-900">
                        {line.productName}
                      </span>
                      <span className="shrink-0 text-base font-semibold text-stone-900">
                        {formatTmt(line.lineTotalTmt)}
                      </span>
                    </div>
                    {/* <p className="mt-0.5 text-sm text-stone-500">
                      {formatTmt(line.unitPriceTmt)} {t("pos.order.each")}
                    </p> */}
                    {orderIsOpen ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy || line.qty <= 1}
                          className={btn}
                          aria-label={t("pos.order.ariaDecrease")}
                          onClick={() => void setQty(line.id, line.qty - 1)}
                        >
                          −
                        </button>
                        <span className="min-w-[2.5rem] text-center text-lg font-semibold tabular-nums">
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          disabled={busy || line.qty >= 99}
                          className={btn}
                          aria-label={t("pos.order.ariaIncrease")}
                          onClick={() => void setQty(line.id, line.qty + 1)}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={`${btnDanger} ml-auto`}
                          onClick={() => void removeLine(line.id)}
                        >
                          {t("pos.order.remove")}
                        </button>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-stone-600">
                        {t("pos.order.qtyLabel")} {line.qty}
                      </p>
                    )}
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="shrink-0 space-y-2 border-t border-stone-200 bg-stone-50/80 px-4 py-4 sm:px-5">
            <dl className="space-y-1.5 text-sm">
              {displayOrder.type !== OrderType.TAKEAWAY_PICKUP ? (
                <div className="flex justify-between text-stone-600">
                  <dt>{t("pos.order.subtotal")}</dt>
                  <dd className="font-medium text-stone-900">{formatTmt(displayOrder.subtotalTmt)}</dd>
                </div>
              ) : null}
              {displayOrder.type === OrderType.TABLE ? (
                <ServiceFeeRow
                  servicePct={servicePct}
                  serviceFeeTmt={displayOrder.serviceFeeTmt}
                  waived={displayOrder.serviceFeeWaived}
                  editable={orderIsOpen && !!order}
                  toggleDisabled={busy}
                  onToggle={() => void toggleServiceFeeWaived()}
                  t={t}
                />
              ) : null}
              {displayOrder.type === OrderType.TAKEAWAY_DELIVERY ? (
                <DeliveryFeeRow
                  deliveryFeeTmt={displayOrder.deliveryFeeTmt}
                  editable={orderIsOpen && !!order}
                  disabled={busy}
                  onDecrease={() => void adjustDeliveryFee(-DELIVERY_FEE_STEP_TMT)}
                  onIncrease={() => void adjustDeliveryFee(DELIVERY_FEE_STEP_TMT)}
                  t={t}
                />
              ) : null}
              <DiscountRow
                discountTmt={displayOrder.discountTmt}
                discountPercent={
                  displayOrder.discountType === "PERCENT" ? displayOrder.discountValue : undefined
                }
                t={t}
              />
              <div className="flex justify-between text-base font-bold text-stone-900">
                <dt>{t("pos.order.total")}</dt>
                <dd>{formatTmt(displayOrder.totalTmt)}</dd>
              </div>
            </dl>
          </div>

          <div className="shrink-0 border-t border-stone-200 bg-white p-4 sm:p-5 sm:pt-4">
            {displayOrder.status === OrderStatus.OPEN ? (
              <>
                <div className="flex gap-2">
                  {order && viewOrder ? (
                    <button
                      type="button"
                      disabled={busy || displayOrder.lines.length === 0}
                      className={`${btnReceipt} flex-1`}
                      onClick={() => showReceipt()}
                    >
                      {t("pos.order.printReceiptFull")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy || displayOrder.lines.length === 0}
                    className={`${btnPrimary} ${order && viewOrder ? "flex-1" : "w-full"}`}
                    onClick={() => void closeOrder()}
                  >
                    {t("pos.order.payClose")}
                  </button>
                </div>
                {order && displayOrder.lines.length > 0 ? (
                  <button
                    type="button"
                    disabled={busy}
                    className={`${btnDanger} mt-2 w-full disabled:opacity-50`}
                    onClick={() => setAskingCancelReason(true)}
                  >
                    {t("pos.cancel.button")}
                  </button>
                ) : null}
              </>
            ) : (
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  if (order) showFinalReceipt(order);
                }}
              >
                {t("pos.order.printReceipt")}
              </button>
            )}
          </div>
        </aside>
      </div>

      {askingCancelReason ? (
        <ReasonDialog
          title={t("pos.cancel.title")}
          hint={t("pos.cancel.hint")}
          confirmLabel={t("pos.cancel.button")}
          dismissLabel={t("common.back")}
          presets={reasonPresets("cancel", settings ?? {}, t)}
          onCancel={closeCancelReason}
          onConfirm={(reason) => void cancelOrder(reason)}
        />
      ) : null}

      {printJob && order?.id && receiptDisplayTotals ? (
        <ReceiptModal
          open
          onClose={closeReceiptModal}
          title={t("pos.order.printReceipt")}
          onReset={
            printJob.editable && printJob.omittedLineIds.length > 0 ? resetReceiptLines : undefined
          }
          onPrint={() => void (orderIsCancelled ? printCancelSlip("direct") : printCustomer("direct"))}
          onKitchenPrint={orderIsCancelled ? undefined : () => void printKitchen()}
          onSystemPrint={() =>
            void (orderIsCancelled ? printCancelSlip("system") : printCustomer("system"))
          }
          printBusy={printBusy}
          printError={printError}
        >
          {printJob.editable ? (
            <EditableOrderReceiptView
              venueName={venueName}
              orderId={order.id}
              orderType={order.type}
              tableLabel={order.table?.label ?? null}
              timestamp={order.openedAt}
              allLines={printJob.allLines}
              omittedLineIds={printJob.omittedLineIds}
              totals={receiptDisplayTotals}
              orderTypeLabel={orderTypeLabel}
              servicePct={servicePct}
              onToggleLine={toggleLineOnReceipt}
              onToggleServiceFee={() => void toggleServiceFeeWaived()}
              onDecreaseDeliveryFee={() => void adjustDeliveryFee(-DELIVERY_FEE_STEP_TMT)}
              onIncreaseDeliveryFee={() => void adjustDeliveryFee(DELIVERY_FEE_STEP_TMT)}
              discountType={order.discountType}
              discountValue={order.discountValue}
              discountBusy={busy}
              onDiscountChange={(type, value) => void setDiscount(type, value)}
              t={t}
            />
          ) : (
            <OrderReceiptView
              venueName={venueName}
              orderId={order.id}
              orderType={order.type}
              tableLabel={order.table?.label ?? null}
              timestamp={order.cancelledAt ?? order.closedAt ?? order.openedAt}
              lines={receiptVisibleLines}
              totals={receiptDisplayTotals}
              orderTypeLabel={orderTypeLabel}
              servicePct={servicePct}
              people={order}
              cancelReason={order.cancelReason}
              t={t}
            />
          )}
          {askingReason ? (
            <ReprintReasonDialog onCancel={cancelReason} onConfirm={confirmReason} />
          ) : null}
        </ReceiptModal>
      ) : null}
    </div>
  );
}
