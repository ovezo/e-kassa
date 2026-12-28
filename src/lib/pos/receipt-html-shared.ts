/**
 * An 80 mm printer cannot reach the outer ~4 mm of the paper, and some drivers
 * report the paper as 72 mm wide. Content from 4.5 to 71.5 mm prints on both.
 */
const CONTENT_LEFT_MM = 4.5;
const CONTENT_WIDTH_MM = 67;
/** Text and line size relative to the px values in the receipt CSS. */
const CONTENT_ZOOM = 0.85;

/** Page and body placement shared by every printed receipt. */
export const RECEIPT_PAGE_CSS = `* { box-sizing: border-box; }
  @page { margin: 0; }
  body {
    zoom: ${CONTENT_ZOOM};
    width: ${(CONTENT_WIDTH_MM / CONTENT_ZOOM).toFixed(2)}mm;
    margin: 0 0 0 ${(CONTENT_LEFT_MM / CONTENT_ZOOM).toFixed(2)}mm;
    padding: 0 0 3mm 0;
    color: #000;
    overflow: visible;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }`;

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
