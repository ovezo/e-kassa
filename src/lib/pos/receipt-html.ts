import { OrderType } from "@prisma/client";
import { formatReceiptPrintDate, formatReceiptPrintTime } from "../format-datetime";
import { formatReceiptAmount } from "../format-money";
import { escapeHtml, RECEIPT_PAGE_CSS } from "./receipt-html-shared";
import { buildLinesReceiptHtml } from "./receipt-lines-html";
import type { ReceiptLine, ReceiptTotals } from "./receipt-print";
import type { ReceiptTemplate } from "./receipt-template";

export type ReceiptPrintLabels = {
  kassir: string;
  musderi: string;
  bellik: string;
  wagt: string;
  sene: string;
  colProduct: string;
  colQty: string;
  colPrice: string;
  colTotal: string;
  grandTotal: string;
  eltipBerme: string;
  hyzmat: string;
  arzanladys: string;
  receiptNo: string;
  footer: string;
};

export type ReceiptPrintLogo = {
  dataUrl: string;
  widthPercent: number;
};

/** A list of receipts with totals, printed in place of the items. */
export type PrintReport = {
  title: string;
  period: string;
  sections: {
    title: string;
    totalTmt: number;
    rows: { name: string; amountTmt: number; note?: string; detail: string }[];
  }[];
};

/** Orders and money per type, with the couriers' money apart. */
export type PrintBreakdown = {
  title: string;
  rows: { name: string; amountTmt: number }[];
  courier?: { name: string; amountTmt: number };
};

export type ReceiptPrintPayload = {
  venueName: string;
  venueAddress: string;
  cashierName: string;
  customerLabel: string;
  note: string;
  timestamp: string;
  orderType: OrderType;
  lines: ReceiptLine[];
  totals: ReceiptTotals;
  labels: ReceiptPrintLabels;
  servicePct: string;
  logo?: ReceiptPrintLogo;
  /** Customer receipt number; absent on kitchen tickets and day summaries. */
  receiptNo?: number;
  /** Kitchen ticket: headed KITCHEN, items and quantities only, no money. */
  kitchen?: boolean;
  /** Cancel slip: headed CANCELLED, with the reason. */
  cancelReason?: string;
  /** A cashier's day summary; `lines` and `totals` are not printed then. */
  report?: PrintReport;
  /** Only on day summaries. */
  breakdown?: PrintBreakdown;
  /** Layout of customer receipts and cancel slips; kitchen tickets and summaries have one layout. */
  template?: ReceiptTemplate;
  printedAt?: string;
};

function metaPair(label: string, value: string): string {
  return `<td class="meta-label">${escapeHtml(label)}</td><td class="meta-value">${escapeHtml(value)}</td>`;
}

function itemRow(name: string, qty: string, price: string, total: string): string {
  return `<tr>
    <td class="col-name">${escapeHtml(name)}</td>
    <td class="col-qty">${qty}</td>
    <td class="col-price">${escapeHtml(price)}</td>
    <td class="col-total">${escapeHtml(total)}</td>
  </tr>`;
}

function summaryRow(name: string, priceCol: string, totalTmt: number, cls = ""): string {
  return `<tr class="summary-row ${cls}">
    <td class="col-name">${escapeHtml(name)}</td>
    <td class="col-qty"></td>
    <td class="col-price">${escapeHtml(priceCol)}</td>
    <td class="col-total">${escapeHtml(formatReceiptAmount(totalTmt))}</td>
  </tr>`;
}

