import { OrderType } from "@prisma/client";
import { formatReceiptPrintedAt } from "../format-datetime";
import { formatReceiptAmount } from "../format-money";
import type { ReceiptPrintPayload } from "./receipt-html";
import { escapeHtml, RECEIPT_PAGE_CSS } from "./receipt-html-shared";

/** Printed in Russian whatever the app language is, as on the venue's original slip. */
const TEXT = {
  table: "СТОЛ",
  order: "ЗАКАЗ",
  pickup: "СОБОЙ",
  delivery: "ДОСТАВКА",
  waiter: "ОФИЦИАНТ",
  receiptNo: "ЧЕК №",
  service: "ОБСЛУЖИВАНИЕ",
  discount: "СКИДКА",
  total: "ИТОГО",
  printedAt: "ДАТА/ВРЕМЯ ПЕЧАТИ",
  note: "ПРИМЕЧАНИЕ",
  reason: "ПРИЧИНА",
};

const DASH = `<div class="dash"></div>`;

function pair(label: string, value: string, cls = ""): string {
  return `<div class="pair ${cls}"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`;
}

function item(name: string, qty: number, totalTmt: number): string {
  return `<div class="item">${escapeHtml(name)} X ${qty}&nbsp; =&nbsp;${formatReceiptAmount(totalTmt)}</div>${DASH}`;
}

function orderPair(p: ReceiptPrintPayload): string {
  switch (p.orderType) {
    case OrderType.TABLE:
      return pair(TEXT.table, p.customerLabel.trim());
    case OrderType.TAKEAWAY_DELIVERY:
      return pair(TEXT.order, TEXT.delivery);
    default:
      return pair(TEXT.order, TEXT.pickup);
  }
}

/** Customer receipt and cancel slip with dashed lines instead of a table. */
export function buildLinesReceiptHtml(p: ReceiptPrintPayload): string {
  const { totals } = p;
  const discountTmt = totals.discountTmt ?? 0;
  const hasDeliveryFee = p.orderType === OrderType.TAKEAWAY_DELIVERY && totals.deliveryFeeTmt > 0;
  const hasServiceFee =
    p.orderType === OrderType.TABLE && totals.serviceFeeTmt > 0 && !totals.serviceFeeWaived;

  const items = [
    hasDeliveryFee ? item(TEXT.delivery, 1, totals.deliveryFeeTmt) : "",
    ...p.lines.map((l) => item(l.productName, l.qty, l.lineTotalTmt)),
  ].join("");

  const adjustments = [
    hasServiceFee
      ? pair(`${TEXT.service} ${p.servicePct}%`, formatReceiptAmount(totals.serviceFeeTmt))
      : "",
    discountTmt > 0
      ? pair(
          totals.discountPercent ? `${TEXT.discount} ${totals.discountPercent}%` : TEXT.discount,
          formatReceiptAmount(-discountTmt),
          "discount",
        )
      : "",
  ].join("");

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Receipt</title>
<style>
  ${RECEIPT_PAGE_CSS}
  body {
    font-family: "Courier New", "Liberation Mono", monospace;
    font-size: 13px;
    line-height: 1.25;
    /* Courier New is too thin for a thermal printer. */
    -webkit-text-stroke: 0.3px #000;
  }
  .logo {
    display: block;
    margin: 0 auto 6px;
    height: auto;
    max-width: 100%;
  }
  .venue {
    font-size: 16px;
    font-weight: bold;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .cancelled {
    font-size: 20px;
    font-weight: bold;
    text-align: center;
    border: 2px solid #000;
    margin-top: 8px;
  }
  .dash {
    border-top: 1.5px dashed #000;
    margin: 5px 0;
  }
  .head-end { margin-top: 20px; }
  .pair {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .pair span:first-child { flex-shrink: 0; }
  .pair span:last-child {
    min-width: 0;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .item {
    overflow-wrap: anywhere;
    break-inside: avoid;
  }
  .discount {
    font-size: 16px;
    font-weight: bold;
  }
  .total {
    font-size: 17px;
    font-weight: bold;
  }
  .footer {
    margin-top: 20px;
    text-align: center;
    overflow-wrap: anywhere;
  }
</style>
</head>
<body>
  ${p.logo ? `<img class="logo" src="${p.logo.dataUrl}" alt="" style="width:${p.logo.widthPercent}%" />` : ""}
  <div class="venue">${escapeHtml(p.venueName)}</div>
  <div class="venue">${escapeHtml(p.venueAddress)}</div>
  ${p.cancelReason ? `<div class="cancelled">CANCELLED</div>` : ""}
  <div class="dash head-end"></div>
  ${p.receiptNo !== undefined ? pair(TEXT.receiptNo, String(p.receiptNo)) : ""}
  ${orderPair(p)}
  ${pair(TEXT.waiter, p.cashierName)}
  ${p.note.trim() ? pair(TEXT.note, p.note.trim()) : ""}
  ${p.cancelReason ? pair(TEXT.reason, p.cancelReason) : ""}
  ${DASH}
  ${items}
  ${adjustments}
  ${DASH}
  ${pair(TEXT.total, formatReceiptAmount(totals.totalTmt), "total")}
  ${DASH}
  ${pair(TEXT.printedAt, formatReceiptPrintedAt(p.printedAt ?? p.timestamp))}
  ${DASH}
  ${p.cancelReason ? "" : `<div class="footer">${escapeHtml(p.labels.footer)}</div>`}
</body>
</html>`;
}