function kitchenItemsTable(p: ReceiptPrintPayload): string {
  const rows = p.lines
    .map(
      (l) => `<tr>
    <td class="col-name">${escapeHtml(l.productName.toUpperCase())}</td>
    <td class="col-qty">${l.qty}</td>
  </tr>`,
    )
    .join("");
  return `<table class="items kitchen">
    <thead>
      <tr>
        <th class="col-name">${escapeHtml(p.labels.colProduct)}</th>
        <th class="col-qty">${escapeHtml(p.labels.colQty)}</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function reportLine(cls: string, name: string, amountTmt: number): string {
  return `<div class="report-line ${cls}"><span>${escapeHtml(name)}</span><span>${formatReceiptAmount(amountTmt)}</span></div>`;
}

function breakdownBlock({ title, rows, courier }: PrintBreakdown): string {
  return `<div class="report-head">${escapeHtml(title)}</div>${rows
    .map((r) => `<div class="report-row">${reportLine("", r.name, r.amountTmt)}</div>`)
    .join("")}${courier ? reportLine("", courier.name, courier.amountTmt) : ""}`;
}

function reportBlock(report: PrintReport): string {
  return report.sections
    .map(
      (s) => `${reportLine("report-head", s.title, s.totalTmt)}
  ${s.rows
    .map(
      (r) => `<div class="report-row">${reportLine("", r.name, r.amountTmt)}${
        r.note ? `<div class="report-note">${escapeHtml(r.note)}</div>` : ""
      }<div class="report-detail">${escapeHtml(r.detail)}</div></div>`,
    )
    .join("")}`,
    )
    .join("");
}

/** Thermal-friendly HTML for browser / system print. */
export function buildReceiptPrintHtml(p: ReceiptPrintPayload): string {
  if (p.template === "lines" && !p.kitchen && !p.report) return buildLinesReceiptHtml(p);

  const itemsBody = p.lines
    .map((l) =>
      itemRow(
        l.productName.toUpperCase(),
        String(l.qty),
        formatReceiptAmount(l.unitPriceTmt),
        formatReceiptAmount(l.lineTotalTmt),
      ),
    )
    .join("");

  const feeRows: string[] = [];
  if (p.orderType === OrderType.TAKEAWAY_DELIVERY) {
    feeRows.push(summaryRow(p.labels.eltipBerme, "", p.totals.deliveryFeeTmt));
  }
  if (
    p.orderType === OrderType.TABLE &&
    p.totals.serviceFeeTmt > 0 &&
    !p.totals.serviceFeeWaived
  ) {
    feeRows.push(summaryRow(p.labels.hyzmat, `${p.servicePct}%`, p.totals.serviceFeeTmt));
  }

  const discountTmt = p.totals.discountTmt ?? 0;
  if (discountTmt > 0) {
    const pct = p.totals.discountPercent;
    feeRows.push(summaryRow(p.labels.arzanladys, pct ? `${pct}%` : "", -discountTmt, "discount-row"));
  }

  const grandTotalRow = summaryRow(p.labels.grandTotal, "", p.totals.totalTmt, "grand-total-row");

  const bellikRow =
    p.note.trim().length > 0
      ? `<tr>${metaPair(p.labels.bellik, p.note)}<td colspan="2"></td></tr>`
      : "";

  const logoBlock = p.logo && !p.kitchen
    ? `<div class="receipt-logo-wrap"><img class="receipt-logo" src="${p.logo.dataUrl}" alt="" style="width:${p.logo.widthPercent}%;height:auto" /></div>`
    : "";

  const customerValue =
    p.orderType === OrderType.TABLE ? p.customerLabel.trim() : "";
  const dateLabel = formatReceiptPrintDate(p.timestamp);
  const metaCustomerRow = `<tr>
      ${metaPair(p.labels.musderi, customerValue)}
      ${metaPair(p.labels.sene, dateLabel)}
    </tr>`;

  const receiptNoBlock =
    p.receiptNo !== undefined
      ? `<div class="center receipt-no">${escapeHtml(p.labels.receiptNo)} ${p.receiptNo}</div>`
      : "";

  const cancelBlock = p.cancelReason
    ? `<div class="center cancel-title">CANCELLED</div>
  <div class="cancel-reason">${escapeHtml(p.labels.bellik)}: <b>${escapeHtml(p.cancelReason)}</b></div>`
    : "";

  const headerBlock = p.kitchen
    ? `<div class="center venue kitchen-title">KITCHEN</div>`
    : `<div class="center venue">${escapeHtml(p.venueName)}</div>
  <div class="center address">${escapeHtml(p.venueAddress)}</div>${receiptNoBlock}${cancelBlock}${
        p.report
          ? `<div class="center report-title">${escapeHtml(p.report.title)}</div>
  <div class="center report-period">${escapeHtml(p.report.period)}</div>`
          : ""
      }`;

  const breakdown = p.breakdown ? breakdownBlock(p.breakdown) : "";
  const itemsBlock = p.report
    ? breakdown + reportBlock(p.report)
    : p.kitchen
    ? kitchenItemsTable(p)
    : `<table class="items">
    <thead>
      <tr>
        <th class="col-name">${escapeHtml(p.labels.colProduct)}</th>
        <th class="col-qty">${escapeHtml(p.labels.colQty)}</th>
        <th class="col-price">${escapeHtml(p.labels.colPrice)}</th>
        <th class="col-total">${escapeHtml(p.labels.colTotal)}</th>
      </tr>
    </thead>
    <tbody>
      ${itemsBody}
      ${feeRows.join("")}
      ${grandTotalRow}
    </tbody>
  </table>
  ${breakdown}
  ${p.cancelReason ? "" : `<div class="footer">${escapeHtml(p.labels.footer)}</div>`}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Receipt</title>
<style>
  ${RECEIPT_PAGE_CSS}
  body {
    font-family: Calibri, "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 12px;
    line-height: 1.35;
  }
  .center { text-align: center; }
  .receipt-logo-wrap {
    text-align: center;
    margin: 0 0 6px;
    line-height: 0;
  }
  .receipt-logo {
    display: block;
    margin: 0 auto;
    height: auto;
    max-width: 100%;
  }
  .venue {
    font-size: 15px;
    font-weight: bold;
    text-transform: uppercase;
    margin: 0 0 3px;
    line-height: 1.2;
  }
  .address {
    font-size: 12px;
    margin: 0 0 6px;
    line-height: 1.3;
  }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.meta { margin-bottom: 6px; }
  table.meta td {
    vertical-align: top;
    padding: 0;
    font-size: 12px;
  }
  td.meta-label { white-space: nowrap; width: 18%; }
  td.meta-value { font-weight: bold; width: 32%; }
  table.items {
    width: 100%;
    max-width: 100%;
    border: 1px solid #000;
    margin: 0 0 6px 0;
    font-size: 12px;
  }
  table.items th,
  table.items td {
    border: 1px solid #000;
    padding: 0;
    vertical-align: top;
  }
  table.items th {
    font-weight: bold;
    text-align: center;
    font-size: 12px;
    line-height: 1.15;
  }
  tr.summary-row td { font-weight: bold; }
  td.col-name,
  th.col-name {
    text-align: left;
    width: 48%;
    line-height: 1.1;
    word-break: break-word;
    overflow-wrap: anywhere;
  }
  td.col-qty,
  th.col-qty {
    text-align: center;
    width: 8%;
    white-space: nowrap;
    line-height: 1.15;
    font-size: 11px;
  }
  td.col-price,
  th.col-price {
    text-align: center;
    width: 20%;
    white-space: nowrap;
    line-height: 1.15;
    font-size: 11px;
  }
  td.col-total,
  th.col-total {
    text-align: right;
    width: 24%;
    white-space: nowrap;
    line-height: 1.15;
    font-size: 11px;
    padding-right: 1px;
  }
  tr.discount-row td { font-size: 14px; }
  tr.grand-total-row td { font-size: 15px; }
  .receipt-no {
    font-size: 14px;
    font-weight: bold;
    margin: 0 0 6px;
  }
  .cancel-title {
    font-size: 20px;
    font-weight: bold;
    border: 2px solid #000;
    margin: 0 0 6px;
  }
  .cancel-reason {
    margin: 0 0 6px;
    overflow-wrap: anywhere;
  }
  .report-title {
    font-size: 15px;
    font-weight: bold;
  }
  .report-period { margin: 0 0 6px; }
  .report-line {
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }
  .report-line span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .report-line span:last-child { white-space: nowrap; }
  .report-head {
    font-size: 14px;
    font-weight: bold;
    border-bottom: 2px solid #000;
    margin-top: 8px;
  }
  .report-row {
    border-bottom: 1px solid #000;
    padding: 2px 0;
    break-inside: avoid;
  }
  .report-row .report-line,
  .report-note { font-weight: bold; }
  .report-note { overflow-wrap: anywhere; }
  .report-detail { font-size: 11px; }
  .kitchen-title {
    font-size: 20px;
    margin-bottom: 6px;
  }
  table.kitchen td.col-name,
  table.kitchen th.col-name { width: 82%; }
  table.kitchen td.col-qty,
  table.kitchen th.col-qty { width: 18%; }
  table.kitchen td {
    font-size: 15px;
    font-weight: bold;
    padding: 2px 0;
  }
  .footer {
    margin-top: 10px;
    text-align: center;
    font-size: 15px;
    font-weight: bold;
    letter-spacing: 0.02em;
  }
</style>
</head>
<body>
  ${logoBlock}
  ${headerBlock}

  <table class="meta">
    <tr>
      ${metaPair(p.labels.kassir, p.cashierName)}
      ${metaPair(p.labels.wagt, formatReceiptPrintTime(p.timestamp))}
    </tr>
    ${p.report ? "" : metaCustomerRow}
    ${bellikRow}
  </table>

  ${itemsBlock}
</body>
</html>`;
}
